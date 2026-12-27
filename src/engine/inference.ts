import { MathError } from './errors'
import { correlation } from './describe'
import { type Dist, DISTS, quantile } from './distributions'

export type Side = 'two' | 'less' | 'greater'
export interface TestResult {
  title: string
  /** H0 and H1 in words. */
  h0: string; h1: string
  symbol: string; stat: number; df: number[]; p: number; side: Side
  dist: Dist; par: number[]
  /** What was estimated, with its confidence interval. */
  estimate?: { label: string; value: number; ci: [number, number] }
  steps: { title: string; latex: string }[]
  notes: string[]
  table?: { head: string[]; rows: (string | number)[][] }
}
/** A sample, from data or from summary numbers. */
export interface Sample { name: string; n: number; mean: number; s: number }
export function sample(name: string, v: number[]): Sample {
  const n = v.length, mean = v.reduce((a, b) => a + b, 0) / n
  return { name, n, mean, s: Math.sqrt(v.reduce((t, x) => t + (x - mean) ** 2, 0) / (n - 1)) }
}
const f = (x: number) => (Number.isFinite(x) ? Number(x.toPrecision(6)).toString().replace(/e([+-]?\d+)/, (_, e) => `\\times10^{${+e}}`) : '\\text{undefined}')
const b = (x: number) => (x < 0 ? `(${f(x)})` : f(x))
const REL: Record<Side, string> = { two: 'differs from', less: 'is less than', greater: 'is greater than' }
const need = (s: Sample) => { if (!(s.n >= 2)) throw new MathError(`${s.name} needs at least two values`); if (!Number.isInteger(s.n)) throw new MathError('The number of values must be a whole number'); if (!(s.s >= 0) || !Number.isFinite(s.mean)) throw new MathError('Enter a mean, and a standard deviation that is not negative') }
const flat = 'Every value is the same, so there is no spread to compare with. The test cannot be done.'
const level = (c: number) => { if (!(c > 0 && c < 1)) throw new MathError('The confidence level must be between 0% and 100%') }

export function pValue(d: Dist, par: number[], stat: number, side: Side): number {
  return side === 'less' ? d.cdf(stat, par) : side === 'greater' ? d.sf(stat, par) : Math.min(1, 2 * Math.min(d.cdf(stat, par), d.sf(stat, par)))
}
interface Core { title: string; what: string; null0: number; est: number; se: number; seCi?: number; dist: Dist; par: number[]; symbol: string; side: Side; conf: number; label: string; steps: TestResult['steps']; notes: string[]; h0?: string; h1?: string }
/** (estimate - null) / standard error, with a normal or t distribution. */
function shift(c: Core): TestResult {
  level(c.conf)
  if (!(c.se > 0)) throw new MathError(flat)
  const stat = (c.est - c.null0) / c.se, k = quantile(c.dist, (1 - c.conf) / 2, c.par, true) * (c.seCi ?? c.se)
  return {
    title: c.title, h0: c.h0 ?? `${c.what} is ${f(c.null0)}`, h1: c.h1 ?? `${c.what} ${REL[c.side]} ${f(c.null0)}`, symbol: c.symbol, stat, df: c.dist.id === 't' ? c.par : [], p: pValue(c.dist, c.par, stat, c.side), side: c.side, dist: c.dist, par: c.par,
    estimate: { label: c.label, value: c.est, ci: [c.est - k, c.est + k] }, notes: c.notes,
    steps: [...c.steps, { title: 'Test statistic', latex: `${c.symbol}=\\frac{\\text{estimate}-\\text{claimed value}}{\\text{standard error}}=\\frac{${f(c.est)}-${b(c.null0)}}{${f(c.se)}}=${f(stat)}` }, { title: `${Number((c.conf * 100).toPrecision(6))}% confidence interval`, latex: `${f(c.est)}\\pm ${f(k)}` }],
  }
}
const small = (s: Sample) => (s.n < 30 ? [`${s.name} has fewer than 30 values, so the result is reliable only if the values are roughly bell-shaped, without outliers.`] : [])

