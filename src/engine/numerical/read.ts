import { type Expr, freeSyms, isSym, has, contains } from '../ast'
import { compileReal } from '../compile'
import { MathError, trace } from '../errors'
import { approx, evalC } from '../evalnum'
import { emptyScope, names, readInput, resolve, type Scope } from '../evaluate'
import { FUNCTIONS } from '../functions'
import { C, D, type Dec, withPrec } from '../numeric'
import { odeTypeset } from '../ode'
import { toLatex } from '../print'
import { simplify, sub_ } from '../simplify'
import type { Fields } from './topics'
import type { NumAnswer, Plot } from './types'

export type F1 = (x: number) => number
/** A function of some letters: its expression, and the same on ordinary numbers. */
export interface Fun { e: Expr; f: (...x: number[]) => number; latex: string }
const BUILT_IN = new Set(names(emptyScope()).vars)
const RAD = (s: Scope): Scope => ({ ...s, settings: { ...s.settings, angle: 'rad' } })

/** Reads the boxes of the page. */
export class Reader {
  notes: string[] = []
  readonly scope: Scope
  constructor(readonly q: Fields, scope: Scope, radians = false) { this.scope = radians ? RAD(scope) : scope; if (radians && scope.settings.angle !== 'rad') this.notes.push('Angles are in radians here, whatever the angle setting is.') }
  text(k: string) { return (this.q[k] ?? '').trim() }
  expr(k: string, what: string): Expr {
    const t = this.text(k)
    if (!t) throw new MathError(`Enter ${what}`, 'syntax')
    const e = readInput(t, this.scope)
    return e.k === 'assign' ? e.value : e
  }
  /** A constant, which can be a formula such as pi/2. Infinity is allowed only where it makes sense. */
  value(k: string, what: string, infinite = false): number { return this.constant(this.expr(k, what), what, infinite) }
  constant(e0: Expr, what: string, infinite = false): number {
    const e = simplify(resolve(e0, this.scope)), left = [...freeSyms(e)]
    if (left.length) throw new MathError(`${left.join(', ')} has no value yet, so ${what} is not a number`)
    if (contains(e, x => isSym(x, 'inf'))) { if (!infinite) throw new MathError(`Use a finite number for ${what}`); return isSym(e) ? Infinity : -Infinity }
    const z = approx(e, 18)
    if (!z.im.isZero()) throw new MathError(`Use a real number for ${what}`)
    return z.re.toNumber()
  }
  whole(k: string, what: string, min: number, max: number): number { const v = this.value(k, what); if (!Number.isInteger(v) || v < min || v > max) throw new MathError(`Use a whole number from ${min} to ${max} for ${what}`); return v }
  tol(): number { const v = this.value('tol', 'the tolerance'); if (!(v > 0) || v > 1) throw new MathError('The tolerance must be above 0 and at most 1'); return v }
  /** The limits of an interval, in order. */
  range(infinite = false): [number, number] { const a = this.value('a', 'the start of the interval', infinite), b = this.value('b', 'the end of the interval', infinite); if (a === b) throw new MathError('The two ends of the interval must be different'); return infinite || a < b ? [a, b] : [b, a] }
  /** The letters without a value. x counts as a letter even when it has a stored value. */
  letters(e: Expr): string[] { return [...freeSyms(e)].filter(v => v === 'x' || (!Object.hasOwn(this.scope.vars, v) && !BUILT_IN.has(v))).sort() }
  /** A function of the given letters. Everything else needs a value. */
  fun(e0: Expr, v: string[], what = 'The function'): Fun {
    const e = simplify(resolve(e0, this.scope, v)), left = [...freeSyms(e)].filter(q => !v.includes(q))
    if (left.length) throw new MathError(`${what} has the letter${left.length > 1 ? 's' : ''} ${left.join(', ')}, without a value. Store one first, such as ${left[0]} := 2.`)
    if (e.k === 'rel' || e.k === 'list' || e.k === 'mat') throw new MathError(`${what} must be a single expression`, 'type')
    if (this.scope.settings.angle !== 'rad' && contains(e0, x => x.k === 'fn' && !!FUNCTIONS[x.name]?.angle)) { const t = `Angles are in ${this.scope.settings.angle === 'deg' ? 'degrees' : 'gradians'}, as in the settings.`; if (!this.notes.includes(t)) this.notes.push(t) }
    return { e, f: compileReal(e, v), latex: toLatex(e0) }
  }
  /** A function of one letter. The letter is x, or the only one without a value. */
  one(k: string, what: string): Fun & { v: string; raw: Expr } {
    let raw = this.expr(k, what)
    if (raw.k === 'rel' && raw.op === '=' && isSym(raw.l) && !has(raw.r, raw.l.name)) raw = raw.r
    const v = this.letter(raw)
    return { ...this.fun(raw, [v]), v, raw }
  }
  letter(raw: Expr): string { const all = this.letters(raw); if (all.includes('x')) return 'x'; if (all.length > 1) throw new MathError(`The function has the letters ${all.join(', ')}. Give all but one of them a value.`); return all[0] ?? 'x' }
  /** Several numbers with commas or spaces between them, or the name of a stored list. */
  numbers(k: string, what: string): number[] { return split(this.text(k)).flatMap(t => { const e = readInput(t, this.scope), v = simplify(resolve(e, this.scope)); return v.k === 'list' ? v.a.map(q => this.constant(q, what)) : [this.constant(e, what)] }) }
}
/** A differential equation as LaTeX, in the order in which it was written. */
export const asTyped = (src: string, r: Reader): string => (/\\/.test(src) ? src : odeTypeset(src, names(r.scope)))
/** Splits at commas, semicolons, lines and spaces, outside brackets. */
export function split(t: string): string[] {
  const s = t.replace(/^\s*[([{]([^()[\]{}]*)[)\]}]\s*$/, '$1'), out: string[] = []
  let depth = 0, cur = ''
  const comma = /[,;\n]/.test(s)
  for (const c of s) { if ('([{'.includes(c)) depth++; if (')]}'.includes(c)) depth--; if (!depth && (comma ? /[,;\n]/ : /\s/).test(c)) { out.push(cur); cur = '' } else cur += c }
  return [...out, cur].map(x => x.trim()).filter(Boolean)
}
export const bothSides = (e: Expr): Expr => (e.k === 'rel' ? sub_(e.l, e.r) : e)

