import { runtime } from '../compile'

/** Ordinary-precision versions of the special functions that are slow to calculate digit by digit. Graphs use them. */
const NODES = [0.0950125098376374, 0.2816035507792589, 0.4580167776572274, 0.6178762444026438, 0.755404408355003, 0.8656312023878318, 0.9445750230732326, 0.9894009349916499], WEIGHTS = [0.1894506104550685, 0.1826034150449236, 0.1691565193950025, 0.1495959888165767, 0.1246289712555339, 0.0951585116824928, 0.0622535239386479, 0.0271524594117541]
/** Gauss's rule with 16 places on each of n equal parts. */
function area(f: (t: number) => number, a: number, b: number, n: number): number {
  const h = (b - a) / n / 2; let s = 0
  for (let i = 0; i < n; i++) { const c = a + h * (2 * i + 1); for (let k = 0; k < 8; k++) s += WEIGHTS[k] * (f(c - h * NODES[k]) + f(c + h * NODES[k])) }
  return s * h
}
const PI = Math.PI, parts = (n: number, x: number) => Math.ceil((Math.abs(n) + Math.abs(x)) / 6) + 3, whole = Number.isInteger
/** Where e^(n t - x sinh t) no longer counts. */
const end = (n: number, x: number) => { let t = 1; while (x * Math.sinh(t) - Math.abs(n) * t < 42) t += 0.5; return t }
/** J of a whole order: the trapezoidal rule on Bessel's integral is exact to rounding. */
const round = (n: number, x: number) => { const m = Math.ceil(1.2 * (Math.abs(x) + Math.abs(n))) + 40; let s = 0; for (let k = 0; k < m; k++) { const t = (2 * PI * k) / m; s += Math.cos(n * t - x * Math.sin(t)) } return s / m }
function J(n: number, x: number): number {
  if (Math.abs(x) > 1e4 || Math.abs(n) > 500) return NaN
  if (whole(n)) return round(n, x)
  if (x < 0) return NaN
  if (!x) return n > 0 ? 0 : NaN
  const t = end(n, x); return (area(t => Math.cos(n * t - x * Math.sin(t)), 0, PI, parts(n, x)) - Math.sin(n * PI) * area(t => Math.exp(-x * Math.sinh(t) - n * t), 0, t, 3 * Math.ceil(t))) / PI
}
function Y(n: number, x: number): number {
  if (!(x > 0) || x > 1e4 || Math.abs(n) > 500) return NaN
  const t = end(n, x), c = Math.cos(n * PI); return (area(t => Math.sin(x * Math.sin(t) - n * t), 0, PI, parts(n, x)) - area(t => Math.exp(n * t - x * Math.sinh(t)) + c * Math.exp(-n * t - x * Math.sinh(t)), 0, t, 3 * Math.ceil(t))) / PI
}
function I(n: number, x: number): number {
  if (x < 0) return whole(n) ? (n % 2 ? -1 : 1) * I(n, -x) : NaN
  if (x > 700) return Infinity
  if (!x) return n ? n > 0 || whole(n) ? 0 : NaN : 1
  const r = area(t => Math.exp(x * Math.cos(t)) * Math.cos(n * t), 0, PI, parts(n, x)); if (whole(n)) return r / PI
  const t = end(n, x); return (r - Math.sin(n * PI) * area(t => Math.exp(-x * Math.cosh(t) - n * t), 0, t, 3 * Math.ceil(t))) / PI
}
const K = (n: number, x: number): number => { if (!(x > 0)) return NaN; const t = end(n, x); return area(t => (Math.exp(-x * Math.cosh(t) + n * t) + Math.exp(-x * Math.cosh(t) - n * t)) / 2, 0, t, 3 * Math.ceil(t)) }
/** Ai, Bi and their slopes: the power series near 0, and Bessel functions of order 1/3 and 2/3 further out. */
function airy(x: number): [number, number, number, number] {
  const r3 = Math.sqrt(3)
  if (Math.abs(x) < 2) {
    const q = x ** 3, sum = (t: number, a: number, b: number) => { let s = t; for (let k = 1; k < 40; k++) { t *= q / (3 * k + a) / (3 * k + b); s += t } return s }, f = sum(1, 0, -1), g = sum(x, 0, 1), f1 = sum((x * x) / 2, 0, 2), g1 = sum(1, 0, -2), a = 0.355028053887817239, b = 0.258819403792806798
    return [a * f - b * g, r3 * (a * f + b * g), a * f1 - b * g1, r3 * (a * f1 + b * g1)]
  }
  const X = Math.abs(x), z = (2 / 3) * X ** 1.5
  if (x > 0) return [(Math.sqrt(X / 3) / PI) * K(1 / 3, z), Math.sqrt(X / 3) * (I(-1 / 3, z) + I(1 / 3, z)), (-X / PI / r3) * K(2 / 3, z), (X / r3) * (I(-2 / 3, z) + I(2 / 3, z))]
  const p = J(1 / 3, z), m = J(-1 / 3, z), u = J(2 / 3, z), v = J(-2 / 3, z)
  return [(Math.sqrt(X) / 3) * (p + m), Math.sqrt(X / 3) * (m - p), (X / 3) * (u - v), (X / r3) * (u + v)]
}
const EVEN = [1 / 12, -1 / 720, 1 / 30240, -1 / 1209600, 1 / 47900160, -691 / 1307674368000]
function zeta(s: number): number {
  if (s === 1) return NaN
  if (s < 0) return 2 ** s * PI ** (s - 1) * Math.sin((PI * s) / 2) * gamma(1 - s) * zeta(1 - s)
  const n = 14; let r = 0; for (let k = 1; k < n; k++) r += k ** -s
  const b = n ** -s; r += (b * n) / (s - 1) + b / 2
  let t = (b * s) / n; for (let k = 0; k < 6; k++) { r += EVEN[k] * t; t *= ((s + 2 * k + 1) * (s + 2 * k + 2)) / n / n }
  return r
}
const M = runtime as unknown as Record<string, (x: number) => number>, gamma = (x: number) => M.gamma(x)
function erfinv(y: number): number {
  if (!(Math.abs(y) < 1)) return Math.abs(y) === 1 ? y * Infinity : NaN
  const l = Math.log(1 - y * y), a = 0.147, c = 2 / (PI * a) + l / 2; let x = Math.sign(y) * Math.sqrt(Math.sqrt(c * c - l / a) - c)
  for (let k = 0; k < 3; k++) { const e = (M.erf(x) - y) * (Math.sqrt(PI) / 2) * Math.exp(x * x); x -= e / (1 + x * e) }
  return x
}
export const quick: Record<string, (...x: number[]) => number> = { besselj: J, bessely: Y, besseli: I, besselk: K, zeta, erfinv, airyai: x => airy(x)[0], airybi: x => airy(x)[1], airyaid: x => airy(x)[2], airybid: x => airy(x)[3] }
