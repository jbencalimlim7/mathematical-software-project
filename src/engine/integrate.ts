import { MathError, trace } from './errors'
import { apartQ, polyExpr } from './apart'
import { diff } from './calculus'
import { cancel, expand, fromPoly, numDen, toPoly } from './algebra'
import { realValue } from './evalnum'
import { add_, div_, fn_, mul_, neg_, pow_, simplify, splitCoef, sub_ } from './simplify'
import { toLatex, toText } from './print'
import {
  children, contains, E, type Expr, freeSyms, HALF, has, intOf, isConst, isFn, isNum, isSym, isZero, key, mapChildren, nodeCount, num, type Of, ONE, PI, subst, sym, TWO, ZERO,
} from './ast'

export interface IntStep { title: string; latex: string }

/** Sign of a number, or of a product such as 4a^2. A plain letter counts as positive, and the answer says so. */
export function signOf(e: Expr): number {
  if (isConst(e)) { const v = realValue(e); if (!v) throw new MathError('This constant is not real'); return v.isZero() ? 0 : v.lt(0) ? -1 : 1 }
  const [c, r] = splitCoef(e), s = c.k === 'num' ? c.v.sign() : c.v.lt(0) ? -1 : 1
  for (const f of r.k === 'mul' ? r.a : [r]) {
    if (f.k === 'pow' && (intOf(f.e) ?? 1) % 2 === 0) continue
    if (isFn(f, 'abs') || (f.k === 'pow' && isConst(f.b))) continue
    trace.notes.add(`This assumes that ${toText(f)} is positive`)
  }
  return s
}
const root = (e: Expr) => { const r = pow_(e, HALF); return simplify(strip(r)) }
/** sqrt(a^2) is |a|. Letters are taken as positive here, so the bars go. */
const strip = (e: Expr): Expr => (isFn(e, 'abs') && !isConst(e) ? strip(e.a[0]) : mapChildren(e, strip))
const lnAbs = (u: Expr, x: string) => { const p = toPoly(u, x); if (p?.length === 3) { try { if (signOf(p[2]) > 0 && signOf(sub_(pow_(p[1], 2), mul_(num(4), p[2], p[0]))) < 0) return fn_('ln', u) } catch { /* keep the bars */ } } return fn_('ln', fn_('abs', u)) }

function linear(u: Expr, x: string): [Expr, Expr] | null {
  const p = toPoly(u, x)
  return p && p.length === 2 ? [p[1], p[0]] : null
}
const sq = (u: Expr) => pow_(u, 2)
/** Antiderivatives F(u) of the standard functions. */
const TABLE: Record<string, (u: Expr) => Expr> = {
  sin: u => neg_(fn_('cos', u)), cos: u => fn_('sin', u), tan: u => neg_(fn_('ln', fn_('abs', fn_('cos', u)))),
  sec: u => fn_('ln', fn_('abs', add_(fn_('sec', u), fn_('tan', u)))), csc: u => neg_(fn_('ln', fn_('abs', add_(fn_('csc', u), fn_('cot', u))))), cot: u => fn_('ln', fn_('abs', fn_('sin', u))),
  sinh: u => fn_('cosh', u), cosh: u => fn_('sinh', u), tanh: u => fn_('ln', fn_('cosh', u)), coth: u => fn_('ln', fn_('abs', fn_('sinh', u))),
  ln: u => sub_(mul_(u, fn_('ln', u)), u), asin: u => add_(mul_(u, fn_('asin', u)), pow_(sub_(ONE, sq(u)), HALF)),
  acos: u => sub_(mul_(u, fn_('acos', u)), pow_(sub_(ONE, sq(u)), HALF)),
  atan: u => sub_(mul_(u, fn_('atan', u)), mul_(HALF, fn_('ln', add_(ONE, sq(u))))), abs: u => mul_(HALF, u, fn_('abs', u)),
  asinh: u => sub_(mul_(u, fn_('asinh', u)), pow_(add_(sq(u), ONE), HALF)), atanh: u => add_(mul_(u, fn_('atanh', u)), mul_(HALF, fn_('ln', sub_(ONE, sq(u))))),
  acoth: u => add_(mul_(u, fn_('acoth', u)), mul_(HALF, fn_('ln', sub_(sq(u), ONE)))), asech: u => add_(mul_(u, fn_('asech', u)), fn_('asin', u)),
  acsch: u => add_(mul_(u, fn_('acsch', u)), fn_('asinh', fn_('abs', u))),
  acosh: u => sub_(mul_(u, fn_('acosh', u)), pow_(sub_(sq(u), ONE), HALF)),
  erf: u => add_(mul_(u, fn_('erf', u)), mul_(pow_(PI, num(-1, 2)), pow_(E, neg_(sq(u))))),
}
const TITLE: Record<string, string> = { sin: 'The integral of sine is minus cosine', cos: 'The integral of cosine is sine', ln: 'The integral of ln u is u ln u − u' }

class Search {
  calls = 0
  open = new Set<string>()
  constructor(readonly steps?: IntStep[]) {}
  say(title: string, latex: string) { this.steps?.push({ title, latex }) }
  int(e: Expr, x: string) { return `\\int ${e.k === 'add' ? `\\left(${toLatex(e)}\\right)` : toLatex(e)}\\,d${toLatex(sym(x))}` }

