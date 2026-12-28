import { type Expr, freeSyms, HALF, isNum, num, ONE, PI, sym, ZERO } from '../ast'
import { D1, PARTIAL } from '../calculus'
import { runtime } from '../compile'
import { fromPoly } from '../algebra'
import { MathError } from '../errors'
import { FUNCTIONS, real } from '../functions'
import { C, cEulerGamma, cgamma, cPi, D, type Dec, withPrec } from '../numeric'
import { Q, Q0, Q1 } from '../rational'
import { add_, div_, fn_, mul_, neg_, pow_, rules, sub_ } from '../simplify'
import { define, fail, whole } from './define'

import { quick } from './quick'

/** Special functions of real numbers, to any number of digits. */
const ten = (k: number) => new D(10).pow(k), tiny = () => ten(-D.precision - 2), one = () => new D(1)
/** Adds terms until they no longer count. `guard` more digits make up for terms that cancel. */
function series(first: (p: void) => Dec, next: (t: Dec, k: number) => Dec, guard: number, weigh: (t: Dec, k: number) => Dec = t => t): Dec {
  const p = D.precision
  return withPrec(p + guard + 5, () => {
    let t = first(), s = weigh(t, 0)
    const eps = ten(-p - 5)
    for (let k = 1; k < 200000; k++) { t = next(t, k); const w = weigh(t, k); s = s.plus(w); if (t.isZero() || k > 4 && w.abs().lte(eps.times(s.abs().plus(ten(-guard)))) && t.abs().lt(1)) return s }
    throw new MathError('This value could not be calculated to enough digits', 'limit')
  }).plus(0)
}
const far = (x: Dec, most: number, name: string) => { if (x.abs().gt(most)) throw new MathError(`${name} is available up to ${most}`, 'limit') }

// ------------------------------------------------------------- zeta, digamma, harmonic numbers
const bern: Q[] = [Q1, Q.of(-1, 2)]
export function bernoulli(n: number): Q {
  if (n > 1 && n % 2) return Q0
  for (let m = bern.length; m <= n; m++) { if (m % 2) { bern.push(Q0); continue } let s = Q0, c = 1n; for (let k = 0; k < m; k++) { s = s.add(bern[k].mul(new Q(c))); c = (c * BigInt(m + 1 - k)) / BigInt(k + 1) } bern.push(s.div(Q.of(-(m + 1)))) }
  return bern[n]
}
const bdec = (n: number) => { const b = bernoulli(n); return new D(b.n.toString()).div(b.d.toString()) }
/** Euler-Maclaurin summation. */
function zeta(s: Dec): Dec {
  if (s.eq(1)) return fail('The zeta function has no value at 1')
  if (s.lt(0)) return new D(2).pow(s).times(cPi().pow(s.minus(1))).times(cPi().times(s).div(2).sin()).times(cgamma(new C(one().minus(s))).re).times(zeta(one().minus(s)))
  const p = D.precision
  return withPrec(p + 10, () => {
    const N = Math.ceil(p * 0.6) + 5
    let r = new D(0)
    for (let k = 1; k < N; k++) r = r.plus(new D(k).pow(s.neg()))
    const n = new D(N), base = n.pow(s.neg())
    r = r.plus(base.times(n).div(s.minus(1))).plus(base.div(2))
    let t = base.times(s).div(n)
    for (let k = 1; k < 2 * p + 10; k++) { const w = bdec(2 * k).times(t).div(new D(factorial(2 * k))); r = r.plus(w); if (w.abs().lt(ten(-p - 5))) break; t = t.times(s.plus(2 * k - 1)).times(s.plus(2 * k)).div(n).div(n) }
    return r
  }).plus(0)
}
const facts: bigint[] = [1n]
const factorial = (n: number) => { for (let k = facts.length; k <= n; k++) facts.push(facts[k - 1] * BigInt(k)); return facts[n].toString() }
function digamma(x: Dec): Dec {
  if (x.isInteger() && x.lte(0)) return fail('The digamma function has no value at 0, -1, -2, ...')
  if (x.lt(0)) return digamma(one().minus(x)).minus(cPi().times(cPi().times(x).cos()).div(cPi().times(x).sin()))
  let r = new D(0), y = new D(x)
  const N = Math.ceil(D.precision * 0.6) + 5
  while (y.lt(N)) { r = r.minus(one().div(y)); y = y.plus(1) }
  r = r.plus(y.ln()).minus(one().div(y.times(2)))
  const y2 = y.times(y); let t = y2
  for (let k = 1; k < 2 * D.precision; k++) { const w = bdec(2 * k).div(t.times(2 * k)); r = r.minus(w); if (w.abs().lt(tiny())) break; t = t.times(y2) }
  return r
}

