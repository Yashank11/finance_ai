import type { AskResult, Brief, CaseFile, DocketRow, Fact, Peers, SearchHit, Simulation, Testimony, TranscriptRecord, Verified } from './types'

const DEFAULT_BASE = import.meta.env.DEV ? '' : 'https://finance-ai-c1ps.onrender.com'
const BASE = ((import.meta.env.VITE_API_BASE as string | undefined) || DEFAULT_BASE).replace(/\/$/, '')

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response
  try {
    r = await fetch(`${BASE}/api${path}`, init)
  } catch {
    throw new ApiError(0, 'The Tell server isn’t reachable. Is the backend running on port 8011?')
  }
  if (!r.ok) {
    let msg = `${r.status} ${r.statusText}`
    try {
      const j = await r.json()
      if (typeof j.detail === 'string') msg = j.detail
      else if (Array.isArray(j.detail)) msg = j.detail.map((d: { msg: string }) => d.msg).join('; ')
    } catch {
      /* not JSON */
    }
    throw new ApiError(r.status, msg)
  }
  return r.json() as Promise<T>
}

const json = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const enc = encodeURIComponent

export const api = {
  health: () => req<{ ok: boolean; llm: Record<string, boolean>; demo: string }>('/health'),
  search: (q: string) => req<{ results: SearchHit[] }>(`/search?q=${enc(q)}`),
  case: (t: string, refresh = false) => req<CaseFile>(`/case/${enc(t)}${refresh ? '?refresh=true' : ''}`),
  testimony: (t: string) => req<Testimony>(`/case/${enc(t)}/testimony`),
  transcript: (t: string, id: string) => req<TranscriptRecord>(`/case/${enc(t)}/transcripts/${enc(id)}`),
  file: (t: string, form: FormData) => req<{ ok: boolean; transcript: { id: string }; turns: number; speakers: string[]; has_qa: boolean }>(`/case/${enc(t)}/transcripts`, { method: 'POST', body: form }),
  unfile: (t: string, id: string) => req<{ ok: boolean }>(`/case/${enc(t)}/transcripts/${enc(id)}`, { method: 'DELETE' }),
  brief: (t: string) => req<{ brief: Brief | null; facts: Fact[] }>(`/case/${enc(t)}/brief`),
  writeBrief: (t: string, refresh: boolean) => req<{ brief: Brief; facts: Fact[] }>(`/case/${enc(t)}/brief`, json({ refresh })),
  ask: (t: string, question: string) => req<AskResult>(`/case/${enc(t)}/ask`, json({ question })),
  verify: (t: string, quote: string, speaker?: string) => req<Verified>(`/case/${enc(t)}/verify`, json({ quote, speaker: speaker || null })),
  peers: (t: string, source: 'yahoo' | 'ai') => req<Peers>(`/case/${enc(t)}/peers?source=${source}`),
  simulate: (t: string, p: { growth_shift: number; vol_mult: number; margin_shift: number; mode: string }) => req<Simulation>(`/case/${enc(t)}/simulate`, json(p)),
  docket: () => req<{ items: DocketRow[] }>('/docket'),
  watch: (ticker: string, name?: string) => req<{ items: unknown[] }>('/watchlist', json({ ticker, name })),
  unwatch: (ticker: string) => req<{ items: unknown[] }>(`/watchlist/${enc(ticker)}`, { method: 'DELETE' }),
}
