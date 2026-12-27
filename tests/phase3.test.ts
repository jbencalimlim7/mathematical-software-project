import { describe, expect, it } from 'vitest'
import { type CasQuery, solveCas } from '../src/engine/cas'
import { emptyScope, evaluate, readInput } from '../src/engine/evaluate'
import { compileReal } from '../src/engine/compile'
import { simplify } from '../src/engine/simplify'
import { infiniteSum } from '../src/engine/infsum'
import { followTo } from '../src/engine/odesys'
import { interpret } from '../src/nl/interpret'
import { casOf, fieldsIn, formOf, SOLVERS } from '../src/state/cas'

const s = { ...emptyScope(), settings: { ...emptyScope().settings, angle: 'rad' as const } }, run = (q: CasQuery, sc = s) => solveCas(q, sc), text = (q: CasQuery) => run(q).result.main.text
const part = (q: CasQuery, label: string) => run(q).parts.find(p => p.label === label)?.text, value = (e: string) => evaluate(e, s).main.text

describe('polynomials with several letters', () => {
  it.each([
    ['x^2+2x y+y^2', '(x + y)^2'], ['x^3-y^3', '(x - y)*(x*y + x^2 + y^2)'], ['a c+a d+b c+b d', '(a + b)*(c + d)'], ['x^3+y^3+z^3-3x y z', '(x + y + z)*(-x*y - x*z - y*z + x^2 + y^2 + z^2)'],
    ['expand((x+2y-3)^2(x y+1)(3x-z))', '(3*x - z)*(x*y + 1)*(x + 2*y - 3)^2'], ['a^2 b-a b^2+b^2 c-b c^2+c^2 a-c a^2', '(a - b)*(a - c)*(b - c)'], ['x^2/4-y^2/9', '(3*x - 2*y)*(3*x + 2*y)/36'], ['x^2+y^2', 'x^2 + y^2'], ['x^2 y^2-1', '(x*y - 1)*(x*y + 1)'], ['-x^2 y+y^3', '-y*(x - y)*(x + y)'],
  ])('factor %s', (e, r) => expect(value(`factor(${e})`)).toBe(r))
  it.each([['x^2-y^2', 'x^2+2x y+y^2', 'x + y'], ['(x+y)(x-z)^2', '(x-z)(x+1)', 'x - z'], ['x^2 y', 'x y^3', 'x*y'], ['6x^2', '4x', '2*x'], ['x+1', 'y', '1']])('gcd of %s and %s', (a, b, g) => expect(value(`gcd(${a}, ${b})`)).toBe(g))
  it('lcm, and whole numbers as before', () => { expect(value('lcm(x^2-1, x^2+2x+1)')).toBe('(x - 1)*(x + 1)^2'); expect(value('gcd(12, 18)')).toBe('6'); expect(value('lcm(4, 6)')).toBe('12') })
  it('cancels in fractions', () => { expect(value('simplify((x^2-y^2)/(x^2+2x y+y^2))')).toBe('(x - y)/(x + y)'); expect(value('simplify((x^3-y^3)/(x^2-y^2))')).toBe('(x*y + x^2 + y^2)/(x + y)') })
  it('the page', () => { const q: CasQuery = { id: 'gcd', f: 'x^2-y^2', g: 'x^2+2x y+y^2' }; expect(run(q).check?.ok).toBe(true); expect(part(q, 'Least common multiple')).toBe('(x - y)*(x + y)^2'); expect(() => run({ id: 'gcd', f: 'x = 2', g: 'x' })).toThrow(/polynomials/) })
})
describe('continuity', () => {
  it.each([
    ['1/x', 'Continuous on (-inf, 0) ∪ (0, inf)'], ['x^2', 'Continuous on (-inf, inf)'], ['sqrt(4-x^2)', 'Continuous on [-2, 2]'], ['ln(x)', 'Continuous on (0, inf)'], ['piecewise(x<1, x^2, 2x)', 'Continuous on (-inf, 1) ∪ [1, inf)'], ['piecewise(x<1, x^2, 2-x)', 'Continuous on (-inf, inf)'],
    ['asin(x)', 'Continuous on [-1, 1]'], ['1/(x^2+1)', 'Continuous on (-inf, inf)'], ['1/ln(x)', 'Continuous on (0, 1) ∪ (1, inf)'], ['tan(x)', 'Not continuous at 6 points between -10 and 10'], ['floor(x)', 'Not continuous at 21 points between -10 and 10'], ['sqrt(-1-x^2)', 'Not defined on any interval'],
  ])('%s', (f, r) => expect(text({ id: 'continuity', f })).toBe(r))
  it.each([['(x^2-1)/(x-1)', 'At x = 1', 'Hole'], ['abs(x)/x', 'At x = 0', 'Jump'], ['sin(1/x)', 'At x = 0', 'No limit, because the values keep swinging'], ['1/x', 'At x = 0', 'No limit, because the values grow without bound'], ['sqrt(x-2)', 'At x = 2', 'Edge of the domain']])('%s breaks %s: %s', (f, l, k) => expect(part({ id: 'continuity', f }, l)).toBe(k))
  it.each([['sin(x)/x', '0', 'Not continuous at x = 0'], ['x^2', '3', 'Continuous at x = 3'], ['sqrt(x)', '0', 'Continuous at x = 0 from the side where it is defined'], ['tan(x)', 'pi/2', 'Not continuous at x = pi/2']])('%s at %s', (f, a, r) => expect(text({ id: 'continuity', f, a })).toBe(r))
  it('says how to close a hole', () => expect(run({ id: 'continuity', f: 'sin(x)/x', a: '0' }).result.notes.join()).toMatch(/f\(0\) = 1 /))
})
describe('infinite sums', () => {
  it.each([
    ['1/k^2', 1, 'pi^2/6'], ['1/2^k', 0, '2'], ['1/(k(k+1))', 1, '1'], ['(-1)^(k+1)/k', 1, 'ln(2)'], ['(-1)^k/(2k+1)', 0, 'pi/4'], ['1/k!', 0, 'e'], ['k^2/k!', 0, '2*e'], ['k/2^k', 1, '2'], ['1/k^4', 1, 'pi^4/90'], ['1/(k 2^k)', 1, 'ln(2)'], ['1/(4k^2-1)', 1, '1/2'],
    ['(2/3)^k+1/k^2', 1, '2 + pi^2/6'], ['cos(pi k)/k^2', 1, '-pi^2/12'], ['1/2^k-1/3^k', 0, '1/2'], ['1/(k(k+1)(k+2))', 1, '1/4'], ['x^k', 0, '1/(-x + 1)'], ['x^k/k!', 0, 'e^x'], ['(-1)^k x^(2k)/(2k)!', 0, 'cos(x)'], ['(-1)^k x^(2k+1)/(2k+1)!', 0, 'sin(x)'],
  ])('%s from %i is %s', (e, a, r) => expect(value(`sum(${e}, k, ${a}, inf)`)).toBe(r))
  it.each([['1/k^3', 1, 1.2020569031595942], ['1/k^5', 1, 1.0369277551433699], ['1/k^(3/2)', 1, 2.612375348685488], ['1/(k ln(k)^2)', 2, 2.109742801236892], ['k!/k^k', 1, 1.8798538621752585], ['(-1)^k/sqrt(k)', 1, -0.6048986434216304], ['sin(k)/k^2', 1, 1.0139591323607684]])('%s from %i has the value %f', (e, a, r) => { const v = evaluate(`approx(sum(${e}, k, ${a}, inf))`, s).main.text; expect(Math.abs(Number(v) - r)).toBeLessThan(1e-7) })
  it.each([['1/k', 1], ['1/sqrt(k)', 1], ['k/(k+1)', 1], ['(-1)^k', 0], ['1/(k ln(k))', 2], ['ln(1+1/k)', 1], ['sin(k)', 1], ['5', 1], ['sin(1/k)', 1], ['sqrt(k+1)-sqrt(k)', 1], ['2^k/k', 1]])('%s does not converge', (e, a) => { const r = infiniteSum(simplify(readInput(e, s)), 'k', a); expect(r.converges).toBe(false); expect(r.steps.length).toBeGreaterThan(0); expect(() => value(`sum(${e}, k, ${a}, inf)`)).toThrow(/does not converge/) })
  it('names the condition on a letter', () => expect(run({ id: 'sum', f: 'x^k', v: 'k', a: '0', b: 'inf' }).result.notes.join()).toMatch(/\|x\| < 1/))
  it('answers in words on the page', () => expect(text({ id: 'sum', f: '1/k', v: 'k', a: '1', b: 'inf' })).toBe('The sum does not converge'))
  it('finite sums stay the same', () => expect(value('sum(k^2, k, 1, 10)')).toBe('385'))
  it('a term that is not defined', () => expect(() => value('sum(1/(k-3), k, 1, inf)')).toThrow(/not defined at k = 3/))
})
describe('multiple integrals', () => {
  it.each([
    ['x y', '', 'y\nx', '0\n0', 'x\n1', '1/8'], ['x^2+y^2', 'polar', 'r\ntheta', '0\n0', '2\n2pi', '8*pi'], ['e^(-x^2-y^2)', 'polar', 'r\ntheta', '0\n0', 'inf\n2pi', 'pi'], ['1', 'spherical', 'rho\nphi\ntheta', '0\n0\n0', '1\npi\n2pi', '4*pi/3'], ['1', 'spherical', 'rho\nphi\ntheta', '0\n0\n0', 'R\npi\n2pi', '4*pi*R^3/3'],
    ['x y z', '', 'z\ny\nx', '0\n0\n0', 'x+y\nx\n1', '17/144'], ['sin(y)/y', '', 'x\ny', '0\n0', 'y\npi', '2'], ['z', 'cylindrical', 'z\nr\ntheta', '0\n0\n0', 'sqrt(4-r^2)\n2\n2pi', '4*pi'], ['e^(x^2)', '', 'y\nx', '0\n0', 'x\n1', '(-1 + e)/2'], ['1', '', 'y\nx', '-sqrt(1-x^2)\n-1', 'sqrt(1-x^2)\n1', 'pi'], ['sqrt(4-x^2-y^2)', 'polar', 'r\ntheta', '0\n0', '2\n2pi', '16*pi/3'],
  ])('%s %s', (f, n, v, a, b, r) => { const q = run({ id: 'multi', f, n, v, a, b }); expect(q.result.main.text).toBe(r); expect(q.check?.ok ?? true).toBe(true) })
  it('measures what has no formula', () => { const r = run({ id: 'multi', f: 'sqrt(1-x^2-y^2)', v: 'y\nx', a: '-sqrt(1-x^2)\n-1', b: 'sqrt(1-x^2)\n1' }); expect(Math.abs(Number(r.result.main.text) - (2 * Math.PI) / 3)).toBeLessThan(1e-5); expect(r.result.status).toBe('numerical') })
  it('uses radians in degree mode', () => expect(solveCas({ id: 'multi', f: 'x^2', n: 'polar', v: 'r\ntheta', a: '0\n0', b: '1\n2pi' }, emptyScope()).result.main.text).toBe('pi/4'))
  it.each<[Partial<CasQuery>, RegExp]>([[{ f: '1/(x y)', v: 'x\ny', a: '0\n0', b: '1\n1' }, /converge/], [{ f: 'x', v: 'x\ny', a: '0\n0', b: '1\nx' }, /inside out/], [{ f: 'x', v: 'x', a: '0', b: '1' }, /two or three/], [{ f: 'x', v: 'x\nx', a: '0\n0', b: '1\n1' }, /once/], [{ f: 'x', n: 'polar', v: 'x\ny', a: '0\n0', b: '1\n1' }, /These coordinates use r, θ/], [{ f: 'x', v: 'x\ny', a: '0\n', b: '1\n1' }, /where y starts/]])('%j is refused', (q, why) => expect(() => run({ id: 'multi', f: '', ...q })).toThrow(why))
})
describe('fields', () => {
  it('gradient and Laplacian', () => { const q: CasQuery = { id: 'field', f: 'x^2 y + z', a: '(1,2,3)' }; expect(text(q)).toBe('{2*x*y, x^2, 1}'); expect(part(q, 'Gradient at (1, 2, 3)')).toBe('(4, 1, 1)'); expect(part(q, 'Laplacian')).toBe('2*y'); expect(part({ id: 'field', f: '1/sqrt(x^2+y^2+z^2)' }, 'Laplacian')).toBe('0') })
  it.each([['(x y, y z, z x)', 'x + y + z', '(-y, -z, -x)', undefined], ['(y, -x)', '0', '-2', undefined], ['(2x y, x^2)', '2*y', '0', 'x^2*y'], ['(y z, x z, x y)', '0', '(0, 0, 0)', 'x*y*z']])('%s', (f, d, c, p) => { const q: CasQuery = { id: 'field', f }; expect(text(q)).toBe(d); expect(part(q, 'Curl')).toBe(c); expect(part(q, 'Potential')).toBe(p) })
  it.each([['(-y, x)', '(cos(t), sin(t))', '0', '2pi', '2*pi'], ['x^2+y^2', '(cos(t), sin(t))', '0', '2pi', '2*pi'], ['(2x y, x^2)', '(t, t^2)', '0', '1', '1'], ['z', '(cos(t), sin(t), t)', '0', '2pi', '2*sqrt(2)*pi^2'], ['1', '(t-sin(t), 1-cos(t))', '0', '2pi', '8'], ['(y,z,x)', '(cos(t), sin(t), t)', '0', '2pi', '-pi']])('line integral of %s along %s', (f, g, a, b, r) => { const q = run({ id: 'line', f, g, a, b }); expect(q.result.main.text).toBe(r); expect(q.check?.ok ?? true).toBe(true) })
  it('a conservative field needs only the ends', () => expect(run({ id: 'line', f: '(2x y, x^2)', g: '(t, t^2)', a: '0', b: '1' }).check?.text).toMatch(/potential/))
  it('a field around a hole is not judged by its potential', () => expect(text({ id: 'line', f: '(-y/(x^2+y^2), x/(x^2+y^2))', g: '(cos(t), sin(t))', a: '0', b: '2pi' })).toBe('2*pi'))
  it.each([['(x,y,z)', '(sin(u)cos(v), sin(u)sin(v), cos(u))', 'u\nv', '0\n0', 'pi\n2pi', '4*pi'], ['1', '(sin(u)cos(v), sin(u)sin(v), cos(u))', 'u\nv', '0\n0', 'pi\n2pi', '4*pi'], ['z', '(u, v, 1-u-v)', 'v\nu', '0\n0', '1-u\n1', 'sqrt(3)/6']])('surface integral of %s over %s', (f, g, v, a, b, r) => expect(text({ id: 'surface', f, g, v, a, b })).toBe(r))
  it('frames the 3D graph around the surface', () => { expect(run({ id: 'surface', f: '1', g: '(sin(u)cos(v), sin(u)sin(v), cos(u))', v: 'u\nv', a: '0\n0', b: 'pi\n2pi' }).reach).toBe(1.5); expect(run({ id: 'line', f: 'z', g: '(cos(t), sin(t), t)', a: '0', b: '2pi' }).reach).toBe(8) })
  it.each<[CasQuery, RegExp]>([[{ id: 'line', f: '(x,y)', g: '(t,t,t)', a: '0', b: '1' }, /2 parts and the path has 3/], [{ id: 'line', f: 'z', g: '(t,t)', a: '0', b: '1' }, /no z/], [{ id: 'line', f: 'x', g: 't', a: '0', b: '1' }, /two or three parts/], [{ id: 'surface', f: '1', g: '(u,u,u)', v: 'u\nv', a: '0\n0', b: '1\n1' }, /not a surface/], [{ id: 'field', f: 'x^2 = y' }, /Enter a function/], [{ id: 'field', f: 'x y', a: '(1,2,3)' }, /2 coordinates/]])('%j is refused', (q, why) => expect(() => run(q)).toThrow(why))
})
describe('systems of differential equations', () => {
  it.each([
    ["x' = 2x + y\ny' = x + 2y", 'x(0)=1, y(0)=3', 'x = 2*e^(3*t) - e^t, y = 2*e^(3*t) + e^t', 'Unstable node'], ["x' = y\ny' = -x", 'x(0)=1, y(0)=0', 'x = cos(t), y = -sin(t)', 'Centre, stable'], ["x'(t) = y(t)\ny'(t) = -4x(t)", 'x(0)=1, y(0)=0', 'x = cos(2*t), y = -2*sin(2*t)', 'Centre, stable'],
    ["x' = y\ny' = -x + cos(t)", 'x(0)=0, y(0)=0', 'x = t*sin(t)/2, y = t*cos(t)/2 + sin(t)/2', undefined], ["x' = -y\ny' = x\nz' = z", 'x(0)=1,y(0)=0,z(0)=2', 'x = cos(t), y = sin(t), z = 2*e^t', 'Saddle, unstable'],
  ])('%s', (f, c, r, k) => { const a = run({ id: 'odes', f, c }); expect(a.result.main.text).toBe(r); expect(a.check?.ok).toBe(true); expect(a.parts[0]?.text).toBe(k) })
  it.each([["x' = -x + 2y\ny' = -2x - y", 'Stable spiral'], ["x' = 3x + y\ny' = -x + y", 'Unstable node'], ["dx/dt = x + y\ndy/dt = 4x + y", 'Saddle, unstable'], ["\\frac{dx}{dt}=-x\n y^{\\prime}=-2y", 'Stable node']])('%s has a %s', (f, k) => { const a = run({ id: 'odes', f }); expect(a.result.main.text).toMatch(/C_1/); expect(a.check?.ok).toBe(true); expect(a.parts[0].text).toBe(k); expect(a.phase?.paths.length).toBeGreaterThan(8) })
  it('two species', () => { const a = run({ id: 'odes', f: "x' = x(3 - x - 2y)\ny' = y(2 - x - y)" }); expect(a.parts.map(p => `${p.label} ${p.text}`)).toEqual(['At (0, 0) Unstable node', 'At (0, 2) Stable node', 'At (1, 1) Saddle, unstable', 'At (3, 0) Stable node']); expect(a.graph).toHaveLength(1) })
  it('the pendulum rests at multiples of pi', () => { const a = run({ id: 'odes', f: "x' = y\ny' = -sin(x)", c: 'x(0) = 1, y(0) = 0' }); expect(a.parts.map(p => p.label)).toContain('At (pi, 0)'); expect(a.phase?.own?.length).toBeGreaterThan(20) })
  it('the paths of a closed system come back', () => { const p = run({ id: 'odes', f: "x' = y\ny' = -x", c: 'x(0)=1, y(0)=0' }).phase!.own!; for (const [x, y] of p) expect(Math.hypot(x, y)).toBeCloseTo(1, 5) })
  it('every path runs with the field', () => {
    for (const f of ["x' = x(3 - x - 2y)\ny' = y(2 - x - y)", "x' = y\ny' = -sin(x)", "x' = x + y\ny' = 4x + y"]) {
      const [P, Q] = f.split('\n').map(l => { const g = compileReal(simplify(readInput(l.split('=')[1], s)), ['x', 'y']); return (x: number, y: number) => g(x, y) })
      for (const p of run({ id: 'odes', f }).phase!.paths) { const i = p.length >> 1, [a, b] = [p[i - 1], p[i]]; expect((b[0] - a[0]) * P(...a) + (b[1] - a[1]) * Q(...a)).toBeGreaterThan(0) }
    }
  })
  it('follows a solution accurately', () => { const r = followTo((_, [x, y]) => [y, -x], 0, [1, 0], 10)!; expect(r[0]).toBeCloseTo(Math.cos(10), 7); expect(followTo((_, [x]) => [x * x], 0, [1], 2)).toBeNull() })
  it.each<[string, string, RegExp]>([["x' = y", '', /at least two/], ["x' = y\ny = 2", '', /1 unknown|at least two/], ["x'' = y\ny' = x", '', /two equations/], ["x' = y\ny' = x", 'x(0) = 1', /starting value for y/], ["x' = y\ny' = x", 'x(0) = 1, y(1) = 1', /same t/], ['x = 1\ny = 2', '', /no derivative/]])('%s with "%s" is refused', (f, c, why) => expect(() => run({ id: 'odes', f, c })).toThrow(why))
})
describe('requests in words', () => {
  const ask = (t: string) => interpret(t, { scope: s, matrices: [] })
  it.each<[string, string, object]>([
    ['is 1/x continuous at 0', 'continuity', { f: '1/x', a: '0' }], ['where is tan(x) continuous?', 'continuity', { f: 'tan(x)' }], ['discontinuities of 1/(x^2-1)', 'continuity', {}], ['does the sum of 1/k converge?', 'sum', { f: '1/k', v: 'k', a: '1', b: 'inf' }],
    ['double integral of x y for y from 0 to x and x from 0 to 1', 'multi', { v: 'y\nx', a: '0\n0', b: 'x\n1' }], ['double integral of x^2 for r from 0 to 1 and theta from 0 to 2pi', 'multi', { n: 'polar' }], ['volume under x y for x from 0 to 1 and y from 0 to 1', 'multi', {}],
    ['gradient of x^2 y', 'field', {}], ['divergence of (x y, y z, z x)', 'field', { f: '(x y, y z, z x)' }], ['curl of (y, -x, 0)', 'field', {}], ['is (2x y, x^2) conservative', 'field', {}], ['line integral of (-y, x) along (cos(t), sin(t)) from 0 to 2pi', 'line', { a: '0', b: '2pi' }],
    ['surface integral of z over (u, v, 1-u-v) for v from 0 to 1-u and u from 0 to 1', 'surface', { g: '(u, v, 1-u-v)', v: 'v\nu' }], ["solve x' = 2x + y, y' = x", 'odes', { f: "x' = 2x + y\ny' = x", c: '' }], ["x' = y and y' = -x with x(0) = 1 and y(0) = 0", 'odes', { c: 'x(0) = 1, y(0) = 0' }], ["y' = x y with y(0) = 1", 'ode', { c: 'y(0) = 1' }],
  ])('%s', (t, id, fields) => { const i = ask(t); expect(i).toMatchObject({ op: 'solver', id, fields }); if (i.op === 'solver') expect(run({ id: i.id, ...i.fields }).result.main.text).toBeTruthy() })
  it('a sum to infinity is a calculation', () => { const i = ask('sum of 1/k^2 from k=1 to infinity'); expect(i.op === 'evaluate' && value(i.expr)).toBe('pi^2/6') })
  it.each([['gcd(x^2-1, x-1)', 'gcd'], ['integral(integral(x y, y, 0, x), x, 0, 1)', 'multi']])('%s opens %s', (e, id) => expect(casOf(e, s)?.id).toBe(id))
  it('gcd of numbers stays in the calculator', () => expect(casOf('gcd(12, 18)', s)).toBeNull())
})
it('every new form keeps its lines', () => { for (const x of SOLVERS.filter(q => q.rows)) for (const e of x.examples) { const f = fieldsIn(formOf(x.id, e), x.id); expect(f.a!.split('\n')).toHaveLength(e.v!.split('\n').length); expect(f.v).toBe(e.v) } })
