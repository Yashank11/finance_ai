# How Tell decides

Every **by rule** result in Tell comes from one of the procedures below. They are deterministic: the same transcript and
the same Yahoo data always give the same ruling. The code for each one is in `backend/services/`.

## Reading a transcript — `transcript.py`

- **Speakers.** A turn starts at a line of the form `Name -- Title`, `Name - Title`, `Name: text`, or a bare name that recurs.
  `Name: text` is accepted only when the name recurs or carries a title in parentheses, so a sentence with a colon isn't read as a speaker.
- **Roles.** Each title is checked in this order: analyst, investor relations, CFO, CEO, other executive. "Vice President" is removed before the
  CEO test, so "Vice President, Investor Relations" is not read as a president. Analysts are also found in the operator's
  introductions ("…comes from Jane Roe with Example Securities").
- **Sections.** The Q&A begins at a heading ("Questions and Answers", "Q&A session"…). With no heading, it begins at the
  first analyst turn, together with the operator's introduction just before it.
- **Layout.** The text is wrapped at 63 characters, plus a 5-character indent on each turn's first line, and paged at 25 lines.
  Citations are `page:line` or `page:line–line`.
- **Sentences.** Decimal points and currency are not sentence ends, so `42.5%` and `$0.15` stay whole.

## Marks and the script gap — `linguistics.py`

Words and phrases are matched against seven lexicons: hedges, certainty, deflections, upbeat words, downbeat words,
uncertainty and forward-looking cues. Figures are numbers that carry a unit or a currency sign. Bare years are not figures.
Where matches overlap, the more specific kind wins.

For each call, management's prepared remarks and its Q&A answers are pooled separately and measured per 100 words:

| Measure | Definition |
|---|---|
| tone | (upbeat − downbeat) / (upbeat + downbeat), from −1 to 1 |
| hedging | hedges per 100 words |
| specificity | figures per 100 words |
| certainty | certainty words per 100 words |

**Script gap**, from 0 to 100:

```
parts      tone        = clamp((tone_prepared − tone_qa) / 1.0)
           hedging     = clamp((hedge_qa − hedge_prepared) / 3.0)
           specificity = clamp((spec_prepared − spec_qa) / 6.0)
           certainty   = clamp((cert_prepared − cert_qa) / 2.0)
index      = 100 × (0.35·tone + 0.25·hedging + 0.30·specificity + 0.10·certainty)
```

`clamp` limits each part to the range 0–1. Only movement in the revealing direction counts: tone falling,
hedging rising, figures disappearing, certainty falling. Calls whose Q&A has fewer than 40 words get no index.

## Cross-examination — `cross.py`

Each analyst question is paired with the management turns that answer it. The score starts at 0 and is limited to 0–100.

| Condition | Points |
|---|---|
| Each deflection phrase in the answer ("as I said", "we don't disclose", "I'd point you to"…) | +22 each, at most +50 |
| Question asks for a number ("how much", "what percentage", "quantify"…) and the answer has none | +30 |
| … and the answer gives one | −15 |
| Question asks *when* and no timeframe is given | +25 |
| … and a timeframe is given ("in the second half", "by 2027"…) | −10 |
| Answer covers under 25% of the question's own content words (3 or more terms) | +20 |
| … under 45% | +10 |
| Yes/no question answered with neither yes nor no, with deflections present | +10 |
| Yes/no question answered directly, with no deflection | −10 |
| Multi-part question, with deflections in the answer | +10 |
| Answer has no figures but two or more upbeat words, when a number or a yes/no was asked for or the answer deflects | +10 |
| Three or more hedges in the answer | +5 |

The verdict is **evaded** at 55 or more, **partial** at 30–54, and **answered** below 30. Every score lists the rows that produced it.

## The promise ledger — `promises.py`

