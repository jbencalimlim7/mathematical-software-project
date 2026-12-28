import { contains, type Expr } from '../ast'
import { cabs, carg, type Z } from '../complex/plane'
import { MathError } from '../errors'
import { resolve } from '../evaluate'
import { table } from '../integers/read'
import { eig, Z as Mat } from '../linalg/numeric'
import { fact, level, line, pick } from '../model/change'
import { blank, curveOf, quiet, type Reader, relative, store, tex, text } from '../numerical/read'
import type { Drawing, NumAnswer, Series } from '../numerical/types'
import { toLatex, toText } from '../print'
import { mul_, simplify } from '../simplify'
import { convolve, correlate, fft, size, wave, type Wave, welch, windowOf, WINDOWS } from './fft'
import { average, type Band, fir, type Filter, iir, ownFilter, run, runBoth, valueAt } from './filters'
import { curve } from './formula'
import { realFn } from './pieces'
import { db, drawn, letterIn, MOST, rate, readSignal, type Sampled, thin } from './read'
import { backward, forward, show } from './transform'

const HZ = 'f (Hz)', list = (v: ArrayLike<number>, d = 5) => Array.from(v, q => tex(Math.abs(q) < 1e-13 ? 0 : q, d)).join(',\\,')
const windowName = (id: string) => WINDOWS.find(w => w[0] === id)?.[1] ?? id
const beta = (r: Reader) => (r.q.window === 'kaiser' ? r.value('beta', 'β of the Kaiser window') : 0)
const zt = (re: number, im: number, big: number): string => { const a = Math.abs(re) < 1e-12 * big ? 0 : re, b = Math.abs(im) < 1e-12 * big ? 0 : im; return !b ? tex(a, 5) : !a ? `${tex(b, 5).replace(/^(-?)1$/, '$1')}i` : `${tex(a, 5)}${b < 0 ? '-' : '+'}${tex(Math.abs(b), 5).replace(/^1$/, '')}i` }

