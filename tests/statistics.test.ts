import { describe as group, expect, it } from 'vitest'
import { ev, scope, value } from './helpers'
import { DISTS, type DistId, between, quantile, window } from '../src/engine/distributions'
import { covariance, describe, histogram, normalPoints, percentile } from '../src/engine/describe'
import { linearFit, polyFit } from '../src/engine/fit'
import { anova, goodness, independence, meanTest, pairedTest, proportionTest, sample, twoMeans, twoProportions, varianceTest, verdict } from '../src/engine/inference'
import { bayes, checkBayes, checkCounting, checkEvents, checkTable, COUNTING, events, expected } from '../src/engine/probability'

const close = (a: number, b: number, tol = 1e-8) => expect(Math.abs(a - b), `${a} should be ${b}`).toBeLessThanOrEqual(tol * Math.max(1, Math.abs(b)))

group('distributions against published tables', () => {
  it.each<[DistId, number, number[], number]>([['t', 0.975, [10], 2.228138852], ['t', 0.95, [1], 6.313751515], ['chisq', 0.95, [3], 7.814727903], ['chisq', 0.05, [10], 3.940299136], ['f', 0.95, [3, 10], 3.708264819], ['normal', 0.975, [0, 1], 1.959963985], ['exponential', 0.5, [2], Math.LN2 / 2]])('%s quantile at %d', (d, p, par, x) => close(quantile(DISTS[d], p, par), x))
  it('probabilities', () => { close(DISTS.binomial.cdf(3, [10, 0.5]), 0.171875); close(DISTS.poisson.cdf(2, [3]), 0.42319008112); close(DISTS.hypergeometric.pdf(1, [52, 4, 5]), 0.29947363561); close(DISTS.beta.cdf(0.3, [2, 5]), 0.579825); close(DISTS.gamma.cdf(5, [3, 2]), 0.45618688412); close(DISTS.geometric.cdf(3, [1 / 6]), 91 / 216) })
  it('keeps tiny tails', () => { expect(DISTS.normal.sf(10, [0, 1]) / 7.61985302416e-24).toBeCloseTo(1, 9); close(quantile(DISTS.normal, 1e-20, [0, 1], true), 9.262340089798) })
})
// Every density must add up to 1, agree with its cdf, and give the stated mean and variance.
group('each distribution is consistent with itself', () => it.each(Object.values(DISTS).flatMap(d => [[d.id, d.params.map(p => p.value)]] as [DistId, number[]][]).concat([['beta', [3.5, 1.5]], ['gamma', [7.2, 0.4]], ['f', [6, 14]], ['t', [7]], ['binomial', [40, 0.13]], ['poisson', [21.5]], ['hypergeometric', [30, 12, 9]]]))('%s %j', (id, p) => {
  const d = DISTS[id], lo = d.support(p)[0] === -Infinity ? -400 : d.support(p)[0], hi = d.support(p)[1] === Infinity ? 4000 : d.support(p)[1]
  if (d.discrete) {
    let s = 0, m = 0, v = 0
    for (let k = lo; k <= Math.min(hi, 1000); k++) { const q = d.pdf(k, p); s += q; m += k * q; v += (k - d.mean(p)) ** 2 * q; close(d.cdf(k, p), s, 1e-10); close(d.cdf(k, p) + d.sf(k, p), 1, 1e-12) }
    close(s, 1, 1e-10); close(m, d.mean(p), 1e-8); close(v, d.variance(p), 1e-7)
  } else {
    const [a, b] = window(d, p), n = 20000, h = (b - a) / n
    let s = 0
    for (let i = 0; i < n; i++) s += d.pdf(a + (i + 0.5) * h, p) * h
    close(s, between(d, a, b, p), 1e-5)
    for (const q of [0.001, 0.2, 0.5, 0.9, 0.9999]) { close(d.cdf(quantile(d, q, p), p), q, 1e-10); close(d.sf(quantile(d, q, p, true), p), q, 1e-10) }
  }
}))
it('rejects impossible parameters', () => { expect(() => quantile(DISTS.normal, 0.5, [0, -1])).toThrow(/positive/); expect(() => quantile(DISTS.binomial, 0.5, [2.5, 0.5])).toThrow(/whole/); expect(() => quantile(DISTS.t, 2, [3])).toThrow(/0 to 1/) })