  go(e: Expr, x: string, depth = 0): Expr | null {
    e = simplify(e)
    const X = sym(x)
    if (!has(e, x)) { if (depth < 2) this.say('A constant', `${this.int(e, x)}=${toLatex(mul_(e, X))}`); return mul_(e, X) }
    if (depth > 14 || ++this.calls > 600) return null
    const id = key(x === 'x' ? e : subst(e, new Map([[x, sym('x')]])))
    if (this.open.has(id)) return null
    this.open.add(id)
    const mark = this.steps?.length ?? 0
    try {
      const r = this.find(e, x, depth)
      if (!r && this.steps) this.steps.length = mark
      return r
    } catch (err) { if (this.steps) this.steps.length = mark; if (err instanceof MathError) return null; throw err } finally { this.open.delete(id) }
  }
  /** Tries one method and forgets its steps when it leads nowhere. */
  attempt(f: () => Expr | null): Expr | null {
    const mark = this.steps?.length ?? 0
    let r: Expr | null = null
    try { r = f() } catch (err) { if (!(err instanceof MathError)) throw err }
    if (!r && this.steps) this.steps.length = mark
    return r
  }
  free(e: Expr, x: string, first = ['u', 'w', 't', 's', 'p', 'q']): string { const used = freeSyms(e); used.add(x); return first.find(v => !used.has(v)) ?? 'u_1' }

  find(e: Expr, x: string, depth: number): Expr | null {
    const X = sym(x), next = (f: Expr) => this.go(f, x, depth + 1), done = (title: string, F: Expr) => { this.say(title, `${this.int(e, x)}=${toLatex(F)}`); return F }
    if (e.k === 'add') {
      this.say('Integrate each term', `${this.int(e, x)}=${e.a.map((t, i) => { const s = this.int(t, x); return i ? `+${s}` : s }).join('')}`)
      const p = e.a.map(next)
      return p.every(Boolean) ? add_(...(p as Expr[])) : this.whole(e, x, depth)
    }
    if (e.k === 'sym') return done('Power rule', mul_(HALF, pow_(X, 2)))
    if (e.k === 'mul') {
      const c = e.a.filter(f => !has(f, x)), v = e.a.filter(f => has(f, x))
      if (c.length) { const r = next(mul_(...v)); return r && (r.k === 'add' ? add_(...r.a.map(t => mul_(...c, t))) : mul_(...c, r)) }
    }
    if (e.k === 'pow') {
      const lin = linear(e.b, x)
      if (lin && !has(e.e, x)) return isNum(e.e) && e.e.v.toNumber() === -1 ? done('The integral of 1/u is ln |u|', div_(fn_('ln', fn_('abs', e.b)), lin[0])) : done('Power rule', div_(pow_(e.b, add_(e.e, ONE)), mul_(lin[0], add_(e.e, ONE))))
      const le = !has(e.b, x) && linear(e.e, x)
      if (le) return done('Exponential rule', div_(e, mul_(le[0], fn_('ln', e.b))))
    }
    if (isFn(e, 'root') && linear(e.a[0], x) && isNum(e.a[1])) return done('Power rule', div_(mul_(e.a[0], e), mul_(linear(e.a[0], x)![0], add_(ONE, pow_(e.a[1], -1)))))
    if (e.k === 'fn' && e.a.length === 1 && TABLE[e.name]) {
      const l = linear(e.a[0], x)
      if (l) return done(TITLE[e.name] ?? 'Standard integral', div_(TABLE[e.name](e.a[0]), l[0]))
    }
    return this.gauss(e, x) ?? this.expTrig(e, x) ?? this.attempt(() => this.rational(e, x, depth)) ?? this.attempt(() => this.trig(e, x, depth)) ?? this.attempt(() => this.substitution(e, x, depth))
      ?? this.attempt(() => this.parts(e, x, depth)) ?? this.attempt(() => this.rootLinear(e, x, depth)) ?? this.attempt(() => this.rootQuadratic(e, x, depth)) ?? this.attempt(() => this.expanded(e, x, depth)) ?? this.attempt(() => this.halfAngle(e, x, depth))
  }
  /** Methods for a sum that cannot be integrated term by term. */
  whole(e: Expr, x: string, depth: number): Expr | null { return this.attempt(() => this.substitution(e, x, depth)) ?? this.attempt(() => this.rootQuadratic(e, x, depth)) }
  expanded(e: Expr, x: string, depth: number): Expr | null { const y = expand(e); return y.k === 'add' ? (this.say('Multiply out', `${this.int(e, x)}=${this.int(y, x)}`), this.go(y, x, depth + 1)) : null }

