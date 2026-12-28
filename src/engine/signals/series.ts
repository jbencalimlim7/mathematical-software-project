import { type Expr, contains, E, has, isInt, isNum, mapChildren, num, ONE, PI, same, subst, sym, TWO, ZERO } from '../ast'
import { cancel, expand, toPoly } from '../algebra'
import { definite, quad } from '../calculus'
import { MathError } from '../errors'
import { Q } from '../rational'
import { add_, div_, fn_, mul_, neg_, parts, pow_, simplify, sub_ } from '../simplify'
import { atomsOf, linearIn, split, valueOf, zero } from './pieces'

/** cos(knπ) = (−1)^(kn) and sin(knπ) = 0 for whole n and k. */
export function wholeN(e: Expr, n: string): Expr {
  const at = (u: Expr): [number, Expr] | null => { const l = linearIn(u, n), k = l && simplify(div_(l[0], PI)); return l && k && isInt(k) && !has(l[1], n) ? [Number(k.v.n), l[1]] : null }
  const go = (x: Expr): Expr => {
    if (x.k === 'fn' && (x.name === 'cos' || x.name === 'sin') && has(x, n)) { const k = at(x.a[0]); if (k) return mul_(k[0] % 2 ? pow_(num(-1), sym(n)) : ONE, fn_(x.name, k[1])) }
    return mapChildren(x, go)
  }
  return simplify(expand(simplify(go(e))))
}
/** A product or a power of sines and cosines as a sum, which is easy to integrate. */
function waves(f: Expr, t: string): Expr {
  const a = atomsOf(f, t)
  if (!a) return f
  const x = sym(t), out: Expr[] = []
  for (const q of a) { const c = parts(simplify(expand(q.c))); if (!c) return f; const by = mul_(q.n ? pow_(x, q.n) : ONE, pow_(E, mul_(q.re, x))), th = mul_(q.im, x); out.push(mul_(by, sub_(mul_(c[0], fn_('cos', th)), mul_(c[1], fn_('sin', th))))) }
  return simplify(add_(...out, ZERO))
}
/** A(n) + (−1)^n B(n), each part over one denominator. */
function neat(e: Expr): Expr {
  const P = 'zp_', s = subst2(e), one = (x: Expr) => simplify(cancel(simplify(x)))
  if (contains(s, x => x.k === 'fn' && has(x, 'n')) || !has(e, 'n')) return e
  const c = toPoly(expand(s), P, 1)
  if (!c) return e
  const a = one(c[0] ?? ZERO), b = one(c[1] ?? ZERO), alt = pow_(num(-1), sym('n'))
  if (zero(b)) return a
  if (zero(a)) return mul_(b, alt)
  return zero(sub_(a, b)) ? mul_(a, add_(ONE, alt)) : zero(add_(a, b)) ? mul_(a, sub_(ONE, alt)) : add_(a, mul_(b, alt))
  function subst2(x: Expr): Expr { return x.k === 'pow' && isNum(x.b) && x.b.v.eq(Q.of(-1)) && has(x.e, 'n') ? sym(P) : mapChildren(x, subst2) }
}
export interface Series { a0: Expr | null; an: Expr | null; bn: Expr | null; /** Numbers for which the general formula divides by zero. */ odd: { n: number; a: Expr; b: Expr }[]; a: number[]; b: number[]; mean: number }
/** The coefficients of f on the period from p to q: a0/2 + Σ an cos(nωt) + bn sin(nωt). */
export function coefficients(f: Expr, t: string, p: Expr, q: Expr, N: number, g: (x: number) => number): Series {
  const T = simplify(sub_(q, p)), w = simplify(div_(mul_(TWO, PI), T)), lo = valueOf(p)[0], hi = valueOf(q)[0], span = hi - lo, n = sym('n')
  const cuts = split(f, t, { e: p, v: lo }, { e: q, v: hi }), exact = !!cuts?.every(x => atomsOf(x.f, t))
  const numbers = (): Pick<Series, 'a' | 'b' | 'mean'> => {
    const at = cuts ? [...cuts.map(x => x.lo), hi] : [lo, hi], a: number[] = [], b: number[] = []
    const all = (h: (x: number) => number) => { let s = 0; for (let i = 0; i + 1 < at.length; i++) { const m = Math.max(1, Math.ceil((N * (at[i + 1] - at[i])) / span / 2)); for (let k = 0; k < m; k++) { const u = at[i] + ((at[i + 1] - at[i]) * k) / m, v = at[i] + ((at[i + 1] - at[i]) * (k + 1)) / m; s += quad(h, u, v, 1e-11).value } } return s }
    for (let k = 1; k <= N; k++) { const o = (2 * Math.PI * k) / span; a.push((2 / span) * all(x => g(x) * Math.cos(o * x))); b.push((2 / span) * all(x => g(x) * Math.sin(o * x))) }
    return { a, b, mean: all(g) / span }
  }
  const v = numbers()
  if (![...v.a, ...v.b, v.mean].every(Number.isFinite)) throw new MathError('The signal has no finite area in this period, so it has no Fourier series')
  if (!exact) return { a0: null, an: null, bn: null, odd: [], ...v }
  const plain = cuts!.map(x => waves(x.f, t)), over = (h: (x: Expr) => Expr) => simplify(expand(mul_(div_(TWO, T), add_(...cuts!.map(x => definite(simplify(h(plain[cuts!.indexOf(x)])), t, x.from!, x.to!)), ZERO))))
  const part = (name: 'cos' | 'sin', k: Expr) => over(x => mul_(x, fn_(name, mul_(k, w, sym(t)))))
  try {
    const a0 = over(x => x), an = neat(wholeN(part('cos', n), 'n')), bn = neat(wholeN(part('sin', n), 'n')), odd: Series['odd'] = []
    const at = (e: Expr, k: number): number | null => { try { const z = valueOf(simplify(subst(e, new Map([['n', num(k)]]))))[0]; return Number.isFinite(z) ? z : null } catch (err) { if (err instanceof MathError) return null; throw err } }
    const size = Math.max(1e-6, ...v.a.map(Math.abs), ...v.b.map(Math.abs), Math.abs(v.mean))
    for (let k = 1; k <= N; k++) {
      const x = at(an, k), y = at(bn, k)
      if (x !== null && y !== null && Math.abs(x - v.a[k - 1]) < 1e-6 * size && Math.abs(y - v.b[k - 1]) < 1e-6 * size) continue
      if (odd.length > 4) return { a0, an: null, bn: null, odd: [], ...v }
      const a = part('cos', num(k)), b = part('sin', num(k))
      if (Math.abs(valueOf(a)[0] - v.a[k - 1]) > 1e-6 * size || Math.abs(valueOf(b)[0] - v.b[k - 1]) > 1e-6 * size) return { a0: null, an: null, bn: null, odd: [], ...v }
      odd.push({ n: k, a, b })
    }
    if (contains(an, x => x.k === 'fn' && x.name === 'integral') || contains(bn, x => x.k === 'fn' && x.name === 'integral')) return { a0: null, an: null, bn: null, odd: [], ...v }
    return { a0, an: zero(an) ? ZERO : an, bn: zero(bn) ? ZERO : bn, odd, ...v }
  } catch (err) { if (err instanceof MathError) return { a0: null, an: null, bn: null, odd: [], ...v }; throw err }
}
export { isNum, neg_, same }
