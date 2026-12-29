"""Files on disk: transcripts a user has filed for a company, and the watchlist. Nothing else is stored."""
from __future__ import annotations

import json
import os
import re
import threading
import uuid
from datetime import datetime, timezone

from . import demo
from .market import DATA_DIR, ticker_key

CASES = os.path.join(DATA_DIR, "cases")
WATCH = os.path.join(DATA_DIR, "watchlist.json")
_lock = threading.Lock()


def _dir(ticker: str) -> str:
    return os.path.join(CASES, ticker_key(ticker).replace("^", "_"), "transcripts")


def list_transcripts(ticker: str, with_text: bool = False) -> list[dict]:
    if ticker_key(ticker) == demo.TICKER:
        items = demo.transcripts()
    else:
        d = _dir(ticker)
        items = []
        if os.path.isdir(d):
            for f in os.listdir(d):
                if f.endswith(".json"):
                    try:
                        with open(os.path.join(d, f), encoding="utf-8") as fh:
                            items.append(json.load(fh))
                    except (OSError, json.JSONDecodeError):
                        continue
    items.sort(key=lambda t: (t.get("quarter") or "", t.get("call_date") or ""))
    if not with_text:
        items = [{k: v for k, v in t.items() if k != "text"} | {"chars": len(t.get("text", ""))} for t in items]
    return items


def get_transcript(ticker: str, tid: str) -> dict | None:
    return next((t for t in list_transcripts(ticker, with_text=True) if t["id"] == tid), None)


def add_transcript(ticker: str, text: str, quarter: str, call_date: str | None, label: str | None, source: str) -> dict:
    if ticker_key(ticker) == demo.TICKER:
        raise PermissionError("The demo case is read-only.")
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", quarter or ""):
        raise ValueError("quarter must be the period-end date, YYYY-MM-DD")
    if call_date and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", call_date):
        raise ValueError("call_date must be YYYY-MM-DD")
    tid = f"{quarter}-{uuid.uuid4().hex[:6]}"
    item = {"id": tid, "label": (label or "").strip()[:80] or f"Call on quarter to {quarter}", "quarter": quarter, "call_date": call_date,
            "text": text, "source": source[:120], "added_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "fictional": False}
    d = _dir(ticker)
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, f"{tid}.json"), "w", encoding="utf-8") as f:
        json.dump(item, f)
    return {k: v for k, v in item.items() if k != "text"}


def delete_transcript(ticker: str, tid: str) -> bool:
    if ticker_key(ticker) == demo.TICKER or not re.fullmatch(r"[\w\-]+", tid):
        return False
    p = os.path.join(_dir(ticker), f"{tid}.json")
    if os.path.exists(p):
        os.remove(p)
        return True
    return False


def watchlist() -> list[dict]:
    with _lock:
        try:
            with open(WATCH, encoding="utf-8") as f:
                return json.load(f)
        except (OSError, json.JSONDecodeError):
            return []


def _save(items):
    os.makedirs(DATA_DIR, exist_ok=True)
    tmp = WATCH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(items, f, indent=1)
    os.replace(tmp, WATCH)


def watch_add(ticker: str, name: str | None) -> list[dict]:
    t = ticker_key(ticker)
    items = watchlist()
    with _lock:
        if not any(i["ticker"] == t for i in items):
            items.append({"ticker": t, "name": name or t, "added_at": datetime.now(timezone.utc).isoformat(timespec="seconds")})
            _save(items)
    return items


def watch_remove(ticker: str) -> list[dict]:
    t = ticker_key(ticker)
    with _lock:
        items = [i for i in watchlist_unlocked() if i["ticker"] != t]
        _save(items)
    return items


def watchlist_unlocked() -> list[dict]:
    try:
        with open(WATCH, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return []
