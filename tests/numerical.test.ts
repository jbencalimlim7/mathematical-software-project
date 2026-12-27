import { describe, expect, it } from 'vitest'
import { emptyScope, evaluate } from '../src/engine/evaluate'
import { solveNumerical } from '../src/engine/numerical'
import { curve } from '../src/engine/numerical/interpolate'
import { area, AREAS, legendre } from '../src/engine/numerical/quadrature'
import { findRoot, ROOTS } from '../src/engine/numerical/roots'
import { follow, STEPPERS } from '../src/engine/numerical/steppers'
import { exampleOf, type Fields, TOPICS } from '../src/engine/numerical/topics'
import type { NumAnswer, TopicId } from '../src/engine/numerical/types'
import { ownFit, readGuess, readModel } from '../src/engine/nlfit'
import { interpret } from '../src/nl/interpret'
import { numericalFields, numericalForm } from '../src/state/numerical'

const S = emptyScope(), go = (topic: TopicId, fields: Fields, scope = S): NumAnswer => solveNumerical({ topic, fields }, scope)
const stored = (a: NumAnswer) => Number(evaluate(a.store, S).approx?.text ?? evaluate(a.store, S).main.text), fact = (a: NumAnswer, n: string) => Number(a.facts.find(f => f.name === n)?.value)
const table = (a: NumAnswer) => a.tables[a.tables.length - 1]

describe('every example works, as text and in the form of the page', () => {
  it.each(TOPICS.flatMap(t => t.examples.map((_, i) => [t.id, i] as const)))('%s %i', (id, i) => {
    const t = TOPICS.find(q => q.id === id)!, a = go(id, exampleOf(t, i)), b = go(id, numericalFields(numericalForm(id, exampleOf(t, i)), id))
    expect(a.answer).toBeTruthy(); expect(a.plots.length + (a.film ? 1 : 0)).toBeGreaterThan(0)
    expect(b.store).toBe(a.store); expect(b.error?.value).toEqual(a.error?.value)
    for (const q of a.tables) for (const r of q.rows) expect(r.length).toBeLessThanOrEqual(q.head.length)
    // The answer must survive the way from the worker to the page
    expect(structuredClone(a)).toEqual(a)
    for (const g of a.graph) expect(() => evaluate(g, S)).not.toThrow()
  })
  it('keeps one default for every box', () => { for (const t of TOPICS) expect(new Set(t.boxes.map(b => b.k)).size).toBe(t.boxes.length) })
})