// ------------------------------------------------------------ spectrum
export const SPECTRA = [pick('fft', 'Spectrum (FFT)', 'The discrete Fourier transform by the fast method, with a window and any length.'), pick('back', 'Back to the samples (IFFT)', 'The inverse transform of a list of values X(k), which can be complex.'), pick('dtft', 'DTFT', 'The spectrum of the samples at every frequency, and not only at the steps of the DFT.')]
export function solveSpectrum(r: Reader): NumAnswer {
  if (r.q.method === 'back') return inverse(r)
  const s = readSignal(r), n = s.v.length, w = windowOf(r.q.window, n, beta(r), true), gain = w.reduce((a, b) => a + b, 0) / n, x = s.v.map((v, i) => v * w[i])
  if (r.q.method === 'dtft') return dtft(r, s, x)
  const N = r.text('nfft') ? r.whole('nfft', 'the transform length', 2, MOST) : n, X = fft(wave(Float64Array.from({ length: N }, (_, i) => x[i] ?? 0))), half = Math.floor(N / 2), step = s.fs / N, scaleN = Math.min(n, N) * gain
  if (N < n) r.notes.push(`Only the first ${N} samples were used, because the transform length is shorter than the signal.`)
  const amp = Array.from({ length: half + 1 }, (_, k) => ((k === 0 || 2 * k === N ? 1 : 2) * size(X, k)) / scaleN), top = Math.max(...amp), dB = r.q.scale === 'db'
  const a = blank(`X(k)=\\sum_{n=0}^{${N - 1}}x(n)\\,e^{-2\\pi ikn/${N}},\\quad ${s.tex}`), mean = X.re[0] / scaleN
  // Peaks that stand above both neighbors
  const peaks = amp.map((v, k) => ({ v, k })).filter(({ v, k }) => k > 0 && v > 1e-9 && v >= 0.02 * top && v >= (amp[k - 1] ?? 0) && v > (amp[k + 1] ?? 0) && !(k === 1 && amp[0] > v && r.q.window !== 'rect')).sort((p, q) => q.v - p.v).slice(0, 8)
  // A short list can have its largest value at an end, where no peak shows
  if (!peaks.length) { const k = amp.reduce((b, v, i) => (i > 0 && v > (b ? amp[b] : 1e-9 * (top || 1)) ? i : b), 0); if (k && amp[k] > 1e-12) peaks.push({ v: amp[k], k }) }
  const best = peaks[0]
  if (N <= 8) { const big = Math.max(...Array.from({ length: N }, (_, k) => size(X, k)), 1e-300); a.answer = `X=\\left[${Array.from({ length: N }, (_, k) => zt(X.re[k], X.im[k], big)).join(',\\;')}\\right]` } else a.answer = best ? `\\text{strongest: }${tex(best.k * step, 6)}\\text{ Hz, with amplitude }${tex(best.v, 5)}` : `\\text{no frequency above zero}`
  a.store = best ? store(best.k * step) : ''
  a.say = best ? `The strongest frequency is ${text(best.k * step, 6)} Hz with an amplitude of ${text(best.v, 4)}${peaks.length > 1 ? `, followed by ${peaks.slice(1, 4).map(p => `${text(p.k * step, 6)} Hz (${text(p.v, 3)})`).join(', ')}` : ''}.` : `The signal is constant, with the value ${text(mean, 5)}.`
  const sumT = x.slice(0, N).reduce((q, v) => q + v * v, 0), sumF = Array.from({ length: N }, (_, k) => size(X, k) ** 2).reduce((q, v) => q + v, 0) / N
  a.facts.push(fact('Signal', s.what), fact('Transform length', N, N & (N - 1) ? 'Not a power of two, so it runs through a convolution (Bluestein).' : 'A power of two, the fastest case.'), fact('Step between frequencies', `${text(step, 6)} Hz`, 'Sampling frequency divided by the transform length.'), fact('Highest frequency', `${text(s.fs / 2, 6)} Hz`, 'Half the sampling frequency. Anything faster shows up at a wrong place.'), fact('Mean value', Math.abs(mean) < 1e-12 * (top || 1) ? 0 : mean, undefined, 6), fact('Energy, in time and in frequency', `${text(sumT, 8)} and ${text(sumF, 8)}`, 'Parseval: both are equal.'))
  if (N > n) a.notes.push('Zeros after the signal make the curve smoother. They do not separate two close frequencies, which only a longer signal can do.')
  if (best && r.q.window === 'rect' && s.f && Math.abs(peaks.reduce((q, p) => q + p.v * p.v, 0) - amp.slice(1).reduce((q, v) => q + v * v, 0)) > 0.05 * amp.slice(1).reduce((q, v) => q + v * v, 0)) a.notes.push('The peaks have wide feet, because the signal does not end on a whole number of periods. A Hann window makes the feet smaller.')
  a.plots.push({ title: 'The signal', xLabel: 't (s)', series: [drawn('signal', s.v, s.fs, 0), ...(r.q.window !== 'rect' ? [drawn('after the window', x, s.fs, 1)] : [])] })
  const p = amp.map((v, k): [number, number] => [k * step, dB ? db(v / (top || 1), -140) : v])
  a.plots.push({ title: dB ? 'Amplitude spectrum in decibels' : 'Amplitude spectrum', xLabel: HZ, ...(dB && { yLabel: 'dB below the highest peak' }), series: [{ ...line('amplitude', thin(p), 0), dots: p.length <= 40 }] })
  a.plots.push({ title: 'Phase spectrum', xLabel: HZ, yLabel: 'radians, where the amplitude is above 1% of the peak', series: [{ name: 'phase', look: 'main', hue: 2, line: false, dots: true, points: thin(amp.flatMap((v, k): [number, number][] => (v > 0.01 * top && top > 0 ? [[k * step, +Math.atan2(X.im[k], X.re[k]).toFixed(9)]] : [])), 400) }] })
  if (peaks.length) a.tables.push({ title: 'Strongest frequencies', head: ['Frequency (Hz)', 'Amplitude', 'Phase (rad)', 'k'], digits: [8, 6, 5, 0], rows: peaks.map(q => [q.k * step, q.v, Math.atan2(X.im[q.k], X.re[q.k]), q.k]) })
  const R = Math.min(N, 256), big = Math.max(...Array.from({ length: N }, (_, k) => size(X, k)), 1e-300), c = (v: number) => (Math.abs(v) < 1e-13 * big ? 0 : v)
  a.tables.push({ title: 'Values X(k)', head: ['k', 'Frequency (Hz)', 'Real part', 'Imaginary part', 'Size'], digits: [0, 8, 9, 9, 9], rows: Array.from({ length: R }, (_, k) => [k, (k > N / 2 ? k - N : k) * step, c(X.re[k]), c(X.im[k]), c(size(X, k))]), ...(R < N && { note: `The first ${R} of ${N} values.` }) })
  return a
}
function inverse(r: Reader): NumAnswer {
  const t = r.text('spec').replace(/^\s*[[{(]([\s\S]*)[\])}]\s*$/, '$1'); if (!t) throw new MathError('Enter the values X(0), X(1) and so on', 'syntax')
  const parts = t.split(/[,;\n]/).map(q => q.trim()).filter(Boolean), z = parts.map((_, i) => { const q = new (r.constructor as typeof Reader)({ q: parts[i] }, r.scope), e = simplify(resolve(q.expr('q', 'a value'), r.scope)); return curve(e, 'zq')([0, 0]) })
  if (z.length < 2 || z.length > 4096) throw new MathError('Use from 2 to 4096 values, with commas between them')
  if (z.some(q => !q.every(Number.isFinite))) throw new MathError('Each value must be a number, such as 3 - 2i')
  const fs = rate(r), x = fft(wave(z.map(q => q[0]), z.map(q => q[1])), true), big = Math.max(...z.map((_, k) => size(x, k)), 1e-300), real = x.im.every(v => Math.abs(v) < 1e-10 * big), n = z.length
  const a = blank(`x(n)=\\frac{1}{${n}}\\sum_{k=0}^{${n - 1}}X(k)\\,e^{2\\pi ikn/${n}},\\quad X=${n <= 10 ? `\\left[${z.map(q => zt(q[0], q[1], Math.max(...z.map(cabs), 1e-300))).join(',\\;')}\\right]` : `\\text{(${n} values)}`}`)
  const c = (v: number) => (Math.abs(v) < 1e-13 * big ? 0 : v)
  a.answer = n <= 16 ? `x=\\left[${Array.from({ length: n }, (_, k) => zt(x.re[k], x.im[k], big)).join(',\\;')}\\right]` : `x\\text{ has }${n}\\text{ values}`
  a.store = real && n <= 64 ? `{${Array.from(x.re, v => text(c(v), 12)).join(', ')}}` : ''
  a.say = real ? `The ${n} samples are real numbers.` : 'The samples are complex. A real signal needs X(N − k) to be the conjugate of X(k).'
  a.plots.push({ title: 'The signal', xLabel: 't (s)', series: [drawn(real ? 'signal' : 'real part', x.re, fs, 0), ...(real ? [] : [drawn('imaginary part', x.im, fs, 1)])] })
  a.tables.push({ title: 'Samples', head: ['n', 'Time (s)', 'Real part', 'Imaginary part'], digits: [0, 8, 10, 10], rows: Array.from({ length: Math.min(n, 256) }, (_, k) => [k, k / fs, c(x.re[k]), c(x.im[k])]) })
  return a
}
function dtft(r: Reader, s: Sampled, x: number[]): NumAnswer {
  const n = x.length, at = (o: number): Z => { let p = 0, q = 0; const c = Math.cos(o), d = -Math.sin(o); let a = 1, b = 0; for (let i = 0; i < n; i++) { p += x[i] * a; q += x[i] * b; const t = a * c - b * d; b = a * d + b * c; a = t } return [p, q] }
  let m = 1024; while (m < 4 * n && m < 1 << 17) m <<= 1
  const X = fft(wave(Float64Array.from({ length: m }, (_, i) => x[i] ?? 0))), k0 = Array.from({ length: m / 2 + 1 }, (_, k) => k).reduce((b, k) => (size(X, k) > size(X, b) ? k : b), 0)
  // The highest place between the steps, by a golden section
  let lo = (2 * Math.PI * Math.max(0, k0 - 1)) / m, hi = Math.min(Math.PI, (2 * Math.PI * (k0 + 1)) / m); const g = (Math.sqrt(5) - 1) / 2
  for (let i = 0; i < 60; i++) { const u = hi - g * (hi - lo), v = lo + g * (hi - lo); if (cabs(at(u)) > cabs(at(v))) hi = v; else lo = u }
  const w = k0 === 0 && cabs(at(0)) >= cabs(at(lo)) ? 0 : (lo + hi) / 2, top = cabs(at(w)), hz = (o: number) => (o * s.fs) / (2 * Math.PI)
  const terms = n <= 6 ? x.map((v, i) => [v, i]).filter(q => q[0]).map(([v, i], j) => `${v < 0 ? '-' : j ? '+' : ''}${i && Math.abs(v) === 1 ? '' : tex(Math.abs(v), 5)}${i ? `e^{-${i > 1 ? i : ''}i\\omega}` : ''}`).join('') : ''
  const a = blank(`X(\\omega)=\\sum_{n=0}^{${n - 1}}x(n)\\,e^{-i\\omega n},\\quad ${s.tex}`)
  a.answer = terms ? `X(\\omega)=${terms}` : `\\text{highest at }${tex(hz(w), 8)}\\text{ Hz}`; a.store = store(hz(w))
  a.say = `The spectrum is highest at ω = ${text(w, 6)} radians for each sample, which is ${text(hz(w), 8)} Hz, with the size ${text(top, 6)}.`
  const P = (f: (z: Z) => number) => curveOf(o => f(at(o)), -Math.PI, Math.PI, n > 3000 ? 300 : 600)
  a.plots.push({ title: 'The samples', xLabel: 't (s)', series: [drawn('samples', s.v, s.fs, 0)] }, { title: 'Size of X(ω)', xLabel: 'ω (radians for each sample)', series: [line('|X|', P(cabs), 0), ...(n <= 64 ? [{ name: 'values of the DFT', look: 'main', hue: 5, line: false, dots: true, points: Array.from({ length: n }, (_, k): [number, number] => { const o = (2 * Math.PI * (k > n / 2 ? k - n : k)) / n; return [o, cabs(at(o))] }) } as Series] : [])] }, { title: 'Phase of X(ω)', xLabel: 'ω (radians for each sample)', yLabel: 'radians', series: [line('phase', P(z => (cabs(z) > 1e-9 * top ? carg(z) : NaN)), 2)] })
  a.facts.push(fact('Signal', s.what), fact('X(0), the sum of the samples', at(0)[0], undefined, 8), fact('X(π)', at(Math.PI)[0], 'The samples with changing signs.', 8))
  a.tables.push({ title: 'Values', head: ['ω', 'Frequency (Hz)', 'Real part', 'Imaginary part', 'Size'], digits: [6, 7, 8, 8, 8], rows: Array.from({ length: 13 }, (_, k) => { const o = (Math.PI * k) / 12, z = at(o), c = (v: number) => (Math.abs(v) < 1e-13 * top ? 0 : v); return [o, hz(o), c(z[0]), c(z[1]), c(cabs(z))] }) })
  return a
}

