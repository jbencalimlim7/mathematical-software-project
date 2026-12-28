import { useEffect, useRef, useState } from 'react'
import './labs.css'
import type { Diagram, Drawing, Hues, Pattern } from '../engine/numerical/types'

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
const LOOK = { main: 'var(--c1)', other: 'var(--c2)', third: 'var(--p2)', dim: 'var(--text2)' } as Record<string, string>
/** Round numbers for an axis from a to b, with about n of them. */
function marksOf(a: number, b: number, n: number): number[] { const raw = (b - a) / n, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].find(k => k * p >= raw)! * p, out: number[] = []; for (let i = Math.ceil(a / step); i * step <= b + step * 1e-9; i++) out.push(+(i * step).toPrecision(12)); return out }
const short = (v: number) => String(+v.toPrecision(5)).replace('-', '−')
/** Points, lines and areas in the plane, with the same scale in both directions. Points can be moved when the drawing says which box they come from. */
export function DrawingChart({ d, onMove }: { d: Drawing; onMove?: (k: string, text: string) => void }) {
  const [drag, setDrag] = useState<{ i: number; p: [number, number] } | null>(null), all = d.shapes.flatMap(s => (s.t === 'dot' ? [s.p] : s.p)).filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1])), xs = all.map(p => p[0]), ys = all.map(p => p[1])
  let [x0, y0, x1, y1] = d.box ?? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; if (!d.box) { const m = Math.max(x1 - x0, y1 - y0, 1e-9) * 0.09; x0 -= m; x1 += m; y0 -= m; y1 += m }
  const W = 420, ratio = Math.min(1, Math.max(0.45, (y1 - y0) / (x1 - x0 || 1))), H = Math.round(W * ratio); if (!d.stretch) { const k = Math.max((x1 - x0) / W, (y1 - y0) / H), mx = (x0 + x1) / 2, my = (y0 + y1) / 2; x0 = mx - (k * W) / 2; x1 = mx + (k * W) / 2; y0 = my - (k * H) / 2; y1 = my + (k * H) / 2 }
  const X = (x: number) => ((x - x0) / (x1 - x0)) * W, Y = (y: number) => H - ((y - y0) / (y1 - y0)) * H, tx = d.bare ? [] : marksOf(x0, x1, 7), ty = d.bare ? [] : marksOf(y0, y1, 6), ax = Math.min(W - 4, Math.max(4, X(0))), ay = Math.min(H - 4, Math.max(4, Y(0))), key = d.shapes.filter(s => s.t === 'line' && s.name).map(s => ({ name: s.name!, look: s.look })), step = tx.length > 1 ? (tx[1] - tx[0]) / 20 : 0.1
  const at = (e: React.PointerEvent<SVGElement>): [number, number] => { const b = e.currentTarget.ownerSVGElement!.getBoundingClientRect(), r = (v: number) => +(Math.round(v / step) * step).toPrecision(10); return [r(x0 + ((e.clientX - b.left) / b.width) * (x1 - x0)), r(y1 - ((e.clientY - b.top) / b.height) * (y1 - y0))] }
  const drop = () => { if (!drag || !d.move || !onMove) return; const l = d.move.at.map((p, i) => (i === drag.i ? drag.p : p)); setDrag(null); onMove(d.move.k, l.map((p, i) => `${d.move!.names?.[i] ?? ''}(${p[0]}, ${p[1]})`).join(', ')) }
  return <figure className="pattern drawing"><figcaption><b>{d.title}</b>{key.length > 1 && <span className="row wrap small">{key.map((k, i) => <span key={i} className="row"><i style={{ background: LOOK[k.look] }} />{k.name}</span>)}</span>}</figcaption>
    <svg viewBox={`0 0 ${W} ${H}`} style={{ maxWidth: 560 }} role="img" aria-label={`${d.title}. ${d.note ?? ''}`}>
      <defs><marker id="draw-tip" viewBox="0 0 8 8" refX="6.6" refY="4" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M0 .6L7 4 0 7.4z" fill="context-stroke" /></marker><marker id="draw-arrow" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 .6L7 4 0 7.4z" fill="context-stroke" /></marker></defs>
      <g stroke="var(--line)" strokeWidth={0.8}>{tx.map(v => <path key={`x${v}`} d={`M${X(v)} 0V${H}`} />)}{ty.map(v => <path key={`y${v}`} d={`M0 ${Y(v)}H${W}`} />)}</g>
      {!d.bare && <g stroke="var(--text2)" strokeWidth={1}>{x0 < 0 && x1 > 0 && <path d={`M${X(0)} 0V${H}`} />}{y0 < 0 && y1 > 0 && <path d={`M0 ${Y(0)}H${W}`} />}</g>}
      <g fontSize={11} fill="var(--text2)">{tx.filter(v => X(v) > 14 && X(v) < W - 14).map(v => <text key={v} x={X(v)} y={ay > H - 18 ? ay - 5 : ay + 13} textAnchor="middle">{v === 0 && x0 < 0 && y0 < 0 ? '' : short(v)}</text>)}{ty.filter(v => v !== 0 && Y(v) > 12 && Y(v) < H - 12).map(v => <text key={v} x={ax < 34 ? ax + 5 : ax - 5} y={Y(v) + 4} textAnchor={ax < 34 ? 'start' : 'end'}>{short(v)}</text>)}</g>
      {d.shapes.map((s, i) => {
        if (s.t === 'dot' || s.p.length < 2) return null; const p = s.p.map(q => `${X(q[0]).toFixed(1)} ${Y(q[1]).toFixed(1)}`), half = Math.floor(p.length / 2), dim = s.look === 'dim' || (d.bare && s.look !== 'other')
        return <g key={i} stroke={s.soft ? 'none' : LOOK[s.look]} strokeWidth={dim ? 1.2 : s.p.length > 200 || d.shapes.length > 30 ? 1.3 : 2} strokeLinejoin="round"><path d={`M${p.join('L')}${s.closed ? 'z' : ''}`} fill={s.fill ? LOOK[s.look] : 'none'} fillOpacity={s.soft ? 0.3 : 0.16} strokeOpacity={s.look === 'dim' ? 0.45 : 1} strokeDasharray={s.look === 'dim' ? '4 3' : undefined} markerEnd={s.arrow && p.length === 2 ? 'url(#draw-tip)' : undefined} />{s.arrow && p.length > 2 && [0.25, 0.75].map(f => { const j = Math.max(1, Math.round((p.length - 1) * f)); return j !== half && <path key={f} d={`M${p[j - 1]}L${p[j]}`} markerEnd="url(#draw-arrow)" /> })}</g>
      })}
      {key.length > 1 && d.shapes.map((s, i) => { if (s.t === 'dot' || !s.arrow || !s.name || s.p.length !== 2) return null; const [a, b] = s.p, chain = b[0] !== 0 && a[0] === 0 && a[1] === 0 && d.shapes.some(q => q.t === 'line' && q.look !== 'dim' && q.p[0][0] === b[0] && q.p[0][1] === b[1]), mid = chain || a[0] !== 0 || a[1] !== 0 || d.shapes.some(q => q !== s && q.t === 'line' && q.look !== 'dim' && (q.p[0][0] !== 0 || q.p[0][1] !== 0)), x = X(mid ? (a[0] + b[0]) / 2 : b[0]), y = Y(mid ? (a[1] + b[1]) / 2 : b[1]), right = mid ? a[0] === b[0] : b[0] >= 0; return <text key={`t${i}`} x={Math.min(W - 6, Math.max(6, x + (right ? 7 : -7)))} y={Math.min(H - 5, Math.max(12, y - 6))} textAnchor={x + 60 > W && right ? 'end' : right ? 'start' : 'end'} fontSize={12.5} fill="var(--text)" stroke="var(--surface)" strokeWidth={3} paintOrder="stroke">{s.name}</text> })}
      {d.shapes.map((s, i) => s.t === 'dot' && Number.isFinite(s.p[0]) && <g key={i}>{s.mark === 'cross' ? <path d={`M${X(s.p[0]) - 5} ${Y(s.p[1]) - 5}l10 10m0 -10l-10 10`} stroke={LOOK[s.look]} strokeWidth={2.4} strokeLinecap="round" /> : s.mark ? <circle cx={X(s.p[0])} cy={Y(s.p[1])} r={5} fill="var(--surface)" stroke={LOOK[s.look]} strokeWidth={2.2} /> : <circle cx={X(s.p[0])} cy={Y(s.p[1])} r={4} fill={LOOK[s.look]} stroke="var(--surface)" strokeWidth={1.2} />}{s.name && <text x={X(s.p[0]) + (X(s.p[0]) > W - 60 ? -7 : 7)} y={Y(s.p[1]) - 6 < 10 ? Y(s.p[1]) + 15 : Y(s.p[1]) - 6} textAnchor={X(s.p[0]) > W - 60 ? 'end' : 'start'} fontSize={12.5} fill="var(--text)" stroke="var(--surface)" strokeWidth={3} paintOrder="stroke">{s.name}</text>}</g>)}
      {onMove && d.move?.at.map((p, i) => { const q = drag?.i === i ? drag.p : p; return <circle key={`m${i}`} className="grab" cx={X(q[0])} cy={Y(q[1])} r={13} fill={drag?.i === i ? 'var(--c2)' : 'transparent'} fillOpacity={0.35} onPointerDown={e => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setDrag({ i, p }) }} onPointerMove={e => { if (drag?.i === i) setDrag({ i, p: at(e) }) }} onPointerUp={drop} onPointerCancel={() => setDrag(null)} /> })}
    </svg>{(d.note || d.move) && <p className="small dim">{drag ? `(${short(drag.p[0])}, ${short(drag.p[1])})` : d.note ?? 'Drag a point to move it. The answer follows.'}</p>}</figure>
}
/** A complex function as colors, with its zeros and poles. */
export function HuesChart({ h }: { h: Hues }) {
  const ref = useRef<HTMLCanvasElement>(null), [at, setAt] = useState<[number, number] | null>(null), [x0, y0, x1, y1] = h.box, S = 400, X = (x: number) => ((x - x0) / (x1 - x0)) * S, Y = (y: number) => S - ((y - y0) / (y1 - y0)) * S, tx = marksOf(x0, x1, 6), ty = marksOf(y0, y1, 6)
  useEffect(() => {
    const c = ref.current?.getContext('2d'); if (!c) return; const img = c.createImageData(h.n, h.n)
    for (let j = 0; j < h.n; j++) for (let i = 0; i < h.n; i++) {
      const k = j * h.n + i, o = ((h.n - 1 - j) * h.n + i) * 4, a = h.arg[k], s = h.size[k]; img.data[o + 3] = 255; if (!Number.isFinite(a)) { img.data[o] = img.data[o + 1] = img.data[o + 2] = 128; continue }
      // Dark near zeros, bright near poles, and one ring for every doubling of the size
      const L = Math.min(0.95, Math.max(0.07, 0.5 + 0.3 * Math.tanh(s / 7) + 0.13 * (s - Math.floor(s) - 0.5))), C = 0.8 * Math.min(L, 1 - L), f = (n: number) => { const q = (n + (a * 6) / Math.PI + 24) % 12; return Math.round(255 * (L - C * Math.max(-1, Math.min(q - 3, 9 - q, 1)))) }; img.data[o] = f(0); img.data[o + 1] = f(8); img.data[o + 2] = f(4)
    }
    c.putImageData(img, 0, 0)
  }, [h])
  const cell = at && Math.min(h.n - 1, Math.floor((1 - at[1] / S) * h.n)) * h.n + Math.min(h.n - 1, Math.floor((at[0] / S) * h.n)), z = at && [x0 + (at[0] / S) * (x1 - x0), y1 - (at[1] / S) * (y1 - y0)], num = (v: number) => String(+v.toPrecision(3)).replace('-', '−')
  const say = z && cell !== null && Number.isFinite(h.arg[cell]) ? `z = ${num(z[0])} ${z[1] < 0 ? '−' : '+'} ${num(Math.abs(z[1]))}i: size ${num(2 ** h.size[cell])}, angle ${Math.round((h.arg[cell] * 180) / Math.PI)}°` : h.note ?? 'The color is the angle of the value, and each ring doubles its size. Zeros are dark and poles are bright.'
  return <figure className="pattern hues"><figcaption><b>{h.title}</b><span className="row wrap small">{h.marks.some(m => m.kind === 'zero') && <span>○ zero</span>}{h.marks.some(m => m.kind === 'pole') && <span>× pole</span>}{h.marks.some(m => m.kind === 'other') && <span>◇ other special place</span>}</span></figcaption>
    <div className="hue-box"><canvas ref={ref} width={h.n} height={h.n} aria-hidden /><svg viewBox={`0 0 ${S} ${S}`} role="img" aria-label={`${h.title}. ${h.marks.map(m => m.name).join(', ')}`} onPointerLeave={() => setAt(null)} onPointerMove={e => { const b = e.currentTarget.getBoundingClientRect(); setAt([Math.min(S - 0.01, Math.max(0, ((e.clientX - b.left) / b.width) * S)), Math.min(S - 0.01, Math.max(0.01, ((e.clientY - b.top) / b.height) * S))]) }}>
      <g stroke="#000" strokeOpacity={0.35} strokeWidth={1}>{x0 < 0 && x1 > 0 && <path d={`M${X(0)} 0V${S}`} />}{y0 < 0 && y1 > 0 && <path d={`M0 ${Y(0)}H${S}`} />}</g>
      <g fontSize={12} fill="#fff" stroke="#000" strokeWidth={2.6} paintOrder="stroke">{tx.filter(v => X(v) > 14 && X(v) < S - 14).map(v => <text key={v} x={X(v)} y={S - 6} textAnchor="middle">{short(v)}</text>)}{ty.filter(v => Y(v) > 14 && Y(v) < S - 24).map(v => <text key={v} x={5} y={Y(v) + 4}>{v ? `${Math.abs(v) === 1 ? short(v).replace('1', '') : short(v)}i` : '0'}</text>)}</g>
      {h.marks.map((m, i) => <g key={i} fill="none" stroke="#fff" strokeWidth={2.4} style={{ filter: 'drop-shadow(0 0 1.2px #000) drop-shadow(0 0 1px #000)' }}><title>{m.name}</title>{m.kind === 'zero' ? <circle cx={X(m.at[0])} cy={Y(m.at[1])} r={6} /> : <path d={m.kind === 'pole' ? `M${X(m.at[0]) - 5.5} ${Y(m.at[1]) - 5.5}l11 11m0 -11l-11 11` : `M${X(m.at[0])} ${Y(m.at[1]) - 7}l7 7-7 7-7-7z`} />}</g>)}
    </svg></div><p className="small dim">{say}</p></figure>
}