describe('roots', () => {
  const root = 2.0945514815423265
  it.each(ROOTS.map(m => m.id))('%s finds the root of x^3 - 2x - 5', id => {
    const a = go('roots', { method: id, f: 'x^3 - 2x - 5', g: '(2x + 5)^(1/3)', a: '2', b: '3' })
    expect(a.ok).toBe(true); expect(stored(a)).toBeCloseTo(root, 9); expect(a.error).toMatchObject({ kind: 'known' }); expect(a.error!.value).toBeLessThan(2e-10)
  })
  it('measures how fast the methods converge', () => {
    expect(fact(go('roots', { method: 'newton', f: 'x^3 - 2x - 5', a: '2', b: '3' }), 'Order of convergence')).toBeCloseTo(2, 1)
    expect(fact(go('roots', { method: 'secant', f: 'x e^x = 5', a: '1', b: '2' }), 'Order of convergence')).toBeCloseTo(1.618, 1)
    expect(fact(go('roots', { method: 'fixed', f: 'x = cos(x)', a: '0', b: '1', max: '200' }), 'Slope of g there')).toBeCloseTo(-0.6736, 3)
  })
  it('halves the interval in bisection', () => { const r = findRoot('bisection', { f: x => x * x - 2, df: x => 2 * x, g: null, a: 0, b: 2, start: 1, tol: 1e-6, max: 50 }); r.steps.slice(1).forEach((s, i) => expect(s.gap).toBeCloseTo(r.steps[i].gap / 2, 14)) })
  it('refuses the gap of 1/x, and says why', () => { const a = go('roots', { method: 'bisection', f: '1/x', a: '-1', b: '2' }); expect(a.ok).toBe(false); expect(a.say).toMatch(/gap/) })
  it('explains a missing sign change', () => { const a = go('roots', { method: 'bisection', f: 'x^2 - 1', a: '-3', b: '2.5' }); expect(a.ok).toBe(false); expect(a.warnings.join()).toMatch(/does change between/) })
  it('warns about a multiple root and about several roots', () => {
    expect(go('roots', { method: 'newton', f: '(x - 1)^2', a: '0', b: '3', start: '2' }).warnings.join()).toMatch(/multiple root/)
    expect(go('roots', { method: 'brent', f: 'sin(x)', a: '1', b: '16' }).warnings.join()).toMatch(/changes 5 times/)
  })
  it('stops at the limit of steps', () => { const a = go('roots', { method: 'bisection', f: 'x^2 - 2', a: '0', b: '2', max: '5' }); expect(a.ok).toBe(false); expect(a.say).toMatch(/in 5 steps/) })
  it('uses the angle setting and stored values', () => {
    const deg = { ...S, settings: { ...S.settings, angle: 'deg' as const } }, a = go('roots', { method: 'brent', f: 'sin(x) - 0.5', a: '0', b: '90' }, deg)
    expect(stored(a)).toBeCloseTo(30, 8); expect(a.notes.join()).toMatch(/degrees/)
    expect(stored(go('roots', { method: 'newton', f: 'x^2 - k', a: '1', b: '4' }, { ...S, vars: { k: '9', x: '7' } }))).toBeCloseTo(3, 10)
  })
  it('gives plain errors', () => {
    expect(() => go('roots', { f: '' })).toThrow(/Enter an equation/); expect(() => go('roots', { f: 'a x + b' })).toThrow(/letters? a, b/)
    expect(() => go('roots', { f: 'x - 1', a: '2', b: '2' })).toThrow(/must be different/); expect(() => go('roots', { method: 'fixed', f: 'x^2 - 2', g: '' })).toThrow(/enter g/i)
    expect(() => go('roots', { f: 'x', tol: '0' })).toThrow(/tolerance/); expect(() => go('roots', { f: 'x', max: '2.5' })).toThrow(/whole number/)
  })
})

describe('interpolation', () => {
  it('gives the exact polynomial through fractions', () => { const a = go('interpolate', { method: 'poly', source: 'points', x: '1, 2, 4, 5', y: '1, 3, 2, 4', at: '3' }); expect(a.store).toBe('5/2'); expect(evaluate(a.graph[0].replace('y = ', '').replace(/x/g, '(2)'), S).main.text).toBe('3') })
  it('solves the natural spline as by hand', () => { const c = curve('natural', [0, 1, 2, 3], [0, 1, 0, 1]); expect(c.at(0.5)).toBeCloseTo(0.75, 14); expect(c.at(2)).toBeCloseTo(0, 14) })
  it('gives a cubic back with the not-a-knot spline', () => { const f = (x: number) => x ** 3 - 2 * x + 1, X = [0, 0.7, 1.5, 2, 3.1, 4]; for (const n of [4, 5, 6]) { const c = curve('notaknot', X.slice(0, n), X.slice(0, n).map(f)); for (const t of [0.1, 0.9, 1.7, 1.99]) expect(c.at(t)).toBeCloseTo(f(t), 11) } })
  it('never overshoots with the shape-preserving cubic', () => { const c = curve('pchip', [0, 1, 2, 3, 4], [0, 0, 1, 1, 5]); for (let t = 0; t < 1; t += 0.05) expect(c.at(t)).toBe(0); for (let t = 2; t < 3; t += 0.05) expect(c.at(t)).toBeCloseTo(1, 14); let last = -1; for (let t = 0; t <= 4; t += 0.02) { expect(c.at(t)).toBeGreaterThanOrEqual(last - 1e-14); last = c.at(t) } })
  it('shows the Runge phenomenon, and that Chebyshev points cure it', () => {
    const q = { method: 'poly', source: 'function', f: '1/(1 + 25x^2)', a: '-1', b: '1', n: '21', at: '0.95' }, a = go('interpolate', { ...q, spread: 'even' }), b = go('interpolate', { ...q, spread: 'chebyshev' })
    expect(fact(a, 'Largest error in the interval')).toBeGreaterThan(50); expect(a.warnings.join()).toMatch(/Runge/); expect(fact(b, 'Largest error in the interval')).toBeLessThan(0.02)
  })
  it('sorts the points, reads lists, and refuses bad ones', () => {
    expect(go('interpolate', { method: 'linear', source: 'points', x: '3 1 2', y: '9 1 4', at: '2.5' }).store).toMatch(/6\.5/)
    expect(go('interpolate', { method: 'linear', source: 'points', x: 'L', y: '1, 4, 9', at: '2.5' }, { ...S, vars: { L: '{1, 2, 3}' } }).store).toMatch(/6\.5/)
    expect(() => go('interpolate', { source: 'points', x: '1, 1', y: '2, 3', at: '1' })).toThrow(/twice/); expect(() => go('interpolate', { source: 'points', x: '1, 2', y: '2', at: '1' })).toThrow(/same length/)
    expect(go('interpolate', { source: 'points', x: '1, 2', y: '2, 3', at: '9' }).warnings.join()).toMatch(/extrapolation/)
  })
})