  /** Polynomial times e^(quadratic), with the error function for the part that has no elementary form. */
  gauss(e: Expr, x: string): Expr | null {
    const g = (e.k === 'mul' ? e.a : [e]).find(f => f.k === 'pow' && !has(f.b, x) && has(f.e, x)) as Of<'pow'> | undefined
    if (!g) return null
    const u = simplify(mul_(g.e, fn_('ln', g.b))), q = toPoly(u, x), p = toPoly(div_(e, g), x)
    if (q?.length !== 3 || !p) return null
    const [c, b, a] = q, dq = [b, mul_(TWO, a)]
    // P e^q = (S e^q)' - S' e^q + r e^q, with P = S q' + r
    let left = [...p], F: Expr = ZERO, r: Expr = ZERO
    for (let guard = 0; guard < 60 && left.length; guard++) {
      const S: Expr[] = [], work = [...left]
      for (let i = work.length - 1; i >= 1; i--) { S[i - 1] = div_(work[i], dq[1]); work[i - 1] = sub_(work[i - 1], mul_(S[i - 1], dq[0])) }
      r = add_(r, work[0])
      if (!S.length) break
      F = add_(F, fromPoly(S, sym(x)))
      left = S.slice(1).map((s, i) => mul_(num(-(i + 1)), s))
    }
    const head = mul_(F, g)
    r = expand(r)
    if (isZero(r)) { this.say('Polynomial times an exponential', `${this.int(e, x)}=${toLatex(head)}`); return head }
    if (signOf(a) >= 0) return null
    const s = root(neg_(a)), h = div_(b, mul_(TWO, a))
    const tail = mul_(r, HALF, pow_(PI, HALF), pow_(s, -1), pow_(E, sub_(c, mul_(a, sq(h)))), fn_('erf', mul_(s, add_(sym(x), h)))), out = add_(head, tail)
    trace.notes.add('This integral has no elementary form. erf is the error function.')
    this.say('Complete the square, and use the error function', `${this.int(e, x)}=${toLatex(out)}`)
    return out
  }
  /** e^(ax) times sin(bx) or cos(bx). */
  expTrig(e: Expr, x: string): Expr | null {
    if (e.k !== 'mul' || e.a.length !== 2) return null
    const ex = e.a.find(f => f.k === 'pow' && !has(f.b, x) && linear(f.e, x)) as Of<'pow'> | undefined, tr = e.a.find(f => (isFn(f, 'sin') || isFn(f, 'cos')) && linear(f.a[0], x)) as Of<'fn'> | undefined
    if (!ex || !tr) return null
    const a = mul_(linear(ex.e, x)![0], fn_('ln', ex.b)), u = tr.a[0], b = linear(u, x)![0], s = fn_('sin', u), c = fn_('cos', u)
    const F = div_(mul_(ex, tr.name === 'sin' ? sub_(mul_(a, s), mul_(b, c)) : add_(mul_(a, c), mul_(b, s))), add_(sq(a), sq(b)))
    this.say('Integrate by parts twice, then solve for the integral', `${this.int(e, x)}=${toLatex(F)}`)
    return F
  }

