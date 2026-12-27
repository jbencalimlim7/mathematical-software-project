import { definite, quad } from './calculus'
import { compileReal } from './compile'
import { MathError, trace } from './errors'
import { approx } from './evalnum'
import { expand, simplifyFull } from './algebra'
import { infSign } from './limits'
import { D } from './numeric'
import { toLatex, toText } from './print'
import { fn_, mul_, neg_, pow_, simplify } from './simplify'
import { dec, type Expr, freeSyms, has, isFn, mapChildren, ONE, subst, sym } from './ast'

/** Integrals over a region of the plane or of space, worked out one letter at a time from the inside out. */
export interface Range { v: string; a: Expr; b: Expr }
export interface Working { title: string; latex: string }
export interface Multi { value: Expr; steps: Working[]; check: boolean | null }
export type Coordinates = 'cartesian' | 'polar' | 'cylindrical' | 'spherical'

const quiet = <T>(f: () => T): T | null => { try { return f() } catch (err) { if (err instanceof MathError) return null; throw err } }
const bound = (e: Expr) => (infSign(e) ? (infSign(e) > 0 ? '\\infty' : '-\\infty') : toLatex(e))
const inside = (e: Expr) => (e.k === 'add' ? `\\left(${toLatex(e)}\\right)` : toLatex(e))
/** The integral signs for ranges that are listed from the inside out. */
export const integralLatex = (f: string, rs: Range[]) => `${[...rs].reverse().map(r => `\\int_{${bound(r.a)}}^{${bound(r.b)}}`).join('')}${f}${rs.map(r => `\\,\\mathrm{d}${toLatex(sym(r.v))}`).join('')}`

/** Points spread over the region, given as values of the letters. A letter without a value counts as 1. */
function samples(rs: Range[], n: number): Map<string, number>[] {
  const out: Map<string, number>[] = [], order = [...rs].reverse(), own = order.map(o => o.v), f = order.map(r => [r.a, r.b].map(e => quiet(() => compileReal(simplify(subst(e, new Map([...freeSyms(e)].filter(v => !own.includes(v) && v !== 'inf').map(v => [v, ONE])))), own)) ?? (() => (infSign(e) > 0 ? 40 : -40))))
  for (let i = 1; i <= n; i++) {
    const at: number[] = []
    order.forEach((_, j) => { const [lo, hi] = f[j].map(g => Math.max(-40, Math.min(40, g(...at, ...order.slice(j).map(() => 0))))), t = (i * [0.6180339887, 0.7548776662, 0.8191725134, 0.5698402910][j]) % 1; at.push(lo + (hi - lo) * t) })
    if (at.every(Number.isFinite)) out.push(new Map(order.map((o, j) => [o.v, at[j]])))
  }
  return out
}
/** A round number a little above the largest coordinate of r on the region. */
export function reachOf(r: Expr[], rs: Range[]): number | undefined {
  const vs = rs.map(x => x.v), f = r.map(p => compileReal(p, vs)), all = samples(rs, 200).flatMap(p => f.map(g => Math.abs(g(...vs.map(v => p.get(v)!))))).filter(Number.isFinite), top = Math.max(...all) * 1.25, unit = 10 ** Math.floor(Math.log10(top))
  return top > 0 && Number.isFinite(top) ? +(Math.ceil((top / unit) * 2) / 2 * unit).toPrecision(3) : undefined
}
/** Writes |u| as u or -u where the sign of u is the same in the whole region. */
function unsigned(e: Expr, rs: Range[]): Expr {
  const pts = samples(rs, 60), vs = rs.map(r => r.v)
  const go = (x: Expr): Expr => {
    const y = mapChildren(x, go)
    if (!isFn(y, 'abs')) return y
    const g = quiet(() => compileReal(y.a[0], vs)), s = g && [...freeSyms(y.a[0])].every(v => vs.includes(v)) ? pts.map(p => g(...vs.map(v => p.get(v)!))) : []
    return s.length && s.every(v => v >= -1e-12) ? y.a[0] : s.length && s.every(v => v <= 1e-12) ? neg_(y.a[0]) : y
  }
  return simplify(go(e))
}

