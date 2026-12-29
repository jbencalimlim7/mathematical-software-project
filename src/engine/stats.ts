import { chance } from './random'
import { MathError } from './errors'
import { compileReal } from './compile'
import { D } from './numeric'
import { realValue } from './evalnum'
import { gaussSolve } from './solve'
import { add_, div_, fn_, mul_, pow_, rules, simplify, sub_ } from './simplify'
import { type Expr, HALF, ONE, ZERO, dec, intOf, isConst, isNum, key, list, num } from './ast'
import { logisticFit, sineFit } from './curvefit'
import { Q } from './rational'

const data = (a: Expr[]): Expr[] => {
  const x = a.flatMap(e => (e.k === 'list' ? [...e.a] : e.k === 'mat' ? e.rows.flat() : [e]))
  if (!x.length) throw new MathError('The list is empty')
  return x
}
const sorted = (x: Expr[]) => {
  const v = x.map(e => ({ e, v: realValue(e, 20) }))
  if (v.some(o => !o.v)) throw new MathError('This needs real numbers')
  return v.sort((a, b) => a.v!.cmp(b.v!)).map(o => o.e)
}
const mean = (x: Expr[]) => div_(add_(...x), num(x.length))
const spread = (x: Expr[], ddof: number) => {
  if (x.length - ddof < 1) throw new MathError('The sample variance needs at least two values')
  const m = mean(x)
  return div_(add_(...x.map(v => pow_(sub_(v, m), 2))), num(x.length - ddof))
}
const mid = (s: Expr[]) => (s.length % 2 ? s[s.length >> 1] : mul_(HALF, add_(s[s.length / 2 - 1], s[s.length / 2])))
/** Shared by the functions in statfns.ts. */
export const gather = { data, sorted, mean, mid }
rules.mean = (...a) => mean(data(a))
rules.total = (...a) => add_(...data(a))
rules.median = (...a) => mid(sorted(data(a)))
rules.mode = (...a) => {
  const c = new Map<string, { e: Expr; n: number }>()
  for (const e of data(a)) { const o = c.get(key(e)); if (o) o.n++; else c.set(key(e), { e, n: 1 }) }
  const top = Math.max(...[...c.values()].map(o => o.n))
  return list([...c.values()].filter(o => o.n === top).map(o => o.e))
}
rules.variance = (...a) => spread(data(a), 0)
rules.svariance = (...a) => spread(data(a), 1)
rules.stdev = (...a) => pow_(spread(data(a), 0), HALF)
rules.sstdev = (...a) => pow_(spread(data(a), 1), HALF)

// discrete distributions, exact for rational p
const prob = (p: Expr) => { const v = realValue(p, 15); if (!v || v.lt(0) || v.gt(1)) throw new MathError('A probability must be between 0 and 1') }
const count = (e: Expr, what: string) => { const n = intOf(e); if (n === null || n < 0) throw new MathError(`${what} must be a whole number that is 0 or larger`); return n }
const ok = (...a: Expr[]) => a.every(isConst)
rules.binompdf = (k, n, p) => {
  if (!ok(k, n, p)) return undefined
  prob(p)
  const K = count(k, 'k'), N = count(n, 'n')
  if (K > N) return ZERO
  const q = sub_(ONE, p), f = (b: Expr, e: number) => (e ? pow_(b, e) : ONE)
  return mul_(fn_('nCr', n, k), f(p, K), f(q, N - K))
}
rules.binomcdf = (k, n, p) => {
  if (!ok(k, n, p)) return undefined
  const K = Math.min(count(k, 'k'), count(n, 'n'))
  if (K > 5000) throw new MathError('k is too large for an exact sum', 'limit')
  return add_(...Array.from({ length: K + 1 }, (_, i) => fn_('binompdf', num(i), n, p)))
}
const lambda = (l: Expr) => { const v = realValue(l, 15); if (!v || v.lte(0)) throw new MathError('The mean λ must be positive') }
rules.poissonpdf = (k, l) => {
  if (!ok(k, l)) return undefined
  lambda(l)
  const K = count(k, 'k')
  return mul_(pow_({ k: 'sym', name: 'e' }, mul_(num(-1), l)), K ? pow_(l, K) : ONE, pow_(fn_('factorial', k), -1))
}
rules.poissoncdf = (k, l) => {
  if (!ok(k, l)) return undefined
  const K = count(k, 'k')
  if (K > 2000) throw new MathError('k is too large for an exact sum', 'limit')
  return add_(...Array.from({ length: K + 1 }, (_, i) => fn_('poissonpdf', num(i), l)))
}
rules.random = () => dec(new D(Math.floor(chance() * 1e10)).div(1e10))
rules.randint = (a, b) => {
  const [x, y] = [intOf(a), intOf(b)]
  if (x === null || y === null || x > y) throw new MathError('randint needs whole numbers a ≤ b')
  return num(x + Math.floor(chance() * (y - x + 1)))
}

