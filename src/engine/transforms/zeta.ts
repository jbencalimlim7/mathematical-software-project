import { contains, type Expr, E, has, isNum, key, mapChildren, num, ONE, subst, sym, TWO, ZERO } from '../ast'
import { expand, simplifyFull, toPoly } from '../algebra'
import { MathError } from '../errors'
import { add_, div_, fn_, mul_, neg_, pow_, simplify, sub_ } from '../simplify'
import { atomsOf, linearIn, split, valueOf, zero } from '../signals/pieces'
import { type Term, together } from '../signals/transform'
import { choose } from '../discrete/count'
import { decimal, factorial, fractions, type Split } from './fractions'

const N = 'n', z = sym('z'), n = sym(N)
/** The transform X(z), the ring lo < |z| < hi in which the sum has a value, and the parts it was made from. */
export interface Ring { e: Expr; lo: number; hi: number; low: Expr | null; high: Expr | null; /** Only a finite number of values is not zero. */ finite: boolean; first: number | null }

/** Kronecker's delta as a difference of two steps. */
const plainer = (e: Expr): Expr => { const x = mapChildren(e, plainer); return x.k === 'fn' && x.name === 'dirac' && has(x, N) ? sub_(fn_('heaviside', x.a[0]), fn_('heaviside', sub_(x.a[0], ONE))) : x }
/** The value of the sequence at a whole number. A step is 1 at its own place. */
export function term(e: Expr, k: number): Expr {
  const m = new Map([[N, num(k)]])
  const go = (x: Expr): Expr => {
    if (!has(x, N)) return x
    if (x.k === 'sym') return num(k)
    if (x.k === 'fn' && ['heaviside', 'dirac', 'rect', 'tri'].includes(x.name)) { const v = valueOf(subst(x.a[0], m))[0]; return x.name === 'heaviside' ? num(v > -1e-9 ? 1 : 0) : x.name === 'dirac' ? num(Math.abs(v) < 1e-9 ? 1 : 0) : x.name === 'rect' ? num(Math.abs(v) < 0.5 + 1e-9 ? 1 : 0) : fn_('max', ZERO, sub_(ONE, fn_('abs', subst(x.a[0], m)))) }
    // 0 · 0^(−1) and the like come only from places where a step is zero
    if (x.k === 'mul') { const a = x.a.map(q => (contains(q, y => y.k === 'fn' && (y.name === 'heaviside' || y.name === 'dirac')) ? go(q) : q)); if (a.some(q => !has(q, N) && zero(q))) return ZERO; return mul_(...a.map(go)) }
    return mapChildren(x, go)
  }
  return simplify(go(e))
}
interface Run { from: number | null; to: number | null; f: Expr }
/** The sequence as formulas on whole numbers, from one place to another one, both included. */
function runs(e: Expr): Run[] | null {
  const l = split(e, N)
  if (!l) return null
  const out: Run[] = []
  l.forEach((p, i) => {
    const a = Number.isFinite(p.lo) ? Math.ceil(p.lo - 1e-9) : null, b = Number.isFinite(p.hi) ? Math.floor(p.hi + 1e-9) : null, onA = a !== null && Math.abs(a - p.lo) < 1e-9, onB = b !== null && Math.abs(b - p.hi) < 1e-9
    // A place on the border belongs to this side when the formula of this side holds there
    const fits = (k: number, f: Expr) => { const u = valueOf(term(e, k)), v = valueOf(subst(f, new Map([[N, num(k)]]))); return Math.hypot(u[0] - v[0], u[1] - v[1]) < 1e-9 * (1 + Math.hypot(...u)) }
    let from = a, to = b
    if (onA) { const last = out[out.length - 1]; if (last && last.to === a) from = a! + 1; else if (!fits(a!, p.f)) { out.push({ from: a, to: a, f: term(e, a!) }); from = a! + 1 } }
    if (onB && !fits(b!, p.f)) to = b! - 1
    void i
    if (from === null || to === null || from <= to) out.push({ from, to, f: p.f })
  })
  return out.filter(p => !(!has(p.f, N) && zero(p.f)))
}
/** Σ over m ≥ 0 of m^j p^m z^(−m), as z times a sum of c/(z − p)^i. The list starts at i = 1. */
function tail(j: number, p: Expr): Expr[] {
  let c: Expr[] = [ONE]
  for (let k = 0; k < j; k++) { const d: Expr[] = Array.from({ length: c.length + 1 }, () => ZERO); c.forEach((x, i) => { d[i] = add_(d[i], mul_(num(i), x)); d[i + 1] = add_(d[i + 1], mul_(num(i + 1), x, p)) }); c = d }
  return c
}
interface Pole { r: Expr; cos: Expr; sin: Expr }
const poleOf = (re: Expr, im: Expr): Pole => ({ r: simplify(pow_(E, re)), cos: simplify(fn_('cos', im)), sin: simplify(fn_('sin', im)) })
/** Σ over n ≥ A of f(n) z^(−n), without the factor z^(1 − A). */
function from(f: Expr, A: number): Term[] | null {
  const l = atomsOf(simplify(subst(f, new Map([[N, add_(n, num(A))]]))), N)
  if (!l) return null
  return l.flatMap(a => { const q = poleOf(a.re, a.im), p = mul_(q.r, add_(q.cos, mul_(sym('i'), q.sin))), re = simplify(mul_(q.r, q.cos)), im = simplify(mul_(q.r, q.sin)); return tail(a.n, p).map((c, i): Term => ({ c: simplify(expand(mul_(a.c, c))), re, im, k: i + 1 })) }).filter(t => !zero(t.c))
}
/** cos² + sin² = 1, also for a fixed angle. */
const squares = (c: Expr): Expr => { let g: Expr | null = null; contains(c, x => { if (x.k === 'fn' && x.name === 'cos') g ??= x.a[0]; return false }); if (!g) return simplifyFull(c); const at = g as Expr, k = key(at), w = sym('w_9'), go = (x: Expr): Expr => (x.k === 'fn' && (x.name === 'cos' || x.name === 'sin') && key(x.a[0]) === k ? fn_(x.name, w) : mapChildren(x, go)); return simplify(subst(simplifyFull(go(c)), new Map([['w_9', at]]))) }
const flat = (e: Expr): Expr => { const f = (x: Expr): Expr => { const p = x.k === 'add' ? toPoly(expand(x), 'z', 2) : null; return p?.length === 3 ? simplify(add_(...p.map((c, i) => mul_(squares(c), pow_(z, i))))) : x }; return e.k === 'mul' ? mul_(...e.a.map(q => (q.k === 'pow' ? pow_(f(q.b), q.e) : f(q)))) : e.k === 'pow' ? pow_(f(e.b), e.e) : f(e) }
/** The Z-transform of a formula of n, or null when no rule fits. One-sided: from n = 0 on. */
export function ztransform(e0: Expr, two = false): Ring | null {
  const e = plainer(e0), all0 = runs(e)
  if (!all0) return null
  const all = two ? all0 : all0.filter(p => p.to === null || p.to >= 0).map(p => ({ ...p, from: Math.max(0, p.from ?? 0) }))
  const out: Ring = { e: ZERO, lo: 0, hi: Infinity, low: null, high: null, finite: all.every(p => p.from !== null && p.to !== null), first: null }
  if (!all.length) return out
  const starts = all.map(p => p.from); out.first = starts.some(q => q === null) ? null : Math.min(...(starts as number[]))
  const sum: Expr[] = [], groups = new Map<string, { n: Expr; d: Expr }>()
  const put = (f: Expr, A: number, sign: number): boolean => {
    const t = from(f, A)
    if (!t) return false
    const q = together(t.map(x => ({ ...x, c: sign < 0 ? neg_(x.c) : x.c })), z)
    if (q) { const d = simplify(flat(q.d)), k = key(d), o = groups.get(k), top = mul_(q.n, pow_(z, 1 - A)); groups.set(k, { d, n: add_(o?.n ?? ZERO, top) }) }
    return true
  }
  for (const p of all) {
    if (p.from !== null && p.to !== null && p.to - p.from < 24) { for (let k = p.from; k <= p.to; k++) sum.push(mul_(term(e, k), pow_(z, -k))); continue }
    const l = atomsOf(p.f, N)
    if (!l) return null
    for (const a of l) { const r = simplify(pow_(E, a.re)), v = valueOf(r)[0]; if (p.to === null && v > out.lo) { out.lo = v; out.low = r } if (p.from === null && v < out.hi) { out.hi = v; out.high = r } }
    if (p.from !== null && !put(p.f, p.from, 1)) return null
    if (p.to !== null && !put(p.f, p.to + 1, -1)) return null
  }
  if (!(out.lo < out.hi)) throw new MathError('The two sides of this sequence need different values of z, so it has no two-sided Z-transform')
  out.e = simplify(add_(...[...groups.values()].map(q => div_(simplify(expand(q.n)), q.d)), ...sum, ZERO))
  return out
}

