import { describe, expect, it } from 'vitest'
import { emptyScope } from '../src/engine/evaluate'
import { solveNumerical } from '../src/engine/numerical'
import { exampleOf, topicOf } from '../src/engine/numerical/topics'
import type { NumAnswer, TopicId } from '../src/engine/numerical/types'
import { interpret } from '../src/nl/interpret'

type Q = Record<string, string>
/** Asks the solver for one question in the DIMACS form, and tries all values to compare. */
function sat(n: number, c: number[][]): boolean {
  const a = solveNumerical({ topic: 'zsat', fields: { ...exampleOf(topicOf('zsat'), 0), method: 'solve', src: `p cnf ${n} ${c.length}\n${c.map(q => `${q.join(' ')} 0`).join('\n')}` } }, emptyScope()), yes = !/contradict/.test(a.answer)
  const holds = (v: (i: number) => boolean) => c.every(q => q.some(l => v(Math.abs(l)) === l > 0)), any = Array.from({ length: 2 ** n }, (_, b) => holds(i => !!((b >> (i - 1)) & 1))).some(Boolean)
  if (yes !== any) return false
  const rows = new Map(a.tables.find(t => t.title === 'The example')?.rows.map(r => [Number(String(r[0]).slice(1)), r[1] === 'true'])); return !yes || holds(i => rows.get(i) ?? false)
}
const cache = new Map<string, NumAnswer>()
/** The answer of an example, found by its name, with some boxes changed. */
function ex(id: TopicId, tag: string, more: Q = {}): NumAnswer {
  const k = JSON.stringify([id, tag, more]), had = cache.get(k); if (had) return had
  const t = topicOf(id), i = t.tags!.indexOf(tag); expect(i, tag).toBeGreaterThanOrEqual(0)
  const a = solveNumerical({ topic: id, fields: { ...exampleOf(t, i), ...more } }, emptyScope()); cache.set(k, a); return a
}
const fact = (a: NumAnswer, name: string) => String(a.facts.find(f => f.name === name)?.value), table = (a: NumAnswer, title: string) => a.tables.find(t => t.title.startsWith(title))!.rows
const plain = (a: NumAnswer) => a.answer.replace(/\\text\{([^{}]*)\}/g, '$1').replace(/\\[ ,]/g, ' ').replace(/\\/g, ''), near = (v: unknown, w: number, by: number) => expect(Math.abs(parseFloat(String(v).replace(/−/g, '-')) - w), `${v} and ${w}`).toBeLessThan(by)

