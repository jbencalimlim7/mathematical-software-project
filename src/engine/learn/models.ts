import { MathError } from '../errors'
import { linear } from '../numerical/types'
import { dist2, scaleOf } from './data'

/** A trained method. For classes, `scores` has one value for each class, and the largest one wins. For numbers it has one value. */
export interface Model { scores: (x: number[]) => number[]; /** How the training went. */ loss?: number[]; tree?: Node; /** The share of wrong rows, or the average square, on the rows that each tree did not see. */ unseen?: number; vectors?: number; weights?: number[][] }
export type Kind = 'knn' | 'bayes' | 'line' | 'tree' | 'forest' | 'svm' | 'net'
export interface Ways { k: number; weigh: boolean; depth: number; leaf: number; trees: number; C: number; kernel: 'rbf' | 'linear' | 'poly'; gamma: number; layers: number[]; rounds: number; penalty: number }
export const top = (s: number[]) => { let b = 0; for (let i = 1; i < s.length; i++) if (s[i] > s[b]) b = i; return b }
export interface Node { n: number; /** The share of each class, or the average. */ v: number[]; j?: number; at?: number; gain?: number; a?: Node; b?: Node }
const sigma = (v: number[]) => { const m = Math.max(...v), e = v.map(q => Math.exp(q - m)), s = e.reduce((a, b) => a + b, 0); return e.map(q => q / s) }

