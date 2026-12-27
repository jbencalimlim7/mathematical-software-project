import { MathError } from './errors'
import { DISTS, quantile } from './distributions'

export interface Coef { name: string; value: number; se: number; t: number; p: number; ci: [number, number] }
export interface Fit {
  coef: Coef[]; n: number; df: number; r2: number; adj: number; s: number; sse: number; ssr: number; f: number; p: number
  fitted: number[]; residuals: number[]
  text: string
  /** Prediction at one row of inputs, with the interval for the average and for a single new value. */
  predict: (x: number[]) => { y: number; mean: [number, number]; single: [number, number] }
}
/** Householder QR least squares. Returns R and the first k entries of Qᵀy, or throws when columns depend on each other. */
function qr(X: number[][], y: number[]): { R: number[][]; q: number[] } {
  const n = X.length, k = X[0].length, A = X.map(r => [...r]), b = [...y], size = Array.from({ length: k }, (_, j) => Math.hypot(...X.map(r => r[j])))
  for (let j = 0; j < k; j++) {
    let s = 0
    for (let i = j; i < n; i++) s = Math.hypot(s, A[i][j])
    if (!(s > 1e-10 * size[j])) throw new MathError('One input column can be computed from the others, so there is no single best fit. Remove a column, or lower the degree.')
    const a = A[j][j] > 0 ? -s : s, v = Array.from({ length: n - j }, (_, i) => A[i + j][j])
    v[0] -= a
    const vv = v.reduce((t, u) => t + u * u, 0), apply = (get: (i: number) => number, set: (i: number, x: number) => void) => { let d = 0; for (let i = j; i < n; i++) d += v[i - j] * get(i); d = (2 * d) / vv; for (let i = j; i < n; i++) set(i, get(i) - d * v[i - j]) }
    for (let c = j; c < k; c++) apply(i => A[i][c], (i, x) => { A[i][c] = x })
    apply(i => b[i], (i, x) => { b[i] = x })
  }
  return { R: A.slice(0, k), q: b.slice(0, k) }
}
const back = (R: number[][], b: number[]) => { const k = b.length, x = Array<number>(k).fill(0); for (let i = k - 1; i >= 0; i--) { let s = b[i]; for (let j = i + 1; j < k; j++) s -= R[i][j] * x[j]; x[i] = s / R[i][i] } return x }
const g = (v: number) => Number(v.toPrecision(12)).toString()
const join = (c: number[], terms: string[]) => c.map((v, i) => `${i ? (v < 0 ? ' - ' : ' + ') : v < 0 ? '-' : ''}${g(Math.abs(v))}${terms[i] ? `*${terms[i]}` : ''}`).join('')

/**
 * Least squares on centred and scaled columns, for accuracy. `T` turns the scaled coefficients into the
 * ones people read, and carries the covariance along.
 */
function solve(Z: number[][], y: number[], T: number[][], names: string[], terms: string[], row: (x: number[]) => number[], level: number): Fit {
  const n = y.length, k = Z[0].length, df = n - k
  if (df < 0) throw new MathError(`This model has ${k} coefficients, so it needs at least ${k} complete rows. There ${n === 1 ? 'is' : 'are'} ${n}.`)
  const { R, q } = qr(Z, y), w = back(R, q), fitted = Z.map(r => r.reduce((s, v, j) => s + v * w[j], 0)), residuals = y.map((v, i) => v - fitted[i])
  const my = y.reduce((a, b) => a + b, 0) / n, sst = y.reduce((s, v) => s + (v - my) ** 2, 0), sse = residuals.reduce((s, v) => s + v * v, 0), ssr = Math.max(0, sst - sse)
  const inv = Array.from({ length: k }, (_, j) => back(R, Array.from({ length: k }, (_, i) => +(i === j)))) // rows of R⁻ᵀ
  const s2 = df ? sse / df : NaN, crit = df ? quantile(DISTS.t, (1 - level) / 2, [df], true) : NaN
  // Var(t·w) = s² |R⁻ᵀ t|²
  const spread = (t: number[]) => inv.reduce((s, c) => s + c.reduce((a, v, i) => a + v * t[i], 0) ** 2, 0)
  const exact = sse <= 1e-24 * Math.max(sst, 1e-300) * n
  const coef = T.map((t, i): Coef => { const value = t.reduce((s, v, j) => s + v * w[j], 0), se = Math.sqrt(s2 * spread(t)), st = value / se; return { name: names[i], value, se, t: exact ? NaN : st, p: df && !exact ? 2 * DISTS.t.sf(Math.abs(st), [df]) : NaN, ci: [value - crit * se, value + crit * se] } })
  const f = df && k > 1 && !exact ? ssr / (k - 1) / s2 : NaN
  return {
    coef, n, df, sse, ssr, s: Math.sqrt(s2), r2: sst ? 1 - sse / sst : 1, adj: df && sst ? 1 - (sse / df) / (sst / (n - 1)) : NaN, f, p: Number.isFinite(f) ? DISTS.f.sf(f, [k - 1, df]) : NaN, fitted, residuals,
    text: join(coef.map(c => c.value), terms),
    predict: x => { const r = row(x), v = r.reduce((s, z, j) => s + z * w[j], 0), h = spread(r), a = crit * Math.sqrt(s2 * h), b = crit * Math.sqrt(s2 * (1 + h)); return { y: v, mean: [v - a, v + a], single: [v - b, v + b] } },
  }
}
const scale = (v: number[], what: string): [number, number] => { const m = v.reduce((a, b) => a + b, 0) / v.length, s = Math.sqrt(v.reduce((t, x) => t + (x - m) ** 2, 0) / v.length); if (!(s > 0)) throw new MathError(`Every ${what} value is the same, so no curve can be fitted`); return [m, s] }

/** y = b0 + b1 x1 + b2 x2 + … */
export function linearFit(xs: number[][], y: number[], names: string[], level = 0.95): Fit {
  if (!y.length) throw new MathError('Enter some data first')
  const sc = xs.map((v, i) => scale(v, names[i])), row = (x: number[]) => [1, ...x.map((v, i) => (v - sc[i][0]) / sc[i][1])]
  const T = [[1, ...sc.map(([m, s]) => -m / s)], ...sc.map(([, s], i) => [0, ...sc.map((_, j) => (i === j ? 1 / s : 0))])]
  return solve(y.map((_, i) => row(xs.map(v => v[i]))), y, T, ['constant', ...names], ['', ...(names.length === 1 ? ['x'] : names)], row, level)
}
/** y = b0 + b1 x + … + bk x^k */
export function polyFit(x: number[], y: number[], degree: number, level = 0.95): Fit {
  if (!y.length) throw new MathError('Enter some data first')
  const [m, s] = scale(x, 'x'), row = ([v]: number[]) => { const z = (v - m) / s; return Array.from({ length: degree + 1 }, (_, i) => z ** i) }
  const C = (n: number, k: number): number => (k ? (C(n - 1, k - 1) * n) / k : 1)
  // ((x - m)/s)^j expanded in powers of x
  const T = Array.from({ length: degree + 1 }, (_, i) => Array.from({ length: degree + 1 }, (_, j) => (j >= i ? (C(j, i) * (-m) ** (j - i)) / s ** j : 0)))
  const names = T.map((_, i) => (i ? (i > 1 ? `x^${i}` : 'x') : 'constant'))
  return solve(x.map(v => row([v])), y, T, names, names.map((t, i) => (i ? t : '')), row, level)
}