describe('machine learning, against R', () => {
  it('nearest neighbors, left out one at a time or in parts', () => near(plain(ex('lclass', 'Irises, nearest neighbors')), 94.67, 1.5), 60000)
  it('the tree of the irises splits where rpart does', () => { const r = table(ex('lclass', 'Irises, tree'), 'Rules of the tree'); expect(r[0][0]).toBe('petal length ≤ 2.45'); expect(r[1][0]).toContain('petal width ≤ 1.75') }, 60000)
  it('naive Bayes gives the chances of R', () => { const r = table(ex('lclass', 'Irises, naive Bayes'), 'New rows')[0]; expect(r[4]).toBe('virginica'); near(r[6], 5.98790, 0.01); near(r[7], 94.0121, 0.05) }, 60000)
  it('a straight line has the formula of lm', () => { const a = ex('lnumber', 'Cars, straight line'); near(fact(a, 'The new row gives'), 21.59, 0.006); near(fact(a, 'R² on its own rows'), 0.8348, 1e-4) }, 60000)
  it('a regression tree splits where rpart does', () => { const r = table(ex('lnumber', 'Cars, tree'), 'Rules of the tree').map(q => q[0]).join('; '); expect(r).toContain('weight ≤ 2.26'); expect(r).toContain('power ≤ 136.5') }, 60000)
  it('k-means finds the best known groups of the irises', () => { const a = ex('lgroups', 'Irises, k-means'); near(fact(a, 'Spread inside the groups'), 78.851, 0.001); near(fact(a, 'Average silhouette'), 0.5528, 1e-4); expect(table(a, 'Groups against')).toEqual([['1', 50, 0, 0], ['2', 0, 48, 14], ['3', 0, 2, 36]]) }, 60000)
  it('the tree of joins cuts into 50, 64 and 36 rows', () => expect(table(ex('lgroups', 'Irises, tree of joins'), 'Averages').map(r => r[1])).toEqual([50, 64, 36]), 60000)
  it('principal components keep the shares of prcomp', () => { const r = table(ex('lparts', 'Irises'), 'Variance'); near(r[0][1], 2.91849782, 1e-6); near(r[1][1], 0.91403047, 1e-6); near(table(ex('lparts', 'Irises, columns as they are'), 'Variance')[0][1], 4.22824171, 1e-6) })
  it('the area under a curve and its table', () => { const a = ex('lscore', 'ROC curve'); expect(plain(a)).toContain('0.68'); expect(table(a, 'Confusion')).toEqual([['no', 9, 1], ['yes', 5, 5]]) })
  it('the same start gives the same forest', () => { const a = ex('lclass', 'Irises, random forest'), q = topicOf('lclass'), b = solveNumerical({ topic: 'lclass', fields: exampleOf(q, q.tags!.indexOf('Irises, random forest')) }, emptyScope()); expect(b.facts).toEqual(a.facts); expect(b.tables).toEqual(a.tables) }, 120000)
})

describe('algorithm lab', () => {
  const list = Array.from({ length: 40 }, (_, i) => (i * 37 + 11) % 53), right = [...list].sort((a, b) => a - b)
  it.each(topicOf('asort').methods({}).map(m => m.id))('%s puts a list in order', method => {
    const go = (items: string, order: string) => plain(solveNumerical({ topic: 'asort', fields: { method, items, order } }, emptyScope())).split(', ').map(Number)
    expect(go(list.join(', '), 'up')).toEqual(right); expect(go(list.join(', '), 'down')).toEqual([...right].reverse()); expect(go('5, 5, 1, 5', 'up')).toEqual([1, 5, 5, 5])
  })
  it('merge sort needs the known work', () => { const a = ex('asort', 'Merge sort'); expect(fact(a, 'Moves')).toBe('24') })
  it('searches find the place', () => { expect(plain(ex('asearch', 'Binary search'))).toMatch(/^place +9$/); expect(plain(ex('asearch', 'Knuth-Morris-Pratt'))).toContain('12'); expect(plain(ex('asearch', 'Boyer-Moore-Horspool'))).toMatch(/3, 38/) })
  it('an AVL tree stays low', () => { const a = ex('astruct', 'AVL tree', { ops: `add ${Array.from({ length: 31 }, (_, i) => i + 1).join(', ')}` }); expect(fact(a, 'Levels')).toBe('5') })
  it('tables of small questions', () => {
    expect(plain(ex('adynamic', 'Two words'))).toBe('3 changes'); expect(plain(ex('adynamic', 'Common part'))).toBe('GTAB'); expect(plain(ex('adynamic', 'Knapsack'))).toContain('17'); expect(plain(ex('adynamic', 'Fewest coins'))).toBe('3 coins')
    expect(plain(ex('adynamic', 'Ways to pay'))).toBe('292 ways'); expect(plain(ex('adynamic', 'Rising part')).split(', ')).toHaveLength(4); expect(plain(ex('adynamic', 'Matrix products'))).toBe('(A(BC))((DE)F)'); expect(JSON.stringify(ex('adynamic', 'Matrix products'))).toContain('15125')
  })
  it('a program is followed line by line', () => { expect(plain(ex('atrace', 'Greatest common divisor'))).toBe('gcd is 6'); expect(plain(ex('atrace', 'A function that calls itself'))).toBe('120') })
  it.each([['Two loops', 'O(n^2)'], ['Halving', 'O(log n)'], ['Fibonacci', 'O(1.618^n)'], ['Merge sort', 'O(nlog n)'], ['Insertion sort, sorted list', 'O(n)'], ['Binary search', 'O(log n)']])('%s grows as %s', (tag, law) => expect(plain(ex('agrowth', tag))).toBe(law), 60000)
})

