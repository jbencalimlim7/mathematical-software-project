import { MathError, trace } from './errors'
import { compileReal } from './compile'
import { D } from './numeric'
import { approx, hasNumericForm } from './evalnum'
import { cancel, expand, fromPoly, simplifyFull, toPoly } from './algebra'
import { add_, div_, fn_, identity, mul_, neg_, pow_, rules, simplify, sub_ } from './simplify'
import {
  E, type Expr, HALF, MINUS1, type Of, ONE, PI, TWO, ZERO, contains, dec, fn, freeSyms, has, intOf, isConst, isFn, isNum, isSym, isZero, num, subst, sym,
} from './ast'

export interface Step { rule: string; from?: Expr; to: Expr }

const D1: Record<string, (u: Expr) => Expr> = {
  sin: u => fn_('cos', u), cos: u => neg_(fn_('sin', u)), tan: u => pow_(fn_('cos', u), -2),
  asin: u => pow_(sub_(ONE, pow_(u, 2)), num(-1, 2)), acos: u => neg_(pow_(sub_(ONE, pow_(u, 2)), num(-1, 2))), atan: u => pow_(add_(ONE, pow_(u, 2)), -1),
  sinh: u => fn_('cosh', u), cosh: u => fn_('sinh', u), tanh: u => pow_(fn_('cosh', u), -2),
  asinh: u => pow_(add_(pow_(u, 2), ONE), num(-1, 2)), acosh: u => mul_(pow_(sub_(u, ONE), num(-1, 2)), pow_(add_(u, ONE), num(-1, 2))), atanh: u => pow_(sub_(ONE, pow_(u, 2)), -1),
  ln: u => pow_(u, -1), abs: u => fn_('sign', u), sign: () => ZERO, floor: () => ZERO, ceil: () => ZERO,
  erf: u => mul_(TWO, pow_(PI, num(-1, 2)), pow_(E, neg_(pow_(u, 2)))), erfc: u => mul_(num(-2), pow_(PI, num(-1, 2)), pow_(E, neg_(pow_(u, 2)))),
}
const RULE: Record<string, string> = { sin: 'Derivative of sine', cos: 'Derivative of cosine', tan: 'Derivative of tangent', ln: 'Derivative of the natural logarithm' }

/** Symbolic derivative. Pass `steps` to record the rules used. */
export function diff(e: Expr, x: string, steps?: Step[]): Expr {
  e = simplify(e)
  const note = (rule: string, to: Expr) => { steps?.push({ rule, from: e, to }); return to }
  if (!has(e, x)) return ZERO
  switch (e.k) {
    case 'sym': return ONE
    case 'add': return note('Sum rule: differentiate each term', add_(...e.a.map(t => diff(t, x, steps))))
    case 'mul': {
      const c = e.a.filter(f => !has(f, x)), v = e.a.filter(f => has(f, x))
      if (c.length) return note('Constant multiple rule', mul_(...c, diff(mul_(...v), x, steps)))
      return note('Product rule: (uv)′ = u′v + uv′', add_(...v.map((f, i) => mul_(diff(f, x, steps), ...v.filter((_, j) => j !== i)))))
    }
    case 'pow': {
      const inB = has(e.b, x), inE = has(e.e, x)
      if (!inE) return note(isSym(e.b, x) ? 'Power rule: (xⁿ)′ = n·xⁿ⁻¹' : 'Power rule with the chain rule', mul_(e.e, pow_(e.b, sub_(e.e, ONE)), diff(e.b, x, steps)))
      if (!inB) return note(isSym(e.b, 'e') ? 'Exponential rule: (eᵘ)′ = eᵘ·u′' : 'Exponential rule: (aᵘ)′ = aᵘ·ln a·u′', mul_(e, fn_('ln', e.b), diff(e.e, x, steps)))
      return note('Logarithmic differentiation', mul_(e, diff(mul_(e.e, fn_('ln', e.b)), x, steps)))
    }
    case 'fn': {
      if (e.name === 'log') return note('Change of base, then the logarithm rule', diff(div_(fn_('ln', e.a[0]), fn_('ln', e.a[1] ?? num(10))), x, steps))
      if (e.name === 'root') return note('Root rule', mul_(pow_(e.a[1], -1), e, pow_(e.a[0], -1), diff(e.a[0], x, steps)))
      if (e.name === 'piecewise') return fn('piecewise', ...e.a.map((v, i) => (i % 2 || i === e.a.length - 1 && e.a.length % 2 ? diff(v, x) : v)))
      if (e.name === 'restrict') return fn('restrict', diff(e.a[0], x, steps), e.a[1])
      const d = D1[e.name]
      if (!d || e.a.length !== 1) throw new MathError(`The derivative of ${e.name} is not available`, 'unsupported')
      const u = e.a[0]
      return note((RULE[e.name] ?? `Derivative of ${e.name}`) + (isSym(u, x) ? '' : ', with the chain rule'), mul_(d(u), diff(u, x, steps)))
    }
    case 'rel': return { k: 'rel', op: e.op, l: diff(e.l, x), r: diff(e.r, x) }
    case 'mat': return { k: 'mat', rows: e.rows.map(r => r.map(v => diff(v, x))) }
    default: throw new MathError('This cannot be differentiated', 'unsupported')
  }
}

