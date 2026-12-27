import { compileReal } from './compile'
import { MathError, trace } from './errors'
import { approx } from './evalnum'
import { cancel, expand, factorExpr, simplifyFull, toPoly } from './algebra'
import { apartQ } from './apart'
import { quad } from './calculus'
import { infSign, limitOf } from './limits'
import { D } from './numeric'
import { toLatex, toText } from './print'
import { Q, Q0, Q1 } from './rational'
import { add_, div_, fn_, mul_, neg_, pow_, rules, simplify, sub_ } from './simplify'
import { contains, dec, E, type Expr, fn, freeSyms, has, intOf, isConst, isFn, isNum, isSym, key, mapChildren, num, ONE, PI, subst, sym, ZERO } from './ast'

/**
 * Sums with infinitely many terms. A sum is first tested for convergence. Its value is then looked for with exact methods,
 * and a value counts only when adding the terms with numbers gives the same.
 */
export interface SumStep { title: string; latex: string }
export interface InfSum { converges: boolean; value: Expr | null; steps: SumStep[]; /** A condition on another letter, such as |x| < 1. */ when: string | null; note: string }

/** One term written as c · R(k) · r^k / (m k + b)!, with R a quotient of polynomials. */
interface Term { R: Expr; r: Expr; fact: { m: number; b: number } | null }
const lin = (e: Expr, k: string): [Expr, Expr] | null => { const p = toPoly(e, k); return p && p.length <= 2 ? [p[1] ?? ZERO, p[0]] : null }

function read(t: Expr, k: string): Term | null {
  let R: Expr = ONE, r: Expr = ONE, fact: Term['fact'] = null
  for (const f of t.k === 'mul' ? t.a : [t]) {
    if (!has(f, k)) { R = mul_(R, f); continue }
    if (f.k === 'pow' && has(f.e, k)) {
      if (has(f.b, k)) return null
      const l = lin(f.e, k)
      if (!l || intOf(l[0]) === null) return null
      r = mul_(r, pow_(f.b, l[0])); R = mul_(R, pow_(f.b, l[1])); continue
    }
    if (isFn(f, 'cos') && lin(f.a[0], k) && key(simplify(div_(lin(f.a[0], k)![0], PI))) === '1') { r = neg_(r); R = mul_(R, fn_('cos', lin(f.a[0], k)![1])); continue }
    const g = f.k === 'pow' && intOf(f.e) === -1 ? f.b : null
    if (g && isFn(g, 'factorial') && !fact) { const l = lin(g.a[0], k), m = l && intOf(l[0]), b = l && intOf(l[1]); if (!m || m < 1 || m > 2 || b === null) return null; fact = { m, b }; continue }
    R = mul_(R, f)
  }
  if (contains(R, y => (y.k === 'fn' && y.a.some(a => has(a, k))) || (y.k === 'pow' && has(y.e, k)))) return null
  return { R: cancel(R), r: simplify(r), fact }
}
const at = (e: Expr, k: string, v: Expr | number) => simplify(subst(e, new Map([[k, typeof v === 'number' ? num(v) : v]])))
const finite = (f: Expr, k: string, a: number, b: number) => { let s: Expr = ZERO; for (let i = a; i <= b; i++) s = add_(s, at(f, k, i)); return s }

