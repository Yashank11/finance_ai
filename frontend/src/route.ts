import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'

export const VIEWS = [
  { id: 'brief', label: 'Brief', exhibit: null },
  { id: 'numbers', label: 'Numbers', exhibit: 'A' },
  { id: 'seismograph', label: 'Seismograph', exhibit: 'B' },
  { id: 'forensics', label: 'Forensics', exhibit: 'C' },
  { id: 'testimony', label: 'Testimony', exhibit: null },
  { id: 'tells', label: 'The tells', exhibit: null },
  { id: 'cross', label: 'Cross-examination', exhibit: null },
  { id: 'ledger', label: 'Promise ledger', exhibit: null },
  { id: 'lineup', label: 'Line-up', exhibit: null },
  { id: 'scenarios', label: 'Scenarios', exhibit: null },
  { id: 'ask', label: 'Ask the record', exhibit: null },
] as const

export type ViewId = (typeof VIEWS)[number]['id']

export interface Route {
  ticker: string | null
  view: ViewId
  params: URLSearchParams
}

function parse(hash: string): Route {
  const h = hash.replace(/^#/, '')
  const [path, query = ''] = h.split('?')
  const parts = path.split('/').filter(Boolean)
  const params = new URLSearchParams(query)
  if (parts[0] === 'case' && parts[1]) {
    const v = (parts[2] ?? 'brief') as ViewId
    return { ticker: decodeURIComponent(parts[1]).toUpperCase(), view: VIEWS.some((x) => x.id === v) ? v : 'brief', params }
  }
  return { ticker: null, view: 'brief', params }
}

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  return useMemo(() => parse(hash), [hash])
}

export function href(ticker: string | null, view?: ViewId, params?: Record<string, string | number | undefined>): string {
  if (!ticker) return '#/'
  const q = params
    ? Object.entries(params)
        .filter(([, v]) => v !== undefined && v !== '')
        .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
        .join('&')
    : ''
  return `#/case/${encodeURIComponent(ticker)}/${view ?? 'brief'}${q ? `?${q}` : ''}`
}

export function go(h: string) {
  if (window.location.hash !== h) window.location.hash = h
}

export function useWidth<T extends HTMLElement>(): [(el: T | null) => void, number] {
  const [w, setW] = useState(0)
  const [node, setNode] = useState<T | null>(null)
  useEffect(() => {
    if (!node) return
    const ro = new ResizeObserver((es) => setW(Math.floor(es[0].contentRect.width)))
    ro.observe(node)
    return () => ro.disconnect()
  }, [node])
  const ref = useCallback((el: T | null) => setNode(el), [])
  return [ref, w]
}
