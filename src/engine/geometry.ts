import { MathError } from './errors'

/**
 * Plane geometry. A figure is a list of objects, and each object is built from earlier ones.
 * Moving a free point works out everything that depends on it again. All values are doubles.
 */
export type Pt = readonly [number, number]
export type Kind = 'point' | 'on' | 'midpoint' | 'meet' | 'corner' | 'segment' | 'line' | 'ray' | 'vector' | 'side' | 'distance' | 'perpendicular' | 'parallel' | 'bisector' | 'anglebisector' | 'circle' | 'radius' | 'circle3' | 'tangent' | 'polygon' | 'regular' | 'angle' | 'reflect' | 'rotate' | 'translate' | 'dilate' | 'locus'
/** `of` holds the objects it is built from. `v` holds numbers: coordinates, a radius, an angle in degrees, or a place on a curve. */
export interface Obj { id: number; kind: Kind; name: string; of: number[]; v?: number[]; color: number; hide?: boolean; label?: 'name' | 'value' | 'both' | 'none' }
export type Shape =
  | { t: 'point'; p: Pt }
  /** The points p + s·d for s from lo to hi, where d has length 1. `unit` is the distance that counts as 1 for a point on it. */
  | { t: 'line'; p: Pt; d: Pt; lo: number; hi: number; unit: number; arrow?: boolean; dash?: boolean }
  | { t: 'circle'; c: Pt; r: number } | { t: 'poly'; p: Pt[] } | { t: 'angle'; c: Pt; from: number; size: number } | { t: 'path'; p: (Pt | null)[] }
export type Shapes = Map<number, Shape | null>

const add = (a: Pt, b: Pt, k = 1): Pt => [a[0] + k * b[0], a[1] + k * b[1]], sub = (a: Pt, b: Pt): Pt => add(a, b, -1), dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1], cross = (a: Pt, b: Pt) => a[0] * b[1] - a[1] * b[0], turn = (a: Pt): Pt => [-a[1], a[0]]
export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])
const spin = (a: Pt, w: number): Pt => { const c = Math.cos(w), s = Math.sin(w); return [c * a[0] - s * a[1], s * a[0] + c * a[1]] }
const TAU = 2 * Math.PI, rad = (d: number) => (d * Math.PI) / 180, full = (w: number) => ((w % TAU) + TAU) % TAU, tiny = (...v: number[]) => 1e-9 * Math.max(1, ...v.map(Math.abs))
function through(a: Pt, b: Pt, lo = -Infinity, end: 'inf' | 'len' = 'inf'): Shape | null { const n = dist(a, b); return n < 1e-12 ? null : { t: 'line', p: a, d: [(b[0] - a[0]) / n, (b[1] - a[1]) / n], lo, hi: end === 'len' ? n : Infinity, unit: n } }
const along = (p: Pt, d: Pt): Shape | null => through(p, add(p, d))
const edges = (p: Pt[]): Shape[] => p.map((a, i) => through(a, p[(i + 1) % p.length], 0, 'len') ?? { t: 'line', p: a, d: [1, 0], lo: 0, hi: 0, unit: 1 })
export function circumcentre(a: Pt, b: Pt, c: Pt): Pt | null {
  const u = sub(b, a), v = sub(c, a), d = 2 * cross(u, v)
  if (Math.abs(d) <= 1e-12 * Math.max(dot(u, u), dot(v, v))) return null
  return add(a, [(v[1] * dot(u, u) - u[1] * dot(v, v)) / d, (u[0] * dot(v, v) - v[0] * dot(u, u)) / d])
}

/** Where two shapes cross. Each place in the list belongs to the same crossing while the figure moves, so a missing one is null. */
export function meets(a: Shape, b: Shape): (Pt | null)[] {
  if (a.t === 'poly') return edges(a.p).flatMap(e => meets(e, b))
  if (b.t === 'poly') return edges(b.p).flatMap(e => meets(a, e))
  if (a.t === 'circle' && b.t === 'line') return meets(b, a)
  if (a.t === 'line' && b.t === 'line') {
    const k = cross(a.d, b.d), w = sub(b.p, a.p)
    if (Math.abs(k) < 1e-12) return [null]
    const s = cross(w, b.d) / k, u = cross(w, a.d) / k
    return [inside(a, s) && inside(b, u) ? add(a.p, a.d, s) : null]
  }
  if (a.t === 'line' && b.t === 'circle') {
    const w = sub(a.p, b.c), m = -dot(w, a.d), foot = add(a.p, a.d, m), h = dist(foot, b.c), q = b.r - h
    if (q < -tiny(b.r)) return [null, null]
    const half = Math.sqrt(Math.max(0, (b.r - h) * (b.r + h)))
    return [m - half, m + half].map(s => (inside(a, s) ? add(a.p, a.d, s) : null))
  }
  if (a.t === 'circle' && b.t === 'circle') {
    const n = dist(a.c, b.c), e = tiny(a.r, b.r)
    if (n < 1e-12 || n > a.r + b.r + e || n < Math.abs(a.r - b.r) - e) return [null, null]
    const x = (n * n + a.r * a.r - b.r * b.r) / (2 * n), y = Math.sqrt(Math.max(0, a.r * a.r - x * x)), d: Pt = [(b.c[0] - a.c[0]) / n, (b.c[1] - a.c[1]) / n], foot = add(a.c, d, x)
    return [add(foot, turn(d), y), add(foot, turn(d), -y)]
  }
  return []
}
const inside = (l: { lo: number; hi: number }, s: number) => { const e = tiny(s); return s >= l.lo - e && s <= l.hi + e }

