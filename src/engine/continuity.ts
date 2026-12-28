import { compileReal } from './compile'
import { MathError } from './errors'
import { approx, evalC } from './evalnum'
import { isZeroExpr } from './algebra'
import { infSign, type LimitAnswer, limitOf, sameValue } from './limits'
import { D, guessRational, withPrec } from './numeric'
import { fn_, mul_, simplify, sub_ } from './simplify'
import { realRoots, solveEquation } from './solve'
import { children, contains, dec, type Expr, freeSyms, has, isNum, key, num, PI, subst } from './ast'

/**
 * Where a function of one letter is continuous. Every function here is built from parts that are continuous where they are
 * defined, so it can only break where a part has a gap or a step. Those places are found first, and each one is judged by its limits.
 */
export type BreakKind = 'continuous' | 'hole' | 'jump' | 'infinite' | 'swings' | 'edge' | 'outside'
export interface Place { at: Expr; x: number; kind: BreakKind; L: LimitAnswer | null; value: Expr | null }
export interface Span { lo: Expr | null; hi: Expr | null; loIn: boolean; hiIn: boolean }
export interface Continuity { places: Place[]; spans: Span[]; repeats: boolean }

const WINDOW = 10
const near = (e: Expr) => { const z = approx(e, 16); return z.im.isZero() ? z.re.toNumber() : NaN }
const quiet = <T>(f: () => T, or: T): T => { try { return f() } catch (err) { if (err instanceof MathError) return or; throw err } }
const isTrig = (e: Expr) => contains(e, y => y.k === 'fn' && ['sin', 'cos', 'tan', 'sec', 'csc', 'cot'].includes(y.name))

