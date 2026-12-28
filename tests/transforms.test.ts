import { describe, expect, it } from 'vitest'
import { quad } from '../src/engine/calculus'
import { compileC } from '../src/engine/complex/plane'
import { emptyScope, readInput, resolve } from '../src/engine/evaluate'
import { solveNumerical } from '../src/engine/numerical'
import type { LaplaceId, NumAnswer } from '../src/engine/numerical/types'
import { toText } from '../src/engine/print'
import { curve } from '../src/engine/signals/formula'
import { lettersOf, valueOf, withLetters } from '../src/engine/signals/pieces'
import { simplify } from '../src/engine/simplify'
import { backExpr, laplace, unlaplace } from '../src/engine/transforms/laplace'
import { seqExpr, term, unz, ztransform } from '../src/engine/transforms/zeta'
import { interpret } from '../src/nl/interpret'

const S = { ...emptyScope(), fns: { u: { params: ['t'], body: 'heaviside(t)' }, delta: { params: ['t'], body: 'dirac(t)' }, step: { params: ['t'], body: 'heaviside(t)' } } }
const ask = (topic: LaplaceId, fields: Record<string, string>): NumAnswer => solveNumerical({ topic, fields }, emptyScope())
const read = (t: string, v: string) => simplify(resolve(readInput(t, S), S, [v]))
const tidy = (t: string) => t.replace(/\s+/g, '')
const L = (t: string, two = false) => { const e = read(t, 't'); return withLetters(lettersOf(e, 't'), () => { const r = laplace(e, 't', two)!; return { text: tidy(toText(simplify(r.e))), lo: r.lo, hi: r.hi } }) }
const B = (t: string, at: number | null = null) => { const e = read(t, 's'); return withLetters(lettersOf(e, 's'), () => tidy(toText(backExpr(unlaplace(e, at)!, at !== null)))) }
const Z = (t: string, two = false) => { const e = read(t, 'n'); return withLetters(lettersOf(e, 'n'), () => { const r = ztransform(e, two)!; return { text: tidy(toText(r.e)), lo: r.lo, hi: r.hi } }) }
const sum = (g: (x: number) => number, a: number, b: number) => { let v = 0; for (let x = a; x < b; x += 0.25) v += quad(g, x, x + 0.25, 1e-11).value; return v }

