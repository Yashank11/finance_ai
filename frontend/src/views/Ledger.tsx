import { useEffect, useRef, useState } from 'react'
import type { CaseProps } from '../App'
import { Btn, Cite, Empty, Loading, Section, Source, Stamp, Tile } from '../components/paper'
import { cx } from '../cx'
import { day, money, plural } from '../format'
import { useWidth } from '../route'
import type { PromiseItem } from '../types'

const STATUS_C: Record<string, string> = { kept: 'var(--green)', beat: 'var(--up)', broken: 'var(--redpen)', pending: 'var(--ink-3)', unverifiable: 'var(--ink-3)' }

function target(p: PromiseItem, cur: string | null): string {
  const f = (v: number | undefined) => (v == null ? '—' : p.unit === '%' ? `${v}%` : p.unit === 'per share' ? v.toFixed(2) : money(v, cur))
  switch (p.kind) {
    case 'range':
      return `${f(p.lo)} – ${f(p.hi)}`
    case 'approx':
      return `≈ ${f(p.target)}`
    case 'min':
      return `≥ ${f(p.target)}`
    case 'max':
      return `≤ ${f(p.target)}`
    case 'flat':
      return `roughly flat ${p.basis === 'yoy' ? 'y/y' : 'q/q'}`
    case 'positive':
      return 'positive'
    case 'inline':
      return `in line with ${p.ref ? day(p.ref).slice(3) : 'prior quarter'}`
    case 'up':
      return 'higher'
  }
}

/* Promise threads: a line from the call where it was made to the period it was about. */
function Threads({ items, onPick }: { items: PromiseItem[]; onPick: (id: string) => void }) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const dated = items.filter((p) => p.call_date)
  if (!dated.length) return null
  const t = (s: string) => new Date(s).getTime()
  const starts = dated.map((p) => t(p.call_date!))
  const ends = dated.map((p) => t(p.periods[p.periods.length - 1]))
  const lo = Math.min(...starts, ...ends)
  const hi = Math.max(...starts, ...ends)
  const pad = { l: 64, r: 16, t: 10, b: 26 }
  const rowH = 20
  const h = pad.t + pad.b + dated.length * rowH
  const x = (v: number) => pad.l + ((v - lo) / (hi - lo || 1)) * (w - pad.l - pad.r)
  const months: number[] = []
  const d0 = new Date(lo)
  for (let d = new Date(d0.getFullYear(), d0.getMonth() - (d0.getMonth() % 3), 1); d.getTime() <= hi; d.setMonth(d.getMonth() + 3)) months.push(d.getTime())
  return (
    <div ref={ref} className="w-full">
      {w > 0 && (
        <svg width={w} height={h} role="img" aria-label="Each promise from the call it was made on to the period it covers" className="block overflow-visible">
          {months.map((m) => (
            <g key={m}>
              <line x1={x(m)} x2={x(m)} y1={pad.t} y2={h - pad.b} stroke="var(--rule)" />
              <text x={x(m)} y={h - 8} textAnchor="middle" className="fill-[var(--ink-3)] font-mono text-[9.5px]">
                {new Date(m).toLocaleString('en', { month: 'short' })} ’{String(new Date(m).getFullYear()).slice(2)}
              </text>
            </g>
          ))}
          {dated.map((p, i) => {
            const y = pad.t + i * rowH + rowH / 2
            const a = x(t(p.call_date!))
            const b = x(t(p.periods[p.periods.length - 1]))
            const pa = x(t(p.periods[0]) - 80 * 86400e3)
            return (
              <g key={p.id} className="cursor-pointer" onClick={() => onPick(p.id)}>
                <text x={0} y={y} dy="0.32em" className="fill-[var(--ink)] font-mono text-[10.5px]">
                  {p.id}
                </text>
                <line x1={a} x2={b} y1={y} y2={y} stroke="var(--ink-3)" strokeWidth={1.5} strokeDasharray="2 3" />
                <rect x={Math.max(a, pa)} y={y - 3} width={Math.max(3, b - Math.max(a, pa))} height={6} rx={3} fill={STATUS_C[p.status]} opacity={0.85} />
                <circle cx={a} cy={y} r={4} fill="var(--sheet)" stroke="var(--ink)" strokeWidth={1.5} />
                <circle cx={b} cy={y} r={5} fill={STATUS_C[p.status]} stroke="var(--sheet)" strokeWidth={2} />
                <rect x={0} y={y - rowH / 2} width={w} height={rowH} fill="transparent">
                  <title>{`${p.id} ${p.metric_label}: ${p.status}`}</title>
                </rect>
              </g>
            )
          })}
        </svg>
      )}
      <div className="mt-2 flex flex-wrap gap-4 font-mono text-[0.7rem] ink-2">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full border" style={{ borderColor: 'var(--ink)' }} /> call where it was said
        </span>
        {['kept', 'beat', 'broken', 'pending'].map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: STATUS_C[s] }} /> {s}
          </span>
        ))}
      </div>
    </div>
  )
}