// ------------------------------------------------------------- integrals without a formula
const grow = (x: Dec) => Math.ceil(x.abs().toNumber() * 0.9) + 5
/** Sum of k!/x^k, which gives Ei and its relatives for large x. */
function tail(x: Dec, sign: (k: number) => number): Dec { let t = one(), s = one(); for (let k = 1; k < 1e5; k++) { const n = t.times(k).div(x); if (n.abs().gte(t.abs())) break; t = n; s = s.plus(t.times(sign(k))); if (t.abs().lt(tiny())) break } return s }
const long = (x: Dec) => x.abs().gt(D.precision * 2.6 + 20)
function expint(x: Dec): Dec {
  if (x.isZero()) return fail('The exponential integral has no value at 0')
  if (long(x)) return x.exp().div(x).times(tail(x, () => 1))
  return series(() => new D(x), (t, k) => t.times(x).div(k + 1), grow(x), (t, k) => t.div(k + 1)).plus(cEulerGamma()).plus(x.abs().ln())
}
/** Both parts f and g of the sine and cosine integrals for large x. */
const wave = (x: Dec): [Dec, Dec] => { const part = (from: number) => { let t = from ? one().div(x) : one(), s = t; for (let k = from + 1; k < 1e5; k += 2) { const n = t.times(k).times(k + 1).div(x).div(x).neg(); if (n.abs().gte(t.abs())) break; t = n; s = s.plus(t); if (t.abs().lt(tiny())) break } return s.div(x) }; return [part(0), part(1)] }
function sinint(x: Dec): Dec {
  if (x.isZero()) return x
  if (x.lt(0)) return sinint(x.neg()).neg()
  if (long(x)) { const [f, g] = wave(x); return cPi().div(2).minus(f.times(x.cos())).minus(g.times(x.sin())) }
  return series(() => new D(x), (t, k) => t.times(x).times(x).div(2 * k).div(2 * k + 1).neg(), grow(x), (t, k) => t.div(2 * k + 1))
}
function cosint(x: Dec): Dec {
  if (x.lte(0)) return fail('The cosine integral needs a number above 0')
  if (long(x)) { const [f, g] = wave(x); return f.times(x.sin()).minus(g.times(x.cos())) }
  return series(() => x.times(x).div(-2), (t, k) => t.times(x).times(x).div(2 * k + 1).div(2 * k + 2).neg(), grow(x), (t, k) => t.div(2 * k + 2)).plus(cEulerGamma()).plus(x.ln())
}
const fresnel = (x: Dec, sine: boolean): Dec => {
  if (x.isZero()) return x
  if (x.lt(0)) return fresnel(x.neg(), sine).neg()
  const u = cPi().times(x).times(x).div(2)
  if (long(u)) {
    let f = one(), g = one(), t = one(); const z = cPi().times(x).times(x)
    for (let m = 1; m < 1e5; m++) { const n = t.times(2 * m - 1).div(z); if (n.abs().gte(t.abs())) break; t = n; if (m % 2) { if (m === 1) g = t; else g = g.plus(t.times(m % 4 === 1 ? 1 : -1)) } else f = f.plus(t.times(m % 4 === 0 ? 1 : -1)); if (t.lt(tiny())) break }
    const k = one().div(cPi().times(x)); f = f.times(k); g = g.times(k)
    return sine ? new D(0.5).minus(f.times(u.cos())).minus(g.times(u.sin())) : new D(0.5).plus(f.times(u.sin())).minus(g.times(u.cos()))
  }
  return sine ? series(() => x.times(u), (t, k) => t.times(u).times(u).div(2 * k).div(2 * k + 1).neg(), grow(u), (t, k) => t.div(4 * k + 3)) : series(() => new D(x), (t, k) => t.times(u).times(u).div(2 * k - 1).div(2 * k).neg(), grow(u), (t, k) => t.div(4 * k + 1))
}
/** Complete elliptic integrals by the arithmetic-geometric mean. The argument is the modulus k. */
function elliptic(k: Dec, second: boolean): Dec {
  const m = k.times(k)
  if (m.gt(1) || !second && m.eq(1)) return fail(`This elliptic integral needs a modulus k ${second ? 'from -1 to 1' : 'between -1 and 1'}`)
  if (m.eq(1)) return one()
  let a = one(), b = one().minus(m).sqrt(), c2 = m, s = m.div(2), w = new D(0.5)
  for (let i = 0; i < 60 && c2.gt(tiny()); i++) { const n = a.plus(b).div(2), c = a.minus(b).div(2); b = a.times(b).sqrt(); a = n; c2 = c.times(c); w = w.times(2); s = s.plus(w.times(c2)) }
  const K = cPi().div(a.times(2))
  return second ? K.times(one().minus(s)) : K
}
/** Lambert W: the solution w of w e^w = x. */
function lambert(x: Dec, lower: boolean): Dec {
  const least = one().exp().pow(-1).neg(), d = x.minus(least)
  if (d.abs().lt(ten(-D.precision + 4))) return new D(-1)
  if (d.lt(0) || lower && x.gte(0)) return fail(lower ? 'The lower branch of W needs a number from -1/e to 0' : 'W needs a number of -1/e or more')
  if (x.isZero()) return x
  let w: Dec
  const q = d.times(2).times(one().exp()).sqrt()
  if (lower) { const l = x.neg().ln(); w = d.lt(0.1) ? q.neg().minus(1) : l.minus(l.neg().ln()) }
  else w = x.lt(0) ? q.minus(1).minus(q.times(q).div(3)) : x.lt(3) ? x.plus(1).ln().times(0.7) : x.ln().minus(x.ln().ln())
  for (let i = 0; i < 100; i++) {
    const e = w.exp(), f = w.times(e).minus(x), g = w.plus(1), step = f.div(e.times(g).minus(w.plus(2).times(f).div(g.times(2))))
    w = w.minus(step)
    if (step.abs().lt(w.abs().times(ten(-D.precision + 3)))) break
  }
  return w
}