/** A short number for sentences and formulas. */
export const text = (v: number, d = 6) => { if (!Number.isFinite(v)) return v > 0 ? '∞' : v < 0 ? '-∞' : 'no value'; const r = +v.toPrecision(d); return String(Object.is(r, -0) ? 0 : r).replace('e+', 'e') }
export const tex = (v: number, d = 12) => { const m = /^(.*)e(.*)$/.exec(text(v, d)); return m ? `${m[1]}\\times 10^{${m[2]}}` : text(v, d).replace('∞', '\\infty') }
/** A number as calculator text. It keeps the mark of a decimal value. */
export const store = (v: number) => { const t = text(v, 15), m = /^(.*)e(.*)$/.exec(t); return `approx(${m ? `${m[1]}*10^(${m[2]})` : t})` }
export const relative = (e: number, v: number) => (v ? Math.abs(e / v) : null)
/** Points of a curve. Places without a value stay in the list, so that the line breaks there. */
export const curveOf = (f: F1, a: number, b: number, n = 320): [number, number][] => Array.from({ length: n + 1 }, (_, i) => { const x = a + ((b - a) * i) / n; return [x, f(x)] })
export const blank = (asked: string): NumAnswer => ({ asked, answer: '', store: '', ok: true, say: '', error: null, facts: [], notes: [], warnings: [], plots: [], tables: [], graph: [] })
/** Errors for a chart with a logarithmic scale, where zero has no place. */
export const logPoints = (p: [number, number][]): [number, number][] => p.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y) && y > 0)
export const hasPoints = (p: Plot) => p.series.some(s => s.points.length > 1)

const at = (e: Expr, v: string, x: Dec): Dec | null => { try { const z = evalC(e, new Map([[v, new C(x)]])); return z.im.abs().lt(z.re.abs().times('1e-25').plus('1e-30')) ? z.re : null } catch (err) { if (err instanceof MathError) return null; throw err } }
/** The root near x to 30 digits, by Newton's method. Null when it does not settle close to x. */
export function sharpRoot(e: Expr, d: Expr, v: string, x0: number): number | null {
  const until = Date.now() + 1500
  try {
    return withPrec(40, () => {
      let x = new D(x0), last = new D(Infinity)
      for (let k = 0; k < 220 && Date.now() < until; k++) {
        const f = at(e, v, x)
        if (!f) return null
        if (f.isZero()) return x.toNumber()
        const s = at(d, v, x)
        if (!s || s.isZero()) return null
        const h = f.div(s), y = x.minus(h)
        if (y.minus(x0).abs().gt(1e-2 * Math.max(1, Math.abs(x0)))) return null
        x = y
        if (h.abs().lt(D.max(x.abs(), '1e-6').times('1e-24'))) return x.toNumber()
        if (k > 60 && h.abs().gte(last)) return null
        last = h.abs()
      }
      return null
    })
  } catch (err) { if (err instanceof MathError) return null; throw err }
}
/** An exact value as a number, or null. */
export function valueAt(e: Expr, v: string, x: number): number | null { try { return withPrec(40, () => at(e, v, new D(x))?.toNumber() ?? null) } catch (err) { if (err instanceof MathError) return null; throw err } }
export const quiet = <T>(f: () => T): T | null => { try { return f() } catch (err) { if (err instanceof MathError) return null; throw err } }
/** Runs f and tells whether the engine had to calculate with decimals. */
export function traced<T>(f: () => T): { v: T; numerical: boolean } { trace.reset(); const v = f(); return { v, numerical: trace.numerical } }
