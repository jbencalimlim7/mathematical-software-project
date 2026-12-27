import { MathError } from '../errors'
import { legendre } from './quadrature'
import { finite, tridiagonal } from './types'

type F1 = (x: number) => number
type F2 = (x: number, y: number) => number
export type PdeKind = 'heat' | 'wave' | 'poisson' | 'bvp'
export type PdeMethod = 'ftcs' | 'btcs' | 'cn' | 'leapfrog' | 'newmark' | 'jacobi' | 'gs' | 'sor' | 'fd' | 'fem'
export const PDES: { id: PdeKind; name: string; tex: string; about: string }[] = [
  { id: 'heat', name: 'Heat', tex: 'u_t=k\\,u_{xx}+s(x,t)', about: 'Heat or another quantity that spreads along a rod' },
  { id: 'wave', name: 'Wave', tex: 'u_{tt}=c^2u_{xx}+s(x,t)', about: 'A string that is held at both ends' },
  { id: 'poisson', name: 'Laplace and Poisson', tex: 'u_{xx}+u_{yy}=f(x,y)', about: 'A steady state on a rectangle with given edges' },
  { id: 'bvp', name: 'Boundary value problem', tex: "p\\,y''+q\\,y'+r\\,y=f(x)", about: 'An ordinary equation with a value given at each end' },
]
export const GRIDS: { id: PdeMethod; kind: PdeKind; name: string; about: string }[] = [
  { id: 'cn', kind: 'heat', name: 'Crank-Nicolson', about: 'Accurate, and stable for every step size.' },
  { id: 'btcs', kind: 'heat', name: 'Implicit (backward)', about: 'Stable for every step size, and less accurate in time.' },
  { id: 'ftcs', kind: 'heat', name: 'Explicit (forward)', about: 'The simplest method. It explodes when the time steps are too long.' },
  { id: 'leapfrog', kind: 'wave', name: 'Explicit (leapfrog)', about: 'Fast and accurate. It explodes when the time steps are too long.' },
  { id: 'newmark', kind: 'wave', name: 'Implicit (Newmark)', about: 'Stable for every step size.' },
  { id: 'sor', kind: 'poisson', name: 'Over-relaxation (SOR)', about: 'Gauss-Seidel that goes a little too far on purpose, which is much faster.' },
  { id: 'gs', kind: 'poisson', name: 'Gauss-Seidel', about: 'Uses each new value at once.' },
  { id: 'jacobi', kind: 'poisson', name: 'Jacobi', about: 'Replaces every value by the average of its neighbours. Slow.' },
  { id: 'fd', kind: 'bvp', name: 'Finite differences', about: 'Replaces the derivatives by differences between neighbouring points.' },
  { id: 'fem', kind: 'bvp', name: 'Finite elements', about: 'Builds the solution from small straight pieces that satisfy the equation on average.' },
]
export interface Line { a: number; b: number; nx: number; T: number; nt: number; k: number; s: F2; start: F1; speed: F1; left: F1; right: F1 }
export interface Moving { x: number[]; t: number[]; u: number[][]; ok: boolean }
const even = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => (i === n ? b : a + ((b - a) * i) / n))

