import { compileReal } from './compile'
import { MathError, trace } from './errors'
import { approx, evalC, truth } from './evalnum'
import { type Form, names, present, readInput, resolve, type Result, type Scope } from './evaluate'
import { antiderivative, diff, type Step } from './calculus'
import { expand, factorExpr, fromPoly, numDen, pDivMod, qPoly, simplifyFull, toPoly } from './algebra'
import { C, D, withPrec } from './numeric'
import { toLatex, toText } from './print'
import { add_, mul_, neg_, pow_, simplify, sub_ } from './simplify'
import { Q0 } from './rational'
import { contains, type Expr, fn, freeSyms, has, intOf, isConst, isNum, isSym, isZero, key, list, num, type Of, rel, subst, sym, ZERO } from './ast'

/** The solvers of the Computer Algebra System. Each one is a question to the shared engine, plus its working and a check. */
export type SolverId = 'equation' | 'system' | 'inequality' | 'numeric' | 'simplify' | 'expand' | 'factor' | 'substitute' | 'divide' | 'derivative' | 'integral' | 'sum' | 'product'
/** What is filled in, as LaTeX or calculator text. An empty letter is chosen from the expression. A system has one equation on each line of `f`. */
export interface CasQuery { id: SolverId; f: string; g?: string; v?: string; a?: string; b?: string; n?: string }
export interface Working { title: string; latex: string }
export interface CasAnswer {
  result: Result
  /** The same question as calculator text. */
  expr: string
  steps: Working[]
  /** How the answer was tested. Null when no independent test exists. */
  check: { ok: boolean; text: string } | null
  /** Named parts of the answer, such as a quotient and a remainder. */
  parts: Form[]
  /** Expressions that show the question on the 2D graph. */
  graph: string[]
}

/** The rules that a derivative used, ready to show. */
export const showRules = (rules: Step[]): Working[] => rules.map(r => ({ title: r.rule, latex: `\\left(${toLatex(r.from!)}\\right)'=${toLatex(simplifyFull(r.to))}` }))

function read(src: string | undefined, what: string, s: Scope): Expr {
  if (!src?.trim()) throw new MathError(`Enter ${what}`, 'syntax')
  const e = readInput(src, s)
  // With a stored function f, "f(x) = 0" is an equation and not a new definition.
  return e.k === 'assign' && e.params && Object.hasOwn(s.fns, e.name) && !/:=|coloneq/.test(src) ? rel('=', fn(e.name, ...e.params.map(sym)), e.value) : e
}
/** The function in "y = x^2", "f(x) = x^2" or "x^2". */
function functionIn(src: string, s: Scope): Expr {
  if (!src.trim()) throw new MathError('Enter a function', 'syntax')
  const e = readInput(src, s), f = e.k === 'assign' && e.params ? e.value : e.k === 'rel' && e.op === '=' && isSym(e.l, 'y') ? e.r : e
  if (f.k === 'rel' || f.k === 'list' || f.k === 'assign') throw new MathError('Enter a function, such as x^2 sin(x)', 'syntax')
  return f
}
/** The letters of an expression, with the likely unknown first: x, then letters without a stored value. */
function letters(e: Expr, s: Scope): string[] {
  const known = new Set(names(s).vars), rank = (v: string) => (v === 'x' ? 0 : known.has(v) ? 2 : 1)
  return [...freeSyms(e)].filter(v => v !== 'Ans' && v !== 'PreAns').sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1))
}
function letter(q: CasQuery, e: Expr, s: Scope): string {
  const t = q.v?.trim()
  if (!t) return letters(e, s)[0] ?? 'x'
  const v = readInput(t, s)
  if (!isSym(v) || !freeSyms(v).size) throw new MathError(`"${t}" is not a letter that can be the unknown`, 'syntax')
  return v.name
}
const sides = (e: Expr): [Expr, Expr] => (e.k === 'rel' ? [e.l, e.r] : [e, ZERO])

