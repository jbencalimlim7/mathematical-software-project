import { describe, expect, it } from 'vitest'
import { interpret } from '../src/nl/interpret'
import { emptyScope } from '../src/engine/evaluate'
import { solveNumerical } from '../src/engine/numerical'
import { exampleOf, filled, topicOf } from '../src/engine/numerical/topics'
import type { NumAnswer, OptId } from '../src/engine/numerical/types'
import { hungarian } from '../src/engine/optimize/network'
import { PLANS } from '../src/engine/optimize/topics'
import { Q } from '../src/engine/rational'
import { random } from '../src/engine/numerical/types'
import { numericalFields, numericalForm } from '../src/state/numerical'

const solve = (topic: OptId, f: Record<string, string>): NumAnswer => solveNumerical({ topic, fields: filled(topicOf(topic), f) }, emptyScope())
const values = (a: NumAnswer) => a.store.replace(/[{}]|approx/g, '').split(',').map(t => { const q = t.replace(/[()]/g, '').split('*10^'), [n, d] = q[0].split('/'); return (Number(n) / Number(d ?? 1)) * 10 ** Number(q[1] ?? 0) })
const fact = (a: NumAnswer, n: RegExp) => a.facts.find(f => n.test(f.name))?.value

describe('examples of the Optimization page', () => {
  for (const t of PLANS) t.examples.forEach((_, i) => it(`${t.name}, example ${i + 1}, as text and in the form of the page`, () => {
    const f = exampleOf(t, i), a = solveNumerical({ topic: t.id, fields: f }, emptyScope()), b = solveNumerical({ topic: t.id, fields: numericalFields(numericalForm(t.id, f), t.id) }, emptyScope())
    expect(a.ok, a.say).toBe(true); expect(a.warnings).toEqual([]); expect(a.proof).toBeTruthy(); expect(b.answer).toBe(a.answer); expect(() => structuredClone(a)).not.toThrow()
  }), 20000)
})
describe('linear programming', () => {
  it('explains problems without an answer', () => {
    const none = solve('linear', { f: 'x + y', limits: 'x + y <= 2\nx >= 3' }); expect(none.ok).toBe(false); expect(none.say).toContain('x + y ≤ 2 and x ≥ 3'); expect(none.proof!.level).toBe('proved')
    const open = solve('linear', { f: 'x + y', limits: 'x - y <= 2' }); expect(open.say).toContain('grow without end')
    expect(solve('linear', { f: 'x', limits: 'x <= -1' }).say).toContain('while x is at least 0')
  })
  it('says when there are several best points', () => { const a = solve('linear', { f: '2x + 2y', limits: 'x + y <= 4\nx <= 3' }); expect(a.warnings[0]).toContain('more than one'); expect(fact(a, /Another/)).toBeTruthy() })
  it('reads chains, shared limits, fractions, names and letters below zero', () => {
    expect(values(solve('linear', { goal: 'min', f: 'P = x + y', limits: '-5 <= x <= 5\ny >= x/2' }))).toEqual([-5, 0])
    expect(values(solve('linear', { goal: 'min', f: 'x + y', limits: '-5 <= x <= 5\ny >= x/2', zero: 'any' }))).toEqual([-5, -2.5])
    expect(values(solve('linear', { f: '2x_1 + 3x_2', limits: 'x_1 + x_2 <= 4, x_1 + 3x_2 <= 6, x_1, x_2 >= 0' }))).toEqual([3, 1])
    expect(solve('linear', { f: '3x + 2', limits: '3x <= 1' }).answer).toContain('\\frac{1}{3}')
    expect(solve('linear', { f: 'x', limits: 'x < 4' }).notes.join()).toContain('read as')
  })
  it('refuses what is not linear', () => { expect(() => solve('linear', { f: 'x y', limits: 'x + y <= 4' })).toThrow('not linear'); expect(() => solve('linear', { f: 'x', limits: 'x^2 <= 4' })).toThrow('x^2 ≤ 4'); expect(() => solve('linear', { f: 'x', limits: 'x + 3' })).toThrow('not a limit'); expect(() => solve('linear', { method: 'dual', f: 'x', limits: 'x <= 4' })).toThrow('two-phase') })
})
describe('whole numbers', () => {
  it('agrees with trying every point', () => {
    const next = random(3), w = (a: number, b: number) => a + Math.floor(next() * (b - a + 1))
    for (let k = 0; k < 40; k++) {
      const c = [w(1, 9), w(1, 9), w(1, 9)], r = Array.from({ length: 2 }, () => [w(1, 7), w(1, 7), w(1, 7), w(8, 40)]), form = (a: number[]) => `${a[0]}x + ${a[1]}y + ${a[2]}z`, a = solve('integer', { f: form(c), limits: r.map(q => `${form(q)} <= ${q[3]}`).join('\n') })
      let best = 0
      for (let x = 0; x <= 40; x++) for (let y = 0; y <= 40; y++) for (let z = 0; z <= 40; z++) if (r.every(q => q[0] * x + q[1] * y + q[2] * z <= q[3])) best = Math.max(best, c[0] * x + c[1] * y + c[2] * z)
      const x = values(a); expect(x.every(Number.isInteger)).toBe(true); expect(x[0] * c[0] + x[1] * c[1] + x[2] * c[2]).toBe(best); expect(a.proof!.level).toBe('proved')
    }
  }, 30000)
  it('sees that no whole number fits', () => expect(solve('integer', { f: 'x', limits: '2x = 5\nx <= 9' }).answer).toContain('No solution in whole numbers'))
})
describe('nonlinear and global search', () => {
  it('separates proved, local and found', () => {
    expect(solve('nonlinear', { f: 'x^2 + y^2', limits: 'x + y = 1' }).proof!.level).toBe('proved')
    expect(solve('nonlinear', { f: 'x^4 - 3x^2 + x', limits: '', start: '1' }).proof!.level).toBe('local')
    expect(solve('nonlinear', { f: 'x^4 - 3x^2 + x', limits: '', start: '1' }).warnings.join()).toContain('lower place was found')
    expect(solve('global', { f: 'x^4 - 3x^2 + x' }).proof!.level).toBe('found')
    expect(values(solve('global', { f: 'x^4 - 3x^2 + x' }))[0]).toBeCloseTo(-1.30084, 4)
  })
  it('says when a function has no best value or a start is a saddle', () => {
    expect(solve('nonlinear', { goal: 'max', f: 'x^2 + y^2', limits: 'x >= 0', start: '1, 1' }).ok).toBe(false)
    expect(solve('nonlinear', { goal: 'min', f: 'x^2 - y^2', limits: '-1 <= y <= 1', start: '0, 0' }).warnings.join()).toContain('not a lowest point')
  })
  it('gives the multiplier as the change for one more unit', () => { const a = solve('nonlinear', { goal: 'max', f: 'x y', limits: '2x + 2y = 20' }), t = a.tables.find(q => q.title === 'The limits')!; expect(values(a)[0]).toBeCloseTo(5, 8); expect(t.rows[0][4]).toBeCloseTo(2.5, 6) })
  it('repeats a search with the same seed', () => { const f = { method: 'swarm', f: 'sin(3x) + x^2/9', lo: '-5', hi: '5' }; expect(solve('global', f).answer).toBe(solve('global', f).answer) })
})
describe('two goals, transport and assignment', () => {
  it('finds the whole front of two circles', () => { const a = solve('goals', { goal: 'min', f: 'x^2 + y^2', goal2: 'min', g: '(x - 2)^2 + y^2', limits: '' }); for (const r of a.tables[0].rows) { const [, x, y, f, g] = r as number[]; expect(Math.abs(y)).toBeLessThan(1e-4); expect(x).toBeGreaterThan(-1e-4); expect(Math.sqrt(f) + Math.sqrt(g)).toBeCloseTo(2, 3) } expect(a.tables[0].rows.length).toBe(15) })
  it('gives the same best total from every start', () => { const next = random(5), w = (a: number, b: number) => a + Math.floor(next() * (b - a + 1)); for (let k = 0; k < 30; k++) { const m = w(1, 5), n = w(1, 5), a = solve('transport', { cost: Array.from({ length: m }, () => Array.from({ length: n }, () => w(1, 20)).join(', ')).join('\n'), supply: Array.from({ length: m }, () => w(1, 30)).join(', '), demand: Array.from({ length: n }, () => w(1, 30)).join(', ') }), t = a.tables.find(q => q.title.startsWith('All starts'))!; expect(new Set(t.rows.map(r => r[3])).size).toBe(1) } })
  it('assigns as well as trying every order', () => {
    const next = random(9), all = (v: number[]): number[][] => (v.length ? v.flatMap(x => all(v.filter(y => y !== x)).map(r => [x, ...r])) : [[]])
    for (let k = 0; k < 30; k++) { const a = Array.from({ length: 4 }, () => Array.from({ length: 5 }, () => Math.floor(next() * 30) - 5)), h = hungarian(a.map(r => r.map(v => Q.of(v)))), sum = h.pick.reduce((s, j, i) => s + a[i][j], 0); expect(sum).toBe(Math.min(...all([0, 1, 2, 3, 4]).map(o => a.reduce((s, r, i) => s + r[o[i]], 0)))) }
  })
  it('explains wrong tables', () => { expect(() => solve('transport', { cost: '1, 2\n3', supply: '1, 1', demand: '1, 1' })).toThrow('same number'); expect(() => solve('transport', { cost: '1, 2', supply: '1, 1', demand: '1, 1' })).toThrow('1 rows of costs') })
})
describe('words for optimization', () => {
  const ctx = { scope: emptyScope(), matrices: [] }
  it.each<[string, OptId, Record<string, string>]>([
    ['maximize 3x + 5y subject to x <= 4, 2y <= 12, 3x + 2y <= 18', 'linear', { goal: 'max', limits: 'x <= 4\n2y <= 12\n3x + 2y <= 18' }],
    ['minimize 2x + 3y subject to x + y >= 10 and x + 3y >= 15 by dual simplex', 'linear', { goal: 'min', method: 'dual' }],
    ['maximise 5x + 4y where 6x + 4y is at most 24, x + 2y is at most 6, x and y are whole numbers', 'integer', { limits: '6x + 4y <= 24\nx + 2y <= 6' }],
    ['maximize 60a + 100b + 120c subject to 10a + 20b + 30c <= 50 and a, b, c are binary', 'integer', { yesno: 'a, b, c' }],
    ['minimize x^2 + y^2 subject to x + y = 1', 'nonlinear', { goal: 'min', method: 'sqp' }],
    ['minimize (x - 1)^2 + (y - 2)^2', 'nonlinear', { limits: '' }],
    ['highest value of x y subject to x^2 + y^2 <= 8 by the penalty method', 'nonlinear', { method: 'penalty', goal: 'max' }],
    ['globally minimize x^4 - 3x^2 + x between -3 and 3', 'global', { lo: '-3', hi: '3' }],
    ['pareto front of x^2 + y^2 and (x - 2)^2 + (y - 1)^2', 'goals', { goal: 'min', goal2: 'min' }],
  ])('%s', (t, topic, fields) => { const i = interpret(t, ctx); expect(i).toMatchObject({ op: 'numerical', topic, run: true, fields }); if (i.op === 'numerical') expect(solve(topic, i.fields).ok).toBe(true) })
  it.each<[string, OptId]>([['linear programming', 'linear'], ['explain the simplex iterations', 'linear'], ['open the transportation problem', 'transport'], ['assignment problem', 'assign'], ['integer programming', 'integer'], ['simulated annealing', 'global']])('%s', (t, topic) => expect(interpret(t, ctx)).toMatchObject({ op: 'numerical', topic, run: false }))
  it('opens the page and leaves other questions alone', () => {
    expect(interpret('open optimization', ctx)).toMatchObject({ op: 'open', workspace: 'optimize' })
    expect(interpret('minimize x^2 + 3y^2 by gradient descent starting at 3, 2', ctx)).toMatchObject({ topic: 'optimum' })
    expect(interpret('maximum of x^2', ctx).op).toBe('analyze')
  })
})