// ------------------------------------------------------------ power and spectrogram
export const POWERS = [pick('welch', 'Welch', 'Cuts the signal into parts that overlap by half, and takes the mean of their spectra. The curve is calm.'), pick('period', 'Periodogram', 'One spectrum of the whole signal. It separates close frequencies best, and it is rough.')]
export function solvePower(r: Reader): NumAnswer {
  const s = readSignal(r, 'x', 8), n = s.v.length, W = r.q.method === 'welch', seg = W ? (r.text('seg') ? r.whole('seg', 'the length of a part', 8, n) : Math.max(8, Math.min(n, 2 ** Math.floor(Math.log2(n / 4))))) : n
  const p = welch(s.v, s.fs, seg, r.q.window, beta(r), r.q.flat !== 'no'), step = s.fs / seg, total = p.p.reduce((a, b) => a + b, 0) * step, top = Math.max(...p.p), k = p.p.indexOf(top), mean = s.v.reduce((a, b) => a + b, 0) / n, real = s.v.reduce((a, b) => a + (b - (r.q.flat !== 'no' ? mean : 0)) ** 2, 0) / n
  const a = blank(`S(f),\\quad ${s.tex}`)
  if (!(top > 0)) throw new MathError('The signal is constant, so no power is left after its mean is taken off')
  a.answer = `\\text{most power at }${tex(p.f[k], 6)}\\text{ Hz}`; a.store = store(p.f[k])
  let c = 0; const edge = p.p.findIndex(v => (c += v * step) >= 0.95 * total)
  a.say = `Most power is at ${text(p.f[k], 6)} Hz. 95% of the power lies below ${text(p.f[Math.max(0, edge)], 6)} Hz.`
  a.facts.push(fact('Signal', s.what), fact('Power from the spectrum', total, 'The area under the curve.', 6), fact('Power from the samples', real, `The mean square${r.q.flat !== 'no' ? ' around the mean' : ''}. Both agree when the signal does not change much.`, 6), fact('Highest value', `${text(top, 5)} for each Hz`), fact('Step between frequencies', `${text(step, 6)} Hz`), ...(W ? [fact('Parts', p.parts, `Each part has ${seg} samples.`)] : []))
  if (W && p.parts < 3) a.notes.push('With so few parts, the curve is almost as rough as one spectrum. Use shorter parts for a calmer curve.')
  a.plots.push({ title: 'The signal', xLabel: 't (s)', series: [drawn('signal', s.v, s.fs, 0)] }, { title: 'Power spectral density', xLabel: HZ, yLabel: r.q.scale === 'linear' ? 'power for each Hz' : 'dB, where 0 dB is a power of 1 for each Hz', series: [line('power', thin(p.p.map((v, i): [number, number] => [p.f[i], r.q.scale === 'linear' ? v : 10 * Math.log10(Math.max(v, top * 1e-14))])), 0)] })
  const best = p.p.map((v, i) => [v, i]).filter(([v, i]) => i > 0 && v > 0.01 * top && v >= (p.p[i - 1] ?? 0) && v > (p.p[i + 1] ?? 0)).sort((x, y) => y[0] - x[0]).slice(0, 8)
  if (best.length) a.tables.push({ title: 'Highest places', head: ['Frequency (Hz)', 'Power for each Hz', 'dB'], digits: [7, 5, 4], rows: best.map(([v, i]) => [p.f[i], v, 10 * Math.log10(v)]) })
  const bands = 8; a.tables.push({ title: 'Power in bands', head: ['From (Hz)', 'To (Hz)', 'Power', 'Share'], digits: [6, 6, 5, 3], rows: Array.from({ length: bands }, (_, b) => { const lo = (s.fs / 2 / bands) * b, hi = (s.fs / 2 / bands) * (b + 1), v = p.p.reduce((q, y, i) => q + (p.f[i] >= lo && (p.f[i] < hi || (b === bands - 1 && p.f[i] <= hi)) ? y * step : 0), 0); return [lo, hi, v, `${text((100 * v) / total, 3)}%`] }) })
  return a
}
export const STFT = [pick('stft', 'Short-time Fourier transform', 'A window slides along the signal, and each place gets its own spectrum.')]
export function solveStft(r: Reader): NumAnswer {
  const s = readSignal(r, 'x', 16), n = s.v.length, seg = r.text('seg') ? r.whole('seg', 'the length of the window', 4, n) : Math.max(8, Math.min(n, 2 ** Math.round(Math.log2(Math.sqrt(n) * 2.2)))), over = r.value('over', 'the overlap')
  if (!(over >= 0 && over < 100)) throw new MathError('The overlap must be from 0 up to, but not including, 100%')
  const N = Math.max(seg, r.text('nfft') ? r.whole('nfft', 'the transform length', seg, MOST) : seg), hop0 = Math.max(1, Math.round(seg * (1 - over / 100))), hop = Math.max(hop0, Math.ceil((n - seg) / 400)), w = windowOf(r.q.window, seg, beta(r), true), gain = w.reduce((a, b) => a + b, 0), half = Math.floor(N / 2), t: number[] = [], S: number[][] = []
  if (hop > hop0) r.notes.push('The signal is long, so the window moves in larger steps than the overlap asks for.')
  for (let a = 0; a + seg <= n; a += hop) { const X = fft(wave(Float64Array.from({ length: N }, (_, k) => (k < seg ? s.v[a + k] * w[k] : 0)))); t.push((a + (seg - 1) / 2) / s.fs); S.push(Array.from({ length: half + 1 }, (_, k) => ((k === 0 || 2 * k === N ? 1 : 2) * size(X, k)) / gain)) }
  if (t.length < 2) throw new MathError('The window covers the whole signal. Use a shorter window, so that it can move.')
  const top = Math.max(...S.map(q => Math.max(...q)), 1e-300), group = Math.ceil((half + 1) / 160), rows = Math.ceil((half + 1) / group), floor = -80
  const z = Array.from({ length: rows }, (_, j) => S.map(q => db(Math.max(...q.slice(j * group, (j + 1) * group)) / top, floor))), f = z.map((_, j) => ((Math.min(half, j * group + (group - 1) / 2)) * s.fs) / N)
  const a = blank(`X(t,f)=\\sum_{n}x(n)\\,w(n-t)\\,e^{-2\\pi ifn},\\quad ${s.tex}`), peak = S.map(q => q.indexOf(Math.max(...q))), lo = Math.min(...peak), hi = Math.max(...peak), hz = (k: number) => (k * s.fs) / N
  a.answer = lo === hi ? `\\text{strongest all the time: }${tex(hz(lo), 6)}\\text{ Hz}` : `\\text{strongest from }${tex(hz(lo), 6)}\\text{ to }${tex(hz(hi), 6)}\\text{ Hz}`
  a.say = lo === hi ? `The strongest frequency stays at ${text(hz(lo), 6)} Hz.` : `The strongest frequency starts at ${text(hz(peak[0]), 6)} Hz and ends at ${text(hz(peak[peak.length - 1]), 6)} Hz.`
  a.facts.push(fact('Signal', s.what), fact('Window', `${seg} samples, ${text(seg / s.fs, 4)} s`, windowName(r.q.window)), fact('Step in time', `${text(hop / s.fs, 4)} s`), fact('Step in frequency', `${text(s.fs / seg, 4)} Hz`, 'A longer window separates frequencies better, and a shorter window separates times better.'), fact('Places of the window', t.length))
  a.field = { title: 'Spectrogram', x: t, y: f, z, names: ['time (s)', 'frequency (Hz)'], note: 'In decibels below the highest value.' }
  a.plots.push({ title: 'The signal', xLabel: 't (s)', series: [drawn('signal', s.v, s.fs, 0)] }, { title: 'Strongest frequency', xLabel: 't (s)', yLabel: 'Hz', series: [line('frequency', peak.map((k, i) => [t[i], hz(k)]), 0)] })
  const g = Math.max(1, Math.floor(t.length / 16)); a.tables.push({ title: 'Strongest frequency at each time', head: ['Time (s)', 'Frequency (Hz)', 'Amplitude'], digits: [6, 7, 5], rows: t.flatMap((v, i) => (i % g ? [] : [[v, hz(peak[i]), S[i][peak[i]]]])) })
  return a
}

