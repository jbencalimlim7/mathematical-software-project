import { MathError, trace } from './errors'
import { compileReal } from './compile'
import { D } from './numeric'
import { approx } from './evalnum'
import { factorQ, fromPoly, numDen, numericRoots, qPoly, simplifyFull, toPoly } from './algebra'
import { add_, div_, fn_, mul_, neg_, pow_, rules, sFn, simplify, sub_ } from './simplify'
import { diff, guessVar } from './calculus'
import {
  E, type Expr, HALF, I, INF, MINUS1, type Of, ONE, PI, type RelOp, TWO, ZERO, contains, dec, fn, freeSyms, has, intOf, isConst, isFn, isNum, isSym, isZero, key, list,
  mapChildren, num, rel, subst, sym,
} from './ast'
import { Q } from './rational'

const uniq = (a: Expr[]) => [...new Map(a.map(e => [key(e), e])).values()]
export const quadraticRoots = (a: Expr, b: Expr, c: Expr): Expr[] => {
  const s = pow_(sub_(pow_(b, 2), mul_(num(4), a, c)), HALF), d = pow_(mul_(TWO, a), MINUS1)
  return isZero(s) ? [mul_(neg_(b), d)] : [mul_(sub_(neg_(b), s), d), mul_(add_(neg_(b), s), d)]
}
/** Roots of a polynomial given by coefficients. Exact where a formula applies, otherwise high-precision decimals. */
export function polyRoots(c: Expr[]): { root: Expr; k: number }[] {
  if (c.length === 2) return [{ root: simplifyFull(neg_(div_(c[0], c[1]))), k: 1 }]
  const q = qPoly(c)
  if (!q) {
    if (c.length === 3) { const r = quadraticRoots(c[2], c[1], c[0]); return r.map(root => ({ root, k: r.length === 1 ? 2 : 1 })) }
    if (!c.every(isConst)) throw new MathError('Equations above degree 2 need numeric coefficients', 'unsupported')
    const z = c.map(v => approx(v, 40))
    trace.numerical = true
    return numericRoots(z.map(v => ({ re: v.re, im: v.im })), 25).map(r => ({ root: decimal(r), k: 1 }))
  }
  const out: { root: Expr; k: number }[] = []
  for (const { f, k } of factorQ(q).factors) {
    const n = f.length - 1, e = f.map(v => num(v))
    if (n === 1) out.push({ root: neg_(div_(e[0], e[1])), k })
    else if (n === 2) quadraticRoots(e[2], e[1], e[0]).forEach(root => out.push({ root, k }))
    else {
      const g = f.reduce((s, v, i) => (v.isZero() ? s : gcd(s, i)), 0)
      if (g > 1 && n / g <= 2) {
        // a polynomial in x^g
        const inner = polyRoots(e.filter((_, i) => i % g === 0))
        for (const { root } of inner) for (let j = 0; j < g; j++) {
          const w = simplify(pow_(E, mul_(TWO, PI, I, num(j, g))))
          out.push({ root: mul_(w, pow_(root, num(1, g))), k })
        }
      } else {
        trace.numerical = true
        trace.notes.add(`The factor of degree ${n} has no simple closed form, so its roots are decimals`)
        numericRoots(f, 25).forEach(r => out.push({ root: decimal(r), k }))
      }
    }
  }
  return out
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
const decimal = (r: { re: InstanceType<typeof D>; im: InstanceType<typeof D> }): Expr => {
  const re = dec(r.re.toSignificantDigits(20)), im = dec(r.im.toSignificantDigits(20))
  return r.im.isZero() ? re : r.re.isZero() ? mul_(im, I) : add_(re, mul_(im, I))
}

const TRIG = new Set(['sin', 'cos', 'tan'])
/** Solves g = c for x, where g is a function or power that contains x. */
function invert(g: Expr, c: Expr, x: string): Expr[] {
  const next = (u: Expr, v: Expr) => solveZero(sub_(u, v), x)
  if (g.k === 'pow') {
    if (!has(g.e, x)) {
      const n = g.e
      if (isNum(n) && n.v.isInt()) return next(g.b, pow_(c, pow_(n, -1)))
      return next(g.b, pow_(c, pow_(n, -1)))
    }
    if (!has(g.b, x)) {
      if (isZero(c)) return []
      return next(g.e, div_(fn_('ln', c), fn_('ln', g.b)))
    }
  }
  if (g.k === 'fn') {
    const u = g.a[0]
    if (TRIG.has(g.name)) {
      const p = g.name === 'tan' ? PI : mul_(TWO, PI)
      const a = fn_(`a${g.name}`, c)
      const l = toPoly(u, x)
      if (l?.length === 2) trace.notes.add(`Solutions repeat: add any whole multiple of ${periodText(p, l[1])}`)
      const vals = g.name === 'tan' ? [a] : g.name === 'sin' ? [a, sub_(PI, a)] : [a, neg_(a)]
      return uniq(vals).flatMap(v => next(u, v))
    }
    switch (g.name) {
      case 'ln': return next(u, pow_(E, c))
      case 'log': return next(u, pow_(g.a[1] ?? num(10), c))
      case 'abs': return uniq([...next(u, c), ...next(u, neg_(c))])
      case 'root': return next(u, pow_(c, g.a[1]))
      case 'asin': return next(u, fn_('sin', c))
      case 'acos': return next(u, fn_('cos', c))
      case 'atan': return next(u, fn_('tan', c))
      case 'sinh': return next(u, fn_('ln', add_(c, pow_(add_(pow_(c, 2), ONE), HALF))))
      case 'cosh': { const s = fn_('ln', add_(c, pow_(sub_(pow_(c, 2), ONE), HALF))); return uniq([...next(u, s), ...next(u, neg_(s))]) }
      case 'tanh': return next(u, mul_(HALF, fn_('ln', div_(add_(ONE, c), sub_(ONE, c)))))
      case 'coth': case 'sech': case 'csch': return isZero(c) ? [] : invert(fn_(g.name === 'coth' ? 'tanh' : g.name === 'sech' ? 'cosh' : 'sinh', u), pow_(c, -1), x)
      case 'asinh': case 'acosh': case 'atanh': case 'acoth': case 'asech': case 'acsch': return next(u, fn_(g.name.slice(1), c))
    }
  }
  throw new MathError('no inverse', 'unsupported')
}
let periodText = (p: Expr, a: Expr) => { const v = approx(div_(p, a), 12).re.abs(); const r = v.div(D.acos(-1)); return r.times(12).minus(r.times(12).round()).abs().lt(1e-8) ? `${new Q(BigInt(r.times(12).round().toFixed(0)), 12n).toString()}·π` : v.toSignificantDigits(8).toString() }

/** Exact solutions of e = 0. Throws MathError('unsupported') when no exact method applies. */
function solveZero(e: Expr, x: string): Expr[] {
  e = simplify(e)
  if (!has(e, x)) { if (isZero(simplifyFull(e))) throw new MathError('This is true for every value', 'domain'); return [] }
  if (e.k === 'mul') return uniq(e.a.filter(f => has(f, x)).flatMap(f => (f.k === 'pow' && isNum(f.e) ? (f.e.v.sign() > 0 ? solveZero(f.b, x) : []) : solveZero(f, x))))
  const [n] = numDen(e)
  const p = toPoly(n, x)
  if (p) return p.length === 1 ? (isZero(p[0]) ? (() => { throw new MathError('This is true for every value', 'domain') })() : []) : polyRoots(p).map(r => r.root)
  if (n.k === 'mul') return solveZero(n, x)
  // One kernel: a polynomial in sin(u), e^u, sqrt(u), |u|, ...
  const kernels = new Map<string, Expr>()
  const collect = (y: Expr) => {
    if (!has(y, x)) return
    if (y.k === 'fn' || (y.k === 'pow' && !(isNum(y.e) && y.e.v.isInt()))) { kernels.set(key(y), y); return }
    if (y.k === 'sym') { kernels.set(x, y); return }
    ;(y.k === 'pow' ? [y.b] : 'a' in y ? y.a : []).forEach(collect)
  }
  const flat = simplifyExp(toPolySafe(n))
  collect(flat)
  let ks = [...kernels.values()]
  let work = flat
  // sin^2 + cos: rewrite with the Pythagorean identity
  if (ks.length === 2 && ks.every(k => isFn(k, 'sin') || isFn(k, 'cos')) && key((ks[0] as Of<'fn'>).a[0]) === key((ks[1] as Of<'fn'>).a[0])) {
    const u = (ks[0] as Of<'fn'>).a[0]
    for (const [f, g] of [['sin', 'cos'], ['cos', 'sin']]) {
      const w = simplify(expandE(replace(work, y => (y.k === 'pow' && isFn(y.b, f) && (intOf(y.e) ?? 1) % 2 === 0 ? pow_(sub_(ONE, pow_(fn_(g, u), 2)), intOf(y.e)! / 2) : null))))
      if (!contains(w, y => isFn(y, f))) { work = w; ks = [fn_(g, u)]; break }
    }
    // a sin u + b cos u = 0
    if (ks.length === 2) {
      const s = fn_('sin', u), t = toPoly(replace(work, y => (key(y) === key(s) ? sym('s_') : isFn(y, 'cos') ? sym('c_') : null)), 's_')
      if (t?.length === 2 && isConst(t[1])) { const b = div_(t[0], sym('c_')); if (isConst(b)) return invert(fn_('tan', u), neg_(div_(b, t[1])), x) }
    }
  }
  if (ks.length === 1 && !isSym(ks[0], x)) {
    const g = ks[0], w = replace(work, y => (key(y) === key(g) ? sym('t_') : null))
    const [m] = numDen(simplify(w)), q = has(m, x) ? null : toPoly(m, 't_')
    if (q) return uniq(polyRoots(q).flatMap(r => { try { return invert(g, r.root, x) } catch (err) { if (err instanceof MathError && err.message === 'no inverse') throw err; if (err instanceof MathError && err.code === 'domain') return []; throw err } }))
  }
  // sqrt(u) = v: isolate one root and square
  const rt = ks.find(k => k.k === 'pow' && isNum(k.e) && k.e.v.d === 2n)
  if (rt && ks.length <= 3) {
    const p1 = toPoly(replace(work, y => (key(y) === key(rt) ? sym('t_') : null)), 't_')
    if (p1?.length === 2) return solveZero(sub_(mul_(pow_(p1[1], 2), pow_(rt, 2)), pow_(p1[0], 2)), x)
  }
  const ab = ks.find(k => isFn(k, 'abs')) as Of<'fn'> | undefined
  if (ab) return uniq([ab.a[0], neg_(ab.a[0])].flatMap(v => solveZero(replace(work, y => (key(y) === key(ab) ? v : null)), x)))
  // ln a + ln b = c
  if (ks.length > 1 && ks.every(k => isFn(k, 'ln')) && work.k === 'add') {
    let arg: Expr = ONE, rest: Expr = ZERO, ok = true
    for (const t of work.a) {
      if (!has(t, x)) { rest = add_(rest, t); continue }
      const f = t.k === 'mul' ? t.a : [t], l = f.find(y => isFn(y, 'ln')) as Of<'fn'> | undefined
      const co = mul_(...f.filter(y => y !== l), ONE)
      if (!l || !isNum(co)) { ok = false; break }
      arg = mul_(arg, pow_(l.a[0], co))
    }
    if (ok) return solveZero(sub_(arg, pow_(E, neg_(rest))), x)
  }
  throw new MathError('No exact method applies', 'unsupported')
}
const toPolySafe = (e: Expr) => { try { return expandE(e) } catch { return e } }
import { expand as expandE } from './algebra'
const replace = (e: Expr, f: (x: Expr) => Expr | null): Expr => simplify(((): Expr => { const go = (y: Expr): Expr => f(y) ?? mapChildren(y, go); return go(e) })())
/** e^(2x) -> (e^x)^2 and 2^(x+1) -> 2*2^x, so that exponentials share a kernel. */
function simplifyExp(e: Expr): Expr {
  const exps: Of<'pow'>[] = []
  contains(e, y => { if (y.k === 'pow' && isConst(y.b) && !isConst(y.e)) exps.push(y); return false })
  if (exps.length < 1) return e
  const parts = new Map<string, Q>()
  const split = (p: Of<'pow'>) => (p.e.k === 'add' ? p.e.a : [p.e]).map(t => { const [c, r] = t.k === 'mul' && isNum(t.a[0]) ? [t.a[0].v, t.a.length === 2 ? t.a[1] : mul_(...t.a.slice(1))] : isNum(t) ? [t.v, ONE] : [Q.of(1), t]; return { c, r } })
  for (const p of exps) for (const { c, r } of split(p)) if (!isConst(r)) {
    const k = `${key(p.b)}|${key(r)}`, o = parts.get(k)
    parts.set(k, o ? new Q(gb(o.n * c.d, c.n * o.d), o.d * c.d) : c.abs())
  }
  const go = (y: Expr): Expr => {
    if (y.k === 'pow' && isConst(y.b) && !isConst(y.e)) {
      return { k: 'mul', a: split(y).map(({ c, r }) => {
        if (isConst(r)) return pow_(y.b, mul_(num(c), r))
        const g = parts.get(`${key(y.b)}|${key(r)}`)!, m = c.div(g)
        const base: Expr = { k: 'pow', b: y.b, e: mul_(num(g), r) }
        return m.isOne() ? base : { k: 'pow', b: base, e: num(m) }
      }) }
    }
    return mapChildren(y, go)
  }
  // Built by hand: simplify() would merge the exponents again.
  return go(e)
}
const gb = (a: bigint, b: bigint): bigint => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a }

