import type { ReactNode } from 'react'
import { AlertTriangle, BadgeCheck, Bot, Database, FileSearch, Loader2, Ruler, ScrollText, XCircle } from 'lucide-react'
import type { PromiseStatus, Verified } from '../types'
import { href } from '../route'
import { cx } from '../cx'

export function Section({ title, kicker, exhibit, aside, children, className, id }: {
  title: ReactNode
  kicker?: ReactNode
  exhibit?: string
  aside?: ReactNode
  children: ReactNode
  className?: string
  id?: string
}) {
  return (
    <section id={id} className={cx('sheet relative rounded-[3px] p-4 sm:p-6', className)}>
      {exhibit && <span className="sticker absolute -top-2.5 right-4">Exhibit {exhibit}</span>}
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          {kicker && <div className="caps ink-3 mb-1">{kicker}</div>}
          <h2 className="font-display text-2xl leading-tight sm:text-[1.7rem]">{title}</h2>
        </div>
        {aside && <div className="flex flex-wrap items-center gap-2">{aside}</div>}
      </header>
      {children}
    </section>
  )
}

const STAMP: Record<string, { c: string; t: string }> = {
  kept: { c: 'c-green', t: 'Kept' },
  beat: { c: 'c-up', t: 'Beat' },
  broken: { c: 'c-red', t: 'Broken' },
  pending: { c: 'ink-3', t: 'Pending' },
  unverifiable: { c: 'ink-3', t: 'Can’t check' },
  evaded: { c: 'c-red', t: 'Evaded' },
  partial: { c: 'c-amber', t: 'Partial' },
  answered: { c: 'c-green', t: 'Answered' },
  verbatim: { c: 'c-green', t: 'Verbatim' },
  close: { c: 'c-amber', t: 'Close match' },
  not_found: { c: 'c-red', t: 'Not in record' },
}

export function Stamp({ status, children, className }: { status: PromiseStatus | 'evaded' | 'partial' | 'answered' | Verified['status']; children?: ReactNode; className?: string }) {
  const s = STAMP[status] ?? { c: 'ink-3', t: status }
  return <span className={cx('stamp', s.c, className)}>{children ?? s.t}</span>
}

/* Where a value came from. Every number on screen carries one of these. */
export function Source({ kind, children, title }: { kind: 'observed' | 'rule' | 'ai' | 'filed' | 'fiction'; children?: ReactNode; title?: string }) {
  const map = {
    observed: { I: Database, t: 'Observed', c: 'c-up' },
    rule: { I: Ruler, t: 'By rule', c: 'ink-2' },
    ai: { I: Bot, t: 'AI-written', c: 'c-amber' },
    filed: { I: ScrollText, t: 'From the transcript', c: 'c-green' },
    fiction: { I: AlertTriangle, t: 'Fictional', c: 'c-red' },
  }[kind]
  const I = map.I
  return (
    <span title={title} className={cx('caps inline-flex max-w-full flex-wrap items-center gap-x-1 rounded-[3px] border bd px-1.5 py-0.5 text-[0.62rem]', map.c)}>
      <I size={11} aria-hidden />
      {map.t}
      {children && <span className="ink-3 normal-case tracking-normal">· {children}</span>}
    </span>
  )
}

export function Cite({ ticker, transcript, line, turn, cite, label }: { ticker: string; transcript: string; line?: number; turn?: number; cite: string; label?: string }) {
  return (
    <a
      href={href(ticker, 'testimony', { t: transcript, l: line, turn, c: line == null && turn == null ? cite.split('–')[0] : undefined })}
      className="font-mono text-[0.78rem] whitespace-nowrap underline decoration-dotted underline-offset-2 hover:decoration-solid c-up"
      title={`Open ${label ?? 'the transcript'} at ${cite}`}
    >
      {label ? `${label} ` : ''}
      {cite}
    </a>
  )
}

