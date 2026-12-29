import { useEffect, useMemo, useRef, useState } from 'react'
import type { CaseProps } from '../App'
import { Btn, Cite, Empty, Loading, Section, Source, Stamp } from '../components/paper'
import { cx } from '../cx'
import { plural } from '../format'
import type { Exchange } from '../types'

const VERDICTS = ['evaded', 'partial', 'answered'] as const
const TONE = { evaded: 'var(--redpen)', partial: 'var(--amber)', answered: 'var(--green)' }

function Dial({ score, verdict }: { score: number; verdict: Exchange['verdict'] }) {
  const r = 22
  const c = 2 * Math.PI * r
  return (
    <svg width={58} height={58} viewBox="0 0 58 58" role="img" aria-label={`Evasion score ${score} of 100`} className="shrink-0">
      <circle cx={29} cy={29} r={r} fill="none" stroke="var(--rule)" strokeWidth={5} />
      <circle cx={29} cy={29} r={r} fill="none" stroke={TONE[verdict]} strokeWidth={5} strokeDasharray={`${(score / 100) * c} ${c}`} strokeLinecap="round" transform="rotate(-90 29 29)" />
      <text x={29} y={29} dy="0.35em" textAnchor="middle" className="fill-[var(--ink)] font-mono text-[14px] font-semibold">
        {score}
      </text>
    </svg>
  )
}