// ------------------------------------------------------------- Bessel and Airy functions
const reach = 2000
/** J (sign -1) and I (sign 1) from the power series. */
function besselSeries(n: Dec, x: Dec, sign: number): Dec {
  if (x.isZero()) return new D(n.isZero() ? 1 : n.gt(0) ? 0 : NaN)
  if (n.isInteger() && n.lt(0)) return besselSeries(n.neg(), x, sign).times(sign < 0 && !n.mod(2).isZero() ? -1 : 1)
  if (x.lt(0)) { if (!n.isInteger()) return fail('A Bessel function of a negative number needs a whole order'); return besselSeries(n, x.neg(), sign).times(n.mod(2).isZero() ? 1 : -1) }
  const q = x.times(x).div(4).times(sign), guard = grow(x)
  return series(() => new D(x).div(2).pow(n).div(cgamma(new C(n.plus(1))).re), (t, k) => t.times(q).div(k).div(n.plus(k)), guard)
}
/** Y and K. A whole order is reached from an order that differs by less than the digits that count. */
function besselSecond(n0: Dec, x: Dec, sign: number): Dec {
  if (x.lte(0)) return fail(`${sign < 0 ? 'bessely' : 'besselk'} needs a number above 0`)
  if (n0.isInteger() && n0.abs().gt(1)) {
    // The step from one order to the next loses no digits upwards
    const m = n0.abs().toNumber(), r = withPrec(D.precision + 6, () => { let a = besselSecond(new D(0), x, sign), b = besselSecond(one(), x, sign); for (let k = 1; k < m; k++) [a, b] = [b, b.times(2 * k).div(x).plus(a.times(sign))]; return b }).plus(0)
    return sign < 0 && n0.lt(0) && m % 2 ? r.neg() : r
  }
  const p = D.precision
  return withPrec(2 * p + 12 + (sign > 0 ? 2 * grow(x) : 0), () => {
    const n = n0.isInteger() ? n0.plus(ten(-p - 4 - (sign > 0 ? grow(x) : 0))) : new D(n0), a = cPi().times(n), s = a.sin()
    return sign < 0 ? besselSeries(n, x, -1).times(a.cos()).minus(besselSeries(n.neg(), x, -1)).div(s) : besselSeries(n.neg(), x, 1).minus(besselSeries(n, x, 1)).times(cPi()).div(s.times(2))
  }).plus(0)
}
function airy(x: Dec, second: boolean): Dec {
  const guard = Math.ceil(Math.abs(x.toNumber()) ** 1.5 * 0.7) + 5, p = D.precision
  return withPrec(p + 2 * guard, () => {
    const third = one().div(3), q = x.pow(3), f = series(one, (t, k) => t.times(q).div(3 * k).div(3 * k - 1), guard), g = x.isZero() ? x : series(() => new D(x), (t, k) => t.times(q).div(3 * k).div(3 * k + 1), guard)
    const a = f.div(new D(3).pow(third.times(2)).times(cgamma(new C(third.times(2))).re)), b = g.div(new D(3).pow(third).times(cgamma(new C(third)).re))
    return second ? new D(3).sqrt().times(a.plus(b)) : a.minus(b)
  }).plus(0)
}

