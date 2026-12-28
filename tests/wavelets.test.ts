import { describe, expect, it } from 'vitest'
import { emptyScope } from '../src/engine/evaluate'
import { solveNumerical } from '../src/engine/numerical'
import type { NumAnswer, WaveletId } from '../src/engine/numerical/types'
import { noise } from '../src/engine/signals/read'
import { backward, bankOf, type Edge, forward, join2, shapes, split2, WAVELETS } from '../src/engine/wavelets/bank'
import { chirp, cwt, dct, dht, dst, idct, idht, idst, iwht, radon, unradon, wht } from '../src/engine/wavelets/more'
import { besselJ } from '../src/engine/wavelets/formula'
import { interpret } from '../src/nl/interpret'

const ask = (topic: WaveletId, fields: Record<string, string>): NumAnswer => solveNumerical({ topic, fields }, emptyScope())
const off = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.max(...Array.from(a, (v, i) => Math.abs(v - b[i])))
const plain = (a: NumAnswer) => a.store.replace(/\s/g, '')

describe('wavelet filters', () => {
  it.each(WAVELETS.map(w => w[0]))('%s is orthogonal, hides polynomials and comes back', id => {
    const b = bankOf(id), L = b.lo.length, x = noise(101, 1)
    for (let k = 0; k < L / 2; k++) expect(b.lo.reduce((s, v, i) => s + v * (b.lo[i + 2 * k] ?? 0), 0)).toBeCloseTo(k ? 0 : 1, 10)
    for (let p = 0; p < b.moments; p++) expect(Math.abs(b.hi.reduce((s, v, i) => s + v * (i / L) ** p, 0))).toBeLessThan(1e-10)
    for (const e of ['period', 'mirror', 'zero'] as Edge[]) expect(off(backward(forward(x, b, 4, e)), x)).toBeLessThan(1e-9)
  })
  it('matches the published filters', () => {
    expect(off(bankOf('db2').lo, [-0.12940952255126037, 0.22414386804201339, 0.8365163037378079, 0.48296291314453416])).toBeLessThan(1e-14)
    expect(off(bankOf('sym4').lo, [-0.07576571478927333, -0.02963552764599851, 0.49761866763201545, 0.8037387518059161, 0.29785779560527736, -0.09921954357684722, -0.012603967262037833, 0.0322231006040427])).toBeLessThan(1e-12)
    expect(off(bankOf('coif1').lo, [-0.015655728135791993, -0.07273261951252645, 0.3848648468648578, 0.8525720202116004, 0.3378976624574818, -0.07273261951252645])).toBeLessThan(1e-12)
  })
  it('keeps the energy, and the area of the scaling function is 1', () => { const s = shapes(bankOf('db3')); expect(s.phi.reduce((a, b) => a + b, 0) / 256).toBeCloseTo(1, 10); expect(s.psi.reduce((a, b) => a + b * b, 0) / 256).toBeCloseTo(1, 10) })
  it('splits a picture and joins it', () => { const p = Array.from({ length: 16 }, (_, i) => noise(16, 1, i + 1)), b = bankOf('db3'), q = join2(split2(p, b), b); p.forEach((r, i) => expect(off(r, q[i])).toBeLessThan(1e-12)) })
})
describe('transforms of lists', () => {
  const n = 37, x = noise(n, 1), slow = (g: (i: number, k: number) => number) => x.map((_, k) => x.reduce((s, v, i) => s + v * g(i, k), 0))
  it('agrees with plain sums', () => {
    expect(off(dct(x, false), slow((i, k) => Math.cos((Math.PI * (2 * i + 1) * k) / (2 * n))))).toBeLessThan(1e-11); expect(off(dst(x, false), slow((i, k) => Math.sin((Math.PI * (2 * i + 1) * (k + 1)) / (2 * n))))).toBeLessThan(1e-11)
    expect(off(dht(x, false), slow((i, k) => Math.cos((2 * Math.PI * i * k) / n) + Math.sin((2 * Math.PI * i * k) / n)))).toBeLessThan(1e-11)
  })
  it.each([true, false])('comes back, with energy kept: %s', e => { const y = noise(32, 1); expect(off(idct(dct(x, e), e), x)).toBeLessThan(1e-12); expect(off(idst(dst(x, e), e), x)).toBeLessThan(1e-12); expect(off(idht(dht(x, e), e), x)).toBeLessThan(1e-12); expect(off(iwht(wht(y, e), e), y)).toBeLessThan(1e-12) })
  it('evaluates X(z) on a spiral', () => { const X = chirp(x, 9, 0.95, 0.3, 1.01, 0.05); for (let k = 0; k < 9; k++) { let a = 0; x.forEach((v, i) => { a += v * (0.95 * 1.01 ** k) ** -i * Math.cos((0.3 + 0.05 * k) * i) }); expect(X.re[k]).toBeCloseTo(a, 9) } })
})
it('a wave shows its amplitude in the scalogram', () => { const s = Array.from({ length: 512 }, (_, i) => 3 * Math.sin((2 * Math.PI * 40 * i) / 512)), W = cwt(s, 512, [40], 'morlet')[0]; expect(Math.hypot(W.re[256], W.im[256])).toBeCloseTo(3, 1) })
it('a disk comes back from its line sums', () => { const n = 64, p = Array.from({ length: n }, (_, j) => Array.from({ length: n }, (_, i) => (Math.hypot(-1 + (2 * i + 1) / n, -1 + (2 * j + 1) / n) < 0.5 ? 1 : 0))), R = radon(p, 90), B = unradon(R, n); expect(R[0][(R[0].length - 1) / 2]).toBeCloseTo(1, 1); expect(B[32][32]).toBeCloseTo(1, 1); expect(Math.abs(B[4][32])).toBeLessThan(0.05) })
it('has Bessel functions', () => { expect(besselJ(0, 1)).toBeCloseTo(0.7651976865579666, 13); expect(besselJ(1, 2)).toBeCloseTo(0.5767248077568734, 13); expect(besselJ(3, 10)).toBeCloseTo(0.05837937930518664, 13) })

