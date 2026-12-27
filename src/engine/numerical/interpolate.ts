import { MathError } from '../errors'
import { Q } from '../rational'
import { linear, tridiagonal } from './types'

export type CurveMethod = 'poly' | 'linear' | 'natural' | 'notaknot' | 'pchip'
export const CURVES: { id: CurveMethod; name: string; about: string; least: number }[] = [
  { id: 'poly', name: 'One polynomial', least: 1, about: 'One curve through all points. With many evenly spaced points it can swing wildly near the ends.' },
  { id: 'linear', name: 'Straight lines', least: 2, about: 'Joins neighbouring points. It never overshoots, but it has corners.' },
  { id: 'natural', name: 'Natural cubic spline', least: 2, about: 'Smooth cubic pieces that end without bending.' },
  { id: 'notaknot', name: 'Cubic spline (not-a-knot)', least: 4, about: 'Smooth cubic pieces. Usually the most accurate spline when nothing is known about the ends.' },
  { id: 'pchip', name: 'Shape-preserving cubic', least: 2, about: 'Smooth pieces that rise only where the points rise (PCHIP).' },
]
/** A piece from x[i] to x[i+1]: a + b t + c t² + d t³ with t = x − x[i]. */
export type Piece = [number, number, number, number]
export interface Curve { at: (x: number) => number; pieces: Piece[] | null }

/** The curve through points that are in order of x. */
export function curve(id: CurveMethod, x: number[], y: number[]): Curve {
  const n = x.length, need = CURVES.find(c => c.id === id)!
  if (n < need.least) throw new MathError(`${need.name} needs at least ${need.least} points`)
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
