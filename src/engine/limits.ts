import { MathError, trace } from './errors'
import { expand, isZeroExpr, simplifyFull } from './algebra'
import { diff } from './calculus'
import { signOf } from './integrate'
import { toText } from './print'
import { approx, evalC, realValue, truth } from './evalnum'
import { C, D, withPrec } from './numeric'
import { add_, div_, fn_, mul_, neg_, pow_, rules, simplify, sub_ } from './simplify'
import {
  contains, dec, E, type Expr, fn, freeSyms, HALF, has, INF, intOf, isConst, isFn, isNum, isSym, isZero, key, mapChildren, nodeCount, num, ONE, PI, subst, sym, TWO, ZERO,
} from './ast'

/**
 * Limits by Gruntz's method. Every limit is moved to x → ∞. The fastest growing exponential w of the expression
 * is found, the expression is written as a series in w, and the leading term gives the limit.
 * Functions that swing forever, such as sin(x), become a letter that stands for any value in their range.
 */
const X = 'x_', W = 'w_', x = sym(X), w = sym(W)
/** The values swing and do not settle. */
export class Swings extends MathError { constructor(m = 'The values keep swinging and do not settle on one number') { super(m) } }
/** The function has no real values on this side. */
export class NotReal extends MathError { constructor(m = 'The function has no real values on this side') { super(m) } }
const unsure = (m = 'No method for this limit applies') => new MathError(m, 'unsupported')

/** The signed infinity in e: 1, -1, or 0 for a finite value. */
export const infSign = (e: Expr): number => (isSym(e, 'inf') ? 1 : e.k === 'mul' && e.a.some(f => isSym(f, 'inf')) ? -1 : 0)
const isSwing = (n: string) => /^b_\d+$/.test(n)
const hasSwing = (e: Expr) => [...freeSyms(e)].some(isSwing)

interface Term { c: Expr; e: Expr; v: number }
/** A series in w: terms with rising powers, exact when `o` is infinite and otherwise up to w^o. */
interface Series { t: Term[]; o: number }
const val = (e: Expr) => { const v = realValue(e, 20); if (!v) throw unsure(); return v.toNumber() }

class Limits {
  budget = 4000
  swings: [number, number][] = []
  memo = new Map<string, Expr>()
  tick() { if (--this.budget < 0) throw unsure('This limit is too complicated for the method used here') }
  swing(lo = -1, hi = 1): Expr { this.swings.push([lo, hi]); return sym(`b_${this.swings.length}`) }

  /** Sign of a constant, also when it holds letters that swing. */
  constSign(c: Expr): number {
    if (!hasSwing(c)) return signOf(c)
    const names = [...freeSyms(c)].filter(isSwing)
    if (names.length > 3 || [...freeSyms(c)].some(n => !isSwing(n))) throw new Swings()
    let sign: number | null = null
    const walk = (i: number, env: Map<string, C>) => {
      if (i < names.length) { const [lo, hi] = this.swings[+names[i].slice(2) - 1]; for (const f of [0, 0.25, 0.5, 0.75, 1]) walk(i + 1, new Map(env).set(names[i], new C(new D(lo + f * (hi - lo))))); return }
      let z: C
      try { z = withPrec(30, () => evalC(c, env)) } catch { throw new Swings() }
      const s = !z.re.isFinite() || !z.im.isFinite() ? NaN : z.re.abs().lt(1e-20) ? 0 : z.re.lt(0) ? -1 : 1
      if (!s || (sign !== null && sign !== s)) throw new Swings()
      sign = s
    }
    walk(0, new Map())
    return sign ?? 0
  }
  /** The sign that e keeps for large x. */
  sign(e: Expr): number {
    e = simplify(e)
    if (isZero(e)) return 0
    if (!has(e, X)) return this.constSign(e)
    return this.sign(this.lead(e).c)
  }

