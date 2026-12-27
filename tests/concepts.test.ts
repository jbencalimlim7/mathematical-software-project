import { describe, expect, it } from 'vitest'
import { emptyScope, evaluate } from '../src/engine/evaluate'
import { solveNumerical } from '../src/engine/numerical'
import { CURVES, curve, differences, nevilleTable, weights } from '../src/engine/numerical/interpolate'
import { findLow, LOWS } from '../src/engine/numerical/optimise'
import { bairstow, findRoot, type RootMethod } from '../src/engine/numerical/roots'
import type { NumAnswer, TopicId } from '../src/engine/numerical/types'
import { interpret } from '../src/nl/interpret'

const S = emptyScope(), go = (topic: TopicId, fields: Record<string, string>): NumAnswer => solveNumerical({ topic, fields }, S)
const stored = (a: NumAnswer) => Number(evaluate(a.store, S).approx?.text ?? evaluate(a.store, S).main.text)
const root = (id: RootMethod, f: (x: number) => number, a: number, b: number, parts = 10) => findRoot(id, { f, df: () => NaN, g: null, a, b, start: (a + b) / 2, tol: 1e-10, max: 60, parts })

describe('every concept is found by its name', () => {
  it.each([
    ['linear programming', 'linear'], ['simplex method', 'linear'], ['golden section method', 'optimum', 'golden'], ['quadratic interpolation', 'interpolate', 'quadratic'], ["newton's method", 'roots', 'newton'],
    ['direct methods', 'optimum', 'simplex'], ['gradient methods', 'optimum', 'descent'], ['one-dimensional unconstrained optimization', 'optimum', 'golden'], ['multi-dimensional unconstrained optimization', 'optimum', 'bfgs'], ['multidimensional unconstrained optimization', 'optimum', 'bfgs'], ['unconstrained optimization', 'optimum', 'bfgs'],
    ['interpolating polynomials', 'interpolate', 'poly'], ['Lagrangian polynomials', 'interpolate', 'lagrange'], ['lagrange interpolation', 'interpolate', 'lagrange'], ['divided difference', 'interpolate', 'divided'], ["newton's divided differences", 'interpolate', 'divided'], ["Neville's method", 'interpolate', 'neville'], ['linear interpolation', 'interpolate', 'linear'], ['cubic spline interpolation', 'interpolate', 'natural'],
    ['roots of equations', 'roots', 'bisection'], ['roots of the equations', 'roots', 'bisection'], ['bracketing methods', 'roots', 'bisection'], ['open methods', 'roots', 'newton'], ['open the bracketing methods', 'roots', 'bisection'], ['incremental search method', 'roots', 'incremental'], ['bisection method', 'roots', 'bisection'], ['false position method', 'roots', 'falsi'], ['fixed-point iteration', 'roots', 'fixed'], ['fixed-point iteration method', 'roots', 'fixed'], ['Newton-Raphson method', 'roots', 'newton'], ['secant method', 'roots', 'secant'], ['multiple roots', 'roots', 'muller'], ["Muller's method", 'roots', 'muller'], ["Müller's method", 'roots', 'muller'], ["Bairstow's method", 'roots', 'bairstow'],
  ] as const)('%s', (t, topic, method?: string) => expect(interpret(t, { scope: S, matrices: [] })).toMatchObject({ op: 'numerical', topic, run: false, ...(method ? { fields: { method } } : {}) }))
  it.each([['linear regression', 'line'], ['polynomial regression', 'poly'], ['multiple linear regression', 'line'], ['simple linear regression', 'line']])('%s', (t, model) => expect(interpret(t, { scope: S, matrices: [] })).toMatchObject({ op: 'stats', set: { tab: 'fit', model } }))
})
describe('a question with the name of the method', () => {
  it.each([
    ['incremental search for x^3 - 2x - 5 from 0 to 4', 'incremental', 2.0945514815], ["Muller's method for x^3 - 13x - 12 from 4.5 to 5.5", 'muller', 4], ['quadratic interpolation (1, 1), (2, 4), (4, 16) at 3', 'quadratic', 9], ['quadratic interpolation to maximize 2sin(x) - x^2/10 from 0 to 4', 'parabola', 1.42755178], ['maximize 2sin(x) - x^2/10 from 0 to 4 by quadratic interpolation', 'parabola', 1.42755178],
    ["newton's method to minimize x^2 - 2x + 3 starting at 4", 'newtonmin', 1], ["maximize 2sin(x) - x^2/10 from 1 to 4 by newton's method", 'newton1', 1.42755178], ["Neville's method (1, 1), (3, 27), (4, 64), (6, 216) at 2", 'neville', 8], ['lagrange interpolation (1, 1), (3, 27), (4, 64), (6, 216) at 2', 'lagrange', 8], ['divided differences for (1, 1), (3, 27), (4, 64), (6, 216) at 2', 'divided', 8], ["powell's method for (x - 3)^2 starting at 0", 'powell', 3],
  ] as const)('%s', (t, method, value) => { const i = interpret(t, { scope: S, matrices: [] }); expect(i).toMatchObject({ op: 'numerical', run: true, fields: { method } }); if (i.op === 'numerical') expect(stored(go(i.topic, i.fields))).toBeCloseTo(value, 6) })
  it('finds all roots with Bairstow', () => { const i = interpret("Bairstow's method for x^3 - 6x^2 + 11x - 6", { scope: S, matrices: [] }); expect(i).toMatchObject({ topic: 'roots', run: true }); if (i.op === 'numerical') expect(go('roots', i.fields).answer).toMatch(/1,\\;2,\\;3/) })
})