describe('derivatives', () => {
  it.each([['forward', 1], ['backward', 1], ['central', 2], ['five', 4]] as const)('%s has the order %i', (method, p) => { for (const order of ['1', '2']) expect(fact(go('derivative', { method, f: 'e^x sin(x)', at: '1', h: '0.05', order }), 'Power of h in the error')).toBeCloseTo(p, 0) })
  it('extrapolates to full accuracy', () => { const a = go('derivative', { method: 'richardson', f: 'sin(x)', at: '1', h: '0.5' }); expect(stored(a)).toBeCloseTo(Math.cos(1), 11) })
  it('shows that a tiny step loses digits', () => { const a = go('derivative', { method: 'forward', f: 'sin(x)', at: '1', h: '10^(-13)' }); expect(a.error!.value).toBeGreaterThan(1e-5); expect(a.warnings.join()).toMatch(/rounding/) })
  it('does not claim a derivative at a corner', () => { const a = go('derivative', { method: 'central', f: 'abs(x)', at: '0', h: '0.1' }); expect(a.error!.kind).toBe('estimated'); expect(a.warnings.join()).toMatch(/corner/) })
  it('refuses a place without a value', () => { expect(() => go('derivative', { method: 'forward', f: 'ln(x)', at: '-1', h: '0.1' })).toThrow(/no value/) })
})

