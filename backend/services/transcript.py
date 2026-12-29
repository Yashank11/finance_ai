"""Parse an earnings-call transcript into a citable record.

The record is laid out like a deposition: pages of 25 numbered lines, so every statement anywhere in
the app can be cited as page:line ("3:14") and checked against the text.

Accepted formats (anything a user is likely to paste):
  * "Name -- Title" / "Name -- Firm -- Analyst" on its own line (Motley Fool style)
  * "Name - Title" / "Name — Title" on its own line
  * "Name: words…" inline (generic), when the name recurs
  * a bare "Name" line followed by a paragraph, when the name recurs
"""
from __future__ import annotations

import re
from collections import Counter

LINES_PER_PAGE = 25
WIDTH = 68

_QA_HEAD = re.compile(r"^\s*(questions?\s*(?:&|and)\s*answers?|question[-\s]and[-\s]answer(?:\s+session)?|q\s*&\s*a(?:\s+session)?)\s*:?\s*$", re.I)
_PREP_HEAD = re.compile(r"^\s*(prepared\s+remarks|presentation|management\s+discussion(?:\s+section)?|opening\s+remarks)\s*:?\s*$", re.I)
_STOP_HEAD = re.compile(r"^\s*(call\s+participants|duration|more\s+\w+\s+analysis|all\s+earnings\s+call\s+transcripts|this\s+article\s+is\s+a\s+transcript)\b", re.I)
_NAME = r"[A-Z][A-Za-z.'\u2019\-]+(?:\s+(?:[A-Z][A-Za-z.'\u2019\-]+|de|da|van|von|der|del|la|le|bin|al)){0,4}"
_DASH_LINE = re.compile(rf"^\s*({_NAME})\s+(?:--|—|–|-)\s+(.{{2,120}})$")
_COLON = re.compile(rf"^\s*({_NAME}|Operator|OPERATOR)\s*(?:\(([^)]{{2,80}})\))?\s*:\s*(.*)$")
_BARE = re.compile(rf"^\s*({_NAME}|Operator)\s*$")
_INTRO = re.compile(r"(?:question|line)\s+(?:comes|is|will come)?\s*(?:now\s+)?(?:from|of)\s+(?:the\s+line\s+of\s+)?(" + _NAME + r")\s+(?:with|from|of|at)\s+([A-Z][\w&.,'\- ]{1,60}?)(?:[.,]|\s+(?:please|your|you|go)\b|$)", re.I)

_CEO = re.compile(r"chief\s+executive|\bceo\b|founder|managing\s+director|\bpresident\b", re.I)
_CFO = re.compile(r"chief\s+financial|\bcfo\b|treasurer|finance\s+director|\bfinance\b", re.I)
_IR = re.compile(r"investor\s+relations|\bir\b|communications", re.I)
_EXEC = re.compile(r"chief|officer|\bvp\b|vice\s+president|head\b|director|chair|executive|general\s+manager|\bcoo\b|\bcto\b|controller", re.I)
_ANALYST = re.compile(r"analyst|research|securities|capital|partners|markets|bank|morgan|sachs|lynch|barclays|jefferies|citi|ubs|bernstein|& co\b|llc|equity", re.I)


def role_of(title: str | None, name: str) -> str:
    if name.lower() == "operator":
        return "operator"
    t = title or ""
    if re.search(r"\banalyst\b", t, re.I):
        return "analyst"
    if _IR.search(t):
        return "ir"
    if _CFO.search(t):
        return "cfo"
    if _CEO.search(re.sub(r"vice[\s-]+president", "", t, flags=re.I)):
        return "ceo"
    if _EXEC.search(t):
        return "exec"
    if _ANALYST.search(t):
        return "analyst"
    return "unknown"


def _split_title(rest: str) -> tuple[str | None, str | None]:
    """'Granite Peak Securities -- Analyst' → (title 'Analyst', firm 'Granite Peak Securities')."""
    parts = [p.strip() for p in re.split(r"\s+(?:--|—|–|-)\s+", rest) if p.strip()]
    if len(parts) >= 2 and re.search(r"analyst", parts[-1], re.I):
        return parts[-1], " — ".join(parts[:-1])
    return rest.strip(), None


# ---------------------------------------------------------------- turns