  // ------------------------------------------------------------- preparing
  /** Rewrites functions that the series cannot use at infinity. */
  tame(e: Expr): Expr {
    if (!has(e, X)) return e
    const y = simplify(mapChildren(e, c => (c.k === 'rel' ? c : this.tame(c))))
    if (!has(y, X)) return y
    if (y.k === 'pow') {
      if (isNum(y.e) && !y.e.v.isInt() && has(y.b, X)) {
        const s = this.trySign(y.b)
        if (s !== null && s < 0) { if (y.e.v.d % 2n === 0n) throw new NotReal(); return mul_(num(y.e.v.n % 2n ? -1 : 1), pow_(neg_(y.b), y.e)) }
      } else if (has(y.e, X) && this.trySign(y.b) === -1) throw new NotReal()
      return y
    }
    if (y.k !== 'fn') return y
    const u = y.a[0], one = (v: Expr) => simplify(v)
    switch (y.name) {
      case 'abs': return this.sign(u) < 0 ? neg_(u) : u
      case 'sign': return num(this.sign(u))
      case 'ln': case 'log': { if (this.trySign(u) === -1) throw new NotReal(); return y.name === 'ln' ? y : one(div_(fn_('ln', u), fn_('ln', y.a[1] ?? num(10)))) }
      case 'sin': case 'cos': return infSign(this.limit(u)) ? this.swing() : y
      case 'tan': case 'sec': case 'csc': case 'cot': { const s = this.tame(fn_('sin', u)), c = this.tame(fn_('cos', u)); return y.name === 'tan' ? div_(s, c) : y.name === 'cot' ? div_(c, s) : pow_(y.name === 'sec' ? c : s, -1) }
      case 'sinh': case 'cosh': case 'tanh': case 'coth': case 'sech': case 'csch': {
        const p = pow_(E, u), m = pow_(E, neg_(u)), s = mul_(HALF, sub_(p, m)), c = mul_(HALF, add_(p, m))
        return y.name === 'sinh' ? s : y.name === 'cosh' ? c : y.name === 'tanh' ? div_(sub_(p, m), add_(p, m)) : y.name === 'coth' ? div_(add_(p, m), sub_(p, m)) : pow_(y.name === 'sech' ? c : s, -1)
      }
      case 'atan': { const s = infSign(this.limit(u)); return s ? sub_(mul_(num(s), HALF, PI), fn_('atan', pow_(u, -1))) : y }
      case 'asinh': { const n = this.sign(u) < 0, v = n ? neg_(u) : u; return mul_(num(n ? -1 : 1), fn_('ln', add_(v, pow_(add_(pow_(v, 2), ONE), HALF)))) }
      case 'acoth': case 'asech': case 'acsch': return this.tame(fn_(y.name === 'acoth' ? 'atanh' : y.name === 'asech' ? 'acosh' : 'asinh', pow_(u, -1)))
      case 'acosh': return fn_('ln', add_(u, pow_(sub_(pow_(u, 2), ONE), HALF)))
      case 'atanh': return mul_(HALF, sub_(fn_('ln', add_(ONE, u)), fn_('ln', sub_(ONE, u))))
      case 'root': { const s = this.sign(u), k = pow_(y.a[1], -1); if (s < 0 && (intOf(y.a[1]) ?? 0) % 2 === 0) throw new NotReal(); return s < 0 ? neg_(pow_(neg_(u), k)) : pow_(u, k) }
      case 'asin': case 'acos': { const L = this.limit(u); if (infSign(L) || (isConst(L) && Math.abs(val(L)) > 1)) throw new NotReal(); if (isConst(L) && Math.abs(val(L)) === 1 && this.sign(sub_(ONE, fn_('abs', L).k === 'num' && val(L) < 0 ? neg_(u) : u)) < 0) throw new NotReal(); return y.name === 'acos' ? sub_(mul_(HALF, PI), fn_('asin', u)) : y }
      case 'erf': case 'erfc': {
        const s = infSign(this.limit(u))
        const tail = s && mul_(num(s), pow_(E, neg_(pow_(u, 2))), pow_(mul_(num(s), u, pow_(PI, HALF)), -1), add_(ONE, mul_(num(-1, 2), pow_(u, -2)), mul_(num(3, 4), pow_(u, -4)))), v = s ? sub_(num(s), tail as Expr) : fn_('erf', u)
        return y.name === 'erf' ? v : sub_(ONE, v)
      }
      case 'gamma': case 'factorial': {
        const v = y.name === 'gamma' ? u : add_(u, ONE)
        if (infSign(this.limit(v)) !== 1) throw unsure()
        // Stirling's formula
        return mul_(pow_(mul_(TWO, PI), HALF), pow_(v, sub_(v, HALF)), pow_(E, neg_(v)), add_(ONE, div_(num(1, 12), v), div_(num(1, 288), pow_(v, 2))))
      }
      case 'floor': case 'ceil': {
        if (y.name === 'ceil') return neg_(this.tame(fn_('floor', neg_(u))))
        const L = this.limit(u)
        if (infSign(L)) return sub_(u, this.swing(0, 1))
        if (!isConst(L)) throw unsure()
        const f = fn_('floor', L)
        return isZeroExpr(sub_(f, L)) && this.sign(sub_(u, L)) < 0 ? sub_(f, ONE) : f
      }
      case 'max': case 'min': return y.a.slice(1).reduce((p, q) => (this.sign(sub_(p, q)) * (y.name === 'max' ? 1 : -1) >= 0 ? p : q), y.a[0])
      case 'piecewise': {
        for (let i = 0; i + 1 < y.a.length; i += 2) if (this.holds(y.a[i])) return this.tame(y.a[i + 1])
        if (y.a.length % 2) return this.tame(y.a[y.a.length - 1])
        throw new NotReal('No condition of the piecewise function holds on this side')
      }
      case 'restrict': if (!this.holds(y.a[1])) throw new NotReal('The function is not defined on this side'); return y.a[0]
    }
    return y
  }
  trySign(e: Expr): number | null { try { return this.sign(e) } catch (err) { if (err instanceof MathError) return null; throw err } }
  holds(c: Expr): boolean {
    if (!has(c, X)) { const t = truth(c); if (t === null) throw unsure(); return t }
    if (c.k === 'rel') { const s = this.sign(this.tame(sub_(c.l, c.r))); return c.op === '=' ? !s : c.op === '!=' ? !!s : s ? (c.op[0] === '<') === (s < 0) : c.op.includes('=') }
    if (c.k === 'fn' && c.name === 'and') return c.a.every(y => this.holds(y))
    if (c.k === 'fn' && c.name === 'or') return c.a.some(y => this.holds(y))
    throw unsure()
  }

