import type { Expr } from '../ast'
import { diff } from '../calculus'
import { compileReal } from '../compile'
import { eig, Z } from '../linalg/numeric'
import { simplify, sub_ } from '../simplify'
import { findLow, measuredGrad, measuredHess } from '../numerical/optimise'
import { quiet, type Reader } from '../numerical/read'
import { finite, linear, random } from '../numerical/types'
import type { Limit } from './limits'

/** Lowest values of smooth functions with limits. Every limit is g(x) = 0 or g(x) ≤ 0. */
type V = number[]
export interface Smooth { f: (x: V) => number; grad: (x: V) => V; hess: (x: V) => number[][]; /** False when the slope has no formula. */ formula: boolean; /** The second derivatives when they are the same everywhere. */ bend: number[][] | null }
export interface Problem { n: number; f: Smooth; eq: Smooth[]; le: Smooth[] }
export type NlpMethod = 'sqp' | 'auglag' | 'penalty' | 'barrier'
export const NLPS: { id: NlpMethod; name: string; about: string }[] = [
  { id: 'sqp', name: 'SQP', about: 'Sequential quadratic programming. Each step solves a simple copy of the problem, with a bowl for the function and straight limits. A good first choice.' },
  { id: 'auglag', name: 'Augmented Lagrangian', about: 'Adds a price for breaking each limit, and corrects the prices until the limits hold.' },
  { id: 'penalty', name: 'Penalty', about: 'Punishes broken limits, harder and harder. It comes from outside the region, and stays a little outside.' },
  { id: 'barrier', name: 'Barrier (interior point)', about: 'Puts a wall inside the limits, and makes it thinner and thinner. It comes from inside the region.' },
]
export interface NlpStep { x: V; f: number; miss: number; gap: number }
export interface NlpRun { steps: NlpStep[]; x: V; ok: boolean; why: string; evals: number }
const dot = (a: V, b: V) => a.reduce((s, v, i) => s + v * b[i], 0), size = (v: V) => Math.hypot(...v)
export const missOf = (p: Problem, x: V) => Math.max(0, ...p.eq.map(c => Math.abs(c.f(x))), ...p.le.map(c => c.f(x)))

export function smooth(e0: Expr, v: string[], r: Reader, what: string, sign = 1): Smooth {
  const F = r.fun(e0, v, what), e = F.e, d1 = quiet(() => v.map(q => simplify(diff(e, q)))), c1 = d1 && quiet(() => d1.map(q => compileReal(q, v))), d2 = c1 && quiet(() => d1!.map(q => v.map(w => simplify(diff(q, w))))), c2 = d2 && quiet(() => d2.map(row => row.map(q => compileReal(q, v)))), f = (x: V) => sign * F.f(...x)
  const same = d2?.flat().every(q => q.k === 'num' || q.k === 'dec') && c2 ? c2.map(row => row.map(g => sign * g(...v.map(() => 0)))) : null
  return { f, grad: c1 ? x => c1.map(g => sign * g(...x)) : measuredGrad(f), hess: c2 ? x => c2.map(row => row.map(g => sign * g(...x))) : measuredHess(f), formula: !!c1, bend: same }
}
export const problemOf = (r: Reader, goal: Expr, limits: Limit[], v: string[], max: boolean): Problem => ({ n: v.length, f: smooth(goal, v, r, 'The function', max ? -1 : 1), eq: limits.filter(l => l.op === '=').map(l => smooth(sub_(l.l, l.r), v, r, l.text)), le: limits.filter(l => l.op !== '=').map(l => smooth(l.op === '<=' ? sub_(l.l, l.r) : sub_(l.r, l.l), v, r, l.text)) })

/**
 * The lowest point of ½dᵀBd + gᵀd with rows a·d = b and a·d ≤ b, by the dual method of Goldfarb and Idnani.
 * Null when no point satisfies the rows.
 */
