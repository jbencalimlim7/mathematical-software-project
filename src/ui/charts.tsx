import { type ReactNode, useEffect, useRef, useState } from 'react'
import { step } from '../graph/sample'
import type { Bin, Described } from '../engine/describe'
import { type Dist, type Area, window as rangeOf } from '../engine/distributions'
import { save } from './download'
import { IconBtn } from './bits'

/** Statistical charts, drawn as SVG. One axis each, one colour per meaning, and a tooltip for every mark. */
export const fmt = (v: number, d = 5) => { if (!Number.isFinite(v)) return v === Infinity ? '∞' : v === -Infinity ? '−∞' : '–'; const r = Number(v.toPrecision(d)); return (r !== 0 && (Math.abs(r) < 1e-4 || Math.abs(r) >= 1e9) ? r.toExponential().replace('e+', 'e') : String(Object.is(r, -0) ? 0 : r)).replace(/-/g, '−') }
export interface G { X: (v: number) => number; Y: (v: number) => number; ux: (p: number) => number; w: number; h: number; x0: number; y0: number }
interface Tip { px: number; py?: number; /** No ring around the place. */ plain?: boolean; lines: string[] }
interface Props { title: string; x: [number, number]; y: [number, number]; xLabel?: string; yLabel?: string; height?: number; yTicks?: { v: number; t: string }[]; xTicks?: { v: number; t: string }[] | ((width: number) => { v: number; t: string }[]); /** Leaves out marks of the bottom axis that would touch. */ thin?: boolean; /** Lines from the bottom to the top. */ upright?: boolean; /** No axes at all. */ bare?: boolean; /** Lines across the chart at the given marks too. */ lines?: boolean; whole?: boolean; legend?: [string, string, ('line' | 'box' | 'dot')?][]; tip?: (g: G, px: number, py: number) => Tip | null; children: (g: G) => ReactNode }