// ------------------------------------------------------------ convolution
export const CONVOLUTIONS = [pick('linear', 'Convolution of lists', 'Σ a(k) b(n − k). It also multiplies two polynomials.'), pick('circular', 'Circular convolution', 'The lists repeat, as in a product of two DFTs.'), pick('cont', 'Convolution of functions', '∫ f(τ) g(t − τ) dτ, as a formula when one can be found.'), pick('cross', 'Cross-correlation', 'Σ a(n + lag) b(n): how well two signals match after a shift.'), pick('auto', 'Autocorrelation', 'A signal against itself. A repeat shows up as a peak.')]
export function solveConvolve(r: Reader): NumAnswer {
  if (r.q.method === 'cont') return smooth(r)
  const m = r.q.method, get = (k: string, what: string): number[] => { const v = letterIn(r, k); if (!v) { const l = r.numbers(k, what); if (l.length > 20000) throw new MathError('Use at most 20000 values', 'limit'); return l } return readSignal(r, k).v }
  const A = get('a', 'the first list'), B = m === 'auto' ? A : get('b', 'the second list'), shown = (v: number[]) => (v.length <= 10 ? `\\left[${list(v)}\\right]` : `\\text{(${v.length} values)}`), big = (v: ArrayLike<number>) => Array.from(v).reduce((p, q) => Math.max(p, Math.abs(q)), 0)
  if (!A.length || !B.length) throw new MathError('Enter two lists of numbers')
  if (m === 'linear' || m === 'circular') {
    const L = Math.max(A.length, B.length), N = m === 'circular' ? (r.text('len') ? r.whole('len', 'the length', 1, 20000) : L) : A.length + B.length - 1, full = convolve(A, B)
    const y = m === 'linear' ? [...full] : full.reduce((s, v, i) => { s[i % N] += v; return s }, Array<number>(N).fill(0)), size0 = big(y) || 1, ints = [...A, ...B].every(Number.isInteger), c = y.map(v => (ints ? Math.round(v) : Math.abs(v) < 1e-14 * size0 ? 0 : v))
    const a = blank(`${shown(A)}${m === 'linear' ? '*' : `\\circledast_{${N}}`}${shown(B)}`)
    a.answer = c.length <= 24 ? `\\left[${list(c, 8)}\\right]` : `\\text{${c.length} values, the largest is }${tex(Math.max(...c), 6)}`; a.store = c.length <= 200 ? `{${c.map(v => text(v, 12)).join(', ')}}` : ''
    a.say = `The result has ${c.length} values.${m === 'linear' ? ' Its sum is the product of the sums of both lists.' : ''}`
    a.facts.push(fact('Sum of the result', c.reduce((p, q) => p + q, 0), undefined, 8), fact('Product of the sums', A.reduce((p, q) => p + q, 0) * B.reduce((p, q) => p + q, 0), undefined, 8))
    const dots = (name: string, v: number[], hue: number): Series => ({ name, points: thin(v.map((q, i): [number, number] => [i, q])), look: 'main', hue, dots: v.length <= 60 })
    a.plots.push({ title: 'The two lists', xLabel: 'n', whole: true, series: [dots('a', A, 0), dots('b', B, 1)] }, { title: 'The result', xLabel: 'n', whole: true, series: [dots('a * b', c, 0)] })
    if (A.length * B.length <= 144 && m === 'linear') a.steps = [table('Each product, on its place', ['n', ...c.map((_, i) => String(i))], [...B.map((q, j) => [`${text(q)} · a`, ...c.map((_, i) => (i >= j && i - j < A.length ? q * A[i - j] : ''))]), ['Sum', ...c]])]
    a.tables.push(table('Values', ['n', 'Value'], c.slice(0, 200).map((v, i) => [i, v])))
    return a
  }
  const flat = r.q.flat === 'yes', cut = (v: number[]) => { const q = v.reduce((p, x) => p + x, 0) / v.length; return flat ? v.map(x => x - q) : v }, a1 = cut(A), b1 = cut(B), y = correlate(a1, b1), scale = Math.sqrt(a1.reduce((p, q) => p + q * q, 0) * b1.reduce((p, q) => p + q * q, 0)), norm = r.q.norm === 'yes', fs = rate(r), ints = !norm && [...a1, ...b1].every(Number.isInteger)
  if (norm && !scale) throw new MathError('A signal without any change cannot be scaled to 1')
  const v = Array.from(y, q => (ints ? Math.round(q) : (Math.abs(q) < 1e-13 * scale ? 0 : q) / (norm ? scale : 1))), lag = (i: number) => i - (B.length - 1), best = v.reduce((p, q, i) => (q > v[p] ? i : p), 0)
  const a = blank(m === 'auto' ? `r(\\ell)=\\sum_n a(n+\\ell)\\,a(n),\\quad a=${shown(A)}` : `r(\\ell)=\\sum_n a(n+\\ell)\\,b(n),\\quad a=${shown(A)},\\;b=${shown(B)}`)
  a.answer = v.length <= 24 ? `r=\\left[${list(v, 6)}\\right]` : `\\text{largest: }${tex(v[best], 6)}\\text{ at the lag }${lag(best)}`
  a.store = v.length <= 200 ? `{${v.map(q => text(q, 12)).join(', ')}}` : ''
  if (m === 'cross') { a.say = `Both match best at a lag of ${lag(best)} ${Math.abs(lag(best)) === 1 ? 'sample' : 'samples'}${lag(best) ? `, so the first signal is ${lag(best) > 0 ? 'later' : 'earlier'} by ${text(Math.abs(lag(best)) / fs, 5)} s` : ''}.`; a.facts.push(fact('Lag', lag(best), 'In samples.'), fact('Delay', `${text(lag(best) / fs, 6)} s`)) }
  else {
    // The first high peak after the center has fallen
    const z = v.slice(B.length - 1), low = z.findIndex(q => q < 0.2 * z[0]), p = low < 0 ? -1 : z.reduce((b, q, i) => (i > low && i < z.length - 1 && i <= 0.9 * z.length && q >= z[i - 1] && q > z[i + 1] && (b < 0 || q > z[b]) ? i : b), -1), sure = p > 0 && (z[p] / (z.length - p)) / (z[0] / z.length) > 0.3
    a.say = sure ? `The signal repeats after ${p} samples, which is ${text(p / fs, 5)} s or ${text(fs / p, 5)} Hz.` : 'There is no clear repeat.'
    a.facts.push(fact('Value at lag 0', z[0], 'The energy of the signal.', 8), ...(sure ? [fact('Period', `${p} samples`), fact('Repeat rate', `${text(fs / p, 6)} Hz`)] : []))
  }
  a.facts.push(fact('Largest value', v[best], undefined, 7))
  a.plots.push({ title: m === 'auto' ? 'The signal' : 'The two signals', xLabel: 't (s)', series: [drawn('a', A, fs, 0), ...(m === 'auto' ? [] : [drawn('b', B, fs, 1)])] }, { title: m === 'auto' ? 'Autocorrelation' : 'Cross-correlation', xLabel: 'lag (samples)', series: [{ name: 'r', points: thin(v.map((q, i): [number, number] => [lag(i), q])), look: 'main', hue: 0, dots: v.length <= 60 }] })
  const mid = m === 'auto' ? B.length - 1 : Math.max(0, best - 20); a.tables.push(table('Values', ['Lag', 'Value'], v.slice(mid, mid + 60).map((q, i) => [lag(mid + i), q])))
  return a
}
function smooth(r: Reader): NumAnswer {
  const F = r.one('f', 'the first function'), G = r.one('g', 'the second function')
  if (F.v !== 't' || G.v !== 't') { const n = [F, G].find(q => q.v !== 't' && r.letters(q.raw).length); if (n) throw new MathError(`Use the letter t in both functions, and not ${n.v}`) }
  const a = blank(`\\left(${F.latex}\\right)*\\left(${G.latex}\\right)=\\int_{-\\infty}^{\\infty}f(\\tau)\\,g(t-\\tau)\\,d\\tau`), f = realFn(F.e, 't'), g = realFn(G.e, 't')
  if (!f || !g) throw new MathError('Both functions need real values')
  // By numbers: fine samples on a range where both have faded away
  const reach = (h: (x: number) => number): [number, number] => { const at = Array.from({ length: 4001 }, (_, i) => -50 + i / 40).filter(x => Math.abs(h(x)) > 1e-10); return at.length ? [at[0] - 0.05, at[at.length - 1] + 0.05] : [-1, 1] }
  if ([F.e, G.e].some(e => contains(e, x => x.k === 'fn' && x.name === 'dirac'))) {
    const p = forward(F.e, 't', 'angular', 'omega'), q = forward(G.e, 't', 'angular', 'omega'), s = p && q && !p.d.length && !q.d.length ? backward(simplify(mul_(p.e, q.e)), 'omega', 'angular', 't') : null
    if (!s) throw new MathError('No formula was found for this convolution with an impulse')
    const e = simplify(show(s, 't')), c = curve(s.e, 't')
    a.answer = `(f*g)(t)=${toLatex(e)}`; a.store = toText(e).replace(/\s{2,}/g, ' '); a.say = 'The result is exact. An impulse only moves and scales the other function.'
    a.plots.push({ title: 'The convolution', xLabel: 't', series: [line('f * g', curveOf(t => c([t + 1e-9, 0])[0], -5, 10, 600), 0)] })
    return a
  }
  const [a1, b1] = reach(f), [a2, b2] = reach(g), open = [a1, a2].some(x => x < -49) || [b1, b2].some(x => x > 49)
  if ((a1 < -49 && b2 > 49) || (a2 < -49 && b1 > 49) || (a1 < -49 && b1 > 49) || (a2 < -49 && b2 > 49)) throw new MathError('One of the functions does not fade away, so this integral has no value. Try a factor such as e^(-t) u(t).')
  const n = 4096, h = Math.max(b1 - a1, b2 - a2) / n, mid = (q: (x: number) => number, s: number, m: number) => Float64Array.from({ length: m }, (_, i) => { const v = q(s + (i + 0.5) * h); return Number.isFinite(v) ? v : 0 }), y = convolve(mid(f, a1, Math.ceil((b1 - a1) / h)), mid(g, a2, Math.ceil((b2 - a2) / h))), t0 = a1 + a2 + h, hi = open ? Math.min(b1 + b2, a1 + a2 + 100) : b1 + b2, P = Array.from(y, (v, i): [number, number] => [t0 + i * h, v * h]).filter(p => p[0] <= hi)
  let exact: Expr | null = null
  const top = Math.max(...P.map(p => Math.abs(p[1])), 1e-300)
  quiet(() => {
    const p = forward(F.e, 't', 'angular', 'omega'), q = forward(G.e, 't', 'angular', 'omega')
    if (!p || !q || p.d.length || q.d.length) return null
    const s = backward(simplify(mul_(p.e, q.e)), 'omega', 'angular', 't') ?? null
    if (!s) return null
    const e = simplify(show(s, 't')), c = curve(e, 't')
    if (!s.d.length && [0.07, 0.23, 0.41, 0.63, 0.82].every(u => { const k = P[Math.floor(u * (P.length - 1))], z = c([k[0], 0]); return Math.abs(z[0] - k[1]) < 0.004 * top && Math.abs(z[1]) < 1e-9 * top + 1e-12 })) exact = e
    return null
  })
  const best = P.reduce((p, q) => (q[1] > p[1] ? q : p)), area = P.reduce((s, p) => s + p[1] * h, 0)
  a.answer = exact ? `(f*g)(t)=${toLatex(exact)}` : `\\max(f*g)\\approx ${tex(best[1], 5)}\\text{ at }t\\approx ${tex(best[0], 4)}`; a.store = exact ? toText(exact).replace(/\s{2,}/g, ' ') : ''
  a.say = exact ? `The result is exact, and it was compared with numbers. It is highest near t = ${text(best[0], 4)}.` : `No short formula was found, so the result was calculated with numbers. It is highest near t = ${text(best[0], 4)}.`
  a.facts.push(fact('Highest value', best[1], undefined, 5), ...(open ? [] : [fact('Area under the result', area, 'It is the product of the areas under both functions.', 5)]))
  const lo = Math.max(P[0][0], -30), up = P.findLastIndex(p => Math.abs(p[1]) > 1e-3 * top), end = P[Math.min(P.length - 1, up + 40)][0], cut = (p: [number, number][]) => p.filter(q => q[0] >= lo - 0.3 && q[0] <= Math.min(end, lo + 60) + 0.3)
  a.plots.push({ title: 'The two functions', xLabel: 't', series: [line('f', cut(curveOf(f, lo - 0.3, Math.min(end, lo + 60), 700)), 0), line('g', cut(curveOf(g, lo - 0.3, Math.min(end, lo + 60), 700)), 1)] }, { title: 'Their convolution', xLabel: 't', series: [line('f * g', thin(cut(P)), 0)] })
  const k = Math.max(1, Math.floor(up / 16)); a.tables.push({ title: 'Values', head: ['t', 'f * g'], digits: [5, 6], rows: P.slice(0, up + 1).filter((_, i) => i % k === 0).map(p => [p[0], p[1]]) })
  return a
}

