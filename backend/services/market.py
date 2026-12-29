"""Observed market data from Yahoo Finance (via yfinance). No language model touches anything here.

Rules the original code broke and this module keeps:
  * a missing value stays missing (None) — it is never turned into 0, which produced 0% margins and
    absurd growth rates;
  * quarters are labelled by their actual period end ("3 mo. to 31 Oct 2026"), not renamed Q1..Q4;
  * growth is computed only when both quarters exist (the original hard-coded the first one to 15%).
"""
from __future__ import annotations

import json
import logging
import math
import os
import re
import threading
import time
from datetime import datetime, timezone

import yfinance as yf

from . import net

log = logging.getLogger("tell.market")

DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data")
CACHE_DIR = os.path.join(DATA_DIR, "cache")
TTL = 6 * 3600
_mem: dict[str, tuple[float, dict]] = {}
_locks: dict[str, threading.Lock] = {}
_glock = threading.Lock()


# ---------------------------------------------------------------- helpers

def num(v):
    """float or None; NaN/inf/garbage → None."""
    try:
        if v is None:
            return None
        if hasattr(v, "item"):
            v = v.item()
        f = float(v)
        return f if math.isfinite(f) else None
    except (TypeError, ValueError):
        return None


def _row(df, *names):
    """Series for the first row name present, else None."""
    if df is None or getattr(df, "empty", True):
        return None
    for n in names:
        if n in df.index:
            return df.loc[n]
    return None


def _at(series, col):
    if series is None:
        return None
    try:
        return num(series.get(col))
    except Exception:
        return None


def _ratio(a, b, scale=100.0):
    return round(a / b * scale, 2) if a is not None and b not in (None, 0) else None


def _growth(cur, prev):
    return round((cur - prev) / abs(prev) * 100, 2) if cur is not None and prev not in (None, 0) else None


def period_label(d: datetime) -> tuple[str, str]:
    return f"3 mo. to {d.day} {d:%b %Y}", f"{d:%b} '{d:%y}"


def ticker_key(t: str) -> str:
    return re.sub(r"[^A-Z0-9.\-^=]", "", t.strip().upper())


# ---------------------------------------------------------------- search

def search(q: str, limit: int = 8) -> list[dict]:
    try:
        with net.YF_LOCK:
            quotes = yf.Search(q, max_results=limit, news_count=0, session=net.yf_session()).quotes
    except Exception as e:
        log.warning("search failed: %s", e)
        return []
    out = []
    for r in quotes:
        if r.get("quoteType") not in ("EQUITY",):
            continue
        out.append({
            "symbol": r.get("symbol"),
            "name": r.get("longname") or r.get("shortname") or r.get("symbol"),
            "exchange": r.get("exchDisp") or r.get("exchange"),
            "sector": r.get("sectorDisp") or r.get("sector"),
            "industry": r.get("industryDisp") or r.get("industry"),
        })
    return out


# ---------------------------------------------------------------- statements

def _quarters(t, gaps: list) -> list[dict]:
    try:
        inc = t.quarterly_income_stmt
    except Exception as e:
        gaps.append(f"quarterly income statement unavailable ({type(e).__name__})")
        return []
    try:
        cf = t.quarterly_cashflow
    except Exception:
        cf = None
    if inc is None or inc.empty:
        gaps.append("no quarterly income statement")
        return []
    rev = _row(inc, "Total Revenue", "Operating Revenue", "Revenue")
    gp = _row(inc, "Gross Profit")
    op = _row(inc, "Operating Income", "EBIT")
    opex = _row(inc, "Operating Expense", "Total Operating Expenses")
    ni = _row(inc, "Net Income", "Net Income Common Stockholders")
    eps = _row(inc, "Diluted EPS", "Basic EPS")
    ocf = _row(cf, "Operating Cash Flow")
    fcf = _row(cf, "Free Cash Flow")
    cols = sorted(inc.columns)  # oldest → newest
    out = []
    for c in cols:
        d = c.to_pydatetime() if hasattr(c, "to_pydatetime") else datetime.fromisoformat(str(c)[:10])
        label, short = period_label(d)
        q = {
            "period_end": d.strftime("%Y-%m-%d"),
            "label": label,
            "short": short,
            "revenue": _at(rev, c),
            "gross_profit": _at(gp, c),
            "operating_income": _at(op, c),
            "operating_expense": _at(opex, c),
            "net_income": _at(ni, c),
            "diluted_eps": _at(eps, c),
            "ocf": _at(ocf, c) if ocf is not None and c in ocf.index else None,
            "fcf": _at(fcf, c) if fcf is not None and c in fcf.index else None,
        }
        out.append(q)
    # Drop quarters where Yahoo has nothing useful at all.
    out = [q for q in out if any(q[k] is not None for k in ("revenue", "net_income", "operating_income"))]
    return enrich_quarters(out)