const X = [2, 4, 4, 4, 5, 5, 7, 9]
group('describing data', () => {
  it('summary', () => { const d = describe(X); expect(d.mean).toBe(5); expect(d.sigma).toBe(2); expect([d.min, d.q1, d.median, d.q3, d.max, d.iqr, d.range]).toEqual([2, 4, 4.5, 6, 9, 2, 7]); close(d.skew, 0.8184875534, 1e-9); close(d.kurt, 0.940625, 1e-9) })
  it('outliers', () => { const d = describe([1, 2, 3, 4, 5, 40]); expect(d.outliers).toEqual([40]); expect(d.whiskers).toEqual([1, 5]) })
  it('percentiles', () => { expect(percentile([1, 2, 3, 4], 50)).toBe(2.5); expect(percentile([1, 2, 3, 4], 100)).toBe(4); close(percentile([15, 20, 35, 40, 50], 40), 29) })
  it('histogram counts everything once', () => { for (const x of [X, [0.1, 0.2, 0.3], [-5, 5], [3, 3], Array.from({ length: 500 }, (_, i) => Math.sin(i) * 1e6)]) { const h = histogram(x); expect(h.reduce((s, b) => s + b.n, 0)).toBe(x.length); expect(h[0].a).toBeLessThanOrEqual(Math.min(...x)); expect(h[h.length - 1].b).toBeGreaterThanOrEqual(Math.max(...x)) } })
  it('histogram bars at decimals', () => expect(histogram([0.1, 0.2, 0.3, 0.3, 0.4], undefined, 3).map(b => b.n)).toEqual([1, 1, 3]))
  it('covariance and normal points', () => { expect(covariance([1, 2, 3], [2, 4, 7])).toBe(2.5); const q = normalPoints([3, 1, 2]); expect(q[1][0]).toBeCloseTo(0, 12); expect(q.map(p => p[1])).toEqual([1, 2, 3]) })
})
group('regression', () => {
  // NIST StRD "Norris" style check on a small textbook set
  it('simple linear', () => { const f = linearFit([[1, 2, 3, 4, 5]], [2, 4, 5, 4, 5], ['x']); close(f.coef[0].value, 2.2); close(f.coef[1].value, 0.6); close(f.r2, 0.6); close(f.s, Math.sqrt(0.8)); close(f.coef[1].se, Math.sqrt(0.08)); close(f.coef[1].p, 0.1240269, 1e-5); close(f.f, 4.5); close(f.p, f.coef[1].p); close(f.predict([6]).y, 5.8); expect(f.text).toBe('2.2 + 0.6*x') })
  it('multiple, exact plane', () => { const a = [1, 2, 3, 4, 5, 6], b = [2, 1, 4, 3, 7, 5], f = linearFit([a, b], a.map((v, i) => 3 + 2 * v - b[i]), ['a', 'b']); f.coef.forEach((c, i) => close(c.value, [3, 2, -1][i])); close(f.r2, 1) })
  it('NIST Longley, first two predictors stay stable when shifted', () => { const x = [1947, 1948, 1949, 1950, 1951, 1952], y = [60.3, 61.1, 60.2, 61.2, 63.2, 63.6], f = polyFit(x, y, 2), g = polyFit(x.map(v => v - 1947), y, 2); close(f.r2, g.r2, 1e-9); close(f.predict([1953]).y, g.predict([6]).y, 1e-9) })
  it('polynomial recovers its coefficients', () => { const x = Array.from({ length: 15 }, (_, i) => i - 3), f = polyFit(x, x.map(v => 1 - 2 * v + 0.5 * v ** 3), 3); f.coef.forEach((c, i) => close(c.value, [1, -2, 0, 0.5][i], 1e-9)) })
  it('clear errors', () => { expect(() => linearFit([[1, 2, 3], [2, 4, 6]], [1, 2, 4], ['a', 'b'])).toThrow(/computed from the others/); expect(() => polyFit([1, 2], [1, 2], 3)).toThrow(/at least 4/); expect(() => polyFit([2, 2, 2], [1, 2, 3], 1)).toThrow(/same/) })
})
group('tests against worked examples', () => {
  const A = [30.02, 29.99, 30.11, 29.97, 30.01, 29.99], B = [29.89, 29.93, 29.72, 29.98, 30.02, 29.98]
  it('Welch and pooled t', () => { const w = twoMeans(sample('A', A), sample('B', B), 'two'); close(w.stat, 1.959, 1e-3); close(w.df[0], 7.031, 1e-3); close(w.p, 0.09077, 1e-3); const p = twoMeans(sample('A', A), sample('B', B), 'two', 0.95, true); expect(p.df).toEqual([10]); close(p.p, 0.07857, 1e-3) })
  it('one sample', () => { const r = meanTest({ name: 'x', n: 25, mean: 52, s: 5 }, 50, 'two'); expect(r.stat).toBe(2); close(r.p, 0.0569398, 1e-5); close(r.estimate!.ci[0], 49.93611, 1e-6); const z = meanTest({ name: 'x', n: 25, mean: 52, s: 5 }, 50, 'greater', 0.95, 5); close(z.p, 0.0227501319, 1e-8) })
  it('paired equals a one-sample test of the differences', () => { const r = pairedTest(A, B, ['A', 'B'], 'two'), d = meanTest(sample('d', A.map((v, i) => v - B[i])), 0, 'two'); expect(r.p).toBe(d.p) })
  it('proportions', () => { const r = proportionTest(60, 100, 0.5, 'two'); close(r.stat, 2); close(r.p, 0.0455002639, 1e-8); close(r.estimate!.ci[0], 0.502003, 1e-5); close(r.estimate!.ci[1], 0.690599, 1e-5); close(twoProportions(45, 100, 30, 100, 'two').stat, 2.1908902, 1e-7) })
  it('chi-square', () => { const g = goodness([44, 56]); close(g.stat, 1.44); close(g.p, 0.2301393, 1e-6); const i = independence([[90, 60, 104, 95], [30, 50, 51, 20], [30, 40, 45, 35]]); close(i.stat, 24.5712, 1e-5); expect(i.df).toEqual([6]); close(i.p, 0.00041, 2e-5) })
  it('ANOVA', () => { const r = anova([{ name: 'a', v: [6, 8, 4, 5, 3, 4] }, { name: 'b', v: [8, 12, 9, 11, 6, 8] }, { name: 'c', v: [13, 9, 11, 8, 7, 12] }]); close(r.stat, 9.264706, 1e-6); expect(r.df).toEqual([2, 15]); close(r.p, 0.0023988, 1e-4) })
  it('ANOVA of two groups equals the pooled t-test', () => { const r = anova([{ name: 'A', v: A }, { name: 'B', v: B }]), t = twoMeans(sample('A', A), sample('B', B), 'two', 0.95, true); close(r.stat, t.stat ** 2, 1e-9); close(r.p, t.p, 1e-9) })
  it('variances swap symmetrically', () => { const a = sample('A', A), b = sample('B', B); close(varianceTest(a, b, 'two').p, varianceTest(b, a, 'two').p, 1e-10) })
  it('one-sided p-values add to 1', () => { const s = sample('A', A); close(meanTest(s, 30, 'less').p + meanTest(s, 30, 'greater').p, 1, 1e-12) })
  it('says it in words', () => { const r = meanTest({ name: 'score', n: 25, mean: 55, s: 5 }, 50, 'two'); expect(verdict(r, 0.05)).toBe('There is strong enough evidence that the true mean of score differs from 50.'); expect(verdict(r, 1e-9)).toMatch(/not enough evidence.*does not prove that the true mean of score is 50/) })
  it('clear errors', () => { expect(() => meanTest(sample('x', [1]), 0, 'two')).toThrow(/two values/); expect(() => meanTest(sample('x', [2, 2, 2]), 0, 'two')).toThrow(/spread/); expect(() => proportionTest(5, 3, 0.5, 'two')).toThrow(/successes/); expect(() => independence([[1, 0], [2, 0]])).toThrow(/column is 0/); expect(() => goodness([1, 2], [1, 0])).toThrow(/positive/) })
})
group('calculator functions', () => {
  it.each([['geomcdf(3, 1/6)', '91/216'], ['hyperpdf(1, 52, 4, 5)', '3243/10829'], ['unifcdf(2, 5, 0, 10)', '3/10'], ['percentile({1,2,3,4}, 50)', '5/2'], ['iqr({1,2,3,4,5,6})', '3'], ['covariance({1,2,3},{2,4,7})', '5/2'], ['corr({1,2,3},{2,4,6})', '1'], ['kurtosis({2,4,4,4,5,5,7,9})', '301/320'], ['geompdf(0, 1/2)', '0']])('%s = %s', (a, b) => expect(ev(a)).toBe(b))
  it.each([['tcdf(-2.228138852, 2.228138852, 10)', 0.95], ['invt(0.975, 10)', 2.228138852], ['chisqcdf(0, 7.814727903, 3)', 0.95], ['invchisq(0.95, 3)', 7.814727903], ['fcdf(0, 3.708264819, 3, 10)', 0.95], ['invf(0.95, 3, 10)', 3.708264819], ['expcdf(0, 2, 0.5)', 1 - Math.exp(-1)], ['betacdf(0, 0.3, 2, 5)', 0.579825], ['gammacdf(0, 5, 3, 2)', 0.45618688412], ['skewness({2,4,4,4,5,5,7,9})', 0.8184875534], ['1 - tcdf(-1, 1, 5)', 0.36321746764912]])('%s ≈ %d', (a, b) => close(value(a), b, 1e-8))
  it('are marked as numerical, and explain mistakes', () => { expect(ev('gamma(5)')).toBe('24'); expect(() => ev('tcdf(0, 1, -2)')).toThrow(/positive/); expect(() => ev('hyperpdf(1, 5, 9, 2)')).toThrow(/total/); expect(() => ev('corr({1,1},{2,3})')).toThrow(/same/) })
  it('work on a list stored under a name', () => expect(ev('mean(hours)', scope({}, { vars: { hours: '{1, 2, 6}' } }))).toBe('3'))
})
group('probability rules stay exact', () => {
  const all = (a: string, b: string, l: Parameters<typeof events>[2], k = '') => events(a, b, l, k).map(x => ev(x.expr))
  it('events', () => { expect(all('1/2', '1/3', 'independent')).toEqual(['1/6', '2/3', '1/2', '1/3', '1/2', '2/3', '1/3', '1/6', '1/3']); expect(all('0.4', '0.5', 'either', '0.7')[0]).toBe('1/5'); expect(all('1/2', '1/4', 'given', '1/3')[0]).toBe('1/12') })
  it('contradictions', () => { expect(() => checkEvents(0.5, 0.2, 0.3)).toThrow(/contradict/); expect(() => checkEvents(0.9, 0.9, 0.1)).toThrow(/more than 1/); expect(() => checkEvents(1.2, 0.2, 0.1)).toThrow(/0 to 1/) })
  it('Bayes: a rare illness', () => { expect(bayes([{ name: 'ill', prior: '1/100', like: '9/10' }, { name: 'well', prior: '99/100', like: '1/20' }]).map(e => ev(e))).toEqual(['117/2000', '2/13', '11/13']); expect(() => checkBayes([0.5, 0.4], [1, 1])).toThrow(/add up to 0.9/) })
  it('expected value of a die', () => { const x = ['1', '2', '3', '4', '5', '6']; expect(expected(x, x.map(() => '1/6')).slice(0, 2).map(e => ev(e))).toEqual(['7/2', '35/12']); expect(() => checkTable([0.5, 0.6])).toThrow(/add up/) })
  it.each<[keyof typeof COUNTING, string[], string]>([['comb', ['10', '3'], '120'], ['perm', ['10', '3'], '720'], ['power', ['10', '4'], '10000'], ['multi', ['5', '3'], '35'], ['all', ['6'], '720'], ['repeats', ['3, 2, 1'], '60'], ['circle', ['6'], '120']])('%s %j = %s', (k, v, r) => { checkCounting(k, v); expect(ev(COUNTING[k].expr(v))).toBe(r) })
  it('counting mistakes', () => { expect(() => checkCounting('perm', ['3', '5'])).toThrow(/more places/); expect(() => checkCounting('comb', ['3', 'x'])).toThrow(/whole numbers/) })
})
