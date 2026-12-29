import { useMemo, useState, type ReactNode } from 'react'
import { useWidth } from '../route'
import type { SeismoEvent } from '../types'
import { day, signed } from '../format'
import { niceTicks } from './chart-util'

/* ------------------------------------------------------------------ shared */

interface TipState {
  x: number
  y: number
  content: ReactNode
}

function Tip({ tip, width }: { tip: TipState | null; width: number }) {
  if (!tip) return null
  const left = Math.min(Math.max(tip.x, 70), Math.max(70, width - 70))
  return (
    <div
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-[3px] border bd-2 bg-sheet px-2.5 py-1.5 font-mono text-[0.72rem] leading-snug shadow-md"
      style={{ left, top: tip.y - 8 }}
      role="tooltip"
    >
      {tip.content}
    </div>
  )
}

/* rounded data-end, square at the baseline */
function barPath(x: number, w: number, y0: number, y1: number, r = 4): string {
  const up = y1 < y0
  const h = Math.abs(y1 - y0)
  const rr = Math.min(r, h, w / 2)
  if (h < 0.5) return ''
  if (up) {
    return `M${x},${y0} V${y1 + rr} Q${x},${y1} ${x + rr},${y1} H${x + w - rr} Q${x + w},${y1} ${x + w},${y1 + rr} V${y0} Z`
  }
  return `M${x},${y0} V${y1 - rr} Q${x},${y1} ${x + rr},${y1} H${x + w - rr} Q${x + w},${y1} ${x + w},${y1 - rr} V${y0} Z`
}

/* ------------------------------------------------------------------ columns */

export interface ColumnDatum {
  key: string
  label: string
  value: number | null
  tip?: ReactNode
}

export function Columns({ data, fmt, height = 190, color = 'var(--ink-2)', label, missing = 'not reported' }: {
  data: ColumnDatum[]
  fmt: (v: number) => string
  height?: number
  color?: string
  label: string
  missing?: string
}) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const [tip, setTip] = useState<TipState | null>(null)
  const vals = data.map((d) => d.value).filter((v): v is number => v != null)
  const pad = { l: 48, r: 8, t: 22, b: 26 }
  const ticks = niceTicks(Math.min(0, ...vals), Math.max(0, ...vals), 4)
  const lo = ticks[0]
  const hi = ticks[ticks.length - 1]
  const iw = Math.max(10, w - pad.l - pad.r)
  const ih = height - pad.t - pad.b
  const y = (v: number) => pad.t + ih - ((v - lo) / (hi - lo || 1)) * ih
  const band = iw / Math.max(1, data.length)
  const bw = Math.min(24, band * 0.6)
  const last = [...data].reverse().find((d) => d.value != null)
  const ext = vals.length ? data.find((d) => d.value === Math.max(...vals.map(Math.abs)) || d.value === -Math.max(...vals.map(Math.abs))) : undefined
  const every = Math.ceil(data.length / Math.max(1, Math.floor(iw / 54)))
  return (
    <div ref={ref} className="relative w-full" onMouseLeave={() => setTip(null)}>
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label={label} className="block overflow-visible">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} stroke="var(--rule)" strokeWidth={1} />
              <text x={pad.l - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-[var(--ink-3)] font-mono text-[10px]">
                {fmt(t)}
              </text>
            </g>
          ))}
          <line x1={pad.l} x2={w - pad.r} y1={y(0)} y2={y(0)} stroke="var(--ink-3)" strokeWidth={1} />
          {data.map((d, i) => {
            const cx = pad.l + band * i + band / 2
            const show = d === last || d === ext
            return (
              <g key={d.key}>
                {d.value != null ? (
                  <path d={barPath(cx - bw / 2, bw, y(0), y(d.value))} fill={d.value < 0 ? 'var(--down)' : color} />
                ) : (
                  <text x={cx} y={y(0) - 6} textAnchor="middle" className="fill-[var(--ink-3)] font-mono text-[10px]">
                    n/a
                  </text>
                )}
                {show && d.value != null && (
                  <text x={cx} y={d.value >= 0 ? y(d.value) - 6 : y(d.value) + 13} textAnchor="middle" className="fill-[var(--ink)] font-mono text-[10.5px] font-medium">
                    {fmt(d.value)}
                  </text>
                )}
                {(i % every === 0 || i === data.length - 1) && (
                  <text x={cx} y={height - 8} textAnchor="middle" className="fill-[var(--ink-3)] font-mono text-[10px]">
                    {d.label}
                  </text>
                )}
                <rect
                  x={pad.l + band * i}
                  y={pad.t}
                  width={band}
                  height={ih}
                  fill="transparent"
                  onMouseMove={() => setTip({ x: cx, y: d.value != null ? Math.min(y(d.value), y(0)) : y(0), content: d.tip ?? <>{d.label}: {d.value != null ? fmt(d.value) : missing}</> })}
                />
              </g>
            )
          })}
        </svg>
      )}
      <Tip tip={tip} width={w} />
    </div>
  )
}