describe('integrals', () => {
  it('has the textbook values', () => {
    // Four strips of 1/x from 1 to 2
    const f = (x: number) => 1 / x
    expect(area('trapezoid', f, 1, 2, 4, 0).value).toBeCloseTo(1171 / 1680, 14); expect(area('midpoint', f, 1, 2, 4, 0).value).toBeCloseTo(4448 / 6435, 14); expect(area('simpson', f, 1, 2, 4, 0).value).toBeCloseTo(1747 / 2520, 14)
    const [x, w] = legendre(3); expect(x[2]).toBeCloseTo(Math.sqrt(0.6), 15); expect(w).toEqual([expect.closeTo(5 / 9, 14), expect.closeTo(8 / 9, 14), expect.closeTo(5 / 9, 14)])
  })
  it('integrates polynomials up to the degree 2n - 1 exactly', () => { for (let n = 1; n <= 20; n++) expect(area('gauss', x => x ** (2 * n - 2), -1, 1, n, 0).value).toBeCloseTo(2 / (2 * n - 1), 13) })
  it.each([['trapezoid', 2], ['midpoint', 2], ['simpson', 4]] as const)('%s has the order %i', (method, p) => { expect(fact(go('integral', { method, f: 'e^(-x^2)', a: '0', b: '1', n: '8' }), 'Order of convergence')).toBeCloseTo(p, 1) })
  it.each(AREAS.filter(m => !m.closed && m.id !== 'monte').map(m => m.id))('%s works on infinite intervals', id => { expect(stored(go('integral', { method: id, f: 'e^(-x^2)', a: '-inf', b: 'inf', n: '100' }))).toBeCloseTo(Math.sqrt(Math.PI), 5) })
  it('turns the sign with the limits', () => { expect(stored(go('integral', { method: 'gauss', f: 'x^2', a: '3', b: '0', n: '4' }))).toBeCloseTo(-9, 12) })
  it('uses the limit at a hole, and refuses a pole', () => {
    const a = go('integral', { method: 'simpson', f: 'sin(x)/x', a: '0', b: '1', n: '10' }); expect(stored(a)).toBeCloseTo(0.946083070367, 6); expect(a.notes.join()).toMatch(/approaches/)
    expect(() => go('integral', { method: 'simpson', f: '1/sqrt(x)', a: '0', b: '1', n: '10' })).toThrow(/both ends/); expect(() => go('integral', { method: 'gauss', f: '1/x', a: '0', b: '1', n: '10' })).toThrow(/converge/)
  })
  it('keeps chance errors near the standard error', () => { const a = go('integral', { method: 'monte', f: 'sqrt(1 - x^2)', a: '0', b: '1', n: '10000' }); expect(a.error!.value).toBeLessThan(4 * fact(a, 'Standard error')) })
  it('makes the strips fit the method', () => { expect(go('integral', { method: 'simpson', f: 'x^2', a: '0', b: '1', n: '5' }).notes.join()).toMatch(/even/); expect(go('integral', { method: 'romberg', f: 'x^2', a: '0', b: '1', n: '5' }).say).toMatch(/8 strips/) })
})

describe('lowest and highest points', () => {
  it.each(['cg', 'newtonmin', 'bfgs', 'simplex'])('%s solves the Rosenbrock valley', method => { const a = go('optimum', { method, f: '(1 - x)^2 + 100(y - x^2)^2', start: '-1, 1' }); expect(a.ok).toBe(true); expect(a.error!.value).toBeLessThan(1e-4); expect(a.field?.path?.length).toBeGreaterThan(2) })
  it.each(['golden', 'brentmin'])('%s finds the minimum of x^4 - 3x^3 + 2', method => { expect(stored(go('optimum', { method, f: 'x^4 - 3x^3 + 2', a: '0', b: '3' }))).toBeCloseTo(2.25, 6) })
  it('finds a maximum', () => { const a = go('optimum', { method: 'bfgs', goal: 'max', f: '5 - (x - 1)^2 - 2(y + 2)^2', start: '0, 0' }); expect(fact(a, 'Value of the function')).toBeCloseTo(5, 10) })
  it('does not call a saddle a minimum', () => { const a = go('optimum', { method: 'newtonmin', f: 'x^2 - y^2', start: '1, 1' }); expect(a.ok).toBe(false); expect(a.warnings.join()).toMatch(/saddle/); expect(a.store).toBe('') })
  it('explodes with a step that is too long', () => { expect(go('optimum', { method: 'descent', f: 'x^2 + 10y^2', start: '1, 1', rate: '0.2' }).say).toMatch(/smaller/); expect(go('optimum', { method: 'descent', f: 'x^2 + 10y^2', start: '1, 1', rate: '0.05' }).ok).toBe(true) })
  it('sees that there is no lowest point', () => { expect(go('optimum', { method: 'bfgs', f: 'x + y', start: '1, 1' }).ok).toBe(false) })
  it('works without a formula for the slope', () => { expect(stored(go('optimum', { method: 'simplex', f: 'abs(x - 3)', start: '0' }))).toBeCloseTo(3, 6) })
  it('asks for a number for each letter', () => { expect(() => go('optimum', { method: 'bfgs', f: 'x^2 + y^2', start: '1' })).toThrow(/2 numbers/) })
})