// ------------------------------------------------------------ and back
export interface Sequence { right: Expr; left: Expr; /** Single values c at n = at. */ d: { c: Expr; at: number }[]; split: Split; near: boolean }
/** p^n times its coefficient for one pole, as a real formula. */
function wave(m: Split['modes'][number], near: boolean): Expr {
  // c/(z−p)^k in X(z)/z belongs to c·C(n, k−1)·p^(n−k+1)
  const binom = m.k === 1 ? ONE : simplify(expand(mul_(num(1, factorial(m.k - 1)), ...Array.from({ length: m.k - 1 }, (_, i) => sub_(n, num(i))))))
  if (!m.pair) { const p = add_(m.re, mul_(sym('i'), m.im)); return mul_(simplify(mul_(add_(m.a, mul_(sym('i'), m.b)), pow_(p, 1 - m.k))), binom, pow_(p, n)) }
  const r = near ? decimal(Math.hypot(...m.p)) : simplify(pow_(add_(pow_(m.re, 2), pow_(m.im, 2)), num(1, 2))), th = near ? decimal(Math.atan2(m.p[1], m.p[0])) : zero(m.re) ? div_(sym('pi'), TWO) : simplify(fn_('acos', simplify(div_(m.re, r))))
  let a: Expr = m.a, b: Expr = m.b
  // c · p^(1−k), where 1/p is the mirror image of p over r²
  for (let i = 1; i < m.k; i++) [a, b] = [simplify(expand(div_(add_(mul_(a, m.re), mul_(b, m.im)), pow_(r, 2)))), simplify(expand(div_(sub_(mul_(b, m.re), mul_(a, m.im)), pow_(r, 2))))]
  const r2 = simplify(expand(add_(pow_(m.re, 2), pow_(m.im, 2)))), size = !near && isNum(r2) && !isNum(r) ? pow_(r2, div_(n, TWO)) : pow_(r, n)
  return mul_(binom, size, simplify(sub_(mul_(TWO, a, fn_('cos', mul_(th, n))), mul_(TWO, b, fn_('sin', mul_(th, n))))))
}
/** The sequence of X(z). `size` is a value of |z| in the ring of convergence, and without it the sequence starts at the left. */
export function unz(X: Expr, size: number | null = null): Sequence | null {
  const s = fractions(simplify(div_(X, z)), 'z')
  if (!s) return null
  const d = new Map<number, Expr>(), add = (at: number, c: Expr) => { d.set(at, add_(d.get(at) ?? ZERO, c)) }
  s.whole.forEach((c, i) => add(-i - 1, c))
  const rest = s.modes.filter(m => { if (Math.hypot(...m.p) > 1e-12) return true; add(m.k - 1, m.a); return false }), is = (m: Split['modes'][number]) => size === null || Math.hypot(...m.p) < size
  const right = simplify(add_(...rest.filter(is).map(m => wave(m, s.near)), ZERO)), left = simplify(neg_(add_(...rest.filter(m => !is(m)).map(m => wave(m, s.near)), ZERO)))
  return { right, left, d: [...d].map(([at, c]) => ({ at, c: simplify(c) })).filter(q => !zero(q.c)).sort((a, b) => a.at - b.at), split: s, near: s.near }
}
/** The sequence as one formula. The step u(n) is left out when nothing else is there. */
export function seqExpr(q: Sequence, always = false): Expr {
  return simplify(add_(zero(q.right) ? ZERO : always ? mul_(q.right, fn_('heaviside', n)) : q.right, zero(q.left) ? ZERO : mul_(q.left, fn_('heaviside', sub_(num(-1), n))), ...q.d.map(x => mul_(x.c, fn_('dirac', sub_(n, num(x.at)))))))
}
/** The first values of a one-sided X(z) by long division in 1/z, for a check. */
export function longDivision(X: Split, count: number): number[] | null {
  const a = X.n.map(c => valueOf(c)[0]), b = X.d.map(c => valueOf(c)[0]), out: number[] = [], shift = b.length - a.length
  // N/D here is X(z)/z, whose first power is −shift
  const r = [...a].reverse(), q = [...b].reverse()
  for (let i = 0; i < count + 2; i++) { let v = r[i] ?? 0; for (let j = 1; j < q.length && j <= i; j++) v -= q[j] * out[i - j]; out.push(v / q[0]) }
  return shift >= 1 ? [...Array(shift - 1).fill(0), ...out].slice(0, count) : null
}
export { choose, isNum, linearIn }
