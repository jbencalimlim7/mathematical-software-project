import { describe, expect, it } from 'vitest'
import guideMd from '../docs/GUIDE.md?raw'
import { compileReal } from '../src/engine/compile'
import { evaluate, prepare } from '../src/engine/evaluate'
import { FUNCTIONS } from '../src/engine/functions'
import { latexToText } from '../src/engine/latexInput'
import { fieldLatex } from '../src/engine/print'
import { ask } from '../src/nl/run'
import { scope } from './helpers'

const run = (t: string, vars: Record<string, string> = {}) => evaluate(t, scope({}, { vars })).main.text
describe('functions of the calculator line', () => {
  it.each(Object.entries(FUNCTIONS).filter(([, f]) => f.eg).map(([n, f]) => [n, f.eg!]))('the example of %s works: %s', (_, eg) => { const r = evaluate(eg, scope()); expect(r.main.text).toBeTruthy(); expect(r.main.text).not.toMatch(/NaN|undefined/) })
  const rows = [...guideMd.split('### More on the same line')[1].split('###')[0].matchAll(/^\| [^|]+ \| `([^`]+)` \| `([^`]+)` \|$/gm)].map(m => [m[1], m[2]])
  it('reads the table in the guide', () => expect(rows.length).toBeGreaterThan(20))
  it.each(rows)('the guide says that %s is %s', (src, want) => expect(run(src)).toBe(want))
  it.each([
    ['totient(36)', '12'], ['nthprime(100)', '541'], ['primepi(1000)', '168'], ['modinv(17, 3120)', '2753'], ['crt({2, 3, 2}, {3, 5, 7})', '23'], ['partn(100)', '190569292'], ['bernoulli(10)', '5/66'], ['harmonic(10)', '7381/2520'], ['contfrac(pi, 6)', '{3, 7, 15, 1, 292, 1}'],
    ['iqr({1, 2, 3, 4, 5, 6})', '3'], ['geomean({2, 8})', '4'], ['harmmean({40, 60})', '48'], ['cumsum({1, 2, 3})', '{1, 3, 6}'],
    ['discriminant(a x^2 + b x + c, x)', '-4*a*c + b^2'], ['resultant(x^2 - 1, x - 2, x)', '3'], ['polygcd(x^2 - 1, x^2 - 3x + 2)', 'x - 1'], ['volrev(sqrt(x), x, 0, 4)', '8*pi'], ['curl({-y, x, 0})', '{0, 0, 2}'], ['invztrans(z/(z - 3), z, n)', '3^n'],
    ['cholesky([4, 2; 2, 5])', '[2, 0; 1, 2]'], ['adjugate([1, 2; 3, 4])', '[4, -2; -3, 1]'], ['leastsquares([1, 1; 1, 2; 1, 3], [1; 2; 2])', '[2/3; 1/2]'], ['polyarea({(0, 0), (4, 0), (4, 3)})', '6'],
    ['payment(6/12, 360, 200000)', '1199.10105031'], ['compound(1000, 5, 10, 12)', '1647.00949769'], ['effrate(12, 12)', '12.6825030132'],
  ])('%s is %s', (src, want) => expect(run(src)).toBe(want))
  it('factorizations multiply back to the matrix', () => {
    expect(run('item(lu([2, 1; 4, 5]), 2) * item(lu([2, 1; 4, 5]), 3)')).toBe('[2, 1; 4, 5]')
    expect(run('item(qr([3, 1; 4, 2]), 1) * item(qr([3, 1; 4, 2]), 2)')).toBe('[3, 1; 4, 2]')
  })
  it('a wrong name gets the nearest one', () => expect(() => run('medain({3, 1})')).toThrow(/Did you mean mean or median/))
})
describe('new names leave letters and variables alone', () => {
  it('a name without a bracket is a product or a variable', () => { expect(run('row')).toBe('o*r*w'); expect(run('count + 1', { count: '5' })).toBe('6') })
  it('a stored variable is still used', () => expect(run('dim + 1', { dim: '4' })).toBe('5'))
})
describe('inverse hyperbolic functions', () => {
  const ALL = { asinh: ['sinh', 0.7], acosh: ['cosh', 1.7], atanh: ['tanh', 0.4], acoth: ['coth', 1.7], asech: ['sech', 0.4], acsch: ['csch', 0.7] } as const
  const val = (t: string) => { const r = evaluate(t, scope()); return Number((r.approx ?? r.main).text) }
  it.each(Object.entries(ALL))('%s undoes its function, and its slope and integral agree with it', (f, [g, x]) => {
    expect(run(`${g}(${f}(x))`)).toBe('x'); expect(run(`${f}(${g}(x))`)).toMatch(/^(?:x|abs\(x\))$/)
    const n = (t: string, at: number) => compileReal(prepare(t, ['x'], scope()), ['x'])(at), h = 1e-5
    expect(n(`${g}(x)`, n(`${f}(x)`, x))).toBeCloseTo(x, 12); expect(val(`${f}(${x})`)).toBeCloseTo(n(`${f}(x)`, x), 10)
    expect(n(`diff(${f}(x), x)`, x)).toBeCloseTo((n(`${f}(x)`, x + h) - n(`${f}(x)`, x - h)) / (2 * h), 6)
    for (const s of ['acosh', 'atanh', 'asech'].includes(f) ? [1] : [1, -1]) expect(n(`diff(integral(${f}(x), x), x)`, s * x)).toBeCloseTo(n(`${f}(x)`, s * x), 10)
  })
  it.each(Object.entries(ALL))('%s is read under every usual name', (f, [g]) => { const w = `${f}(2/3)`.replace('acosh(2/3)', 'acosh(3)').replace('acoth(2/3)', 'acoth(3)'), a = w.slice(f.length), want = run(w); for (const n of [`ar${g}`, `arc${g}`, `${g}^-1`]) expect(run(n + a), n).toBe(want); for (const t of [`\\operatorname{${g}}^{-1}`, `\\arc${g}`, `\\operatorname{\\mathrm{ar${g}}}`]) expect(run(`${t}\\left(${a.slice(1, -1)}\\right)`), t).toBe(want) })
  it('another function inside stays', () => { expect(run('asinh(cosh(x))')).toBe('asinh(cosh(x))'); expect(val('asinh(ln(2))')).toBeCloseTo(Math.asinh(Math.LN2), 10); expect(val('atanh(sin(1))')).toBeCloseTo(Math.atanh(Math.sin(1)), 10) })
  it.each([['solve(coth(x) = 2, x)', '{x = ln(3)/2}'], ['solve(acoth(x) = 2, x)', '{x = coth(2)}'], ['solve(acosh(x) = -2, x)', '{}'], ['limit(x acoth(x), x, inf)', '1'], ['limit(asech(x), x, 1)', '0'], ['series(acoth(1/x), x, 0, 5)', 'x^5/5 + x^3/3 + x']])('%s is %s', (src, want) => expect(run(src)).toBe(want))
  it.each([['inverse hyperbolic cotangent of 2', 'acoth(2)'], ['arc hyperbolic secant of 1/2', 'asech(1/2)'], ['inverse csch of 1', 'acsch(1)'], ['inverse sine of 1/2', 'pi/6'], ['sine of 1/2', 'sin(1/2)'], ['square root of 1/4 + 1', '3/2'], ['hyperbolic secant of 0', '1'], ['inverse hyperbolic sine of 1', 'asinh(1)']])('words: %s', (q, want) => expect(ask(q, { scope: scope(), matrices: [] } as never).result?.main.text).toBe(want))
  it('says where a value does not exist', () => { for (const t of ['acoth(1)', 'asech(0)', 'acsch(0)']) expect(() => run(t)).toThrow(/undefined/) })
})
describe('mixed numbers', () => {
  const rows = [...guideMd.split('### Mixed numbers')[1].split('###')[0].matchAll(/^\| `([^`]+)` \| [^|]+ \| `([^`]+)` \|$/gm)].map(m => [m[1], m[2]])
  it('reads the table in the guide', () => expect(rows).toHaveLength(4))
  it.each([...rows, ['3\\frac{5}{4}', '17/4'], ['3\\frac54', '17/4'], ['-3\\frac{5}{4}', '-17/4'], ['2+3\\frac{5}{4}', '25/4'], ['2\\times3\\frac{5}{4}', '17/2'], ['\\frac{3\\frac{5}{4}}{2}', '17/8'], ['3\\frac{5}{4}_{km}', '4.25 km'],
    ['3\\left(\\frac{5}{4}\\right)', '15/4'], ['3\\times\\frac{5}{4}', '15/4'], ['3\\frac{x}{4}', '3*x/4'], ['x\\frac{5}{4}', '5*x/4'], ['10^{3}\\frac{5}{4}', '1250'],
  ])('%s is %s', (src, want) => { const r = evaluate(src, scope()); expect(r.main.text).toBe(want); expect(run(fieldLatex(r.input.latex))).toBe(want) })
})
describe('units in the line', () => {
  it.each([
    ['60_km/h -> _m/s', '16.6666666667 m/s'], ['60_km/h to m/s', '16.6666666667 m/s'], ['5_km -> m', '5000 m'], ['5_km/h -> mi/h', '3.10685596119 mi/h'], ['5_ft + 3_in', '5.25 ft'], ['sqrt(2*1500_J/75_kg)', '6.32455532034 m/s'],
    ['60_{\\frac{\\operatorname{\\mathrm{km}}}{h}}\\to\\frac{m}{s}', '16.6666666667 m/s'], ['5_{\\operatorname{\\mathrm{ft}}}+3_{\\in}', '5.25 ft'], ['5_{km+300_{m}}', '5.3 km'], ['\\frac{100_{km}}{2_{h}}', '50 km/h'], ['1_{t\\lor r}', '1 Torr'], ['101_{2}+1', '6'],
  ])('%s is %s', (src, want) => expect(run(src)).toBe(want))
  it('5_km -> x stores the value in x', () => expect(evaluate('5_km -> x', scope()).assign?.name).toBe('x'))
  it('units that do not fit give a message', () => expect(() => run('5_km + 3_s')).toThrow())
  it('an answer goes back into the line unchanged', () => { for (const t of ['5_km + 300_m', '12_V / 4_kΩ', '100_km / 2_h', '9_m/s^2 * 2_s']) { const r = evaluate(t, scope()), tex = fieldLatex(r.main.latex); expect(tex).not.toContain('relax'); expect(run(tex), latexToText(tex)).toBe(r.main.text) } })
})