// ------------------------------------------------------------- entry
const fast: Record<string, (...x: number[]) => number> = {}
Object.assign(runtime, { sp: fast })
function enter(name: string, n: number, doc: string, eg: string, f: (...x: Dec[]) => Dec, quickly?: (...x: number[]) => number, tex?: string | ((...a: string[]) => string)) {
  fast[name] = quickly ?? quick[name] ?? ((...x) => { try { return withPrec(18, () => f(...x.map(v => new D(v)))).toNumber() } catch { return NaN } })
  define('Special', name, n, doc, eg, undefined, { num: (...z) => new C(f(...z.map(q => real(q, name)))), js: (...x) => `M.sp.${name}(${x})`, ...(tex && { tex }) })
}
const sized = (name: string, f: (n: Dec, x: Dec) => Dec) => (n: Dec, x: Dec) => { far(x, reach, name); if (n.abs().gt(500)) fail(`The order of ${name} can be at most 500`); return f(n, x) }
const J = sized('besselj', (n, x) => besselSeries(n, x, -1)), order = (l: string) => (n: string, x: string) => `${l}_{${n}}\\left(${x}\\right)`
enter('zeta', 1, 'Riemann zeta function', 'zeta(2)', x => { if (x.abs().gt(1e5)) return x.gt(0) ? one() : fail('This value is too large'); return zeta(x) }, undefined, '\\zeta')
enter('digamma', 1, 'Digamma function ψ, the slope of ln Γ', 'digamma(1/2)', digamma, undefined, '\\psi')
enter('besselj', 2, 'Bessel function of the first kind, written besselj(order, x)', 'besselj(0, 1)', J, undefined, order('J'))
enter('bessely', 2, 'Bessel function of the second kind', 'bessely(0, 1)', sized('bessely', (n, x) => besselSecond(n, x, -1)), undefined, order('Y'))
enter('besseli', 2, 'Modified Bessel function of the first kind', 'besseli(0, 1)', sized('besseli', (n, x) => besselSeries(n, x, 1)), undefined, order('I'))
enter('besselk', 2, 'Modified Bessel function of the second kind', 'besselk(0, 1)', sized('besselk', (n, x) => { far(x, 300, 'besselk'); return besselSecond(n, x, 1) }), undefined, order('K'))
enter('airyai', 1, 'Airy function Ai', 'airyai(1)', x => { far(x, 60, 'airyai'); return airy(x, false) }, undefined, '\\operatorname{Ai}')
enter('airybi', 1, 'Airy function Bi', 'airybi(1)', x => { far(x, 60, 'airybi'); return airy(x, true) }, undefined, '\\operatorname{Bi}')
/** Slopes of the Airy functions, from their neighbors of order 2/3. */
const airySlope = (x: Dec, second: boolean): Dec => {
  const guard = Math.ceil(Math.abs(x.toNumber()) ** 1.5 * 0.7) + 5
  return withPrec(D.precision + 2 * guard, () => {
    const third = one().div(3), q = x.pow(3), f = x.isZero() ? x : series(() => x.times(x).div(2), (t, k) => t.times(q).div(3 * k).div(3 * k + 2), guard), g = series(one, (t, k) => t.times(q).div(3 * k).div(3 * k - 2), guard)
    const a = f.div(new D(3).pow(third.times(2)).times(cgamma(new C(third.times(2))).re)), b = g.div(new D(3).pow(third).times(cgamma(new C(third)).re))
    return second ? new D(3).sqrt().times(a.plus(b)) : a.minus(b)
  }).plus(0)
}
enter('airyaid', 1, 'Slope of the Airy function Ai', 'airyaid(1)', x => { far(x, 60, 'airyaid'); return airySlope(x, false) }, undefined, "\\operatorname{Ai}'")
enter('airybid', 1, 'Slope of the Airy function Bi', 'airybid(1)', x => { far(x, 60, 'airybid'); return airySlope(x, true) }, undefined, "\\operatorname{Bi}'")
enter('lambertw', 1, 'Lambert W: solves w·e^w = x', 'lambertw(1)', x => lambert(x, false), undefined, 'W')
enter('lambertwm', 1, 'Lower branch of Lambert W, from -1/e to 0', 'lambertwm(-0.1)', x => lambert(x, true), undefined, 'W_{-1}')
enter('expint', 1, 'Exponential integral Ei', 'expint(1)', expint, undefined, '\\operatorname{Ei}')
enter('logint', 1, 'Logarithmic integral li, close to the number of primes up to x', 'logint(1000)', x => (x.isZero() ? x : x.lt(0) ? fail('The logarithmic integral needs a number of 0 or more') : expint(x.ln())), undefined, '\\operatorname{li}')
enter('sinint', 1, 'Sine integral Si', 'sinint(1)', sinint, undefined, '\\operatorname{Si}')
enter('cosint', 1, 'Cosine integral Ci', 'cosint(1)', cosint, undefined, '\\operatorname{Ci}')
enter('fresnels', 1, 'Fresnel integral S, with sin(πt²/2)', 'fresnels(1)', x => fresnel(x, true), undefined, 'S')
enter('fresnelc', 1, 'Fresnel integral C, with cos(πt²/2)', 'fresnelc(1)', x => fresnel(x, false), undefined, 'C')
enter('elliptick', 1, 'Complete elliptic integral K of the modulus k', 'elliptick(1/2)', k => elliptic(k, false), undefined, 'K')
enter('elliptice', 1, 'Complete elliptic integral E of the modulus k', 'elliptice(1/2)', k => elliptic(k, true), undefined, 'E')
enter('erfinv', 1, 'Inverse of the error function', 'erfinv(1/2)', y => { if (y.abs().gte(1)) return fail('erfinv needs a number between -1 and 1'); return y.isZero() ? y : FUNCTIONS.invnorm.num!(new C(y.plus(1).div(2))).re.div(new D(2).sqrt()) }, undefined, '\\operatorname{erf}^{-1}')

