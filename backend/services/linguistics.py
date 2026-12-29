"""Transparent language measures. Every number here comes from counting phrases in published word lists,
and every hit is returned as a character span so the reader can see exactly which words were counted.
No model scores anything here.
"""
from __future__ import annotations

import re
from statistics import mean

from .transcript import sentences

HEDGE = [
    "approximately", "roughly", "around", "may", "might", "could", "possibly", "perhaps", "somewhat", "relatively",
    "fairly", "generally", "largely", "mostly", "we believe", "we think", "i think", "i believe", "it appears", "seems",
    "likely", "potentially", "to some extent", "sort of", "kind of", "a bit", "a little", "in the range of", "ballpark",
    "hopefully", "tend to", "more or less", "broadly", "we feel", "we hope", "not as", "should position",
]
CERTAINTY = [
    "definitely", "certainly", "clearly", "confident", "committed", "fully committed", "absolutely", "always", "never",
    "no doubt", "guarantee", "without question", "undoubtedly", "firmly", "conviction", "speaks for itself", "has never been",
    "the strongest", "record",
]
DEFLECT = [
    "we don't disclose", "we do not disclose", "we don't break out", "we do not break out", "we don't guide",
    "we do not guide", "not going to comment", "won't comment", "can't comment", "cannot comment", "rather not speculate",
    "not going to speculate", "don't want to speculate", "too early to say", "too early to tell", "premature",
    "as i said", "as we said", "as i mentioned", "as we mentioned", "as mentioned", "i'd point you to",
    "i would point you to", "refer you to", "i wouldn't read too much", "wouldn't read too much into",
    "a number of moving pieces", "moving pieces", "moving parts", "we'll share more", "we'll provide more",
    "more to come", "stay tuned", "at the appropriate time", "not going to get into", "i'm not going to",
    "we'll update you", "take that offline", "what i'd say is", "what i would say is", "i think the way to think about it",
    "the way i'd think about it", "the way to think about it", "don't want to get ahead of", "a number of factors",
    "outside our control", "not at that level of detail", "at that level of detail",
]
POSITIVE = [
    "strong", "stronger", "strongest", "growth", "grew", "record", "improved", "improvement", "improve", "exceeded", "beat",
    "pleased", "proud", "momentum", "robust", "excellent", "exceptional", "outstanding", "success", "successful", "gains",
    "expand", "expanded", "expansion", "accelerate", "accelerating", "favorable", "healthy", "solid", "opportunity",
    "great", "best", "delivered", "achieve", "achieved", "winning", "excited", "recover", "upside", "stable",
]
NEGATIVE = [
    "decline", "declined", "decrease", "decreased", "weak", "weaker", "weakness", "headwind", "headwinds", "pressure",
    "pressures", "loss", "losses", "challenging", "challenge", "challenges", "difficult", "slower", "slowdown", "delay",
    "delayed", "delays", "miss", "missed", "shortfall", "lower", "below", "softness", "soft", "cautious", "deteriorate",
    "deteriorated", "cancelled", "canceled", "cancellation", "cancellations", "problem", "problems", "adverse",
    "inefficiencies", "impacted", "negative", "uncertain", "uncertainty", "pushed out",
]
UNCERTAIN = [
    "uncertain", "uncertainty", "uncertainties", "unclear", "volatile", "volatility", "unpredictable", "depends",
    "depending", "fluid", "visibility", "dynamic environment", "macro", "risks", "unknown",
]
FORWARD = [
    "expect", "expects", "expected", "anticipate", "anticipated", "guidance", "guide", "outlook", "forecast", "plan",
    "plans", "target", "targets", "going forward", "next quarter", "next year", "second half", "first half", "full year",
    "intend", "will", "we'll", "should",
]

_NUM = re.compile(r"(?<![\w.$])(\$\s?)?\d[\d,]*(?:\.\d+)?(\s?(?:%|percent|million|billion|thousand|bps|basis points|x\b))?", re.I)
_PASSIVE = re.compile(r"\b(?:was|were|been|being|is|are)\s+(?:\w+ly\s+)?(\w+(?:ed|en))\b(?:\s+by\b)?", re.I)
_WORD = re.compile(r"\b\w[\w'’\-]*\b")

CATEGORIES = {"hedge": HEDGE, "certainty": CERTAINTY, "deflect": DEFLECT, "positive": POSITIVE, "negative": NEGATIVE,
              "uncertain": UNCERTAIN, "forward": FORWARD}
# When two marks overlap, the reader sees the more telling one.
PRIORITY = ["deflect", "hedge", "certainty", "negative", "positive", "number", "uncertain", "forward", "passive"]


def _rx(words):
    alts = sorted({w.replace("'", "['’]") for w in words}, key=len, reverse=True)
    return re.compile(r"(?<![\w'’])(?:" + "|".join(a.replace(" ", r"\s+") for a in alts) + r")(?![\w'’])", re.I)


_RX = {k: _rx(v) for k, v in CATEGORIES.items()}


def _is_year(m: re.Match) -> bool:
    s = m.group(0)
    return not m.group(1) and not m.group(2) and re.fullmatch(r"(19|20)\d\d", s) is not None


def marks(text: str) -> list[dict]:
    """All lexicon hits in text as {s, e, k, t}. Overlaps allowed; see resolve()."""
    out = []
    for k, rx in _RX.items():
        for m in rx.finditer(text):
            out.append({"s": m.start(), "e": m.end(), "k": k, "t": m.group(0)})
    for m in _NUM.finditer(text):
        if not _is_year(m):
            out.append({"s": m.start(), "e": m.end(), "k": "number", "t": m.group(0)})
    for m in _PASSIVE.finditer(text):
        out.append({"s": m.start(), "e": m.end(), "k": "passive", "t": m.group(0)})
    return sorted(out, key=lambda x: (x["s"], -x["e"]))