// --------------------------------------------------------------- integration

/** Splits u = a x + b with constant a, b. */
function linear(u: Expr, x: string): [Expr, Expr] | null {
  const p = toPoly(u, x)
  return p && p.length === 2 ? [p[1], p[0]] : null
}
const TABLE: Record<string, (u: Expr) => Expr> = {
  sin: u => neg_(fn_('cos', u)), cos: u => fn_('sin', u), tan: u => neg_(fn_('ln', fn_('abs', fn_('cos', u)))),
  sinh: u => fn_('cosh', u), cosh: u => fn_('sinh', u), tanh: u => fn_('ln', fn_('cosh', u)),
  ln: u => sub_(mul_(u, fn_('ln', u)), u), asin: u => add_(mul_(u, fn_('asin', u)), pow_(sub_(ONE, pow_(u, 2)), HALF)),
  acos: u => sub_(mul_(u, fn_('acos', u)), pow_(sub_(ONE, pow_(u, 2)), HALF)),
  atan: u => sub_(mul_(u, fn_('atan', u)), mul_(HALF, fn_('ln', add_(ONE, pow_(u, 2))))), abs: u => mul_(HALF, u, fn_('abs', u)),
}
/**
 * Antiderivative for the common elementary cases: polynomials, powers and standard functions of a
 * linear argument, polynomial times exp/sin/cos/ln, simple rational functions, and f(u)·u′.
 * Returns null when none applies. The caller verifies the result by differentiation.
 */
