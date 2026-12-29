"""Cross-examination: did management answer the question it was asked?

Each exchange gets an evasion score from rules a reader can check, and the score always comes with the
reasons that produced it. No model is involved.
"""
from __future__ import annotations

import re

from . import linguistics as L

STOP = set("""a about above after again against all also am an and any are aren't as at be because been before being below
between both but by can can't cannot could couldn't did didn't do does doesn't doing don't down during each few for from
further had hadn't has hasn't have haven't having he her here hers herself him himself his how i i'm i've if in into is
isn't it it's its itself just let's me more most much my myself no nor not now of off on once only or other ought our ours
ourselves out over own same she should so some such than that that's the their theirs them themselves then there there's
these they they're this those through to too under until up very was wasn't we we're we've were weren't what what's when
where which while who whom why will with won't would wouldn't you your yours yourself thanks thank congratulations
congrats question quarter quarters call guys hi hey yes okay ok sure great maybe just kind sort lot think know give
talk talking little bit color help understand mean like get go going really one two three first second third fourth
year years last next said say says mentioned could please also versus came come comes able look looking wondering
wonder curious quick follow many million billion""".split())

_ASKS_NUMBER = re.compile(
    r"\bhow\s+(?:much|many|big|large)\b|\bwhat\s+(?:percentage|percent|share|portion|proportion|level|amount|size)\b|"
    r"\bquantify\b|\bdollar\s+(?:value|amount)\b|\bwhat\s+(?:is|was|were|are)\s+the\s+(?:\w+\s+){0,3}(?:rate|margin|number|amount|value|growth)\b|"
    r"\bwhat\s+should\s+we\s+(?:expect|model|assume)\b|\bsize\s+of\b|\bwhat\s+portion\b|\bby\s+how\s+much\b", re.I)
_ASKS_WHEN = re.compile(r"\bwhen\s+(?:do|does|will|would|should|can|could)\b|\bwhat\s+(?:is|'s)\s+the\s+timing\b|\bhow\s+long\b|\btimeline\b", re.I)
_YES_NO = re.compile(r"(?:^|[.?!]\s+)(?:are|is|was|were|do|does|did|will|would|can|could|have|has|should)\s+(?:you|we|they|there|it|any|the|customers|orders)\b", re.I)
_TIME_REF = re.compile(r"\b(?:q[1-4]|first|second|third|fourth|next)\s+(?:quarter|half)\b|\b(?:by|in|during|before|after)\s+(?:the\s+)?(?:end\s+of\s+)?(?:(?:19|20)\d\d|q[1-4]|january|february|march|april|may|june|july|august|september|october|november|december|next\s+year|this\s+year|the\s+(?:first|second|third|fourth)\s+(?:quarter|half))\b|\bwithin\s+\w+\s+(?:months|quarters|weeks)\b", re.I)
_DIRECT = re.compile(r"^\s*(?:yes|no|correct|that's right|that is right|not really|absolutely|nope|we did|we didn't|they were|it was|it wasn't|the orders were)\b", re.I)


def _stem(w: str) -> str:
    w = w.lower().replace("’", "'")
    for suf in ("ations", "ation", "ings", "ing", "ies", "ied", "es", "ed", "s", "ly"):
        if len(w) > len(suf) + 3 and w.endswith(suf):
            return w[: -len(suf)]
    return w


def _focus(q: str) -> list[tuple[str, str]]:
    """(stem, word as first written) for the content words of a question."""
    words = re.findall(r"[A-Za-z][A-Za-z'’\-]+", q)
    out, seen = [], set()
    for w in words:
        lw = w.lower()
        if lw in STOP or len(lw) < 4:
            continue
        s = _stem(lw)
        if s not in seen:
            seen.add(s)
            out.append((s, lw))
    return out


def focus_terms(q: str) -> list[str]:
    return [s for s, _ in _focus(q)]


