import { cancel, expand, toPoly } from '../algebra'
import { contains, type Expr, has, isFn, isNum, isSym, num, ONE, sym, ZERO } from '../ast'
import { cabs, cadd, cdiv, cmul, csub, type Z as P } from '../complex/plane'
import { MathError } from '../errors'
import { readInput, resolve, type Scope } from '../evaluate'
import { eig, expm, solve, Z } from '../linalg/numeric'
import { readValues } from '../model/own'
import type { Reader } from '../numerical/read'
import { toText } from '../print'
import { lettersOf, linearIn, valueOf } from '../signals/pieces'
import { add_, div_, mul_, neg_, pow_, simplify } from '../simplify'
import { decimal, places, quotient } from '../transforms/fractions'

/** G(s) = n(s)/d(s) e^(−delay s), or G(z) for a system in steps of T. Coefficients start with the power 0, once exact and once as numbers. */
export interface TF { N: Expr[]; D: Expr[]; n: number[]; d: number[]; delay: number; /** 0 for a system without steps. */ T: number }
export const order = (g: TF) => g.d.length - 1
const trim = (p: number[]) => { const q = [...p]; while (q.length > 1 && q[q.length - 1] === 0) q.pop(); return q }
export const polyMul = (a: number[], b: number[]) => { const o = Array<number>(a.length + b.length - 1).fill(0); a.forEach((x, i) => b.forEach((y, j) => { o[i + j] += x * y })); return o }
export const polyAdd = (a: number[], b: number[], k = 1) => trim(Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (a[i] ?? 0) + k * (b[i] ?? 0)))
export const polyAt = (p: number[], z: P): P => { let v: P = [0, 0]; for (let i = p.length - 1; i >= 0; i--) v = cadd(cmul(v, z), [p[i], 0]); return v }
const make = (N: Expr[], D: Expr[], delay: number, T: number): TF => ({ N, D, n: trim(N.map(c => valueOf(c)[0])), d: trim(D.map(c => valueOf(c)[0])), delay, T })
/** A system from numbers. */
export const tf = (n: number[], d: number[], T = 0, delay = 0): TF => { const a = trim(n), b = trim(d); return { N: a.map(dec), D: b.map(dec), n: a, d: b, delay, T } }
/** A decimal as a fraction, with all its digits. */
export function dec(v: number): Expr { if (Number.isInteger(v) && Math.abs(v) < 1e15) return num(v); const k = Math.max(0, Math.min(290, 15 - Math.ceil(Math.log10(Math.abs(v) || 1)))); if (k <= 13) return decimal(v); return div_(num(Math.round(v * 10 ** Math.min(k, 22))), pow_(num(10), Math.min(k, 22))) as Expr }
export const polyExpr = (p: Expr[], v: string) => simplify(add_(ZERO, ...p.map((c, i) => mul_(c, pow_(sym(v), i)))))
export const varOf = (g: TF) => (g.T ? 'z' : 's')
export const ratio = (g: TF): Expr => cancel(div_(polyExpr(g.N, varOf(g)), polyExpr(g.D, varOf(g))))
const joined = (e: Expr, v: string, delay: number, T: number): TF => { const q = quotient(e, v); if (!q) throw new MathError(`Enter a quotient of polynomials in ${v}, such as 1/(${v}^2 + 2${v} + 5)`); return make(q.n, q.d, delay, T) }
export const times = (a: TF, b: TF): TF => joined(mul_(ratio(a), ratio(b)), varOf(a), a.delay + b.delay, a.T)
/** L/(1 + L) and its relatives, without a delay. */
export const closed = (L: TF): TF => { const D = Array.from({ length: Math.max(L.N.length, L.D.length) }, (_, i) => simplify(add_(L.D[i] ?? ZERO, L.N[i] ?? ZERO))); while (D.length > 1 && valueOf(D[D.length - 1])[0] === 0) D.pop(); return make(L.N, D, 0, L.T) }
export const gainOf = (g: TF, k: number): TF => ({ ...g, N: g.N.map(c => simplify(mul_(dec(k), c))), n: g.n.map(c => k * c) })

