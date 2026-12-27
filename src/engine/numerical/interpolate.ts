import { MathError } from '../errors'
import { Q } from '../rational'
import { linear, tridiagonal } from './types'

export type CurveMethod = 'poly' | 'lagrange' | 'divided' | 'neville' | 'linear' | 'quadratic' | 'natural' | 'notaknot' | 'pchip'
const ONE = 'One polynomial through all points', NEAR = 'From the nearest points', SPLINE = 'Splines'
export const CURVES: { id: CurveMethod; name: string; group: string; about: string; least: number }[] = [
  { id: 'poly', name: 'One polynomial', group: ONE, least: 1, about: 'One curve through all points. With many evenly spaced points it can swing wildly near the ends.' },
  { id: 'lagrange', name: 'Lagrange polynomial', group: ONE, least: 1, about: 'The same polynomial, as a sum with one weight for each point. The table shows every weight.' },
  { id: 'divided', name: "Newton's divided differences", group: ONE, least: 1, about: 'The same polynomial, built from a table of slopes. A new point only adds one more line to the table.' },
  { id: 'neville', name: "Neville's method", group: ONE, least: 1, about: 'The same polynomial, worked out at one place by combining shorter ones. The table shows how the value settles.' },
  { id: 'linear', name: 'Linear interpolation', group: NEAR, least: 2, about: 'Joins neighbouring points with straight lines. It never overshoots, but it has corners.' },
  { id: 'quadratic', name: 'Quadratic interpolation', group: NEAR, least: 3, about: 'A parabola through the three nearest points. The curve can jump a little where the nearest points change.' },
  { id: 'natural', name: 'Natural cubic spline', group: SPLINE, least: 2, about: 'Smooth cubic pieces that end without bending.' },
  { id: 'notaknot', name: 'Cubic spline (not-a-knot)', group: SPLINE, least: 4, about: 'Smooth cubic pieces. Usually the most accurate spline when nothing is known about the ends.' },
  { id: 'pchip', name: 'Shape-preserving cubic', group: SPLINE, least: 2, about: 'Smooth pieces that rise only where the points rise (PCHIP).' },
]
/** The methods that give the one polynomial through all points. */
export const isPoly = (id: CurveMethod) => id === 'poly' || id === 'lagrange' || id === 'divided' || id === 'neville'
/** The weight of each point in Lagrange's sum, at the place t. */
export const weights = (x: number[], t: number) => x.map((p, i) => x.reduce((s, q, j) => (i === j ? s : (s * (t - q)) / (p - q)), 1))
/** Newton's table: row i holds y[i] and the differences that end at x[i]. The last entries of the rows are the coefficients. */
export const differences = (x: number[], y: number[]) => y.reduce<number[][]>((T, v, i) => { const r = [v]; for (let k = 1; k <= i; k++) r.push((r[k - 1] - T[i - 1][k - 1]) / (x[i] - x[i - k])); return [...T, r] }, [])
/** Neville's table at t: entry k of row i is the value of the polynomial through the points i - k to i. */
export const nevilleTable = (x: number[], y: number[], t: number) => y.reduce<number[][]>((T, v, i) => { const r = [v]; for (let k = 1; k <= i; k++) r.push(((t - x[i - k]) * r[k - 1] - (t - x[i]) * T[i - 1][k - 1]) / (x[i] - x[i - k])); return [...T, r] }, [])
/** The first of the k neighbouring points that are nearest to t. */
export const nearest = (x: number[], t: number, k: number) => { let i = 0; while (i + k < x.length && Math.abs(x[i + k] - t) < Math.abs(x[i] - t)) i++; return i }
/** A piece from x[i] to x[i+1]: a + b t + c t² + d t³ with t = x − x[i]. */
export type Piece = [number, number, number, number]
export interface Curve { at: (x: number) => number; pieces: Piece[] | null }