describe('ordinary differential equations', () => {
  const q = { f: "y' = x + y", start: 'y(0) = 1', b: '2', n: '20', exact: '2e^x - x - 1' }
  it.each(STEPPERS.filter(m => m.id !== 'rk45').map(m => [m.id, m.order] as const))('%s has the order %i', (method, p) => { const a = go('ode', method === 'abm4' ? { method, f: "y' = y sin(x)", start: 'y(0) = 1', b: '4', n: '40', exact: 'e^(1 - cos(x))' } : { ...q, method }); expect(a.error!.kind).toBe('known'); expect(Math.abs(fact(a, 'Order of convergence') - p)).toBeLessThan(0.35) })
  it('makes the steps of Euler as by hand', () => { const p = follow('euler', (x, [y]) => [x + y], 0, [1], 0.3, 3); expect(p.u.map(u => u[0])).toEqual([1, expect.closeTo(1.1, 14), expect.closeTo(1.22, 14), expect.closeTo(1.362, 14)]) })
  it('meets the tolerance with its own steps', () => { for (const tol of [1e-4, 1e-7, 1e-10]) { const a = go('ode', { ...q, method: 'rk45', tol: String(tol) }); expect(a.error!.value).toBeLessThan(100 * tol) } })
  it('warns about a stiff equation, and solves it with an implicit method', () => {
    const s = { f: "y' = -50(y - cos(x))", start: 'y(0) = 0', b: '1', n: '20' }, a = go('ode', { ...s, method: 'euler' }), b = go('ode', { ...s, method: 'beuler' })
    expect(a.warnings.join()).toMatch(/at least 25 steps/); expect(b.warnings).toEqual([]); expect(b.error!.value).toBeLessThan(1e-3)
  })
  it('follows higher orders, systems and backwards', () => {
    expect(stored(go('ode', { method: 'rk4', f: "y'' + y = 0", start: "y(0) = 0, y'(0) = 1", b: 'pi/2', n: '50' }))).toBeCloseTo(1, 7)
    expect(go('ode', { method: 'rk4', f: "x' = y\ny' = -x", start: 'x(0) = 1, y(0) = 0', b: '2pi', n: '200' }).error!.value).toBeLessThan(1e-6)
    expect(stored(go('ode', { method: 'rk4', f: "y' = y", start: 'y(1) = 1', b: '0', n: '40' }))).toBeCloseTo(Math.exp(-1), 7)
  })
  it('stops where the solution blows up', () => { const a = go('ode', { method: 'rk45', f: "y' = y^2", start: 'y(0) = 1', b: '2' }); expect(a.ok).toBe(false); expect(a.say).toMatch(/near 1\b/) })
  it('gives plain errors', () => {
    expect(() => go('ode', { f: "y' = y", start: '' })).toThrow(/starting value/); expect(() => go('ode', { f: "(y')^2 = y", start: 'y(0) = 1' })).toThrow(/directly/)
    expect(() => go('ode', { ...q, exact: 'e^x + 3' })).toThrow(/exact solution gives/)
  })
})

