import { type KeyboardEvent, type PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ancestors, area, Builder, crossed, degrees, descendants, dist, equation, FIGURES, fits, GEO_TOOLS, measure, meets, nearest, type Obj, perimeter, polygonName, type Pt, ready, type Shape, type Shapes, shapes, travel, wanted } from '../engine/geometry'
import { MathError } from '../engine/errors'
import { step } from '../graph/sample'
import { calculate, showGraph } from '../state/actions'
import { useStore } from '../state/store'
import { Field, GuideLink, Icon, IconBtn, Seg } from './bits'
import { fmt as show } from './charts'
import { savePicture } from './pictures'
import { attempt, Bad, Facts, need, useScope } from './form'
import { numberOf } from './graphItems'
import './labs.css'

/** Rounding errors around zero are not worth showing. */
const fmt = (v: number, d?: number) => show(Math.abs(v) < 1e-11 ? 0 : v, d)
interface View { x: number; y: number; k: number }
let kept: View = { x: 0, y: 0, k: 45 }
const GROUPS = [...new Set(GEO_TOOLS.map(t => t.group))]
const labelOf = (o: Obj, s?: Shape | null) => o.label ?? (s?.t === 'point' ? 'name' : 'none')
const measured = (s: Shape) => { const m = measure(s); return m ? `${fmt(m.v)}${m.unit ?? ''}` : s.t === 'point' ? `(${fmt(s.p[0], 4)}, ${fmt(s.p[1], 4)})` : '' }
const KIND: Partial<Record<Obj['kind'], string>> = { point: 'free point', on: 'point on a curve', corner: 'corner', side: 'side', bisector: 'perpendicular bisector', anglebisector: 'angle bisector', radius: 'circle', circle3: 'circle', regular: 'regular polygon', dilate: 'enlarged copy', reflect: 'mirror image', rotate: 'rotated copy', translate: 'moved copy', meet: 'intersection' }