def _turns(text: str) -> tuple[list[dict], str]:
    raw = text.replace("\r\n", "\n").replace("\r", "\n")
    lines = raw.split("\n")
    # Names that recur as a bare line or "Name:" prefix count as speakers; prose words don't recur like that.
    bare_counts = Counter(m.group(1).strip() for ln in lines if (m := _BARE.match(ln)))
    colon_counts = Counter(m.group(1).strip() for ln in lines if (m := _COLON.match(ln)))
    title_line = next((ln.strip() for ln in lines if ln.strip()), "")

    turns: list[dict] = []
    section = "prepared"
    cur: dict | None = None
    seen_any_speaker = False

    def start(name, title, firm, first_text=""):
        nonlocal cur
        cur = {"speaker": name.strip(), "title": (title or "").strip() or None, "firm": firm, "section": section, "paras": []}
        turns.append(cur)
        if first_text.strip():
            cur["paras"].append(first_text.strip())

    for i, ln in enumerate(lines):
        s = ln.strip()
        if not s:
            continue
        if seen_any_speaker and _STOP_HEAD.match(s):
            break
        if _QA_HEAD.match(s):
            section, cur = "qa", None
            continue
        if _PREP_HEAD.match(s):
            section, cur = "prepared", None
            continue
        m = _DASH_LINE.match(s)
        if m and len(s) <= 140 and not s.endswith((".", "?", "!")):
            title, firm = _split_title(m.group(2))
            start(m.group(1), title, firm)
            seen_any_speaker = True
            continue
        m = _COLON.match(s)
        if m and (m.group(1).lower() == "operator" or colon_counts[m.group(1).strip()] >= 2 or m.group(2)):
            start(m.group(1).title() if m.group(1).isupper() else m.group(1), m.group(2), None, m.group(3))
            seen_any_speaker = True
            continue
        m = _BARE.match(s)
        if m and (m.group(1) == "Operator" or bare_counts[m.group(1).strip()] >= 2) and len(s.split()) <= 5:
            start(m.group(1), None, None)
            seen_any_speaker = True
            continue
        if cur is None:
            if not seen_any_speaker:
                continue  # headline / preamble before the first speaker
            start("Unattributed", None, None)
        cur["paras"].append(s)

    turns = [t for t in turns if t["paras"]]
    return turns, title_line


def _assign_roles(turns: list[dict]) -> None:
    analysts: dict[str, str] = {}
    for t in turns:
        if t["speaker"].lower() == "operator":
            for p in t["paras"]:
                for m in _INTRO.finditer(p):
                    analysts[m.group(1).strip()] = m.group(2).strip().rstrip(".,")
    titles: dict[str, tuple] = {}
    for t in turns:
        if t["title"] and t["speaker"] not in titles:
            titles[t["speaker"]] = (t["title"], t["firm"])
    for t in turns:
        if not t["title"] and t["speaker"] in titles:
            t["title"], t["firm"] = titles[t["speaker"]]
        t["role"] = role_of(t["title"], t["speaker"])
        if t["speaker"] in analysts:
            t["role"] = "analyst"
            t["firm"] = t["firm"] or analysts[t["speaker"]]
        if t["role"] == "unknown" and t["section"] == "prepared" and t["speaker"] != "Unattributed":
            t["role"] = "exec"
    # Still unknown in Q&A: someone who speaks right after the operator introduces a question asks it.
    for i, t in enumerate(turns):
        if t["role"] == "unknown" and t["section"] == "qa":
            prev = turns[i - 1] if i else None
            t["role"] = "analyst" if prev and prev["role"] == "operator" else "exec"
    # No headings at all: Q&A begins at the first analyst turn.
    if all(t["section"] == "prepared" for t in turns):
        first = next((i for i, t in enumerate(turns) if t["role"] == "analyst"), None)
        if first is not None:
            k = first - 1 if first > 0 and turns[first - 1]["role"] == "operator" else first
            for t in turns[k:]:
                t["section"] = "qa"


# ---------------------------------------------------------------- layout

def _wrap(text: str, width: int):
    """Yield (start, end) character spans of wrapped lines; start/end index into text."""
    words = [(m.start(), m.end()) for m in re.finditer(r"\S+", text)]
    if not words:
        return
    ls, le = words[0]
    for s, e in words[1:]:
        if e - ls > width:
            yield ls, le
            ls = s
        le = e
    yield ls, le


def _short_role(role):
    return {"ceo": "CEO", "cfo": "CFO", "ir": "IR", "exec": "EXEC", "analyst": "ANALYST", "operator": "", "unknown": ""}.get(role, "")


