import { MathError } from './errors'

/**
 * Curves whose best fit has no formula. Both start from a grid, where the linear part is solved exactly,
 * and then improve the best few starts with the Levenberg-Marquardt method.
 */
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0)
/** Solves a small linear system by elimination with pivoting, or gives null. */
function linear(A: number[][], b: number[]): number[] | null {
  const n = b.length, m = A.map((r, i) => [...r, b[i]])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let i = c + 1; i < n; i++) if (Math.abs(m[i][c]) > Math.abs(m[p][c])) p = i
    if (!(Math.abs(m[p][c]) > 1e-300)) return null
    ;[m[c], m[p]] = [m[p], m[c]]
    for (let i = c + 1; i < n; i++) { const k = m[i][c] / m[c][c]; for (let j = c; j <= n; j++) m[i][j] -= k * m[c][j] }
  }
  const x = Array<number>(n).fill(0)
  for (let i = n - 1; i >= 0; i--) { let s = m[i][n]; for (let j = i + 1; j < n; j++) s -= m[i][j] * x[j]; x[i] = s / m[i][i] }
  return x.every(Number.isFinite) ? x : null
}
/** The value of the curve at x, and its derivative by each parameter. */
type Curve = (x: number, p: number[]) => [number, number[]]
function improve(f: Curve, p: number[], x: number[], y: number[]): { p: number[]; sse: number } {
  const cost = (q: number[]) => { let s = 0; for (let i = 0; i < x.length; i++) s += (y[i] - f(x[i], q)[0]) ** 2; return Number.isFinite(s) ? s : Infinity }, k = p.length
  let sse = cost(p), damp = 1e-3
  for (let turn = 0; turn < 300; turn++) {
    const H = Array.from({ length: k }, () => Array<number>(k).fill(0)), g = Array<number>(k).fill(0)
    x.forEach((t, i) => { const [v, d] = f(t, p); for (let a = 0; a < k; a++) { g[a] += d[a] * (y[i] - v); for (let b = 0; b < k; b++) H[a][b] += d[a] * d[b] } })
    let moved = false
    while (damp < 1e14) {
      const s = linear(H.map((r, i) => r.map((v, j) => (i === j ? v * (1 + damp) + 1e-300 : v))), g), q = s && p.map((v, i) => v + s[i]), c = q ? cost(q) : Infinity
      if (q && c < sse) { const small = s!.every((v, i) => Math.abs(v) <= 1e-13 * (Math.abs(p[i]) + 1e-13)); p = q; sse = c; damp = Math.max(damp / 8, 1e-15); moved = !small; break }
      damp *= 6
    }
    if (!moved) break
  }
  return { p, sse }
}
const best = (f: Curve, starts: { p: number[]; sse: number }[], x: number[], y: number[], keep: number) => starts.sort((a, b) => a.sse - b.sse).slice(0, keep).map(s => improve(f, s.p, x, y)).reduce((a, b) => (b.sse < a.sse ? b : a))
const centre = (x: number[]): [number, number] => { const m = sum(x) / x.length, s = Math.sqrt(sum(x.map(v => (v - m) ** 2)) / x.length); if (!(s > 0)) throw new MathError('Every x value is the same, so no curve can be fitted'); return [m, s] }

/** y = a / (1 + e^(-b (x - c))): a is the level it approaches, and c is where half of that is reached. */
export function logisticFit(x: number[], y: number[]): { a: number; b: number; c: number } {
  if (new Set(x).size < 4) throw new MathError('A logistic curve needs at least four different x values')
  const [m, s] = centre(x), u = x.map(v => (v - m) / s), lo = Math.min(...u), hi = Math.max(...u), top = Math.max(...y.map(Math.abs)) || 1, w = y.map(v => v / top)
  const f: Curve = (t, [a, b, c]) => { const q = 1 / (1 + Math.exp(-b * (t - c))), d = q * (1 - q); return [a * q, [q, a * d * (t - c), -a * d * b]] }
  const starts: { p: number[]; sse: number }[] = []
  for (const b of [0.3, 0.6, 1, 1.7, 3, 5, 9, 16, 30].flatMap(k => [k, -k])) for (let i = -8; i <= 24; i++) {
    const c = lo + ((hi - lo) * i) / 16, q = u.map(t => 1 / (1 + Math.exp(-b * (t - c)))), a = sum(q.map((v, j) => v * w[j])) / sum(q.map(v => v * v))
    if (Number.isFinite(a)) starts.push({ p: [a, b, c], sse: sum(q.map((v, j) => (w[j] - a * v) ** 2)) })
  }
  const { p: [a, b, c] } = best(f, starts, u, w, 8)
  if (Math.abs(b) < 1e-3 || c < lo - 3 * (hi - lo) || c > hi + 3 * (hi - lo) || Math.abs(a) > 25) throw new MathError('The data does not show where the curve levels off, so a logistic curve cannot be found. Try an exponential.')
  // At least two places on the slope are needed to know how steep it is
  if (new Set(u.filter(t => Math.abs(b * (t - c)) < 7)).size < 2) throw new MathError('The data jumps from one level to another, so the steepness of a logistic curve cannot be found')
  return { a: a * top, b: b / s, c: m + c * s }
}