  // ------------------------------------------------------------- the method
  /** f = b^g as e^(g ln b), when the exponent changes. */
  arg(e: Expr): Expr | null { return e.k === 'pow' && has(e.e, X) ? simplify(mul_(e.e, fn_('ln', e.b))) : null }
  /** Compares how fast two members grow: 1 when a is faster, 0 for the same class. */
  faster(a: Expr, b: Expr): number {
    const l = (f: Expr) => (isSym(f, X) ? fn_('ln', x) : this.arg(f)!), c = this.limit(div_(l(a), l(b)))
    return infSign(c) ? 1 : isZero(c) ? -1 : 0
  }
  merge(a: Expr[], b: Expr[]): Expr[] {
    if (!a.length) return b
    if (!b.length) return a
    if (a.some(y => b.some(z => key(y) === key(z)))) return [...new Map([...a, ...b].map(y => [key(y), y])).values()]
    const c = this.faster(a[0], b[0])
    return c > 0 ? a : c < 0 ? b : [...new Map([...a, ...b].map(y => [key(y), y])).values()]
  }
  /** The fastest growing or shrinking parts of e. */
  mrv(e: Expr): Expr[] {
    if (!has(e, X)) return []
    this.tick()
    if (e.k === 'sym') return [e]
    const g = this.arg(e)
    if (g) { const inner = this.mrv(g); return infSign(this.limit(g)) ? this.merge([e], inner) : inner }
    return (e.k === 'pow' ? [e.b] : e.k === 'fn' || e.k === 'add' || e.k === 'mul' ? e.a : []).reduce<Expr[]>((s, y) => this.merge(s, this.mrv(y)), [])
  }
  /** Leading term c·w^v of e, where w → 0 and c grows slower than any power of w. */
  lead(e: Expr): Term {
    this.tick()
    if (!has(e, X)) return { c: e, e: ZERO, v: 0 }
    // When x itself is in the fastest class, w is 1/x, and ln x takes the place of x in the coefficient.
    const O = this.mrv(e), flat = O.some(y => isSym(y, X)), keys = new Set(O.map(key))
    const g = flat ? null : this.arg([...O].sort((p, q) => nodeCount(p) - nodeCount(q))[0])!, wa = g ? (infSign(this.limit(g)) > 0 ? neg_(g) : g) : neg_(fn_('ln', x)), lw = g ? wa : neg_(x)
    const go = (y: Expr): Expr => {
      if (!has(y, X)) return y
      if (y.k === 'sym') return flat ? pow_(w, -1) : y
      if (keys.has(key(y))) { const a = this.arg(y)!, c = this.limit(div_(a, wa)), rest = simplify(expand(sub_(a, mul_(c, wa)))); return mul_(pow_(w, c), pow_(E, go(rest))) }
      return simplify(mapChildren(y, go))
    }
    const f = go(e)
    for (const span of [1, 2, 4, 7, 12, 20]) {
      let s: Series
      try { s = this.series(f, lw, span) } catch (err) { if (err instanceof Short) continue; throw err }
      if (s.t.length) return s.t[0]
      if (s.o === Infinity) return { c: ZERO, e: ZERO, v: 0 }
    }
    if (isZeroExpr(subst(e, new Map([[X, add_(x, num(3))]])))) return { c: ZERO, e: ZERO, v: 0 }
    throw unsure()
  }
  /** Limit of e as x → ∞, for an expression that is already tame. */
  limit(e: Expr): Expr {
    e = simplify(e)
    if (!has(e, X)) return e
    const k = key(e), old = this.memo.get(k)
    if (old) return old
    const { c, v } = this.lead(e)
    let r: Expr
    if (v > 1e-12) { if (hasSwing(c)) this.bounded(c); r = ZERO } else if (v < -1e-12) { const s = this.sign(c); if (!s) throw unsure(); r = s > 0 ? INF : neg_(INF) } else r = this.limit(c)
    this.memo.set(k, r)
    return r
  }
  /** A coefficient that swings must stay finite for all its values. */
  bounded(c: Expr) { const bad = contains(c, y => y.k === 'pow' && hasSwing(y.b) && !(isNum(y.e) && y.e.v.sign() > 0) && this.trySign(y.b) === null); if (bad) throw new Swings() }

