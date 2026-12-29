"""Halcyon Robotics — a FICTIONAL company used to demonstrate every feature end to end.

Real companies' earnings-call transcripts are copyrighted and not freely available, so for real tickers
the user supplies the transcript. The original app instead had a model *invent* four quarters of calls
and attribute the quotes to real executives and real analysts. Here, the demo company, its people, its
analysts, its numbers and its share price are all made up, and say so.
"""
from __future__ import annotations

import math
import os
import random
from datetime import date, timedelta

from .market import enrich_quarters

TICKER = "HLCN.DEMO"
DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "demo", "halcyon")
M = 1_000_000

# period_end, revenue, gross profit, opex, operating income, net income, diluted EPS, OCF, FCF  ($m)
_Q = [
    ("2025-03-31", 296, 118.1, 104.1, 14.0, 9.0, 0.08, 5, -22),
    ("2025-06-30", 318, 129.1, 108.1, 21.0, 15.0, 0.13, 8, -18),
    ("2025-09-30", 341, 140.2, 113.2, 27.0, 20.0, 0.17, 2, -25),
    ("2025-12-31", 372, 155.1, 120.1, 35.0, 26.0, 0.22, -3, -30),
    ("2026-03-31", 389, 159.5, 129.5, 30.0, 22.5, 0.19, -10, -36),
    ("2026-06-30", 398, 160.0, 138.0, 22.0, 15.5, 0.13, -20, -41),
    ("2026-09-30", 417, 168.5, 143.5, 25.0, 18.0, 0.15, 6, -18),
]

_A = [  # fiscal years ($m except shares)
    dict(period_end="2023-12-31", revenue=772, gross_profit=300, sga=190, dep=28, ebit=40, net_income=24, total_assets=1040, current_assets=520,
         current_liabilities=260, receivables=105, ppe=240, long_term_debt=160, total_liabilities=520, retained_earnings=120, equity=520, shares=112e6, securities=60, ocf=30),
    dict(period_end="2024-12-31", revenue=1012, gross_profit=404, sga=248, dep=36, ebit=62, net_income=44, total_assets=1210, current_assets=610,
         current_liabilities=300, receivables=148, ppe=290, long_term_debt=210, total_liabilities=610, retained_earnings=164, equity=600, shares=115e6, securities=70, ocf=48),
    dict(period_end="2025-12-31", revenue=1327, gross_profit=542.5, sga=318, dep=41, ebit=97, net_income=70, total_assets=1480, current_assets=790,
         current_liabilities=395, receivables=262, ppe=350, long_term_debt=290, total_liabilities=800, retained_earnings=234, equity=680, shares=120e6, securities=40, ocf=12),
]

# date, EPS estimate, EPS actual, next-session move (None → let the random walk decide)
_E = [
    ("2025-05-07", 0.07, 0.08, 0.031),
    ("2025-08-06", 0.12, 0.13, 0.022),
    ("2025-11-05", 0.16, 0.17, 0.018),
    ("2026-02-11", 0.19, 0.22, 0.079),
    ("2026-05-06", 0.21, 0.19, -0.136),
    ("2026-08-05", 0.15, 0.13, -0.091),
    ("2026-11-04", 0.14, 0.15, -0.062),
    ("2027-02-10", 0.17, None, None),
]

TRANSCRIPTS = [  # file, quarter it reports on, call date
    ("q4-fy25.txt", "2025-12-31", "2026-02-11", "Q4 FY2025 call"),
    ("q1-fy26.txt", "2026-03-31", "2026-05-06", "Q1 FY2026 call"),
    ("q2-fy26.txt", "2026-06-30", "2026-08-05", "Q2 FY2026 call"),
    ("q3-fy26.txt", "2026-09-30", "2026-11-04", "Q3 FY2026 call"),
]


def _trading_days(start: date, end: date):
    d = start
    while d <= end:
        if d.weekday() < 5:
            yield d
        d += timedelta(days=1)


def _prices(end: date) -> list[dict]:
    """A seeded random walk with the post-earnings gaps the story needs (calls are after the close,
    so the reaction lands on the next trading session)."""
    rnd = random.Random(20260211)
    days = list(_trading_days(end - timedelta(days=730), end))
    gap_on: dict[date, float] = {}
    for d, _, _, move in _E:
        if move is None:
            continue
        nxt = next((x for x in days if x > date.fromisoformat(d)), None)
        if nxt:
            gap_on[nxt] = move
    p, out = 24.0, []
    for d in days:
        if d in gap_on:
            p *= 1 + gap_on[d]
            vol = rnd.uniform(4.5, 7.5)
        else:
            p *= math.exp(rnd.gauss(0.0006, 0.021))
            vol = rnd.uniform(1.2, 2.6)
        out.append({"d": d.isoformat(), "c": p, "v": int(vol * M)})
    scale = 33.4 / out[-1]["c"]  # land on a ~$4bn market cap
    return [{"d": x["d"], "c": round(x["c"] * scale, 2), "v": x["v"]} for x in out]