/** Is e zero? Exactly where that can be shown, otherwise at test values. Null when it cannot be evaluated. */
function vanishes(e: Expr): boolean | null {
  e = simplify(e)
  if (isZero(e)) return true
  try { if (isZero(expand(e))) return true } catch { /* tested with numbers below */ }
  const vars = [...freeSyms(e)], tol = contains(e, x => x.k === 'dec') ? 1e-8 : 1e-25
  let seen = 0
  for (let t = 0; t < 4; t++) {
    try {
      const size = withPrec(45, () => evalC(e, new Map(vars.map((v, i) => [v, new C(new D(0.7391 + 0.618 * i + 0.417 * t))]))).abs())
      if (size.gt(tol)) return false
      seen++
    } catch (err) { if (!(err instanceof MathError)) throw err }
    if (!vars.length) break
  }
  return seen ? true : null
}
/** Puts solutions back into equations written as f = 0. A rounded root passes when the exact root is within rounding of it. */
function backIn(fs: Expr[], solutions: Map<string, Expr>[], what: string): CasAnswer['check'] {
  if (!solutions.length) return null
  let rounded = false
  for (const m of solutions) for (const f of fs) {
    const r = simplify(subst(f, m))
    if (contains(r, x => x.k === 'dec')) {
      rounded = true
      const size = approx(r, 15).abs().toNumber(), slope = m.size === 1 ? (() => { const [[v, c]] = [...m]; try { return approx(simplify(subst(diff(f, v), m)), 15).abs().toNumber() / Math.max(1, approx(c, 15).abs().toNumber()) } catch { return 1 } })() : 1
      if (size > 1e-8 * Math.max(1, slope)) return { ok: false, text: `Putting ${[...m].map(([k, v]) => `${k} = ${toText(v)}`).join(', ')} back in leaves a difference of ${size.toExponential(1)}. Use this answer with care.` }
    } else { const z = vanishes(r); if (z === null) return null; if (!z) return { ok: false, text: 'A solution did not check when it was put back in. Use this answer with care.' } }
  }
  return { ok: true, text: `${solutions.length > 1 ? 'Every solution was' : 'The solution was'} put back into the ${what}, and both sides agree${rounded ? ' within rounding' : ''}.` }
}
const same = (a: Expr, b: Expr, yes: string): CasAnswer['check'] => { const z = vanishes(sub_(a, b)); return z === null ? null : z ? { ok: true, text: yes } : { ok: false, text: 'The check did not agree. Use this answer with care.' } }

/** Working for a polynomial equation, or for one that becomes a polynomial when the denominators are cleared. */
function equationSteps(l: Expr, r: Expr, v: string, solutions: Expr[]): Working[] {
  const out: Working[] = [], put = (title: string, latex: string) => out.push({ title, latex }), X = sym(v), tex = toLatex
  let f = expand(sub_(l, r))
  const [n, d] = numDen(simplify(sub_(l, r)))
  if (has(d, v)) { f = expand(n); put('Multiply by the common denominator, which must not be zero', `${tex(f)}=0,\\quad ${tex(d)}\\ne 0`) }
  else if (!isZero(simplify(r))) put('Move everything to one side', `${tex(f)}=0`)
  const p = toPoly(f, v)
  if (!p || p.length < 2) return []
  const answers = () => { if (solutions.length) put(solutions.length > 1 ? 'The solutions' : 'The solution', solutions.map(s => `${tex(X)}=${tex(s)}`).join(',\\quad ')) }
  if (p.length === 2) {
    const c = neg_(p[0])
    if (!isZero(p[0])) put('Keep the unknown on the left', `${tex(mul_(p[1], X))}=${tex(c)}`)
    if (!(isNum(p[1]) && p[1].v.isOne())) put(`Divide both sides by the number in front of ${v}`, `${tex(X)}=\\frac{${tex(c)}}{${tex(p[1])}}`)
    answers()
    return out
  }
  const factored = qPoly(p) ? factorExpr(f) : f, parts = (factored.k === 'mul' ? factored.a : [factored]).map(x => (x.k === 'pow' && intOf(x.e) ? x.b : x)).filter(x => has(x, v))
  if (key(factored) !== key(f)) {
    put('Factor', `${tex(factored)}=0`)
    put('A product is zero when one of its factors is zero', parts.map(x => `${tex(x)}=0`).join('\\quad\\text{or}\\quad '))
  }
  // The formula is shown for the first factor that needs it.
  const quad = parts.map(x => toPoly(x, v)).find(c => c?.length === 3)
  if (quad) {
    const [c, b, a] = quad, D_ = simplifyFull(sub_(pow_(b, 2), mul_(num(4), a, c)))
    put('Quadratic formula', `${tex(X)}=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a},\\quad a=${tex(a)},\\;b=${tex(b)},\\;c=${tex(c)}`)
    put(isNum(D_) ? (D_.v.sign() < 0 ? 'The discriminant is negative, so the solutions are complex' : D_.v.isZero() ? 'The discriminant is zero, so there is one repeated solution' : 'The discriminant is positive, so there are two real solutions') : 'The discriminant', `b^2-4ac=${tex(D_)}`)
  }
  answers()
  return out
}
/** Compares a derivative with the slope measured from values of the function. */
function slopeCheck(f: Expr, d: Expr, v: string): CasAnswer['check'] {
  if ([...freeSyms(f), ...freeSyms(d)].some(x => x !== v)) return null
  let seen = 0
  try {
    const F = compileReal(f, [v]), G = compileReal(d, [v])
    for (const t of [0.37, 0.83, 1.41, 2.23, 3.19, -0.61, -1.73]) {
      const s = (h: number) => (F(t + h) - F(t - h)) / (2 * h), m = (4 * s(5e-4) - s(1e-3)) / 3, g = G(t)
      if (!Number.isFinite(m) || !Number.isFinite(g) || Math.abs(g) > 1e6) continue
      if (Math.abs(m - g) > 1e-5 * Math.max(1, Math.abs(g))) return { ok: false, text: `The measured slope at ${v} = ${t} is different. Use this answer with care.` }
      seen++
    }
  } catch (err) { if (err instanceof MathError) return null; throw err }
  return seen > 1 ? { ok: true, text: `The answer matches the slope measured from the function at ${seen} test values.` } : null
}
const ORDER = ['First', 'Second', 'Third']