  // ------------------------------------------------------------- quotients of polynomials
  rational(e: Expr, x: string, depth: number): Expr | null {
    const [n, d] = numDen(e)
    if (!has(d, x) || !toPoly(n, x)) return null
    const dp = toPoly(d, x)
    if (!dp) return null
    const X = sym(x), a = apartQ(e, x)
    if (!a) {
      // Letters among the coefficients: one quadratic or linear factor
      const np = toPoly(n, x)!
      if (dp.length > 3) return null
      const q: Expr[] = [], r = [...np]
      for (let i = r.length - dp.length; i >= 0; i--) { q[i] = div_(r[i + dp.length - 1], dp[dp.length - 1]); dp.forEach((c, j) => { r[i + j] = simplify(expand(sub_(r[i + j], mul_(q[i], c)))) }) }
      const head = q.length ? this.go(fromPoly(q, X), x, depth + 1) : ZERO
      const F = head && add_(head, dp.length === 2 ? mul_(r[0], div_(lnAbs(d, x), dp[1])) : this.over(r[1] ?? ZERO, r[0] ?? ZERO, dp, 1, x))
      if (F) this.say('A quotient with a quadratic denominator', `${this.int(e, x)}=${toLatex(F)}`)
      return F
    }
    const terms: Expr[] = [], whole = polyExpr(a.whole, x)
    if (a.parts.length + (isZero(whole) ? 0 : 1) > 1) this.say('Split into partial fractions', `${toLatex(e)}=${[...(isZero(whole) ? [] : [toLatex(whole)]), ...a.parts.map(p => toLatex(mul_(polyExpr(p.top, x), pow_(polyExpr(p.f, x), -p.k))))].join('+').replace(/\+-/g, '-')}`)
    if (!isZero(whole)) terms.push(this.go(whole, x, depth + 1)!)
    for (const p of a.parts) {
      const f = p.f.map(c => num(c)), top = p.top.map(c => num(c)), it = mul_(polyExpr(p.top, x), pow_(polyExpr(p.f, x), -p.k))
      const F = f.length === 2 ? (p.k === 1 ? mul_(top[0], div_(lnAbs(fromPoly(f, X), x), f[1])) : div_(mul_(top[0], pow_(fromPoly(f, X), 1 - p.k)), mul_(f[1], num(1 - p.k))))
        : f.length === 3 ? this.over(top[1] ?? ZERO, top[0], f, p.k, x) : f.length === 5 && p.k === 1 && isZero(f[1]) && isZero(f[3]) ? this.quartic(top, f, x) : null
      if (!F) return null
      this.say(f.length === 2 ? (p.k === 1 ? 'The integral of 1/u is ln |u|' : 'Power rule') : 'A quadratic denominator gives a logarithm and an arctangent', `${this.int(it, x)}=${toLatex(F)}`)
      terms.push(F)
    }
    return add_(...terms)
  }
  /** (Bx + C) / (a x^2 + b x + c)^k */
  over(B: Expr, C: Expr, [c, b, a]: Expr[], k: number, x: string): Expr {
    const X = sym(x), q = fromPoly([c, b, a], X), lead = div_(B, mul_(TWO, a)), rest = simplify(sub_(C, mul_(lead, b))), D = simplify(expand(sub_(mul_(num(4), a, c), sq(b)))), u = add_(mul_(TWO, a, X), b)
    const log = isZero(lead) ? ZERO : k === 1 ? mul_(lead, lnAbs(q, x)) : mul_(lead, div_(pow_(q, 1 - k), num(1 - k)))
    if (isZero(rest)) return log
    const J = (m: number): Expr => {
      if (m > 1) return add_(mul_(cancelC(mul_(u, pow_(mul_(num(m - 1), D), -1))), pow_(q, 1 - m)), mul_(num(2 * (2 * m - 3)), a, pow_(mul_(num(m - 1), D), -1), J(m - 1)))
      const s = signOf(D)
      if (s === 0) return mul_(num(-2), pow_(u, -1))
      if (s > 0) { const r = root(D); return mul_(TWO, pow_(r, -1), fn_('atan', cancelC(div_(u, r)))) }
      const r = root(neg_(D))
      return mul_(pow_(r, -1), fn_('ln', fn_('abs', div_(cancelC(sub_(u, r)), cancelC(add_(u, r))))))
    }
    return add_(log, mul_(rest, J(k)))
  }
  /** Over x^4 + p x^2 + q without real roots: two real quadratic factors. */
  quartic(top: Expr[], f: Expr[], x: string): Expr | null {
    const lead = f[4], p = div_(f[2], lead), q2 = div_(f[0], lead), n = [0, 1, 2, 3].map(i => (top[i] ? div_(top[i], lead) : ZERO))
    if (signOf(q2) <= 0 || signOf(sub_(sq(p), mul_(num(4), q2))) >= 0) return null
    const q = root(q2), s = root(sub_(mul_(TWO, q), p)), sum = div_(n[0], q), dif = div_(sub_(n[1], mul_(q, n[3])), s), ca = div_(sub_(n[2], sum), s)
    const [A, C, B, D] = [mul_(HALF, sub_(n[3], ca)), mul_(HALF, add_(n[3], ca)), mul_(HALF, sub_(sum, dif)), mul_(HALF, add_(sum, dif))].map(v => simplify(expand(v)))
    return add_(this.over(A, B, [q, s, ONE], 1, x), this.over(C, D, [q, neg_(s), ONE], 1, x))
  }

