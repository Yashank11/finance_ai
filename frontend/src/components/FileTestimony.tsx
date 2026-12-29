import { useEffect, useMemo, useState } from 'react'
import { FileUp, X } from 'lucide-react'
import { api } from '../api'
import type { CaseFile } from '../types'
import { Btn, ErrorNote } from './paper'

export default function FileTestimony({ c, onClose, onFiled }: { c: CaseFile; onClose: () => void; onFiled: (id: string) => void }) {
  const quarters = useMemo(() => [...c.quarters].reverse(), [c.quarters])
  const filed = new Set(c.calls.map((x) => x.quarter))
  const firstOpen = quarters.find((q) => !filed.has(q.period_end))
  const [mode, setMode] = useState<'paste' | 'file'>('paste')
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [quarter, setQuarter] = useState(firstOpen?.period_end ?? quarters[0]?.period_end ?? '')
  const [custom, setCustom] = useState('')
  const [callDate, setCallDate] = useState('')
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const earnings = c.earnings.filter((e) => e.eps_actual != null)

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])

  const q = quarter === 'other' ? custom : quarter
  // The call that reports a quarter usually happens 3–10 weeks after it ends.
  const suggested = useMemo(() => {
    if (!q) return null
    const end = new Date(q).getTime()
    return earnings.find((e) => {
      const d = new Date(e.date).getTime() - end
      return d > 0 && d < 100 * 86400e3
    })?.date
  }, [q, earnings])

  const submit = async () => {
    setErr(null)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(q)) return setErr('Choose the quarter this call reports on.')
    const fd = new FormData()
    fd.append('quarter', q)
    if (callDate || suggested) fd.append('call_date', callDate || suggested || '')
    fd.append('label', label)
    if (mode === 'file') {
      if (!file) return setErr('Choose a file.')
      fd.append('file', file)
    } else {
      if (text.trim().length < 200) return setErr('Paste the whole transcript: prepared remarks and the Q&A.')
      fd.append('text', text)
    }
    setBusy(true)
    try {
      const r = await api.file(c.ticker, fd)
      onFiled(r.transcript.id)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3 sm:p-8" role="dialog" aria-modal="true" aria-labelledby="file-title" onClick={onClose}>
      <div className="sheet relative w-full max-w-2xl rounded-[3px] p-5 sm:p-7" onClick={(e) => e.stopPropagation()}>
        <button onClick={onClose} className="ink-3 absolute right-3 top-3 p-1" aria-label="Close">
          <X size={18} />
        </button>
        <span className="sticker">Filing</span>
        <h2 id="file-title" className="font-display mt-3 text-2xl">File testimony for {c.profile.name}</h2>
        {c.fictional ? (
          <p className="ink-2 mt-3">The demo case is read-only. Open a real company to file a transcript.</p>
        ) : (
          <div className="mt-4 flex flex-col gap-4">
            <p className="ink-2 text-[0.92rem] leading-relaxed">
              Use the company’s own transcript, or one you have rights to. Each speaker’s turn should begin with their name, either on its own line (“Jane Doe -- Chief Financial
              Officer”) or as “Jane Doe: …”. Tell finds the Q&amp;A, identifies analysts and executives, and numbers every line.
            </p>
            <div className="flex gap-2" role="tablist">
              {(['paste', 'file'] as const).map((m) => (
                <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={`rounded-[3px] border px-3 py-1 font-mono text-[0.75rem] ${mode === m ? 'bd-2 bg-[var(--ink)] text-[var(--paper)]' : 'bd-2'}`}>
                  {m === 'paste' ? 'Paste text' : 'Upload a file'}
                </button>
              ))}
            </div>
            {mode === 'paste' ? (
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={10}
                placeholder={'Operator\nGood afternoon, and welcome to…\n\nJane Doe -- Chief Executive Officer\nThank you…'}
                className="w-full rounded-[3px] border bd-2 bg-transparent p-3 font-mono text-[0.8rem] leading-relaxed outline-none"
                aria-label="Transcript text"
              />
            ) : (
              <label className="flex cursor-pointer flex-col items-center gap-2 rounded-[3px] border border-dashed bd-2 p-6 text-center">
                <FileUp size={22} className="ink-3" />
                <span className="font-mono text-sm">{file ? file.name : 'Choose a .txt, .pdf or saved .html page (max 6 MB)'}</span>
                <input type="file" accept=".txt,.pdf,.html,.htm,text/plain,application/pdf,text/html" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </label>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="caps ink-3">Quarter this call reports on</span>
                <select value={quarter} onChange={(e) => setQuarter(e.target.value)} className="rounded-[3px] border bd-2 bg-transparent px-2 py-1.5 font-mono text-sm">
                  {quarters.map((x) => (
                    <option key={x.period_end} value={x.period_end}>
                      {x.label}
                      {filed.has(x.period_end) ? ' (already filed)' : ''}
                    </option>
                  ))}
                  <option value="other">Another quarter…</option>
                </select>
                {quarter === 'other' && <input type="date" value={custom} onChange={(e) => setCustom(e.target.value)} className="rounded-[3px] border bd-2 bg-transparent px-2 py-1 font-mono text-sm" aria-label="Quarter end date" />}
              </label>
              <label className="flex flex-col gap-1">
                <span className="caps ink-3">Call date</span>
                <input type="date" value={callDate || suggested || ''} onChange={(e) => setCallDate(e.target.value)} className="rounded-[3px] border bd-2 bg-transparent px-2 py-1.5 font-mono text-sm" />
                {suggested && !callDate && <span className="ink-3 text-xs">Taken from Yahoo’s earnings calendar.</span>}
              </label>
              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="caps ink-3">Label (optional)</span>
                <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Q3 FY2026 call" className="rounded-[3px] border bd-2 bg-transparent px-2 py-1.5 font-mono text-sm" maxLength={80} />
              </label>
            </div>
            {err && <ErrorNote>{err}</ErrorNote>}
            <div className="flex justify-end gap-2">
              <Btn onClick={onClose}>Cancel</Btn>
              <Btn kind="ink" onClick={submit} disabled={busy}>
                {busy ? 'Filing…' : 'File it'}
              </Btn>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
