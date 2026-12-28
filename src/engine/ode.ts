import { compileReal } from './compile'
import { MathError, trace } from './errors'
import { cancel, expand, isZeroExpr, numDen, simplifyFull, toPoly } from './algebra'
import { antiderivative, diff, verifyAntiderivative } from './calculus'
import { readInput, resolve, type Scope } from './evaluate'
import { signOf } from './integrate'
import { parse } from './parser'
import { toLatex, toText } from './print'
import { add_, div_, fn_, mul_, neg_, parts, pow_, simplify, sub_ } from './simplify'
import { polyRoots, solveEquation, solveSystem } from './solve'
import { contains, E, type Expr, freeSyms, HALF, has, intOf, isConst, isFn, isNum, isZero, key, mapChildren, nodeCount, num, type Of, ONE, rel, subst, sym, TWO, ZERO } from './ast'


/**
 * Ordinary differential equations. The equation is read as F(x, y, y', y'', …) = 0, where the k-th derivative is the
 * letter y_9k. Each method returns the family of solutions, and only a family that passes `fits` is used.
 */
export interface OdeStep { title: string; latex: string }
export interface Ode { F: Expr; l: Expr; r: Expr; x: string; y: string; order: number }
export interface Start { k: number; at: Expr; value: Expr }
export interface OdeAnswer {
  kind: string
  /** Explicit solutions y = …, or an equation between x and y when y cannot be isolated. */
  solutions: Expr[]; implicit: Expr | null
  /** Values followed step by step, when no formula was found. */
  points: [number, number][] | null
  steps: OdeStep[]; notes: string[]; ok: boolean
}
const d_ = (y: string, k: number) => (k ? `${y}_9${k}` : y)
const MAX = 6