  // ------------------------------------------------------------- series in w
  tidy(t: Term[], o: number): Series {
    const m: Term[] = []
    for (const y of t) { if (y.v >= o - 1e-12) continue; const i = m.findIndex(z => Math.abs(z.v - y.v) < 1e-12); if (i < 0) m.push({ ...y }); else m[i] = { ...m[i], c: add_(m[i].c, y.c) } }
    return { t: m.filter(y => !isZeroExpr(y.c)).sort((a, b) => a.v - b.v), o }
  }
  add(a: Series, b: Series): Series { return this.tidy([...a.t, ...b.t], Math.min(a.o, b.o)) }
  mul(a: Series, b: Series): Series {
    const la = a.t[0]?.v ?? a.o, lb = b.t[0]?.v ?? b.o
    if ((!a.t.length && a.o === Infinity) || (!b.t.length && b.o === Infinity)) return { t: [], o: Infinity }
    const o = Math.min(a.o + lb, b.o + la), t: Term[] = []
    for (const p of a.t) for (const q of b.t) if (p.v + q.v < o - 1e-12) t.push({ c: mul_(p.c, q.c), e: add_(p.e, q.e), v: p.v + q.v })
    return this.tidy(t, o)
  }
  scale(a: Series, c: Expr, e: Expr = ZERO): Series { const v = isZero(e) ? 0 : val(e); return { t: a.t.map(y => ({ c: simplify(mul_(c, y.c)), e: add_(y.e, e), v: y.v + v })), o: a.o + v } }
  cut(a: Series, o: number): Series { return a.o <= o ? a : { t: a.t.filter(y => y.v < o - 1e-12), o } }
  /** Sum of k(j)·d^j, for a series d that starts above w^0. */
  power(d: Series, k: (j: number) => Expr, span: number): Series {
    let r: Series = { t: [{ c: k(0), e: ZERO, v: 0 }], o: Infinity }, p: Series = { t: [{ c: ONE, e: ZERO, v: 0 }], o: Infinity }
    r = this.tidy(r.t, Infinity)
    if (!d.t.length && d.o === Infinity) return r
    d = this.cut(d, span)
    for (let j = 1; j < 80; j++) { this.tick(); p = this.cut(this.mul(p, d), span); const c = k(j); if (!p.t.length) return this.add(r, { t: [], o: p.o }); if (!isZero(c)) r = this.add(r, this.scale(p, c)); else r = this.cut(r, p.o) }
    throw unsure()
  }
  /** Splits u into its leading term and 1 + d. */
  split(u: Series): { c: Expr; e: Expr; v: number; d: Series } { if (!u.t.length) throw new Short(); const h = u.t[0]; return { ...h, d: this.scale({ t: u.t.slice(1), o: u.o }, pow_(h.c, -1), neg_(h.e)) } }
  exp(u: Series, span: number): Series {
    if (u.t[0]?.v < -1e-12 || u.o <= 0) throw u.o <= 0 ? new Short() : unsure()
    const c0 = u.t.find(y => Math.abs(y.v) < 1e-12), d = { t: u.t.filter(y => y.v > 1e-12), o: u.o }, h = c0 ? pow_(E, c0.c) : ONE
    let f = ONE as Expr, last = 0
    return this.scale(this.power(d, j => { while (last < j) f = div_(f, num(++last)); return f }, span), h)
  }
  /** The series of e in w up to about `span` steps after its first term. `lw` is ln w. */
  series(e: Expr, lw: Expr, span: number): Series {
    this.tick()
    const s = (y: Expr) => this.series(y, lw, span), one = (c: Expr): Series => ({ t: isZeroExpr(c) ? [] : [{ c, e: ZERO, v: 0 }], o: Infinity })
    if (!has(e, W)) return one(e)
    switch (e.k) {
      case 'sym': return { t: [{ c: ONE, e: ONE, v: 1 }], o: Infinity }
      case 'add': return e.a.map(s).reduce((a, b) => this.add(a, b))
      case 'mul': return e.a.map(s).reduce((a, b) => this.mul(a, b))
      case 'pow': {
        if (has(e.e, W) || (has(e.e, X) && has(e.b, W))) return this.exp(this.mul(s(e.e), this.ln(s(e.b), lw, span)), span)
        if (!has(e.b, W)) return one(e)
        const n = intOf(e.e)
        if (isSym(e.b, W)) return { t: [{ c: ONE, e: e.e, v: val(e.e) }], o: Infinity }
        const u = s(e.b)
        if (n !== null && n > 0 && n <= 3) { let r = u; for (let i = 1; i < n; i++) r = this.mul(r, u); return r }
        const { c, e: k, d } = this.split(u), r = e.e
        let coef: Expr = ONE, last = 0
        const p = this.power(d, j => { while (last < j) { coef = simplify(div_(mul_(coef, sub_(r, num(last))), num(last + 1))); last++ } return coef }, span)
        return this.scale(p, this.realPower(c, r), mul_(k, r))
      }
      case 'fn': {
        const u = s(e.a[0])
        if (e.name === 'ln') return this.ln(u, lw, span)
        if (e.name === 'abs') return this.sign(this.split(u).c) < 0 ? this.scale(u, num(-1)) : u
        if (e.name === 'root') return this.series(pow_(e.a[0], pow_(e.a[1], -1)), lw, span)
        if (u.t[0]?.v < -1e-12) { if (e.name === 'atan') { const { c } = this.split(u); return this.add(one(mul_(num(this.sign(c)), HALF, PI)), this.scale(this.series(fn_('atan', pow_(e.a[0], -1)), lw, span), num(-1))) } throw unsure() }
        if (u.o <= 0) throw new Short()
        const c0 = u.t.find(y => Math.abs(y.v) < 1e-12)?.c ?? ZERO, d: Series = { t: u.t.filter(y => y.v > 1e-12), o: u.o }
        if (e.name === 'sin' || e.name === 'cos') {
          const S = fn_('sin', c0), Co = fn_('cos', c0), ring = e.name === 'sin' ? [S, Co, neg_(S), neg_(Co)] : [Co, neg_(S), neg_(Co), S]
          let f = ONE as Expr, last = 0
          return this.power(d, j => { while (last < j) f = div_(f, num(++last)); return mul_(ring[j % 4], f) }, span)
        }
        // g(u) = g(u0) + the integral of g'(u)·u'
        const t = sym('v_'), g1 = simplify(subst(diff(fn(e.name, t), 'v_'), new Map([['v_', e.a[0]]]))), a = this.series(g1, lw, span)
        const du: Series = { t: d.t.map(y => ({ c: mul_(y.c, y.e), e: sub_(y.e, ONE), v: y.v - 1 })), o: d.o - 1 }, p = this.mul(a, du)
        if (p.t.some(y => y.v <= -1 + 1e-12)) throw unsure()
        return this.add(one(fn_(e.name, c0)), { t: p.t.map(y => ({ c: div_(y.c, add_(y.e, ONE)), e: add_(y.e, ONE), v: y.v + 1 })), o: p.o + 1 })
      }
    }
    throw unsure()
  }
  /** c^r for a real function: an odd root of a negative number is negative. */
  realPower(c: Expr, r: Expr): Expr {
    if (isNum(r) && r.v.isInt()) return pow_(c, r)
    const s = this.trySign(c)
    if (s === -1) { if (!isNum(r) || r.v.d % 2n === 0n) throw new NotReal(); return mul_(num(r.v.n % 2n ? -1 : 1), pow_(neg_(c), r)) }
    return pow_(c, r)
  }
  ln(u: Series, lw: Expr, span: number): Series {
    const { c, e, d } = this.split(u)
    if (this.trySign(c) === -1) throw new NotReal()
    const head = simplify(add_(fn_('ln', c), mul_(e, lw)))
    return this.add({ t: isZeroExpr(head) ? [] : [{ c: head, e: ZERO, v: 0 }], o: Infinity }, this.power(d, j => (j ? num(j % 2 ? 1 : -1, j) : ZERO), span))
  }
  /** Runs the series again with more terms until its first term is known. */
  sure(e: Expr, lw: Expr, from: number, enough: (s: Series) => boolean): Series {
    for (let span = from; span <= from + 60; span = Math.ceil(span * 1.5) + 1) { try { const s = this.series(e, lw, span); if (s.o === Infinity || enough(s)) return s } catch (err) { if (!(err instanceof Short)) throw err } }
    throw unsure('No series was found at this point')
  }
}
/** More terms are needed before anything can be said. */
class Short extends MathError { constructor() { super('More terms are needed', 'unsupported') } }