/** Sign changes and touching points of f on [a, b], refined by bisection. Poles are rejected. */
export function realRoots(f: (x: number) => number, a: number, b: number, n = 4000): number[] {
  const out: number[] = []
  const push = (r: number) => { if (!out.some(o => Math.abs(o - r) < 1e-7 * Math.max(1, Math.abs(r)))) out.push(Math.abs(r) < 1e-13 ? 0 : r) }
  const h = (b - a) / n
  let x0 = a, y0 = f(a)
  if (y0 === 0) push(a)
  let xm = NaN, ym = NaN
  for (let i = 1; i <= n; i++) {
    const x1 = a + i * h, y1 = f(x1)
    if (y1 === 0) push(x1)
    // A pole can lie exactly on a step
    else if (y0 * y1 < 0 && Number.isFinite(y0) && Number.isFinite(y1)) {
      let l = x0, r = x1, fl = y0
      for (let k = 0; k < 200 && r - l > Math.abs(l) * 1e-16; k++) { const m = (l + r) / 2, v = f(m); if (m === l || m === r) break; if (v === 0) { l = r = m; break } if (v * fl < 0) r = m; else { l = m; fl = v } }
      const m = Math.abs(f(l)) < Math.abs(f(r)) ? l : r
      if (Math.abs(f(m)) <= 1e-3 * Math.max(Math.abs(y0), Math.abs(y1), 1e-9)) push(m)
    } else if (Number.isFinite(ym) && Math.abs(y0) < Math.abs(ym) && Math.abs(y0) <= Math.abs(y1) && ym * y1 > 0) {
      // Touching root: minimise |f| by golden section
      let l = xm, r = x1
      const g = (Math.sqrt(5) - 1) / 2
      for (let k = 0; k < 90; k++) { const p = r - g * (r - l), q = l + g * (r - l); if (Math.abs(f(p)) < Math.abs(f(q))) r = q; else l = p }
      const m = (l + r) / 2
      if (Math.abs(f(m)) < 1e-12 * Math.max(1, Math.abs(ym), Math.abs(y1))) push(Math.abs(m - Math.round(m)) < 1e-6 && Math.abs(f(Math.round(m))) <= Math.abs(f(m)) ? Math.round(m) : m)
    }
    xm = x0; ym = y0; x0 = x1; y0 = y1
  }
  return out.sort((p, q) => p - q)
}

