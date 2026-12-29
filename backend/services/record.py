"""Assemble a company's whole record — observed numbers plus every filed call, analysed — and cache it."""
from __future__ import annotations

import hashlib
import threading

from . import cross, demo, forensics, linguistics, market, notary, promises, rag, seismograph, store
from . import transcript as T

_cache: dict[str, tuple[str, dict]] = {}
_lock = threading.Lock()


def case_for(ticker: str, refresh: bool = False) -> dict:
    t = market.ticker_key(ticker)
    return demo.load_case() if t == demo.TICKER else market.load_case(t, refresh=refresh)


def _analyse(meta: dict) -> dict:
    parsed = T.parse(meta["text"])
    lang = linguistics.analyse_call(parsed)
    exam = cross.examine(parsed)
    return {"meta": {k: v for k, v in meta.items() if k != "text"}, "parsed": parsed, "lang": lang, "cross": exam,
            "cross_summary": cross.summary(exam)}


def bundle(ticker: str, refresh: bool = False) -> dict:
    case = case_for(ticker, refresh)
    metas = store.list_transcripts(ticker, with_text=True)
    sig = hashlib.sha1(("|".join(m["id"] + str(len(m["text"])) for m in metas) + case["fetched_at"]).encode()).hexdigest()
    key = market.ticker_key(ticker)
    with _lock:
        hit = _cache.get(key)
        if hit and hit[0] == sig and not refresh:
            return hit[1]
    calls, errors = [], []
    for m in metas:
        try:
            calls.append(_analyse(m))
        except ValueError as e:
            errors.append({"id": m["id"], "label": m.get("label"), "error": str(e)})
    led = promises.ledger([(c["meta"], c["parsed"]) for c in calls], case) if calls else None
    b = {
        "case": case,
        "calls": calls,
        "errors": errors,
        "ledger": led,
        "index": rag.Index(calls),
        "records": [notary.Record(c["parsed"], c["meta"]) for c in calls],
        "forensics": forensics.run(case),
        "seismo": seismograph.events(case),
    }
    with _lock:
        _cache[key] = (sig, b)
    return b


def invalidate(ticker: str) -> None:
    with _lock:
        _cache.pop(market.ticker_key(ticker), None)


def _money(v, cur="USD"):
    if v is None:
        return "n/a"
    a = abs(v)
    s = f"{a / 1e9:,.2f} bn" if a >= 1e9 else f"{a / 1e6:,.1f} m" if a >= 1e6 else f"{a:,.0f}"
    return f"{'-' if v < 0 else ''}{s} {cur}"


def rulings(b: dict) -> list[dict]:
    """What the fixed rules decided, worded so a model can rely on it: each promise's status, and every
    analyst question that was evaded or only partly answered."""
    out: list[dict] = []

    def add(text, kind, ref):
        out.append({"id": f"R{len(out) + 1}", "text": text, "kind": kind, "ref": ref})

    for p in (b.get("ledger") or {}).get("items", []):
        bits = f"{p['id']}: {p['speaker']} ({p['role'].upper()}) on the {p['made_label']} said {p['metric_label'].lower()} would be {p['text']} for {p['horizon']}. Status: {p['status']}"
        if p.get("actual_label"):
            bits += f"; reported {p['actual_label']}"
        if p.get("reaffirmed"):
            bits += f"; repeated on {len(p['reaffirmed'])} later call{'s' if len(p['reaffirmed']) > 1 else ''}"
        add(bits + ".", "promise", {"transcript": p["made_in"], "cite": p["cite"], "lines": p.get("lines")})
    for call in b["calls"]:
        roles = {t["speaker"]: t["role"] for t in call["parsed"]["turns"]}
        for x in call["cross"]:
            if x["verdict"] not in ("evaded", "partial"):
                continue
            who = ", ".join(f"{n} ({roles.get(n, 'exec').upper()})" for n in x["answered_by"]) or "management"
            q = x["question"] if len(x["question"]) <= 240 else x["question"][:237] + "…"
            add(f"{call['meta'].get('label')}: {x['analyst']}{' (' + x['firm'] + ')' if x.get('firm') else ''} asked “{q}” "
                f"Answered by {who}. Evasion score {x['score']} of 100: {x['verdict']}.", "exchange",
                {"transcript": call["meta"]["id"], "cite": x["a_cite"], "q_cite": x["q_cite"]})
    return out


