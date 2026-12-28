import type { Plot, Series } from '../engine/numerical/types'
import { Chart, fmt, type G } from './charts'

const COLOR: Record<Series['look'], string> = { main: 'var(--c1)', other: 'var(--c2)', true: 'var(--text2)', third: 'var(--p2)' }, colorOf = (s: Series) => (s.hue === undefined ? COLOR[s.look] : `var(--s${(s.hue % 8) + 1})`), SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹'
const power = (k: number) => (k >= -2 && k <= 4 ? fmt(10 ** k) : `10${k < 0 ? '⁻' : ''}${[...String(Math.abs(k))].map(c => SUP[+c]).join('')}`)
/** Marks for a logarithmic axis, in powers of ten. Where few powers fit, 2 and 5 are marked as well. */
export function decades(a: number, b: number, most: number) {
  const lo = Math.ceil(a - 1e-9), hi = Math.floor(b + 1e-9), every = Math.max(1, Math.ceil((hi - lo + 1) / most)), out: { v: number; t: string }[] = []
  for (let k = Math.ceil(lo / every) * every; k <= hi; k += every) out.push({ v: k, t: power(k) })
  if (hi - lo < 2) for (let k = Math.floor(a); k <= hi; k++) for (const m of [2, 5]) { const v = k + Math.log10(m); if (v >= a && v <= b) out.push({ v, t: fmt(m * 10 ** k) }) }
  return out.sort((p, q) => p.v - q.v)
}
/** Marks at whole numbers, for a short count of steps. */
const steps = (a: number, b: number) => Array.from({ length: Math.floor(b) - Math.ceil(a) + 1 }, (_, i) => Math.ceil(a) + i).filter(v => b - a < 7 || v % 2 === 0).map(v => ({ v, t: String(v) }))
export const between = (v: number[], k = 0.05): [number, number] => { const a = Math.min(...v), b = Math.max(...v), m = (b - a || Math.abs(a) || 1) * k; return [a - m, b + m] }
/** The heights to show. A pole would flatten everything else, so extreme values of long curves are cut off. */
function heights(p: Plot): [number, number] {
  const all = [...p.series.flatMap(s => s.points.map(q => q[1])), ...(p.bands ?? []).flatMap(b => b.points.flatMap(q => [q[1], q[2]]))].filter(Number.isFinite)
  if (p.series.some(s => s.stem)) all.push(0)
  if (p.full) return between([Math.min(...all, ...(p.area ? [0] : [])), Math.max(...all, ...(p.area ? [0] : []))], 0.07)
  const sorted = [...all].sort((a, b) => a - b), at = (t: number) => sorted[Math.min(sorted.length - 1, Math.floor(t * sorted.length))], lo = at(0.04), hi = at(0.96), reach = (hi - lo || Math.abs(hi) || 1) * 4
  return between([Math.max(sorted[0], lo - reach), Math.min(sorted[sorted.length - 1], hi + reach), ...(p.area ? [0] : [])], 0.07)
}
export function PlotChart({ p }: { p: Plot }) {
  const X = (v: number) => (p.logX ? Math.log10(v) : v), Y = (v: number) => (p.logY ? Math.log10(v) : v), series = p.series.filter(s => s.points.length).map(s => ({ ...s, at: s.points.map(([x, y]) => [X(x), Y(y)] as [number, number]) }))
  if (!series.length) return null
  const x = between(series.flatMap(s => s.at.map(q => q[0])).filter(Number.isFinite), 0.02), y = p.logY ? between(series.flatMap(s => s.at.map(q => q[1])).filter(Number.isFinite), 0.06) : heights(p), clip = (v: number) => Math.max(y[0], Math.min(y[1], v))
  const path = (q: [number, number][], g: G) => { let s = '', on = false, off = 0; for (const [u, v] of q) { const side = v > y[1] ? 1 : v < y[0] ? -1 : 0; if (!Number.isFinite(v) || !Number.isFinite(u) || (side && off === -side)) { on = false; off = side; if (!Number.isFinite(v)) continue } s += `${on ? 'L' : 'M'}${g.X(u).toFixed(1)},${g.Y(clip(v)).toFixed(1)}`; on = true; off = side } return s }
  return <Chart title={p.title} x={x} y={y} xLabel={p.xLabel} height={270} whole={p.whole && p.series.every(s => s.points.every(q => !Number.isFinite(q[1]) || Number.isInteger(q[1])))} lines yTicks={p.logY ? decades(...y, 7) : undefined} xTicks={p.logX ? decades(...x, 6) : p.whole && x[1] - x[0] < 13 ? steps(...x) : undefined} yLabel={[p.yLabel && `Up: ${/^[A-Z][a-z]/.test(p.yLabel) && p.yLabel !== 'Hz' ? p.yLabel[0].toLowerCase() : p.yLabel[0]}${p.yLabel.slice(1)}${p.logY ? ', on a logarithmic scale' : ''}.`, p.note].filter(Boolean).join(' ')}
    legend={[...p.series.filter(s => s.points.length).map(s => [colorOf(s), s.name, s.line === false ? 'dot' : 'line'] as [string, string, 'dot' | 'line']), ...(p.bands ?? []).map((b, i, l) => [`color-mix(in srgb, var(--s${((b.hue ?? 0) % 8) + 1}) ${i === l.length - 1 && l.length > 1 ? 48 : 24}%, transparent)`, b.name, 'box'] as [string, string, 'box'])]}
    tip={(g, px, py) => { let b = 30, hit: { s: Series; q: [number, number]; v: [number, number] } | null = null; for (const s of series) s.at.forEach((q, i) => { const d = Math.hypot(g.X(q[0]) - px, g.Y(clip(q[1])) - py); if (d < b) { b = d; hit = { s, q, v: s.points[i] } } }); const h = hit as { s: Series; q: [number, number]; v: [number, number] } | null; if (!h && p.bands?.length) { const u = g.ux(px), near = p.bands.map(b => b.points.reduce((a, q) => (Math.abs(X(q[0]) - u) < Math.abs(X(a[0]) - u) ? q : a))); return u >= x[0] && u <= x[1] ? { px: g.X(X(near[0][0])), lines: [`${p.xLabel}: ${fmt(near[0][0], 6)}`, ...p.bands.map((b, i) => `${b.name}: ${fmt(near[i][1], 4)} to ${fmt(near[i][2], 4)}`)] } : null } return h && { px: g.X(h.q[0]), py: g.Y(clip(h.q[1])), lines: [h.s.name, `${p.xLabel}: ${fmt(h.v[0], 6)}`, fmt(h.v[1], p.logY ? 3 : 7)] } }}>
    {g => <>{p.bands?.map(b => { const q = b.points.filter(v => v.every(Number.isFinite)); return q.length > 1 && <path key={b.name} d={`M${q.map(v => `${g.X(X(v[0])).toFixed(1)},${g.Y(clip(Y(v[2]))).toFixed(1)}`).join('L')}L${[...q].reverse().map(v => `${g.X(X(v[0])).toFixed(1)},${g.Y(clip(Y(v[1]))).toFixed(1)}`).join('L')}Z`} fill={`var(--s${((b.hue ?? 0) % 8) + 1})`} fillOpacity={0.24} /> })}{p.area && series[0] && <path d={`M${g.X(series[0].at[0][0])},${g.Y(clip(0))}${path(series[0].at, g).replace(/M/g, 'L')}L${g.X(series[0].at[series[0].at.length - 1][0])},${g.Y(clip(0))}Z`} fill={colorOf(series[0])} fillOpacity={0.18} />}
      {!p.logY && y[0] < 0 && y[1] > 0 && <line x1={g.x0} x2={g.x0 + g.w} y1={g.Y(0)} y2={g.Y(0)} stroke="var(--text2)" strokeWidth={1} />}
      {series.map((s, i) => <g key={i}>{s.stem && <path d={s.at.filter(q => Number.isFinite(q[1])).map(q => `M${g.X(q[0]).toFixed(1)},${g.Y(clip(0)).toFixed(1)}L${g.X(q[0]).toFixed(1)},${g.Y(clip(q[1])).toFixed(1)}`).join('')} fill="none" stroke={colorOf(s)} strokeWidth={2} />}{s.twos && <path d={s.at.map((q, k) => `${k % 2 ? 'L' : 'M'}${g.X(q[0]).toFixed(1)},${g.Y(clip(q[1])).toFixed(1)}`).join('')} fill="none" stroke={colorOf(s)} strokeWidth={2} strokeLinecap="round" />}{s.line !== false && !s.stem && !s.twos && <path d={path(s.at, g)} fill="none" stroke={colorOf(s)} strokeWidth={2} strokeLinejoin="round" strokeDasharray={s.look === 'true' ? '5 5' : undefined} />}{s.dots && s.at.filter(q => Number.isFinite(q[0]) && q[1] >= y[0] && q[1] <= y[1]).map((q, k) => <circle key={k} cx={g.X(q[0])} cy={g.Y(q[1])} r={s.line === false ? 4.5 : 3.2} fill={colorOf(s)} stroke="var(--surface)" strokeWidth={1.2} />)}</g>)}</>}
  </Chart>
}
