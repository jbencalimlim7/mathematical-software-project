import { MathError } from './errors'

/**
 * Probability distributions in double precision. Each has a lower tail (cdf) and an upper tail (sf)
 * computed separately, so that a very small p-value is not lost in 1 - cdf.
 */
const LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]
export function lgamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x)
  if (x > 1e5) return (x - 0.5) * Math.log(x) - x + 0.9189385332046727 + 1 / (12 * x) - 1 / (360 * x ** 3)
  x -= 1
  let a = LG[0]
  for (let i = 1; i < 9; i++) a += LG[i] / (x + i)
  const t = x + 7.5
  return 0.9189385332046727 + (x + 0.5) * Math.log(t) - t + Math.log(a)
}
const TINY = 1e-300, EPS = 1e-16
/** Regularised incomplete gamma functions: [P(a, x), Q(a, x)]. */
export function gammaPQ(a: number, x: number): [number, number] {
  if (!(x > 0)) return [0, 1]
  if (x === Infinity) return [1, 0]
  const front = Math.exp(a * Math.log(x) - x - lgamma(a)), limit = 1000 + 20 * Math.sqrt(a)
  if (x < a + 1) {
    let t = 1 / a, s = t
    for (let n = 1; n < limit; n++) { t *= x / (a + n); s += t; if (t < s * EPS) break }
    const p = Math.min(1, s * front)
    return [p, 1 - p]
  }
  let b = x + 1 - a, c = 1 / TINY, d = 1 / b, h = d
  for (let i = 1; i < limit; i++) {
    const an = -i * (i - a)
    b += 2
    d = an * d + b; if (Math.abs(d) < TINY) d = TINY
    c = b + an / c; if (Math.abs(c) < TINY) c = TINY
    d = 1 / d
    const del = d * c
    h *= del
    if (Math.abs(del - 1) < EPS * 4) break
  }
  const q = Math.min(1, front * h)
  return [1 - q, q]
}
/** Regularised incomplete beta function: [I_x(a, b), 1 - I_x(a, b)]. `y` is 1 - x, passed separately to keep its digits. */
export function betaI(x: number, a: number, b: number, y = 1 - x): [number, number] {
  if (!(x > 0)) return [0, 1]
  if (!(y > 0)) return [1, 0]
  const front = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(y))
  const cf = (x: number, a: number, b: number) => {
    let c = 1, d = 1 - ((a + b) * x) / (a + 1)
    if (Math.abs(d) < TINY) d = TINY
    d = 1 / d
    let h = d
    for (let m = 1, limit = 1000 + 20 * Math.sqrt(a + b); m < limit; m++) {
      for (const k of [(m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m)), (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1))]) {
        d = 1 + k * d; if (Math.abs(d) < TINY) d = TINY
        c = 1 + k / c; if (Math.abs(c) < TINY) c = TINY
        d = 1 / d
        h *= d * c
      }
      if (Math.abs(d * c - 1) < EPS * 4) break
    }
    return h
  }
  if (x < (a + 1) / (a + b + 2)) { const p = Math.min(1, (front * cf(x, a, b)) / a); return [p, 1 - p] }
  const q = Math.min(1, (front * cf(y, b, a)) / b)
  return [1 - q, q]
}

