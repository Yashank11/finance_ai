"""Tell — cross-examine the earnings call.

Everything the API returns is either observed (Yahoo Finance; a transcript the user filed) or computed
from it by rules shown alongside the result. The few AI-written parts (the brief, answers in "Ask the
record", suggested local peers) say which model wrote them, and every quotation in them is checked
against the transcript by the notary before it is shown.
"""
from __future__ import annotations

import io
import logging
import os
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

from dotenv import load_dotenv

load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from pydantic import BaseModel, Field  # noqa: E402

from services import brief as brief_svc  # noqa: E402
from services import cross, demo, linguistics, llm, market, net, notary, record, seismograph, simulate, store  # noqa: E402
from services import transcript as T  # noqa: E402

net.install()
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("tell")

app = FastAPI(title="Tell", version="2.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.getenv("TELL_ORIGINS", "http://localhost:5211,http://127.0.0.1:5211,https://yashank11.github.io").split(",") if o.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
)

MAX_UPLOAD = 6 * 1024 * 1024


def _bundle(ticker: str, refresh: bool = False) -> dict:
    try:
        return record.bundle(ticker, refresh)
    except LookupError as e:
        raise HTTPException(404, str(e))


# ---------------------------------------------------------------- basics

@app.get("/api/health")
def health():
    return {"ok": True, "llm": llm.configured(), "demo": demo.TICKER}


@app.get("/api/search")
def search(q: str = Query(..., min_length=1, max_length=60)):
    out = market.search(q)
    if re.search(r"demo|halcyon|hlcn", q, re.I):
        out.insert(0, {"symbol": demo.TICKER, "name": "Halcyon Robotics (fictional demo)", "exchange": "Demo", "sector": "Industrials", "industry": "Warehouse automation"})
    return {"results": out}


def _call_summary(c: dict, led: dict | None) -> dict:
    m = c["meta"]
    made = [p for p in (led or {}).get("items", []) if p["made_in"] == m["id"]]
    return {
        **m,
        "turns": len(c["parsed"]["turns"]), "pages": c["parsed"]["pages"], "has_qa": c["parsed"]["has_qa"],
        "gap": c["lang"]["gap"], "cross": c["cross_summary"], "promises": len(made),
        "people": [p for p in c["parsed"]["people"] if p["role"] != "operator"],
    }


@app.get("/api/case/{ticker}")
def case(ticker: str, refresh: bool = False):
    b = _bundle(ticker, refresh)
    c = b["case"]
    ev = b["seismo"]
    led = b["ledger"]
    return {
        **{k: c[k] for k in ("ticker", "fictional", "source", "fetched_at", "profile", "quarters", "annual", "prices", "earnings", "estimates", "news", "gaps")},
        "forensics": b["forensics"],
        "seismograph": {"events": ev, "summary": seismograph.summary(ev), "upcoming": seismograph.upcoming(c)},
        "calls": [_call_summary(x, led) for x in b["calls"]],
        "call_errors": b["errors"],
        "ledger": {k: led[k] for k in ("credibility", "counts", "by_metric")} if led else None,
        "watched": any(w["ticker"] == c["ticker"] for w in store.watchlist()),
    }


# ---------------------------------------------------------------- transcripts

def _extract_text(name: str, data: bytes) -> str:
    low = name.lower()
    if low.endswith(".pdf"):
        from pypdf import PdfReader
        try:
            reader = PdfReader(io.BytesIO(data))
            return "\n".join((p.extract_text() or "") for p in reader.pages)
        except Exception as e:
            raise HTTPException(422, f"Couldn't read that PDF ({type(e).__name__}).")
    if low.endswith((".html", ".htm")):
        from bs4 import BeautifulSoup
        soup = BeautifulSoup(data, "html.parser")
        for tag in soup(["script", "style", "nav", "header", "footer", "aside"]):
            tag.decompose()
        return soup.get_text("\n")
    for enc in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    raise HTTPException(422, "Couldn't decode that file as text.")


