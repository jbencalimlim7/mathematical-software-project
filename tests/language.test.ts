import { describe, expect, it } from 'vitest'
import { scope } from './helpers'
import { ask } from '../src/nl/run'
import { wordsToMath } from '../src/nl/words'
import { convert, findUnit } from '../src/engine/units'
import { Q } from '../src/engine/rational'

const base = scope({}, { vars: { A: '[1,2;3,4]', B: '[5;6]', S: '[2,1;1,2]' } })
const ctx = { scope: base, matrices: ['A', 'B', 'S'], lastMatrix: 'A', last: 'x^2 + 4*x' }
const say = (t: string, c = ctx) => { const a = ask(t, c); return a.result?.main.text ?? a.matrix?.items.map(i => i.text).join(' | ') ?? a.graph?.items.join(' ; ') ?? JSON.stringify(a.intent) }

describe('words', () => it.each([
  ['x squared plus four x', 'x^2 + 4 x'], ['two hundred and five', '205'], ['three point one four', '3.14'], ['square root of sixteen', 'sqrt 16'], ['twenty five percent of 80', '25 % * 80'], ['two thirds', '(2/3)'], ['e to the x', 'e ^x'], ['five factorial', '5!'], ['log base 2 of 8', 'log_2 8'], ['one million', '1000000'],
])('%s', (a, b) => expect(wordsToMath(a)).toBe(b)))
describe('requests', () => it.each([
  ['2+2', '4'], ['What is 15% of 240?', '36'], ['what is two plus three times four', '14'], ['Calculate the determinant of this matrix', '-2'], ['Differentiate x squared plus 4x', '2*x + 4'], ['Integrate sine x', '-cos(x)'], ['integrate x^2 from 0 to 3', '9'], ['integral of e^(-x^2) from -infinity to infinity', 'sqrt(pi)'],
  ['Solve x^2 - 5x + 6 = 0', '{x = 2, x = 3}'], ['solve x squared equals two', '{x = -sqrt(2), x = sqrt(2)}'], ['solve x + y = 3 and x - y = 1', '{x = 2, y = 1}'], ['solve 2x + 1 > 5', 'x > 2'], ['Plot this function', 'x^2 + 4*x'], ['plot sin x and cos x from 0 to 2 pi', 'sin x ; cos x'], ['Simplify (x^2-1)/(x-1)', 'x + 1'], ['factor x^2-9', '(x - 3)*(x + 3)'], ['expand (x+1)^2', 'x^2 + 2*x + 1'],
  ['Find the inverse matrix', '[-2, 1; 3/2, -1/2]'], ['inverse of A', '[-2, 1; 3/2, -1/2]'], ['transpose of [1,2;3,4]', '[1, 3; 2, 4]'], ['solve A x = B', 'exactly one | [-4; 9/2]'], ['Calculate the area between x^2 and x', '1/6'], ['area between sin x and cos x from 0 to pi', '2*sqrt(2)'],
  ['derivative of sin(x) at 0', '1'], ['second derivative of x^4', '12*x^2'], ['sum of k^2 from k=1 to 10', '385'], ['mean of 2, 4 and 9', '5'], ['standard deviation of 1, 2, 3, 4', 'sqrt(5)/2'], ['gcd of 48 and 36', '12'], ['is 97 prime', 'true'], ['prime factors of 1014', '2*3*13^2'],
  ['convert 5 miles to km', '8.04672 km'], ['convert 100 fahrenheit to celsius', '37.7777777778 °C'], ['72 km/h in m/s', '20 m/s'], ['255 in hex', 'FF'], ['convert 10 to binary', '1010'], ['ways to choose 3 from 10', '120'], ['round pi to 4 decimal places', '3927/1250'], ['sqrt(2) as a decimal', '1.41421356237'], ['cube root of 27', '3'], ['\\frac{1}{2}+\\frac{1}{3}', '5/6'],
  ['differentiate it', '2*x + 4'], ['12 and 10', '8'], ['area under x^2 from 0 to 3', '9'],
  ['limit of sin(x)/x as x approaches 0', '1'], ['limit as x goes to infinity of (1+1/x)^x', 'e'], ['limit of 1/x as x approaches 0 from the left', '-inf'], ['maclaurin series of cos x to order 4', 'x^4/24 - x^2/2 + 1'], ['taylor series of ln x around x = 1 to degree 2', 'x - (x  -  1)^2/2 - 1'], ['partial fractions of 1/(x^2-1)', '1/(2*(x  -  1)) - 1/(2*(x  +  1))'],
])('%s -> %s', (a, b) => expect(say(a)).toBe(b)))
describe('intents', () => {
  it('settings', () => { expect(ask('use degrees', ctx).intent).toMatchObject({ op: 'setting', value: 'deg' }); expect(ask('switch to light mode', ctx).intent).toMatchObject({ key: 'theme', value: 'light' }) })
  it('3D', () => expect(ask('plot x^2 + y^2', ctx).graph?.three).toBe(true))
  it('says what is planned', () => expect(ask('Thevenin equivalent of the circuit', ctx).intent.op).toBe('unsupported'))
  it('refuses nonsense instead of guessing', () => { expect(() => ask('what is the meaning of life', ctx)).toThrow(/understand/); expect(() => ask('determinant', { ...ctx, matrices: [], lastMatrix: undefined })).toThrow(/Which matrix/) })
  it('derivative steps', () => expect(ask('differentiate x sin x', ctx).steps!.map(s => s.title).join()).toMatch(/Product rule/))
})
describe('units', () => {
  it('exact conversions', () => { expect(convert(Q.of(1), 'in', 'cm').toString()).toBe('127/50'); expect(convert(Q.of(212), 'F', 'C').toString()).toBe('100'); expect(convert(Q.of(-40), 'C', 'F').toString()).toBe('-40'); expect(convert(Q.of(1), 'atm', 'psi').toNumber()).toBeCloseTo(14.6959487755142, 10); expect(convert(Q.of(1), 'hp', 'W').toNumber()).toBeCloseTo(745.699871582270, 9) })
  it('refuses mixed dimensions', () => expect(() => convert(Q.of(1), 'kg', 'm')).toThrow(/different/))
  it('finds names', () => expect(findUnit('feet')?.id).toBe('ft'))
})

it.each([['plot the circle x^2+y^2=9', 'x^2+y^2=9'], ['draw the line y = 2x', 'y=2x'], ['graph the function sin x', 'sinx']])('%s leaves the noun out', (q, want) => {
  expect(ask(q, ctx).graph!.items[0].replace(/[\s()]/g, '')).toBe(want)
})