describe('roots', () => {
  it('walks to the first sign change, and lists the others', () => {
    const r = root('incremental', x => Math.sin(10 * x) + Math.cos(3 * x), 3, 5, 50); expect(r.ok).toBe(true); expect(r.x).toBeCloseTo(3.2624, 3); expect(r.steps[0].b! - r.steps[0].a!).toBeCloseTo(0.04, 12)
    const a = go('roots', { method: 'incremental', f: 'sin(10x) + cos(3x)', a: '3', b: '6', parts: '100' }); expect(a.tables.find(t => /sign changes/.test(t.title))!.rows).toHaveLength(9)
  })
  it('needs no sign change between the ends, but says when it saw none', () => { expect(root('incremental', x => x * x - 1, -3, 2.5).x).toBeCloseTo(-1, 9); expect(root('incremental', x => x * x + 1, -3, 3).ok).toBe(false); expect(root('incremental', x => 1 / x, -1, 2).ok).toBe(false); expect(root('incremental', x => x, -1, 1).x).toBe(0) })
  it('makes the steps of Muller as in the textbook', () => {
    // x^3 - 13x - 12 from the points 4.5, 5.5 and 5
    const r = findRoot('muller', { f: x => x ** 3 - 13 * x - 12, df: () => NaN, g: null, a: 4.5, b: 5.5, start: 5, tol: 1e-10, max: 50 }); expect(r.ok).toBe(true); [3.976487, 4.00105, 4].forEach((v, i) => expect(r.steps[3 + i].x).toBeCloseTo(v, 5))
  })
  it('reaches a double root with Muller, and stops without a root', () => { expect(root('muller', x => (x - 1) ** 2 * (x + 2), 0, 3).x).toBeCloseTo(1, 5); expect(root('muller', x => x * x + 1, 0, 3).ok).toBe(false); expect(root('muller', () => 2, 0, 3).ok).toBe(false) })
  it('makes the steps of Bairstow as in the textbook', () => {
    const q = bairstow([1.25, -3.875, 2.125, 2.75, -3.5, 1], [-1, -1], 1e-12, 50); expect(q.ok).toBe(true); expect(q.steps[0].r).toBeCloseTo(-0.6442, 3); expect(q.steps[0].s).toBeCloseTo(0.1381, 3)
    const s = [...q.roots].sort((a, b) => a[0] - b[0] || a[1] - b[1]); [[-1, 0], [0.5, 0], [1, -0.5], [1, 0.5], [2, 0]].forEach((z, i) => { expect(s[i][0]).toBeCloseTo(z[0], 9); expect(s[i][1]).toBeCloseTo(z[1], 9) })
  })
  it.each([[[-1, 0, 0, 0, 0, 0, 0, 1]], [[1, 0, 0, 0, 1]], [[-6, 11, -6, 1]], [[0, 0, 0, 1, 1]], [[24, -50, 35, -10, 1]], [[1, 1, 1, 1, 1, 1, 1]], [[-2, 0, 1]], [[3, 2]], [[4, 4, 1]], [[-3628800, 10628640, -12753576, 8409500, -3416930, 902055, -157773, 18150, -1320, 55, -1]]])('finds the roots of the polynomial %j', p => {
    const q = bairstow(p, null, 1e-12, 200); expect(q.ok).toBe(true); expect(q.roots).toHaveLength(p.length - 1)
    // The product of the factors is the polynomial again
    const back = q.factors.reduce((a, b) => { const r = Array(a.length + b.length - 1).fill(0); a.forEach((u, i) => b.forEach((v, j) => { r[i + j] += u * v })); return r }, [p[p.length - 1]]), big = Math.max(...p.map(Math.abs))
    back.forEach((v, i) => expect(Math.abs(v - p[i]) / big).toBeLessThan(1e-7))
  })
  it('gives complex roots, a multiple root, and plain errors', () => {
    const a = go('roots', { method: 'bairstow', f: 'x^4 + 4' }); expect(a.ok).toBe(true); expect(a.store).toBe(''); expect(a.say).toMatch(/0 real roots and 4 complex/); expect(a.error!.value).toBeLessThan(1e-9)
    expect(go('roots', { method: 'bairstow', f: '(x - 1)^2 (x - 3)' }).warnings.join()).toMatch(/multiple root/)
    expect(() => go('roots', { method: 'bairstow', f: 'sin(x)' })).toThrow(/polynomials only/); expect(() => go('roots', { method: 'bairstow', f: 'x^3 - 1', rs: '1' })).toThrow(/two numbers/)
  })
})