def enrich_quarters(qs: list[dict]) -> list[dict]:
    for i, q in enumerate(qs):
        r = q.get("revenue")
        q["gross_margin"] = _ratio(q.get("gross_profit"), r)
        q["op_margin"] = _ratio(q.get("operating_income"), r)
        q["net_margin"] = _ratio(q.get("net_income"), r)
        q["qoq"] = _growth(r, qs[i - 1].get("revenue")) if i > 0 else None
        # Year-over-year: the quarter whose period end is ~12 months earlier.
        d = datetime.fromisoformat(q["period_end"])
        prev = next((p for p in qs[:i] if 330 <= (d - datetime.fromisoformat(p["period_end"])).days <= 400), None)
        q["yoy"] = _growth(r, prev.get("revenue")) if prev else None
    return qs


ANNUAL_ROWS = {
    "revenue": ("Total Revenue", "Operating Revenue"),
    "gross_profit": ("Gross Profit",),
    "sga": ("Selling General And Administration", "Selling General And Administrative"),
    "dep": ("Reconciled Depreciation", "Depreciation And Amortization", "Depreciation Amortization Depletion"),
    "ebit": ("EBIT", "Operating Income"),
    "net_income": ("Net Income", "Net Income Common Stockholders"),
}
BALANCE_ROWS = {
    "total_assets": ("Total Assets",),
    "current_assets": ("Current Assets",),
    "current_liabilities": ("Current Liabilities",),
    "receivables": ("Accounts Receivable", "Receivables"),
    "ppe": ("Net PPE",),
    "long_term_debt": ("Long Term Debt", "Long Term Debt And Capital Lease Obligation"),
    "total_liabilities": ("Total Liabilities Net Minority Interest", "Total Liabilities"),
    "retained_earnings": ("Retained Earnings",),
    "equity": ("Stockholders Equity", "Common Stock Equity"),
    "shares": ("Ordinary Shares Number", "Share Issued"),
    "securities": ("Other Short Term Investments", "Available For Sale Securities"),
}


def _annual(t, gaps: list) -> list[dict]:
    try:
        inc, bs, cf = t.income_stmt, t.balance_sheet, t.cashflow
    except Exception as e:
        gaps.append(f"annual statements unavailable ({type(e).__name__})")
        return []
    if inc is None or inc.empty or bs is None or bs.empty:
        gaps.append("annual statements incomplete")
        return []
    rows = {k: _row(inc, *v) for k, v in ANNUAL_ROWS.items()}
    rows.update({k: _row(bs, *v) for k, v in BALANCE_ROWS.items()})
    rows["ocf"] = _row(cf, "Operating Cash Flow")
    out = []
    for c in sorted(set(inc.columns) & set(bs.columns)):
        d = c.to_pydatetime() if hasattr(c, "to_pydatetime") else datetime.fromisoformat(str(c)[:10])
        y = {"period_end": d.strftime("%Y-%m-%d")}
        for k, s in rows.items():
            y[k] = _at(s, c) if s is not None and c in s.index else None
        if y["revenue"] is not None or y["total_assets"] is not None:
            out.append(y)
    return out


# ---------------------------------------------------------------- prices, earnings, news