export function solveEquation(eq: Expr, x: string): Expr[] {
  const f = eq.k === 'rel' ? sub_(eq.l, eq.r) : simplify(eq)
  let cands: Expr[]
  try { cands = solveZero(f, x) } catch (err) {
    if (!(err instanceof MathError) || err.code !== 'unsupported') throw err
    if ([...freeSyms(f)].some(v => v !== x)) throw new MathError('No exact method applies, and a numerical search needs values for the other letters', 'unsupported')
    trace.notes.clear()
    trace.numerical = true
    trace.notes.add('No exact method applies. These are the real solutions found numerically between -100 and 100; others may exist.')
    const g = compileReal(f, [x])
    return realRoots(g, -100, 100, 40000).map(r => dec(new D(r).toSignificantDigits(15)))
  }
  // Drop false solutions that squaring or logarithms can introduce.
  if ([...freeSyms(f)].length === 1) {
    cands = cands.filter(c => {
      try { const z = approx(subst(f, new Map([[x, c]])), 15); return z.abs().lt(1e-9) } catch (err) { return err instanceof MathError && err.code === 'limit' }
    })
  }
  return uniq(cands).sort((a, b) => { try { const p = approx(a, 12), q = approx(b, 12); return p.im.isZero() === q.im.isZero() ? p.re.cmp(q.re) || p.im.cmp(q.im) : p.im.isZero() ? -1 : 1 } catch { return 0 } })
}