// ------------------------------------------------------------ filters
export const FILTERS = [pick('butter', 'Butterworth', 'Flat where it passes, with a gentle slope. An IIR filter.', 'With feedback (IIR)'), pick('cheby1', 'Chebyshev I', 'A steeper slope, with a small ripple where it passes.', 'With feedback (IIR)'), pick('cheby2', 'Chebyshev II', 'A steeper slope, with a ripple where it stops.', 'With feedback (IIR)'), pick('fir', 'Windowed sinc', 'An FIR filter. It delays all frequencies by the same time, so shapes stay as they are.', 'Without feedback (FIR)'), pick('mean', 'Moving average', 'The mean of the last samples. It smooths noise.', 'Without feedback (FIR)'), pick('own', 'Your own coefficients', 'The frequency response of any b and a.', 'Your own')]
export function solveFilter(r: Reader): NumAnswer {
  const m = r.q.method, fs = rate(r), band = (['mean', 'own'].includes(m) ? 'low' : r.q.band) as Band, two = band === 'pass' || band === 'stop', nice = m !== 'mean' && m !== 'own', f1 = nice ? r.value('f1', two ? 'the lower edge' : 'the edge') : 0, f2 = nice && two ? r.value('f2', 'the upper edge') : 0
  if (nice && (!(f1 > 0) || f1 >= fs / 2 || (two && (f2 <= f1 || f2 >= fs / 2)))) throw new MathError(`The ${two ? 'edges' : 'edge'} must lie between 0 and ${text(fs / 2)} Hz, which is half the sampling frequency${two ? ', the lower one first' : ''}`)
  const n = m === 'butter' || m === 'cheby1' || m === 'cheby2' ? r.whole('n', 'the order', 1, 20) : 0, rip = m === 'cheby1' ? r.value('ripple', 'the ripple') : 1, stop = m === 'cheby2' ? r.value('stop', 'the damping') : 40
  if (!(rip > 0) || !(stop > 0)) throw new MathError('The ripple and the damping must be above 0 dB')
  let taps = m === 'fir' || m === 'mean' ? r.whole('taps', m === 'mean' ? 'the number of samples' : 'the length', 2, 2001) : 0
  if (m === 'fir' && (band === 'high' || band === 'stop') && taps % 2 === 0) { taps++; r.notes.push(`The length is ${taps}, because this kind of filter needs an odd length.`) }
  const F: Filter = m === 'fir' ? fir(band, taps, fs, f1, f2, r.q.window, beta(r)) : m === 'mean' ? average(taps) : m === 'own' ? own(r) : iir(m, band, n, fs, f1, f2, rip, stop)
  const H = (f: number) => valueAt(F, (2 * Math.PI * f) / fs), g = (f: number) => cabs(H(f)), a = blank(''), M = 800, grid = Array.from({ length: M + 1 }, (_, i) => (fs / 2) * (i / M)), h = grid.map(H), top = Math.max(...h.map(cabs))
  const NAME: Record<Band, string> = { low: 'low-pass', high: 'high-pass', pass: 'band-pass', stop: 'band-stop' }, title = m === 'own' ? 'filter with your coefficients' : m === 'mean' ? `moving average of ${taps} samples` : `${NAME[band]} filter`
  a.asked = `\\text{${m === 'butter' ? 'Butterworth ' : m === 'cheby1' ? 'Chebyshev I ' : m === 'cheby2' ? 'Chebyshev II ' : m === 'fir' ? `FIR (${windowName(r.q.window).replace(/ \(.*/, '')} window) ` : ''}${title}}${nice ? `,\\quad ${two ? `${tex(f1)}\\text{ to }${tex(f2)}` : tex(f1)}\\text{ Hz of }${tex(fs)}\\text{ Hz}` : ''}`
  // Poles outside the circle make the output grow
  let poles = F.p, zeros = F.z
  if (!poles.length && F.a.length > 1) poles = roots(F.a)
  if (!zeros.length && F.b.length > 1 && F.b.length <= 40) zeros = roots(F.b)
  const wild = poles.some(q => cabs(q) >= 1 - 1e-12), poly = (c: number[]) => { let t = ''; c.forEach((v, i) => { if (Math.abs(v) < 1e-14 * Math.max(...c.map(Math.abs))) return; const s = tex(Math.abs(v), 5); t += `${v < 0 ? '-' : t ? '+' : ''}${i && s === '1' ? '' : s}${i ? `z^{-${i}}` : ''}` }); return t || '0' }
  a.answer = F.b.length <= 7 && F.a.length <= 7 ? `H(z)=${F.a.length > 1 ? `\\frac{${poly(F.b)}}{${poly(F.a)}}` : poly(F.b)}` : `H(z)\\text{ with }${F.b.length}\\text{ numbers }b${F.a.length > 1 ? `\\text{ and }${F.a.length}\\text{ numbers }a` : ''}`
  a.store = F.fir && F.b.length <= 200 ? `{${F.b.map(v => text(v, 12)).join(', ')}}` : ''
  // The places where the gain is 3 dB below its highest value, sharpened by halving
  const half = top / Math.SQRT2, edges: number[] = []
  for (let i = 1; i <= M; i++) if (cabs(h[i - 1]) >= half !== cabs(h[i]) >= half) { let lo = grid[i - 1], hi = grid[i]; const up = g(lo) < half; for (let k = 0; k < 50; k++) { const c = (lo + hi) / 2; if (g(c) < half === up) lo = c; else hi = c } edges.push((lo + hi) / 2) }
  a.ok = !wild
  a.say = wild ? 'This filter is not stable: a pole lies on or outside the unit circle, so its output can grow without limit.' : edges.length && edges.length <= 4 ? `The gain falls to −3 dB at ${edges.map(e => `${text(e, 6)} Hz`).join(' and ')}. The filter is stable.` : `The highest gain is ${text(Math.abs(top - 1) < 1e-12 ? 0 : 20 * Math.log10(top), 4)} dB. The filter is stable.`
  if (wild) a.warnings.push('The output of this filter grows without limit.')
  const shown = (v: number) => (v < 1e-9 * top ? '0' : `${text(v, 5)} (${text(Math.abs(v - 1) < 1e-12 ? 0 : db(v), 4)} dB)`)
  a.facts.push(...(edges.length && edges.length <= 4 ? [fact(edges.length > 1 ? '−3 dB places' : '−3 dB place', edges.map(e => `${text(e, 6)} Hz`).join(', '))] : []), fact('Gain at 0 Hz', shown(g(0))), fact(`Gain at ${text(fs / 2)} Hz`, shown(g(fs / 2))), fact('Stable', wild ? 'no' : 'yes', 'All poles must lie inside the unit circle.'), ...(poles.length ? [fact('Largest pole', Math.max(...poles.map(cabs)), 'Close to 1 means that the output rings for a long time.', 5)] : []))
  if (F.fir) { const sym1 = F.b.every((v, i) => Math.abs(v - F.b[F.b.length - 1 - i]) < 1e-12); if (sym1) a.facts.push(fact('Delay', `${text((F.b.length - 1) / 2)} samples, ${text((F.b.length - 1) / 2 / fs, 4)} s`, 'The same for all frequencies.')) }
  a.plots.push({ title: 'Gain', xLabel: HZ, yLabel: 'dB', series: [line('gain', h.map((z, i): [number, number] => [grid[i], db(cabs(z), -120)]), 0), ...(nice ? [level('−3 dB', -3.0103, 0, fs / 2)] : [])] })
  let last = 0, turn = 0; const ph = h.map((z, i): [number, number] => { if (cabs(z) < 1e-6 * top) return [grid[i], NaN]; let p = carg(z); while (p + turn - last > Math.PI) turn -= 2 * Math.PI; while (p + turn - last < -Math.PI) turn += 2 * Math.PI; last = p + turn; return [grid[i], (last * 180) / Math.PI] })
  a.plots.push({ title: 'Phase', xLabel: HZ, yLabel: 'degrees', series: [line('phase', ph, 2)] })
  const L = F.fir ? Math.min(400, Math.max(12, F.b.length + 4)) : Math.min(400, Math.max(30, Math.ceil(Math.log(1e-3) / Math.log(Math.min(0.99, Math.max(...poles.map(cabs), 0.1)))))), one = run(F, Array.from({ length: L }, (_, i) => (i ? 0 : 1))), step = run(F, Array<number>(L).fill(1)), pts = (v: ArrayLike<number>) => Array.from(v, (y, i): [number, number] => [i, y])
  a.plots.push({ title: 'Answer to one impulse and to a step', xLabel: 'n', whole: true, series: [{ ...line('impulse', pts(one), 0), dots: L <= 40 }, { ...line('step', pts(step), 1), dots: L <= 40 }] })
  if (r.text('x')) {
    const s = readSignal(r), zero0 = r.q.both === 'yes', y = wild ? null : zero0 ? runBoth(F, s.v) : run(F, s.v)
    if (y) {
      a.plots.unshift({ title: zero0 ? 'The signal before and after, filtered in both directions' : 'The signal before and after', xLabel: 't (s)', series: [drawn('before', s.v, fs, 6), drawn('after', y, fs, 0)] })
      const N = s.v.length, sp = (v: ArrayLike<number>) => { const w = windowOf('hann', N, 0, true), X = fft(wave(Array.from(v, (q, i) => q * w[i]))); return thin(Array.from({ length: Math.floor(N / 2) + 1 }, (_, k): [number, number] => [(k * fs) / N, (4 * size(X, k)) / N])) }
      a.plots.splice(1, 0, { title: 'Amplitude spectrum before and after', xLabel: HZ, series: [line('before', sp(s.v), 6), line('after', sp(y), 0)] })
      a.tables.push({ title: 'The signal', head: ['Time (s)', 'Before', 'After'], digits: [7, 6, 6], rows: s.v.slice(0, 200).map((v, i) => [i / fs, v, y[i]]), ...(N > 200 && { note: `The first 200 of ${N} samples.` }) })
      if (zero0) a.notes.push('Filtering in both directions removes the delay, and it doubles the damping in dB. It needs the whole signal at once.')
    }
  }
  if (zeros.length + poles.length && zeros.length <= 60) {
    const circle = Array.from({ length: 121 }, (_, i): [number, number] => [Math.cos((2 * Math.PI * i) / 120), Math.sin((2 * Math.PI * i) / 120)]), far = Math.max(1.15, ...[...zeros, ...poles].map(q => Math.min(3, cabs(q) * 1.1))), dots = (l: Z[], look: 'main' | 'other', name: string) => l.filter(q => cabs(q) < 3.2).map((q, i) => ({ t: 'dot' as const, p: [q[0], q[1]] as [number, number], look, ...(l.length <= 4 && i === 0 && { name }) }))
    a.drawings = [{ title: 'Poles and zeros', shapes: [{ t: 'line', p: circle, closed: true, look: 'dim' }, ...dots(zeros, 'other', 'zero'), ...dots(poles, 'main', 'pole')], box: [-far, -far, far, far], note: 'Poles are blue and zeros are orange. The filter is stable when all poles lie inside the circle.' } as Drawing]
  }
  const K = Math.max(F.b.length, F.a.length > 1 ? F.a.length : 0); a.tables.push({ title: 'Coefficients', head: F.a.length > 1 ? ['Power of 1/z', 'b', 'a'] : ['Power of 1/z', 'b'], digits: [0, 12, 12], rows: Array.from({ length: K }, (_, i) => (F.a.length > 1 ? [i, F.b[i] ?? 0, F.a[i] ?? 0] : [i, F.b[i]])), note: F.a.length > 1 ? 'y(n) = Σ b(k) x(n − k) − Σ a(k) y(n − k), where the second sum starts at k = 1.' : 'y(n) = Σ b(k) x(n − k)' })
  return a
}
function own(r: Reader): Filter {
  const b = r.numbers('bs', 'the numbers b'), a = r.text('as') ? r.numbers('as', 'the numbers a') : [1]
  if (!b.length || !a[0]) throw new MathError('b needs at least one number, and the first number of a cannot be 0')
  if (a.length > 40 || b.length > 2001) throw new MathError('Use at most 40 numbers a and 2001 numbers b', 'limit')
  return ownFilter(b, a)
}
/** The roots of a polynomial from the eigenvalues of its companion matrix. Zeros at the end are roots at 0. */
function roots(c0: number[]): Z[] {
  const c = [...c0]; let k = 0
  while (c.length > 1 && !c[c.length - 1]) { c.pop(); k++ }
  while (c.length > 1 && !c[0]) c.shift()
  const n = c.length - 1, zero0 = Array.from({ length: k }, (): Z => [0, 0])
  if (n < 1) return zero0
  const A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i ? (i - 1 === j ? 1 : 0) : -c[j + 1] / c[0])))
  return [...eig(Mat.from(A)).values.map((v): Z => [v[0], Math.abs(v[1]) < 1e-13 ? 0 : v[1]]), ...zero0]
}