/** Moves the limit to x → ∞. `side` is 1 for the right and -1 for the left. */
export function toInfinity(f: Expr, v: string, a: Expr, side: number): Expr {
  const s = infSign(a), to = s ? mul_(num(s), x) : add_(a, div_(num(side), x))
  return simplify(subst(f, new Map([[v, to]])))
}
/** Follows the values themselves when no exact method applies. */
function follow(g: Expr): Expr | null {
  if ([...freeSyms(g)].some(n => n !== X)) return null
  const at = (k: number) => withPrec(60, () => evalC(g, new Map([[X, new C(new D(10).pow(k))]]))), seen: C[] = []
  for (let k = 1; k <= (contains(g, y => isFn(y, 'factorial') || isFn(y, 'gamma')) ? 3 : 8); k++) { try { const z = at(k); if (!z.re.isFinite()) break; seen.push(z) } catch { break } }
  if (seen.length < 3) return null
  const [p, q, r] = seen.slice(-3)
  if (!r.im.isZero() && r.im.abs().gt(1e-20)) throw new NotReal()
  const d1 = q.re.minus(p.re).abs(), d2 = r.re.minus(q.re).abs(), size = D.max(r.re.abs(), 1)
  if (d2.gt(size.times(1e-6)) || (d2.gt(0) && d2.gt(d1.times(0.5)))) return null
  // Aitken's step removes the remaining error of a value that settles at a steady rate
  const den = q.re.minus(p.re).minus(r.re.minus(q.re)), best = den.isZero() ? r.re : r.re.plus(r.re.minus(q.re).pow(2).div(den)), digits = d2.isZero() ? 14 : Math.max(4, Math.min(14, Math.floor(-Math.log10(d2.div(size).toNumber() || 1e-16))))
  trace.numerical = true
  trace.notes.add('Found by following the values towards the point, not by an exact method')
  return dec(best.abs().lte(D.max(d2.times(3), 1e-12)) ? new D(0) : best.toSignificantDigits(digits))
}
function oneSided(f: Expr, v: string, a: Expr, side: number): Expr {
  const g = toInfinity(f, v, a, side), L = new Limits()
  try {
    const t = L.tame(g), r = L.limit(t)
    if (hasSwing(r)) { const z = simplifyFull(r); if (hasSwing(z)) throw new Swings(); return z }
    return infSign(r) ? r : simplifyFull(r)
  } catch (err) {
    if (!(err instanceof MathError) || err instanceof Swings || err instanceof NotReal) throw err
    const n = follow(g)
    if (n) return n
    throw err instanceof Short || err.code !== 'unsupported' ? unsure() : err
  }
}
export interface Side { value: Expr | null; why?: string; real: boolean }
export interface LimitAnswer { left: Side | null; right: Side | null; value: Expr | null }
export const sameValue = (a: Expr, b: Expr) => (infSign(a) || infSign(b) ? infSign(a) === infSign(b) : a.k === 'dec' || b.k === 'dec' || contains(sub_(a, b), y => y.k === 'dec') ? approx(sub_(a, b), 12).abs().lt(1e-6) : isZeroExpr(sub_(a, b)))
/** Both one-sided limits, and the limit where they agree. Side 0 asks for both. */
export function limitOf(f: Expr, v: string, a: Expr, side = 0): LimitAnswer {
  const one = (s: number) => { try { return oneSided(f, v, a, s) } catch (err) { if (!(err instanceof Swings)) throw err; const g = simplifyFull(f); if (key(g) === key(f)) throw err; return oneSided(g, v, a, s) } }
  const get = (s: number): Side => {
    try { return { value: one(s), real: true } } catch (err) {
      if (err instanceof Swings || err instanceof NotReal) return { value: null, why: err.message, real: !(err instanceof NotReal) }
      throw err
    }
  }
  if (infSign(a)) { const r = get(1); return { left: null, right: r, value: r.value } }
  if (side) { const r = get(side); return side > 0 ? { left: null, right: r, value: r.value } : { left: r, right: null, value: r.value } }
  const right = get(1), left = get(-1)
  if (!right.real !== !left.real) return { left, right, value: right.value ?? left.value }
  return { left, right, value: left.value && right.value && sameValue(left.value, right.value) ? right.value : null }
}
rules.limit = (f, v, a, side) => {
  if (v.k !== 'sym') throw new MathError('A limit needs a variable name, such as x', 'type')
  const s = side ? intOf(side) : 0
  if (s === null || Math.abs(s) > 1) throw new MathError('The side of a limit is 1 (from the right) or -1 (from the left)')
  if (f.k === 'mat' || f.k === 'list') return mapChildren(f, y => rules.limit(y, v, a, ...(side ? [side] : []))!)
  const r = limitOf(f, v.name, a, s)
  if (r.value) {
    if (r.left && r.right && r.left.real !== r.right.real) trace.notes.add(`The function is real on the ${r.right.real ? 'right' : 'left'} side only, so this is the limit from the ${r.right.real ? 'right' : 'left'}`)
    return r.value
  }
  const why = (r.right ?? r.left)!.why, both = r.left?.value && r.right?.value
  if (both) throw new MathError(`The limit does not exist. From the left it is ${limitText(r.left!.value!)}, and from the right it is ${limitText(r.right!.value!)}.`)
  throw new MathError(`The limit does not exist. ${why ?? r.left?.why ?? ''}`.trim())
}
export const limitText = (e: Expr) => (infSign(e) > 0 ? '∞' : infSign(e) < 0 ? '-∞' : toText(e))

