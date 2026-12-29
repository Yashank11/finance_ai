"""Next-quarter scenarios, calibrated on the company's own history rather than made-up assumptions.

Sequential mode draws quarter-on-quarter growth from the mean and spread of recent quarters;
seasonal mode grows the same quarter last year by a draw from recent year-on-year growth.
Margins are drawn the same way. The result is compared with management's guidance (from the promise
ledger) and analysts' consensus (from Yahoo).
"""
from __future__ import annotations

from datetime import date
from statistics import mean, pstdev, stdev

import numpy as np

from .promises import _add_months


# A handful of quarters understates how wrong a forecast can be, so growth is drawn from a Student-t
# (fatter tails when there is less history) with a minimum spread in percentage points.
SPREAD_FLOOR = {"sequential": 3.0, "seasonal": 4.0}


def _hist(qs, key, n=8):
    return [q[key] for q in qs[-n:] if q.get(key) is not None]


def run(case: dict, guidance: dict | None = None, growth_shift: float = 0.0, vol_mult: float = 1.0, margin_shift: float = 0.0,
        mode: str = "sequential", n: int = 20000, seed: int = 7) -> dict:
    qs = [q for q in case.get("quarters", []) if q.get("revenue") is not None]
    if len(qs) < 3:
        return {"available": False, "why": "Needs at least three reported quarters of revenue."}
    last = qs[-1]
    target = _add_months(date.fromisoformat(last["period_end"]), 3)
    rng = np.random.default_rng(seed)  # local generator: no global state, same inputs → same answer

    if mode == "seasonal":
        yoys = _hist(qs, "yoy")
        d = target
        base = next((q for q in qs if 330 <= (d - date.fromisoformat(q["period_end"])).days <= 400), None)
        if len(yoys) < 2 or not base:
            mode = "sequential"
        else:
            mu, sd = mean(yoys), max(stdev(yoys), SPREAD_FLOOR["seasonal"])
            g = (mu + growth_shift + sd * vol_mult * rng.standard_t(max(2, len(yoys) - 1), n)) / 100
            rev = base["revenue"] * (1 + g)
            basis = {"mode": "seasonal", "from": base["short"], "mean": round(mu, 2), "sd": round(sd, 2), "n": len(yoys), "floor": SPREAD_FLOOR["seasonal"], "dist": f"Student-t, {max(2, len(yoys) - 1)} degrees of freedom"}
    if mode == "sequential":
        qoqs = _hist(qs, "qoq")
        if len(qoqs) < 2:
            return {"available": False, "why": "Not enough consecutive quarters to measure growth."}
        mu, sd = mean(qoqs), max(stdev(qoqs), SPREAD_FLOOR["sequential"])
        g = (mu + growth_shift + sd * vol_mult * rng.standard_t(max(2, len(qoqs) - 1), n)) / 100
        rev = last["revenue"] * (1 + g)
        basis = {"mode": "sequential", "from": last["short"], "mean": round(mu, 2), "sd": round(sd, 2), "n": len(qoqs), "floor": SPREAD_FLOOR["sequential"], "dist": f"Student-t, {max(2, len(qoqs) - 1)} degrees of freedom"}

    oms = _hist(qs, "op_margin")
    gms = _hist(qs, "gross_margin")
    om = rng.normal((mean(oms) if oms else 0) + margin_shift, max(pstdev(oms), 0.5) if len(oms) > 1 else 2.0, n) / 100 if oms else None
    gm = rng.normal(mean(gms) + margin_shift, max(pstdev(gms), 0.3) if len(gms) > 1 else 1.0, n) / 100 if gms else None
    op = rev * om if om is not None else None

    pct = lambda a: {str(p): float(np.percentile(a, p)) for p in (5, 25, 50, 75, 95)}
    hist_counts, edges = np.histogram(rev, bins=36)
    out = {
        "available": True,
        "target": target.isoformat(),
        "target_short": f"{target:%b} '{target:%y}",
        "basis": basis,
        "params": {"growth_shift": growth_shift, "vol_mult": vol_mult, "margin_shift": margin_shift, "n": n, "seed": seed},
        "revenue": pct(rev),
        "op_income": pct(op) if op is not None else None,
        "gross_margin": pct(gm * 100) if gm is not None else None,
        "p_loss": round(float((op < 0).mean()) * 100, 1) if op is not None else None,
        "histogram": {"counts": hist_counts.tolist(), "edges": edges.tolist()},
        "history": [{"short": q["short"], "revenue": q["revenue"], "op_margin": q.get("op_margin")} for q in qs[-8:]],
        "margins": {"op_mean": round(mean(oms), 2) if oms else None, "gm_mean": round(mean(gms), 2) if gms else None},
    }
    est = ((case.get("estimates") or {}).get("revenue") or {}).get("0q")
    if est and est.get("avg"):
        out["consensus"] = {**est, "p_above": round(float((rev >= est["avg"]).mean()) * 100, 1)}
    if guidance and guidance.get("lo") is not None:
        lo, hi = guidance["lo"], guidance["hi"]
        out["guidance"] = {"lo": lo, "hi": hi, "made_in": guidance.get("made_in"), "cite": guidance.get("cite"),
                           "p_within": round(float(((rev >= lo) & (rev <= hi)).mean()) * 100, 1),
                           "p_below": round(float((rev < lo).mean()) * 100, 1),
                           "p_above": round(float((rev > hi).mean()) * 100, 1)}
    return out