def _prices(t, gaps: list) -> list[dict]:
    try:
        h = t.history(period="2y", auto_adjust=True)
    except Exception as e:
        gaps.append(f"price history unavailable ({type(e).__name__})")
        return []
    if h is None or h.empty:
        gaps.append("no price history")
        return []
    out = []
    for idx, row in h.iterrows():
        c = num(row.get("Close"))
        if c is None:
            continue
        out.append({"d": idx.strftime("%Y-%m-%d"), "c": round(c, 4), "v": int(num(row.get("Volume")) or 0)})
    return out


def _earnings(t, gaps: list) -> list[dict]:
    try:
        ed = t.get_earnings_dates(limit=16)
    except Exception as e:
        gaps.append(f"earnings dates unavailable ({type(e).__name__})")
        return []
    if ed is None or ed.empty:
        gaps.append("no earnings dates")
        return []
    out = []
    for idx, row in ed.iterrows():
        ts = idx.to_pydatetime()
        hhmm = ts.hour * 60 + ts.minute
        timing = "after" if hhmm >= 16 * 60 else "before" if hhmm < 9 * 60 + 30 else "during"
        if hhmm == 0:
            timing = "unknown"
        out.append({
            "date": ts.strftime("%Y-%m-%d"),
            "time": ts.strftime("%H:%M"),
            "timing": timing,
            "eps_est": num(row.get("EPS Estimate")),
            "eps_actual": num(row.get("Reported EPS")),
            "surprise_pct": num(row.get("Surprise(%)")),
        })
    return sorted(out, key=lambda e: e["date"])


def _estimates(t) -> dict:
    out = {}
    for key, attr in (("revenue", "revenue_estimate"), ("eps", "earnings_estimate")):
        try:
            df = getattr(t, attr)
        except Exception:
            continue
        if df is None or df.empty:
            continue
        out[key] = {}
        for period, row in df.iterrows():
            out[key][str(period)] = {
                "avg": num(row.get("avg")),
                "low": num(row.get("low")),
                "high": num(row.get("high")),
                "analysts": num(row.get("numberOfAnalysts")),
                "year_ago": num(row.get("yearAgoRevenue") if key == "revenue" else row.get("yearAgoEps")),
            }
    return out


def _news(t) -> list[dict]:
    try:
        items = t.news or []
    except Exception:
        return []
    out = []
    for it in items[:12]:
        c = it.get("content", it) if isinstance(it, dict) else {}
        url = (c.get("canonicalUrl") or {}).get("url") or (c.get("clickThroughUrl") or {}).get("url") or c.get("link")
        if not c.get("title") or not url:
            continue
        out.append({
            "title": c.get("title"),
            "publisher": (c.get("provider") or {}).get("displayName") or c.get("publisher"),
            "url": url,
            "published": c.get("pubDate") or c.get("displayTime"),
        })
    return out


def _profile(t, ticker: str, gaps: list) -> dict:
    info = {}
    try:
        info = t.info or {}
    except Exception as e:
        gaps.append(f"company profile unavailable ({type(e).__name__})")
    if len(info) <= 2:
        gaps.append("company profile unavailable")
    return {
        "ticker": ticker,
        "name": info.get("longName") or info.get("shortName") or ticker,
        "exchange": info.get("fullExchangeName") or info.get("exchange"),
        "currency": info.get("currency"),
        "financial_currency": info.get("financialCurrency") or info.get("currency"),
        "sector": info.get("sector"),
        "industry": info.get("industry"),
        "country": info.get("country"),
        "summary": info.get("longBusinessSummary"),
        "employees": info.get("fullTimeEmployees"),
        "market_cap": num(info.get("marketCap")),
        "price": num(info.get("currentPrice") or info.get("regularMarketPrice")),
        "trailing_pe": num(info.get("trailingPE")),
        "forward_pe": num(info.get("forwardPE")),
        "website": info.get("website"),
    }


# ---------------------------------------------------------------- peers

_snap: dict[str, tuple[float, dict]] = {}