export function antiderivative(e: Expr, x: string, depth = 0): Expr | null {
  e = simplify(e)
  const X = sym(x)
  if (!has(e, x)) return mul_(e, X)
  if (depth > 12) return null
  const go = (f: Expr) => antiderivative(f, x, depth + 1)
  if (e.k === 'add') { const p = e.a.map(go); return p.every(Boolean) ? add_(...(p as Expr[])) : null }
  if (e.k === 'sym') return mul_(HALF, pow_(X, 2))
  if (e.k === 'mul') {
    const c = e.a.filter(f => !has(f, x)), v = e.a.filter(f => has(f, x))
    if (c.length) { const r = go(mul_(...v)); return r && mul_(...c, r) }
  }
  if (e.k === 'pow') {
    const lin = linear(e.b, x)
    if (lin && !has(e.e, x)) return isNum(e.e) && e.e.v.toNumber() === -1 ? div_(fn_('ln', fn_('abs', e.b)), lin[0]) : div_(pow_(e.b, add_(e.e, ONE)), mul_(lin[0], add_(e.e, ONE)))
    const le = !has(e.b, x) && linear(e.e, x)
    if (le) return div_(e, mul_(le[0], fn_('ln', e.b)))
    if (e.b.k === 'fn' && intOf(e.e) === 2) {
      const u = e.b.a[0], l = linear(u, x), dbl = fn_('sin', mul_(TWO, u))
      if (l && e.b.name === 'sin') return sub_(mul_(HALF, X), div_(dbl, mul_(num(4), l[0])))
      if (l && e.b.name === 'cos') return add_(mul_(HALF, X), div_(dbl, mul_(num(4), l[0])))
      if (l && e.b.name === 'tan') return sub_(div_(fn_('tan', u), l[0]), X)
    }
    if (e.b.k === 'fn' && intOf(e.e) === -2 && e.b.name === 'cos') { const l = linear(e.b.a[0], x); if (l) return div_(fn_('tan', e.b.a[0]), l[0]) }
    // 1/sqrt(a - x^2)
    const q = toPoly(e.b, x)
    if (q?.length === 3 && q.every(isNum) && isZero(q[1]) && isNum(e.e) && e.e.v.eq(num(-1, 2).v)) {
      const [c, , a] = q as Of<'num'>[]
      if (a.v.sign() < 0 && c.v.sign() > 0) { const s = pow_(neg_(a), HALF); return div_(fn_('asin', mul_(X, s, pow_(c, num(-1, 2)))), s) }
      if (a.v.sign() > 0 && c.v.sign() > 0) { const s = pow_(a, HALF); return div_(fn_('asinh', mul_(X, s, pow_(c, num(-1, 2)))), s) }
    }
  }
  if (e.k === 'fn' && e.a.length === 1 && TABLE[e.name]) {
    const l = linear(e.a[0], x)
    if (l) return div_(TABLE[e.name](e.a[0]), l[0])
  }
  const r = rationalIntegral(e, x)
  if (r) return r
  if (e.k === 'mul') {
    // f(u) * u'
    for (const f of e.a) {
      const others = mul_(...e.a.filter(g => g !== f))
      const us: Expr[] = f.k === 'fn' ? [f.a[0], f] : f.k === 'pow' ? [has(f.e, x) ? f.e : f.b] : []
      for (const u of us) {
        if (!has(u, x)) continue
        let k: Expr
        try { k = cancel(div_(others, diff(u, x))) } catch { continue }
        if (has(k, x)) continue
        const t = sym('u_')
        const g = u === f ? t : f.k === 'fn' ? fn(f.name, t) : f.k === 'pow' ? { ...f, ...(has(f.e, x) ? { e: t } : { b: t }) } as Expr : null
        const G = g && antiderivative(g, 'u_', depth + 1)
        if (G) return mul_(k, simplify(subst(G, new Map([['u_', u]]))))
      }
    }
    // integration by parts: polynomial times exp, sin, cos or ln
    const poly = e.a.filter(f => toPoly(f, x)), rest = e.a.filter(f => !toPoly(f, x))
    if (poly.length && rest.length === 1) {
      const p = mul_(...poly), f = rest[0]
      if (isFn(f, 'ln') || isFn(f, 'atan') || isFn(f, 'asin')) {
        const P = go(p)
        if (P) { const w = go(expandSafe(mul_(P, diff(f, x)))); return w && sub_(mul_(P, f), w) }
      }
      const F = go(f)
      if (F) { const w = go(expandSafe(mul_(diff(p, x), F))); return w && sub_(mul_(p, F), w) }
    }
    // e^(ax) sin(bx)
    const ex = e.a.find(f => f.k === 'pow' && !has(f.b, x) && linear(f.e, x)) as Of<'pow'> | undefined
    const tr = e.a.find(f => (isFn(f, 'sin') || isFn(f, 'cos')) && linear((f as Of<'fn'>).a[0], x)) as Of<'fn'> | undefined
    if (ex && tr && e.a.length === 2) {
      const a = mul_(linear(ex.e, x)![0], fn_('ln', ex.b)), b = linear(tr.a[0], x)![0], u = tr.a[0]
      const s = fn_('sin', u), c = fn_('cos', u)
      const inner = tr.name === 'sin' ? sub_(mul_(a, s), mul_(b, c)) : add_(mul_(a, c), mul_(b, s))
      return div_(mul_(ex, inner), add_(pow_(a, 2), pow_(b, 2)))
    }
  }
  const ex = expandSafe(e)
  if (ex.k === 'add') return go(ex)
  return null
}
const expandSafe = (e: Expr) => { try { return expand(e) } catch { return e } }
/** P(x)/(a x^2 + b x + c) and P(x)/(x + a)^n with rational coefficients. */
function rationalIntegral(e: Expr, x: string): Expr | null {
  const inv = (e.k === 'mul' ? e.a : [e]).filter(f => f.k === 'pow' && isNum(f.e) && f.e.v.sign() < 0) as Of<'pow'>[]
  if (inv.length !== 1 || intOf(inv[0].e) !== -1) return null
  const X = sym(x), d = toPoly(inv[0].b, x), n = toPoly(mul_(e, inv[0].b), x)
  if (!d || !n || !d.every(isNum) || !n.every(isNum) || d.length > 3) return null
  const q: Expr[] = [], r = [...n] as Expr[]
  for (let i = r.length - d.length; i >= 0; i--) {
    q[i] = div_(r[i + d.length - 1], d[d.length - 1])
    d.forEach((c, j) => { r[i + j] = sub_(r[i + j], mul_(q[i], c)) })
  }
  const head = q.length ? antiderivative(fromPoly(q.map(v => v ?? ZERO), X), x) : ZERO
  if (d.length === 2) return add_(head!, mul_(r[0], div_(fn_('ln', fn_('abs', inv[0].b)), d[1])))
  const [c, b, a] = d, r1 = r[1] ?? ZERO, r0 = r[0] ?? ZERO
  const logC = div_(r1, mul_(TWO, a)), k = sub_(r0, mul_(logC, b))
  const disc = sub_(mul_(num(4), a, c), pow_(b, 2)) as Of<'num'>
  const lnPart = isZero(logC) ? ZERO : mul_(logC, fn_('ln', fn_('abs', inv[0].b)))
  if (isZero(k)) return add_(head!, lnPart)
  const u = add_(mul_(TWO, a, X), b)
  let tail: Expr
  if (disc.v.sign() > 0) { const s = pow_(disc, HALF); tail = mul_(k, TWO, pow_(s, -1), fn_('atan', div_(u, s))) }
  else if (disc.v.sign() === 0) tail = mul_(k, num(-2), pow_(u, -1))
  else { const s = pow_(neg_(disc), HALF); tail = mul_(k, pow_(s, -1), fn_('ln', fn_('abs', div_(sub_(u, s), add_(u, s))))) }
  return add_(head!, lnPart, tail)
}
/** Checks F' = f at sample points where both are defined. */
export function verifyAntiderivative(F: Expr, f: Expr, x: string): boolean {
  if ([...freeSyms(f)].some(v => v !== x)) return true
  const a = compileReal(diff(F, x), [x]), b = compileReal(f, [x])
  let ok = 0
  for (const t of [0.137, 0.71, 1.37, 2.9, -0.43, -1.61, 5.3, 0.93]) {
    const p = a(t), q = b(t)
    if (!Number.isFinite(p) || !Number.isFinite(q)) continue
    if (Math.abs(p - q) > 1e-7 * Math.max(1, Math.abs(q))) return false
    ok++
  }
  return ok > 0
}

