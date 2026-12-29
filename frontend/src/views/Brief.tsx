import { useEffect, useState, type ReactNode } from 'react'
import { Printer, RefreshCw, Sparkles } from 'lucide-react'
import type { CaseProps } from '../App'
import { api } from '../api'
import { href } from '../route'
import type { Brief, BriefPoint, Fact } from '../types'
import { day, money, plural, signed } from '../format'
import { Btn, Empty, ErrorNote, Loading, NotarisedQuote, Section, Source, Stamp, Tile } from '../components/paper'
import { CreatorCard } from '../components/chrome'

function circled(text: string, figs: { figure: string }[] = []): ReactNode {
  if (!figs.length) return text
  const esc = figs.map((f) => f.figure.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length)
  const parts = text.split(new RegExp(`(${esc.join('|')})`, 'g'))
  return parts.map((p, i) =>
    figs.some((f) => f.figure === p) ? (
      <span key={i} className="rounded-full px-1 c-red" style={{ boxShadow: 'inset 0 0 0 1.5px var(--redpen)' }} title="This figure isn’t in the facts the AI cited">
        {p}
      </span>
    ) : (
      p
    ),
  )
}

function FactChip({ f }: { f: Fact }) {
  const [open, setOpen] = useState(false)
  return (
    <span className="inline-flex flex-col">
      <button onClick={() => setOpen((o) => !o)} className="inline-flex items-center gap-1 rounded-[3px] border bd-2 px-1.5 py-0.5 font-mono text-[0.7rem] c-up" aria-expanded={open}>
        {f.id} · {f.label}
      </button>
      {open && <span className="ink-2 mt-1 max-w-md font-mono text-[0.72rem] leading-snug">{f.text}</span>}
    </span>
  )
}

function Point({ p, ticker, n }: { p: BriefPoint; ticker: string; n: number }) {
  return (
    <li className="flex gap-3 border-t bd pt-3">
      <span className="font-display ink-3 text-xl leading-none">{n}.</span>
      <div className="flex min-w-0 flex-col gap-2">
        <p className="text-[1.02rem] leading-relaxed">{circled(p.point, p.unsupported_figures)}</p>
        {(p.unsupported_figures?.length ?? 0) > 0 && (
          <div className="hand c-red text-lg leading-tight">
            {plural(p.unsupported_figures!.length, 'figure')} not found in the cited facts: {p.unsupported_figures!.map((f) => f.figure).join(', ')}
          </div>
        )}
        {(p.facts.length > 0 || (p.unknown_facts?.length ?? 0) > 0) && (
          <div className="flex flex-wrap gap-1.5">
            {p.facts.map((f) => (
              <FactChip key={f.id} f={f} />
            ))}
            {(p.unknown_facts ?? []).map((f) => (
              <span key={f} className="rounded-[3px] border px-1.5 py-0.5 font-mono text-[0.7rem] line-through c-red" style={{ borderColor: 'var(--redpen)' }} title="The AI cited a fact id that doesn’t exist">
                {f}
              </span>
            ))}
          </div>
        )}
        {p.quote && (
          <div className="border-l-2 bd-2 pl-3">
            <NotarisedQuote v={p.quote} ticker={ticker} />
          </div>
        )}
      </div>
    </li>
  )
}