def resolve(ms: list[dict], keep=("deflect", "hedge", "certainty", "negative", "positive", "number")) -> list[dict]:
    """Non-overlapping marks for display, preferring the higher-priority category."""
    chosen: list[dict] = []
    for m in sorted([m for m in ms if m["k"] in keep], key=lambda x: (PRIORITY.index(x["k"]), x["s"])):
        if all(m["e"] <= c["s"] or m["s"] >= c["e"] for c in chosen):
            chosen.append(m)
    return sorted(chosen, key=lambda x: x["s"])


def measure(text: str, ms: list[dict] | None = None) -> dict:
    ms = marks(text) if ms is None else ms
    words = len(_WORD.findall(text)) or 1
    sents = sentences(text)
    c = {k: 0 for k in list(CATEGORIES) + ["number", "passive"]}
    for m in ms:
        c[m["k"]] += 1
    per100 = lambda n: round(n / words * 100, 2)
    lower = text.lower()
    we = len(re.findall(r"\b(we|our|us)\b", lower))
    i_ = len(re.findall(r"\b(i|my|me)\b", lower))
    polar = c["positive"] + c["negative"]
    return {
        "words": words,
        "sentences": len(sents),
        "counts": c,
        "hedge": per100(c["hedge"]),
        "certainty": per100(c["certainty"]),
        "deflect": c["deflect"],
        "positive": per100(c["positive"]),
        "negative": per100(c["negative"]),
        "uncertain": per100(c["uncertain"]),
        "forward": per100(c["forward"]),
        "specificity": per100(c["number"]),
        "passive": round(c["passive"] / max(1, len(sents)) * 100, 1),  # % of sentences
        "tone": round((c["positive"] - c["negative"]) / polar, 3) if polar else 0.0,
        "we_i": round(we / max(1, i_), 2) if i_ else None,
    }


MGMT = ("ceo", "cfo", "exec", "ir")


def _pool(turns: list[dict], pick) -> dict | None:
    sel = [t for t in turns if pick(t)]
    if not sel:
        return None
    text = "\n".join(t["text"] for t in sel)
    return measure(text, [m for t in sel for m in t["_marks"]] if all("_marks" in t for t in sel) else None)


def analyse_call(parsed: dict) -> dict:
    """Per-turn marks and measures, plus the prepared-vs-unscripted comparison for management."""
    for t in parsed["turns"]:
        t["_marks"] = marks(t["text"])
        t["m"] = measure(t["text"], t["_marks"])
    prep = _pool(parsed["turns"], lambda t: t["role"] in MGMT and t["section"] == "prepared")
    qa = _pool(parsed["turns"], lambda t: t["role"] in MGMT and t["section"] == "qa")
    gap = script_gap(prep, qa)
    by_speaker = []
    for p in parsed["people"]:
        if p["role"] not in MGMT:
            continue
        pm = _pool(parsed["turns"], lambda t, n=p["name"]: t["speaker"] == n)
        if pm:
            by_speaker.append({"name": p["name"], "role": p["role"], "title": p["title"], **{k: pm[k] for k in ("words", "hedge", "certainty", "deflect", "tone", "specificity", "passive")}})
    return {"prepared": prep, "qa": qa, "gap": gap, "speakers": by_speaker}


def script_gap(prep: dict | None, qa: dict | None) -> dict | None:
    """How differently management sounds when reading a script versus answering live.

    Positive tone that falls away in Q&A, hedging that rises, and numbers that disappear are the pattern
    the index looks for. 0 = sounds the same; 100 = a different company once the script ends.
    """
    if not prep or not qa or qa["words"] < 40:
        return None
    tone_drop = prep["tone"] - qa["tone"]                    # −2..2
    hedge_rise = qa["hedge"] - prep["hedge"]                 # per 100 words
    spec_drop = prep["specificity"] - qa["specificity"]      # per 100 words
    certainty_drop = prep["certainty"] - qa["certainty"]
    parts = {
        "tone": max(0.0, min(1.0, tone_drop / 1.0)),
        "hedging": max(0.0, min(1.0, hedge_rise / 3.0)),
        "specificity": max(0.0, min(1.0, spec_drop / 6.0)),
        "certainty": max(0.0, min(1.0, certainty_drop / 2.0)),
    }
    index = round(100 * (0.35 * parts["tone"] + 0.25 * parts["hedging"] + 0.3 * parts["specificity"] + 0.1 * parts["certainty"]))
    return {
        "index": index,
        "tone_drop": round(tone_drop, 3),
        "hedge_rise": round(hedge_rise, 2),
        "specificity_drop": round(spec_drop, 2),
        "certainty_drop": round(certainty_drop, 2),
        "parts": {k: round(v, 3) for k, v in parts.items()},
    }


def top_phrases(turns: list[dict], kind: str, roles=MGMT, n=8) -> list[dict]:
    counts: dict[str, int] = {}
    for t in turns:
        if t["role"] not in roles:
            continue
        for m in t.get("_marks", []):
            if m["k"] == kind:
                key = re.sub(r"\s+", " ", m["t"].lower().replace("’", "'"))
                counts[key] = counts.get(key, 0) + 1
    return [{"phrase": k, "n": v} for k, v in sorted(counts.items(), key=lambda kv: -kv[1])[:n]]


def avg(xs):
    xs = [x for x in xs if x is not None]
    return round(mean(xs), 3) if xs else None
