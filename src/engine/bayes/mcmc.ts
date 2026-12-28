import { gammaPQ } from '../distributions'
import { probit } from './laws'

/** Samplers for a density that is known up to a factor, and the checks of their draws. */
export interface Target { dim: number; /** The logarithm of the density. It fills g with its slopes when g is given. */ log: (q: Float64Array, g?: Float64Array) => number }
export interface Chain { draws: Float64Array[]; /** Share of accepted steps after the warm-up. */ accept: number; step: number; /** Steps where the path went wrong. */ diverged: number; /** Steps that used the longest path. */ deep: number; /** The time ran out. */ short: boolean }
const dot = (a: Float64Array, b: Float64Array) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s }
/** The lower triangle L with L Lᵀ = A, in rows. Null when A is not positive. */
export function cholesky(A: number[][]): Float64Array[] | null { const n = A.length, L = Array.from({ length: n }, () => new Float64Array(n)); for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = A[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; if (i === j) { if (!(s > 0)) return null; L[i][i] = Math.sqrt(s) } else L[i][j] = s / L[j][j] } return L }
const normals = (rnd: () => number) => () => probit(rnd() * (1 - 2 ** -40) + 2 ** -41)
/** Running mean and covariance. */
class Spread { n = 0; m: Float64Array; c: Float64Array[]; constructor(readonly d: number) { this.m = new Float64Array(d); this.c = Array.from({ length: d }, () => new Float64Array(d)) } add(x: Float64Array) { this.n++; const e = x.map((v, i) => v - this.m[i]); for (let i = 0; i < this.d; i++) this.m[i] += e[i] / this.n; for (let i = 0; i < this.d; i++) for (let j = 0; j <= i; j++) this.c[i][j] += e[i] * (x[j] - this.m[j]) } cov(small = 1e-3): number[][] { const w = this.n / (this.n + 5), k = Math.max(1, this.n - 1); return Array.from({ length: this.d }, (_, i) => Array.from({ length: this.d }, (_, j) => (w * this.c[Math.max(i, j)][Math.min(i, j)]) / k + (i === j ? small * (1 - w) : 0))) } }

/**
 * Hamiltonian Monte Carlo that chooses the length of each path itself (the no-U-turn sampler, with weights for the points of the path).
 * The warm-up finds the step and the shape of the density.
 */
