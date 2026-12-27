import { finite, linear } from './types'

/** Methods that follow u' = f(t, u) step by step. */
export type Rhs = (t: number, u: number[]) => number[]
export type StepMethod = 'euler' | 'midpoint' | 'heun' | 'rk4' | 'abm4' | 'beuler' | 'trapezoid' | 'rk45'
export const STEPPERS: { id: StepMethod; name: string; order: number; implicit: boolean; about: string }[] = [
  { id: 'euler', name: 'Euler', order: 1, implicit: false, about: 'Follows the slope at the start of each step. The simplest method, and the least accurate.' },
  { id: 'midpoint', name: 'Midpoint (RK2)', order: 2, implicit: false, about: 'Uses the slope in the middle of the step.' },
  { id: 'heun', name: 'Improved Euler (Heun)', order: 2, implicit: false, about: 'Uses the average of the slopes at both ends of the step.' },
  { id: 'rk4', name: 'Runge-Kutta 4', order: 4, implicit: false, about: 'Four slopes in each step. The usual first choice.' },
  { id: 'abm4', name: 'Adams-Bashforth-Moulton 4', order: 4, implicit: false, about: 'Uses the steps before, so it needs only two new slopes in each step.' },
  { id: 'beuler', name: 'Backward Euler', order: 1, implicit: true, about: 'Solves for the end of each step. It stays calm on stiff equations, where other methods explode.' },
  { id: 'trapezoid', name: 'Trapezoid (implicit)', order: 2, implicit: true, about: 'Like backward Euler, but more accurate.' },
  { id: 'rk45', name: 'Adaptive (Dormand-Prince)', order: 5, implicit: false, about: 'Chooses its own steps to meet the tolerance.' },
]
export interface Path { t: number[]; u: number[][]; evals: number; ok: boolean; why: string; /** Steps that the adaptive method tried again. */ again?: number }

const plus = (u: number[], h: number, k: number[]) => u.map((v, i) => v + h * k[i])
export function jacobian(f: Rhs, t: number, u: number[]): number[][] {
  const cols = u.map((v, j) => { const h = 1e-6 * Math.max(1, Math.abs(v)), a = f(t, u.map((q, i) => (i === j ? q + h : q))), b = f(t, u.map((q, i) => (i === j ? q - h : q))); return a.map((q, i) => (q - b[i]) / (2 * h)) })
  return u.map((_, i) => cols.map(c => c[i]))
}
/** Solves y = c + h f(t, y) with Newton's method. */
function implicitStep(f: Rhs, t: number, c: number[], h: number, guess: number[]): number[] | null {
  let y = guess
  for (let k = 0; k < 30; k++) {
    const v = f(t, y), J = jacobian(f, t, y), s = linear(J.map((r, i) => r.map((q, j) => +(i === j) - h * q)), y.map((q, i) => c[i] + h * v[i] - q))
    if (!s) return null
    y = y.map((q, i) => q + s[i])
    if (!finite(...y)) return null
    if (Math.max(...s.map((q, i) => Math.abs(q) / Math.max(1, Math.abs(y[i])))) < 1e-13) return y
  }
  return y
}
const A = [[1 / 5], [3 / 40, 9 / 40], [44 / 45, -56 / 15, 32 / 9], [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729], [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656], [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84]], CT = [1 / 5, 3 / 10, 4 / 5, 8 / 9, 1, 1], E5 = [71 / 57600, 0, -71 / 16695, 71 / 1920, -17253 / 339200, 22 / 525, -1 / 40]

