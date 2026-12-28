import { describe, expect, it } from 'vitest'
import { quad } from '../src/engine/calculus'
import { emptyScope, readInput, resolve } from '../src/engine/evaluate'
import { solveNumerical } from '../src/engine/numerical'
import type { NumAnswer, SignalId } from '../src/engine/numerical/types'
import { convolve, fft, wave, welch, windowOf } from '../src/engine/signals/fft'
import { average, fir, iir, run, runBoth, valueAt, type Band } from '../src/engine/signals/filters'
import { curve } from '../src/engine/signals/formula'
import { lettersOf, withLetters } from '../src/engine/signals/pieces'
import { noise } from '../src/engine/signals/read'
import { backward, forward, show } from '../src/engine/signals/transform'
import { toText } from '../src/engine/print'
import { simplify } from '../src/engine/simplify'
import { interpret } from '../src/nl/interpret'

const S = { ...emptyScope(), fns: { u: { params: ['t'], body: 'heaviside(t)' } } }
const ask = (topic: SignalId, fields: Record<string, string>): NumAnswer => solveNumerical({ topic, fields }, emptyScope())
const read = (t: string, v: string) => simplify(resolve(readInput(t, S), S, [v]))
const tidy = (t: string) => t.replace(/\s+/g, '')
const F = (t: string) => { const e = read(t, 't'); return withLetters(lettersOf(e, 't'), () => { const r = forward(e, 't', 'angular', 'omega')!; return tidy(toText(show(r, 'omega'))) }) }
const B = (t: string) => tidy(toText(show(backward(read(t, 'omega'), 'omega', 'angular', 't')!, 't')))