export function nuts(T: Target, q0: Float64Array, warm: number, keep: number, rnd: () => number, until = Infinity, goal = 0.85): Chain {
  const d = T.dim, gauss = normals(rnd), dense = d <= 40; let L: Float64Array[] = Array.from({ length: d }, (_, i) => { const r = new Float64Array(d); r[i] = 1; return r })
  // The momentum is measured in a frame where the covariance of the draws is the unit matrix: q' = L p, p' = Lᵀ grad
  type S = { q: Float64Array; p: Float64Array; g: Float64Array; lp: number }
  const toQ = (p: Float64Array, o: Float64Array, e: number) => { for (let i = 0; i < d; i++) { let s = 0; const r = L[i]; for (let j = dense ? 0 : i; j <= i; j++) s += r[j] * p[j]; o[i] += e * s } }, toP = (g: Float64Array, o: Float64Array, e: number) => { for (let i = 0; i < d; i++) { const k = e * g[i], r = L[i]; for (let j = dense ? 0 : i; j <= i; j++) o[j] += r[j] * k } }
  const leap = (s: S, e: number): S => { const p = s.p.slice(), q = s.q.slice(), g = new Float64Array(d); toP(s.g, p, e / 2); toQ(p, q, e); const lp = T.log(q, g); toP(g, p, e / 2); return { q, p, g, lp } }, H = (s: S) => { const v = s.lp - 0.5 * dot(s.p, s.p); return Number.isFinite(v) ? v : -Infinity }
  const start = (q: Float64Array): S => { const g = new Float64Array(d); return { q, p: new Float64Array(d), g, lp: T.log(q, g) } }; let cur = start(q0.slice())
  const kick = () => { const p = new Float64Array(d); for (let i = 0; i < d; i++) p[i] = gauss(); return p }
  const guess = () => { let e = 0.1; const s = { ...cur, p: kick() }, h = H(s); let up = H(leap(s, e)) - h > Math.log(0.8); const dir = up ? 1 : -1; for (let i = 0; i < 60; i++) { e *= 2 ** dir; up = H(leap(s, e)) - h > Math.log(0.8); if (up !== (dir > 0)) break } return Math.max(1e-10, Math.min(1e6, e)) }
  let eps = guess(), mu = Math.log(10 * eps), hbar = 0, logBar = 0, k = 0, diverged = 0, deep = 0, acc = 0; const TOP = 10
  // Windows of the warm-up: the shape is learned in windows that grow, and the step before and after
  const first = Math.max(5, Math.round(0.1 * warm)), last = warm - Math.max(5, Math.round(0.1 * warm)), ends: number[] = []; for (let w = Math.max(10, Math.round(0.05 * warm)), at = first; at < last; w *= 2) { at += w; if (at + 2 * w > last) at = last; ends.push(at) } let sp = new Spread(d)
  const draws: Float64Array[] = []; let short = false
  for (let it = 0; it < warm + keep; it++) {
    if ((it & 7) === 0 && Date.now() > until) { short = true; break }
    const z0: S = { ...cur, p: kick() }, h0 = H(z0); let left = z0, right = z0, pick = z0, w = 0, going = true, sumA = 0, nA = 0, bad = false; const rho = z0.p.slice()
    interface Tree { a: S; b: S; pick: S; w: number; rho: Float64Array; ok: boolean }
    const turn = (rh: Float64Array, a: S, b: S) => dot(rh, a.p) <= 0 || dot(rh, b.p) <= 0
    const build = (from: S, dir: number, depth: number): Tree => {
      if (!depth) { const s = leap(from, dir * eps), dh = H(s) - h0; sumA += Math.min(1, Math.exp(dh)) || 0; nA++; const ok = dh > -1000; if (!ok) bad = true; return { a: s, b: s, pick: s, w: dh, rho: s.p.slice(), ok } }
      const x = build(from, dir, depth - 1); if (!x.ok) return x; const y = build(dir > 0 ? x.b : x.a, dir, depth - 1); if (!y.ok) return { ...x, ok: false }
      const lw = Math.max(x.w, y.w) + Math.log1p(Math.exp(-Math.abs(x.w - y.w))), r = x.rho.map((v, i) => v + y.rho[i]), a = dir > 0 ? x.a : y.a, b = dir > 0 ? y.b : x.b; return { a, b, pick: Math.log(rnd()) < y.w - lw ? y.pick : x.pick, w: lw, rho: r, ok: !turn(r, a, b) }
    }
    let depth = 0; for (; depth < TOP && going; depth++) { const dir = rnd() < 0.5 ? -1 : 1, t = build(dir > 0 ? right : left, dir, depth); if (!t.ok) break; if (dir > 0) right = t.b; else left = t.a; if (Math.log(rnd()) < t.w - w) pick = t.pick; w = Math.max(w, t.w) + Math.log1p(Math.exp(-Math.abs(w - t.w))); for (let i = 0; i < d; i++) rho[i] += t.rho[i]; going = !turn(rho, left, right) }
    cur = pick; const a = nA ? sumA / nA : 0
    if (it < warm) {
      k++; const eta = 1 / (k + 10); hbar = (1 - eta) * hbar + eta * (goal - a); const le = mu - (Math.sqrt(k) / 0.05) * hbar, x = k ** -0.75; logBar = x * le + (1 - x) * logBar; eps = Math.exp(Math.max(-25, Math.min(15, le)))
      if (it >= first && it < last) sp.add(cur.q)
      if (ends.includes(it + 1)) { const C = sp.cov(), M = dense ? cholesky(C) : null; if (M) L = M; else for (let i = 0; i < d; i++) { L[i].fill(0); L[i][i] = Math.sqrt(C[i][i]) } sp = new Spread(d); eps = guess(); mu = Math.log(10 * eps); hbar = 0; logBar = 0; k = 0 }
      if (it === warm - 1) eps = Math.exp(logBar)
    } else { draws.push(cur.q); acc += a; if (bad) diverged++; if (depth >= TOP) deep++ }
  }
  return { draws, accept: draws.length ? acc / draws.length : 0, step: eps, diverged, deep, short }
}
/** Metropolis with steps that learn the shape of the density in the warm-up. One draw is kept out of `thin`. */
export function metropolis(T: Target, q0: Float64Array, warm: number, keep: number, thin: number, rnd: () => number, until = Infinity): Chain {
  const d = T.dim, gauss = normals(rnd), goal = d === 1 ? 0.44 : d < 5 ? 0.3 : 0.234, sp = new Spread(d), draws: Float64Array[] = []; let L: Float64Array[] = Array.from({ length: d }, (_, i) => { const r = new Float64Array(d); r[i] = 1; return r }), scale = Math.log(0.5 / Math.sqrt(d)), q: Float64Array = q0.slice(), lp = T.log(q), acc = 0, n = 0, short = false; const W = warm * thin
  for (let it = 0; it < W + keep * thin; it++) {
    if ((it & 63) === 0 && Date.now() > until) { short = true; break }
    const z = Array.from({ length: d }, gauss), e = Math.exp(scale), x = q.slice(); for (let i = 0; i < d; i++) { let s = 0; for (let j = 0; j <= i; j++) s += L[i][j] * z[j]; x[i] += e * s } const l = T.log(x), a = Math.min(1, Math.exp(l - lp)) || 0; if (rnd() < a) { q = x; lp = l }
    if (it < W) { scale += (a - goal) / Math.pow(it + 1, 0.6); if (it > W * 0.1) sp.add(q); if (it > W * 0.15 && it % Math.max(50, Math.round(W / 25)) === 0) { const M = cholesky(sp.cov(1e-6)); if (M) { L = M; if (it < W * 0.3) scale = Math.log(2.38 / Math.sqrt(d)) } } } else { acc += a; n++; if ((it - W) % thin === thin - 1) draws.push(q) }
  }
  return { draws, accept: n ? acc / n : 0, step: Math.exp(scale), diverged: 0, deep: 0, short }
}