  // ------------------------------------------------------------- powers of sine and cosine
  trig(e: Expr, x: string, depth: number): Expr | null {
    const fs = e.k === 'mul' ? e.a : [e]
    let m = 0, n = 0, u: Expr | null = null
    const both = fs.length === 2 && fs.every(f => (isFn(f, 'sin') || isFn(f, 'cos')) && linear(f.a[0], x)) ? (fs as Of<'fn'>[]) : null
    if (both && key(both[0].a[0]) !== key(both[1].a[0])) {
      const [f, g] = both[0].name === 'sin' ? both : [both[1], both[0]], [a, b] = [f.a[0], g.a[0]], S = add_(a, b), D = sub_(a, b)
      const y = f.name === 'sin' && g.name === 'sin' ? mul_(HALF, sub_(fn_('cos', D), fn_('cos', S))) : f.name === 'sin' ? mul_(HALF, add_(fn_('sin', S), fn_('sin', D))) : mul_(HALF, add_(fn_('cos', D), fn_('cos', S)))
      this.say('Turn the product into a sum', `${toLatex(e)}=${toLatex(y)}`)
      return this.go(expand(y), x, depth + 1)
    }
    const hyper = fs.every(f => { const b = f.k === 'pow' ? f.b : f; return isFn(b, 'sinh') || isFn(b, 'cosh') })
    if (hyper) {
      if (fs.length === 2 && fs.some(f => f.k === 'fn')) return null
      const y = expand(replaceFn(e, (name, v) => (name === 'sinh' ? mul_(HALF, sub_(pow_(E, v), pow_(E, neg_(v)))) : name === 'cosh' ? mul_(HALF, add_(pow_(E, v), pow_(E, neg_(v)))) : null)))
      if (y.k !== 'add') return null
      this.say('Write with exponentials', `${toLatex(e)}=${toLatex(y)}`)
      return this.go(y, x, depth + 1)
    }
    const POW: Record<string, [number, number]> = { sin: [1, 0], cos: [0, 1], tan: [1, -1], cot: [-1, 1], sec: [0, -1], csc: [-1, 0] }
    for (const f of fs) {
      const [b, k] = f.k === 'pow' ? [f.b, intOf(f.e)] : [f, 1]
      if (b.k !== 'fn' || !POW[b.name] || k === null || (u && key(u) !== key(b.a[0]))) return null
      u = b.a[0]; m += k * POW[b.name][0]; n += k * POW[b.name][1]
    }
    const lin = u && linear(u, x)
    if (!u || !lin || Math.abs(m) + Math.abs(n) > 40) return null
    const U = u, s = fn_('sin', U), c = fn_('cos', U), a = lin[0], say = (t: string, y: Expr) => this.say(t, `${this.int(e, x)}=${toLatex(y)}`)
    const poly = (p: Expr, v: string, by: Expr): Expr => { const F = new Search().go(expand(p), v)!; return simplify(subst(F, new Map([[v, by]]))) }
    const t = sym('t_')
    if (m > 0 && m % 2 === 1 && !(n > 0 && n % 2 === 1 && n < m)) { const F = div_(neg_(poly(mul_(pow_(t, n), pow_(sub_(ONE, sq(t)), (m - 1) / 2)), 't_', c)), a); say('Keep one sine, and write the rest with cosine: sin² = 1 − cos²', F); return F }
    if (n > 0 && n % 2 === 1) { const F = div_(poly(mul_(pow_(t, m), pow_(sub_(ONE, sq(t)), (n - 1) / 2)), 't_', s), a); say('Keep one cosine, and write the rest with sine: cos² = 1 − sin²', F); return F }
    if (m >= 0 && n >= 0) {
      const w = mul_(TWO, U), y = expand(mul_(pow_(mul_(HALF, sub_(ONE, fn_('cos', w))), m / 2), pow_(mul_(HALF, add_(ONE, fn_('cos', w))), n / 2)))
      this.say('Lower the powers with the double angle', `${toLatex(e)}=${toLatex(y)}`)
      return this.go(y, x, depth + 1)
    }
    if ((m + n) % 2 === 0 && m + n <= -2) { const F = div_(poly(mul_(pow_(t, m), pow_(add_(ONE, sq(t)), -(m + n) / 2 - 1)), 't_', fn_('tan', U)), a); say('Write with tangent and its derivative sec²', F); return F }
    // sec^k and csc^k step down by two
    const down = (k: number, co: boolean): Expr => {
      const A = fn_(co ? 'csc' : 'sec', U), B = fn_(co ? 'cot' : 'tan', U)
      if (k === 1) return TABLE[co ? 'csc' : 'sec'](U)
      if (k === 2) return co ? neg_(B) : B
      return add_(mul_(num(co ? -1 : 1, k - 1), pow_(A, k - 2), B), mul_(num(k - 2, k - 1), down(k - 2, co)))
    }
    const mono = (i: number, j: number): Expr => {
      if (i === 0 && j < 0) return down(-j, false)
      if (j === 0 && i < 0) return down(-i, true)
      if (i >= 0 && j >= 0) return mul_(a, new Search().go(mul_(pow_(s, i), pow_(c, j)), x)!)
      if (i > 0 && i % 2 === 0) return sub_(mono(i - 2, j), mono(i - 2, j + 2))
      if (j > 0 && j % 2 === 0) return sub_(mono(i, j - 2), mono(i + 2, j - 2))
      if (i > 0) return mul_(a, new Search().go(mul_(pow_(s, i), pow_(c, j)), x)!)
      return add_(mono(i + 2, j), mono(i, j + 2))
    }
    const F = div_(mono(m, n), a)
    say('Use sin² + cos² = 1 and the reduction formula', F)
    return F
  }
  /** t = tan(u/2) turns sines and cosines into a quotient of polynomials. */
  halfAngle(e: Expr, x: string, depth: number): Expr | null {
    let u: Expr | null = null, ok = true
    contains(e, y => { if (y.k === 'fn') { if (['sin', 'cos', 'tan', 'sec', 'csc', 'cot'].includes(y.name) && linear(y.a[0], x)) { const l = linear(y.a[0], x)!; if (!u || nodeCount(l[0]) < nodeCount(linear(u, x)![0])) u = y.a[0] } else if (has(y, x)) ok = false } return false })
    if (!u || !ok) return null
    const U: Expr = u, lin = linear(U, x)!, v = this.free(e, x, ['t', 's', 'w', 'p']), t = sym(v), d = pow_(add_(ONE, sq(t)), -1), s = mul_(TWO, t, d), c = mul_(sub_(ONE, sq(t)), d)
    const y = simplify(replaceFn(multiple(e, U), (name, w) => (key(w) !== key(U) ? null : name === 'sin' ? s : name === 'cos' ? c : name === 'tan' ? div_(s, c) : name === 'sec' ? pow_(c, -1) : name === 'csc' ? pow_(s, -1) : name === 'cot' ? div_(c, s) : null)))
    if (has(y, x)) return null
    const g = cancel(mul_(y, TWO, d, pow_(lin[0], -1))), half = simplify(mul_(HALF, U))
    if (!apartQ(g, v)) return null
    this.say(`Substitute ${v} = tan(${toText(half)})`, `${this.int(e, x)}=${this.int(g, v)}`)
    const F = this.go(g, v, depth + 1)
    return F && simplify(subst(F, new Map([[v, fn_('tan', half)]])))
  }