describe('fast transform', () => {
  const dft = (x: number[], y: number[]) => x.map((_, k) => x.reduce(([a, b], v, n) => { const o = (-2 * Math.PI * ((k * n) % x.length)) / x.length, c = Math.cos(o), s = Math.sin(o); return [a + v * c - y[n] * s, b + v * s + y[n] * c] }, [0, 0]))
  it.each([1, 2, 3, 5, 8, 12, 17, 64, 97, 100, 360])('agrees with the plain sum for %i values, and goes back', n => {
    const x = noise(n, 1, n), y = noise(n, 1, n + 1), X = fft(wave(x, y)), d = dft(x, y), b = fft(X, true)
    d.forEach(([p, q], k) => { expect(X.re[k]).toBeCloseTo(p, 9); expect(X.im[k]).toBeCloseTo(q, 9) })
    x.forEach((v, k) => { expect(b.re[k]).toBeCloseTo(v, 12); expect(b.im[k]).toBeCloseTo(y[k], 12) })
  })
  it('convolves short and long lists alike', () => { const a = noise(300, 1), b = noise(260, 1, 3), c = convolve(a, b); for (const n of [0, 5, 299, 400, 558]) expect(c[n]).toBeCloseTo(a.reduce((s, v, i) => s + (b[n - i] ?? 0) * v, 0), 10); expect([...convolve([1, 2, 3], [0, 1, 0.5])]).toEqual([0, 1, 2.5, 4, 1.5]) })
  it('keeps the power', () => { const x = noise(8192, 2), p = welch(x, 100, 256, 'hann', 0, false), P = p.p.reduce((a, b) => a + b, 0) * (100 / 256); expect(P / (x.reduce((a, b) => a + b * b, 0) / x.length)).toBeCloseTo(1, 1) })
  it('has windows with the right values', () => { expect(windowOf('hann', 5)[2]).toBeCloseTo(1, 12); expect(windowOf('hamming', 5)[0]).toBeCloseTo(0.08, 12); expect(windowOf('kaiser', 5, 8.6)[2]).toBe(1); expect(windowOf('blackman', 5)[0]).toBeCloseTo(0, 12) })
})
describe('exact transforms', () => {
  it.each([['e^(-2t) u(t)', '1/(i*omega+2)'], ['e^(-a abs(t))', '2*a/(a^2+omega^2)'], ['rect(t)', '2*sin(omega/2)/omega'], ['cos(3t)', 'pi*dirac(omega-3)+pi*dirac(omega+3)'], ['1', '2*pi*dirac(omega)'], ['u(t)', 'pi*dirac(omega)-i/omega'], ['sign(t)', '-2*i/omega'], ['abs(t)', '-2/omega^2'], ['1/t', '-pi*i*sign(omega)'], ['1/(t^2+a^2)', 'pi*e^(-a*abs(omega))/a'], ['sin(3t)/t', 'pi*rect(omega/6)'], ['sin(t)^2/t^2', 'pi*tri(omega/2)'], ['sech(t)', 'pi*sech(pi*omega/2)'], ['dirac(t-2)', 'e^(-2*i*omega)']])('%s', (t, w) => expect(F(t)).toBe(w))
  // Every formula against its integral
  it.each(['e^(-2t) u(t)', 'tri(t)', 'e^(-t) cos(3t) u(t)', 't e^(-2t) u(t)', 'e^(-t^2) cos(5t)', 't e^(-t^2/2)', 'e^(-2t) u(t-3)', '(1-t^2) rect(t/2)', 'e^(-abs(t)) sin(4t)', 'max(1-abs(t),0)', 'min(1,2-abs(t)) rect(t/4)', 't^2 e^(-abs(t))', 'e^(-t^2+2t)', 'cos(pi t) rect(t)', '{0<t<1: t, 1<t<2: 1, 0}', 'e^(-abs(t-1))', 'e^((2i-1) t) u(t)'])('%s agrees with numbers', t => {
    const e = read(t, 't'), f = curve(e, 't'), r = forward(e, 't', 'angular', 'omega')!, G = curve(r.e, 'omega')
    expect(r.d).toEqual([])
    for (const w of [-2.3, 0.7, 4.1]) { const part = (k: 0 | 1) => { let s = 0; for (let a = -30; a < 45; a += 0.5) s += quad(x => { const [p, q] = f([x, 0]), c = Math.cos(w * x), d = -Math.sin(w * x); return k ? p * d + q * c : p * c - q * d }, a, a + 0.5, 1e-12).value; return s }, z = G([w, 0]); expect(z[0]).toBeCloseTo(part(0), 7); expect(z[1]).toBeCloseTo(part(1), 7) }
  })
  it.each([['1/(2+i omega)', 'e^(-2*t)*heaviside(t)'], ['2/(1+omega^2)', 'e^(-abs(t))'], ['rect(omega/4)', 'sin(2*t)/(pi*t)'], ['1/((1+i omega)(2+i omega))', 'e^(-t)*heaviside(t)-e^(-2*t)*heaviside(t)'], ['pi dirac(omega) + 1/(i omega)', 'heaviside(t)'], ['e^(-3 i omega)/(1+i omega)', 'e^(-t+3)*heaviside(t-3)'], ['2 sin(omega)/omega', 'rect(t/2)'], ['1/(9+(1+i omega)^2)', 'e^(-t)*heaviside(t)*sin(3*t)/3'], ['dirac(omega-3)+dirac(omega+3)', 'cos(3*t)/pi']])('back from %s', (t, w) => expect(B(t)).toBe(w))
  it('has three forms of the integral', () => { const f = (norm: string, x: string) => ask('ftrans', { method: 'forward', f: x, norm }).store.replace(/\s/g, ''); expect(f('hertz', 'cos(2 pi 5 t)')).toBe('dirac(f-5)/2+dirac(f+5)/2'); expect(f('unitary', 'e^(-t^2/2)')).toBe('e^(-omega^2/2)'); expect(f('hertz', 'e^(-pi t^2)')).toBe('e^(-pi*f^2)') })
  it('refuses a signal that grows, and uses numbers without a rule', () => { expect(() => F('e^t')).toThrow(/grows/); const a = ask('ftrans', { method: 'forward', f: 'e^(-t^4)' }); expect(a.answer).toContain('1.812805'); expect(a.say).toMatch(/numbers/) })
})
describe('Fourier series', () => {
  it.each([['x', '-pi', 'pi', '0', '-2*(-1)^n/n'], ['x^2', '-pi', 'pi', '4*(-1)^n/n^2', '0'], ['sign(x)', '-1', '1', '0', '2*(-(-1)^n+1)/(pi*n)'], ['abs(sin(x))', '-pi', 'pi', '-2*((-1)^n+1)/(pi*n^2-pi)', '0'], ['sawtooth(x)', '0', '2pi', '0', '-2/(pi*n)']])('%s from %s to %s', (f, a, b, an, bn) => { const r = ask('fseries', { method: 'real', f, a, b, n: '5' }), v = (n: string) => tidy(String(r.facts.find(q => q.name === n)!.value)); expect(v('aₙ')).toBe(an); expect(v('bₙ')).toBe(bn) })
  it('gives the numbers for which a formula does not hold', () => { expect(ask('fseries', { method: 'real', f: 'x cos(x)', a: '-pi', b: 'pi', n: '4' }).notes.join()).toContain('n = 1. There a = 0 and b = -1/2'); expect(ask('fseries', { method: 'real', f: 'sin(x)^2', a: '-pi', b: 'pi', n: '4' }).answer).toBe('0.5-0.5\\cos\\left(2x\\right)') })
  it('uses numbers when there is no formula', () => { const r = ask('fseries', { method: 'real', f: 'ln(1+x^2)', a: '-1', b: '1', n: '3' }); expect(r.say).toMatch(/numbers/); expect(r.tables[0].rows[1][1]).toBeCloseTo(-0.29888069, 7) })
})
describe('spectra', () => {
  it('finds frequencies, amplitudes and phases', () => { const t = ask('spectrum', { method: 'fft', x: '2 cos(2 pi 50 t) + sin(2 pi 120 t) + 3', fs: '1000', dur: '0.5' }), r = t.tables[0].rows; expect(r[0][0]).toBe(50); expect(r[0][1]).toBeCloseTo(2, 10); expect(r[0][2]).toBeCloseTo(0, 9); expect(r[1][1]).toBeCloseTo(1, 10); expect(r[1][2]).toBeCloseTo(-Math.PI / 2, 9) })
  it('works for lists and columns of data', () => { expect(ask('spectrum', { method: 'fft', x: '1, 2, 3, 4', fs: '1' }).answer).toBe('X=\\left[10,\\;-2+2i,\\;-2,\\;-2-2i\\right]'); expect(solveNumerical({ topic: 'spectrum', fields: { method: 'fft', x: 'wave', fs: '1' } }, { ...emptyScope(), vars: { wave: '{1,2,3,4}' } }).answer).toContain('-2+2i') })
  it('goes back to samples', () => expect(ask('spectrum', { method: 'back', spec: '10, -2+2i, -2, -2-2i', fs: '1' }).store).toBe('{1, 2, 3, 4}'))
  it('finds the top of a DTFT between the steps', () => expect(Number(/([\d.]+) Hz, with/.exec(ask('spectrum', { method: 'dtft', x: 'sin(2 pi 10.37 t)', fs: '100', dur: '3', window: 'hann' }).say)![1])).toBeCloseTo(10.37, 3))
  it('follows a rising tone', () => { const p = ask('stft', { x: 'sin(2 pi (20 t + 40 t^2))', fs: '1000', dur: '2', over: '75' }).plots[1].series[0].points; for (const [t, f] of p) expect(Math.abs(f - (20 + 80 * t))).toBeLessThan(8) })
  it('finds a delay and a repeat', () => { expect(ask('convolve', { method: 'cross', a: 'tri((t-0.62)/0.1)', b: 'tri((t-0.4)/0.1)', fs: '100', dur: '1' }).say).toContain('lag of 22'); expect(ask('convolve', { method: 'auto', a: 'sin(2 pi 5 t)', fs: '200', dur: '2', noise: '0.7' }).say).toContain('40 samples') })
  it.each([['e^(-t) u(t)', 'e^(-2 t) u(t)', 'e^(-t)*heaviside(t)-e^(-2*t)*heaviside(t)'], ['rect(t)', 'rect(t)', 'tri(t)'], ['e^(-t) u(t)', 'delta(t-1)', 'e^(-t+1)*heaviside(t-1)'], ['u(t)-u(t-2)', 'e^(-t) u(t)', 'heaviside(t-2)*(e^(-t+2)-1)+heaviside(t)*(-e^(-t)+1)']])('%s * %s', (f, g, w) => expect(tidy(ask('convolve', { method: 'cont', f, g }).store)).toBe(w))
})
describe('filters', () => {
  const gain = (f: Parameters<typeof valueAt>[0], hz: number, fs = 1000) => 20 * Math.log10(Math.hypot(...valueAt(f, (2 * Math.PI * hz) / fs)))
  // Reference coefficients of a Butterworth filter of order 4 with its edge at a fifth of the Nyquist frequency
  it('has the known coefficients', () => { const f = iir('butter', 'low', 4, 1000, 100, 0); [0.0048243434, 0.0192973735, 0.0289460603, 0.0192973735, 0.0048243434].forEach((v, i) => expect(f.b[i]).toBeCloseTo(v, 9)); [1, -2.3695130072, 2.3139884144, -1.0546654059, 0.1873794924].forEach((v, i) => expect(f.a[i]).toBeCloseTo(v, 9)) })
  it.each((['low', 'high', 'pass', 'stop'] as Band[]).flatMap(b => [1, 2, 5, 8].map(n => [b, n] as const)))('%s of order %i keeps its edges', (band, n) => {
    const e = band === 'low' || band === 'high' ? [100] : [100, 200], mid = band === 'low' ? 0 : band === 'high' ? 500 : band === 'stop' ? 0 : null
    for (const [kind, at] of [['butter', -3.0103], ['cheby1', -1], ['cheby2', -40]] as const) { const f = iir(kind, band, n, 1000, 100, 200, 1, 40); for (const q of e) expect(gain(f, q)).toBeCloseTo(at, 3); if (mid !== null && !(kind === 'cheby1' && n % 2 === 0)) expect(gain(f, mid)).toBeCloseTo(0, 5) }
  })
  it('runs in sections as the formula says', () => { const f = iir('cheby1', 'pass', 6, 1000, 100, 150), x = Array.from({ length: 4000 }, (_, i) => Math.cos((2 * Math.PI * 120 * i) / 1000)), y = run(f, x), top = Math.max(...y.slice(3500).map(Math.abs)); expect(20 * Math.log10(top)).toBeCloseTo(gain(f, 120), 1) })
  it('makes FIR filters', () => { const f = fir('low', 61, 1000, 100, 0, 'hamming', 0); expect(f.b.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12); expect(gain(f, 100)).toBeCloseTo(-6, 0); expect(gain(f, 200)).toBeLessThan(-50); expect([...run(average(4), [4, 4, 4, 4, 4])]).toEqual([1, 2, 3, 4, 4]) })
  it('removes the delay', () => { const f = iir('butter', 'low', 3, 1000, 50, 0), x = Array.from({ length: 1000 }, (_, i) => Math.sin((2 * Math.PI * 5 * i) / 1000)), y = runBoth(f, x); x.forEach((v, i) => expect(Math.abs(v - y[i])).toBeLessThan(0.01)) })
  it('warns about a filter that is not stable', () => { const a = ask('filter', { method: 'own', bs: '1', as: '1, -2.1, 1.2', fs: '1', x: '' }); expect(a.ok).toBe(false); expect(a.say).toMatch(/not stable/) })
  it('refuses edges that do not fit', () => expect(() => ask('filter', { method: 'butter', band: 'low', f1: '600', fs: '1000', n: '4' })).toThrow(/between 0 and 500/))
})
describe('sampling', () => {
  it.each([['9', '10', 1], ['11', '10', 1], ['440', '8000', 440], ['25', '10', 5], ['900', '1000', 100]])('%s Hz at %s Hz shows %d Hz', (f0, fs, w) => expect(ask('sampling', { method: 'alias', f0, fs }).facts[0].value).toBe(`${w} Hz`))
  it('rebuilds and resamples', () => { expect(ask('sampling', { method: 'rebuild', x: 'sin(2 pi 3 t)', fs: '20', dur: '4' }).error!.value).toBeLessThan(0.02); const r = ask('sampling', { method: 'resample', x: 'sin(2 pi 5 t) + 0.5 sin(2 pi 70 t)', fs: '200', dur: '2', fs2: '100' }).tables[0].rows; for (const [t, v] of r.slice(60, 140) as number[][]) expect(v).toBeCloseTo(Math.sin(2 * Math.PI * 5 * t), 2) })
})
describe('typed requests', () => {
  it.each([['Fourier transform of e^(-t) u(t)', 'ftrans'], ['complex Fourier series of e^x from -1 to 1', 'fseries'], ['FFT of 1, 2, 3, 4', 'spectrum'], ['spectrogram of sin(2 pi (20 t + 40 t^2)) sampled at 1 kHz for 2 s', 'stft'], ['power spectral density of sin(2 pi 60 t) sampled at 500 Hz for 4 s', 'psd'], ['convolve 1,2,3 with 0,1,0.5', 'convolve'], ['design a 4th order butterworth band-pass filter from 100 to 200 Hz with sampling rate 1000 Hz', 'filter'], ['9 Hz wave sampled at 10 Hz', 'sampling']])('%s opens %s', (s, t) => { const i = interpret(s, { scope: emptyScope(), matrices: [] }); expect(i.op === 'numerical' && i.topic).toBe(t); if (i.op === 'numerical' && i.run) expect(ask(i.topic as SignalId, i.fields).say).not.toBe('') })
})
