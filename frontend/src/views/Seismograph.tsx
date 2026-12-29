import type { CaseProps } from '../App'
import { Seismogram } from '../components/charts'
import { Empty, Section, Source, Stamp, Tile } from '../components/paper'
import { day, num, plural, signed, timing } from '../format'

export default function Seismograph({ c }: CaseProps) {
  const ev = c.seismograph.events
  const s = c.seismograph.summary
  const up = c.seismograph.upcoming
  const today = c.fictional ? c.fetched_at.slice(0, 10) : new Date().toISOString().slice(0, 10)
  const days = up ? Math.round((new Date(up.date).getTime() - new Date(today).getTime()) / 86400e3) : null
  return (
    <div className="flex flex-col gap-6">
      <Section
        title="How hard the market shook"
        kicker="Each earnings-day move, measured against the stock’s own ordinary day"
        exhibit="B"
        aside={<Source kind={c.fictional ? 'fiction' : 'observed'}>{c.fictional ? 'simulated prices' : 'Yahoo daily closes'}</Source>}
      >
        {c.prices.length < 70 ? (
          <Empty title="Not enough price history">Yahoo returned too few daily prices to measure normal volatility.</Empty>
        ) : (
          <>
            <Seismogram prices={c.prices} events={ev} />
            <p className="ink-3 mt-2 font-mono text-[0.72rem] leading-relaxed">
              The trace is the daily percentage change in the share price. Spikes mark the session that first traded on each set of results: the next day for results released after
              the close, the same day for results before the open. Each spike is labelled in sigmas, the move divided by the standard deviation of the 60 trading days before it.
              Moves are raw, not adjusted for the market.
            </p>
          </>
        )}
      </Section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[2fr_1fr]">
        <Section title="The readings" kicker={plural(ev.length, 'earnings reaction')}>
          {ev.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse font-mono text-[0.78rem]">
                <thead>
                  <tr className="caps ink-3 border-b bd-2 text-right">
                    <th className="py-2 pr-3 text-left font-normal">Results</th>
                    <th className="py-2 pr-3 font-normal">EPS est.</th>
                    <th className="py-2 pr-3 font-normal">Actual</th>
                    <th className="py-2 pr-3 font-normal">Surprise</th>
                    <th className="py-2 pr-3 font-normal">Move</th>
                    <th className="py-2 pr-3 font-normal normal-case" title="Move in standard deviations of the 60 days before">σ</th>
                    <th className="py-2 pr-3 font-normal">Next 5 days</th>
                    <th className="py-2 pr-3 font-normal">Volume</th>
                    <th className="py-2 text-left font-normal">Reading</th>
                  </tr>
                </thead>
                <tbody>
                  {[...ev].reverse().map((e) => (
                    <tr key={e.date} className="border-b bd text-right align-top">
                      <td className="py-2 pr-3 text-left">
                        {day(e.date)}
                        <div className="ink-3 text-[0.7rem]">{timing(e.timing)}</div>
                      </td>
                      <td className="py-2 pr-3">{num(e.eps_est)}</td>
                      <td className="py-2 pr-3">{num(e.eps_actual)}</td>
                      <td className="py-2 pr-3">{signed(e.surprise_pct, 1, '%')}</td>
                      <td className={`py-2 pr-3 font-semibold ${e.move >= 0 ? 'c-up' : 'c-down'}`}>{signed(e.move, 1, '%')}</td>
                      <td className="py-2 pr-3">{e.z != null ? signed(e.z, 1) : '—'}</td>
                      <td className="py-2 pr-3">{signed(e.drift5, 1, '%')}</td>
                      <td className="py-2 pr-3">{e.volume_x != null ? `${e.volume_x}×` : '—'}</td>
                      <td className="py-2 text-left">
                        <div className="flex flex-col items-start gap-1">
                          <span className="capitalize">{e.quake ?? '—'}</span>
                          {e.flag === 'beat but fell' && <Stamp status="broken">beat but fell</Stamp>}
                          {e.flag === 'missed but rose' && <Stamp status="beat">missed but rose</Stamp>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="ink-3 text-sm">No reported earnings in the price window.</p>
          )}
        </Section>
        <div className="flex flex-col gap-6">
          <Section title="Next on the stand" kicker="From the earnings calendar">
            {up ? (
              <div className="flex flex-col gap-4">
                <Tile label={day(up.date)} value={days === 0 ? 'Today' : days != null && days > 0 ? `${days} days` : 'Due'} note={`${timing(up.timing)} · EPS consensus ${num(up.eps_est)}`} />
                <Tile label="Typical move" value={up.typical_move != null ? `±${up.typical_move}%` : '—'} note="Average size of past earnings-day moves. A guide, not a forecast." />
              </div>
            ) : (
              <p className="ink-3 text-sm">Yahoo has no upcoming date for this company.</p>
            )}
          </Section>
          <Section title="Pattern">
            <ul className="flex flex-col gap-2 text-[0.95rem]">
              <li>
                Average shake <b className="font-mono">{s.mean_abs_z != null ? `${s.mean_abs_z}σ` : '—'}</b>
              </li>
              <li>
                Beat estimates <b className="font-mono">{s.beats}</b> of {s.n} times; the stock’s average move after a beat was{' '}
                <b className={`font-mono ${(s.beat_reward ?? 0) >= 0 ? 'c-up' : 'c-down'}`}>{signed(s.beat_reward, 1, '%')}</b>
              </li>
              <li>
                Beat but fell <b className="font-mono c-red">{s.beat_but_fell}</b> times. When beating isn’t rewarded, the market is usually listening to something other than the
                headline number.
              </li>
            </ul>
          </Section>
        </div>
      </div>
    </div>
  )
}