  // ------------------------------------------------------------- substitution
  substitution(e: Expr, x: string, depth: number): Expr | null {
    const cand = new Map<string, Expr>()
    const scan = (y: Expr) => { if (!has(y, x)) return; if (y.k !== 'sym' && y !== e && y.k !== 'mul') cand.set(key(y), y); children(y).forEach(scan) }
    scan(e)
    if (e.k === 'fn' || e.k === 'pow') cand.set(key(e), e)
    for (const y of [...cand.values()]) if (y.k === 'pow' && !has(y.e, x) && intOf(y.e) === null && has(y.b, x)) cand.set(key(y.b), y.b)
    // x^3 e^(x^2) needs u = x^2, and e^(2x)/(1+e^x) needs u = e^x
    contains(e, y => { if (y.k === 'pow' && has(y.e, x)) { const [, r] = splitCoef(y.e); if (key(r) !== key(y.e)) cand.set(key(pow_(y.b, r)), pow_(y.b, r)) } return false })
    const dvar = this.free(e, x)
    for (const u of [...cand.values()].sort((a, b) => nodeCount(b) - nodeCount(a)).slice(0, 14)) {
      if (linear(u, x) || (u.k === 'pow' && isSym(u.b, x) && intOf(u.e) !== null && !nested(e, u, x))) continue
      let du: Expr, y: Expr
      try { du = simplify(diff(u, x)); if (isZero(du)) continue; y = swap(simplify(div_(e, du)), u, dvar); if (has(y, x)) y = swap(cancel(div_(e, du)), u, dvar) } catch (err) { if (err instanceof MathError) continue; throw err }
      // The rest of x can be written with u when u = ln x
      if (has(y, x) && isFn(u, 'ln') && isSym(u.a[0], x)) y = simplify(subst(y, new Map([[x, pow_(E, sym(dvar))]])))
      if (has(y, x) || nodeCount(y) > 2 * nodeCount(e) + 8) continue
      const r = this.attempt(() => {
        this.say(`Substitute ${dvar} = ${toText(u)}, so d${dvar} = ${toText(du)} d${x}`, `${this.int(e, x)}=${this.int(y, dvar)}`)
        const F = this.go(y, dvar, depth + 1)
        if (!F) return null
        const G = simplify(subst(F, new Map([[dvar, u]])))
        this.say(`Put ${toText(u)} back in place of ${dvar}`, toLatex(G))
        return G
      })
      if (r) return r
    }
    return null
  }
  /** One root of a linear expression becomes the new variable. */
  rootLinear(e: Expr, x: string, depth: number): Expr | null {
    let b: Expr | null = null, q = 1n, ok = true
    contains(e, y => { if (y.k === 'pow' && isNum(y.e) && !y.e.v.isInt() && has(y.b, x)) { if (!linear(y.b, x) || (b && key(b) !== key(y.b))) ok = false; else { b = y.b; q = (q * y.e.v.d) / big(q, y.e.v.d) } } return false })
    if (!b || !ok || q > 6n) return null
    const B: Expr = b, [a, c] = linear(B, x)!, v = this.free(e, x), t = sym(v), back = div_(sub_(pow_(t, Number(q)), c), a), k = num(q)
    const go = (y: Expr): Expr => (y.k === 'pow' && isNum(y.e) && !y.e.v.isInt() && key(y.b) === key(B) ? pow_(t, mul_(y.e, k)) : isSym(y, x) ? back : mapChildren(y, go))
    const y = cancelSafe(mul_(simplify(go(e)), k, pow_(t, Number(q) - 1), pow_(a, -1)))
    if (has(y, x)) return null
    const by = pow_(B, div_(ONE, k))
    this.say(`Substitute ${v} = ${toText(by)}, so ${x} = ${toText(back)}`, `${this.int(e, x)}=${this.int(y, v)}`)
    const F = this.go(y, v, depth + 1)
    if (!F) return null
    const G = simplify(subst(F, new Map([[v, by]])))
    this.say(`Put ${toText(by)} back in place of ${v}`, toLatex(G))
    return G
  }
  /** Trigonometric substitution for one square root of a quadratic. */
  rootQuadratic(e: Expr, x: string, depth: number): Expr | null {
    let b: Expr | null = null, ok = true
    contains(e, y => { if (y.k === 'pow' && isNum(y.e) && !y.e.v.isInt() && has(y.b, x)) { if (y.e.v.d !== 2n || toPoly(y.b, x)?.length !== 3 || (b && key(b) !== key(y.b))) ok = false; else b = y.b } else if (y.k === 'fn' && has(y, x)) ok = false; return false })
    if (!b || !ok || depth > 8) return null
    const B: Expr = b, [c0, c1, a] = toPoly(B, x)!, h = div_(c1, mul_(TWO, a)), k = simplify(expand(sub_(c0, mul_(a, sq(h))))), sa = signOf(a), sk = signOf(k)
    if (!sk || (sa < 0 && sk < 0)) return null
    const s = root(div_(mul_(num(sk), k), mul_(num(sa), a))), r = root(mul_(num(sk), k)), v = 'theta', T = sym(v), X = add_(sym(x), h), R = pow_(B, HALF), S = fn_('sin', T), C = fn_('cos', T)
    // x + h = s·f(theta), and the root is r·g(theta)
    const kind = sa < 0 ? 'sin' : sk > 0 ? 'tan' : 'sec', f = kind === 'sin' ? S : kind === 'tan' ? div_(S, C) : pow_(C, -1), g = kind === 'sin' ? C : kind === 'tan' ? pow_(C, -1) : div_(S, C)
    const dx = kind === 'sin' ? C : kind === 'tan' ? pow_(C, -2) : mul_(S, pow_(C, -2))
    const go = (y: Expr): Expr => (y.k === 'pow' && isNum(y.e) && !y.e.v.isInt() && key(y.b) === key(B) ? pow_(mul_(r, g), mul_(TWO, y.e)) : isSym(y, x) ? sub_(mul_(s, f), h) : mapChildren(y, go))
    const y0 = mul_(simplify(go(e)), s, dx)
    if (has(y0, x)) return null
    const y = tidyTrig(y0, T)
    this.say(`Substitute ${toText(X)} = ${toText(mul_(s, fn_(kind, T)))}`, `${this.int(e, x)}=${this.int(y, v)}`)
    const F = this.go(y, v, depth + 1)
    if (!F) return null
    const ft = div_(X, s), gt = div_(R, r), sn = kind === 'sin' ? ft : kind === 'tan' ? div_(ft, gt) : div_(gt, ft), cs = kind === 'sin' ? gt : pow_(kind === 'tan' ? gt : ft, -1), tn = kind === 'sin' ? div_(ft, gt) : kind === 'tan' ? ft : gt
    const angle = kind === 'sin' ? fn_('asin', ft) : fn_('atan', tn)
    const swapped = replaceFn(multiple(F, T), (name, w) => (key(w) !== key(T) ? null : name === 'sin' ? sn : name === 'cos' ? cs : name === 'tan' ? tn : name === 'sec' ? pow_(cs, -1) : name === 'csc' ? pow_(sn, -1) : name === 'cot' ? pow_(tn, -1) : null))
    const G = dropLnConstants(simplify(subst(swapped, new Map([[v, angle]]))), x)
    this.say(`Go back to ${x}`, toLatex(G))
    return G
  }

