# Tell — cross-examine the earnings call

Management reads a script. Then the analysts get the microphone. **Tell** puts an earnings call on the stand:
it holds every piece of guidance to the quarters reported afterwards, scores each analyst question for whether it
was actually answered, measures how differently management talks once the script runs out, and checks every
quotation word for word against the transcript.

The interface is styled as a legal deposition. Transcripts are laid out on numbered pleading paper (25 lines a page)
and cited as `page:line`, rulings are rubber-stamped, and the notes in the margin are in red pen.

## What is on the record

Everything on screen carries one of three labels, so you always know where a claim came from:

| Label | Meaning |
|---|---|
| **Observed** | Taken from Yahoo Finance (via yfinance) or from a transcript you filed |
| **By rule** | Computed by a fixed, stated rule. The rule and its inputs are shown next to the result |
| **AI-written** | Written by a language model, labelled with the model that wrote it. Its quotations go through the notary and its numbers through a figure check |

## Features

Features marked ★ are not found in typical earnings-call tools.

| | Feature | What it does |
|---|---|---|
| ★ | **Testimony** | Each transcript on pleading paper. Speakers and roles are detected, the Q&A is found, and hedges, deflections, figures, certainty and tone words are marked. Line-level permalinks (`page:line`), find-in-testimony and copy-citation |
| ★ | **Promise ledger** | Guidance is read out of each call (ranges, "approximately", "at least", "roughly flat", "positive"…) and resolved against the quarters reported later: *kept*, *beat*, *broken* or *pending*. Repeats count as reaffirmations; changed targets show as revisions. Gives a credibility score and a timeline |
| ★ | **Cross-examination** | Every analyst question is scored 0–100 for evasion against its answer. Points come from deflection phrases, a number or a date that was asked for and never given, answers that skip the question's own terms, unanswered yes/no questions, refused multi-part questions and pivots to upbeat language. Each score comes with its scoring sheet |
| ★ | **The tells / script gap** | Compares management's prepared remarks with its live Q&A answers: tone, hedging, specificity and certainty. Gives a 0–100 *script-gap* index per call and tracks drift across calls |
| ★ | **The notary** | Paste any quote, from a headline, a broker note or the AI. It is found word for word, nearly word for word, or not at all. When it isn't there, you get the closest thing that was actually said, as a full sentence with its citation |
| ★ | **Figure check** | Every number in AI-written prose must appear in the facts or passages it was given, or it is flagged |
| ★ | **Seismograph** | Earnings-day moves measured in standard deviations of the stock's own ordinary day (60-day σ), using the session that actually reacted (before or after the close). Flags "beat but fell" and "missed but rose", with 5-day drift and volume |
| | **Closing brief** | An AI case for and against, allowed to cite only numbered facts and quoted passages, then notarised. Printable |
| | **Ask the record** | Questions answered only from the filed calls, the reported figures and the rulings above. Retrieval attaches each analyst question to the answer it got. Quotes are notarised and the rulings relied on are shown |
| | **Forensics** | Piotroski F-score, Altman Z (or Z″ outside manufacturing, n/a for financials), Beneish M-score with each index's pressure, accruals, cash conversion and receivables vs revenue growth. Missing inputs are counted as missing, never as a pass |
| | **Line-up** | Peers from Yahoo's industry list or suggested by AI (then looked up on Yahoo), with growth, margins, ROE, P/E and the 1-year move |
| | **Scenarios** | Monte Carlo of next quarter's revenue from the company's own sequential or seasonal growth (Student-t, seeded so the result is repeatable), with probabilities of landing inside guidance and of beating consensus |
| | **Docket** | Watchlist with a countdown to the next call, typical move, last reaction, forensic readings and promises kept |

**Demo case.** Search for `demo` to open *Halcyon Robotics* (`HLCN.DEMO`), a fictional company with four invented calls,
fifteen analyst questions and ten promises. It shows every feature without filing anything. Its people, numbers
and share price are made up.

## Running it locally

Requirements: Python 3.11 or newer and Node 20 or newer.

### Backend (FastAPI, port 8011)

```powershell
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m uvicorn main:app --host 127.0.0.1 --port 8011
```

Create `backend/.env`. It is git-ignored, so never commit it. Any one key is enough. The others are fallbacks, tried in this order:

```
GEMINI_API_KEY=...
GROQ_API_KEY=...
OPENROUTER_API_KEY=...
MISTRAL_API_KEY=...
```

Without any key, everything except the closing brief and the AI parts of Ask and the line-up still works. Ask then
returns the best-matching passages.

