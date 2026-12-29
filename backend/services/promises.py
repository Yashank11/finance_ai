"""The promise ledger: guidance management gave on one call, checked against what was later reported.

Extraction is rule-based (sentences with a forward-looking verb, a metric and a target), so every
promise comes with the sentence and page:line it was read from. Checking uses Yahoo's reported
quarters (or the demo's), never a model.
"""
from __future__ import annotations

import calendar
import re
from collections import Counter
from datetime import date

from . import transcript as T

METRICS = {
    "revenue": r"revenues?|net\s+sales|sales|top[\s-]line|turnover|total\s+income\s+from\s+operations",
    "gross_margin": r"gross\s+margins?",
    "op_margin": r"operating\s+margins?|ebit\s+margins?",
    "opex": r"operating\s+expenses?|opex|operating\s+costs?",
    "eps": r"(?:diluted\s+)?(?:eps|earnings\s+per\s+share)",
    "fcf": r"free\s+cash\s+flow",
    "op_income": r"operating\s+income|operating\s+profit",
}
LABEL = {"revenue": "Revenue", "gross_margin": "Gross margin", "op_margin": "Operating margin", "opex": "Operating expenses",
         "eps": "Diluted EPS", "fcf": "Free cash flow", "op_income": "Operating income"}
PCT_METRICS = {"gross_margin", "op_margin"}
FIELD = {"revenue": "revenue", "gross_margin": "gross_margin", "op_margin": "op_margin", "opex": "operating_expense",
         "eps": "diluted_eps", "fcf": "fcf", "op_income": "operating_income"}

_FWD = re.compile(r"\b(?:we|i)\s+(?:\w+\s+){0,3}?(?:expect|anticipate|forecast|project|guide|target|plan|intend|see)\w*\b|"
                  r"\bguidance\b|\boutlook\b|\bcommitted\s+to\b|\bon\s+track\s+to\b|\bwe\s+(?:will|should)\s+(?:be|deliver|reach|see|get)\b", re.I)
_PAST = re.compile(r"\b(?:was|were|came\s+in|grew|rose|fell|increased|decreased|declined|reached|totaled|totalled|delivered|ended)\b", re.I)
_ORD = {"first": 1, "second": 2, "third": 3, "fourth": 4, "1st": 1, "2nd": 2, "3rd": 3, "4th": 4, "q1": 1, "q2": 2, "q3": 3, "q4": 4}
_H_Q = re.compile(r"\b(?:for|in|during|through)\s+(?:the\s+)?(?:(first|second|third|fourth|1st|2nd|3rd|4th)\s+(?:fiscal\s+)?quarter|(q[1-4]))\b|\b(next|coming|current)\s+quarter\b", re.I)
_H_HALF = re.compile(r"\b(first|second)\s+half(?:\s+of\s+(?:fiscal\s+)?(?:year\s+)?(?:fy)?((?:19|20)\d\d))?|\b(h[12])(?:\s*(?:fy)?((?:19|20)\d\d))?\b", re.I)
_H_YEAR = re.compile(r"\b(?:full[\s-]year|fiscal\s+(?:year\s+)?((?:19|20)\d\d)|for\s+the\s+(?:fiscal\s+)?year|fy\s?((?:19|20)\d\d))\b", re.I)
_UNIT = r"(million|billion|thousand|crore|lakh|mn|bn|m|b|cr)\b"
_CUR = r"(?:\$|us\$|€|£|¥|₹|rs\.?|inr|usd|eur)?\s?"
_RANGE = re.compile(_CUR + r"(\d[\d,]*(?:\.\d+)?)\s*(?:" + _UNIT + r")?\s*(?:%|percent)?\s*(?:to|and|-|–|—|through)\s*" + _CUR + r"(\d[\d,]*(?:\.\d+)?)\s*(?:" + _UNIT + r"|(%|percent))?", re.I)
_PCT = re.compile(r"(?:(approximately|about|around|roughly|~|close\s+to|at\s+least|more\s+than|over|above|below|under)\s+)?(\d{1,2}(?:\.\d+)?)\s*(?:%|percent)", re.I)
_AMT = re.compile(r"(?:(approximately|about|around|roughly|~|at\s+least|more\s+than|over|above|below|under)\s+)?" + _CUR + r"(\d[\d,]*(?:\.\d+)?)\s*" + _UNIT, re.I)
_FLAT = re.compile(r"\b(?:roughly\s+|approximately\s+|broadly\s+|essentially\s+)?flat\b", re.I)
_POS = re.compile(r"\bpositive\b|\bbreak[\s-]?even\b", re.I)
_INLINE = re.compile(r"\bin\s+line\s+with\s+(?:the\s+)?(first|second|third|fourth|prior|last|previous|this)\s+quarter\b|\bsimilar\s+to\s+(?:the\s+)?(first|second|third|fourth|prior|last|previous|this)\s+quarter\b", re.I)
_UP = re.compile(r"\b(?:expand|improve|increase|grow|rise|recover|higher)\w*\b", re.I)
MULT = {"million": 1e6, "mn": 1e6, "m": 1e6, "billion": 1e9, "bn": 1e9, "b": 1e9, "thousand": 1e3, "crore": 1e7, "cr": 1e7, "lakh": 1e5}