/** One mean. A z-test when the true standard deviation is known, otherwise a t-test. */
export function meanTest(s: Sample, mu0: number, side: Side, conf = 0.95, sigma?: number): TestResult {
  need(s)
  if (sigma !== undefined && !(sigma > 0)) throw new MathError('The known standard deviation must be positive')
  const sd = sigma ?? s.s, se = sd / Math.sqrt(s.n)
  return shift({ title: sigma === undefined ? 'One-sample t-test' : 'One-sample z-test', what: `The true mean of ${s.name}`, null0: mu0, est: s.mean, se, dist: sigma === undefined ? DISTS.t : DISTS.normal, par: sigma === undefined ? [s.n - 1] : [0, 1], symbol: sigma === undefined ? 't' : 'z', side, conf, label: 'Mean', notes: small(s), steps: [{ title: 'Standard error', latex: `\\frac{${sigma === undefined ? 's' : '\\sigma'}}{\\sqrt{n}}=\\frac{${f(sd)}}{\\sqrt{${s.n}}}=${f(se)}` }] })
}
/** Two independent means. Welch's test unless equal spreads are assumed. */
export function twoMeans(x: Sample, y: Sample, side: Side, conf = 0.95, pooled = false): TestResult {
  need(x); need(y)
  const u = x.s ** 2 / x.n, v = y.s ** 2 / y.n, sp2 = ((x.n - 1) * x.s ** 2 + (y.n - 1) * y.s ** 2) / (x.n + y.n - 2)
  const se = pooled ? Math.sqrt(sp2 * (1 / x.n + 1 / y.n)) : Math.sqrt(u + v), df = pooled ? x.n + y.n - 2 : (u + v) ** 2 / (u ** 2 / (x.n - 1) + v ** 2 / (y.n - 1))
  if (!(se > 0)) throw new MathError(flat)
  return shift({ title: pooled ? 'Two-sample t-test, equal spreads' : "Two-sample t-test (Welch)", what: '', h0: `${x.name} and ${y.name} have the same true mean`, h1: `The true mean of ${x.name} ${side === 'two' ? 'differs from' : REL[side]} that of ${y.name}`, null0: 0, est: x.mean - y.mean, se, dist: DISTS.t, par: [df], symbol: 't', side, conf, label: `Mean of ${x.name} − mean of ${y.name}`, notes: [...small(x), ...small(y)],
    steps: [{ title: 'Difference of the means', latex: `${f(x.mean)}-${b(y.mean)}=${f(x.mean - y.mean)}` }, pooled ? { title: 'Standard error', latex: `s_p\\sqrt{\\tfrac1{n_1}+\\tfrac1{n_2}}=${f(Math.sqrt(sp2))}\\sqrt{\\tfrac1{${x.n}}+\\tfrac1{${y.n}}}=${f(se)}` } : { title: 'Standard error', latex: `\\sqrt{\\frac{s_1^2}{n_1}+\\frac{s_2^2}{n_2}}=\\sqrt{\\frac{${f(x.s)}^2}{${x.n}}+\\frac{${f(y.s)}^2}{${y.n}}}=${f(se)}` }, { title: 'Degrees of freedom', latex: `\\nu=${f(df)}` }] })
}
export function pairedTest(x: number[], y: number[], names: [string, string], side: Side, conf = 0.95): TestResult {
  if (x.length !== y.length) throw new MathError('A paired test needs two columns with the same number of values')
  const d = sample('The list of differences', x.map((v, i) => v - y[i]))
  need(d)
  const r = meanTest(d, 0, side, conf)
  return { ...r, title: 'Paired t-test', h0: `On average there is no difference between ${names[0]} and ${names[1]}`, h1: side === 'two' ? `On average ${names[0]} and ${names[1]} differ` : `On average ${names[0]} ${REL[side]} ${names[1]}`, estimate: { ...r.estimate!, label: `Average of ${names[0]} − ${names[1]}` } }
}
const counts = (k: number, n: number) => { if (!Number.isInteger(k) || !Number.isInteger(n) || n < 1 || k < 0 || k > n) throw new MathError('Successes and tries must be whole numbers, with no more successes than tries') }
const prop = (p: number) => { if (!(p > 0 && p < 1)) throw new MathError('The claimed proportion must be between 0 and 1') }
export function proportionTest(k: number, n: number, p0: number, side: Side, conf = 0.95): TestResult {
  counts(k, n); prop(p0)
  const p = k / n, se = Math.sqrt((p0 * (1 - p0)) / n)
  const r = shift({ title: 'One-proportion z-test', what: 'The true proportion', null0: p0, est: p, se, seCi: 0, dist: DISTS.normal, par: [0, 1], symbol: 'z', side, conf, label: 'Proportion', notes: Math.min(n * p0, n * (1 - p0)) < 10 ? ['Fewer than 10 successes or failures are expected, so this approximation is rough. For an exact answer, use the binomial distribution.'] : [], steps: [{ title: 'Sample proportion', latex: `\\hat p=\\frac{${k}}{${n}}=${f(p)}` }, { title: 'Standard error', latex: `\\sqrt{\\frac{p_0(1-p_0)}{n}}=\\sqrt{\\frac{${f(p0)}\\cdot ${f(1 - p0)}}{${n}}}=${f(se)}` }] })
  // Wilson's interval stays inside 0 to 1 and works for small samples.
  const z = quantile(DISTS.normal, (1 - conf) / 2, [0, 1], true), m = (p + (z * z) / (2 * n)) / (1 + (z * z) / n), h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n), ci: [number, number] = [Math.max(0, m - h), Math.min(1, m + h)]
  return { ...r, estimate: { ...r.estimate!, ci }, steps: [...r.steps.slice(0, -1), { title: `${Number((conf * 100).toPrecision(6))}% confidence interval (Wilson)`, latex: `${f(ci[0])}\\text{ to }${f(ci[1])}` }] }
}
export function twoProportions(k1: number, n1: number, k2: number, n2: number, side: Side, conf = 0.95): TestResult {
  counts(k1, n1); counts(k2, n2)
  const p1 = k1 / n1, p2 = k2 / n2, p = (k1 + k2) / (n1 + n2), se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2)), seCi = Math.sqrt((p1 * (1 - p1)) / n1 + (p2 * (1 - p2)) / n2)
  return shift({ title: 'Two-proportion z-test', what: '', h0: 'Both groups have the same true proportion', h1: `The true proportion of group 1 ${side === 'two' ? 'differs from' : REL[side]} that of group 2`, null0: 0, est: p1 - p2, se, seCi, dist: DISTS.normal, par: [0, 1], symbol: 'z', side, conf, label: 'Proportion 1 − proportion 2', notes: Math.min(k1, n1 - k1, k2, n2 - k2) < 5 ? ['A group has fewer than 5 successes or failures, so this approximation is rough.'] : [], steps: [{ title: 'Sample proportions', latex: `\\hat p_1=${f(p1)},\\quad \\hat p_2=${f(p2)},\\quad \\text{together }\\hat p=${f(p)}` }, { title: 'Standard error', latex: `\\sqrt{\\hat p(1-\\hat p)\\left(\\tfrac1{n_1}+\\tfrac1{n_2}\\right)}=${f(se)}` }] })
}
const count = (v: number) => { if (!(v >= 0) || !Number.isFinite(v)) throw new MathError('Counts cannot be negative') }
const low = (e: number[]) => (e.some(v => v < 5) ? ['Some expected counts are below 5, so the p-value is rough. Join small groups together if you can.'] : [])
/** Do counts match expected shares? Without `share`, every group is expected to be equally common. */
export function goodness(observed: number[], share?: number[], names?: string[]): TestResult {
  if (observed.length < 2) throw new MathError('This test needs at least two groups')
  observed.forEach(count)
  const n = observed.reduce((a, c) => a + c, 0), sh = share ?? observed.map(() => 1), t = sh.reduce((a, c) => a + c, 0)
  if (sh.length !== observed.length) throw new MathError(`There are ${observed.length} counts but ${sh.length} expected values`)
  if (!n || sh.some(v => !(v > 0))) throw new MathError('Expected values must be positive, and the counts cannot all be 0')
  const e = sh.map(v => (v / t) * n), part = observed.map((o, i) => (o - e[i]) ** 2 / e[i]), stat = part.reduce((a, c) => a + c, 0), df = observed.length - 1
  return { title: 'Chi-square goodness-of-fit test', h0: share ? 'The counts follow the expected shares' : 'Every group is equally common', h1: share ? 'The counts do not follow the expected shares' : 'Some groups are more common than others', symbol: '\\chi^2', stat, df: [df], p: DISTS.chisq.sf(stat, [df]), side: 'greater', dist: DISTS.chisq, par: [df], notes: low(e), steps: [{ title: 'Add up over the groups', latex: `\\chi^2=\\sum\\frac{(\\text{observed}-\\text{expected})^2}{\\text{expected}}=${f(stat)}` }, { title: 'Degrees of freedom', latex: `${observed.length}-1=${df}` }], table: { head: ['Group', 'Observed', 'Expected', 'Share of χ²'], rows: observed.map((o, i) => [names?.[i] ?? String(i + 1), o, e[i], part[i]]) } }
}
/** Are the rows and columns of a table of counts related? */
export function independence(m: number[][]): TestResult {
  if (m.length < 2 || m[0].length < 2) throw new MathError('This test needs at least two rows and two columns of counts')
  m.flat().forEach(count)
  const r = m.map(x => x.reduce((a, c) => a + c, 0)), c = m[0].map((_, j) => m.reduce((a, x) => a + x[j], 0)), n = r.reduce((a, v) => a + v, 0)
  if (r.some(v => !v) || c.some(v => !v)) throw new MathError('A whole row or column is 0. Remove it first.')
  const e = m.map((x, i) => x.map((_, j) => (r[i] * c[j]) / n)), stat = m.reduce((s, x, i) => s + x.reduce((t, o, j) => t + (o - e[i][j]) ** 2 / e[i][j], 0), 0), df = (m.length - 1) * (m[0].length - 1)
  return { title: 'Chi-square test of independence', h0: 'Rows and columns are not related', h1: 'Rows and columns are related', symbol: '\\chi^2', stat, df: [df], p: DISTS.chisq.sf(stat, [df]), side: 'greater', dist: DISTS.chisq, par: [df], notes: low(e.flat()), steps: [{ title: 'Expected count of each cell', latex: '\\frac{\\text{row total}\\times\\text{column total}}{\\text{grand total}}' }, { title: 'Add up over the cells', latex: `\\chi^2=\\sum\\frac{(\\text{observed}-\\text{expected})^2}{\\text{expected}}=${f(stat)}` }, { title: 'Degrees of freedom', latex: `(${m.length}-1)(${m[0].length}-1)=${df}` }, { title: "Strength (Cramér's V, from 0 to 1)", latex: `V=${f(Math.sqrt(stat / n / (Math.min(m.length, m[0].length) - 1)))}` }], table: { head: ['Expected', ...c.map((_, j) => `Column ${j + 1}`)], rows: e.map((x, i) => [`Row ${i + 1}`, ...x]) } }
}
export function anova(groups: { name: string; v: number[] }[]): TestResult {
  if (groups.length < 2) throw new MathError('Choose at least two groups')
  for (const q of groups) if (q.v.length < 2) throw new MathError(`${q.name} needs at least two values`)
  const s = groups.map(q => sample(q.name, q.v)), n = s.reduce((a, q) => a + q.n, 0), k = s.length, m = s.reduce((a, q) => a + q.n * q.mean, 0) / n
  const ssb = s.reduce((a, q) => a + q.n * (q.mean - m) ** 2, 0), ssw = groups.reduce((a, q, i) => a + q.v.reduce((t, x) => t + (x - s[i].mean) ** 2, 0), 0), d1 = k - 1, d2 = n - k, msb = ssb / d1, msw = ssw / d2, sds = s.map(q => q.s)
  if (!(msw > 0)) throw new MathError(flat)
  const stat = msb / msw, p = DISTS.f.sf(stat, [d1, d2])
  return { title: 'One-way analysis of variance (ANOVA)', h0: 'All groups have the same true mean', h1: 'At least one group has a different true mean', symbol: 'F', stat, df: [d1, d2], p, side: 'greater', dist: DISTS.f, par: [d1, d2], notes: [...(Math.max(...sds) > 2 * Math.min(...sds) ? ['One group is more than twice as spread out as another. ANOVA assumes similar spreads.'] : []), 'ANOVA says whether some mean differs, not which one.'], steps: [{ title: 'Spread between the groups', latex: `MS_B=\\frac{${f(ssb)}}{${d1}}=${f(msb)}` }, { title: 'Spread inside the groups', latex: `MS_W=\\frac{${f(ssw)}}{${d2}}=${f(msw)}` }, { title: 'Ratio', latex: `F=\\frac{MS_B}{MS_W}=${f(stat)}` }, { title: 'Share of the variation explained by the groups', latex: `\\eta^2=${f(ssb / (ssb + ssw))}` }],
    table: { head: ['Source', 'Sum of squares', 'df', 'Mean square', 'F', 'p'], rows: [['Between groups', ssb, d1, msb, stat, p], ['Inside groups', ssw, d2, msw, '', ''], ['Total', ssb + ssw, n - 1, '', '', '']] } }
}
export function varianceTest(x: Sample, y: Sample, side: Side, conf = 0.95): TestResult {
  need(x); need(y); level(conf)
  if (!(x.s > 0 && y.s > 0)) throw new MathError(flat)
  const stat = x.s ** 2 / y.s ** 2, par = [x.n - 1, y.n - 1], a = (1 - conf) / 2
  return { title: 'F-test of two variances', h0: `${x.name} and ${y.name} have the same true spread`, h1: `The true variance of ${x.name} ${side === 'two' ? 'differs from' : REL[side]} that of ${y.name}`, symbol: 'F', stat, df: par, p: pValue(DISTS.f, par, stat, side), side, dist: DISTS.f, par, estimate: { label: 'Ratio of the variances', value: stat, ci: [stat / quantile(DISTS.f, a, par, true), stat / quantile(DISTS.f, a, par)] }, notes: ['This test is sensitive to values that are not bell-shaped.'], steps: [{ title: 'Ratio of the variances', latex: `F=\\frac{s_1^2}{s_2^2}=\\frac{${f(x.s)}^2}{${f(y.s)}^2}=${f(stat)}` }] }
}
/** The decision, in a sentence. */
export function verdict(r: TestResult, alpha: number): string {
  const lower = (t: string, names = /^(The|Some|All|At|Every|Both|Rows|On) /) => (names.test(t) ? t[0].toLowerCase() + t.slice(1) : t)
  return r.p <= alpha ? `There is strong enough evidence that ${lower(r.h1)}.` : `There is not enough evidence that ${lower(r.h1)}. This does not prove that ${lower(r.h0)}.`
}
/** Is the correlation of two columns different from 0? The interval uses Fisher's transformation. */
export function correlationTest(x: number[], y: number[], names: [string, string], side: Side, conf = 0.95): TestResult {
  level(conf)
  if (x.length < 3) throw new MathError('This test needs at least three complete rows')
  const r = correlation(x, y), n = x.length, df = n - 2, stat = r * Math.sqrt(df / Math.max(1e-300, 1 - r * r)), z = Math.atanh(Math.max(-1 + 1e-16, Math.min(1 - 1e-16, r))), k = n > 3 ? quantile(DISTS.normal, (1 - conf) / 2, [0, 1], true) / Math.sqrt(n - 3) : Infinity
  return { title: 'Correlation test (Pearson)', h0: `${names[0]} and ${names[1]} have no linear relation`, h1: side === 'two' ? `${names[0]} and ${names[1]} have a linear relation` : `${names[1]} tends to ${side === 'greater' ? 'rise' : 'fall'} when ${names[0]} rises`, symbol: 't', stat, df: [df], p: Math.abs(r) === 1 ? (side === 'two' || (side === 'greater') === r > 0 ? 0 : 1) : pValue(DISTS.t, [df], stat, side), side, dist: DISTS.t, par: [df], estimate: { label: 'Correlation r', value: r, ci: [Math.tanh(z - k), Math.tanh(z + k)] }, notes: ['A correlation does not show that one thing causes the other.'], steps: [{ title: 'Correlation', latex: `r=${f(r)}` }, { title: 'Test statistic', latex: `t=r\\sqrt{\\frac{n-2}{1-r^2}}=${f(stat)}` }] }
}
