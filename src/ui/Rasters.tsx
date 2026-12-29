import { useEffect, useMemo, useRef, useState } from 'react'
import type { Orbit, Raster } from '../engine/numerical/types'
import { useStore } from '../state/store'
import { IconBtn } from './bits'
import { Chart, fmt } from './charts'
import { savePicture } from './pictures'

type P = [number, number]
const hue = (i: number) => `var(--s${(((i % 8) + 8) % 8) + 1})`
/** The colors of the theme as numbers, with the paper mixed in. */
function paint(names: string[], share: number): number[][] {
  const css = getComputedStyle(document.documentElement), g = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!, v = (n: string) => css.getPropertyValue(n).trim()
  return names.map(n => { g.clearRect(0, 0, 1, 1); g.fillStyle = `color-mix(in srgb, ${v('--surface')} ${100 - 100 * share}%, ${v(n)})`; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data] })
}
/** Groups of cells in their colors, or cells that are stronger where they were visited more often. */
export function RasterChart({ r }: { r: Raster }) {
  const theme = useStore(s => s.theme), [src, setSrc] = useState(''), top = useMemo(() => r.px.reduce((a, b) => Math.max(a, b), 1), [r]), [x0, y0, x1, y1] = r.box, groups = r.kind === 'groups'
  useEffect(() => {
    const c = document.createElement('canvas'); c.width = r.w; c.height = r.h; const g = c.getContext('2d')!, img = g.createImageData(r.w, r.h), ink = groups ? paint(Array.from({ length: 8 }, (_, i) => `--s${i + 1}`), r.dots ? 0.3 : 0.75) : Array.from({ length: 24 }, (_, i) => paint(['--c1'], 0.28 + (0.72 * i) / 23)[0])
    for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) { const v = r.px[j * r.w + i]; if (v < 0 || (!groups && !v)) continue; img.data.set(groups ? ink[v % 8] : ink[Math.min(23, Math.floor((24 * Math.log1p(v)) / Math.log1p(top)))], ((r.h - 1 - j) * r.w + i) * 4) }
    g.putImageData(img, 0, 0); setSrc(c.toDataURL())
  }, [r, theme, groups, top])
  const used = useMemo(() => new Set([...r.px, ...(r.dots ?? []).map(d => d.g)]), [r])
  return <div className="wide"><Chart title={r.title} x={[x0, x1]} y={[y0, y1]} xLabel={r.xLabel} height={420} yLabel={[`Up: ${r.yLabel}.`, r.note].filter(Boolean).join(' ')} legend={r.names?.map((n, i) => [hue(i), n, 'box'] as [string, string, 'box']).filter((_, i) => used.has(i)).slice(0, 12)}
    tip={(g, px, py) => { const x = g.ux(px), y = y0 + ((g.y0 - py) / g.h) * (y1 - y0), i = Math.floor(((x - x0) / (x1 - x0)) * r.w), j = Math.floor(((y - y0) / (y1 - y0)) * r.h), v = i >= 0 && j >= 0 && i < r.w && j < r.h ? r.px[j * r.w + i] : -1; return v < 0 ? null : { px, py, plain: true, lines: [...(groups ? [r.names?.[v] ?? `Group ${v + 1}`] : []), `${r.xLabel}: ${fmt(x, 4)}`, `${r.yLabel}: ${fmt(y, 4)}`] } }}>
    {g => <>{src && <image href={src} x={g.x0} y={g.y0 - g.h} width={g.w} height={g.h} preserveAspectRatio="none" style={{ imageRendering: groups ? 'pixelated' : 'auto' }} />}
      {r.lines?.map((l, i) => <path key={i} d={l.points.map((p, k) => `${k ? 'L' : 'M'}${g.X(p[0]).toFixed(1)},${g.Y(p[1]).toFixed(1)}`).join('')} fill="none" stroke="var(--text)" strokeWidth={1.6} strokeDasharray={i ? '5 4' : undefined} />)}
      {r.dots?.map((d, i) => <g key={i}><circle cx={g.X(d.at[0])} cy={g.Y(d.at[1])} r={d.ring ? 6 : 4} fill={d.g < 0 ? 'var(--text2)' : hue(d.g)} stroke={d.ring ? 'var(--text)' : 'var(--surface)'} strokeWidth={d.ring ? 2 : 1.2} />{d.text && <text x={g.X(d.at[0]) + 9} y={g.Y(d.at[1]) - 7} style={{ fill: 'var(--text)', fontWeight: 600, paintOrder: 'stroke', stroke: 'var(--surface)', strokeWidth: 3 }}>{d.text}</text>}</g>)}</>}
  </Chart></div>
}
/** Paths in space. Dragging or the arrow keys turn them. */
export function OrbitChart({ o }: { o: Orbit }) {
  const [turn, setTurn] = useState<P>([-0.65, 0.42]), drag = useRef<{ at: P; from: P } | null>(null), svg = useRef<SVGSVGElement>(null), W = 640, H = 460
  const box = useMemo(() => [0, 1, 2].map(k => { let a = Infinity, b = -Infinity; for (const l of o.lines) for (const p of l.points) { a = Math.min(a, p[k]); b = Math.max(b, p[k]) } for (const d of o.dots ?? []) { a = Math.min(a, d.at[k]); b = Math.max(b, d.at[k]) } return b > a ? [a, b] : [a - 1, a + 1] }), [o])
  const [a, b] = turn, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b)
  // Every axis has its own scale, so that the whole path fills the cube
  const at = (p: readonly number[]): P => { const [x, y, z] = p.map((v, k) => (2 * (v - box[k][0])) / (box[k][1] - box[k][0]) - 1), u = x * ca - y * sa, v = x * sa + y * ca; return [W / 2 + 145 * u, H / 2 - 145 * (z * cb + v * sb)] }
  const corner = (i: number, j: number, k: number) => [box[0][i], box[1][j], box[2][k]], line = (p: P[]) => p.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(''), edges = [0, 1].flatMap(i => [0, 1].flatMap(j => [[corner(0, i, j), corner(1, i, j)], [corner(i, 0, j), corner(i, 1, j)], [corner(i, j, 0), corner(i, j, 1)]]))
  const spin = (d: P) => setTurn(([p, q]) => [p + d[0], Math.max(-1.5, Math.min(1.5, q + d[1]))]), ends: [number[], number[], string][] = [[corner(0, 0, 0), corner(1, 0, 0), o.names[0]], [corner(1, 0, 0), corner(1, 1, 0), o.names[1]], [corner(0, 0, 0), corner(0, 0, 1), o.names[2]]]
  return <figure className="chart wide orbit" aria-label={o.title}><figcaption className="row"><b className="grow">{o.title}</b><IconBtn small n="download" label={`Save "${o.title}" as a picture`} onClick={() => savePicture(svg.current!, o.title)} /></figcaption>
    {o.lines.length > 1 && <ul className="keys">{o.lines.map(l => <li key={l.name}><i className="line" style={{ '--c': hue(l.hue) } as React.CSSProperties} />{l.name}</li>)}</ul>}
    <svg ref={svg} viewBox={`0 0 ${W} ${H}`} tabIndex={0} role="img" aria-label={`${o.title}. Drag, or use the arrow keys, to turn it.`} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { at: [e.clientX, e.clientY], from: turn } }} onPointerMove={e => { const d = drag.current; if (d) setTurn([d.from[0] + (e.clientX - d.at[0]) / 160, Math.max(-1.5, Math.min(1.5, d.from[1] + (e.clientY - d.at[1]) / 160))]) }} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}
      onKeyDown={e => { const d = ({ ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] } as Record<string, P>)[e.key]; if (d) { e.preventDefault(); spin(d) } }}>
      <g stroke="var(--line2)" strokeWidth={1}>{edges.map((q, i) => <path key={i} d={line(q.map(at))} />)}</g>
      {o.lines.map(l => <path key={l.name} d={line(l.points.map(at))} fill="none" stroke={hue(l.hue)} strokeWidth={1.3} strokeLinejoin="round" />)}
      {o.dots?.map((d, i) => { const [x, y] = at(d.at); return <g key={i}><circle cx={x} cy={y} r={4.5} fill="var(--text)" stroke="var(--surface)" strokeWidth={1.5} /><text x={x + 8} y={y - 6} style={{ fill: 'var(--text)', fontWeight: 600 }}>{d.name}</text></g> })}
      {ends.map(([p, q, n], i) => { const [x, y] = at(p), [u, v] = at(q), k = i === 2 ? 0 : i, m: P = [(x + u) / 2, (y + v) / 2], off: P = i === 2 ? [-14, 0] : [k ? 14 : -14, 18]; return <g key={n}><text x={m[0] + off[0]} y={m[1] + off[1]} textAnchor="middle" style={{ fill: 'var(--text)', fontWeight: 600 }}>{n}</text><text x={x + off[0] * 0.7} y={y + off[1] * 0.8} textAnchor={i === 1 ? 'start' : 'end'} fontSize={11}>{fmt(box[i][0], 3)}</text><text x={u + off[0] * 0.7} y={v + off[1] * 0.8} textAnchor={i === 1 ? 'start' : 'end'} fontSize={11}>{fmt(box[i][1], 3)}</text></g> })}
    </svg><p className="small dim">Drag to turn it.{o.note ? ` ${o.note}` : ''}</p></figure>
}