export function quadratic(B: number[][], g: V, eq: { a: V; b: number }[], le: { a: V; b: number }[]): { d: V; price: V } | null {
  const n = g.length, inv = g.map((_, j) => linear(B, g.map((__, i) => +(i === j))))
  if (inv.some(q => !q)) return null
  const H = (v: V) => inv.map(q => dot(q!, v)), rows = [...eq, ...le], m = eq.length, norm = rows.map(r => size(r.a) || 1)
  let d = H(g).map(v => -v), W: { k: number; s: number; u: number }[] = []
  for (let turn = 0; turn < 60 * (rows.length + 1); turn++) {
    let k = -1, worst = 0
    rows.forEach((r, i) => { if (W.some(w => w.k === i)) return; const q = dot(r.a, d) - r.b, miss = (i < m ? Math.abs(q) : q) / norm[i]; if (miss > 1e-11 * Math.max(1, Math.abs(r.b) / norm[i], size(d)) && (i < m ? worst < Infinity : miss > worst)) { k = i; worst = i < m ? Infinity : miss } })
    if (k < 0) { const price = rows.map(() => 0); W.forEach(w => { price[w.k] = w.s * w.u }); return { d, price } }
    const s = dot(rows[k].a, d) - rows[k].b > 0 ? 1 : -1, a = rows[k].a.map(v => v * s)
    let u = 0
    for (let inner = 0; ; inner++) {
      if (inner > 4 * rows.length + 8) return null
      const Ha = H(a), N = W.map(w => rows[w.k].a.map(v => v * w.s)), HN = N.map(H), r = W.length ? linear(N.map(p => HN.map(q => dot(p, q))), N.map(p => dot(p, Ha))) : []
      if (!r) return null
      const z = Ha.map((v, i) => v - r.reduce((t, q, j) => t + q * HN[j][i], 0)), za = dot(z, a), over = dot(a, d) - s * rows[k].b, t2 = za > 1e-13 * Math.max(1e-300, dot(a, Ha)) ? over / za : Infinity
      let t1 = Infinity, out = -1
      W.forEach((w, j) => { if (w.k >= m && r[j] > 1e-14) { const t = w.u / r[j]; if (t < t1) { t1 = t; out = j } } })
      const t = Math.min(t1, t2)
      if (t === Infinity) return null
      if (t2 < Infinity) d = d.map((v, i) => v - t * z[i])
      u += t; W = W.map((w, j) => ({ ...w, u: w.u - t * r[j] }))
      if (t2 <= t1) { W.push({ k, s, u }); break }
      W.splice(out, 1)
    }
    if (W.length > n) return null
  }
  return null
}
const unit = (n: number) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => +(i === j)))