export function Tile({ label, value, note, source, tone }: { label: string; value: ReactNode; note?: ReactNode; source?: ReactNode; tone?: 'up' | 'down' | 'red' | 'green' }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 border-l-2 bd-2 pl-3">
      <div className="caps ink-3">{label}</div>
      <div className={cx('font-display text-3xl leading-none', tone === 'up' && 'c-up', tone === 'down' && 'c-down', tone === 'red' && 'c-red', tone === 'green' && 'c-green')}>{value}</div>
      {note && <div className="ink-2 text-sm leading-snug">{note}</div>}
      {source && <div className="mt-0.5">{source}</div>}
    </div>
  )
}

export function Loading({ children = 'Pulling the record…' }: { children?: ReactNode }) {
  return (
    <div className="ink-3 flex items-center gap-2 py-10 font-mono text-sm" role="status">
      <Loader2 className="animate-spin" size={16} aria-hidden />
      {children}
    </div>
  )
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-[3px] border border-dashed px-3 py-2 text-sm c-red" style={{ borderColor: 'var(--redpen)' }} role="alert">
      <XCircle size={16} className="mt-0.5 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  )
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-[3px] border border-dashed bd-2 p-6">
      <div className="flex items-center gap-2">
        <FileSearch size={18} className="ink-3" aria-hidden />
        <h3 className="font-display text-xl">{title}</h3>
      </div>
      {children && <div className="ink-2 max-w-prose text-[0.95rem] leading-relaxed">{children}</div>}
      {action}
    </div>
  )
}

export function Btn({ children, onClick, kind = 'ghost', disabled, type = 'button', title, className }: {
  children: ReactNode
  onClick?: () => void
  kind?: 'ink' | 'ghost' | 'red'
  disabled?: boolean
  type?: 'button' | 'submit'
  title?: string
  className?: string
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cx(
        'inline-flex items-center gap-1.5 rounded-[3px] px-3 py-1.5 font-mono text-[0.78rem] font-medium tracking-wide transition disabled:cursor-not-allowed disabled:opacity-50',
        kind === 'ink' && 'bg-[var(--ink)] text-[var(--paper)] hover:opacity-90',
        kind === 'ghost' && 'border bd-2 hover:bg-[color-mix(in_srgb,var(--ink)_6%,transparent)]',
        kind === 'red' && 'border c-red hover:bg-[color-mix(in_srgb,var(--redpen)_8%,transparent)]',
        className,
      )}
      style={kind === 'red' ? { borderColor: 'var(--redpen)' } : undefined}
    >
      {children}
    </button>
  )
}

export function Margin({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx('hand c-red text-lg leading-none', className)}>{children}</span>
}

/* A quotation after the notary has looked at it. */
export function NotarisedQuote({ v, ticker }: { v: Verified; ticker: string }) {
  if (v.status === 'not_found') {
    return (
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Stamp status="not_found" />
          <span className="ink-3 text-xs">No such words in the filed transcripts.</span>
        </div>
        <blockquote className="ink-3 font-serif italic line-through decoration-[var(--redpen)] decoration-2">“{v.quote}”</blockquote>
        {v.nearest && (
          <div className="ink-2 text-sm">
            Closest thing actually said ({Math.round(v.nearest.ratio * 100)}% overlap), {v.nearest.speaker},{' '}
            <Cite ticker={ticker} transcript={v.nearest.transcript} line={v.nearest.lines?.[0]} cite={v.nearest.cite} label={v.nearest.transcript_label} />:
            <span className="font-serif"> “{v.nearest.text}”</span>
          </div>
        )}
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <Stamp status={v.status} />
        <span className="ink-2 text-sm">
          {v.speaker}
          {v.speaker_ok === false && <span className="c-red"> (not the speaker named)</span>}
          {' · '}
          {v.transcript && v.cite && <Cite ticker={ticker} transcript={v.transcript} line={v.lines?.[0]} cite={v.cite} label={v.transcript_label} />}
        </span>
        {v.status === 'verbatim' && <BadgeCheck size={15} className="c-green" aria-label="verified" />}
      </div>
      <blockquote className="font-serif text-[1.02rem] leading-relaxed">“{v.status === 'close' ? v.text : v.quote}”</blockquote>
      {v.status === 'close' && <div className="ink-3 text-xs">The AI’s wording differed slightly; shown is what the transcript says.</div>}
    </div>
  )
}