/** The Geometry page. Every object is built from others, so moving a point moves all that depends on it. */
export function Geometry() {
  const stored = useStore(s => s.figure), edit = useStore(s => s.edit), say = useStore(s => s.say), scope = useScope()
  // While something moves, the figure lives here, so that it is saved once at the end and is one step for undo
  const [live, setLive] = useState<Obj[] | null>(null), figure = live ?? stored, now = useMemo(() => shapes(figure), [figure])
  const [tool, setTool] = useState('move'), [picks, setPicks] = useState<number[]>([]), [sel, setSel] = useState<number | null>(null), [asks, setAsks] = useState<Record<string, string>>({}), [line, setLine] = useState(''), [bad, setBad] = useState(''), [play, setPlay] = useState<number | null>(null)
  const [view, setView0] = useState(kept), [size, setSize] = useState<[number, number]>([0, 0]), [hover, setHover] = useState<Pt | null>(null), [grid, setGrid] = useState(true), box = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null)
  const setView = (f: (v: View) => View) => setView0(v => (kept = f(v)))
  const put = useCallback((f: Obj[]) => edit(() => ({ figure: f })), [edit]), T = GEO_TOOLS.find(t => t.id === tool), chosen = figure.find(o => o.id === sel)
  useEffect(() => { const o = new ResizeObserver(([e]) => setSize([e.contentRect.width, e.contentRect.height])); o.observe(box.current!); return () => o.disconnect() }, [])
  const [w, h] = size, X = (x: number) => w / 2 + (x - view.x) * view.k, Y = (y: number) => h / 2 - (y - view.y) * view.k, back = (px: number, py: number): Pt => [view.x + (px - w / 2) / view.k, view.y - (py - h / 2) / view.k], gap = step(0, w / view.k || 1, Math.max(2, w / 70)), snapTo = (p: Pt, force?: boolean): Pt => { const q: Pt = [Math.round(p[0] / gap) * gap, Math.round(p[1] / gap) * gap].map(v => Number(v.toPrecision(12))) as unknown as Pt; return grid && (force || dist(p, q) * view.k < 9) ? q : [Number(p[0].toPrecision(6)), Number(p[1].toPrecision(6))] }

  // ---------------------------------------------------------------- what is under the pointer
  const reach = (touch: boolean) => (touch ? 20 : 11) / view.k
  const near = (f: Obj[], m: Shapes, p: Pt, r: number, ok: (o: Obj, s: Shape) => boolean) => {
    let best: { o: Obj; d: number } | null = null
    for (const o of f) {
      const s = m.get(o.id)
      if (!s || o.hide || !ok(o, s)) continue
      const q = s.t === 'angle' ? s.c : nearest(s, p)?.p, d = s.t === 'angle' ? Math.abs(dist(s.c, p) * view.k - 26) / view.k : q ? dist(q, p) : Infinity
      // Points win over curves, because they are smaller
      const cost = s.t === 'point' ? d - r : d
      if (d <= r && (!best || cost < best.d)) best = { o, d: cost }
    }
    return best?.o ?? null
  }
  const within = (f: Obj[], m: Shapes, p: Pt) => [...f].reverse().find(o => { const s = m.get(o.id); if (!s || o.hide || s.t !== 'poly') return false; let c = false; s.p.forEach((a, i) => { const b = s.p[(i + 1) % s.p.length]; if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c }); return c }) ?? null
  const curve = (_: Obj, s: Shape) => s.t === 'line' || s.t === 'circle' || s.t === 'poly' || s.t === 'path'
  /** The point at a place: one that is there, a crossing, a place on a curve, or a new free point. */
  function pointAt(b: Builder, p: Pt, r: number): number {
    const m = b.shapes, old = near(b.figure, m, p, r, (_, s) => s.t === 'point')
    if (old) return old.id
    const c = b.figure.filter(o => { const s = m.get(o.id); return s && !o.hide && curve(o, s) && s.t !== 'path' && dist(nearest(s, p)!.p, p) <= r })
    let best: { a: number; b: number; i: number; d: number } | null = null
    c.forEach((x, i) => c.slice(i + 1).forEach(y => meets(m.get(x.id)!, m.get(y.id)!).forEach((q, k) => { if (q && dist(q, p) <= r && (!best || dist(q, p) < best.d)) best = { a: x.id, b: y.id, i: k, d: dist(q, p) } })))
    if (best) { const q = best as { a: number; b: number; i: number }; return b.add('meet', [q.a, q.b], [q.i]).id }
    const on = near(b.figure, m, p, r, curve)
    return on ? b.add('on', [on.id], [nearest(m.get(on.id)!, p)!.v]).id : b.add('point', [], [...snapTo(p)]).id
  }
  const attemptTo = (f: () => void) => { try { f(); return true } catch (e) { if (!(e instanceof MathError)) throw e; say(e.message, true); setPicks([]); return false } }
  function click(p: Pt, touch: boolean) {
    if (!T) return
    attemptTo(() => {
      const b = new Builder(stored), r = reach(touch), want = T.wants[Math.min(picks.length, T.wants.length - 1)]
      let id: number | undefined
      if (T.many && picks.length >= 3 && near(b.figure, b.shapes, p, r, o => o.id === picks[0])) { finish(b, picks); return }
      if (want === 'point') id = pointAt(b, p, r)
      else {
        const m = b.shapes, o = near(b.figure, m, p, r, (q, s) => fits(want, s, q)) ?? ((want === 'any' || want === 'curve') && within(b.figure, m, p)) ?? null
        if (o) id = o.id
        else if (want === 'line' || want === 'mirror' || want === 'vector') { const q = near(b.figure, m, p, r, (_, s) => s.t === 'poly'); if (q) { const e = b.add('side', [q.id], [Math.floor(nearest(m.get(q.id)!, p)!.v) % (m.get(q.id) as Extract<Shape, { t: 'poly' }>).p.length]); b.figure[b.figure.findIndex(x => x.id === e.id)] = { ...e, hide: true }; id = e.id } }
        if (id === undefined) { say(`Click ${wanted(want)}`, true); return }
      }
      if (tool === 'point') { if (b.figure.length > stored.length) put(b.figure); setSel(id); return }
      if (picks.includes(id)) { say('Choose a different object', true); return }
      const all = [...picks, id]
      if (T.many || all.length < T.wants.length) { if (b.figure.length > stored.length) put(b.figure); setPicks(all) } else finish(b, all)
    })
  }
  function finish(b: Builder, ids: number[]) {
    const v = T!.ask ? attempt(() => need(asks[tool] ?? T!.ask!.or, T!.ask!.label.toLowerCase(), scope)) : {}
    if (v.error) throw new MathError(v.error)
    const made = b.use(tool, ids, v.v)
    put(b.figure); setPicks([]); setSel(made[0].id)
  }

  // ---------------------------------------------------------------- moving
  /** The figure after dragging object `id` from p to q. */
  function dragged(f: Obj[], id: number, p: Pt, q: Pt): Obj[] | null {
    const o = f.find(x => x.id === id)!, m = shapes(f), s = m.get(id)
    if (o.kind === 'point') return f.map(x => (x.id === id ? { ...x, v: [...snapTo(q)] } : x))
    if (o.kind === 'on') { const t = m.get(o.of[0]), n = t && nearest(t, q); return n ? f.map(x => (x.id === id ? { ...x, v: [n.v] } : x)) : null }
    if (o.kind === 'radius' && s?.t === 'circle') return f.map(x => (x.id === id ? { ...x, v: [Math.max(gap / 10, Number((Math.abs(dist(q, s.c) - Math.round(dist(q, s.c) / gap) * gap) * view.k < 7 && grid ? Math.max(gap, Math.round(dist(q, s.c) / gap) * gap) : dist(q, s.c)).toPrecision(5)))] } : x))
    const free = ancestors(f, [id]), d: Pt = grid ? [Math.round((q[0] - p[0]) / gap) * gap, Math.round((q[1] - p[1]) / gap) * gap] : [q[0] - p[0], q[1] - p[1]]
    return f.some(x => free.has(x.id) && x.kind === 'point') ? f.map(x => (free.has(x.id) && x.kind === 'point' ? { ...x, v: [x.v![0] + d[0], x.v![1] + d[1]].map(v => Number(v.toPrecision(12))) } : x)) : null
  }
  const act = useRef<{ kind: 'pan' | 'drag' | 'tap'; id?: number; x: number; y: number; from: Pt; view: View; figure: Obj[]; far: boolean } | null>(null), fingers = useRef(new Map<number, Pt>()), pinch = useRef<{ d: number; at: Pt; k: number } | null>(null), latest = useRef<Obj[] | null>(null)
  const local = (e: { clientX: number; clientY: number }): Pt => { const b = svg.current!.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top] }
  const down = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button > 1) return
    const [px, py] = local(e), p = back(px, py), touch = e.pointerType === 'touch'
    e.currentTarget.setPointerCapture(e.pointerId); fingers.current.set(e.pointerId, [px, py]); setPlay(null)
    if (fingers.current.size === 2) { const [a, b] = [...fingers.current.values()]; pinch.current = { d: dist(a, b), at: back((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), k: view.k }; act.current = null; setLive(null); latest.current = null; return }
    const hit = tool === 'move' && e.button === 0 ? near(figure, now, p, reach(touch), () => true) ?? within(figure, now, p) : null
    act.current = { kind: hit ? 'drag' : tool === 'move' || e.button === 1 ? 'pan' : 'tap', id: hit?.id, x: px, y: py, from: p, view, figure: stored, far: false }
    if (tool === 'move' && e.button === 0) setSel(hit?.id ?? null)
  }
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const [px, py] = local(e), a = act.current
    if (e.pointerType !== 'touch') setHover(back(px, py))
    if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, [px, py])
    if (pinch.current && fingers.current.size === 2) { const [p, q] = [...fingers.current.values()], z = pinch.current, k = Math.max(0.5, Math.min(5000, (z.k * dist(p, q)) / Math.max(20, z.d))), mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2; setView(() => ({ k, x: z.at[0] - (mx - w / 2) / k, y: z.at[1] + (my - h / 2) / k })); return }
    if (!a) return
    if (!a.far && Math.hypot(px - a.x, py - a.y) < 4) return
    a.far = true
    if (a.kind === 'drag') { const f = dragged(a.figure, a.id!, a.from, back(px, py)); if (f) { latest.current = f; setLive(f) } }
    // With a tool in hand, dragging the empty plane still moves the view
    else setView(() => ({ ...a.view, x: a.view.x - (px - a.x) / a.view.k, y: a.view.y + (py - a.y) / a.view.k }))
  }
  const up = (e: PointerEvent<SVGSVGElement>, cancel?: boolean) => {
    const a = act.current; fingers.current.delete(e.pointerId)
    if (fingers.current.size < 2) pinch.current = null
    act.current = null
    if (a?.kind === 'drag' && a.far) { if (latest.current && !cancel) put(latest.current); latest.current = null; setLive(null) }
    else if (a?.kind === 'tap' && !a.far && !cancel) click(back(...(local(e) as [number, number])), e.pointerType === 'touch')
  }
  const zoom = (f: number, at?: Pt) => setView(v => { const k = Math.max(0.5, Math.min(5000, v.k * f)), c = at ?? [v.x, v.y]; return { k, x: c[0] - ((c[0] - v.x) * v.k) / k, y: c[1] - ((c[1] - v.y) * v.k) / k } }), wheel = useRef(zoom), backNow = useRef(back)
  wheel.current = zoom; backNow.current = back
  useEffect(() => { const el = svg.current; if (!el) return; const f = (e: WheelEvent) => { e.preventDefault(); wheel.current(Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0016), backNow.current(...(local(e) as [number, number]))) }; el.addEventListener('wheel', f, { passive: false }); return () => el.removeEventListener('wheel', f) }, [w > 0])
  const fit = (f = figure) => {
    const m = f === figure ? now : shapes(f), p = f.flatMap(o => { const s = o.hide ? null : m.get(o.id); return !s ? [] : s.t === 'point' ? [s.p] : s.t === 'poly' ? s.p : s.t === 'circle' ? [[s.c[0] - s.r, s.c[1] - s.r], [s.c[0] + s.r, s.c[1] + s.r]] as Pt[] : [] })
    if (!p.length || !w) { setView(() => ({ x: 0, y: 0, k: 45 })); return }
    const x0 = Math.min(...p.map(q => q[0])), x1 = Math.max(...p.map(q => q[0])), y0 = Math.min(...p.map(q => q[1])), y1 = Math.max(...p.map(q => q[1]))
    setView(() => ({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, k: Math.max(0.5, Math.min(120, w / (1.35 * (x1 - x0) || 1), h / (1.35 * (y1 - y0) || 1))) }))
  }
  const remove = (id: number) => { const all = descendants(stored, id); put(stored.filter(o => !all.has(o.id))); setSel(null); setPicks([]); if (all.size > 1) say(`Deleted, with ${all.size - 1} object${all.size > 2 ? 's' : ''} built on it. Undo brings them back.`) }
  const change = (id: number, p: Partial<Obj>, tag?: string) => edit(d => ({ figure: d.figure.map(o => (o.id === id ? { ...o, ...p } : o)) }), tag)
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { setPicks([]); if (!picks.length) setTool('move'); return }
    if ((e.key === 'Delete' || e.key === 'Backspace') && chosen) { e.preventDefault(); remove(chosen.id); return }
    if (e.key === '+' || e.key === '=') { zoom(1.25); return }
    if (e.key === '-') { zoom(0.8); return }
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, [number, number]>)[e.key]
    if (!d || e.altKey) return
    e.preventDefault()
    const g = gap * (e.shiftKey ? 1 : 0.1), s = chosen && now.get(chosen.id)
    if (chosen?.kind === 'point') change(chosen.id, { v: [chosen.v![0] + d[0] * g, chosen.v![1] + d[1] * g].map(v => Number(v.toPrecision(12))) }, `key ${chosen.id}`)
    else if (chosen?.kind === 'on' && s) { const t = now.get(chosen.of[0]); if (t) change(chosen.id, { v: [t.t === 'circle' ? chosen.v![0] + (d[0] < 0 || d[1] > 0 ? 1 : -1) * (e.shiftKey ? 0.1 : 0.01) : t.t === 'path' ? chosen.v![0] + d[0] + d[1] : chosen.v![0] + ((d[0] + d[1]) * g) / (t.t === 'line' ? t.unit : 5)] }, `key ${chosen.id}`) }
    else setView(v => ({ ...v, x: v.x + (d[0] * 40) / v.k, y: v.y + (d[1] * 40) / v.k }))
  }
  // A point that travels along its line or circle
  useEffect(() => {
    if (play === null) return
    const base = useStore.getState().figure, o = base.find(q => q.id === play), t = o && shapes(base).get(o.of[0])
    if (!o || !t || t.t === 'point') { setPlay(null); return }
    const round = t.t === 'circle' || t.t === 'poly', start = performance.now(), from = t.t === 'circle' ? (((o.v![0] / (2 * Math.PI)) % 1) + 1) % 1 : t.t === 'poly' ? o.v![0] / t.p.length : t.t === 'line' && t.hi !== Infinity ? o.v![0] : 0.5
    let id = 0, f = base
    const tick = (at: number) => { const u = from + (at - start) / 8000, k = round ? u % 1 : 1 - Math.abs(1 - (u % 2)); f = base.map(q => (q.id === play ? { ...q, v: [travel(t, k)] } : q)); setLive(f); id = requestAnimationFrame(tick) }
    id = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(id); setLive(null); if (f !== base) put(f) }
  }, [play, put])
  const typed = () => { if (!line.trim()) return; const r = attempt(() => { const b = new Builder(stored), made = b.type(line, t => numberOf(t, scope, NaN)); put(b.figure); setSel(made[0].id) }); setBad(r.error ?? ''); if (!r.error) setLine('') }
  const pickTool = (id: string) => { setPlay(null); setTool(id); setPicks([]) }

  // ---------------------------------------------------------------- drawing
  const far = w && h ? (w + h) / view.k : 0, color = (o: Obj) => `var(--p${o.color})`
  const draw = (o: Obj) => {
    const s = now.get(o.id)
    if (!s || o.hide) return null
    const on = o.id === sel || picks.includes(o.id), c = color(o), say = labelOf(o, s), text = say === 'none' ? '' : [say !== 'value' ? o.name : '', say !== 'name' ? measured(s) : ''].filter(Boolean).join(' = '), tag = (x: number, y: number, mid?: boolean) => text && <text className="nm" x={x} y={y} textAnchor={mid ? 'middle' : undefined}>{text}</text>, halo = on ? { stroke: c, strokeOpacity: 0.28, strokeWidth: 9, fill: 'none' } : null
    switch (s.t) {
      case 'line': {
        const mid = (view.x - s.p[0]) * s.d[0] + (view.y - s.p[1]) * s.d[1], lo = Math.max(s.lo, Math.min(s.hi, mid - far)), hi = Math.min(s.hi, Math.max(s.lo, mid + far)), a: Pt = [s.p[0] + lo * s.d[0], s.p[1] + lo * s.d[1]], b: Pt = [s.p[0] + hi * s.d[0], s.p[1] + hi * s.d[1]], x = X(b[0]), y = Y(b[1]), at = Number.isFinite(s.hi) && Number.isFinite(s.lo) ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, mid + Math.min(w, h) / view.k / 4)), n = [s.d[1], s.d[0]]
        const tip = (q: number) => `${x - 12 * (s.d[0] * Math.cos(q) - s.d[1] * Math.sin(q))},${y + 12 * (s.d[1] * Math.cos(q) + s.d[0] * Math.sin(q))}`
        return <g key={o.id}>{halo && <line x1={X(a[0])} y1={Y(a[1])} x2={x} y2={y} {...halo} />}<line x1={X(a[0])} y1={Y(a[1])} x2={x} y2={y} stroke={c} strokeWidth={2} strokeDasharray={s.dash ? '5 5' : undefined} />{s.arrow && <path d={`M${tip(0.4)}L${x},${y}L${tip(-0.4)}`} fill="none" stroke={c} strokeWidth={2.5} />}{tag(X(s.p[0] + at * s.d[0]) + n[0] * 12, Y(s.p[1] + at * s.d[1]) + n[1] * 12 + 5)}</g>
      }
      case 'circle': return <g key={o.id}>{halo && <circle cx={X(s.c[0])} cy={Y(s.c[1])} r={s.r * view.k} {...halo} />}<circle cx={X(s.c[0])} cy={Y(s.c[1])} r={s.r * view.k} fill="none" stroke={c} strokeWidth={2} />{tag(X(s.c[0] + s.r * 0.72) + 6, Y(s.c[1] + s.r * 0.72))}</g>
      case 'poly': { const d = s.p.map(p => `${X(p[0])},${Y(p[1])}`).join(' '), m = s.p.reduce((q, p) => [q[0] + p[0] / s.p.length, q[1] + p[1] / s.p.length], [0, 0]); return <g key={o.id}>{halo && <polygon points={d} {...halo} />}<polygon points={d} fill={c} fillOpacity={0.14} stroke={c} strokeWidth={2} strokeLinejoin="round" />{tag(X(m[0]), Y(m[1]) + 5, true)}</g> }
      case 'path': { let on = false; const d = s.p.map(p => { if (!p || Math.abs(p[0] - view.x) > 3 * far || Math.abs(p[1] - view.y) > 3 * far) { on = false; return '' } const r = `${on ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`; on = true; return r }).join(''); return <g key={o.id}>{halo && <path d={d} {...halo} />}<path d={d} fill="none" stroke={c} strokeWidth={2.5} /></g> }
      case 'angle': { const r = 26, x = X(s.c[0]), y = Y(s.c[1]), at = (q: number, l = r) => `${x + l * Math.cos(q)},${y - l * Math.sin(q)}`, right = Math.abs(s.size - Math.PI / 2) < 1e-7, end = s.from + s.size, m = s.from + s.size / 2; return <g key={o.id}><path d={right ? `M${x},${y}L${at(s.from, 17)}L${at(m, 17 * Math.SQRT2)}L${at(end, 17)}Z` : `M${x},${y}L${at(s.from)}A${r},${r} 0 0 0 ${at(end)}Z`} fill={c} fillOpacity={on ? 0.45 : 0.22} stroke={c} strokeWidth={1.5} />{tag(x + (r + 28) * Math.cos(m), y - (r + 22) * Math.sin(m) + 5, true)}</g> }
      case 'point': { const free = o.kind === 'point' || o.kind === 'on'; return <g key={o.id}>{on && <circle cx={X(s.p[0])} cy={Y(s.p[1])} r={11} fill={c} fillOpacity={0.28} />}<circle cx={X(s.p[0])} cy={Y(s.p[1])} r={free ? 5.5 : 4.5} fill={c} stroke="var(--bg)" strokeWidth={1.5} />{tag(X(s.p[0]) + 9, Y(s.p[1]) - 9)}</g> }
    }
  }
  const RANK = { poly: 0, angle: 1, path: 2, circle: 3, line: 3, point: 4 }, order = [...figure].sort((a, b) => (RANK[now.get(a.id)?.t ?? 'poly']) - (RANK[now.get(b.id)?.t ?? 'poly']))
  const [ax, ay] = [Math.max(16, Math.min(h - 6, Y(0) + 16)), Math.max(6, Math.min(w - 34, X(0) + 6))], ticks = (a: number, b: number) => (w && h ? Array.from({ length: Math.min(200, Math.floor(b / gap) - Math.ceil(a / gap) + 1) }, (_, i) => Number(((Math.ceil(a / gap) + i) * gap).toPrecision(10))) : [])
  const last = picks.length ? now.get(picks[picks.length - 1]) : null, tail = T && last?.t === 'point' && hover && T.wants[Math.min(picks.length, T.wants.length - 1)] === 'point'
  return <div className="geo">
    <section className="card geo-tools" aria-label="Tools"><div><span>Work</span><div className="set"><button aria-pressed={tool === 'move'} onClick={() => pickTool('move')}>Move</button></div></div>{GROUPS.map(g => <div key={g}><span>{g}</span><div className="set">{GEO_TOOLS.filter(t => t.group === g).map(t => <button key={t.id} aria-pressed={tool === t.id} title={t.how} onClick={() => pickTool(t.id)}>{t.name}</button>)}</div></div>)}</section>
    <section className="card panel geo-list" aria-label="Objects">
      <div className="panel-head"><h2 className="grow">Objects</h2>{!!stored.length && <button className="btn quiet s" onClick={() => { put([]); setSel(null); setPicks([]); setPlay(null); say('Figure cleared. Undo brings it back.') }}>Clear</button>}<GuideLink to="Geometry" /></div>
      <div className="panel-body stack">
        <form className="stack" style={{ gap: 4 }} onSubmit={e => { e.preventDefault(); typed() }}><div className="row" style={{ alignItems: 'end' }}><div className="grow"><Field label="Type an object" value={line} placeholder="circle(A, 3)" onChange={v => { setLine(v); setBad('') }} /></div><button className="btn">Add</button></div><Bad e={bad} /></form>
        {chosen && <Details key={chosen.id} o={chosen} s={now.get(chosen.id) ?? null} figure={figure} change={change} remove={remove} playing={play === chosen.id} onPlay={() => setPlay(play === chosen.id ? null : chosen.id)} />}
        {figure.length ? <div>{figure.map(o => { const s = now.get(o.id); return <div key={o.id} className="row" style={{ gap: 2 }}><button className={`geo-obj grow${o.hide ? ' off' : ''}`} style={{ '--c': color(o) } as React.CSSProperties} aria-pressed={o.id === sel} onClick={() => setSel(o.id === sel ? null : o.id)}><i /><b>{o.name}</b><span className="small dim">{KIND[o.kind] ?? GEO_TOOLS.find(t => t.id === o.kind)?.name.toLowerCase() ?? o.kind}</span><span className="spring" /><span className="small num">{s ? measured(s) : 'not there now'}</span></button><button className="btn quiet s" onClick={() => change(o.id, { hide: !o.hide })} aria-label={`${o.hide ? 'Show' : 'Hide'} ${o.name}`}>{o.hide ? 'Show' : 'Hide'}</button></div> })}</div>
          : <p className="empty">Choose a tool and click in the plane, or open a ready-made figure.</p>}
        <details className="more" open={!stored.length || undefined}><summary>Ready-made figures</summary><div className="jump">{FIGURES.map((f, i) => <button key={f.name} onClick={() => { const r = ready(i); put(r); setSel(null); pickTool('move'); fit(r); say(f.about) }}><b>{f.name}</b><span>{f.about}</span></button>)}</div></details>
      </div>
    </section>
    <div className="stage" ref={box}>
      {w > 0 && <svg ref={svg} width={w} height={h} viewBox={`0 0 ${w} ${h}`} tabIndex={0} role="application" aria-label={`Drawing plane with ${figure.length} objects. Arrow keys move the selected point.`} style={{ cursor: tool === 'move' ? 'default' : 'crosshair' }} onPointerDown={down} onPointerMove={move} onPointerUp={e => up(e)} onPointerCancel={e => up(e, true)} onPointerLeave={() => setHover(null)} onKeyDown={key}>
        {grid && <g>{ticks(view.x - w / 2 / view.k, view.x + w / 2 / view.k).map(v => <g key={v}><line x1={X(v)} x2={X(v)} y1={0} y2={h} stroke={v ? 'var(--line)' : 'var(--line2)'} strokeWidth={v ? 1 : 1.5} />{!!v && <text x={X(v)} y={ax} textAnchor="middle">{fmt(v)}</text>}</g>)}{ticks(view.y - h / 2 / view.k, view.y + h / 2 / view.k).map(v => <g key={v}><line x1={0} x2={w} y1={Y(v)} y2={Y(v)} stroke={v ? 'var(--line)' : 'var(--line2)'} strokeWidth={v ? 1 : 1.5} />{!!v && <text x={ay} y={Y(v) + 4}>{fmt(v)}</text>}</g>)}</g>}
        {order.map(draw)}
        {tail && last.t === 'point' && <line x1={X(last.p[0])} y1={Y(last.p[1])} x2={X(hover[0])} y2={Y(hover[1])} stroke="var(--text2)" strokeDasharray="4 5" />}
      </svg>}
      <div className="stage-tools"><IconBtn n="plus" label="Zoom in" onClick={() => zoom(1.3)} /><IconBtn n="minus" label="Zoom out" onClick={() => zoom(1 / 1.3)} /><IconBtn n="home" label="Show the whole figure" onClick={() => fit()} /><IconBtn n="grid" label="Grid: show it and snap to it" aria-pressed={grid} onClick={() => setGrid(!grid)} /><IconBtn n="download" label="Save the figure as a picture" onClick={() => savePicture(svg.current!, 'Figure')} /></div>
      <div className="geo-bar"><div className="geo-how" aria-live="polite">{T ? <><b>{T.name}</b>{T.ask && <Field label={T.ask.label} value={asks[tool] ?? T.ask.or} onChange={v => setAsks({ ...asks, [tool]: v })} steps={T.ask.whole ? [3, 60] : []} />}<span>{T.how}</span>{!!picks.length && <span className="dim">Chosen: {picks.map(i => figure.find(o => o.id === i)?.name).join(', ')}</span>}{T.many && picks.length > 2 && <button className="btn s" onClick={() => attemptTo(() => finish(new Builder(stored), picks))}>Close the polygon</button>}{!!picks.length && <button className="btn quiet s" onClick={() => setPicks([])}>Cancel</button>}</> : <span>Drag a point or an object to move it. Drag the empty plane to move the view.</span>}</div></div>
    </div>
  </div>
}

