import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp, Copy, FilePlus2, Search, Trash2 } from 'lucide-react'
import type { CaseProps } from '../App'
import { api } from '../api'
import { go, href } from '../route'
import type { Line, MarkKind, TranscriptRecord } from '../types'
import { day, plural, roleLabel } from '../format'
import { Btn, Empty, ErrorNote, Loading, Source, Stamp } from '../components/paper'
import { cx } from '../cx'

const KINDS: { k: MarkKind; label: string; cls: string; on: boolean; hint: string }[] = [
  { k: 'hedge', label: 'Hedges', cls: 'mk-hedge', on: true, hint: 'approximately, we believe, somewhat…' },
  { k: 'deflect', label: 'Deflections', cls: 'mk-deflect', on: true, hint: 'we don’t disclose, as I said, too early to say…' },
  { k: 'number', label: 'Figures', cls: 'mk-number', on: true, hint: 'numbers with units: specificity' },
  { k: 'certainty', label: 'Certainty', cls: 'mk-certainty', on: false, hint: 'clearly, committed, record…' },
  { k: 'positive', label: 'Upbeat words', cls: 'mk-positive', on: false, hint: 'strong, growth, pleased…' },
  { k: 'negative', label: 'Downbeat words', cls: 'mk-negative', on: false, hint: 'decline, headwind, delay…' },
]

interface Note {
  text: ReactNode
  tone: 'red' | 'green' | 'amber' | 'ink'
  link?: string
  title?: string
}

// Margin notes get about 18 handwritten characters, so metrics go by their short names there.
const SHORT: Record<string, string> = { revenue: 'revenue', gross_margin: 'GM', op_margin: 'op. margin', opex: 'opex', eps: 'EPS', fcf: 'FCF', op_income: 'op. income' }

function renderText(ln: Line, on: Set<MarkKind>, find: string): ReactNode {
  const text = ln.text
  const marks = (ln.marks ?? []).filter((m) => on.has(m[2]))
  const hits: [number, number][] = []
  if (find.length >= 2) {
    const low = text.toLowerCase()
    let i = low.indexOf(find)
    while (i >= 0) {
      hits.push([i, i + find.length])
      i = low.indexOf(find, i + find.length)
    }
  }
  if (!marks.length && !hits.length) return text
  // character-level classes so search hits and lexicon marks can overlap
  const cls: string[][] = Array.from({ length: text.length }, () => [])
  for (const [s, e, k] of marks) for (let i = s; i < e && i < text.length; i++) cls[i].push(KINDS.find((x) => x.k === k)!.cls)
  for (const [s, e] of hits) for (let i = s; i < e; i++) cls[i].push('find-hit')
  const out: ReactNode[] = []
  let start = 0
  for (let i = 1; i <= text.length; i++) {
    if (i === text.length || cls[i].join(' ') !== cls[start].join(' ')) {
      const c = cls[start].join(' ')
      const seg = text.slice(start, i)
      out.push(
        c ? (
          <span key={start} className={c.replace('find-hit', 'bg-[color-mix(in_srgb,var(--up)_22%,transparent)] rounded-sm')}>
            {seg}
          </span>
        ) : (
          seg
        ),
      )
      start = i
    }
  }
  return out
}

