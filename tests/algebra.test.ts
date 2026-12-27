import { describe, expect, it } from 'vitest'
import { digits, ev, scope, value } from './helpers'
import { latexToText } from '../src/engine/latexInput'
import { evaluate } from '../src/engine/evaluate'

const exact = (cases: [string, string][], s = scope()) => it.each(cases)('%s -> %s', (a, b) => expect(ev(a, s)).toBe(b))
describe('algebra', () => exact([
  ['x+x', '2*x'], ['2(x+1)-2x', '2'], ['x*x^2', 'x^3'], ['expand((x+1)^3)', 'x^3 + 3*x^2 + 3*x + 1'], ['factor(x^2-5x+6)', '(x - 3)*(x - 2)'], ['factor(x^4-1)', '(x - 1)*(x + 1)*(x^2 + 1)'],
  ['factor(x^4+4)', '(x^2 - 2*x + 2)*(x^2 + 2*x + 2)'], ['factor(6x^2+x-2)', '(2*x - 1)*(3*x + 2)'], ['simplify((x^2-1)/(x-1))', 'x + 1'], ['simplify(sin(x)^2+cos(x)^2)', '1'], ['sqrt(x^2)', 'abs(x)'], ['factor(a^2-b^2)', '(a - b)*(a + b)'],
]))
describe('solving', () => {
  exact([
    ['solve(2x+3=7,x)', '{x = 2}'], ['solve(x^2=2,x)', '{x = -sqrt(2), x = sqrt(2)}'], ['solve(x^2+1=0,x)', '{x = -i, x = i}'], ['solve(x^3-6x^2+11x-6=0,x)', '{x = 1, x = 2, x = 3}'], ['solve(x^4-5x^2+4=0)', '{x = -2, x = -1, x = 1, x = 2}'],
    ['solve(e^(2x)-3e^x+2=0,x)', '{x = 0, x = ln(2)}'], ['solve(ln(x)=2,x)', '{x = e^2}'], ['solve(abs(x-3)=5,x)', '{x = -2, x = 8}'], ['solve(sqrt(x+2)=x,x)', '{x = 2}'], ['solve(2^x=8,x)', '{x = 3}'], ['solve(1/x+1/(x+1)=3/2,x)', '{x = -2/3, x = 1}'],
    ['solve(a*x+b=0,x)', '{x = -b/a}'], ['solve(x^2-4>0,x)', 'x < -2 or x > 2'], ['solve(x^2-4<=0,x)', '-2 <= x and x <= 2'], ['solve((x-1)/(x+2)>=0,x)', 'x < -2 or x >= 1'], ['solve(x^2<0)', '{}'], ['solve((x-1)^2>0)', 'x < 1 or x > 1'],
    ['solve({x+y=3,x-y=1},{x,y})', '{x = 2, y = 1}'], ['solve({x+y=3,2x+2y=6},{x,y})', '{x = -y + 3, y = y}'], ['solve({x+y=3,x+y=4},{x,y})', '{}'],
  ])
  it('degrees', () => expect(ev('solve(sin(x)=1/2,x)', scope({ angle: 'deg' }))).toBe('{x = 30, x = 150}'))
  it('numeric', () => { expect(ev('nsolve(cos(x)=x,x,1)')).toBe('0.739085133215'); const r = evaluate('solve(cos(x)=x,x)', scope()); expect(r.status).toBe('numerical'); expect(r.main.text).toContain('0.739085133215') })
  it('quintic roots satisfy the equation', () => expect(ev('solve(x^5-x-1=0,x)')).toContain('1.16730397826'))
})
describe('calculus', () => {
  exact([
    ['diff(x^3,x)', '3*x^2'], ['diff(sin(x)*x,x)', 'x*cos(x) + sin(x)'], ['diff(e^(x^2),x)', '2*x*e^(x^2)'], ['diff(x^4,x,2)', '12*x^2'], ['diffat(x^2,x,3)', '6'], ['integral(x^2,x,0,3)', '9'], ['integral(sin(x),x)', '-cos(x)'], ['integral(1/x,x,1,e)', '1'],
    ['integral(1/(1+x^2),x,0,1)', 'pi/4'], ['integral(x*e^x,x,0,1)', '1'], ['integral(sqrt(1-x^2),x,-1,1) = pi/2', 'true'], ['sum(k^2,k,1,10)', '385'], ['prod(k,k,1,5)', '120'], ['sum(1/2^k,k,1,10)', '1023/1024'],
  ])
  it('numerical integrals', () => { expect(value('integral(e^(-x^2),x,-inf,inf)')).toBeCloseTo(Math.sqrt(Math.PI), 10); expect(value('integral(sin(x)/x,x,1,2)')).toBeCloseTo(0.659329906435512, 11) })
  it('detects divergence and corners', () => { expect(() => ev('integral(1/x,x,0,1)')).toThrow(/converge/); expect(() => ev('integral(1/x^2,x,-1,1)')).toThrow(/converge/); expect(() => ev('diffat(abs(x),x,0)')).toThrow(/does not exist/) })
  it.each(['x^2*sin(x)', 'ln(x)', 'x*ln(x)', '1/(x^2+2x+5)', '(3x+1)/(x^2-4)', 'e^(2x)*cos(3x)', 'x*sqrt(1+x^2)', 'sin(x)^2', 'x^3*e^(-x)', 'tan(x)', 'cos(x)*sin(x)^3'])('antiderivative of %s is verified', f => { const F = evaluate(`integral(${f},x)`, scope()).store; expect(value(`diffat(${F},x,1.3)-(${f.replace(/x/g, '(1.3)')})`)).toBeCloseTo(0, 9) })
})
describe('statistics', () => {
  exact([['mean({2,4,9})', '5'], ['median(1,3,2,10)', '5/2'], ['mode({1,2,2,3})', '{2}'], ['variance({1,2,3,4})', '5/4'], ['sstdev({2,4,4,4,5,5,7,9})', '4*sqrt(14)/7'], ['binompdf(3,10,0.5)', '15/128'], ['binomcdf(10,10,0.3)', '1']])
  it('normal distribution', () => { expect(value('normcdf(-1.96,1.96)')).toBeCloseTo(0.950004209703559, 12); expect(value('invnorm(0.975)')).toBeCloseTo(1.95996398454005, 11); expect(value('poissoncdf(2,3)')).toBeCloseTo(0.42319008112684, 11) })
})
describe('LaTeX', () => {
  it.each([
    ['\\frac{1}{2}+\\frac13', '5/6'], ['2\\frac{1}{3}', '7/3'], ['\\sqrt[3]{-8}', '-2'], ['\\sin^{2}\\left(\\frac{\\pi}{4}\\right)', '1/2'], ['\\sin^{-1}(1)', 'pi/2'], ['\\log_{2}\\left(8\\right)', '3'], ['\\int_{0}^{3}x^{2}dx', '9'], ['\\int_0^1 x\\differentialD x', '1/2'],
    ['\\sum_{k=1}^{10}k^2', '385'], ['\\frac{d}{dx}x^{3}', '3*x^2'], ['\\left|-3\\right|', '3'], ['\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}^{-1}', '[-2, 1; 3/2, -1/2]'], ['\\binom{5}{2}', '10'], ['0.\\overline{3}', '1/3'], ['\\exponentialE^{\\imaginaryI\\pi}', '-1'], ['5!', '120'], ['3\\times10^{2}', '300'], ['\\begin{vmatrix}1&2\\\\3&4\\end{vmatrix}', '-2'], ['\\left.\\frac{d}{dx}\\left(x^2\\right)\\right|_{x=3}', '6'],
  ])('%s', (a, b) => expect(ev(a.replace(/^/, a.includes('\\') ? '' : ''))).toBe(b))
  it('empty boxes are reported', () => expect(() => latexToText('\\frac{1}{\\placeholder{}}')).toThrow(/Fill in/))
})
describe('text output parses back to the same value', () => it.each(['(1+sqrt(5))/2', '-x^2+3x/2', '1/(x*y)', '(x+1)^(y-1)', '2^(1/3)', '-(x+1)', 'e^(-x)', 'x/(y/z)', '(-2)^x', '{x<0: -x, x}', 'x and y', '[1,x;1/2,3]', '3!', '(x+1)!'])('%s', t => { const a = evaluate(t, scope()); expect(evaluate(a.store, scope()).store).toBe(a.store) }))
it('digits helper', () => expect(digits('1/3', 5)).toBe('0.33333'))
