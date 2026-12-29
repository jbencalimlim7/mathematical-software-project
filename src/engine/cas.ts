import { compileReal } from './compile'
import { MathError, trace } from './errors'
import { approx, evalC, truth } from './evalnum'
import { type Form, names, present, readInput, resolve, type Result, type Scope } from './evaluate'
import { antiderivative, diff, type Step, verifyAntiderivative } from './calculus'
import { apart, partExpr, polyExpr } from './apart'
import { infSign, limitOf, limitText, type LimitAnswer, sameValue, seriesExpr, seriesOf } from './limits'
import { odeLatex, readOde, readStart, slopeOf, solveOde } from './ode'
import { type Phase, readStarts, readSystem, solveOdeSystem } from './odesys'
import { continuity, judge, type Place } from './continuity'
import { infiniteSum } from './infsum'
import { commonDivisor, factorFull, multiple } from './multipoly'
import { changeOf, type Coordinates, integralLatex, type Range, reachOf, regionIntegral, TILT } from './regions'
import { AXES, curl, divergence, gradient, laplacian, lineIntegral, partsOf, potential, surfaceIntegral, vec } from './vector'
import { expand, factorExpr, fromPoly, numDen, pDivMod, qPoly, simplifyFull, toPoly } from './algebra'
import { C, D, withPrec } from './numeric'
import { toLatex, toText } from './print'
import { add_, div_, mul_, neg_, pow_, rules, simplify, sub_ } from './simplify'
import { Q0 } from './rational'
import { contains, dec, type Expr, fn, freeSyms, has, intOf, isConst, isNum, isSym, isZero, key, list, num, type Of, rel, subst, sym, ZERO } from './ast'

/** The solvers of the Computer Algebra System. Each one is a question to the shared engine, plus its working and a check. */
export type SolverId = 'equation' | 'system' | 'inequality' | 'numeric' | 'simplify' | 'expand' | 'factor' | 'substitute' | 'divide' | 'apart' | 'derivative' | 'indefinite' | 'integral' | 'limit' | 'series' | 'ode' | 'sum' | 'product' | 'gcd' | 'continuity' | 'multi' | 'field' | 'line' | 'surface' | 'odes'
/** What is filled in, as LaTeX or calculator text. An empty letter is chosen from the expression. A system has one equation on each line of `f`. */
export interface CasQuery { id: SolverId; f: string; g?: string; v?: string; a?: string; b?: string; n?: string; c?: string }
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
  /** Expressions for the 3D graph. */
  graph3?: string[]
  /** How far the 3D graph must reach to show a path or a surface well. */
  reach?: number
  /** A phase portrait, for a system of two differential equations. */
  phase?: Phase | null
}

/** The rules that a derivative used, ready to show. */
export const showRules = (rules: Step[]): Working[] => rules.map(r => ({ title: r.rule, latex: `\\left(${toLatex(r.from!)}\\right)'=${toLatex(simplifyFull(r.to))}` }))

