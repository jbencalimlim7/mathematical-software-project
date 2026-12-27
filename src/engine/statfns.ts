import { MathError, trace } from './errors'
import { runtime } from './compile'
import { DISTS, type DistId, between, checkParams, quantile } from './distributions'
import { type FnDef, FUNCTIONS, real } from './functions'
import { C } from './numeric'
import { realValue } from './evalnum'
import { gather } from './stats'
import { type Expr, HALF, ONE, ZERO, intOf, isConst, num } from './ast'
import { add_, div_, fn_, mul_, pow_, rules, sub_ } from './simplify'

/**
 * Distribution and data functions of the calculator. A continuous "cdf" is the area between two
 * values, as on the fx-991 and graphing calculators; a discrete one is P(X ≤ k).
 * Exact rules are used where a short formula exists. The rest is double precision, shown to 13 digits.
 */
const direct = (f: (a: number[]) => number) => (...a: C[]): C => {
  const v = f(a.map(z => real(z, 'A distribution').toNumber()))
  if (Number.isNaN(v)) throw new MathError('This has no value here')
  if (!Number.isFinite(v)) throw new MathError('This value is infinite')
  trace.numerical = true
  return C.of(Number(v.toPrecision(13)))
}
const js: Record<string, (...a: number[]) => number> = {}
Object.assign(runtime, { dist: js })
const add = (name: string, n: number, doc: string, eg: string, f: (a: number[]) => number) => {
  js[name] = (...a) => { try { return f(a) } catch { return NaN } }
  const def: FnDef = { n: [n, n], cat: 'Probability', doc, eg, num: direct(f), js: (...a) => `M.dist.${name}(${a})` }
  FUNCTIONS[name] = def
}
const three = (id: DistId, short: string, who: string, k: number, eg: string, x: string, area: string) => {
  const d = DISTS[id], ok = (p: number[]) => { checkParams(d, p); return p }
  add(`${short}pdf`, k + 1, `Density of ${who} at x`, `${short}pdf(${x}, ${eg})`, ([v, ...p]) => d.pdf(v, ok(p)))
  add(`${short}cdf`, k + 2, `P(a < X < b) for ${who}`, `${short}cdf(${area}, ${eg})`, ([a, b, ...p]) => between(d, a, b, ok(p)))
  add(`inv${short}`, k + 1, `Value with left-tail probability p, for ${who}`, `inv${short}(0.95, ${eg})`, ([v, ...p]) => quantile(d, v, ok(p)))
}
three('t', 't', "Student's t with ν degrees of freedom", 1, '10', '1', '-2, 2')
three('chisq', 'chisq', 'chi-square with k degrees of freedom', 1, '4', '3', '0, 3')
three('f', 'f', 'F with d₁ and d₂ degrees of freedom', 2, '3, 20', '1', '0, 3')
three('gamma', 'gamma', 'the gamma distribution with shape k and scale θ', 2, '3, 2', '4', '0, 4')
three('beta', 'beta', 'the beta distribution with α and β', 2, '2, 5', '0.3', '0, 0.3')

const E: Expr = { k: 'sym', name: 'e' }, value = (e: Expr) => realValue(e, 20)
const ready = (...a: Expr[]) => a.every(isConst)
const need = (ok: boolean | undefined, text: string) => { if (!ok) throw new MathError(text) }
const whole = (e: Expr, what: string) => { const n = intOf(e); if (n === null || n < 0) throw new MathError(`${what} must be a whole number, 0 or larger`); return n }
const def = (name: string, n: [number, number], cat: FnDef['cat'], doc: string, eg: string) => { FUNCTIONS[name] = { n, cat, doc, eg } }
def('exppdf', [2, 2], 'Probability', 'Density of the exponential distribution with rate λ at x', 'exppdf(1, 0.5)')
rules.exppdf = (x, l) => { if (!ready(x, l)) return undefined; need(value(l)?.gt(0), 'The rate λ must be positive'); return value(x)?.lt(0) ? ZERO : mul_(l, pow_(E, mul_(num(-1), l, x))) }
def('expcdf', [3, 3], 'Probability', 'P(a < X < b) for the exponential distribution with rate λ', 'expcdf(0, 2, 0.5)')
rules.expcdf = (a, b, l) => {
  if (!ready(a, b, l)) return undefined
  need(value(l)?.gt(0), 'The rate λ must be positive')
  const s = (x: Expr) => (value(x)?.lte(0) ? ONE : pow_(E, mul_(num(-1), l, x)))
  return value(sub_(b, a))?.lte(0) ? ZERO : sub_(s(a), s(b))
}
def('unifcdf', [4, 4], 'Probability', 'P(c < X < d) when every value from a to b is equally likely, written unifcdf(c, d, a, b)', 'unifcdf(2, 5, 0, 10)')
rules.unifcdf = (c, d, a, b) => {
  if (!ready(a, b, c, d)) return undefined
  need(value(sub_(b, a))?.gt(0), 'The largest value must be above the smallest')
  const lo = value(sub_(c, a))?.lt(0) ? a : c, hi = value(sub_(d, b))?.gt(0) ? b : d, w = sub_(hi, lo)
  return value(w)?.lte(0) ? ZERO : div_(w, sub_(b, a))
}
const chance = (p: Expr, zero = true) => { const v = value(p); need(!!v && (zero ? v.gte(0) : v.gt(0)) && v.lte(1), 'A probability must be between 0 and 1') }
def('geompdf', [2, 2], 'Probability', 'P(the first success is on try k), with success probability p', 'geompdf(3, 1/6)')
rules.geompdf = (k, p) => { if (!ready(k, p)) return undefined; chance(p, false); const n = whole(k, 'k'); return n < 1 ? ZERO : n === 1 ? p : mul_(p, pow_(sub_(ONE, p), n - 1)) }
def('geomcdf', [2, 2], 'Probability', 'P(the first success is on try k or earlier)', 'geomcdf(3, 1/6)')
rules.geomcdf = (k, p) => { if (!ready(k, p)) return undefined; chance(p, false); const n = whole(k, 'k'); return n < 1 ? ZERO : sub_(ONE, pow_(sub_(ONE, p), n)) }
def('hyperpdf', [4, 4], 'Probability', 'P(k special items) when n items are drawn from N, of which K are special: hyperpdf(k, N, K, n)', 'hyperpdf(1, 52, 4, 5)')
rules.hyperpdf = (k, N, K, n) => {
  if (!ready(k, N, K, n)) return undefined
  const [a, t, s, d] = [whole(k, 'k'), whole(N, 'N'), whole(K, 'K'), whole(n, 'n')]
  need(s <= t && d <= t, 'The special items and the drawn items cannot be more than the total')
  return a > Math.min(s, d) || d - a > t - s ? ZERO : div_(mul_(fn_('nCr', K, k), fn_('nCr', num(t - s), num(d - a))), fn_('nCr', N, n))
}
def('hypercdf', [4, 4], 'Probability', 'P(at most k special items) when n items are drawn from N, of which K are special', 'hypercdf(1, 52, 4, 5)')
rules.hypercdf = (k, N, K, n) => {
  if (!ready(k, N, K, n)) return undefined
  const top = Math.min(whole(k, 'k'), whole(K, 'K'), whole(n, 'n'))
  if (top > 3000) throw new MathError('k is too large for an exact sum', 'limit')
  return add_(...Array.from({ length: top + 1 }, (_, i) => fn_('hyperpdf', num(i), N, K, n)))
}