// --------------------------------------------------------------- series
export interface SeriesTerm { c: Expr; e: Expr; v: number }
/** Terms of the series of f around v = a, up to the power n of (v - a). */
export function seriesOf(f: Expr, v: string, a: Expr, n: number): { terms: SeriesTerm[]; exact: boolean } {
  const L = new Limits(), at = simplify(subst(f, new Map([[v, add_(a, w)]])))
  const up = (e: Expr): Expr => (e.k === 'fn' && ['abs', 'sign', 'floor', 'ceil', 'piecewise', 'max', 'min', 'root', 'tan', 'cot', 'sec', 'csc', 'sinh', 'cosh', 'tanh', 'coth', 'sech', 'csch', 'asinh', 'acosh', 'atanh', 'acoth', 'asech', 'acsch', 'log', 'acos'].includes(e.name) ? L.tame(subst(mapChildren(e, up), new Map([[W, div_(ONE, x)]]))) : mapChildren(e, up))
  const g = simplify(subst(simplify(up(at)), new Map([[X, pow_(w, -1)]]))), lw = sym('l_')
  const s = L.sure(g, lw, n + 2, y => y.o > n + 1e-9)
  const ln = fn_('ln', sub_(sym(v), a)), whole = s.t.every(y => intOf(y.e) !== null && !has(y.c, 'l_'))
  // |x| looks like x from the right and like -x from the left, so it has no series at 0
  if (whole && contains(at, y => y.k === 'fn' && ['abs', 'sign', 'floor', 'ceil', 'piecewise', 'max', 'min'].includes(y.name) && has(y, W))) {
    const other = new Limits(), h = simplify(subst(f, new Map([[v, sub_(a, w)]]))), lt = other.sure(simplify(subst(other.tame(simplify(subst(h, new Map([[W, div_(ONE, x)]])))), new Map([[X, pow_(w, -1)]]))), lw, n + 2, y => y.o > n + 1e-9)
    const c = (t: Term[], k: number) => t.find(y => Math.abs(y.v - k) < 1e-9)?.c ?? ZERO
    for (let k = -3; k <= n; k++) if (!isZeroExpr(sub_(c(s.t, k), mul_(num(k % 2 ? -1 : 1), c(lt.t, k))))) throw new MathError('The function is different on the two sides of this point, so it has no series there')
  }
  return { terms: s.t.filter(y => y.v <= n + 1e-9).map(y => ({ ...y, c: simplifyFull(subst(y.c, new Map([['l_', ln]]))) })), exact: s.o === Infinity && s.t.every(y => y.v <= n + 1e-9) }
}
export const seriesExpr = (t: SeriesTerm[], v: string, a: Expr): Expr => add_(...t.map(y => mul_(y.c, pow_(sub_(sym(v), a), y.e))), ZERO)
rules.series = (f, v, a = ZERO, n = num(5)) => {
  if (v.k !== 'sym') throw new MathError('A series needs a variable name, such as x', 'type')
  const k = intOf(n)
  if (k === null || k < 0 || k > 30) throw new MathError('The highest power of a series must be a whole number from 0 to 30')
  if (infSign(a)) throw new MathError('The centre of the series must be a number')
  const r = seriesOf(f, v.name, a, k)
  if (!r.exact) trace.notes.add(`Terms up to the power ${k}. The rest is left out.`)
  return seriesExpr(r.terms, v.name, a)
}