/** The place on a shape that is closest to p. `v` finds it again after the shape has moved. */
export function nearest(s: Shape, p: Pt): { p: Pt; v: number } | null {
  switch (s.t) {
    case 'point': return { p: s.p, v: 0 }
    case 'line': { const k = Math.max(s.lo, Math.min(s.hi, dot(sub(p, s.p), s.d))); return { p: add(s.p, s.d, k), v: k / s.unit } }
    case 'circle': { const w = full(Math.atan2(p[1] - s.c[1], p[0] - s.c[0])); return { p: place(s, w)!, v: w } }
    case 'poly': { let best: { p: Pt; v: number } | null = null; edges(s.p).forEach((e, i) => { const n = nearest(e, p)!; if (!best || dist(n.p, p) < dist(best.p, p)) best = { p: n.p, v: i + n.v } }); return best }
    case 'path': { let best: { p: Pt; v: number } | null = null; s.p.forEach((q, i) => { if (q && (!best || dist(q, p) < dist(best.p, p))) best = { p: q, v: i } }); return best }
    case 'angle': return null
  }
}
export function place(s: Shape, v: number): Pt | null {
  switch (s.t) {
    case 'line': return add(s.p, s.d, Math.max(s.lo, Math.min(s.hi, v * s.unit)))
    case 'circle': return add(s.c, [Math.cos(v), Math.sin(v)], s.r)
    case 'poly': { const n = s.p.length, i = Math.floor(((v % n) + n) % n); return place(edges(s.p)[i], ((v % n) + n) % n - i) }
    case 'path': return s.p[Math.max(0, Math.min(s.p.length - 1, Math.round(v)))] ?? null
    default: return null
  }
}
/** The place on a shape for a number t from 0 to 1, for a point that travels over all of it. */
export function travel(s: Shape, t: number): number {
  if (s.t === 'circle') return t * TAU
  if (s.t === 'poly') return t * s.p.length
  if (s.t === 'path') return t * (s.p.length - 1)
  if (s.t !== 'line') return 0
  // An endless line is covered to far outside of the picture, with more steps in the middle
  if (s.hi === Infinity) { const w = s.lo === -Infinity ? 2 * t - 1 : t; return (40 * w) / (1.02 - w * w) / Math.max(1, s.unit) }
  return t
}
function moved(s: Shape, f: (p: Pt) => Pt, k: number): Shape | null {
  switch (s.t) {
    case 'point': return { t: 'point', p: f(s.p) }
    case 'line': { const a = f(s.p), b = f(add(s.p, s.d)), l = through(a, b); return l && l.t === 'line' ? { ...s, p: l.p, d: l.d, lo: s.lo * k, hi: s.hi * k, unit: s.unit * k } : null }
    case 'circle': return { t: 'circle', c: f(s.c), r: s.r * k }
    case 'poly': return { t: 'poly', p: s.p.map(f) }
    case 'path': return { t: 'path', p: s.p.map(p => p && f(p)) }
    case 'angle': return null
  }
}