export default function Cross({ c, tm, ticker, params, openFile }: CaseProps) {
  const [call, setCall] = useState<string>(params.get('t') ?? 'all')
  const [only, setOnly] = useState<Set<string>>(new Set(VERDICTS))
  const focus = params.get('q') ? Number(params.get('q')) : null
  const box = useRef<HTMLDivElement>(null)
  const items = useMemo(() => (tm?.cross ?? []).filter((x) => (call === 'all' || x.transcript === call) && only.has(x.verdict)), [tm, call, only])
  useEffect(() => {
    if (focus == null) return
    box.current?.querySelector(`[data-q="${params.get('t')}-${focus}"]`)?.scrollIntoView({ block: 'start' })
  }, [focus, params, tm])

  if (!c.calls.length)
    return (
      <Empty title="Nobody has been cross-examined yet" action={!c.fictional && <Btn kind="ink" onClick={openFile}>File a transcript</Btn>}>
        File a call that includes its Q&amp;A. Every analyst question is then matched with management’s answer and scored for evasion.
      </Empty>
    )
  if (!tm) return <Loading />

  return (
    <div className="flex flex-col gap-6" ref={box}>
      <Section title="Did they answer the question?" kicker="Each analyst question against the answer it got" aside={<Source kind="rule">scored by stated rules</Source>}>
        <div className="flex flex-col gap-2.5">
          {tm.calls.map((x) => {
            const n = x.cross.n || 1
            return (
              <div key={x.id} className="grid grid-cols-[7.5rem_1fr_4.5rem] items-center gap-3 font-mono text-[0.75rem] sm:grid-cols-[9rem_1fr_6rem]">
                <span className="truncate">{x.label.replace(/ call$/i, '')}</span>
                <span className="flex h-5 gap-[2px] overflow-hidden" role="img" aria-label={`${x.cross.evaded} evaded, ${x.cross.partial} partial, ${x.cross.answered} answered`}>
                  {VERDICTS.map((v) =>
                    x.cross[v] ? (
                      <span key={v} className="flex items-center justify-center rounded-[2px] text-[0.66rem] font-semibold text-[var(--sheet)]" style={{ width: `${(x.cross[v] / n) * 100}%`, background: TONE[v] }}>
                        {x.cross[v]}
                      </span>
                    ) : null,
                  )}
                  {!x.cross.n && <span className="ink-3">no Q&amp;A found</span>}
                </span>
                <span className="ink-3 text-right">mean {x.cross.mean ?? '—'}</span>
              </div>
            )
          })}
          <div className="mt-1 flex flex-wrap gap-4 font-mono text-[0.7rem] ink-2">
            {VERDICTS.map((v) => (
              <span key={v} className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: TONE[v] }} />
                {v} {v === 'evaded' ? '(55+)' : v === 'partial' ? '(30–54)' : '(under 30)'}
              </span>
            ))}
          </div>
        </div>
      </Section>

      <div className="no-print flex flex-wrap items-center gap-3">
        <select value={call} onChange={(e) => setCall(e.target.value)} className="rounded-[3px] border bd-2 bg-transparent px-2 py-1 font-mono text-[0.78rem]" aria-label="Which call">
          <option value="all">All calls</option>
          {tm.calls.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </select>
        {VERDICTS.map((v) => (
          <label key={v} className="inline-flex items-center gap-1.5 font-mono text-[0.78rem]">
            <input
              type="checkbox"
              checked={only.has(v)}
              onChange={() =>
                setOnly((s) => {
                  const n = new Set(s)
                  if (n.has(v)) n.delete(v)
                  else n.add(v)
                  return n
                })
              }
            />
            {v}
          </label>
        ))}
        <span className="ink-3 font-mono text-[0.75rem]">{plural(items.length, 'exchange')}</span>
      </div>

      <ol className="flex flex-col gap-4">
        {items.map((x) => (
          <li key={`${x.transcript}-${x.n}`} data-q={`${x.transcript}-${x.n}`} className={cx('sheet rounded-[3px] p-4 sm:p-5', focus === x.n && params.get('t') === x.transcript && 'ring-2 ring-[var(--up)]')}>
            <div className="flex flex-wrap items-start gap-4">
              <Dial score={x.score} verdict={x.verdict} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Stamp status={x.verdict} />
                  <span className="font-mono text-[0.78rem]">
                    {x.transcript_label} · question {x.n}
                    {x.follow_up && ' (follow-up)'}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-[1.6rem_1fr] gap-x-2 gap-y-3 font-mono text-[0.86rem] leading-relaxed">
                  <span className="font-semibold c-up">Q.</span>
                  <div>
                    <div className="ink-3 mb-0.5 text-[0.72rem]">
                      {x.analyst}
                      {x.firm ? `, ${x.firm}` : ''} · <Cite ticker={ticker} transcript={x.transcript!} turn={x.q_turn} cite={x.q_cite} />
                    </div>
                    {x.question}
                  </div>
                  <span className="font-semibold">A.</span>
                  <div>
                    <div className="ink-3 mb-0.5 text-[0.72rem]">
                      {x.answered_by.join(' & ')} · <Cite ticker={ticker} transcript={x.transcript!} turn={x.a_turns[0]} cite={x.a_cite} />
                    </div>
                    {x.answer}
                  </div>
                </div>
              </div>
              <div className="w-full border-t bd pt-3 md:w-64 md:border-l md:border-t-0 md:pl-4 md:pt-0">
                <div className="caps ink-3 mb-1.5">Scoring sheet</div>
                {x.reasons.length ? (
                  <ul className="flex flex-col gap-1.5 text-[0.8rem]">
                    {x.reasons.map((r, i) => (
                      <li key={i} className="flex gap-2">
                        <span className={cx('w-9 shrink-0 text-right font-mono font-semibold', r.pts > 0 ? 'c-red' : 'c-green')}>
                          {r.pts > 0 ? '+' : '−'}
                          {Math.abs(r.pts)}
                        </span>
                        <span>
                          {r.why}
                          {r.detail && <span className="ink-3 block font-mono text-[0.7rem]">{r.detail}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="ink-3 text-sm">Nothing to flag.</div>
                )}
                {x.terms.length > 0 && (
                  <div className="ink-3 mt-2 font-mono text-[0.68rem]">
                    question terms: {x.terms.slice(0, 10).join(', ')}
                    {x.coverage != null && ` · ${Math.round(x.coverage * 100)}% covered`}
                  </div>
                )}
              </div>
            </div>
          </li>
        ))}
      </ol>
      <p className="ink-3 text-[0.78rem] leading-relaxed">
        The score starts at 0. Points are added for deflection phrases, for a requested number or date that never comes, for answers that skip the question’s own terms, and for refusing
        part of a multi-part question. Points come off for a requested figure that is given and for a straight yes or no. The result is capped between 0 and 100. These are rules, not
        mind-reading: a short, honest “we don’t know yet” can score as partial.
      </p>
    </div>
  )
}