/** Solves f < 0 and similar by testing the sign between roots and poles. */
export function solveInequality(r: Of<'rel'>, x: string): Expr {
  const f = sub_(r.l, r.r)
  if ([...freeSyms(f)].some(v => v !== x)) throw new MathError('An inequality can have only one unknown here', 'unsupported')
  const [n, d] = numDen(f)
  const realOf = (e: Expr) => (has(e, x) ? solveEquation(e, x) : []).filter(c => approx(c, 12).im.isZero())
  const zeros = realOf(n), poles = realOf(d)
  // Edges of the domain of roots and logarithms
  const edges: Expr[] = []
  contains(f, y => { if (y.k === 'pow' && isNum(y.e) && y.e.v.d % 2n === 0n && has(y.b, x)) edges.push(...realOf(y.b)); if (isFn(y, 'ln') || isFn(y, 'log')) edges.push(...realOf(y.a[0])); return false })
  const pts = uniq([...zeros, ...poles, ...edges]).map(e => ({ e, v: approx(e, 15).re.toNumber() })).sort((a, b) => a.v - b.v)
  const g = compileReal(f, [x])
  const holds = (v: number) => { const y = g(v); return r.op === '<' ? y < 0 : r.op === '>' ? y > 0 : r.op === '<=' ? y <= 0 : r.op === '>=' ? y >= 0 : y !== 0 }
  const closed = (p: Expr) => (r.op === '<=' || r.op === '>=') && zeros.some(z => key(z) === key(p)) && !poles.some(z => key(z) === key(p))
  const inside = pts.length ? [pts[0].v - 1, ...pts.slice(1).map((p, i) => (p.v + pts[i].v) / 2), pts[pts.length - 1].v + 1] : [0.12345]
  const on = inside.map(holds), X = sym(x), out: Expr[] = []
  let i = 0
  while (i < on.length) {
    if (!on[i]) { if (i < pts.length && !on[i + 1] && closed(pts[i].e)) out.push(rel('=', X, pts[i].e)); i++; continue }
    let j = i
    while (j < pts.length && on[j + 1] && closed(pts[j].e)) j++
    const lo = i > 0 ? pts[i - 1].e : null, hi = j < pts.length ? pts[j].e : null
    const op = (p: Expr): RelOp => (closed(p) ? '<=' : '<')
    if (lo && hi) out.push(fn('and', rel(op(lo), lo, X), rel(op(hi), X, hi)))
    else if (lo) out.push(rel(closed(lo) ? '>=' : '>', X, lo))
    else if (hi) out.push(rel(op(hi), X, hi))
    else out.push(fn('and', rel('<', neg_(INF), X), rel('<', X, INF)))
    i = j + 1
  }
  if (!out.length) { trace.notes.add('No real number satisfies this'); return list([]) }
  return out.length === 1 ? out[0] : fn('or', ...out)
}

