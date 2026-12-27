import { MathError } from './errors'
import { oneVar, type OneVar } from './stats'
import { DISTS, quantile } from './distributions'

export interface Described extends OneVar { iqr: number; range: number; se: number; skew: number; kurt: number; outliers: number[]; whiskers: [number, number] }
/** Quantile by linear interpolation between ordered values (the method spreadsheets use for PERCENTILE). `v` must be sorted. */
export function percentile(v: number[], p: number): number {
  if (!v.length) throw new MathError('Enter some data first')
  if (!(p >= 0 && p <= 100)) throw new MathError('A percentile must be from 0 to 100')
  const at = ((v.length - 1) * p) / 100, i = Math.floor(at), f = at - i
  return f ? v[i] + f * (v[i + 1] - v[i]) : v[i]
}
/** Everything the Describe page shows. Skewness and excess kurtosis are the sample versions that spreadsheets give. */
export function describe(x: number[], freq?: number[]): Described {
  const o = oneVar(x, freq), f = freq ?? x.map(() => 1), n = o.n, m = (k: number) => x.reduce((s, v, i) => s + f[i] * ((v - o.mean) / (o.s || 1)) ** k, 0)
  const skew = n > 2 && o.s > 0 ? (n / ((n - 1) * (n - 2))) * m(3) : NaN
  const kurt = n > 3 && o.s > 0 ? ((n * (n + 1)) / ((n - 1) * (n - 2) * (n - 3))) * m(4) - (3 * (n - 1) ** 2) / ((n - 2) * (n - 3)) : NaN
  const iqr = o.q3 - o.q1, lo = o.q1 - 1.5 * iqr, hi = o.q3 + 1.5 * iqr, s = x.filter((_, i) => f[i] > 0).sort((a, b) => a - b), inside = s.filter(v => v >= lo && v <= hi)
  return { ...o, iqr, range: o.max - o.min, se: o.s / Math.sqrt(n), skew, kurt, outliers: s.filter(v => v < lo || v > hi), whiskers: inside.length ? [inside[0], inside[inside.length - 1]] : [o.min, o.max] }
}
export interface Bin { a: number; b: number; n: number }
const nice = (r: number) => { const p = 10 ** Math.floor(Math.log10(r)), m = r / p; return (m < 1.5 ? 1 : m < 2.25 ? 2 : m < 3.5 ? 2.5 : m < 7.5 ? 5 : 10) * p }
/** Bars of equal, round width. Each bar holds a ≤ x < b, and the last one also holds its right end. */
export function histogram(x: number[], freq?: number[], want?: number): Bin[] {
  const f = freq ?? x.map(() => 1), lo = Math.min(...x), hi = Math.max(...x), n = f.reduce((a, b) => a + b, 0)
  if (!(hi > lo)) return [{ a: lo - 0.5, b: lo + 0.5, n }]
  const w = nice((hi - lo) / (want ?? Math.max(4, Math.min(30, Math.ceil(Math.log2(n) + 1))))), a0 = Math.floor(lo / w + 1e-9), a1 = Math.max(a0 + 1, Math.ceil(hi / w - 1e-9))
  const r = Array.from({ length: a1 - a0 }, (_, i): Bin => ({ a: Number(((a0 + i) * w).toPrecision(12)), b: Number(((a0 + i + 1) * w).toPrecision(12)), n: 0 }))
  x.forEach((v, i) => { r[Math.max(0, Math.min(r.length - 1, Math.floor(v / w + 1e-9) - a0))].n += f[i] })
  return r
}
/** Points of a normal quantile plot: [expected z, value]. */
export function normalPoints(x: number[]): [number, number][] {
  const s = [...x].sort((a, b) => a - b)
  return s.map((v, i) => [quantile(DISTS.normal, (i + 0.625) / (s.length + 0.25), [0, 1]), v])
}
export function covariance(x: number[], y: number[], ddof = 1): number {
  if (x.length !== y.length) throw new MathError(`There are ${x.length} x values but ${y.length} y values`)
  if (x.length <= ddof) throw new MathError('There are too few pairs')
  const mx = x.reduce((a, b) => a + b, 0) / x.length, my = y.reduce((a, b) => a + b, 0) / y.length
  return x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0) / (x.length - ddof)
}
export function correlation(x: number[], y: number[]): number {
  const v = covariance(x, x) * covariance(y, y)
  if (!(v > 0)) throw new MathError('A correlation needs values that are not all the same')
  return Math.max(-1, Math.min(1, covariance(x, y) / Math.sqrt(v)))
}
