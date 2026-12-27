import { describe, expect, it } from 'vitest'
import { emptyScope } from '../src/engine/evaluate'
import { linearFit, polyFit } from '../src/engine/fit'
import { checks, contest, curveAt, fitShape, powers, scores, SHAPES, type ShapeId, shapiro, shrink } from '../src/engine/fitmore'
import { ownFit, readBox, readModel, withPredict } from '../src/engine/nlfit'
import { random } from '../src/engine/numerical/types'
import { interpret } from '../src/nl/interpret'

const near = (a: number, b: number, tol = 1e-6) => expect(Math.abs(a - b), `${a} is not ${b}`).toBeLessThanOrEqual(tol * Math.max(1, Math.abs(b)))
const bell = (n: number, seed: number) => { const r = random(seed); return Array.from({ length: n }, () => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r())) }
const span = (n: number, a: number, b: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1))
const FLOW = [80, 80, 75, 62, 62, 62, 62, 62, 58, 58, 58, 58, 58, 58, 50, 50, 50, 50, 50, 56, 70], WATER = [27, 27, 25, 24, 22, 23, 24, 24, 23, 18, 18, 17, 18, 19, 18, 18, 19, 19, 20, 20, 20], ACID = [89, 88, 90, 87, 87, 87, 93, 93, 87, 80, 89, 88, 82, 93, 89, 86, 72, 79, 80, 82, 91], LOSS = [42, 37, 37, 28, 18, 18, 19, 20, 15, 14, 14, 13, 11, 12, 8, 7, 8, 8, 9, 15, 15]

