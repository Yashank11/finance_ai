"""The notary: checks that a quotation actually appears in the record.

Language models misquote. Anything the app shows as a quote from a call passes through here first and
comes back as one of:
  verbatim  — the words appear in the transcript (case, punctuation and quote marks ignored)
  close     — a near match (≥ 85% of tokens line up); the transcript's own words are shown instead
  not_found — no such passage; the UI strikes it through
along with the speaker who actually said it and the page:line where it is.
"""
from __future__ import annotations

import re
from difflib import SequenceMatcher

from . import transcript as T

_TOK = re.compile(r"[a-z0-9]+(?:[.,][0-9]+)*%?|\$", re.I)


def _norm(s: str) -> str:
    return (s.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
            .replace("—", " ").replace("–", " ").replace("-", " "))


def tokens(text: str) -> list[tuple[str, int, int]]:
    t = _norm(text)
    return [(m.group(0).lower().rstrip(".,"), m.start(), m.end()) for m in _TOK.finditer(t)]


class Record:
    """Token index over one parsed transcript."""

    def __init__(self, parsed: dict, meta: dict):
        self.parsed, self.meta = parsed, meta
        self.turn_tokens = [tokens(t["text"]) for t in parsed["turns"]]

    def _locate(self, ti: int, a: int, b: int, whole_sentence: bool = False) -> dict:
        toks = self.turn_tokens[ti]
        t = self.parsed["turns"][ti]
        s, e = toks[a][1], toks[b - 1][2]
        if whole_sentence:  # a window cut mid-sentence reads as a misquote of its own
            for ss, se in T.sentences(t["text"]):
                if ss <= s < se:
                    s = ss
                if ss < e <= se:
                    e = se
        lr = T.span_lines(self.parsed["lines"], ti, s, e)
        return {
            "transcript": self.meta["id"], "transcript_label": self.meta.get("label"),
            "turn": ti, "speaker": t["speaker"], "role": t["role"], "section": t["section"],
            "start": s, "end": e, "text": t["text"][s:e],
            "lines": list(lr) if lr else None,
            "cite": T.cite(self.parsed["lines"], *lr) if lr else t["cite"],
        }

    def find(self, quote: str) -> dict | None:
        q = [x[0] for x in tokens(quote)]
        if len(q) < 3:
            return None
        n = len(q)
        # exact token run
        for ti, toks in enumerate(self.turn_tokens):
            words = [x[0] for x in toks]
            for i in range(0, len(words) - n + 1):
                if words[i] == q[0] and words[i:i + n] == q:
                    return {"status": "verbatim", "ratio": 1.0, **self._locate(ti, i, i + n)}
        # near match: windows anchored on shared content words
        best = None
        anchors = {w for w in q if len(w) >= 4}
        for ti, toks in enumerate(self.turn_tokens):
            words = [x[0] for x in toks]
            starts = set()
            for i, w in enumerate(words):
                if w in anchors:
                    for j, qw in enumerate(q):
                        if qw == w:
                            starts.add(max(0, i - j))
            for st in starts:
                for width in (n, n - 1, n + 1, n - 2, n + 2):
                    if width < 3:
                        continue
                    win = words[st:st + width]
                    if not win:
                        continue
                    r = SequenceMatcher(None, q, win, autojunk=False).ratio()
                    if best is None or r > best[0]:
                        best = (r, ti, st, min(len(words), st + width))
        if best and best[0] >= 0.85:
            return {"status": "close", "ratio": round(best[0], 3), **self._locate(best[1], best[2], best[3])}
        if best and best[0] >= 0.4:  # not said — but this is the closest thing that was
            return {"status": "nearest", "ratio": round(best[0], 3), **self._locate(best[1], best[2], best[3], whole_sentence=True)}
        return None


_FIG = re.compile(r"(?<![\w.])(?:(?:q|fy|h)\s?)?[-−‑]?\$?\d[\d,]*(?:\.\d+)?\s?(?:%|percent|bn|billion|m\b|million|x\b|pts?\b|basis points|bps)?", re.I)


_MON = r"(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?"
_DATE = re.compile(r"\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\s+" + _MON + r"(?:\s+(?:19|20)\d\d)?\b|\b" + _MON + r"\s+\d{1,2}(?:,?\s+(?:19|20)\d\d)?\b|\b" + _MON + r"\s+'\d\d\b", re.I)


def _figs(text: str) -> list[tuple[str, float]]:
    out = []
    text = _DATE.sub(" ", text.replace("\u202f", " "))  # "31 Oct 2026", "2026-02-25" are dates, not figures
    for m in _FIG.finditer(text):
        raw = m.group(0).strip()
        low = raw.lower()
        if re.match(r"(q|fy|h)\s?\d", low):
            continue  # Q3, FY2026, H2 are labels, not figures
        n = re.sub(r"[^\d.\-−‑]", "", low).replace("−", "-").replace("‑", "-")
        try:
            v = float(n)
        except ValueError:
            continue
        if re.fullmatch(r"(19|20)\d\d", n):
            continue  # years
        out.append((raw, v))
    return out


def check_figures(text: str, sources: list[str]) -> list[dict]:
    """Every figure in AI prose must appear in what it cites (within rounding). Returns the ones that don't."""
    pool = [v for s in sources for _, v in _figs(s)]
    bad = []
    for raw, v in _figs(text):
        if abs(v) < 1e-9:
            continue
        ok = any(abs(abs(v) - abs(p)) <= max(0.051, abs(p) * 0.011) for p in pool)
        if not ok:
            bad.append({"figure": raw, "value": v})
    return bad


def verify(quote: str, records: list[Record], speaker: str | None = None, prefer: str | None = None) -> dict:
    """Check a quote against one or more transcripts (prefer = transcript id to try first)."""
    rank = {"verbatim": 3, "close": 2, "nearest": 1}
    best = None
    for r in sorted(records, key=lambda r: 0 if r.meta["id"] == prefer else 1):
        hit = r.find(quote)
        if hit and (best is None or (rank[hit["status"]], hit["ratio"]) > (rank[best["status"]], best["ratio"])):
            best = hit
            if hit["status"] == "verbatim":
                break
    if not best or best["status"] == "nearest":
        out = {"status": "not_found", "quote": quote}
        if best:
            out["nearest"] = {k: best[k] for k in ("ratio", "transcript", "transcript_label", "speaker", "role", "text", "cite", "lines", "turn")}
        return out
    out = {"quote": quote, **best}
    if speaker and best.get("speaker"):
        claimed = speaker.lower().split()
        out["speaker_ok"] = any(p in best["speaker"].lower() for p in claimed if len(p) > 2) or speaker.lower() in best["role"]
    return out