# ---------------------------------------------------------------- calendar helpers

def _month_end(y: int, m: int) -> date:
    while m > 12:
        y, m = y + 1, m - 12
    while m < 1:
        y, m = y - 1, m + 12
    return date(y, m, calendar.monthrange(y, m)[1])


def _add_months(d: date, k: int) -> date:
    return _month_end(d.year, d.month + k)


def fy_end_month(case: dict) -> int:
    months = [int(a["period_end"][5:7]) for a in case.get("annual", []) if a.get("period_end")]
    return Counter(months).most_common(1)[0][0] if months else 12


def fq(d: date, fy_end: int) -> tuple[int, int]:
    """(fiscal quarter 1-4, fiscal year label = calendar year the fiscal year ends in)."""
    q = ((d.month - fy_end - 1) % 12) // 3 + 1
    fy = d.year if d.month <= fy_end else d.year + 1
    return q, fy


def quarter_name(d: date, fy_end: int) -> str:
    q, fy = fq(d, fy_end)
    return f"Q{q} FY{fy}"


def _fy_quarters(fy: int, fy_end: int) -> list[date]:
    end = _month_end(fy, fy_end)
    return [_add_months(end, -9), _add_months(end, -6), _add_months(end, -3), end]


# ---------------------------------------------------------------- extraction

def _metric_in(sentence: str) -> list[tuple[str, int, int]]:
    hits = []
    for k, rx in METRICS.items():
        for m in re.finditer(r"\b(?:" + rx + r")\b", sentence, re.I):
            hits.append((k, m.start(), m.end()))
    # "operating income" also contains no "revenue"; prefer the longest non-overlapping hits
    hits.sort(key=lambda h: (h[1], -(h[2] - h[1])))
    out, last_end = [], -1
    for h in hits:
        if h[1] >= last_end:
            out.append(h)
            last_end = h[2]
    return out


def _horizon(sentence: str, reported: date, fy_end: int):
    m = _H_Q.search(sentence)
    if m:
        if m.group(3):
            word = m.group(3).lower()
            d = reported if word == "current" else _add_months(reported, 3)
            return {"kind": "quarter", "periods": [d], "label": quarter_name(d, fy_end)}
        o = _ORD[(m.group(1) or m.group(2)).lower()]
        for k in range(1, 5):
            d = _add_months(reported, 3 * k)
            if fq(d, fy_end)[0] == o:
                return {"kind": "quarter", "periods": [d], "label": quarter_name(d, fy_end)}
    m = _H_HALF.search(sentence)
    if m:
        which = (m.group(1) or m.group(3)).lower()
        half = 1 if which in ("first", "h1") else 2
        year = m.group(2) or m.group(4)
        rq, rfy = fq(reported, fy_end)
        fy = int(year) if year else (rfy if rq < (2 if half == 1 else 4) else rfy + 1)
        qs = _fy_quarters(fy, fy_end)
        periods = qs[:2] if half == 1 else qs[2:]
        return {"kind": "half", "periods": periods, "label": f"{'H1' if half == 1 else 'H2'} FY{fy}"}
    m = _H_YEAR.search(sentence)
    if m:
        year = m.group(1) or m.group(2)
        rq, rfy = fq(reported, fy_end)
        fy = int(year) if year else (rfy if rq < 4 else rfy + 1)
        return {"kind": "year", "periods": _fy_quarters(fy, fy_end), "label": f"FY{fy}"}
    return None


def _num(s: str) -> float:
    return float(s.replace(",", ""))


