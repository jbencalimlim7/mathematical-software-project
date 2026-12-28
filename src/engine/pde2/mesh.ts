import { MathError } from '../errors'
import { random } from '../numerical/types'

/** Shapes in the plane with holes, and triangles that fill them. The first loop is the outside. */
export type P = [number, number]
export type Loop = { kind: 'poly'; p: P[]; tags: string[] } | { kind: 'oval'; c: P; a: number; b: number; tag: string }
/** A boundary edge: two ends, the point in the middle, and the name of the side. */
export interface Edge { n: [number, number, number]; tag: string; loop: number }
/** Triangles with six points: the corners, then the middles of the sides 01, 12 and 20. The side of a triangle on a round edge is round as well. */
export interface Mesh { p: P[]; t: number[][]; edges: Edge[]; /** The first points are the corners of triangles. */ corners: number }
interface Raw { p: P[]; at: ([number, number] | null)[]; t: [number, number, number][]; e: [number, number][] }

const area2 = (a: P, b: P, c: P) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
export const size = (l: Loop) => (l.kind === 'oval' ? Math.PI * l.a * l.b : l.p.reduce((s, q, i) => { const w = l.p[(i + 1) % l.p.length]; return s + (q[0] * w[1] - w[0] * q[1]) / 2 }, 0))
const top = (l: Loop) => (l.kind === 'oval' ? 1 : l.p.length)
/** The point of a loop at a place from 0 to the number of its sides. */
export const spot = (l: Loop, s0: number): P => { const n = top(l), s = ((s0 % n) + n) % n; if (l.kind === 'oval') { const a = 2 * Math.PI * s; return [l.c[0] + l.a * Math.cos(a), l.c[1] + l.b * Math.sin(a)] } const i = Math.floor(s), f = s - i, a = l.p[i], b = l.p[(i + 1) % n]; return f ? [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])] : [a[0], a[1]] }
const mid = (l: Loop, a: number, b: number) => { const n = top(l); return ((b <= a ? b + n : b) + a) / 2 % n }
const tagOf = (l: Loop, s: number) => (l.kind === 'oval' ? l.tag : l.tags[Math.min(l.p.length - 1, Math.floor(s))])
export const outline = (l: Loop, n = 96): P[] => (l.kind === 'poly' ? l.p : Array.from({ length: n }, (_, i) => spot(l, i / n)))
export const inLoop = (l: Loop, [x, y]: P): boolean => { if (l.kind === 'oval') return ((x - l.c[0]) / l.a) ** 2 + ((y - l.c[1]) / l.b) ** 2 < 1; let on = false; for (let i = 0, j = l.p.length - 1; i < l.p.length; j = i++) { const a = l.p[i], b = l.p[j]; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) on = !on } return on }
export const inside = (s: Loop[], q: P) => inLoop(s[0], q) && !s.slice(1).some(l => inLoop(l, q))
const cross = (a: P, b: P, c: P, d: P) => { const s = (u: number) => Math.sign(Math.abs(u) < 1e-14 ? 0 : u), p = s(area2(a, b, c)), q = s(area2(a, b, d)), u = s(area2(c, d, a)), v = s(area2(c, d, b)); return p * q < 0 && u * v < 0 }
const gap = (q: P, a: P, b: P) => { const d = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1))); return Math.hypot(q[0] - a[0] - t * d[0], q[1] - a[1] - t * d[1]) }
/** Puts the loops in order and checks that they make a shape. */
export function checked(loops: Loop[]): Loop[] {
  const s = loops.map((l, i): Loop => { if (l.kind === 'oval') return l; const n = l.p.length, what = i ? `Hole ${i}` : 'The shape'; if (n < 3) throw new MathError(`${what} needs at least 3 corners`); if (n > 60) throw new MathError('Use at most 60 corners', 'limit'); const w = Math.max(...l.p.map(q => Math.hypot(q[0] - l.p[0][0], q[1] - l.p[0][1]))); l.p.forEach((q, k) => { const z = l.p[(k + 1) % n]; if (Math.hypot(q[0] - z[0], q[1] - z[1]) < 1e-6 * w) throw new MathError(`${what} has two corners at the same place`); for (let j = k + 1; j < n; j++) { const a = l.p[j], b = l.p[(j + 1) % n], next = j === k + 1 || (k === 0 && j === n - 1); if (!next && (cross(q, z, a, b) || gap(q, a, b) < 1e-9 * w || gap(a, q, z) < 1e-9 * w)) throw new MathError(`${what} crosses itself at sides ${k + 1} and ${j + 1}. Give the corners in order around the shape.`) } }); const A = size(l); if (!(Math.abs(A) > 1e-6 * w * w)) throw new MathError(`${what} has no area`); return A > 0 ? l : { ...l, p: [l.p[0], ...l.p.slice(1).reverse()], tags: [...l.tags].reverse() } })
  const out = s.map(l => outline(l, 200)); for (let i = 1; i < s.length; i++) { if (!out[i].every(q => inLoop(s[0], q))) throw new MathError(`Hole ${i} does not lie inside the shape`); for (let j = 0; j < i; j++) { const A = out[i], B = out[j]; if (A.some((q, k) => B.some((c, m) => cross(q, A[(k + 1) % A.length], c, B[(m + 1) % B.length])))) throw new MathError(j ? `Holes ${j} and ${i} cross each other` : `Hole ${i} crosses the edge of the shape`); if (j && (inLoop(s[j], A[0]) || inLoop(s[i], B[0]))) throw new MathError(`Holes ${j} and ${i} lie in each other`) } } return s
}

