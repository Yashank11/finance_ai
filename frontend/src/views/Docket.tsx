import { useEffect, useState } from 'react'
import { ArrowRight, Gavel, ScrollText, Scale, Stamp as StampIcon } from 'lucide-react'
import { api } from '../api'
import { href } from '../route'
import type { DocketRow } from '../types'
import { day, plural, signed } from '../format'
import { Loading, Section, Source, Stamp } from '../components/paper'
import { cx } from '../cx'
import { SearchBox } from '../components/chrome'

const DEMO = 'HLCN.DEMO'

export default function Docket() {
  const [rows, setRows] = useState<DocketRow[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    api.docket().then((r) => setRows(r.items), (e) => setErr((e as Error).message))
  }, [])
  const remove = async (t: string) => {
    await api.unwatch(t)
    setRows((r) => r?.filter((x) => x.ticker !== t) ?? null)
  }
  const upcoming = (rows ?? []).filter((r) => r.days_to_next != null).sort((a, b) => (a.days_to_next ?? 0) - (b.days_to_next ?? 0))

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 pt-8 sm:pt-14">
      <section className="grid grid-cols-1 items-end gap-8 lg:grid-cols-[1.35fr_1fr]">
        <div>
          <div className="caps ink-3 mb-3">The court is in session</div>
          <h1 className="font-display text-[2.7rem] leading-[1.02] sm:text-[4.1rem]">
            They read a script.
            <br />
            Then the analysts <span className="mk-hedge">got the microphone</span>.
          </h1>
          <p className="ink-2 mt-5 max-w-xl text-lg leading-relaxed">
            Tell cross-examines earnings calls. It holds each promise to the numbers that followed and scores every answer for evasion. It also measures how differently
            management talks once the script runs out. Every quote is checked against the transcript, and every figure carries its source.
          </p>
          <div className="mt-7 max-w-2xl">
            <SearchBox big autoFocus />
          </div>
        </div>
        <a href={href(DEMO, 'brief')} className="sheet group relative block rounded-[3px] p-5 transition hover:-translate-y-0.5">
          <span className="sticker absolute -top-2.5 right-4">Demo case</span>
          <div className="caps ink-3">In the matter of</div>
          <div className="font-display mt-1 text-2xl">Halcyon Robotics, Inc.</div>
          <div className="ink-2 mt-1 text-sm">A fictional warehouse-robotics maker: four calls, fifteen analyst questions, ten promises.</div>
          <div className="mt-4 grid grid-cols-3 gap-3 border-t bd pt-4 font-mono text-[0.75rem]">
            <div>
              <div className="ink-3">Promises kept</div>
              <div className="font-display text-2xl">43%</div>
            </div>
            <div>
              <div className="ink-3">Evaded, last call</div>
              <div className="font-display text-2xl c-red">3 of 4</div>
            </div>
            <div>
              <div className="ink-3">Script gap, Q2</div>
              <div className="font-display text-2xl">57</div>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-1 font-mono text-[0.78rem] c-up">
            Open the case file <ArrowRight size={14} className="transition group-hover:translate-x-1" />
          </div>
          <div className="mt-3">
            <Source kind="fiction">invented people and numbers</Source>
          </div>
        </a>
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-4">
        {[
          { I: ScrollText, t: 'File the testimony', d: 'Paste or upload a call transcript (text, PDF or a saved web page). Tell lays it out as numbered pages and lines.' },
          { I: Scale, t: 'Check the promises', d: 'Guidance is read out of each call and matched to the quarters reported afterwards.' },
          { I: Gavel, t: 'Cross-examine', d: 'Every analyst question is scored for evasion, and the reasons for each score are listed.' },
          { I: StampIcon, t: 'Notarise', d: 'Any quote, whether from the AI, a headline or a note, is checked word for word against the record.' },
        ].map(({ I, t, d }, i) => (
          <div key={t} className="border-t-2 pt-3" style={{ borderColor: 'var(--ink)' }}>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs ink-3">{i + 1}.</span>
              <I size={16} aria-hidden />
              <h3 className="font-display text-lg">{t}</h3>
            </div>
            <p className="ink-2 mt-1 text-[0.92rem] leading-relaxed">{d}</p>
          </div>
        ))}
      </section>

      <Section title="Your docket" kicker="Companies you’re watching" aside={<Source kind="observed">Yahoo Finance calendar</Source>}>
        {err && <div className="text-sm c-red">{err}</div>}
        {!rows && !err && <Loading>Checking the calendar…</Loading>}
        {rows && !rows.length && (
          <p className="ink-2 text-[0.95rem]">
            Nothing on the docket yet. Open any company and choose <i>Put on your docket</i>. You’ll see the days left to its next call, how the market took its last one, and its
            forensic flags.
          </p>
        )}
        {rows && rows.length > 0 && (
          <div className="flex flex-col gap-6">
            {upcoming.length > 0 && (
              <div className="rail flex gap-3 overflow-x-auto pb-1">
                {upcoming.map((r) => (
                  <a key={r.ticker} href={href(r.ticker, 'seismograph')} className="min-w-[10.5rem] rounded-[3px] border bd-2 px-3 py-2">
                    <div className="font-mono text-xs font-semibold">{r.ticker}</div>
                    <div className="font-display text-2xl leading-tight">{r.days_to_next === 0 ? 'today' : `${r.days_to_next}d`}</div>
                    <div className="ink-3 font-mono text-[0.7rem]">
                      {r.next ? day(r.next.date) : ''} · typical move ±{r.next?.typical_move ?? '—'}%
                    </div>
                  </a>
                ))}
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                <thead>
                  <tr className="caps ink-3 border-b bd-2">
                    <th className="py-2 pr-3 font-normal">Company</th>
                    <th className="py-2 pr-3 font-normal">Next call</th>
                    <th className="py-2 pr-3 font-normal">Last reaction</th>
                    <th className="py-2 pr-3 font-normal">Forensics</th>
                    <th className="py-2 pr-3 font-normal">Promises kept</th>
                    <th className="py-2 pr-3 font-normal">Calls filed</th>
                    <th className="py-2 font-normal" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.ticker} className="border-b bd align-top">
                      <td className="py-2.5 pr-3">
                        <a href={href(r.ticker, 'brief')} className="font-mono font-semibold underline decoration-dotted underline-offset-2">
                          {r.ticker}
                        </a>
                        <div className="ink-2 max-w-[14rem] truncate">{r.name}</div>
                        {r.error && <div className="text-xs c-red">{r.error}</div>}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[0.8rem]">
                        {r.next ? (
                          <>
                            {day(r.next.date)}
                            <div className="ink-3">{r.days_to_next === 0 ? 'today' : `in ${plural(r.days_to_next ?? 0, 'day')}`}</div>
                          </>
                        ) : (
                          <span className="ink-3">not scheduled</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[0.8rem]">
                        {r.last ? (
                          <>
                            <span className={r.last.move >= 0 ? 'c-up' : 'c-down'}>{signed(r.last.move, 1, '%')}</span>
                            {r.last.z != null && <span className="ink-3"> · {signed(r.last.z, 1)}σ</span>}
                            <div className="ink-3">
                              {day(r.last.date)}
                              {r.just_reported && <span className="c-red"> · just reported</span>}
                            </div>
                            {r.last.flag === 'beat but fell' && <Stamp status="broken" className="mt-1">beat but fell</Stamp>}
                          </>
                        ) : (
                          <span className="ink-3">—</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[0.78rem]">
                        <div>F-score {r.piotroski ?? '—'}/9</div>
                        <div className={cx(r.altman_zone === 'distress' && 'c-red')}>Altman {r.altman_zone ?? '—'}</div>
                        <div className={cx(r.beneish_flag && 'c-red')}>{r.beneish_flag == null ? 'Beneish —' : r.beneish_flag ? 'Beneish flagged' : 'Beneish clear'}</div>
                      </td>
                      <td className="py-2.5 pr-3 font-mono">{r.credibility != null ? `${r.credibility}%` : <span className="ink-3">—</span>}</td>
                      <td className="py-2.5 pr-3 font-mono">{r.calls ?? 0}</td>
                      <td className="py-2.5 text-right">
                        <button onClick={() => remove(r.ticker)} className="ink-3 font-mono text-[0.72rem] underline decoration-dotted">
                          remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Section>
    </div>
  )
}