/** Gauss points for the check. The ranges run from the outside in. */
function measure(f: Expr, rs: Range[], tol: number): number {
  const order = [...rs].reverse(), vs = order.map(r => r.v), F = compileReal(f, vs)
  const end = (e: Expr) => (infSign(e) ? () => infSign(e) * Infinity : compileReal(e, vs)), lim = order.map(r => [end(r.a), end(r.b)])
  let calls = 0
  const go = (j: number, at: number[]): number => {
    if (j === order.length) { if (++calls > 3e6) throw new MathError('This region takes too long to measure', 'limit'); return F(...at) }
    const pad = order.slice(j).map(() => 0), [lo, hi] = lim[j].map(g => g(...at, ...pad))
    if (Number.isNaN(lo) || Number.isNaN(hi)) return NaN
    return Number.isFinite(lo) && Number.isFinite(hi) ? gauss(x => go(j + 1, [...at, x]), lo, hi, tol) : quad(x => go(j + 1, [...at, x]), lo, hi, tol).value
  }
  return go(0, [])
}
const X = [0.1488743389816312, 0.4333953941292472, 0.6794095682990244, 0.8650633666889845, 0.9739065285171717], W = [0.2955242247147529, 0.2692667193099963, 0.219086362515982, 0.1494513491505806, 0.0666713443086881]
/** Ten Gauss points on pieces, which are halved until the value settles. */
function gauss(f: (x: number) => number, a: number, b: number, tol: number): number {
  const piece = (l: number, h: number) => { const c = (l + h) / 2, r = (h - l) / 2; let s = 0; X.forEach((x, i) => { s += W[i] * (f(c - r * x) + f(c + r * x)) }); return s * r }
  const whole = piece(a, b), small = tol * Math.max(1e-3, Math.abs(whole))
  // A piece that never settles means that the value grows without limit there
  const go = (l: number, h: number, old: number, d: number): number => { const m = (l + h) / 2, p = piece(l, m), q = piece(m, h); return Math.abs(p + q - old) <= small || Number.isNaN(p + q) ? p + q : d > 100 ? NaN : go(l, m, p, d + 1) + go(m, h, q, d + 1) }
  return go(a, b, whole, 0)
}
export function regionIntegral(f: Expr, rs: Range[]): Multi {
  if (new Set(rs.map(r => r.v)).size < rs.length) throw new MathError('Each letter can be integrated once', 'syntax')
  rs.forEach((r, i) => { for (const o of rs.slice(0, i + 1)) if (has(r.a, o.v) || has(r.b, o.v)) throw new MathError(`The limits for ${r.v} cannot contain ${o.v}. List the ranges from the inside out: the limits of a letter can use only the letters below it.`, 'syntax') })
  const others = [...new Set([f, ...rs.flatMap(r => [r.a, r.b])].flatMap(e => [...freeSyms(e)]))].filter(v => !rs.some(r => r.v === v) && v !== 'inf'), steps: Working[] = []
  // 1. With formulas
  let e: Expr | null = unsigned(f, rs)
  for (const [i, r] of rs.entries()) {
    const old = trace.numerical, notes = new Set(trace.notes), g: Expr = e!, next = quiet(() => { const v = simplifyFull(unsigned(definite(g, r.v, r.a, r.b), rs.slice(i + 1))); return trace.numerical && !old ? null : v })
    if (!next) { trace.numerical = old; trace.notes = notes; e = null; break }
    const flat = quiet(() => expand(next)), v = flat && toText(flat).length < toText(next).length ? flat : next
    steps.push({ title: `Integrate with respect to ${{ [TILT]: 'φ', theta: 'θ', rho: 'ρ' }[r.v] ?? r.v}`, latex: `\\int_{${bound(r.a)}}^{${bound(r.b)}}${inside(g)}\\,\\mathrm{d}${toLatex(sym(r.v))}=${toLatex(v)}` })
    e = v
  }
  if (others.length) {
    if (e && rs.some(r => [r.a, r.b].some(x => others.some(o => has(x, o))))) trace.notes.add(`This takes ${others.join(' and ')} as positive.`)
    if (!e) throw new MathError(`No formula was found. Give ${others.join(' and ')} a value to measure this integral with numbers.`, 'unsupported')
    return { value: e, steps, check: null }
  }
  // 2. With numbers
  const n = quiet(() => measure(f, rs, 1e-7))
  if (n !== null && !Number.isFinite(n)) throw new MathError('This integral does not converge, or the function is undefined on part of the region')
  if (e) {
    const v = quiet(() => approx(e!, 18)), off = v && n !== null ? Math.abs(v.re.toNumber() - n) : NaN
    if (v && v.im.abs().lt(1e-12) && (n === null || off <= 1e-4 * Math.max(1, Math.abs(n)))) return { value: e, steps, check: n === null ? null : true }
  }
  const fine = quiet(() => measure(f, rs, 1e-11)), mid = quiet(() => measure(f, rs, 1e-9)), [p, q] = fine === null ? [mid, n] : [fine, mid]
  if (p === null || q === null || !Number.isFinite(p) || Math.abs(p - q) > 1e-5 * Math.max(1, Math.abs(p))) throw new MathError('No reliable value was found. The integral may not converge.')
  const good = Math.max(3, Math.min(9, Math.floor(-1 - Math.log10((Math.abs(p - q) || 1e-12) / Math.max(Math.abs(p), 1e-12)))))
  trace.numerical = true
  trace.notes.add('No formula was found for every step, so the value was measured with numbers.')
  return { value: dec(new D(Math.abs(p) < 1e-12 ? 0 : p).toSignificantDigits(good)), steps, check: null }
}
/** The angle from the z-axis. The name phi belongs to the golden ratio. */
export const TILT = 'phi_a'
/** The letters of each coordinate system, the x, y and z that they stand for, and the factor that the change brings. */
export function changeOf(c: Coordinates): { put: Map<string, Expr>; factor: Expr; say: string } | null {
  const [r, t, z, p, h] = ['r', 'theta', 'z', 'rho', TILT].map(sym)
  if (c === 'cartesian') return null
  if (c === 'spherical') return { put: new Map([['x', mul_(p, fn_('sin', h), fn_('cos', t))], ['y', mul_(p, fn_('sin', h), fn_('sin', t))], ['z', mul_(p, fn_('cos', h))]]), factor: mul_(pow_(p, 2), fn_('sin', h)), say: 'ρ² sin φ' }
  return { put: new Map<string, Expr>([['x', mul_(r, fn_('cos', t))], ['y', mul_(r, fn_('sin', t))], ...(c === 'cylindrical' ? [['z', z] as [string, Expr]] : [])]), factor: r, say: 'r' }
}
