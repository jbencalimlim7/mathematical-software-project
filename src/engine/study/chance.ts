import { DISTS, lgamma, quantile } from '../distributions'

/** Laws that say how a test behaves when there is an effect, and the law of the largest gap between averages. */
const phi = (z: number) => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI)
export const Phi = (z: number) => DISTS.normal.cdf(z, [0, 1]), zOf = (u: number) => quantile(DISTS.normal, u, [0, 1])
/** The average of g(s) when s is a measured spread with v degrees of freedom and the true one is 1. */
function overSpread(v: number, g: (s: number) => number, n = 240): number { if (!Number.isFinite(v) || v > 1e6) return g(1); const w = 9 / Math.sqrt(2 * v), a = Math.max(0, 1 - w), b = 1 + w, h = (b - a) / n, c = Math.LN2 + (v / 2) * Math.log(v / 2) - lgamma(v / 2); let s = 0, all = 0; for (let i = 0; i <= n; i++) { const x = a + i * h, d = (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * (x > 0 ? Math.exp(c + (v - 1) * Math.log(x) - (v * x * x) / 2) : v === 1 ? Math.exp(c) : 0); if (d > 1e-18) { s += d * g(x); all += d } } return s / all }
/** P(T > t) for the noncentral t. */
export const tAbove = (t: number, v: number, d: number) => overSpread(v, s => Phi(d - t * s))
/** A mixture over the counts of Poisson, from the middle to both sides. */
function mix(l: number, g: (j: number) => number): number { if (l <= 0) return g(0); const m = Math.floor(l), p0 = Math.exp(-l + m * Math.log(l) - lgamma(m + 1)); let s = 0, p = p0; for (let j = m; j < m + 5000; j++) { s += p * g(j); p *= l / (j + 1); if (p < 1e-17) break } p = p0; for (let j = m - 1; j >= 0; j--) { p *= (j + 1) / l; s += p * g(j); if (p < 1e-17) break } return s }
/** P(F > f) for the noncentral F, and P(X > x) for the noncentral chi-square. */
export const fAbove = (f: number, a: number, b: number, l: number) => mix(l / 2, j => DISTS.beta.sf((a * f) / (a * f + b), [a / 2 + j, b / 2])), chiAbove = (x: number, v: number, l: number) => mix(l / 2, j => DISTS.chisq.sf(x, [v + 2 * j]))
/** The chance that the largest gap between k averages, in units of their measured error, is above q. */
export function gapAbove(q: number, k: number, v: number): number { if (!(q > 0)) return 1; const N = 120, lo = -8, h = 16 / N, z = Array.from({ length: N + 1 }, (_, i) => lo + i * h), c = z.map(Phi), w = z.map((x, i) => (i === 0 || i === N ? 1 : i % 2 ? 4 : 2) * phi(x) * h / 3), W = (x: number) => { let s = 0; for (let i = 0; i <= N; i++) if (w[i] > 1e-17) s += w[i] * (c[i] - Phi(z[i] - x)) ** (k - 1); return Math.min(1, Math.max(0, 1 - k * s)) }; return overSpread(v, s => W(q * s), 120) }
export function gapLimit(p: number, k: number, v: number): number { let lo = 0, hi = 4; while (gapAbove(hi, k, v) > p && hi < 1e4) hi *= 2; for (let i = 0; i < 44; i++) { const m = (lo + hi) / 2; if (gapAbove(m, k, v) > p) lo = m; else hi = m } return (lo + hi) / 2 }
