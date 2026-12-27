import { useState } from 'react'
import type { Diagram, Pattern } from '../engine/numerical/types'

/** Colors of a pattern with many values: turns around the color wheel, so that neighbors differ. With few values the theme colors are used. */
const shade = (v: number, n: number) => (n <= 2 ? (v ? 'var(--c1)' : 'var(--line)') : n <= 3 ? ['var(--line)', 'var(--c1)', 'var(--c2)'][v] : `hsl(${Math.round((v * 360) / n)} 60% 52%)`)
/** Small squares in rows, with the value of the one under the pointer. */
export function PatternChart({ p }: { p: Pattern }) {
  const [at, setAt] = useState<[number, number] | null>(null), R = p.cells.length, C = Math.max(...p.cells.map(r => r.length)), S = 10, names = !!p.labels && C <= 24 && R <= 24, L = names ? Math.min(60, 8 + 6.4 * Math.max(...p.labels![1].map(t => t.length)) * 0.8) : 0, T = names ? 12 : 0
  const digits = !p.legend && C <= 16, v = at && p.cells[at[1]]?.[at[0]], lab = (k: 0 | 1, i: number) => p.labels?.[k][i] ?? String(i), cut = (t: string) => (t.length > 8 ? `${t.slice(0, 7)}…` : t)
  const say = at && v !== null && v !== undefined && v >= 0 ? `${p.names ? `${p.names[1]} = ${lab(1, at[1])}, ${p.names[0]} = ${lab(0, at[0])}: ` : `Row ${lab(1, at[1])}, place ${lab(0, at[0])}: `}${p.legend?.[v]?.toLowerCase() ?? v}` : p.note ?? 'Point at a square to see its value.'
  // One path for each color keeps large patterns light
  const paths = new Map<number, string>(); p.cells.forEach((r, j) => r.forEach((x, i) => { if (x >= 0) paths.set(x, `${paths.get(x) ?? ''}M${L + i * S} ${T + j * S}h${S - (C > 70 ? 0 : 0.8)}v${S - (C > 70 ? 0 : 0.8)}h-${S - (C > 70 ? 0 : 0.8)}z`) }))
  return <figure className="pattern"><figcaption><b>{p.title}</b>{p.legend && <span className="row wrap small">{p.legend.map((t, i) => <span key={t} className="row"><i style={{ background: shade(i, p.colors) }} />{t}</span>)}</span>}</figcaption>
    <svg viewBox={`0 0 ${L + C * S} ${T + R * S}`} style={{ maxWidth: Math.min(560, Math.max(180, (L + C * S) * (C <= 12 ? 3 : C <= 30 ? 2 : 1.4))) }} role="img" aria-label={`${p.title}. ${p.note ?? ''}`} onPointerLeave={() => setAt(null)}
      onPointerMove={e => { const b = e.currentTarget.getBoundingClientRect(), k = (L + C * S) / b.width, i = Math.floor(((e.clientX - b.left) * k - L) / S), j = Math.floor(((e.clientY - b.top) * k - T) / S); setAt(i >= 0 && j >= 0 && i < C && j < R ? [i, j] : null) }}>
      {[...paths].map(([c, d]) => <path key={c} d={d} fill={shade(c, p.colors)} />)}
      {p.mark !== undefined && <path d={p.cells.flatMap((r, j) => r.flatMap((x, i) => (x === p.mark ? [`M${L + i * S + 0.6} ${T + j * S + 0.6}h${S - 2}v${S - 2}h-${S - 2}z`] : []))).join('')} fill="none" stroke="var(--text)" strokeWidth={1} />}
      {names && <g fontSize={6} fill="var(--text2)">{p.labels![0].map((t, i) => <text key={i} x={L + i * S + S / 2} y={9} textAnchor="middle">{cut(t)}</text>)}{p.labels![1].map((t, j) => <text key={j} x={L - 3} y={T + j * S + 7} textAnchor="end">{cut(t)}</text>)}</g>}
      {digits && <g fontSize={5.4} fill="#fff" textAnchor="middle" pointerEvents="none">{p.cells.flatMap((r, j) => r.map((x, i) => x >= 0 && <text key={`${i} ${j}`} x={L + i * S + S / 2 - 0.4} y={T + j * S + 6.6}>{x}</text>))}</g>}
      {at && v !== undefined && v !== null && v >= 0 && <rect x={L + at[0] * S} y={T + at[1] * S} width={S - 0.8} height={S - 0.8} fill="none" stroke="var(--text)" strokeWidth={1.2} />}
    </svg><p className="small dim">{say}</p></figure>
}
/** Named circles joined by lines or arrows, such as a Hasse diagram. */
export function DiagramChart({ d }: { d: Diagram }) {
  const [on, setOn] = useState(-1), W = 56, H = 52, long = Math.max(...d.nodes.map(n => n.name.length)), wide = Math.max(26, long * 7.4 + 12), X = (i: number) => d.nodes[i].x * Math.max(W, wide + 8) + wide / 2 + 6, Y = (i: number) => d.nodes[i].y * H + 34
  const w = Math.max(...d.nodes.map((_, i) => X(i))) + wide / 2 + 6, h = Math.max(...d.nodes.map((_, i) => Y(i))) + 20, near = new Set(on < 0 ? [] : d.edges.flatMap(e => (e.from === on || e.to === on ? [e.from, e.to] : []))), both = new Set(d.edges.map(e => `${e.from} ${e.to}`))
  const path = (a: number, b: number) => {
    if (a === b) return `M${X(a) - 7} ${Y(a) - 11}c-9 -22 23 -22 14 0`
    const dx = X(b) - X(a), dy = Y(b) - Y(a), l = Math.hypot(dx, dy) || 1, box = (s: number) => Math.min(Math.abs(dx) > 0.01 ? (wide / 2 + s) * l / Math.abs(dx) : Infinity, Math.abs(dy) > 0.01 ? (12 + s) * l / Math.abs(dy) : Infinity) / l, p = d.directed ? box(1) : 0, q = d.directed ? 1 - box(5) : 1
    if (d.directed && both.has(`${b} ${a}`)) { const ox = (-dy / l) * 5, oy = (dx / l) * 5; return `M${X(a) + dx * p + ox} ${Y(a) + dy * p + oy}L${X(a) + dx * q + ox} ${Y(a) + dy * q + oy}` }
    return `M${X(a) + dx * p} ${Y(a) + dy * p}L${X(a) + dx * q} ${Y(a) + dy * q}`
  }
  return <figure className="diagram"><figcaption><b>{d.title}</b></figcaption><div className="scroll-x"><svg viewBox={`0 0 ${w} ${h}`} width={w} style={{ maxWidth: w > 900 ? undefined : '100%' }} role="img" aria-label={`${d.title}: ${d.edges.slice(0, 40).map(e => `${d.nodes[e.from].name} to ${d.nodes[e.to].name}`).join(', ')}`} onPointerLeave={() => setOn(-1)}>
    <defs><marker id="dia-arrow" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0 .6L7 4 0 7.4z" fill="context-stroke" /></marker></defs>
    {d.edges.map((e, i) => { const hot = e.from === on || e.to === on; return <path key={i} d={path(e.from, e.to)} fill="none" stroke={hot ? 'var(--c2)' : 'var(--text2)'} strokeWidth={hot ? 2.2 : 1.3} strokeOpacity={on >= 0 && !hot ? 0.3 : 1} markerEnd={d.directed ? 'url(#dia-arrow)' : undefined} /> })}
    {d.nodes.map((n, i) => <g key={i} opacity={on >= 0 && on !== i && !near.has(i) ? 0.4 : 1} onPointerEnter={() => setOn(i)}><rect x={X(i) - wide / 2} y={Y(i) - 12} width={wide} height={24} rx={12} fill="var(--surface)" stroke={i === on ? 'var(--c2)' : n.look === 'main' ? 'var(--c1)' : 'var(--text2)'} strokeWidth={n.look === 'main' || i === on ? 2.2 : 1.2} /><text x={X(i)} y={Y(i) + 4.5} textAnchor="middle" fontSize={13} fill="var(--text)">{n.name}</text></g>)}
  </svg></div>{d.note && <p className="small dim">{d.note}</p>}</figure>
}
