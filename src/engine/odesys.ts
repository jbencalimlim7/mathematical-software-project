import { antiderivative, diff, verifyAntiderivative } from './calculus'
import { compileReal } from './compile'
import { MathError, trace } from './errors'
import { approx } from './evalnum'
import { type Form, readInput, resolve, type Scope } from './evaluate'
import { expand, factorExpr, isZeroExpr, simplifyFull } from './algebra'
import { charpolyCoefs, clearDenominators, eigenvalues, eigenvectors, inverse, type M, map, mmul, nullspace, rank, solveLinear } from './linalg/exact'
import { D } from './numeric'
import { odeLatex, plain, solveOde } from './ode'
import { polyRoots, solveSystem } from './solve'
import { toLatex, toText } from './print'
import { add_, div_, fn_, mul_, neg_, parts, pow_, simplify, sub_ } from './simplify'
import { contains, dec, E, type Expr, freeSyms, has, intOf, isConst, isFn, isNum, isZero, key, mapChildren, num, type Of, ONE, subst, sym, ZERO } from './ast'

/** Systems of first-order differential equations, x' = f(t, x, y, …): formulas for linear ones, and phase portraits for two letters. */
export interface System { vars: string[]; t: string; f: Expr[] }
export interface Working { title: string; latex: string }
export interface Rest { at: Expr[]; x: number[]; kind: string; stable: 'yes' | 'no' | 'edge' | 'unknown'; values: string[] }
/** What a phase portrait shows, in the units of the axes. */
export interface Phase { vars: [string, string]; box: [number, number, number, number]; arrows: [number, number, number, number][]; paths: [number, number][][]; own: [number, number][] | null; start: [number, number] | null; rests: { x: number; y: number; kind: string; stable: Rest['stable'] }[] }
export interface SystemAnswer { solution: Expr[] | null; steps: Working[]; rests: Rest[]; many: boolean; phase: Phase | null; values: Form[]; notes: string[]; ok: boolean | null; linear: boolean }

const quiet = <T>(f: () => T): T | null => { try { return f() } catch (err) { if (err instanceof MathError) return null; throw err } }
const PRIME = (v: string) => `${v}_91`
const column = (v: Expr[]) => `\\begin{pmatrix}${v.map(toLatex).join('\\\\')}\\end{pmatrix}`
const matrix = (a: M) => `\\begin{pmatrix}${a.map(r => r.map(toLatex).join('&')).join('\\\\')}\\end{pmatrix}`
const n_ = (x: number) => +x.toPrecision(5)
const numeric = (e: Expr) => approx(e, 16)