describe('partial differential equations', () => {
  it.each([['cn', 20], ['btcs', 200], ['ftcs', 100]] as const)('%s solves the heat equation', (method, nt) => { const a = go('pde', { kind: 'heat', method, k: '1', u0: 'sin(pi x)', T: '0.1', nx: '20', nt: String(nt), exact: 'e^(-pi^2 t) sin(pi x)' }); expect(a.error!.value).toBeLessThan(2e-3); expect(fact(a, 'Order of convergence')).toBeCloseTo(2, 0) })
  it('says when the explicit method explodes', () => { const a = go('pde', { kind: 'heat', method: 'ftcs', u0: 'x(1 - x)', T: '0.1', nx: '20', nt: '60' }); expect(a.ok).toBe(false); expect(a.warnings.join()).toMatch(/at least 80 time steps/); expect(a.store).toBe('') })
  it('adds a source and moving ends', () => { const a = go('pde', { kind: 'heat', method: 'cn', k: '1', u0: 'x^2', s: '0', left: '2t', right: '1 + 2t', T: '1', nx: '10', nt: '20', exact: 'x^2 + 2t' }); expect(a.error!.value).toBeLessThan(1e-10); expect(go('pde', { kind: 'heat', method: 'cn', u0: '0', s: '1', left: 't', right: 't', T: '1', nx: '8', nt: '10', exact: 't' }).error!.value).toBeLessThan(1e-12) })
  it.each(['leapfrog', 'newmark'])('%s solves the wave equation', method => { const a = go('pde', { kind: 'wave', method, k2: '2', u0: 'sin(pi x)', v0: '0', T: '1', nx: '50', nt: '200', exact: 'cos(2 pi t) sin(pi x)' }); expect(a.error!.value).toBeLessThan(0.02) })
  it('is exact for the wave at the CFL limit', () => { expect(go('pde', { kind: 'wave', method: 'leapfrog', k2: '1', u0: 'sin(pi x)', v0: '0', T: '0.7', nx: '20', nt: '14', exact: 'cos(pi t) sin(pi x)' }).error!.value).toBeLessThan(1e-12) })
  it.each(['jacobi', 'gs', 'sor'])('%s solves the Laplace and Poisson equations', method => {
    const a = go('pde', { kind: 'poisson', method, s2: '0', top: 'sin(pi x)', nx: '16', ny: '16', exact: 'sin(pi x) sinh(pi y)/sinh(pi)' }); expect(a.error!.value).toBeLessThan(2e-3); expect(fact(a, 'Order of convergence')).toBeCloseTo(2, 1)
    expect(go('pde', { kind: 'poisson', method, s2: '4', left: 'y^2', right: '1 + y^2', low: 'x^2', top: 'x^2 + 1', nx: '8', ny: '10', exact: 'x^2 + y^2' }).error!.value).toBeLessThan(1e-6)
  })
  it.each(['fd', 'fem'])('%s solves a boundary value problem', method => {
    const a = go('pde', { kind: 'bvp', method, f: "y'' + y = x", a: '0', b: '1', left: '0', right: '0', nx: '20', exact: 'x - sin(x)/sin(1)' }); expect(a.error!.value).toBeLessThan(1e-4); expect(fact(a, 'Order of convergence')).toBeCloseTo(2, 1)
    expect(go('pde', { kind: 'bvp', method, f: "x^2 y'' + x y' - y = 0", a: '1', b: '2', left: '1', right: '2', nx: '10', exact: 'x' }).error!.value).toBeLessThan(1e-10)
  })
  it('gives plain errors', () => { expect(() => go('pde', { kind: 'bvp', f: "y'' + y^2 = 0" })).toThrow(/linear/); expect(() => go('pde', { kind: 'bvp', f: "y' = x" })).toThrow(/second derivative/); expect(() => go('pde', { kind: 'heat', T: '-1' })).toThrow(/above 0/) })
})

/** Data and certified values of the Statistical Reference Datasets from NIST. */
describe('fitting a formula of your own', () => {
  const n = (t: string) => t.split(' ').map(Number), fit = (f: string, x: string, y: string, guess = '') => { const m = readModel(f); return ownFit(m, n(x), n(y), readGuess(guess, m.params, S)) }
  it.each([
    ['b (1 - e^(-c x))', '77.6 114.9 141.1 190.8 239.9 289.0 332.8 378.4 434.8 477.3 536.8 593.1 689.1 760.0', '10.07 14.73 17.94 23.93 29.61 35.18 40.02 44.82 50.76 55.05 61.01 66.40 75.47 81.78', [238.94212918, 5.5015643181e-4], [2.7070075241, 7.2668688436e-6], 0.12455138894],
    ['a (1 - e^(-b x))', '1 2 3 5 7 10', '109 149 149 191 213 224', [213.80940889, 0.54723748542], [12.354515176, 0.10455993237], 1168.0088766],
    ['a x^b', '1.309 1.471 1.490 1.565 1.611 1.680', '2.138 3.421 3.597 4.340 4.882 5.660', [0.76886226176, 3.8604055871], [0.018281973860, 0.051726610913], 4.3173084083e-3],
  ])('NIST: %s', (f, x, y, b, se, sse) => { const r = fit(f, x, y); r.coef.forEach((c, i) => { expect(c.value / b[i]).toBeCloseTo(1, 6); expect(c.se / se[i]).toBeCloseTo(1, 5) }); expect(r.sse / sse).toBeCloseTo(1, 7); expect(r.history[r.history.length - 1]).toBeLessThanOrEqual(r.history[0]) })
  it('starts where it is told to', () => { const r = fit('a (1 - e^(-b x))', '1 2 3 5 7 10', '109 149 149 191 213 224', 'a = 100, b = 0.75'); expect(r.given).toBe(true); expect(r.start).toEqual([100, 0.75]); expect(r.coef[0].value).toBeCloseTo(213.80940889, 4) })
  it('gives a formula that can be used again', () => { const r = fit('a x + b', '1 2 3 4', '3 5 7 9'); expect(evaluate(r.text.replace('x', '(10)'), S).approx?.text ?? evaluate(r.text.replace('x', '(10)'), S).main.text).toBe('21') })
  it('gives plain errors', () => {
    expect(() => fit('a e^(b x + c)', '1 2 3 4', '3 5 7 9')).toThrow(/apart/); expect(() => fit('a x + b', '1', '2')).toThrow(/at least 2/); expect(() => readModel('a + b')).toThrow(/letter x/); expect(() => readModel('x^2')).toThrow(/no letter/)
    expect(() => readGuess('q = 1', ['a', 'b'], S)).toThrow(/no letter q/)
  })
})

