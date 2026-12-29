import type { Num } from './types'

const SYM: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', INR: '₹', JPY: '¥', CNY: '¥' }

export function money(v: Num | undefined, cur?: string | null, digits?: number): string {
  if (v == null || !Number.isFinite(v)) return '—'
  const s = (cur && SYM[cur]) || ''
  const a = Math.abs(v)
  const sign = v < 0 ? '−' : ''
  let body: string
  if (a >= 1e12) body = `${(a / 1e12).toFixed(digits ?? 2)}tn`
  else if (a >= 1e9) body = `${(a / 1e9).toFixed(digits ?? (a >= 1e11 ? 0 : 1))}bn`
  else if (a >= 1e6) body = `${(a / 1e6).toFixed(digits ?? 0)}m`
  else if (a >= 1e3) body = `${(a / 1e3).toFixed(digits ?? 0)}k`
  else body = a.toFixed(digits ?? 2)
  return `${sign}${s}${body}${!s && cur ? ` ${cur}` : ''}`
}

export const pct = (v: Num | undefined, d = 1, signed = false) =>
  v == null || !Number.isFinite(v) ? '—' : `${signed && v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%`

export const num = (v: Num | undefined, d = 2) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(d).replace('-', '−'))

export const signed = (v: Num | undefined, d = 1, suffix = '') =>
  v == null || !Number.isFinite(v) ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v).toFixed(d)}${suffix}`

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function day(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return `${d} ${MON[m - 1]} ${y}`
}

export const shortDay = (iso: string) => {
  const [, m, d] = iso.slice(0, 10).split('-').map(Number)
  return `${d} ${MON[m - 1]}`
}

export function timing(t: string): string {
  return t === 'after' ? 'after the close' : t === 'before' ? 'before the open' : t === 'during' ? 'during trading' : 'time not given'
}

export const plural = (n: number, w: string, p = `${w}s`) => `${n} ${n === 1 ? w : p}`

export function roleLabel(r: string): string {
  return { ceo: 'CEO', cfo: 'CFO', exec: 'Executive', ir: 'Investor relations', analyst: 'Analyst', operator: 'Operator', unknown: 'Speaker' }[r] ?? r
}
