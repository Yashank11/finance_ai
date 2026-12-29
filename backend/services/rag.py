"""Ask the record: retrieve passages from the filed calls, let a model answer from them alone, then have
the notary check every quotation it used. Without a model, the best-matching passages are returned as is.
"""
from __future__ import annotations

import re

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import linear_kernel

from . import llm, notary
from . import transcript as T


class Index:
    def __init__(self, calls: list[dict]):
        """calls: [{"meta", "parsed"}] oldest first."""
        self.chunks: list[dict] = []
        self.by_turn: dict[tuple[str, int], list[int]] = {}
        self.answer_turn: dict[tuple[str, int], int] = {}
        for c in calls:
            meta, parsed = c["meta"], c["parsed"]
            turns = parsed["turns"]
            for k, t in enumerate(turns):
                # The management turn that answers an analyst, so a hit on the question brings its answer.
                if t["role"] == "analyst":
                    for u in turns[k + 1:]:
                        if u["role"] == "analyst":
                            break
                        if u["role"] not in ("operator",):
                            self.answer_turn[(meta["id"], t["i"])] = u["i"]
                            break
            for t in turns:
                if t["role"] == "operator":
                    continue
                sents = T.sentences(t["text"])
                i = 0
                while i < len(sents):  # groups of up to 3 sentences / ~70 words
                    j, words = i, 0
                    while j < len(sents) and (j == i or words < 45) and j - i < 3:
                        words += len(t["text"][sents[j][0]:sents[j][1]].split())
                        j += 1
                    s, e = sents[i][0], sents[j - 1][1]
                    lr = T.span_lines(parsed["lines"], t["i"], s, e)
                    self.by_turn.setdefault((meta["id"], t["i"]), []).append(len(self.chunks))
                    self.chunks.append({
                        "transcript": meta["id"], "label": meta.get("label"), "quarter": meta.get("quarter"),
                        "turn": t["i"], "speaker": t["speaker"], "role": t["role"], "section": t["section"],
                        "text": t["text"][s:e], "cite": T.cite(parsed["lines"], *lr) if lr else t["cite"],
                        "lines": list(lr) if lr else None,
                    })
                    i = j
        self.vec = None
        if self.chunks:
            self.vec = TfidfVectorizer(stop_words="english", ngram_range=(1, 2), sublinear_tf=True, min_df=1)
            self.mat = self.vec.fit_transform([f"{c['speaker']} {c['role']} {c['text']}" for c in self.chunks])

    def search(self, q: str, k: int = 8) -> list[dict]:
        if not self.vec:
            return []
        sims = linear_kernel(self.vec.transform([q]), self.mat).ravel()
        extra = expansion(q)
        if extra:  # the words a call would use for what the question asks, at half weight
            sims = sims + 0.5 * linear_kernel(self.vec.transform([extra]), self.mat).ravel()
        order = [int(i) for i in sims.argsort()[::-1] if sims[i] > 0]
        picked: list[int] = []
        for i in order:
            if len(picked) >= k:
                break
            if i in picked:
                continue
            picked.append(i)
            c = self.chunks[i]
            if c["role"] == "analyst":  # a question is only useful with the answer it got
                a = self.answer_turn.get((c["transcript"], c["turn"]))
                for j in self.by_turn.get((c["transcript"], a), [])[:2] if a is not None else []:
                    if j not in picked:
                        picked.append(j)
        return [{**self.chunks[i], "score": round(float(sims[i]), 3)} for i in picked]


# Question words and the words management tends to use for the same thing on a call.
_EXPAND = [
    (re.compile(r"\b(?:miss(?:ed|es)?|shortfall|short of|below|disappoint\w*|weak\w*)\b", re.I),
     "below expectation shortfall lower impacted headwinds pressure"),
    (re.compile(r"\b(?:why|explain\w*|reason\w*|caus\w*|blam\w*|driv\w*)\b", re.I),
     "due to because driven primarily reflecting impacted headwinds factors"),
    (re.compile(r"\b(?:beat|outperform\w*|ahead)\b", re.I), "above exceeded ahead strong record"),
    (re.compile(r"\b(?:promis\w*|guid\w*|commit\w*|target\w*|outlook|forecast\w*)\b", re.I),
     "expect guidance committed target remain range"),
    (re.compile(r"\bconcentrat\w*\b", re.I), "largest customer share of revenue"),
    (re.compile(r"\b(?:avoid\w*|evad\w*|dodg\w*|deflect\w*|refus\w*|duck\w*)\b", re.I),
     "don't disclose not going to comment as I said point you"),
]