export function solveCas(q: CasQuery, s: Scope): CasAnswer {
  trace.reset()
  const none = { steps: [] as Working[], check: null, parts: [] as Form[], graph: [] as string[] }
  const settle = (e: Expr) => simplify(resolve(e, s))
  const show = (e: Expr, call: Expr, latex: string) => ({ result: present(e, { text: toText(call), latex }, s), expr: toText(call) })
  /** Text for the graph, which has its unknown on the x-axis. */
  const onX = (e: Expr, v: string) => `y = ${toText(v === 'x' ? e : subst(e, new Map([[v, sym('x')]])))}`
  const plot = (v: string, ...es: Expr[]) => (es.every(e => [...freeSyms(resolve(e, s, [v]))].every(x => x === v)) ? es.map(e => onX(e, v)) : [])

  switch (q.id) {
    case 'equation': case 'numeric': {
      const raw = read(q.f, 'an equation', s)
      if (raw.k === 'list' || raw.k === 'assign') throw new MathError('Enter one equation. For several at once, use System of equations.', 'syntax')
      if (raw.k === 'rel' && raw.op !== '=') throw new MathError('This is an inequality. Use the Inequality solver.', 'syntax')
      const v = letter(q, raw, s), [l, r] = sides(raw), eq = rel('=', l, r), start = q.id === 'numeric' ? read(q.a?.trim() ? q.a : '1', 'a starting value', s) : null
      if (!freeSyms(raw).has(v)) throw new MathError(`There is no ${v} in this equation`, 'syntax')
      const call = start ? fn('nsolve', eq, sym(v), start) : fn('solve', eq, sym(v)), e = settle(call)
      const out = show(start ? rel('=', sym(v), e) : e, call, toLatex(eq)), at = (x: Expr) => resolve(x, s, [v]), L = at(l), R = at(r)
      const sols = start ? [e] : e.k === 'list' ? e.a.map(x => (x as Of<'rel'>).r) : []
      return { ...none, ...out, steps: start || e.k !== 'list' ? [] : equationSteps(L, R, v, sols), check: backIn([sub_(L, R)], sols.map(x => new Map([[v, x]])), 'equation'), graph: plot(v, l, r) }
    }
    case 'inequality': {
      const raw = read(q.f, 'an inequality', s)
      if (raw.k !== 'rel' || raw.op === '=') throw new MathError('Enter an inequality with <, >, ≤ or ≥', 'syntax')
      const v = letter(q, raw, s), call = fn('solve', raw, sym(v)), e = settle(call), out = show(e, call, toLatex(raw)), ask = resolve(raw, s, [v])
      const holds = (c: Expr, t: Expr) => { try { return withPrec(25, () => truth(subst(c, new Map([[v, t]])))) ?? false } catch (err) { if (err instanceof MathError) return false; throw err } }
      let ok = true, n = 0
      for (let i = -40; i <= 40; i++, n++) { const t = num(i * 137 + 1, 500); if (holds(ask, t) !== (e.k === 'list' ? false : holds(e, t))) { ok = false; break } }
      return { ...none, ...out, check: ok ? { ok, text: `The answer and the inequality agree at ${n} test values between -11 and 11.` } : { ok, text: 'The answer and the inequality differ at a test value. Use this answer with care.' }, graph: plot(v, raw.l, raw.r) }
    }
    case 'system': {
      const eqs = q.f.split('\n').filter(t => t.trim()).map(t => readInput(t, s))
      if (eqs.length < 2) throw new MathError('Enter at least two equations', 'syntax')
      if (eqs.some(e => e.k !== 'rel' || e.op !== '=')) throw new MathError('Each line needs an equation with an = sign', 'syntax')
      const all = list(eqs), vars = q.v?.trim() ? q.v.split(/[\s,;]+/).filter(Boolean).map(v => letter({ ...q, v }, all, s)) : letters(all, s).filter(v => !Object.hasOwn(s.vars, v)).sort()
      if (!vars.length) throw new MathError('There is no unknown letter in these equations. Name the unknowns.', 'syntax')
      const call = fn('solve', all, list(vars.map(sym))), e = settle(call), out = show(e, call, `\\begin{cases}${eqs.map(toLatex).join('\\\\')}\\end{cases}`)
      const one = (x: Expr) => new Map((x as Of<'list'>).a.map(y => [toText((y as Of<'rel'>).l), (y as Of<'rel'>).r])), sets = e.k !== 'list' || !e.a.length ? [] : e.a[0].k === 'list' ? e.a.map(one) : [one(e)]
      return { ...none, ...out, check: backIn(eqs.map(x => sub_(...sides(resolve(x, s, vars)))), sets, 'equations'), graph: vars.length === 2 && vars.includes('x') && vars.includes('y') ? eqs.map(toText) : [] }
    }
    case 'simplify': case 'expand': case 'factor': {
      const raw = read(q.f, 'an expression', s), call = fn(q.id, raw), e = settle(call), whole = resolve(raw, s), v = letters(raw, s)[0]
      const scalar = !contains(whole, x => ['mat', 'list', 'rel', 'assign'].includes(x.k))
      return { ...none, ...show(e, call, toLatex(raw)), check: scalar ? same(e, whole, 'The answer equals the expression that you entered.') : null, graph: scalar && v ? plot(v, raw) : [] }
    }
    case 'substitute': {
      const raw = read(q.f, 'an expression', s), v = letter(q, raw, s), a = read(q.a, `what replaces ${v}`, s)
      if (!freeSyms(raw).has(v)) throw new MathError(`There is no ${v} in this expression`, 'syntax')
      const put = subst(raw, new Map([[v, a]]))
      return { ...none, ...show(simplifyFull(settle(put)), put, `\\left.${toLatex(raw)}\\right|_{${toLatex(sym(v))}=${toLatex(a)}}`), steps: [{ title: `Write ${toText(a)} in place of ${v}`, latex: toLatex(put) }] }
    }
    case 'divide': {
      const a = read(q.f, 'the polynomial to divide', s), b = read(q.g, 'the polynomial to divide by', s), v = letter(q, list([a, b]), s), X = sym(v)
      const poly = (e: Expr, what: string) => { const p = qPoly(toPoly(simplify(resolve(e, s, [v])), v)); if (!p) throw new MathError(`The ${what} must be a polynomial in ${v} with numbers in front of the powers`, 'type'); return p }
      const n = poly(a, 'first expression'), d = poly(b, 'divisor'), [Q_, R_] = pDivMod(n, d), back = (p: typeof n) => fromPoly(p.map(c => num(c)), X), quotient = back(Q_), remainder = back(R_), divisor = back(d)
      const steps: Working[] = []
      let left = n
      for (let i = Q_.length - 1; i >= 0; i--) {
        if (Q_[i].isZero()) continue
        const t = back(Q_.map((c, j) => (j === i ? c : Q0))), next = Q_.map((c, j) => (j >= i ? c : Q0))
        const rest = expand(sub_(back(n), mul_(back(next), divisor)))
        if (steps.length < 40) steps.push({ title: `Divide the leading terms, then subtract ${toText(t)} times the divisor`, latex: `\\left(${toLatex(back(left))}\\right)-\\left(${toLatex(t)}\\right)\\left(${toLatex(divisor)}\\right)=${toLatex(rest)}` })
        left = qPoly(toPoly(rest, v)) ?? left
      }
      const e = add_(quotient, mul_(remainder, pow_(divisor, -1))), form = (label: string, x: Expr): Form => ({ label, text: toText(x), latex: toLatex(x) })
      return { ...none, ...show(e, { k: 'div', n: a, d: b }, `\\frac{${toLatex(a)}}{${toLatex(b)}}`), steps, parts: [form('Quotient', quotient), form('Remainder', remainder)], check: same(add_(mul_(quotient, divisor), remainder), back(n), 'Quotient times divisor plus remainder gives back the first polynomial.') }
    }
    case 'derivative': {
      const f0 = functionIn(q.f, s), v = letter(q, f0, s), k = q.n?.trim() ? intOf(simplify(readInput(q.n, s))) : 1, a = q.a?.trim() ? readInput(q.a, s) : null
      if (k === null || k < 1 || k > 20) throw new MathError('The order must be a whole number from 1 to 20')
      const f = simplify(resolve(f0, s, [v])), rules: Step[] = [], X = toLatex(sym(v)), all: Expr[] = [f]
      for (let i = 0; i < k; i++) all.push(simplifyFull(diff(all[i], v, k === 1 ? rules : undefined)))
      const order = k > 1 ? [num(k)] : [], d = all[k], call = a ? fn('diffat', k > 1 ? fn('diff', f0, sym(v), ...(k > 2 ? [num(k - 1)] : [])) : f0, sym(v), a) : fn('diff', f0, sym(v), ...order), e = a ? settle(call) : d
      const steps = k === 1 ? showRules(rules) : all.slice(1).map((x, i) => ({ title: `${ORDER[i] ?? `${i + 1}th`} derivative`, latex: `f^{(${i + 1})}\\left(${X}\\right)=${toLatex(x)}` }))
      if (a) steps.push({ title: `Put ${v} = ${toText(a)} into the derivative`, latex: `${toLatex(d)}\\;\\Big|_{${X}=${toLatex(a)}}=${toLatex(e)}` })
      return { ...none, ...show(e, call, toLatex(call)), steps, check: slopeCheck(all[k - 1], d, v), graph: plot(v, f0, fn('diff', f0, sym(v), ...order)) }
    }
    case 'integral': {
      const f0 = functionIn(q.f, s), v = letter(q, f0, s), lim = [q.a, q.b].map(t => (t?.trim() ? readInput(t, s) : null))
      if (!lim[0] !== !lim[1]) throw new MathError('Fill in both limits, or leave both empty', 'syntax')
      const f = simplify(resolve(f0, s, [v])), definite = !!lim[0], call = fn('integral', f0, sym(v), ...(definite ? (lim as Expr[]) : [])), e = settle(call), out = show(e, call, toLatex(call)), X = toLatex(sym(v))
      if (!definite) return { ...none, ...out, check: same(diff(e, v), f, 'Differentiating the answer gives back the function that you entered.'), graph: s.settings.angle === 'rad' ? plot(v, f0, e) : plot(v, f0) }
      const F = out.result.status === 'exact' ? antiderivative(f, v) : null, [a, b] = lim as Expr[], at = (x: Expr) => toLatex(simplify(subst(F!, new Map([[v, simplify(resolve(x, s))]]))))
      const known = out.result.status === 'exact' && isConst(e) && isConst(simplify(resolve(a, s))) && isConst(simplify(resolve(b, s)))
      return { ...none, ...out, steps: F ? [{ title: 'Find an antiderivative', latex: `F\\left(${X}\\right)=${toLatex(F)}` }, { title: 'Upper limit minus lower limit', latex: `F\\left(${toLatex(b)}\\right)-F\\left(${toLatex(a)}\\right)=\\left(${at(b)}\\right)-\\left(${at(a)}\\right)=${toLatex(e)}` }] : [], check: known ? { ok: true, text: 'A separate numerical integration gives the same value.' } : null, graph: plot(v, f0) }
    }
    case 'sum': case 'product': {
      const f = read(q.f, 'an expression', s), v = q.v?.trim() ? letter(q, f, s) : letters(f, s).find(x => x === 'k') ?? letter(q, f, s), a = read(q.a, 'where to start', s), b = read(q.b, 'where to stop', s)
      const call = fn(q.id === 'sum' ? 'sum' : 'prod', f, sym(v), a, b), e = settle(call), [lo, hi] = [a, b].map(x => intOf(simplify(resolve(x, s)))), steps: Working[] = []
      if (lo !== null && hi !== null && hi >= lo) {
        const term = (i: number) => { const t = toLatex(simplify(subst(resolve(f, s, [v]), new Map([[v, num(i)]])))); return q.id === 'product' || t[0] === '-' ? `\\left(${t}\\right)` : t }, n = hi - lo + 1, many = n > 7
        const terms = Array.from({ length: many ? 4 : n }, (_, i) => term(lo + i)), sign = q.id === 'sum' ? '+' : '\\cdot '
        steps.push({ title: `Write out the ${n} terms`, latex: many ? [...terms, '\\cdots', term(hi)].join(sign) : terms.join(sign) })
      }
      return { ...none, ...show(e, call, toLatex(call)), steps }
    }
  }
}