/** p written with falling factorials: p(k) = Σ c_j k(k-1)…(k-j+1). */
function falling(p: Expr, k: string): Expr[] | null {
  const c = toPoly(p, k)
  if (!c || c.length > 12) return null
  const out: Expr[] = []
  let rest = c
  for (let j = 0; rest.length; j++) {
    // Divide by k - j: the remainder is the next coefficient
    const q: Expr[] = []
    let carry: Expr = ZERO
    for (let i = rest.length - 1; i >= 0; i--) { carry = expand(add_(rest[i], mul_(carry, num(i === rest.length - 1 ? 0 : j)))); if (i) q[i - 1] = carry }
    out.push(carry); rest = q
  }
  return out
}
/** ψ(p) + γ for 0 < p ≤ 1 with a small denominator (Gauss). */
function psi(p: Q): Expr | null {
  const ln = (n: number) => fn_('ln', num(n)), root3 = pow_(num(3), num(1, 2)), t: Record<string, () => Expr> = {
    '1': () => ZERO, '1/2': () => mul_(num(-2), ln(2)),
    '1/3': () => sub_(neg_(div_(PI, mul_(num(2), root3))), mul_(num(3, 2), ln(3))), '2/3': () => sub_(div_(PI, mul_(num(2), root3)), mul_(num(3, 2), ln(3))),
    '1/4': () => sub_(neg_(div_(PI, num(2))), mul_(num(3), ln(2))), '3/4': () => sub_(div_(PI, num(2)), mul_(num(3), ln(2))),
    '1/6': () => add_(neg_(div_(mul_(root3, PI), num(2))), mul_(num(-2), ln(2)), mul_(num(-3, 2), ln(3))), '5/6': () => add_(div_(mul_(root3, PI), num(2)), mul_(num(-2), ln(2)), mul_(num(-3, 2), ln(3))),
  }
  return t[p.toString()]?.() ?? null
}
const BERN = [Q1, Q.of(1, 6), Q.of(-1, 30), Q.of(1, 42), Q.of(-1, 30), Q.of(5, 66), Q.of(-691, 2730), Q.of(7, 6)]
/** ζ(s), exact where it is known. */
function zeta(s: number): Expr | null {
  if (s === 3) return sym('apery')
  if (s % 2 || s > 14) return null
  let f = 1n
  for (let i = 2n; i <= BigInt(s); i++) f *= i
  const b = BERN[s / 2]
  return mul_(num(new Q((b.n < 0n ? -b.n : b.n) * 2n ** BigInt(s - 1), b.d * f)), pow_(PI, s))
}
/** Σ 1/(n + p)^s for n ≥ 0 and 0 < p ≤ 1. */
function hurwitz(s: number, p: Q): Expr | null {
  const z = zeta(s), key_ = p.toString()
  if (key_ === '1') return z
  if (key_ === '1/2') return z && mul_(num(2 ** s - 1), z)
  if (s === 2 && (key_ === '1/4' || key_ === '3/4')) return add_(pow_(PI, 2), mul_(num(key_ === '1/4' ? 8 : -8), sym('catalan')))
  return null
}
/** Σ R(k) from k = a, for a quotient of polynomials with rational poles, or with a pair ±ci. */
function rational(R: Expr, k: string, a: number, steps?: SumStep[]): Expr | null {
  const A = apartQ(R, k)
  if (!A || A.whole.some(c => !c.isZero())) return null
  let sum: Expr = ZERO, residues = Q0
  for (const p of A.parts) {
    if (p.f.length === 2) {
      // 1/(u k + w)^s = u^-s / (k + w/u)^s
      const u = p.f[1], c = p.top[0].div(u.pow(p.k))
      let q = p.f[0].div(u).add(Q.of(a)), extra: Expr = ZERO
      if (q.isInt() && q.sign() <= 0) return null
      while (q.cmp(Q1) > 0) { q = q.sub(Q1); extra = sub_(extra, pow_(num(q), -p.k)) }
      while (q.sign() <= 0) { extra = add_(extra, pow_(num(q), -p.k)); q = q.add(Q1) }
      if (p.k === 1) { const s = psi(q); if (!s) return null; residues = residues.add(c); sum = add_(sum, mul_(num(c), sub_(extra, s))) }
      else { const h = hurwitz(p.k, q); if (!h) return null; sum = add_(sum, mul_(num(c), add_(h, extra))) }
    } else {
      // Σ 1/(k² + c²) from 1 = (π c coth(π c) - 1) / (2 c²)
      if (p.f.length !== 3 || !p.f[1].isZero() || p.k !== 1 || (p.top[1] && !p.top[1].isZero())) return null
      const c2 = p.f[0].div(p.f[2])
      if (c2.sign() <= 0) return null
      const c = pow_(num(c2), num(1, 2)), whole = div_(sub_(mul_(PI, c, fn_('coth', mul_(PI, c))), ONE), num(c2.mul(Q.of(2)))), one = div_(num(1), add_(pow_(sym(k), 2), num(c2)))
      sum = add_(sum, mul_(num(p.top[0].div(p.f[2])), a <= 1 ? add_(whole, finite(one, k, a, 0)) : sub_(whole, finite(one, k, 1, a - 1))))
    }
  }
  if (!residues.isZero()) return null
  if (A.parts.length > 1) steps?.push({ title: 'Split the term into partial fractions', latex: `${toLatex(R)}=${A.parts.map(p => toLatex(partOf(p, k))).join('+').replace(/\+-/g, '-')}` })
  return sum
}
const partOf = (p: { top: Q[]; f: Q[]; k: number }, k: string) => mul_(add_(...p.top.map((c, i) => mul_(num(c), pow_(sym(k), i)))), pow_(add_(...p.f.map((c, i) => mul_(num(c), pow_(sym(k), i)))), -p.k))