def snapshot(ticker: str) -> dict | None:
    """One-request summary of a company for the line-up (Yahoo's own ratios)."""
    ticker = ticker_key(ticker)
    hit = _snap.get(ticker)
    if hit and time.time() - hit[0] < TTL:
        return hit[1]
    try:
        with net.YF_LOCK:
            info = yf.Ticker(ticker, session=net.yf_session()).info or {}
    except Exception as e:
        log.info("snapshot %s failed: %s", ticker, e)
        return None
    if len(info) <= 2 or not (info.get("longName") or info.get("shortName")):
        return None
    pct = lambda k: round(num(info.get(k)) * 100, 2) if num(info.get(k)) is not None else None
    s = {
        "ticker": ticker, "name": info.get("longName") or info.get("shortName"), "currency": info.get("currency"),
        "exchange": info.get("fullExchangeName") or info.get("exchange"), "country": info.get("country"),
        "market_cap": num(info.get("marketCap")), "price": num(info.get("currentPrice") or info.get("regularMarketPrice")),
        "revenue": num(info.get("totalRevenue")), "revenue_growth": pct("revenueGrowth"), "gross_margin": pct("grossMargins"),
        "op_margin": pct("operatingMargins"), "net_margin": pct("profitMargins"), "roe": pct("returnOnEquity"),
        "trailing_pe": num(info.get("trailingPE")), "forward_pe": num(info.get("forwardPE")),
        "debt_to_equity": num(info.get("debtToEquity")), "fcf": num(info.get("freeCashflow")), "year_change": pct("52WeekChange"),
        "industry_key": info.get("industryKey"), "industry": info.get("industry"),
    }
    _snap[ticker] = (time.time(), s)
    return s


def industry_peers(ticker: str, limit: int = 8) -> tuple[list[str], str | None]:
    me = snapshot(ticker)
    key = (me or {}).get("industry_key")
    if not key:
        return [], None
    try:
        with net.YF_LOCK:
            tc = yf.Industry(key, session=net.yf_session()).top_companies
    except Exception as e:
        log.info("industry %s failed: %s", key, e)
        return [], me.get("industry")
    if tc is None or tc.empty:
        return [], me.get("industry")
    syms = [s for s in tc.index.tolist() if s and s.upper() != ticker_key(ticker)]
    return syms[:limit], me.get("industry")


# ---------------------------------------------------------------- the case file

def _fetch(ticker: str) -> dict:
    t = yf.Ticker(ticker, session=net.yf_session())
    gaps: list[str] = []
    profile = _profile(t, ticker, gaps)
    case = {
        "ticker": ticker,
        "fictional": False,
        "source": "Yahoo Finance via yfinance",
        "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "profile": profile,
        "quarters": _quarters(t, gaps),
        "annual": _annual(t, gaps),
        "prices": _prices(t, gaps),
        "earnings": _earnings(t, gaps),
        "estimates": _estimates(t),
        "news": _news(t),
    }
    if profile["price"] is None and case["prices"]:
        profile["price"] = case["prices"][-1]["c"]
    case["gaps"] = gaps
    if not case["quarters"] and not case["prices"] and profile["name"] == ticker:
        raise LookupError(f"Yahoo Finance has no data for '{ticker}'. Check the symbol (Indian listings end in .NS or .BO).")
    return case


def load_case(ticker: str, refresh: bool = False) -> dict:
    ticker = ticker_key(ticker)
    with _glock:
        lock = _locks.setdefault(ticker, threading.Lock())
    with lock:  # one fetch per ticker at a time
        now = time.time()
        hit = _mem.get(ticker)
        if hit and not refresh and now - hit[0] < TTL:
            return hit[1]
        path = os.path.join(CACHE_DIR, f"{ticker}.json")
        if not refresh and os.path.exists(path) and now - os.path.getmtime(path) < TTL:
            try:
                with open(path, encoding="utf-8") as f:
                    data = json.load(f)
                _mem[ticker] = (os.path.getmtime(path), data)
                return data
            except (OSError, json.JSONDecodeError):
                pass
        with net.YF_LOCK:
            data = _fetch(ticker)
        os.makedirs(CACHE_DIR, exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f)
        _mem[ticker] = (now, data)
        return data