// ------------------------------------------------------------ checks of the draws
const mean = (v: ArrayLike<number>) => { let s = 0; for (let i = 0; i < v.length; i++) s += v[i]; return s / v.length }
const halves = (c: number[][]) => c.flatMap(x => { const h = Math.floor(x.length / 2); return [x.slice(0, h), x.slice(x.length - h)] })
/** Values in place of their ranks, as normal scores, so that long tails do not matter. */
export function scores(c: number[][]): number[][] { const all = c.flatMap((x, i) => x.map((v, j) => ({ v, i, j }))).sort((a, b) => a.v - b.v), n = all.length, out = c.map(x => x.slice()); for (let a = 0; a < n;) { let b = a; while (b + 1 < n && all[b + 1].v === all[a].v) b++; const s = probit(((a + b) / 2 + 1 - 0.375) / (n + 0.25)); for (let k = a; k <= b; k++) out[all[k].i][all[k].j] = s; a = b + 1 } return out }
/** Between and within: the ratio of the spread of all draws to the spread inside the chains. */
function ratio(c: number[][]): number { const n = c[0].length, m = c.map(mean), W = mean(c.map((x, i) => x.reduce((s, v) => s + (v - m[i]) ** 2, 0) / (n - 1))), g = mean(m), B = (n * m.reduce((s, v) => s + (v - g) ** 2, 0)) / (c.length - 1); return W > 0 ? Math.sqrt(((n - 1) / n) + B / n / W) : 1 }
/** R-hat for split chains, with ranks, also for the tails (Vehtari and others, 2021). */
export function rhat(c: number[][]): number { const h = halves(c); if (h[0].length < 4) return NaN; const all = h.flat().sort((a, b) => a - b), md = all[Math.floor(all.length / 2)]; return Math.max(ratio(scores(h)), ratio(scores(h.map(x => x.map(v => Math.abs(v - md)))))) }
/** How many independent draws would say as much. */
export function ess(c0: number[][]): number {
  const c = halves(c0), m = c.length, n = c[0].length; if (n < 4) return NaN; const mu = c.map(mean), v0 = c.map((x, i) => x.reduce((s, v) => s + (v - mu[i]) ** 2, 0) / n), W = mean(v0.map(v => (v * n) / (n - 1))), g = mean(mu), B = (n * mu.reduce((s, v) => s + (v - g) ** 2, 0)) / (m - 1), V = ((n - 1) / n) * W + B / n; if (!(V > 0)) return m * n
  const rho = (t: number) => 1 - (W - mean(c.map((x, i) => { let s = 0; for (let k = 0; k + t < n; k++) s += (x[k] - mu[i]) * (x[k + t] - mu[i]); return s / n }))) / V
  let tau = -1, prev = Infinity; for (let t = 0; t + 1 < n; t += 2) { let p = (t ? rho(t) : 1) + rho(t + 1); if (!(p > 0)) break; p = Math.min(p, prev); prev = p; tau += 2 * p } return Math.min(m * n * Math.log10(m * n), (m * n) / Math.max(tau, 1 / Math.log10(m * n)))
}
export const essBulk = (c: number[][]) => ess(scores(halves(c)).reduce<number[][]>((l, x, i) => { if (i % 2) l[l.length - 1].push(...x); else l.push([...x]); return l }, []))
export function essTail(c: number[][]): number { const all = c.flat().sort((a, b) => a - b), q = (u: number) => all[Math.min(all.length - 1, Math.floor(u * all.length))], a = q(0.05), b = q(0.95); return Math.min(ess(c.map(x => x.map(v => +(v <= a)))), ess(c.map(x => x.map(v => +(v <= b))))) }
export function autocorrelation(c: number[][], most: number): number[] { const mu = c.map(mean), v = c.map((x, i) => x.reduce((s, q) => s + (q - mu[i]) ** 2, 0)); return Array.from({ length: Math.min(most, c[0].length - 2) + 1 }, (_, t) => mean(c.map((x, i) => { let s = 0; for (let k = 0; k + t < x.length; k++) s += (x[k] - mu[i]) * (x[k + t] - mu[i]); return v[i] ? s / v[i] : 0 }))) }
export const share = (sorted: ArrayLike<number>, u: number) => { const n = sorted.length, s = u * (n - 1), i = Math.floor(s); return i + 1 < n ? sorted[i] + (s - i) * (sorted[i + 1] - sorted[i]) : sorted[n - 1] }