/** Newton's method from a starting value, with a sign-change search as a fallback. */
export function newton(f: Expr, x: string, start: number): number {
  const g = compileReal(f, [x])
  let d: ((v: number) => number) | null = null
  try { d = compileReal(diff(f, x), [x]) } catch { d = null }
  let v = start
  for (let i = 0; i < 100; i++) {
    const y = g(v)
    if (y === 0) return v
    const s = d ? d(v) : (g(v + 1e-6) - g(v - 1e-6)) / 2e-6
    const step = y / s
    if (!Number.isFinite(step)) break
    v -= step
    if (Math.abs(step) <= 1e-15 * Math.max(1, Math.abs(v))) { if (Math.abs(g(v)) < 1e-8 * Math.max(1, Math.abs(y))) return v; break }
  }
  for (let w = 1; w <= 1e6; w *= 4) {
    const r = realRoots(g, start - w, start + w, 2000)
    if (r.length) return r.reduce((a, b) => (Math.abs(b - start) < Math.abs(a - start) ? b : a))
  }
  throw new MathError("Can't solve: no real solution was found near this starting value")
}

export interface SystemResult { kind: 'unique' | 'infinite' | 'none' | 'several'; solutions: Map<string, Expr>[]; free: string[]; numerical: boolean }
export function solveSystem(eqs: Expr[], vars: string[]): SystemResult {
  const fs = eqs.map(e => (e.k === 'rel' ? sub_(e.l, e.r) : simplify(e)))
  // Linear case: elimination on the coefficients
  const rows = fs.map(f => {
    const c = vars.map(v => { const p = toPoly(f, v); return p && p.length <= 2 ? p[1] ?? ZERO : null })
    if (c.some(v => !v || vars.some(w => has(v, w)))) return null
    return [...(c as Expr[]), neg_(simplify(subst(f, new Map(vars.map(v => [v, ZERO])))))]
  })
  if (rows.every(Boolean)) {
    const m = rows as Expr[][], piv: number[] = []
    let r = 0
    for (let c = 0; c < vars.length && r < m.length; c++) {
      const p = m.findIndex((row, i) => i >= r && !isZero(simplifyFull(row[c])))
      if (p < 0) continue
      ;[m[r], m[p]] = [m[p], m[r]]
      const inv = pow_(m[r][c], -1)
      m[r] = m[r].map(v => simplifyFull(mul_(v, inv)))
      for (let i = 0; i < m.length; i++) if (i !== r && !isZero(m[i][c])) { const k = m[i][c]; m[i] = m[i].map((v, j) => simplifyFull(sub_(v, mul_(k, m[r][j])))) }
      piv.push(c); r++
    }
    if (m.slice(r).some(row => !isZero(row[vars.length]))) return { kind: 'none', solutions: [], free: [], numerical: false }
    const free = vars.filter((_, i) => !piv.includes(i))
    const s = new Map<string, Expr>(free.map(v => [v, sym(v)]))
    piv.forEach((c, i) => s.set(vars[c], simplify(sub_(m[i][vars.length], add_(ZERO, ...free.map(v => mul_(m[i][vars.indexOf(v)], sym(v))))))))
    return { kind: free.length ? 'infinite' : 'unique', solutions: [new Map(vars.map(v => [v, s.get(v)!]))], free, numerical: false }
  }
  // Two unknowns: substitute a variable that one equation gives explicitly
  if (vars.length === 2 && fs.length === 2) {
    for (const [i, j] of [[0, 1], [1, 0]]) for (const [v, w] of [[vars[0], vars[1]], [vars[1], vars[0]]]) {
      const p = toPoly(fs[i], v)
      if (!p || p.length !== 2 || has(p[1], w)) continue
      const e = div_(neg_(p[0]), p[1])
      const ws = solveEquation(subst(fs[j], new Map([[v, e]])), w)
      const sols = ws.map(s => new Map([[v, simplifyFull(subst(e, new Map([[w, s]])))], [w, s]])).map(m => new Map(vars.map(k => [k, m.get(k)!])))
      return { kind: sols.length === 1 ? 'unique' : sols.length ? 'several' : 'none', solutions: sols, free: [], numerical: trace.numerical }
    }
  }
  if (fs.length !== vars.length) throw new MathError('A nonlinear system needs as many equations as unknowns', 'unsupported')
  const F = fs.map(f => compileReal(f, vars)), J = fs.map(f => vars.map(v => compileReal(diff(f, v), vars)))
  const found: number[][] = []
  for (let t = 0; t < 300; t++) {
    let p = vars.map((_, i) => ((Math.sin(t * 12.9898 + i * 78.233) * 43758.5453) % 1) * (t < 150 ? 5 : 30))
    for (let k = 0; k < 60; k++) {
      const y = F.map(f => f(...p)), s = gaussSolve(J.map(r => r.map(f => f(...p))), y)
      if (!s) break
      p = p.map((v, i) => v - s[i])
      if (Math.max(...s.map(Math.abs)) < 1e-14 * Math.max(1, ...p.map(Math.abs))) break
    }
    if (p.every(Number.isFinite) && F.every(f => Math.abs(f(...p)) < 1e-9) && !found.some(q => q.every((v, i) => Math.abs(v - p[i]) < 1e-6))) found.push(p)
  }
  trace.numerical = true
  trace.notes.add('Found numerically with Newton\'s method from many starting points; other solutions may exist')
  found.sort((a, b) => a[0] - b[0])
  return { kind: found.length === 1 ? 'unique' : found.length ? 'several' : 'none', free: [], numerical: true, solutions: found.map(p => new Map(vars.map((v, i) => [v, dec(new D(Math.abs(p[i]) < 1e-14 ? 0 : p[i]).toSignificantDigits(12))]))) }
}
export function gaussSolve(a: number[][], b: number[]): number[] | null {
  const n = b.length, m = a.map((r, i) => [...r, b[i]])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let i = c + 1; i < n; i++) if (Math.abs(m[i][c]) > Math.abs(m[p][c])) p = i
    if (!(Math.abs(m[p][c]) > 1e-300)) return null
    ;[m[c], m[p]] = [m[p], m[c]]
    for (let i = c + 1; i < n; i++) { const k = m[i][c] / m[c][c]; for (let j = c; j <= n; j++) m[i][j] -= k * m[c][j] }
  }
  const x = Array<number>(n).fill(0)
  for (let i = n - 1; i >= 0; i--) x[i] = (m[i][n] - x.reduce((s, v, j) => (j > i ? s + m[i][j] * v : s), 0)) / m[i][i]
  return x
}