// --------------------------------------------------------------- quadrature

const XGK = [0.991455371120812639206854697526329, 0.949107912342758524526189684047851, 0.864864423359769072789712788640926, 0.741531185599394439863864773280788, 0.58608723546769113029414483825873, 0.405845151377397166906606412076961, 0.207784955007898467600689403773245, 0]
const WGK = [0.022935322010529224963732008058970, 0.063092092629978553290700663189204, 0.104790010322250183839876322541518, 0.140653259715525918745189590510238, 0.16900472663926790282829543337, 0.190350578064785409913256402421014, 0.204432940075298892414161999234649, 0.209482141084727828012999174891714]
const WG = [0.129484966168869693270611432679082, 0.27970539148927666790146777142378, 0.381830050505118944950369775488975, 0.417959183673469387755102040816327]
/** Adaptive Gauss-Kronrod (7, 15). Infinite limits are mapped to a finite interval. */
export function quad(f: (x: number) => number, a: number, b: number, tol = 1e-12): { value: number; error: number } {
  if (a === b) return { value: 0, error: 0 }
  if (a > b) { const r = quad(f, b, a, tol); return { value: -r.value, error: r.error } }
  let g = f, lo = a, hi = b
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    if (!Number.isFinite(a) && !Number.isFinite(b)) { g = t => { const c = 1 - t * t; return (f(t / c) * (1 + t * t)) / (c * c) }; lo = -1; hi = 1 }
    else if (Number.isFinite(a)) { g = t => f(a + t / (1 - t)) / (1 - t) ** 2; lo = 0; hi = 1 }
    else { g = t => f(b - t / (1 - t)) / (1 - t) ** 2; lo = 0; hi = 1 }
  }
  let bad = 0
  const val = (x: number) => { const y = g(x); if (Number.isFinite(y)) return y; bad++; return 0 }
  const rule = (l: number, h: number) => {
    const c = (l + h) / 2, r = (h - l) / 2, fc = val(c)
    let k = fc * WGK[7], G = fc * WG[3]
    for (let i = 0; i < 7; i++) { const s = val(c - r * XGK[i]) + val(c + r * XGK[i]); k += WGK[i] * s; if (i % 2) G += WG[(i - 1) / 2] * s }
    return { l, h, v: k * r, e: Math.abs((k - G) * r) }
  }
  // Start from several pieces so that a narrow feature is not missed.
  let parts = Array.from({ length: 10 }, (_, i) => rule(lo + ((hi - lo) * i) / 10, lo + ((hi - lo) * (i + 1)) / 10))
  for (let n = 0; n < 4000; n++) {
    const total = parts.reduce((s, p) => s + p.v, 0), err = parts.reduce((s, p) => s + p.e, 0)
    if (err <= Math.max(1e-15, tol * Math.abs(total))) break
    let w = 0
    parts.forEach((p, i) => { if (p.e > parts[w].e) w = i })
    const p = parts[w], m = (p.l + p.h) / 2
    if (m <= p.l || m >= p.h) break
    parts[w] = rule(p.l, m); parts.push(rule(m, p.h))
  }
  parts = parts.sort((x, y) => Math.abs(x.v) - Math.abs(y.v))
  const value = parts.reduce((s, p) => s + p.v, 0), error = parts.reduce((s, p) => s + p.e, 0)
  if (bad > 200) return { value: NaN, error: Infinity }
  return { value, error }
}
const toNum = (e: Expr): number => {
  if (isSym(e, 'inf')) return Infinity
  if (e.k === 'mul' && e.a.some(f => isSym(f, 'inf'))) return -Infinity
  const z = approx(e, 18)
  if (!z.im.isZero()) throw new MathError('Integration limits must be real')
  return z.re.toNumber()
}