/** Σ p(k) r^k from k = a for a polynomial p and |r| < 1. */
function geometric(p: Expr, r: Expr, k: string, a: number): Expr | null {
  const c = falling(at(p, k, add_(sym(k), num(a))), k)
  if (!c) return null
  // Σ k(k-1)…(k-j+1) r^k = j! r^j / (1-r)^(j+1)
  let f = 1, s: Expr = ZERO
  c.forEach((x, j) => { if (j) f *= j; s = add_(s, mul_(x, num(f), pow_(r, j), pow_(sub_(ONE, r), -(j + 1)))) })
  return mul_(pow_(r, a), s)
}
/** Σ p(k) r^k / (m k + b)! from k = a. */
function exponential(t: Term, k: string, a: number): Expr | null {
  const { m, b } = t.fact!, whole = (x: Expr) => simplify(mul_(at(t.R, k, x), pow_(t.r, x)))
  if (m === 1) {
    const from = a + b
    if (from < 0) return null
    const j = sym(k), c = falling(at(t.R, k, sub_(j, num(b))), k)
    if (!c) return null
    // With j = k + b: Σ j(j-1)…(j-i+1) r^j / j! = r^i e^r
    const full = mul_(pow_(t.r, -b), pow_(E, t.r), add_(...c.map((x, i) => mul_(x, pow_(t.r, i))), ZERO))
    let head: Expr = ZERO, f = 1
    for (let i = 0; i < from; i++) { if (i) f *= i; head = add_(head, mul_(whole(num(i - b)), num(1, f))) }
    return sub_(full, head)
  }
  if (has(t.R, k) || (b !== 0 && b !== 1) || a < 0) return null
  // cosh and sinh, or cos and sin when the terms change sign
  const minus = isNum(t.r) ? t.r.v.sign() < 0 : t.r.k === 'mul' && isNum(t.r.a[0]) && t.r.a[0].v.sign() < 0, q = simplify(pow_(minus ? neg_(t.r) : t.r, num(1, 2))), w = isFn(q, 'abs') ? q.a[0] : q
  const full = b ? div_(fn_(minus ? 'sin' : 'sinh', w), w) : fn_(minus ? 'cos' : 'cosh', w)
  let head: Expr = ZERO
  for (let i = 0; i < a; i++) { let f = 1n; for (let n = 2n; n <= BigInt(2 * i + b); n++) f *= n; head = add_(head, mul_(pow_(t.r, i), num(1n, f))) }
  return mul_(t.R, sub_(full, head))
}
/** Σ R(k) r^k from k = a, with simple whole poles: -ln(1 - r) and what is left. */
function logarithmic(R: Expr, r: Expr, k: string, a: number): Expr | null {
  const A = apartQ(R, k)
  if (!A) return null
  let s = A.whole.some(c => !c.isZero()) ? geometric(add_(...A.whole.map((c, i) => mul_(num(c), pow_(sym(k), i)))), r, k, a) : ZERO
  for (const p of A.parts) {
    const b = p.f.length === 2 && p.k === 1 ? p.f[0].div(p.f[1]) : null
    if (!s || !b?.isInt()) return null
    const B = Number(b.n)
    if (a + B < 1 || a + B > 60) return null
    s = add_(s, mul_(num(p.top[0].div(p.f[1])), pow_(r, -B), sub_(neg_(fn_('ln', sub_(ONE, r))), finite(div_(pow_(r, sym(k)), sym(k)), k, 1, a + B - 1))))
  }
  return s
}
/** The exact value by the first method that fits. */
function exact(f: Expr, k: string, a: number, steps: SumStep[]): { value: Expr; when: string | null } | null {
  const parts = [f, ...(f.k === 'add' ? [] : [expand(f)])].find(e => e.k === 'add')
  const t = read(f, k)
  if (t) {
    const poly = !!toPoly(t.R, k), rn = isNum(t.r) ? t.r.v : null, when = isConst(t.r) ? null : `|${toText(t.r)}| < 1`, K = toLatex(sym(k))
    if (t.fact) { const v = exponential(t, k, a); if (v) { steps.push({ title: 'This is the exponential series, or a relative of it', latex: t.fact.m === 1 ? `\\sum_{${K}=0}^{\\infty}\\frac{r^{${K}}}{${K}!}=e^{r},\\quad r=${toLatex(t.r)}` : `\\sum_{${K}=0}^{\\infty}\\frac{\\left(-1\\right)^{${K}}x^{2${K}}}{\\left(2${K}\\right)!}=\\cos\\left(x\\right),\\quad\\sum_{${K}=0}^{\\infty}\\frac{\\left(-1\\right)^{${K}}x^{2${K}+1}}{\\left(2${K}+1\\right)!}=\\sin\\left(x\\right)` }); return { value: v, when: null } } return null }
    if (key(t.r) === '1') { const v = rational(t.R, k, a, steps); if (v) return { value: v, when: null } }
    else if (rn && rn.isInt() && rn.n === -1n) {
      // Pairs of terms: Σ (-1)^k R(k) = ± Σ (R(2m) - R(2m+1))
      const m = sym(k), pair = cancel(sub_(at(t.R, k, add_(mul_(num(2), m), num(a))), at(t.R, k, add_(mul_(num(2), m), num(a + 1))))), v = rational(pair, k, 0)
      if (v) { steps.push({ title: 'Add the terms in pairs, so that the signs no longer change', latex: `${a % 2 ? '-' : ''}\\sum_{${K}=0}^{\\infty}${pair.k === 'add' ? `\\left(${toLatex(pair)}\\right)` : toLatex(pair)}` }); return { value: a % 2 ? neg_(v) : v, when: null } }
    } else {
      const v = poly ? geometric(t.R, t.r, k, a) : logarithmic(t.R, t.r, k, a)
      if (v) { steps.push({ title: poly ? 'This is a geometric series, or comes from one by differentiating' : 'This comes from a geometric series by integrating', latex: `${poly ? `\\sum_{${K}=0}^{\\infty}r^{${K}}=\\frac{1}{1-r}` : `\\sum_{${K}=1}^{\\infty}\\frac{r^{${K}}}{${K}}=-\\ln\\left(1-r\\right)`},\\quad r=${toLatex(t.r)}` }); return { value: v, when } }
    }
  }
  if (parts?.k === 'add') {
    let s: Expr = ZERO, when: string | null = null
    const own: SumStep[] = []
    for (const p of parts.a) { const e = exact(p, k, a, own); if (!e) return null; s = add_(s, e.value); when = e.when ?? when }
    steps.push({ title: 'Add up each part on its own', latex: parts.a.map(p => `\\sum ${p.k === 'add' ? `\\left(${toLatex(p)}\\right)` : toLatex(p)}`).join('+') }, ...own)
    return { value: s, when }
  }
  return null
}