/** The heat and wave equations on a line. `frames` limits how many times are kept, and the last one is always there. */
export function march(id: PdeMethod, q: Line, frames = 60): Moving {
  const { nx, nt, k, s } = q, x = even(q.a, q.b, nx), dx = (q.b - q.a) / nx, dt = q.T / nt, every = Math.max(1, Math.ceil(nt / frames)), out: Moving = { x, t: [0], u: [], ok: true }, ends = (u: number[], t: number) => { u[0] = q.left(t); u[nx] = q.right(t); return u }
  let u = x.map(q.start), old = u
  // The ends follow their own rule from the start, also where the two rules do not meet
  out.u.push(u)
  u = ends([...u], 0)
  const bend = (v: number[], i: number) => v[i - 1] - 2 * v[i] + v[i + 1], inner = nx - 1, keep = (n: number) => { if (n % every === 0 || n === nt) { out.t.push(n === nt ? q.T : n * dt); out.u.push(u) } }
  const implicit = (m: number, rhs: F1, t: number) => { const l = q.left(t), r = q.right(t), d = Array.from({ length: inner }, (_, i) => rhs(i + 1)); d[0] += m * l; d[inner - 1] += m * r; return [l, ...tridiagonal(Array(inner).fill(-m), Array(inner).fill(1 + 2 * m), Array(inner).fill(-m), d), r] }
  if (id === 'ftcs' || id === 'btcs' || id === 'cn') {
    const r = (k * dt) / dx ** 2
    for (let n = 1; n <= nt; n++) {
      const t = n * dt, p = t - dt, v = u
      if (id === 'ftcs') u = ends(v.map((y, i) => (i && i < nx ? y + r * bend(v, i) + dt * s(x[i], p) : 0)), t)
      // The first steps are backward ones of half length, so that a jump at the start does not ripple through the solution
      else if (id === 'btcs') u = implicit(r, i => v[i] + dt * s(x[i], t), t)
      else if (n <= 2) { const w = implicit(r / 2, i => v[i] + (dt / 2) * s(x[i], p + dt / 2), p + dt / 2); u = implicit(r / 2, i => w[i] + (dt / 2) * s(x[i], t), t) }
      else u = implicit(r / 2, i => v[i] + (r / 2) * bend(v, i) + (dt / 2) * (s(x[i], p) + s(x[i], t)), t)
      if (!finite(...u) || Math.max(...u.map(Math.abs)) > 1e60) { out.ok = false; out.t.push(t); out.u.push(v); return out }
      keep(n)
    }
    return out
  }
  const r = ((k * dt) / dx) ** 2, first = (v: number[]) => v.map((y, i) => (i && i < nx ? y + dt * q.speed(x[i]) + (r / 2) * bend(v, i) + (dt ** 2 / 2) * s(x[i], 0) : 0))
  for (let n = 1; n <= nt; n++) {
    const t = n * dt, p = t - dt, v = u, w = old
    if (n === 1) u = id === 'leapfrog' ? ends(first(v), t) : implicit(r / 4, i => v[i] + dt * q.speed(x[i]) + (r / 4) * bend(v, i) + (dt ** 2 / 4) * (s(x[i], 0) + s(x[i], t)), t)
    else if (id === 'leapfrog') u = ends(v.map((y, i) => (i && i < nx ? 2 * y - w[i] + r * bend(v, i) + dt ** 2 * s(x[i], p) : 0)), t)
    else u = implicit(r / 4, i => 2 * v[i] - w[i] + (r / 4) * (2 * bend(v, i) + bend(w, i)) + (dt ** 2 / 4) * (s(x[i], t) + 2 * s(x[i], p) + s(x[i], p - dt)), t)
    old = v
    if (!finite(...u) || Math.max(...u.map(Math.abs)) > 1e60) { out.ok = false; out.t.push(t); out.u.push(v); return out }
    keep(n)
  }
  return out
}