def expansion(q: str) -> str:
    return " ".join(words for rx, words in _EXPAND if rx.search(q))


SYSTEM = ("You answer questions about a company strictly from the earnings-call excerpts and reported figures provided. "
          "Never use outside knowledge. Quote exact words only. If the excerpts don't answer the question, say so.")


def ask(question: str, index: Index, records: list[notary.Record], company: str, facts: list[dict],
        rulings: list[dict] | None = None) -> dict:
    rulings = rulings or []
    hits = index.search(question, 8)
    if not hits and not facts:
        return {"answer": None, "ai": False, "note": "There are no transcripts filed for this company yet.", "passages": []}
    ex = "\n".join(f"[E{i + 1}] {h['label']} · {h['speaker']} ({h['role']}, {h['section']}): {h['text']}" for i, h in enumerate(hits))
    fx = "\n".join(f"[{f['id']}] {f['label']}: {f['text']}" for f in facts)
    rx = "\n".join(f"[{r['id']}] {r['text']}" for r in rulings)
    prompt = (f"Company: {company}\n\nQuestion: {question}\n\nExcerpts from earnings calls:\n{ex or '(none)'}\n\n"
              f"Reported figures (from Yahoo Finance):\n{fx or '(none)'}\n\n"
              f"Rulings computed by fixed rules from the calls (guidance kept or broken; analyst questions scored for evasion, 0-100):\n{rx or '(none)'}\n\n"
              "Answer in 2-5 plain sentences. When you rely on a call, put the speaker's exact words in double quotes. Copy any number exactly from the excerpts, figures or rulings. "
              "Return JSON: {\"answer\": string, \"answered\": boolean, \"quotes\": [{\"id\": \"E1\", \"text\": \"exact words\"}], \"facts\": [\"F1\"], \"rulings\": [\"R1\"]}")
    try:
        data, res = llm.generate_json(prompt, SYSTEM)
    except llm.LLMUnavailable as e:
        return {"answer": None, "ai": False, "note": f"No language model answered ({e}). These are the passages that match best.", "passages": hits}
    answer = str(data.get("answer") or "").strip()
    quotes = []
    for q in data.get("quotes") or []:
        text = str((q or {}).get("text") or "").strip()
        if not text:
            continue
        m = re.match(r"E(\d+)", str(q.get("id") or ""))
        prefer = hits[int(m.group(1)) - 1]["transcript"] if m and 0 < int(m.group(1)) <= len(hits) else None
        quotes.append(notary.verify(text, records, prefer=prefer))
    # Quotation marks inside the prose are claims too.
    for inline in re.findall(r"[\"“]([^\"”]{12,400})[\"”]", answer):
        if not any(inline.strip().lower() in (q.get("quote") or "").lower() for q in quotes):
            quotes.append(notary.verify(inline, records))
    fact_ids = [f for f in data.get("facts") or [] if isinstance(f, str)]
    ruling_ids = [r for r in data.get("rulings") or [] if isinstance(r, str)]
    sources = [f["text"] for f in facts] + [r["text"] for r in rulings] + [h["text"] for h in hits]
    unsupported = notary.check_figures(answer, sources)
    return {
        "answer": answer, "answered": bool(data.get("answered", True)), "ai": True, "provider": res.provider, "model": res.model,
        "quotes": quotes, "facts": [f for f in facts if f["id"] in fact_ids],
        "rulings": [r for r in rulings if r["id"] in ruling_ids], "passages": hits,
        "unverified": sum(1 for q in quotes if q["status"] == "not_found"),
        "unsupported_figures": unsupported,
    }
