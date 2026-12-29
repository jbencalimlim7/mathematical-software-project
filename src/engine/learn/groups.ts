import { MathError } from '../errors'
import { dist2 } from './data'

/** Principal directions of a symmetric matrix, by the rotations of Jacobi. Columns of `V` belong to the values in `L`, largest first. */
export function eigen(S: number[][]): { L: number[]; V: number[][] } {
  const n = S.length, A = S.map(r => r.slice()), V = S.map((_, i) => S.map((_, j): number => (i === j ? 1 : 0)))
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0, all = 0; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { all += A[i][j] ** 2; if (i !== j) off += A[i][j] ** 2 } if (off <= 1e-30 * all) break
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) { if (Math.abs(A[p][q]) < 1e-300) continue; const t0 = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(t0 || 1) / (Math.abs(t0) + Math.sqrt(t0 * t0 + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c; for (let k = 0; k < n; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = c * a - s * b; A[k][q] = s * a + c * b } for (let k = 0; k < n; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = c * a - s * b; A[q][k] = s * a + c * b } for (let k = 0; k < n; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - s * b; V[k][q] = s * a + c * b } }
  }
  const o = A.map((_, i) => i).sort((a, b) => A[b][b] - A[a][a]), vs = o.map(j => { const v = V.map(r => r[j]), m = v.reduce((a, b) => (Math.abs(b) > Math.abs(a) + 1e-12 ? b : a), 0); return m < 0 ? v.map(q => -q) : v })
  return { L: o.map(i => Math.max(0, A[i][i])), V: S.map((_, i) => vs.map(v => v[i])) }
}
/** Principal components: the directions in which the rows differ most. The columns must already be centered. */
export function parts(Z: number[][]) { const n = Z.length, p = Z[0].length, S = Array.from({ length: p }, (_, a) => Array.from({ length: p }, (_, b) => { let s = 0; for (const z of Z) s += z[a] * z[b]; return s / (n - 1) })), e = eigen(S); return { ...e, scores: Z.map(z => e.L.map((_, k) => { let s = 0; for (let j = 0; j < p; j++) s += z[j] * e.V[j][k]; return s })) } }
/** Moves k centers until every row belongs to the nearest one. The best of several starts counts. */
export function kmeans(X: number[][], k: number, rnd: () => number, starts = 25) {
  let best: { g: number[]; centers: number[][]; within: number; rounds: number } | null = null
  for (let s = 0; s < starts; s++) {
    const C = [X[Math.floor(rnd() * X.length)].slice()], d = X.map(x => dist2(x, C[0]))
    while (C.length < k) { const all = d.reduce((a, b) => a + b, 0); let u = rnd() * all, i = 0; while (i < X.length - 1 && (u -= d[i]) > 0) i++; C.push(X[i].slice()); X.forEach((x, q) => { d[q] = Math.min(d[q], dist2(x, C[C.length - 1])) }) }
    const g = X.map(() => -1); let rounds = 0
    for (; rounds < 300; rounds++) {
      let moved = false; X.forEach((x, i) => { let b = 0, bd = Infinity; for (let c = 0; c < k; c++) { const q = dist2(x, C[c]); if (q < bd) { bd = q; b = c } } if (g[i] !== b) { g[i] = b; moved = true } }); if (!moved) break
      for (let c = 0; c < k; c++) { const R = X.filter((_, i) => g[i] === c); if (R.length) C[c] = R[0].map((_, j) => R.reduce((a, x) => a + x[j], 0) / R.length) }
    }
    // Single rows change sides as long as that makes the total smaller
    const size = C.map((_, c) => g.filter(q => q === c).length); for (let again = 0, go = true; go && again < 50; again++) { go = false; X.forEach((x, i) => { const a = g[i], na = size[a]; if (na < 2) return; const lose = (na / (na - 1)) * dist2(x, C[a]); let b = a, bd = lose * (1 - 1e-12); for (let c = 0; c < k; c++) if (c !== a) { const q = (size[c] / (size[c] + 1)) * dist2(x, C[c]); if (q < bd) { bd = q; b = c } } if (b !== a) { C[a] = C[a].map((v, j) => v - (x[j] - v) / (na - 1)); C[b] = C[b].map((v, j) => v + (x[j] - v) / (size[b] + 1)); size[a]--; size[b]++; g[i] = b; go = true } }) }
    const within = X.reduce((a, x, i) => a + dist2(x, C[g[i]]), 0); if (!best || within < best.within - 1e-12) best = { g, centers: C, within, rounds }
  }
  return best!
}
export type Link = 'ward' | 'average' | 'complete' | 'single'
export interface Join { a: number; b: number; h: number; n: number }
/** Joins the two nearest groups again and again. Rows are 0 to n−1, and join k makes the group n + k. */
export function joins(X: number[][], how: Link): Join[] {
  const n = X.length; if (n > 500) throw new MathError('Joining step by step takes at most 500 rows. Use k-means or DBSCAN for more.', 'limit')
  const D = X.map(x => Float64Array.from(X, y => (how === 'ward' ? dist2(x, y) : Math.sqrt(dist2(x, y))))), id = X.map((_, i) => i), size = X.map(() => 1), on = X.map(() => true), out: Join[] = []
  for (let s = 0; s < n - 1; s++) {
    let a = -1, b = -1, m = Infinity; for (let i = 0; i < n; i++) if (on[i]) for (let j = i + 1; j < n; j++) if (on[j] && D[i][j] < m) { m = D[i][j]; a = i; b = j }
    out.push({ a: id[a], b: id[b], h: how === 'ward' ? Math.sqrt(m) : m, n: size[a] + size[b] })
    for (let k = 0; k < n; k++) if (on[k] && k !== a && k !== b) { const p = D[a][k], q = D[b][k], v = how === 'single' ? Math.min(p, q) : how === 'complete' ? Math.max(p, q) : how === 'average' ? (size[a] * p + size[b] * q) / (size[a] + size[b]) : ((size[a] + size[k]) * p + (size[b] + size[k]) * q - size[k] * m) / (size[a] + size[b] + size[k]); D[a][k] = D[k][a] = v }
    on[b] = false; size[a] += size[b]; id[a] = n + s
  }
  return out
}
/** Numbers groups from 0 by the first row in which they appear. */
export const renumber = (g: number[]) => { const m = new Map<number, number>(); return g.map(v => { if (v < 0) return -1; if (!m.has(v)) m.set(v, m.size); return m.get(v)! }) }
export function cutTree(J: Join[], n: number, k: number): number[] { const up = Array.from({ length: 2 * n }, (_, i) => i), find = (i: number): number => { while (up[i] !== i) i = up[i]; return i }; J.slice(0, n - k).forEach((q, s) => { up[find(q.a)] = n + s; up[find(q.b)] = n + s }); return renumber(Array.from({ length: n }, (_, i) => find(i))) }
/** Groups of places that lie close together. Rows with few neighbors belong to none, and get −1. */
export function dbscan(X: number[][], eps: number, least: number) {
  const n = X.length, e2 = eps * eps * (1 + 1e-12), near = X.map(x => { const l: number[] = []; X.forEach((y, j) => { if (dist2(x, y) <= e2) l.push(j) }); return l }), core = near.map(l => l.length >= least), g = Array<number>(n).fill(-1); let c = 0
  for (let i = 0; i < n; i++) if (core[i] && g[i] < 0) { const todo = [i]; g[i] = c; while (todo.length) { const q = todo.pop()!; for (const j of near[q]) if (g[j] < 0) { g[j] = c; if (core[j]) todo.push(j) } } c++ }
  return { g, core, k: c }
}
/** The distance to the m-th nearest row, counted with the row itself, in rising order. */
export const reach = (X: number[][], m: number) => X.map(x => X.map(y => dist2(x, y)).sort((a, b) => a - b)[Math.min(m, X.length) - 1]).map(Math.sqrt).sort((a, b) => a - b)
/** The place where a rising curve bends most: the point farthest below the straight line between its ends. */
export function bend(v: number[]): number { const n = v.length; let b = 0, m = -1; for (let i = 0; i < n; i++) { const d = v[0] + ((v[n - 1] - v[0]) * i) / (n - 1) - v[i]; if (d > m) { m = d; b = i } } return v[b] }
/** How well each row fits its own group and not the next one, from −1 to 1. */
export function silhouette(X: number[][], g: number[]): number[] { const k = Math.max(...g) + 1, size = Array<number>(k).fill(0); g.forEach(c => { if (c >= 0) size[c]++ }); return X.map((x, i) => { if (g[i] < 0 || size[g[i]] < 2) return 0; const s = Array<number>(k).fill(0); X.forEach((y, j) => { if (g[j] >= 0) s[g[j]] += Math.sqrt(dist2(x, y)) }); const a = s[g[i]] / (size[g[i]] - 1), b = Math.min(...s.map((v, c) => (c === g[i] || !size[c] ? Infinity : v / size[c]))); return Number.isFinite(b) && Math.max(a, b) > 0 ? (b - a) / Math.max(a, b) : 0 }) }
/** Agreement of two ways to group, corrected for chance: 1 is the same, and 0 is what chance gives. */
export function agree(a: number[], b: number[]): number { const c2 = (n: number) => (n * (n - 1)) / 2, t = new Map<string, number>(), p = new Map<number, number>(), q = new Map<number, number>(), add = <K>(m: Map<K, number>, k: K) => m.set(k, (m.get(k) ?? 0) + 1); a.forEach((v, i) => { add(t, `${v},${b[i]}`); add(p, v); add(q, b[i]) }); const s = (m: Map<unknown, number>) => [...m.values()].reduce((x, y) => x + c2(y), 0), x = s(p), y = s(q), e = (x * y) / c2(a.length), top = (x + y) / 2 - e; return top ? (s(t) - e) / top : 1 }
