import { useEffect, useState } from 'react'
import type { CaseProps } from '../App'
import { api } from '../api'
import type { Simulation } from '../types'
import { money, num, pct, signed } from '../format'
import { Histogram } from '../components/charts'
import { Cite, Empty, ErrorNote, Loading, Section, Source, Tile } from '../components/paper'
import { cx } from '../cx'

export default function Scenarios({ c, ticker }: CaseProps) {
  const [mode, setMode] = useState<'sequential' | 'seasonal'>('sequential')
  const [growth, setGrowth] = useState(0)
  const [vol, setVol] = useState(1)
  const [margin, setMargin] = useState(0)
  const [sim, setSim] = useState<Simulation | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    const id = window.setTimeout(() => {
      api.simulate(ticker, { growth_shift: growth, vol_mult: vol, margin_shift: margin, mode }).then(
        (r) => live && (setSim(r), setErr(null)),
        (e) => live && setErr((e as Error).message),
      )
    }, 180)
    return () => {
      live = false
      window.clearTimeout(id)
    }
  }, [ticker, growth, vol, margin, mode])
  const cur = c.profile.financial_currency
  const f = (v: number) => money(v, cur)
  return (
    <div className="flex flex-col gap-6">
      <Section
        title="What next quarter could look like"
        kicker="Twenty thousand quarters drawn from this company’s own history"
        aside={<Source kind="rule">Monte Carlo · seeded, so repeatable</Source>}
      >
        <div className="no-print grid grid-cols-1 gap-5 border-b bd pb-5 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="caps ink-3 mb-1.5">Model</div>
            <div className="flex gap-1.5">
              {(['sequential', 'seasonal'] as const).map((m) => (
                <button key={m} onClick={() => setMode(m)} className={cx('rounded-[3px] border bd-2 px-2.5 py-1 font-mono text-[0.75rem]', mode === m && 'bg-[var(--ink)] text-[var(--paper)]')} aria-pressed={mode === m}>
                  {m}
                </button>
              ))}
            </div>
            <div className="ink-3 mt-1 text-[0.72rem]">{mode === 'sequential' ? 'grow last quarter by recent q/q growth' : 'grow the same quarter last year by recent y/y growth'}</div>
          </div>
          {(
            [
              ['Growth tilt', growth, setGrowth, -15, 15, 0.5, (v: number) => `${signed(v, 1)} pts`],
              ['Uncertainty', vol, setVol, 0.5, 3, 0.1, (v: number) => `${v.toFixed(1)}× history`],
              ['Margin tilt', margin, setMargin, -10, 10, 0.5, (v: number) => `${signed(v, 1)} pts`],
            ] as [string, number, (v: number) => void, number, number, number, (v: number) => string][]
          ).map(([t, v, set, lo, hi, step, fmt]) => (
            <label key={t} className="flex flex-col gap-1">
              <span className="caps ink-3 flex justify-between">
                {t} <span className="ink normal-case tracking-normal">{fmt(v)}</span>
              </span>
              <input type="range" min={lo} max={hi} step={step} value={v} onChange={(e) => set(Number(e.target.value))} aria-label={t} />
            </label>
          ))}
        </div>
        {err && <ErrorNote>{err}</ErrorNote>}
        {!sim && !err && <Loading>Drawing quarters…</Loading>}
        {sim && !sim.available && <Empty title="Can’t simulate">{sim.why}</Empty>}
        {sim && sim.available && (
          <div className="mt-5 flex flex-col gap-6">
            <div>
              <div className="caps ink-3 mb-1">Revenue, quarter to {sim.target_short}</div>
              <Histogram
                counts={sim.histogram.counts}
                edges={sim.histogram.edges}
                fmt={f}
                band={sim.guidance ? { lo: sim.guidance.lo, hi: sim.guidance.hi, label: 'management’s guidance' } : undefined}
                refs={[
                  ...(sim.consensus?.avg ? [{ v: sim.consensus.avg, label: 'Consensus' }] : []),
                  { v: sim.revenue['50'], label: 'Median' },
                ]}
              />
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-4">
              {sim.guidance && (
                <Tile
                  label="Lands inside guidance"
                  value={`${sim.guidance.p_within}%`}
                  note={
                    <>
                      below the range {sim.guidance.p_below}% · above {sim.guidance.p_above}% · guided <Cite ticker={ticker} transcript={sim.guidance.made_in} cite={sim.guidance.cite} />
                    </>
                  }
                />
              )}
              {sim.consensus && <Tile label="Beats consensus" value={`${sim.consensus.p_above}%`} note={`consensus ${f(sim.consensus.avg ?? 0)} from ${sim.consensus.analysts ?? '—'} analysts`} />}
              <Tile label="Middle 50%" value={`${f(sim.revenue['25'])}–${f(sim.revenue['75']).replace(/^[^\d−-]+/, '')}`} note={`90% of draws between ${f(sim.revenue['5'])} and ${f(sim.revenue['95'])}`} />
              <Tile label="Operating loss" value={sim.p_loss != null ? `${sim.p_loss}%` : '—'} note={sim.op_income ? `median operating income ${f(sim.op_income['50'])}` : 'no margin history'} tone={sim.p_loss != null && sim.p_loss > 20 ? 'red' : undefined} />
            </div>
            <div className="ink-2 rounded-[3px] border border-dashed bd-2 p-3 font-mono text-[0.75rem] leading-relaxed">
              <b>Basis:</b> {sim.basis.n} quarters of {sim.basis.mode === 'sequential' ? 'quarter-on-quarter' : 'year-on-year'} growth from {sim.basis.from}. Mean {pct(sim.basis.mean, 1, true)},
              spread {num(sim.basis.sd, 1)} pts (never below {sim.basis.floor}, because a handful of quarters understates how wrong a forecast can be), drawn from a {sim.basis.dist}.
              Operating margin is drawn around its recent mean of {pct(sim.margins.op_mean)}. This is a simulation, not a forecast: it only knows the company’s past.
            </div>
          </div>
        )}
      </Section>
    </div>
  )
}
