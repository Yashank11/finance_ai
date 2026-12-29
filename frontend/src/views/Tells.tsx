import type { CaseProps } from '../App'
import { Dumbbell, Spark } from '../components/charts'
import { Btn, Empty, Loading, Section, Source } from '../components/paper'
import { num, roleLabel, signed } from '../format'
import { href } from '../route'

const LEXICON: Record<string, string> = {
  Hedges: 'approximately, roughly, around, may, might, could, possibly, perhaps, somewhat, relatively, fairly, generally, largely, mostly, we believe, we think, I think, I believe, it appears, seems, likely, potentially, to some extent, sort of, kind of, a bit, a little, in the range of, ballpark, hopefully, tend to, more or less, broadly, we feel, we hope, not as, should position',
  Deflections: 'we don’t disclose, we don’t break out, we don’t guide, not going to comment, can’t comment, rather not speculate, too early to say/tell, premature, as I said, as we mentioned, I’d point you to, refer you to, I wouldn’t read too much into, a number of moving pieces, moving parts, we’ll share more, more to come, at the appropriate time, not going to get into, take that offline, what I’d say is, the way to think about it, don’t want to get ahead of, a number of factors, outside our control, at that level of detail',
  Certainty: 'definitely, certainly, clearly, confident, committed, absolutely, always, never, no doubt, guarantee, without question, undoubtedly, firmly, conviction, speaks for itself, has never been, the strongest, record',
  Figures: 'any number with a unit or currency ($417 million, 22%, 80 basis points); bare years are ignored',
}