describe('Laplace transform', () => {
  it.each([['1', '1/s', 0], ['t^3', '6/s^4', 0], ['e^(-2t)', '1/(s+2)', -2], ['sin(3t)', '3/(s^2+9)', 0], ['cosh(2t)', 's/(s^2-4)', 2], ['delta(t)', '1', -Infinity], ['delta(t-2)', 'e^(-2*s)', -Infinity], ['u(t-3)', 'e^(-3*s)/s', 0], ['sqrt(t)', 'sqrt(pi)/(2*s^(3/2))', 0], ['1/sqrt(t)', 'sqrt(pi)/sqrt(s)', 0], ['sin(t)/t', 'atan(1/s)', 0]] as [string, string, number][])('%s', (f, F, lo) => { const r = L(f); expect(r.text).toBe(F); expect(r.lo).toBeCloseTo(lo, 9); expect(r.hi).toBe(Infinity) })
  // Every formula against its integral
  it.each(['t e^(-2t)', 'e^(-t) cos(3t)', 't^2 (u(t)-u(t-1))', '(t-2) u(t-2)', 'abs(t-1) e^(-t)', 'square(t)', 'abs(sin(t))', 'ln(t)', 'sqrt(t) e^(-t)', 'e^(-t^2)', 'erf(t)', '(1-e^(-t))/t', 'sin(t)^2', 't sin(2t)', 't^(3/2)', 'max(1-t,0)', 'e^(-1/t)/sqrt(t)'])('%s agrees with the integral', f => {
    const e = read(f, 't'), r = laplace(e, 't', false)!, g = curve(e, 't'), F = curve(r.e, 's')
    for (const s of [1.3, 2.7]) expect(sum(x => g([x, 0])[0] * Math.exp(-s * x), 0, 30)).toBeCloseTo(F([s, 0])[0], 5)
  })
  it('has a strip for two sides', () => { expect(L('e^(-t) u(t) - e^(2t) u(-t)', true)).toMatchObject({ lo: -1, hi: 2 }); expect(L('u(t)', true)).toMatchObject({ text: '1/s', lo: 0, hi: Infinity }); expect(L('-u(-t)', true)).toMatchObject({ text: '1/s', lo: -Infinity, hi: 0 }); expect(() => L('e^t', true)).toThrow(/two sides/) })
  it('is valid everywhere for a signal that ends', () => expect(L('u(t-1)-u(t-3)').lo).toBe(-Infinity))
  it.each([['1/(s(s+1))', '-e^(-t)+1'], ['1/(s^2+4)', 'sin(2*t)/2'], ['1/(s+2)^3', 't^2*e^(-2*t)/2'], ['a/(s(s+a))', '-e^(-a*t)+1'], ['s', "dirac(t)'"], ['e^(-sqrt(s))/s', 'erfc(1/(2*sqrt(t)))'], ['1/sqrt(s+2)', 'e^(-2*t)/(sqrt(pi)*sqrt(t))'], ['1/s^(3/2)', '2*sqrt(t)/sqrt(pi)']])('back from %s', (F, f) => { if (F === 's') expect(unlaplace(read(F, 's'))!.d).toHaveLength(1); else expect(B(F)).toBe(f) })
  it('goes there and back', () => { for (const f of ['t e^(-2t)', 'e^(-t) cos(3t)', '3 - 2 e^(-t) + t', 't sin(2t)', '(t-2) u(t-2)', 'e^(-t) (sin(t) + t cos(t))', 'u(t-1)-u(t-3)']) { const e = read(f, 't'), b = curve(backExpr(unlaplace(simplify(laplace(e, 't', false)!.e))!), 't'), g = curve(e, 't'); for (const x of [0.3, 1.7, 2.6, 4.1]) expect(b([x, 0])[0]).toBeCloseTo(g([x, 0])[0], 8) } })
  it('takes the side that the region asks for', () => { const v = (at: number) => curve(backExpr(unlaplace(read('1/((s+1)(s-2))', 's'), at)!, true), 't'), a = (t: number) => (Math.exp(2 * t) - Math.exp(-t)) / 3; expect(v(3)([1, 0])[0]).toBeCloseTo(a(1), 9); expect(v(3)([-1, 0])[0]).toBeCloseTo(0, 9); expect(v(-3)([-1, 0])[0]).toBeCloseTo(-a(-1), 9); expect(v(0)([1, 0])[0]).toBeCloseTo(-Math.exp(-1) / 3, 9); expect(v(0)([-1, 0])[0]).toBeCloseTo(-Math.exp(-2) / 3, 9) })
  it('finds no formula quickly for a function outside the rules', () => expect(unlaplace(read('1/cosh(s)', 's'))).toBeNull())
  it('uses numbers when no rule fits', () => { expect(ask('laplace', { method: 'back', F: '1/sqrt(s^2+1)' }).answer).toContain('0.76519'); expect(ask('laplace', { method: 'one', f: '1/(t+1)' }).answer).toContain('0.596347') })
  it('refuses a signal without a transform', () => { expect(() => ask('laplace', { method: 'one', f: 'e^(t^2)' })).toThrow(/grows faster/); expect(() => ask('laplace', { method: 'one', f: 'tan(t)' })).toThrow(/no value near t = 1\.5708/) })
  it('says when the final value theorem does not apply', () => { const v = (F: string) => ask('laplace', { method: 'back', F }).facts.find(q => q.name.startsWith('Final'))!; expect(v('1/(s(s+2))').tex).toContain('\\frac{1}{2}'); expect(v('1/(s^2+1)').value).toMatch(/does not apply/); expect(v('1/(s-1)').value).toMatch(/does not apply/) })
  it('draws the size on the imaginary axis', () => { const p = ask('laplace', { method: 'one', f: 'e^(-t)' }).plots[1].series[0].points; for (const [w, v] of [p[0], p[100], p[400]]) expect(v).toBeCloseTo(1 / Math.hypot(1, w), 6) })
})
describe('Z-transform', () => {
  it.each([['1', 'z/(z-1)', 1], ['n', 'z/(z-1)^2', 1], ['(1/2)^n', 'z/(z-1/2)', 0.5], ['a^n', 'z/(-a+z)', 1.3], ['delta(n-2)', '1/z^2', 0], ['u(n-3)', '1/(z^2*(z-1))', 1], ['cos(n)', '(z^2-z*cos(1))/(z^2-2*z*cos(1)+1)', 1]] as [string, string, number][])('%s', (x, X, lo) => { const r = Z(x); expect(r.text).toBe(X); expect(r.lo).toBeCloseTo(lo, 9) })
  it.each(['n^2 (1/3)^n', '(1/2)^n sin(pi n/4)', '(-1)^n n', '(1/2)^n u(n-2)', 'u(n)-u(n-4)', 'n u(n-2) - 3 u(n-5)', '3 delta(n-1) + 0.7^n', 'cos(pi n/3)^2'])('%s agrees with the sum', x => { const e = read(x, 'n'), X = compileC(ztransform(e)!.e, 'z'); for (const z of [1.9, -2.3]) { let v = 0; for (let k = 0; k < 90; k++) v += valueOf(term(e, k))[0] * z ** -k; expect(X([z, 0])[0]).toBeCloseTo(v, 8) } })
  it('has a ring for two sides', () => { expect(Z('(1/2)^abs(n)', true)).toMatchObject({ lo: 0.5, hi: 2 }); expect(Z('-(3^n) u(-n-1)', true)).toMatchObject({ text: 'z/(z-3)', lo: 0, hi: 3 }); expect(() => Z('1', true)).toThrow(/two sides/) })
  it.each(['z/(z-1/2)', '1/(z-2)', 'z^2/(z^2-z+1)', 'z(z+1)/(z-1)^3', 'z^(-2)/(1-z^(-1)/3)', 'z/(z^2-z-1)', 'z^2/(z^2+1/4)^2', 'z/(z^2-1.2z+0.72)', 'z^3/(z^3-z/2+1/5)', '(1+z^(-1))^3'])('back from %s', X => { const e = read(X, 'z'), q = unz(e)!, F = compileC(e, 'z'); let v = 0; for (let k = 0; k < 160; k++) v += valueOf(term(seqExpr(q), k))[0] * 3.1 ** -k; expect(v).toBeCloseTo(F([3.1, 0])[0], 6) })
  it('takes the side that the ring asks for', () => { const v = (size: number, k: number) => valueOf(term(seqExpr(unz(read('z/((z-1/2)(z-3))', 'z'), size)!, true), k))[0]; expect(v(1, 2)).toBeCloseTo(-0.1, 9); expect(v(1, -1)).toBeCloseTo(-2 / 15, 9); expect(v(5, 2)).toBeCloseTo(3.5, 9); expect(v(5, -1)).toBe(0); expect(v(0.1, 1)).toBe(0); expect(v(0.1, -1)).toBeCloseTo(0.8 - 2 / 15, 9) })
  it('reads a list', () => expect(ask('ztrans', { method: 'one', x: '1, 2, 3' }).store!.replace(/\s/g, '')).toBe('2/z+3/z^2+1'))
})
describe('equations', () => {
  it.each([["y'' + 3y' + 2y = e^(-t)", "y(0)=1, y'(0)=0"], ["y'' + 4y = u(t-2)", ''], ["y'' + 2y' + 5y = delta(t-1)", 'y(0)=1'], ["y'' + 9y = cos(3t)", ''], ["y' + a y = b", 'y(0)=c'], ["y''' - y = 0", 'y(0)=1'], ["x'' + 4x' + 4x = t", 'x(0)=2']])('%s is checked', (eq, start) => { const a = ask('solvewith', { method: 'ode', eq, start }); expect(a.proof?.tag).toBe('Checked'); expect(a.warnings).toEqual([]) })
  it('gives the right motion after a kick', () => { const f = curve(read(ask('solvewith', { method: 'ode', eq: "y'' + 2y' + 5y = delta(t-1)", start: '' }).store!, 't'), 't'); expect(f([0.9, 0])[0]).toBeCloseTo(0, 9); expect(f([2, 0])[0]).toBeCloseTo((Math.exp(-1) * Math.sin(2)) / 2, 9) })
  it('keeps starting values as letters when none are given and nothing drives the equation', () => expect(ask('solvewith', { method: 'ode', eq: "y'' + y = 0", start: '' }).answer).toMatch(/y_\{0\}.*\\cos/))
  it.each([['y(n) - y(n-1)/2 = u(n)', ''], ['y(n+2) = y(n+1) + y(n)', 'y(0)=0, y(1)=1'], ['y(n) + 0.5 y(n-1) = (1/3)^n', 'y(-1)=2'], ['y[n] = 0.5 y[n-1] + delta[n]', ''], ['a_n = 2 a_{n-1} + 1', 'a_0 = 1'], ['y(n+2) + y(n) = n', 'y(0)=1, y(1)=0'], ['y(n) - y(n-1) + y(n-2)/4 = 0', 'y(-1)=1, y(-2)=3']])('%s is checked against the rule', (rule, first) => { const a = ask('solvewith', { method: 'diff', rule, first }); expect(a.proof?.tag).toBe('Checked'); expect(a.warnings).toEqual([]) })
  it('says what is missing', () => { expect(() => ask('solvewith', { method: 'diff', rule: 'y(n) - y(n-2) = 1', first: 'y(0)=1' })).toThrow(/2 starting values/); expect(() => ask('solvewith', { method: 'diff', rule: 'y(n) = n y(n-1)', first: '' })).toThrow(/constant coefficients/); expect(() => ask('solvewith', { method: 'ode', eq: "y' + t y = 1", start: '' })).toThrow(/constant coefficients/); expect(() => ask('solvewith', { method: 'ode', eq: "y' + y = 1", start: 'y(1) = 2' })).toThrow(/at t = 0/) })
})
describe('systems', () => {
  const T = (f: Record<string, string>) => ask('transfer', f), gain = (a: NumAnswer) => a.plots.find(p => p.title.startsWith('Gain'))!.series[0].points
  it('comes from an equation', () => { const a = T({ method: 'ode', eq: "y'' + 2y' + 10y = 10x" }); expect(tidy(a.store!)).toBe('10/(s^2+2*s+10)'); expect(a.say).toMatch(/is stable/); for (const [w, v] of [gain(a)[0], gain(a)[200]]) expect(v).toBeCloseTo(20 * Math.log10(10 / Math.hypot(10 - w * w, 2 * w)), 8) })
  it('comes from a rule', () => { const a = T({ method: 'diff', rule: 'y(n) - 0.5 y(n-1) = x(n)' }); expect(tidy(a.store!)).toBe('2*z/(2*z-1)'); expect(gain(a)[400][1]).toBeCloseTo(2 / 3, 9) })
  it.each([['1/(s^2+s+1)', /is stable/], ['1/((s-1)(s+2))', /not stable/], ['1/s', /border/], ['1/s^2', /not stable/], ['1/(s^2+4)', /border/]])('judges %s', (H, say) => expect(T({ method: 's', H }).say).toMatch(say))
  it('warns about a hidden part', () => { expect(T({ method: 'ode', eq: "y'' + 3y' + 2y = x' + x" }).warnings[0]).toMatch(/cancels/); expect(T({ method: 'diff', rule: 'y(n) - 0.5 y(n-1) = x(n) - 0.5 x(n-1)' }).warnings[0]).toMatch(/cancels/) })
  it.each([[{ method: 'laws', f: 'e^(-t)', g: 'sin(2t)', a: '2' }, '8 of 8'], [{ method: 'laws', f: 't cos(t)', g: 't^2', a: '3' }, '8 of 8'], [{ method: 'zlaws', x1: '(1/2)^n', x2: 'n', a: '2', k: '3' }, '6 of 6']] as [Record<string, string>, string][])('the laws hold', (f, n) => expect(ask('laws', f).answer).toContain(n))
  it('has tables', () => { expect(ask('laws', { method: 'pairs' }).tables[0].rows).toHaveLength(25); expect(ask('laws', { method: 'zpairs' }).tables[0].rows).toHaveLength(16) })
})
describe('requests', () => {
  const q = (t: string) => { const r = interpret(t, { scope: emptyScope(), matrices: [] }) as never as { op: string; topic?: string; fields: Record<string, string>; id?: string }; return [r.topic ?? r.id ?? r.op, r.fields?.method, r.fields] as const }
  it.each([['Find the Laplace transform of t e^(-2t)', 'laplace', 'one'], ['inverse laplace of 1/(s^2+4)', 'laplace', 'back'], ['two-sided laplace transform of e^(-abs(t))', 'laplace', 'two'], ['Compute the inverse Z-transform of z/(z-1/2)', 'ztrans', 'back'], ['z-transform of (1/2)^n', 'ztrans', 'one'], ["solve y'' + 4y = 1 with y(0) = 1 using the Laplace transform", 'solvewith', 'ode'], ["Solve this differential equation using Laplace transforms: y'' + y = 0", 'solvewith', 'ode'], ['solve y(n) - 0.5 y(n-1) = u(n) using z transforms', 'solvewith', 'diff'], ["Find the transfer function of y'' + 3y' + 2y = x", 'transfer', 'ode'], ['poles and zeros of (s+1)/(s^2+4)', 'transfer', 's'], ['table of laplace transforms', 'laws', 'pairs']])('%s', (t, topic, method) => expect(q(t).slice(0, 2)).toEqual([topic, method]))
  it('takes the region', () => { expect(q('inverse Laplace transform of 1/((s+1)(s-2)) for -1 < Re(s) < 2')[2].region).toBe('0.5'); expect(q('inverse z transform of z/((z-1/2)(z-3)) for 0.5 < |z| < 3')[2].size).toBe('1.75') })
  it('leaves other requests alone', () => { expect(q('laplacian of x^2+y^2')[0]).toBe('field'); expect(q("y'' + y = 0")[0]).toBe('ode'); expect(q('zeros of x^2-4')[0]).toBe('evaluate') })
})