/* ------------------------------------------------------------------ sparkline (small multiple) */

export function Spark({ points, fmt, height = 92, label, color = 'var(--ink)' }: {
  points: { label: string; v: number | null }[]
  fmt: (v: number) => string
  height?: number
  label: string
  color?: string
}) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const [tip, setTip] = useState<TipState | null>(null)
  const vals = points.map((p) => p.v).filter((v): v is number => v != null)
  const pad = { l: 6, r: 44, t: 12, b: 20 }
  const lo = Math.min(...vals)
  const hi = Math.max(...vals)
  const span = hi - lo || Math.abs(hi) || 1
  const iw = Math.max(10, w - pad.l - pad.r)
  const ih = height - pad.t - pad.b
  const x = (i: number) => pad.l + (points.length > 1 ? (i / (points.length - 1)) * iw : iw / 2)
  const y = (v: number) => pad.t + ih - ((v - (lo - span * 0.12)) / (span * 1.24)) * ih
  const segs: string[] = []
  let cur = ''
  points.forEach((p, i) => {
    if (p.v == null) {
      if (cur) segs.push(cur)
      cur = ''
      return
    }
    cur += `${cur ? 'L' : 'M'}${x(i)},${y(p.v)}`
  })
  if (cur) segs.push(cur)
  const lastI = points.map((p) => p.v != null).lastIndexOf(true)
  // Middle labels only when each fits in its slot (~5.8px a character at 9.5px mono).
  const longest = Math.max(0, ...points.map((p) => p.label.length))
  const roomy = points.length > 1 && iw / (points.length - 1) > longest * 5.8 + 10
  return (
    <div ref={ref} className="relative w-full" onMouseLeave={() => setTip(null)}>
      {w > 0 && vals.length > 0 && (
        <svg width={w} height={height} role="img" aria-label={label} className="block overflow-visible">
          <line x1={pad.l} x2={w - pad.r} y1={height - pad.b} y2={height - pad.b} stroke="var(--rule)" />
          {segs.map((d) => (
            <path key={d} d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {points.map((p, i) =>
            p.v == null ? null : (
              <circle key={i} cx={x(i)} cy={y(p.v)} r={i === lastI ? 4.5 : 3} fill={color} stroke="var(--sheet)" strokeWidth={2} />
            ),
          )}
          {lastI >= 0 && (
            <text x={x(lastI) + 8} y={y(points[lastI].v as number)} dy="0.32em" className="fill-[var(--ink)] font-mono text-[11px] font-medium">
              {fmt(points[lastI].v as number)}
            </text>
          )}
          {points.map((p, i) => (
            <g key={`h${i}`}>
              {(i === 0 || i === points.length - 1 || roomy) && (
                <text x={x(i)} y={height - 5} textAnchor={i === 0 && points.length > 1 ? 'start' : i === points.length - 1 && points.length > 1 ? 'end' : 'middle'} className="fill-[var(--ink-3)] font-mono text-[9.5px]">
                  {p.label}
                </text>
              )}
              <rect
                x={x(i) - iw / Math.max(2, points.length) / 2}
                y={0}
                width={iw / Math.max(2, points.length)}
                height={height}
                fill="transparent"
                onMouseMove={() => setTip({ x: x(i), y: p.v != null ? y(p.v) : height / 2, content: <>{p.label}: {p.v != null ? fmt(p.v) : 'n/a'}</> })}
              />
            </g>
          ))}
        </svg>
      )}
      <Tip tip={tip} width={w} />
    </div>
  )
}

/* ------------------------------------------------------------------ seismogram */

export function Seismogram({ prices, events, height = 230 }: { prices: { d: string; c: number }[]; events: SeismoEvent[]; height?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const [tip, setTip] = useState<TipState | null>(null)
  const data = useMemo(() => {
    const r: { d: string; r: number; band: number | null }[] = []
    for (let i = 1; i < prices.length; i++) {
      const ret = (prices[i].c / prices[i - 1].c - 1) * 100
      let band: number | null = null
      if (i > 60) {
        const win: number[] = []
        for (let k = i - 60; k < i; k++) win.push(Math.log(prices[k].c / prices[k - 1].c))
        const m = win.reduce((a, b) => a + b, 0) / win.length
        band = Math.sqrt(win.reduce((a, b) => a + (b - m) ** 2, 0) / win.length) * 100 * 2
      }
      r.push({ d: prices[i].d, r: ret, band })
    }
    return r
  }, [prices])
  const pad = { l: 40, r: 10, t: 26, b: 24 }
  const iw = Math.max(10, w - pad.l - pad.r)
  const ih = height - pad.t - pad.b
  const maxAbs = Math.max(4, ...data.map((d) => Math.abs(d.r)))
  const lim = niceTicks(-maxAbs, maxAbs, 4)
  const top = lim[lim.length - 1]
  const x = (i: number) => pad.l + (i / Math.max(1, data.length - 1)) * iw
  const y = (v: number) => pad.t + ih / 2 - (v / top) * (ih / 2)
  const idx = new Map(data.map((d, i) => [d.d, i]))
  const trace = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.r).toFixed(1)}`).join('')
  const bandUp = data.map((d, i) => (d.band == null ? null : `${x(i).toFixed(1)},${y(d.band).toFixed(1)}`)).filter(Boolean)
  const bandDn = data.map((d, i) => (d.band == null ? null : `${x(i).toFixed(1)},${y(-d.band).toFixed(1)}`)).filter(Boolean).reverse()
  const years = data.reduce<{ i: number; y: string }[]>((acc, d, i) => {
    const yy = d.d.slice(0, 7)
    if ((yy.endsWith('-01') || yy.endsWith('-07')) && (!acc.length || acc[acc.length - 1].y !== yy)) acc.push({ i, y: yy })
    return acc
  }, [])
  return (
    <div ref={ref} className="relative w-full" onMouseLeave={() => setTip(null)}>
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label="Daily share-price moves with earnings-day reactions marked" className="block overflow-visible">
          {lim.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--ink-3)' : 'var(--rule)'} strokeWidth={1} />
              <text x={pad.l - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-[var(--ink-3)] font-mono text-[10px]">
                {t > 0 ? '+' : ''}
                {t}%
              </text>
            </g>
          ))}
          {bandUp.length > 2 && <polygon points={[...bandUp, ...bandDn].join(' ')} fill="var(--ink)" opacity={0.07} />}
          <path d={trace} fill="none" stroke="var(--ink-2)" strokeWidth={1} strokeLinejoin="round" opacity={0.85} />
          {years.map((yy) => (
            <text key={yy.y} x={x(yy.i)} y={height - 6} textAnchor="middle" className="fill-[var(--ink-3)] font-mono text-[10px]">
              {day(`${yy.y}-01`).slice(2)}
            </text>
          ))}
          {events.map((e) => {
            const i = idx.get(e.session)
            if (i == null) return null
            const c = e.move >= 0 ? 'var(--up)' : 'var(--down)'
            const yy = y(e.move)
            return (
              <g key={e.date}>
                <line x1={x(i)} x2={x(i)} y1={y(0)} y2={yy} stroke={c} strokeWidth={2.5} strokeLinecap="round" />
                <circle cx={x(i)} cy={yy} r={4.5} fill={c} stroke="var(--sheet)" strokeWidth={2} />
                <text x={x(i)} y={e.move >= 0 ? yy - 9 : yy + 16} textAnchor="middle" className="fill-[var(--ink)] font-mono text-[10.5px] font-medium">
                  {e.z != null ? `${signed(e.z, 1)}σ` : signed(e.move, 1, '%')}
                </text>
                <rect
                  x={x(i) - 10}
                  y={pad.t - 10}
                  width={20}
                  height={ih + 20}
                  fill="transparent"
                  onMouseMove={() =>
                    setTip({
                      x: x(i),
                      y: Math.min(yy, y(0)),
                      content: (
                        <>
                          <div className="font-semibold">Results {day(e.date)}</div>
                          <div>
                            {signed(e.move, 1, '%')} on {day(e.session)} · {e.z != null ? `${signed(e.z, 1)}σ` : ''}
                          </div>
                          <div>EPS surprise {e.surprise_pct != null ? signed(e.surprise_pct, 1, '%') : 'n/a'}</div>
                          {e.flag && <div>{e.flag}</div>}
                        </>
                      ),
                    })
                  }
                />
              </g>
            )
          })}
          <text x={w - pad.r} y={12} textAnchor="end" className="fill-[var(--ink-3)] font-mono text-[10px]">
            shaded: ±2σ of the trailing 60 days
          </text>
        </svg>
      )}
      <Tip tip={tip} width={w} />
    </div>
  )
}

/* ------------------------------------------------------------------ histogram */

export function Histogram({ counts, edges, fmt, band, refs, height = 230 }: {
  counts: number[]
  edges: number[]
  fmt: (v: number) => string
  band?: { lo: number; hi: number; label: string }
  refs?: { v: number; label: string }[]
  height?: number
}) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const [tip, setTip] = useState<TipState | null>(null)
  const pad = { l: 12, r: 12, t: 34, b: 26 }
  const total = counts.reduce((a, b) => a + b, 0) || 1
  // Long, nearly empty tails squash the body of the distribution; draw the bins
  // between the 0.1st and 99.9th percentile and say how much was left off.
  let first = 0
  let last = counts.length - 1
  for (let run = 0; first < last && run + counts[first] <= total * 0.001; first++) run += counts[first]
  for (let run = 0; last > first && run + counts[last] <= total * 0.001; last--) run += counts[last]
  const shown = counts.slice(first, last + 1)
  const shownEdges = edges.slice(first, last + 2)
  const clipped = total - shown.reduce((a, b) => a + b, 0)
  const lo = Math.min(shownEdges[0], band?.lo ?? Infinity, ...(refs ?? []).map((r) => r.v))
  const hi = Math.max(shownEdges[shownEdges.length - 1], band?.hi ?? -Infinity, ...(refs ?? []).map((r) => r.v))
  const span = hi - lo || 1
  const iw = Math.max(10, w - pad.l - pad.r)
  const ih = height - pad.t - pad.b
  const x = (v: number) => pad.l + ((v - (lo - span * 0.03)) / (span * 1.06)) * iw
  const maxC = Math.max(...shown, 1)
  const y = (c: number) => pad.t + ih - (c / maxC) * ih
  const ticks = niceTicks(lo, hi, Math.max(2, Math.floor(iw / 90))).filter((t) => x(t) >= pad.l + 22 && x(t) <= w - pad.r - 22)
  // Label each reference line on the side away from its neighbour so text never crosses a line.
  const sortedRefs = [...(refs ?? [])].sort((a, b) => a.v - b.v)
  return (
    <div ref={ref} className="relative w-full" onMouseLeave={() => setTip(null)}>
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label="Distribution of simulated outcomes" className="block overflow-visible">
          <defs>
            <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="6" stroke="var(--green)" strokeWidth="1.2" opacity="0.55" />
            </pattern>
          </defs>
          {band && (
            <g>
              <rect x={x(band.lo)} y={pad.t - 8} width={Math.max(1, x(band.hi) - x(band.lo))} height={ih + 8} fill="url(#hatch)" />
              <text x={(x(band.lo) + x(band.hi)) / 2} y={pad.t - 14} textAnchor="middle" className="fill-[var(--ink-2)] font-mono text-[10px]">
                {band.label}
              </text>
            </g>
          )}
          {shown.map((c, i) => {
            const x0 = x(shownEdges[i]) + 1
            const x1 = x(shownEdges[i + 1]) - 1
            return (
              <g key={i}>
                <path d={barPath(x0, Math.max(1, x1 - x0), y(0), y(c), 2)} fill="var(--ink-2)" opacity={0.78} />
                <rect
                  x={x0 - 1}
                  y={pad.t}
                  width={x1 - x0 + 2}
                  height={ih}
                  fill="transparent"
                  onMouseMove={() => setTip({ x: (x0 + x1) / 2, y: y(c), content: <>{fmt(shownEdges[i])}–{fmt(shownEdges[i + 1])}: {((c / total) * 100).toFixed(1)}% of draws</> })}
                />
              </g>
            )
          })}
          <line x1={pad.l} x2={w - pad.r} y1={y(0)} y2={y(0)} stroke="var(--ink-3)" />
          {sortedRefs.map((r, k) => {
            const left = k === 0 && sortedRefs.length > 1
            return (
              <g key={r.label}>
                <line x1={x(r.v)} x2={x(r.v)} y1={pad.t - 4} y2={y(0)} stroke="var(--ink-2)" strokeWidth={1.5} strokeDasharray="6 4" />
                <text
                  x={x(r.v) + (left ? -5 : 5)}
                  y={pad.t + 8 + (left ? 0 : (k - (sortedRefs.length > 1 ? 1 : 0)) * 13)}
                  textAnchor={left ? 'end' : 'start'}
                  className="fill-[var(--ink)] font-mono text-[10.5px]"
                  style={{ paintOrder: 'stroke', stroke: 'var(--sheet)', strokeWidth: 3 }}
                >
                  {r.label} {fmt(r.v)}
                </text>
              </g>
            )
          })}
          {ticks.map((t) => (
            <text key={t} x={x(t)} y={height - 6} textAnchor="middle" className="fill-[var(--ink-3)] font-mono text-[10px]">
              {fmt(t)}
            </text>
          ))}
          <text x={w - pad.r} y={12} textAnchor="end" className="fill-[var(--ink-3)] font-mono text-[10px]">
            simulated · {total.toLocaleString()} draws{clipped > 0 ? ` · ${((clipped / total) * 100).toFixed(1)}% in tails not drawn` : ''}
          </text>
        </svg>
      )}
      <Tip tip={tip} width={w} />
    </div>
  )
}

/* ------------------------------------------------------------------ dumbbell: prepared vs unscripted */

export function Dumbbell({ rows, domain, fmt, aName, bName, height }: {
  rows: { label: string; a: number | null; b: number | null }[]
  domain: [number, number]
  fmt: (v: number) => string
  aName: string
  bName: string
  height?: number
}) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const [tip, setTip] = useState<TipState | null>(null)
  const rowH = 38
  const pad = { l: 118, r: 40, t: 34, b: 22 }
  const h = height ?? pad.t + pad.b + rows.length * rowH
  const iw = Math.max(10, w - pad.l - pad.r)
  const x = (v: number) => pad.l + ((v - domain[0]) / (domain[1] - domain[0])) * iw
  const ticks = niceTicks(domain[0], domain[1], 4).filter((t) => t >= domain[0] && t <= domain[1])
  return (
    <div ref={ref} className="relative w-full" onMouseLeave={() => setTip(null)}>
      <div className="mb-2 flex flex-wrap gap-4 font-mono text-[0.72rem] ink-2">
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: 'var(--up)' }} />{aName}</span>
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: 'var(--down)' }} />{bName}</span>
      </div>
      {w > 0 && (
        <svg width={w} height={h} role="img" aria-label={`${aName} versus ${bName}`} className="block overflow-visible">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={x(t)} x2={x(t)} y1={pad.t - 10} y2={h - pad.b} stroke={t === 0 ? 'var(--ink-3)' : 'var(--rule)'} />
              <text x={x(t)} y={h - 6} textAnchor="middle" className="fill-[var(--ink-3)] font-mono text-[10px]">
                {fmt(t)}
              </text>
            </g>
          ))}
          {rows.map((r, i) => {
            const cy = pad.t + i * rowH + rowH / 2 - 6
            return (
              <g key={r.label}>
                <text x={0} y={cy} dy="0.32em" className="fill-[var(--ink)] font-mono text-[11px]">
                  {r.label}
                </text>
                {r.a != null && r.b != null && <line x1={x(r.a)} x2={x(r.b)} y1={cy} y2={cy} stroke="var(--ink-3)" strokeWidth={2} />}
                {r.a != null && <circle cx={x(r.a)} cy={cy} r={6} fill="var(--up)" stroke="var(--sheet)" strokeWidth={2} />}
                {r.b != null && <circle cx={x(r.b)} cy={cy} r={6} fill="var(--down)" stroke="var(--sheet)" strokeWidth={2} />}
                {i === 0 && r.a != null && r.b != null && (
                  <>
                    <text x={x(r.a)} y={cy - 12} textAnchor="middle" className="fill-[var(--ink-2)] font-mono text-[10px]">scripted</text>
                    <text x={x(r.b)} y={cy - 12} textAnchor="middle" className="fill-[var(--ink-2)] font-mono text-[10px]">live</text>
                  </>
                )}
                <rect
                  x={pad.l}
                  y={cy - rowH / 2}
                  width={iw}
                  height={rowH}
                  fill="transparent"
                  onMouseMove={() => setTip({ x: x(((r.a ?? 0) + (r.b ?? 0)) / 2), y: cy - 6, content: <>{r.label}: {aName.toLowerCase()} {r.a != null ? fmt(r.a) : 'n/a'} · {bName.toLowerCase()} {r.b != null ? fmt(r.b) : 'n/a'}</> })}
                />
              </g>
            )
          })}
        </svg>
      )}
      <Tip tip={tip} width={w} />
    </div>
  )
}

/* ------------------------------------------------------------------ zone scale (Altman, Beneish) */

export function ZoneScale({ value, min, max, zones, marks, label }: {
  value: number
  min: number
  max: number
  zones: { from: number; to: number; name: string; tone: 'bad' | 'mid' | 'good' }[]
  marks?: { v: number; label: string }[]
  label: string
}) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const h = 64
  const pad = 10
  const clamp = (v: number) => Math.min(max, Math.max(min, v))
  const x = (v: number) => pad + ((clamp(v) - min) / (max - min)) * (w - pad * 2)
  const fill = { bad: 'var(--down)', mid: 'var(--ink-3)', good: 'var(--up)' }
  return (
    <div ref={ref} className="w-full">
      {w > 0 && (
        <svg width={w} height={h} role="img" aria-label={label} className="block overflow-visible">
          {zones.map((z) => (
            <g key={z.name}>
              <rect x={x(z.from) + 1} y={26} width={Math.max(0, x(z.to) - x(z.from) - 2)} height={8} rx={2} fill={fill[z.tone]} opacity={0.28} />
              <text x={(x(z.from) + x(z.to)) / 2} y={50} textAnchor="middle" className="fill-[var(--ink-3)] font-mono text-[10px]">
                {z.name}
              </text>
            </g>
          ))}
          {marks?.map((m) => (
            <g key={m.label}>
              <line x1={x(m.v)} x2={x(m.v)} y1={20} y2={40} stroke="var(--ink-2)" strokeWidth={1.5} strokeDasharray="3 2" />
              <text x={x(m.v)} y={62} textAnchor="middle" className="fill-[var(--ink-2)] font-mono text-[9.5px]">
                {m.label}
              </text>
            </g>
          ))}
          <path d={`M${x(value)},24 l-6,-10 h12 z`} fill="var(--ink)" />
          <text x={x(value)} y={9} textAnchor="middle" className="fill-[var(--ink)] font-mono text-[11px] font-semibold">
            {value.toFixed(2).replace('-', '−')}
            {value > max || value < min ? ' (off scale)' : ''}
          </text>
        </svg>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ inline bar for tables */

export function InlineBar({ v, max, fmt }: { v: number | null; max: number; fmt: (v: number) => string }) {
  if (v == null) return <span className="ink-3">—</span>
  const wpct = Math.min(100, (Math.abs(v) / (max || 1)) * 100)
  return (
    <span className="inline-flex w-full items-center gap-2">
      <span className="relative h-2 flex-1 rounded-sm" style={{ background: 'var(--rule)' }}>
        <span className="absolute inset-y-0 left-0 rounded-sm" style={{ width: `${wpct}%`, background: v < 0 ? 'var(--down)' : 'var(--ink-2)' }} />
      </span>
      <span className="w-14 text-right tabular-nums">{fmt(v)}</span>
    </span>
  )
}
