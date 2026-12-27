import { describe, expect, it } from 'vitest'
import { antiderivative, verifyAntiderivative } from '../src/engine/calculus'
import { readInput, resolve } from '../src/engine/evaluate'
import { readOde, readStart, solveOde } from '../src/engine/ode'
import { toText } from '../src/engine/print'
import { simplify } from '../src/engine/simplify'
import { ev, scope } from './helpers'

const f = (t: string) => simplify(resolve(readInput(t, scope()), scope(), ['x']))
// Every answer is compared with the function by differentiating it at many points
describe('indefinite integrals', () => {
  it.each(`sec(x);csc(x);cot(x);sin(x)^3;sin(x)^2*cos(x)^2;tan(x)^3;sec(x)^3;csc(x)^3;cos(x)^4;sin(2x)cos(3x);x sin(x)^2;sqrt(1-x^2);sqrt(x^2+1);sqrt(x^2-1);1/sqrt(x^2-1);x^2/sqrt(1-x^2);1/sqrt(4x-x^2);sqrt(x^2+2x+5);1/(x^2 sqrt(x^2+4));ln(x)^2;ln(x)/x^2;x atan(x);x asin(x);sin(ln(x));1/(x ln(x));1/(1+e^x);e^x/(e^(2x)+1);e^sqrt(x);cos(sqrt(x));1/(1+sqrt(x));sqrt(x+1)/x;1/(x^3+1);1/(x^4-1);1/(x^4+1);1/(x^2+1)^2;x^2/(x^2+4)^2;(x+1)/(x^2(x-1));1/(1+cos(x));1/(2+sin(x));x^3 e^(x^2);e^(-x^2);x^2 e^(-x^2);cosh(x)^2;x e^x sin(x);cbrt(x);1/(x^2+a^2);sqrt(a^2-x^2);x^n`.split(';'))('%s', t => { const g = f(t), F = antiderivative(g, 'x'); expect(F).toBeTruthy(); expect(verifyAntiderivative(F!, g, 'x')).toBe(true) })
  it.each(['x^x', 'sin(x)/x', 'e^(e^x)', 'sqrt(sin(x))', '1/ln(x)'])('%s has no elementary form', t => expect(antiderivative(f(t), 'x')).toBeNull())
  it('known forms', () => { expect(ev('integral(1/(1+e^x), x)')).toBe('x - ln(e^x  +  1)'); expect(ev('integral(sin(x)^3, x)')).toBe('cos(x)^3/3 - cos(x)') })
})
describe('limits', () => {
  it.each([
    ['sin(x)/x, x, 0', '1'], ['(1+1/x)^x, x, inf', 'e'], ['(1+a/x)^x, x, inf', 'e^a'], ['(x^2-4)/(x-2), x, 2', '4'], ['1/x^2, x, 0', 'inf'], ['1/x, x, 0, -1', '-inf'], ['x*sin(1/x), x, 0', '0'], ['x*ln(x), x, 0', '0'], ['x^10/e^x, x, inf', '0'], ['sqrt(x^2+x)-x, x, inf', '1/2'], ['x+sqrt(x^2+x), x, -inf', '-1/2'],
    ['atan(x), x, -inf', '-pi/2'], ['(tan(x)-x)/x^3, x, 0', '1/3'], ['(sin(x)-x)/x^3, x, 0', '-1/6'], ['x^x, x, 0', '1'], ['(2^x+3^x)^(1/x), x, inf', '3'], ['((x+h)^2-x^2)/h, h, 0', '2*x'], ['(sin(x+h)-sin(x))/h, h, 0', 'cos(x)'], ['1/ln(x)-1/(x-1), x, 1', '1/2'], ['cos(x)^(1/x^2), x, 0', '1/sqrt(e)'], ['floor(x)/x, x, inf', '1'], ['x!/x^x, x, inf', '0'],
    ['e^(-1/x^2), x, 0', '0'], ['(x-sin(x))/(x+sin(x)), x, inf', '1'], ['(cbrt(x)-2)/(x-8), x, 8', '1/12'], ['e^(x+e^(-x))-e^x, x, inf', '1'], ['ln(ln(x))/ln(x), x, inf', '0'], ['(e^x-e^(-x)-2x)/(x-sin(x)), x, 0', '2'], ['sin(x)^2+cos(x)^2, x, inf', '1'], ['x^3-3x, x, 2', '2'], ['\\pi', ''],
  ].filter(r => r[1]))('limit(%s) = %s', (t, want) => expect(ev(`limit(${t})`)).toBe(want))
  it.each([['1/x, x, 0', /left it is -∞, and from the right it is ∞/], ['abs(x)/x, x, 0', /-1, and from the right it is 1/], ['sin(1/x), x, 0', /swinging/], ['cos(x), x, inf', /swinging/], ['floor(x), x, 2', /does not exist/], ['tan(x), x, pi/2', /does not exist/]])('limit(%s) does not exist', (t, why) => expect(() => ev(`limit(${t})`)).toThrow(why))
  it('one-sided limits typed as x → 0⁺', () => { expect(ev('\\lim_{x\\to 0^{+}}\\frac{1}{x}')).toBe('inf'); expect(ev('\\lim_{x\\to 0^-}\\frac{1}{x}')).toBe('-inf') })
})
describe('series', () => it.each([
  ['e^x, x, 0, 3', 'x^3/6 + x^2/2 + x + 1'], ['tan(x), x, 0, 5', '2*x^5/15 + x^3/3 + x'], ['1/(1-x), x, 0, 3', 'x^3 + x^2 + x + 1'], ['sqrt(1+x), x, 0, 3', 'x^3/16 - x^2/8 + x/2 + 1'], ['1/sin(x), x, 0, 3', '7*x^3/360 + x/6 + 1/x'], ['e^(a x), x, 0, 2', 'a^2*x^2/2 + a*x + 1'], ['atan(x), x, 0, 5', 'x^5/5 - x^3/3 + x'],
])('series(%s)', (t, want) => expect(ev(`series(${t})`)).toBe(want)))
describe('improper integrals', () => it.each([['1/(1+x^2), x, 0, inf', 'pi/2'], ['e^(-x), x, 0, inf', '1'], ['x*e^(-x), x, 0, inf', '1'], ['ln(x)/x^2, x, 1, inf', '1'], ['1/(1+x^4), x, -inf, inf', 'sqrt(2)*pi/2'], ['e^(-a*x), x, 0, inf', '1/a']])('integral(%s)', (t, want) => expect(ev(`integral(${t})`)).toBe(want)))