export default function BriefView({ c, tm, ticker, openFile }: CaseProps) {
  const [brief, setBrief] = useState<Brief | null>(null)
  const [facts, setFacts] = useState<Fact[]>([])
  const [loading, setLoading] = useState(true)
  const [writing, setWriting] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    api.brief(ticker).then(
      (r) => {
        if (!live) return
        setBrief(r.brief)
        setFacts(r.facts)
        setLoading(false)
      },
      (e) => {
        if (!live) return
        setErr((e as Error).message)
        setLoading(false)
      },
    )
    return () => {
      live = false
    }
  }, [ticker])

  const write = async (refresh: boolean) => {
    setWriting(true)
    setErr(null)
    try {
      const r = await api.writeBrief(ticker, refresh)
      setBrief(r.brief)
      setFacts(r.facts)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setWriting(false)
    }
  }

  const last = c.calls[c.calls.length - 1]
  const f = c.forensics
  const s = c.seismograph.summary
  const cur = c.profile.financial_currency
  const q = c.quarters[c.quarters.length - 1]

  return (
    <div className="flex flex-col gap-6">
      <div className="print-only">
        <div className="font-mono text-xs">IN THE MATTER OF {c.profile.name?.toUpperCase()} — Case No. {c.ticker} — brief printed from Tell</div>
      </div>
      <Section title="Summary of the record" kicker={`As of ${day(c.fetched_at)}`} aside={<Source kind={c.fictional ? 'fiction' : 'observed'}>{c.fictional ? 'demo data' : c.source}</Source>}>
        <div className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-3 lg:grid-cols-6">
          <Tile
            label="Promises kept"
            value={c.ledger?.credibility != null ? `${c.ledger.credibility}%` : '—'}
            note={c.ledger ? `${c.ledger.counts.kept + c.ledger.counts.beat} kept · ${c.ledger.counts.broken} broken · ${c.ledger.counts.pending} pending` : 'no calls filed'}
            tone={c.ledger?.credibility != null && c.ledger.credibility < 50 ? 'red' : undefined}
          />
          <Tile
            label="Evaded, last call"
            value={last ? `${last.cross.evaded} of ${last.cross.n}` : '—'}
            note={last ? `${last.cross.partial} partly answered · ${last.label}` : 'no calls filed'}
            tone={last && last.cross.evaded * 2 >= last.cross.n && last.cross.n > 0 ? 'red' : undefined}
          />
          <Tile label="Script gap, last call" value={last?.gap ? last.gap.index : '—'} note="0 = sounds the same off-script · 100 = a different company" />
          <Tile label="Latest quarter" value={money(q?.revenue, cur)} note={q ? `${q.label} · ${q.yoy != null ? `${signed(q.yoy, 1, '%')} y/y` : 'y/y n/a'}` : '—'} />
          <Tile label="Earnings-day shake" value={s.mean_abs_z != null ? `${s.mean_abs_z}σ` : '—'} note={`average size of ${plural(s.n, 'reaction')} · ${s.beat_but_fell} beat but fell`} />
          <Tile
            label="Piotroski F-score"
            value={f.available ? `${f.piotroski.score ?? '—'}/9` : '—'}
            note={f.available ? `tests passed · Altman ${f.altman.zone ?? 'n/a'} · Beneish ${f.beneish.flagged == null ? 'n/a' : f.beneish.flagged ? 'flagged' : 'clear'}` : f.why}
          />
        </div>
        {!c.calls.length && (
          <div className="mt-6">
            <Empty
              title="No testimony filed yet"
              action={
                !c.fictional && (
                  <Btn kind="ink" onClick={openFile}>
                    File a transcript
                  </Btn>
                )
              }
            >
              The numbers, seismograph, forensics, line-up and scenarios all work now. To cross-examine management, file a call transcript. Tell then scores the answers, builds the
              promise ledger and checks every quote.
            </Empty>
          </div>
        )}
        {c.call_errors.length > 0 && (
          <div className="mt-4">
            <ErrorNote>
              {c.call_errors.map((e) => (
                <div key={e.id}>
                  {e.label}: {e.error}
                </div>
              ))}
            </ErrorNote>
          </div>
        )}
      </Section>

      <Section
        title="Closing brief"
        kicker="The case for and against, held to the record"
        aside={
          <>
            {brief && <Source kind="ai">{`${brief.provider} · ${brief.model}`}</Source>}
            {brief && (
              <Btn onClick={() => window.print()} className="no-print">
                <Printer size={14} /> Print
              </Btn>
            )}
            <Btn kind={brief ? 'ghost' : 'ink'} onClick={() => write(!!brief)} disabled={writing} className="no-print">
              {brief ? <RefreshCw size={14} /> : <Sparkles size={14} />}
              {writing ? 'Writing…' : brief ? 'Rewrite' : 'Have the AI write the brief'}
            </Btn>
          </>
        }
      >
        {loading && <Loading />}
        {err && <ErrorNote>{err}</ErrorNote>}
        {writing && <Loading>The model is drafting; the notary will check every quote and figure…</Loading>}
        {!loading && !brief && !writing && (
          <p className="ink-2 max-w-prose leading-relaxed">
            The model is given {plural(facts.length, 'observed figure')}{tm ? ` and the passages most worth arguing over from ${plural(tm.calls.length, 'call')}` : ''}. It may cite a
            figure only by its id, and may quote only words it was shown. Afterwards the notary checks every quotation against the transcript, and every number in its prose against the
            facts it cited.
          </p>
        )}
        {brief && !writing && (
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center gap-3 font-mono text-[0.75rem]">
              <Stamp status={brief.stance === 'sceptical' ? 'broken' : brief.stance === 'constructive' ? 'kept' : 'pending'}>{brief.stance}</Stamp>
              <span className="ink-3">written {day(brief.written_at)}</span>
              <span className={brief.quotes_failed ? 'c-red' : 'c-green'}>
                {brief.quotes_checked - brief.quotes_failed}/{brief.quotes_checked} quotes verified
              </span>
              <span className={brief.figures_flagged ? 'c-red' : 'c-green'}>{brief.figures_flagged ? `${plural(brief.figures_flagged, 'figure')} flagged` : 'all figures match their facts'}</span>
            </div>
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
              {(['bull', 'bear'] as const).map((side) => (
                <div key={side}>
                  <h3 className="font-display mb-2 text-xl">{side === 'bull' ? 'For the bulls' : 'For the bears'}</h3>
                  <ol className="flex flex-col gap-4">
                    {brief[side].map((p, i) => (
                      <Point key={i} p={p} ticker={ticker} n={i + 1} />
                    ))}
                  </ol>
                </div>
              ))}
            </div>
            <div className="border-t-2 pt-4" style={{ borderColor: 'var(--ink)' }}>
              <div className="caps ink-3 mb-1">Verdict</div>
              <p className="font-serif text-[1.12rem] leading-relaxed">{circled(brief.verdict, brief.verdict_unsupported ?? [])}</p>
            </div>
            {brief.questions.length > 0 && (
              <div>
                <div className="caps ink-3 mb-2">Questions for the next call</div>
                <ol className="flex flex-col gap-2 font-mono text-[0.88rem]">
                  {brief.questions.map((q, i) => (
                    <li key={i} className="flex gap-3">
                      <span className="font-semibold">Q.</span>
                      <span>{q}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {brief.fictional && <Source kind="fiction">written about an invented company</Source>}
          </div>
        )}
      </Section>

      {facts.length > 0 && (
        <Section title="The facts in evidence" kicker="What the model was allowed to cite" aside={<Source kind="observed">computed from Yahoo data and the filed calls</Source>}>
          <ol className="grid grid-cols-1 gap-x-8 gap-y-2 font-mono text-[0.78rem] md:grid-cols-2">
            {facts.map((x) => (
              <li key={x.id} className="flex gap-2">
                <span className="c-up w-8 shrink-0 font-semibold">{x.id}</span>
                <span>
                  <span className="font-semibold">{x.label}</span> — <span className="ink-2">{x.text}</span>
                </span>
              </li>
            ))}
          </ol>
          <div className="no-print mt-4 font-mono text-[0.75rem]">
            <a className="underline decoration-dotted c-up" href={href(ticker, 'ledger')}>
              See the promise ledger →
            </a>
          </div>
        </Section>
      )}
      <div className="print-only mt-6 border-t pt-4">
        <CreatorCard compact />
      </div>
    </div>
  )
}
