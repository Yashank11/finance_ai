"""How hard did the market shake on each earnings day — measured against that stock's own normal day.

A 6% move means little for a stock that routinely moves 4%, and a lot for one that moves 1%. Each
reaction is expressed in sigmas of the 60 trading days before it. Timing matters: results released
after the close move the next session; before the open, the same day.
"""
from __future__ import annotations

import math
from bisect import bisect_left, bisect_right
from datetime import date
from statistics import pstdev


def _rets(closes: list[float]) -> list[float]:
    return [math.log(closes[i] / closes[i - 1]) for i in range(1, len(closes)) if closes[i - 1] > 0 and closes[i] > 0]


def quake(z: float | None) -> str | None:
    if z is None:
        return None
    a = abs(z)
    return "tremor" if a < 1 else "noticeable" if a < 2 else "strong" if a < 3 else "major"


def events(case: dict) -> list[dict]:
    prices = case.get("prices") or []
    if len(prices) < 70:
        return []
    days = [p["d"] for p in prices]
    closes = [p["c"] for p in prices]
    out = []
    for e in case.get("earnings") or []:
        d = e["date"]
        if e.get("eps_actual") is None:
            continue
        timing = e.get("timing", "unknown")
        if timing == "after":
            prior = bisect_right(days, d) - 1          # close on the release day
            react = prior + 1                           # next session
        elif timing in ("before", "during"):
            react = bisect_left(days, d)                # release-day session
            prior = react - 1
        else:                                           # unknown time: span both possible sessions
            prior = bisect_left(days, d) - 1
            react = prior + 2
        if prior < 61 or react >= len(days):
            continue
        r = closes[react] / closes[prior] - 1
        window = _rets(closes[prior - 60: prior + 1])
        sigma = pstdev(window) if len(window) > 20 else None
        span = react - prior
        z = (math.log(1 + r) / (sigma * math.sqrt(span))) if sigma else None
        drift_end = min(len(days) - 1, react + 5)
        drift = closes[drift_end] / closes[react] - 1 if drift_end > react else None
        vol = prices[react].get("v")
        base_v = [p.get("v") or 0 for p in prices[prior - 20: prior]]
        vol_x = (vol / (sum(base_v) / len(base_v))) if vol and base_v and sum(base_v) else None
        s = e.get("surprise_pct")
        flag = None
        if s is not None and r is not None:
            if s > 0 and r < 0:
                flag = "beat but fell"
            elif s < 0 and r > 0:
                flag = "missed but rose"
            elif s > 0 and r > 0:
                flag = "beat and rose"
            elif s < 0 and r < 0:
                flag = "missed and fell"
        out.append({
            "date": d, "timing": timing, "session": days[react], "prior_close": closes[prior], "close": closes[react],
            "move": round(r * 100, 2), "sigma": round(sigma * 100, 2) if sigma else None, "z": round(z, 2) if z is not None else None,
            "quake": quake(z), "drift5": round(drift * 100, 2) if drift is not None else None, "volume_x": round(vol_x, 1) if vol_x else None,
            "eps_est": e.get("eps_est"), "eps_actual": e.get("eps_actual"), "surprise_pct": s, "flag": flag,
        })
    return out


def summary(evts: list[dict]) -> dict:
    zs = [abs(e["z"]) for e in evts if e.get("z") is not None]
    beats = [e for e in evts if (e.get("surprise_pct") or 0) > 0]
    return {
        "n": len(evts),
        "mean_abs_z": round(sum(zs) / len(zs), 2) if zs else None,
        "beat_but_fell": sum(1 for e in evts if e.get("flag") == "beat but fell"),
        "beats": len(beats),
        "beat_reward": round(sum(e["move"] for e in beats) / len(beats), 2) if beats else None,
        "largest": max(evts, key=lambda e: abs(e["z"] or 0)) if evts else None,
    }


def upcoming(case: dict) -> dict | None:
    today = date.today().isoformat() if not case.get("fictional") else case["fetched_at"][:10]
    future = [e for e in case.get("earnings") or [] if e.get("eps_actual") is None and e["date"] >= today]
    if not future:
        return None
    e = min(future, key=lambda x: x["date"])
    evts = events(case)
    moves = [abs(x["move"]) for x in evts]
    return {**e, "typical_move": round(sum(moves) / len(moves), 2) if moves else None}