@app.post("/api/case/{ticker}/transcripts")
async def add_transcript(ticker: str, quarter: str = Form(...), call_date: str | None = Form(None), label: str | None = Form(None),
                         text: str | None = Form(None), file: UploadFile | None = File(None)):
    source = "pasted text"
    if file is not None and file.filename:
        data = await file.read(MAX_UPLOAD + 1)
        if len(data) > MAX_UPLOAD:
            raise HTTPException(413, "File is larger than 6 MB.")
        text = _extract_text(file.filename, data)
        source = f"file: {os.path.basename(file.filename)[:80]}"
    if not text or len(text.strip()) < 200:
        raise HTTPException(422, "Paste or upload the full transcript (at least a few paragraphs).")
    text = re.sub(r"[ \t]+\n", "\n", text.replace("\x00", ""))
    try:
        parsed = T.parse(text)
    except ValueError as e:
        raise HTTPException(422, str(e))
    try:
        meta = store.add_transcript(ticker, text, quarter, call_date or None, label, source)
    except PermissionError as e:
        raise HTTPException(403, str(e))
    except ValueError as e:
        raise HTTPException(422, str(e))
    record.invalidate(ticker)
    return {"ok": True, "transcript": meta, "turns": len(parsed["turns"]), "speakers": [p["name"] for p in parsed["people"]], "has_qa": parsed["has_qa"]}


@app.delete("/api/case/{ticker}/transcripts/{tid}")
def delete_transcript(ticker: str, tid: str):
    if not store.delete_transcript(ticker, tid):
        raise HTTPException(404, "No such transcript (the demo case is read-only).")
    record.invalidate(ticker)
    return {"ok": True}


def _line_marks(parsed: dict) -> list[dict]:
    resolved = {t["i"]: linguistics.resolve(t["_marks"]) for t in parsed["turns"]}
    out = []
    for ln in parsed["lines"]:
        item = {k: ln[k] for k in ("n", "page", "line", "kind", "text", "turn", "indent")}
        if ln["kind"] == "text":
            ms = []
            for m in resolved[ln["turn"]]:
                if m["e"] <= ln["start"] or m["s"] >= ln["end"]:
                    continue
                ms.append([max(0, m["s"] - ln["start"]), min(ln["end"], m["e"]) - ln["start"], m["k"]])
            item["marks"] = ms
        out.append(item)
    return out


@app.get("/api/case/{ticker}/transcripts/{tid}")
def get_transcript(ticker: str, tid: str):
    b = _bundle(ticker)
    c = next((x for x in b["calls"] if x["meta"]["id"] == tid), None)
    if not c:
        raise HTTPException(404, "No such transcript.")
    p = c["parsed"]
    turns = [{k: t[k] for k in ("i", "speaker", "title", "firm", "role", "section", "cite", "first_line", "last_line", "words", "m")} for t in p["turns"]]
    made = [x for x in (b["ledger"] or {}).get("items", []) if x["made_in"] == tid or any(r["made_in"] == tid for r in x["reaffirmed"])]
    return {
        "meta": c["meta"], "title": p["title"], "pages": p["pages"], "lines": _line_marks(p), "turns": turns,
        "people": p["people"], "lang": c["lang"], "cross": c["cross"], "cross_summary": c["cross_summary"], "promises": made,
        "top": {k: linguistics.top_phrases(p["turns"], k) for k in ("hedge", "deflect", "certainty")},
    }


@app.get("/api/case/{ticker}/testimony")
def testimony(ticker: str):
    b = _bundle(ticker)
    calls = []
    for c in b["calls"]:
        lang = c["lang"]
        calls.append({
            "id": c["meta"]["id"], "label": c["meta"].get("label"), "quarter": c["meta"].get("quarter"), "call_date": c["meta"].get("call_date"),
            "prepared": lang["prepared"], "qa": lang["qa"], "gap": lang["gap"], "speakers": lang["speakers"],
            "cross": c["cross_summary"],
            "top": {k: linguistics.top_phrases(c["parsed"]["turns"], k, n=6) for k in ("hedge", "deflect", "certainty")},
        })
    exam = [{**x, "transcript": c["meta"]["id"], "transcript_label": c["meta"].get("label")} for c in b["calls"] for x in c["cross"]]
    return {"calls": calls, "cross": exam, "ledger": b["ledger"], "errors": b["errors"]}


