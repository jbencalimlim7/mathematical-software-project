import { type Expr, freeSyms } from '../ast'
import { diff } from '../calculus'
import { compileReal } from '../compile'
import { MathError } from '../errors'
import { simplify } from '../simplify'
import type { Mesh, P } from './mesh'

/** Finite elements with triangles of six points, for one or two unknown functions of x, y and the time t. */

// ------------------------------------------------------------ equations with a band of numbers around the diagonal
export class Band {
  readonly w: number; readonly a: Float64Array; private piv: Int32Array | null = null
  constructor(readonly n: number, readonly b: number) { this.w = 3 * b + 1; if (n * this.w > 6e7) throw new MathError('This needs too much memory. Ask for fewer triangles.', 'limit'); this.a = new Float64Array(n * this.w) }
  add(i: number, j: number, v: number) { this.a[i * this.w + j - i + this.b] += v }
  only(i: number) { this.a.fill(0, i * this.w, (i + 1) * this.w); this.a[i * this.w + this.b] = 1 }
  times(x: Float64Array): Float64Array { const { n, b, w, a } = this, y = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0; const o = i * w + b - i; for (let j = Math.max(0, i - b); j <= Math.min(n - 1, i + b); j++) s += a[o + j] * x[j]; y[i] = s } return y }
  /** Elimination with exchange of rows. False when the equations have no single answer. */
  factor(): boolean {
    const { n, b, w, a } = this, piv = (this.piv = new Int32Array(n)); let big = 0; for (let i = 0; i < n; i++) big = Math.max(big, Math.abs(a[i * w + b]))
    for (let k = 0; k < n; k++) {
      const last = Math.min(n - 1, k + b); let p = k, m = Math.abs(a[k * w + b]), t = m; for (let i = k + 1; i <= last; i++) { const v = Math.abs(a[i * w + k - i + b]); if (v > t) { t = v; p = i } } if (m > 0.1 * t) p = k; else m = t; piv[k] = p; if (!(m > 1e-13 * big)) return false
      const end = Math.min(n - 1, k + 2 * b), ok = k * w + b - k; if (p !== k) { const op = p * w + b - p; for (let j = k; j <= end; j++) { const v = a[ok + j]; a[ok + j] = a[op + j]; a[op + j] = v } }
      const d = 1 / a[ok + k]; for (let i = k + 1; i <= last; i++) { const oi = i * w + b - i, l = a[oi + k] * d; if (l === 0) continue; a[oi + k] = l; for (let j = k + 1; j <= end; j++) a[oi + j] -= l * a[ok + j] }
    }
    return true
  }
  solve(y: Float64Array): Float64Array { const { n, b, w, a, piv } = this, x = y.slice(); for (let k = 0; k < n; k++) { const p = piv![k]; if (p !== k) { const v = x[k]; x[k] = x[p]; x[p] = v } const v = x[k]; if (v) for (let i = k + 1; i <= Math.min(n - 1, k + b); i++) x[i] -= a[i * w + b - i + k] * v } for (let k = n - 1; k >= 0; k--) { let s = x[k]; const o = k * w + b - k; for (let j = k + 1; j <= Math.min(n - 1, k + 2 * b); j++) s -= a[o + j] * x[j]; x[k] = s / a[o + k] } return x }
}
/** An order of the points in which neighbors stand close together (Cuthill and McKee). Returns the place of each point and the largest distance. */
export function ordered(m: Mesh): { at: Int32Array; reach: number } {
  const n = m.p.length, near = Array.from({ length: n }, () => new Set<number>()); for (const t of m.t) for (const a of t) for (const b of t) if (a !== b) near[a].add(b); const list = near.map(s => [...s].sort((a, b) => near[a].size - near[b].size))
  const walk = (s: number) => { const seen = new Uint8Array(n), q = [s]; seen[s] = 1; for (let i = 0; i < q.length; i++) for (const b of list[q[i]]) if (!seen[b]) { seen[b] = 1; q.push(b) } return q }; let s = 0; for (let i = 0; i < 4; i++) { const q = walk(s); s = q[q.length - 1] } const q = walk(s), at = new Int32Array(n); q.forEach((v, i) => { at[v] = i }); let reach = 0; for (const t of m.t) for (const a of t) for (const b of t) reach = Math.max(reach, Math.abs(at[a] - at[b])); return { at, reach }
}