/** The value of f as it was typed, so that x/x has no value at 0. */
export function valueAt(raw: Expr, v: string, a: Expr): Expr | null {
  const e = subst(raw, new Map([[v, a]]))
  return quiet(() => { const z = withPrec(30, () => evalC(e)); return z.im.abs().lt(1e-20) && z.re.isFinite() ? simplify(e) : null }, null)
}
function zeros(g: Expr, v: string): { list: Expr[]; repeats: boolean } {
  if (!has(g, v)) return { list: [], repeats: false }
  const real = (l: Expr[]) => l.filter(e => Number.isFinite(quiet(() => near(e), NaN)))
  if (!isTrig(g)) return { list: real(quiet(() => solveEquation(g, v), [])), repeats: false }
  // Repeating zeros: found with numbers, then named exactly where they are multiples of pi
  const list = realRoots(compileReal(simplify(g), [v]), -WINDOW, WINDOW, 8000).map((r): Expr => {
    for (const [unit, size] of [[num(1), 1], [PI, Math.PI]] as const) { const q = guessRational(r / size, 48, 1e-9); if (q) { const e = mul_(num(q), unit); if (quiet(() => isZeroExpr(subst(g, new Map([[v, e]]))), false)) return e } }
    return dec(new D(r).toSignificantDigits(14))
  })
  return { list, repeats: list.length > 1 }
}
/** Places where a part of the function can have a gap or a step. */
function suspects(raw: Expr, v: string): { list: Expr[]; repeats: boolean } {
  const list: Expr[] = []
  let repeats = false
  const add = (g: Expr) => { const z = zeros(g, v); list.push(...z.list); repeats ||= z.repeats }
  const go = (e: Expr) => {
    if (!has(e, v)) return
    if (e.k === 'div') add(e.d)
    if (e.k === 'pow') { if (isNum(e.e) ? e.e.v.sign() < 0 || !e.e.v.isInt() : true) add(e.b) }
    if (e.k === 'rel') add(sub_(e.l, e.r))
    if (e.k === 'fn') {
      const u = e.a[0]
      if (['ln', 'log', 'sqrt', 'abs', 'sign', 'root', 'atan2'].includes(e.name)) e.a.forEach(a => { if (a.k !== 'rel') add(a) })
      if (e.name === 'log' && e.a[1] && has(e.a[1], v)) add(sub_(e.a[1], num(1)))
      if (['tan', 'sec'].includes(e.name)) add(fn_('cos', u))
      if (['cot', 'csc'].includes(e.name)) add(fn_('sin', u))
      if (['coth', 'csch', 'asech', 'acsch'].includes(e.name)) add(u)
      if (['asin', 'acos', 'atanh', 'acosh', 'acoth', 'asech'].includes(e.name)) { add(sub_(u, num(1))); add(sub_(u, num(-1))) }
      if (['gamma', 'factorial', 'floor', 'ceil', 'round', 'frac', 'mod'].includes(e.name)) {
        const w = e.name === 'mod' ? simplify({ k: 'div', n: u, d: e.a[1] }) : u, f = compileReal(simplify(w), [v]), ys = Array.from({ length: 401 }, (_, i) => f(-WINDOW + (i * WINDOW) / 200)).filter(Number.isFinite), half = e.name === 'round' ? 0.5 : 0
        const [lo, hi] = [Math.ceil(Math.min(...ys) - half), Math.floor(Math.max(...ys) - half)]
        if (hi - lo > 80) throw new MathError('This function has too many steps to list. Enter a point to test.', 'limit')
        for (let n = lo; n <= hi; n++) add(sub_(w, num(2 * n + 2 * half, 2)))
        repeats = true
      }
    }
    children(e).forEach(go)
  }
  go(raw)
  const seen = new Map(list.map(e => [key(e), e]))
  return { list: [...seen.values()], repeats }
}
export function judge(raw: Expr, f: Expr, v: string, at: Expr): Place {
  const x = near(at), value = valueAt(raw, v, at), base = { at, x, value }
  let L: LimitAnswer | null = null
  try { L = limitOf(f, v, at) } catch (err) { if (!(err instanceof MathError)) throw err }
  if (!L) {
    const g = compileReal(f, [v]), [l, r] = [g(x - 1e-7), g(x + 1e-7)], y = value ? near(value) : NaN
    if (!Number.isFinite(l) || !Number.isFinite(r) || Math.max(Math.abs(l), Math.abs(r)) > 1e4) return { ...base, L, kind: 'infinite' }
    return { ...base, L, kind: Math.abs(l - r) > 1e-4 * Math.max(1, Math.abs(l)) ? 'jump' : Math.abs(y - l) < 1e-4 * Math.max(1, Math.abs(l)) ? 'continuous' : 'hole' }
  }
  const { left, right } = L, out = (kind: BreakKind): Place => ({ ...base, L, kind })
  if (!left!.real && !right!.real) return out('outside')
  if (!left!.real || !right!.real) { const s = (left!.real ? left : right)!.value; return out(!s ? 'swings' : infSign(s) ? 'infinite' : 'edge') }
  if (!left!.value || !right!.value) return out('swings')
  if (infSign(left!.value) || infSign(right!.value)) return out('infinite')
  if (!sameValue(left!.value, right!.value)) return out('jump')
  return out(value && sameValue(value, left!.value) ? 'continuous' : 'hole')
}
/** Is f defined at the end of an interval, with the same value as its limit from inside? */
const joins = (p: Place, side: 'left' | 'right') => { const s = p.L?.[side]?.value; return !!p.value && !!s && !infSign(s) && sameValue(p.value, s) }

export function continuity(raw: Expr, v: string): Continuity {
  const f = simplify(raw)
  if ([...freeSyms(f)].some(x => x !== v)) throw new MathError('Give the other letters a value first, or enter a point to test')
  const { list, repeats } = suspects(raw, v), all = list.map(at => judge(raw, f, v, at)).filter(p => Number.isFinite(p.x) && p.kind !== 'continuous').sort((a, b) => a.x - b.x)
  const places = all.filter((p, i) => !i || Math.abs(p.x - all[i - 1].x) > 1e-9), g = compileReal(f, [v]), spans: Span[] = []
  if (!repeats) for (let i = 0; i <= places.length; i++) {
    const lo = places[i - 1], hi = places[i], mid = !lo && !hi ? [0.1234] : !lo ? [hi.x - 1.1] : !hi ? [lo.x + 1.1] : [0.3, 0.71].map(t => lo.x + t * (hi.x - lo.x))
    if (mid.some(m => Number.isFinite(g(m)))) spans.push({ lo: lo?.at ?? null, hi: hi?.at ?? null, loIn: !!lo && joins(lo, 'right'), hiIn: !!hi && joins(hi, 'left') })
  }
  return { places: places.filter(p => p.kind !== 'outside'), spans, repeats }
}