/** The letters of the box with values, on top of the stored ones. */
export function lettered(r: Reader, k = 'par'): Scope { const t = r.text(k); if (!t) return r.scope; const l = readValues(t, r, 'the letters'); return { ...r.scope, vars: { ...r.scope.vars, ...Object.fromEntries(l.map(([n, v]) => [n, `(${toText(dec(v))})`])) } } }
/** Reads G(s) with a delay e^(−Ts), or G(z). */
export function parse(src: string, what: string, v: 's' | 'z', scope: Scope, T = 0): { g: TF; raw: Expr; e: Expr } {
  if (!src) throw new MathError(`Enter ${what}, such as ${v === 's' ? '1/(s^2 + 2s + 5)' : '0.2/(z - 0.8)'}`, 'syntax')
  let raw = readInput(src.replace(/^\s*[A-Za-z]\w*\s*\(\s*[sz]\s*\)\s*=/, ''), scope); if (raw.k === 'assign') raw = raw.value; if (raw.k === 'rel') raw = raw.r
  const e = simplify(resolve(raw, scope, [v])), other = v === 's' ? 'z' : 's', left = lettersOf(e, v).filter(q => q !== 'i')
  if (left.includes(other)) throw new MathError(`Write ${what} with the letter ${v}`); if (left.length) throw new MathError(`Give ${left.join(', ')} a value in the box for letters, such as ${left[0]} = 2`)
  let delay = 0; const keep: Expr[] = [], walk = (x: Expr, sign: number) => {
    if (x.k === 'mul') return x.a.forEach(q => walk(q, sign)); if (x.k === 'div') { walk(x.n, sign); walk(x.d, -sign); return } if (x.k === 'neg') { keep.push(num(-1)); walk(x.x, sign); return }
    const u = isFn(x, 'exp') ? x.a[0] : x.k === 'pow' && isSym(x.b, 'e') ? x.e : null, l = u && v === 's' ? linearIn(u, v) : null
    if (l) { delay -= sign * valueOf(l[0])[0]; keep.push(sign > 0 ? pow_(sym('e'), l[1]) : pow_(sym('e'), neg_(l[1]))) } else keep.push(sign > 0 ? x : pow_(x, -1))
  }; walk(e, 1)
  if (delay < 0) throw new MathError(`${what[0].toUpperCase()}${what.slice(1)} looks into the future. A delay is written e^(-2s).`)
  const f = simplify(mul_(ONE, ...keep)); if (contains(f, x => x.k === 'fn' && has(x, v)) || contains(f, x => x.k === 'pow' && has(x.e, v))) throw new MathError('A delay must multiply the whole system, as in e^(-2s)/(s + 1)')
  if (has(f, 'i')) throw new MathError('The coefficients must be real numbers')
  const g = joined(f, v, delay, T); if (g.n.length > 13 || g.d.length > 13) throw new MathError('Use at most the power 12', 'limit'); return { g, raw, e }
}
/** Numbers that a person would type. Others come from a calculation, and exact roots of them would be slow and of no use. */
export const short = (p: Expr[]) => p.every(c => toText(c).length < 12)
const found = new WeakMap<TF, { zeros: P[]; poles: P[] }>()
export function rootsOf(g: TF): { zeros: P[]; poles: P[] } { const old = found.get(g); if (old) return old; const p = (short([...g.N, ...g.D]) ? places({ n: g.N, d: g.D }) : null) ?? { zeros: roots(g.n), poles: roots(g.d) }, by = (a: P, b: P) => (Math.abs(a[0] - b[0]) > 1e-9 * (1 + Math.abs(a[0])) ? b[0] - a[0] : b[1] - a[1]), o = { zeros: [...p.zeros].sort(by), poles: [...p.poles].sort(by) }; found.set(g, o); return o }
/** All roots at once, from a first guess when there is one. */
export function roots(p0: number[], guess?: P[]): P[] {
  const p = trim(p0), n = p.length - 1; if (n < 1) return []
  const size = Math.max(1e-3, ...p.slice(0, n).map((c, i) => Math.abs(c / p[n]) ** (1 / (n - i)))); let z: P[] = guess?.length === n ? guess.map((q, i) => [q[0] + 1e-7 * size * Math.cos(i), q[1] + 1e-7 * size * Math.sin(i + 1)]) : Array.from({ length: n }, (_, k) => [size * 0.8 * Math.cos((2 * Math.PI * k) / n + 0.4), size * 0.8 * Math.sin((2 * Math.PI * k) / n + 0.4)])
  for (let s = 0; s < 300; s++) { let off = 0; z = z.map((q, i) => { let d: P = [p[n], 0]; z.forEach((w, j) => { if (j !== i) d = cmul(d, csub(q, w)) }); const c = cdiv(polyAt(p, q), d); if (!Number.isFinite(c[0]) || !Number.isFinite(c[1])) return q; off = Math.max(off, cabs(c)); return csub(q, c) }); if (off < 1e-14 * size) break }
  return z.map(q => [Math.abs(q[0]) < 1e-12 * size ? 0 : q[0], Math.abs(q[1]) < 1e-10 * (1e-6 * size + cabs(q)) ? 0 : q[1]])
}
export type Verdict = 'stable' | 'border' | 'unstable'
export function verdict(poles: P[], T: number): Verdict { const m = poles.map(p => (T ? cabs(p) - 1 : p[0])), top = Math.max(-Infinity, ...m); if (top < -1e-9) return 'stable'; if (top > 1e-7) return 'unstable'; const on = poles.filter((_, i) => m[i] >= -1e-9); return on.some((p, i) => on.some((q, j) => i !== j && cabs(csub(p, q)) < 1e-5)) ? 'unstable' : 'border' }
/** The value at a frequency, with the delay. */
export function freq(g: TF, w: number): P { const z: P = g.T ? [Math.cos(w * g.T), Math.sin(w * g.T)] : [0, w], v = cdiv(polyAt(g.n, z), polyAt(g.d, z)); return g.delay ? cmul(v, [Math.cos(w * g.delay), -Math.sin(w * g.delay)]) : v }
/** e^(−delay s) as a quotient of the power n, which has the size 1 at every frequency. */
export function pade(delay: number, n = 5): { n: number[]; d: number[] } { let c = 1; const d = [1]; for (let k = 1; k <= n; k++) { c *= ((n - k + 1) / (k * (2 * n - k + 1))) * delay; d.push(c) } return { n: d.map((v, i) => (i % 2 ? -v : v)), d } }
/** The poles of the loop with feedback. A delay is replaced by a close quotient. */
export function loopPoles(L: TF): P[] { if (!L.delay) { const g = closed(L); return rootsOf(g).poles } const p = pade(L.delay); return roots(polyAdd(polyMul(L.d, p.d), polyMul(L.n, p.n))) }