// ------------------------------------------------------------ the triangle with six points
const A1 = (6 - Math.sqrt(15)) / 21, A2 = (6 + Math.sqrt(15)) / 21, W1 = (155 - Math.sqrt(15)) / 2400, W2 = (155 + Math.sqrt(15)) / 2400
const Q: [number, number, number][] = [[1 / 3, 1 / 3, 9 / 80], [A1, A1, W1], [1 - 2 * A1, A1, W1], [A1, 1 - 2 * A1, W1], [A2, A2, W2], [1 - 2 * A2, A2, W2], [A2, 1 - 2 * A2, W2]]
export const form = (r: number, s: number) => { const q = 1 - r - s; return [q * (2 * q - 1), r * (2 * r - 1), s * (2 * s - 1), 4 * q * r, 4 * r * s, 4 * s * q] }
const slope = (r: number, s: number) => { const q = 1 - r - s; return [[1 - 4 * q, 1 - 4 * q], [4 * r - 1, 0], [0, 4 * s - 1], [4 * (q - r), -4 * r], [4 * s, 4 * r], [-4 * s, 4 * (q - s)]] }
const N = Q.map(q => form(q[0], q[1])), DN = Q.map(q => slope(q[0], q[1]))
export const GQ = Q.length
/** For each triangle and inner point: x, y, the weight, and the slopes of the six forms. */
export interface Geo { x: Float64Array; y: Float64Array; w: Float64Array; g: Float64Array }
export function geometry(m: Mesh): Geo { const K = m.t.length * GQ, o: Geo = { x: new Float64Array(K), y: new Float64Array(K), w: new Float64Array(K), g: new Float64Array(K * 12) }; m.t.forEach((t, e) => { for (let q = 0; q < GQ; q++) { const k = e * GQ + q; let x = 0, y = 0, a = 0, b = 0, c = 0, d = 0; for (let i = 0; i < 6; i++) { const [px, py] = m.p[t[i]]; x += N[q][i] * px; y += N[q][i] * py; a += DN[q][i][0] * px; b += DN[q][i][1] * px; c += DN[q][i][0] * py; d += DN[q][i][1] * py } const J = a * d - b * c; o.x[k] = x; o.y[k] = y; o.w[k] = Math.abs(J) * Q[q][2]; for (let i = 0; i < 6; i++) { o.g[k * 12 + 2 * i] = (DN[q][i][0] * d - DN[q][i][1] * c) / J; o.g[k * 12 + 2 * i + 1] = (-DN[q][i][0] * b + DN[q][i][1] * a) / J } } }); return o }
export const FORMS = N
const E3: [number, number][] = [[0.5 - Math.sqrt(0.15), 5 / 18], [0.5, 4 / 9], [0.5 + Math.sqrt(0.15), 5 / 18]]
/** Inner points of a boundary edge: the values of its three forms, the place, the length that belongs to it, and the direction out. */
export const rim = (m: Mesh, n: [number, number, number]) => E3.map(([s, w]) => { const f = [(1 - s) * (1 - 2 * s), s * (2 * s - 1), 4 * s * (1 - s)], d = [4 * s - 3, 4 * s - 1, 4 - 8 * s], at = (k: 0 | 1, c: number[]) => c.reduce((t, v, i) => t + v * m.p[n[i]][k], 0), dx = at(0, d), dy = at(1, d), l = Math.hypot(dx, dy); return { f, x: at(0, f), y: at(1, f), w: w * l, out: [dy / l, -dx / l] as P } })