def score(question: str, answer: str) -> dict:
    reasons: list[dict] = []
    pts = 0
    am = L.marks(answer)
    deflections = [m for m in am if m["k"] == "deflect"]
    numbers = [m for m in am if m["k"] == "number"]
    hedges = [m for m in am if m["k"] == "hedge"]
    positives = [m for m in am if m["k"] == "positive"]

    if deflections:
        p = min(50, 22 * len(deflections))
        pts += p
        reasons.append({"pts": p, "why": f"{len(deflections)} deflection phrase{'s' if len(deflections) > 1 else ''}",
                        "detail": ", ".join(f"“{d['t']}”" for d in deflections[:4])})

    asked_num = bool(_ASKS_NUMBER.search(question))
    asked_when = bool(_ASKS_WHEN.search(question))
    if asked_num:
        if numbers:
            pts -= 15
            reasons.append({"pts": -15, "why": "asked for a number and got one", "detail": ", ".join(n["t"] for n in numbers[:4])})
        else:
            pts += 30
            reasons.append({"pts": 30, "why": "asked for a number, none given", "detail": None})
    if asked_when:
        if _TIME_REF.search(answer):
            pts -= 10
            reasons.append({"pts": -10, "why": "asked when, and a time was given", "detail": _TIME_REF.search(answer).group(0)})
        else:
            pts += 25
            reasons.append({"pts": 25, "why": "asked when, no timeframe given", "detail": None})

    focus = _focus(question)
    terms = [s for s, _ in focus]
    word = dict(focus)
    astems = {_stem(w) for w in re.findall(r"[A-Za-z][A-Za-z'’\-]+", answer)}
    covered = [t for t in terms if t in astems or any(a.startswith(t) or t.startswith(a) for a in astems if len(a) >= 5 and len(t) >= 5)]
    coverage = len(covered) / len(terms) if terms else None
    if coverage is not None and len(terms) >= 3:
        if coverage < 0.25:
            pts += 20
            reasons.append({"pts": 20, "why": f"answer touches {len(covered)} of {len(terms)} terms in the question", "detail": ", ".join(word[t] for t in terms if t not in covered)[:120]})
        elif coverage < 0.45:
            pts += 10
            reasons.append({"pts": 10, "why": f"answer touches only {len(covered)} of {len(terms)} terms in the question", "detail": ", ".join(word[t] for t in terms if t not in covered)[:120]})

    yes_no = bool(_YES_NO.search(question)) and not asked_num
    direct = _DIRECT.search(answer)
    if yes_no and direct and not deflections:
        pts -= 10
        reasons.append({"pts": -10, "why": "straight yes/no answer", "detail": direct.group(0).strip()})
    elif yes_no and not direct and deflections:
        pts += 10
        reasons.append({"pts": 10, "why": "yes/no question, neither yes nor no", "detail": None})
    multi = len(re.findall(r"\?", question)) >= 2 or re.search(r",?\s+and\s+(?:what|how|when|why|where|which|whether|is|are|do|does|did|will)\b", question, re.I)
    if multi and deflections:
        pts += 10
        reasons.append({"pts": 10, "why": "part of a multi-part question refused", "detail": None})

    if not numbers and len(positives) >= 2 and (asked_num or yes_no or deflections):
        pts += 10
        reasons.append({"pts": 10, "why": "pivots to upbeat language instead", "detail": ", ".join(p["t"] for p in positives[:4])})
    if len(hedges) >= 3:
        pts += 5
        reasons.append({"pts": 5, "why": f"{len(hedges)} hedges", "detail": ", ".join(h["t"] for h in hedges[:4])})

    s = max(0, min(100, pts))
    verdict = "evaded" if s >= 55 else "partial" if s >= 30 else "answered"
    return {"score": s, "verdict": verdict, "reasons": reasons, "asked_number": asked_num, "asked_when": asked_when,
            "coverage": round(coverage, 2) if coverage is not None else None, "terms": [word[t] for t in terms]}


def examine(parsed: dict) -> list[dict]:
    out = []
    turns = parsed["turns"]
    for k, ex in enumerate(parsed["exchanges"]):
        q = turns[ex["q"]]
        ans = [turns[i] for i in ex["a"]]
        atext = "\n".join(a["text"] for a in ans)
        sc = score(q["text"], atext)
        out.append({
            "n": k + 1,
            "analyst": q["speaker"], "firm": q.get("firm"), "follow_up": ex["follow_up"],
            "q_turn": q["i"], "a_turns": [a["i"] for a in ans],
            "answered_by": sorted({a["speaker"] for a in ans}),
            "question": q["text"], "answer": atext,
            "q_cite": q["cite"], "a_cite": ans[0]["cite"] if len(ans) == 1 else f"{ans[0]['cite'].split('–')[0]}–{ans[-1]['cite'].split('–')[-1]}",
            **sc,
        })
    return out


def summary(items: list[dict]) -> dict:
    if not items:
        return {"n": 0, "evaded": 0, "partial": 0, "answered": 0, "mean": None}
    by = {v: sum(1 for x in items if x["verdict"] == v) for v in ("evaded", "partial", "answered")}
    return {"n": len(items), **by, "mean": round(sum(x["score"] for x in items) / len(items), 1)}
