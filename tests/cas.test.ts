import { describe, expect, it } from 'vitest'
import { type CasQuery, solveCas } from '../src/engine/cas'
import { interpret } from '../src/nl/interpret'
import { casOf, fieldsIn, formOf, SOLVERS } from '../src/state/cas'
import { scope } from './helpers'

const run = (q: CasQuery, s = scope()) => solveCas(q, s)
describe('solvers give the known answer and check it', () => it.each<[string, CasQuery, string]>([
  ['linear', { id: 'equation', f: '2x + 3 = 7' }, '{x = 2}'],
  ['quadratic', { id: 'equation', f: 'x^2 = 5x - 6' }, '{x = 2, x = 3}'],
  ['no = sign means = 0', { id: 'equation', f: 'x^2 - 2' }, '{x = -sqrt(2), x = sqrt(2)}'],
  ['complex', { id: 'equation', f: 'x^2 + 1 = 0' }, '{x = -i, x = i}'],
  ['cubic', { id: 'equation', f: 'x^3 - 6x^2 + 11x - 6 = 0' }, '{x = 1, x = 2, x = 3}'],
  ['another letter', { id: 'equation', f: 'a*t + b = 0', v: 't' }, '{t = -b/a}'],
  ['rational', { id: 'equation', f: '1/x + 1/(x+1) = 3/2' }, '{x = -2/3, x = 1}'],
  ['exponential', { id: 'equation', f: 'e^(2x) - 3e^x + 2 = 0' }, '{x = 0, x = ln(2)}'],
  ['LaTeX', { id: 'equation', f: '\\frac{x}{2}=3' }, '{x = 6}'],
  ['system', { id: 'system', f: 'x + y = 3\nx - y = 1' }, '{x = 2, y = 1}'],
  ['curved system', { id: 'system', f: 'x^2 + y^2 = 25\ny = x + 1' }, '{{x = -4, y = -3}, {x = 3, y = 4}}'],
  ['dependent system', { id: 'system', f: 'x + y = 3\n2x + 2y = 6' }, '{x = -y + 3, y = y}'],
  ['inequality', { id: 'inequality', f: 'x^2 - 4 > 0' }, 'x < -2 or x > 2'],
  ['closed inequality', { id: 'inequality', f: '(x-1)/(x+2) >= 0' }, 'x < -2 or x >= 1'],
  ['near a guess', { id: 'numeric', f: 'cos(x) = x', a: '1' }, 'x = 0.739085133215'],
  ['simplify', { id: 'simplify', f: '(x^2 - 1)/(x - 1)' }, 'x + 1'],
  ['expand', { id: 'expand', f: '(x + 1)^3' }, 'x^3 + 3*x^2 + 3*x + 1'],
  ['factor', { id: 'factor', f: 'x^4 - 1' }, '(x - 1)*(x + 1)*(x^2 + 1)'],
  ['derivative', { id: 'derivative', f: 'x^2 sin(x)' }, 'x*(x*cos(x) + 2*sin(x))'],
  ['higher derivative', { id: 'derivative', f: 'x^4', n: '2' }, '12*x^2'],
  ['derivative at a point', { id: 'derivative', f: 'x^4', n: '2', a: '2' }, '48'],
  ['antiderivative', { id: 'indefinite', f: 'x e^x' }, 'x*e^x - e^x + C'],
  ['definite integral', { id: 'integral', f: 'x^2', a: '0', b: '3' }, '9'],
  ['improper integral', { id: 'integral', f: '1/(1+x^2)', a: '-inf', b: 'inf' }, 'pi'],
  ['partial fractions', { id: 'apart', f: '(x^3+2)/(x^2+x)' }, 'x - 1/(x  +  1) + 2/x - 1'],
  ['limit', { id: 'limit', f: '(1-cos(x))/x^2', a: '0' }, '1/2'],
  ['limit from one side', { id: 'limit', f: '1/x', a: '0', n: 'left' }, '-inf'],
  ['series', { id: 'series', f: 'sin(x)', n: '5' }, 'x - x^3/6 + x^5/120 + ...'],
  ['series around 1', { id: 'series', f: 'ln(x)', a: '1', n: '2' }, 'x - 1 - (x - 1)^2/2 + ...'],
  ['differential equation', { id: 'ode', f: "y'' + y = 0", c: "y(0) = 1, y'(0) = 0" }, 'y = cos(x)'],
  ['differential equation in LaTeX', { id: 'ode', f: '\\frac{dy}{dx}=x^{2}y' }, 'y = C_1*e^(x^3/3)'],
])('%s', (_, q, want) => { const a = run(q); expect(a.result.main.text).toBe(want); expect(a.check).toMatchObject({ ok: true }) }))
describe('working', () => {
  const titles = (q: CasQuery) => run(q).steps.map(s => s.title).join(' | '), tex = (q: CasQuery) => run(q).steps.map(s => s.latex).join(' | ')
  it('factors when it can, and uses the formula when it cannot', () => { expect(titles({ id: 'equation', f: 'x^2 = 5x - 6' })).toMatch(/one side.*Factor.*factors is zero/); expect(titles({ id: 'equation', f: 'x^2 + x - 1 = 0' })).toMatch(/Quadratic formula.*positive/); expect(tex({ id: 'equation', f: 'x^2 + x - 1 = 0' })).toContain('b^2-4ac=5'); expect(titles({ id: 'equation', f: 'x^2 + 1 = 0' })).toMatch(/negative/) })
  it('names the values that a denominator excludes', () => expect(tex({ id: 'equation', f: '1/x = 2' })).toContain('\\ne 0'))
  it('gives no working where it has none', () => expect(run({ id: 'equation', f: 'cos(x) = x' }).steps).toEqual([]))
  it('rules of a derivative', () => expect(titles({ id: 'derivative', f: 'x sin(x)' })).toMatch(/Product rule/))
  it('methods of an indefinite integral', () => { expect(titles({ id: 'indefinite', f: 'x e^x' })).toMatch(/by parts with u = x/); expect(titles({ id: 'indefinite', f: '1/(1+e^x)' })).toMatch(/Substitute u = e\^x.*partial fractions.*back/); expect(titles({ id: 'indefinite', f: 'sqrt(1-x^2)' })).toMatch(/sin\(theta\)/) })
  it("L'Hôpital's rule, and values from both sides", () => { expect(titles({ id: 'limit', f: '(1-cos(x))/x^2', a: '0' })).toMatch(/Hôpital.*again.*remaining/); const a = run({ id: 'limit', f: '1/x', a: '0' }); expect(a.result.main.text).toMatch(/does not exist/); expect(a.parts.map(p => p.text)).toEqual(['-∞', '∞']) })
  it('follows a solution without a formula', () => { const a = run({ id: 'ode', f: "y' = x^2 + y^2", c: 'y(0) = 0' }); expect(a.result.status).toBe('numerical'); expect(+a.parts[0].text).toBeCloseTo(0.350231844, 8); expect(a.graph).toHaveLength(2) })
  it('limits of an integral', () => expect(tex({ id: 'integral', f: 'x^2', a: '0', b: '3' })).toMatch(/=9$/))
})
describe('polynomial division', () => {
  it.each([['x^3 - 2x^2 - 4', 'x - 3', 'x^2 + x + 3', '5'], ['x^4 - 1', 'x^2 + 1', 'x^2 - 1', '0'], ['x + 1', 'x^2', '0', 'x + 1'], ['3t^2 + 2', '2t', '3*t/2', '2']])('%s by %s', (f, g, a, b) => { const r = run({ id: 'divide', f, g }); expect(r.parts.map(p => p.text)).toEqual([a, b]); expect(r.check?.ok).toBe(true) })
  it('the last line of the working is the remainder', () => expect(run({ id: 'divide', f: 'x^3 - 2x^2 - 4', g: 'x - 3' }).steps.at(-1)!.latex).toMatch(/=5$/))
  it('refuses other functions and zero', () => { expect(() => run({ id: 'divide', f: 'sin(x)', g: 'x' })).toThrow(/polynomial/); expect(() => run({ id: 'divide', f: 'x', g: '0' })).toThrow(/zero/) })
})
describe('substitution and sums', () => {
  it('replaces a letter with a number or an expression', () => { expect(run({ id: 'substitute', f: 'x^2 + 1', a: '3' }).result.main.text).toBe('10'); expect(run({ id: 'substitute', f: 'x^2 + 2x', v: 'x', a: 't - 1' }).result.main.text).toBe('t^2 - 1') })
  it('sum and product', () => { expect(run({ id: 'sum', f: 'k^2', v: 'k', a: '1', b: '10' }).result.main.text).toBe('385'); expect(run({ id: 'product', f: 'k', a: '1', b: '5' }).result.main.text).toBe('120'); expect(run({ id: 'sum', f: 'k', a: '1', b: '3' }).steps[0].latex).toBe('1+2+3') })
})
describe('session and settings', () => {
  it('works in degrees', () => { const s = scope({ angle: 'deg' }); const a = run({ id: 'equation', f: 'sin(x) = 1/2' }, s); expect(a.result.main.text).toBe('{x = 30, x = 150}'); expect(a.check?.ok).toBe(true); expect(run({ id: 'derivative', f: 'sin(x)' }, s).check?.ok).toBe(true) })
  it('a stored x does not hide the unknown', () => { const s = scope({}, { vars: { x: '5', k: '3' } }); expect(run({ id: 'equation', f: 'x + k = 10' }, s).result.main.text).toBe('{x = 7}'); expect(run({ id: 'derivative', f: 'k x^2' }, s).result.main.text).toBe('6*x'); expect(run({ id: 'substitute', f: 'x^2', a: '2' }, s).result.main.text).toBe('4') })
  it('uses stored functions', () => expect(run({ id: 'equation', f: 'f(x) = 0' }, scope({}, { fns: { f: { params: ['x'], body: 'x^2 - 9' } } })).result.main.text).toBe('{x = -3, x = 3}'))
  it('reads f(x) = ... and y = ... as a function', () => { for (const f of ['f(x) = x^3', 'y = x^3', 'x^3']) expect(run({ id: 'derivative', f }).result.main.text).toBe('3*x^2') })
  it('every value and no value', () => { expect(run({ id: 'equation', f: 'x = x' }).result.notes.join()).toMatch(/Every value/); expect(run({ id: 'equation', f: 'x + 1 = x' }).result.notes.join()).toMatch(/no solution/); expect(run({ id: 'inequality', f: 'x^2 < 0' })).toMatchObject({ check: { ok: true } }) })
})
it.each<[CasQuery, RegExp]>([
  [{ id: 'equation', f: '' }, /Enter an equation/], [{ id: 'equation', f: 'x > 2' }, /inequality/i], [{ id: 'equation', f: 'x = 2', v: 'y' }, /no y/], [{ id: 'equation', f: 'x = 2', v: '3' }, /not a letter/], [{ id: 'inequality', f: 'x = 2' }, /</],
  [{ id: 'system', f: 'x = 2' }, /two equations/], [{ id: 'integral', f: 'x', a: '1' }, /both limits/], [{ id: 'integral', f: '1/x', a: '0', b: '1' }, /converge/], [{ id: 'derivative', f: 'x', n: '0' }, /order/],
  [{ id: 'integral', f: 'x' }, /Indefinite/], [{ id: 'integral', f: '1/x', a: '1', b: 'inf' }, /grows without limit/], [{ id: 'integral', f: 'sin(x)', a: '0', b: 'inf' }, /swinging/], [{ id: 'indefinite', f: 'x^x' }, /No elementary/], [{ id: 'apart', f: 'sin(x)' }, /quotient of polynomials/], [{ id: 'limit', f: 'x' }, /approaches/], [{ id: 'series', f: 'x', n: '50' }, /0 to 30/], [{ id: 'series', f: 'abs(x)' }, /two sides/],
  [{ id: 'ode', f: 'y = x' }, /no derivative/], [{ id: 'ode', f: "y'' = y", c: 'y(0) = 1' }, /2 starting values/], [{ id: 'ode', f: "y' = y", c: 'at 0' }, /could not be read/], [{ id: 'ode', f: "y' = x^2 + y^2" }, /starting value/], [{ id: 'ode', f: "x' = y'" }, /one unknown/], [{ id: 'substitute', f: 'x', a: '' }, /replaces x/], [{ id: 'sum', f: 'k', a: '1' }, /stop/],
])('%j is refused', (q, why) => expect(() => run(q)).toThrow(why))
describe('the page', () => {
  it.each(SOLVERS.flatMap(s => s.examples.map(x => [s.name, JSON.stringify(x), s.id, x] as const)))('%s example %s goes through the form and is solved', (_, _t, id, x) => {
    const q = fieldsIn(formOf(id, x), id) as Omit<CasQuery, 'id'>, a = run({ ...q, id })
    expect(a.result.main.text).toBeTruthy(); expect(a.check?.ok ?? true).toBe(true)
  })
  it.each([['solve(x^2 = 4, x)', 'equation'], ['solve({x + y = 3, x - y = 1}, {x, y})', 'system'], ['solve(x^2 > 4, x)', 'inequality'], ['factor(x^4 - 1)', 'factor'], ['diff(x^3, x)', 'derivative'], ['integral(x^2, x, 0, 3)', 'integral'], ['integral(x^2, x)', 'indefinite'], ['limit(1/x, x, 0, 1)', 'limit'], ['series(e^x, x)', 'series'], ['apart(1/(x^2-1))', 'apart'], ['sum(k, k, 1, 5)', 'sum'], ['prod(k, k, 1, 5)', 'product']])('%s opens %s', (src, id) => expect(casOf(src, scope())?.id).toBe(id))
  it('leaves ordinary calculations to the calculator', () => expect(casOf('2 + 3', scope())).toBeNull())
  it.each([['go home', 'home'], ['open the home page', 'home'], ['open cas', 'cas'], ['open the computer algebra system', 'cas'], ['open ultracalc', 'calculator']])('"%s"', (q, w) => expect(interpret(q, { scope: scope(), matrices: [] })).toMatchObject({ op: 'open', workspace: w }))
})
