"""Forensic accounting scores from the annual statements, with every input shown.

  Piotroski F-score (0-9)  — nine pass/fail tests of profitability, leverage and efficiency
  Altman Z-score           — bankruptcy-risk discriminant (Z for manufacturers, Z'' otherwise;
                             not meaningful for banks and insurers)
  Beneish M-score          — earnings-manipulation screen (8 variables; above −1.78 is flagged)
  Accruals and cash conversion — how much of the profit arrived as cash

A test whose inputs Yahoo doesn't report is shown as "no data", never as a pass or a fail.
"""
from __future__ import annotations

MANUFACTURING = {"Industrials", "Basic Materials", "Energy", "Consumer Cyclical", "Consumer Defensive", "Utilities"}
FINANCIAL = {"Financial Services", "Financial"}


def _d(a, b):
    return a / b if a is not None and b not in (None, 0) else None


def piotroski(cur: dict, prev: dict) -> dict:
    roa, roa_p = _d(cur.get("net_income"), cur.get("total_assets")), _d(prev.get("net_income"), prev.get("total_assets"))
    cr, cr_p = _d(cur.get("current_assets"), cur.get("current_liabilities")), _d(prev.get("current_assets"), prev.get("current_liabilities"))
    lev, lev_p = _d(cur.get("long_term_debt"), cur.get("total_assets")), _d(prev.get("long_term_debt"), prev.get("total_assets"))
    gm, gm_p = _d(cur.get("gross_profit"), cur.get("revenue")), _d(prev.get("gross_profit"), prev.get("revenue"))
    at, at_p = _d(cur.get("revenue"), cur.get("total_assets")), _d(prev.get("revenue"), prev.get("total_assets"))

    def t(name, group, ok, detail):
        return {"test": name, "group": group, "pass": ok, "detail": detail}

    def cmp(a, b, better="up"):
        if a is None or b is None:
            return None
        return a > b if better == "up" else a < b

    def pct(x):
        return f"{x * 100:.1f}%" if x is not None else "n/a"

    ni, ocf = cur.get("net_income"), cur.get("ocf")
    tests = [
        t("Positive net income", "Profitability", None if ni is None else ni > 0, f"ROA {pct(roa)}"),
        t("Positive operating cash flow", "Profitability", None if ocf is None else ocf > 0, "OCF " + (f"{ocf / 1e6:,.0f}m" if ocf is not None else "n/a")),
        t("Return on assets improved", "Profitability", cmp(roa, roa_p), f"{pct(roa_p)} → {pct(roa)}"),
        t("Cash flow exceeds profit", "Profitability", None if ocf is None or ni is None else ocf > ni, "OCF vs net income"),
        t("Long-term leverage fell", "Leverage & liquidity", cmp(lev, lev_p, "down") if lev is not None and lev_p is not None else (True if cur.get("long_term_debt") in (0, None) and prev.get("long_term_debt") in (0, None) and cur.get("total_assets") else None), f"{pct(lev_p)} → {pct(lev)} of assets"),
        t("Current ratio improved", "Leverage & liquidity", cmp(cr, cr_p), f"{cr_p:.2f} → {cr:.2f}" if cr is not None and cr_p is not None else "n/a"),
        t("No new shares issued", "Leverage & liquidity", None if cur.get("shares") is None or prev.get("shares") is None else cur["shares"] <= prev["shares"] * 1.005,
          f"{prev['shares'] / 1e6:,.1f}m → {cur['shares'] / 1e6:,.1f}m" if cur.get("shares") and prev.get("shares") else "n/a"),
        t("Gross margin improved", "Efficiency", cmp(gm, gm_p), f"{pct(gm_p)} → {pct(gm)}"),
        t("Asset turnover improved", "Efficiency", cmp(at, at_p), f"{at_p:.2f}x → {at:.2f}x" if at is not None and at_p is not None else "n/a"),
    ]
    known = [x for x in tests if x["pass"] is not None]
    score = sum(1 for x in known if x["pass"])
    return {"score": score, "of": len(known), "tests": tests,
            "reading": None if len(known) < 6 else "strong" if score >= 7 else "weak" if score <= 3 else "middling"}