export type DistId = 'normal' | 't' | 'chisq' | 'f' | 'exponential' | 'uniform' | 'gamma' | 'beta' | 'binomial' | 'poisson' | 'geometric' | 'hypergeometric'
export interface Param { label: string; tex: string; value: number; ok: (v: number, all: number[]) => boolean; rule: string }
export interface Dist {
  id: DistId; name: string; discrete: boolean
  /** When to use it, in plain words. */
  use: string
  /** What X stands for. */
  counts: string
  params: Param[]
  /** Density, or the probability of exactly x. */
  pdf: (x: number, p: number[]) => number
  cdf: (x: number, p: number[]) => number
  /** P(X > x). */
  sf: (x: number, p: number[]) => number
  mean: (p: number[]) => number
  variance: (p: number[]) => number
  support: (p: number[]) => [number, number]
}
const whole = (v: number) => Number.isInteger(v), pos = (v: number) => v > 0
const P = (label: string, tex: string, value: number, ok: Param['ok'], rule: string): Param => ({ label, tex, value, ok, rule })
const sd = P('Standard deviation σ', '\\sigma', 1, pos, 'must be positive'), chance = (v: number) => v >= 0 && v <= 1
const both = (f: (x: number, p: number[]) => [number, number]) => ({ cdf: (x: number, p: number[]) => f(x, p)[0], sf: (x: number, p: number[]) => f(x, p)[1] })
/** log(0) times 0 counts as 0 in a density. */
const xlog = (a: number, b: number) => (a === 0 ? 0 : a * Math.log(b))
const lchoose = (n: number, k: number) => lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1)
const hyper = (k: number, [N, K, n]: number[]) => (k < Math.max(0, n + K - N) || k > Math.min(n, K) ? 0 : Math.exp(lchoose(K, k) + lchoose(N - K, n - k) - lchoose(N, n)))
const normal = (z: number): [number, number] => { const [p, q] = gammaPQ(0.5, (z * z) / 2); return z < 0 ? [q / 2, 1 - q / 2] : [0.5 + p / 2, q / 2] }