function shapeOf(o: Obj, at: (i: number) => Shape | null): Shape | null {
  const s = o.of.map(at), v = o.v ?? []
  if (s.some(x => !x)) return null
  const P = (i: number): Pt | null => { const x = s[i]; return x?.t === 'point' ? x.p : null }, a = P(0), b = P(1), c = P(2), point = (p: Pt | null | undefined): Shape | null => (p && Number.isFinite(p[0]) && Number.isFinite(p[1]) ? { t: 'point', p } : null)
  switch (o.kind) {
    case 'point': return point([v[0], v[1]])
    case 'on': return point(place(s[0]!, v[0]))
    case 'midpoint': return a && b && point([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
    case 'meet': return point(meets(s[0]!, s[1]!)[v[0]])
    case 'corner': return s[0]!.t === 'poly' ? point(s[0]!.p[v[0]]) : null
    case 'side': return s[0]!.t === 'poly' ? edges(s[0]!.p)[v[0]] ?? null : null
    case 'segment': return a && b && through(a, b, 0, 'len')
    case 'line': return a && b && through(a, b)
    case 'ray': return a && b && through(a, b, 0)
    case 'vector': { const l = a && b && through(a, b, 0, 'len'); return l?.t === 'line' ? { ...l, arrow: true } : null }
    case 'distance': { const q = a && nearest(s[1]!, a), l = q && through(a, q.p, 0, 'len'); return l?.t === 'line' ? { ...l, dash: true } : a && q ? { t: 'line', p: a, d: [1, 0], lo: 0, hi: 0, unit: 1, dash: true } : null }
    case 'perpendicular': return a && s[1]!.t === 'line' ? along(a, turn(s[1]!.d)) : null
    case 'parallel': return a && s[1]!.t === 'line' ? along(a, s[1]!.d) : null
    case 'bisector': return a && b && dist(a, b) > 1e-12 ? along([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], turn(sub(b, a))) : null
    case 'anglebisector': { const g = shapeOf({ ...o, kind: 'angle' }, at); if (g?.t !== 'angle') return null; const w = g.from + g.size / 2, l = along(g.c, [Math.cos(w), Math.sin(w)]); return l }
    case 'circle': return a && b && dist(a, b) > 1e-12 ? { t: 'circle', c: a, r: dist(a, b) } : null
    case 'radius': return a && v[0] > 0 ? { t: 'circle', c: a, r: v[0] } : null
    case 'circle3': { const m = a && b && c && circumcentre(a, b, c); return m ? { t: 'circle', c: m, r: dist(m, a) } : null }
    case 'tangent': {
      const k = s[1]!
      if (!a || k.t !== 'circle') return null
      const w = sub(a, k.c), n = Math.hypot(...w)
      if (Math.abs(n - k.r) <= 1e-7 * k.r) return v[0] ? null : along(a, turn(w))
      if (n < k.r) return null
      const h = Math.acos(k.r / n) * (v[0] ? -1 : 1)
      return through(a, add(k.c, spin(w, h), k.r / n))
    }
    case 'polygon': { const p = s.map((_, i) => P(i)); return p.length > 2 && p.every(Boolean) ? { t: 'poly', p: p as Pt[] } : null }
    case 'regular': { if (!a || !b || dist(a, b) < 1e-12) return null; const n = v[0], p: Pt[] = [a, b]; for (let i = 2, d = sub(b, a); i < n; i++) { d = spin(d, TAU / n); p.push(add(p[i - 1], d)) } return { t: 'poly', p } }
    // The smaller angle between the two arms, whatever the order of the points
    case 'angle': { if (!a || !b || !c || dist(a, b) < 1e-12 || dist(b, c) < 1e-12) return null; const u = Math.atan2(a[1] - b[1], a[0] - b[0]), w = Math.atan2(c[1] - b[1], c[0] - b[0]), q = full(w - u); return { t: 'angle', c: b, from: q <= Math.PI ? u : w, size: q <= Math.PI ? q : TAU - q } }
    case 'reflect': { const m = s[1]!; if (m.t === 'point') return moved(s[0]!, p => [2 * m.p[0] - p[0], 2 * m.p[1] - p[1]], 1); return m.t === 'line' ? moved(s[0]!, p => { const f = add(m.p, m.d, dot(sub(p, m.p), m.d)); return [2 * f[0] - p[0], 2 * f[1] - p[1]] }, 1) : null }
    case 'rotate': return b && moved(s[0]!, p => add(b, spin(sub(p, b), rad(v[0]))), 1)
    case 'translate': { const m = s[1]!; return m.t === 'line' && Number.isFinite(m.hi) ? moved(s[0]!, p => add(p, m.d, m.hi - m.lo), 1) : null }
    case 'dilate': return b && v[0] ? moved(s[0]!, p => add(b, sub(p, b), v[0]), Math.abs(v[0])) : null
    case 'locus': return null
  }
}
/** Works out every object. An object that does not exist at the moment, such as a crossing of circles that do not touch, is null. */
export function shapes(figure: Obj[]): Shapes {
  const out: Shapes = new Map()
  for (const o of figure) out.set(o.id, o.kind === 'locus' ? locus(figure, o, out) : shapeOf(o, i => out.get(i) ?? null))
  return out
}
/** All objects that the given ones are built from, with themselves. */
export function ancestors(figure: Obj[], ids: number[]): Set<number> { const s = new Set(ids); for (let i = figure.length - 1; i >= 0; i--) if (s.has(figure[i].id)) figure[i].of.forEach(k => s.add(k)); return s }
export function descendants(figure: Obj[], id: number): Set<number> { const s = new Set([id]); for (const o of figure) if (o.of.some(k => s.has(k))) s.add(o.id); return s }
const SAMPLES = 360
function locus(figure: Obj[], o: Obj, now: Shapes): Shape | null {
  const [traced, driver] = o.of, d = figure.find(q => q.id === driver), track = d?.kind === 'on' ? now.get(d.of[0]) : null
  if (!d || !track) return null
  const later = descendants(figure, driver), need = ancestors(figure, [traced]), chain = figure.filter(q => later.has(q.id) && need.has(q.id) && q.kind !== 'locus')
  if (!chain.some(q => q.id === traced)) return null
  const p: (Pt | null)[] = []
  for (let i = 0; i <= SAMPLES; i++) {
    const m: Shapes = new Map()
    for (const q of chain) m.set(q.id, shapeOf(q.id === driver ? { ...q, v: [travel(track, i / SAMPLES)] } : q, k => (m.has(k) ? m.get(k)! : now.get(k) ?? null)))
    const r = m.get(traced); p.push(r?.t === 'point' ? r.p : null)
  }
  return { t: 'path', p }
}

// ------------------------------------------------------------------ measuring

export const area = (p: Pt[]) => Math.abs(p.reduce((s, a, i) => s + cross(sub(a, p[0]), sub(p[(i + 1) % p.length], p[0])), 0)) / 2
export const perimeter = (p: Pt[]) => p.reduce((s, a, i) => s + dist(a, p[(i + 1) % p.length]), 0)
export const degrees = (w: number) => (w * 180) / Math.PI
/** Whether two sides cross, so that "area" would have no plain meaning. */
export const crossed = (p: Pt[]) => { const e = edges(p); return e.some((a, i) => e.some((b, j) => j > i + 1 && !(i === 0 && j === e.length - 1) && !!meets(a, b)[0])) }
/** The main number of an object: a length, an area, an angle or a radius. */
export function measure(s: Shape): { what: string; v: number; unit?: string } | null {
  if (s.t === 'line' && Number.isFinite(s.hi) && Number.isFinite(s.lo)) return { what: 'Length', v: s.hi - s.lo }
  if (s.t === 'circle') return { what: 'Radius', v: s.r }
  if (s.t === 'poly') return crossed(s.p) ? null : { what: 'Area', v: area(s.p) }
  if (s.t === 'angle') return { what: 'Angle', v: degrees(s.size), unit: '°' }
  return null
}
/** What to call a polygon. Small rounding errors do not count. */
export function polygonName(p: Pt[]): string {
  const n = p.length, L = p.map((a, i) => dist(a, p[(i + 1) % n])), D = p.map((a, i) => sub(p[(i + 1) % n], a)), same = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(a, b), square = (i: number) => Math.abs(dot(D[i], D[(i + 1) % n])) <= 1e-6 * L[i] * L[(i + 1) % n], par = (i: number, j: number) => Math.abs(cross(D[i], D[j])) <= 1e-6 * L[i] * L[j], even = L.every(l => same(l, L[0]))
  if (crossed(p)) return 'Crossed polygon'
  if (area(p) <= 1e-9 * perimeter(p) ** 2) return 'Flat figure'
  if (n === 3) { const r = [0, 1, 2].some(square), iso = same(L[0], L[1]) || same(L[1], L[2]) || same(L[0], L[2]); return even ? 'Equilateral triangle' : r && iso ? 'Right isosceles triangle' : r ? 'Right triangle' : iso ? 'Isosceles triangle' : 'Triangle' }
  if (n === 4) { const r = [0, 1, 2, 3].every(square), a = par(0, 2), b = par(1, 3); return r && even ? 'Square' : r ? 'Rectangle' : a && b ? (even ? 'Rhombus' : 'Parallelogram') : a || b ? 'Trapezium' : (same(L[0], L[1]) && same(L[2], L[3])) || (same(L[1], L[2]) && same(L[3], L[0])) ? 'Kite' : 'Quadrilateral' }
  const turns = D.map((d, i) => cross(d, D[(i + 1) % n]) / (L[i] * L[(i + 1) % n])), regular = even && turns.every(t => Math.abs(t - turns[0]) < 1e-6)
  return `${regular ? 'Regular ' : ''}${({ 5: 'pentagon', 6: 'hexagon', 7: 'heptagon', 8: 'octagon', 10: 'decagon', 12: 'dodecagon' } as Record<number, string>)[n] ?? `polygon with ${n} sides`}`.replace(/^./, c => c.toUpperCase())
}
const text = (v: number) => { const r = Number(v.toPrecision(10)); return String(Math.abs(r) < 1e-10 ? 0 : r) }, plus = (v: number, t = '') => { const s = text(Math.abs(v)); return s === '0' ? '' : ` ${v < 0 ? '-' : '+'} ${t && s === '1' ? '' : s}${t}` }
/** The equation of a line or circle, or the coordinates of a point, for the 2D graph and the calculator. */
export function equation(s: Shape): string | null {
  if (s.t === 'point') return `(${text(s.p[0])}, ${text(s.p[1])})`
  if (s.t === 'circle') { const part = (c: number, x: string) => (text(c) === '0' ? `${x}^2` : `(${x}${plus(-c)})^2`); return `${part(s.c[0], 'x')} + ${part(s.c[1], 'y')} = ${text(s.r * s.r)}` }
  if (s.t !== 'line' || (s.hi === s.lo)) return null
  if (Math.abs(s.d[0]) < 1e-10) return `x = ${text(s.p[0])}`
  const m = s.d[1] / s.d[0], b = s.p[1] - m * s.p[0], M = text(m)
  return M === '0' ? `y = ${text(b)}` : `y = ${M === '1' ? '' : M === '-1' ? '-' : M}x${plus(b)}`
}

// ------------------------------------------------------------------ building

export type Want = 'point' | 'line' | 'circle' | 'curve' | 'any' | 'mirror' | 'vector' | 'target' | 'runner'
export interface Tool { id: string; name: string; group: 'Points' | 'Lines' | 'Circles and polygons' | 'Measure' | 'Move and copy'; wants: Want[]; /** Any number of points, closed with the first one. */ many?: boolean; ask?: { label: string; or: string; whole?: boolean }; how: string }
export const GEO_TOOLS: Tool[] = [
  { id: 'point', name: 'Point', group: 'Points', wants: ['point'], how: 'Click anywhere. On a line or circle the point stays on it, and on a crossing it stays at the crossing.' },
  { id: 'midpoint', name: 'Midpoint', group: 'Points', wants: ['point', 'point'], how: 'Click two points.' },
  { id: 'meet', name: 'Intersection', group: 'Points', wants: ['curve', 'curve'], how: 'Click two lines, circles or polygons.' },
  { id: 'segment', name: 'Segment', group: 'Lines', wants: ['point', 'point'], how: 'Click both ends.' },
  { id: 'line', name: 'Line', group: 'Lines', wants: ['point', 'point'], how: 'Click two points on it.' },
  { id: 'ray', name: 'Ray', group: 'Lines', wants: ['point', 'point'], how: 'Click the start, then a point on it.' },
  { id: 'vector', name: 'Vector', group: 'Lines', wants: ['point', 'point'], how: 'Click the tail, then the tip.' },
  { id: 'perpendicular', name: 'Perpendicular', group: 'Lines', wants: ['point', 'line'], how: 'Click a point, then a line or a side of a polygon.' },
  { id: 'parallel', name: 'Parallel', group: 'Lines', wants: ['point', 'line'], how: 'Click a point, then a line or a side of a polygon.' },
  { id: 'bisector', name: 'Perpendicular bisector', group: 'Lines', wants: ['point', 'point'], how: 'Click two points.' },
  { id: 'anglebisector', name: 'Angle bisector', group: 'Lines', wants: ['point', 'point', 'point'], how: 'Click three points. The second one is the corner.' },
  { id: 'tangent', name: 'Tangents', group: 'Lines', wants: ['point', 'circle'], how: 'Click a point, then a circle.' },
  { id: 'circle', name: 'Circle by point', group: 'Circles and polygons', wants: ['point', 'point'], how: 'Click the centre, then a point on the circle.' },
  { id: 'radius', name: 'Circle by radius', group: 'Circles and polygons', wants: ['point'], ask: { label: 'Radius', or: '2' }, how: 'Fill in the radius, then click the centre.' },
  { id: 'circle3', name: 'Circle by 3 points', group: 'Circles and polygons', wants: ['point', 'point', 'point'], how: 'Click three points on the circle.' },
  { id: 'polygon', name: 'Polygon', group: 'Circles and polygons', wants: ['point', 'point', 'point'], many: true, how: 'Click the corners in order, then the first corner again.' },
  { id: 'regular', name: 'Regular polygon', group: 'Circles and polygons', wants: ['point', 'point'], ask: { label: 'Sides', or: '5', whole: true }, how: 'Fill in the number of sides, then click both ends of one side.' },
  { id: 'distance', name: 'Distance', group: 'Measure', wants: ['point', 'any'], how: 'Click a point, then another point, a line, a circle or a polygon.' },
  { id: 'angle', name: 'Angle', group: 'Measure', wants: ['point', 'point', 'point'], how: 'Click three points. The second one is the corner.' },
  { id: 'locus', name: 'Locus', group: 'Measure', wants: ['target', 'runner'], how: 'Click the point that draws, then the point that travels on a line, circle or polygon.' },
  { id: 'reflect', name: 'Reflect', group: 'Move and copy', wants: ['any', 'mirror'], how: 'Click an object, then a mirror line or a point.' },
  { id: 'rotate', name: 'Rotate', group: 'Move and copy', wants: ['any', 'point'], ask: { label: 'Angle in degrees', or: '60' }, how: 'Fill in the angle, then click an object and the centre. A positive angle turns to the left.' },
  { id: 'translate', name: 'Translate', group: 'Move and copy', wants: ['any', 'vector'], how: 'Click an object, then a vector or a segment.' },
  { id: 'dilate', name: 'Enlarge', group: 'Move and copy', wants: ['any', 'point'], ask: { label: 'Factor', or: '2' }, how: 'Fill in the factor, then click an object and the centre.' },
]
export function fits(want: Want, s: Shape | null | undefined, o?: Obj): boolean {
  if (!s) return false
  switch (want) {
    case 'point': case 'target': return s.t === 'point'
    case 'runner': return s.t === 'point' && o?.kind === 'on'
    case 'line': return s.t === 'line'
    case 'circle': return s.t === 'circle'
    case 'curve': return s.t === 'line' || s.t === 'circle' || s.t === 'poly'
    case 'mirror': return s.t === 'line' || s.t === 'point'
    case 'vector': return s.t === 'line' && Number.isFinite(s.hi)
    case 'any': return s.t !== 'angle'
  }
}
const IS: Record<Want, string> = { point: 'a point', target: 'a point', runner: 'a point that lies on a line, circle or polygon', line: 'a line', circle: 'a circle', curve: 'a line, circle or polygon', mirror: 'a line or a point', vector: 'a vector or a segment', any: 'a point, line, circle or polygon' }
export const wanted = (w: Want) => IS[w]
const POINTS: Kind[] = ['point', 'on', 'midpoint', 'meet', 'corner'], COPIES: Kind[] = ['reflect', 'rotate', 'translate', 'dilate']
export const MAX_OBJECTS = 300

/** Adds objects to a copy of a figure. The names follow the custom of geometry: A for points, a for lines, α for angles. */
export class Builder {
  readonly figure: Obj[]
  constructor(figure: Obj[]) { this.figure = [...figure] }
  get shapes() { return shapes(this.figure) }
  find(name: string) { return this.figure.find(o => o.name === name) }
  private name(set: string): string { for (let k = 0; ; k++) for (const c of set) { const n = k ? `${c}${k}` : c; if (!this.find(n)) return n } }
  add(kind: Kind, of: number[], v?: number[], name?: string): Obj {
    if (this.figure.length >= MAX_OBJECTS) throw new MathError(`A figure can have up to ${MAX_OBJECTS} objects`)
    if (name && this.find(name)) throw new MathError(`${name} is already in the figure. Choose another name.`)
    const same = !name && kind !== 'point' && kind !== 'on' ? this.figure.find(o => o.kind === kind && o.of.join() === of.join() && (o.v ?? []).join() === (v ?? []).join()) : undefined
    if (same) return same
    const id = Math.max(0, ...this.figure.map(o => o.id)) + 1, first = this.shapes.get(of[0])
    const point = POINTS.includes(kind) || (COPIES.includes(kind) && first?.t === 'point'), curve = !point && (['circle', 'radius', 'circle3'].includes(kind) || (COPIES.includes(kind) && first?.t === 'circle')), color = point ? (kind === 'point' || kind === 'on' ? 0 : 4) : curve ? 1 : kind === 'angle' ? 3 : ['polygon', 'regular'].includes(kind) || (COPIES.includes(kind) && first?.t === 'poly') ? 2 : kind === 'locus' ? 5 : 0
    const o: Obj = { id, kind, of, name: name ?? this.name(point ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' : kind === 'angle' ? 'αβγδεζηθ' : curve ? 'cdkpqr' : ['polygon', 'regular'].includes(kind) ? 'PQRST'.toLowerCase() : 'abfghjlmnstuvw'), color, ...(v ? { v } : {}), ...(kind === 'angle' || kind === 'distance' ? { label: 'value' as const } : {}) }
    if (!point && this.nameTaken(o.name)) o.name = this.name('abcdfghjklmnpqrstuvw')
    this.figure.push(o)
    return o
  }
  private nameTaken(n: string) { return this.figure.some(o => o.name === n) }
  /** Uses a tool on objects that are already there. Gives the new objects. */
  use(tool: string, of: number[], v?: number, name?: string): Obj[] {
    const t = GEO_TOOLS.find(q => q.id === tool)
    if (!t) throw new MathError(`There is no tool called "${tool}"`)
    if (of.length < t.wants.length || (!t.many && of.length > t.wants.length)) throw new MathError(`${t.name} needs ${t.wants.length}${t.many ? ' or more' : ''} object${t.wants.length > 1 ? 's' : ''}`)
    const now = this.shapes, obj = (i: number) => this.figure.find(o => o.id === i)
    of.forEach((i, k) => { const w = t.wants[Math.min(k, t.wants.length - 1)]; if (!fits(w, now.get(i), obj(i))) throw new MathError(now.get(i) === null ? `${obj(i)?.name} does not exist at the moment` : `${t.name} needs ${IS[w]} here`) })
    if (new Set(of).size < of.length) throw new MathError('Choose different objects')
    if (t.ask) { if (v === undefined || !Number.isFinite(v)) throw new MathError(`Enter a number for ${t.ask.label.toLowerCase()}`); if (tool === 'radius' && v <= 0) throw new MathError('The radius must be larger than 0'); if (tool === 'regular' && (!Number.isInteger(v) || v < 3 || v > 60)) throw new MathError('The number of sides must be a whole number from 3 to 60'); if (tool === 'dilate' && !v) throw new MathError('The factor cannot be 0') }
    const [a, b] = of, made: Obj[] = []
    if (tool === 'meet') {
      const n = this.crossings(a, b)
      if (!n.length) throw new MathError(`${obj(a)!.name} and ${obj(b)!.name} do not cross at the moment`)
      n.forEach((k, i) => made.push(this.add('meet', [a, b], [k], i ? undefined : name)))
    } else if (tool === 'tangent') {
      for (const k of [0, 1]) if (shapeOf({ id: 0, kind: 'tangent', name: '', of, v: [k], color: 0 }, i => now.get(i) ?? null)) made.push(this.add('tangent', of, [k], k ? undefined : name))
      if (!made.length) throw new MathError('The point lies inside the circle, so there is no tangent')
    } else if (tool === 'locus') {
      if (!descendants(this.figure, b).has(a)) throw new MathError(`${obj(a)!.name} does not move when ${obj(b)!.name} moves`)
      made.push(this.add('locus', of, undefined, name))
    } else {
      made.push(this.add(tool as Kind, of, t.ask ? [v!] : undefined, name))
      if (tool === 'regular') for (let i = 2; i < v!; i++) made.push(this.add('corner', [made[0].id], [i]))
      if (COPIES.includes(tool as Kind)) { const s = this.shapes.get(made[0].id); if (s?.t === 'poly' && s.p.length <= 12) s.p.forEach((_, i) => made.push(this.add('corner', [made[0].id], [i]))) }
    }
    return made
  }
  /** The numbers of the crossings of two objects that exist now, without places that are listed twice. */
  crossings(a: number, b: number): number[] {
    const m = this.shapes, s = m.get(a), t = m.get(b), p = s && t ? meets(s, t) : []
    return p.flatMap((q, i) => (q && !p.slice(0, i).some(r => r && dist(q, r) <= tiny(...q) * 10) ? [i] : []))
  }
  /** Reads one typed line, such as A = (1, 2) or circle(A, 3). `number` reads a number or formula. */
  type(line: string, number: (t: string) => number): Obj[] {
    const m = /^\s*(?:([A-Za-zα-ω]\d*)\s*=\s*)?([a-z]\w*)?\s*\((.*)\)\s*$/i.exec(line)
    if (!m) throw new MathError('Write for example A = (1, 2), segment(A, B) or circle(A, 3)', 'syntax')
    const [, name, word, inner] = m, parts: string[] = []
    let depth = 0, from = 0
    for (let i = 0; i <= inner.length; i++) { const c = inner[i]; if (c === undefined || (c === ',' && !depth)) { parts.push(inner.slice(from, i).trim()); from = i + 1 } else if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth-- }
    const num = (t: string) => { const v = number(t); if (!Number.isFinite(v)) throw new MathError(`${t || 'An empty place'} is not a number or an object of this figure`); return v }
    if (!word || (word.toLowerCase() === 'point' && parts.length === 2)) { if (parts.length !== 2) throw new MathError('A point has two coordinates: (1, 2)'); return [this.add('point', [], parts.map(num), name)] }
    const low = word.toLowerCase(), alias: Record<string, string> = { intersection: 'meet', intersect: 'meet', mid: 'midpoint', perp: 'perpendicular', enlarge: 'dilate', scale: 'dilate', triangle: 'polygon', mirror: 'reflect', tangents: 'tangent' }
    let id = alias[low] ?? low, v: number | undefined
    const start = this.figure.length, object = (t: string): number => { const o = this.find(t); if (o) return o.id; if (/^\(.*\)$/.test(t)) return this.type(t, number)[0].id; throw new MathError(`There is no object called ${t || '(nothing)'} in the figure`) }
    if (id === 'on') { if (parts.length < 1 || parts.length > 2) throw new MathError('Write on(c) or on(c, 0.5)'); const o = object(parts[0]), s = this.shapes.get(o); if (!fits('curve', s)) throw new MathError('A point can lie on a line, circle or polygon'); return [this.add('on', [o], [parts[1] === undefined ? travel(s!, 0.3) : num(parts[1])], name)] }
    // circle( ) stands for three tools
    if (id === 'circle' && parts.length === 3) id = 'circle3'
    else if (id === 'circle' && parts.length === 2 && !this.find(parts[1]) && !/^\(.*,.*\)$/.test(parts[1])) id = 'radius'
    const t = GEO_TOOLS.find(q => q.id === id)
    if (!t) throw new MathError(`"${word}" is not a tool. Try ${GEO_TOOLS.slice(3, 7).map(q => q.id).join(', ')}, circle or polygon.`)
    if (t.ask) { if (parts.length !== t.wants.length + 1) throw new MathError(`${id === 'radius' ? 'circle' : id}( ) ends with a number: ${t.ask.label.toLowerCase()}`); v = num(parts.pop()!) }
    try { return this.use(id, parts.map(object), v, name) } catch (e) { this.figure.length = start; throw e }
  }
}

/** Ready-made figures, written as the lines that a person could type. A line with ~ makes a helper that stays hidden. */
export const FIGURES: { name: string; about: string; lines: string[] }[] = [
  { name: 'Circle around a triangle', about: 'The perpendicular bisectors of the sides meet at the centre of the circle.', lines: ['A = (-4, -2)', 'B = (4, -2)', 'C = (1, 4)', 'p = polygon(A, B, C)', 'a = bisector(A, B)', 'b = bisector(B, C)', 'O = meet(a, b)', 'c = circle(O, A)'] },
  { name: 'Circle inside a triangle', about: 'The angle bisectors meet at the centre of the circle that touches all sides.', lines: ['A = (-4, -3)', 'B = (5, -2)', 'C = (0, 4)', 'p = polygon(A, B, C)', 'a = anglebisector(B, A, C)', 'b = anglebisector(A, B, C)', 'I = meet(a, b)', '~s = segment(A, B)', '~h = perpendicular(I, s)', 'T = meet(h, s)', 'c = circle(I, T)'] },
  { name: 'Medians and centroid', about: 'The medians meet at one point, which divides each of them 2 to 1.', lines: ['A = (-4, -3)', 'B = (5, -2)', 'C = (0, 4)', 'p = polygon(A, B, C)', 'D = midpoint(B, C)', 'E = midpoint(A, C)', 'F = midpoint(A, B)', 'a = segment(A, D)', 'b = segment(B, E)', 'f = segment(C, F)', 'G = meet(a, b)'] },
  { name: 'Altitudes', about: 'The three altitudes meet at the orthocentre. Move C to get an obtuse triangle.', lines: ['A = (-4, -3)', 'B = (5, -3)', 'C = (1, 4)', 'p = polygon(A, B, C)', '~s = line(B, C)', '~t = line(A, C)', '~u = line(A, B)', 'a = perpendicular(A, s)', 'b = perpendicular(B, t)', 'f = perpendicular(C, u)', 'H = meet(a, b)'] },
  { name: 'Angle in a semicircle', about: 'Move C along the circle. The angle at C stays 90°, as the theorem of Thales says.', lines: ['A = (-4, 0)', 'B = (4, 0)', 'O = midpoint(A, B)', 'c = circle(O, A)', 'C = on(c, 1.1)', 'p = polygon(A, B, C)', 'α = angle(A, C, B)'] },
  { name: 'Theorem of Pythagoras', about: 'The two small squares together are as large as the big one. Move B or C.', lines: ['A = (0, 0)', 'B = (3, 0)', '~h = line(A, B)', '~k = perpendicular(A, h)', 'C = on(k, 4)', 'p = polygon(A, B, C)', 'q = regular(B, A, 4)', 'r = regular(A, C, 4)', 's = regular(C, B, 4)'] },
  { name: 'Parabola as a locus', about: 'Every point of the curve is as far from F as from the line d. Animate Q to see it drawn.', lines: ['F = (0, 1)', 'A = (-6, -1)', 'B = (6, -1)', 'd = segment(A, B)', 'Q = on(d, 0.7)', 'a = bisector(F, Q)', 'b = perpendicular(Q, d)', 'P = meet(a, b)', 'l = locus(P, Q)'] },
  { name: 'Ellipse as a locus', about: 'The bisector of FQ crosses the radius OQ on an ellipse with foci O and F.', lines: ['O = (-1.5, 0)', 'F = (1.5, 0)', 'c = circle(O, 5)', 'Q = on(c, 1)', 'a = bisector(F, Q)', 'r = segment(O, Q)', 'P = meet(a, r)', 'l = locus(P, Q)'] },
  { name: 'Reflect and rotate', about: 'Two reflections in lines that cross make a rotation by twice the angle between them.', lines: ['A = (1, 1)', 'B = (3, 1.5)', 'C = (2, 3)', 'p = polygon(A, B, C)', 'O = (0, 0)', 'M = (0.5, 4)', 'N = (-4, 3)', 'm = line(O, M)', 'n = line(O, N)', 'q = reflect(p, m)', 'r = reflect(q, n)', 'α = angle(M, O, N)'] },
]
export function ready(i: number): Obj[] {
  const b = new Builder([])
  for (const l of FIGURES[i].lines) { const hide = l[0] === '~', made = b.type(l.replace('~', ''), Number); if (hide) for (const o of made) b.figure[b.figure.findIndex(q => q.id === o.id)] = { ...o, hide: true } }
  if (FIGURES[i].name.includes('Pythagoras')) return b.figure.map(o => (o.kind === 'regular' ? { ...o, label: 'value' } : o))
  return b.figure
}