function sqp(p: Problem, x0: V, tol: number, max: number): NlpRun {
  const all = [...p.eq, ...p.le], m = p.eq.length, steps: NlpStep[] = []
  let evals = 0, x = x0, B = unit(p.n), fresh = true, mu = all.map(() => 0)
  const look = (y: V) => { evals++; return { f: p.f.f(y), c: all.map(q => q.f(y)) } }, over = (c: V) => c.map((q, i) => (i < m ? Math.abs(q) : Math.max(0, q))), end = (ok: boolean, why = ''): NlpRun => ({ steps, x, ok, why, evals })
  let at = look(x)
  steps.push({ x, f: at.f, miss: Math.max(0, ...over(at.c)), gap: NaN })
  if (!finite(at.f, ...at.c)) return end(false, 'The function or a limit has no value at the start')
  let g = p.f.grad(x), J = all.map(q => q.grad(x)), stuck = 0
  for (let k = 0; k < max; k++) {
    evals += p.n
    if (!finite(...g, ...J.flat())) return end(false, 'The function or a limit has no slope at one of the places')
    let q: ReturnType<typeof quadratic> = null
    // Straight copies of the limits can contradict each other far from the region, so then only a part of the way is asked for
    for (const part of [1, 0.6, 0.3, 0.1, 0.01, 0]) { const row = (i: number) => ({ a: J[i], b: i < m || at.c[i] > 0 ? -part * at.c[i] : -at.c[i] }); q = quadratic(B, g, p.eq.map((_, i) => row(i)), p.le.map((_, i) => row(m + i))); if (q) break }
    if (!q) { if (!fresh) { B = unit(p.n); fresh = true; continue } return end(false, 'The limits contradict each other near this place, or two of them say the same. Try another start.') }
    const d = q.d, miss = Math.max(0, ...over(at.c))
    if (size(d) <= Math.max(tol, 1e-15 * size(x)) && miss <= Math.max(1e-9, tol)) { x = x.map((v, i) => v + d[i]); at = look(x); steps.push({ x, f: at.f, miss: Math.max(0, ...over(at.c)), gap: size(d) }); return end(true) }
    mu = mu.map((v, i) => { const l = Math.abs(q!.price[i]); return Math.max(1.2 * l + 1e-6, (v + l) / 2) })
    const merit = (z: typeof at) => z.f + dot(mu, over(z.c)), here = merit(at), slope = dot(g, d) - dot(mu, over(at.c))
    let h = 1, y = x, next = at, good = false
    for (let cut = 0; cut < 45; cut++) {
      y = x.map((v, i) => v + h * d[i]); next = look(y)
      if (merit(next) <= here + 1e-4 * h * Math.min(slope, 0) + 1e-13 * Math.abs(here)) { good = true; break }
      // A curved limit can spoil a good full step, so it is bent back onto the limits once
      if (!cut && finite(next.f, ...next.c)) {
        const on = all.map((_, i) => i).filter(i => i < m || q!.price[i] > 0), A = on.map(i => J[i]), w = A.length ? linear(A.map(a => A.map(b => dot(a, b))), on.map(i => next.c[i])) : null
        if (w) { const z = y.map((v, i) => v - w.reduce((s, t, j) => s + t * A[j][i], 0)), n2 = look(z); if (merit(n2) <= here + 1e-4 * Math.min(slope, 0)) { y = z; next = n2; good = true; break } }
      }
      h /= 2
    }
    if (!good) { if (miss <= 1e-8 && size(d) < 1e-5 * Math.max(1, size(x))) return end(true); if (fresh || ++stuck > 5) return end(false, 'No better point was found from here. The function may have a corner.'); B = unit(p.n); fresh = true; continue }
    const g2 = p.f.grad(y), J2 = all.map(w => w.grad(y)), step = y.map((v, i) => v - x[i]), lag = (a: V, M: V[]) => a.map((v, i) => v + M.reduce((s, r, j) => s + q!.price[j] * r[i], 0)), t = lag(g2, J2).map((v, i) => v - lag(g, J)[i])
    steps.push({ x: y, f: next.f, miss: Math.max(0, ...over(next.c)), gap: size(step) })
    if (size(y) > 1e10 || !finite(...g2)) { x = y; return end(false, `The search ran away. The function may have no best value${all.length ? ' inside the limits' : ''}.`) }
    // Powell's damping keeps the bowl a bowl, also where the function bends the other way
    let Bs = B.map(r => dot(r, step)), sBs = dot(step, Bs)
    if (fresh) { const c = dot(t, t) / dot(step, t); if (dot(step, t) > 1e-12 && c > 1e-8 && c < 1e8) { B = unit(p.n).map(r => r.map(v => v * c)); Bs = step.map(v => v * c); sBs = dot(step, Bs) } fresh = false }
    const st = dot(step, t), th = st >= 0.2 * sBs ? 1 : (0.8 * sBs) / (sBs - st), u = t.map((v, i) => th * v + (1 - th) * Bs[i]), su = dot(step, u)
    if (su > 1e-300 && sBs > 1e-300) B = B.map((r, i) => r.map((v, j) => v - (Bs[i] * Bs[j]) / sBs + (u[i] * u[j]) / su))
    const gap = size(step)
    x = y; at = next; g = g2; J = J2
    if (gap <= Math.max(tol, 1e-15 * size(x)) && Math.max(0, ...over(at.c)) <= Math.max(1e-9, tol)) return end(true)
  }
  return end(false, `It did not get there in ${max} steps`)
}

