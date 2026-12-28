import { type Expr, has, I, isNum, mapChildren, num, ONE, subst, sym, ZERO } from '../ast'
import { cancel, expand, fromPoly, numDen, numericRoots, qPoly, toPoly } from '../algebra'
import { diff } from '../calculus'
import { add_, div_, mul_, neg_, parts, pow_, simplify, sub_ } from '../simplify'
import { rootsOf } from '../signals/transform'
import { valueOf, zero } from '../signals/pieces'
import { D } from '../numeric'
import type { Z } from '../complex/plane'

/** c / (v − p)^k with p = re + i·im. A pole above the real axis stands for its mirror image too. */
export interface Mode { a: Expr; b: Expr; re: Expr; im: Expr; k: number; p: Z; pair: boolean }
export interface Split { /** Coefficients of the polynomial part, from the power 0 up. */ whole: Expr[]; modes: Mode[]; n: Expr[]; d: Expr[]; /** The roots are decimals, because they have no simple formula. */ near: boolean }

/** Whether v appears only in sums, products and whole powers. */
const rational = (e: Expr, v: string): boolean => !has(e, v) || e.k === 'sym' || (e.k === 'neg' ? rational(e.x, v) : e.k === 'add' || e.k === 'mul' ? e.a.every(q => rational(q, v)) : e.k === 'div' ? rational(e.n, v) && rational(e.d, v) : e.k === 'pow' && isNum(e.e) && e.e.v.isInt() && rational(e.b, v))
/** Letters without a value are positive, so |a| is a. */
const positive = (e: Expr): Expr => simplify((function go(x: Expr): Expr { return x.k === 'fn' && x.name === 'abs' && !isNum(x.a[0]) ? go(valueOf(x.a[0])[0] < 0 ? neg_(x.a[0]) : x.a[0]) : mapChildren(x, go) })(e))
/** Fractions with long numbers, which stand for decimals, are written as decimals. */
export const decimals = (e: Expr, digits = 6): Expr => (isNum(e) ? (e.v.d > 1000000n ? { k: 'dec', v: new D(e.v.toNumber().toPrecision(digits)) } as Expr : e) : mapChildren(e, x => decimals(x, digits)))