/** The tail of the weights as a generalized Pareto law (Zhang and Stephens). x is sorted and above 0. */
function paretoFit(x: number[]): { k: number; s: number } { const n = x.length, m = 30 + Math.floor(Math.sqrt(n)), q = x[Math.floor(n / 4 + 0.5) - 1] || x[0], b = Array.from({ length: m }, (_, i) => 1 / x[n - 1] + (1 - Math.sqrt(m / (i + 0.5))) / (3 * q)), K = b.map(t => mean(x.map(v => Math.log1p(-t * v)))), l = b.map((t, i) => n * (Math.log(-t / K[i]) - K[i] - 1)), w = l.map(v => 1 / l.reduce((s, u) => s + Math.exp(u - v), 0)), t = b.reduce((s, v, i) => s + v * w[i], 0), k = mean(x.map(v => Math.log1p(-t * v))); return { k: (k * n) / (n + 10) + 5 / (n + 10), s: -k / t } }
const logSum = (v: number[]) => { const m = Math.max(...v); return m + Math.log(v.reduce((s, x) => s + Math.exp(x - m), 0)) }
/** How well each value is predicted when it is left out, from the draws with it (PSIS-LOO), and WAIC. `ll[i]` has the logarithm of the density of value i for every draw. */
export function leaveOut(ll: number[][]): { loo: number[]; k: number[]; waic: number[]; lppd: number[] } {
  const loo: number[] = [], ks: number[] = [], waic: number[] = [], lppd: number[] = []
  for (const l of ll) {
    const S = l.length, top = -Math.min(...l), w = l.map(v => -v - top), M = Math.min(Math.floor(S / 5), Math.ceil(3 * Math.sqrt(S))), order = w.map((_, i) => i).sort((a, b) => w[a] - w[b]), cut = Math.exp(w[order[S - M - 1]]), tail = order.slice(S - M), x = tail.map(i => Math.exp(w[i]) - cut); let k = 0
    if (x[0] >= 0 && x[M - 1] > 1e-12) { const y = x.map(v => Math.max(v, 1e-300)), f = paretoFit(y); if (Number.isFinite(f.k)) { k = f.k; tail.forEach((i, j) => { const u = (j + 0.5) / M, v = Math.abs(k) < 1e-9 ? -f.s * Math.log1p(-u) : (f.s * ((1 - u) ** -k - 1)) / k; w[i] = Math.min(0, Math.log(cut + v)) }) } else k = Infinity }
    loo.push(logSum(w.map((v, i) => v + l[i])) - logSum(w)); ks.push(k); const lp = logSum(l) - Math.log(S), m = mean(l); lppd.push(lp); waic.push(lp - l.reduce((s, v) => s + (v - m) ** 2, 0) / (S - 1))
  }
  return { loo, k: ks, waic, lppd }
}
/** The chance of a chi-square value above x. */
export const chiTail = (x: number, v: number) => gammaPQ(v / 2, x / 2)[1]