function knn(X: number[][], y: number[], K: number, w: Ways): Model {
  const sc = scaleOf(X), Z = X.map(sc.to), k = Math.min(w.k, X.length)
  return { scores: x => {
    const z = sc.to(x), near: [number, number][] = []
    for (let i = 0; i < Z.length; i++) { const d = dist2(z, Z[i]); if (near.length < k || d < near[near.length - 1][0]) { let p = near.length; while (p && near[p - 1][0] > d) p--; near.splice(p, 0, [d, i]); if (near.length > k) near.pop() } }
    const u = near.map(([d]) => (w.weigh ? 1 / (Math.sqrt(d) + 1e-9) : 1)), all = u.reduce((a, b) => a + b, 0)
    if (!K) return [near.reduce((s, [, i], q) => s + u[q] * y[i], 0) / all]
    // Equal votes go to the class of the nearest neighbor
    const out = Array<number>(K).fill(0); near.forEach(([, i], q) => { out[y[i]] += u[q] / all + 1e-9 / (q + 1) }); return out
  } }
}
function bayes(X: number[][], y: number[], K: number): Model {
  const p = X[0].length, wide = scaleOf(X).s, g = Array.from({ length: K }, (_, c) => { const R = X.filter((_, i) => y[i] === c); if (!R.length) return null; const q = scaleOf(R); return { prior: Math.log(R.length / X.length), m: q.m, v: q.m.map((_, j) => Math.max(1e-9 * wide[j] ** 2, R.reduce((s, x) => s + (x[j] - q.m[j]) ** 2, 0) / Math.max(1, R.length - 1))) } })
  return { scores: x => { const l = g.map(q => { if (!q) return -1e300; let s = q.prior; for (let j = 0; j < p; j++) s -= 0.5 * Math.log(2 * Math.PI * q.v[j]) + (x[j] - q.m[j]) ** 2 / (2 * q.v[j]); return s }); return sigma(l) } }
}
/** Straight borders: logistic regression with several classes, or a line for numbers. The penalty keeps the weights finite. */
function line(X: number[][], y: number[], K: number, w: Ways): Model {
  const sc = scaleOf(X), Z = X.map(x => [1, ...sc.to(x)]), p = Z[0].length, n = Z.length
  if (!K) {
    const A = Array.from({ length: p }, () => Array<number>(p).fill(0)), b = Array<number>(p).fill(0)
    Z.forEach((z, i) => { for (let a = 0; a < p; a++) { b[a] += z[a] * y[i]; for (let c = 0; c < p; c++) A[a][c] += z[a] * z[c] } }); for (let a = 1; a < p; a++) A[a][a] += w.penalty + 1e-9 * n
    const t = linear(A, b); if (!t) throw new MathError('The weights could not be found. Is one column a copy of another?')
    const real = t.slice(1).map((v, j) => v / sc.s[j]); return { scores: x => { const z = sc.to(x); return [t[0] + z.reduce((s, v, j) => s + v * t[j + 1], 0)] }, weights: [[t[0] - real.reduce((s, v, j) => s + v * sc.m[j], 0), ...real]] }
  }
  const q = (K - 1) * p; if (q > 200) throw new MathError('This has too many classes and columns together', 'limit')
  const lam = Math.max(w.penalty, 1e-6); let t = Array<number>(q).fill(0)
  const P = (u: number[], z: number[]) => { const l = [0]; for (let c = 0; c < K - 1; c++) { let s = 0; for (let a = 0; a < p; a++) s += u[c * p + a] * z[a]; l.push(s) } return sigma(l) }
  const cost = (u: number[]) => { let s = 0; Z.forEach((z, i) => { s -= Math.log(Math.max(1e-300, P(u, z)[y[i]])) }); u.forEach((v, i) => { if (i % p) s += (lam / 2) * v * v }); return s }
  let now = cost(t)
  for (let it = 0; it < 60; it++) {
    const g = Array<number>(q).fill(0), H = Array.from({ length: q }, () => Array<number>(q).fill(0))
    Z.forEach((z, i) => { const pr = P(t, z); for (let c = 0; c < K - 1; c++) { const e = pr[c + 1] - (y[i] === c + 1 ? 1 : 0); for (let a = 0; a < p; a++) { g[c * p + a] += e * z[a]; for (let d = 0; d < K - 1; d++) { const h = pr[c + 1] * ((c === d ? 1 : 0) - pr[d + 1]) * z[a]; for (let b = 0; b < p; b++) H[c * p + a][d * p + b] += h * z[b] } } } })
    for (let i = 0; i < q; i++) { if (i % p) { g[i] += lam * t[i]; H[i][i] += lam } H[i][i] += 1e-10 }
    const s = linear(H, g); if (!s) break
    let h = 1, u = t, c = now; for (; h > 1e-6; h /= 2) { u = t.map((v, i) => v - h * s[i]); c = cost(u); if (c <= now) break } if (h <= 1e-6) break
    const gain = now - c; t = u; now = c; if (gain < 1e-10 * (1 + now)) break
  }
  return { scores: x => P(t, [1, ...sc.to(x)]), weights: Array.from({ length: K - 1 }, (_, c) => { const u = t.slice(c * p, c * p + p), real = u.slice(1).map((v, j) => v / sc.s[j]); return [u[0] - real.reduce((s, v, j) => s + v * sc.m[j], 0), ...real] }) }
}
/** One decision tree. Each question is the one that makes the two sides purest (Gini), or closest to their averages. */
function grow(X: number[][], y: number[], K: number, rows: number[], depth: number, leaf: number, some: number, rnd: () => number, gains?: number[]): Node {
  const n = rows.length, v = Array<number>(Math.max(1, K)).fill(0); for (const i of rows) if (K) v[y[i]] += 1 / n; else v[0] += y[i] / n
  const node: Node = { n, v }, bad = K ? 1 - v.reduce((s, q) => s + q * q, 0) : rows.reduce((s, i) => s + (y[i] - v[0]) ** 2, 0) / n
  if (depth <= 0 || n < 2 * leaf || bad < 1e-12) return node
  const p = X[0].length, cols = Array.from({ length: p }, (_, j) => j); if (some < p) for (let i = 0; i < some; i++) { const j = i + Math.floor(rnd() * (p - i)); [cols[i], cols[j]] = [cols[j], cols[i]] }
  let best = 1e-9 * bad, bj = -1, bt = 0
  for (const j of cols.slice(0, some)) {
    const o = rows.slice().sort((a, b) => X[a][j] - X[b][j]); if (X[o[0]][j] === X[o[n - 1]][j]) continue
    const L = Array<number>(K).fill(0), R = v.map(q => q * n); let sl = 0, ql = 0, sr = 0, qr = 0; if (!K) for (const i of rows) { const e = y[i] - v[0]; sr += e; qr += e * e }
    for (let a = 1; a < n; a++) {
      const i = o[a - 1]; if (K) { L[y[i]]++; R[y[i]]-- } else { const e = y[i] - v[0]; sl += e; ql += e * e; sr -= e; qr -= e * e }
      if (a < leaf || n - a < leaf || X[i][j] === X[o[a]][j]) continue
      let after: number; if (K) { let s = 0, t = 0; for (let c = 0; c < K; c++) { s += L[c] * L[c]; t += R[c] * R[c] } after = 1 - (s / a + t / (n - a)) / n } else after = (ql - (sl * sl) / a + qr - (sr * sr) / (n - a)) / n
      if (bad - after > best * (1 + 1e-9)) { best = bad - after; bj = j; bt = (X[i][j] + X[o[a]][j]) / 2 }
    }
  }
  if (bj < 0) return node
  if (gains) gains[bj] += best * n
  node.j = bj; node.at = bt; node.gain = best; node.a = grow(X, y, K, rows.filter(i => X[i][bj] <= bt), depth - 1, leaf, some, rnd, gains); node.b = grow(X, y, K, rows.filter(i => X[i][bj] > bt), depth - 1, leaf, some, rnd, gains); return node
}
const walk = (t: Node, x: number[]): number[] => { while (t.a) t = x[t.j!] <= t.at! ? t.a : t.b!; return t.v }
function forest(X: number[][], y: number[], K: number, w: Ways, rnd: () => number, until: number): Model {
  const n = X.length, p = X[0].length, some = Math.max(1, K ? Math.floor(Math.sqrt(p)) : Math.floor(p / 3)), all: Node[] = [], out = X.map(() => Array<number>(Math.max(1, K)).fill(0)), seen = Array<number>(n).fill(0)
  for (let t = 0; t < w.trees; t++) {
    if (Date.now() > until) throw new MathError('This takes too long. Use fewer trees, fewer rows or fewer parts.', 'limit')
    const bag = Array.from({ length: n }, () => Math.floor(rnd() * n)), has = new Uint8Array(n); bag.forEach(i => { has[i] = 1 }); const tree = grow(X, y, K, bag, w.depth || 40, w.leaf, some, rnd); all.push(tree)
    for (let i = 0; i < n; i++) if (!has[i]) { seen[i]++; const v = walk(tree, X[i]); if (K) out[i][top(v)]++; else out[i][0] += v[0] }
  }
  let bad = 0, m = 0; for (let i = 0; i < n; i++) if (seen[i]) { m++; bad += K ? (top(out[i]) === y[i] ? 0 : 1) : (out[i][0] / seen[i] - y[i]) ** 2 }
  return { scores: x => { const s = Array<number>(Math.max(1, K)).fill(0); for (const t of all) { const v = walk(t, x); if (K) s[top(v)] += 1 / all.length; else s[0] += v[0] / all.length } return s }, unseen: m ? bad / m : undefined }
}
/** One pair of classes: the widest street between them, by exchanging the two weights that break the rules most. */
function street(Z: number[][], s: number[], C: number, K: (a: number[], b: number[]) => number, until: number) {
  const n = Z.length, G = new Float64Array(n * n), a = new Float64Array(n), g = new Float64Array(n).fill(-1); for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) G[i * n + j] = G[j * n + i] = K(Z[i], Z[j])
  let b = 0
  for (let it = 0; it < 200000; it++) {
    if ((it & 255) === 0 && Date.now() > until) throw new MathError('The training takes too long. Use a smaller C or fewer rows.', 'limit')
    let i = -1, j = -1, hi = -Infinity, lo = Infinity
    for (let t = 0; t < n; t++) { const v = -s[t] * g[t]; if ((s[t] > 0 ? a[t] < C : a[t] > 0) && v > hi) { hi = v; i = t } if ((s[t] > 0 ? a[t] > 0 : a[t] < C) && v < lo) { lo = v; j = t } }
    b = (hi + lo) / 2; if (i < 0 || j < 0 || hi - lo < 1e-4) break
    const eta = Math.max(1e-12, G[i * n + i] + G[j * n + j] - 2 * G[i * n + j]); let d = (hi - lo) / eta; d = Math.min(d, s[i] > 0 ? C - a[i] : a[i], s[j] > 0 ? a[j] : C - a[j])
    a[i] += s[i] * d; a[j] -= s[j] * d; if (a[i] < 1e-12 * C) a[i] = 0; if (a[j] < 1e-12 * C) a[j] = 0
    for (let t = 0; t < n; t++) g[t] += s[t] * d * (G[t * n + i] - G[t * n + j])
  }
  const sv = [...a.keys()].filter(i => a[i] > 0); return { sv, f: (z: number[]) => { let v = b; for (const i of sv) v += a[i] * s[i] * K(Z[i], z); return v } }
}
function svm(X: number[][], y: number[], K: number, w: Ways, until: number): Model {
  if (X.length > 1500) throw new MathError('Support vector machines take at most 1500 rows here', 'limit')
  const sc = scaleOf(X), Z = X.map(sc.to), gm = w.gamma || 1 / X[0].length, dot = (a: number[], b: number[]) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s }, ker = w.kernel === 'linear' ? dot : w.kernel === 'poly' ? (a: number[], b: number[]) => (gm * dot(a, b) + 1) ** 3 : (a: number[], b: number[]) => Math.exp(-gm * dist2(a, b)), used = new Set<number>()
  const pairs: { p: number; q: number; f: (z: number[]) => number }[] = []; for (let p = 0; p < K; p++) for (let q = p + 1; q < K; q++) { const R = y.map((_, i) => i).filter(i => y[i] === p || y[i] === q); if (!R.some(i => y[i] === p) || !R.some(i => y[i] === q)) continue; const t = street(R.map(i => Z[i]), R.map(i => (y[i] === q ? 1 : -1)), w.C, ker, until); t.sv.forEach(i => used.add(R[i])); pairs.push({ p, q, f: t.f }) }
  return { vectors: used.size, scores: x => { const z = sc.to(x), s = Array<number>(K).fill(0); for (const t of pairs) { const v = t.f(z); if (K === 2) return [-v, v]; s[v > 0 ? t.q : t.p] += 1; s[t.q] += 1e-3 * Math.tanh(v); s[t.p] -= 1e-3 * Math.tanh(v) } return s } }
}
/** A neural network with tanh layers, trained on all rows at once by the Adam method. */
function net(X: number[][], y0: number[], K: number, w: Ways, rnd: () => number, until: number): Model {
  const sc = scaleOf(X), Z = X.map(sc.to), n = X.length, ys = K ? null : scaleOf(y0.map(v => [v])), y = ys ? y0.map(v => (v - ys.m[0]) / ys.s[0]) : y0, size = [X[0].length, ...w.layers, K || 1], L = size.length - 1
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd()), W = Array.from({ length: L }, (_, l) => Float64Array.from({ length: (size[l] + 1) * size[l + 1] }, (_, i) => (i % (size[l] + 1) === size[l] ? 0 : gauss() / Math.sqrt(size[l])))), M = W.map(q => new Float64Array(q.length)), V = W.map(q => new Float64Array(q.length)), g = W.map(q => new Float64Array(q.length)), loss: number[] = []
  const run = (x: ArrayLike<number>, at: Float64Array[]) => { at[0].set(x as number[]); for (let l = 0; l < L; l++) { const a = size[l], q = W[l]; for (let o = 0; o < size[l + 1]; o++) { let s = q[o * (a + 1) + a]; for (let i = 0; i < a; i++) s += q[o * (a + 1) + i] * at[l][i]; at[l + 1][o] = l < L - 1 ? Math.tanh(s) : s } } return at[L] }
  const at = size.map(s => new Float64Array(s)), d = size.map(s => new Float64Array(s)), rate = 0.02
  for (let t = 1; t <= w.rounds; t++) {
    if (Date.now() > until) throw new MathError('The training takes too long. Use fewer rounds, smaller layers or fewer rows.', 'limit')
    g.forEach(q => q.fill(0)); let e = 0
    for (let r = 0; r < n; r++) {
      const o = run(Z[r], at); if (K) { const p = sigma([...o]); e -= Math.log(Math.max(1e-300, p[y[r]])); for (let c = 0; c < K; c++) d[L][c] = p[c] - (y[r] === c ? 1 : 0) } else { d[L][0] = o[0] - y[r]; e += 0.5 * d[L][0] ** 2 }
      for (let l = L - 1; l >= 0; l--) { const a = size[l], q = W[l], h = g[l]; d[l].fill(0); for (let o2 = 0; o2 < size[l + 1]; o2++) { const u = d[l + 1][o2]; for (let i = 0; i < a; i++) { h[o2 * (a + 1) + i] += u * at[l][i]; d[l][i] += u * q[o2 * (a + 1) + i] } h[o2 * (a + 1) + a] += u } if (l) for (let i = 0; i < a; i++) d[l][i] *= 1 - at[l][i] ** 2 }
    }
    loss.push(e / n); const c1 = 1 - 0.9 ** t, c2 = 1 - 0.999 ** t; W.forEach((q, l) => { for (let i = 0; i < q.length; i++) { const u = g[l][i] / n + (w.penalty * (i % (size[l] + 1) === size[l] ? 0 : q[i])) / n; M[l][i] = 0.9 * M[l][i] + 0.1 * u; V[l][i] = 0.999 * V[l][i] + 0.001 * u * u; q[i] -= (rate * (M[l][i] / c1)) / (Math.sqrt(V[l][i] / c2) + 1e-8) } })
  }
  return { loss, scores: x => { const o = [...run(sc.to(x), at)]; return K ? sigma(o) : [o[0] * ys!.s[0] + ys!.m[0]] } }
}
/** Trains one method. K is the number of classes, and 0 predicts numbers. */
export function train(kind: Kind, X: number[][], y: number[], K: number, w: Ways, rnd: () => number, until = Infinity): Model {
  switch (kind) {
    case 'knn': return knn(X, y, K, w)
    case 'bayes': return bayes(X, y, K)
    case 'line': return line(X, y, K, w)
    case 'tree': { const t = grow(X, y, K, X.map((_, i) => i), w.depth || 40, w.leaf, X[0].length, rnd); return { tree: t, scores: x => walk(t, x) } }
    case 'forest': return forest(X, y, K, w, rnd, until)
    case 'svm': return svm(X, y, K, w, until)
    case 'net': return net(X, y, K, w, rnd, until)
  }
}