export function follow(id: StepMethod, f0: Rhs, t0: number, u0: number[], t1: number, n: number, tol = 1e-8, limit = 200000): Path {
  let evals = 0
  const f: Rhs = (t, u) => { evals++; return f0(t, u) }, T = [t0], U = [u0], done = (ok = true, why = '', again?: number): Path => ({ t: T, u: U, evals, ok, why, again }), far = (t: number) => done(false, `The solution grows without bound or is not defined near ${+t.toPrecision(4)}`)
  if (id === 'rk45') {
    let t = t0, u = u0, h = (t1 - t0) / 100, k1 = f(t, u), again = 0
    for (let k = 0; k < limit; k++) {
      if (Math.abs(h) >= Math.abs(t1 - t)) h = t1 - t
      const K = [k1]
      let y = u
      for (let i = 0; i < 6; i++) { y = u.map((v, j) => v + h * A[i].reduce((s, a, m) => s + a * K[m][j], 0)); K.push(f(t + CT[i] * h, y)) }
      const e = Math.max(...u.map((v, j) => Math.abs(h * E5.reduce((s, a, m) => s + a * K[m][j], 0)) / (tol * Math.max(1, Math.abs(v), Math.abs(y[j])))))
      if (finite(...y, ...K[6]) && e <= 1) { t = h === t1 - t ? t1 : t + h; u = y; k1 = K[6]; T.push(t); U.push(u); if (t === t1) return done(true, '', again); if (Math.max(...u.map(Math.abs)) > 1e15) return { ...far(t), again } } else again++
      h *= Number.isFinite(e) ? Math.min(5, Math.max(0.2, 0.9 * Math.max(e, 1e-10) ** -0.2)) : 0.2
      if (Math.abs(h) < 1e-14 * Math.max(1e-3, Math.abs(t))) return { ...far(t), again }
    }
    return done(false, `It needs more than ${limit} steps. The equation is probably stiff: try the implicit trapezoid method.`, again)
  }
  const h = (t1 - t0) / n, past: number[][] = []
  let u = u0
  const rk4 = (t: number, v: number[], k1: number[]) => { const k2 = f(t + h / 2, plus(v, h / 2, k1)), k3 = f(t + h / 2, plus(v, h / 2, k2)), k4 = f(t + h, plus(v, h, k3)); return v.map((q, i) => q + (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i])) }
  for (let k = 0; k < n; k++) {
    const t = t0 + k * h, s = k === n - 1 ? t1 : t0 + (k + 1) * h
    let y: number[] | null
    switch (id) {
      case 'euler': y = plus(u, h, f(t, u)); break
      case 'midpoint': y = plus(u, h, f(t + h / 2, plus(u, h / 2, f(t, u)))); break
      case 'heun': { const a = f(t, u), b = f(s, plus(u, h, a)); y = u.map((v, i) => v + (h / 2) * (a[i] + b[i])); break }
      case 'rk4': y = rk4(t, u, f(t, u)); break
      case 'abm4': {
        past.push(f(t, u))
        if (k < 3) { y = rk4(t, u, past[k]); break }
        const [d, c, b, a] = past.slice(-4), g = u.map((v, i) => v + (h / 24) * (55 * a[i] - 59 * b[i] + 37 * c[i] - 9 * d[i])), e = f(s, g)
        y = u.map((v, i) => v + (h / 24) * (9 * e[i] + 19 * a[i] - 5 * b[i] + c[i])); break
      }
      case 'beuler': y = implicitStep(f, s, u, h, u); break
      default: { const a = f(t, u); y = implicitStep(f, s, plus(u, h / 2, a), h / 2, u) }
    }
    if (!y || !finite(...y) || Math.max(...y.map(Math.abs)) > 1e150) return far(s)
    u = y; T.push(s); U.push(u)
  }
  return done()
}
/** How much one step multiplies a solution of u' = λu, for z = hλ. Above 1 the method explodes where the solution dies out. */
export function growth(id: StepMethod, re: number, im: number): number | null {
  const mul = ([a, b]: number[], [c, d]: number[]) => [a * c - b * d, a * d + b * c], z = [re, im], poly = (n: number) => { let p = [1, 0], s = [1, 0]; for (let k = 1; k <= n; k++) { p = mul(p, z).map(v => v / k); s = [s[0] + p[0], s[1] + p[1]] } return Math.hypot(s[0], s[1]) }
  if (id === 'euler') return poly(1)
  if (id === 'midpoint' || id === 'heun') return poly(2)
  if (id === 'rk4') return poly(4)
  if (id === 'beuler') return 1 / Math.hypot(1 - re, im)
  if (id === 'trapezoid') return Math.hypot(1 + re / 2, im / 2) / Math.hypot(1 - re / 2, im / 2)
  return id === 'abm4' ? (Math.hypot(re, im) > 1.2 && re < 0 ? 2 : 0.5) : null
}
