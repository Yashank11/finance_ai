import { Check, Minus, X } from 'lucide-react'
import type { CaseProps } from '../App'
import { ZoneScale } from '../components/charts'
import { Empty, Section, Source, Stamp, Tile } from '../components/paper'
import { day, num, pct } from '../format'

export default function ForensicsView({ c }: CaseProps) {
  const f = c.forensics
  if (!f.available)
    return (
      <Section title="Forensic accounting" exhibit="C">
        <Empty title="No annual statements">{f.why}</Empty>
      </Section>
    )
  const p = f.piotroski
  const a = f.altman
  const m = f.beneish
  const groups = Array.from(new Set(p.tests?.map((t) => t.group)))
  return (
    <div className="flex flex-col gap-6">
      <Section
        title="Forensic accounting"
        kicker={`Fiscal year to ${day(f.year)}${f.prev_year ? ` compared with ${day(f.prev_year)}` : ''}`}
        exhibit="C"
        aside={<Source kind="rule">published formulas on {c.fictional ? 'demo' : 'Yahoo'} statements</Source>}
      >
        <div className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-4">
          <Tile label="Piotroski F-score" value={p.score != null ? `${p.score}/${p.of}` : '—'} note={p.reading ? `${p.reading} (7–9 strong, 0–3 weak)` : p.why} />
          <Tile label="Altman Z" value={a.applicable ? num(a.score) : 'n/a'} note={a.applicable ? (a.zone ? `${a.zone} zone · ${a.model}` : a.why) : a.why} tone={a.zone === 'distress' ? 'red' : undefined} />
          <Tile label="Beneish M" value={num(m.score)} note={m.score != null ? (m.flagged ? 'above −1.78: flagged for a closer look' : 'below −1.78: no manipulation signal') : m.why} tone={m.flagged ? 'red' : undefined} />
          <Tile
            label="Cash conversion"
            value={f.cash_conversion != null ? `${f.cash_conversion}×` : '—'}
            note={`operating cash ÷ net income · accruals ${pct(f.accruals)} of assets`}
            tone={f.cash_conversion != null && f.cash_conversion < 0.8 ? 'red' : undefined}
          />
        </div>
        {f.receivables_growth != null && (
          <p className="mt-5 text-[0.98rem]">
            Receivables grew <b className={f.receivables_growth > (f.revenue_growth ?? 0) * 1.25 ? 'c-red' : ''}>{pct(f.receivables_growth, 1, true)}</b> against revenue growth of{' '}
            <b>{pct(f.revenue_growth, 1, true)}</b>
            {f.receivables_growth > (f.revenue_growth ?? 0) * 1.25 ? '. Sales are being booked faster than they are being paid for, the most common early sign of trouble.' : '.'}
          </p>
        )}
      </Section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Section title="Piotroski F-score" kicker="Nine pass/fail tests">
          {p.tests ? (
            <div className="flex flex-col gap-4">
              {groups.map((g) => (
                <div key={g}>
                  <div className="caps ink-3 mb-1">{g}</div>
                  <ul className="flex flex-col">
                    {p.tests!.filter((t) => t.group === g).map((t) => (
                      <li key={t.test} className="flex items-start gap-2 border-b bd py-1.5">
                        <span className="mt-0.5 shrink-0" aria-label={t.pass == null ? 'no data' : t.pass ? 'pass' : 'fail'}>
                          {t.pass == null ? <Minus size={16} className="ink-3" /> : t.pass ? <Check size={16} className="c-green" /> : <X size={16} className="c-red" />}
                        </span>
                        <span className="flex-1">{t.test}</span>
                        <span className="ink-3 font-mono text-[0.72rem]">{t.pass == null ? 'no data' : t.detail}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <p className="ink-3 text-sm">{p.why}</p>
          )}
        </Section>

        <div className="flex flex-col gap-6">
          <Section title="Altman Z-score" kicker={a.model ?? 'Bankruptcy-risk discriminant'}>
            {!a.applicable ? (
              <p className="ink-2 text-sm">{a.why}</p>
            ) : a.score == null ? (
              <p className="ink-3 text-sm">{a.why}</p>
            ) : (
              <>
                <ZoneScale
                  label="Altman Z on its zones"
                  value={a.score}
                  min={0}
                  max={Math.max(6, (a.safe ?? 3) * 2)}
                  zones={[
                    { from: 0, to: a.distress ?? 1.8, name: 'distress', tone: 'bad' },
                    { from: a.distress ?? 1.8, to: a.safe ?? 3, name: 'grey', tone: 'mid' },
                    { from: a.safe ?? 3, to: Math.max(6, (a.safe ?? 3) * 2), name: 'safe', tone: 'good' },
                  ]}
                />
                <table className="mt-3 w-full font-mono text-[0.75rem]">
                  <tbody>
                    {a.components?.map((x) => (
                      <tr key={x.name} className="border-b bd text-right">
                        <td className="py-1.5 text-left">{x.name}</td>
                        <td className="py-1.5">{num(x.value, 3)}</td>
                        <td className="ink-3 py-1.5">× {x.weight}</td>
                        <td className="py-1.5 font-semibold">{num(x.contrib, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </Section>

          <Section title="Beneish M-score" kicker="Eight-variable earnings-manipulation screen" aside={m.flagged != null && <Stamp status={m.flagged ? 'broken' : 'kept'}>{m.flagged ? 'flagged' : 'clear'}</Stamp>}>
            {m.score == null ? (
              <p className="ink-3 text-sm">{m.why}</p>
            ) : (
              <>
                <ZoneScale
                  label="Beneish M against the −1.78 threshold"
                  value={m.score}
                  min={-4}
                  max={0}
                  zones={[
                    { from: -4, to: -1.78, name: 'unlikely manipulator', tone: 'good' },
                    { from: -1.78, to: 0, name: 'flag', tone: 'bad' },
                  ]}
                  marks={[{ v: -1.78, label: '−1.78' }]}
                />
                <p className="ink-3 mt-1 text-xs">Each index is 1.0 when nothing changed. Pressure shows how far it pushes the score towards the flag.</p>
                <table className="mt-2 w-full font-mono text-[0.75rem]">
                  <thead>
                    <tr className="caps ink-3 border-b bd-2 text-right">
                      <th className="py-1 text-left font-normal">Index</th>
                      <th className="py-1 font-normal">Value</th>
                      <th className="py-1 font-normal">Pressure</th>
                    </tr>
                  </thead>
                  <tbody>
                    {m.components?.map((x) => (
                      <tr key={x.key} className="border-b bd text-right" title={x.meaning}>
                        <td className="py-1.5 text-left">
                          <span className="font-semibold">{x.key}</span> <span className="ink-3">{x.name}</span>
                          {x.assumed && <span className="c-amber"> (no data, assumed neutral)</span>}
                        </td>
                        <td className="py-1.5">{num(x.value, 3)}</td>
                        <td className={`py-1.5 ${(x.pressure ?? 0) > 0.05 ? 'c-red font-semibold' : 'ink-2'}`}>{x.pressure != null ? (x.pressure > 0 ? '+' : '') + x.pressure.toFixed(2) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </Section>
        </div>
      </div>

      {f.history && f.history.length > 1 && (
        <Section title="The scores, year by year">
          <table className="w-full max-w-xl font-mono text-[0.8rem]">
            <thead>
              <tr className="caps ink-3 border-b bd-2 text-right">
                <th className="py-2 text-left font-normal">Fiscal year to</th>
                <th className="py-2 font-normal">F-score</th>
                <th className="py-2 font-normal">Altman Z</th>
                <th className="py-2 font-normal">Beneish M</th>
              </tr>
            </thead>
            <tbody>
              {f.history.map((h) => (
                <tr key={h.year} className="border-b bd text-right">
                  <td className="py-2 text-left">{day(h.year)}</td>
                  <td className="py-2">{h.piotroski ?? '—'}</td>
                  <td className="py-2" title={h.altman == null ? 'Needs that year’s market value or full inputs' : undefined}>
                    {num(h.altman)}
                  </td>
                  <td className={`py-2 ${h.beneish != null && h.beneish > -1.78 ? 'c-red' : ''}`}>{num(h.beneish)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}
    </div>
  )
}