rules.solve = (eq, v) => {
  if (eq.k === 'list') {
    const vars = v?.k === 'list' ? v.a.map(s => (s as Of<'sym'>).name) : [...freeSyms(eq)].sort()
    const r = solveSystem([...eq.a], vars)
    if (r.kind === 'none') { trace.notes.add('The system has no solution'); return list([]) }
    if (r.kind === 'infinite') trace.notes.add(`Infinitely many solutions: ${r.free.join(', ')} can be any number`)
    const s = r.solutions.map(m => list([...m].map(([k, e]) => rel('=', sym(k), e))))
    return s.length === 1 ? s[0] : list(s)
  }
  if (v && v.k !== 'sym') throw new MathError('Give the variable to solve for, for example solve(x^2 = 2, x)', 'type')
  const x = v?.name ?? guessVar(eq)
  if (eq.k === 'rel' && eq.op !== '=') return solveInequality(eq, x)
  if (isFn(eq, 'and')) throw new MathError('Combined inequalities are not supported yet. Solve them one at a time.', 'unsupported')
  try {
    const s = solveEquation(eq, x)
    if (!s.length) trace.notes.add('There is no solution')
    return list(s.map(e => rel('=', sym(x), e)))
  } catch (err) {
    if (err instanceof MathError && err.message.startsWith('This is true')) { trace.notes.add(`Every value of ${x} is a solution`); return fn('and', rel('<', neg_(INF), sym(x)), rel('<', sym(x), INF)) }
    throw err
  }
}
rules.nsolve = (eq, v, s = ZERO) => {
  if (v.k !== 'sym') throw new MathError('Give the variable to solve for, for example nsolve(cos(x) = x, x, 1)', 'type')
  const f = eq.k === 'rel' ? sub_(eq.l, eq.r) : eq
  const r = newton(f, v.name, approx(s, 15).re.toNumber())
  trace.numerical = true
  trace.notes.add("Newton's method")
  return dec(new D(Math.abs(r) < 1e-15 ? 0 : r).toSignificantDigits(14))
}
export { fromPoly, sFn }