/** The largest number of waves over the whole data that is searched. */
export const MAX_WAVES = 200
/** y = a sin(b x + c) + d in radians, with a > 0, b > 0 and c from -π to π. */
export function sineFit(x: number[], y: number[]): { a: number; b: number; c: number; d: number } {
  const places = [...new Set(x)].sort((p, q) => p - q)
  if (places.length < 5) throw new MathError('A sine curve needs at least five different x values')
  const [m, s] = centre(x), u = x.map(v => (v - m) / s), span = (places[places.length - 1] - places[0]) / s, mean = sum(y) / y.length, size = Math.max(...y.map(v => Math.abs(v - mean)))
  if (!(size > 0)) throw new MathError('Every y value is the same, so there is no wave')
  const w = y.map(v => (v - mean) / size), gaps = places.slice(1).map((v, i) => (v - places[i]) / s).sort((p, q) => p - q), gap = gaps[Math.floor(gaps.length / 2)]
  // Waves faster than two points each cannot be told from slower ones
  const LOW = 0.3, high = Math.min(MAX_WAVES, (0.5 * span) / gap) * 0.999, turn = (2 * Math.PI) / span
  const at = (waves: number) => {
    const b = waves * turn, A = [[u.length, 0, 0], [0, 0, 0], [0, 0, 0]], r = [0, 0, 0]
    let yy = 0
    for (let i = 0; i < u.length; i++) { const p = Math.sin(b * u[i]), q = Math.cos(b * u[i]), v = w[i]; A[0][1] += p; A[0][2] += q; A[1][1] += p * p; A[1][2] += p * q; A[2][2] += q * q; r[0] += v; r[1] += v * p; r[2] += v * q; yy += v * v }
    A[1][0] = A[0][1]; A[2][0] = A[0][2]; A[2][1] = A[1][2]
    const k = linear(A, r)
    return k && Math.hypot(k[1], k[2]) < 50 ? { p: [k[1], k[2], b, k[0]], sse: yy - k[0] * r[0] - k[1] * r[1] - k[2] * r[2] } : null
  }
  const n = Math.max(8, Math.ceil((high - LOW) * 8)), grid = Array.from({ length: n + 1 }, (_, i) => at(LOW + ((high - LOW) * i) / n)), cost = (i: number) => grid[i]?.sse ?? Infinity
  const starts = grid.flatMap((q, i) => (q && cost(i) <= cost(i - 1) && cost(i) <= cost(i + 1) ? [q] : []))
  if (!starts.length) throw new MathError('No wave was found in this data')
  const f: Curve = (t, [p, q, b, d]) => { const S = Math.sin(b * t), C = Math.cos(b * t); return [p * S + q * C + d, [S, C, t * (p * C - q * S), 1]] }
  const { p: [p, q, b0, d] } = best(f, starts, u, w, 6), k = Math.abs(b0)
  if (k < LOW * turn * 0.8) throw new MathError('The data shows less than a third of a wave, so a sine curve cannot be found. Try a polynomial.')
  // p sin(k u) + q cos(k u) as one sine, with u = (x - m) / s
  const b = k / s, P = b0 < 0 ? -p : p, c = Math.atan2(q, P) - b * m
  return { a: Math.hypot(p, q) * size, b, c: c - 2 * Math.PI * Math.round(c / (2 * Math.PI)), d: d * size + mean }
}