/** Finds a lowest point near the start. */
export function findBest(id: NlpMethod, p: Problem, start: V, tol: number, max: number): NlpRun {
  if (id === 'sqp') return sqp(p, start, tol, max)
  const all = [...p.eq, ...p.le], m = p.eq.length, steps: NlpStep[] = [], put = (x: V, gap: number) => steps.push({ x, f: p.f.f(x), miss: missOf(p, x), gap })
  let x = start, evals = 0
  put(x, NaN)
  const end = (ok: boolean, why = ''): NlpRun => ({ steps, x, ok, why, evals })
  if (!finite(steps[0].f, ...all.map(c => c.f(x)))) return end(false, 'The function or a limit has no value at the start')
  const inner = (f: (x: V) => number, grad: (x: V) => V, from: V) => { const r = findLow('bfgs', { f, grad, hess: measuredHess(f), a: 0, b: 0, start: from, tol: Math.min(1e-9, tol), max: 400, rate: null }); evals += r.evals; return r.steps.reduce((q, s) => (s.f < q.f ? s : q), { x: from, f: f(from) }).x }
  const sum = (x: V, w: V) => { const g = p.f.grad(x); all.forEach((c, i) => { if (w[i]) c.grad(x).forEach((v, j) => { g[j] += w[i] * v }) }); return g }
  if (id === 'barrier' && p.le.length && !p.le.every(c => c.f(x) < 0)) {
    // A point inside every limit is needed first
    for (const d of [1, 0.1, 1e-2, 1e-4]) { const f = (y: V) => p.le.reduce((s, c) => s + Math.max(0, c.f(y) + d) ** 2, 0), y = inner(f, y => { const g = y.map(() => 0); p.le.forEach(c => { const q = Math.max(0, c.f(y) + d); if (q) c.grad(y).forEach((v, j) => { g[j] += 2 * q * v }) }); return g }, x); if (p.le.every(c => c.f(y) < 0)) { put(y, size(y.map((v, i) => v - x[i]))); x = y; break } }
    if (!p.le.every(c => c.f(x) < 0)) return end(false, 'No start inside every limit was found, and this method needs one')
  }
  let w = 1, price = all.map(() => 0), before = Infinity
  for (let k = 0; k < Math.min(max, 60); k++) {
    let y: V
    if (id === 'penalty') { const c = 10 ** (k / 1.5); y = inner(z => p.f.f(z) + (c / 2) * all.reduce((s, q, i) => { const v = q.f(z); return s + (i < m ? v : Math.max(0, v)) ** 2 }, 0), z => sum(z, all.map((q, i) => { const v = q.f(z); return c * (i < m ? v : Math.max(0, v)) })), x); w = c }
    else if (id === 'barrier') { const t = 10 ** (-k / 1.5), c = 10 / t; y = inner(z => { let s = p.f.f(z); for (const q of p.le) { const v = q.f(z); if (!(v < 0)) return NaN; s -= t * Math.log(-v) } for (const q of p.eq) s += (c / 2) * q.f(z) ** 2; return s }, z => sum(z, all.map((q, i) => { const v = q.f(z); return i < m ? c * v : -t / v })), x); w = 1 / t }
    else { const lift = (z: V) => all.map((q, i) => { const v = price[i] + w * q.f(z); return i < m ? v : Math.max(0, v) }); y = inner(z => p.f.f(z) + lift(z).reduce((s, v, i) => s + (v * v - price[i] ** 2) / (2 * w), 0), z => sum(z, lift(z)), x); price = lift(y); const now = missOf(p, y); if (now > 0.25 * before) w = Math.min(w * 5, 1e8); before = now }
    const gap = size(y.map((v, i) => v - x[i])), miss = missOf(p, y)
    x = y; put(x, gap)
    if (!finite(...x) || size(x) > 1e8) return end(false, 'The search ran away. The function may have no best value inside the limits, or the start is too far away.')
    if (!all.length) return end(true)
    if (gap <= Math.max(tol, 1e-9) && miss <= 1e-7 && (id === 'auglag' || w > 1e6)) return end(true)
    // Beyond this the numbers of the punishment drown the function
    if (id !== 'auglag' && w > 1e10) return end(miss <= 1e-5, miss <= 1e-5 ? '' : 'The limits still do not hold')
  }
  const miss = missOf(p, x)
  return end(miss <= 1e-6, miss <= 1e-6 ? '' : 'The limits still do not hold')
}

