import { useEffect, useState } from 'react'
import type { CaseProps } from '../App'
import { api } from '../api'
import { href } from '../route'
import type { Peers, Snapshot } from '../types'
import { money, num, pct } from '../format'
import { InlineBar } from '../components/charts'
import { ErrorNote, Loading, Section, Source } from '../components/paper'
import { cx } from '../cx'

const COLS: { k: keyof Snapshot; t: string; bar?: boolean; f: (v: number | null) => string }[] = [
  { k: 'revenue_growth', t: 'Revenue growth', bar: true, f: (v) => pct(v, 1, true) },
  { k: 'gross_margin', t: 'Gross margin', bar: true, f: (v) => pct(v) },
  { k: 'op_margin', t: 'Operating margin', bar: true, f: (v) => pct(v) },
  { k: 'net_margin', t: 'Net margin', f: (v) => pct(v) },
  { k: 'roe', t: 'Return on equity', f: (v) => pct(v) },
  { k: 'forward_pe', t: 'Forward P/E', f: (v) => num(v, 1) },
  { k: 'year_change', t: '1-year share move', f: (v) => pct(v, 1, true) },
]

export default function Lineup({ c, ticker }: CaseProps) {
  const [source, setSource] = useState<'yahoo' | 'ai'>('yahoo')
  const [data, setData] = useState<Peers | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  useEffect(() => {
    let live = true
    api.peers(ticker, source).then(
      (d) => {
        if (!live) return
        setData(d)
        setErr(null)
        setBusy(false)
      },
      (e) => {
        if (!live) return
        setErr((e as Error).message)
        setBusy(false)
      },
    )
    return () => {
      live = false
    }
  }, [ticker, source])

  const rows = data ? [...(data.self ? [data.self] : []), ...data.peers] : []
  const max = (k: keyof Snapshot) => Math.max(1, ...rows.map((r) => Math.abs((r[k] as number) ?? 0)))
  return (
    <Section
      title="The line-up"
      kicker="Standing next to the competition"
      aside={
        <>
          {data?.source === 'ai' && data.model ? <Source kind="ai">{`peers chosen by ${data.model}`}</Source> : null}
          <Source kind="observed">figures: Yahoo Finance</Source>
        </>
      }
    >
      {!c.fictional && (
        <div className="no-print mb-4 flex flex-wrap gap-2" role="tablist">
          {(
            [
              ['yahoo', 'Yahoo industry list'],
              ['ai', 'Suggest local peers (AI)'],
            ] as const
          ).map(([k, t]) => (
            <button
              key={k}
              role="tab"
              aria-selected={source === k}
              onClick={() => {
                setBusy(true)
                setSource(k)
              }}
              className={cx('rounded-[3px] border bd-2 px-3 py-1 font-mono text-[0.75rem]', source === k && 'bg-[var(--ink)] text-[var(--paper)]')}
            >
              {t}
            </button>
          ))}
        </div>
      )}
      {busy && <Loading>Looking up each company on Yahoo Finance…</Loading>}
      {err && !busy && <ErrorNote>{err}</ErrorNote>}
      {data && !busy && (
        <>
          <p className="ink-2 mb-4 text-[0.92rem]">{data.note}</p>
          {rows.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse font-mono text-[0.78rem]">
                <thead>
                  <tr className="caps ink-3 border-b bd-2 text-right">
                    <th className="py-2 pr-3 text-left font-normal">Company</th>
                    <th className="py-2 pr-3 font-normal">Market value</th>
                    {COLS.map((col) => (
                      <th key={col.k} className={cx('py-2 pr-3 font-normal', col.bar && 'w-36')}>
                        {col.t}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.ticker} className={cx('border-b bd text-right', i === 0 && data.self && 'bg-[color-mix(in_srgb,var(--hilite)_35%,transparent)]')}>
                      <td className="py-2 pr-3 text-left">
                        <a href={href(r.ticker, 'brief')} className="font-semibold underline decoration-dotted underline-offset-2">
                          {r.ticker}
                        </a>
                        {i === 0 && data.self && <span className="ink-3"> (this company)</span>}
                        <div className="ink-3 max-w-[13rem] truncate text-[0.7rem]">{r.name}</div>
                      </td>
                      <td className="py-2 pr-3">{money(r.market_cap, r.currency)}</td>
                      {COLS.map((col) => (
                        <td key={col.k} className="py-2 pr-3">
                          {col.bar ? <InlineBar v={r[col.k] as number | null} max={max(col.k)} fmt={(v) => col.f(v)} /> : col.f(r[col.k] as number | null)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="ink-3 text-sm">No comparable companies found.</p>
          )}
          {data.dropped && data.dropped.length > 0 && <p className="ink-3 mt-3 font-mono text-[0.72rem]">Suggested but unknown to Yahoo, so dropped: {data.dropped.join(', ')}</p>}
          <p className="ink-3 mt-3 text-[0.75rem]">Ratios are Yahoo’s trailing-twelve-month figures, in each company’s own reporting currency. Market values are not converted between currencies.</p>
        </>
      )}
    </Section>
  )
}