def _target(metric: str, clause: str, reported: date, fy_end: int):
    """What was promised, from the words after the metric."""
    pct = metric in PCT_METRICS
    m = _INLINE.search(clause)
    if m:
        word = (m.group(1) or m.group(2)).lower()
        if word in ("prior", "last", "previous", "this"):
            ref = reported
        else:
            o = _ORD[word]
            ref = next((_add_months(reported, -3 * k) for k in range(0, 4) if fq(_add_months(reported, -3 * k), fy_end)[0] == o), reported)
        return {"kind": "inline", "ref": ref, "text": m.group(0)}
    m = _RANGE.search(clause)
    if m:
        a, ua, b, ub, pb = _num(m.group(1)), (m.group(2) or "").lower(), _num(m.group(3)), (m.group(4) or "").lower(), m.group(5)
        if pct or pb:
            if pct and a < 100 and b < 100:
                return {"kind": "range", "lo": min(a, b), "hi": max(a, b), "unit": "%", "text": m.group(0)}
        else:
            unit = ub or ua
            mult = MULT.get(unit, 1.0)
            lo, hi = a * MULT.get(ua or unit, 1.0), b * mult
            if metric == "eps" and not unit:
                return {"kind": "range", "lo": min(lo, hi), "hi": max(lo, hi), "unit": "per share", "text": m.group(0)}
            if unit and metric != "eps":
                return {"kind": "range", "lo": min(lo, hi), "hi": max(lo, hi), "unit": "amount", "text": m.group(0)}
    if pct:
        m = _PCT.search(clause)
        if m:
            q = (m.group(1) or "").lower()
            v = float(m.group(2))
            if q in ("at least", "more than", "over", "above"):
                return {"kind": "min", "target": v, "unit": "%", "text": m.group(0)}
            if q in ("below", "under"):
                return {"kind": "max", "target": v, "unit": "%", "text": m.group(0)}
            return {"kind": "approx", "target": v, "unit": "%", "text": m.group(0)}
    if metric == "fcf" and _POS.search(clause):
        return {"kind": "positive", "text": _POS.search(clause).group(0)}
    if _FLAT.search(clause):
        return {"kind": "flat", "basis": "yoy" if re.search(r"year[\s-]over[\s-]year|yoy", clause, re.I) else "qoq", "text": _FLAT.search(clause).group(0)}
    if not pct:
        m = _AMT.search(clause)
        if m and metric != "eps":
            q = (m.group(1) or "").lower()
            v = _num(m.group(2)) * MULT.get(m.group(3).lower(), 1.0)
            kind = "min" if q in ("at least", "more than", "over", "above") else "max" if q in ("below", "under") else "approx"
            return {"kind": kind, "target": v, "unit": "amount", "text": m.group(0)}
    if _UP.search(clause) and metric in PCT_METRICS:
        return {"kind": "up", "ref": reported, "text": _UP.search(clause).group(0)}
    return None


def extract(parsed: dict, meta: dict, fy_end: int) -> list[dict]:
    reported = date.fromisoformat(meta["quarter"])
    out = []
    for t in parsed["turns"]:
        if t["role"] not in ("ceo", "cfo", "exec", "ir"):
            continue
        context = None  # "For the fourth quarter, we expect X. We expect Y." — Y inherits the horizon
        for start, end in T.sentences(t["text"]):
            s = t["text"][start:end]
            h = _horizon(s, reported, fy_end)
            if h:
                context = h
            cues = [m.group(0).lower() for m in _FWD.finditer(s)]
            if not cues:
                continue
            if all(c in ("guidance", "outlook") for c in cues) and _PAST.search(s):
                continue  # "Gross margin was 40.4%, in line with our guidance" reports, it doesn't promise
            mets = _metric_in(s)
            for j, (metric, ms, me) in enumerate(mets):
                clause_end = mets[j + 1][1] if j + 1 < len(mets) else len(s)
                clause = s[me:clause_end]
                tgt = _target(metric, clause, reported, fy_end)
                if not tgt:
                    continue
                hz = h or context
                assumed = False
                if not hz:
                    d = _add_months(reported, 3)
                    hz, assumed = {"kind": "quarter", "periods": [d], "label": quarter_name(d, fy_end)}, True
                lr = T.span_lines(parsed["lines"], t["i"], start, end)
                out.append({
                    "metric": metric, "metric_label": LABEL[metric], **{k: v for k, v in tgt.items() if k != "ref"},
                    "ref": tgt["ref"].isoformat() if tgt.get("ref") else None,
                    "horizon": hz["label"], "horizon_kind": hz["kind"], "periods": [p.isoformat() for p in hz["periods"]],
                    "horizon_assumed": assumed,
                    "quote": s.strip(), "speaker": t["speaker"], "role": t["role"], "turn": t["i"],
                    "cite": T.cite(parsed["lines"], *lr) if lr else t["cite"], "lines": list(lr) if lr else None,
                    "made_in": meta["id"], "made_label": meta.get("label"), "call_date": meta.get("call_date"),
                })
    return out