export function Chart({ title, x, y, xLabel, yLabel, height = 250, yTicks, xTicks, thin, upright, bare, lines, whole, legend, tip, children }: Props) {
  const box = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null), [w, setW] = useState(0), [at, setAt] = useState<[number, number] | null>(null)
  useEffect(() => { const o = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width))); o.observe(box.current!); return () => o.disconnect() }, [])
  const st = Math.max(step(y[0], y[1], Math.max(2, Math.round(height / 55))), whole ? 1 : 0), ticks = yTicks ?? Array.from({ length: Math.max(0, Math.floor(y[1] / st + 1e-9) - Math.ceil(y[0] / st - 1e-9) + 1) }, (_, i) => { const v = (Math.ceil(y[0] / st - 1e-9) + i) * st; return { v, t: fmt(Math.abs(v) < st * 1e-6 ? 0 : v) } })
  const left = bare ? 14 : Math.min(w * 0.36, 14 + Math.max(...ticks.map(t => t.t.length), 1) * 7.4), top = 12, bottom = height - (xLabel ? 44 : bare ? 12 : 26), right = w - 14
  const g: G = { X: v => left + ((v - x[0]) / (x[1] - x[0])) * (right - left), Y: v => bottom - ((v - y[0]) / (y[1] - y[0])) * (bottom - top), ux: p => x[0] + ((p - left) / (right - left)) * (x[1] - x[0]), w: right - left, h: bottom - top, x0: left, y0: bottom }
  const sx = step(x[0], x[1], Math.max(2, Math.floor((right - left) / 80))), xs = Array.from({ length: Math.max(0, Math.floor(x[1] / sx + 1e-9) - Math.ceil(x[0] / sx - 1e-9) + 1) }, (_, i) => { const v = (Math.ceil(x[0] / sx - 1e-9) + i) * sx; return Math.abs(v) < sx * 1e-6 ? 0 : v })
  const all = typeof xTicks === 'function' ? xTicks(right - left) : xTicks ?? xs.map(v => ({ v, t: fmt(v) })), size = Math.max(0, ...all.map(q => q.t.length)) * 6.5 + 7, every = thin && all.length > 1 ? Math.max(1, Math.ceil(size / ((right - left) / all.length))) : 1, below = every > 1 ? all.filter((_, i) => i % every === 0) : all
  const t = at && tip && w ? tip(g, ...at) : null
  return <figure className="chart" aria-label={title}>
    <figcaption className="row"><b className="grow">{title}</b><IconBtn small n="download" label={`Save "${title}" as a picture`} onClick={() => savePicture(svg.current!, title)} /></figcaption>
    {!!legend?.length && <ul className="keys">{legend.map(([c, name, kind]) => <li key={name}><i className={kind ?? 'box'} style={{ '--c': c } as React.CSSProperties} />{name}</li>)}</ul>}
    <div ref={box} style={{ position: 'relative' }}>
      {w > 60 && <svg ref={svg} width={w} height={height} viewBox={`0 0 ${w} ${height}`} role="img" aria-label={title} onPointerMove={e => { const r = e.currentTarget.getBoundingClientRect(); setAt([e.clientX - r.left, e.clientY - r.top]) }} onPointerLeave={() => setAt(null)}>
        {!bare && ticks.map(q => <g key={q.v}>{(!yTicks || lines) && <line x1={left} x2={right} y1={g.Y(q.v)} y2={g.Y(q.v)} stroke="var(--line)" />}<text x={left - 7} y={g.Y(q.v) + 4} textAnchor="end">{q.t}</text></g>)}
        {!bare && below.map(({ v, t }) => <g key={v}>{upright && <line x1={g.X(v)} x2={g.X(v)} y1={top} y2={bottom} stroke="var(--line)" />}<line x1={g.X(v)} x2={g.X(v)} y1={bottom} y2={bottom + 4} stroke="var(--line2)" /><text x={g.X(v)} y={bottom + 17} textAnchor="middle">{t}</text></g>)}
        {!bare && <line x1={left} x2={right} y1={bottom} y2={bottom} stroke="var(--line2)" />}
        {children(g)}
        {xLabel && <text x={(left + right) / 2} y={height - 6} textAnchor="middle">{xLabel}</text>}
        {t && t.py === undefined && <line x1={t.px} x2={t.px} y1={top} y2={bottom} stroke="var(--text2)" strokeDasharray="3 4" />}
        {t?.py !== undefined && !t.plain && <circle cx={t.px} cy={t.py} r={6} fill="none" stroke="var(--text)" strokeWidth={2} />}
      </svg>}
      {t && <div className="tip" style={{ left: Math.max(0, Math.min(w - 170, t.px + 12)), top: Math.max(0, (t.py ?? at![1]) - 14 - t.lines.length * 18) }}>{t.lines.map((l, i) => <div key={i} className={i ? 'dim' : ''}>{l}</div>)}</div>}
    </div>
    {yLabel && <p className="small dim">{yLabel}</p>}
  </figure>
}
/** Saves the chart as it looks now. Colour names become real colours, because the file has no style sheet. */
export function savePicture(svg: SVGSVGElement, title: string) {
  const css = getComputedStyle(document.documentElement), v = (n: string) => css.getPropertyValue(n).trim(), w = svg.clientWidth, h = svg.clientHeight, esc = title.replace(/[&<>]/g, '')
  const body = svg.outerHTML.replace(/^<svg[^>]*>/, `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h + 30}" viewBox="0 -30 ${w} ${h + 30}"><style>text{font:12.5px sans-serif;fill:${v('--text2')}}</style><rect y="-30" width="${w}" height="${h + 30}" fill="${v('--surface')}"/><text x="12" y="-10" style="font-weight:600;fill:${v('--text')}">${esc}</text>`).replace(/var\((--[\w-]+)\)/g, (_, n) => v(n)).replace(/color-mix\([^)]*\)/g, v('--c1'))
  const img = new Image(), url = URL.createObjectURL(new Blob([body], { type: 'image/svg+xml' }))
  img.onload = () => { const c = document.createElement('canvas'); c.width = w * 2; c.height = (h + 30) * 2; c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); c.toBlob(b => b && save(b, `${esc.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'chart'}.png`)) }
  img.src = url
}
const pad = (a: number, b: number, k = 0.06): [number, number] => { const m = (b - a || Math.abs(a) || 1) * k; return [a - m, b + m] }
const path = (f: (x: number) => number, g: G, a: number, b: number, lo: number, hi: number, n = 240) => { let s = '', on = false; for (let i = 0; i <= n; i++) { const x = a + ((b - a) * i) / n, y = f(x); if (!Number.isFinite(y)) { on = false; continue } s += `${on ? 'L' : 'M'}${g.X(x).toFixed(1)},${g.Y(Math.max(lo, Math.min(hi, y))).toFixed(1)}`; on = true } return s }