const long = (n: Expr[], d: Expr[]): { q: Expr[]; r: Expr[] } => {
  const r = [...n], q: Expr[] = [], m = d.length - 1
  for (let i = n.length - 1 - m; i >= 0; i--) { const c = simplify(div_(r[i + m], d[m])); q[i] = c; for (let j = 0; j <= m; j++) r[i + j] = simplify(expand(sub_(r[i + j], mul_(c, d[j])))) }
  while (r.length && zero(r[r.length - 1])) r.pop()
  return { q: Array.from({ length: Math.max(0, n.length - m) }, (_, i) => q[i] ?? ZERO), r }
}
const trim = (p: Expr[]) => { const q = [...p]; while (q.length > 1 && zero(q[q.length - 1])) q.pop(); return q }
/** The numerator and the denominator as polynomials, without common factors. */
export function quotient(e: Expr, v: string): { n: Expr[]; d: Expr[]; den: Expr } | null {
  if (!rational(e, v)) return null
  const c = cancel(simplify(e)), [a, b] = numDen(c), n = toPoly(expand(a), v, 24), d = toPoly(expand(b), v, 24)
  if (!n || !d || [...n, ...d].some(q => has(q, v))) return null
  return { n: trim(n), d: trim(d), den: b }
}
export const decimal = (v: number): Expr => num(Math.round(v * 1e13), 1e13)
/** Partial fractions with one term for each pole. Null when the expression is not a quotient of polynomials. */
export function fractions(e: Expr, v: string): Split | null {
  const Q = quotient(e, v)
  if (!Q) return null
  const { n, d } = Q, { q: whole, r } = n.length >= d.length ? long(n, d) : { q: [], r: zero(n[n.length - 1]) ? [] : n }
  if (!r.length || d.length < 2) return { whole, modes: [], n, d, near: false }
  let R = rootsOf(Q.den, v), near = false
  if (!R) {
    const p = qPoly(d)
    if (!p) return null
    // Roots without a simple formula are found as decimals, each one counted as often as it appears
    const all = numericRoots(p, 30).map((z): Z => [z.re.toNumber(), z.im.toNumber()]), roots: { re: Expr; im: Expr; m: number; v: [number, number] }[] = []
    for (const z of all) { const size = 1 + Math.hypot(...z), w: Z = [Math.abs(z[0]) < 1e-13 * size ? 0 : z[0], Math.abs(z[1]) < 1e-13 * size ? 0 : z[1]], o = roots.find(q => Math.hypot(q.v[0] - w[0], q.v[1] - w[1]) < 1e-9 * size); if (o) o.m++; else roots.push({ re: decimal(w[0]), im: decimal(w[1]), m: 1, v: [w[0], w[1]] }) }
    R = { roots, lead: d[d.length - 1] }; near = true
  }
  R = { lead: positive(R.lead), roots: R.roots.map(q => ({ ...q, re: positive(q.re), im: positive(q.im) })) }
  const x = sym(v), top = fromPoly(r, x), real = ![...n, ...d].some(q => has(q, 'i')), modes: Mode[] = []
  for (const p of R.roots) {
    if (real && p.v[1] < -1e-12) continue
    const at = add_(p.re, mul_(I, p.im)), pair = real && p.v[1] > 1e-12
    let h: Expr = div_(top, mul_(R.lead, ...R.roots.filter(q => q !== p).map(q => pow_(sub_(x, add_(q.re, mul_(I, q.im))), q.m)))), f = 1
    for (let j = 0; j < p.m; j++) {
      f *= j || 1
      let c: [Expr, Expr] | null
      if (near) { const z = valueOf(subst(h, new Map([[v, at]]))); c = [decimal(z[0]), decimal(pair ? z[1] : 0)] }
      else { const w = simplify(expand(subst(h, new Map([[v, at]])))); c = parts(w) ?? rationalized(w) }
      if (!c) return null
      const a = simplify(div_(c[0], num(f))), b = simplify(div_(c[1], num(f)))
      if (!zero(a) || !zero(b)) modes.push({ a, b, re: p.re, im: p.im, k: p.m - j, p: p.v, pair })
      if (j + 1 < p.m) h = diff(h, v)
    }
  }
  return { whole, modes, n, d, near }
}
/** The real and imaginary part of a quotient with i below the line. */
function rationalized(e: Expr): [Expr, Expr] | null {
  const [n, d] = numDen(e), f = simplify(subst(d, new Map([['i', neg_(I)]])))
  return parts(simplify(expand(div_(simplify(expand(mul_(n, f))), simplify(expand(mul_(d, f)))))))
}
/** The partial fractions as a formula with real numbers, where a pair of complex poles has one denominator. */
export function fractionExpr(s: Split, v: string): Expr {
  const x = sym(v)
  return add_(...s.whole.map((c, i) => mul_(c, pow_(x, i))), ...s.modes.map(m => {
    if (!m.pair) return mul_(add_(m.a, mul_(I, m.b)), pow_(sub_(x, add_(m.re, mul_(I, m.im))), -m.k))
    // c/(v−p)^k + its mirror image = 2 Re(c (v − p̄)^k) / ((v − re)² + im²)^k
    let a: Expr = m.a, b: Expr = m.b
    const u = sub_(x, m.re)
    for (let i = 0; i < m.k; i++) [a, b] = [expand(sub_(mul_(a, u), mul_(b, m.im))), expand(add_(mul_(a, m.im), mul_(b, u)))]
    const c = toPoly(expand(a), v)
    return div_(simplify(mul_(num(2), c ? fromPoly(c.map(q => simplify(expand(q))), x) : a)), pow_(add_(pow_(u, 2), pow_(m.im, 2)), m.k))
  }), ZERO)
}
/** Zeros and poles as numbers, for the drawing. */
export function places(q: { n: Expr[]; d: Expr[] }): { zeros: Z[]; poles: Z[] } | null {
  const f = (p: Expr[]): Z[] | null => { if (p.length < 2) return []; const v = p.map(c => valueOf(c)), g = qPoly(p) ?? v.map(c => (c[1] ? null : decimalQ(c[0]))); return g.some(c => !c) ? null : numericRoots(g as NonNullable<ReturnType<typeof qPoly>>, 20).map((z): Z => { const a = z.re.toNumber(), b = z.im.toNumber(), t = 1e-12 * (1 + Math.hypot(a, b)); return [Math.abs(a) < t ? 0 : a, Math.abs(b) < t ? 0 : b] }) }
  const zeros = f(q.n), poles = f(q.d)
  return zeros && poles ? { zeros, poles } : null
}
const decimalQ = (v: number) => { const e = num(Math.round(v * 1e12), 1e12); return e.k === 'num' ? e.v : null }
export const factorial = (n: number): number => (n < 2 ? 1 : n * factorial(n - 1))
export const isOne = (e: Expr) => zero(sub_(e, ONE))