// ------------------------------------------------------------- exact values and slopes
const E = sym('e'), at0 = (name: string, v: Expr) => { rules[name] = x => (isNum(x) && x.v.isZero() ? v : undefined) }
rules.zeta = s => {
  if (!isNum(s) || !s.v.isInt()) return undefined
  const n = Number(s.v.n)
  if (n === 1) return fail('The zeta function has no value at 1')
  if (n === 0) return num(-1, 2)
  if (n < 0 && n > -400) return num(bernoulli(1 - n).div(Q.of(n - 1)))
  if (n > 0 && n % 2 === 0 && n <= 100) return mul_(num(bernoulli(n).abs().mul(Q.of(2).pow(n - 1)).div(new Q(BigInt(factorial(n))))), pow_(PI, n))
  return n === 3 ? sym('apery') : undefined
}
rules.digamma = x => {
  if (!isNum(x) || x.v.sign() <= 0 || x.v.n > 400n) return undefined
  const g = neg_(sym('eulergamma')), n = Number(x.v.floor())
  if (x.v.isInt()) return add_(g, num(harmonic(n - 1)))
  if (x.v.d === 2n) return add_(g, mul_(num(-2), fn_('ln', num(2))), num(Array.from({ length: n }, (_, k) => Q.of(2, 2 * k + 1)).reduce((a, b) => a.add(b), Q0)))
  return undefined
}
const harmonic = (n: number, k = 1) => { let r = Q0; for (let i = 1; i <= n; i++) r = r.add(new Q(1n, BigInt(i) ** BigInt(k))); return r }
at0('sinint', ZERO); at0('fresnels', ZERO); at0('fresnelc', ZERO); at0('erfinv', ZERO); at0('elliptick', mul_(HALF, PI)); at0('elliptice', mul_(HALF, PI))
rules.lambertw = x => (isNum(x) && x.v.isZero() ? ZERO : x.k === 'sym' && x.name === 'e' ? ONE : undefined)
rules.besselj = (n, x) => (isNum(x) && x.v.isZero() && isNum(n) && n.v.sign() >= 0 ? (n.v.isZero() ? ONE : ZERO) : undefined)
const J_ = (f: string, a: number, b: number) => (n: Expr, x: Expr) => mul_(HALF, add_(mul_(num(a), fn_(f, sub_(n, ONE), x)), mul_(num(b), fn_(f, add_(n, ONE), x))))
PARTIAL.besselj = [null, J_('besselj', 1, -1)]; PARTIAL.bessely = [null, J_('bessely', 1, -1)]; PARTIAL.besseli = [null, J_('besseli', 1, 1)]; PARTIAL.besselk = [null, J_('besselk', -1, -1)]
const slope = (w: string) => (x: Expr) => div_(fn_(w, x), mul_(x, add_(ONE, fn_(w, x))))
Object.assign(D1, {
  airyai: x => fn_('airyaid', x), airybi: x => fn_('airybid', x), airyaid: x => mul_(x, fn_('airyai', x)), airybid: x => mul_(x, fn_('airybi', x)),
  expint: x => div_(pow_(E, x), x), logint: x => pow_(fn_('ln', x), -1), sinint: x => div_(fn_('sin', x), x), cosint: x => div_(fn_('cos', x), x),
  fresnels: x => fn_('sin', mul_(HALF, PI, pow_(x, 2))), fresnelc: x => fn_('cos', mul_(HALF, PI, pow_(x, 2))), lambertw: slope('lambertw'), lambertwm: slope('lambertwm'),
  erfinv: x => mul_(HALF, pow_(PI, HALF), pow_(E, pow_(fn_('erfinv', x), 2))), gamma: x => mul_(fn_('gamma', x), fn_('digamma', x)), factorial: x => mul_(fn_('factorial', x), fn_('digamma', add_(x, ONE))),
  elliptick: k => sub_(div_(fn_('elliptice', k), mul_(k, sub_(ONE, pow_(k, 2)))), div_(fn_('elliptick', k), k)), elliptice: k => div_(sub_(fn_('elliptice', k), fn_('elliptick', k)), k),
} satisfies typeof D1)