# ---------------------------------------------------------------- AI, held to the record

class AskBody(BaseModel):
    question: str = Field(..., min_length=3, max_length=500)


@app.post("/api/case/{ticker}/ask")
def ask(ticker: str, body: AskBody):
    b = _bundle(ticker)
    from services import rag
    name = (b["case"].get("profile") or {}).get("name") or b["case"]["ticker"]
    return rag.ask(body.question, b["index"], b["records"], name, record.facts(b), record.rulings(b))


class VerifyBody(BaseModel):
    quote: str = Field(..., min_length=8, max_length=1500)
    speaker: str | None = Field(None, max_length=80)


@app.post("/api/case/{ticker}/verify")
def verify(ticker: str, body: VerifyBody):
    """The notary desk: did they really say that? Checks any quote — from a headline, a tweet, a note — against the filed calls."""
    b = _bundle(ticker)
    if not b["records"]:
        raise HTTPException(409, "File at least one transcript for this company first.")
    return notary.verify(body.quote, b["records"], speaker=body.speaker)


def _sig(b: dict) -> str:
    import hashlib
    return hashlib.sha1(("|".join(c["meta"]["id"] for c in b["calls"]) + b["case"]["fetched_at"][:13]).encode()).hexdigest()


@app.get("/api/case/{ticker}/brief")
def get_brief(ticker: str):
    b = _bundle(ticker)
    return {"brief": brief_svc.cached(ticker, _sig(b)), "facts": record.facts(b)}


class BriefBody(BaseModel):
    refresh: bool = False


@app.post("/api/case/{ticker}/brief")
def make_brief(ticker: str, body: BriefBody):
    b = _bundle(ticker)
    sig = _sig(b)
    if not body.refresh:
        hit = brief_svc.cached(ticker, sig)
        if hit:
            return {"brief": hit, "facts": record.facts(b)}
    facts = record.facts(b)
    try:
        return {"brief": brief_svc.write(ticker, b, facts, sig), "facts": facts}
    except llm.LLMUnavailable as e:
        raise HTTPException(503, f"No language model is available right now ({e}). Everything else in the case file still works.")


# ---------------------------------------------------------------- line-up and scenarios

@app.get("/api/case/{ticker}/peers")
def peers(ticker: str, source: str = Query("yahoo", pattern="^(yahoo|ai)$")):
    b = _bundle(ticker)
    prof = b["case"].get("profile") or {}
    if b["case"].get("fictional"):
        return {"source": source, "note": "Halcyon is fictional, so it has no real peers. Shown: real listed warehouse-automation and robotics names for scale only.",
                "peers": _snapshots(["SYM", "ROK", "ZBRA", "TER", "KION.DE"]), "self": demo.snapshot(b["case"])}
    model = None
    if source == "yahoo":
        syms, industry = market.industry_peers(b["case"]["ticker"])
        note = f"Largest companies Yahoo Finance lists in its “{industry}” industry." if syms else "Yahoo Finance has no industry list for this company."
    else:
        prompt = (f"List up to 6 listed companies that compete most directly with {prof.get('name')} ({b['case']['ticker']}), "
                  f"industry: {prof.get('industry')}, country: {prof.get('country')}. Prefer companies listed on the same exchange. "
                  "Use Yahoo Finance ticker symbols (e.g. TCS.NS, 7203.T, SAP.DE). Return JSON: {\"peers\": [{\"ticker\": str, \"why\": str}]}")
        try:
            data, res = llm.generate_json(prompt)
        except llm.LLMUnavailable as e:
            raise HTTPException(503, f"No language model is available right now ({e}).")
        syms = [market.ticker_key(str(p.get("ticker", ""))) for p in (data.get("peers") or []) if isinstance(p, dict) and p.get("ticker")][:6]
        model = f"{res.provider} · {res.model}"
        note = "Peers suggested by a language model; each was looked up on Yahoo Finance and the figures are Yahoo's. Suggestions Yahoo doesn't know were dropped."
    snaps = _snapshots(syms)
    return {"source": source, "note": note, "model": model, "peers": snaps, "self": market.snapshot(b["case"]["ticker"]),
            "dropped": [s for s in syms if s not in {x["ticker"] for x in snaps}]}