def facts(b: dict) -> list[dict]:
    """Observed figures with ids, so a model can cite a number without restating it."""
    case = b["case"]
    cur = (case.get("profile") or {}).get("financial_currency") or "USD"
    out = []

    def add(label, text, value=None, kind="figure"):
        out.append({"id": f"F{len(out) + 1}", "label": label, "text": text, "value": value, "kind": kind})

    for q in case.get("quarters", [])[-5:]:
        bits = [f"revenue {_money(q.get('revenue'), cur)}"]
        if q.get("yoy") is not None:
            bits.append(f"{q['yoy']:+.1f}% y/y")
        if q.get("qoq") is not None:
            bits.append(f"{q['qoq']:+.1f}% q/q")
        for k, n in (("gross_margin", "gross margin"), ("op_margin", "operating margin"), ("net_margin", "net margin")):
            if q.get(k) is not None:
                bits.append(f"{n} {q[k]:.1f}%")
        if q.get("fcf") is not None:
            bits.append(f"free cash flow {_money(q['fcf'], cur)}")
        add(q["label"], ", ".join(bits), kind="quarter")
    f = b["forensics"]
    if f.get("available"):
        p, a, m = f.get("piotroski") or {}, f.get("altman") or {}, f.get("beneish") or {}
        if p.get("score") is not None:
            add("Piotroski F-score", f"{p['score']} of {p['of']} tests passed ({p.get('reading')})", p["score"], "forensic")
        if a.get("score") is not None:
            add("Altman Z", f"{a['score']} — {a['zone']} zone ({a['model']})", a["score"], "forensic")
        if m.get("score") is not None:
            add("Beneish M-score", f"{m['score']} ({'above' if m['flagged'] else 'below'} the −1.78 manipulation threshold)", m["score"], "forensic")
        if f.get("receivables_growth") is not None:
            add("Receivables vs revenue", f"receivables {f['receivables_growth']:+.1f}% vs revenue {f['revenue_growth']:+.1f}% in the latest fiscal year", None, "forensic")
        if f.get("cash_conversion") is not None:
            add("Cash conversion", f"operating cash flow was {f['cash_conversion']:.2f}x net income in the latest fiscal year", f["cash_conversion"], "forensic")
    ev = b["seismo"]
    for e in ev[-4:]:
        add(f"Earnings reaction {e['date']}", f"stock {e['move']:+.1f}% on {e['session']} ({e['z']:+.1f} sigma); EPS surprise {e['surprise_pct']:+.1f}%" if e.get("z") is not None and e.get("surprise_pct") is not None else f"stock {e['move']:+.1f}% on {e['session']}", e["move"], "market")
    led = b["ledger"]
    if led and led["credibility"] is not None:
        c = led["counts"]
        add("Guidance track record", f"{c['kept'] + c['beat']} promises kept, {c['broken']} broken, {c['pending']} pending ({led['credibility']}% kept)", led["credibility"], "ledger")
    for call in b["calls"]:
        s = call["cross_summary"]
        g = call["lang"]["gap"]
        add(f"{call['meta'].get('label')} Q&A", f"{s['evaded']} of {s['n']} analyst questions evaded, {s['partial']} partly answered" + (f"; script-gap index {g['index']}/100" if g else ""), None, "call")
    est = ((case.get("estimates") or {}).get("revenue") or {}).get("0q")
    if est and est.get("avg"):
        add("Consensus, current quarter", f"analysts expect revenue of {_money(est['avg'], cur)} (range {_money(est.get('low'), cur)}–{_money(est.get('high'), cur)}, {int(est['analysts'] or 0)} analysts)", est["avg"], "consensus")
    return out