export const DISTS: Record<DistId, Dist> = {
  normal: {
    id: 'normal', name: 'Normal', discrete: false, use: 'Measurements that gather around an average, such as heights or errors.', counts: 'the measured value',
    params: [P('Mean μ', '\\mu', 0, Number.isFinite, 'must be a number'), sd],
    pdf: (x, [m, s]) => Math.exp(-(((x - m) / s) ** 2) / 2) / (s * Math.sqrt(2 * Math.PI)), ...both((x, [m, s]) => normal((x - m) / s)), mean: p => p[0], variance: p => p[1] ** 2, support: () => [-Infinity, Infinity],
  },
  t: {
    id: 't', name: "Student's t", discrete: false, use: 'Means of small samples, when the true standard deviation is not known.', counts: 'the t statistic',
    params: [P('Degrees of freedom', '\\nu', 10, pos, 'must be positive')],
    pdf: (x, [v]) => Math.exp(lgamma((v + 1) / 2) - lgamma(v / 2) - ((v + 1) / 2) * Math.log1p((x * x) / v)) / Math.sqrt(v * Math.PI),
    ...both((x, [v]) => { if (!Number.isFinite(x)) return x > 0 ? [1, 0] : [0, 1]; const tail = betaI(v / (v + x * x), v / 2, 0.5, (x * x) / (v + x * x))[0] / 2; return x < 0 ? [tail, 1 - tail] : [1 - tail, tail] }),
    mean: ([v]) => (v > 1 ? 0 : NaN), variance: ([v]) => (v > 2 ? v / (v - 2) : v > 1 ? Infinity : NaN), support: () => [-Infinity, Infinity],
  },
  chisq: {
    id: 'chisq', name: 'Chi-square', discrete: false, use: 'Sums of squares, in tests on counts and on variances.', counts: 'the chi-square statistic',
    params: [P('Degrees of freedom', 'k', 4, pos, 'must be positive')],
    pdf: (x, [k]) => (x < 0 ? 0 : x === 0 ? (k === 2 ? 0.5 : k < 2 ? Infinity : 0) : Math.exp((k / 2 - 1) * Math.log(x) - x / 2 - (k / 2) * Math.LN2 - lgamma(k / 2))), ...both((x, [k]) => gammaPQ(k / 2, x / 2)), mean: p => p[0], variance: p => 2 * p[0], support: () => [0, Infinity],
  },
  f: {
    id: 'f', name: 'F', discrete: false, use: 'Comparing two variances, and analysis of variance.', counts: 'the F statistic',
    params: [P('Degrees of freedom, top', 'd_1', 3, pos, 'must be positive'), P('Degrees of freedom, bottom', 'd_2', 20, pos, 'must be positive')],
    pdf: (x, [a, b]) => (x < 0 ? 0 : x === 0 ? (a === 2 ? 1 : a < 2 ? Infinity : 0) : Math.exp((a / 2) * Math.log(a / b) + (a / 2 - 1) * Math.log(x) - ((a + b) / 2) * Math.log1p((a * x) / b) + lgamma((a + b) / 2) - lgamma(a / 2) - lgamma(b / 2))),
    ...both((x, [a, b]) => (x === Infinity ? [1, 0] : !(x > 0) ? [0, 1] : betaI((a * x) / (a * x + b), a / 2, b / 2, b / (a * x + b)))),
    mean: ([, b]) => (b > 2 ? b / (b - 2) : Infinity), variance: ([a, b]) => (b > 4 ? (2 * b * b * (a + b - 2)) / (a * (b - 2) ** 2 * (b - 4)) : b > 2 ? Infinity : NaN), support: () => [0, Infinity],
  },
  exponential: {
    id: 'exponential', name: 'Exponential', discrete: false, use: 'Waiting time until the next event, when events come at a steady rate.', counts: 'the waiting time',
    params: [P('Rate λ, events per unit of time', '\\lambda', 0.5, pos, 'must be positive')],
    pdf: (x, [l]) => (x < 0 ? 0 : l * Math.exp(-l * x)), cdf: (x, [l]) => (x <= 0 ? 0 : -Math.expm1(-l * x)), sf: (x, [l]) => (x <= 0 ? 1 : Math.exp(-l * x)), mean: p => 1 / p[0], variance: p => 1 / p[0] ** 2, support: () => [0, Infinity],
  },
  uniform: {
    id: 'uniform', name: 'Uniform', discrete: false, use: 'Every value between two limits is equally likely.', counts: 'the value',
    params: [P('Smallest a', 'a', 0, Number.isFinite, 'must be a number'), P('Largest b', 'b', 10, (v, p) => v > p[0], 'must be larger than the smallest value')],
    pdf: (x, [a, b]) => (x < a || x > b ? 0 : 1 / (b - a)), cdf: (x, [a, b]) => Math.max(0, Math.min(1, (x - a) / (b - a))), sf: (x, [a, b]) => Math.max(0, Math.min(1, (b - x) / (b - a))), mean: ([a, b]) => (a + b) / 2, variance: ([a, b]) => (b - a) ** 2 / 12, support: ([a, b]) => [a, b],
  },
  gamma: {
    id: 'gamma', name: 'Gamma', discrete: false, use: 'Total waiting time until several events have happened.', counts: 'the total waiting time',
    params: [P('Shape k', 'k', 3, pos, 'must be positive'), P('Scale θ', '\\theta', 2, pos, 'must be positive')],
    pdf: (x, [k, t]) => (x < 0 ? 0 : x === 0 ? (k === 1 ? 1 / t : k < 1 ? Infinity : 0) : Math.exp((k - 1) * Math.log(x / t) - x / t - lgamma(k)) / t), ...both((x, [k, t]) => gammaPQ(k, x / t)), mean: ([k, t]) => k * t, variance: ([k, t]) => k * t * t, support: () => [0, Infinity],
  },
  beta: {
    id: 'beta', name: 'Beta', discrete: false, use: 'An unknown proportion between 0 and 1.', counts: 'the proportion',
    params: [P('α', '\\alpha', 2, pos, 'must be positive'), P('β', '\\beta', 5, pos, 'must be positive')],
    pdf: (x, [a, b]) => (x < 0 || x > 1 ? 0 : Math.exp(xlog(a - 1, x) + xlog(b - 1, 1 - x) + lgamma(a + b) - lgamma(a) - lgamma(b))), ...both((x, [a, b]) => betaI(x, a, b)), mean: ([a, b]) => a / (a + b), variance: ([a, b]) => (a * b) / ((a + b) ** 2 * (a + b + 1)), support: () => [0, 1],
  },
  binomial: {
    id: 'binomial', name: 'Binomial', discrete: true, use: 'How many successes in a fixed number of independent tries.', counts: 'the number of successes',
    params: [P('Tries n', 'n', 10, v => whole(v) && v >= 0, 'must be a whole number, 0 or larger'), P('Chance of success p', 'p', 0.5, chance, 'must be from 0 to 1')],
    pdf: (k, [n, p]) => (!whole(k) || k < 0 || k > n ? 0 : Math.exp(lchoose(n, k) + xlog(k, p) + xlog(n - k, 1 - p))),
    ...both((x, [n, p]) => { const k = Math.floor(x); if (k < 0) return [0, 1]; if (k >= n) return [1, 0]; const [a, b] = betaI(p, k + 1, n - k); return [b, a] }), mean: ([n, p]) => n * p, variance: ([n, p]) => n * p * (1 - p), support: ([n]) => [0, n],
  },
  poisson: {
    id: 'poisson', name: 'Poisson', discrete: true, use: 'How many events happen in a fixed time or area, when you know the average.', counts: 'the number of events',
    params: [P('Average number λ', '\\lambda', 3, pos, 'must be positive')],
    pdf: (k, [l]) => (!whole(k) || k < 0 ? 0 : Math.exp(k * Math.log(l) - l - lgamma(k + 1))), ...both((x, [l]) => { const k = Math.floor(x); if (k < 0) return [0, 1]; if (k === Infinity) return [1, 0]; const [a, b] = gammaPQ(k + 1, l); return [b, a] }), mean: p => p[0], variance: p => p[0], support: () => [0, Infinity],
  },
  geometric: {
    id: 'geometric', name: 'Geometric', discrete: true, use: 'How many tries until the first success, with the successful try counted.', counts: 'the try that succeeds first',
    params: [P('Chance of success p', 'p', 0.25, v => v > 0 && v <= 1, 'must be above 0 and at most 1')],
    pdf: (k, [p]) => (!whole(k) || k < 1 ? 0 : p * (1 - p) ** (k - 1)), cdf: (x, [p]) => { const k = Math.floor(x); return k < 1 ? 0 : p === 1 ? 1 : -Math.expm1(k * Math.log1p(-p)) }, sf: (x, [p]) => { const k = Math.floor(x); return k < 1 ? 1 : (1 - p) ** k }, mean: p => 1 / p[0], variance: ([p]) => (1 - p) / (p * p), support: () => [1, Infinity],
  },
  hypergeometric: {
    id: 'hypergeometric', name: 'Hypergeometric', discrete: true, use: 'How many special items in a draw without putting items back, such as aces in a hand of cards.', counts: 'the number of special items drawn',
    params: [P('Items in total N', 'N', 52, v => whole(v) && v > 0 && v <= 1e6, 'must be a whole number from 1 to 1,000,000'), P('Special items K', 'K', 4, (v, p) => whole(v) && v >= 0 && v <= p[0], 'must be a whole number, at most the total'), P('Items drawn n', 'n', 5, (v, p) => whole(v) && v >= 0 && v <= p[0], 'must be a whole number, at most the total')],
    pdf: (k, p) => (whole(k) ? hyper(k, p) : 0),
    cdf: (x, p) => { let s = 0; for (let k = Math.max(0, p[2] + p[1] - p[0]); k <= Math.min(Math.floor(x), p[1], p[2]); k++) s += hyper(k, p); return Math.min(1, s) },
    sf: (x, p) => { let s = 0; for (let k = Math.min(p[1], p[2]), lo = Math.max(Math.floor(x) + 1, 0, p[2] + p[1] - p[0]); k >= lo; k--) s += hyper(k, p); return Math.min(1, s) },
    mean: ([N, K, n]) => (n * K) / N, variance: ([N, K, n]) => (N > 1 ? (n * K * (N - K) * (N - n)) / (N * N * (N - 1)) : 0), support: ([N, K, n]) => [Math.max(0, n + K - N), Math.min(n, K)],
  },
}
export function checkParams(d: Dist, p: number[]) { d.params.forEach((q, i) => { if (!Number.isFinite(p[i]) || !q.ok(p[i], p)) throw new MathError(`${q.label} ${q.rule}`) }) }