/** Rewrites primes and dy/dx, in calculator text or LaTeX, as the letters that stand for the derivatives. With `many`, several unknowns are allowed and collected there. */
export function plain(src: string, many?: Set<string>): { text: string; y: string | null; x: string | null } {
  let t = src.replace(/\\(?:mathrm|operatorname|differentialD)\s*(?:\{\s*d\s*\}|(?![a-zA-Z{]))/g, 'd').replace(/\\d?frac/g, '\\frac').replace(/[′’]/g, "'").replace(/″/g, "''").replace(/\\left|\\right/g, '').replace(/\\[,;:! ]/g, ' ')
  // The editor writes y'' as y^{\prime}^{\prime}, so all primes in a row are counted together
  t = t.replace(/(?:\s*\^\s*(?:\{\s*(?:(?:\\prime|\\doubleprime|')\s*)+\}|\\prime(?![a-zA-Z])|\\doubleprime(?![a-zA-Z])))+/g, p => "'".repeat((p.match(/\\prime|'/g) ?? []).length + 2 * (p.match(/\\doubleprime/g) ?? []).length))
  let y: string | null = null, x: string | null = null
  const put = (f: string, k: number, v?: string) => { if (k > MAX) throw new MathError(`Derivatives up to the order ${MAX} are supported`); if (many) many.add(f); else if (y && y !== f) throw new MathError('Only one unknown function can be solved for at a time', 'unsupported'); y = f; if (v) { if (x && x !== v) throw new MathError('All derivatives must be taken with respect to the same letter', 'syntax'); x = v } return ` ${d_(f, k)} ` }
  t = t.replace(/\\frac\s*\{\s*d\s*(?:\^\s*\{?\s*(\d)\s*\}?)?\s*([a-zA-Z])\s*\}\s*\{\s*d\s*([a-zA-Z])\s*(?:\^\s*\{?\s*(\d)\s*\}?)?\s*\}/g, (_, n, f, v) => put(f, Number(n ?? 1), v))
  t = t.replace(/\(?\bd(?:\^\{?(\d)\}?)?\s?([a-zA-Z])\s*\/\s*d([a-zA-Z])(?:\^\{?(\d)\}?)?(?![a-zA-Z])\)?/g, (m, n, f, v) => { const s = put(f, Number(n ?? 1), v); return `${m[0] === '(' && !m.endsWith(')') ? '(' : ''}${s}${m[0] !== '(' && m.endsWith(')') ? ')' : ''}` })
  t = t.replace(/([a-zA-Z])\s*\^\s*\{?\s*\(\s*(\d)\s*\)\s*\}?/g, (_, f, n) => put(f, Number(n)))
  t = t.replace(/([a-zA-Z])\s*('+|")/g, (_, f, p) => put(f, p === '"' ? 2 : p.length))
  if (/'|"|\\(?:double)?prime/.test(t)) throw new MathError("A prime can only follow the unknown function, as in y'", 'syntax')
  const own = (f: string) => { t = t.replace(new RegExp(`(?<![a-zA-Z])(${f}(?:_9\\d)?)\\s*\\(\\s*([a-zA-Z])\\s*\\)`, 'g'), (all, w, v) => { if (many?.has(v)) return all; x ??= v; return ` ${w} ` }).replace(new RegExp(`${f}_9(\\d)`, 'g'), /[\\{]/.test(src) ? `${f}_{9$1}` : `${f}_9$1`) }
  if (many) many.forEach(own)
  else if (y) own(y)
  return { text: t, y, x }
}
export function readOde(src: string, s: Scope, letter?: string): Ode {
  if (!src.trim()) throw new MathError("Enter a differential equation, such as y' = x y", 'syntax')
  const { text, y, x: seen } = plain(src)
  if (!y) throw new MathError("There is no derivative in this equation. Write it as y' or dy/dx.", 'syntax')
  // The letters of the equation keep their meaning, also when they have a stored value
  const own: Scope = { ...s, settings: { ...s.settings, angle: 'rad' }, vars: Object.fromEntries(Object.entries(s.vars).filter(([k]) => k !== y && k !== 'x')) }, e = readInput(text, own)
  if (e.k !== 'rel' || e.op !== '=') throw new MathError("Enter an equation with an = sign, such as y' + 2y = x", 'syntax')
  const letters = [...freeSyms(e)].filter(v => v !== y && !v.startsWith(`${y}_9`)), x = letter?.trim() || seen || (y !== 'x' && letters.includes('x') ? 'x' : letters.includes('t') || y === 'x' ? 't' : 'x')
  if (!/^[a-zA-Z](_\w+)?$/.test(x) || x === y) throw new MathError(`"${x}" cannot be the letter that ${y} depends on`, 'syntax')
  const bound = [x, y, ...Array.from({ length: MAX }, (_, i) => d_(y, i + 1))], [l, r] = [e.l, e.r].map(p => simplify(resolve(p, own, bound))), F = simplify(sub_(l, r))
  let order = 0
  for (let k = 1; k <= MAX; k++) if (has(F, d_(y, k))) order = k
  if (!order) throw new MathError('The derivative cancels, so this is not a differential equation')
  return { F, l, r, x, y, order }
}
/** LaTeX with primes in place of the letters for the derivatives. */
export const odeLatex = (e: Expr, y: string) => primes(toLatex(e), y)
const primes = (latex: string, y: string) => latex.replace(new RegExp(`(?<![a-zA-Z\\\\])${y}_\\{9(\\d)\\}(\\^)?`, 'g'), (_, k, p) => { const t = +k > 3 ? `${y}^{(${k})}` : `${y}${"'".repeat(+k)}`; return p ? `\\left(${t}\\right)^` : t })
export const odeText = (e: Expr, y: string) => toText(e).replace(new RegExp(`${y}_9(\\d)`, 'g'), (_, k) => (+k > 3 ? `${y}^(${k})` : `${y}${"'".repeat(+k)}`))
/** An equation in calculator text as LaTeX, with primes. */
export function odeTypeset(src: string, known: { vars: string[]; fns: string[] }): string { const all = new Set<string>(), { text } = plain(src, all); return [...all].reduce(primes, toLatex(parse(text, known))) }
/** Starting values such as "y(0) = 1, y'(0) = 0". */
export function readStart(src: string | undefined, o: Ode, s: Scope): Start[] {
  if (!src?.trim()) return []
  const flat = src.replace(/\\left|\\right/g, '').replace(/[′’]/g, "'").replace(/\\prime/g, "'").replace(/\^\s*\{\s*('+)\s*\}/g, '$1'), out: Start[] = []
  let depth = 0, cur = ''
  const pieces: string[] = []
  for (const c of flat.replace(/\band\b/g, ',')) { if ('([{'.includes(c)) depth++; if (')]}'.includes(c)) depth--; if ((c === ',' || c === ';' || c === '\n') && !depth) { pieces.push(cur); cur = '' } else cur += c }
  for (const p of [...pieces, cur].map(t => t.trim()).filter(Boolean)) {
    const m = new RegExp(`^${o.y}\\s*('*)\\s*\\((.+?)\\)\\s*=\\s*(.+)$`).exec(p)
    if (!m) throw new MathError(`Write a starting value as ${o.y}(0) = 1. "${p}" could not be read.`, 'syntax')
    const [at, value] = [m[2], m[3]].map(t => simplify(resolve(readInput(t, s), s)))
    out.push({ k: m[1].length, at, value })
  }
  if (out.length !== o.order) throw new MathError(`This equation has the order ${o.order}, so it needs ${o.order} starting value${o.order > 1 ? `s, such as ${o.y}(0) = 1, ${o.y}'(0) = 0` : `, such as ${o.y}(0) = 1`}`)
  if (out.some(c => c.k >= o.order)) throw new MathError(`A starting value can use derivatives below the order ${o.order} only`)
  return out
}

const C = (i: number) => sym(`C_${i}`), isC = (v: string) => /^C_\d$/.test(v)
const bars = (e: Expr): Expr => (isFn(e, 'abs') && !isConst(e) ? bars(e.a[0]) : mapChildren(e, bars))
/** Removes |…| inside ln, which only changes a constant factor. */
const noBars = (e: Expr) => simplify(bars(e))
const none = (m = 'No method for this equation applies') => new MathError(m, 'unsupported')
function integral(f: Expr, x: string): Expr { const F = antiderivative(simplifyFull(f), x); if (!F || !verifyAntiderivative(F, simplifyFull(f), x)) throw none('An integral in the method has no formula'); return F }

interface Found { kind: string; ys: Expr[]; implicit?: Expr; steps: OdeStep[]; notes?: string[] }

class Solver {
  steps: OdeStep[] = []
  notes: string[] = []
  readonly X: Expr; readonly Y: Expr
  constructor(readonly o: Ode) { this.X = sym(o.x); this.Y = sym(o.y) }
  say(title: string, latex: string) { this.steps.push({ title, latex }) }
  tex(e: Expr) { return odeLatex(e, this.o.y) }
  found(kind: string, ys: Expr[], implicit?: Expr): Found { return { kind, ys, implicit, steps: this.steps, notes: this.notes } }

  /** a_n y^(n) + … + a_0 y = g, or null when the equation is not linear in y. */
  linear(): { a: Expr[]; g: Expr } | null {
    const { F, y, order } = this.o, all = Array.from({ length: order + 1 }, (_, k) => d_(y, k)), zero = new Map(all.map(v => [v, ZERO as Expr]))
    const a = all.map(v => simplifyFull(diff(F, v)))
    return a.some(c => all.some(v => has(c, v))) ? null : { a, g: simplifyFull(neg_(simplify(subst(F, zero)))) }
  }
  // ------------------------------------------------------------- first order
  firstLinear(): Found | null {
    const L = this.linear()
    if (!L) return null
    const { x, y } = this.o, p = simplifyFull(div_(L.a[0], L.a[1])), q = simplifyFull(div_(L.g, L.a[1])), Dy = sym(d_(y, 1))
    this.say('Write the equation as y\' + p y = q', `${this.tex(simplify(add_(Dy, mul_(p, this.Y))))}=${toLatex(q)}`)
    const { v, mu } = this.factorOut(p, q, x)
    const ans = simplifyFull(expand(mul_(add_(v, C(1)), pow_(mu, -1))))
    this.say(`Divide by the integrating factor`, `${y}=${toLatex(ans)}`)
    return this.found('First order, linear', [ans])
  }
  factorOut(p: Expr, q: Expr, x: string): { v: Expr; mu: Expr } {
    const P = noBars(integral(p, x)), mu = simplifyFull(pow_(E, P)), X = toLatex(sym(x))
    this.say('The integrating factor is e to the integral of p', `\\mu=e^{\\int ${toLatex(p)}\\,d${X}}=${toLatex(mu)}`)
    const f = simplifyFull(mul_(mu, q)), v = integral(f, x)
    this.say('The left side is now one derivative. Integrate both sides.', `${toLatex(mu)}\\,${this.o.y}=\\int ${toLatex(f)}\\,d${X}=${toLatex(add_(v, C(1)))}`)
    return { v, mu }
  }
  /** y' = f(x, y) */
  slopes(): Expr[] {
    const v = d_(this.o.y, 1), p = toPoly(this.o.F, v)
    if (p?.length === 2) return [simplifyFull(neg_(div_(p[0], p[1])))]
    return solveEquation(this.o.F, v).map(simplifyFull)
  }
  bernoulli(f: Expr): Found | null {
    const { x, y } = this.o, e = expand(f), groups = new Map<string, { n: Expr; c: Expr }>()
    for (const t of e.k === 'add' ? e.a : [e]) {
      let n: Expr = ZERO, c: Expr = ONE
      for (const u of t.k === 'mul' ? t.a : [t]) { if (!has(u, y)) c = mul_(c, u); else if (u.k === 'sym') n = add_(n, ONE); else if (u.k === 'pow' && key(u.b) === key(this.Y) && isConst(u.e)) n = add_(n, u.e); else return null }
      const g = groups.get(key(n)); groups.set(key(n), { n, c: add_(g?.c ?? ZERO, c) })
    }
    const one = groups.get(key(ONE)), other = [...groups.values()].filter(g => key(g.n) !== key(ONE))
    if (!one || other.length !== 1 || isZero(other[0].n)) return null
    const n = other[0].n, m = sub_(ONE, n), p = simplify(neg_(mul_(m, one.c))), q = simplify(mul_(m, other[0].c)), V = 'v'
    this.say(`This is a Bernoulli equation. Substitute v = ${toText(pow_(this.Y, m))}, which makes it linear.`, `v'+\\left(${toLatex(p)}\\right)v=${toLatex(q)}`)
    const keep = this.o.y, r = (() => { (this.o as { y: string }).y = V; try { return this.factorOut(p, q, x) } finally { (this.o as { y: string }).y = keep } })()
    const v = simplifyFull(expand(mul_(add_(r.v, C(1)), pow_(r.mu, -1)))), k = simplify(pow_(m, -1)), base = simplifyFull(pow_(v, k)), even = isNum(m) && m.v.isInt() && m.v.n % 2n === 0n
    const ys = even ? [base, simplify(neg_(base))] : [base]
    this.say(`Go back to ${y}`, `${toLatex(pow_(this.Y, m))}=${toLatex(v)}`)
    if (isNum(n) && n.v.sign() > 0) this.notes.push(`${y} = 0 is also a solution.`)
    return this.found('Bernoulli', ys)
  }
  /** Splits f into g(x)·h(y). */
  split(f: Expr): { g: Expr; h: Expr } | null {
    const { x, y } = this.o
    for (const y0 of [ZERO, ONE, TWO, HALF, num(3)]) for (const x0 of [ZERO, ONE, TWO, HALF, num(3)]) {
      try {
        const g = simplifyFull(subst(f, new Map([[y, y0]]))), h0 = simplify(subst(f, new Map([[x, x0]]))), c = simplifyFull(subst(g, new Map([[x, x0]])))
        if (isZeroExpr(c) || contains(add_(g, h0, c), e => e.k === 'sym' && e.name === 'inf')) continue
        const h = simplifyFull(div_(h0, c))
        return isZeroExpr(sub_(f, mul_(g, h))) ? { g, h } : null
      } catch (err) { if (!(err instanceof MathError)) throw err }
    }
    return null
  }
  /** Solves H(y) = G(x) + C for y. */
  isolate(H: Expr, G: Expr, y: string): { ys: Expr[]; implicit: Expr } {
    const c = C(1), terms = H.k === 'add' ? H.a : [H], logs = terms.map(t => { const fs = t.k === 'mul' ? t.a : [t], l = fs.find(u => isFn(u, 'ln')) as Of<'fn'> | undefined, k = l && mul_(...fs.filter(u => u !== l)); return l && !has(k!, y) && !has(k!, this.o.x) ? { k: k!, u: noBars(l.a[0]) } : null })
    const left = sym(y), ln = fnInverse(H, y)
    if (logs.every(Boolean)) {
      // c·(ln u - ln v) = G + C becomes u/v = C·e^(G/c)
      const size = (e: Expr) => (isNum(e) ? Math.abs(e.v.toNumber()) : 1), k = [...logs].sort((p, q) => size(p!.k) - size(q!.k))[0]!.k, U = simplifyFull(mul_(...logs.map(l => pow_(l!.u, div_(l!.k, k))))), R = simplifyFull(mul_(c, noBars(pow_(E, noBars(div_(G, k)))))), implicit = rel('=', U, R)
      this.say(`Take the exponential of both sides. The constant becomes a factor.`, `${toLatex(U)}=${toLatex(R)}`)
      return { ys: key(U) === key(left) ? [R] : this.tryFor(implicit, y), implicit }
    }
    if (ln) {
      const R = simplify(add_(simplifyFull(expand(div_(G, ln.k))), c)), implicit = rel('=', ln.inner, R)
      return { ys: ln.solve ? ln.solve(R).flatMap(r => (key(ln.arg) === key(left) ? [r] : this.tryFor(rel('=', ln.arg, r), y))) : this.tryFor(implicit, y), implicit }
    }
    const implicit = rel('=', H, add_(G, c))
    return { ys: this.tryFor(implicit, y), implicit }
  }
  tryFor(eq: Expr, y: string): Expr[] { try { const r = solveEquation(eq, y); return r.length <= 4 && !r.some(s => contains(s, e => e.k === 'dec')) ? r.map(tidyRoot) : [] } catch (err) { if (err instanceof MathError) return []; throw err } }
  separable(f: Expr): Found | null {
    const s = this.split(f)
    if (!s || !has(s.h, this.o.y)) return null
    const { x, y } = this.o, X = toLatex(this.X), h1 = simplifyFull(pow_(s.h, -1))
    this.say(`Separate the letters: ${y} on the left, ${x} on the right`, `${toLatex(h1)}\\,d${y}=${toLatex(s.g)}\\,d${X}`)
    const H = integral(h1, y), G = integral(s.g, x)
    this.say('Integrate both sides', `${toLatex(H)}=${toLatex(G)}+C`)
    const { ys, implicit } = this.isolate(H, G, y)
    this.constant(s.h, ys)
    if (ys.length) this.say(`Solve for ${y}`, ys.map(v => `${y}=${toLatex(v)}`).join(',\\quad '))
    return this.found('Separable', ys, implicit)
  }
  /** Constant solutions are lost when the letters are separated. */
  constant(h: Expr, ys: Expr[]) {
    const y = this.o.y
    let zeros: Expr[] = []
    try { zeros = solveEquation(h, y).filter(z => isConst(z) && !contains(z, e => e.k === 'dec' || (e.k === 'sym' && e.name === 'i'))) } catch (err) { if (!(err instanceof MathError)) throw err }
    const lost = zeros.filter(z => !ys.some(v => { try { return isZeroExpr(sub_(subst(v, new Map([['C_1', ZERO]])), z)) } catch { return false } })).slice(0, 4)
    if (lost.length) this.notes.push(`${lost.map(z => `${y} = ${toText(z)}`).join(' and ')} ${lost.length > 1 ? 'are also solutions' : 'is also a solution'}.`)
  }
  homogeneous(f: Expr): Found | null {
    const { x, y } = this.o, v = sym('v'), full = simplify(subst(f, new Map([[y, mul_(v, this.X)]]))), g = short(subst(full, new Map([[x, ONE]]))), h = short(sub_(g, v))
    if (!has(g, 'v')) return null
    const X = toLatex(this.X)
    if (isZero(h) || !isZeroExpr(sub_(full, g))) return null
    this.say(`The right side depends on ${y}/${x} only. Substitute ${y} = v ${x}.`, `v+${X}\\,v'=${toLatex(g)}`)
    const h1 = simplifyFull(pow_(h, -1)), H = integral(h1, 'v'), G = fn_('ln', fn_('abs', this.X))
    this.say('Separate the letters and integrate both sides', `\\int ${toLatex(h1)}\\,dv=\\int \\frac{1}{${X}}\\,d${X}\\quad\\Rightarrow\\quad ${toLatex(H)}=${toLatex(G)}+C`)
    const { ys, implicit } = this.isolate(H, G, 'v'), back = ys.map(r => simplifyFull(mul_(this.X, r)))
    this.say(`Put ${y}/${x} back in place of v`, back.length ? back.map(r => `${y}=${toLatex(r)}`).join(',\\quad ') : toLatex(subst(implicit, new Map([['v', div_(this.Y, this.X)]]))))
    return this.found('Homogeneous', back, simplify(subst(implicit, new Map([['v', div_(this.Y, this.X)]]))))
  }
  /** y' = φ(kx + y) */
  shifted(f: Expr): Found | null {
    const { x, y } = this.o, fy = simplify(diff(f, y))
    if (isZero(fy)) return null
    const k = simplifyFull(div_(diff(f, x), fy))
    if (!isConst(k) || isZero(k)) return null
    const u = sym('u'), h = simplifyFull(add_(k, subst(f, new Map<string, Expr>([[x, ZERO], [y, u]])))), w = add_(mul_(k, this.X), this.Y)
    if (!has(h, 'u')) return null
    this.say(`Substitute u = ${toText(w)}`, `u'=${toLatex(h)}`)
    const h1 = simplifyFull(pow_(h, -1)), H = integral(h1, 'u')
    this.say('Separate the letters and integrate both sides', `${toLatex(H)}=${toLatex(this.X)}+C`)
    const { ys, implicit } = this.isolate(H, this.X, 'u'), back = ys.map(r => simplify(sub_(r, mul_(k, this.X))))
    if (back.length) this.say(`Go back to ${y}`, back.map(r => `${y}=${toLatex(r)}`).join(',\\quad '))
    return this.found('Substitution of a sum', back, simplify(subst(implicit, new Map([['u', w]]))))
  }
  exact(f: Expr): Found | null {
    const { F, x, y } = this.o, p = toPoly(F, d_(y, 1)), [n, d] = numDen(f), X = toLatex(this.X), forms: [Expr, Expr][] = [...(p?.length === 2 ? [[p[0], p[1]] as [Expr, Expr]] : []), [neg_(n), d]]
    for (const [M0, N0] of forms) {
      let M = simplify(M0), N = simplify(N0)
      const gap = simplifyFull(sub_(diff(M, y), diff(N, x)))
      if (!isZeroExpr(gap)) {
        const a = simplifyFull(div_(gap, N)), b = simplifyFull(neg_(div_(gap, M))), one = !has(a, y) ? ([a, x] as const) : !has(b, x) ? ([b, y] as const) : null
        if (!one) continue
        let mu: Expr
        try { mu = simplifyFull(pow_(E, noBars(integral(one[0], one[1])))) } catch (err) { if (err instanceof MathError) continue; throw err }
        this.say('Multiply by an integrating factor to make the equation exact', `\\mu=${toLatex(mu)}`)
        M = simplifyFull(expand(mul_(mu, M))); N = simplifyFull(expand(mul_(mu, N)))
        if (!isZeroExpr(sub_(diff(M, y), diff(N, x)))) { this.steps.pop(); continue }
      }
      this.say('The equation is exact: M dx + N dy = 0 with ∂M/∂y = ∂N/∂x', `M=${toLatex(M)},\\quad N=${toLatex(N)}`)
      const A = integral(M, x), rest = simplifyFull(expand(sub_(N, diff(A, y))))
      if (has(rest, x)) continue
      const Psi = simplifyFull(add_(A, isZero(rest) ? ZERO : integral(rest, y))), implicit = rel('=', Psi, C(1))
      this.say(`Find the function whose derivatives are M and N. It stays constant.`, `\\int M\\,d${X}+\\cdots=${toLatex(Psi)}=C_{1}`)
      const ys = nodeCount(Psi) < 40 && (toPoly(Psi, y)?.length ?? 9) <= 3 ? this.tryFor(implicit, y) : []
      return this.found('Exact', ys, implicit)
    }
    return null
  }

  // ------------------------------------------------------------- higher order
  /** Constant coefficients: characteristic equation, then one particular solution. `t` is the independent letter. */
  constant_(a: Expr[], g: Expr, t: string, show = true): Expr {
    const n = a.length - 1, T = sym(t), r = sym('r'), name = this.o.y, say = (h: string, l: string) => { if (show) this.say(h, l) }
    const poly = add_(...a.map((c, k) => mul_(c, pow_(r, k)))), roots = this.roots(a)
    say(`Put ${name} = e^(r ${t}) into the equation without its right side`, `${toLatex(poly)}=0\\quad\\Rightarrow\\quad r=${roots.map(q => `${toLatex(q.b ? add_(q.a, mul_(q.b, sym('i'))) : q.a)}${q.k > 1 ? `\\;(\\times ${q.k})` : ''}${q.b ? `,\\;${toLatex(sub_(q.a, mul_(q.b, sym('i'))))}` : ''}`).join(',\\;')}`)
    const basis: Expr[] = []
    for (const q of roots) for (let j = 0; j < q.k; j++) { const e = mul_(pow_(T, j), pow_(E, mul_(q.a, T))); if (q.b) basis.push(mul_(e, fn_('cos', mul_(q.b, T))), mul_(e, fn_('sin', mul_(q.b, T)))); else basis.push(e) }
    const home = add_(...basis.map((b, i) => mul_(C(i + 1), b)))
    say(isZero(g) ? 'Each root gives one part of the solution' : 'The solution without the right side', `${name}${isZero(g) ? '' : '_{h}'}=${toLatex(home)}`)
    if (isZero(g)) return home
    let yp: Expr = ZERO
    const eg = expand(g), left: Expr[] = [], trials = new Map<string, { al: Expr; be: Expr; deg: number; g: Expr }>()
    for (const term of eg.k === 'add' ? eg.a : [eg]) {
      const w = this.shape(term, t)
      if (!w) { left.push(term); continue }
      const id = `${key(w.al)}|${key(w.be)}`, old = trials.get(id)
      trials.set(id, { al: w.al, be: w.be, deg: Math.max(w.deg, old?.deg ?? 0), g: add_(old?.g ?? ZERO, term) })
    }
    for (const w of trials.values()) {
      const m = roots.find(q => isZeroExpr(sub_(q.a, w.al)) && (isZero(w.be) ? !q.b : !!q.b && (isZeroExpr(sub_(q.b, w.be)) || isZeroExpr(add_(q.b, w.be)))))?.k ?? 0
      const names: string[] = [], coef = (p: string) => add_(...Array.from({ length: w.deg + 1 }, (_, j) => { names.push(`${p}_${j}`); return mul_(sym(`${p}_${j}`), pow_(T, j + m)) }))
      const ex = pow_(E, mul_(w.al, T)), co = fn_('cos', mul_(w.be, T)), si = fn_('sin', mul_(w.be, T)), trial = isZero(w.be) ? mul_(coef('a'), ex) : mul_(ex, add_(mul_(coef('a'), co), mul_(coef('b'), si)))
      let dk = trial, sum = mul_(a[0], trial)
      for (let k = 1; k <= n; k++) { dk = simplify(diff(dk, t)); sum = add_(sum, mul_(a[k], dk)) }
      const flat = expand(simplify(subst(mapFns(simplify(expand(mul_(sub_(sum, w.g), pow_(ex, -1)))), co, si), new Map())))
      const eqs: Expr[] = [], P = toPoly(flat, 'c_') ?? []
      for (const u of P) for (const v of toPoly(expand(u), 's_') ?? []) for (const z of toPoly(expand(v), t) ?? [sym(t)]) if (!isZero(z)) eqs.push(z)
      if (!P.length || eqs.some(e => has(e, t))) { left.push(w.g); continue }
      const sol = solveSystem(eqs, names)
      if (sol.kind !== 'unique') { left.push(w.g); continue }
      const part = simplifyFull(subst(trial, sol.solutions[0]))
      say(`Try the same kind of function as the right side${m ? `, times ${t}${m > 1 ? `^${m}` : ''} because it is already in the solution` : ''}`, `${name}_{p}=${toLatex(trial)}\\quad\\Rightarrow\\quad ${name}_{p}=${toLatex(part)}`)
      yp = add_(yp, part)
    }
    if (left.length) yp = add_(yp, this.variation(basis, a[n], add_(...left), t, say))
    return add_(home, yp)
  }
  /** y_p = -y1 ∫ y2 g / W + y2 ∫ y1 g / W */
  variation(basis: Expr[], lead: Expr, g: Expr, t: string, say: (h: string, l: string) => void): Expr {
    if (basis.length !== 2) throw none()
    const [p, q] = basis, W = simplifyFull(sub_(mul_(p, diff(q, t)), mul_(q, diff(p, t)))), f = div_(g, mul_(W, lead))
    const I = (b: Expr) => integral(simplifyFull(mul_(b, f)), t), yp = simplifyFull(expand(sub_(mul_(q, I(p)), mul_(p, I(q)))))
    say('Variation of parameters, with the Wronskian W of the two solutions', `W=${toLatex(W)},\\quad ${this.o.y}_{p}=${toLatex(yp)}`)
    return yp
  }
  roots(a: Expr[]): { a: Expr; b: Expr | null; k: number }[] {
    if (a.length === 3 && !a.every(isConst)) {
      const [c, b, l] = a, D_ = simplifyFull(sub_(pow_(b, 2), mul_(num(4), l, c))), h = simplifyFull(div_(neg_(b), mul_(TWO, l)))
      if (isZeroExpr(D_)) return [{ a: h, b: null, k: 2 }]
      const s = signOf(D_), w = simplifyFull(div_(noBars(pow_(s > 0 ? D_ : neg_(D_), HALF)), mul_(TWO, l)))
      return s > 0 ? [{ a: simplify(add_(h, w)), b: null, k: 1 }, { a: simplify(sub_(h, w)), b: null, k: 1 }] : [{ a: h, b: w, k: 1 }]
    }
    const out: { a: Expr; b: Expr | null; k: number }[] = []
    for (const { root, k } of polyRoots(a)) {
      const z = parts(simplify(expand(root)))
      if (!z) throw none()
      if (isZeroExpr(z[1])) out.push({ a: z[0], b: null, k }); else if (signOf(z[1]) > 0) out.push({ a: z[0], b: z[1], k })
    }
    return out
  }
  /** Reads c·t^n·e^(αt)·cos(βt) or sin(βt). */
  shape(term: Expr, t: string): { deg: number; al: Expr; be: Expr } | null {
    let deg = 0, al: Expr = ZERO, be: Expr = ZERO
    const rate = (e: Expr) => { const p = toPoly(e, t); return p && p.length === 2 ? p : null }
    for (const u of term.k === 'mul' ? term.a : [term]) {
      if (!has(u, t)) continue
      const n = key(u) === key(sym(t)) ? 1 : u.k === 'pow' && key(u.b) === key(sym(t)) ? intOf(u.e) : null
      if (n !== null) { if (n < 0) return null; deg += n; continue }
      if (u.k === 'pow' && !has(u.b, t)) { const p = rate(u.e); if (!p) return null; al = add_(al, mul_(p[1], fn_('ln', u.b))); continue }
      if ((isFn(u, 'sin') || isFn(u, 'cos')) && isZero(be)) { const p = rate(u.a[0]); if (!p || !isZero(p[0])) return null; be = p[1]; continue }
      return null
    }
    return { deg, al, be }
  }
  higherLinear(): Found | null {
    const L = this.linear()
    if (!L) return null
    const { x, y } = this.o, n = this.o.order
    let a = L.a.map(c => simplifyFull(div_(c, L.a[n]))), g = simplifyFull(div_(L.g, L.a[n]))
    if (a.every(c => !has(c, x))) {
      // Whole coefficients are kept as they were entered
      if (L.a.every(c => !has(c, x))) { a = L.a; g = L.g }
      const e = simplify(this.constant_(a, isZeroExpr(g) ? ZERO : g, x))
      if (!isZero(g)) this.say('Add the two parts', `${y}=${toLatex(e)}`)
      return this.found('Linear with constant coefficients', [e])
    }
    const c = a.map((v, k) => simplifyFull(mul_(v, pow_(this.X, n - k))))
    if (c.every(v => !has(v, x))) {
      // With x = e^t, the operator x^k d^k/dx^k is D(D-1)…(D-k+1)
      const t = x === 't' ? 's' : 't', T = sym(t), poly = c.map((v, k) => { let p: Expr = v; for (let j = 0; j < k; j++) p = mul_(p, sub_(sym('r'), num(j))); return p }), b = toPoly(expand(add_(...poly)), 'r')!
      const rhs = simplifyFull(subst(mul_(g, pow_(this.X, n)), new Map([[x, pow_(E, T)]])))
      this.say(`This is a Cauchy-Euler equation. Substitute ${x} = e^${t}, which gives constant coefficients.`, `${this.tex(add_(...b.map((v, k) => mul_(v, sym(d_(y, k))))))}=${toLatex(rhs)}`)
      const e = simplifyFull(subst(simplify(this.constant_(b, isZeroExpr(rhs) ? ZERO : rhs, t)), new Map([[t, fn_('ln', this.X)]])))
      this.say(`Go back to ${x}`, `${y}=${toLatex(e)}`)
      if (contains(e, u => isFn(u, 'ln'))) this.notes.push(`This is the solution for ${x} > 0.`)
      return this.found('Cauchy-Euler', [e])
    }
    return null
  }
  /** Without y itself, u = y' lowers the order by one. */
  lower(): Found | null {
    const { F, x, y, order } = this.o
    if (has(F, y)) return null
    const u = 'u', G = simplify(subst(F, new Map(Array.from({ length: order }, (_, i) => [d_(y, i + 1), sym(d_(u, i))])))), inner = new Solver({ F: G, l: G, r: ZERO, x, y: u, order: order - 1 })
    this.say(`${y} itself does not appear. Substitute u = ${y}', which lowers the order by one.`, `${odeLatex(G, u)}=0`)
    const r = inner.any()
    if (!r?.ys.length) return null
    this.steps.push(...r.steps)
    const ys = r.ys.map(v => simplify(add_(integral(v, x), C(order))))
    this.say(`Integrate u to get ${y}`, ys.map(v => `${y}=${toLatex(v)}`).join(',\\quad '))
    return this.found('Reduction of order', ys)
  }

  /** Runs one method, and keeps its answer only when that answer satisfies the equation. */
  attempt(f: () => Found | null): Found | null {
    this.steps = []; this.notes = []
    const old = new Set(trace.notes)
    try {
      const r = f()
      if (r && (r.ys.length || r.implicit)) { if (fits(this.o, r)) return r; if (r.ys.length && r.implicit && fits(this.o, { ...r, ys: [] })) return { ...r, ys: [], steps: r.steps.filter(s => !/^(Solve for|Go back)/.test(s.title)) } }
    } catch (err) { if (!(err instanceof MathError)) throw err }
    trace.notes = old
    return null
  }
  any(): Found | null {
    const attempt = (f: () => Found | null) => this.attempt(f)
    if (this.o.order > 1) return attempt(() => this.higherLinear()) ?? attempt(() => this.lower())
    const first = attempt(() => this.firstLinear())
    if (first) return first
    let fs: Expr[]
    try { fs = this.slopes() } catch (err) { if (err instanceof MathError) return null; throw err }
    const all = fs.slice(0, 3).map(f => {
      const own: Ode = { ...this.o, F: simplify(sub_(sym(d_(this.o.y, 1)), f)) }, methods: ((s: Solver) => Found | null)[] = [s => (fs.length > 1 ? s.firstLinear() : null), s => s.separable(f), s => s.bernoulli(f), s => s.homogeneous(f), s => s.shifted(f)]
      let best: Found | null = null
      const size = (r: Found) => nodeCount(r.implicit!), better = (r: Found | null) => { if (r && (!best || size(r) < size(best))) best = r }
      for (const m of methods) { const s = new Solver(own); let r = s.attempt(() => m(s)); if (fs.length > 1 && !r?.ys.length) { const w = new Solver(this.o); r = w.attempt(() => { const q = new Solver(own); return m(q) }) ?? r } if (r?.ys.length) return r; better(r) }
      const e = new Solver(this.o), r = fs.length > 1 ? null : e.attempt(() => e.exact(f))
      if (r?.ys.length) return r
      better(r)
      return best
    })
    if (!all.length || all.some(r => !r)) return null
    if (all.length === 1) return all[0]
    if (all.some(r => !r!.ys.length)) return null
    const D1 = d_(this.o.y, 1)
    return { kind: all[0]!.kind, ys: [...new Map(all.flatMap(r => r!.ys).map(v => [key(v), v])).values()], steps: [{ title: `Solve for ${this.o.y}'`, latex: fs.map(f => `${odeLatex(sym(D1), this.o.y)}=${toLatex(f)}`).join('\\quad\\text{or}\\quad ') }, ...all.flatMap(r => r!.steps)], notes: [...new Set(all.flatMap(r => r!.notes ?? []))] }
  }
}
const mapFns = (e: Expr, co: Expr, si: Expr): Expr => { const a = key(co), b = key(si), go = (y: Expr): Expr => { const k = key(y); return k === a ? sym('c_') : k === b ? sym('s_') : mapChildren(y, go) }; return simplify(go(e)) }
/** Cancels common factors of a quotient. */
const short = (e: Expr): Expr => { const y = simplifyFull(e); try { const z = cancel(y); return nodeCount(z) < nodeCount(y) ? z : y } catch (err) { if (err instanceof MathError) return y; throw err } }
/** Reads k·f(u) where f has a simple inverse. */
function fnInverse(H: Expr, y: string): { k: Expr; inner: Expr; arg: Expr; solve?: (r: Expr) => Expr[] } | null {
  const fs = H.k === 'mul' ? H.a : [H], v = fs.filter(u => has(u, y))
  if (H.k === 'add' || v.length !== 1) return null
  const k = simplify(mul_(...fs.filter(u => !has(u, y)), ONE)), u = v[0], INV: Record<string, string> = { atan: 'tan', asin: 'sin', acos: 'cos', asinh: 'sinh', atanh: 'tanh', tan: 'atan', sinh: 'asinh', tanh: 'atanh', coth: 'acoth', csch: 'acsch', acoth: 'coth', acsch: 'csch' }
  if (u.k === 'fn' && INV[u.name]) return { k, inner: u, arg: u.a[0], solve: r => [fn_(INV[u.name], r)] }
  return { k, inner: u, arg: u }
}
/** sqrt(4x + 8C)/2 as sqrt(x + 2C). */
function tidyRoot(e: Expr): Expr {
  const go = (t: Expr): Expr => {
    if (t.k === 'add') return add_(...t.a.map(go))
    if (t.k !== 'mul') return mapChildren(t, go)
    const c = t.a.find(isNum), r = t.a.find(f => f.k === 'pow' && isNum(f.e) && f.e.v.d === 2n && f.e.v.n === 1n && f.b.k === 'add') as Of<'pow'> | undefined
    if (!c || !r) return mapChildren(t, go)
    const s = c.v.sign() < 0 ? -1 : 1
    return { k: 'mul', a: [...(s < 0 ? [num(-1)] : []), ...t.a.filter(f => f !== c && f !== r), pow_(expand(mul_(r.b, pow_(c, 2))), HALF)] }
  }
  return simplify(go(e))
}

const SAMPLES = [0.31, 0.77, 1.23, 1.91, 2.63, -0.47, -1.37, -2.21, 3.71], CS = [[0.83, 1.29, 0.57, 1.71, 0.39, 1.13], [-0.61, 0.47, -1.19, 0.91, 1.37, -0.29], [2.7, -1.6, 0.8, -0.7, 1.1, 0.6]]
/** Puts a family of solutions into the equation at many points, with several values of the constants. */
function fits(o: Ode, r: Found): boolean {
  // The sign of an expression such as c^2 - 4km depends on the letters, so other values are tried when the first ones give nothing real
  for (const f of [(i: number) => num(7 + 4 * i, 5), (i: number) => num(9 - 2 * i, 4), (i: number) => (i % 2 ? num(1, 3 + i) : num(5 + i))]) { const z = fitsAt(o, r, f); if (z !== null) return z }
  return false
}
function fitsAt(o: Ode, r: Found, value: (i: number) => Expr): boolean | null {
  const others = new Set([...freeSyms(o.F), ...r.ys.flatMap(y => [...freeSyms(y)]), ...(r.implicit ? freeSyms(r.implicit) : [])].filter(v => v !== o.x && v !== o.y && !v.startsWith(`${o.y}_9`) && !isC(v)))
  const fixed = [...others].map((v, i): [string, Expr] => [v, value(i)]), F = compileReal(simplify(subst(o.F, new Map(fixed))), [o.x, ...Array.from({ length: o.order + 1 }, (_, k) => d_(o.y, k))])
  for (const y of r.ys) {
    let seen = 0
    for (const cs of CS) {
      const at = new Map([...fixed, ...cs.map((c, i): [string, Expr] => [`C_${i + 1}`, num(Math.round(c * 100), 100)])]), all: Expr[] = [simplify(subst(y, at))]
      for (let k = 1; k <= o.order; k++) all.push(simplify(diff(all[k - 1], o.x)))
      const f = all.map(e => compileReal(e, [o.x]))
      for (const p of SAMPLES) {
        const v = f.map(g => g(p)), size = Math.max(1, ...v.map(Math.abs))
        if (!v.every(Number.isFinite) || size > 1e6) continue
        const z = F(p, ...v)
        if (!Number.isFinite(z)) continue
        // How far the equation moves for a tiny change shows how large rounding errors can be
        const wobble = Math.max(...v.map((_, i) => Math.abs(F(p, ...v.map((c, j) => (i === j ? c + 1e-7 * Math.max(1, Math.abs(c)) : c))) - z)).filter(Number.isFinite), 0)
        if (Math.abs(z) > 1e-7 * size + wobble) return false
        seen++
      }
    }
    if (seen < 4) return null
  }
  if (r.implicit?.k === 'rel') {
    if (o.order !== 1) return r.ys.length > 0
    const c = r.implicit, P = simplify(subst(sub_(c.l, c.r), new Map([...fixed, ['C_1', ZERO]]))), byC = simplify(diff(sub_(c.l, c.r), 'C_1'))
    // Psi(x, y) = C gives y' = -Psi_x / Psi_y. With C·e^G on the right, take the quotient first.
    const Psi = has(byC, o.x) || has(byC, o.y) ? simplify(div_(c.l, subst(c.r, new Map([['C_1', ONE]])))) : P, S = simplify(subst(Psi, new Map(fixed)))
    const px = compileReal(simplify(diff(S, o.x)), [o.x, o.y]), py = compileReal(simplify(diff(S, o.y)), [o.x, o.y])
    let seen = 0
    for (const p of SAMPLES) for (const q of [0.41, 1.33, -0.73, 2.17]) { const s = -px(p, q) / py(p, q), z = F(p, q, s); if (!Number.isFinite(s) || !Number.isFinite(z) || Math.abs(s) > 1e5) continue; if (Math.abs(z) > 1e-6 * Math.max(1, Math.abs(s), Math.abs(F(p, q, s + 1) - z))) return false; seen++ }
    if (seen < 4 && !r.ys.length) return null
  }
  return true
}

/** Follows the solution from its starting values with the Runge-Kutta method. */
function follow(o: Ode, start: Start[]): [number, number][] | null {
  const n = o.order, at = start[0].at
  if (new Set(start.map(s => s.k)).size !== n || start.some(s => key(s.at) !== key(at))) return null
  let top: Expr
  try { const v = d_(o.y, n), p = toPoly(o.F, v), all = p?.length === 2 ? [neg_(div_(p[0], p[1]))] : solveEquation(o.F, v); if (all.length !== 1) return null; top = simplify(all[0]) } catch (err) { if (err instanceof MathError) return null; throw err }
  if ([...freeSyms(top)].some(v => v !== o.x && v !== o.y && !v.startsWith(`${o.y}_9`))) return null
  const f = compileReal(top, [o.x, ...Array.from({ length: n }, (_, k) => d_(o.y, k))]), num_ = (e: Expr) => compileReal(e, [])(), x0 = num_(at), y0 = [...start].sort((a, b) => a.k - b.k).map(s => num_(s.value))
  const slope = (x: number, y: number[]) => [...y.slice(1), f(x, ...y)], plus = (y: number[], k: number[], h: number) => y.map((v, i) => v + h * k[i])
  const step = (x: number, y: number[], h: number) => { const a = slope(x, y), b = slope(x + h / 2, plus(y, a, h / 2)), c = slope(x + h / 2, plus(y, b, h / 2)), d = slope(x + h, plus(y, c, h)); return y.map((v, i) => v + (h / 6) * (a[i] + 2 * b[i] + 2 * c[i] + d[i])) }
  /** Goes 0.25 forward, with halved steps until two answers agree. */
  const hop = (x: number, y: number[], H: number): number[] | null => {
    let old: number[] | null = null
    for (let m = 4; m <= 8192; m *= 2) {
      let v = y
      for (let i = 0; i < m; i++) v = step(x + (i * H) / m, v, H / m)
      if (v.every(Number.isFinite) && old && v.every((c, i) => Math.abs(c - old![i]) < 1e-10 * Math.max(1, Math.abs(c)))) return v
      old = v.every(Number.isFinite) ? v : null
    }
    return null
  }
  const run = (H: number) => { const out: [number, number][] = []; let y: number[] | null = y0; for (let i = 0; i < 40; i++) { y = hop(x0 + i * H, y, H); if (!y || Math.abs(y[0]) > 1e6) break; out.push([x0 + (i + 1) * H, y[0]]) } return out }
  const all: [number, number][] = [...run(-0.25).reverse(), [x0, y0[0]], ...run(0.25)]
  return all.length > 4 ? all : null
}

/** Solves for the constants in one member of the family. */
function meet(o: Ode, y: Expr, start: Start[], steps: OdeStep[]): Expr | null {
  const ders = [y]
  for (let k = 1; k < o.order; k++) ders.push(simplify(diff(ders[k - 1], o.x)))
  const names = Array.from({ length: o.order }, (_, i) => `C_${i + 1}`), eqs: Expr[] = []
  try { for (const s of start) eqs.push(simplifyFull(sub_(subst(ders[s.k], new Map([[o.x, s.at]])), s.value))) } catch (err) { if (err instanceof MathError) return null; throw err }
  const holds = (m: ReadonlyMap<string, Expr>) => eqs.every(e => { try { return isZeroExpr(simplify(subst(e, m))) } catch { return false } })
  let sets: Map<string, Expr>[] = []
  try { sets = names.length === 1 ? solveEquation(eqs[0], 'C_1').map(c => new Map([['C_1', c]])) : solveSystem(eqs, names).solutions } catch (err) { if (!(err instanceof MathError)) throw err }
  for (const m of sets) {
    if (names.some(n => !m.has(n)) || [...m.values()].some(v => names.some(n => has(v, n)) || contains(v, e => e.k === 'sym' && e.name === 'i')) || (!contains(eqs[0], e => e.k === 'dec') && ![...m.values()].some(v => contains(v, e => e.k === 'dec')) && !holds(m))) continue
    const r = simplifyFull(subst(y, m))
    steps.push({ title: 'Use the starting values to find the constants', latex: [...m].map(([k, v]) => `${toLatex(sym(k))}=${toLatex(v)}`).join(',\\quad ') })
    return r
  }
  return null
}

/** y' = f(x, y), for the slope field. Null when there is no single f. */
export function slopeOf(o: Ode): Expr | null { if (o.order !== 1) return null; const p = toPoly(o.F, d_(o.y, 1)); return p?.length === 2 ? simplify(neg_(div_(p[0], p[1]))) : null }
export function solveOde(o: Ode, start: Start[]): OdeAnswer {
  const s = new Solver(o), r = s.any(), base = { points: null, implicit: null, notes: r?.notes ?? [], ok: true }
  if (r && !start.length) return { ...base, kind: r.kind, solutions: r.ys, implicit: r.ys.length ? null : r.implicit ?? null, steps: r.steps }
  if (r && start.length) {
    for (const y of r.ys) { const steps: OdeStep[] = [], one = meet(o, y, start, steps); if (one && fits(o, { kind: '', ys: [one], steps: [] })) return { ...base, notes: [], kind: r.kind, solutions: [one], steps: [...r.steps, ...steps] } }
    // A constant solution that the family leaves out
    if (o.order === 1 && isZeroExpr(simplify(subst(o.F, new Map([[o.y, start[0].value], [d_(o.y, 1), ZERO]]))))) return { ...base, notes: [], kind: r.kind, solutions: [start[0].value], steps: [{ title: `The constant ${o.y} = ${toText(start[0].value)} satisfies the equation and the starting value`, latex: `${o.y}=${toLatex(start[0].value)}` }] }
    if (r.implicit?.k === 'rel') {
      const at = simplifyFull(subst(sub_(r.implicit.l, r.implicit.r), new Map([[o.x, start[0].at], [o.y, start[0].value]])))
      try { const [c] = solveEquation(at, 'C_1'); if (c) return { ...base, notes: [], kind: r.kind, solutions: [], implicit: simplify(subst(r.implicit, new Map([['C_1', c]]))), steps: [...r.steps, { title: 'Use the starting value to find the constant', latex: `C_{1}=${toLatex(c)}` }] } } catch (err) { if (!(err instanceof MathError)) throw err }
    }
  }
  if (start.length) {
    const points = follow(o, start)
    if (points) { trace.numerical = true; return { ...base, kind: 'Followed with numbers', solutions: [], points, steps: [], notes: [r ? 'No constants fit these starting values, so the solution is followed step by step with the Runge-Kutta method.' : 'No formula was found, so the solution is followed step by step from the starting values with the Runge-Kutta method.'] } }
    if (r) throw new MathError('No solution of the family meets these starting values')
  }
  throw new MathError(start.length ? 'No formula was found, and the solution could not be followed from these starting values' : `No formula was found. Give ${o.order > 1 ? 'starting values' : 'a starting value'}, such as ${o.y}(0) = 1${o.order > 1 ? `, ${o.y}'(0) = 0` : ''}, to follow the solution with numbers.`, 'unsupported')
}