// ------------------------------------------------------------ the equations
/** The letters of a formula, in this order: x, y, t, and for each unknown its value, its two slopes and its speed. */
export type Fn = { c: number; f?: undefined; uses: Set<string> } | { f: (...v: number[]) => number; uses: Set<string> }
export const fn = (e: Expr, vars: string[]): Fn => { const s = simplify(e), uses = freeSyms(s), f = compileReal(s, vars); if (![...uses].some(v => vars.includes(v))) { const c = f(...vars.map(() => 0)); if (!Number.isFinite(c)) throw new MathError('A number in the equation is not defined'); return { c, uses: new Set() } } return { f, uses } }
const on = (f: Fn, z: number[]) => (f.f ? f.f(z[0], z[1], z[2], z[3], z[4], z[5], z[6], z[7], z[8], z[9], z[10]) : f.c)
/** One equation: mass · (speed) = div(kx u_x, ky u_y) + F, with the slopes of F for every letter of the unknowns. */
export interface Eq { mass: Fn; k: [Fn, Fn]; dk: [Fn | null, Fn | null][]; F: Fn; dF: (Fn | null)[][] }
export const eqOf = (mass: Expr, k: [Expr, Expr], F: Expr, names: string[], vars: string[]): Eq => { const d = (e: Expr, v: string) => { if (!freeSyms(e).has(v)) return null; const q = fn(diff(e, v), vars); return !q.f && q.c === 0 ? null : q }; return { mass: fn(mass, vars), k: [fn(k[0], vars), fn(k[1], vars)], dk: names.map(n => [d(k[0], n), d(k[1], n)]), F: fn(F, vars), dF: names.map(n => [n, `${n}_x`, `${n}_y`, `${n}_t`].map(v => d(F, v))) } }
/** `flux` is what flows in, k times the slope outward, and `mixed` lets h (g − u) flow in. */
export type Rule = { kind: 'value'; g: Fn } | { kind: 'flux'; g: Fn } | { kind: 'mixed'; h: Fn; g: Fn }
export interface Problem { eqs: Eq[]; /** What happens at a side, for each unknown. */ rule: (tag: string, loop: number) => (Rule | null)[]; order: 0 | 1 | 2 }
export class Solver {
  readonly m: number; readonly n: number; readonly geo: Geo; readonly at: Int32Array; readonly reach: number; readonly dof: number
  private fixed: { d: number; p: P; g: Fn }[] = []; private isFixed: Uint8Array; private sides: { i: number; n: [number, number, number]; r: Rule; q: ReturnType<typeof rim> }[] = []
  /** The slopes of the equations stay the same all the time. */ readonly still: boolean; readonly plain: boolean; private lu: { B: Band; key: string } | null = null; turns = 0
  constructor(readonly mesh: Mesh, readonly prob: Problem) {
    this.m = prob.eqs.length; this.n = mesh.p.length; this.geo = geometry(mesh); const o = ordered(mesh); this.at = o.at; this.reach = this.m * (o.reach + 1) - 1; this.dof = this.n * this.m; this.isFixed = new Uint8Array(this.dof); const seen = new Map<number, Fn>()
    for (const e of mesh.edges) prob.rule(e.tag, e.loop).forEach((r, i) => { if (!r) return; if (r.kind === 'value') for (const k of e.n) seen.set(this.id(k, i), r.g); else if (r.kind === 'mixed' || r.g.f || r.g.c) this.sides.push({ i, n: e.n, r, q: rim(mesh, e.n) }) }); mesh.p.forEach((p, k) => { for (let i = 0; i < this.m; i++) { const d = this.id(k, i), g = seen.get(d); if (g) { this.fixed.push({ d, p, g }); this.isFixed[d] = 1 } } })
    const js = prob.eqs.flatMap(e => [...e.k, ...e.dk.flat(), ...e.dF.flat()]).concat(this.sides.flatMap(s => (s.r.kind === 'mixed' ? [s.r.h] : []))), use = js.flatMap(f => (f ? [...f.uses] : [])), free = (u: string) => u !== 'x' && u !== 'y'; this.plain = !use.some(u => free(u) && u !== 't') && prob.eqs.every(e => e.dk.every(d => !d[0] && !d[1])); this.still = this.plain && !use.includes('t')
  }
  id(node: number, i: number) { return this.at[node] * this.m + i }
  get pinned() { return this.fixed.length }
  /** The values that the edges ask for at the time t. */
  edge(t: number, u: Float64Array) { for (const { d, p, g } of this.fixed) { const v = g.f ? g.f(p[0], p[1], t) : g.c; if (!Number.isFinite(v)) throw new MathError(`The value at the edge is not defined at (${+p[0].toPrecision(4)}, ${+p[1].toPrecision(4)})`); u[d] = v } return u }
  /** Adds what is missing in every equation to R, and its slopes to J: a · mass + slopes for u + s · slopes for the speed. */
  put(t: number, U: Float64Array, V: Float64Array | null, W: Float64Array | null, R: Float64Array | null, J: Band | null, a: number, s: number) {
    const { geo, mesh, m } = this, z = Array<number>(11).fill(0), D = new Int32Array(6), eqs = this.prob.eqs; z[2] = t
    for (let e = 0; e < mesh.t.length; e++) {
      const T = mesh.t[e]; for (let i = 0; i < 6; i++) D[i] = this.at[T[i]] * m
      for (let q = 0; q < GQ; q++) {
        const k = e * GQ + q, w = geo.w[k], g = k * 12, f = N[q], acc = [0, 0]; z[0] = geo.x[k]; z[1] = geo.y[k]; for (let c = 0; c < m; c++) { let u = 0, ux = 0, uy = 0, v = 0, b = 0; for (let i = 0; i < 6; i++) { const y = U[D[i] + c]; u += f[i] * y; ux += geo.g[g + 2 * i] * y; uy += geo.g[g + 2 * i + 1] * y; if (V) v += f[i] * V[D[i] + c]; if (W) b += f[i] * W[D[i] + c] } z[3 + 4 * c] = u; z[4 + 4 * c] = ux; z[5 + 4 * c] = uy; z[6 + 4 * c] = v; acc[c] = b }
        for (let c = 0; c < m; c++) {
          const E = eqs[c], kx = on(E.k[0], z), ky = on(E.k[1], z), F = on(E.F, z), M = W || J ? on(E.mass, z) : 0; if (!Number.isFinite(kx + ky + F + M)) { this.lost = [z[0], z[1], z[3]]; return false }
          if (R) { const px = kx * z[4 + 4 * c], py = ky * z[5 + 4 * c], r = M * acc[c] - F; for (let i = 0; i < 6; i++) R[D[i] + c] += w * (px * geo.g[g + 2 * i] + py * geo.g[g + 2 * i + 1] + r * f[i]) }
          if (J) for (let d = 0; d < m; d++) {
            const dF = E.dF[d], dk = E.dk[d], f0 = dF[0] ? on(dF[0], z) : 0, f1 = dF[1] ? on(dF[1], z) : 0, f2 = dF[2] ? on(dF[2], z) : 0, f3 = s && dF[3] ? on(dF[3], z) : 0, k1 = dk[0] ? on(dk[0], z) * z[4 + 4 * c] : 0, k2 = dk[1] ? on(dk[1], z) * z[5 + 4 * c] : 0, same = c === d; if (!same && !f0 && !f1 && !f2 && !f3 && !k1 && !k2) continue
            for (let i = 0; i < 6; i++) { const gx = geo.g[g + 2 * i], gy = geo.g[g + 2 * i + 1], row = D[i] + c; if (this.isFixed[row]) continue; const o = row * J.w + J.b - row; for (let j = 0; j < 6; j++) { const hx = geo.g[g + 2 * j], hy = geo.g[g + 2 * j + 1]; let v = -f[i] * ((f0 + s * f3) * f[j] + f1 * hx + f2 * hy) + (k1 * gx + k2 * gy) * f[j]; if (same) v += kx * gx * hx + ky * gy * hy + a * M * f[i] * f[j]; J.a[o + D[j] + d] += w * v } }
          }
        }
      }
    }
    for (const { i, n, r, q } of this.sides) for (const p of q) { const g = r.g.f ? r.g.f(p.x, p.y, t) : r.g.c; let h = 0, u = 0; if (r.kind === 'mixed') { h = r.h.f ? r.h.f(p.x, p.y, t) : r.h.c; for (let c = 0; c < 3; c++) u += p.f[c] * U[this.id(n[c], i)] } if (!Number.isFinite(g + h)) throw new MathError('The rule of an edge is not defined everywhere'); for (let c = 0; c < 3; c++) { const row = this.id(n[c], i); if (R) R[row] -= p.w * p.f[c] * (r.kind === 'mixed' ? h * (g - u) : g); if (J && h && !this.isFixed[row]) for (let d = 0; d < 3; d++) J.add(row, this.id(n[d], i), p.w * h * p.f[c] * p.f[d]) } }
    if (J) for (const { d } of this.fixed) J.only(d); return true
  }
  lost: [number, number, number] | null = null
  /** Finds U at the time t with a · mass · (U − B) + rest = 0, where the speed is V0 + s · (U − B). */
  settle(t: number, start: Float64Array, a: number, B: Float64Array, s = 0, V0: Float64Array | null = null, most = 25): Float64Array | null {
    let U: Float64Array = this.edge(t, start.slice()); const key = `${a}|${s}|${this.still ? '' : t}`, speed = (u: Float64Array): Float64Array | null => V0 && u.map((v, i) => V0[i] + s * (v - B[i])), left = (u: Float64Array) => { const R = new Float64Array(this.dof); const ok = this.put(t, u, speed(u), a ? u.map((v, i) => a * (v - B[i])) : null, R, null, a, s); for (const { d } of this.fixed) R[d] = 0; return ok ? R : null }, norm = (v: Float64Array) => Math.sqrt(v.reduce((x, y) => x + y * y, 0) / v.length)
    const fresh = () => { const J = new Band(this.dof, this.reach); if (!this.put(t, U, speed(U), null, null, J, a, s) || !J.factor()) return false; this.lu = { B: J, key }; return true }; const R0 = left(U); if (!R0) return null; let R: Float64Array = R0, now = false; if (!this.lu || (this.lu.key !== key && (this.plain || !this.lu.key.startsWith(`${a}|${s}|`)))) { if (!fresh()) return null; now = true }
    let r = norm(R); for (let it = 0; it < most; it++) {
      this.turns++; const d = this.lu!.B.solve(R), size = Math.max(norm(U), 1e-12); let f = 1, V: Float64Array | null = null, S: Float64Array | null = null, q = Infinity; if (this.plain) { U = U.map((v, i) => v - d[i]); return U.every(Number.isFinite) ? U : null }
      for (let k = 0; k < (now ? 10 : 1); k++, f /= 2) { V = U.map((v, i) => v - f * d[i]); S = left(V); q = S ? norm(S) : Infinity; if (q < r * (1 - 0.1 * f) || r < 1e-13) break } const step = f * norm(d)
      if (S && V && (q < r || step < 1e-9 * size)) { const slow = q > 0.25 * r; U = V; R = S; r = q; now = false; if (step < 1e-7 * size || r === 0) return U; if (slow) { if (!fresh()) return null; now = true } } else { if (now || !fresh()) return null; now = true }
    }
    return null
  }
}
/** Two unknown letters at most, in the order that formulas expect. */
export const lettersOf = (names: string[]) => ['x', 'y', 't', ...names.flatMap(n => [n, `${n}_x`, `${n}_y`, `${n}_t`])]
/** Values of one unknown in the order of the points. */
export const pull = (s: Solver, U: Float64Array, i: number) => Array.from({ length: s.n }, (_, k) => U[s.id(k, i)])