def altman(cur: dict, sector: str | None, market_cap: float | None) -> dict:
    if sector in FINANCIAL:
        return {"applicable": False, "why": "Altman Z isn't meaningful for banks and insurers, whose balance sheets are mostly financial assets."}
    ta, tl = cur.get("total_assets"), cur.get("total_liabilities")
    wc = (cur["current_assets"] - cur["current_liabilities"]) if cur.get("current_assets") is not None and cur.get("current_liabilities") is not None else None
    x1, x2, x3 = _d(wc, ta), _d(cur.get("retained_earnings"), ta), _d(cur.get("ebit"), ta)
    manuf = sector in MANUFACTURING
    if manuf:
        x4 = _d(market_cap, tl)
        x5 = _d(cur.get("revenue"), ta)
        comps = [("Working capital / assets", x1, 1.2), ("Retained earnings / assets", x2, 1.4), ("EBIT / assets", x3, 3.3),
                 ("Market value of equity / liabilities", x4, 0.6), ("Sales / assets", x5, 1.0)]
        safe, distress, model = 2.99, 1.81, "Z (manufacturers)"
    else:
        x4 = _d(cur.get("equity"), tl)
        comps = [("Working capital / assets", x1, 6.56), ("Retained earnings / assets", x2, 3.26), ("EBIT / assets", x3, 6.72),
                 ("Book equity / liabilities", x4, 1.05)]
        safe, distress, model = 2.6, 1.1, "Z'' (non-manufacturers)"
    if any(v is None for _, v, _ in comps):
        missing = [n for n, v, _ in comps if v is None]
        return {"applicable": True, "score": None, "model": model, "why": "missing: " + ", ".join(missing),
                "components": [{"name": n, "value": v, "weight": w, "contrib": None} for n, v, w in comps]}
    z = sum(v * w for _, v, w in comps)
    zone = "safe" if z > safe else "grey" if z >= distress else "distress"
    return {"applicable": True, "score": round(z, 2), "model": model, "zone": zone, "safe": safe, "distress": distress,
            "components": [{"name": n, "value": round(v, 4), "weight": w, "contrib": round(v * w, 3)} for n, v, w in comps]}


BENEISH = [
    ("DSRI", "Receivables vs sales", 0.92, "Receivables growing faster than sales"),
    ("GMI", "Gross-margin index", 0.528, "Margins deteriorating"),
    ("AQI", "Asset-quality index", 0.404, "More costs being capitalised"),
    ("SGI", "Sales-growth index", 0.892, "Fast growth (pressure to keep it up)"),
    ("DEPI", "Depreciation index", 0.115, "Depreciation slowing"),
    ("SGAI", "SG&A index", -0.172, "Overheads rising vs sales"),
    ("TATA", "Total accruals / assets", 4.679, "Profit not backed by cash"),
    ("LVGI", "Leverage index", -0.327, "Leverage rising"),
]