export function definite(f: Expr, x: string, a: Expr, b: Expr): Expr {
  if ([...freeSyms(f)].some(v => v !== x) || !isConst(a) || !isConst(b)) {
    const F = antiderivative(f, x)
    if (F && verifyAntiderivative(F, f, x)) return simplifyFull(sub_(simplify(subst(F, new Map([[x, b]]))), simplify(subst(F, new Map([[x, a]])))))
    throw new MathError('This integral has symbols in it and no elementary antiderivative was found', 'unsupported')
  }
  const g = compileReal(f, [x]), lo = toNum(a), hi = toNum(b)
  const { value, error } = quad(g, lo, hi)
  const rough = quad(g, lo, hi, 1e-6)
  if (!Number.isFinite(value) || error > 1e-3 * Math.max(1, Math.abs(value)) || Math.abs(rough.value - value) > 1e-2 * Math.max(1, Math.abs(value)))
    throw new MathError('This integral does not converge, or the function is undefined on part of the interval')
  if (Number.isFinite(lo) && Number.isFinite(hi)) {
    try {
      const F = antiderivative(f, x)
      if (F) {
        const at = (p: Expr) => simplify(subst(F, new Map([[x, p]])))
        const r = simplify(sub_(at(b), at(a)))
        const v = approx(r, 16)
        // The exact value is shown only when quadrature confirms it.
        if (v.im.isZero() && Math.abs(v.re.toNumber() - value) <= 1e-8 * Math.max(1, Math.abs(value))) return r
      }
    } catch (err) { if (!(err instanceof MathError)) throw err }
  }
  trace.numerical = true
  trace.notes.add(`Numerical integration (adaptive Gauss-Kronrod), estimated error ${error < 1e-15 ? 'below 1e-15' : error.toExponential(1)}`)
  return dec(new D(Math.abs(value) < error ? 0 : value).toSignificantDigits(Math.max(3, Math.min(15, Math.floor(-Math.log10((error || 1e-16) / Math.abs(value || 1)))))))
}