/** The curve through points that are in order of x. */
export function curve(id: CurveMethod, x: number[], y: number[]): Curve {
  const n = x.length, need = CURVES.find(c => c.id === id)!
  if (n < need.least) throw new MathError(`${need.name} needs at least ${need.least} points`)
  if (id === 'lagrange') return { pieces: null, at: t => weights(x, t).reduce((s, w, i) => s + w * y[i], 0) }
  if (id === 'divided') { const c = differences(x, y).map(r => r[r.length - 1]); return { pieces: null, at: t => c.reduceRight((s, v, i) => s * (t - x[i]) + v, 0) } }
  if (id === 'neville') return { pieces: null, at: t => nevilleTable(x, y, t)[n - 1][n - 1] }
  if (id === 'quadratic') return { pieces: null, at: t => { const i = nearest(x, t, 3), [a, b, c] = differences(x.slice(i, i + 3), y.slice(i, i + 3)).map(r => r[r.length - 1]); return a + (t - x[i]) * (b + (t - x[i + 1]) * c) } }
  if (id === 'poly') {
    // The barycentric form stays accurate where the expanded polynomial would lose its digits
    const size = (x[n - 1] - x[0]) / 4 || 1, w = x.map((p, i) => 1 / x.reduce((s, q, j) => (i === j ? s : (s * (p - q)) / size), 1))
    return { pieces: null, at: t => { let a = 0, b = 0; for (let i = 0; i < n; i++) { const d = t - x[i]; if (d === 0) return y[i]; a += (w[i] / d) * y[i]; b += w[i] / d } return a / b } }
  }
  const h = x.slice(1).map((p, i) => p - x[i]), s = h.map((v, i) => (y[i + 1] - y[i]) / v)
  let pieces: Piece[]
  if (id === 'linear') pieces = s.map((v, i) => [y[i], v, 0, 0])
  else if (id === 'pchip') { const d = slopes(h, s); pieces = h.map((w, i) => [y[i], d[i], (3 * s[i] - 2 * d[i] - d[i + 1]) / w, (d[i] + d[i + 1] - 2 * s[i]) / (w * w)]) }
  else {
    // m holds the second derivatives at the points
    let m = Array<number>(n).fill(0)
    if (id === 'natural') { if (n > 2) { const k = n - 2, a = h.slice(0, k), c = h.slice(1), b = a.map((v, i) => 2 * (v + c[i])), d = a.map((_, i) => 6 * (s[i + 1] - s[i])); m = [0, ...tridiagonal([0, ...a.slice(1)], b, [...c.slice(0, k - 1), 0], d), 0] } }
    else {
      // The first two pieces are one cubic, and so are the last two. This removes the outer unknowns.
      const k = n - 2, a = Array<number>(k), b = Array<number>(k), c = Array<number>(k), d = Array<number>(k)
      for (let i = 0; i < k; i++) { a[i] = h[i]; b[i] = 2 * (h[i] + h[i + 1]); c[i] = h[i + 1]; d[i] = 6 * (s[i + 1] - s[i]) }
      const [p, q] = [h[0], h[1]], [u, v] = [h[n - 2], h[n - 3]]
      b[0] += p * (1 + p / q); c[0] -= (p * p) / q; b[k - 1] += u * (1 + u / v); a[k - 1] -= (u * u) / v
      const inner = k === 2 ? linear([[b[0], c[0]], [a[1], b[1]]], d)! : tridiagonal(a, b, c, d)
      m = [inner[0] - (p / q) * (inner[1] - inner[0]), ...inner, inner[k - 1] + (u / v) * (inner[k - 1] - inner[k - 2])]
    }
    pieces = h.map((w, i) => [y[i], s[i] - (w * (2 * m[i] + m[i + 1])) / 6, m[i] / 2, (m[i + 1] - m[i]) / (6 * w)])
  }
  return { pieces, at: t => { let lo = 0, hi = n - 2; while (lo < hi) { const k = (lo + hi + 1) >> 1; if (t >= x[k]) lo = k; else hi = k - 1 } const u = t - x[lo], [a, b, c, d] = pieces[lo]; return t === x[n - 1] ? y[n - 1] : a + u * (b + u * (c + u * d)) } }
}
/** Slopes at the points that keep each piece rising or falling, by Fritsch and Carlson. */
function slopes(h: number[], s: number[]): number[] {
  const n = s.length
  if (n === 1) return [s[0], s[0]]
  const end = (h0: number, h1: number, s0: number, s1: number) => { const d = ((2 * h0 + h1) * s0 - h0 * s1) / (h0 + h1); return d * s0 <= 0 ? 0 : s0 * s1 <= 0 && Math.abs(d) > 3 * Math.abs(s0) ? 3 * s0 : d }
  return [end(h[0], h[1], s[0], s[1]), ...s.slice(1).map((q, i) => { const p = s[i]; if (p * q <= 0) return 0; const a = 2 * h[i + 1] + h[i], b = h[i + 1] + 2 * h[i]; return (a + b) / (a / p + b / q) }), end(h[n - 1], h[n - 2], s[n - 1], s[n - 2])]
}
/** The exact coefficients of the polynomial through fractions, from the constant up. Newton's divided differences, multiplied out. */
export function exactPoly(x: Q[], y: Q[]): Q[] {
  const c = [...y], n = x.length
  for (let k = 1; k < n; k++) for (let i = n - 1; i >= k; i--) c[i] = c[i].sub(c[i - 1]).div(x[i].sub(x[i - k]))
  let p: Q[] = [c[n - 1]]
  for (let i = n - 2; i >= 0; i--) { const q = [Q.of(0), ...p]; p.forEach((v, j) => { q[j] = q[j].sub(v.mul(x[i])) }); q[0] = q[0].add(c[i]); p = q }
  while (p.length > 1 && p[p.length - 1].isZero()) p.pop()
  return p
}
/** Evenly spaced places, or Chebyshev's, which are closer together near the ends. */
export const nodes = (a: number, b: number, n: number, chebyshev: boolean) => Array.from({ length: n }, (_, i) => (chebyshev ? (a + b) / 2 - ((b - a) / 2) * Math.cos((Math.PI * (2 * i + 1)) / (2 * n)) : n === 1 ? (a + b) / 2 : a + ((b - a) * i) / (n - 1)))