# ---------------------------------------------------------------- checking

def _match_quarter(quarters: list[dict], d: date) -> dict | None:
    best = None
    for q in quarters:
        qd = date.fromisoformat(q["period_end"])
        gap = abs((qd - d).days)
        if gap <= 20 and (best is None or gap < best[0]):
            best = (gap, q)
    return best[1] if best else None


def _fmt(metric: str, v):
    if v is None:
        return "—"
    if metric in PCT_METRICS:
        return f"{v:.1f}%"
    if metric == "eps":
        return f"{v:.2f}"
    a = abs(v)
    s = f"{a / 1e9:.2f}bn" if a >= 1e9 else f"{a / 1e6:.0f}m" if a >= 1e6 else f"{a:,.0f}"
    return ("−" if v < 0 else "") + s


def check(p: dict, quarters: list[dict]) -> dict:
    metric, field = p["metric"], FIELD[p["metric"]]
    periods = [date.fromisoformat(x) for x in p["periods"]]
    found = [_match_quarter(quarters, d) for d in periods]
    latest = max((date.fromisoformat(q["period_end"]) for q in quarters), default=None)
    reported = [q for q in found if q is not None]
    missing = [d for d, q in zip(periods, found) if q is None]
    if missing and latest and max(missing) > latest:
        partial = None
        if reported and metric == "fcf" and p["kind"] == "positive":
            partial = " + ".join(f"{q['short']} {_fmt(metric, q.get(field))}" for q in reported)
        return {"status": "pending", "actual": None, "actual_label": partial and f"so far: {partial}", "note": f"{p['horizon']} not reported yet"}
    if missing:
        return {"status": "unverifiable", "actual": None, "actual_label": None, "note": "that period isn't in the reported data"}

    vals = [q.get(field) for q in reported]
    if any(v is None for v in vals):
        return {"status": "unverifiable", "actual": None, "actual_label": None, "note": f"{LABEL[metric].lower()} not reported for that period"}

    if metric in PCT_METRICS or metric == "eps" or len(vals) == 1:
        if metric in PCT_METRICS and len(reported) > 1:
            base = {"gross_margin": "gross_profit", "op_margin": "operating_income"}[metric]
            num_, den = [q.get(base) for q in reported], [q.get("revenue") for q in reported]
            actual = sum(num_) / sum(den) * 100 if all(x is not None for x in num_ + den) and sum(den) else None
        else:
            actual = vals[0] if len(vals) == 1 else sum(vals)
    else:
        actual = sum(vals)
    if actual is None:
        return {"status": "unverifiable", "actual": None, "actual_label": None, "note": "inputs missing"}
    label = _fmt(metric, actual)
    k = p["kind"]
    tol_pct = 0.5  # percentage points for margins
    if k == "range":
        lo, hi = p["lo"], p["hi"]
        st = "beat" if actual > hi else "kept" if actual >= lo else "broken"
        if metric == "opex":
            st = "beat" if actual < lo else "kept" if actual <= hi else "broken"
        return {"status": st, "actual": actual, "actual_label": label, "note": f"promised {_fmt(metric, lo)}–{_fmt(metric, hi)}"}
    if k in ("approx", "min", "max"):
        tgt = p["target"]
        if metric in PCT_METRICS:
            d = actual - tgt
            if k == "approx":
                st = "kept" if abs(d) <= tol_pct else "beat" if d > 0 else "broken"
            elif k == "min":
                st = "kept" if d >= 0 else "broken"
            else:
                st = "kept" if d <= 0 else "broken"
            return {"status": st, "actual": actual, "actual_label": label, "note": f"promised {'≈' if k == 'approx' else '≥' if k == 'min' else '≤'}{tgt:g}% · {d:+.1f} pts"}
        rel = (actual - tgt) / abs(tgt) if tgt else 0
        if k == "approx":
            st = "kept" if abs(rel) <= 0.03 else ("beat" if rel > 0 else "broken")
            if metric == "opex":
                st = "kept" if abs(rel) <= 0.03 else ("beat" if rel < 0 else "broken")
        elif k == "min":
            st = "kept" if actual >= tgt else "broken"
        else:
            st = "kept" if actual <= tgt else "broken"
        return {"status": st, "actual": actual, "actual_label": label, "note": f"promised {'≈' if k == 'approx' else '≥' if k == 'min' else '≤'}{_fmt(metric, tgt)}"}
    if k == "positive":
        st = "kept" if actual > 0 else "broken"
        parts = " + ".join(f"{q['short']} {_fmt(metric, q.get(field))}" for q in reported) if len(reported) > 1 else label
        return {"status": st, "actual": actual, "actual_label": parts if len(reported) > 1 else label, "note": f"promised positive · total {label}"}
    if k == "flat" and len(reported) == 1:
        q = reported[0]
        idx = quarters.index(q)
        if p.get("basis") == "yoy":
            prev = next((x for x in quarters[:idx] if 330 <= (date.fromisoformat(q["period_end"]) - date.fromisoformat(x["period_end"])).days <= 400), None)
        else:
            prev = quarters[idx - 1] if idx > 0 else None
        if not prev or prev.get(field) in (None, 0):
            return {"status": "unverifiable", "actual": actual, "actual_label": label, "note": "no comparison quarter"}
        ch = (actual - prev[field]) / abs(prev[field]) * 100
        st = "kept" if abs(ch) <= 3 else "broken"
        return {"status": st, "actual": actual, "actual_label": f"{label} ({ch:+.1f}% {'y/y' if p.get('basis') == 'yoy' else 'q/q'})", "note": "promised roughly flat (±3%)"}
    if k in ("inline", "up"):
        ref = _match_quarter(quarters, date.fromisoformat(p["ref"])) if p.get("ref") else None
        if not ref or ref.get(field) is None:
            return {"status": "unverifiable", "actual": actual, "actual_label": label, "note": "reference quarter missing"}
        d = actual - ref[field]
        if k == "inline":
            tol = tol_pct if metric in PCT_METRICS else abs(ref[field]) * 0.03
            st = "kept" if abs(d) <= tol else ("beat" if d > 0 else "broken")
            return {"status": st, "actual": actual, "actual_label": label, "note": f"promised in line with {ref['short']} ({_fmt(metric, ref[field])})"}
        st = "kept" if d > 0 else "broken"
        return {"status": st, "actual": actual, "actual_label": label, "note": f"promised higher than {ref['short']} ({_fmt(metric, ref[field])})"}
    return {"status": "unverifiable", "actual": actual, "actual_label": label, "note": "couldn't evaluate"}