export function Histogram({ bins, name, curve }: { bins: Bin[]; name: string; curve?: (x: number) => number }) {
  const n = bins.reduce((s, b) => s + b.n, 0), a = bins[0].a, b = bins[bins.length - 1].b, top = Math.max(...bins.map(q => q.n), ...(curve ? bins.map(q => curve((q.a + q.b) / 2)) : [])) * 1.08 || 1
  return <Chart title={`Histogram of ${name}`} x={[a, b]} y={[0, top]} xLabel={name} whole legend={curve ? [['var(--c1)', 'Data'], ['var(--c2)', 'Bell curve with the same mean and spread', 'line']] : undefined} yLabel="The height is the number of values in each bar."
    tip={(g, px) => { const v = g.ux(px), q = bins.find((r, i) => v >= r.a && (v < r.b || i === bins.length - 1)); return q && v <= b ? { px: g.X((q.a + q.b) / 2), lines: [`${fmt(q.n)} ${q.n === 1 ? 'value' : 'values'} (${fmt((100 * q.n) / n, 3)}%)`, `from ${fmt(q.a)} to ${fmt(q.b)}`] } : null }}>
    {g => <>{bins.map(q => { const x = g.X(q.a) + 1, w = Math.max(1, g.X(q.b) - g.X(q.a) - 2), y = g.Y(q.n), h = g.y0 - y, r = Math.min(4, h, w / 2); return q.n ? <path key={q.a} d={`M${x},${g.y0}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${g.y0}Z`} fill="var(--c1)" /> : null })}{curve && <path d={path(curve, g, a, b, 0, top)} fill="none" stroke="var(--c2)" strokeWidth={2} />}</>}
  </Chart>
}
export function BoxPlot({ groups }: { groups: { name: string; d: Described }[] }) {
  const lo = Math.min(...groups.map(q => q.d.min)), hi = Math.max(...groups.map(q => q.d.max)), n = groups.length
  return <Chart title={n > 1 ? 'Box plots' : `Box plot of ${groups[0].name}`} x={pad(lo, hi, 0.04)} y={[0, n]} height={56 + n * 52} yTicks={groups.map((q, i) => ({ v: n - i - 0.5, t: q.name.length > 14 ? `${q.name.slice(0, 13)}…` : q.name }))} yLabel="The box holds the middle half of the values, and the line in it is the median. Dots are possible outliers."
    tip={(g, px, py) => { const i = Math.floor((py - 12) / (g.h / n)), q = groups[i]; if (!q) return null; const o = q.d.outliers.find(v => Math.abs(g.X(v) - px) < 8); return { px: Math.max(g.x0, Math.min(g.x0 + g.w, px)), lines: o !== undefined ? [`${q.name}: outlier ${fmt(o)}`] : [q.name, `median ${fmt(q.d.median)}`, `middle half ${fmt(q.d.q1)} to ${fmt(q.d.q3)}`, `all values ${fmt(q.d.min)} to ${fmt(q.d.max)}`, `mean ${fmt(q.d.mean)}`] } }}>
    {g => groups.map(({ name, d }, i) => { const y = g.Y(n - i - 0.5), h = 12; return <g key={name}><path d={`M${g.X(d.whiskers[0])},${y}H${g.X(d.q1)}M${g.X(d.q3)},${y}H${g.X(d.whiskers[1])}M${g.X(d.whiskers[0])},${y - 6}v12M${g.X(d.whiskers[1])},${y - 6}v12`} stroke="var(--c1)" strokeWidth={2} fill="none" /><rect x={g.X(d.q1)} y={y - h} width={Math.max(2, g.X(d.q3) - g.X(d.q1))} height={2 * h} rx={3} fill="var(--c1)" fillOpacity={0.28} stroke="var(--c1)" strokeWidth={2} /><line x1={g.X(d.median)} x2={g.X(d.median)} y1={y - h} y2={y + h} stroke="var(--text)" strokeWidth={2.5} />{d.outliers.map((v, k) => <circle key={k} cx={g.X(v)} cy={y} r={4.5} fill="var(--c1)" stroke="var(--surface)" strokeWidth={2} />)}</g> })}
  </Chart>
}
export function Scatter({ title, points, xLabel, yLabel, curve, zero, names, note, height, other, bands, faint, single = true }: { /** A second curve to compare with. */ other?: { f: (x: number) => number; name: string }; /** Ranges around the curve: for the average, and for one new value. */ bands?: (x: number) => { mean: [number, number]; single: [number, number] }; /** Whether the range of one new value is known. */ single?: boolean; /** How much each point counted, from 0 to 1. */ faint?: number[]; title: string; points: [number, number][]; xLabel: string; yLabel: string; curve?: (x: number) => number; zero?: boolean; names?: [string, string]; note?: string; height?: number }) {
  const X = points.map(p => p[0]), Y = points.map(p => p[1]), x = pad(Math.min(...X), Math.max(...X)), ys = [...Y, ...(zero ? [0] : []), ...(curve ? X.map(curve).filter(Number.isFinite) : [])], y = pad(Math.min(...ys), Math.max(...ys), 0.08), r = points.length > 400 ? 2.5 : 4.5
  const band = (g: G, k: 'mean' | 'single') => { const q = Array.from({ length: 121 }, (_, i) => x[0] + ((x[1] - x[0]) * i) / 120).map(t => ({ t, r: bands!(t)[k] })).filter(e => e.r.every(Number.isFinite)), at = (t: number, v: number) => `${g.X(t).toFixed(1)},${g.Y(Math.max(y[0], Math.min(y[1], v))).toFixed(1)}`; return q.length ? `M${q.map(e => at(e.t, e.r[1])).join('L')}L${[...q].reverse().map(e => at(e.t, e.r[0])).join('L')}Z` : '' }
  return <Chart title={title} x={x} y={y} xLabel={xLabel} height={height ?? 280} yLabel={note} legend={curve && names ? [['var(--c1)', names[0], 'dot'], ['var(--c2)', names[1], 'line'], ...(bands ? [['color-mix(in srgb, var(--c2) 42%, transparent)', 'Range of the average', 'box'], ...(single ? [['color-mix(in srgb, var(--c2) 16%, transparent)', 'Range of new values', 'box']] : [])] as [string, string, 'box'][] : []), ...(other ? [['var(--text)', other.name, 'line'] as [string, string, 'line']] : [])] : undefined}
    tip={(g, px, py) => { let b = 26, k = -1; points.forEach((p, i) => { const d = Math.hypot(g.X(p[0]) - px, g.Y(p[1]) - py); if (d < b) { b = d; k = i } }); return k < 0 ? null : { px: g.X(points[k][0]), py: g.Y(points[k][1]), lines: [`${yLabel}: ${fmt(points[k][1])}`, `${xLabel}: ${fmt(points[k][0])}`, ...(curve && names ? [`${names[1]}: ${fmt(curve(points[k][0]))}`] : [])] } }}>
    {g => <>{zero && <line x1={g.x0} x2={g.x0 + g.w} y1={g.Y(0)} y2={g.Y(0)} stroke="var(--text2)" strokeWidth={1.5} />}{bands && <>{single && <path d={band(g, 'single')} fill="var(--c2)" fillOpacity={0.13} />}<path d={band(g, 'mean')} fill="var(--c2)" fillOpacity={0.28} /></>}{other && <path d={path(other.f, g, x[0], x[1], y[0], y[1])} fill="none" stroke="var(--text)" strokeWidth={2} strokeDasharray="7 5" />}{curve && <path d={path(curve, g, x[0], x[1], y[0], y[1])} fill="none" stroke="var(--c2)" strokeWidth={2} />}{points.map((p, i) => <circle key={i} cx={g.X(p[0])} cy={g.Y(p[1])} r={r} fill="var(--c1)" fillOpacity={faint ? 0.15 + 0.85 * faint[i] : 1} stroke={faint && faint[i] < 0.5 ? 'var(--c1)' : 'var(--surface)'} strokeWidth={r > 3 ? 1.5 : 0} />)}<text x={g.x0 + 4} y={22} style={{ fontWeight: 500 }}>{yLabel}</text></>}
  </Chart>
}
/** A distribution with an area shaded. `shade` lists the shaded parts. */
export function DistChart({ d, par, shade, title, height, include, mark, note }: { d: Dist; par: number[]; shade: [number, number][]; title: string; height?: number; include?: number; mark?: number; note?: string }) {
  let [a, b] = rangeOf(d, par)
  if (include !== undefined && Number.isFinite(include)) { const w = b - a; if (include > b && include < b + 3 * w) b = include + w * 0.06; if (include < a && include > a - 3 * w) a = d.support(par)[0] === 0 ? 0 : include - w * 0.06 }
  const inside = (x: number) => shade.some(([p, q]) => x >= p && x <= q), W = b - a, tex = 'var(--c1)'
  if (d.discrete) {
    a = Math.floor(a); b = Math.ceil(b)
    const every = Math.max(1, Math.ceil((b - a) / 400)), k = Array.from({ length: Math.floor((b - a) / every) + 1 }, (_, i) => a + i * every), top = Math.max(...k.map(v => d.pdf(v, par))) * 1.08 || 1
    return <Chart title={title} x={[a - 0.6, b + 0.6]} y={[0, top]} height={height} xLabel={`x, ${d.counts}`} yLabel={note ?? (shade.length ? 'Strong bars are the ones that you asked for.' : undefined)} tip={(g, px) => { const v = a + Math.round((g.ux(px) - a) / every) * every; return v < a || v > b ? null : { px: g.X(v), lines: [`P(X = ${fmt(v)}) = ${fmt(d.pdf(v, par))}`, `P(X ≤ ${fmt(v)}) = ${fmt(d.cdf(v, par))}`] } }}>
      {g => { const w = Math.max(1, Math.min(34, (g.w / (b - a + 1.2)) * every - 2)); return k.map(v => { const y = g.Y(d.pdf(v, par)), h = g.y0 - y, r = Math.min(4, h, w / 2), x = g.X(v) - w / 2; return h > 0.05 ? <path key={v} d={`M${x},${g.y0}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${g.y0}Z`} fill={tex} fillOpacity={!shade.length || inside(v) ? 1 : 0.28} /> : null }) }}
    </Chart>
  }
  if (d.id === 'uniform') { a -= W * 0.1; b += W * 0.1 }
  const f = (x: number) => d.pdf(x, par), peak = Math.max(...Array.from({ length: 400 }, (_, i) => f(a + ((b - a) * (i + 0.5)) / 400)).filter(Number.isFinite)), top = Math.min(peak, Number.isFinite(f(a)) ? Infinity : 6 * f(a + (b - a) * 0.12)) * 1.08
  return <Chart title={title} x={[a, b]} y={[0, top]} height={height} yLabel={mark !== undefined && (mark < a || mark > b) ? `${note} Your result lies far beyond the edge of the picture.` : note} xLabel={mark === undefined ? `x, ${d.counts}` : d.counts} tip={(g, px) => { const v = g.ux(px); return v < a || v > b ? null : { px, lines: [`x = ${fmt(v, 4)}`, `P(X ≤ x) = ${fmt(d.cdf(v, par))}`, `P(X ≥ x) = ${fmt(d.sf(v, par))}`] } }}>
    {g => <>{shade.map(([p, q], i) => { const u = Math.max(a, p), v = Math.min(b, q); return v > u ? <path key={i} d={`M${g.X(u)},${g.y0}${path(f, g, u, v, 0, top).replace('M', 'L')}L${g.X(v)},${g.y0}Z`} fill={tex} fillOpacity={0.45} /> : null })}<path d={path(f, g, a, b, 0, top, 400)} fill="none" stroke={tex} strokeWidth={2} />{shade.flatMap(s => s).filter(v => v > a && v < b).map((v, i) => <line key={i} x1={g.X(v)} x2={g.X(v)} y1={g.y0} y2={g.Y(Math.min(top, f(v)))} stroke="var(--text)" strokeWidth={1.5} />)}{mark !== undefined && <line x1={g.X(Math.max(a, Math.min(b, mark)))} x2={g.X(Math.max(a, Math.min(b, mark)))} y1={g.y0} y2={12} stroke="var(--c2)" strokeWidth={3} />}</>}
  </Chart>
}
export const shadeOf = (ask: Area, a: number, b: number): [number, number][] => (ask === 'left' ? [[-Infinity, b]] : ask === 'right' ? [[a, Infinity]] : [[a, b]])