/** The smallest x with P(X ≤ x) ≥ p. With `upper`, p is the area to the right. */
export function quantile(d: Dist, p: number, par: number[], upper = false): number {
  checkParams(d, par)
  if (!(p >= 0 && p <= 1)) throw new MathError('An area must be from 0 to 1')
  const [lo0, hi0] = d.support(par), left = upper ? 1 - p : p
  if (left === 0 && p !== 0 && !upper) return lo0
  if (upper ? p === 1 : p === 0) return lo0
  if (upper ? p === 0 : p === 1) return hi0
  // `below` is true while x is too small. The smaller tail is used, because it keeps more digits.
  const below = (x: number) => (upper ? d.sf(x, par) > p : d.cdf(x, par) < p)
  let lo = Number.isFinite(lo0) ? lo0 : -1, hi = Number.isFinite(hi0) ? hi0 : Math.max(1, lo + 1)
  if (d.discrete) {
    lo = lo0 - 1
    if (!Number.isFinite(hi0)) { hi = Math.max(1, lo0); while (below(hi)) { lo = hi; hi *= 2 } }
    while (hi - lo > 1) { const m = Math.floor((lo + hi) / 2); if (below(m)) lo = m; else hi = m }
    return hi
  }
  if (!Number.isFinite(lo0)) while (!below(lo)) { hi = lo; lo *= 2; if (lo < -1e300) return -Infinity }
  if (!Number.isFinite(hi0)) while (below(hi)) { lo = hi; hi = hi <= 0 ? 1 : hi * 2; if (hi > 1e300) return Infinity }
  for (let i = 0; i < 400; i++) { const m = lo > 0 && hi / lo > 4 ? Math.sqrt(lo * hi) : (lo + hi) / 2; if (m <= lo || m >= hi) break; if (below(m)) lo = m; else hi = m }
  return (lo + hi) / 2
}
/** P(a ≤ X ≤ b). For a discrete X both ends count. */
export function between(d: Dist, a: number, b: number, p: number[]): number {
  if (b < a) return 0
  const a1 = d.discrete ? Math.ceil(a) - 1 : a
  const v = d.cdf(a1, p) > 0.5 ? d.sf(a1, p) - d.sf(b, p) : d.cdf(b, p) - d.cdf(a1, p)
  return Math.max(0, Math.min(1, v))
}
/** A sensible range to draw: nearly all of the probability. */
export function window(d: Dist, p: number[]): [number, number] {
  const [a, b] = d.support(p), lo = Number.isFinite(a) && !d.discrete ? a : quantile(d, 0.0005, p), hi = Number.isFinite(b) && !d.discrete ? b : quantile(d, d.id === 'f' || d.id === 't' ? 0.003 : 0.0005, p, true)
  return [lo, d.id === 't' ? Math.max(hi, 3.5) : hi]
}
export type Area = 'left' | 'right' | 'mid' | 'inv'
/** The same question as calculator text, so that a page of the Statistics section can hand it over. */
export function asCalculator(d: Dist, par: number[], ask: Area, a: number, b: number): string | null {
  const p = par.join(', '), names: Partial<Record<DistId, string>> = { normal: 'norm', t: 't', chisq: 'chisq', f: 'f', exponential: 'exp', uniform: 'unif', gamma: 'gamma', beta: 'beta', binomial: 'binom', poisson: 'poisson', geometric: 'geom', hypergeometric: 'hyper' }, n = names[d.id]!
  if (ask === 'inv') return d.discrete || ['exponential', 'uniform'].includes(d.id) ? null : d.id === 'normal' ? `invnorm(${a}, ${p})` : `inv${n}(${a}, ${p})`
  if (!d.discrete) { const [lo, hi] = d.support(par), q = (v: number) => (v === Infinity ? '1e99' : v === -Infinity ? '-1e99' : String(v)); return `${n}cdf(${ask === 'left' ? q(lo) : a}, ${ask === 'right' ? q(hi) : b}, ${p})` }
  const upto = (k: number) => (k < 0 ? '0' : `${n}cdf(${k}, ${p})`), A = Math.ceil(a) - 1, B = Math.floor(b)
  return ask === 'left' ? upto(B) : ask === 'right' ? `1 - ${upto(A)}` : a === b && Number.isInteger(a) && a >= 0 ? `${n}pdf(${a}, ${p})` : `${upto(B)} - ${upto(A)}`
}