  // ------------------------------------------------------------- by parts
  parts(e: Expr, x: string, depth: number): Expr | null {
    const fs = e.k === 'mul' ? [...e.a] : [e], base = (f: Expr) => (f.k === 'pow' && (intOf(f.e) ?? 0) > 0 ? f.b : f), isLog = (f: Expr) => { const b = base(f); return b.k === 'fn' && ['ln', 'log', 'asin', 'acos', 'atan', 'asinh', 'acosh', 'atanh', 'acoth', 'asech', 'acsch', 'erf'].includes(b.name) && has(b, x) }
    const use = (u: Expr, dv: Expr): Expr | null => this.attempt(() => {
      const V = this.quiet(dv, x, depth + 1)
      if (!V || contains(V, y => isFn(y, 'erf'))) return null
      const du = simplify(diff(u, x)), w = cancelSafe(mul_(V, du))
      this.say(`Integrate by parts with u = ${toText(u)} and dv = ${toText(dv)} d${x}`, `${this.int(e, x)}=${toLatex(mul_(u, V))}-${this.int(w, x)}`)
      const W = this.go(w, x, depth + 1)
      return W && sub_(mul_(u, V), W)
    })
    const lg = fs.find(isLog)
    if (lg) return use(lg, fs.length > 1 ? mul_(...fs.filter(f => f !== lg)) : ONE)
    const poly = fs.filter(f => toPoly(f, x)), rest = fs.filter(f => !toPoly(f, x))
    if (poly.length && rest.length && !rest.some(f => f.k === 'pow' && isNum(f.e))) return use(mul_(...poly), mul_(...rest))
    if (poly.length && rest.length === 1 && rest[0].k === 'pow' && rest[0].b.k === 'fn') return use(mul_(...poly), rest[0])
    return null
  }
  /** Integrates a part without showing its steps. */
  quiet(e: Expr, x: string, depth: number): Expr | null { const s = new Search(); s.open = new Set(this.open); s.calls = this.calls; const r = s.go(e, x, depth); this.calls = s.calls; return r }
}
const big = (a: bigint, b: bigint): bigint => (b ? big(b, a % b) : a)
const cancelC = (e: Expr) => { const y = simplify(expand(e)); return nodeCount(y) <= nodeCount(e) ? y : e }
const cancelSafe = (e: Expr): Expr => { try { const y = cancel(e); return nodeCount(y) <= nodeCount(e) + 4 ? y : simplify(e) } catch { return simplify(e) } }
const replaceFn = (e: Expr, f: (name: string, u: Expr) => Expr | null): Expr => { const go = (y: Expr): Expr => (y.k === 'fn' && y.a.length === 1 ? f(y.name, y.a[0]) ?? mapChildren(y, go) : mapChildren(y, go)); return simplify(go(e)) }
/** Is u used inside another function or power, and not only as a factor? */
const nested = (e: Expr, u: Expr, x: string) => contains(e, y => (y.k === 'fn' && has(y, x) && contains(y.a[0], z => key(z) === key(u))) || (y.k === 'pow' && (contains(y.e, z => key(z) === key(u)) || (y.b.k === 'add' && contains(y.b, z => key(z) === key(u))))))
/** Writes e with the letter v in place of u, also in powers of u. */
function swap(e: Expr, u: Expr, v: string): Expr {
  const k = key(u), t = sym(v), U = u.k === 'pow' ? u : null
  const go = (y: Expr): Expr => {
    if (key(y) === k) return t
    if (y.k === 'pow' && U) {
      if (key(y.b) === key(U.b)) { const r = simplify(div_(y.e, U.e)); if (isNum(r) && (r.v.isInt() || isConst(U.b))) return pow_(t, r) }
    }
    if (y.k === 'pow' && u.k === 'add' && key(y.b) === k) return pow_(t, y.e)
    return mapChildren(y, go)
  }
  return simplify(go(e))
}
/** sin(k·t) and cos(k·t) with sin t and cos t, for whole k. */
function multiple(e: Expr, T: Expr): Expr {
  const S = fn_('sin', T), C = fn_('cos', T)
  const go = (y: Expr): Expr => {
    if (y.k === 'fn' && (y.name === 'sin' || y.name === 'cos') && key(y.a[0]) !== key(T)) {
      const k = (() => { try { return intOf(simplify(div_(y.a[0], T))) } catch { return null } })()
      if (k && k > 1 && k <= 12) {
        let s: Expr = S, c: Expr = C
        for (let i = 1; i < k; i++) [s, c] = [expand(add_(mul_(s, C), mul_(c, S))), expand(sub_(mul_(c, C), mul_(s, S)))]
        return y.name === 'sin' ? s : c
      }
    }
    return mapChildren(y, go)
  }
  return simplify(go(e))
}
/** Reads a quotient of sines and cosines as one product of powers where that is possible. */
function tidyTrig(e: Expr, T: Expr): Expr {
  const a = simplify(replaceFn(e, (n, u) => (key(u) !== key(T) ? null : n === 'sin' ? sym('s_') : n === 'cos' ? sym('c_') : null)))
  const [n, d] = numDen(a)
  let y = expand(n)
  if (contains(d, z => z.k === 'add')) y = mul_(y, pow_(expand(d), -1)); else y = expand(mul_(y, pow_(d, -1)))
  return simplify(subst(y, new Map([['s_', fn_('sin', T)], ['c_', fn_('cos', T)]])))
}
/** ln|(x + sqrt(..))/2| differs from ln|x + sqrt(..)| by a constant only. */
function dropLnConstants(e: Expr, x: string): Expr {
  const go = (t: Expr): Expr => {
    if (t.k === 'add') return add_(...t.a.map(go))
    const fs = t.k === 'mul' ? t.a : [t], i = fs.findIndex(f => isFn(f, 'ln')), others = fs.filter((_, j) => j !== i)
    if (i < 0 || others.some(f => has(f, x))) return t
    const ln = fs[i] as Of<'fn'>, bars = isFn(ln.a[0], 'abs'), u = bars ? (ln.a[0] as Of<'fn'>).a[0] : ln.a[0]
    const [n, d] = numDen(u)
    if (has(d, x)) return t
    let y = simplify(expand(n))
    if (y.k === 'add') { const c = y.a.map(z => mul_(...(z.k === 'mul' ? z.a.filter(f => !has(f, x)) : has(z, x) ? [] : [z]), ONE)); if (c.every(z => key(z) === key(c[0])) && !isZero(c[0])) y = simplify(add_(...y.a.map(z => div_(z, c[0])))) }
    return mul_(...others, fn_('ln', bars ? fn_('abs', y) : y))
  }
  return go(e)
}

