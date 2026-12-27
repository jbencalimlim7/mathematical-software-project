/** Computational geometry in the plane, on ordinary numbers. Lists of places in, lists of indices or places out. */
export type P = [number, number]
export const cross = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
export const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1])
const span = (p: P[]) => Math.max(1e-300, ...p.map(q => Math.abs(q[0])), ...p.map(q => Math.abs(q[1])))
/** The corner points of the convex hull, against the clock (Andrew's monotone chain). */
export function hull(p: P[]): number[] {
  const o = p.map((_, i) => i).sort((a, b) => p[a][0] - p[b][0] || p[a][1] - p[b][1]).filter((v, i, l) => !i || dist(p[v], p[l[i - 1]]) > 0), e = 1e-13 * span(p) ** 2
  if (o.length < 3) return o
  const half = (l: number[]) => { const h: number[] = []; for (const v of l) { while (h.length > 1 && cross(p[h[h.length - 2]], p[h[h.length - 1]], p[v]) <= e) h.pop(); h.push(v) } h.pop(); return h }
  return [...half(o), ...half([...o].reverse())]
}
/** The closest pair, by halving the points again and again. */
export function closest(p: P[]): { a: number; b: number; d: number } {
  let best = { a: 0, b: 1, d: Infinity }; const see = (a: number, b: number) => { const d = dist(p[a], p[b]); if (d < best.d) best = { a: Math.min(a, b), b: Math.max(a, b), d } }
  const go = (x: number[]): number[] => {
    if (x.length < 4) { x.forEach((a, i) => x.slice(i + 1).forEach(b => see(a, b))); return [...x].sort((a, b) => p[a][1] - p[b][1]) }
    const m = x.length >> 1, mid = p[x[m]][0], l = go(x.slice(0, m)), r = go(x.slice(m)), y: number[] = []; let i = 0, j = 0
    while (i < l.length || j < r.length) y.push(j >= r.length || (i < l.length && p[l[i]][1] <= p[r[j]][1]) ? l[i++] : r[j++])
    const s = y.filter(v => Math.abs(p[v][0] - mid) < best.d); s.forEach((a, k) => { for (let q = k + 1; q < s.length && p[s[q]][1] - p[a][1] < best.d; q++) see(a, s[q]) }); return y
  }
  go(p.map((_, i) => i).sort((a, b) => p[a][0] - p[b][0])); return best
}
export function around(a: P, b: P, c: P): { c: P; r: number } | null {
  const bx = b[0] - a[0], by = b[1] - a[1], cx = c[0] - a[0], cy = c[1] - a[1], d = 2 * (bx * cy - by * cx), B = bx * bx + by * by, Q = cx * cx + cy * cy
  if (Math.abs(d) <= 1e-13 * Math.max(B, Q)) return null
  const u = (cy * B - by * Q) / d, v = (bx * Q - cx * B) / d; return { c: [a[0] + u, a[1] + v], r: Math.hypot(u, v) }
}
/** The smallest circle around all points (Welzl), with the points that hold it. */
export function smallestCircle(p: P[]): { c: P; r: number; on: number[] } {
  const two = (a: number, b: number) => ({ c: [(p[a][0] + p[b][0]) / 2, (p[a][1] + p[b][1]) / 2] as P, r: dist(p[a], p[b]) / 2, on: [a, b] }), out = (o: { c: P; r: number }, i: number) => dist(o.c, p[i]) > o.r * (1 + 1e-12) + 1e-300
  let o = { c: p[0], r: 0, on: [0] }
  for (let i = 1; i < p.length; i++) if (out(o, i)) { o = { c: p[i], r: 0, on: [i] }; for (let j = 0; j < i; j++) if (out(o, j)) { o = two(i, j); for (let k = 0; k < j; k++) if (out(o, k)) { const q = around(p[i], p[j], p[k]); if (q) o = { ...q, on: [i, j, k] } } } }
  return o
}
/** Delaunay triangles: no point lies inside the circle of any of them (Bowyer and Watson). Corners go against the clock. */
export function delaunay(p: P[]): [number, number, number][] {
  const h = hull(p); if (h.length < 3) return []
  const xs = p.map(q => q[0]), ys = p.map(q => q[1]), mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2, w = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)), n = p.length
  // Work around the middle, on a scale of 1. Corners n to n+2 stand for places infinitely far away.
  const q: P[] = p.map(([x, y]) => [(x - mx) / w, (y - my) / w]), far: P[] = [[-1, -0.6], [1, -0.6], [0, 1]]
  type T = [number, number, number]; let t: T[] = [[n, n + 1, n + 2]]
  const bad = ([a, b, c]: T, v: number): boolean => {
    const s = [a, b, c].filter(i => i >= n).length, P0 = q[v]
    if (s === 3) return true
    const r: T = a >= n && b < n ? [b, c, a] : b >= n && c < n ? [c, a, b] : [a, b, c]
    // One far corner: the circle has become the half plane on the outer side of the edge. Two: a half plane through the one near corner.
    if (s === 1) { const k = r[2] >= n ? r : r[1] >= n ? [r[2], r[0], r[1]] : [r[1], r[2], r[0]], c0 = cross(q[k[0]], q[k[1]], P0); return Math.abs(c0) < 1e-13 ? (P0[0] - q[k[0]][0]) * (P0[0] - q[k[1]][0]) + (P0[1] - q[k[0]][1]) * (P0[1] - q[k[1]][1]) < 0 : c0 > 0 }
    if (s === 2) { const i = r.find(z => z < n)!, f = r.filter(z => z >= n).map(z => far[z - n]), at = q[i], nx = f[1][1] - f[0][1], ny = f[0][0] - f[1][0], side = (f[0][0]) * nx + (f[0][1]) * ny; return ((P0[0] - at[0]) * nx + (P0[1] - at[1]) * ny) * side > 0 }
    const o = around(q[a], q[b], q[c]); return !o || dist(o.c, P0) < o.r * (1 - 1e-12)
  }
  for (const v of p.map((_, i) => i)) {
    if (p.findIndex(z => z[0] === p[v][0] && z[1] === p[v][1]) < v) continue
    const cut = t.filter(k => bad(k, v)), e = new Map<string, [number, number]>()
    for (const [a, b, c] of cut) for (const [i, j] of [[a, b], [b, c], [c, a]]) { if (e.has(`${j} ${i}`)) e.delete(`${j} ${i}`); else e.set(`${i} ${j}`, [i, j]) }
    const gone = new Set(cut); t = [...t.filter(k => !gone.has(k)), ...[...e.values()].map(([i, j]) => [i, j, v] as T)]
  }
  return t.filter(k => k.every(i => i < n) && cross(q[k[0]], q[k[1]], q[k[2]]) > 1e-13)
}
/** Keeps the part of a convex polygon where nx·x + ny·y ≤ c. */
export function cutHalf(poly: P[], nx: number, ny: number, c: number): P[] {
  const out: P[] = [], f = (q: P) => nx * q[0] + ny * q[1] - c
  poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length], u = f(a), v = f(b); if (u <= 0) out.push(a); if ((u < 0 && v > 0) || (u > 0 && v < 0)) { const s = u / (u - v); out.push([a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1])]) } }); return out
}
/** The Voronoi cell of each point inside a box: the places that are closer to it than to any other point. */
export const voronoi = (p: P[], [x0, y0, x1, y1]: [number, number, number, number]): P[][] => p.map((a, i) => p.reduce<P[]>((s, b, j) => (i === j || !s.length || (a[0] === b[0] && a[1] === b[1]) ? s : cutHalf(s, b[0] - a[0], b[1] - a[1], (b[0] ** 2 - a[0] ** 2 + b[1] ** 2 - a[1] ** 2) / 2)), [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]))
/** The area with a sign: above zero when the corners go against the clock. */
export const area = (p: P[]) => { const o = p[0]; return p.reduce((s, a, i) => s + cross(o, a, p[(i + 1) % p.length]), 0) / 2 }
export function centroid(p: P[]): P { const o = p[0]; let A = 0, x = 0, y = 0; p.forEach((a, i) => { const b = p[(i + 1) % p.length], k = cross(o, a, b); A += k; x += k * (a[0] + b[0] - 2 * o[0]); y += k * (a[1] + b[1] - 2 * o[1]) }); return [o[0] + x / (3 * A), o[1] + y / (3 * A)] }
/** Where two segments meet: a point, a shared piece, or nothing. */
export function segments(a: P, b: P, c: P, d: P): P[] {
  const k = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]), L = dist(a, b), M = dist(c, d), e = 1e-12
  if (Math.abs(k) > e * L * M) { const s = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / k, u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / k; return s >= -e && s <= 1 + e && u >= -e && u <= 1 + e ? [[a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1])]] : [] }
  if (!L || Math.abs(cross(a, b, c)) > e * L * Math.max(L, dist(a, c))) return []
  const w = (q: P) => ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / (L * L), lo = Math.max(0, Math.min(w(c), w(d))), hi = Math.min(1, Math.max(w(c), w(d))), at = (s: number): P => [a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1])]
  return hi < lo - e ? [] : hi - lo <= e ? [at(lo)] : [at(lo), at(hi)]
}
/** 1 inside, 0 on the border, -1 outside. Counts how often a ray to the right crosses the border. */
export function inside(q: P, p: P[]): 1 | 0 | -1 {
  let odd = false; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; if (segments(a, b, q, q).length || dist(a, q) + dist(q, b) - dist(a, b) <= 1e-13 * span([...p, q])) return 0; if (a[1] > q[1] !== b[1] > q[1] && q[0] < a[0] + ((q[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) odd = !odd }
  return odd ? 1 : -1
}
/** Pairs of sides that meet where they should not. */
export function tangles(p: P[]): [number, number, P][] { const n = p.length, out: [number, number, P][] = []; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const next = j === i + 1 || (i === 0 && j === n - 1), s = segments(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n]); if (next ? s.length > 1 : s.length) out.push([i, j, s[0]]) } return out }
/** Triangles that fill a simple polygon, by cutting off ears. */
export function ears(p: P[]): [number, number, number][] {
  const e = 1e-13 * span(p) ** 2; let l = p.map((_, i) => i); if (area(p) < 0) l.reverse(); const out: [number, number, number][] = []
  while (l.length > 3) {
    const k = l.findIndex((v, i) => { const a = l[(i + l.length - 1) % l.length], b = l[(i + 1) % l.length]; return cross(p[a], p[v], p[b]) > e && !l.some(q => q !== a && q !== v && q !== b && cross(p[a], p[v], p[q]) >= -e && cross(p[v], p[b], p[q]) >= -e && cross(p[b], p[a], p[q]) >= -e) })
    if (k < 0) { const flat = l.findIndex((v, i) => Math.abs(cross(p[l[(i + l.length - 1) % l.length]], p[v], p[l[(i + 1) % l.length]])) <= e); if (flat < 0) return []; l = l.filter((_, i) => i !== flat); continue }
    out.push([l[(k + l.length - 1) % l.length], l[k], l[(k + 1) % l.length]]); l = l.filter((_, i) => i !== k)
  }
  return cross(p[l[0]], p[l[1]], p[l[2]]) > e ? [...out, l as [number, number, number]] : out
}
/** The shared part of two simple polygons, as convex pieces. Both are cut into triangles first, so they may bend inwards. */
export function overlap(a: P[], b: P[]): P[][] {
  const tri = (p: P[]) => ears(p).map(t => t.map(i => p[i])), B = tri(b), e = 1e-13 * span([...a, ...b]) ** 2
  return tri(a).flatMap(s => B.flatMap(t => { const q = t.reduce<P[]>((poly, u, i) => { const v = t[(i + 1) % 3], nx = v[1] - u[1], ny = u[0] - v[0]; return poly.length ? cutHalf(poly, nx, ny, nx * u[0] + ny * u[1]) : poly }, s); return q.length > 2 && area(q) > e ? [q] : [] }))
}
export interface Cut { axis: 0 | 1; at: number; i: number; box: [number, number, number, number] }
/** A k-d tree: each point halves its box, by turns from left to right and from bottom to top. */
export function kdTree(p: P[], box: [number, number, number, number]): Cut[] {
  const out: Cut[] = [], go = (l: number[], axis: 0 | 1, b: [number, number, number, number]) => { if (!l.length) return; const s = [...l].sort((u, v) => p[u][axis] - p[v][axis]), m = s.length >> 1, at = p[s[m]][axis], lo = [...b] as typeof b, hi = [...b] as typeof b; lo[axis + 2] = at; hi[axis] = at; out.push({ axis, at, i: s[m], box: b }); go(s.slice(0, m), axis ? 0 : 1, lo); go(s.slice(m + 1), axis ? 0 : 1, hi) }
  go(p.map((_, i) => i), 0, box); return out
}