describe('logic and SAT solver', () => {
  it('agrees with trying everything on 400 random questions', () => {
    let s = 7; const next = (n: number) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor((s / 2147483648) * n) }
    for (let i = 0; i < 400; i++) { const n = 3 + next(5), m = Math.round(n * (3 + next(25) / 10)), c = Array.from({ length: m }, () => Array.from({ length: 1 + next(3) }, () => (next(n) + 1) * (next(2) ? 1 : -1))); expect(sat(n, c), JSON.stringify(c)).toBe(true) }
  }, 60000)
  it('a group that contradicts itself is as small as possible', () => expect(table(ex('zsat', 'A contradiction'), 'Smallest group').map(r => r[1])).toEqual(['rain → wet', 'wet → slow', 'rain ∨ snow', 'snow → slow', '¬slow']))
  it('counts and follows', () => { expect(plain(ex('zsat', 'All solutions'))).toBe('3 solutions'); expect(plain(ex('zsat', 'Does it follow?'))).toBe('follows'); expect(plain(ex('zsat', 'Does it follow?', { goal: 'wet' }))).toContain('not') })
  it('whole numbers', () => { expect(plain(ex('zwhole', 'Pythagorean triples'))).toBe('11 solutions'); expect(plain(ex('zwhole', 'Magic square'))).toBe('8 solutions'); expect(fact(ex('zwhole', 'Best choice'), 'Largest value')).toBe('1050'); expect(plain(ex('zwhole', 'No solution'))).toBe('no solution') })
  it('puzzles', () => { expect(fact(ex('zpuzzle', '8 queens'), 'Ways')).toBe('92'); expect(plain(ex('zpuzzle', 'Send more money'))).toBe('9567 + 1085 = 10652'); expect(plain(ex('zpuzzle', 'A very hard sudoku'))).toBe('one solution') }, 60000)
  it('colors and plans', () => { expect(plain(ex('zcolor', 'Petersen graph'))).toBe('3 colors'); expect(plain(ex('zcolor', 'Too few colors'))).toContain('not enough'); expect(plain(ex('zplan', 'Exams'))).toBe('3 slots'); expect(plain(ex('zplan', 'Workshop'))).toContain('10'); expect(plain(ex('zplan', 'Building a house'))).toContain('20') }, 60000)
})

describe('asking in words', () => {
  const at = (t: string) => { const i = interpret(t, { scope: emptyScope(), matrices: [] }) as { op: string; topic?: TopicId; workspace?: string; fields?: Q }; if (i.topic && i.fields?.method) expect(topicOf(i.topic).methods({}).map(m => m.id)).toContain(i.fields.method); return i.topic ?? i.workspace ?? i.op }
  it.each([['compare classifiers', 'lcompare'], ['cluster the data', 'lgroups'], ['dendrogram', 'lgroups'], ['8 queens', 'zpuzzle'], ['n-queens', 'zpuzzle'], ['sudoku', 'zpuzzle'], ['SEND + MORE = MONEY', 'zpuzzle'], ['quicksort 5, 3, 9, 1', 'asort'], ['edit distance table of kitten and sitting', 'adynamic'], ['longest common subsequence of AGGTAB and GXTXAYB', 'adynamic'], ['ways to pay 100 with 1, 5 and 10', 'adynamic'], ['open the notebook', 'notebook'], ['research notebook', 'notebook']])('%s opens %s', (t, where) => expect(at(t)).toBe(where))
})
