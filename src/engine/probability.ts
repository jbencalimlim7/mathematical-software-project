import { MathError } from './errors'

/**
 * Probability rules written as calculator text. The exact engine evaluates the text,
 * so 1/6 stays 1/6 and no number is computed here.
 */
export interface Line { label: string; tex: string; expr: string; /** Why it can be missing. */ needs?: string }
const w = (t: string) => `(${t.trim()})`
export type Link = 'both' | 'given' | 'either' | 'independent' | 'exclusive'
export const LINKS: Record<Link, { name: string; field?: string }> = {
  both: { name: 'I know P(A and B)', field: 'P(A and B)' }, given: { name: 'I know P(A given B)', field: 'P(A given B)' }, either: { name: 'I know P(A or B)', field: 'P(A or B)' },
  independent: { name: 'A and B are independent' }, exclusive: { name: 'A and B cannot both happen' },
}
/** Two events. The first line is always P(A and B), because every other rule uses it. */
export function events(a: string, b: string, link: Link, known: string): Line[] {
  const A = w(a), B = w(b), K = w(known), both = link === 'both' ? K : link === 'given' ? `(${K}*${B})` : link === 'either' ? `(${A} + ${B} - ${K})` : link === 'independent' ? `(${A}*${B})` : '0'
  return [
    { label: 'A and B', tex: 'P(A\\cap B)', expr: both }, { label: 'A or B, or both', tex: 'P(A\\cup B)=P(A)+P(B)-P(A\\cap B)', expr: `${A} + ${B} - ${both}` },
    { label: 'A given that B happened', tex: 'P(A\\mid B)=\\frac{P(A\\cap B)}{P(B)}', expr: `${both}/${B}`, needs: 'P(B) is 0' }, { label: 'B given that A happened', tex: 'P(B\\mid A)=\\frac{P(A\\cap B)}{P(A)}', expr: `${both}/${A}`, needs: 'P(A) is 0' },
    { label: 'Not A', tex: "P(A')=1-P(A)", expr: `1 - ${A}` }, { label: 'Not B', tex: "P(B')=1-P(B)", expr: `1 - ${B}` },
    { label: 'A but not B', tex: "P(A\\cap B')", expr: `${A} - ${both}` }, { label: 'B but not A', tex: "P(A'\\cap B)", expr: `${B} - ${both}` }, { label: 'Neither', tex: "P(A'\\cap B')", expr: `1 - (${A} + ${B} - ${both})` },
  ]
}
/** Rejects probabilities that contradict each other. Values are P(A), P(B), P(A and B). */
export function checkEvents(a: number, b: number, both: number) {
  const e = 1e-12
  for (const [n, v] of [['P(A)', a], ['P(B)', b]] as const) if (!(v >= 0 && v <= 1)) throw new MathError(`${n} must be from 0 to 1`)
  if (!(both >= -e && both <= Math.min(a, b) + e)) throw new MathError('These numbers contradict each other: P(A and B) must be from 0 up to the smaller of P(A) and P(B)')
  if (a + b - both > 1 + e) throw new MathError('These numbers contradict each other: P(A or B) would be more than 1')
}
export interface Cause { name: string; prior: string; like: string }
/** Bayes' theorem. The first expression is P(evidence), then one posterior for each cause. */
export function bayes(c: Cause[]): string[] { const total = c.map(q => `${w(q.prior)}*${w(q.like)}`).join(' + '); return [total, ...c.map(q => `${w(q.prior)}*${w(q.like)}/(${total})`)] }
export function checkBayes(prior: number[], like: number[]) {
  for (const v of [...prior, ...like]) if (!(v >= 0 && v <= 1)) throw new MathError('Every probability must be from 0 to 1')
  const s = prior.reduce((a, b) => a + b, 0)
  if (Math.abs(s - 1) > 1e-9) throw new MathError(`The starting probabilities must add up to 1. Now they add up to ${Number(s.toPrecision(6))}.`)
}
/** Expected value, variance and standard deviation of a table of outcomes. */
export function expected(x: string[], p: string[]): string[] {
  const m = x.map((v, i) => `${w(v)}*${w(p[i])}`).join(' + '), v = `(${x.map((q, i) => `${w(q)}^2*${w(p[i])}`).join(' + ')}) - (${m})^2`
  return [m, v, `sqrt(${v})`]
}
export function checkTable(p: number[]) {
  if (p.some(v => !(v >= 0 && v <= 1))) throw new MathError('Every probability must be from 0 to 1')
  const s = p.reduce((a, b) => a + b, 0)
  if (Math.abs(s - 1) > 1e-9) throw new MathError(`The probabilities must add up to 1. Now they add up to ${Number(s.toPrecision(6))}.`)
}
export type Counting = 'comb' | 'perm' | 'power' | 'multi' | 'all' | 'repeats' | 'circle'
/** Ways to count, chosen by a question instead of a formula name. */
export const COUNTING: Record<Counting, { q: string; name: string; tex: string; fields: [string, string][]; expr: (v: string[]) => string; eg: string }> = {
  comb: { q: 'Choose some, order does not matter', name: 'Combinations', tex: '\\binom{n}{r}=\\frac{n!}{r!\\,(n-r)!}', fields: [['Items to choose from (n)', '10'], ['Items chosen (r)', '3']], expr: ([n, r]) => `nCr(${n}, ${r})`, eg: 'A team of 3 from 10 people' },
  perm: { q: 'Choose some, order matters', name: 'Permutations', tex: '{}_nP_r=\\frac{n!}{(n-r)!}', fields: [['Items to choose from (n)', '10'], ['Places to fill (r)', '3']], expr: ([n, r]) => `nPr(${n}, ${r})`, eg: 'Gold, silver and bronze among 10 runners' },
  power: { q: 'Choose with repeats, order matters', name: 'Sequences with repeats', tex: 'n^r', fields: [['Choices each time (n)', '10'], ['Number of times (r)', '4']], expr: ([n, r]) => `(${n})^(${r})`, eg: 'A PIN with 4 digits' },
  multi: { q: 'Choose with repeats, order does not matter', name: 'Combinations with repeats', tex: '\\binom{n+r-1}{r}', fields: [['Kinds of item (n)', '5'], ['Items chosen (r)', '3']], expr: ([n, r]) => `nCr((${n}) + (${r}) - 1, ${r})`, eg: '3 scoops from 5 flavours' },
  all: { q: 'Arrange everything in a row', name: 'Factorial', tex: 'n!', fields: [['Items (n)', '6']], expr: ([n]) => `(${n})!`, eg: '6 books on a shelf' },
  repeats: { q: 'Arrange everything, some items are alike', name: 'Arrangements with repeated items', tex: '\\frac{n!}{n_1!\\,n_2!\\cdots}', fields: [['How many of each kind, with commas', '3, 2, 1']], expr: ([l]) => { const a = l.split(/[\s,]+/).filter(Boolean); return `(${a.join(' + ')})!/(${a.map(k => `(${k})!`).join('*')})` }, eg: 'The letters of BANANA: 3 A, 2 N, 1 B' },
  circle: { q: 'Arrange everything in a circle', name: 'Circular arrangements', tex: '(n-1)!', fields: [['Items (n)', '6']], expr: ([n]) => `((${n}) - 1)!`, eg: '6 people around a table' },
}
export function checkCounting(k: Counting, v: string[]) {
  const n = (k === 'repeats' ? v[0].split(/[\s,]+/).filter(Boolean) : v.map(t => t.trim()))
  if (!n.length || n.some(t => !/^\d+$/.test(t))) throw new MathError('Enter whole numbers, 0 or larger')
  if (n.some(t => +t > 5000)) throw new MathError('The limit here is 5000', 'limit')
  if (['circle', 'multi'].includes(k) && +n[0] < 1) throw new MathError('There must be at least one item')
  if (k === 'power' && +n[0] === 0 && +n[1] === 0) throw new MathError('There must be at least one choice')
  if (k === 'perm' && +n[1] > +n[0]) throw new MathError('You cannot fill more places than there are items, unless items can repeat')
}