/** Reads lines such as x' = 2x + y and dy/dt = x. */
export function readSystem(lines: string[], s: Scope, letter?: string): { sys: System; latex: string } {
  const found = new Set<string>()
  lines.forEach(l => plain(l, found))
  const vars = [...found].sort(), read = lines.map(l => plain(l, found)), named = [...new Set(read.map(r => r.x).filter((x): x is string => !!x))]
  if (!vars.length) throw new MathError("There is no derivative in these equations. Write them as x' = 2x + y.", 'syntax')
  if (vars.length < 2) throw new MathError('A system needs at least two unknown functions. For one, use Differential equation.', 'syntax')
  if (vars.length !== lines.length) throw new MathError(`There are ${vars.length} unknown functions (${vars.join(', ')}) and ${lines.length} equations. Both numbers must be the same.`, 'syntax')
  if (named.length > 1) throw new MathError('All derivatives must be taken with respect to the same letter', 'syntax')
  if (read.some(r => /_\{?9[2-9]/.test(r.text))) throw new MathError("Only first derivatives can be used here. Write x'' = f as two equations: x' = v and v' = f.", 'unsupported')
  const t = letter?.trim() || named[0] || (vars.includes('t') ? 's' : 't')
  if (!/^[a-zA-Z](_\w+)?$/.test(t) || vars.includes(t)) throw new MathError(`"${t}" cannot be the letter that ${vars.join(' and ')} depend on`, 'syntax')
  const own: Scope = { ...s, settings: { ...s.settings, angle: 'rad' }, vars: Object.fromEntries(Object.entries(s.vars).filter(([k]) => !vars.includes(k) && k !== t)) }
  const eqs = read.map(r => { const e = readInput(r.text, own); if (e.k !== 'rel' || e.op !== '=') throw new MathError("Each line needs an equation with an = sign, such as x' = 2x + y", 'syntax'); return e }), bound = [t, ...vars, ...vars.map(PRIME)], at = (e: Expr) => simplify(resolve(e, own, bound))
  const latex = `\\begin{cases}${eqs.map(e => { let l = `${toLatex(e.l)}=${toLatex(e.r)}`; for (const v of vars) l = l.replace(new RegExp(`(?<![a-zA-Z\\\\])${v}_\\{91\\}`, 'g'), `${v}'`); return l }).join('\\\\')}\\end{cases}`
  let f: (Expr | null)[] = vars.map(v => { const e = eqs.find(q => q.l.k === 'sym' && q.l.name === PRIME(v)); return e && !vars.some(w => has(e.r, PRIME(w))) ? at(e.r) : null })
  if (f.some(x => !x)) {
    const r = quiet(() => solveSystem(eqs.map(e => at(sub_(e.l, e.r))), vars.map(PRIME)))
    if (r?.kind !== 'unique') throw new MathError("The system could not be written in the form x' = …, y' = …", 'unsupported')
    f = vars.map(v => simplifyFull(r.solutions[0].get(PRIME(v))!))
  }
  return { sys: { vars, t, f: f as Expr[] }, latex }
}
/** Reads x(0) = 1, y(0) = 2. All values belong to the same t. */
export function readStarts(src: string | undefined, sys: System, s: Scope): { at: Expr; values: Expr[] } | null {
  if (!src?.trim()) return null
  const text = src.replace(/\\left|\\right/g, '').replace(/\band\b/g, ','), got = new Map<string, { at: Expr; v: Expr }>()
  let depth = 0, cur = ''
  const list: string[] = []
  for (const c of text) { if (c === '(') depth++; if (c === ')') depth--; if (/[,;\n]/.test(c) && !depth) { list.push(cur); cur = '' } else cur += c }
  for (const p of [...list, cur].map(x => x.trim()).filter(Boolean)) {
    const m = /^([a-zA-Z])\s*\((.+?)\)\s*=\s*(.+)$/.exec(p)
    if (!m || !sys.vars.includes(m[1])) throw new MathError(`Write the starting values as ${sys.vars.map((v, i) => `${v}(0) = ${i + 1}`).join(', ')}. "${p}" could not be read.`, 'syntax')
    const [at, v] = [m[2], m[3]].map(x => simplify(resolve(readInput(x, s), s)))
    got.set(m[1], { at, v })
  }
  const missing = sys.vars.filter(v => !got.has(v))
  if (missing.length) throw new MathError(`Give a starting value for ${missing.join(' and ')} too`, 'syntax')
  const all = sys.vars.map(v => got.get(v)!)
  if (all.some(x => key(x.at) !== key(all[0].at))) throw new MathError(`All starting values must belong to the same ${sys.t}`, 'syntax')
  return { at: all[0].at, values: all.map(x => x.v) }
}

/** Writes sin 2u and cos 2u with sin u and cos u, and cos² with sin², so that equal parts can cancel. */
function untwist(e: Expr): Expr {
  const go = (x: Expr): Expr => {
    const y = mapChildren(x, go), half = isFn(y, 'sin') || isFn(y, 'cos') ? simplify(div_(y.a[0], num(2))) : null, base = half && (half.k === 'sym' || (half.k === 'mul' && (!isNum(half.a[0]) || half.a[0].v.isInt())))
    if (base) return isFn(y, 'sin') ? mul_(num(2), fn_('sin', half!), fn_('cos', half!)) : sub_(ONE, mul_(num(2), pow_(fn_('sin', half!), 2)))
    return y
  }
  const flat = (x: Expr): Expr => { const y = mapChildren(x, flat), n = y.k === 'pow' && isFn(y.b, 'cos') ? intOf(y.e) : null; return n && n > 1 ? mul_(pow_(sub_(ONE, pow_(fn_('sin', (y as Of<'pow'>).b.k === 'fn' ? ((y as Of<'pow'>).b as Of<'fn'>).a[0] : ZERO), 2)), Math.floor(n / 2)), pow_((y as Of<'pow'>).b, n % 2)) : y }
  return expand(flat(expand(simplify(go(e)))))
}
const neat = (e: Expr) => { const s = simplifyFull(e), all = [s, quiet(() => expand(s)), contains(s, x => isFn(x, 'sin') || isFn(x, 'cos')) ? quiet(() => untwist(s)) : null].filter((x): x is Expr => !!x); return all.reduce((p, q) => (toText(q).length <= toText(p).length ? q : p)) }
/** The solutions of x' = A x as columns of a matrix. Null when the eigenvalues have no formula. */
function basis(A: M, t: string, steps: Working[]): M | null {
  const ev = quiet(() => eigenvalues(A)), T = sym(t), n = A.length
  if (!ev) return null
  steps.push({ title: 'The eigenvalues of the matrix are the zeros of its characteristic polynomial', latex: `${toLatex(add_(...charpolyCoefs(A).map((c, i) => mul_(c, pow_(sym('lambda'), i)))))}=0\\quad\\Rightarrow\\quad ${ev.map((e, i) => `\\lambda_{${i + 1}}=${toLatex(e.value)}${e.mult > 1 ? `\\;(\\times ${e.mult})` : ''}`).join(',\\;')}` })
  const cols: Expr[][] = []
  for (const { value: l, mult } of ev) {
    const z = parts(l)
    if (!z || contains(z[1], e => e.k === 'dec')) return null
    const [p, q] = z.map(x => simplify(x)), real = isZeroExpr(q)
    if (!real && !isConst(q)) return null
    // Each pair of complex eigenvalues is used once
    if (!real && numeric(q).re.lt(0)) continue
    const N = map(A, (x, i, j) => (i === j ? sub_(x, l) : x)), vs = eigenvectors(A, l)
    if (vs.length < mult) { let P = N; for (let k = 1; k < mult; k++) P = mmul(P, N); for (const v of nullspace(P).map(clearDenominators)) if (vs.length < mult && rank([...vs, v]) > vs.length) vs.push(v) }
    if (vs.length < mult) return null
    steps.push({ title: vs.length > 1 && mult > 1 ? `Vectors for the eigenvalue ${toText(l)}. Where there are too few eigenvectors, generalized ones fill in, and they bring a factor ${t}.` : `An eigenvector for ${toText(l)}`, latex: vs.map(column).join(',\\;') })
    for (const v of vs) {
      // e^(λt) (v + t N v + t²/2 N² v + …)
      let w = v, sum = v.map((): Expr => ZERO), f = 1
      for (let k = 0; k < mult && !w.every(isZeroExpr); k++) { if (k) f *= k; sum = sum.map((x, i) => add_(x, mul_(num(1, f), pow_(T, k), w[i]))); w = mmul(N, w.map(x => [x])).map(r => simplifyFull(r[0])) }
      const grow = pow_(E, mul_(p, T))
      if (real) { cols.push(sum.map(x => neat(mul_(grow, x)))); continue }
      const c = fn_('cos', mul_(q, T)), s = fn_('sin', mul_(q, T)), at0 = (e: Expr): [Expr, Expr] => { const P = Array.from({ length: mult }, (_, k) => { let d: Expr = e, g = 1; for (let i = 1; i <= k; i++) { d = diff(d, t); g *= i } return mul_(num(1, g), simplify(subst(d, new Map([[t, ZERO]])))) }).map(x => parts(simplifyFull(x))); if (P.some(x => !x)) throw new MathError('The complex parts could not be separated', 'unsupported'); return [0, 1].map(j => add_(...P.map((x, k) => mul_(x![j], pow_(T, k))))) as [Expr, Expr] }
      const ri = sum.map(at0)
      cols.push(ri.map(([a, b]) => neat(mul_(grow, sub_(mul_(a, c), mul_(b, s))))), ri.map(([a, b]) => neat(mul_(grow, add_(mul_(a, s), mul_(b, c))))))
    }
  }
  if (cols.length !== n) return null
  if (ev.some(e => !isZeroExpr(simplify(parts(e.value)?.[1] ?? ZERO)))) steps.push({ title: 'The real and the imaginary part of a complex solution are both real solutions', latex: cols.map(column).join(',\\;') })
  return cols[0].map((_, i) => cols.map(c => c[i]))
}
/** Does x = r(t) satisfy the system? Exactly, or at test values. */
function fits(sys: System, r: Expr[]): boolean {
  return sys.f.every((f, i) => {
    const e = simplify(sub_(diff(r[i], sys.t), subst(f, new Map(sys.vars.map((v, j) => [v, r[j]])))))
    if (isZero(e) || quiet(() => isZeroExpr(e))) return true
    const vs = [...freeSyms(e)], g = compileReal(e, vs), h = compileReal(add_(ONE, fn_('abs', r[i])), vs)
    return [0.31, 0.77, 1.3, -0.6].every((x, k) => { const at = vs.map((v, j) => (v === sys.t ? x : 0.7 + 0.43 * j + 0.1 * k)); return Math.abs(g(...at)) < 1e-8 * h(...at) })
  })
}
function linear(sys: System, start: { at: Expr; values: Expr[] } | null, A: M, g: Expr[], steps: Working[]): Expr[] | null {
  const { t, vars } = sys, T = sym(t), forced = !g.every(isZero)
  steps.push({ title: 'Write the system with a matrix', latex: `\\mathbf{x}'=${matrix(A)}\\mathbf{x}${forced ? `+${column(g)}` : ''}` })
  const X = basis(A, t, steps)
  if (!X) return null
  let xp: Expr[] = g.map(() => ZERO)
  if (forced) {
    const still = g.every(x => !has(x, t)) ? quiet(() => solveLinear(A, g.map(x => [neg_(x)]))) : null
    if (still?.kind === 'unique') { xp = still.x!.map(r => simplifyFull(r[0])); steps.push({ title: 'A solution that stands still takes care of the constant part', latex: `\\mathbf{x}_{p}=${column(xp)}` }) } else {
      // Variation of parameters. X(t)^-1 = X(0)^-1 X(-t) X(0)^-1, so that no matrix with functions has to be inverted.
      const back = (x: number) => map(X, e => simplify(subst(e, new Map([[t, x ? neg_(T) : ZERO]])))), Z = inverse(back(0)), I = mmul(mmul(Z, back(1)), Z), h = mmul(I, g.map(x => [x])).map(r => neat(r[0]))
      const H = h.map(e => { const F = isZero(e) ? ZERO : quiet(() => antiderivative(e, t)); return F && (isZero(e) || verifyAntiderivative(F, e, t)) ? F : null })
      if (H.some(x => !x)) return null
      xp = mmul(X, H.map(x => [x!])).map(r => neat(r[0]))
      steps.push({ title: 'Variation of parameters gives one solution of the whole system', latex: `\\mathbf{x}_{p}=X\\int X^{-1}\\mathbf{g}\\,\\mathrm{d}${t}=${column(xp)}` })
    }
  }
  let c: Expr[] = X[0].map((_, i) => sym(`C_${i + 1}`))
  if (start) {
    const at = (e: Expr) => simplifyFull(subst(e, new Map([[t, start.at]]))), r = quiet(() => solveLinear(map(X, at), start.values.map((v, i) => [simplify(sub_(v, at(xp[i])))])))
    if (r?.kind !== 'unique') return null
    c = r.x!.map(x => simplifyFull(x[0]))
    steps.push({ title: 'Use the starting values to find the constants', latex: c.map((x, i) => `C_{${i + 1}}=${toLatex(x)}`).join(',\\quad ') })
  }
  return vars.map((_, i) => { const terms = X[i].map((x, j) => mul_(c[j], x)); return start ? neat(add_(...terms, xp[i])) : add_(...terms, xp[i]) })
}

// ------------------------------------------------------------ points of rest

const WORDS: Record<string, string> = { saddle: 'Saddle, unstable', sink: 'Stable node', source: 'Unstable node', 'spiral in': 'Stable spiral', 'spiral out': 'Unstable spiral', centre: 'Centre, stable', 'centre?': 'Centre or slow spiral. The linear part does not decide.', flat: 'Not decided by the linear part', line: 'One of a whole line of equilibrium points' }
function judge(sys: System, J: Expr[][], at: Expr[], isLinear: boolean): Rest {
  const m = new Map(sys.vars.map((v, i) => [v, at[i]])), x = at.map(e => numeric(e).re.toNumber()), A = map(J, e => simplify(subst(e, m)))
  const exact = (quiet(() => eigenvalues(A))?.map(e => ({ root: e.value, k: e.mult })) ?? quiet(() => polyRoots(charpolyCoefs(map(A, e => dec(numeric(e).re))))))?.flatMap(e => Array.from({ length: e.k }, () => e.root)), z = (exact ?? []).map(e => { const v = numeric(e); return [v.re.toNumber(), v.im.toNumber()] })
  const values = (exact ?? []).map(e => { const s = simplifyFull(e); return toLatex(s).length < 40 ? toLatex(s) : toLatex(dec(new D(n_(numeric(s).re.toNumber())))) })
  if (!z.length) return { at, x, kind: 'The eigenvalues have no formula', stable: 'unknown', values }
  const big = Math.max(...z.map(([a, b]) => Math.hypot(a, b)), 1e-300), zero = (a: number) => Math.abs(a) < 1e-9 * Math.max(1, big), all = (f: (r: number) => boolean) => z.every(([a]) => f(a)), turns = z.some(([, b]) => !zero(b))
  const kind = z.some(([a, b]) => zero(a) && zero(b)) ? (isLinear ? 'line' : 'flat') : all(a => zero(a)) ? (isLinear ? 'centre' : 'centre?') : all(a => a < 0 && !zero(a)) ? (turns ? 'spiral in' : 'sink') : all(a => a > 0 && !zero(a)) ? (turns ? 'spiral out' : 'source') : z.some(([a]) => zero(a)) && !z.some(([a]) => a > 0 && !zero(a)) ? 'flat' : 'saddle'
  const stable = ['sink', 'spiral in'].includes(kind) ? 'yes' : ['saddle', 'source', 'spiral out'].includes(kind) ? 'no' : kind === 'centre' ? 'edge' : 'unknown'
  return { at, x, kind: WORDS[kind], stable, values }
}
/** Writes a decimal point exactly, such as π or 6√2, when that point satisfies the equations exactly. */
function name(sys: System, p: Expr[]): Expr[] {
  if (!p.some(e => contains(e, x => x.k === 'dec'))) return p
  const one = (e: Expr): Expr => {
    const x = numeric(e).re.toNumber()
    for (const [u, size] of [[ONE, 1], [sym('pi'), Math.PI]] as const) { const q = Math.round((x / size) * 12); if (Math.abs(q / 12 - x / size) < 1e-9) return mul_(num(q, 12), u) }
    const q = Math.round(x * x * 12)
    return Math.abs(q / 12 - x * x) < 1e-8 ? mul_(num(Math.sign(x)), pow_(num(q, 12), num(1, 2))) : e
  }
  const c = p.map(one), m = new Map(sys.vars.map((v, i) => [v, c[i]]))
  return sys.f.every(f => { const z = simplify(subst(f, m)); return !contains(z, x => x.k === 'dec') && quiet(() => isZeroExpr(z)) }) ? c : p
}
/** Where nothing moves. `many` tells that there are infinitely many, or that only some were found. */
function restsOf(sys: System, J: Expr[][], isLinear: boolean, notes: string[]): { rests: Rest[]; many: boolean } {
  const out: Expr[][] = []
  let many = false
  if (isLinear) {
    const zero = new Map(sys.vars.map(v => [v, ZERO])), g = sys.f.map(f => [simplify(neg_(subst(f, zero)))]), r = quiet(() => solveLinear(J, g))
    if (r?.kind === 'unique') out.push(r.x!.map(x => simplify(x[0])))
    else if (r?.kind === 'infinite') { many = true; notes.push('There are infinitely many equilibrium points: they fill a line or more.') } else if (r) notes.push('There is no equilibrium point.')
    return { rests: out.map(p => judge(sys, J, p, true)), many }
  }
  const old = trace.numerical, kept = new Set(trace.notes), r = quiet(() => solveSystem(sys.f, sys.vars))
  trace.numerical = old; trace.notes = kept
  for (const m of r?.solutions ?? []) {
    const p = sys.vars.map(v => m.get(v))
    if (p.some(e => !e || !isConst(e))) { many = true; continue }
    if (p.every(e => { const z = quiet(() => numeric(e!)); return z && z.im.abs().lt(1e-12) && z.re.isFinite() })) out.push(name(sys, p.map(e => simplify(e!))))
  }
  if (sys.vars.length === 2) {
    // Newton's method from a grid finds points that the formulas miss, such as those of a pendulum
    const f = sys.f.map(e => compileReal(e, sys.vars)), j = J.flat().map(e => compileReal(e, sys.vars)), near = out.map(p => p.map(e => numeric(e).re.toNumber())), extra: number[][] = []
    for (let a = -10; a <= 10; a++) for (let b = -10; b <= 10; b++) {
      let [x, y] = [a * 0.83 + 0.017, b * 0.83 - 0.013]
      for (let k = 0; k < 40; k++) { const [p, q] = f.map(g => g(x, y)), [A, B, C, E_] = j.map(g => g(x, y)), d = A * E_ - B * C; if (!Number.isFinite(p + q) || Math.abs(d) < 1e-12) { x = NaN; break } const [dx, dy] = [(p * E_ - q * B) / d, (q * A - p * C) / d]; x -= dx; y -= dy; if (Math.abs(dx) + Math.abs(dy) < 1e-14 * (1 + Math.abs(x) + Math.abs(y))) break }
      if (!Number.isFinite(x + y) || Math.max(Math.abs(x), Math.abs(y)) > 10 || Math.hypot(...f.map(g => g(x, y))) > 1e-9) continue
      if (![...near, ...extra].some(p => Math.hypot(p[0] - x, p[1] - y) < 1e-6)) extra.push([x, y])
    }
    if (extra.length) {
      for (const p of extra) out.push(name(sys, p.map(v => dec(new D(v).toSignificantDigits(12)))))
      if (extra.length > 1) { many = true; notes.push('Equilibrium points with both coordinates between -10 and 10 are listed. There can be others.') }
    } else if (!r || many) notes.push('Not every equilibrium point could be found.')
  } else if (!r) notes.push('The equilibrium points were not found.')
  const all = out.map(p => judge(sys, J, p, false)).sort((a, b) => a.x[0] - b.x[0] || a.x[1] - b.x[1])
  return { rests: all, many }
}

// ------------------------------------------------------------ with numbers

type Rhs = (t: number, x: number[]) => number[]
/** One step of Dormand and Prince, with its error. */
function dp(f: Rhs, t: number, x: number[], h: number): { x: number[]; e: number } {
  const A = [[1 / 5], [3 / 40, 9 / 40], [44 / 45, -56 / 15, 32 / 9], [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729], [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656], [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84]], c = [0, 1 / 5, 3 / 10, 4 / 5, 8 / 9, 1, 1], E5 = [71 / 57600, 0, -71 / 16695, 71 / 1920, -17253 / 339200, 22 / 525, -1 / 40], k = [f(t, x)]
  let y = x
  for (let i = 0; i < 6; i++) { y = x.map((v, j) => v + h * A[i].reduce((s, a, m) => s + a * k[m][j], 0)); k.push(f(t + c[i + 1] * h, y)) }
  return { x: y, e: Math.max(...x.map((v, j) => Math.abs(h * E5.reduce((s, a, m) => s + a * k[m][j], 0)) / (1e-9 + 1e-9 * Math.abs(v)))) }
}
/** Follows a solution from t0 to t1. Null when it runs away or stops being defined. */
export function followTo(f: Rhs, t0: number, x0: number[], t1: number, seen?: (t: number, x: number[]) => boolean): number[] | null {
  let t = t0, x = x0, h = (t1 - t0) / 100
  for (let n = 0; n < 40000; n++) {
    if (t === t1) return x
    if (Math.abs(h) >= Math.abs(t1 - t)) h = t1 - t
    const s = dp(f, t, x, h)
    if (s.x.every(Number.isFinite) && s.e <= 1) { t = h === t1 - t ? t1 : t + h; x = s.x; if (seen && !seen(t, x)) return null; if (Math.max(...x.map(Math.abs)) > 1e12) return null }
    const next = h * (Number.isFinite(s.e) ? Math.min(4, Math.max(0.2, 0.9 * (s.e || 1e-10) ** -0.2)) : 0.2)
    if (Math.abs(next) < 1e-13 * Math.max(1, Math.abs(t))) return null
    h = next
  }
  return null
}
const RINGS = 5
function portrait(sys: System, rests: Rest[], start: number[] | null, J: Expr[][]): Phase | null {
  const [P, Q] = sys.f.map(e => compileReal(e, sys.vars)), close = rests.length > 5 ? rests.filter(r => Math.hypot(r.x[0], r.x[1]) < 7) : rests, pts = [...close.map(r => r.x), ...(start ? [start] : [])]
  if (start) { const most = 6 * (1 + Math.max(...pts.flat().map(Math.abs))); followTo((_, x) => [P(x[0], x[1]), Q(x[0], x[1])], 0, start, 25, (_, x) => { const ok = Math.max(...x.map(Math.abs)) < most; if (ok) pts.push(x); return ok }) }
 
  const mid = [0, 1].map(i => (pts.length ? (Math.min(...pts.map(p => p[i])) + Math.max(...pts.map(p => p[i]))) / 2 : 0)), reach = Math.min(1e6, Math.max(...pts.flatMap(p => p.map((x, i) => Math.abs(x - mid[i]))), 0)), R = reach < 1e-9 ? 4 : reach * (start ? 1.35 : 1.7)
  const box: Phase['box'] = [mid[0] - R, mid[0] + R, mid[1] - R, mid[1] + R], arrows: Phase['arrows'] = [], N = 17
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const x = box[0] + ((i + 0.5) * 2 * R) / N, y = box[2] + ((j + 0.5) * 2 * R) / N, p = P(x, y), q = Q(x, y), m = Math.hypot(p, q); if (Number.isFinite(m) && m > 1e-12) arrows.push([x, y, p / m, q / m]) }
  // Paths are drawn at an even speed, so that slow places do not hold them up
  const even: Rhs = (_, [x, y]) => { const p = P(x, y), q = Q(x, y), m = Math.hypot(p, q) + 1e-9 * R; return [(p / m) * R, (q / m) * R] }, cell = R / 9, used = new Map<string, number>(), spot = (x: number, y: number) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`, inside = (x: number, y: number, k = 1) => Math.abs(x - mid[0]) <= k * R && Math.abs(y - mid[1]) <= k * R
  const trail = (x0: number[], dir: number, len = 9): [number, number][] => {
    const out: [number, number][] = [[x0[0], x0[1]]], h = dir * 0.012
    let x = x0
    for (let i = 0; i < len / 0.012; i++) {
      const s = dp(even, 0, x, h).x
      if (!s.every(Number.isFinite) || !inside(s[0], s[1], 1.15)) break
      if (rests.some(r => Math.hypot(r.x[0] - s[0], r.x[1] - s[1]) < 0.006 * R) && i > 3) { out.push([s[0], s[1]]); break }
      x = s
      out.push([x[0], x[1]])
      // A closed path is drawn once
      if (i > 30 && Math.hypot(x[0] - x0[0], x[1] - x0[1]) < 0.007 * R) { out.push(out[0]); break }
    }
    return out
  }
  const add = (x0: number[], id: number): [number, number][] | null => { const f = trail(x0, 1), closed = f.length > 9 && f[f.length - 1] === f[0], p = closed ? f : [...trail(x0, -1).reverse(), ...f.slice(1)]; if (p.length < 6) return null; for (const [x, y] of p) used.set(spot(x, y), id); return p.filter((_, i) => i % 2 === 0 || i === p.length - 1) }
  const paths: [number, number][][] = [], own = start && inside(start[0], start[1]) ? add(start, 1) : null
  // The four arms of a saddle divide the plane, so they come first
  for (const r of rests) if (/^Saddle/.test(r.kind) && paths.length < 40) {
    const m = new Map(sys.vars.map((v, i) => [v, r.at[i]])), [a, b, c, d] = J.flat().map(e => numeric(simplify(subst(e, m))).re.toNumber()), T = a + d, w = Math.sqrt(Math.max(0, T * T - 4 * (a * d - b * c)))
    for (const l of [(T + w) / 2, (T - w) / 2]) { const v = Math.abs(b) > 1e-12 ? [b, l - a] : Math.abs(c) > 1e-12 ? [l - d, c] : Math.abs(l - a) < Math.abs(l - d) ? [1, 0] : [0, 1], z = Math.hypot(v[0], v[1]); for (const k of [1, -1]) { const p = trail([r.x[0] + (k * 0.01 * R * v[0]) / z, r.x[1] + (k * 0.01 * R * v[1]) / z], Math.sign(l) || 1); if (p.length > 4) { for (const [x, y] of p) used.set(spot(x, y), 2); const arm: [number, number][] = [[r.x[0], r.x[1]], ...p.filter((_, i) => i % 2 === 0)]; paths.push(l < 0 ? arm.reverse() : arm) } } }
  }
  for (let ring = 0; ring < RINGS * 2 + 1; ring++) for (let j = 0; j < RINGS * 2 + 1; j++) {
    const x = box[0] + ((ring + 0.5) * 2 * R) / (RINGS * 2 + 1), y = box[2] + ((j + 0.5) * 2 * R) / (RINGS * 2 + 1)
    if (paths.length >= 60 || used.has(spot(x, y)) || Math.hypot(P(x, y), Q(x, y)) < 1e-9 || rests.some(r => Math.hypot(r.x[0] - x, r.x[1] - y) < 0.02 * R)) continue
    const p = add([x, y], 3)
    if (p) paths.push(p)
  }
  return { vars: sys.vars as [string, string], box, arrows, paths, own, start: start as [number, number] | null, rests: rests.map(r => ({ x: r.x[0], y: r.x[1], kind: r.kind, stable: r.stable })) }
}

export function solveOdeSystem(sys: System, start: { at: Expr; values: Expr[] } | null): SystemAnswer {
  const { vars, t, f } = sys, steps: Working[] = [], notes: string[] = [], J = f.map(e => vars.map(v => simplifyFull(diff(e, v)))), isLinear = J.flat().every(e => !vars.some(v => has(e, v))), still = f.every(e => !has(e, t)), plainJ = J.flat().every(e => !has(e, t))
  const letters = [...new Set(f.flatMap(e => [...freeSyms(e)]))].filter(v => v !== t && !vars.includes(v))
  let solution: Expr[] | null = null, ok: boolean | null = null
  if (isLinear && plainJ) {
    const g = f.map(e => simplify(subst(e, new Map(vars.map(v => [v, ZERO]))))), own: Working[] = [], r = quiet(() => linear(sys, start, J, g, own))
    if (r && fits(sys, r) && (!start || r.every((e, i) => { const d = simplify(sub_(subst(e, new Map([[t, start.at]])), start.values[i])); return quiet(() => isZeroExpr(d)) || (isConst(d) && Math.abs(numeric(d).re.toNumber()) < 1e-9) }))) { solution = r; ok = true; steps.push(...own) }
  }
  const plainNumbers = !letters.length, { rests, many } = still && plainNumbers ? restsOf(sys, J, isLinear, notes) : { rests: [], many: false }
  if (!solution) {
    notes.unshift(isLinear && plainJ ? 'No formula for the solution was found.' : isLinear ? `The numbers in front of the unknowns change with ${t}. Formulas are given only for systems where they stay the same.` : 'This system is not linear, so no formula is given. Its equilibrium points show how it behaves.')
    if (rests.length) steps.push({ title: 'Nothing moves where all the right sides are zero', latex: `${f.map(e => `${toLatex(e)}=0`).join(',\\quad ')}` }, { title: 'The derivatives of the right sides show what happens close to such a point', latex: `J=${matrix(J)}` })
  }
  const values: Form[] = []
  let x0: number[] | null = null
  if (start && plainNumbers && [start.at, ...start.values].every(isConst)) {
    x0 = start.values.map(v => numeric(v).re.toNumber())
    if (!solution) {
      const t0 = numeric(start.at).re.toNumber(), F = f.map(e => compileReal(e, [t, ...vars])), rhs: Rhs = (s, x) => F.map(g => g(s, ...x))
      for (const h of [0.5, 1, 2, 5, 10]) { const r = followTo(rhs, t0, x0, t0 + h); if (!r) { notes.push(`The solution cannot be followed as far as ${t} = ${n_(t0 + h)}. It grows without limit or stops being defined.`); break } const say = r.map(v => (Math.abs(v) < 1e-9 ? 0 : +v.toPrecision(7))); values.push({ label: `At ${t} = ${n_(t0 + h)}`, text: vars.map((v, i) => `${v} = ${say[i]}`).join(', '), latex: vars.map((v, i) => `${v}\\approx ${toLatex(dec(new D(say[i])))}`).join(',\\quad ') }) }
      if (values.length) trace.numerical = true
    }
  } else if (start && !solution) throw new MathError('The starting values and the equations need numbers for every letter, so that the solution can be followed', 'unsupported')
  if (!still && vars.length === 2) notes.push(`The right sides change with ${t}, so there is no single phase portrait.`)
  // The paths of a system with two letters satisfy one equation: dy/dx = g/f
  if (!solution && still && vars.length === 2 && plainNumbers && !isZero(f[0])) {
    const [x, y] = vars, F = simplify(sub_(mul_(sym(PRIME(y)), f[0]), f[1])), r = quiet(() => solveOde({ F, l: sym(PRIME(y)), r: simplify(div_(f[1], f[0])), x, y, order: 1 }, []))
    const say = r && (r.implicit ? [r.implicit] : r.solutions.map(e => ({ k: 'rel' as const, op: '=' as const, l: sym(y), r: e })))
    if (say?.length && say.length < 4 && toLatex(say[0]).length < 160) { steps.push({ title: `The paths follow d${y}/d${x} = ${y}' / ${x}'`, latex: `\\frac{\\mathrm{d}${y}}{\\mathrm{d}${x}}=${toLatex(factorExpr(simplify(div_(f[1], f[0]))))}` }, { title: 'Its solution is the equation of the paths', latex: say.map(e => odeLatex(e, y)).join('\\quad\\text{or}\\quad ') }) }
  }
  return { solution, steps, rests, many, phase: still && vars.length === 2 && plainNumbers ? portrait(sys, rests, x0, J) : null, values, notes, ok, linear: isLinear }
}