def layout(turns: list[dict]) -> list[dict]:
    """Pleading-paper lines. Each line: n (0-based), page, line (1-25), kind, text, turn, start/end in turn text."""
    out: list[dict] = []

    def add(kind, text, turn=None, start=None, end=None, indent=False):
        n = len(out)
        out.append({"n": n, "page": n // LINES_PER_PAGE + 1, "line": n % LINES_PER_PAGE + 1, "kind": kind, "text": text,
                    "turn": turn, "start": start, "end": end, "indent": indent})

    section = None
    for ti, t in enumerate(turns):
        if t["section"] != section:
            section = t["section"]
            if out:
                add("blank", "")
            add("heading", "PREPARED REMARKS" if section == "prepared" else "QUESTIONS AND ANSWERS")
        label = t["speaker"].upper()
        r = _short_role(t["role"])
        add("speaker", f"{label}{f' ({r})' if r else ''}:", ti)
        t["first_line"] = len(out)
        offset = 0
        for para in t["paras"]:
            for k, (s, e) in enumerate(_wrap(para, WIDTH - 5)):
                add("text", para[s:e], ti, offset + s, offset + e, indent=k == 0)  # paragraphs open indented
            offset += len(para) + 1
        t["last_line"] = len(out) - 1
    return out


_SENT_END = re.compile(r"(?<=[.!?])[\"”’)]*\s+(?=[A-Z0-9\"“(\$€£₹])")


def sentences(text: str) -> list[tuple[int, int]]:
    """(start, end) spans of sentences; '42.5%' and '$0.15' are not sentence ends."""
    out, start = [], 0
    for m in _SENT_END.finditer(text):
        if text[start:m.start()].strip():
            out.append((start, m.start()))
        start = m.end()
    if text[start:].strip():
        out.append((start, len(text.rstrip())))
    return out


def cite(lines: list[dict], a: int, b: int | None = None) -> str:
    la = lines[a]
    if b is None or b == a:
        return f"{la['page']}:{la['line']}"
    lb = lines[b]
    return f"{la['page']}:{la['line']}–{lb['page']}:{lb['line']}" if la["page"] != lb["page"] else f"{la['page']}:{la['line']}–{lb['line']}"


def span_lines(lines: list[dict], turn: int, start: int, end: int) -> tuple[int, int] | None:
    """Global line indexes covering [start, end) of a turn's text."""
    hit = [ln["n"] for ln in lines if ln["turn"] == turn and ln["kind"] == "text" and ln["start"] < end and ln["end"] > start]
    return (hit[0], hit[-1]) if hit else None


# ---------------------------------------------------------------- exchanges

def exchanges(turns: list[dict]) -> list[dict]:
    """Q&A pairs: an analyst question and the management answers that follow it."""
    out: list[dict] = []
    cur = None
    for i, t in enumerate(turns):
        if t["section"] != "qa" or t["role"] == "operator":
            if t["role"] == "operator":
                cur = None
            continue
        if t["role"] == "analyst":
            follow = bool(cur and cur["analyst"] == t["speaker"])
            cur = {"q": i, "a": [], "analyst": t["speaker"], "firm": t.get("firm"), "follow_up": follow}
            out.append(cur)
        elif cur is not None:
            cur["a"].append(i)
    return [x for x in out if x["a"]]


# ---------------------------------------------------------------- entry point

def parse(text: str) -> dict:
    turns, title_line = _turns(text)
    if len(turns) < 2:
        raise ValueError("Couldn't find speakers in this text. Each turn should start with the speaker's name on its own line "
                         "(e.g. 'Jane Doe -- Chief Financial Officer') or as 'Jane Doe: …'.")
    _assign_roles(turns)
    for i, t in enumerate(turns):
        t["i"] = i
        t["text"] = "\n".join(t["paras"])
        t["words"] = len(re.findall(r"\b\w[\w'’\-]*\b", t["text"]))
    lines = layout(turns)
    for t in turns:
        t["cite"] = cite(lines, t["first_line"], t["last_line"])
    people: dict[str, dict] = {}
    for t in turns:
        p = people.setdefault(t["speaker"], {"name": t["speaker"], "title": t["title"], "firm": t.get("firm"), "role": t["role"], "turns": 0, "words": 0})
        p["turns"] += 1
        p["words"] += t["words"]
    return {
        # The first line is a title only when it isn't already the first speaker's name.
        "title": "" if turns and re.sub(r"[\s:\-–—].*$", "", title_line).lower() == turns[0]["speaker"].split()[0].lower() else title_line[:200],
        "turns": turns,
        "lines": lines,
        "pages": (len(lines) - 1) // LINES_PER_PAGE + 1 if lines else 0,
        "exchanges": exchanges(turns),
        "people": list(people.values()),
        "has_qa": any(t["section"] == "qa" for t in turns),
    }