/** Follows the equations in time. `show` gets the state at even times. */
export function follow(s: Solver, u0: Float64Array, v0: Float64Array | null, T: number, steps: number, show: (t: number, U: Float64Array, k: number) => void, until = Infinity): string {
  const dt = T / steps; let U: Float64Array = s.edge(0, u0.slice()); show(0, U, 0)
  if (s.prob.order === 1) { const g = 1 - Math.SQRT1_2, one = (t: number, d: number, U0: Float64Array, deep: number): Float64Array | null => { const a = 1 / (g * d), X = s.settle(t + g * d, U0, a, U0), Y = X && s.settle(t + d, X, a, U0.map((v, i) => v + ((1 - g) / g) * (X[i] - v))); if (Y) return Y.every(v => Math.abs(v) < 1e12) ? Y : null; if (deep >= 5) return null; const h = one(t, d / 2, U0, deep + 1); return h && one(t + d / 2, d / 2, h, deep + 1) }; for (let k = 0; k < steps; k++) { if (Date.now() > until) return `time ran out|${k * dt}`; const Y = one(k * dt, dt, U, 0); if (!Y) return `stopped|${k * dt}`; U = Y; show((k + 1) * dt, U, k + 1) } return '' }
  // Waves: the mean of the acceleration at both ends of a step (Newmark)
  const z = new Float64Array(s.dof), hold = s.edge(0, new Float64Array(s.dof).fill(NaN)), h = 1e-3 * dt, e1 = s.edge(h, z.slice()), e2 = s.edge(2 * h, z.slice()); let V: Float64Array = v0!.map((v, i) => (Number.isNaN(hold[i]) ? v : (4 * e1[i] - 3 * hold[i] - e2[i]) / (2 * h)))
  const R = new Float64Array(s.dof), M = new Band(s.dof, s.reach); if (!s.put(0, U, V, null, R, null, 0, 0)) return 'stopped|0'; massOf(s, M); for (let i = 0; i < s.dof; i++) R[i] = -R[i]; for (let i = 0; i < s.dof; i++) if (!Number.isNaN(hold[i])) { M.only(i); R[i] = (e2[i] - 2 * e1[i] + hold[i]) / (h * h) } if (!M.factor()) return 'stopped|0'; let A = M.solve(R)
  for (let k = 0; k < steps; k++) { if (Date.now() > until) return `time ran out|${k * dt}`; const t = k * dt, B = U.map((v, i) => v + dt * V[i] + 0.25 * dt * dt * A[i]), V1 = V.map((v, i) => v + 0.5 * dt * A[i]), X = s.settle(t + dt, B, 4 / (dt * dt), B, 2 / dt, V1); if (!X || !X.every(v => Math.abs(v) < 1e12)) return `stopped|${t}`; const A1 = X.map((v, i) => (4 / (dt * dt)) * (v - B[i])); V = V1.map((v, i) => v + 0.5 * dt * A1[i]); A = A1; U = X; show(t + dt, U, k + 1) }
  return ''
}
/** The mass of the points: products of the forms with the mass of each equation. */
export function massOf(s: Solver, B: Band) { const { mesh, geo, m } = s, z = Array<number>(11).fill(0); mesh.t.forEach((T, e) => { for (let q = 0; q < GQ; q++) { const k = e * GQ + q; z[0] = geo.x[k]; z[1] = geo.y[k]; for (let c = 0; c < m; c++) { const w = geo.w[k] * on(s.prob.eqs[c].mass, z); for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) B.add(s.id(T[i], c), s.id(T[j], c), w * N[q][i] * N[q][j]) } } }) }
/** The smallest values λ with −div(k grad u) + … = λ · mass · u, and their shapes (Lanczos on the inverse). */
export function modes(s: Solver, count: number): { lam: number[]; shapes: Float64Array[] } {
  const M = new Band(s.dof, s.reach), K = new Band(s.dof, s.reach), hold = s.edge(0, new Float64Array(s.dof).fill(NaN)), free = Array.from(hold, Number.isNaN), area = s.geo.w.reduce((a, b) => a + b, 0), shift = 1 / area; massOf(s, M); const zero = new Float64Array(s.dof); if (!s.put(0, zero, null, null, null, K, shift, 0) || !K.factor()) throw new MathError('No shapes of vibration could be found'); const clean = (v: Float64Array) => v.map((x, i) => (free[i] ? x : 0)), dot = (a: Float64Array, b: Float64Array) => { let t = 0; for (let i = 0; i < a.length; i++) t += a[i] * b[i]; return t }
  const size = Math.min(free.filter(Boolean).length, Math.max(40, 3 * count + 20)), V: Float64Array[] = [], MV: Float64Array[] = [], H: number[][] = Array.from({ length: size }, () => Array<number>(size).fill(0)); let v: Float64Array = clean(Float64Array.from({ length: s.dof }, (_, i) => Math.sin(1.7 * i + 0.3) + 0.4)), used = 0
  for (let j = 0; j < size; j++) { let mv = clean(M.times(v)); for (let r = 0; r < 2; r++) { for (let i = 0; i < V.length; i++) { const c = dot(MV[i], v); for (let k = 0; k < v.length; k++) v[k] -= c * V[i][k] } } mv = clean(M.times(v)); const l = Math.sqrt(dot(v, mv)); if (!(l > 1e-12)) break; v = v.map(x => x / l); mv = mv.map(x => x / l); V.push(v); MV.push(mv); used++; const w = clean(K.solve(mv)); for (let i = 0; i <= j; i++) H[i][j] = H[j][i] = dot(MV[i], w); v = w }
  const { val, vec } = jacobi(H.slice(0, used).map(r => r.slice(0, used))), order = val.map((_, i) => i).sort((a, b) => val[b] - val[a]).slice(0, count); return { lam: order.map(i => 1 / val[i] - shift), shapes: order.map(i => { const u = new Float64Array(s.dof); V.forEach((q, j) => { for (let k = 0; k < u.length; k++) u[k] += vec[j][i] * q[k] }); return u }) }
}
function jacobi(A: number[][]) { const n = A.length, V = A.map((_, i) => A.map((_, j) => +(i === j))); for (let turn = 0; turn < 60; turn++) { let off = 0; for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) { off = Math.max(off, Math.abs(A[p][q])); if (Math.abs(A[p][q]) < 1e-300) continue; const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c; for (let k = 0; k < n; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = c * a - s * b; A[k][q] = s * a + c * b } for (let k = 0; k < n; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = c * a - s * b; A[q][k] = s * a + c * b } for (let k = 0; k < n; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - s * b; V[k][q] = s * a + c * b } } if (off < 1e-16 * Math.abs(A[0][0])) break } return { val: A.map((r, i) => r[i]), vec: V } }