describe('interpolation by hand', () => {
  const X = [1, 4, 5, 6], Y = [0, 1.386294, 1.609438, 1.791759]
  it('has the numbers of the textbook', () => {
    // ln 2 from the values of ln x at 1, 4, 6 and then 5
    expect(curve('divided', [1, 4, 6], [0, 1.386294, 1.791759]).at(2)).toBeCloseTo(0.5658444, 6); expect(curve('lagrange', [1, 4, 6], [0, 1.386294, 1.791759]).at(2)).toBeCloseTo(0.5658444, 6); expect(curve('neville', X, Y).at(2)).toBeCloseTo(0.6287686, 5)
    expect(differences([1, 4, 6], [0, 1.386294, 1.791759])[2]).toEqual([1.791759, expect.closeTo(0.2027326, 6), expect.closeTo(-0.05187311, 6)])
    expect(weights(X, 2).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 13); expect(nevilleTable([1, 3, 4, 6], [1, 27, 64, 216], 2)[3][3]).toBeCloseTo(8, 12)
  })
  it('gives one polynomial with four methods', () => { const x = [0, 0.7, 1.5, 2, 3.1, 4], y = [1, 3, -2, 0, 5, 1]; for (const t of [-0.5, 0, 0.3, 1.5, 2.6, 4.2]) for (const m of ['lagrange', 'divided', 'neville'] as const) expect(curve(m, x, y).at(t)).toBeCloseTo(curve('poly', x, y).at(t), 9) })
  it('uses the three nearest points for a parabola', () => { const x = [0, 1, 2, 3, 4], c = curve('quadratic', x, x.map(v => v * v)); for (let t = -0.5; t < 5; t += 0.1) expect(c.at(t)).toBeCloseTo(t * t, 12); expect(curve('quadratic', [0, 1, 2, 10], [0, 1, 4, 0]).at(1.5)).toBeCloseTo(2.25, 12) })
  it.each(CURVES.map(c => c.id))('%s passes through its points, and shows its working', id => {
    X.forEach((v, i) => expect(curve(id, X, Y).at(v)).toBeCloseTo(Y[i], 12)); const a = go('interpolate', { method: id, source: 'points', x: X.join(', '), y: Y.join(', '), at: '2' }); if (id !== 'poly') expect(a.tables.length).toBeGreaterThan(1)
  })
  it('works with many points and with a function', () => { for (const method of ['lagrange', 'divided', 'neville']) { const a = go('interpolate', { method, source: 'function', f: 'sin(x)', a: '0', b: '3', n: '15', at: '1.2', spread: 'chebyshev' }); expect(a.error!.value).toBeLessThan(1e-10); expect(a.tables[0].rows.length).toBeGreaterThan(10) } })
})

describe('lowest points', () => {
  it('finds the highest point of 2 sin x - x^2/10 with parabolas', () => {
    const r = findLow('parabola', { f: ([x]) => -(2 * Math.sin(x) - (x * x) / 10), grad: () => [], hess: () => [], a: 0, b: 4, start: [2], tol: 1e-8, max: 100, rate: null }); expect(r.ok).toBe(true); expect(r.x[0]).toBeCloseTo(1.42755178, 6)
  })
  it.each(['parabola', 'newton1'])('%s says when there is nothing to find', m => { expect(go('optimum', { method: m, f: '-x^2', a: '-1', b: '2' }).ok).toBe(false); expect(go('optimum', { method: m, f: 'x', a: '0', b: '1' }).ok).toBe(false) })
  it.each(LOWS.filter(m => m.one).map(m => m.id))('%s finds the minimum of e^x - 2x', method => expect(stored(go('optimum', { method, f: 'e^x - 2x', a: '0', b: '3' }))).toBeCloseTo(Math.log(2), 6))
  it.each(LOWS.filter(m => !m.one).map(m => m.id))('%s finds the highest point of the textbook hill', method => { const a = go('optimum', { method, goal: 'max', f: 'y - x - 2x^2 - 2x y - y^2', start: '0, 0' }); expect(a.ok).toBe(true); expect(a.error!.value).toBeLessThan(1e-5); expect(Number(a.facts[0].value)).toBeCloseTo(1.25, 9) })
  it('solves the narrow valley with Powell, and sees that there is no lowest point', () => { const a = go('optimum', { method: 'powell', f: '(1 - x)^2 + 100(y - x^2)^2', start: '-1, 1' }); expect(a.ok).toBe(true); expect(a.error!.value).toBeLessThan(1e-5); for (const method of ['powell', 'univariate', 'random']) expect(go('optimum', { method, f: 'x + y', start: '1, 1' }).ok).toBe(false) })
  it('warns when a search along the letters stops at a corner', () => { const a = go('optimum', { method: 'univariate', f: 'abs(x - y) + 0.1abs(x + y)', start: '1, 1' }); expect(a.ok && !a.warnings.length && a.error!.value > 0.1).toBe(false) })
})
