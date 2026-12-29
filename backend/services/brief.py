"""The closing brief: an AI-written case for and against, held to the record.

The model may only cite figures by id (F1, F2…) — the app prints the figure from Yahoo itself — and
may only quote passages it was shown; each quotation is then checked by the notary. Anything that
fails the check is shown struck through, not silently dropped.
"""
from __future__ import annotations

import json
import os
import time

from . import llm, notary
from .market import DATA_DIR, ticker_key

VERSION = 2  # bump when the stored brief's shape changes

SYSTEM = ("You are a sceptical equity analyst writing a short brief from evidence you are given. You never invent numbers, "
          "you cite figures only by their id, and you quote management only with exact words from the excerpts provided.")


def _excerpts(b: dict, limit: int = 16) -> list[dict]:
    """The passages most worth arguing over: broken promises, evasive answers, and the most specific statements."""
    picks: list[dict] = []
    led = b.get("ledger") or {}
    for p in led.get("items", []):
        if p["status"] in ("broken", "pending", "beat"):
            picks.append({"transcript": p["made_in"], "label": p["made_label"], "speaker": p["speaker"], "text": p["quote"],
                          "why": f"guidance, {p['status']}: {p.get('note')}"})
    for c in b["calls"]:
        for x in c["cross"]:
            if x["verdict"] != "answered":
                picks.append({"transcript": c["meta"]["id"], "label": c["meta"].get("label"), "speaker": ", ".join(x["answered_by"]),
                              "text": x["answer"][:600], "why": f"answer to {x['analyst']} ({x['verdict']}): {x['question'][:200]}"})
    for c in b["calls"][-2:]:
        best = sorted([t for t in c["parsed"]["turns"] if t["role"] in ("ceo", "cfo", "exec") and t["section"] == "prepared"],
                      key=lambda t: -t["m"]["specificity"])[:2]
        for t in best:
            picks.append({"transcript": c["meta"]["id"], "label": c["meta"].get("label"), "speaker": t["speaker"], "text": t["text"][:700],
                          "why": "prepared remarks"})
    out, seen = [], set()
    for p in picks:
        k = p["text"][:80]
        if k not in seen:
            seen.add(k)
            out.append(p)
    return out[-limit:] if len(out) > limit else out


def _path(ticker):
    return os.path.join(DATA_DIR, "cases", ticker_key(ticker).replace("^", "_"), "brief.json")


def cached(ticker: str, sig: str) -> dict | None:
    try:
        with open(_path(ticker), encoding="utf-8") as f:
            d = json.load(f)
        return d if d.get("sig") == sig and d.get("version") == VERSION else None  # older formats are rewritten
    except (OSError, json.JSONDecodeError):
        return None


def write(ticker: str, b: dict, facts: list[dict], sig: str) -> dict:
    case = b["case"]
    prof = case.get("profile") or {}
    ex = _excerpts(b)
    ex_txt = "\n".join(f"[E{i + 1}] {e['label']} · {e['speaker']} — {e['why']}\n    \"{e['text']}\"" for i, e in enumerate(ex))
    fx_txt = "\n".join(f"[{f['id']}] {f['label']}: {f['text']}" for f in facts)
    prompt = (
        f"Company: {prof.get('name')} ({case['ticker']}), {prof.get('industry') or ''}. {'THIS IS A FICTIONAL DEMO COMPANY.' if case.get('fictional') else ''}\n\n"
        f"Observed figures:\n{fx_txt or '(none)'}\n\nExcerpts from earnings calls:\n{ex_txt or '(no transcripts filed)'}\n\n"
        "Write a brief with three arguments for the bull case and three for the bear case, then a one-paragraph verdict on how far "
        "management's words can be trusted against its numbers, and three questions to ask on the next call. Each argument is one or "
        "two sentences, cites the figure ids it relies on, and may quote one excerpt with exact words. Any number you write must be copied exactly from a cited figure; do not add, subtract or recount. "
        "Return JSON: {\"bull\": [{\"point\": str, \"facts\": [\"F1\"], \"quote\": {\"id\": \"E1\", \"text\": str} | null}], "
        "\"bear\": [same], \"verdict\": str, \"questions\": [str], \"stance\": \"constructive\" | \"neutral\" | \"sceptical\"}"
    )
    data, res = llm.generate_json(prompt, SYSTEM)
    fmap = {f["id"]: f for f in facts}

    def side(items):
        out = []
        for it in (items or [])[:4]:
            if not isinstance(it, dict) or not it.get("point"):
                continue
            q = it.get("quote") or None
            checked = None
            if isinstance(q, dict) and q.get("text"):
                idx = q.get("id", "")
                prefer = None
                if isinstance(idx, str) and idx[1:].isdigit() and 0 < int(idx[1:]) <= len(ex):
                    prefer = ex[int(idx[1:]) - 1]["transcript"]
                checked = notary.verify(str(q["text"]), b["records"], prefer=prefer)
            cited = [fmap[f] for f in it.get("facts") or [] if f in fmap]
            point = str(it["point"]).strip()
            sources = [f["text"] for f in cited] + ([checked["text"]] if checked and checked.get("text") else [])
            out.append({"point": point, "facts": cited, "unknown_facts": [f for f in it.get("facts") or [] if f not in fmap], "quote": checked,
                        "unsupported_figures": notary.check_figures(point, sources)})
        return out

    brief = {
        "sig": sig, "version": VERSION, "written_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "provider": res.provider, "model": res.model,
        "bull": side(data.get("bull")), "bear": side(data.get("bear")),
        "verdict": str(data.get("verdict") or "").strip(), "questions": [str(q) for q in (data.get("questions") or [])[:4]],
        "stance": data.get("stance") if data.get("stance") in ("constructive", "neutral", "sceptical") else "neutral",
        "fictional": bool(case.get("fictional")),
    }
    brief["verdict_unsupported"] = notary.check_figures(brief["verdict"], [f["text"] for f in facts])
    qs = [x["quote"] for x in brief["bull"] + brief["bear"] if x.get("quote")]
    brief["quotes_checked"] = len(qs)
    brief["quotes_failed"] = sum(1 for q in qs if q["status"] == "not_found")
    brief["figures_flagged"] = sum(len(x["unsupported_figures"]) for x in brief["bull"] + brief["bear"]) + len(brief["verdict_unsupported"])
    os.makedirs(os.path.dirname(_path(ticker)), exist_ok=True)
    with open(_path(ticker), "w", encoding="utf-8") as f:
        json.dump(brief, f)
    return brief