export default function Tells({ c, tm, ticker, openFile }: CaseProps) {
  if (!c.calls.length)
    return (
      <Empty title="No testimony to read" action={!c.fictional && <Btn kind="ink" onClick={openFile}>File a transcript</Btn>}>
        The tells are measured from what management says, so they need at least one filed call.
      </Empty>
    )
  if (!tm) return <Loading />
  const calls = tm.calls
  const latest = calls[calls.length - 1]
  const short = (l: string) => l.replace(/ call$/i, '')
  const series = (f: (x: (typeof calls)[number]) => number | null | undefined) => calls.map((x) => ({ label: short(x.label), v: f(x) ?? null }))
  return (
    <div className="flex flex-col gap-6">
      <Section
        title="The script gap"
        kicker="How differently management sounds once the prepared remarks end"
        aside={<Source kind="rule">word counts, no model</Source>}
      >
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <div className="caps ink-3 mb-2">Tone, from −1 (all downbeat words) to +1 (all upbeat)</div>
            <Dumbbell
              rows={calls.map((x) => ({ label: short(x.label), a: x.prepared?.tone ?? null, b: x.qa?.tone ?? null }))}
              domain={[-1, 1]}
              fmt={(v) => signed(v, 1)}
              aName="Prepared remarks"
              bName="Q&A answers"
            />
          </div>
          <div className="flex flex-col gap-3">
            {calls.map((x) => (
              <div key={x.id} className="flex items-center gap-3 border-b bd pb-2">
                <span className="w-28 shrink-0 font-mono text-[0.78rem]">{short(x.label)}</span>
                <span className="font-display w-12 text-3xl leading-none">{x.gap?.index ?? '—'}</span>
                <span className="ink-3 text-[0.78rem] leading-snug">
                  {x.gap
                    ? [
                        x.gap.tone_drop > 0.15 && `tone falls ${num(x.gap.tone_drop, 2)}`,
                        x.gap.hedge_rise > 0.3 && `hedging +${num(x.gap.hedge_rise, 1)}/100 words`,
                        x.gap.specificity_drop > 1 && `${num(x.gap.specificity_drop, 1)} fewer figures/100 words`,
                        x.gap.certainty_drop > 0.5 && 'certainty drops',
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'sounds the same off-script'
                    : 'not enough Q&A to compare'}
                </span>
              </div>
            ))}
            <p className="ink-3 text-[0.75rem] leading-relaxed">
              The script-gap index runs from 0 to 100. It weighs a fall in tone (35%), fewer figures (30%), more hedging (25%) and less certainty (10%), comparing management’s answers in the
              Q&amp;A with its prepared remarks.
            </p>
          </div>
        </div>
      </Section>

      <Section title="Drift across calls" kicker="Management only, per 100 words. Each panel has its own scale.">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {(
            [
              ['Hedges in prepared remarks', (x) => x.prepared?.hedge, (v: number) => num(v, 1)],
              ['Hedges in Q&A', (x) => x.qa?.hedge, (v: number) => num(v, 1)],
              ['Deflections in Q&A (count)', (x) => x.qa?.deflect, (v: number) => String(v)],
              ['Figures in Q&A', (x) => x.qa?.specificity, (v: number) => num(v, 1)],
              ['Figures in prepared remarks', (x) => x.prepared?.specificity, (v: number) => num(v, 1)],
              ['Certainty in prepared remarks', (x) => x.prepared?.certainty, (v: number) => num(v, 1)],
              ['Questions evaded', (x) => x.cross.evaded, (v: number) => String(v)],
              ['Mean evasion score', (x) => x.cross.mean, (v: number) => num(v, 0)],
            ] as [string, (x: (typeof calls)[number]) => number | null | undefined, (v: number) => string][]
          ).map(([t, f, fmt]) => (
            <div key={t} className="flex flex-col">
              <div className="caps ink-3 mb-1 flex-1 text-[0.64rem]">{t}</div>
              <Spark label={t} points={series(f)} fmt={fmt} />
            </div>
          ))}
        </div>
      </Section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Section title="Who hedges" kicker={`${latest.label} · per 100 words unless stated`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] font-mono text-[0.78rem]">
              <thead>
                <tr className="caps ink-3 border-b bd-2 text-right">
                  <th className="py-2 text-left font-normal">Speaker</th>
                  <th className="py-2 font-normal">Words</th>
                  <th className="py-2 font-normal">Hedges</th>
                  <th className="py-2 font-normal">Certainty</th>
                  <th className="py-2 font-normal">Deflections</th>
                  <th className="py-2 font-normal">Figures</th>
                  <th className="py-2 font-normal">Passive %</th>
                  <th className="py-2 font-normal">Tone</th>
                </tr>
              </thead>
              <tbody>
                {latest.speakers.map((s) => (
                  <tr key={s.name} className="border-b bd text-right">
                    <td className="py-2 text-left">
                      {s.name}
                      <div className="ink-3 text-[0.68rem]">{s.title ?? roleLabel(s.role)}</div>
                    </td>
                    <td className="py-2">{s.words}</td>
                    <td className="py-2">{num(s.hedge, 1)}</td>
                    <td className="py-2">{num(s.certainty, 1)}</td>
                    <td className={`py-2 ${s.deflect ? 'c-red font-semibold' : ''}`}>{s.deflect}</td>
                    <td className="py-2">{num(s.specificity, 1)}</td>
                    <td className="py-2">{num(s.passive, 0)}</td>
                    <td className="py-2">{signed(s.tone, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <a href={href(ticker, 'testimony', { t: latest.id })} className="mt-3 inline-block font-mono text-[0.75rem] underline decoration-dotted c-up">
            See every mark in the transcript →
          </a>
        </Section>
        <Section title="Phrases on repeat" kicker={latest.label}>
          {(['deflect', 'hedge', 'certainty'] as const).map((k) => (
            <div key={k} className="mb-4">
              <div className="caps ink-3 mb-1">{k === 'deflect' ? 'Deflections' : k === 'hedge' ? 'Hedges' : 'Certainty'}</div>
              {latest.top[k]?.length ? (
                <ul className="flex flex-wrap gap-1.5">
                  {latest.top[k].map((p) => (
                    <li key={p.phrase} className={`rounded-[3px] border bd-2 px-1.5 py-0.5 font-mono text-[0.75rem] ${k === 'deflect' ? 'c-red' : ''}`}>
                      <span className={k === 'hedge' ? 'mk-hedge' : k === 'deflect' ? 'mk-deflect' : 'mk-certainty'}>{p.phrase}</span> ×{p.n}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="ink-3 text-sm">none</div>
              )}
            </div>
          ))}
        </Section>
      </div>

      <Section title="The word lists" kicker="Every count above comes from these lists, so nothing is scored by a model">
        <dl className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {Object.entries(LEXICON).map(([k, v]) => (
            <div key={k}>
              <dt className="font-display text-lg">{k}</dt>
              <dd className="ink-2 font-mono text-[0.75rem] leading-relaxed">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="ink-3 mt-4 text-[0.78rem]">
          The lists can’t read sarcasm or context. “Record” counts as certainty even in “a record low”. Treat the counts as places to look, not verdicts.
        </p>
      </Section>
    </div>
  )
}