/** Is e positive for every real value of its letters? */
function positive(e: Expr): boolean {
  if (isConst(e)) { try { return signOf(e) > 0 } catch { return false } }
  if (e.k === 'pow') return (isConst(e.b) && positive(e.b)) || (positive(e.b) && isConst(e.e))
  if (e.k === 'mul') return e.a.every(positive)
  if (e.k === 'add') return e.a.some(positive) && e.a.every(t => positive(t) || (t.k === 'pow' && isNum(t.e) && t.e.v.n > 0n && (t.e.v.d % 2n === 0n || t.e.v.n % 2n === 0n)))
  return isFn(e, 'cosh')
}
const clearBars = (e: Expr): Expr => (isFn(e, 'ln') && isFn(e.a[0], 'abs') && positive(e.a[0].a[0]) ? fn_('ln', e.a[0].a[0]) : mapChildren(e, clearBars))

/**
 * Antiderivative by the methods of a calculus course: standard integrals, substitution, parts, partial fractions,
 * powers of trigonometric functions, and trigonometric substitution. Null when none applies. The caller checks the result by differentiation.
 */
export function antiderivative(e: Expr, x: string, steps?: IntStep[]): Expr | null {
  const F = new Search(steps).go(e, x)
  return F && simplify(clearBars(simplify(F)))
}