export default function TestimonyView({ c, ticker, params, openFile, reload }: CaseProps) {
  const tid = params.get('t') ?? c.calls[c.calls.length - 1]?.id
  const targetLine = params.get('l') != null ? Number(params.get('l')) : null
  const targetTurn = params.get('turn') != null ? Number(params.get('turn')) : null
  const [rec, setRec] = useState<TranscriptRecord | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [on, setOn] = useState<Set<MarkKind>>(() => new Set(KINDS.filter((k) => k.on).map((k) => k.k)))
  const [sel, setSel] = useState<number | null>(null)
  const [find, setFind] = useState('')
  const [hitIx, setHitIx] = useState(0)
  const [copied, setCopied] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!tid) return
    let live = true
    api.transcript(ticker, tid).then(
      (r) => live && (setRec(r), setErr(null)),
      (e) => live && setErr((e as Error).message),
    )
    return () => {
      live = false
    }
  }, [ticker, tid])

  const range = useMemo<[number, number] | null>(() => {
    if (!rec) return null
    if (targetTurn != null && rec.turns[targetTurn]) return [rec.turns[targetTurn].first_line - 1, rec.turns[targetTurn].last_line]
    const byCite = params.get('c')
    if (targetLine == null && byCite) {
      const ln = rec.lines.find((l) => `${l.page}:${l.line}` === byCite)
      if (ln) return [ln.n, ln.n]
    }
    if (targetLine != null) {
      const p = rec.promises.find((x) => x.lines && x.lines[0] === targetLine && x.made_in === tid)
      return p?.lines ?? [targetLine, targetLine]
    }
    return null
  }, [rec, targetLine, targetTurn, tid, params])

  useEffect(() => {
    if (!rec || !range) return
    const el = root.current?.querySelector(`[data-n="${range[0]}"]`)
    el?.scrollIntoView({ block: 'center' })
  }, [rec, range])

  const notes = useMemo(() => {
    const m = new Map<number, Note[]>()
    if (!rec) return m
    const add = (n: number, note: Note) => m.set(n, [...(m.get(n) ?? []), note])
    for (const x of rec.cross) {
      const qt = rec.turns[x.q_turn]
      const at = rec.turns[x.a_turns[0]]
      add(qt.first_line - 1, { text: `Q${x.n} · ${x.analyst.split(' ').slice(-1)[0]}`, tone: 'ink', link: href(ticker, 'cross', { t: tid, q: x.n }) })
      add(at.first_line - 1, {
        text: `${x.verdict === 'evaded' ? 'Evaded' : x.verdict === 'partial' ? 'Partial' : 'Answered'} ${x.score}`,
        tone: x.verdict === 'evaded' ? 'red' : x.verdict === 'partial' ? 'amber' : 'green',
        link: href(ticker, 'cross', { t: tid, q: x.n }),
      })
    }
    for (const p of rec.promises) {
      if (p.made_in === tid && p.lines) add(p.lines[0], { text: `${p.id} ${SHORT[p.metric] ?? p.metric_label.toLowerCase()} → ${p.status}`, title: `${p.id}: ${p.metric_label} ${p.text} for ${p.horizon} → ${p.status}`, tone: p.status === 'broken' ? 'red' : p.status === 'kept' || p.status === 'beat' ? 'green' : 'ink', link: href(ticker, 'ledger', { p: p.id }) })
      for (const r of p.reaffirmed) if (r.made_in === tid) add(rec.lines.find((l) => `${l.page}:${l.line}` === r.cite.split('–')[0])?.n ?? -1, { text: `${p.id} reaffirmed`, tone: 'ink', link: href(ticker, 'ledger', { p: p.id }) })
    }
    return m
  }, [rec, ticker, tid])

  const hits = useMemo(() => (rec && find.trim().length >= 2 ? rec.lines.filter((l) => l.text.toLowerCase().includes(find.trim().toLowerCase())).map((l) => l.n) : []), [rec, find])
  useEffect(() => {
    if (!hits.length) return
    root.current?.querySelector(`[data-n="${hits[Math.min(hitIx, hits.length - 1)]}"]`)?.scrollIntoView({ block: 'center' })
  }, [hits, hitIx])

  if (!c.calls.length)
    return (
      <Empty title="No testimony filed" action={!c.fictional && <Btn kind="ink" onClick={openFile}><FilePlus2 size={14} /> File a transcript</Btn>}>
        Paste or upload an earnings-call transcript. Tell lays it out as numbered pleading paper, finds the Q&amp;A, and marks every hedge, deflection and figure.
      </Empty>
    )

  const meta = c.calls.find((x) => x.id === tid)
  const pages = rec ? Array.from({ length: rec.pages }, (_, i) => rec.lines.filter((l) => l.page === i + 1)) : []
  const selLine = rec && sel != null ? rec.lines[sel] : null
  const selTurn = selLine?.turn != null ? rec?.turns[selLine.turn] : null

  const copy = async () => {
    if (!selLine || !rec) return
    const t = `“${selLine.text}” — ${selTurn?.speaker ?? ''}, ${rec.meta.label}, ${selLine.page}:${selLine.line}`
    try {
      await navigator.clipboard.writeText(t)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1400)
    } catch {
      /* clipboard blocked */
    }
  }

  const withdraw = async () => {
    if (!meta || c.fictional) return
    if (!window.confirm(`Withdraw “${meta.label}” from the record? The analysis that depends on it will be recomputed.`)) return
    await api.unfile(ticker, meta.id)
    reload()
    go(href(ticker, 'testimony'))
  }

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[15rem_1fr]">
      <aside className="no-print grid grid-cols-1 gap-5 sm:grid-cols-2 xl:sticky xl:top-20 xl:flex xl:max-h-[calc(100vh-6rem)] xl:flex-col xl:self-start xl:overflow-y-auto">
        <div>
          <div className="caps ink-3 mb-2">Filed testimony</div>
          <ul className="flex flex-col gap-1">
            {c.calls.map((x) => (
              <li key={x.id}>
                <a href={href(ticker, 'testimony', { t: x.id })} className={cx('block rounded-[3px] border px-2.5 py-1.5', x.id === tid ? 'bd-2 bg-sheet' : 'border-transparent hover:bg-[color-mix(in_srgb,var(--ink)_5%,transparent)]')}>
                  <div className="font-mono text-[0.8rem] font-semibold">{x.label}</div>
                  <div className="ink-3 font-mono text-[0.68rem]">
                    {x.call_date ? day(x.call_date) : `quarter to ${day(x.quarter)}`} · {plural(x.pages, 'page')}
                  </div>
                </a>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap gap-2">
            {!c.fictional && (
              <Btn onClick={openFile}>
                <FilePlus2 size={14} /> File
              </Btn>
            )}
            {!c.fictional && meta && (
              <Btn kind="red" onClick={withdraw} title="Remove this transcript">
                <Trash2 size={14} /> Withdraw
              </Btn>
            )}
          </div>
        </div>
        <div>
          <div className="caps ink-3 mb-2">Marks</div>
          <ul className="flex flex-col gap-1.5">
            {KINDS.map((k) => (
              <li key={k.k}>
                <label className="flex cursor-pointer items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={on.has(k.k)}
                    onChange={() =>
                      setOn((s) => {
                        const n = new Set(s)
                        if (n.has(k.k)) n.delete(k.k)
                        else n.add(k.k)
                        return n
                      })
                    }
                    className="mt-1"
                  />
                  <span>
                    <span className={k.cls}>{k.label}</span>
                    <span className="ink-3 block text-[0.72rem] leading-snug">{k.hint}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <div className="caps ink-3 mb-2">Find in testimony</div>
          <div className="flex items-center gap-1 border-b bd-2">
            <Search size={14} className="ink-3" />
            <input
              value={find}
              onChange={(e) => {
                setFind(e.target.value)
                setHitIx(0)
              }}
              placeholder="e.g. backlog"
              className="w-full bg-transparent py-1 font-mono text-sm outline-none"
              aria-label="Find a word in this transcript"
            />
          </div>
          {find.trim().length >= 2 && (
            <div className="mt-1 flex items-center gap-2 font-mono text-[0.72rem]">
              <span className="ink-3">{plural(hits.length, 'line')}</span>
              {hits.length > 1 && (
                <>
                  <button onClick={() => setHitIx((i) => (i - 1 + hits.length) % hits.length)} aria-label="Previous match"><ChevronUp size={14} /></button>
                  <button onClick={() => setHitIx((i) => (i + 1) % hits.length)} aria-label="Next match"><ChevronDown size={14} /></button>
                </>
              )}
            </div>
          )}
        </div>
        {rec && (
          <div>
            <div className="caps ink-3 mb-2">Appearances</div>
            <ul className="flex flex-col gap-1 text-[0.82rem]">
              {rec.people.filter((p) => p.role !== 'operator').map((p) => (
                <li key={p.name}>
                  <span className="font-semibold">{p.name}</span>
                  <span className="ink-3"> · {p.role === 'analyst' ? p.firm ?? 'Analyst' : p.title ?? roleLabel(p.role)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>

      <div ref={root} className="min-w-0">
        {err && <ErrorNote>{err}</ErrorNote>}
        {!rec && !err && <Loading>Opening the transcript…</Loading>}
        {rec && (
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="caps ink-3">Transcript of proceedings</div>
                <h2 className="font-display text-2xl leading-tight">{rec.meta.label}</h2>
                <div className="ink-3 truncate font-mono text-[0.72rem]">{rec.title}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                {rec.meta.fictional ? <Source kind="fiction">invented call</Source> : <Source kind="filed">{rec.meta.source ?? 'filed'}</Source>}
                <Stamp status={rec.cross_summary.evaded ? 'evaded' : 'answered'}>
                  {rec.cross_summary.evaded}/{rec.cross_summary.n} evaded
                </Stamp>
              </div>
            </div>
            {pages.map((lines, pi) => (
              <article key={pi} className="sheet pleading overflow-hidden rounded-[2px]" aria-label={`Page ${pi + 1}`}>
                <div className="caps ink-3 flex justify-between border-b bd px-4 py-1.5 text-[0.62rem]">
                  <span>{c.profile.name}</span>
                  <span>
                    Page {pi + 1} of {rec.pages}
                  </span>
                </div>
                <div className="py-2">
                  {lines.map((ln) => {
                    const t = ln.turn != null ? rec.turns[ln.turn] : null
                    const inRange = range && ln.n >= range[0] && ln.n <= range[1]
                    const ns = notes.get(ln.n)
                    const qa = t?.section === 'qa'
                    const qOrA = ln.kind === 'speaker' && qa ? (t?.role === 'analyst' ? 'Q.' : t?.role === 'operator' ? '' : 'A.') : ''
                    return (
                      <div
                        key={ln.n}
                        data-n={ln.n}
                        className={cx('ln grid grid-cols-[2.6rem_1fr] md:grid-cols-[3rem_1fr_8.5rem]', inRange && 'target', sel === ln.n && 'bg-[color-mix(in_srgb,var(--hilite)_45%,transparent)]')}
                        onClick={() => ln.kind === 'text' && setSel(ln.n === sel ? null : ln.n)}
                      >
                        <span className="num margin-rule ink-3 pr-2.5 text-right text-[0.72rem]">{ln.line}</span>
                        <span
                          className={cx(
                            'min-w-0 pl-3 pr-3 whitespace-pre-wrap',
                            ln.kind === 'heading' && 'text-center font-semibold tracking-[0.18em]',
                            ln.kind === 'speaker' && 'font-semibold',
                            ln.kind === 'speaker' && t?.role === 'analyst' && 'c-up',
                            ln.kind === 'text' && 'cursor-text',
                          )}
                        >
                          {qOrA && <span className="mr-2 inline-block w-6">{qOrA}</span>}
                          {ln.indent && <span className="inline-block w-8" />}
                          {ln.kind === 'text' ? renderText(ln, on, find.trim().toLowerCase()) : ln.text}
                          {ns && (
                            <span className="md:hidden">
                              {ns.map((n, i) => (
                                <a key={i} href={n.link} className={cx('hand ml-2 text-base', n.tone === 'red' && 'c-red', n.tone === 'green' && 'c-green', n.tone === 'amber' && 'c-amber', n.tone === 'ink' && 'ink-2')}>
                                  {n.text}
                                </a>
                              ))}
                            </span>
                          )}
                        </span>
                        <span className="hidden border-l bd pl-2 md:block">
                          {ns?.map((n, i) => (
                            <Fragment key={i}>
                              <a href={n.link} title={n.title ?? (typeof n.text === 'string' ? n.text : undefined)} className={cx('hand block truncate text-[1rem] leading-[26px] hover:underline', n.tone === 'red' && 'c-red', n.tone === 'green' && 'c-green', n.tone === 'amber' && 'c-amber', n.tone === 'ink' && 'ink-2')}>
                                {n.text}
                              </a>
                            </Fragment>
                          ))}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {selLine && rec && (
        <div className="no-print fixed inset-x-0 bottom-0 z-30 border-t bd-2 bg-sheet px-4 py-2.5 shadow-[0_-8px_24px_-16px_rgba(0,0,0,0.4)]">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 font-mono text-[0.78rem]">
            <span className="font-semibold">
              {rec.meta.label} {selLine.page}:{selLine.line}
            </span>
            <span className="ink-2 min-w-0 flex-1 truncate">
              {selTurn?.speaker}: “{selLine.text}”
            </span>
            <Btn onClick={copy}>
              <Copy size={13} /> {copied ? 'Copied' : 'Copy citation'}
            </Btn>
            <button onClick={() => setSel(null)} className="ink-3 underline decoration-dotted">
              close
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