// ------------------------------------------------------------- numbers and polynomials with a name
define('Integers', 'bernoulli', 1, 'Bernoulli number B(n), with B(1) = -1/2', 'bernoulli(10)', n => num(bernoulli(whole(n, 'n', 0, 400))))
define('Integers', 'harmonic', [1, 2], 'Harmonic number 1 + 1/2 + … + 1/n. A second number is the power of the denominators', 'harmonic(10)', (n, k = ONE) => num(harmonic(whole(n, 'n', 0, 5000), whole(k, 'The power', 1, 20))))
/** Three-term recurrences: p(n+1) = (a x + b) p(n) + c p(n-1). */
const family = (name: string, doc: string, eg: string, start: [Q, Q], next: (n: number) => [Q, Q, Q]) => define('Special', name, 2, doc, eg, (n0, x) => {
  const n = whole(n0, 'The degree', 0, 200); let p: Q[] = [Q1], q: Q[] = [...start]
  for (let k = 1; k < n; k++) { const [a, b, c] = next(k), r = Array.from({ length: k + 2 }, (_, i) => (q[i - 1] ?? Q0).mul(a).add((q[i] ?? Q0).mul(b)).add((p[i] ?? Q0).mul(c))); p = q; q = r }
  const c = n ? q : p
  if (isNum(x)) return num(c.reduceRight((s, v) => s.mul(x.v).add(v), Q0))
  if (!freeSyms(x).size) return c.reduceRight<Expr>((s, v) => add_(mul_(s, x), num(v)), ZERO)
  return fromPoly(c.map(v => num(v)), x)
})
family('legendre', 'Legendre polynomial Pₙ(x)', 'legendre(3, x)', [Q0, Q1], n => [Q.of(2 * n + 1, n + 1), Q0, Q.of(-n, n + 1)])
family('hermite', 'Hermite polynomial Hₙ(x), as used in physics', 'hermite(3, x)', [Q0, Q.of(2)], n => [Q.of(2), Q0, Q.of(-2 * n)])
family('laguerre', 'Laguerre polynomial Lₙ(x)', 'laguerre(3, x)', [Q1, Q.of(-1)], n => [Q.of(-1, n + 1), Q.of(2 * n + 1, n + 1), Q.of(-n, n + 1)])
family('chebyshevt', 'Chebyshev polynomial of the first kind Tₙ(x)', 'chebyshevt(4, x)', [Q0, Q1], () => [Q.of(2), Q0, Q.of(-1)])
family('chebyshevu', 'Chebyshev polynomial of the second kind Uₙ(x)', 'chebyshevu(4, x)', [Q0, Q.of(2)], () => [Q.of(2), Q0, Q.of(-1)])