export interface Check { /** Which limits hold as an equation: indexes into eq, then le. */ on: number[]; price: V; /** How far the slope is from being balanced by the limits. */ slope: number; /** Bends along the directions that the limits leave free. */ bend: V; free: number; /** The slopes of the limits point in different directions. */ apart: boolean; kind: 'low' | 'flat' | 'saddle' | 'unbalanced' }
/** The Karush-Kuhn-Tucker conditions at a point, and the second-order test. */
export function check(p: Problem, x: V): Check {
  const all = [...p.eq, ...p.le], m = p.eq.length, g = p.f.grad(x), J = all.map(c => c.grad(x)), S = Math.max(1, size(g)), on = all.map((_, i) => i).filter(i => i < m || all[i].f(x) > -1e-6 * Math.max(1, size(J[i]) * Math.max(1, size(x))))
  let keep = [...on], fit: V = []
  const solve = () => { const A = keep.map(i => J[i]), w = A.map(a => size(a) || 1), M = A.map((a, i) => A.map((b, j) => dot(a, b) / w[i] / w[j] + (i === j ? 1e-13 : 0))), s = keep.length ? linear(M, A.map((a, i) => -dot(a, g) / w[i])) : []; fit = s ? s.map((v, i) => v / w[i]) : keep.map(() => 0); return M }
  const M0 = solve(), apart = !keep.length || Math.min(...eig(Z.from(M0)).values.map(q => q[0])) > 1e-9
  // A limit with a negative price does not hold the point back, so it leaves
  for (let t = 0; t < on.length; t++) { let worst = -1; keep.forEach((i, k) => { if (i >= m && fit[k] < -1e-7 * S && (worst < 0 || fit[k] < fit[worst])) worst = k }); if (worst < 0) break; keep = keep.filter((_, k) => k !== worst); solve() }
  const price = all.map((_, i) => { const k = keep.indexOf(i); return k < 0 ? 0 : fit[k] }), left = g.map((v, j) => v + J.reduce((s, r, i) => s + price[i] * r[j], 0)), slope = size(left) / S
  // The directions that stay on the limits with a price
  const base: V[] = [], strong = keep.filter(i => i < m || price[i] > 1e-7 * S)
  for (const i of strong) { const v = J[i].map(q => q); base.forEach(b => { const c = dot(b, v); v.forEach((_, j) => { v[j] -= c * b[j] }) }); const s = size(v); if (s > 1e-9 * (size(J[i]) || 1)) base.push(v.map(q => q / s)) }
  const N: V[] = []
  for (let j = 0; j < p.n && N.length < p.n - base.length; j++) { const v = Array.from({ length: p.n }, (_, i) => +(i === j)); for (let k = 0; k < 2; k++) [...base, ...N].forEach(b => { const c = dot(b, v); v.forEach((_, i) => { v[i] -= c * b[i] }) }); const s = size(v); if (s > 1e-3) N.push(v.map(q => q / s)) }
  const H = p.f.hess(x).map(r => [...r]); price.forEach((q, i) => { if (q) all[i].hess(x).forEach((r, a) => r.forEach((v, b) => { H[a][b] += q * v })) })
  const R = N.map(a => N.map(b => a.reduce((s, v, i) => s + v * dot(H[i], b), 0))), bend = N.length && finite(...R.flat()) ? eig(Z.from(R.map((r, i) => r.map((v, j) => (v + R[j][i]) / 2)))).values.map(q => q[0]) : [], S2 = Math.max(1e-3, ...H.flat().map(Math.abs))
  return { on, price, slope, bend, free: N.length, apart, kind: slope > 1e-4 ? 'unbalanced' : bend.some(b => b < -1e-6 * S2) ? 'saddle' : N.length && (!bend.length || bend.some(b => b < 1e-6 * S2)) ? 'flat' : 'low' }
}
/** Newton's method on the balance of slopes, which takes a good result to full accuracy. */
export function sharpen(p: Problem, x0: V, c: Check): V | null {
  const all = [...p.eq, ...p.le], m = p.eq.length, on = c.on.filter(i => i < m || c.price[i] > 1e-7), n = p.n
  if (on.length > n) return null
  let x = x0, u = on.map(i => c.price[i])
  for (let k = 0; k < 8; k++) {
    const g = p.f.grad(x), J = on.map(i => all[i].grad(x)), H = p.f.hess(x).map(r => [...r])
    on.forEach((i, j) => all[i].hess(x).forEach((r, a) => r.forEach((v, b) => { H[a][b] += u[j] * v })))
    const K = [...H.map((r, i) => [...r, ...J.map(q => q[i])]), ...J.map(q => [...q, ...on.map(() => 0)])], s = linear(K, [...g.map((v, i) => -(v + J.reduce((t, q, j) => t + u[j] * q[i], 0))), ...on.map(i => -all[i].f(x))])
    if (!s) return null
    x = x.map((v, i) => v + s[i]); u = u.map((v, j) => v + s[n + j])
    if (size(s.slice(0, n)) <= 1e-16 * Math.max(1, size(x))) break
  }
  return finite(...x) && size(x.map((v, i) => v - x0[i])) < 1e-2 * Math.max(1, size(x0)) && missOf(p, x) < 1e-8 * Math.max(1, size(x)) ? x : null
}
const bowl = (B: number[][]) => { const S = Math.max(1e-300, ...B.flat().map(Math.abs)); return eig(Z.from(B)).values.every(q => q[0] >= -1e-12 * S) }
/** A bowl with limits that are bowls or straight has only one valley, so its lowest place is the lowest of all. */
export const oneValley = (p: Problem) => !!p.f.bend && bowl(p.f.bend) && p.le.every(c => c.bend && bowl(c.bend)) && p.eq.every(c => c.bend?.flat().every(v => v === 0))
/** Starting points around a place, the same every time. */
export function around(x: V, n: number, wide = 1): V[] { const next = random(7), w = Math.max(1, ...x.map(Math.abs)) * wide; return Array.from({ length: n }, (_, k) => x.map(v => v * (k % 2) + (2 * next() - 1) * w * (k % 3 === 0 ? 0.5 : k % 3 === 1 ? 2 : 5))) }
/** A start for people who gave none: the first simple point with values, close to the limits. */
export function easyStart(p: Problem): V {
  const tries = [0.5, 1, 0, 2, -1, 5, 0.1, 10].map(t => Array<number>(p.n).fill(t)).concat(around(Array<number>(p.n).fill(1), 40, 3)), score = (x: V) => { const q = missOf(p, x); return finite(p.f.f(x), q, ...p.f.grad(x)) ? q : Infinity }
  return tries.reduce((a, b) => (score(b) < score(a) - 1e-12 ? b : a))
}