def load_case(today: date | None = None) -> dict:
    today = today or date(2026, 12, 22)
    quarters = []
    for pe, rev, gp, opex, op, ni, eps, ocf, fcf in _Q:
        d = date.fromisoformat(pe)
        quarters.append({
            "period_end": pe, "label": f"3 mo. to {d.day} {d:%b %Y}", "short": f"{d:%b} '{d:%y}",
            "revenue": rev * M, "gross_profit": gp * M, "operating_expense": opex * M, "operating_income": op * M,
            "net_income": ni * M, "diluted_eps": eps, "ocf": ocf * M, "fcf": fcf * M,
        })
    annual = [{k: (v * M if isinstance(v, (int, float)) and k not in ("shares",) else v) for k, v in a.items()} for a in _A]
    prices = _prices(today)
    price = prices[-1]["c"]
    earnings = [{"date": d, "time": "16:05", "timing": "after", "eps_est": est, "eps_actual": act,
                 "surprise_pct": round((act - est) / abs(est) * 100, 2) if act is not None else None} for d, est, act, _ in _E]
    ttm_eps = sum(q[6] for q in _Q[-4:])
    return {
        "ticker": TICKER,
        "fictional": True,
        "source": "Fictional demo data — Halcyon Robotics does not exist",
        "fetched_at": f"{today.isoformat()}T00:00:00+00:00",
        "profile": {
            "ticker": TICKER, "name": "Halcyon Robotics, Inc.", "exchange": "Fictional demo", "currency": "USD", "financial_currency": "USD",
            "sector": "Industrials", "industry": "Warehouse automation (fictional)", "country": "Nowhere (fictional)",
            "summary": "Halcyon Robotics is a fictional maker of autonomous mobile robots and fleet software for warehouses, invented to demonstrate "
                       "Tell end to end. Its executives, analysts, numbers and share price are made up.",
            "employees": 2140, "market_cap": round(price * 120e6), "price": price, "trailing_pe": round(price / ttm_eps, 1), "forward_pe": None, "website": None,
        },
        "quarters": enrich_quarters(quarters),
        "annual": annual,
        "prices": prices,
        "earnings": earnings,
        "estimates": {
            "revenue": {"0q": {"avg": 446 * M, "low": 430 * M, "high": 462 * M, "analysts": 9, "year_ago": 372 * M}},
            "eps": {"0q": {"avg": 0.17, "low": 0.14, "high": 0.2, "analysts": 9, "year_ago": 0.22}},
        },
        "news": [],
        "gaps": ["fictional company — no news coverage"],
    }


def transcripts() -> list[dict]:
    out = []
    for fname, quarter, call_date, label in TRANSCRIPTS:
        with open(os.path.join(DIR, fname), encoding="utf-8") as f:
            out.append({"id": fname.replace(".txt", ""), "label": label, "quarter": quarter, "call_date": call_date, "text": f.read(), "fictional": True})
    return out


def snapshot(case: dict) -> dict:
    """The fictional company's own line-up row, computed the way Yahoo states its ratios:
    margins over the last four quarters, growth as the latest quarter against a year earlier."""
    q = case["quarters"][-4:]
    rev = sum(x["revenue"] for x in q)

    def ttm(k):
        return round(sum(x[k] for x in q) / rev * 100, 2) if rev else None

    a = case["annual"][-1]
    prof = case["profile"]
    px = case["prices"]
    year_ago = next((p["c"] for p in px if p["d"] >= _shift_year(px[-1]["d"])), None)
    return {
        "ticker": case["ticker"], "name": prof["name"], "currency": prof["currency"], "exchange": prof["exchange"],
        "country": prof["country"], "market_cap": prof["market_cap"], "price": prof["price"], "revenue": rev,
        "revenue_growth": case["quarters"][-1].get("yoy"), "gross_margin": ttm("gross_profit"),
        "op_margin": ttm("operating_income"), "net_margin": ttm("net_income"),
        "roe": round(sum(x["net_income"] for x in q) / a["equity"] * 100, 2) if a.get("equity") else None,
        "trailing_pe": prof.get("trailing_pe"), "forward_pe": None, "debt_to_equity": None,
        "fcf": sum(x["fcf"] for x in q), "industry_key": None, "industry": prof["industry"],
        "year_change": round((px[-1]["c"] / year_ago - 1) * 100, 2) if year_ago else None,
    }


def _shift_year(d: str) -> str:
    return f"{int(d[:4]) - 1}{d[4:]}"