// ------------------------------------------------------------ states
export interface SS { A: number[][]; B: number[][]; C: number[][]; D: number[][]; T: number }
/** The states of a chain: each one is the slope of the one before. */
export function states(g: TF): SS { const n = order(g), a = g.d.map(v => v / g.d[n]), b = g.n.map(v => v / g.d[n]); if (b.length > n + 1) throw new MathError('This system takes slopes of its input, so it cannot be simulated. Add a fast pole, such as 1/(0.01s + 1).'); const D = b[n] ?? 0; return { A: Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i < n - 1 ? (j === i + 1 ? 1 : 0) : -a[j]))), B: Array.from({ length: n }, (_, i) => [i === n - 1 ? 1 : 0]), C: [Array.from({ length: n }, (_, j) => (b[j] ?? 0) - D * a[j])], D: [[D]], T: g.T } }
/** e^(Ah) and the parts that a held and a rising input add in one step. */
export function hold(A: number[][], B: number[][], h: number): { F: number[][]; G: number[][]; H: number[][] } {
  const n = A.length, m = B[0]?.length ?? 1; if (!n) return { F: [], G: [], H: [] }
  const M = new Z(n + 2 * m, n + 2 * m); for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) M.set(i, j, A[i][j] * h); for (let j = 0; j < m; j++) M.set(i, n + j, B[i][j] * h) } for (let j = 0; j < m; j++) M.set(n + j, n + m + j, 1)
  const E = expm(M), part = (c: number, w: number) => Array.from({ length: n }, (_, i) => Array.from({ length: w }, (_, j) => E.R(i, c + j))); return { F: part(0, n), G: part(n, m), H: part(n + m, m) }
}
/** The output for an input that is a straight line between its samples. `x0` is the start. */
export function simulate(g: TF, u: number[], h: number, x0?: number[]): number[] {
  const S = states(g), n = S.A.length, c = S.C[0], d = S.D[0][0], y: number[] = []; let x = x0 ? [...x0] : Array<number>(n).fill(0)
  if (g.T) { for (let k = 0; k < u.length; k++) { y.push(c.reduce((s, v, i) => s + v * x[i], d * u[k])); x = S.A.map((l, i) => l.reduce((s, v, j) => s + v * x[j], S.B[i][0] * u[k])) } return y }
  const { F, G, H } = hold(S.A, S.B, h), lag = g.delay / h, late = (k: number) => { const q = k - lag; if (q < -1e-9) return 0; const i = Math.min(u.length - 1, Math.floor(q + 1e-9)), f = q - i; return f > 1e-9 && i + 1 < u.length ? u[i] + f * (u[i + 1] - u[i]) : u[i] }
  for (let k = 0; k < u.length; k++) { const p = late(k), q = late(k + 1 < u.length ? k + 1 : k); y.push(c.reduce((s, v, i) => s + v * x[i], d * p)); x = F.map((l, i) => l.reduce((s, v, j) => s + v * x[j], G[i][0] * p + H[i][0] * (q - p))) }
  return y
}
/** The loop e = r − y with a delay in it: the output, and what the loop sees. The step h must divide the delay. */
export function delayed(L: TF, r: number[], h: number): number[] {
  const S = states({ ...L, delay: 0 }), n = S.A.length, lag = Math.max(1, Math.round(L.delay / h)), { F, G, H } = hold(S.A, S.B, h), y: number[] = [], w: number[] = []; let x = Array<number>(n).fill(0)
  // w is the output before the delay, so the error up to the next step is known
  const out = (k: number) => (k >= lag ? w[k - lag] : 0)
  for (let k = 0; k < r.length; k++) { y.push(out(k)); const e = r[k] - y[k]; w.push(S.C[0].reduce((s, v, i) => s + v * x[i], S.D[0][0] * e)); const f = (r[k + 1] ?? r[k]) - (k + 1 >= lag ? w[k + 1 - lag] : 0); x = F.map((l, i) => l.reduce((s, v, j) => s + v * x[j], G[i][0] * e + H[i][0] * (f - e))) }
  return y
}
/** How long to look: until the slowest part has faded, or until a growing one is large. */
export function horizon(poles: P[], delay = 0): number { const re = poles.map(p => p[0]).filter(v => Math.abs(v) > 1e-7), grow = Math.max(0, ...re), im = Math.max(0, ...poles.map(p => Math.abs(p[1]))); if (grow) return Math.min(1e6, 4 / grow) + 3 * delay; const slow = Math.min(...re.map(v => -v)); return nice((re.length ? 7 / slow : im ? (8 * 2 * Math.PI) / im : 10) + 3 * delay) }
/** Enough points to see the fastest wave of a run. */
export const points = (least: number, time: number, poles: P[]) => Math.min(200000, Math.max(least, Math.ceil((time * Math.max(0, ...poles.map(p => Math.abs(p[1])))) / (2 * Math.PI) * 40)))
export const nice = (v: number) => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].find(k => k * p >= v * 0.999)! * p }
/** G at every step for an input that is held between samples. */
export function held(g: TF, T: number): TF {
  const lag = g.delay / T, k = Math.round(lag); if (Math.abs(lag - k) > 1e-6) throw new MathError('The delay must be a whole number of sampling times here')
  if (!order(g)) return tf(g.n.map(v => v / g.d[0]), [...Array<number>(k).fill(0), 1], T)
  const S = states({ ...g, delay: 0 }), { F, G } = hold(S.A, S.B, T), t = fromStates({ A: F, B: G, C: S.C, D: S.D, T }); return k ? tf(t.n, [...Array<number>(k).fill(0), ...t.d], T) : t
}
/** The characteristic polynomial, from the power 0 up, by Faddeev and LeVerrier, with the matrices of the adjugate. */
export function faddeev(A: number[][]): { p: number[]; M: number[][][] } { const n = A.length, p = Array<number>(n + 1).fill(0), M: number[][][] = []; p[n] = 1; let W: number[][] = eye(n); for (let k = 1; k <= n; k++) { M.push(W); const AW = mm(A, W), c = -AW.reduce((s, l, i) => s + l[i], 0) / k; p[n - k] = c; W = AW.map((l, i) => l.map((v, j) => v + (i === j ? c : 0))) } return { p, M } }
export const mm = (a: number[][], b: number[][]) => a.map(l => b[0].map((_, j) => l.reduce((s, v, k) => s + v * b[k][j], 0)))
export const madd = (a: number[][], b: number[][], k = 1) => a.map((l, i) => l.map((v, j) => v + k * b[i][j]))
export const flip = (a: number[][]) => a[0].map((_, j) => a.map(l => l[j]))
export const eye = (n: number, k = 1): number[][] => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? k : 0)))
export function fromStates(S: SS, out = 0, inp = 0): TF { const { p, M } = faddeev(S.A), n = S.A.length, top = Array<number>(n + 1).fill(0); M.forEach((W, k) => { top[n - 1 - k] = S.C[out].reduce((s, c, i) => s + c * W[i].reduce((q, v, j) => q + v * S.B[j][inp], 0), 0) }); const big = Math.max(...top.map(Math.abs), ...S.B.flat().map(Math.abs)), N = top.map((v, i) => (Math.abs(v) < 1e-13 * big ? 0 : v) + S.D[out][inp] * p[i]); return tf(N, p, S.T) }
export const eigen = (A: number[][]): P[] => (A.length ? eig(Z.from(A)).values.map((v): P => [Math.abs(v[0]) < 1e-12 ? 0 : v[0], Math.abs(v[1]) < 1e-10 ? 0 : v[1]]) : [])
export const inverse = (a: number[][]): number[][] => real(solve(Z.from(a), Z.eye(a.length)))
export const real = (z: Z) => Array.from({ length: z.r }, (_, i) => Array.from({ length: z.c }, (_, j) => z.R(i, j)))
/** The settled spread P of a Kalman filter for x⁺ = A x + w, y = C x + v, by doubling. */
export function riccati(A: number[][], C: number[][], Q: number[][], R: number[][]): number[][] | null { let a = flip(A), g = mm(mm(flip(C), inverse(R)), C), h = Q; const n = A.length; for (let k = 0; k < 60; k++) { let w: number[][]; try { w = inverse(madd(eye(n), mm(g, h))) } catch { return null } const aw = mm(a, w), h2 = madd(h, mm(mm(flip(a), h), mm(w, a))), g2 = madd(g, mm(mm(aw, g), flip(a))), off = Math.max(...madd(h2, h, -1).flat().map(Math.abs)), big = Math.max(...h2.flat().map(Math.abs)); a = mm(aw, a); g = g2; h = h2.map((l, i) => l.map((v, j) => (v + h2[j][i]) / 2)); if (!(big < 1e14)) return null; if (off < 1e-13 * big) return h } return null }