// ------------------------------------------------------------- data tables
export interface OneVar { n: number; mean: number; sum: number; sum2: number; sigma2: number; sigma: number; s2: number; s: number; min: number; q1: number; median: number; q3: number; max: number; mode: number[] }
/** One-variable statistics with optional frequencies. Quartiles are medians of the halves, as on the fx-991. */
export function oneVar(x: number[], freq?: number[]): OneVar {
  const f = freq ?? x.map(() => 1)
  if (f.some(k => k < 0 || !Number.isFinite(k))) throw new MathError('Frequencies cannot be negative')
  const n = f.reduce((a, b) => a + b, 0)
  if (!n) throw new MathError('Enter some data first')
  const sum = x.reduce((s, v, i) => s + v * f[i], 0), m = sum / n
  const ss = x.reduce((s, v, i) => s + f[i] * (v - m) ** 2, 0)
  const s = x.map((v, i) => ({ v, f: f[i] })).filter(o => o.f > 0).sort((a, b) => a.v - b.v)
  const whole = f.every(Number.isInteger)
  const at = (k: number) => { let c = 0; for (const o of s) { c += o.f; if (k <= c) return o.v } return s[s.length - 1].v }
  const med = (lo: number, hi: number) => { const c = hi - lo + 1; return c <= 0 ? NaN : c % 2 ? at(lo + (c - 1) / 2) : (at(lo + c / 2 - 1) + at(lo + c / 2)) / 2 }
  const h = Math.floor(n / 2), top = Math.max(...s.map(o => o.f))
  return {
    n, sum, mean: m, sum2: x.reduce((a, v, i) => a + v * v * f[i], 0), sigma2: ss / n, sigma: Math.sqrt(ss / n), s2: n > 1 ? ss / (n - 1) : NaN, s: n > 1 ? Math.sqrt(ss / (n - 1)) : NaN,
    min: s[0].v, max: s[s.length - 1].v, median: whole ? med(1, n) : NaN, q1: whole ? (n === 1 ? s[0].v : med(1, h)) : NaN, q3: whole ? (n === 1 ? s[0].v : med(n - h + 1, n)) : NaN,
    mode: s.filter(o => o.f === top).map(o => o.v),
  }
}
export type Model = 'linear' | 'quadratic' | 'log' | 'exp' | 'abexp' | 'power' | 'inverse' | 'logistic' | 'sine'
export const MODELS: Record<Model, { label: string; tex: string }> = {
  linear: { label: 'Linear', tex: 'y=a+bx' }, quadratic: { label: 'Quadratic', tex: 'y=a+bx+cx^2' }, log: { label: 'Logarithmic', tex: 'y=a+b\\ln x' },
  exp: { label: 'e exponential', tex: 'y=ae^{bx}' }, abexp: { label: 'ab exponential', tex: 'y=ab^x' }, power: { label: 'Power', tex: 'y=ax^b' }, inverse: { label: 'Inverse', tex: 'y=a+b/x' },
  logistic: { label: 'Logistic (S-curve)', tex: 'y=\\dfrac{a}{1+e^{-b(x-c)}}' }, sine: { label: 'Sine wave', tex: 'y=a\\sin(bx+c)+d' },
}
export interface Regression { model: Model; a: number; b: number; c?: number; d?: number; r: number | null; r2: number; text: string; predict: (x: number) => number }
/** Least-squares regression. As on the fx-991, the exponential and power models are fitted after taking logarithms. */
export function regression(model: Model, x: number[], y: number[]): Regression {
  const n = x.length
  if (n < (model === 'quadratic' ? 3 : 2)) throw new MathError('There are too few points for this model')
  const pos = (v: number[], name: string) => { if (v.some(t => t <= 0)) throw new MathError(`This model needs every ${name} value to be positive`) }
  if (model === 'log' || model === 'power') pos(x, 'x')
  if (['exp', 'abexp', 'power'].includes(model)) pos(y, 'y')
  if (model === 'inverse' && x.includes(0)) throw new MathError('This model cannot use x = 0')
  const fit = (u: number[], v: number[]) => {
    const mu = u.reduce((a, b) => a + b) / n, mv = v.reduce((a, b) => a + b) / n
    const suu = u.reduce((s, t) => s + (t - mu) ** 2, 0), svv = v.reduce((s, t) => s + (t - mv) ** 2, 0), suv = u.reduce((s, t, i) => s + (t - mu) * (v[i] - mv), 0)
    if (suu === 0) throw new MathError('Every x value is the same, so no curve can be fitted')
    return { b: suv / suu, a: mv - (suv / suu) * mu, r: svv === 0 ? 1 : suv / Math.sqrt(suu * svv) }
  }
  const g = (v: number) => Number(v.toPrecision(12)).toString(), plus = (v: number) => ` ${v < 0 ? '-' : '+'} ${g(Math.abs(v))}`
  const done = (a: number, b: number, r: number | null, text: string, predict: (x: number) => number, c?: number, d?: number): Regression => {
    const my = y.reduce((s, t) => s + t) / n, sst = y.reduce((s, t) => s + (t - my) ** 2, 0), sse = y.reduce((s, t, i) => s + (t - predict(x[i])) ** 2, 0)
    return { model, a, b, c, d, r, r2: sst === 0 ? 1 : 1 - sse / sst, text, predict }
  }
  switch (model) {
    case 'linear': { const { a, b, r } = fit(x, y); return done(a, b, r, `${g(a)} + ${g(b)}*x`, t => a + b * t) }
    case 'log': { const { a, b, r } = fit(x.map(Math.log), y); return done(a, b, r, `${g(a)} + ${g(b)}*ln(x)`, t => a + b * Math.log(t)) }
    case 'inverse': { const { a, b, r } = fit(x.map(t => 1 / t), y); return done(a, b, r, `${g(a)} + ${g(b)}/x`, t => a + b / t) }
    case 'exp': { const { a, b, r } = fit(x, y.map(Math.log)), A = Math.exp(a); return done(A, b, r, `${g(A)}*exp(${g(b)}*x)`, t => A * Math.exp(b * t)) }
    case 'abexp': { const { a, b, r } = fit(x, y.map(Math.log)), A = Math.exp(a), B = Math.exp(b); return done(A, B, r, `${g(A)}*${g(B)}^x`, t => A * B ** t) }
    case 'power': { const { a, b, r } = fit(x.map(Math.log), y.map(Math.log)), A = Math.exp(a); return done(A, b, r, `${g(A)}*x^(${g(b)})`, t => A * t ** b) }
    case 'logistic': { const { a, b, c } = logisticFit(x, y); return done(a, b, null, `${g(a)}/(1 + exp(${g(-b)}*(x${plus(-c)})))`, t => a / (1 + Math.exp(-b * (t - c))), c) }
    // The angle is in radians, also when the calculator is set to degrees
    case 'sine': { const { a, b, c, d } = sineFit(x, y); return done(a, b, null, `${g(a)}*sin(radians(${g(b)}*x${plus(c)}))${plus(d)}`, t => a * Math.sin(b * t + c) + d, c, d) }
    case 'quadratic': {
      const m = x.reduce((s, t) => s + t) / n, u = x.map(t => t - m), S = (k: number) => u.reduce((s, t) => s + t ** k, 0), T = (k: number) => u.reduce((s, t, i) => s + t ** k * y[i], 0)
      const s = gaussSolve([[n, S(1), S(2)], [S(1), S(2), S(3)], [S(2), S(3), S(4)]], [T(0), T(1), T(2)])
      if (!s) throw new MathError('A quadratic needs at least three different x values')
      const [p, q, c] = s, b = q - 2 * c * m, a = p - q * m + c * m * m
      return done(a, b, null, `${g(a)} + ${g(b)}*x + ${g(c)}*x^2`, t => a + b * t + c * t * t, c)
    }
  }
}
export { compileReal, isNum, Q, simplify }