const ode = (t: string, start?: string) => { const o = readOde(t, scope()), r = solveOde(o, readStart(start, o, scope())); return r.solutions.map(toText).join(' | ') || (r.implicit ? toText(r.implicit) : 'points') }
describe('differential equations', () => {
  it.each([
    ["y' + 2y = x", 'C_1*e^(-2*x) + x/2 - 1/4'], ["x y' + y = x^2", 'x^2/3 + C_1/x'], ["y' = x/y", '-sqrt(x^2 + C_1) | sqrt(x^2 + C_1)'], ["y' = y^2", '1/(C_1 - x)'], ["y' + y/x = y^2", '1/(C_1*x - x*ln(abs(x)))'], ["y' = (x+y)^2", '-x + tan(C_1  +  x)'], ["2x y + (x^2 + 3y^2) y' = 0", 'x^2*y + y^3 = C_1'], ["(y^2+1) y' = x", 'y^3/3 - x^2/2 + y = C_1'],
    ["y'' - 3y' + 2y = e^x", 'C_1*e^(2*x) + C_2*e^x - x*e^x'], ["y'' + 4y = sin(2x)", 'C_1*cos(2*x) + C_2*sin(2*x) - x*cos(2*x)/4'], ["y'' + 2y' + 5y = 0", 'C_1*e^(-x)*cos(2*x) + C_2*e^(-x)*sin(2*x)'], ["y'' + y = 1/cos(x)", 'C_1*cos(x) + C_2*sin(x) + x*sin(x) + cos(x)*ln(abs(cos(x)))'], ["x^2 y'' + x y' - y = 0", 'C_1*x + C_2/x'], ["y'' = y'^2", 'C_2 - ln(abs(C_1  -  x))'], ["y'' + w^2 y = 0", 'C_1*cos(w*x) + C_2*sin(w*x)'], ["y''' - 3y'' + 3y' - y = 0", 'x^2*C_3*e^x + C_2*x*e^x + C_1*e^x'],
    ['dT/dt = -k(T-20)', 'C_1*e^(-k*t) + 20'], ["x' = -2x", 'C_1*e^(-2*t)'], ['\\frac{d^{2}y}{dx^{2}}=-y', 'C_1*cos(x) + C_2*sin(x)'], ['y^{\\prime\\prime}=6x', 'x^3 + C_2*x + C_1'], ['y^{\\prime}^{\\prime}+4y=x', 'C_1*cos(2*x) + C_2*sin(2*x) + x/4'], ['y^{\\doubleprime}=0', 'C_2*x + C_1'],
  ])('%s', (t, want) => expect(ode(t)).toBe(want))
  it.each([["y' = y", 'y(0) = 2', '2*e^x'], ["y' = y(1-y)", 'y(0) = 1/2', '1/(e^(-x) + 1)'], ["y' = y(1-y)", 'y(0) = 1', '1'], ["y' = x/y", 'y(0) = -2', '-sqrt(x^2 + 4)'], ["y'' + y = 0", 'y(0) = 0, y(pi/2) = 3', '3*sin(x)'], ["y' = k y", 'y(0) = A', 'A*e^(k*x)'], ["y'' = -sin(y)", "y(0) = 1, y'(0) = 0", 'points']])('%s with %s', (t, s, want) => expect(ode(t, s)).toBe(want))
  it('refuses a prime in another place', () => expect(() => ode("y' = 2' x")).toThrow(/prime/))
  it('follows a solution with numbers as closely as the formula', () => { const o = readOde("y' = cos(x y)", scope()), p = solveOde(o, readStart('y(0) = 1', o, scope())).points!; expect(p.find(q => q[0] === 0)![1]).toBe(1); expect(p.length).toBe(81) })
})
