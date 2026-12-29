import { useState } from 'react'
import { Send, Stamp as StampIcon } from 'lucide-react'
import type { CaseProps } from '../App'
import { api } from '../api'
import type { AskResult, Verified } from '../types'
import { plural } from '../format'
import { Btn, Cite, Empty, ErrorNote, Loading, NotarisedQuote, Section, Source } from '../components/paper'

const SUGGEST = [
  'What did management promise about free cash flow, and has it happened?',
  'How did they explain the gross-margin miss?',
  'What did they say about customer concentration?',
  'Which questions did the CFO avoid?',
]

export default function Ask({ c, ticker, openFile }: CaseProps) {
  const [q, setQ] = useState('')
  const [log, setLog] = useState<{ q: string; a: AskResult | null; err?: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [quote, setQuote] = useState('')
  const [who, setWho] = useState('')
  const [ver, setVer] = useState<Verified | null>(null)
  const [verErr, setVerErr] = useState<string | null>(null)
  const [verBusy, setVerBusy] = useState(false)

  const ask = async (question: string) => {
    if (question.trim().length < 3 || busy) return
    setBusy(true)
    setQ('')
    setLog((l) => [{ q: question, a: null }, ...l])
    try {
      const a = await api.ask(ticker, question)
      setLog((l) => l.map((x, i) => (i === 0 ? { ...x, a } : x)))
    } catch (e) {
      setLog((l) => l.map((x, i) => (i === 0 ? { ...x, err: (e as Error).message } : x)))
    } finally {
      setBusy(false)
    }
  }
  const verify = async () => {
    setVerBusy(true)
    setVerErr(null)
    try {
      setVer(await api.verify(ticker, quote, who))
    } catch (e) {
      setVerErr((e as Error).message)
      setVer(null)
    } finally {
      setVerBusy(false)
    }
  }

  if (!c.calls.length)
    return (
      <Empty title="The record is empty" action={!c.fictional && <Btn kind="ink" onClick={openFile}>File a transcript</Btn>}>
        Questions are answered only from the calls you file, and from the reported figures. File a transcript first.
      </Empty>
    )

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.5fr_1fr]">
      <Section title="Ask the record" kicker={`Answered only from ${plural(c.calls.length, 'filed call')} and the reported figures`} aside={<Source kind="ai">answers by a language model, quotes checked</Source>}>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            ask(q)
          }}
          className="flex items-end gap-2 border-b-2 pb-1"
          style={{ borderColor: 'var(--ink)' }}
        >
          <span className="font-mono font-semibold c-up">Q.</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask about anything said on the calls…" className="w-full bg-transparent font-serif text-lg outline-none" aria-label="Your question" maxLength={500} />
          <Btn kind="ink" type="submit" disabled={busy || q.trim().length < 3}>
            <Send size={14} /> Ask
          </Btn>
        </form>
        {!log.length && (
          <div className="mt-4 flex flex-wrap gap-2">
            {SUGGEST.map((s) => (
              <button key={s} onClick={() => ask(s)} className="rounded-[3px] border bd-2 px-2.5 py-1 text-left text-[0.85rem] hover:bg-[color-mix(in_srgb,var(--ink)_5%,transparent)]">
                {s}
              </button>
            ))}
          </div>
        )}
        <ol className="mt-5 flex flex-col gap-6">
          {log.map((x, i) => (
            <li key={log.length - i} className="flex flex-col gap-3">
              <div className="flex gap-3 font-mono text-[0.92rem]">
                <span className="font-semibold c-up">Q.</span>
                <span>{x.q}</span>
              </div>
              <div className="flex gap-3">
                <span className="font-mono font-semibold">A.</span>
                <div className="min-w-0 flex-1">
                  {!x.a && !x.err && <Loading>Searching the record; the notary will check the quotes…</Loading>}
                  {x.err && <ErrorNote>{x.err}</ErrorNote>}
                  {x.a && (
                    <div className="flex flex-col gap-3">
                      {x.a.ai ? (
                        <>
                          <p className="font-serif text-[1.05rem] leading-relaxed">{x.a.answer}</p>
                          <div className="flex flex-wrap items-center gap-2 font-mono text-[0.72rem]">
                            <Source kind="ai">{`${x.a.provider} · ${x.a.model}`}</Source>
                            {!!x.a.quotes?.length && (
                              <span className={x.a.unverified ? 'c-red' : 'c-green'}>
                                {x.a.quotes.length - (x.a.unverified ?? 0)}/{x.a.quotes.length} quotes verified
                              </span>
                            )}
                            {!!x.a.unsupported_figures?.length && <span className="c-red">figures not found in the sources: {x.a.unsupported_figures.map((f) => f.figure).join(', ')}</span>}
                          </div>
                          {x.a.quotes?.map((v, k) => (
                            <div key={k} className="border-l-2 bd-2 pl-3">
                              <NotarisedQuote v={v} ticker={ticker} />
                            </div>
                          ))}
                          {(!!x.a.rulings?.length || !!x.a.facts?.length) && (
                            <div className="flex flex-col gap-1.5 border-t bd pt-2">
                              <div className="caps ink-3">Relied on</div>
                              {x.a.rulings?.map((r) => (
                                <div key={r.id} className="flex flex-wrap items-baseline gap-x-2 text-[0.86rem]">
                                  <Source kind="rule">{r.kind === 'promise' ? 'promise ledger' : 'cross-examination'}</Source>
                                  <span className="font-serif">{r.text}</span>
                                  <Cite ticker={ticker} transcript={r.ref.transcript} line={r.ref.lines?.[0]} cite={r.ref.cite} />
                                </div>
                              ))}
                              {x.a.facts?.map((f) => (
                                <div key={f.id} className="flex flex-wrap items-baseline gap-x-2 text-[0.86rem]">
                                  <Source kind="observed">{f.label}</Source>
                                  <span className="font-serif">{f.text}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      ) : (
                        <p className="ink-2 text-sm">{x.a.note}</p>
                      )}
                      {x.a.passages.length > 0 && (
                        <details className="text-sm" open={!x.a.ai}>
                          <summary className="caps ink-3 cursor-pointer">Passages consulted ({x.a.passages.length})</summary>
                          <ul className="mt-2 flex flex-col gap-2">
                            {x.a.passages.map((p, k) => (
                              <li key={k} className="border-b bd pb-2">
                                <div className="ink-3 font-mono text-[0.7rem]">
                                  {p.speaker} · <Cite ticker={ticker} transcript={p.transcript} line={p.lines?.[0]} cite={p.cite} label={p.label} />
                                </div>
                                <div className="font-serif">{p.text}</div>
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="The notary desk" kicker="Did they really say that?" aside={<Source kind="rule">word-for-word check</Source>}>
        <p className="ink-2 mb-3 text-[0.92rem] leading-relaxed">
          Paste a quote from a headline, a broker note or a post. The notary looks for it in the filed calls: word for word, nearly word for word, or not at all. If it isn’t there, you
          get the closest thing that was actually said.
        </p>
        <textarea value={quote} onChange={(e) => setQuote(e.target.value)} rows={4} placeholder="“We don’t disclose customer-level revenue…”" className="w-full rounded-[3px] border bd-2 bg-transparent p-2.5 font-serif outline-none" aria-label="Quote to check" />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input value={who} onChange={(e) => setWho(e.target.value)} placeholder="Attributed to (optional)" className="min-w-0 flex-1 rounded-[3px] border bd-2 bg-transparent px-2 py-1.5 font-mono text-sm outline-none" aria-label="Who it is attributed to" />
          <Btn kind="ink" onClick={verify} disabled={verBusy || quote.trim().length < 8}>
            <StampIcon size={14} /> {verBusy ? 'Checking…' : 'Notarise'}
          </Btn>
        </div>
        <div className="mt-4">
          {verErr && <ErrorNote>{verErr}</ErrorNote>}
          {ver && <NotarisedQuote v={ver} ticker={ticker} />}
        </div>
      </Section>
    </div>
  )
}