describe('asking in words', () => {
  const ctx = { scope: S, matrices: ['A'] }
  it.each([
    ["newton's method for x^3 - 2x - 5 starting at 2", 'roots', { method: 'newton', start: '2' }, 2.0945514815],
    ['find the root of cos(x) - x by bisection from 0 to 1', 'roots', { method: 'bisection', a: '0', b: '1' }, 0.7390851332],
    ["simpson's rule for e^(-x^2) from 0 to 1 with n = 10", 'integral', { method: 'simpson', n: '10' }, 0.74682495],
    ['integrate sin(x) from 0 to pi with the trapezoid rule using 4 strips', 'integral', { method: 'trapezoid', n: '4' }, 1.8961188979],
    ["Euler's method for y' = x + y, y(0) = 1 to x = 2 with 10 steps", 'ode', { method: 'euler', b: '2', n: '10' }, 9.3834728448],
    ["runge-kutta for y' = y, y(0) = 1 with step 0.1 until 1", 'ode', { method: 'rk4', n: '10' }, 2.71827974],
    ['interpolate (1, 2), (2, 3), (4, 1) at 3', 'interpolate', { method: 'poly', at: '3' }, 8 / 3],
    ['golden section search for x^2 - 2x from 0 to 3', 'optimum', { method: 'golden', goal: 'min' }, 1],
    ['central difference for sin(x) at 1 with h = 0.1', 'derivative', { method: 'central', h: '0.1' }, 0.5394022522],
  ] as const)('%s', (t, topic, fields, value) => { const i = interpret(t, ctx); expect(i).toMatchObject({ op: 'numerical', topic, run: true, fields }); if (i.op === 'numerical') expect(stored(go(i.topic, i.fields))).toBeCloseTo(value, 6) })
  it('opens a topic without a question', () => { expect(interpret('open numerical methods', ctx)).toMatchObject({ op: 'open', workspace: 'numerical' }); expect(interpret('gradient descent', ctx)).toMatchObject({ op: 'numerical', run: false }); expect(interpret('solve the heat equation', ctx)).toMatchObject({ topic: 'pde', run: false }) })
  it('reads gradient descent on two letters', () => { const i = interpret('gradient descent on x^2 + y^2 starting at 3, 4', ctx); expect(i).toMatchObject({ topic: 'optimum', fields: { start: '3, 4' } }); if (i.op === 'numerical') expect(go(i.topic, i.fields).error!.value).toBeLessThan(1e-7) })
  it('leaves other questions alone', () => { expect(interpret("solve y' = x y", ctx)).toMatchObject({ op: 'solver' }); expect(interpret('plot sin x from -pi to pi', ctx).op).toBe('graph'); expect(interpret('integrate x^2 from 0 to 3', ctx).op).toBe('evaluate') })
})