// --------------------------------------------------------------- rules

const variable = (v: Expr, what: string) => { if (v.k !== 'sym') throw new MathError(`${what} needs a variable name, such as x`, 'type'); return v.name }
export const guessVar = (e: Expr): string => { const v = [...freeSyms(e)]; return v.length === 1 || !v.includes('x') ? v[0] ?? 'x' : 'x' }
rules.diff = (f, v, n = ONE) => {
  const x = v ? variable(v, 'A derivative') : guessVar(f), k = intOf(n)
  if (k === null || k < 1 || k > 50) throw new MathError('The order of a derivative must be a whole number from 1 to 50')
  let r = f
  for (let i = 0; i < k; i++) r = diff(r, x)
  return simplifyFull(r)
}
rules.diffat = (f, v, a) => {
  const x = variable(v, 'A derivative')
  const r = simplify(subst(diff(f, x), new Map([[x, a]])))
  // |x| has no derivative at 0, although sign(0) = 0.
  if (contains(f, y => isFn(y, 'abs') || isFn(y, 'root')) && isConst(r)) {
    const g = compileReal(f, [x]), p = toNum(a), h = 1e-6
    if (Math.abs((g(p + h) - g(p)) / h - (g(p) - g(p - h)) / h) > 1e-3 * Math.max(1, Math.abs(toNum(r)))) throw new MathError('The derivative does not exist at this point')
  }
  return r
}
rules.integral = (f, v, a, b) => {
  const x = v ? variable(v, 'An integral') : guessVar(f)
  if (a && !b) throw new MathError('Give both limits of the integral')
  if (a && b) return definite(f, x, a, b)
  const F = antiderivative(f, x)
  if (!F || !verifyAntiderivative(F, f, x)) throw new MathError('No elementary antiderivative was found by the rules available so far. A definite integral with limits can still be calculated numerically.', 'unsupported')
  trace.notes.add('Add any constant C to get all antiderivatives')
  return F
}
const bounded = (prod: boolean) => (f: Expr, v: Expr, a: Expr, b: Expr): Expr | undefined => {
  const k = variable(v, prod ? 'A product' : 'A sum'), lo = intOf(a), hi = intOf(b)
  if (!isConst(a) || !isConst(b)) return undefined
  if (lo === null || hi === null) {
    if (isSym(b, 'inf')) throw new MathError('Infinite sums are not available yet. Use a large upper limit for an approximation.', 'unsupported')
    throw new MathError('The limits must be whole numbers')
  }
  const n = hi - lo + 1
  if (n <= 0) return prod ? ONE : ZERO
  const at = (i: number) => simplify(subst(f, new Map([[k, num(i)]])))
  if (n <= 400 || (n <= 5000 && toPoly(f, k))) {
    const t = Array.from({ length: n }, (_, i) => at(lo + i))
    return prod ? mul_(...t) : add_(...t)
  }
  if (n > 2e7) throw new MathError('This range has too many terms (the limit is 20 million)', 'limit')
  if ([...freeSyms(f)].some(s => s !== k) || !hasNumericForm(f)) throw new MathError('A range this long needs a purely numeric expression', 'limit')
  const g = compileReal(f, [k])
  let s = prod ? 1 : 0, c = 0
  for (let i = lo; i <= hi; i++) {
    const y = g(i)
    if (prod) s *= y
    else { const t = s + y; c += Math.abs(s) >= Math.abs(y) ? s - t + y : y - t + s; s = t }
  }
  trace.numerical = true
  trace.notes.add('Added in double precision, because the range is long')
  return dec(new D(s + c).toSignificantDigits(14))
}
rules.sum = bounded(false); rules.prod = bounded(true)
rules.limit = () => { throw new MathError('Limits are planned for the calculus phase and are not available yet', 'unsupported') }
export { identity, MINUS1 }