describe('formulas', () => {
  it.each([['1/(t^2+1)', 't/(t^2+1)'], ['cos(3t)', 'sin(3*t)'], ['sin(2t+1)', '-cos(2*t+1)'], ['5', '0'], ['delta(t-2)', '1/(pi*(t-2))'], ['cos(t)^2', 'sin(2*t)/2'], ['sin(t)/t', '(-cos(t)+1)/t'], ['1/(t^2+a^2)', 't/(a*(a^2+t^2))'], ['sin(t)/(1+t^2)', '-cos(t)/(t^2+1)+1/(e*(t^2+1))']])('Hilbert transform of %s', (f, F) => expect(plain(ask('hilbert', { method: 'formula', f }))).toBe(F))
  it('uses numbers for a bell curve', () => expect(ask('hilbert', { method: 'formula', f: 'e^(-t^2)' }).answer).toContain('0.60715'))
  it.each(['u(t)', 't^2', 'sign(t)'])('has no Hilbert transform of %s', f => expect(() => ask('hilbert', { method: 'formula', f })).toThrow('fade'))
  it.each([['e^(-x)', 'gamma(s)', 'Re s > 0'], ['1/(1+x)', 'pi/sin(pi*s)', '0 < Re s < 1'], ['x^2 u(3-x)', '3^(s+2)/(s+2)', 'Re s > -2'], ['1/(1+x^n)', 'pi/(n*sin(pi*s/n))', '0 < Re s < n'], ['ln(1+x)', 'pi/(s*sin(pi*s))', '-1 < Re s < 0'], ['e^(-1/x)', 'gamma(-s)', 'Re s < 0']])('Mellin transform of %s', (f, F, strip) => { const a = ask('integrals', { method: 'mellin', f }); expect(plain(a)).toBe(F); expect(a.facts[0].value).toBe(strip) })
  it('refuses a power alone', () => expect(() => ask('integrals', { method: 'mellin', f: 'x' })).toThrow('no Mellin transform'))
  it.each([['gamma(s)/2^s', '1', 'e^(-2*x)'], ['gamma(s/2)', '1', '2*e^(-x^2)'], ['pi/sin(pi s)', '0.5', '1/(x+1)']])('inverse Mellin transform of %s', (F, c, f) => expect(plain(ask('integrals', { method: 'unmellin', F, c }))).toBe(f))
  it('another strip gives another function', () => expect(ask('integrals', { method: 'unmellin', F: 'gamma(s)', c: '-0.5' }).answer).toContain(String(Math.exp(-1) - 1).slice(0, 9)))
  it.each([['e^(-r^2)', '0', 'e^(-k^2/4)/2'], ['1/r', '0', '1/k'], ['e^(-r)', '0', '1/(k^2+1)^(3/2)'], ['r e^(-r)', '1', '3*k/(k^2+1)^(5/2)']])('Hankel transform of %s, order %s', (f, n, F) => expect(plain(ask('integrals', { method: 'hankel', f, n }))).toBe(F))
  it('a disk gives a Bessel function', () => expect(ask('integrals', { method: 'hankel', f: 'u(2-r)', n: '0' }).answer).toContain('J_{1}'))
})
describe('answers', () => {
  it('finds jumps', () => { const a = ask('denoise', { method: 'jumps', x: '2 u(t-0.6) - u(t-1.3)', dur: '2', fs: '256', noise: '0.05' }), t = a.tables[0].rows; expect(t).toHaveLength(2); expect(t[0][0]).toBeCloseTo(0.6, 2); expect(Math.abs(t[0][1] as number - 2)).toBeLessThan(0.2) })
  it('removes noise', () => { const a = ask('denoise', { method: 'noise', x: 'sin(2 pi 2 t)', dur: '2', fs: '512', noise: '0.2', wavelet: 'sym4', rule: 'soft' }), v = (n: string) => a.facts.find(f => f.name === n)!.value as number; expect(v('Error after')).toBeLessThan(v('Error before') / 3) })
  it('goes back from the coefficients', () => { const a = ask('dwt', { method: 'back', c: '16\n-6\n-sqrt(2), -sqrt(2)', wavelet: 'haar' }); expect(a.tables[0].rows.map(r => Math.round((r[1] as number) * 1e9) / 1e9)).toEqual([4, 6, 10, 12]) })
  it('names the line with a wrong length', () => expect(() => ask('dwt', { method: 'back', c: '20\n2, 3', wavelet: 'haar' })).toThrow('Line 2 needs 1 value'))
  it('reads 3t as a formula', () => expect(ask('dwt', { method: 'coef', x: '3t + 1', dur: '1', fs: '64', wavelet: 'db2', levels: '2', edge: 'mirror' }).facts[0].value).toBe('64 samples in 1 s'))
})
describe('requests in words', () => {
  const q = (t: string) => { const r = interpret(t, { scope: emptyScope(), matrices: [] }) as never as { topic: string; fields: Record<string, string> }; return [r.topic, r.fields.method] }
  it.each([['wavelet transform of 4, 6, 10, 12', 'dwt', 'coef'], ['scalogram of sin(2 pi 5 t)', 'cwt', 'morlet'], ['denoise sin(2 pi 2 t) with noise 0.2', 'denoise', 'noise'], ['Hilbert transform of cos(3t)', 'hilbert', 'formula'], ['inverse Mellin transform of gamma(s)', 'integrals', 'unmellin'], ['Hankel transform of order 1 of r e^(-r)', 'integrals', 'hankel'], ['inverse DCT of 5, -2, 0, 0', 'lists', 'dct'], ['chirp Z-transform of sin(2 pi 10.3 t) from 8 to 12 Hz', 'lists', 'czt'], ['Radon transform', 'pictures', 'radon'], ['Z-transform of (1/2)^n', 'ztrans', 'one'], ['Fourier transform of e^(-t) u(t)', 'ftrans', 'forward']])('%s', (t, topic, method) => expect(q(t)).toEqual([topic, method]))
})