export interface Plate { a: number; b: number; c: number; d: number; nx: number; ny: number; f: F2; edge: F2; tol: number; max: number }
export interface Settled { x: number[]; y: number[]; u: number[][]; /** The largest change in each round. */ change: number[]; ok: boolean; omega: number }
/** u_xx + u_yy = f on a rectangle, with the edge given, by going over the grid again and again. */
export function plate(id: PdeMethod, q: Plate): Settled {
  const { nx, ny } = q, x = even(q.a, q.b, nx), y = even(q.c, q.d, ny), hx = 1 / ((q.b - q.a) / nx) ** 2, hy = 1 / ((q.d - q.c) / ny) ** 2, D = 2 * (hx + hy), change: number[] = []
  let u = y.map((v, j) => x.map((w, i) => (i === 0 || j === 0 || i === nx || j === ny ? q.edge(w, v) : 0)))
  const edge = u.flatMap((r, j) => r.filter((_, i) => i === 0 || j === 0 || i === nx || j === ny)), F = y.map(v => x.map(w => q.f(w, v)))
  if (!finite(...edge)) throw new MathError('The edge has no value at some points')
  if (!finite(...F.slice(1, -1).flatMap(r => r.slice(1, -1)))) throw new MathError('f(x, y) has no value at some points of the rectangle')
  const mid = edge.reduce((s, v) => s + v, 0) / edge.length
  for (let j = 1; j < ny; j++) for (let i = 1; i < nx; i++) u[j][i] = mid
  // The best factor follows from how fast Jacobi's method settles on this grid
  const rho = (2 * (hx * Math.cos(Math.PI / nx) + hy * Math.cos(Math.PI / ny))) / D, omega = id === 'sor' ? 2 / (1 + Math.sqrt(1 - rho * rho)) : 1
  for (let k = 0; k < q.max; k++) {
    const from = u, to = id === 'jacobi' ? u.map(r => [...r]) : u
    let most = 0
    for (let j = 1; j < ny; j++) for (let i = 1; i < nx; i++) { const v = (hx * (from[j][i - 1] + from[j][i + 1]) + hy * (from[j - 1][i] + from[j + 1][i]) - F[j][i]) / D, d = omega * (v - from[j][i]); to[j][i] = from[j][i] + d; if (Math.abs(d) > most) most = Math.abs(d) }
    u = to; change.push(most)
    if (most <= q.tol) return { x, y, u, change, ok: true, omega }
  }
  return { x, y, u, change, ok: false, omega }
}

/** p y'' + q y' + r y = f between a and b, with a value at each end. */
export interface Ends { a: number; b: number; ya: number; yb: number; p: F1; q: F1; r: F1; f: F1 }
export function boundary(id: PdeMethod, e: Ends, n: number): { x: number[]; y: number[] } {
  const x = even(e.a, e.b, n), h = (e.b - e.a) / n, m = n - 1, A = Array<number>(m).fill(0), B = Array<number>(m).fill(0), C = Array<number>(m).fill(0), R = Array<number>(m).fill(0)
  if (id === 'fd') for (let i = 0; i < m; i++) { const t = x[i + 1], p = e.p(t) / h ** 2, q = e.q(t) / (2 * h); A[i] = p - q; B[i] = -2 * p + e.r(t); C[i] = p + q; R[i] = e.f(t) }
  else {
    // Divided by p first, so that the weak form needs no derivative of p
    const [z, w] = legendre(4)
    for (let k = 0; k < n; k++) for (let g = 0; g < 4; g++) {
      const s = (z[g] + 1) / 2, t = x[k] + s * h, W = (w[g] * h) / 2, P = e.p(t), q = e.q(t) / P, r = e.r(t) / P, f = e.f(t) / P, N = [1 - s, s], d = [-1 / h, 1 / h]
      for (const i of [0, 1]) {
        const row = k + i - 1
        if (row < 0 || row >= m) continue
        R[row] += W * f * N[i]
        for (const j of [0, 1]) { const v = W * (-d[i] * d[j] + q * d[j] * N[i] + r * N[i] * N[j]), c = j - i; if (c < 0) A[row] += v; else if (c > 0) C[row] += v; else B[row] += v }
      }
    }
  }
  if (!finite(...A, ...B, ...C, ...R)) throw new MathError("The equation divides by zero or has no value inside the interval, so this method cannot be used. The factor in front of y'' must not be 0.")
  R[0] -= A[0] * e.ya; R[m - 1] -= C[m - 1] * e.yb
  const y = [e.ya, ...tridiagonal(A, B, C, R), e.yb]
  if (!finite(...y) || Math.max(...y.map(Math.abs)) > 1e12 * Math.max(1, Math.abs(e.ya), Math.abs(e.yb), ...R.map(Math.abs))) throw new MathError('This problem has no single solution, or the grid hits a special case. Try another number of steps or other ends.')
  return { x, y }
}
