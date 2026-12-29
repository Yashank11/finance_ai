import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import type { CaseProps } from '../App'
import { Columns, Spark } from '../components/charts'
import { Section, Source } from '../components/paper'
import { day, money, num, pct, signed } from '../format'
import type { Num } from '../types'

const Cell = ({ v, title }: { v: string; title?: string }) => (
  <td className={`py-2 pr-4 text-right tabular-nums ${v === '—' ? 'ink-3' : ''}`} title={v === '—' ? title ?? 'Not reported by Yahoo Finance' : undefined}>
    {v}
  </td>
)

export default function Numbers({ c }: CaseProps) {
  const p = c.profile
  const cur = p.financial_currency ?? p.currency
  const qs = c.quarters
  const [more, setMore] = useState(false)
  const est = c.estimates
  const periods: Record<string, string> = { '0q': 'Current quarter', '+1q': 'Next quarter', '0y': 'Current year', '+1y': 'Next year' }
  const ann = [...c.annual].sort((a, b) => (a.period_end < b.period_end ? -1 : 1))
  const annRows: [string, string, 'money' | 'shares'][] = [
    ['revenue', 'Revenue', 'money'],
    ['gross_profit', 'Gross profit', 'money'],
    ['ebit', 'EBIT', 'money'],
    ['net_income', 'Net income', 'money'],
    ['ocf', 'Operating cash flow', 'money'],
    ['total_assets', 'Total assets', 'money'],
    ['total_liabilities', 'Total liabilities', 'money'],
    ['receivables', 'Receivables', 'money'],
    ['long_term_debt', 'Long-term debt', 'money'],
    ['equity', 'Shareholders’ equity', 'money'],
    ['shares', 'Shares outstanding', 'shares'],
  ]
  const margin = (k: 'gross_margin' | 'op_margin' | 'net_margin') => qs.map((q) => ({ label: q.short, v: q[k] }))
  return (
    <div className="flex flex-col gap-6">
      <Section title={p.name} kicker={[p.exchange, p.country].filter(Boolean).join(' · ')} exhibit="A" aside={<Source kind={c.fictional ? 'fiction' : 'observed'}>{c.fictional ? 'demo data' : `Yahoo Finance · ${day(c.fetched_at)}`}</Source>}>
        <div className="grid grid-cols-2 gap-4 font-mono text-sm sm:grid-cols-3 lg:grid-cols-6">
          {[
            ['Price', p.price != null ? `${num(p.price)} ${p.currency ?? ''}` : '—'],
            ['Market value', money(p.market_cap, p.currency)],
            ['Trailing P/E', num(p.trailing_pe, 1)],
            ['Forward P/E', num(p.forward_pe, 1)],
            ['Employees', p.employees?.toLocaleString() ?? '—'],
            ['Sector', p.sector ?? '—'],
          ].map(([k, v]) => (
            <div key={k}>
              <div className="caps ink-3">{k}</div>
              <div className="mt-0.5 truncate">{v}</div>
            </div>
          ))}
        </div>
        {p.summary && (
          <p className="ink-2 mt-5 max-w-3xl text-[0.95rem] leading-relaxed">
            {more ? p.summary : `${p.summary.slice(0, 320)}${p.summary.length > 320 ? '…' : ''}`}{' '}
            {p.summary.length > 320 && (
              <button className="font-mono text-xs underline decoration-dotted" onClick={() => setMore((m) => !m)}>
                {more ? 'less' : 'more'}
              </button>
            )}
          </p>
        )}
        {c.gaps.length > 0 && (
          <div className="mt-4 font-mono text-[0.75rem] c-amber">
            Yahoo didn’t supply: {c.gaps.join('; ')}. Missing values stay missing; nothing is filled in.
          </div>
        )}
      </Section>

      <Section title="Revenue by quarter" kicker={`${cur ?? ''} · each bar is one three-month period, labelled by its real end date`}>
        <Columns
          label="Quarterly revenue"
          data={qs.map((q) => ({
            key: q.period_end,
            label: q.short,
            value: q.revenue,
            tip: (
              <>
                <div className="font-semibold">{q.label}</div>
                <div>Revenue {money(q.revenue, cur)}</div>
                <div>
                  {signed(q.qoq, 1, '%')} q/q · {signed(q.yoy, 1, '%')} y/y
                </div>
              </>
            ),
          }))}
          fmt={(v) => money(v, cur)}
        />
        <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-3">
          {(
            [
              ['gross_margin', 'Gross margin'],
              ['op_margin', 'Operating margin'],
              ['net_margin', 'Net margin'],
            ] as const
          ).map(([k, t]) => (
            <div key={k}>
              <div className="caps ink-3 mb-1">{t}</div>
              <Spark label={t} points={margin(k)} fmt={(v) => pct(v)} />
            </div>
          ))}
        </div>
        <div className="mt-6">
          <div className="caps ink-3 mb-1">Free cash flow</div>
          <Columns label="Quarterly free cash flow" height={150} data={qs.map((q) => ({ key: q.period_end, label: q.short, value: q.fcf }))} fmt={(v) => money(v, cur)} />
        </div>
      </Section>

      <Section title="Quarterly statements" kicker="Income statement and cash flow">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse font-mono text-[0.8rem]">
            <thead>
              <tr className="caps ink-3 border-b bd-2 text-right">
                <th className="py-2 pr-4 text-left font-normal">Period</th>
                {['Revenue', 'q/q', 'y/y', 'Gross m.', 'Op. m.', 'Net m.', 'EPS', 'Op. cash', 'Free cash'].map((h) => (
                  <th key={h} className="py-2 pr-4 font-normal">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...qs].reverse().map((q) => (
                <tr key={q.period_end} className="border-b bd">
                  <td className="py-2 pr-4">{q.label}</td>
                  <Cell v={money(q.revenue, cur)} />
                  <Cell v={signed(q.qoq, 1, '%')} title="Needs the previous quarter" />
                  <Cell v={signed(q.yoy, 1, '%')} title="Needs the same quarter a year earlier" />
                  <Cell v={pct(q.gross_margin)} />
                  <Cell v={pct(q.op_margin)} />
                  <Cell v={pct(q.net_margin)} />
                  <Cell v={num(q.diluted_eps)} />
                  <Cell v={money(q.ocf, cur)} />
                  <Cell v={money(q.fcf, cur)} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {ann.length > 0 && (
        <Section title="Annual statements" kicker="The inputs to the forensic scores">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse font-mono text-[0.8rem]">
              <thead>
                <tr className="caps ink-3 border-b bd-2 text-right">
                  <th className="py-2 pr-4 text-left font-normal">Fiscal year to</th>
                  {ann.map((a) => (
                    <th key={a.period_end} className="py-2 pr-4 font-normal">
                      {day(a.period_end)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {annRows.map(([k, t, kind]) => (
                  <tr key={k} className="border-b bd">
                    <td className="py-2 pr-4">{t}</td>
                    {ann.map((a) => {
                      const v = a[k] as Num
                      return <Cell key={a.period_end} v={kind === 'shares' ? (v != null ? `${(v / 1e6).toFixed(1)}m` : '—') : money(v, cur)} />
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Section title="What analysts expect" kicker="Consensus estimates" aside={<Source kind="observed">Yahoo Finance</Source>}>
          {est.revenue || est.eps ? (
            <table className="w-full border-collapse font-mono text-[0.8rem]">
              <thead>
                <tr className="caps ink-3 border-b bd-2 text-right">
                  <th className="py-2 pr-3 text-left font-normal">Period</th>
                  <th className="py-2 pr-3 font-normal">Revenue</th>
                  <th className="py-2 pr-3 font-normal">EPS</th>
                  <th className="py-2 font-normal">Analysts</th>
                </tr>
              </thead>
              <tbody>
                {Object.keys(periods)
                  .filter((k) => est.revenue?.[k] || est.eps?.[k])
                  .map((k) => (
                    <tr key={k} className="border-b bd text-right">
                      <td className="py-2 pr-3 text-left">{periods[k]}</td>
                      <td className="py-2 pr-3" title={`range ${money(est.revenue?.[k]?.low, cur)}–${money(est.revenue?.[k]?.high, cur)}`}>
                        {money(est.revenue?.[k]?.avg, cur)}
                      </td>
                      <td className="py-2 pr-3">{num(est.eps?.[k]?.avg)}</td>
                      <td className="py-2">{est.revenue?.[k]?.analysts ?? est.eps?.[k]?.analysts ?? '—'}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          ) : (
            <p className="ink-3 text-sm">Yahoo has no consensus estimates for this company.</p>
          )}
        </Section>
        <Section title="In the press" kicker="Recent headlines" aside={<Source kind="observed">Yahoo Finance news</Source>}>
          {c.news.length ? (
            <ul className="flex flex-col gap-3">
              {c.news.slice(0, 8).map((n) => (
                <li key={n.url} className="border-b bd pb-2">
                  <a href={n.url} target="_blank" rel="noreferrer" className="group inline-flex items-start gap-1.5 font-serif leading-snug hover:underline">
                    {n.title} <ExternalLink size={12} className="ink-3 mt-1 shrink-0" />
                  </a>
                  <div className="ink-3 font-mono text-[0.7rem]">
                    {n.publisher} · {n.published ? day(n.published) : ''}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ink-3 text-sm">{c.fictional ? 'A fictional company makes no headlines.' : 'No recent headlines from Yahoo.'}</p>
          )}
        </Section>
      </div>
    </div>
  )
}
