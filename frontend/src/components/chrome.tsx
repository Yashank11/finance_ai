import { useEffect, useRef, useState } from 'react'
import { BookMarked, Briefcase, FolderGit2, GitBranch, Info, Mail, Moon, Search, Sun, X } from 'lucide-react'
import { creator } from '../creator'
import { api } from '../api'
import { VIEWS, go, href, type ViewId } from '../route'
import type { CaseFile, SearchHit } from '../types'
import { day, plural } from '../format'
import { cx } from '../cx'

export function SearchBox({ big, autoFocus }: { big?: boolean; autoFocus?: boolean }) {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [sel, setSel] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) return
    const id = window.setTimeout(async () => {
      setBusy(true)
      try {
        const r = await api.search(term)
        setHits(r.results)
        setErr(null)
        setSel(0)
      } catch (e) {
        setErr((e as Error).message)
      } finally {
        setBusy(false)
      }
    }, 260)
    return () => window.clearTimeout(id)
  }, [q])
  useEffect(() => {
    const off = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setHits(null)
    }
    document.addEventListener('mousedown', off)
    return () => document.removeEventListener('mousedown', off)
  }, [])
  const open = (sym: string) => {
    setHits(null)
    setQ('')
    go(href(sym, 'brief'))
  }
  const shown = q.trim().length >= 2 ? hits : null
  return (
    <div ref={box} className="relative w-full">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (shown && shown[sel]) open(shown[sel].symbol)
          else if (/^[A-Za-z0-9.\-^=]{1,15}$/.test(q.trim())) open(q.trim().toUpperCase())
        }}
        className={cx('flex items-center gap-2 border-b-2 bg-transparent', big ? 'py-2' : 'py-1')}
        style={{ borderColor: 'var(--ink)' }}
        role="search"
      >
        <Search size={big ? 20 : 15} className="ink-3 shrink-0" aria-hidden />
        <input
          value={q}
          autoFocus={autoFocus}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (!shown?.length) return
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setSel((s) => Math.min(shown.length - 1, s + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setSel((s) => Math.max(0, s - 1))
            } else if (e.key === 'Escape') setHits(null)
          }}
          placeholder={big ? 'Call a company to the stand…' : 'Company or ticker'}
          aria-label="Search for a company"
          className={cx('w-full bg-transparent font-serif outline-none placeholder:text-[var(--ink-3)]', big ? 'text-xl sm:text-2xl' : 'text-sm')}
        />
        {busy && <span className="caps ink-3">…</span>}
      </form>
      {big && <div className="ink-3 mt-1.5 font-mono text-[0.72rem]">Name or ticker: NVDA, TCS.NS, 7203.T, or “demo” for the fictional case</div>}
      {(shown || err) && (
        <ul className="sheet absolute inset-x-0 top-full z-30 mt-1 max-h-80 overflow-auto rounded-[3px] py-1" role="listbox">
          {err && <li className="px-3 py-2 text-sm c-red">{err}</li>}
          {shown && !shown.length && <li className="ink-3 px-3 py-2 text-sm">Yahoo Finance knows no listed company by that name.</li>}
          {shown?.map((h, i) => (
            <li key={h.symbol} role="option" aria-selected={i === sel}>
              <button
                type="button"
                onMouseEnter={() => setSel(i)}
                onClick={() => open(h.symbol)}
                className={cx('flex w-full items-baseline gap-3 px-3 py-2 text-left', i === sel && 'bg-[color-mix(in_srgb,var(--hilite)_55%,transparent)]')}
              >
                <span className="w-24 shrink-0 font-mono text-sm font-semibold">{h.symbol}</span>
                <span className="min-w-0 flex-1 truncate">{h.name}</span>
                <span className="caps ink-3 hidden shrink-0 sm:inline">{h.exchange}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function Masthead({ dark, toggle, onAbout, inCase }: { dark: boolean; toggle: () => void; onAbout: () => void; inCase: boolean }) {
  return (
    <header className="no-print sticky top-0 z-40 border-b bd bg-paper/95 backdrop-blur" style={{ background: 'color-mix(in srgb, var(--paper) 94%, transparent)' }}>
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5 sm:gap-5">
        <a href="#/" className="group flex shrink-0 items-baseline gap-2" aria-label="Tell — home">
          <span className="font-display text-[1.7rem] leading-none">Tell</span>
          <span className="hand c-red hidden text-lg leading-none sm:inline">cross-examine the earnings call</span>
        </a>
        <div className="min-w-0 flex-1">{inCase && <div className="ml-auto max-w-xs"><SearchBox /></div>}</div>
        <button onClick={toggle} className="ink-2 inline-flex items-center gap-1.5 rounded-[3px] border bd-2 px-2 py-1 font-mono text-[0.72rem]" aria-pressed={dark} title="Switch between day paper and after-hours">
          {dark ? <Sun size={14} aria-hidden /> : <Moon size={14} aria-hidden />}
          <span className="hidden sm:inline">{dark ? 'Day' : 'After hours'}</span>
        </button>
        <button onClick={onAbout} className="ink-2 inline-flex items-center gap-1.5 rounded-[3px] border bd-2 px-2 py-1 font-mono text-[0.72rem]">
          <Info size={14} aria-hidden />
          <span className="hidden sm:inline">About</span>
        </button>
      </div>
    </header>
  )
}

/* The legal caption block: IN THE MATTER OF … ) Case No. … */
export function Caption({ c, onWatch }: { c: CaseFile; onWatch: () => void }) {
  const p = c.profile
  const rows = [
    'IN THE MATTER OF',
    p.name?.toUpperCase(),
    `(${[p.exchange, p.sector, p.industry].filter(Boolean).join(' · ')})`,
  ]
  return (
    <div className="grid grid-cols-1 gap-x-6 gap-y-3 font-mono text-[0.8rem] sm:grid-cols-[1fr_auto_1fr] sm:text-[0.85rem]">
      <div className="flex flex-col gap-0.5">
        {rows.map((r, i) => (
          <div key={i} className={cx(i === 1 && 'font-display text-[1.45rem] normal-case leading-tight tracking-normal sm:text-[1.9rem]', i === 0 && 'ink-3', i === 2 && 'ink-2 text-[0.72rem]')}>
            {r}
          </div>
        ))}
        {c.fictional && <div className="mt-1"><span className="stamp c-red">Fictional demo company</span></div>}
      </div>
      <div className="ink-3 hidden select-none flex-col leading-[1.35rem] sm:flex" aria-hidden>
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i}>)</span>
        ))}
      </div>
      <div className="flex flex-col gap-0.5">
        <div>
          Case No. <span className="font-semibold">{c.ticker}</span>
        </div>
        <div className="ink-2">CROSS-EXAMINATION OF THE EARNINGS CALL</div>
        <div className="ink-3 text-[0.72rem]">
          {plural(c.calls.length, 'call')} filed · record as of {day(c.fetched_at)}
        </div>
        <div className="no-print mt-1">
          <button onClick={onWatch} className={cx('inline-flex items-center gap-1 font-mono text-[0.72rem] underline decoration-dotted underline-offset-2', c.watched ? 'c-green' : 'c-up')}>
            <BookMarked size={13} aria-hidden />
            {c.watched ? 'On your docket — remove' : 'Put on your docket'}
          </button>
        </div>
      </div>
    </div>
  )
}