// ------------------------------------------------------------- lists of data
def('percentile', [2, 2], 'Statistics', 'Value below which p percent of the data lies', 'percentile({1, 2, 3, 4}, 90)')
rules.percentile = (x, p) => {
  const s = gather.sorted(gather.data([x])), v = value(p)
  need(!!v && v.gte(0) && v.lte(100), 'A percentile must be from 0 to 100')
  const at = div_(mul_(num(s.length - 1), p), num(100)), i = value(at)!.floor().toNumber(), f = sub_(at, num(i))
  return i + 1 < s.length ? add_(s[i], mul_(f, sub_(s[i + 1], s[i]))) : s[i]
}
def('iqr', [1, 999], 'Statistics', 'Interquartile range, Q₃ − Q₁', 'iqr({1, 2, 3, 4, 5, 6})')
rules.iqr = (...a) => { const s = gather.sorted(gather.data(a)), h = s.length >> 1; return h ? sub_(gather.mid(s.slice(s.length - h)), gather.mid(s.slice(0, h))) : ZERO }
const moment = (x: Expr[], k: number) => { const m = gather.mean(x); return add_(...x.map(v => pow_(sub_(v, m), k))) }
const varied = (s: Expr) => need(!value(s)?.isZero(), 'Every value is the same, so this has no value')
def('skewness', [1, 999], 'Statistics', 'Sample skewness: above 0 when the long tail is on the right', 'skewness({1, 2, 2, 9})')
rules.skewness = (...a) => { const x = gather.data(a), n = x.length; need(n > 2, 'Skewness needs at least three values'); const s2 = div_(moment(x, 2), num(n - 1)); varied(s2); return div_(mul_(num(n), moment(x, 3)), mul_(num((n - 1) * (n - 2)), s2, pow_(s2, HALF))) }
def('kurtosis', [1, 999], 'Statistics', 'Sample excess kurtosis: about 0 for bell-shaped data', 'kurtosis({1, 2, 2, 3, 9})')
rules.kurtosis = (...a) => { const x = gather.data(a), n = x.length; need(n > 3, 'Kurtosis needs at least four values'); const s2 = div_(moment(x, 2), num(n - 1)); varied(s2); return sub_(div_(mul_(num(n * (n + 1)), moment(x, 4)), mul_(num((n - 1) * (n - 2) * (n - 3)), pow_(s2, 2))), num(3 * (n - 1) ** 2, (n - 2) * (n - 3))) }
const pairs = (x: Expr, y: Expr): [Expr[], Expr[], Expr] => { const a = gather.data([x]), b = gather.data([y]); need(a.length === b.length, `There are ${a.length} x values but ${b.length} y values`); need(a.length > 1, 'This needs at least two pairs'); const p = gather.mean(a), q = gather.mean(b); return [a, b, add_(...a.map((v, i) => mul_(sub_(v, p), sub_(b[i], q))))] }
def('covariance', [2, 2], 'Statistics', 'Sample covariance of two lists', 'covariance({1, 2, 3}, {2, 4, 7})')
rules.covariance = (x, y) => { const [a, , s] = pairs(x, y); return div_(s, num(a.length - 1)) }
def('corr', [2, 2], 'Statistics', 'Correlation coefficient r of two lists, from −1 to 1', 'corr({1, 2, 3}, {2, 4, 7})')
rules.corr = (x, y) => { const [a, b, s] = pairs(x, y), u = moment(a, 2), v = moment(b, 2); varied(u); varied(v); return div_(s, pow_(mul_(u, v), HALF)) }