const quiet = <T>(f: () => T): T | null => { try { return f() } catch (err) { if (err instanceof MathError) return null; throw err } }
const never = (note: string, steps: SumStep[]): InfSum => ({ converges: false, value: null, steps, when: null, note })

/** Adds the terms with numbers. The way depends on how fast the terms shrink. */
function measure(f: (k: number) => number, a: number, kind: 'fast' | 'slow' | 'signs', end: ((t: number) => number) | null = null): number {
  if (kind === 'signs') {
    // Cohen, Villegas and Zagier: speeds up a sum whose signs change
    const head = 20, n = 40, s0 = Array.from({ length: head }, (_, i) => f(a + i)).reduce((x, y) => x + y, 0), sign = Math.sign(f(a + head)) || 1
    let d = (3 + Math.sqrt(8)) ** n
    d = (d + 1 / d) / 2
    let b = -1, c = -d, s = 0
    for (let i = 0; i < n; i++) { c = b - c; s += c * Math.abs(f(a + head + i)); b = ((i + n) * (i - n) * b) / ((i + 0.5) * (i + 1)) }
    return s0 + (sign * s) / d
  }
  if (kind === 'fast') { let s = 0, small = 0; for (let k = a; k < a + 200000; k++) { const y = f(k); if (!Number.isFinite(y)) { if (k > a + 100) break; return NaN } s += y; small = Math.abs(y) <= 1e-18 * Math.abs(s) ? small + 1 : 0; if (small > 5) break } return s }
  const [p, q] = [tail(f, a, a + 60, end), tail(f, a, a + 240, end)]
  return Math.abs(p - q) < 1e-9 * Math.max(1, Math.abs(q)) ? q : NaN
}
/** Euler and Maclaurin: the first terms, then an integral with corrections. In the integral x = e^t, which makes slow terms fast. */
function tail(f: (k: number) => number, a: number, N: number, end: ((t: number) => number) | null): number {
  const h = 0.5, d = (g: (x: number) => number) => (g(N - 2 * h) - 8 * g(N - h) + 8 * g(N + h) - g(N + 2 * h)) / (12 * h), d3 = (-f(N - 2 * h) + 2 * f(N - h) - 2 * f(N + h) + f(N + 2 * h)) / (2 * h ** 3)
  let s = 0
  for (let k = a; k < N; k++) s += f(k)
  const q = quad(end ?? (t => { const x = Math.exp(t), y = f(x) * x; return t > 700 ? 0 : y }), Math.log(N), Infinity, 1e-13)
  return q.error > 1e-7 * Math.max(1, Math.abs(q.value)) ? NaN : s + q.value + f(N) / 2 - d(f) / 12 + d3 / 720
}
const UNSURE = 'This sum converges, but no formula was found and its value could not be measured reliably.'
/** What the ratios come to, from the last two that could be computed. Ratios close in like R + c/k. */
const settled = (r: number[]) => { const g = r.filter(Number.isFinite); return g.length < 2 ? NaN : 2 * g[g.length - 1] - g[g.length - 2] }
/** f(e^t) e^t, worked out exactly, so that it can be followed far beyond the largest number. Null when a power of e is left. */
function spread(f: Expr, k: string): ((t: number) => number) | null {
  const t = sym('t_'), e = pow_(E, t), g = simplify(subst(simplifyFull(mul_(subst(f, new Map([[k, e]])), e)), new Map([[key(e), e]]))), clean = simplify(rewriteLogs(g))
  return contains(clean, y => y.k === 'pow' && has(y.e, 't_')) ? null : compileReal(clean, ['t_'])
}
/** ln(e^t) = t for real t. */
const rewriteLogs = (e: Expr): Expr => mapChildren(isFn(e, 'ln') && e.a[0].k === 'pow' && key(e.a[0].b) === key(E) ? e.a[0].e : e, rewriteLogs)
/** Terms with a sine or cosine that never settles. */
function swinging(f: Expr, F: (k: number) => number, k: string, a: number): InfSum {
  const K = toLatex(sym(k)), top = (n: number) => Math.max(...Array.from({ length: 60 }, (_, i) => Math.abs(F(n + i))))
  if (top(1e6) > 1e-2 && top(1e6) > 0.5 * top(1e3)) return never('The terms do not go to zero, so the sum does not converge.', [{ title: 'Test the terms. They must go to zero, but these keep swinging.', latex: `\\lim_{${K}\\to\\infty}${toLatex(f)}\\ne 0` }])
  // |sin| and |cos| are at most 1, so what stands beside them is a bound
  const parts = f.k === 'mul' ? f.a : [f], wave = (y: Expr): boolean => (isFn(y, 'sin') || isFn(y, 'cos')) || (y.k === 'pow' && (intOf(y.e) ?? 0) > 0 && wave(y.b)), rest = mul_(...parts.filter(y => !wave(y)), ONE)
  const bound = parts.some(wave) ? quiet(() => infiniteSum(simplify(fn_('abs', rest)).k === 'fn' ? rest : simplify(fn_('abs', rest)), k, a)) : null
  if (!bound?.converges) throw new MathError('It could not be decided whether this sum converges', 'unsupported')
  let s = 0, c = 0
  const seen: number[] = []
  for (let i = 0; i < 1200000; i++) { const y = F(a + i) - c, t = s + y; c = t - s - y; s = t; if (i % 1000 === 0 && i > 1000000) seen.push(s) }
  const lo = Math.min(...seen), hi = Math.max(...seen), steps = [{ title: 'Sine and cosine stay between -1 and 1, so the terms are smaller than those of a sum that converges', latex: `\\left|a_{${K}}\\right|\\le${toLatex(simplify(fn_('abs', rest)))}` }]
  if (!(hi - lo < 1e-8)) return { converges: true, value: null, steps, when: null, note: UNSURE }
  trace.numerical = true
  return { converges: true, value: dec(new D(s).toSignificantDigits(8)), steps, when: null, note: 'No formula was found, so the terms were added with numbers.' }
}
/** Does the sum of f converge? `g` is the size of the terms without a changing sign. */
export function infiniteSum(f: Expr, k: string, a: number): InfSum {
  const steps: SumStep[] = [], K = toLatex(sym(k)), lim = (e: Expr) => quiet(() => limitOf(e, k, sym('inf')).value), to = `\\lim_{${K}\\to\\infty}`, others = [...freeSyms(f)].filter(v => v !== k)
  f = simplify(f)
  const t = read(f, k), signs = !!t && isNum(t.r) && t.r.v.sign() < 0, size = signs ? simplify(mul_(t!.R, pow_(neg_(t!.r), sym(k)), t!.fact ? pow_(fn('factorial', add_(mul_(num(t!.fact.m), sym(k)), num(t!.fact.b))), -1) : ONE)) : f
  const tidy = (e: Expr) => { const c = [simplifyFull(e), quiet(() => factorExpr(simplifyFull(cancel(e))))].filter((x): x is Expr => !!x); return simplify(c.reduce((p, q) => (toText(q).length < toText(p).length ? q : p))) }
  if (others.length) {
    const e = exact(f, k, a, steps)
    if (!e) throw new MathError(`This sum has the letter ${others[0]} in it, and no formula was found. Give ${others[0]} a value to add it up with numbers.`, 'unsupported')
    const value = tidy(e.value), some = new Map(others.map((v, i) => [v, num(3 + 2 * i, 11 + i)])), h = compileReal(simplify(subst(f, some)), [k]), n = measure(h, a, 'fast'), v = approx(simplify(subst(value, some)), 16).re.toNumber()
    if (!(Math.abs(n - v) < 1e-9 * Math.max(1, Math.abs(v)))) throw new MathError('No formula for this sum was found', 'unsupported')
    return { converges: true, value, steps, when: e.when, note: e.when ? (t && toPoly(t.R, k) ? `This holds for ${e.when}. Otherwise the sum does not converge.` : `This holds for ${e.when}. The end points need a test of their own.`) : `This holds for every value of ${others.join(' and ')}.` }
  }
  const F = compileReal(f, [k]), swing = contains(f, y => y.k === 'fn' && ['sin', 'cos'].includes(y.name) && has(y, k) && !t && (l => !l || !!infSign(l))(lim(y.a[0])))
  if (swing) return swinging(f, F, k, a)
  for (let i = 0; i < 30; i++) if (!Number.isFinite(F(a + i))) throw new MathError(`The term is not defined at ${k} = ${a + i}`)
  // 1. The terms must go to zero
  const L = lim(size)
  if (L && !(isNum(L) && L.v.isZero())) return never('The terms do not go to zero, so the sum does not converge.', [{ title: 'Test the terms. They must go to zero.', latex: `${to}${signs ? `\\left|a_{${K}}\\right|=${to}` : ''}${size.k === 'add' ? `\\left(${toLatex(size)}\\right)` : toLatex(size)}=${infSign(L) ? (infSign(L) > 0 ? '\\infty' : '-\\infty') : toLatex(L)}` }])
  // 2. The ratio of neighbours, or how the terms compare with 1/k^p
  let kind: 'fast' | 'slow' | 'signs' | null = null, logs = false
  const g = compileReal(size, [k]), ratio = t && t.fact ? ZERO : t ? pow_(t.r, 1) : null, r = ratio && isConst(ratio) ? Math.abs(approx(ratio, 16).re.toNumber()) : settled([40, 80, 160, 320, 640, 1280].map(n => Math.abs(g(n + 1) / g(n))))
  if (r < (ratio ? 1 : 0.99)) { kind = 'fast'; steps.push({ title: 'Ratio test: each term becomes a fixed part of the one before, and that part is below 1', latex: `${to}\\left|\\frac{a_{${K}+1}}{a_{${K}}}\\right|${ratio && isConst(ratio) ? `=${toLatex(simplify(fn_('abs', ratio)))}` : `\\approx ${+r.toFixed(4)}`}<1` }) }
  else {
    // The power p in terms of size about 1/k^p
    const p = [1e3, 1e6].map(n => -Math.log(Math.abs(g(n * 2) / g(n))) / Math.LN2), power = Math.abs(p[0] - p[1]) < 1e-5 ? p[1] : 2 * p[1] - p[0], sharp = Math.abs(power - Math.round(power * 12) / 12) < 1e-2 ? Math.round(power * 12) / 12 : power, exactly = Math.abs(p[0] - p[1]) < 1e-5, show = `${+sharp.toFixed(3)}`
    if (signs) { let down = true; for (let i = 5; i < 400; i++) if (Math.abs(g(a + i + 1)) > Math.abs(g(a + i))) down = false; if (down && L) { kind = 'signs'; steps.push({ title: 'The signs change and the sizes shrink to zero, so the sum converges (Leibniz)', latex: `${to}\\left|a_{${K}}\\right|=0` }) } }
    if (!kind && power > 1 + (exactly ? 1e-4 : 0.05)) { kind = 'slow'; steps.push({ title: `Compare with 1/${k}^p. The sum converges when p is above 1.`, latex: `a_{${K}}\\sim\\frac{c}{${K}^{${show}}},\\quad ${show}>1` }) }
    else if (!kind && power < 1 - (exactly ? 1e-4 : 0.05) && !signs && Math.sign(g(1e5)) === Math.sign(g(1e5 + 1))) return never('The terms go to zero, but too slowly. The sum grows without limit.', [{ title: `Compare with 1/${k}^p. The sum converges only when p is above 1.`, latex: `a_{${K}}\\sim\\frac{c}{${K}^{${show}}},\\quad ${show}\\le 1` }])
    else if (!kind && Math.abs(power - 1) < 0.2 && !signs) {
      // Near the border: k·a_k has a limit, or there are logarithms
      const w = lim(mul_(sym(k), f))
      if (w && !(isNum(w) && w.v.isZero())) return never('The terms go to zero, but too slowly. The sum grows without limit.', [{ title: `Compare with 1/${k}, whose sum grows without limit`, latex: `${to}${K}\\,a_{${K}}=${infSign(w) ? '\\infty' : toLatex(w)}\\ne 0` }])
      const u = lim(mul_(sym(k), fn_('ln', sym(k)), f)), q = u && isNum(u) && u.v.isZero() ? [1e10, 1e40].map(n => -Math.log(g(n * n) * n * n / (g(n) * n)) / Math.LN2)[1] : null
      if (u && !(isNum(u) && u.v.isZero())) return never('The terms go to zero, but too slowly. The sum grows without limit.', [{ title: `Integral test: compare with 1/(${k} ln ${k}), whose sum grows without limit`, latex: `${to}${K}\\ln\\left(${K}\\right)a_{${K}}=${infSign(u) ? '\\infty' : toLatex(u)}\\ne 0` }])
      if (q !== null && q > 1.01) { kind = 'slow'; logs = true; steps.push({ title: `Integral test: compare with 1/(${k} ln(${k})^p). The sum converges when p is above 1.`, latex: `a_{${K}}\\sim\\frac{c}{${K}\\ln\\left(${K}\\right)^{${+q.toFixed(2)}}}` }) }
    }
  }
  if (!kind) throw new MathError('It could not be decided whether this sum converges', 'unsupported')
  // 3. The value
  const N = measure(F, a, kind, logs ? spread(f, k) : null), own: SumStep[] = [], e = quiet(() => exact(f, k, a, own))
  if (e) {
    const value = tidy(e.value), v = quiet(() => approx(value, 18))
    if (v && v.im.abs().lt(1e-12) && Math.abs(v.re.toNumber() - N) <= 1e-8 * Math.max(1, Math.abs(N))) return { converges: true, value, steps: [...steps, ...own], when: null, note: '' }
  }
  if (!Number.isFinite(N)) return { converges: true, value: null, steps, when: null, note: UNSURE }
  trace.numerical = true
  return { converges: true, value: dec(new D(N).toSignificantDigits(kind === 'slow' ? 9 : 12)), steps, when: null, note: 'No formula was found, so the terms were added with numbers.' }
}
/** A finite sum stays with the calculator's own rule. */
const finiteSum = rules.sum
rules.sum = (f, v, a, b) => {
  if (!b || !isSym(b, 'inf') || v.k !== 'sym' || !isConst(a)) return finiteSum(f, v, a, b)
  const lo = intOf(a)
  if (lo === null) throw new MathError('The limits must be whole numbers')
  const r = infiniteSum(f, v.name, lo)
  if (!r.converges) throw new MathError(`This sum does not converge. ${r.note}`)
  if (!r.value) throw new MathError(r.note, 'unsupported')
  if (r.note) trace.notes.add(r.note)
  return r.value
}