export function Tabs({ ticker, view, counts }: { ticker: string; view: ViewId; counts: Partial<Record<ViewId, string>> }) {
  const rail = useRef<HTMLDivElement>(null)
  useEffect(() => {
    rail.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [view])
  return (
    <nav ref={rail} className="rail-tabs no-print -mx-4 overflow-x-auto px-4" aria-label="Case file sections">
      <ul className="flex min-w-max items-end gap-1 border-b bd-2">
        {VIEWS.map((v) => {
          const on = v.id === view
          return (
            <li key={v.id}>
              <a
                href={href(ticker, v.id)}
                aria-current={on ? 'page' : undefined}
                className={cx(
                  'relative -mb-px flex items-center gap-1.5 rounded-t-[5px] border px-3 py-2 font-mono text-[0.74rem] tracking-wide whitespace-nowrap',
                  on ? 'bd-2 bg-sheet border-b-transparent font-semibold' : 'border-transparent ink-2 hover:bg-[color-mix(in_srgb,var(--ink)_5%,transparent)]',
                )}
                style={on ? { borderBottomColor: 'var(--sheet)' } : undefined}
              >
                {v.exhibit && <span className="rounded-[2px] px-1 text-[0.62rem] font-bold" style={{ background: '#f5d547', color: '#1d1b18' }}>{v.exhibit}</span>}
                {v.label}
                {counts[v.id] && <span className="ink-3 font-normal">{counts[v.id]}</span>}
              </a>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

export function CreatorCard({ compact }: { compact?: boolean }) {
  const links = [
    { I: Mail, h: `mailto:${creator.email}`, t: creator.email },
    { I: GitBranch, h: creator.github, t: 'GitHub' },
    { I: Briefcase, h: creator.linkedin, t: 'LinkedIn' },
    { I: FolderGit2, h: creator.repo, t: 'Source' },
  ]
  return (
    <div className={cx('flex flex-col gap-1.5', compact && 'text-sm')}>
      <div>
        <span className="caps ink-3">Built by</span>{' '}
        <span className="font-display text-lg">{creator.name}</span>
      </div>
      <div className="ink-2 text-sm">{creator.focus}</div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[0.75rem]">
        {links.map(({ I, h, t }) => (
          <a key={t} href={h} target={h.startsWith('mailto') ? undefined : '_blank'} rel="noreferrer" className="inline-flex items-center gap-1 underline decoration-dotted underline-offset-2 hover:decoration-solid">
            <I size={13} aria-hidden />
            {t}
          </a>
        ))}
      </div>
    </div>
  )
}

export function Footer() {
  return (
    <footer className="no-print mt-16 border-t bd">
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-4 py-8 sm:grid-cols-[1.2fr_1fr]">
        <CreatorCard />
        <div className="ink-3 text-[0.8rem] leading-relaxed">
          Figures: Yahoo Finance (via yfinance), cached for six hours. Transcripts: only what you file. AI-written passages say which model wrote them, and every quotation in them is
          checked against the transcript. Halcyon Robotics is fictional. Nothing here is investment advice.
        </div>
      </div>
    </footer>
  )
}

export function About({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3 sm:p-8" role="dialog" aria-modal="true" aria-labelledby="about-title" onClick={onClose}>
      <div className="sheet relative w-full max-w-2xl rounded-[3px] p-6 sm:p-8" onClick={(e) => e.stopPropagation()}>
        <button onClick={onClose} className="ink-3 absolute right-3 top-3 p-1" aria-label="Close">
          <X size={18} />
        </button>
        <span className="sticker">About this court</span>
        <h2 id="about-title" className="font-display mt-3 text-3xl">Tell</h2>
        <p className="hand c-red text-xl">Management reads a script. Then the analysts get the microphone.</p>
        <div className="ink-2 mt-4 space-y-3 text-[0.98rem] leading-relaxed">
          <p>
            Tell puts an earnings call on the stand. It lays the transcript out as a numbered deposition, so every statement can be cited by page and line. Then it checks what
            management said against what the company later reported.
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li><b>Promise ledger</b>: guidance from each call is matched to the quarters that followed, and marked kept, broken or pending.</li>
            <li><b>Cross-examination</b>: each analyst question gets an evasion score, built from rules you can read alongside the score.</li>
            <li><b>The tells</b>: hedging, deflection and specificity are counted from published word lists. The script gap compares the prepared remarks with the unscripted answers.</li>
            <li><b>Seismograph</b>: each earnings-day move is measured in sigmas of the stock’s own normal day.</li>
            <li><b>Forensics</b>: Piotroski F, Altman Z and Beneish M, with every input shown.</li>
            <li><b>The notary</b>: any quotation, whether from the AI, a headline or a tweet, is checked word for word against the record.</li>
          </ul>
          <p>
            <b>What is observed and what is AI.</b> Numbers come from Yahoo Finance and are never generated. The brief, answers in “Ask the record” and suggested local peers
            are written by a language model (Gemini, Groq, OpenRouter or Mistral, whichever answers), and each is labelled with the model that wrote it. A quote the notary can’t find
            is struck through. A figure that doesn’t match the facts it cites is circled.
          </p>
          <p>
            <b>Limits.</b> Transcripts aren’t freely licensed, so you file your own. The demo company is fictional. Word lists miss sarcasm and context. Yahoo’s
            statements can be incomplete, and a test with missing inputs shows “no data” rather than a guess.
          </p>
        </div>
        <div className="mt-6 border-t bd pt-5">
          <CreatorCard />
        </div>
      </div>
    </div>
  )
}