def _key(p):
    return (p["metric"], p["kind"], tuple(p["periods"]), p.get("lo"), p.get("hi"), p.get("target"), p.get("ref"))


def ledger(calls: list[tuple[dict, dict]], case: dict) -> dict:
    """calls: [(meta, parsed)] oldest first. Repeated promises are folded into one with a reaffirmation trail."""
    fy_end = fy_end_month(case)
    quarters = case.get("quarters", [])
    merged: dict[tuple, dict] = {}
    order = []
    for meta, parsed in calls:
        for p in extract(parsed, meta, fy_end):
            key = _key(p)
            if key in merged:
                if p["made_in"] not in [r["made_in"] for r in merged[key]["reaffirmed"]] and p["made_in"] != merged[key]["made_in"]:
                    merged[key]["reaffirmed"].append({"made_in": p["made_in"], "made_label": p["made_label"], "cite": p["cite"], "quote": p["quote"]})
                continue
            p["reaffirmed"] = []
            merged[key] = p
            order.append(key)
    items = [merged[k] for k in order]
    # Same metric and period, different number → later one revises the earlier.
    for i, p in enumerate(items):
        for q in items[:i]:
            if q["metric"] == p["metric"] and q["periods"] == p["periods"] and q["made_in"] != p["made_in"]:
                p["revises"] = q["made_in"]
    for i, p in enumerate(items):
        p["id"] = f"P{i + 1}"
        p.update(check(p, quarters))
    resolved = [p for p in items if p["status"] in ("kept", "beat", "broken")]
    kept = sum(1 for p in resolved if p["status"] in ("kept", "beat"))
    by_metric = {}
    for p in resolved:
        m = by_metric.setdefault(p["metric_label"], {"kept": 0, "broken": 0})
        m["kept" if p["status"] in ("kept", "beat") else "broken"] += 1
    return {
        "items": items,
        "fy_end_month": fy_end,
        "credibility": round(kept / len(resolved) * 100) if resolved else None,
        "counts": {s: sum(1 for p in items if p["status"] == s) for s in ("kept", "beat", "broken", "pending", "unverifiable")},
        "by_metric": by_metric,
    }