// ------------------------------------------------------------ sampling
export const SAMPLINGS = [pick('alias', 'Aliasing', 'The false frequency that shows up when a wave is sampled too slowly.'), pick('rebuild', 'Rebuild from samples', 'Whittaker and Shannon: the signal from its samples, with one sinc for each sample.'), pick('resample', 'Change the sampling frequency', 'New samples at another rate. A low-pass filter goes first when the rate falls.')]
export function solveSampling(r: Reader): NumAnswer {
  const m = r.q.method, fs = rate(r)
  if (m === 'alias') {
    const f = r.value('f0', 'the frequency'), k = Math.round(f / fs), al = f - k * fs, seen = Math.abs(al), a = blank(`${tex(f)}\\text{ Hz, sampled }${tex(fs)}\\text{ times a second}`)
    if (!(f > 0)) throw new MathError('The frequency must be above 0')
    const good = f < fs / 2; a.answer = good ? `${tex(f)}\\text{ Hz stays }${tex(f)}\\text{ Hz}` : `${tex(f)}\\text{ Hz looks like }${tex(seen, 10)}\\text{ Hz}`; a.store = store(seen)
    a.ok = true; a.say = good ? `The samples show the right frequency, because ${text(f)} Hz is below half the sampling frequency (${text(fs / 2)} Hz).` : f === fs / 2 ? 'The frequency is exactly half the sampling frequency. The samples can miss the wave completely, so sample a little faster.' : `The samples of ${text(f)} Hz are the same as those of ${text(seen, 8)} Hz.`
    a.facts.push(fact('Frequency that shows', `${text(seen, 8)} Hz`), fact('Highest safe frequency', `${text(fs / 2, 8)} Hz`, 'Nyquist: half the sampling frequency.'), fact('Sample faster than', `${text(2 * f, 8)} Hz`, 'Twice the frequency of the wave.'))
    const T = Math.min(12 / fs, Math.max(6 / fs, seen ? 1.5 / seen : 0)), dots = Array.from({ length: Math.floor(T * fs + 1e-9) + 1 }, (_, i): [number, number] => [i / fs, Math.cos(2 * Math.PI * f * (i / fs))])
    a.plots.push({ title: 'The wave and its samples', xLabel: 't (s)', series: [line(`${text(f)} Hz`, curveOf(t => Math.cos(2 * Math.PI * f * t), 0, T, Math.min(4000, Math.max(400, Math.ceil(24 * f * T)))), 6), ...(good ? [] : [line(`${text(seen, 6)} Hz`, curveOf(t => Math.cos(2 * Math.PI * al * t), 0, T, 500), 0)]), { name: 'samples', points: dots, look: 'main', hue: 5, dots: true, line: false }] })
    a.tables.push(table('All these frequencies give the same samples', ['Frequency (Hz)', 'From'], [seen, ...[1, 2, 3].flatMap(j => [j * fs - seen, j * fs + seen])].map((q, i) => [q, i ? `${Math.ceil(i / 2)} · ${text(fs)} ${i % 2 ? '−' : '+'} ${text(seen, 6)}` : 'the lowest one'])))
    return a
  }
  const s = readSignal(r, 'x', 2), n = s.v.length
  if (m === 'rebuild') {
    if (n > 2000) throw new MathError('Use at most 2000 samples here', 'limit')
    const at = (t: number) => { let y = 0; for (let i = 0; i < n; i++) { const q = t * fs - i; y += s.v[i] * (Math.abs(q) < 1e-12 ? 1 : Math.sin(Math.PI * q) / (Math.PI * q)) } return y }, T = (n - 1) / fs, P = curveOf(at, 0, T, Math.min(1500, Math.max(400, 12 * n))), a = blank(`x(t)=\\sum_n x_n\\,\\operatorname{sinc}\\left(${tex(fs)}\\,t-n\\right),\\quad ${s.tex}`)
    const inner = P.filter(([t]) => t > 0.2 * T && t < 0.8 * T), err = s.f ? Math.max(...inner.map(([t, y]) => Math.abs(y - s.f!(t)))) : null, big = Math.max(...s.v.map(Math.abs), 1e-300)
    a.answer = err !== null ? `\\text{largest gap in the middle: }${tex(err, 3)}` : `\\text{one curve through all ${n} samples}`; a.say = err === null ? 'The curve has no frequency above half the sampling frequency.' : err < 0.08 * big ? 'The samples are close enough together, so the curve follows the signal. The rest of the gap comes from the samples that are missing on both sides.' : 'The curve is not the signal: the signal has frequencies above half the sampling frequency, or a jump. Sample faster.'
    if (err !== null) a.error = { value: err, relative: relative(err, big), kind: 'known' }
    a.plots.push({ title: 'The signal from its samples', xLabel: 't (s)', series: [...(s.f ? [line('signal', curveOf(s.f, 0, T, 1200), 6)] : []), line('rebuilt', P, 0), { name: 'samples', points: s.v.map((v, i): [number, number] => [i / fs, v]), look: 'main', hue: 5, dots: true, line: false }] })
    a.facts.push(fact('Signal', s.what), fact('Highest frequency that can be rebuilt', `${text(fs / 2, 6)} Hz`))
    a.tables.push({ title: 'Values between the samples', head: s.f ? ['t (s)', 'Rebuilt', 'Signal'] : ['t (s)', 'Rebuilt'], digits: [6, 7, 7], rows: Array.from({ length: 17 }, (_, i) => { const t = (T * i) / 16; return s.f ? [t, at(t), s.f(t)] : [t, at(t)] }) })
    return a
  }
  const to = r.value('fs2', 'the new sampling frequency')
  if (!(to > 0)) throw new MathError('The new sampling frequency must be above 0')
  const N = Math.floor(((n - 1) * to) / fs + 1e-9) + 1
  if (N > MOST || N < 2) throw new MathError(N < 2 ? 'Fewer than two samples would be left' : `This makes ${N} samples. The limit is ${MOST}.`, 'limit')
  // Each new sample is a weighted mean of the old ones around it: a sinc for the lower of both rates, under a Kaiser window
  const c = Math.min(1, to / fs), H = 16 / c, y = Array.from({ length: N }, (_, j) => { const p = (j * fs) / to; let v = 0, w = 0; for (let i = Math.max(0, Math.ceil(p - H)); i <= Math.min(n - 1, Math.floor(p + H)); i++) { const q = p - i, u = q / H, k = Math.sqrt(Math.max(0, 1 - u * u)), sinc = Math.abs(q) < 1e-12 ? 1 : Math.sin(Math.PI * c * q) / (Math.PI * c * q), g = sinc * kaiser(k); v += s.v[i] * g; w += g } return Math.abs(v) < 1e-14 * Math.abs(w) ? 0 : v / w })
  const naive = Array.from({ length: N }, (_, j) => { const p = (j * fs) / to; return s.f ? s.f(j / to) : s.v[Math.min(n - 1, Math.round(p))] }), a = blank(`${tex(fs)}\\text{ Hz}\\to ${tex(to)}\\text{ Hz},\\quad ${s.tex}`)
  a.answer = `${n}\\text{ samples become }${N}`; a.store = N <= 200 ? `{${y.map(v => text(v, 10)).join(', ')}}` : ''
  a.say = to < fs ? `Frequencies above ${text(to / 2, 6)} Hz were removed first, because the new rate cannot hold them.` : 'The new samples lie on the smooth curve through the old ones. This adds no new detail.'
  a.facts.push(fact('Signal', s.what), fact('Ratio', to / fs, undefined, 6), fact('Highest frequency before', `${text(fs / 2, 6)} Hz`), fact('Highest frequency after', `${text(Math.min(fs, to) / 2, 6)} Hz`))
  const sp = (v: number[], f: number) => { const L = v.length, w = windowOf('hann', L, 0, true), X = fft(wave(v.map((q, i) => q * w[i]))); return thin(Array.from({ length: Math.floor(L / 2) + 1 }, (_, k): [number, number] => [(k * f) / L, (4 * size(X, k)) / L])) }
  a.plots.push({ title: 'Old and new samples', xLabel: 't (s)', series: [drawn('before', s.v, fs, 6), { ...drawn('after', y, to, 0), dots: N <= 120 }] }, { title: 'Amplitude spectrum', xLabel: HZ, series: [line('before', sp(s.v, fs), 6), line('after', sp(y, to), 0), ...(to < fs ? [line('without the filter', sp(naive, to), 1)] : [])] })
  a.tables.push({ title: 'New samples', head: ['Time (s)', 'Value'], digits: [8, 9], rows: y.slice(0, 200).map((v, i) => [i / to, v]), ...(N > 200 && { note: `The first 200 of ${N} samples.` }) })
  return a
}
const kaiser = (k: number) => { let s = 1, t = 1; for (let i = 1; i < 40; i++) { t *= ((8 * k) / (2 * i)) ** 2; s += t; if (t < 1e-14 * s) break } return s }