def _snapshots(syms: list[str]) -> list[dict]:
    with ThreadPoolExecutor(max_workers=6) as ex:
        res = list(ex.map(market.snapshot, syms))
    return [r for r in res if r]


class SimBody(BaseModel):
    growth_shift: float = Field(0.0, ge=-30, le=30)
    vol_mult: float = Field(1.0, ge=0.2, le=4)
    margin_shift: float = Field(0.0, ge=-20, le=20)
    mode: str = Field("sequential", pattern="^(sequential|seasonal)$")


@app.post("/api/case/{ticker}/simulate")
def run_sim(ticker: str, body: SimBody):
    b = _bundle(ticker)
    qs = b["case"].get("quarters") or []
    guidance = None
    if b["ledger"] and qs:
        nxt = simulate._add_months(date.fromisoformat(qs[-1]["period_end"]), 3)
        cands = [p for p in b["ledger"]["items"] if p["metric"] == "revenue" and p["kind"] == "range" and len(p["periods"]) == 1
                 and abs((date.fromisoformat(p["periods"][0]) - nxt).days) <= 20]
        guidance = cands[-1] if cands else None
    return simulate.run(b["case"], guidance, body.growth_shift, body.vol_mult, body.margin_shift, body.mode)


# ---------------------------------------------------------------- watchlist / docket

class WatchBody(BaseModel):
    ticker: str = Field(..., min_length=1, max_length=24)
    name: str | None = Field(None, max_length=120)


@app.get("/api/watchlist")
def get_watch():
    return {"items": store.watchlist()}


@app.post("/api/watchlist")
def add_watch(body: WatchBody):
    return {"items": store.watch_add(body.ticker, body.name)}


@app.delete("/api/watchlist/{ticker}")
def del_watch(ticker: str):
    return {"items": store.watch_remove(ticker)}


def _docket_row(item: dict) -> dict:
    t = item["ticker"]
    try:
        b = record.bundle(t)
    except Exception as e:
        return {**item, "error": str(e)[:200]}
    c = b["case"]
    ev = b["seismo"]
    last = ev[-1] if ev else None
    today = date.today() if not c.get("fictional") else date.fromisoformat(c["fetched_at"][:10])
    up = seismograph.upcoming(c)
    f = b["forensics"]
    return {
        **item,
        "name": (c.get("profile") or {}).get("name") or item.get("name"),
        "price": (c.get("profile") or {}).get("price"),
        "currency": (c.get("profile") or {}).get("currency"),
        "next": up,
        "days_to_next": (date.fromisoformat(up["date"]) - today).days if up else None,
        "last": last,
        "just_reported": bool(last and date.fromisoformat(last["date"]) >= today - timedelta(days=14)),
        "beneish_flag": (f.get("beneish") or {}).get("flagged"),
        "piotroski": (f.get("piotroski") or {}).get("score"),
        "altman_zone": (f.get("altman") or {}).get("zone"),
        "calls": len(b["calls"]),
        "credibility": (b["ledger"] or {}).get("credibility"),
        "fictional": c.get("fictional", False),
    }


@app.get("/api/docket")
def docket():
    items = store.watchlist()
    with ThreadPoolExecutor(max_workers=4) as ex:
        rows = list(ex.map(_docket_row, items))
    return {"items": rows}