// ------------------------------------------------------------ reading a solution
/** The triangle that holds a point, and the place in it. */
export function find(m: Mesh, [x, y]: P): { e: number; r: number; s: number } | null { let best: { e: number; r: number; s: number } | null = null, miss = 1e-3; for (let e = 0; e < m.t.length; e++) { const t = m.t[e], [a, b, c] = t.map(i => m.p[i]), J = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); let r = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / J, s = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / J; if (r < -0.3 || s < -0.3 || r + s > 1.3) continue; for (let k = 0; k < 6; k++) { const f = form(r, s), d = slope(r, s); let X = -x, Y = -y, p = 0, q = 0, u = 0, v = 0; for (let i = 0; i < 6; i++) { const z = m.p[t[i]]; X += f[i] * z[0]; Y += f[i] * z[1]; p += d[i][0] * z[0]; q += d[i][1] * z[0]; u += d[i][0] * z[1]; v += d[i][1] * z[1] } const D = p * v - q * u; r -= (v * X - q * Y) / D; s -= (p * Y - u * X) / D } const o = Math.max(-r, -s, r + s - 1); if (o < miss) { miss = o; best = { e, r, s } } if (o <= 1e-9) return best } return best }
export const value = (m: Mesh, u: ArrayLike<number>, w: { e: number; r: number; s: number }) => form(w.r, w.s).reduce((t, f, i) => t + f * u[m.t[w.e][i]], 0)
/** The integral of a function of the place, the value and the slopes over the shape. */
export function total(m: Mesh, geo: Geo, u: ArrayLike<number>, f: (x: number, y: number, u: number, ux: number, uy: number) => number): number { let s = 0; m.t.forEach((T, e) => { for (let q = 0; q < GQ; q++) { const k = e * GQ + q; let v = 0, a = 0, b = 0; for (let i = 0; i < 6; i++) { const y = u[T[i]]; v += N[q][i] * y; a += geo.g[k * 12 + 2 * i] * y; b += geo.g[k * 12 + 2 * i + 1] * y } s += geo.w[k] * f(geo.x[k], geo.y[k], v, a, b) } }); return s }
/** What flows in through each side: the integral of (kx u_x, ky u_y) · n, or of −u v · n for what a flow v carries. */
export function through(m: Mesh, u: ArrayLike<number>, k: (x: number, y: number, u: number) => [number, number], carry = false): Map<string, number> {
  const own = new Map<number, number>(); m.t.forEach((t, e) => [3, 4, 5].forEach(j => own.set(t[j], e))); const out = new Map<string, number>()
  for (const E of m.edges) { const e = own.get(E.n[2])!, t = m.t[e], j = t.indexOf(E.n[2]) - 3, turned = t[j] !== E.n[0]; let sum = 0; rim(m, E.n).forEach((q, i) => { const s0 = E3[i][0], s = turned ? 1 - s0 : s0, [r, z] = j === 0 ? [s, 0] : j === 1 ? [1 - s, s] : [0, 1 - s], d = slope(r, z), f = form(r, z); let a = 0, b = 0, c = 0, g = 0, v = 0, p = 0, w = 0; for (let n = 0; n < 6; n++) { const P = m.p[t[n]], y = u[t[n]]; a += d[n][0] * P[0]; b += d[n][1] * P[0]; c += d[n][0] * P[1]; g += d[n][1] * P[1]; p += d[n][0] * y; w += d[n][1] * y; v += f[n] * y } const D = a * g - b * c, ux = (p * g - w * c) / D, uy = (w * a - p * b) / D, K = k(q.x, q.y, v); sum += q.w * (carry ? -v * (K[0] * q.out[0] + K[1] * q.out[1]) : K[0] * ux * q.out[0] + K[1] * uy * q.out[1]) }); out.set(E.tag, (out.get(E.tag) ?? 0) + sum) } return out
}
