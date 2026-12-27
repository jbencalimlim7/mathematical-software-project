import type { F } from './model'

export interface Mesh { positions: Float32Array; indices: Uint32Array; /** height or value per vertex, for colour */ values: Float32Array }
export type Box = [number, number, number, number, number, number]

/** Grid mesh of (u, v) -> (x, y, z). Cells with an undefined corner, or far outside the box, are left out. clip() in space.ts cuts the rest at the box. */
export function grid(p: (u: number, v: number) => [number, number, number], u0: number, u1: number, v0: number, v1: number, nu: number, nv: number, box: Box): Mesh {
  const pos = new Float32Array((nu + 1) * (nv + 1) * 3), val = new Float32Array((nu + 1) * (nv + 1)), idx: number[] = []
  const zl = box[5] - box[4], lo = box[4] - zl * 0.001, hi = box[5] + zl * 0.001
  const raw = new Float64Array((nu + 1) * (nv + 1))
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const [x, y, z] = p(u0 + ((u1 - u0) * i) / nu, v0 + ((v1 - v0) * j) / nv), k = j * (nu + 1) + i, ok = Number.isFinite(x + y + z)
    raw[k] = ok ? z : NaN
    pos[3 * k] = ok ? x : 0; pos[3 * k + 1] = ok ? y : 0; pos[3 * k + 2] = ok ? Math.max(lo - zl * 20, Math.min(hi + zl * 20, z)) : 0
    val[k] = ok ? Math.max(box[4], Math.min(box[5], z)) : 0
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 2, d = a + nu + 1
    for (const t of [[a, b, c], [a, c, d]]) {
      const z = t.map(k => raw[k])
      if (z.some(Number.isNaN) || z.every(v => v > hi) || z.every(v => v < lo)) continue
      // A triangle that spans the whole box joins two sides of a pole
      if (Math.max(...z) - Math.min(...z) > zl * 3) continue
      idx.push(...t)
    }
  }
  return { positions: pos, indices: new Uint32Array(idx), values: val }
}
const TETS = [[0, 5, 1, 6], [0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6], [0, 7, 4, 6], [0, 4, 5, 6]]
const CORNER = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]
/** Implicit surface f = 0 by marching tetrahedra, which has no ambiguous cases. */
export function isosurface(f: F, box: Box, n: number): Mesh {
  const [x0, x1, y0, y1, z0, z1] = box, s = n + 1, g = new Float64Array(s * s * s)
  const X = (i: number) => x0 + ((x1 - x0) * i) / n, Y = (j: number) => y0 + ((y1 - y0) * j) / n, W = (k: number) => z0 + ((z1 - z0) * k) / n
  for (let k = 0; k < s; k++) for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) { const v = f(X(i), Y(j), W(k)); g[(k * s + j) * s + i] = v === 0 ? 1e-300 : v }
  const pos: number[] = [], idx: number[] = [], seen = new Map<number, number>(), total = s * s * s
  const vert = (a: number, b: number) => {
    const key = a < b ? a * total + b : b * total + a, old = seen.get(key)
    if (old !== undefined) return old
    const t = g[a] / (g[a] - g[b]), p = (q: number) => [q % s, Math.floor(q / s) % s, Math.floor(q / (s * s))], A = p(a), B = p(b), id = pos.length / 3
    pos.push(X(A[0] + t * (B[0] - A[0])), Y(A[1] + t * (B[1] - A[1])), W(A[2] + t * (B[2] - A[2])))
    seen.set(key, id)
    return id
  }
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const c = CORNER.map(([a, b, d]) => ((k + d) * s + j + b) * s + i + a)
    let pos1 = 0, bad = false
    for (const q of c) { if (!Number.isFinite(g[q])) bad = true; if (g[q] > 0) pos1++ }
    if (bad || pos1 === 0 || pos1 === 8) continue
    for (const t of TETS) {
      const q = t.map(m => c[m]), a = q.filter(m => g[m] > 0), b = q.filter(m => g[m] <= 0)
      if (!a.length || !b.length) continue
      if (a.length === 1) idx.push(...b.map(m => vert(a[0], m)))
      else if (b.length === 1) idx.push(...a.map(m => vert(b[0], m)))
      else { const [p, r, u, w] = [vert(a[0], b[0]), vert(a[0], b[1]), vert(a[1], b[1]), vert(a[1], b[0])]; idx.push(p, r, u, p, u, w) }
    }
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx), values: new Float32Array(pos.filter((_, i) => i % 3 === 2)) }
}
/** Contour lines of f(x, y) at one level, as segments in x and y. */
export function contour(f: F, level: number, x0: number, x1: number, y0: number, y1: number, n: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [], g: number[][] = Array.from({ length: n + 1 }, (_, j) => Array.from({ length: n + 1 }, (_, i) => f(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * j) / n) - level))
  const dx = (x1 - x0) / n, dy = (y1 - y0) / n
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const q = [g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]]
    if (!q.every(Number.isFinite)) continue
    const at = [[0, 0], [1, 0], [1, 1], [0, 1]], p: [number, number][] = []
    for (let e = 0; e < 4; e++) { const a = q[e], b = q[(e + 1) % 4]; if (a > 0 !== b > 0) { const t = a / (a - b), A = at[e], B = at[(e + 1) % 4]; p.push([x0 + dx * (i + A[0] + t * (B[0] - A[0])), y0 + dy * (j + A[1] + t * (B[1] - A[1]))]) } }
    for (let e = 0; e + 1 < p.length; e += 2) out.push([...p[e], ...p[e + 1]])
  }
  return out
}