def beneish(cur: dict, prev: dict) -> dict:
    def r(a, b):
        return _d(a, b)

    v: dict[str, float | None] = {}
    v["DSRI"] = _d(r(cur.get("receivables"), cur.get("revenue")), r(prev.get("receivables"), prev.get("revenue")))
    gm_c, gm_p = r(cur.get("gross_profit"), cur.get("revenue")), r(prev.get("gross_profit"), prev.get("revenue"))
    v["GMI"] = _d(gm_p, gm_c)

    def soft(y):
        if None in (y.get("current_assets"), y.get("ppe"), y.get("total_assets")):
            return None
        return 1 - (y["current_assets"] + y["ppe"] + (y.get("securities") or 0)) / y["total_assets"]

    v["AQI"] = _d(soft(cur), soft(prev))
    v["SGI"] = _d(cur.get("revenue"), prev.get("revenue"))

    def deprate(y):
        if y.get("dep") is None or y.get("ppe") is None:
            return None
        return _d(y["dep"], y["dep"] + y["ppe"])

    v["DEPI"] = _d(deprate(prev), deprate(cur))
    v["SGAI"] = _d(r(cur.get("sga"), cur.get("revenue")), r(prev.get("sga"), prev.get("revenue")))
    v["TATA"] = _d(cur["net_income"] - cur["ocf"], cur.get("total_assets")) if cur.get("net_income") is not None and cur.get("ocf") is not None else None

    def lev(y):
        if None in (y.get("current_liabilities"), y.get("total_assets")):
            return None
        return _d(y["current_liabilities"] + (y.get("long_term_debt") or 0), y["total_assets"])

    v["LVGI"] = _d(lev(cur), lev(prev))
    missing = [k for k, x in v.items() if x is None]
    if len(missing) > 2 or "TATA" in missing or "DSRI" in missing:
        return {"score": None, "why": "missing inputs: " + ", ".join(missing), "components": [{"key": k, "name": n, "value": v[k], "weight": w, "contrib": None, "meaning": m} for k, n, w, m in BENEISH]}
    neutral = {k: (0.0 if k == "TATA" else 1.0) for k in missing}
    vals = {k: (x if x is not None else neutral[k]) for k, x in v.items()}
    m = -4.84 + sum(w * vals[k] for k, _, w, _ in BENEISH)
    comps = []
    for k, n, w, meaning in BENEISH:
        base = 0.0 if k == "TATA" else 1.0
        comps.append({"key": k, "name": n, "value": round(vals[k], 4), "weight": w, "contrib": round(w * vals[k], 3),
                      "pressure": round(w * (vals[k] - base), 3), "meaning": meaning, "assumed": k in missing})
    return {"score": round(m, 2), "threshold": -1.78, "flagged": m > -1.78, "components": comps,
            "assumed_neutral": missing}


def run(case: dict) -> dict:
    ann = sorted(case.get("annual", []), key=lambda a: a["period_end"])
    sector = (case.get("profile") or {}).get("sector")
    mcap = (case.get("profile") or {}).get("market_cap")
    if not ann:
        return {"available": False, "why": "No annual statements from Yahoo for this company."}
    cur = ann[-1]
    out = {"available": True, "year": cur["period_end"], "prev_year": ann[-2]["period_end"] if len(ann) > 1 else None,
           "altman": altman(cur, sector, mcap)}
    if len(ann) > 1:
        prev = ann[-2]
        out["piotroski"] = piotroski(cur, prev)
        out["beneish"] = beneish(cur, prev)
        avg_ta = (cur["total_assets"] + prev["total_assets"]) / 2 if cur.get("total_assets") and prev.get("total_assets") else None
    else:
        out["piotroski"] = {"score": None, "why": "needs two years"}
        out["beneish"] = {"score": None, "why": "needs two years"}
        avg_ta = cur.get("total_assets")
    ni, ocf = cur.get("net_income"), cur.get("ocf")
    out["accruals"] = round((ni - ocf) / avg_ta * 100, 2) if ni is not None and ocf is not None and avg_ta else None
    out["cash_conversion"] = round(ocf / ni, 2) if ni and ocf is not None and ni > 0 else None
    # The same scores for each earlier year, so the trend is visible.
    hist = []
    for i in range(1, len(ann)):
        b = beneish(ann[i], ann[i - 1])
        p = piotroski(ann[i], ann[i - 1])
        a = altman(ann[i], sector, mcap if i == len(ann) - 1 else None)
        hist.append({"year": ann[i]["period_end"], "beneish": b.get("score"), "piotroski": p.get("score"), "altman": a.get("score") if a.get("applicable") else None})
    out["history"] = hist
    # Receivables vs revenue growth, the most common first sign of trouble.
    if len(ann) > 1 and ann[-1].get("receivables") and ann[-2].get("receivables") and ann[-1].get("revenue") and ann[-2].get("revenue"):
        out["receivables_growth"] = round((ann[-1]["receivables"] / ann[-2]["receivables"] - 1) * 100, 1)
        out["revenue_growth"] = round((ann[-1]["revenue"] / ann[-2]["revenue"] - 1) * 100, 1)
    return out
