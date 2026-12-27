import { MathError } from '../engine/errors'
import { DISTS, type DistId } from '../engine/distributions'
import { calcName } from '../state/data'
import type { Intent } from './interpret'

type Stats = Extract<Intent, { op: 'stats' }>
const DIST: [RegExp, DistId][] = [[/\bnormal(?:ly)?\b|\bbell curve\b/, 'normal'], [/\bhypergeometric\b/, 'hypergeometric'], [/\bbinomial\b/, 'binomial'], [/\bpoisson\b/, 'poisson'], [/\bgeometric\b/, 'geometric'], [/\bexponential(?:ly)?\b/, 'exponential'], [/\buniform(?:ly)?\b/, 'uniform'], [/\bchi[\s-]?squared?\b/, 'chisq'], [/\bstudent'?s?[\s-]t\b|\bt[\s-]distribut\w+/, 't'], [/\bf[\s-]distribut\w+/, 'f'], [/\bgamma\b/, 'gamma'], [/\bbeta\b/, 'beta']]
const N = String.raw`(-?\d+(?:\.\d+)?(?:\s*\/\s*\d+)?%?|-?\.\d+%?)`
/** Words that give each parameter, in the order of the distribution's own list. */
const PAR: Record<DistId, RegExp[]> = {
  normal: [/(?:mean|average|mu|μ)/, /(?:standard deviation|std\.? dev\w*|sd|sigma|σ)/], t: [/(?:df|degrees? of freedom)/], chisq: [/(?:df|degrees? of freedom)/], f: [/(?:df1|d1)/, /(?:df2|d2)/], exponential: [/(?:rate|lambda|λ)/], uniform: [/(?:from|between)/, /(?:to|and)/], gamma: [/(?:shape|k)/, /(?:scale|theta)/], beta: [/(?:alpha|a)/, /(?:beta|b)/],
  binomial: [/(?:n|tries|trials)/, /(?:p|chance|probability|success rate)/], poisson: [/(?:mean|average|rate|lambda|λ)/], geometric: [/(?:p|chance|probability|success rate)/], hypergeometric: [/(?:total|N)/, /(?:special|K)/, /(?:drawn|n)/],
}
const step = (v: string, d: number) => (/^-?\d+$/.test(v) ? String(+v + d) : v)

/** Requests about a distribution, such as "P(X < 70) if normal with mean 65 and sd 8". */
function distribution(s: string, low: string): Stats | null {
  const id = DIST.find(([re]) => re.test(low))?.[1]
  if (!id || !/\bp\s*\(|\bprobability\b|\bchance\b|\bdistribution\b|\bdistributed\b|\bpercentile\b/.test(low)) return null
  const d = DISTS[id], set: Record<string, string> = { tab: 'dist', dist: id }
  // The question comes first or last. Parameters are read from the other part, so that numbers are not used twice.
  const x = String.raw`(?:p\s*\(\s*)?(?:that\s+)?(?:x|it|a value|z)?\s*(?:is\s+)?`, find: [RegExp, (m: RegExpExecArray) => Record<string, string>][] = [
    [new RegExp(`${N}\\s*(<=?|≤)\\s*x\\s*(<=?|≤)\\s*${N}`), m => ({ ask: 'mid', lo: d.discrete && m[2] === '<' ? step(m[1], 1) : m[1], hi: d.discrete && m[3] === '<' ? step(m[4], -1) : m[4] })],
    ...(id === 'uniform' ? [] : [[new RegExp(`${x}between\\s+${N}\\s+and\\s+${N}`), (m: RegExpExecArray) => ({ ask: 'mid', lo: m[1], hi: m[2] })] as [RegExp, (m: RegExpExecArray) => Record<string, string>]]),
    [new RegExp(`(?:x\\s*(?:<=|≤)|at most|up to|no more than)\\s*${N}`), m => ({ ask: 'left', hi: m[1] })], [new RegExp(`(?:x\\s*(?:>=|≥)|at least|no less than)\\s*${N}`), m => ({ ask: 'right', lo: m[1] })],
    [new RegExp(`(?:x\\s*<|less than|below|under|fewer than|smaller than)\\s*${N}`), m => ({ ask: 'left', hi: d.discrete ? step(m[1], -1) : m[1] })], [new RegExp(`(?:x\\s*>|more than|above|over|greater than|larger than)\\s*${N}`), m => ({ ask: 'right', lo: d.discrete ? step(m[1], 1) : m[1] })],
    [new RegExp(`(?:x\\s*=|exactly|equal to|equals)\\s*${N}`), m => ({ ask: 'mid', lo: m[1], hi: m[1] })], [new RegExp(`${N}\\s*(?:success(?:es)?|events?|heads|hits)`), m => ({ ask: 'mid', lo: m[1], hi: m[1] })],
    [new RegExp(`${N}(?:st|nd|rd|th)\\s+percentile`), m => ({ ask: 'inv', area: `${m[1]}%` })],
  ]
  let rest = low
  for (const [re, f] of find) { const m = re.exec(low); if (m) { const { ask, area, lo, hi } = f(m); set.ask = ask; if (area) set.area = area; if (lo) set[`${id}.lo`] = lo; if (hi) set[`${id}.hi`] = hi; rest = low.slice(0, m.index) + ' ; ' + low.slice(m.index + m[0].length); break } }
  PAR[id].forEach((w, i) => { const a = new RegExp(`(?:^|[^a-zμσλ])${w.source}\\s*(?:of|is|=|:)?\\s*${N}`).exec(rest) ?? new RegExp(`${N}\\s*${w.source}(?![a-z])`).exec(rest); if (a) set[`${id}.${i}`] = a[1].replace(/\s/g, '') })
  if (id === 'binomial' && !set['binomial.0']) { const a = new RegExp(`(?:in|of|out of)\\s+${N}`).exec(rest); if (a) set['binomial.0'] = a[1] }
  return { op: 'stats', set, say: `${d.name} distribution` }
}
const FIT: Record<string, string> = { 'straight line': 'line', line: 'line', linear: 'line', quadratic: 'poly', cubic: 'poly', polynomial: 'poly', exponential: 'exp', power: 'power', logarithmic: 'log', logistic: 'logistic', 's-curve': 'logistic', sigmoid: 'sigmoid', sigmoidal: 'sigmoid', gaussian: 'gauss', bell: 'gauss', sine: 'sine', sinusoidal: 'sine', rational: 'rational', piecewise: 'bend', 'two-line': 'bend', inverse: 'inverse' }
const SHAPE = Object.keys(FIT).sort((a, b) => b.length - a.length).join('|'), WAY: [RegExp, string][] = [[/\bridge\b/, 'ridge'], [/\blasso\b/, 'lasso'], [/\belastic[\s-]net\b/, 'net'], [/\bbisquare\b/, 'bisquare'], [/\brobust|\bhuber\b/, 'huber'], [/\borthogonal\b|\berrors? in x\b|\bdeming\b/, 'across']]
/** The entries of the Fit page for a request such as "fit a polynomial of degree 3 to y from x", or null. */
function fitting(low: string, col: (t: string) => string | undefined, must: (t: string) => string): { set: Record<string, string>; say: string } | null {
  const t = low.replace(/[?.]+$/, '').replace(/^(?:please\s+)?(?:(?:do|run|make|find|show|use|what is|which is|estimate|calculate)\s+)?(?:(?:the|an?|me)\s+)*/, '')
  if (/^(?:compare\s+(?:(?:all|the|different|linear and nonlinear|nonlinear and linear)\s+)*(?:models?|shapes?|fits?|curves?|regressions?)|(?:which|what)\s+(?:model|shape|curve)\s+(?:fits|suits|is)\s+.*(?:best|better|data)|best\s+(?:model|shape|curve)(?:\s+for\s+(?:the|this|my)\s+data)?|model\s+(?:selection|comparison)|(?:model|shape|curve)\s+(?:that\s+)?fits\s+best)$/.test(t)) return { set: { tab: 'fit', compare: '1' }, say: 'Compare all shapes' }
  if (/^(?:(?:plot|draw)\s+(?:the\s+)?)?residuals?(?:\s+plots?)?$/.test(t)) return { set: { tab: 'fit' }, say: 'Residuals of the fit' }
  if (/^(?:open\s+)?(?:curve[\s-]?fitting|regression|(?:non-?linear|weighted)\s+(?:regression|least squares))$/.test(t)) return { set: { tab: 'fit' }, say: 'Fit a curve' }
  const kind = /^(?:simple\s+)?(linear|polynomial|multiple(?:\s+linear)?)\s+regression$/.exec(t)?.[1]
  if (kind) return { set: { tab: 'fit', way: 'ls', model: kind === 'polynomial' ? 'poly' : 'line' }, say: kind.startsWith('multiple') ? 'Multiple linear regression: choose several columns for x' : `${kind[0].toUpperCase()}${kind.slice(1)} regression` }
  const own = /^fit\s+(?:the\s+(?:formula|curve|model)\s+)?y\s*=\s*(.+?)(?:\s+to\s+(?:the\s+|my\s+)?(?:data|table))?$/.exec(low.replace(/[?.]+$/, ''))
  if (own && /[a-wz]/.test(own[1])) return { set: { tab: 'fit', model: 'own', own: own[1], ownstart: '', ownbox: '' }, say: `Fit y = ${own[1]}` }
  const way = WAY.find(([re]) => re.test(t))?.[1], shape = new RegExp(`\\b(${SHAPE})\\b`).exec(t)?.[1], degree = /\b(?:degree|order)\s*(\d)\b|\b(\d)(?:nd|rd|th)[\s-](?:degree|order)\b/.exec(t), n = degree?.[1] ?? degree?.[2]
  if (!/^(?:fit\b|(?:best|closest|parameters|letters)\b)|\b(?:regression|least squares|fit|model)$|\b(?:regression|fit)\s+(?:of|for|to|on|from)\b/.test(t) || !(way || shape)) return null
  if (n && (+n < 1 || +n > 6)) throw new MathError('The degree of the polynomial must be from 1 to 6')
  const pair = /\b(?:to|of|for)\s+(.+?)\s+(?:from|on|against|versus|vs\.?|by|using)\s+(.+)$/.exec(t.replace(degree?.[0] ?? '\n', '').replace(/\bof\s+(?=to\b)/, '')), set: Record<string, string> = { tab: 'fit', way: way ?? 'ls' }
  if (pair && (col(pair[1]) || pair[2].split(/\s*,\s*|\s+and\s+/).some(col))) { set.y = must(pair[1]); set.xs = pair[2].split(/\s*,\s*|\s+and\s+/).filter(Boolean).map(must).join('\n') }
  else if (!/\b(?:data|table|points|curve|regression|model|fit|line|squares|polynomial|degree\s*\d|parabola|wave|sigmoid|gaussian)$/.test(t) && !n) return null
  if (shape) { set.model = n === '1' ? 'line' : FIT[shape]; if (set.model === 'poly') set.degree = n ?? (shape === 'cubic' ? '3' : '2') }
  return { set, say: `Fit ${shape ? `a ${shape} curve` : 'a curve'}`.replace('a line curve', 'a line').replace('a straight line curve', 'a straight line') + (n ? ` of degree ${n}` : '') + (way ? ` (${way === 'net' ? 'elastic net' : way === 'huber' || way === 'bisquare' ? 'robust' : way === 'across' ? 'errors in x too' : way})` : '') }
}
/** Requests about the data table and about tests. Null when the sentence is about something else. */
export function statistics(s: string, columns: string[]): Intent | null {
  const low = s.toLowerCase(), clean = (t: string) => t.trim().replace(/^(?:the\s+|my\s+)+|\s+(?:column|data|values)$/gi, '').trim().toLowerCase(), col = (t: string) => columns.find(c => c.toLowerCase() === clean(t) || calcName(c)?.toLowerCase() === clean(t).replace(/\s+/g, '_'))
  const must = (t: string) => { const c = col(t); if (!c) throw new MathError(columns.length ? `There is no column called "${t.trim()}". The table has ${columns.slice(0, 6).join(', ')}.` : 'The data table is empty. Open Statistics and add numbers first.'); return c }
  const go = (set: Record<string, string>, say: string): Stats => ({ op: 'stats', set, say })
  let m: RegExpExecArray | null
  if ((m = /^(?:(?:plot|draw|make|create|show|graph)\s+)?(?:an?\s+|the\s+)?(histogram|box\s?-?(?:and\s?-?whisker\s+)?plots?)\s+(?:of|for)\s+(.+)$/.exec(low))) {
    const parts = m[2].split(/\s*,\s*|\s+and\s+/).filter(Boolean).map(must)
    return m[1][0] === 'h' ? go({ tab: 'describe', col: parts[0], freq: '' }, `Histogram of ${parts[0]}`) : go({ tab: 'describe', col: parts[0], freq: '', box: parts.slice(1).join('\n') }, `Box plot of ${parts.join(' and ')}`)
  }
  if ((m = /^(?:describe|summari[sz]e|(?:show\s+)?(?:descriptive\s+)?statistics\s+(?:of|for)|summary\s+(?:of|for))\s+(.+)$/.exec(low)) && col(m[1])) return go({ tab: 'describe', col: col(m[1])!, freq: '' }, `Describe ${col(m[1])}`)
  if ((m = /^(correlation|covariance)\s+(?:between|of)\s+(.+?)\s+(?:and|with)\s+(.+)$/.exec(low)) && (col(m[2]) || col(m[3]))) {
    const a = must(m[2]), b = must(m[3]), A = calcName(a), B = calcName(b)
    return A && B ? { op: 'evaluate', expr: `${m[1] === 'correlation' ? 'corr' : 'covariance'}(${A}, ${B})`, domain: 'statistics', say: `${m[1][0].toUpperCase()}${m[1].slice(1)} of ${a} and ${b}` } : go({ tab: 'tests', test: 'corr', a, b }, `Correlation of ${a} and ${b}`)
  }
  if (/\b(?:degree|order)\b/.test(low)) { const curve = fitting(low, col, must); if (curve) return go(curve.set, curve.say) }
  if ((m = /^(?:(?:do|run|make|find|show|fit)\s+)?(?:an?\s+|the\s+)?(?:(linear|quadratic|cubic|polynomial|exponential|power|logarithmic|logistic|sine|sinusoidal|multiple)\s+)?(?:regression|line of best fit|best fit(?: line)?|trend\s?line|fit|scatter\s?plot|line|curve)\s+(?:(?:of|for|to|through)\s+)?(.+?)\s+(on|from|against|versus|vs\.?|by|using|and)\s+(.+)$/.exec(low)) && (col(m[2]) || m[4].split(/\s*,\s*|\s+and\s+/).some(col))) {
    const swap = m[3] === 'and', first = m[2], others = m[4].split(/\s*,\s*|\s+and\s+/).filter(Boolean), y = must(swap ? others[0] : first), xs = swap ? [must(first)] : others.map(must), shape = m[1]
    return go({ tab: 'fit', y, xs: xs.join('\n'), model: ({ exponential: 'exp', power: 'power', logarithmic: 'log', logistic: 'logistic', sine: 'sine', sinusoidal: 'sine', quadratic: 'poly', cubic: 'poly', polynomial: 'poly' } as Record<string, string>)[shape ?? ''] ?? 'line', degree: shape === 'cubic' ? '3' : '2' }, `Fit ${y} from ${xs.join(' and ')}`)
  }
  const curve = fitting(low, col, must)
  if (curve) return go(curve.set, curve.say)
  const named = low.replace(/^.*?\b(?:of|for|on|between|with|comparing|compare|are|is|do|does)\b/, '').split(/\s*,\s*|\s+(?:and|versus|vs\.?|with|the same as)\s+/).map(t => col(t.replace(/\s+(?:(?:against|equals?|equal to|is|being|with|at)\s.*|different|related|the same|equal)$/, ''))).filter((c): c is string => !!c), ab: Record<string, string> = { ...(named[0] && { a: named[0] }), ...(named[1] && { b: named[1] }), from: 'data' }
  const test = (id: string, say: string, more: Record<string, string> = {}) => go({ tab: 'tests', test: id, ...ab, ...more }, say)
  if (/\banova\b|\banalysis of variance\b/.test(low)) return test('anova', 'Analysis of variance', { groups: named.length > 1 ? named.join('\n') : '' })
  if (/\bpaired\b.*\btest\b/.test(low)) return test('paired', 'Paired t-test')
  if (/\bchi[\s-]?squared?\b.*\b(?:independence|related|contingency)\b/.test(low)) return test('table', 'Chi-square test of independence')
  if (/\bchi[\s-]?squared?\b.*\btest\b|\bgoodness[\s-]of[\s-]fit\b/.test(low)) return test('good', 'Chi-square goodness-of-fit test', { a: named[0] ?? '' })
  if (/\bproportions?\b.*\btest\b|\btest\b.*\bproportions?\b/.test(low)) return test(/\btwo\b/.test(low) ? 'prop2' : 'prop', 'Test of proportions')
  if (/\bf[\s-]test\b/.test(low)) return test('var', 'F-test of two variances')
  if (/\b(?:t|z|hypothesis|significance)[\s-]?tests?\b/.test(low)) { const mu = /\b(?:mean|average|against|equals?|equal to|is|than)\s+(-?\d+(?:\.\d+)?)\b/.exec(low)?.[1], z = /\bz[\s-]?test/.test(low); return named.length > 1 || /\btwo\b/.test(low) ? test('two', 'Two-sample t-test') : test('mean', z ? 'z-test of one mean' : 't-test of one mean', { ...(mu && { mu0: mu }), known: z ? '1' : '' }) }
  if (/\b(?:bayes'?s?|bayesian)\b/.test(low)) return go({ tab: 'prob', prob: 'bayes' }, "Bayes' theorem")
  if (/^(?:conditional probability|two events|venn diagram)$/.test(low)) return go({ tab: 'prob', prob: 'events' }, 'Probability of two events')
  if (/^expected value$/.test(low)) return go({ tab: 'prob', prob: 'expect' }, 'Expected value')
  return distribution(s, low)
}
