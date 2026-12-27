import { describe, expect, it } from 'vitest'
import { digits, ev, scope, value } from './helpers'
import { evaluate } from '../src/engine/evaluate'

const exact = (cases: [string, string][], s = scope()) => it.each(cases)('%s = %s', (a, b) => expect(ev(a, s)).toBe(b))

describe('arithmetic', () => exact([
  ['1+2*3', '7'], ['(1+2)*3', '9'], ['-2^2', '-4'], ['2^3^2', '512'], ['2^-1', '1/2'], ['0.1+0.2', '3/10'], ['1/3+1/6', '1/2'], ['2 1/3', '7/3'],
  ['-2 1/2', '-5/2'], ['0.(3)', '1/3'], ['0.1(6)', '1/6'], ['0.(9)', '1'], ['50%', '1/2'], ['200*15%', '30'], ['5!', '120'], ['7!!', '105'], ['8!!', '384'], ['0!', '1'],
  ['-7 mod 3', '2'], ['rem(-7,3)', '-1'], ['7.5 mod 2', '3/2'], ['|-5|', '5'], ['|2-|3-9||', '4'], ['2|-3|', '6'], ['1.5E3', '1500'], ['1/2/2', '1/4'], ['2(3+4)', '14'],
  ['round(2.675,2)', '67/25'], ['round(-2.5)', '-3'], ['trunc(-2.7)', '-2'], ['floor(-2.1)', '-3'], ['ceil(-2.1)', '-2'], ['roundsig(123456,3)', '123000'], ['floor(pi)', '3'],
  ['min(3,1,2)', '1'], ['max(sqrt(2),1.4)', 'sqrt(2)'], ['gcd(48,36,60)', '12'], ['lcm(4,6,10)', '60'], ['lcm(-4,6)', '12'], ['nCr(10,3)', '120'], ['nPr(10,3)', '720'], ['nCr(3,5)', '0'],
  ['factorint(1014)', '2*3*13^2'], ['isprime(97)', '1'], ['isprime(91)', '0'],
]))
describe('radicals', () => exact([
  ['sqrt(8)', '2*sqrt(2)'], ['sqrt(2)*sqrt(3)', 'sqrt(6)'], ['1/sqrt(2)', 'sqrt(2)/2'], ['sqrt(2)*sqrt(8)', '4'], ['1/(1+sqrt(2))', '-1 + sqrt(2)'], ['(1+sqrt(2))^2', '3 + 2*sqrt(2)'],
  ['sqrt(3+2*sqrt(2))', '1 + sqrt(2)'], ['sqrt(2)+sqrt(3)-sqrt(5+2*sqrt(6))', '0'], ['cbrt(-8)', '-2'], ['root(-32,5)', '-2'], ['27^(2/3)', '9'], ['(1+sqrt(5))/2', '(1 + sqrt(5))/2'], ['phi^2-phi', '1'],
  ['sqrt(1/4)', '1/2'], ['4^(3/2)', '8'],
]))
describe('trigonometry', () => {
  exact([['sin(pi/6)', '1/2'], ['cos(pi/4)', 'sqrt(2)/2'], ['tan(pi/3)', 'sqrt(3)'], ['sin(pi)', '0'], ['cos(5pi/3)', '1/2'], ['sin(7pi/6)', '-1/2'], ['asin(1/2)', 'pi/6'], ['acos(-1/2)', '2*pi/3'], ['atan(1)', 'pi/4'], ['atan(-sqrt(3))', '-pi/3'], ['sin^-1(1)', 'pi/2'], ['sin(asin(0.3))', '3/10'], ['cos(pi/5)', '(1 + sqrt(5))/4'], ['sec(pi/3)', '2'], ['cot(pi/2)', '0'], ['acosh(1)', '0'], ['sinh(0)', '0']])
  exact([['sin(30)', '1/2'], ['cos 60', '1/2'], ['tan(45)', '1'], ['asin(1)', '90'], ['acos(0.5)', '60'], ['sin(30°)', '1/2'], ['atan2(1,-1)', '135'], ['sin(12°)^2+cos(12)^2 = 1', 'true']], scope({ angle: 'deg' }))
  exact([['sin(100)', '1'], ['atan(1)', '50']], scope({ angle: 'grad' }))
  it('degree sign in radian mode', () => expect(ev('sin(30°)')).toBe('1/2'))
  it('tan 90° is an error', () => expect(() => ev('tan(90)', scope({ angle: 'deg' }))).toThrow(/undefined/))
})
describe('logs and exponentials', () => exact([['log(1000)', '3'], ['log(8,2)', '3'], ['log_2(8)', '3'], ['log(8,4)', '3/2'], ['log(0.001)', '-3'], ['ln(e^3)', '3'], ['e^(ln(5))', '5'], ['ln(1)', '0'], ['ln(8)-3ln(2)', '0'], ['exp(0)', '1'], ['ln(sqrt(e))', '1/2']]))
describe('complex numbers', () => {
  exact([['i^2', '-1'], ['sqrt(-4)', '2*i'], ['(1+2i)*(3-i)', '5 + 5*i'], ['(1+2i)/(3+4i)', '(11 + 2*i)/25'], ['conj(3+4i)', '3 - 4*i'], ['abs(3+4i)', '5'], ['e^(i*pi)', '-1'], ['e^(i*pi)+1', '0'], ['(1+i)^8', '16'], ['re(3+4i)', '3'], ['im(3+4i)', '4'], ['arg(1+i)', 'pi/4'], ['arg(-1)', 'pi'], ['i^i = e^(-pi/2)', 'true'], ['ln(-1)', 'pi*i']])
  it('polar input in degrees', () => expect(ev('2∠60', scope({ angle: 'deg' }))).toBe('1 + sqrt(3)*i'))
  it('de Moivre', () => expect(ev('(cos(pi/7)+i*sin(pi/7))^7 = -1')).toBe('true'))
  it('polar form', () => { const r = evaluate('1+i', scope({ angle: 'deg' })); expect(r.forms.find(f => f.label === 'Polar')!.text).toBe('1.41421356237∠45') })
})
describe('number bases', () => exact([['0xFF', '255'], ['0b1011+0o17', '26'], ['12 and 10', '8'], ['12 or 3', '15'], ['xor(5,1)', '4'], ['5 xor 1', '4'], ['not 5', '-6'], ['xnor(5,1)', '-5']]))
describe('special functions', () => {
  exact([['gamma(5)', '24'], ['gamma(1/2)', 'sqrt(pi)'], ['gamma(-1/2)', '-2*sqrt(pi)'], ['beta(2,3)', '1/12'], ['beta(1/2,1/2)', 'pi']])
  it('erf, erfc, gamma reference values', () => {
    expect(digits('erf(1)', 25)).toBe('0.8427007929497148693412206')
    expect(digits('erfc(10)', 15)).toBe('2.08848758376254e-45')
    expect(digits('gamma(1/3)', 25)).toBe('2.678938534707747633655693')
    expect(digits('gamma(1+i)', 12)).toBe('0.498015668118-0.154949828302*i')
  })
})
describe('arbitrary precision', () => {
  it('constants', () => {
    expect(digits('pi', 50)).toBe('3.1415926535897932384626433832795028841971693993751')
    expect(digits('e', 40)).toBe('2.718281828459045235360287471352662497757')
    expect(digits('eulergamma', 40)).toBe('0.5772156649015328606065120900824024310422')
    expect(digits('catalan', 40)).toBe('0.9159655941772190150546035149323841107741')
    expect(digits('apery', 40)).toBe('1.202056903159594285399738161511449990765')
  })
  it('survives cancellation', () => { expect(digits('sqrt(10^40+1)-10^20', 10)).toBe('5e-21'); expect(value('(1-cos(10^-12))/10^-24')).toBeCloseTo(0.5, 10) })
  it('huge arguments', () => { expect(digits('sin(10^22)', 15)).toBe('-0.852200849767189'); expect(digits('9^9^9', 6)).toBe('4.28125e369693099') })
  it('large integers are exact', () => { expect(ev('2^100')).toBe('1267650600228229401496703205376'); expect(evaluate('100!', scope()).store).toHaveLength(158); expect(ev('100!/98!')).toBe('9900') })
})
describe('errors are clear', () => it.each([
  ['1/0', /zero/], ['ln(0)', /undefined/], ['0^0', /undefined/], ['2+', /too early/], ['(1+2', /\)/], ['1+2)', /extra/], ['', /Type/], ['sin()', /argument/], ['2 3', /operator/], ['*3', /missing before/],
  ['(-3)!', /negative/], ['gamma(0)', /poles/], ['5 mod 0', /zero/], ['3 # 4', /character/], ['wibble+1', /name/], ['foo(2', /./], ['[1,2;3]', /same number/], ['atanh(1)', /undefined/], ['1/(1-0.(9))', /zero/],
])('%s', (a, re) => expect(() => ev(a)).toThrow(re)))
describe('definitions', () => {
  it('assigns values and functions', () => {
    expect(evaluate('a = 5', scope()).assign).toEqual({ name: 'a', params: null, text: '5' })
    expect(evaluate('5 -> speed', scope()).assign?.name).toBe('speed')
    const f = evaluate('f(x) = x^2+1', scope()).assign!
    expect(ev('f(3)+f(a)', scope({}, { fns: { f: { params: ['x'], body: f.text } }, vars: { a: '2' } }))).toBe('15')
  })
  it('bound variables are not replaced', () => expect(ev('sum(k,k,1,4)+k', scope({}, { vars: { k: '100' } }))).toBe('110'))
  it('rejects reserved names and self reference', () => { expect(() => ev('pi := 3')).toThrow(/constant/); expect(() => ev('f(x) := f(x)+1')).toThrow(/itself/) })
  it('keeps the approximate mark through storage', () => { const r = evaluate('approx(sqrt(2))', scope()); expect(r.status).toBe('approximate'); expect(evaluate('Ans*2', scope({}, { vars: { Ans: r.store } })).status).toBe('approximate') })
})
describe('formats', () => {
  it('fix, sci, eng', () => { expect(digits('2/3', 0, scope({ notation: 'fix', places: 3 }))).toBe('0.667'); expect(digits('12345', 0, scope({ notation: 'sci', places: 3 }))).toBe('1.23e4'); expect(digits('12345678', 0, scope({ notation: 'eng' }))).toBe('12.345678e6') })
  it('fraction forms', () => { const f = Object.fromEntries(evaluate('22/7', scope()).forms.map(x => [x.label, x.text])); expect(f['Mixed number']).toBe('3 1/7'); expect(f['Recurring decimal']).toBe('3.(142857)') })
  it('degrees, minutes, seconds', () => { expect(ev("12°30'", scope({ angle: 'deg' }))).toBe('25/2'); expect(evaluate('12.5042', scope()).forms.find(x => x.label.startsWith('Degrees'))!.text).toBe('12°30\'15.12"') })
})
