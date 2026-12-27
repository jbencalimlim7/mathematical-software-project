import { describe, expect, it } from 'vitest'
import { along, cabs, cmul, compileC, csub, laurent, polar, winding, type Z, zeros } from '../src/engine/complex/plane'
import { emptyScope, readInput, resolve } from '../src/engine/evaluate'
import { evalC } from '../src/engine/evalnum'
import { C } from '../src/engine/numeric'
import { solveNumerical } from '../src/engine/numerical'
import { type Fields, filled, topicOf } from '../src/engine/numerical/topics'
import type { TopicId } from '../src/engine/numerical/types'
import { interpret } from '../src/nl/interpret'

const s = emptyScope(), ask = (topic: TopicId, f: Fields) => solveNumerical({ topic, fields: filled(topicOf(topic), f) }, s), fn = (t: string) => compileC(resolve(readInput(t, s), s, ['z']), 'z')
const kinds = (f: string, R = '10') => Object.fromEntries(ask('csingular', { f, R }).tables.flatMap(t => t.rows.map(r => [r[0], [r[1], r[2]]]))), PTS: Z[] = [[0.3, 0.7], [-1.2, 0.4], [-0.5, -1.6], [2.1, -0.3]]
describe('complex numbers', () => {
  it('agrees with the exact engine', () => {
    for (const t of ['exp(z)', 'ln(z)', 'sqrt(z)', 'sin(z)', 'cos(z)', 'tan(z)', 'sinh(z)', 'cosh(z)', 'tanh(z)', 'asin(z)', 'acos(z)', 'atan(z)', 'asinh(z)', 'acosh(z)', 'atanh(z)', 'gamma(z)', 'z^3', 'z^(1/3)', 'z^z', '1/(z^2+1)', 'conj(z)', 'abs(z)', 'arg(z)']) {
      const e = resolve(readInput(t, s), s, ['z']), f = compileC(e, 'z'); for (const p of PTS) { const w = evalC(e, new Map([['z', C.of(p[0], p[1])]])), v = f(p); expect(cabs([v[0] - w.re.toNumber(), v[1] - w.im.toNumber()]), `${t} at ${p}`).toBeLessThan(1e-9 * Math.max(1, cabs(v))) }
    }
  })
  it('integrals, coefficients, turns and zeros', () => {
    const one = along(t => cmul([Math.cos(t), -Math.sin(t)], [-Math.sin(t), Math.cos(t)]), 0, 2 * Math.PI).v; expect(cabs(csub(one, [0, 2 * Math.PI]))).toBeLessThan(1e-12)
    const l = laurent(fn('exp(z)'), [0, 0], 1, 6); let g = 1; for (let k = 0; k < 9; k++) { g *= k || 1; expect(l.c(k)[0]).toBeCloseTo(1 / g, 12) }
    expect(winding(fn('z^3*(z-5)'), t => polar(1, 2 * Math.PI * t))).toBe(3); expect(winding(fn('1/z^2'), t => polar(1, 2 * Math.PI * t))).toBe(-2); expect(winding(fn('z-1'), t => polar(1, 2 * Math.PI * t))).toBeNull()
    expect(zeros(fn('sin(z)'), [-7, -7, 7, 7])).toHaveLength(5); expect(zeros(fn('exp(1/z)'), [-1, -1, 1, 1])).toHaveLength(0); expect(zeros(fn('(z-1)^3'), [-2, -2, 2, 2])).toHaveLength(1)
  })
})
describe('singular places', () => {
  it('names the kind and the residue', () => {
    expect(kinds('e^z/(z^2 (z - 1))')).toEqual({ '0': ['Pole of order 2', '-2'], '1': ['Simple pole', 'e'] }); expect(kinds('sin(z)/z')).toEqual({ '0': ['Removable singularity', '0'] }); expect(kinds('e^(1/z)')).toEqual({ '0': ['Essential singularity', '1'] })
    expect(kinds('cot(z)/z^2', '1')).toEqual({ '0': ['Pole of order 3', '-1/3'] }); expect(kinds('ln(z)')).toEqual({ '0': ['Branch point', 'none'] }); expect(kinds('1/sin(1/z)')['0'][0]).toBe('Not isolated'); expect(kinds('z^2 + e^z')).toEqual({}); expect(kinds('gamma(z)', '2.5')['-2']).toEqual(['Simple pole', '0.5'])
  })
  it('refuses functions without a complex derivative', () => expect(() => ask('csingular', { f: 'conj(z)', R: '3' })).toThrow(/no complex derivative/))
})
describe('derivatives', () => {
  it('Cauchy and Riemann', () => { for (const f of ['e^z', 'z^3', '1/z', 'ln(z)', 'tan(z)']) expect(ask('cderiv', { method: 'parts', f }).ok, f).toBe(true); for (const f of ['conj(z)', 'z*conj(z)', 'abs(z)', 're(z)']) expect(ask('cderiv', { method: 'parts', f }).ok, f).toBe(false) })
  it('at a place', () => { expect(ask('cderiv', { method: 'at', f: 'z^3 + 2z', z: '1+i' }).answer).toContain('2+6i'); expect(ask('cderiv', { method: 'at', f: 'conj(z)', z: '1' }).ok).toBe(false); expect(ask('cderiv', { method: 'at', f: 'abs(z)^2', z: '0' }).ok).toBe(true); expect(ask('cderiv', { method: 'at', f: 'ln(z)', z: '-1' }).ok).toBe(false) })
  it('harmonic partners', () => { expect(ask('cderiv', { method: 'harmonic', u: 'e^x cos(y)' }).store).toBe('e^x*sin(y)'); expect(ask('cderiv', { method: 'harmonic', u: 'x^2 + y^2' }).ok).toBe(false) })
})
describe('series', () => {
  it('Taylor and Laurent', () => {
    const at = (f: Fields) => Object.fromEntries(ask('cseries', { n: '6', ring: '1', a: '0', ...f }).tables[0].rows.map(r => [r[0], r[1]])); expect(at({ f: '1/sin(z)' })).toMatchObject({ '-1': '1', '1': '1/6', '3': '7/360' }); expect(at({ f: '1/(z(z-1))' })).toMatchObject({ '-1': '-1', '0': '-1', '5': '-1' }); expect(at({ f: '1/(z(z-1))', ring: '2' })).toMatchObject({ '-2': '1', '-1': '0', '0': '0' })
    const r = (f: string, a = '0') => ask('cseries', { f, a, n: '4', ring: '1' }).facts[0].value; expect(r('1/(1+z^2)', '1')).toBe('1.414213562'); expect(r('e^z')).toBe('∞'); expect(r('ln(1+z)')).toBe('1')
  })
  it('refuses a ring with a cut', () => { expect(() => ask('cseries', { f: 'sqrt(z)', a: '0', n: '4', ring: '1' })).toThrow(/branch point/); expect(() => ask('cseries', { f: 'ln(z)', a: '1', n: '4', ring: '2' })).toThrow(/cut/) })
})
describe('integrals', () => {
  it('by the residue theorem', () => {
    const I = (f: Fields) => ask('contour', { method: 'circle', c: '0', r: '1', dir: 'against', ...f }); expect(I({ f: '1/z' }).store).toBe('2*pi*i'); expect(I({ f: '1/z', dir: 'with' }).store).toBe('-2*pi*i'); expect(I({ f: 'e^z' }).say).toMatch(/Cauchy/); expect(I({ f: 'sqrt(z)' }).say).toMatch(/cut/); expect(() => I({ f: '1/(z-1)' })).toThrow(/goes through/)
    expect(ask('contour', { method: 'curve', f: 'conj(z)', w: 'e^(i t)', from: '0', to: '2pi' }).say).toMatch(/depends on the path/)
  })
  it('real ones', () => {
    const v = (f: Fields) => ask('realint', f).store; expect(v({ method: 'line', f: '1/(x^4+1)', with: 'none' })).toBe('sqrt(2)*pi/2'); expect(v({ method: 'line', f: '1/(x^2+1)', with: 'cos', k: '1' })).toBe('pi/e'); expect(v({ method: 'line', f: '1/x', with: 'sin', k: '1' })).toBe('pi'); expect(v({ method: 'turn', g: '1/(5-4cos(t))^2' })).toBe('10*pi/27')
    expect(ask('realint', { method: 'line', f: '1/(x^3+1)', with: 'none' }).warnings.join()).toMatch(/principal value/); expect(() => ask('realint', { method: 'line', f: 'x', with: 'none' })).toThrow(/no value/); expect(() => ask('realint', { method: 'turn', g: '1/(1+cos(t))' })).toThrow(/no value/)
  })
})
it('zeros and Möbius maps', () => {
  expect(ask('czeros', { method: 'count', f: '(z^2+1)/(z-1/2)^3', c: '0', r: '2' }).answer).toBe('N-P=-1,\\quad N=2,\\;P=3'); expect(ask('czeros', { method: 'rouche', f: 'z^5+3z+1', g: '3z', c: '0', r: '1' }).store).toBe('1'); expect(ask('czeros', { method: 'max', f: 'z^2+z+1', c: '0', r: '1' }).answer).toContain('3')
  const m = ask('mobius', { method: 'three', p: '0, 1, inf', q: '-1, -i, 1', m: '0', r: '1' }); expect(m.answer).toBe('f(z)=\\frac{z-i}{z+i}'); expect(m.facts.some(f => f.value === 'the imaginary axis')).toBe(true); expect(() => ask('mobius', { method: 'given', a: '1', b: '2', c: '2', d: '4', m: '0', r: '1' })).toThrow(/one place/)
})
it('understands questions', () => {
  const q = (t: string) => { const a = interpret(t, { scope: s, matrices: [] }) as { topic?: string; fields?: Fields; workspace?: string }; return [a.topic ?? a.workspace, a.fields] }
  expect(q('open complex analysis')[0]).toBe('complex'); expect(q('residues of e^z/(z^2 + 1)')[0]).toBe('csingular'); expect(q('integrate 1/z around |z| = 1')).toMatchObject(['contour', { c: '0', r: '1' }]); expect(q('contour integral of 1/(z - 1) around |z - 1| = 2')).toMatchObject(['contour', { c: '1', r: '2' }]); expect(q('laurent series of 1/(z (z - 1)) around 0')[0]).toBe('cseries')
  expect(q('domain coloring of (z^2 - 1)/(z^2 + 1)')).toMatchObject(['cpicture', { method: 'color' }]); expect(q('is conj(z) analytic')).toMatchObject(['cderiv', { method: 'parts' }]); expect(q('harmonic conjugate of x^2 - y^2')[0]).toBe('cderiv'); expect(q('how many zeros does z^5 + 3z + 1 have in |z| < 1')).toMatchObject(['czeros', { r: '1' }]); expect(q('möbius map taking 0, 1, inf to -1, -i, 1')[0]).toBe('mobius')
})
