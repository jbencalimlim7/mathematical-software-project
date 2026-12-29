import { useEffect, useMemo, useRef, useState } from 'react'
import type { Bars, Sheet } from '../engine/numerical/types'
import { useStore } from '../state/store'
import { IconBtn } from './bits'
import { Chart, fmt } from './charts'
import { savePicture } from './pictures'

type P = [number, number]
const BANDS = 15
/** The width of an element, which follows the window. */
function useWidth() {
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(0)
  useEffect(() => { const o = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width))); o.observe(box.current!); return () => o.disconnect() }, [])
  return [box, w] as const
}
/** Round numbers from a to b. */
function marks(a: number, b: number, n: number): number[] { const raw = (b - a) / Math.max(1, n), p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 5, 10].map(q => q * p).find(q => q >= raw * 0.999)!; return Array.from({ length: Math.max(0, Math.floor(b / s + 1e-9) - Math.ceil(a / s - 1e-9) + 1) }, (_, i) => { const v = (Math.ceil(a / s - 1e-9) + i) * s; return Math.abs(v) < s * 1e-6 ? 0 : v }) }
/** The colors of the bands: from pale to strong, or through the color of the page at zero. */
function colorsOf(signed: boolean): string[] {
  const css = getComputedStyle(document.documentElement), v = (n: string) => css.getPropertyValue(n).trim(), c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!, mix = (to: string, t: number) => { c.clearRect(0, 0, 1, 1); c.fillStyle = `color-mix(in srgb, ${v('--surface')} ${(100 - 100 * t).toFixed(1)}%, ${v(to)})`; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return `rgb(${d[0]},${d[1]},${d[2]})` }
  return Array.from({ length: BANDS }, (_, i) => { if (!signed) return mix('--c1', 0.07 + (0.9 * i) / (BANDS - 1)); const s = (2 * i) / (BANDS - 1) - 1; return mix(s < 0 ? '--c1' : '--c2', Math.abs(s) < 0.02 ? 0.02 : 0.08 + 0.87 * Math.abs(s)) })
}
/** Values on a shape as bands of color, with a slider where there are several pictures. */
export function SheetChart({ s }: { s: Sheet }) {
  const [box, full] = useWidth(), svg = useRef<SVGSVGElement>(null), paint = useRef<HTMLCanvasElement>(null), theme = useStore(q => q.theme), n = s.frames.length, moving = s.slider !== '' && !s.own
  const [at, setAt] = useState(moving ? n - 1 : 0), [play, setPlay] = useState(false), [mesh, setMesh] = useState(false), [tip, setTip] = useState<P | null>(null), k = Math.min(at, n - 1), f = s.frames[k]
  useEffect(() => { setAt(moving ? n - 1 : 0); setPlay(false) }, [s, n, moving])
  useEffect(() => { if (!play) return; const t = setInterval(() => setAt(i => { if (i + 1 >= n - 1) setPlay(false); return Math.min(n - 1, i + 1) }), Math.max(50, 5000 / n)); return () => clearInterval(t) }, [play, n])
  const size = useMemo(() => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (let i = 0; i < s.xy.length; i += 2) { x0 = Math.min(x0, s.xy[i]); x1 = Math.max(x1, s.xy[i]); y0 = Math.min(y0, s.xy[i + 1]); y1 = Math.max(y1, s.xy[i + 1]) } return { x0, x1, y0, y1 } }, [s])
  const range = useMemo((): P => { let a = Infinity, b = -Infinity; for (const q of s.own ? [f] : s.frames) for (const z of q.z) if (Number.isFinite(z)) { a = Math.min(a, z); b = Math.max(b, z) } if (s.signed) { const m = Math.max(Math.abs(a), Math.abs(b)) || 1; return [-m, m] } if (!(b - a > 1e-9 * Math.max(Math.abs(a), Math.abs(b)))) { const m = Math.abs(a) * 0.05 || 1; return [a - m, b + m] } return [a, b] }, [s, s.own ? f : null])
  // One scale for both directions, so that a circle stays a circle
  const left = 46, right = 16, top = 16, low = 26, W0 = Math.max(60, Math.min(full, 760) - left - right), w = size.x1 - size.x0, h = size.y1 - size.y0, scale = Math.min(W0 / w, 430 / h), pw = w * scale, ph = h * scale, W = Math.round(pw + left + right), H = Math.round(ph + top + low), X = (x: number) => left + (x - size.x0) * scale, Y = (y: number) => top + (size.y1 - y) * scale
  const colors = useMemo(() => colorsOf(!!s.signed), [s, theme])
  useEffect(() => {
    const c = paint.current; if (!c || !full) return; const R = 2; c.width = W * R; c.height = H * R; const g = c.getContext('2d')!, img = g.createImageData(c.width, c.height), px = new Uint32Array(img.data.buffer), ink = colors.map(q => { const [r, gg, b] = q.match(/\d+/g)!.map(Number); return ((255 << 24) | (b << 16) | (gg << 8) | r) >>> 0 }), [a, b] = range, z = f.z
    for (let t = 0; t < s.tri.length; t += 3) {
      const [i, j, l] = [s.tri[t], s.tri[t + 1], s.tri[t + 2]], ax = X(s.xy[2 * i]) * R, ay = Y(s.xy[2 * i + 1]) * R, bx = X(s.xy[2 * j]) * R, by = Y(s.xy[2 * j + 1]) * R, cx = X(s.xy[2 * l]) * R, cy = Y(s.xy[2 * l + 1]) * R, d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (!d) continue
      for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(c.height - 1, Math.ceil(Math.max(ay, by, cy))); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(c.width - 1, Math.ceil(Math.max(ax, bx, cx))); x++) { const p = ((x + 0.5 - ax) * (cy - ay) - (cx - ax) * (y + 0.5 - ay)) / d, q = ((bx - ax) * (y + 0.5 - ay) - (x + 0.5 - ax) * (by - ay)) / d; if (p < -0.02 || q < -0.02 || p + q > 1.02) continue; const v = z[i] + p * (z[j] - z[i]) + q * (z[l] - z[i]); if (Number.isFinite(v)) px[y * c.width + x] = ink[Math.max(0, Math.min(BANDS - 1, Math.floor(((v - a) / (b - a)) * BANDS)))] }
    }
    g.putImageData(img, 0, 0)
  }, [s, f, colors, range, W, H, full])
  const rim = useMemo(() => { let d = ''; for (let i = 0; i < s.rim.length; i += 2) d += `M${X(s.xy[2 * s.rim[i]]).toFixed(1)},${Y(s.xy[2 * s.rim[i] + 1]).toFixed(1)}L${X(s.xy[2 * s.rim[i + 1]]).toFixed(1)},${Y(s.xy[2 * s.rim[i + 1] + 1]).toFixed(1)}`; return d }, [s, W, H])
  // Four small triangles stand for one triangle of the mesh. Its corners come from the first three of them.
  const net = useMemo(() => { if (!mesh) return ''; let d = ''; const q = (i: number) => `${X(s.xy[2 * i]).toFixed(1)},${Y(s.xy[2 * i + 1]).toFixed(1)}`; for (let t = 0; t + 11 < s.tri.length; t += 12) d += `M${q(s.tri[t])}L${q(s.tri[t + 1])}L${q(s.tri[t + 4])}L${q(s.tri[t + 7])}L${q(s.tri[t + 8])}L${q(s.tri[t + 2])}Z`; return d }, [s, mesh, W, H])
  const fast = useMemo(() => { let m = 0; for (const q of s.own ? [f] : s.frames) for (const v of q.arrows ?? []) m = Math.max(m, Math.hypot(v[2], v[3])); return m }, [s, s.own ? f : null])
  const value = useMemo(() => { if (!tip) return null; const x = size.x0 + (tip[0] - left) / scale, y = size.y1 - (tip[1] - top) / scale; for (let t = 0; t < s.tri.length; t += 3) { const [i, j, l] = [s.tri[t], s.tri[t + 1], s.tri[t + 2]], ax = s.xy[2 * i], ay = s.xy[2 * i + 1], bx = s.xy[2 * j] - ax, by = s.xy[2 * j + 1] - ay, cx = s.xy[2 * l] - ax, cy = s.xy[2 * l + 1] - ay, d = bx * cy - cx * by, p = ((x - ax) * cy - cx * (y - ay)) / d, q = (bx * (y - ay) - (x - ax) * by) / d; if (p >= -1e-9 && q >= -1e-9 && p + q <= 1 + 1e-9) return { x, y, v: f.z[i] + p * (f.z[j] - f.z[i]) + q * (f.z[l] - f.z[i]) } } return null }, [tip, f, s, W, H])
  const save = () => { if (svg.current) savePicture(svg.current, f.name ? `${s.title}, ${f.name}` : s.title) }
  return <figure className="chart shape-map" aria-label={s.title}>
    <figcaption className="row"><b className="grow">{s.title}</b><button type="button" className="btn quiet s" aria-pressed={mesh} onClick={() => setMesh(!mesh)}>Triangles</button><IconBtn small n="download" label={`Save "${s.title}" as a picture`} onClick={save} /></figcaption>
    <div ref={box}>{full > 60 && <div className="sheet-pic" style={{ width: W, height: H }}><canvas ref={paint} aria-hidden />
      <svg ref={svg} width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${s.title}. ${s.what} from ${fmt(range[0], 4)} to ${fmt(range[1], 4)}`} onPointerMove={e => { const r = e.currentTarget.getBoundingClientRect(); setTip([e.clientX - r.left, e.clientY - r.top]) }} onPointerLeave={() => setTip(null)}>
        {marks(size.x0, size.x1, Math.min(8, pw / 60)).map(v => <g key={v}><line x1={X(v)} x2={X(v)} y1={top + ph + 3} y2={top + ph + 7} stroke="var(--line2)" /><text x={X(v)} y={H - 5} textAnchor="middle">{fmt(v)}</text></g>)}
        {marks(size.y0, size.y1, Math.min(7, ph / 45)).map(v => <g key={v}><line x1={left - 7} x2={left - 3} y1={Y(v)} y2={Y(v)} stroke="var(--line2)" /><text x={left - 10} y={Y(v) + 4} textAnchor="end">{fmt(v)}</text></g>)}
        {net && <path d={net} fill="none" stroke="var(--text)" strokeOpacity={0.35} strokeWidth={0.6} />}<path d={rim} fill="none" stroke="var(--text)" strokeWidth={1.6} strokeLinecap="round" />
        {fast > 0 && f.arrows?.map((q, i) => { const v = Math.hypot(q[2], q[3]), l = (Math.max(pw, ph) / 18) * 0.95 * Math.sqrt(v / fast); if (l < 3) return null; const ux = q[2] / v, uy = -q[3] / v, x = X(q[0]) - (ux * l) / 2, y = Y(q[1]) - (uy * l) / 2, X2 = x + ux * l, Y2 = y + uy * l, a = Math.min(4, l * 0.4); return <path key={i} d={`M${x.toFixed(1)},${y.toFixed(1)}L${X2.toFixed(1)},${Y2.toFixed(1)}M${(X2 - a * (ux - 0.6 * uy)).toFixed(1)},${(Y2 - a * (uy + 0.6 * ux)).toFixed(1)}L${X2.toFixed(1)},${Y2.toFixed(1)}L${(X2 - a * (ux + 0.6 * uy)).toFixed(1)},${(Y2 - a * (uy - 0.6 * ux)).toFixed(1)}`} fill="none" stroke="var(--text)" strokeWidth={1.1} strokeLinecap="round" /> })}
        {s.tags?.map((q, i) => <text key={i} className="sheet-tag" x={X(q.at[0])} y={Y(q.at[1]) + 4} textAnchor="middle">{q.text}</text>)}
        {s.marks?.map((q, i) => <g key={i}><circle cx={X(q.at[0])} cy={Y(q.at[1])} r={4} fill="var(--text)" stroke="var(--surface)" strokeWidth={1.5} /><text className="sheet-mark" x={X(q.at[0]) + (X(q.at[0]) > W - 40 ? -8 : 8)} y={Y(q.at[1]) - 6} textAnchor={X(q.at[0]) > W - 40 ? 'end' : 'start'}>{q.text}</text></g>)}
      </svg>
      {value && tip && <div className="tip" style={{ left: Math.max(0, Math.min(W - 150, tip[0] + 12)), top: Math.max(0, tip[1] - 62) }}><div>{fmt(value.v, 6)}</div><div className="dim">at ({fmt(value.x, 4)}, {fmt(value.y, 4)})</div></div>}
    </div>}</div>
    <div className="sheet-scale"><span className="num">{fmt(range[0], 4)}</span><i aria-hidden>{colors.map((c, i) => <b key={i} style={{ background: c }} />)}</i><span className="num">{fmt(range[1], 4)}</span><span className="dim">{s.what}</span></div>
    {n > 1 && <div className="row">{moving && <IconBtn small n={play ? 'stop' : 'play'} label={play ? 'Stop' : 'Play from the start'} onClick={() => { if (!play) setAt(0); setPlay(!play) }} />}<input className="grow" type="range" min={0} max={n - 1} value={k} aria-label={s.slider || 'Picture'} aria-valuetext={f.name} onChange={e => { setPlay(false); setAt(+e.target.value) }} /><span className="num small sheet-name">{f.name}</span></div>}
    {s.note && <p className="small dim">{s.note}</p>}
  </figure>
}
/** Bars on their side, such as a tornado chart. */
export function BarsChart({ b }: { b: Bars }) {
  const v = b.rows.flatMap(r => [r.from, r.to, r.more ?? r.to]).concat(b.base), a = Math.min(...v), z = Math.max(...v), m = (z - a || 1) * 0.05, size = 34, two = b.rows.every(r => r.more === undefined), H = b.rows.length * size + 58, name = Math.max(...b.rows.map(r => r.name.length))
  return <Chart title={b.title} x={[a === b.base ? a : a - m, z + m]} y={[-0.5, b.rows.length - 0.5]} height={H} xLabel={b.what} upright yTicks={b.rows.map((r, i) => ({ v: b.rows.length - 1 - i, t: name > 14 ? `${r.name.slice(0, 13)}${r.name.length > 14 ? '…' : ''}` : r.name }))} yLabel={b.note} legend={[['var(--c1)', b.legend[0], 'box'], [two ? 'var(--c2)' : 'color-mix(in srgb, var(--c1) 35%, transparent)', b.legend[1], 'box']]}
    tip={(g, _, py) => { const i = Math.floor((py - (g.y0 - g.h)) / (g.h / b.rows.length)), r = b.rows[i]; return r ? { px: g.X((Math.max(r.from, r.to, r.more ?? r.to))), py: g.Y(b.rows.length - 1 - i), plain: true, lines: [r.name, r.tip, ...(two ? [`${fmt(r.from, 5)} to ${fmt(r.to, 5)}`] : [])] } : null }}>
    {g => { const bar = (from: number, to: number, y: number, h: number, c: string, o = 1) => { const x = Math.min(g.X(from), g.X(to)), w = Math.abs(g.X(to) - g.X(from)), r = Math.min(4, w), right = to >= from; return w < 0.3 ? null : <path d={right ? `M${x},${y - h / 2}h${w - r}q${r},0 ${r},${r}v${h - 2 * r}q0,${r} ${-r},${r}h${r - w}z` : `M${x + w},${y - h / 2}h${r - w}q${-r},0 ${-r},${r}v${h - 2 * r}q0,${r} ${r},${r}h${w - r}z`} fill={c} fillOpacity={o} /> }
      return <>{b.rows.map((r, i) => { const y = g.Y(b.rows.length - 1 - i); return <g key={r.name}>{two ? <>{bar(b.base, r.from, y, 18, 'var(--c1)')}{bar(b.base, r.to, y, 18, 'var(--c2)')}</> : <>{bar(b.base, r.more!, y, 18, 'var(--c1)', 0.35)}{bar(b.base, r.to, y, 18, 'var(--c1)')}</>}</g> })}<line x1={g.X(b.base)} x2={g.X(b.base)} y1={g.y0 - g.h} y2={g.y0} stroke="var(--text)" strokeWidth={1.2} /></> }}
  </Chart>
}
/** A pad to draw a shape by its corners. The corners also stand as text below it. */
export function ShapePad({ value, set }: { value: string; set: (v: string) => void }) {
  const list = useMemo(() => [...value.matchAll(/\(\s*([-−]?[\d.]+(?:e[-+]?\d+)?)\s*,\s*([-−]?[\d.]+(?:e[-+]?\d+)?)\s*\)/gi)].map((m): P => [Number(m[1].replace('−', '-')), Number(m[2].replace('−', '-'))]), [value]), plain = !value.replace(/\(\s*[-−]?[\d.]+(?:e[-+]?\d+)?\s*,\s*[-−]?[\d.]+(?:e[-+]?\d+)?\s*\)/gi, '').replace(/[,\s]/g, '') && list.every(p => p.every(Number.isFinite))
  const [drag, setDrag] = useState<{ i: number; p: P } | null>(null), [on, setOn] = useState(-1), svg = useRef<SVGSVGElement>(null), hold = useRef<number[] | null>(null)
  const reach = (): number[] => { const l = list.length ? list : [[0, 0], [2, 2]] as P[], xs = l.map(p => p[0]), ys = l.map(p => p[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, s = Math.max((Math.max(...xs) - Math.min(...xs)) / 1.45, (Math.max(...ys) - Math.min(...ys)) * 1.5 / 1.3, 1e-6); return [cx - s, cy - (s * 2) / 3, 2 * s, (s * 4) / 3] }
  const [x0, y0, w, h] = hold.current ?? reach(), W = 480, H = 320, X = (x: number) => ((x - x0) / w) * W, Y = (y: number) => H - ((y - y0) / h) * H, grid = marks(x0, x0 + w, 9), step = grid.length > 1 ? (grid[1] - grid[0]) / 10 : 0.1, up = marks(y0, y0 + h, 6)
  if (!plain) return <p className="small dim">The drawing pad works with corners that are plain numbers.</p>
  const at = (e: { clientX: number; clientY: number }): P => { const b = svg.current!.getBoundingClientRect(), r = (v: number) => +(Math.round(v / step) * step).toPrecision(8); return [r(x0 + ((e.clientX - b.left) / b.width) * w), r(y0 + h - ((e.clientY - b.top) / b.height) * h)] }, put = (l: P[]) => set(l.map(p => `(${p[0]}, ${p[1]})`).join(', ')), now = drag ? list.map((p, i) => (i === drag.i ? drag.p : p)) : list, name = (i: number) => `Corner ${i + 1} at (${now[i][0]}, ${now[i][1]})`
  const key = (e: React.KeyboardEvent, i: number) => { const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, P>)[e.key]; if (d) { e.preventDefault(); const s = (e.shiftKey ? 10 : 1) * step; put(list.map((p, j) => (j === i ? [+(p[0] + d[0] * s).toPrecision(8), +(p[1] + d[1] * s).toPrecision(8)] : p))) } else if ((e.key === 'Delete' || e.key === 'Backspace') && list.length > 3) { e.preventDefault(); put(list.filter((_, j) => j !== i)); setOn(-1) } }
  const newAt = (i: number, p: P) => { put([...list.slice(0, i + 1), p, ...list.slice(i + 1)]); setOn(i + 1) }
  return <div className="shape-pad"><svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Drawing pad for the shape" onPointerDown={e => { if (list.length < 3 && e.target === e.currentTarget) put([...list, at(e)]) }}>
    <g stroke="var(--line)" strokeWidth={0.8} pointerEvents="none">{grid.map(v => <path key={`x${v}`} d={`M${X(v)} 0V${H}`} />)}{up.map(v => <path key={`y${v}`} d={`M0 ${Y(v)}H${W}`} />)}</g><g fontSize={11} fill="var(--text2)" pointerEvents="none">{grid.filter(v => X(v) > 12 && X(v) < W - 12).map(v => <text key={v} x={X(v)} y={H - 5} textAnchor="middle">{fmt(v)}</text>)}{up.filter(v => Y(v) > 12 && Y(v) < H - 18).map(v => <text key={v} x={5} y={Y(v) + 4}>{fmt(v)}</text>)}</g>
    {now.length > 1 && <path d={`M${now.map(p => `${X(p[0])},${Y(p[1])}`).join('L')}${now.length > 2 ? 'Z' : ''}`} fill="var(--c1)" fillOpacity={0.16} stroke="var(--c1)" strokeWidth={2} strokeLinejoin="round" pointerEvents="none" />}
    {now.length > 2 && now.map((a, i) => { const b = now[(i + 1) % now.length], mx = (X(a[0]) + X(b[0])) / 2, my = (Y(a[1]) + Y(b[1])) / 2, l = Math.hypot(X(b[0]) - X(a[0]), Y(b[1]) - Y(a[1])) || 1, turn = Math.sign(now.reduce((s, p, j) => { const q = now[(j + 1) % now.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0)) || 1, nx = (-(Y(b[1]) - Y(a[1])) / l) * turn, ny = ((X(b[0]) - X(a[0])) / l) * turn; return <g key={i}><line className="pad-side" x1={X(a[0])} y1={Y(a[1])} x2={X(b[0])} y2={Y(b[1])} stroke="transparent" strokeWidth={16} onClick={e => newAt(i, at(e))}><title>Click to add a corner on side {i + 1}</title></line><text x={mx + 13 * nx} y={my + 13 * ny + 4} textAnchor="middle" fontSize={12} fill="var(--text)" pointerEvents="none">{i + 1}</text></g> })}
    {now.map((p, i) => <circle key={i} className="pad-dot" tabIndex={0} role="button" aria-label={name(i)} aria-pressed={on === i} cx={X(p[0])} cy={Y(p[1])} r={on === i ? 8 : 6.5} fill={on === i ? 'var(--c2)' : 'var(--c1)'} stroke="var(--surface)" strokeWidth={2} onFocus={() => setOn(i)} onKeyDown={e => key(e, i)}
      onPointerDown={e => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); hold.current = [x0, y0, w, h]; setOn(i); setDrag({ i, p }) }} onPointerMove={e => { if (drag?.i === i) setDrag({ i, p: at(e) }) }} onPointerUp={() => { hold.current = null; if (drag && (drag.p[0] !== list[i][0] || drag.p[1] !== list[i][1])) put(now); setDrag(null) }} onPointerCancel={() => { hold.current = null; setDrag(null) }} />)}
  </svg><div className="row wrap small dim"><span className="grow">{on >= 0 && now[on] ? `${name(on)}.` : 'Drag a corner, or click a side to add one. The numbers name the sides.'}</span><button type="button" className="btn quiet s" disabled={on < 0 || !now[on] || list.length < 4} onClick={() => { put(list.filter((_, i) => i !== on)); setOn(-1) }}>Remove this corner</button></div></div>
}