- **Finding guidance.** A sentence is a promise when management uses a forward cue ("we expect", "we anticipate", "we
  continue to expect", "we remain committed"…) about a known metric: revenue, gross margin, operating margin,
  operating expenses, operating income, diluted EPS or free cash flow. Sentences about the past are skipped, for example
  "gross margin was 40.4%, in line with our guidance".
- **Horizon.** "next quarter", "the fourth quarter", "the second half", "fiscal 2026" and similar phrases are resolved to actual
  fiscal periods, using the company's fiscal year end. A horizon stated earlier in the same turn carries forward.
- **Targets.** These forms are read: ranges, "approximately", "at least" and "at most", "roughly flat", "positive", "in line
  with", "up".
- **Resolution** against the quarters reported later:

| Target | Kept when |
|---|---|
| Range | Actual is within the range. Above it is *beat*. For operating expenses, below it is *beat* |
| Approximately, for a margin | Within ±0.5 percentage points |
| Approximately, for an amount | Within ±3% |
| At least / at most | On the right side of the target |
| Roughly flat | Within ±3% of the comparison quarter |
| Positive | Above zero over the whole period. Half-year and full-year targets are summed across their quarters |
| In line with / up | Compared with the named reference quarter |

  A promise whose period hasn't been reported yet is *pending*. For multi-quarter targets, the figure so far is shown.
  When the inputs are missing, the promise is *can't check* rather than guessed.
- **Folding.** The same metric and period promised again on a later call counts as a reaffirmation. A different number
  for the same period is a revision.
- **Credibility** is the number kept or beaten, divided by all promises resolved.

## The notary — `notary.py`

Text is normalised: case, curly quotes, and dashes and hyphens treated as spaces. The quote is then searched for as a run of tokens.

| Result | Rule |
|---|---|
| **Verbatim** | An exact token run |
| **Close** | A window of about the quote's length, anchored on shared content words, with a sequence-match ratio of 0.85 or more |
| **Not in record** | Otherwise. If the best window reached 0.40, it is widened to whole sentences and shown as the closest thing actually said |

When a speaker is given, the attribution is checked as well.

**Figure check.** Every number in AI-written prose (amounts, percentages, multiples) must match a number in the facts or
passages the model was given. A match means within the larger of 0.051 or 1.1%. Dates, years and labels such as
Q3/FY2026 are ignored.

## Forensics — `forensics.py`

- **Piotroski F-score.** Nine tests: profitability (4), leverage and liquidity (3), efficiency (2). A test whose inputs are missing is
  counted as missing, never as a pass.
- **Altman Z.** The original Z for manufacturing sectors, Z″ for others, and not applicable to financials. Distress, grey
  and safe zones are the published cut-offs.
- **Beneish M-score.** Eight indices. A missing index is set to its neutral value. The screen is not scored when DSRI or TATA is
  missing, or when more than two indices are. Flag threshold: −1.78. "Pressure" is each index's contribution relative to
  neutral.

## Seismograph — `seismograph.py`

- The reaction session is the next trading day for releases after the close, and the same day for releases before or during it.
- σ is the standard deviation of daily returns over the 60 trading days before the release. The reaction is the move divided by σ.
- Size: under 1σ is a *tremor*, 1–2σ *noticeable*, 2–3σ *strong*, and 3σ or more *major*.
- Flags compare the sign of the EPS surprise with the sign of the move: *beat but fell*, *missed but rose*, and so on.
  Five-day drift and the volume multiple against the prior 20 days are reported as well.

## Scenarios — `simulate.py`

- **Sequential model.** Next quarter = last quarter × (1 + g). g is drawn from the recent quarter-on-quarter growth rates.
- **Seasonal model.** Next quarter = the same quarter a year earlier × (1 + g). g is drawn from year-on-year rates.
- Draws are Student-t with n − 1 degrees of freedom. The spread is at least 3 points for the sequential model and 4 for the seasonal one,
  because a handful of quarters understates how wrong a forecast can be.
- 20,000 draws, seeded, so results are repeatable. Sliders shift the growth and the margin, and scale the spread.
- The run reports the probability of landing inside management's latest guidance for that quarter, taken from the ledger,
  and of beating the consensus estimate.

## AI parts — `llm.py`, `rag.py`, `brief.py`

- Providers are tried in order: Gemini, Groq, OpenRouter, Mistral. A provider that rate-limits is skipped for 60 s, and one that
  times out or fails to connect is skipped for 120 s. In JSON mode, a reply that doesn't parse counts as a failure.
- **Ask the record.** TF-IDF retrieval over chunks of up to three sentences. Question words are expanded with the words
  management uses for the same thing ("miss" also searches "below expectation", "headwinds"). A retrieved
  analyst question brings the start of the answer it got. The model also receives the numbered facts and the
  **rulings** above: promise statuses and evaded or partial exchanges. Quotes are notarised and figures checked.
- **Closing brief.** The model may cite facts only by their id and quote only passages it was shown. Every quotation is
  notarised and every number checked. The brief is cached until the record changes.