export default function LedgerView({ c, tm, ticker, params, openFile }: CaseProps) {
  const focus = params.get('p')
  const [open, setOpen] = useState<string | null>(focus)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!focus || !tm) return
    box.current?.querySelector(`[data-p="${focus}"]`)?.scrollIntoView({ block: 'center' })
  }, [focus, tm])
  if (!c.calls.length)
    return (
      <Empty title="No promises on file" action={!c.fictional && <Btn kind="ink" onClick={openFile}>File a transcript</Btn>}>
        Promises are read out of the calls you file: revenue ranges, margin targets, “roughly flat” costs, “cash-flow positive in the second half”. Each is then checked against the
        quarters reported later.
      </Empty>
    )
  if (!tm) return <Loading />
  const led = tm.ledger
  if (!led || !led.items.length)
    return <Empty title="No guidance found">None of the filed calls contains a forward-looking sentence with a metric and a target that Tell could read, such as “we expect revenue between…”.</Empty>
  const cur = c.profile.financial_currency
  const pick = (id: string) => {
    setOpen(id)
    box.current?.querySelector(`[data-p="${id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }
  return (
    <div className="flex flex-col gap-6" ref={box}>
      <Section title="The promise ledger" kicker="Guidance, then what happened" aside={<Source kind="rule">read from the calls · checked against reported quarters</Source>}>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_2fr]">
          <div className="flex flex-col gap-5">
            <Tile label="Kept, of the promises that can be checked" value={led.credibility != null ? `${led.credibility}%` : '—'} tone={led.credibility != null && led.credibility < 50 ? 'red' : undefined} note={`${led.counts.kept + led.counts.beat} kept or beaten · ${led.counts.broken} broken · ${led.counts.pending} pending · ${led.counts.unverifiable} can’t check`} />
            <div>
              <div className="caps ink-3 mb-1.5">By metric</div>
              <ul className="flex flex-col gap-1 font-mono text-[0.8rem]">
                {Object.entries(led.by_metric).map(([m, v]) => (
                  <li key={m} className="flex justify-between border-b bd py-1">
                    <span>{m}</span>
                    <span>
                      <span className="c-green">{v.kept} kept</span> · <span className="c-red">{v.broken} broken</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <Threads items={led.items} onPick={pick} />
        </div>
      </Section>

      <ol className="flex flex-col gap-3">
        {led.items.map((p) => {
          const isOpen = open === p.id
          return (
            <li key={p.id} data-p={p.id} className={cx('sheet rounded-[3px] p-4', focus === p.id && 'ring-2 ring-[var(--up)]')}>
              <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-[3.2rem_1fr_11rem]">
                <div className="font-display text-2xl leading-none">{p.id}</div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-display text-xl">{p.metric_label}</span>
                    <span className="font-mono text-[0.9rem] font-semibold">{target(p, cur)}</span>
                    <span className="ink-2 font-mono text-[0.8rem]">for {p.horizon}{p.horizon_assumed && ' (assumed: next quarter)'}</span>
                  </div>
                  <blockquote className="mt-2 font-serif text-[1.02rem] leading-relaxed">
                    “{p.quote}”
                  </blockquote>
                  <div className="ink-3 mt-1 font-mono text-[0.72rem]">
                    {p.speaker} · {p.made_label} · <Cite ticker={ticker} transcript={p.made_in} line={p.lines?.[0]} cite={p.cite} />
                    {p.revises && <span className="c-amber"> · revises the {p.revises} guidance</span>}
                  </div>
                  {p.reaffirmed.length > 0 && (
                    <div className="mt-2">
                      <button onClick={() => setOpen(isOpen ? null : p.id)} className="font-mono text-[0.75rem] underline decoration-dotted" aria-expanded={isOpen}>
                        Reaffirmed {plural(p.reaffirmed.length, 'time')}
                      </button>
                      {isOpen && (
                        <ul className="mt-2 flex flex-col gap-2 border-l-2 bd-2 pl-3">
                          {p.reaffirmed.map((r) => (
                            <li key={r.made_in} className="text-[0.92rem]">
                              <span className="font-serif">“{r.quote}”</span>
                              <span className="ink-3 font-mono text-[0.72rem]">
                                {' '}
                                — {r.made_label}, <Cite ticker={ticker} transcript={r.made_in} cite={r.cite} />
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
                <div className="flex flex-col items-start gap-2 md:items-end md:text-right">
                  <Stamp status={p.status} className="text-[0.8rem]" />
                  <div className="font-mono text-[0.85rem] font-semibold">{p.actual_label ?? '—'}</div>
                  <div className="ink-3 font-mono text-[0.7rem]">{p.note}</div>
                </div>
              </div>
            </li>
          )
        })}
      </ol>
      <p className="ink-3 text-[0.78rem] leading-relaxed">
        How promises are read: a sentence spoken by management that contains a forward-looking verb (expect, guide, target, committed to…), a metric and a target. A horizon given
        earlier in the same turn, as in “For the fourth quarter, we expect…”, carries forward. Margins count as kept within 0.5 points, “roughly flat” within ±3%. Outcomes come from
        the reported quarters, so a promise about a quarter that isn’t out yet stays pending.
      </p>
    </div>
  )
}