function Details({ o, s, figure, change, remove, playing, onPlay }: { o: Obj; s: Shape | null; figure: Obj[]; change: (id: number, p: Partial<Obj>, tag?: string) => void; remove: (id: number) => void; playing: boolean; onPlay: () => void }) {
  const scope = useScope(), [name, setName] = useState(o.name), [text, setText] = useState<Record<number, string>>({}), say = useStore(q => q.say), parents = o.of.map(i => figure.find(q => q.id === i)?.name).join(', ')
  const rename = () => { const n = name.trim(); if (n === o.name) return; if (!/^[A-Za-zα-ω]\d*$/.test(n)) { say('Use one letter, with a number after it if you like, such as A or P2', true); setName(o.name) } else if (figure.some(q => q.name === n)) { say(`${n} is already in the figure`, true); setName(o.name) } else change(o.id, { name: n }) }
  const asks: [string, number][] = o.kind === 'point' ? [['x', 0], ['y', 1]] : o.kind === 'radius' ? [['Radius', 0]] : o.kind === 'rotate' ? [['Angle in degrees', 0]] : o.kind === 'dilate' ? [['Factor', 0]] : o.kind === 'regular' ? [['Sides', 0]] : []
  const type = (i: number, t: string) => { const v = numberOf(t, scope, NaN), ok = Number.isFinite(v) && (o.kind !== 'radius' || v > 0) && (o.kind !== 'dilate' || v !== 0); setText({ ...text, [i]: t }); if (ok) change(o.id, { v: o.v!.map((q, j) => (j === i ? v : q)) }, `value ${o.id} ${i}`) }
  const f = (v: number) => fmt(v, 7), eq = s && equation(s), m = s && measure(s), rows: [string, string][] = !s ? [] : s.t === 'point' ? [['Coordinates', `(${f(s.p[0])}, ${f(s.p[1])})`]]
    : s.t === 'line' ? [...(m ? [['Length', f(m.v)] as [string, string]] : []), ['Slope', Math.abs(s.d[0]) < 1e-10 ? 'none, it is vertical' : f(s.d[1] / s.d[0])], ['Direction', `${f((degrees(Math.atan2(s.d[1], s.d[0])) + 360) % 360)}°`], ...(eq ? [['Equation', eq] as [string, string]] : [])]
      : s.t === 'circle' ? [['Centre', `(${f(s.c[0])}, ${f(s.c[1])})`], ['Radius', f(s.r)], ['Around', f(2 * Math.PI * s.r)], ['Area', f(Math.PI * s.r ** 2)], ['Equation', eq!]]
        : s.t === 'poly' ? [['Kind', polygonName(s.p)], ...(crossed(s.p) ? [] : [['Area', f(area(s.p))] as [string, string]]), ['Perimeter', f(perimeter(s.p))], ['Sides', s.p.slice(0, 12).map((a, i) => fmt(dist(a, s.p[(i + 1) % s.p.length]), 4)).join(', ')]]
          : s.t === 'angle' ? [['Degrees', `${f(degrees(s.size))}°`], ['Radians', f(s.size)]] : []
  return <div className="gitem on stack" style={{ padding: 12 }}>
    <div className="row"><input className="field" style={{ width: 62, fontWeight: 600 }} aria-label="Name" value={name} onChange={e => setName(e.target.value)} onBlur={rename} onKeyDown={e => { if (e.key === 'Enter') rename() }} /><span className="grow small dim">{KIND[o.kind] ?? GEO_TOOLS.find(t => t.id === o.kind)?.name.toLowerCase()}{parents && ` from ${parents}`}</span>{o.kind === 'on' && <IconBtn small n={playing ? 'pause' : 'play'} label={playing ? 'Stop' : 'Let the point travel'} onClick={onPlay} />}<IconBtn small n="trash" label={`Delete ${o.name}`} onClick={() => remove(o.id)} /></div>
    {!s && <p className="small dim">This object does not exist for the present position of the points.</p>}
    {!!asks.length && <div className="controls" style={{ gridTemplateColumns: `repeat(${asks.length}, minmax(0, 1fr))` }}>{asks.map(([l, i]) => { const t = text[i], v = o.v![i], same = t !== undefined && Math.abs(numberOf(t, scope, NaN) - v) <= 1e-9 * Math.max(1, Math.abs(v)); return o.kind === 'regular' ? <div key={i} className="small dim">Sides: {v}</div> : <Field key={i} label={l} value={t !== undefined && (same || !Number.isFinite(numberOf(t, scope, NaN))) ? t : String(Number(v.toPrecision(10)))} onChange={q => type(i, q)} steps={[]} /> })}</div>}
    {!!rows.length && <Facts wide rows={rows} />}
    <div className="lab small dim">Label<Seg label="Label" value={labelOf(o, s)} onChange={label => change(o.id, { label })} options={[['none', 'none'], ['name', 'name'], ['value', 'value'], ['both', 'both']]} /></div>
    <div className="dots" role="group" aria-label="Colour">{[0, 1, 2, 3, 4, 5, 6, 7].map(c => <button key={c} style={{ '--c': `var(--p${c})` } as React.CSSProperties} aria-label={`Colour ${c + 1}`} aria-pressed={o.color === c} onClick={() => change(o.id, { color: c })} />)}</div>
    <div className="row wrap">{eq && s?.t !== 'point' && <button className="btn s" onClick={() => showGraph({ items: [eq], three: false })}><Icon n="graph" size={14} />Show in 2D Graph</button>}{m && <button className="btn s" onClick={() => { void calculate(String(Number(m.v.toPrecision(12)))); useStore.getState().set({ workspace: 'calculator' }) }}>{m.what} to the calculator</button>}</div>
  </div>
}