describe('weights and robust fits', () => {
  it('a weight of 3 is the same as three equal rows', () => {
    const x = [1, 2, 3, 4, 5], y = [2, 4.5, 5, 9, 9.5], w = [1, 3, 1, 2, 1], X = x.flatMap((v, i) => Array<number>(w[i]).fill(v)), Y = y.flatMap((v, i) => Array<number>(w[i]).fill(v)), a = linearFit([x], y, ['x'], 0.95, { w }), b = linearFit([X], Y, ['x'])
    a.coef.forEach((c, i) => near(c.value, b.coef[i].value, 1e-12)); near(a.r2, b.r2, 1e-12)
    const own = ownFit(readModel('a + b*x'), x, y, new Map(), 0.95, { w }); own.coef.forEach((c, i) => { near(c.value, a.coef[i].value, 1e-9); near(c.se, a.coef[i].se, 1e-8) }); near(own.r2, a.r2, 1e-9)
    near(polyFit(x, y, 2, 0.95, { w: w.map(v => v * 7) }).coef[2].value, polyFit(X, Y, 2).coef[2].value, 1e-10)
    expect(() => linearFit([x], y, ['x'], 0.95, { w: [1, 0, 1, 1, 1] })).toThrow('above zero')
  })
  it('stack loss data, Huber, as rlm in R', () => {
    const f = linearFit([FLOW, WATER, ACID], LOSS, ['flow', 'water', 'acid'], 0.95, { soft: 'huber' })
    ;[-41.0265, 0.8294, 0.9261, -0.1278].forEach((v, i) => near(f.coef[i].value, v, 2e-3)); [9.8073, 0.1112, 0.3034, 0.1289].forEach((v, i) => near(f.coef[i].se, v, 5e-3))
    expect(f.weights!.indexOf(Math.min(...f.weights!))).toBe(20)
  })
  it('one wild row does not pull a robust curve', () => {
    const x = span(20, 0, 5), y = x.map((v, i) => 3 * Math.exp(-0.7 * v) + (i === 2 ? 6 : 0) + 0.01 * bell(20, 3)[i]), plain = fitShape('exp', x, y), soft = fitShape('exp', x, y, 0.95, { soft: 'bisquare' })
    expect(Math.abs(plain.coef[0].value - 3)).toBeGreaterThan(0.05); near(soft.coef[0].value, 3, 0.01); near(soft.coef[1].value, -0.7, 0.01); expect(soft.weights![2]).toBe(0); expect(soft.coef[0].se).toBeLessThan(0.02)
    const line = linearFit([x], x.map((v, i) => 2 * v + 1 + (i === 3 ? 40 : 0.1 * bell(20, 5)[i])), ['x'], 0.95, { soft: 'bisquare' }); near(line.coef[1].value, 2, 0.05); expect(line.weights![3]).toBe(0)
  })
})
describe('errors in x too', () => {
  it('a line agrees with the Deming formula', () => {
    const x = span(12, 0, 11).map((v, i) => v + 0.4 * bell(12, 8)[i]), y = span(12, 0, 11).map((v, i) => 1.5 * v + 2 + 0.4 * bell(12, 9)[i])
    for (const across of [1, 0.5, 3]) {
      const mx = x.reduce((a, b) => a + b) / 12, my = y.reduce((a, b) => a + b) / 12, sxx = x.reduce((s, v) => s + (v - mx) ** 2, 0), syy = y.reduce((s, v) => s + (v - my) ** 2, 0), sxy = x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0), d = 1 / across ** 2, b = (syy - d * sxx + Math.sqrt((syy - d * sxx) ** 2 + 4 * d * sxy ** 2)) / (2 * sxy)
      const f = ownFit(readModel('a + b*x'), x, y, new Map(), 0.95, { across }); near(f.coef[1].value, b, 1e-7); near(f.coef[0].value, my - b * mx, 1e-6)
    }
  })
  it('works for a curve', () => { const x = span(15, 0, 4), f = ownFit(readModel('a*e^(b*x)'), x, x.map(v => 2 * Math.exp(0.5 * v)), new Map(), 0.95, { across: 1 }); near(f.coef[0].value, 2, 1e-7); near(f.coef[1].value, 0.5, 1e-7) })
})
describe('limits on letters', () => {
  const m = readModel('a*e^(b*x) + c'), x = span(15, 0, 6), y = x.map(v => 4 * Math.exp(-0.5 * v) - 1)
  it('reads them', () => { expect(readBox('a > 0, -1 <= b <= 0, c = 2', m.params, emptyScope())).toEqual([[0, Infinity], [-1, 0], [2, 2]]); expect(readBox('', m.params, emptyScope())).toBeUndefined(); expect(readBox('5 >= a', m.params, emptyScope())![0]).toEqual([-Infinity, 5]); expect(() => readBox('q > 1', m.params, emptyScope())).toThrow('a > 0'); expect(() => readBox('a > 1, a < 0', m.params, emptyScope())).toThrow('No value') })
  it('keeps them, and stops at a limit', () => {
    const free = ownFit(m, x, y, new Map()), held = ownFit(m, x, y, new Map(), 0.95, { box: readBox('c >= 0, b <= 0', m.params, emptyScope()) }), fixed = ownFit(m, x, y, new Map(), 0.95, { box: readBox('c = -1', m.params, emptyScope()) })
    near(free.coef[2].value, -1, 1e-6); expect(held.coef[2].value).toBe(0); expect(held.stuck).toEqual([false, false, true]); expect(held.sse).toBeGreaterThan(free.sse); near(fixed.coef[0].value, 4, 1e-7)
    const two = ownFit(readModel('a*e^(b*x)'), x, y, new Map()); near(held.coef[0].value, two.coef[0].value, 1e-6); near(held.coef[1].value, two.coef[1].value, 1e-6)
  })
})
describe('shapes', () => {
  const x = span(30, 0.5, 10), cases: [ShapeId, number[]][] = [['gauss', [5, 4, 1.2]], ['gauss', [-3, 9, 2]], ['rational', [1, 3, 0.4]], ['bend', [1, 2, 4.2, -3]], ['sigmoid', [2, 1.8, 6, 7]], ['exp', [2, -0.4]], ['power', [3, 0.6]], ['log', [1, 2]], ['inverse', [1, 5]], ['logistic', [10, 1.1, 5]], ['abexp', [2, 1.3]], ['sine', [2, 1.7, 0.4, 5]]]
  it.each(cases)('%s with %j comes back', (id, p) => { const f = curveAt(SHAPES[id].f, p), d = fitShape(id, x, x.map(f)); d.coef.forEach((c, i) => near(Math.abs(c.value), Math.abs(p[i]), 1e-5)); expect(() => structuredClone(d)).not.toThrow(); near(withPredict(readModel(SHAPES[id].f), d).predict([3.3]).y, f(3.3), 1e-6) })
  it('refuses a jump and a missing bend', () => { expect(() => fitShape('rational', [-3, -2, -1, 1, 2, 3, 4], [-3, -2, -1, 1, 2, 3, 4].map(v => (1 + 2 * v) / (1 + 2.1 * v)))).toThrow(/jump|tell/); expect(() => fitShape('log', [0, 1, 2, 3], [1, 2, 3, 4])).toThrow('positive') })
})
describe('checks of the residuals', () => {
  it('Shapiro-Wilk, as in R', () => { const a = shapiro([148, 154, 158, 160, 161, 162, 166, 170, 182, 195, 236])!; near(a.w, 0.7888, 2e-3); near(a.p, 0.0067, 5e-2); const even = shapiro(span(50, 0, 1))!; near(even.w, 0.9556, 2e-3); expect(shapiro([1, 1, 1, 1])).toBeNull(); for (const n of [4, 5, 6, 12, 200]) expect(shapiro(bell(n, n))!.p).toBeGreaterThan(0.001) })
  it('is seldom alarmed by honest errors, and sees a pattern', () => {
    const x = span(40, 0, 10), bad = [0, 0, 0]
    for (let s = 1; s <= 200; s++) { const e = bell(40, s * 7), f = linearFit([x], x.map((v, i) => v + e[i]), ['x']); checks(f.residuals, x, f.fitted, 2, null).list.forEach((c, i) => { if (c.p < 0.05) bad[i]++ }) }
    for (const b of bad) { expect(b).toBeLessThan(24); expect(b).toBeGreaterThan(1) }
    const y = x.map((v, i) => v * v + 0.1 * bell(40, 2)[i]), f = linearFit([x], y, ['x']), c = checks(f.residuals, x, f.fitted, 2, { x, y }); expect(c.list.find(q => /runs/.test(q.name))!.p).toBeLessThan(1e-4); expect(c.dw).toBeLessThan(0.5)
    const X = [...x, ...x], Y = X.map((v, i) => v * v + bell(80, 4)[i]), g = linearFit([X], Y, ['x']); expect(checks(g.residuals, X, g.fitted, 2, { x: X, y: Y }).list.find(q => /lack/.test(q.name))!.p).toBeLessThan(1e-6)
  })
  it('AIC and BIC by hand', () => { const s = scores([1, -1, 1, -1, 1, -1], 2); near(s.aicc, 6 + 24 / 2, 1e-12); near(s.bic, 3 * Math.log(6), 1e-12); near(s.rmse, 1); near(s.mae, 1) })
})
describe('shrinkage', () => {
  const r = bell(240, 12), A = r.slice(0, 60), B = r.slice(60, 120), C = A.map((v, i) => v + 0.05 * r[120 + i]), y = A.map((v, i) => 5 + 3 * v - 2 * B[i] + 0.5 * r[180 + i]), names = ['a', 'b', 'c']
  it('without strength it is least squares', () => { const l = linearFit([A, B, C], y, names); for (const k of ['ridge', 'lasso', 'net'] as const) shrink([A, B, C], y, names, names, k, 0).coef.forEach((c, i) => near(c.value, l.coef[i].value, 1e-5)) })
  it('the lasso meets its conditions and drops inputs', () => {
    const l = shrink([A, B, C], y, names, names, 'lasso', 0.4), n = 60
    ;[A, B, C].forEach((v, j) => { const m = v.reduce((a, b) => a + b) / n, s = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / n), g = v.reduce((a, q, i) => a + ((q - m) / s) * l.residuals[i], 0) / n; if (l.coef[j + 1].value) near(g, 0.4 * Math.sign(l.coef[j + 1].value), 1e-7); else expect(Math.abs(g)).toBeLessThanOrEqual(0.4 + 1e-9) })
    expect(shrink([A, B, C], y, names, names, 'lasso', 1e6).coef.slice(1).every(c => c.value === 0)).toBe(true); expect(shrink([A, B, C], y, names, names, 'lasso', null).auto).toBe(true)
  })
  it('ridge shares the work between near copies', () => { const l = shrink([A, B, C], y, names, names, 'ridge', 0.1); near(l.coef[1].value, l.coef[3].value, 0.1); near(l.predict([1, 1, 1]), l.coef.reduce((s, c) => s + c.value, 0), 1e-12) })
  it('powers of x', () => { const x = span(30, -2, 2), p = powers(x, 5), l = shrink(p.cols, x.map((v, i) => 1 + v * v + 0.05 * r[i]), p.names, p.names, 'lasso', null, 0.5, p.row); near(l.predict([1.5]), 3.25, 0.05); near(l.coef[2].value, 1, 0.1) })
})
describe('comparison', () => {
  it('does not follow R² alone', () => { const x = span(25, 0, 10), y = x.map((v, i) => 2 + 0.8 * v + bell(25, 21)[i]), c = contest(x, y); expect(c.pick).toBe('line'); expect(Math.max(...c.rows.map(r => r.r2))).toBeGreaterThan(c.rows.find(r => r.id === 'line')!.r2); expect(c.warn.join()).toContain('R²'); expect(() => structuredClone(c)).not.toThrow(); for (const q of c.rows) expect(curveAt(q.f, q.p)(5)).toBeTypeOf('number') })
  it.each<[string, (v: number) => number]>([['exp', v => 2 * Math.exp(0.3 * v)], ['gauss', v => 30 * Math.exp(-((v - 5) ** 2) / 4)], ['poly2', v => 20 + 3 * v - 1.5 * v * v], ['bend', v => (v < 6 ? 3 * v : 18 - 2 * (v - 6))]])('finds %s in noise', (id, f) => { const x = span(40, 0, 10), c = contest(x, x.map((v, i) => f(v) + 0.3 * bell(40, 33)[i])); expect(c.pick).toBe(id) })
  it('takes the simplest exact shape, and explains what it left out', () => { const x = [1, 2, 3, 4, 5, 6, 7, 8], c = contest(x.map(v => v - 4), x.map(v => 2 * v)); expect(c.pick).toBe('line'); expect(c.left.some(l => l.label === 'Logarithmic')).toBe(true); expect(() => contest([1, 2, 3], [1, 2, 3])).toThrow('five') })
})
describe('words for fits', () => {
  const ctx = { scope: emptyScope(), matrices: [], columns: ['hours', 'score', 'sleep'] }
  it.each<[string, Record<string, string>]>([
    ['Fit a polynomial of degree 3.', { model: 'poly', degree: '3' }], ['fit a polynomial of degree 4 to score from hours', { model: 'poly', degree: '4', y: 'score', xs: 'hours' }], ['Find the best exponential model.', { model: 'exp' }], ['Compare linear and nonlinear regression.', { compare: '1' }], ['which model fits best', { compare: '1' }],
    ['Estimate the parameters of this Gaussian curve.', { model: 'gauss' }], ['Plot the residuals.', { tab: 'fit' }], ['robust regression of score on hours', { way: 'huber', y: 'score', xs: 'hours' }], ['lasso regression of score on hours and sleep', { way: 'lasso', xs: 'hours\nsleep' }], ['ridge regression', { way: 'ridge' }], ['piecewise fit', { model: 'bend' }], ['fit y = a*x^2 + b to the data', { model: 'own', own: 'a*x^2 + b' }], ['curve fitting', { tab: 'fit' }], ['regression of score on hours', { model: 'line', y: 'score', xs: 'hours' }],
  ])('%s', (t, set) => expect(interpret(t, ctx)).toMatchObject({ op: 'stats', set }))
})