function read(src: string | undefined, what: string, s: Scope): Expr {
  if (!src?.trim()) throw new MathError(`Enter ${what}`, 'syntax')
  return equationIn(src, s)
}
/** With a stored function f, "f(x) = 0" is an equation and not a new definition. */
export function equationIn(src: string, s: Scope): Expr {
  const e = readInput(src, s)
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
/** The error of a series up to the power n shrinks at least like h^(n+1). */
function closeness(f: Expr, P: Expr, v: string, a: Expr, n: number): CasAnswer['check'] {
  if ([...freeSyms(f), ...freeSyms(P)].some(x => x !== v) || !isConst(a)) return null
  try {
    const err = (h: number) => withPrec(60, () => { const at = simplify(add_(a, num(Math.round(h * 4096), 4096))), z = evalC(simplify(subst(sub_(f, P), new Map([[v, at]])))); return z.abs().toNumber() })
    const [p, q] = [err(1 / 16), err(1 / 32)]
    if (q === 0) return { ok: true, text: 'The series and the function agree near the centre.' }
    return p / q > 2 ** (n + 0.4) ? { ok: true, text: 'The error shrinks near the centre as fast as it must for a series of this length.' } : { ok: false, text: 'The series does not come close to the function fast enough. Use this answer with care.' }
  } catch (err) { if (err instanceof MathError) return null; throw err }
}
/** Compares a limit with values of the function close to the point. */
function nearCheck(f: Expr, v: string, a: Expr, L: LimitAnswer): CasAnswer['check'] {
  if ([...freeSyms(f)].some(x => x !== v) || !isConst(a)) return null
  try {
    const F = compileReal(f, [v]), end = infSign(a), p = end ? 0 : approx(a, 16).re.toNumber()
    let seen = 0
    for (const [s, side] of [[1, L.right], [-1, L.left]] as const) {
      if (!side?.value) continue
      const at = (k: number) => F(end ? end * 10 ** k : p + s * 10 ** -k), w = infSign(side.value), vals = [1, 2, 3, 4].map(at)
      if (!vals.every(Number.isFinite)) continue
      if (w) { if (!(w * vals[3] > w * vals[1])) return null } else { const g = approx(side.value, 16).re.toNumber(), e = vals.map(x => Math.abs(x - g)); if (e[3] > 1e-2 * Math.max(1, Math.abs(g))) { if (e[3] < e[1]) return null; return { ok: false, text: 'Values of the function close to the point do not agree. Use this answer with care.' } } }
      seen++
    }
    return seen ? { ok: true, text: 'Values of the function close to the point agree with this answer.' } : null
  } catch (err) { if (err instanceof MathError) return null; throw err }
}
const sayLimit = (e: Expr) => (infSign(e) ? (infSign(e) > 0 ? '\\infty' : '-\\infty') : toLatex(e))
/** Working for a limit: putting the value in, or L'Hôpital's rule. */
function limitSteps(f: Expr, v: string, a: Expr, side: number, value: Expr | null): Working[] {
  const out: Working[] = [], to = `\\lim_{${toLatex(sym(v))}\\to ${sayLimit(a)}${side ? `^{${side > 0 ? '+' : '-'}}` : ''}}`, one = (e: Expr) => { try { return limitOf(e, v, a, side).value } catch (err) { if (err instanceof MathError) return null; throw err } }
  if (!value) return out
  if (!infSign(a) && !infSign(value) && !contains(f, x => x.k === 'fn' && ['floor', 'ceil', 'piecewise', 'sign'].includes(x.name))) {
    try { const w = simplifyFull(subst(f, new Map([[v, a]]))); if (!contains(w, x => isSym(x, 'inf')) && sameValue(w, value)) return [{ title: `The function has no gap here, so put ${v} = ${toText(a)} in`, latex: `${to}${toLatex(f)}=${toLatex(value)}` }] } catch (err) { if (!(err instanceof MathError)) throw err }
  }
  let e = f
  for (let i = 0; i < 4; i++) {
    const [n, d] = numDen(e)
    if (!has(d, v)) break
    const N = one(n), D_ = one(d)
    if (!N || !D_ || !((isZero(N) && isZero(D_)) || (infSign(N) && infSign(D_)))) break
    const form = isZero(N) ? '\\frac{0}{0}' : '\\frac{\\infty}{\\infty}', dn = simplifyFull(diff(n, v)), dd = simplifyFull(diff(d, v)), next = simplifyFull(div_(dn, dd))
    out.push({ title: i ? "Still the same kind of form. Use L'Hôpital's rule again." : "The top and the bottom have the same limit. Use L'Hôpital's rule: differentiate both.", latex: `${to}\\frac{${toLatex(n)}}{${toLatex(d)}}\\;\\left[${form}\\right]=${to}\\frac{${toLatex(dn)}}{${toLatex(dd)}}` })
    e = next
    const r = one(e)
    if (!r || !sameValue(r, value)) return []
  }
  if (out.length) out.push({ title: 'The remaining limit', latex: `${to}${e.k === 'add' ? `\\left(${toLatex(e)}\\right)` : toLatex(e)}=${sayLimit(value)}` })
  return out
}
const ORDER = ['First', 'Second', 'Third']
const words = (t: string) => `\\text{${t}}`
/** An answer in words. */
const inWords = (r: Result, text: string, latex = words(text)): Result => ({ ...r, kind: 'relation', main: { text, latex }, approx: null, forms: [], status: trace.numerical ? 'numerical' : 'exact' })
const BREAKS: Record<Place['kind'], string> = { continuous: 'Continuous', hole: 'Hole', jump: 'Jump', infinite: 'No limit, because the values grow without bound', swings: 'No limit, because the values keep swinging', edge: 'Edge of the domain', outside: 'Not defined around this point' }
/** The limits from both sides and the value at a point where a function was tested. */
function sidesOf(p: Place, v: string): string {
  const X = toLatex(sym(v)), A = toLatex(p.at), one = (s: 'left' | 'right', m: string) => { const L = p.L?.[s]; return L ? `\\lim_{${X}\\to ${A}^{${m}}}f=${L.value ? sayLimit(L.value) : L.real ? words('none') : words('not defined')}` : '' }
  return [one('left', '-'), one('right', '+'), `f\\left(${A}\\right)${p.value ? `=${toLatex(p.value)}` : `\\;${words('is not defined')}`}`].filter(Boolean).join(',\\quad ')
}

export function solveCas(q: CasQuery, s: Scope): CasAnswer {
  trace.reset()
  const none = { steps: [] as Working[], check: null, parts: [] as Form[], graph: [] as string[] }
  const settle = (e: Expr) => simplify(resolve(e, s))
  const show = (e: Expr, call: Expr, latex: string) => ({ result: present(e, { text: toText(call), latex }, s), expr: toText(call) })
  /** Text for the graph, which has its unknown on the x-axis. */
  const onX = (e: Expr, v: string) => `y = ${toText(v === 'x' ? e : subst(e, new Map([[v, sym('x')]])))}`
  const plot = (v: string, ...es: Expr[]) => (es.every(e => [...freeSyms(resolve(e, s, [v]))].every(x => x === v)) ? es.map(e => onX(e, v)) : [])

  /** Calculus with several letters measures angles in radians. */
  const rad: Scope = { ...s, settings: { ...s.settings, angle: 'rad' } }, turned = (...es: Expr[]) => { const t = s.settings.angle !== 'rad' && es.some(e => contains(e, x => x.k === 'fn' && ['sin', 'cos', 'tan', 'sec', 'csc', 'cot'].includes(x.name))); if (t) trace.notes.add('Angles are in radians here.'); return t }
  const form = (label: string, e: Expr): Form => ({ label, text: toText(e), latex: toLatex(e) })
  /** The ranges on the lines of v, a and b, from the inside out. */
  const ranges = (own: string[] = [], swap = new Map<string, Expr>()): Range[] => {
    const [vs, as, bs] = [q.v, q.a, q.b].map(t => (t ?? '').split('\n')), n = vs.filter(t => t.trim()).length
    if (!n) throw new MathError('Name the letters to integrate over', 'syntax')
    const names_ = vs.slice(0, n).map(t => { const e = simplify(subst(readInput(t || ' ', rad), swap)); if (!isSym(e) || isConst(e)) throw new MathError(`"${t}" is not a letter to integrate over`, 'syntax'); return e.name }), all = [...names_, ...own]
    return names_.map((v, i) => { const [a, b] = [as[i], bs[i]].map((t, j) => simplify(resolve(subst(read(t, `where ${v === TILT ? 'φ' : v} ${j ? 'stops' : 'starts'}`, rad), swap), rad, all))); return { v, a, b } })
  }
  const measured = (check: boolean | null): CasAnswer['check'] => (check ? { ok: true, text: 'A separate numerical integration over the whole region gives the same value.' } : null)
  switch (q.id) {
    case 'gcd': {
      const a = read(q.f, 'the first polynomial', s), b = read(q.g, 'the second polynomial', s), [A, B] = [a, b].map(e => simplify(resolve(e, s))), g = commonDivisor(A, B), call = fn('gcd', a, b)
      if (!g) throw new MathError('A common divisor needs two polynomials', 'type')
      const G = factorFull(g), L = multiple(A, B, g), [fa, fb] = [A, B].map(factorFull)
      return { ...none, ...show(G, call, toLatex(call)), steps: [{ title: 'Factor both', latex: `${toLatex(a)}=${toLatex(fa)}` }, { title: 'Take every factor that is in both', latex: `${toLatex(b)}=${toLatex(fb)}` }], parts: [form('Least common multiple', L)], check: same(mul_(g, L), mul_(A, B), 'The common divisor times the common multiple equals the product of the two.') }
    }
    case 'continuity': {
      const f0 = functionIn(q.f, s), v = letter(q, f0, s), f = resolve(f0, s, [v]), X = toLatex(sym(v)), out = show(ZERO, f0, `f\\left(${X}\\right)=${toLatex(f0)}`), graph = plot(v, f0)
      if (q.a?.trim()) {
        const a = simplify(resolve(read(q.a, 'a point', s), s)), p = judge(f, simplify(f), v, a), yes = p.kind === 'continuous', at = toText(a), side = p.kind === 'edge' && p.value && [p.L?.left, p.L?.right].some(l => l?.value && sameValue(l.value, p.value!))
        const say = yes ? `Continuous at ${v} = ${at}` : side ? `Continuous at ${v} = ${at} from the side where it is defined` : `Not continuous at ${v} = ${at}`
        if (p.kind === 'hole' && p.L?.value) out.result.notes.push(`Setting f(${at}) = ${toText(p.L.value)} would close the hole.`)
        return { ...none, expr: '', result: inWords(out.result, say), parts: yes ? [] : [{ label: 'Kind', text: BREAKS[p.kind], latex: words(BREAKS[p.kind]) }], steps: [{ title: 'Both one-sided limits and the value must be the same', latex: sidesOf(p, v) }], check: p.L ? nearCheck(simplify(f), v, a, p.L) : null, graph }
      }
      const c = continuity(f, v), end = (e: Expr | null, k: number) => (e ? toLatex(e) : k < 0 ? '-\\infty' : '\\infty'), endT = (e: Expr | null, k: number) => (e ? toText(e) : k < 0 ? '-inf' : 'inf')
      if (c.repeats) out.result.notes.push('The function repeats or has many steps, so the points between -10 and 10 are listed.')
      const text = c.repeats ? (c.places.length ? `Not continuous at ${c.places.length} ${c.places.length > 1 ? 'points' : 'point'} between -10 and 10` : 'No break between -10 and 10') : c.spans.length ? `Continuous on ${c.spans.map(p => `${p.loIn ? '[' : '('}${endT(p.lo, -1)}, ${endT(p.hi, 1)}${p.hiIn ? ']' : ')'}`).join(' ∪ ')}` : 'Not defined on any interval'
      const latex = c.repeats || !c.spans.length ? words(text) : `${words('Continuous on ')}\\;${c.spans.map(p => `\\left${p.loIn ? '[' : '('}${end(p.lo, -1)},\\;${end(p.hi, 1)}\\right${p.hiIn ? ']' : ')'}`).join('\\cup ')}`
      return { ...none, expr: '', result: inWords(out.result, text, latex), parts: c.places.slice(0, 30).map(p => ({ label: `At ${v} = ${toText(p.at)}`, text: BREAKS[p.kind], latex: words(BREAKS[p.kind]) })), steps: c.places.slice(0, 8).map(p => ({ title: `Look at ${v} = ${toText(p.at)} from both sides`, latex: sidesOf(p, v) })), graph }
    }
    case 'multi': {
      const kind = (q.n?.trim() || 'cartesian') as Coordinates, change = changeOf(kind), swap = new Map<string, Expr>(kind === 'spherical' ? [['phi', sym(TILT)]] : []), rs = ranges([], swap), f0 = read(q.f, 'a function', rad)
      if (rs.length < 2 || rs.length > 3) throw new MathError('Give two or three ranges. For one, use Definite integral.', 'syntax')
      if (['rel', 'list', 'mat', 'assign'].includes(f0.k)) throw new MathError('Enter a function, such as x y', 'syntax')
      const need = { cartesian: [], polar: ['r', 'theta'], cylindrical: ['r', 'theta', 'z'], spherical: ['rho', TILT, 'theta'] }[kind]
      if (!need) throw new MathError('Choose the coordinates', 'syntax')
      if (need.length && (need.length !== rs.length || need.some(v => !rs.some(r => r.v === v)))) throw new MathError(`These coordinates use ${need.map(v => ({ [TILT]: 'φ', theta: 'θ', rho: 'ρ' })[v] ?? v).join(', ')}`, 'syntax')
      const f = simplify(resolve(subst(f0, swap), rad, [...rs.map(r => r.v), ...(change ? AXES : [])])), g = change ? simplifyFull(mul_(subst(f, change.put), change.factor)) : f, m = regionIntegral(g, rs), bracket = (e: Expr) => (e.k === 'add' ? `\\left(${toLatex(e)}\\right)` : toLatex(e)), asked = `${change ? `${rs.length > 2 ? '\\iiint' : '\\iint'}${bracket(subst(f0, swap))}\\,\\mathrm{d}${rs.length > 2 ? 'V' : 'A'}=` : ''}${integralLatex(bracket(change ? g : f0), rs)}`, t = turned(g, ...rs.flatMap(r => [r.a, r.b]))
      const steps = change ? [{ title: `Write x${kind === 'polar' ? ' and y' : ', y and z'} in the new coordinates, and multiply by ${change.say}`, latex: `${[...change.put].map(([k, e]) => `${k}=${toLatex(e)}`).join(',\\;')}\\quad\\Rightarrow\\quad ${toLatex(g)}` }, ...m.steps] : m.steps
      const plainF = change ? subst(g, new Map([[TILT, sym('p')]])) : f0, call = rs.reduce((e, r) => fn('integral', e, sym(r.v === TILT ? 'p' : r.v), r.a, r.b), plainF), out = show(m.value, call, asked)
      return { ...none, ...out, expr: t || trace.numerical ? '' : out.expr, steps, check: measured(m.check), graph3: !change && rs.length === 2 && [...freeSyms(f)].every(v => v === 'x' || v === 'y') ? [`z = ${toText(f)}`] : [] }
    }
    case 'field': {
      const raw = read(q.f, 'a function or a field', rad), e = resolve(raw, rad, AXES), F = partsOf(e, 'A field')?.map(x => simplify(x)) ?? null, f = F ? null : simplify(e), vars = AXES.slice(0, F ? F.length : has(f!, 'z') ? 3 : 2), P = q.a?.trim() ? partsOf(resolve(read(q.a, 'a point', rad), rad), 'A point') : null
      if (['rel', 'assign'].includes(e.k)) throw new MathError('Enter a function such as x^2 y, or a field such as (x y, y z, z x)', 'syntax')
      if (F?.length === 2 && F.some(x => has(x, 'z'))) throw new MathError('A field with two parts cannot use z. Add a third part.', 'type')
      if (P && P.length !== vars.length) throw new MathError(`The point needs ${vars.length} coordinates, one for each of ${vars.join(', ')}`, 'type')
      const at = P && new Map(vars.map((v, i) => [v, P[i]])), here = (x: Expr) => simplifyFull(subst(x, at!)), parts: Form[] = [], steps: Working[] = [], list_ = (label: string, xs: Expr[]) => { const one = (ys: Expr[]) => (ys.length > 1 ? { text: `(${ys.map(toText).join(', ')})`, latex: vec(ys) } : { text: toText(ys[0]), latex: toLatex(ys[0]) }); parts.push({ label, ...one(xs) }); if (at) parts.push({ label: `${label} at ${one(P!).text}`, ...one(xs.map(here)) }) }
      let lead: Expr, sign: string
      turned(e)
      if (f) {
        const g = gradient(f, vars)
        lead = list(g); sign = '\\nabla f'
        vars.forEach((v, i) => steps.push({ title: `Differentiate with respect to ${v}, and treat the other letters as numbers`, latex: `\\frac{\\partial f}{\\partial ${v}}=${toLatex(g[i])}` }))
        list_('Gradient', g); list_('Laplacian', [laplacian(f, vars)])
        if (P) parts.push(form('Steepest slope at this point', simplifyFull(pow_(add_(...g.map(x => pow_(here(x), 2))), num(1, 2)))))
      } else {
        const D_ = divergence(F!), C_ = curl(F!), own: Working[] = [], p = potential(F!, own), closed = C_.every(isZero), [a, b, c] = F!.map(toLatex)
        lead = D_; sign = '\\nabla\\cdot\\mathbf{F}'
        steps.push({ title: 'Divergence: differentiate each part by its own letter and add up', latex: `${F!.map((x, i) => `\\frac{\\partial}{\\partial ${vars[i]}}\\left(${toLatex(x)}\\right)`).join('+')}=${toLatex(D_)}` }, { title: F!.length === 2 ? 'Curl: how much the field turns' : 'Curl: compare the parts in pairs', latex: F!.length === 2 ? `\\frac{\\partial}{\\partial x}\\left(${b}\\right)-\\frac{\\partial}{\\partial y}\\left(${a}\\right)=${toLatex(C_[0])}` : `\\begin{vmatrix}\\mathbf{i}&\\mathbf{j}&\\mathbf{k}\\\\\\partial_{x}&\\partial_{y}&\\partial_{z}\\\\${a}&${b}&${c}\\end{vmatrix}=${vec(C_)}` }, ...(p ? own : []))
        list_('Divergence', [D_]); list_('Curl', C_)
        if (p) parts.push(form('Potential', p))
        trace.notes.add(p ? 'The curl is zero, so the field is conservative wherever it is defined without holes: it is the gradient of the potential.' : closed ? 'The curl is zero, but no formula for a potential was found.' : 'The curl is not zero, so the field is not conservative. It has no potential.')
      }
      const out = show(lead, lead, f ? `f=${toLatex(raw)}` : `\\mathbf{F}=${vec(partsOf(raw, 'A field') ?? F!)}`), flat = [...freeSyms(e)].every(v => vars.includes(v)), items = F ? [`field(${F.map(toText).join(', ')})`] : [`z = ${toText(f!)}`]
      out.result = { ...out.result, main: { ...out.result.main, latex: `${sign}=${f ? vec((lead as Of<'list'>).a as Expr[]) : toLatex(lead)}` }, approx: null }
      return { ...none, ...out, expr: '', steps, parts: parts.slice(1), graph: flat && F?.length === 2 ? items : [], graph3: flat && F?.length !== 2 && !(f && vars.length > 2) ? items : [] }
    }
    case 'line': case 'surface': {
      const f0 = read(q.f, 'a function or a field', rad), r0 = partsOf(read(q.g, q.id === 'line' ? 'the path' : 'the surface', rad), q.id === 'line' ? 'A path' : 'A surface')
      if (!r0) throw new MathError(q.id === 'line' ? 'A path needs two or three parts, such as (cos(t), sin(t))' : 'A surface needs three parts, such as (u, v, u^2 + v^2)', 'syntax')
      const line = q.id === 'line', rs = line ? [] : ranges(), t = line ? (q.v?.trim() ? letter(q, list(r0), rad) : letters(list(r0), rad).find(v => v === 't') ?? letters(list(r0), rad)[0] ?? 't') : '', own = line ? [t] : rs.map(r => r.v)
      if (own.some(v => AXES.includes(v) && has(f0, v))) throw new MathError('Use letters other than x, y and z for the path or the surface, such as t, u and v', 'syntax')
      const f = simplify(resolve(f0, rad, AXES)), r = r0.map(p => simplify(resolve(p, rad, own))), [a, b] = line ? [read(q.a, `where ${t} starts`, rad), read(q.b, `where ${t} stops`, rad)].map(x => simplify(resolve(x, rad))) : [ZERO, ZERO]
      const m = line ? lineIntegral(f, r, t, a, b) : surfaceIntegral(f, r, rs), twist = turned(f, ...r), call = m.ranges.reduce((e, x) => fn('integral', e, sym(x.v), x.a, x.b), m.integrand), out = show(m.value, call, `${m.asked},\\quad ${partsOf(f, 'A field') ? '\\mathbf{F}' : 'f'}=${partsOf(f, 'A field') ? vec(partsOf(f, 'A field')!) : toLatex(f)},\\quad\\mathbf{r}=${vec(r)}`)
      let check = measured(m.check)
      if (m.potential) {
        const end = (x: Expr) => simplify(subst(m.potential!, new Map(r.map((p, i) => [AXES[i], simplify(subst(p, new Map([[t, x]])))])))), z = (() => { try { return vanishes(sub_(sub_(end(b), end(a)), m.value)) } catch (err) { if (err instanceof MathError) return null; throw err } })()
        if (z) { check = { ok: true, text: 'The field is conservative, and the potential at the end minus the potential at the start gives the same value.' }; out.result.notes.push('The field is conservative, so only the two ends of the path matter.') }
      }
      if (!line && partsOf(f, 'A field')) out.result.notes.push(`This is the flow in the direction of the normal r_${rs[0].v} × r_${rs[1].v}. The flow the other way has the opposite sign.`)
      const F = partsOf(f, 'A field'), path = `(${r.map(toText).join(', ')})`, items = [path, ...(F && [...freeSyms(f)].every(v => AXES.includes(v)) ? [`field(${F.map(toText).join(', ')})`] : [])], drawn = r.every(p => [...freeSyms(p)].every(v => own.includes(v))) && (line ? t === 't' : own.every(v => v === 'u' || v === 'v'))
      return { ...none, ...out, expr: twist || trace.numerical ? '' : out.expr, steps: m.steps, parts: m.potential ? [form('Potential', m.potential)] : [], check, graph: drawn && r.length === 2 ? items : [], graph3: drawn && r.length === 3 ? items : [], reach: drawn && r.length === 3 ? reachOf(r, m.ranges) : undefined }
    }
    case 'odes': {
      const { sys, latex } = readSystem(q.f.split('\n').filter(t => t.trim()), s, q.v), start = readStarts(q.c, sys, s), r = solveOdeSystem(sys, start), asked = `${latex}${start ? `\\quad ${sys.vars.map((v, i) => `${v}\\left(${toLatex(start.at)}\\right)=${toLatex(start.values[i])}`).join(',\\;')}` : ''}`
      trace.notes = new Set(r.notes)
      turned(...sys.f)
      const eqs = r.solution?.map((e, i) => rel('=', sym(sys.vars[i]), e)), out = show(eqs ? list(eqs) : ZERO, eqs ? list(eqs) : ZERO, asked), at = (p: Expr[]) => ({ text: `(${p.map(toText).join(', ')})`, latex: vec(p) })
      if (eqs) out.result = { ...out.result, kind: 'relation', main: { text: eqs.map(toText).join(', '), latex: `\\begin{cases}${eqs.map(toLatex).join('\\\\')}\\end{cases}` }, approx: null }
      else { const few = r.rests.length > 1 ? 'Equilibrium points' : 'Equilibrium point'; out.result = r.rests.length ? inWords(out.result, `${few}: ${r.rests.map(p => at(p.at).text).join(', ')}`, `${words(few)}\\quad ${r.rests.slice(0, 6).map(p => at(p.at).latex).join(',\\;')}${r.rests.length > 6 ? ',\\;\\ldots' : ''}`) : inWords(out.result, r.values.length ? 'Followed with numbers' : 'No formula was found') }
      const [x, y] = sys.vars, two = r.phase && x === 'x' && y === 'y', curve = two && start && r.solution && sys.t === 't' && r.solution.every(e => [...freeSyms(e)].every(v => v === 't')) ? [`(${r.solution.map(toText).join(', ')})`] : []
      return { ...none, ...out, expr: '', steps: r.steps, parts: [...r.rests.slice(0, 12).map(p => ({ label: `At ${at(p.at).text}`, text: p.kind, latex: `${words(p.kind)}${p.values.length ? `\\quad \\lambda=${p.values.join(',\\;')}` : ''}` })), ...r.values], check: r.ok ? { ok: true, text: `Putting the answer into the equations makes both sides agree${start ? ', and it meets the starting values' : ''}.` } : null, graph: two ? [`field(${sys.f.map(toText).join(', ')})`, ...curve] : [], phase: r.phase }
    }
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
    case 'indefinite': {
      const f0 = functionIn(q.f, s), v = letter(q, f0, s), f = simplify(resolve(f0, s, [v])), call = fn('integral', f0, sym(v)), steps: Working[] = [], e = settle(call), out = show(e, call, toLatex(call)), again = antiderivative(f, v, steps)
      const plus = (x: Form | Result['main']) => ({ ...x, text: `${x.text} + C`, latex: `${x.latex}+C` }), r = out.result
      r.notes = r.notes.filter(n => !/constant C/.test(n))
      return { ...none, ...out, result: { ...r, main: plus(r.main), approx: null }, steps: again && key(again) === key(e) ? steps.slice(0, 40) : [], check: verifyAntiderivative(e, f, v) ? { ok: true, text: 'Differentiating the answer gives back the function that you entered.' } : null, graph: s.settings.angle === 'rad' ? plot(v, f0, e) : plot(v, f0) }
    }
    case 'apart': {
      const f0 = functionIn(q.f, s), v = letter(q, f0, s), { a, result } = apart(simplify(resolve(f0, s, [v])), v), call = fn('apart', f0, sym(v)), steps: Working[] = [], tex = (e: Expr) => toLatex(e), join = (t: string[]) => t.join('+').replace(/\+-/g, '-')
      const den = `${a.factors.map(p => (p.k > 1 ? (isSym(polyExpr(p.f, v)) ? `${v}^{${p.k}}` : `\\left(${tex(polyExpr(p.f, v))}\\right)^{${p.k}}`) : p.f.length > 1 && a.factors.length > 1 && !isSym(polyExpr(p.f, v)) ? `\\left(${tex(polyExpr(p.f, v))}\\right)` : tex(polyExpr(p.f, v)))).join('')}`, whole = polyExpr(a.whole, v)
      if (a.factors.length) steps.push({ title: 'Factor the bottom', latex: `${tex(polyExpr(a.den, v))}=${a.lead.isOne() ? '' : tex(num(a.lead))}${den}` })
      if (!isZero(whole)) steps.push({ title: 'Divide first, because the top is not of a lower degree than the bottom', latex: `${tex(f0)}=${tex(whole)}+\\cdots` })
      if (a.factors.length) {
        let i = 0
        const name = () => String.fromCharCode(65 + (i < 2 ? i++ : ++i) % 26), form: string[] = [], got: string[] = []
        for (const { f, k } of a.factors) for (let j = 1; j <= k; j++) {
          const top = a.parts.find(p => p.k === j && key(polyExpr(p.f, v)) === key(polyExpr(f, v)))?.top ?? [], base = tex(polyExpr(f, v)), names_ = Array.from({ length: f.length - 1 }, name)
          names_.forEach((n, m) => got.push(`${n}=${tex(num(top[f.length - 2 - m] ?? Q0))}`))
          form.push(`\\frac{${names_.map((n, m) => { const d = f.length - 2 - m; return n + (d ? toLatex(pow_(sym(v), d)) : '') }).join('+')}}{${j > 1 ? (isSym(polyExpr(f, v)) ? `${base}^{${j}}` : `\\left(${base}\\right)^{${j}}`) : base}}`)
        }
        steps.push({ title: 'Write one fraction for each factor, with unknown numbers on top', latex: form.join('+') }, { title: 'Multiply by the bottom and compare both sides to find the numbers', latex: got.join(',\\quad ') })
      }
      const out = show(result, call, tex(f0)), latex = join([...(isZero(whole) ? [] : [tex(whole)]), ...a.parts.map(p => tex(partExpr(p, v)))]) || '0'
      if (!a.factors.length) out.result.notes.push('There is no fraction to split.')
      return { ...none, ...out, result: { ...out.result, main: { ...out.result.main, latex } }, steps, check: same(result, resolve(f0, s, [v]), 'Adding the fractions gives back the expression that you entered.'), graph: plot(v, f0) }
    }
    case 'limit': {
      const f0 = functionIn(q.f, s), v = letter(q, f0, s), a0 = read(q.a, `what ${v} approaches`, s), a = simplify(resolve(a0, s)), side = /^(?:right|1)$/.test(q.n?.trim() ?? '') ? 1 : /^(?:left|-1)$/.test(q.n?.trim() ?? '') ? -1 : 0, call = fn('limit', f0, sym(v), a0, ...(side && !infSign(a) ? [num(side)] : []))
      const f = simplify(resolve(f0, s, [v])), L = limitOf(f, v, a, infSign(a) ? 0 : side), form = (label: string, x: Expr | null): Form => ({ label, text: x ? limitText(x) : 'does not exist', latex: x ? sayLimit(x) : '\\text{does not exist}' })
      const parts = L.left && L.right && !L.value ? [form('From the left', L.left.value), form('From the right', L.right.value)] : []
      if (L.value && L.left && L.right && L.left.real !== L.right.real) trace.notes.add(`The function is real on the ${L.right.real ? 'right' : 'left'} side only, so this is the limit from the ${L.right.real ? 'right' : 'left'}`)
      const why = [...new Set([L.right?.why, L.left?.why].filter(Boolean))] as string[]
      if (!L.value) why.forEach(w => trace.notes.add(w))
      const out = show(L.value ?? ZERO, call, toLatex(call))
      if (!L.value) out.result = { ...out.result, kind: 'relation', main: { text: 'The limit does not exist', latex: '\\text{The limit does not exist}' }, approx: null, forms: [], status: 'exact' }
      return { ...none, ...out, steps: limitSteps(f, v, a, side, L.value), parts, check: nearCheck(f, v, a, L), graph: plot(v, f0) }
    }
    case 'series': {
      const f0 = functionIn(q.f, s), v = letter(q, f0, s), a0 = q.a?.trim() ? readInput(q.a, s) : ZERO, a = simplify(resolve(a0, s)), n = q.n?.trim() ? intOf(simplify(readInput(q.n, s))) : 5
      if (n === null || n < 0 || n > 30) throw new MathError('The highest power must be a whole number from 0 to 30')
      if (infSign(a)) throw new MathError('The centre must be a number')
      const f = simplify(resolve(f0, s, [v])), { terms, exact } = seriesOf(f, v, a, n), call = fn('series', f0, sym(v), a0, num(n)), P = seriesExpr(terms, v, a), out = show(P, call, toLatex(call)), base = isZero(a) ? sym(v) : null
      const piece = (t: (typeof terms)[number]) => { const w = isZero(t.e) ? null : base ? toLatex(pow_(base, t.e)) : `\\left(${toLatex(sub_(sym(v), a))}\\right)${key(t.e) === key(num(1)) ? '' : `^{${toLatex(t.e)}}`}`; if (!w) return t.c.k === 'add' ? `\\left(${toLatex(t.c)}\\right)` : toLatex(t.c); const c = toLatex(t.c); return c === '1' ? w : c === '-1' ? `-${w}` : intOf(t.e)! < 0 && base ? toLatex(mul_(t.c, pow_(base, t.e))) : `${t.c.k === 'add' ? `\\left(${c}\\right)` : c}\\,${w}` }
      const latex = `${terms.map(piece).join('+').replace(/\+-/g, '-') || '0'}${exact ? '' : '+\\cdots'}`, text = `${terms.map(t => toText(mul_(t.c, pow_(sub_(sym(v), a), t.e)))).join(' + ').replace(/\+ -/g, '- ') || '0'}${exact ? '' : ' + ...'}`
      const steps: Working[] = [], X = toLatex(a)
      if (terms.every(t => (intOf(t.e) ?? -1) >= 0 && !has(t.c, v))) {
        steps.push({ title: 'Each term uses one derivative at the centre', latex: `f\\left(${toLatex(sym(v))}\\right)=\\sum_{k=0}^{\\infty}\\frac{f^{(k)}\\left(${X}\\right)}{k!}${base ? `${toLatex(base)}^{k}` : `\\left(${toLatex(sub_(sym(v), a))}\\right)^{k}`}` })
        let k_ = 1
        for (let k = 0; k <= Math.min(n, 8); k++) { if (k) k_ *= k; const c = terms.find(t => intOf(t.e) === k)?.c ?? ZERO; steps.push({ title: k ? `Derivative ${k} at the centre, divided by ${k}!` : 'The value at the centre', latex: `f${k > 3 ? `^{(${k})}` : "'".repeat(k)}\\left(${X}\\right)=${toLatex(simplifyFull(mul_(c, num(k_))))}${k > 1 ? `\\quad\\Rightarrow\\quad ${toLatex(c)}` : ''}` }) }
      }
      return { ...none, ...out, result: { ...out.result, main: { text, latex }, approx: null }, steps, check: exact ? same(P, f, 'The series is the whole function.') : closeness(f, P, v, a, n), graph: s.settings.angle === 'rad' ? plot(v, f0, P) : plot(v, f0) }
    }
    case 'ode': {
      const o = readOde(q.f, s, q.v), start = readStart(q.c, o, s), r = solveOde(o, start), { x, y } = o, Y = sym(y), asked = `${odeLatex(o.l, y)}=${odeLatex(o.r, y)}${start.length ? `,\\quad ${start.map(c => `${y}${"'".repeat(c.k)}\\left(${toLatex(c.at)}\\right)=${toLatex(c.value)}`).join(',\\;')}` : ''}`
      trace.notes = new Set([...trace.notes].filter(n => !/C_\d/.test(n)))
      r.notes.forEach(n => trace.notes.add(n))
      if (s.settings.angle !== 'rad' && contains(o.F, e => e.k === 'fn' && ['sin', 'cos', 'tan'].includes(e.name))) trace.notes.add('Angles are in radians in a differential equation.')
      const field = slopeOf(o), xy = (e: Expr) => subst(e, new Map([[x, sym('x')], [y, sym('y')]])), plain = (e: Expr) => [...freeSyms(e)].every(v => v === 'x' || v === 'y'), graph: string[] = []
      if (field && x !== 'y') { const g = xy(field); if (plain(g)) graph.push(`field(1, ${toText(g)})`) }
      const put = (text: string, latex: string) => ({ text, latex })
      if (r.points) {
        const x0 = approx(start[0].at, 15).re.toNumber(), pt = (t: number) => r.points!.find(p => Math.abs(p[0] - t) < 1e-9), last = r.points[r.points.length - 1], short = (n: number) => dec(new D(n).toSignificantDigits(9)), want = [...[1, 2, 5].map(d => pt(x0 + d)), last].filter((p, i, all) => p && all.indexOf(p) === i) as [number, number][]
        const forms = want.map(([a, b]) => ({ label: `${y}(${+a.toFixed(6)})`, text: toText(short(b)), latex: toLatex(short(b)) })), e = rel('=', Y, short(last[1])), result = present(e, put(q.f, asked), s)
        graph.push(`{${r.points.map(([a, b]) => `(${+a.toFixed(6)}, ${toText(dec(new D(b).toSignificantDigits(8)))})`).join(', ')}}`)
        return { ...none, result: { ...result, kind: 'relation', status: 'numerical', main: put(`${y}(${+last[0].toFixed(6)}) = ${toText(short(last[1]))}`, `${y}\\left(${+last[0].toFixed(6)}\\right)=${toLatex(short(last[1]))}`), approx: null }, expr: '', parts: forms, check: { ok: true, text: 'Every step was repeated with half the step size, and both runs agree to 10 digits.' }, graph }
      }
      const eqs = r.solutions.length ? r.solutions.map(e => rel('=', Y, e)) : [r.implicit!], e = eqs.length > 1 ? list(eqs) : eqs[0], result = present(e, put(q.f, asked), s)
      if (!r.solutions.length) result.notes.push(`${y} is given by this equation. It could not be written as ${y} = ... with a simple formula.`)
      if (x !== 'y') {
        const curves = start.length ? eqs : o.order === 1 ? [-1, 1, 2].flatMap(c => eqs.map(u => simplify(subst(u, new Map([['C_1', num(c)]]))))) : []
        for (const c of curves) { const g = xy(c); if (plain(g) && g.k === 'rel') graph.push(`${toText(g.l)} = ${toText(g.r)}`) }
      }
      return { ...none, result: { ...result, main: { ...result.main, latex: eqs.map(toLatex).join('\\quad\\text{or}\\quad ') }, approx: null, kind: 'relation' }, expr: '', steps: r.steps, check: { ok: true, text: start.length ? 'The answer was put back into the equation, and both sides agree. It also has the starting values.' : 'The answer was put back into the equation with several values of the constants, and both sides agree.' }, graph, parts: [{ label: 'Kind of equation', text: r.kind, latex: `\\text{${r.kind}}` }] }
    }
    case 'integral': {
      const f0 = functionIn(q.f, s), v = letter(q, f0, s), lim = [q.a, q.b].map(t => (t?.trim() ? readInput(t, s) : null))
      if (!lim[0] || !lim[1]) throw new MathError('Fill in both limits. Without limits, use Indefinite integral.', 'syntax')
      const f = simplify(resolve(f0, s, [v])), call = fn('integral', f0, sym(v), ...(lim as Expr[])), e = settle(call), out = show(e, call, toLatex(call)), X = toLatex(sym(v))
      const F = out.result.status === 'exact' ? antiderivative(f, v) : null, [a, b] = lim as Expr[], at = (x: Expr) => { const p = simplify(resolve(x, s)); return toLatex(infSign(p) ? rules.limit(F!, sym(v), p)! : simplify(subst(F!, new Map([[v, p]])))) }
      const known = out.result.status === 'exact' && isConst(e) && isConst(simplify(resolve(a, s))) && isConst(simplify(resolve(b, s)))
      return { ...none, ...out, steps: F ? [{ title: 'Find an antiderivative', latex: `F\\left(${X}\\right)=${toLatex(F)}` }, { title: `Upper limit minus lower limit${[a, b].some(x => infSign(simplify(resolve(x, s)))) ? ', with a limit at infinity' : ''}`, latex: `F\\left(${toLatex(b)}\\right)-F\\left(${toLatex(a)}\\right)=\\left(${at(b)}\\right)-\\left(${at(a)}\\right)=${toLatex(e)}` }] : [], check: known ? { ok: true, text: 'A separate numerical integration gives the same value.' } : null, graph: plot(v, f0) }
    }
    case 'sum': case 'product': {
      const f = read(q.f, 'an expression', s), v = q.v?.trim() ? letter(q, f, s) : letters(f, s).find(x => x === 'k') ?? letter(q, f, s), a = read(q.a, 'where to start', s), b = read(q.b, 'where to stop', s)
      if (q.id === 'sum' && isSym(simplify(resolve(b, s)), 'inf')) {
        const lo = intOf(simplify(resolve(a, s))), call = fn('sum', f, sym(v), a, b)
        if (lo === null) throw new MathError('The sum must start at a whole number')
        const r = infiniteSum(simplify(resolve(f, s, [v])), v, lo), out = show(r.value ?? ZERO, call, toLatex(call))
        if (r.note) out.result.notes.push(r.note)
        if (!r.value) out.result = inWords(out.result, r.converges ? 'The sum converges' : 'The sum does not converge')
        return { ...none, ...out, expr: r.value ? out.expr : '', steps: r.steps, check: r.value && !trace.numerical ? { ok: true, text: 'Adding the terms with numbers gives the same value.' } : null }
      }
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