/** Delaunay triangles by adding one point after the other. */
function delaunay(p: P[]): [number, number, number][] {
  const n = p.length, xs = p.map(q => q[0]), ys = p.map(q => q[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0), q: P[] = [...p, [x0 - 20 * w, y0 - 20 * w], [x0 + 40 * w, y0 - 20 * w], [x0 - 20 * w, y0 + 40 * w]]
  type T = { v: [number, number, number]; x: number; y: number; r: number }; const make = (a: number, b: number, c: number): T => { const A = q[a], B = q[b], C = q[c], bx = B[0] - A[0], by = B[1] - A[1], cx = C[0] - A[0], cy = C[1] - A[1], d = 2 * (bx * cy - by * cx), u = (cy * (bx * bx + by * by) - by * (cx * cx + cy * cy)) / d, v = (bx * (cx * cx + cy * cy) - cx * (bx * bx + by * by)) / d; return { v: [a, b, c], x: A[0] + u, y: A[1] + v, r: u * u + v * v } }
  // The points come from left to right, so that finished triangles can be put away
  const order = p.map((_, i) => i).sort((a, b) => p[a][0] - p[b][0] || p[a][1] - p[b][1]), done: T[] = []; let open = [make(n, n + 1, n + 2)]
  for (const i of order) { const [x, y] = q[i], keep: T[] = [], hole = new Map<string, [number, number]>(); for (const t of open) { const dx = x - t.x, dy = y - t.y; if (dx > 0 && dx * dx > t.r * (1 + 1e-9)) { done.push(t); continue } if (dx * dx + dy * dy >= t.r * (1 - 1e-12)) { keep.push(t); continue } for (const [a, b] of [[t.v[0], t.v[1]], [t.v[1], t.v[2]], [t.v[2], t.v[0]]] as [number, number][]) { const back = `${b},${a}`; if (hole.has(back)) hole.delete(back); else hole.set(`${a},${b}`, [a, b]) } } for (const [a, b] of hole.values()) if (Math.abs(area2(q[a], q[b], q[i])) > 1e-14 * w * w) keep.push(make(a, b, i)); open = keep }
  return [...done, ...open].map(t => t.v).filter(v => v.every(k => k < n)).map(([a, b, c]) => (area2(p[a], p[b], p[c]) > 0 ? [a, b, c] : [a, c, b]))
}
/** Triangles of about the size h, and smaller ones beside small parts. */
function fill(s: Loop[], h: number): Raw {
  // Places on the loops, at even distances
  let marks = s.map((l, k): number[] => { if (l.kind === 'poly') return l.p.flatMap((a, i) => { const b = l.p[(i + 1) % l.p.length], m = Math.max(l.p.length < 5 || k ? 2 : 1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / h)); return Array.from({ length: m }, (_, j) => i + j / m) }); const N = 720, L = [0]; for (let i = 1; i <= N; i++) { const a = spot(l, (i - 1) / N), b = spot(l, i / N); L.push(L[i - 1] + Math.hypot(a[0] - b[0], a[1] - b[1])) } const m = Math.max(k ? 12 : 16, Math.round(L[N] / h)); let i = 0; return Array.from({ length: m }, (_, j) => { const g = (j * L[N]) / m; while (L[i + 1] < g) i++; return (i + (g - L[i]) / (L[i + 1] - L[i])) / N }) })
  const box = outline(s[0]), x0 = Math.min(...box.map(q => q[0])) - 1.6 * h, x1 = Math.max(...box.map(q => q[0])) + 1.6 * h, y0 = Math.min(...box.map(q => q[1])) - 1.6 * h, y1 = Math.max(...box.map(q => q[1])) + 1.6 * h, rnd = random(5)
  for (let round = 0; round < 14; round++) {
    const p: P[] = [], at: Raw['at'] = [], e: [number, number][] = [], len: number[] = []; marks.forEach((m, k) => { const from = p.length; m.forEach(q => { p.push(spot(s[k], q)); at.push([k, q]) }); m.forEach((_, i) => e.push([from + i, from + ((i + 1) % m.length)])) }); e.forEach(([a, b]) => { const d = Math.hypot(p[a][0] - p[b][0], p[a][1] - p[b][1]); len[a] = Math.min(len[a] ?? d, d); len[b] = Math.min(len[b] ?? d, d) }); const nb = p.length
    if (nb > 1200) throw new MathError('The shape has parts that are too narrow for this number of triangles. Make them wider.', 'limit')
    const want = ([x, y]: P) => { let v = h; for (let i = 0; i < nb; i++) v = Math.min(v, len[i] + 0.45 * Math.hypot(x - p[i][0], y - p[i][1])); return v }
    for (let lv = 0; lv < 7; lv++) { const g = h / 2 ** lv; if (lv && !len.some(v => v < g * 1.42)) break; if ((x1 - x0) * (y1 - y0) / g / g > 60000) break; for (let j = 0, y = y0; y <= y1; j++, y += g * 0.866) for (let x = x0 + (j % 2 ? g / 2 : 0); x <= x1; x += g) { const q: P = [x + (rnd() - 0.5) * 0.02 * g, y + (rnd() - 0.5) * 0.02 * g], v = want(q); if (lv ? v >= g * 1.42 || v < g * 0.71 : v < g * 0.71) continue; if (p.every(c => { const a = c[0] - q[0], b = c[1] - q[1]; return a * a + b * b > (0.68 * v) ** 2 })) { p.push(q); at.push(null) } } }
    if (p.length > 9000) throw new MathError('This shape needs too many triangles. Ask for fewer, or make small parts larger.', 'limit')
    const into = p.map((q, i) => i >= nb && inside(s, q)); let t = delaunay(p); const has = (tt: typeof t) => { const S = new Set<number>(); for (const [a, b, c] of tt) { S.add(a * 1e5 + b); S.add(b * 1e5 + c); S.add(c * 1e5 + a) } return S }
    let S = has(t); const lost = e.filter(([a, b]) => !S.has(a * 1e5 + b) || !S.has(b * 1e5 + a)); if (lost.length) { const cut = new Set(lost.map(q => q[0])); let i = 0; marks = marks.map((m, k) => m.flatMap((q, j) => (cut.has(i++) ? [q, mid(s[k], q, m[(j + 1) % m.length])] : [q])).sort((a, b) => a - b)); continue }
    // Move the inner points to the middle of their neighbors, for triangles with nearly equal sides
    for (let turn = 0; turn < 6; turn++) { const w = p.map(() => [0, 0, 0]); for (const v of t) { const A = Math.abs(area2(p[v[0]], p[v[1]], p[v[2]])), c = [(p[v[0]][0] + p[v[1]][0] + p[v[2]][0]) / 3, (p[v[0]][1] + p[v[1]][1] + p[v[2]][1]) / 3]; for (const k of v) { w[k][0] += A * c[0]; w[k][1] += A * c[1]; w[k][2] += A } } const old = p.map(q => [...q] as P); into.forEach((on, i) => { if (on && w[i][2]) p[i] = [w[i][0] / w[i][2], w[i][1] / w[i][2]] }); const u = delaunay(p), Q = has(u); if (e.some(([a, b]) => !Q.has(a * 1e5 + b) || !Q.has(b * 1e5 + a))) { old.forEach((q, i) => { p[i] = q }); break } t = u; S = Q }
    // Which triangles lie inside: start at the boundary edges, whose left side is inside for the first loop
    const left = new Map<number, number>(); t.forEach(([a, b, c], i) => { left.set(a * 1e5 + b, i); left.set(b * 1e5 + c, i); left.set(c * 1e5 + a, i) }); const wall = new Set(e.flatMap(([a, b]) => [a * 1e5 + b, b * 1e5 + a])), on = new Set<number>(), todo = e.map(([a, b]) => left.get(at[a]![0] ? b * 1e5 + a : a * 1e5 + b)!); while (todo.length) { const i = todo.pop()!; if (i === undefined || on.has(i)) continue; on.add(i); const v = t[i]; for (let k = 0; k < 3; k++) { const a = v[k], b = v[(k + 1) % 3]; if (!wall.has(a * 1e5 + b)) { const o = left.get(b * 1e5 + a); if (o !== undefined && !on.has(o)) todo.push(o) } } }
    const used = [...on].map(i => t[i]), name = new Map<number, number>(); for (let i = 0; i < nb; i++) name.set(i, i); const P2 = p.slice(0, nb), A2 = at.slice(0, nb); for (const v of used) for (const k of v) if (!name.has(k)) { name.set(k, P2.length); P2.push(p[k]); A2.push(null) } return { p: P2, at: A2, t: used.map(v => v.map(k => name.get(k)!) as [number, number, number]), e: e.map(([a, b]) => (at[a]![0] ? [b, a] : [a, b])) }
  }
  throw new MathError('The shape has corners or gaps that are too narrow for triangles. Make them wider.', 'limit')
}
const key = (a: number, b: number) => (a < b ? a * 1e6 + b : b * 1e6 + a)
/** Every triangle into four. New points on a round edge go onto the edge. */
function halves(s: Loop[], m: Raw): Raw {
  const p = m.p.slice(), at = m.at.slice(), made = new Map<number, number>(), rim = new Set(m.e.map(([a, b]) => key(a, b))), half = (a: number, b: number) => { const k = key(a, b); let i = made.get(k); if (i === undefined) { i = p.length; const on = rim.has(k) ? between(s, m, a, b) : null; p.push(on ? spot(s[on[0]], on[1]) : [(p[a][0] + p[b][0]) / 2, (p[a][1] + p[b][1]) / 2]); at.push(on); made.set(k, i) } return i }
  const t = m.t.flatMap(([a, b, c]): [number, number, number][] => { const d = half(a, b), f = half(b, c), g = half(c, a); return [[a, d, g], [d, b, f], [g, f, c], [d, f, g]] }); return { p, at, t, e: m.e.flatMap(([a, b]): [number, number][] => { const c = half(a, b); return [[a, c], [c, b]] }) }
}
/** The place in the middle of a boundary edge. The holes run the other way round. */
const between = (s: Loop[], m: Raw, a: number, b: number): [number, number] => { const [k, u] = m.at[a]!, v = m.at[b]![1], n = top(s[k]), d = (((v - u) % n) + n) % n; return d <= n / 2 ? [k, mid(s[k], u, v)] : [k, mid(s[k], v, u)] }
function six(s: Loop[], m: Raw): Mesh {
  const p = m.p.slice(), made = new Map<number, number>(), rim = new Set(m.e.map(([a, b]) => key(a, b))), half = (a: number, b: number) => { const k = key(a, b); let i = made.get(k); if (i === undefined) { i = p.length; const on = rim.has(k) ? between(s, m, a, b) : null; p.push(on ? spot(s[on[0]], on[1]) : [(p[a][0] + p[b][0]) / 2, (p[a][1] + p[b][1]) / 2]); made.set(k, i) } return i }
  const t = m.t.map(([a, b, c]) => [a, b, c, half(a, b), half(b, c), half(c, a)]); return { p, t, corners: m.p.length, edges: m.e.map(([a, b]) => { const [k, q] = between(s, m, a, b); return { n: [a, b, half(a, b)], tag: tagOf(s[k], q), loop: k } }) }
}
/** Three meshes: one with about `n` triangles, one with a quarter of them, and one with a quarter of these. Point k of a coarser mesh is point k of the finer one as well. */
export function meshes(s: Loop[], n: number): [fine: Mesh, coarse: Mesh, rough: Mesh] {
  const A = Math.abs(size(s[0])) - s.slice(1).reduce((t, l) => t + Math.abs(size(l)), 0), h = Math.sqrt(A / (0.433 * Math.max(6, n / 16))), a = fill(s, h), b = halves(s, a), fine = six(s, halves(s, b)), coarse = six(s, b)
  if (fine.t.length > 14000) throw new MathError('This shape needs too many triangles, because it has small or narrow parts. Ask for fewer triangles.', 'limit')
  return [fine, coarse, six(s, a)]
}