Optional settings:

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_MODEL` | `gemini-3.1-flash-lite` | Gemini model |
| `GROQ_MODELS` | `openai/gpt-oss-120b,qwen/qwen3.8-27b` | Groq models, tried in order |
| `OPENROUTER_MODEL` | first free model listed | OpenRouter model |
| `MISTRAL_MODEL` | `mistral-small-latest` | Mistral model |
| `TELL_ORIGINS` | `http://localhost:5211,http://127.0.0.1:5211` | Allowed CORS origins (comma-separated) |
| `TELL_SYSTEM_TRUST` | on | Use the operating system's certificate store, which helps behind corporate proxies. Set to `off` to use certifi only |

### Frontend (Vite + React + TypeScript, port 5211)

```powershell
cd frontend
npm install
npm run dev -- --port 5211
```

Open http://localhost:5211. In development, `/api` is proxied to the backend on port 8011. For a deployed build, set
`VITE_API_BASE` to the backend's URL. `npm run deploy` publishes `dist/` to GitHub Pages under `/finance_ai/`.

Checks: `npm run lint` and `npm run build`. The build type-checks with `tsc -b` first.

## API

| Method | Path | |
|---|---|---|
| GET | `/api/health` | Which LLM providers are configured |
| GET | `/api/search?q=` | Company and ticker search |
| GET | `/api/case/{ticker}` | Profile, quarters, annuals, prices, earnings dates, estimates, news, the summary of filed calls, forensics, seismograph and ledger |
| POST | `/api/case/{ticker}/transcripts` | File a transcript: pasted text, or a `.txt`, `.pdf` or `.html` upload up to 6 MB |
| GET / DELETE | `/api/case/{ticker}/transcripts/{id}` | One transcript laid out on lines with marks, or withdraw it |
| GET | `/api/case/{ticker}/testimony` | Language measures and cross-examination for every filed call |
| POST | `/api/case/{ticker}/ask` | Ask the record |
| POST | `/api/case/{ticker}/verify` | The notary |
| GET / POST | `/api/case/{ticker}/brief` | Read or write the closing brief |
| GET | `/api/case/{ticker}/peers?source=yahoo\|ai` | Line-up |
| POST | `/api/case/{ticker}/simulate` | Scenarios |
| GET / POST / DELETE | `/api/watchlist` | Docket membership |
| GET | `/api/docket` | Docket rows |

## Project layout

```
backend/
  main.py               FastAPI app
  demo/halcyon/         the fictional demo company's four call transcripts
  services/
    market.py           Yahoo Finance: quarters, annuals, prices, earnings dates, estimates, peers (6-hour cache)
    transcript.py       speaker and role detection, Q&A split, pleading-paper layout, citations
    linguistics.py      word lists, per-turn measures, script gap
    cross.py            evasion scoring
    promises.py         guidance extraction and the ledger
    notary.py           quote verification and the figure check
    forensics.py        Piotroski, Altman, Beneish
    seismograph.py      earnings-day reactions in sigma
    simulate.py         Monte Carlo scenarios
    rag.py              Ask the record (TF-IDF retrieval, then the model, then the notary)
    brief.py            closing brief
    record.py           assembles everything for one company, plus facts and rulings for the model
    llm.py              Gemini → Groq → OpenRouter → Mistral with cooldowns
    net.py              shared Yahoo session and system certificate trust
    store.py, demo.py   filed transcripts and watchlist on disk, demo data
frontend/src/
  App.tsx, route.ts     case shell and hash routing
  components/           paper (stamps, sources, citations), charts (hand-drawn SVG), chrome
  views/                Docket, Brief, Numbers, Seismograph, Forensics, Testimony, Tells, Cross,
                        Ledger, Lineup, Scenarios, Ask
```

Local data lives in `backend/data/`, which is git-ignored. It holds the Yahoo cache, filed transcripts, the watchlist and written briefs.

How each rule is computed is written up in [system_features.md](system_features.md).

## Limits

- **Transcripts are yours to supply.** Tell doesn't fetch them, because most sources don't allow it. Without a filed call, the
  numbers, seismograph, forensics, line-up and scenarios still work.
- **Word lists are word lists.** Hedging, deflection and tone are matched from lexicons. They miss sarcasm and context, and
  a scripted CFO can game them. The scoring sheets show exactly what matched, so you can disagree.
- **Guidance extraction is rule-based.** It reads the common forms of guidance. Unusual phrasings may be missed, and anything
  it can't match to a reported line is marked *can't check* rather than guessed.
- **Yahoo's data has gaps.** Some quarters lack fields, and missing values stay missing rather than becoming zero. Industry
  peer lists are US-centric.
- **Scenarios are a simulation, not a forecast.** They only know the company's own past.

## Built by

**Yashank Rajvanshi**, Autonomous Systems · Computer Vision · Decision Intelligence
[yashank1103@gmail.com](mailto:yashank1103@gmail.com) · [GitHub](https://github.com/Yashank11) ·
[LinkedIn](https://www.linkedin.com/in/yashank-rajvanshi-a562a1226/) · [Repository](https://github.com/Yashank11/finance_ai)