// ------------------------------------------------------------ margins
export interface Margins { /** Places where the size is 1, with the distance to −180°. */ gain: { w: number; pm: number }[]; /** Places where the angle is −180°, with the factor that is left. */ phase: { w: number; gm: number }[]; grid: number[]; L: P[]; angle: number[] }
export function band(g: TF, poles: P[], zeros: P[]): [number, number] { const s = [...poles, ...zeros].map(p => (g.T ? cabs(csub([1, 0], p)) / g.T : cabs(p))).filter(v => v > 1e-6); if (g.delay) s.push(1 / g.delay); const lo = Math.min(...s, ...(s.length ? [] : [1])), hi = Math.max(...s, ...(s.length ? [] : [1])); return g.T ? [Math.min(lo / 30, Math.PI / g.T / 100), Math.PI / g.T] : [lo / 30, hi * 30] }
export function margins(g: TF, range?: [number, number]): Margins {
  const { zeros, poles } = rootsOf(g), [lo0, hi0] = range ?? band(g, poles, zeros), wide = g.T ? [lo0, hi0] : [lo0 / 100, hi0 * 100], k = g.delay ? 6000 : 3000, grid = Array.from({ length: k + 1 }, (_, i) => wide[0] * (wide[1] / wide[0]) ** (i / k)), L = grid.map(w => freq(g, w)), angle: number[] = []
  // The first angle comes from the powers at 0, so that an integrator starts at −90°
  L.forEach((z, i) => { let a = Math.atan2(z[1], z[0]); if (!i) { const lag = poles.filter(p => (g.T ? cabs(csub(p, [1, 0])) < 1e-7 : cabs(p) < 1e-9)).length - zeros.filter(p => (g.T ? cabs(csub(p, [1, 0])) < 1e-7 : cabs(p) < 1e-9)).length, want = -lag * Math.PI / 2; a += 2 * Math.PI * Math.round((want - a) / (2 * Math.PI) - 1e-9) } else { a += 2 * Math.PI * Math.round((angle[i - 1] - a) / (2 * Math.PI)) } angle.push(a) })
  const find = (f: (w: number) => number, a: number, b: number) => { let p = f(a); for (let i = 0; i < 80; i++) { const m = Math.sqrt(a * b), q = f(m); if (q === 0) return m; if (p * q < 0) b = m; else { a = m; p = q } } return Math.sqrt(a * b) }, gain: Margins['gain'] = [], phase: Margins['phase'] = []
  // A size that only touches 1, as for (1 − s)/(1 + s), does not cross it
  let last = 0, from = 0
  for (let i = 0; i <= k; i++) {
    const d = cabs(L[i]) - 1, now = Math.abs(d) < 1e-9 ? 0 : Math.sign(d), old = last, at = from; if (now) { last = now; from = i }
    if (now && old && now !== old) { const w = find(q => cabs(freq(g, q)) - 1, grid[at], grid[i]), z = freq(g, w); let pm = 180 + (Math.atan2(z[1], z[0]) * 180) / Math.PI; if (pm > 180) pm -= 360; gain.push({ w, pm }) }
    if (i && L[i - 1][1] * L[i][1] < 0 && L[i][0] < 0 && L[i - 1][0] < 0) { const w = find(q => freq(g, q)[1], grid[i - 1], grid[i]), z = freq(g, w); if (z[0] < 0 && cabs(z) > 1e-9) phase.push({ w, gm: 1 / cabs(z) }) }
  }
  if (g.T) { const z = freq(g, Math.PI / g.T); if (z[0] < 0) phase.push({ w: Math.PI / g.T, gm: 1 / cabs(z) }) }
  return { gain, phase, grid, L, angle }
}
export const worstPhase = (m: Margins) => m.gain.reduce<Margins['gain'][number] | null>((b, q) => (!b || Math.abs(q.pm) < Math.abs(b.pm) ? q : b), null)
export const worstGain = (m: Margins) => m.phase.reduce<Margins['phase'][number] | null>((b, q) => (!b || Math.abs(Math.log(q.gm)) < Math.abs(Math.log(b.gm)) ? q : b), null)

// ------------------------------------------------------------ numbers of a step answer
export interface Shape { end: number; rise: number | null; settle: number | null; over: number; peak: number; at: number }
export function shapeOf(t: number[], y: number[], end: number): Shape {
  const s = Math.sign(end) || 1, up = (v: number) => { const i = y.findIndex(q => s * q >= s * v); if (i < 1) return i ? null : t[0]; return t[i - 1] + ((v - y[i - 1]) / (y[i] - y[i - 1])) * (t[i] - t[i - 1]) }, a = up(0.1 * end), b = up(0.9 * end), last = y.findLastIndex(q => Math.abs(q - end) > 0.02 * Math.abs(end)), k = y.reduce((m, q, i) => (s * q > s * y[m] ? i : m), 0)
  return { end, rise: a !== null && b !== null ? b - a : null, settle: last < y.length - 1 ? (last < 0 ? 0 : t[last + 1]) : null, over: Math.max(0, (s * (y[k] - end)) / Math.abs(end)), peak: y[k], at: t[k] }
}
export const isInt = (e: Expr) => isNum(e) && e.v.isInt()
export { toPoly, expand }
