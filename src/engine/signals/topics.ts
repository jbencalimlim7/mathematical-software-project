import type { Reader } from '../numerical/read'
import type { Box, Fields, Topic } from '../numerical/topics'
import type { NumAnswer, SignalId } from '../numerical/types'
import { WINDOWS } from './fft'
import { FORMS, NORMS, solveSeries, solveTransform, TRANSFORMS } from './formula'
import { signalReader } from './read'
import { CONVOLUTIONS, FILTERS, POWERS, SAMPLINGS, solveConvolve, solveFilter, solvePower, solveSampling, solveSpectrum, solveStft, SPECTRA, STFT } from './work'

/** The topics of the Fourier and Signals page. */
const is = (...v: string[]) => (f: Fields) => v.includes(f.method), not = (...v: string[]) => (f: Fields) => !v.includes(f.method)
const KEYS = ['π', '^', '√', 'ω', 'δ', '∞']
const HINT = 'sin(2 pi 5 t), 1, 2, 3 or a column'
const signal = (or: string, when?: Box['when'], label = 'Signal: a formula of t, samples, or the name of a data column'): Box => ({ k: 'x', label, kind: 'area', or, hint: HINT, ...(when && { when }) })
const FS = (or: string, when?: Box['when']): Box => ({ k: 'fs', label: 'Sampling frequency (Hz)', kind: 'text', or, ...(when && { when }) })
const DUR = (or: string, when?: Box['when']): Box => ({ k: 'dur', label: 'Duration (s), for a formula', kind: 'text', or, ...(when && { when }) })
const NOISE = (when?: Box['when']): Box => ({ k: 'noise', label: 'Added noise', kind: 'text', or: '', hint: '0', more: true, ...(when && { when }) })
const WINDOW = (or: string, when: Box['when'] = () => true): Box[] => [{ k: 'window', label: 'Window', kind: 'choice', or, options: WINDOWS, when }, { k: 'beta', label: 'β of the Kaiser window', kind: 'text', or: '8.6', when: f => f.window === 'kaiser' && !!when!(f) }]
const two = (f: Fields) => ['pass', 'stop'].includes(f.band), made = not('mean', 'own')

export const SIGNALS: Topic[] = [
  { id: 'ftrans', name: 'Fourier transform', hint: 'The spectrum of a formula, and the way back, with impulses, steps and letters', button: 'Transform', methods: () => TRANSFORMS,
    boxes: [{ k: 'f', label: 'Formula', kind: 'text', or: 'e^(-2 abs(t))', full: true, hint: 'e^(-t) u(t)' }, { k: 'norm', label: 'Form of the integral', kind: 'choice', or: 'angular', options: NORMS }, { k: 'width', label: 'Draw as far as', kind: 'text', or: '', hint: 'automatic', more: true }],
    tags: ['Fading exponential', 'Pulse', 'Damped wave', 'Bell curve with a letter', 'Cosine', 'Unit step', 'Rational', 'Sinc', 'No rule fits', 'Back: exponential', 'Back: a pulse', 'Back: a resonance'],
    examples: [{ method: 'forward', f: 'e^(-2 abs(t))' }, { method: 'forward', f: 'rect(t)' }, { method: 'forward', f: 'e^(-t) cos(6 t) u(t)' }, { method: 'forward', f: 'e^(-a t^2)' }, { method: 'forward', f: '3 cos(2 pi 5 t)', norm: 'hertz' }, { method: 'forward', f: 'u(t)' }, { method: 'forward', f: '1/(t^2 + 2 t + 5)' }, { method: 'forward', f: 'sinc(t)', norm: 'hertz' }, { method: 'forward', f: 'e^(-t^4)' }, { method: 'back', f: '1/((1 + i ω)(2 + i ω))' }, { method: 'back', f: '2 sin(ω)/ω' }, { method: 'back', f: '1/((i ω)^2 + 2 i ω + 26)' }], keys: KEYS },
  { id: 'fseries', name: 'Fourier series', hint: 'A repeated signal as a sum of waves, with exact formulas for the coefficients', button: 'Expand', methods: () => FORMS,
    boxes: [{ k: 'f', label: 'Signal in one period', kind: 'math', or: 'x', full: true }, { k: 'a', label: 'Start of the period', kind: 'text', or: '-pi' }, { k: 'b', label: 'End of the period', kind: 'text', or: 'pi' }, { k: 'n', label: 'Number of terms', kind: 'whole', or: '7', min: 1, max: 200 }],
    tags: ['Sawtooth', 'Square wave', 'Triangle', 'Parabola', 'Rectified sine', 'Exponential', 'A pulse'],
    examples: [{ method: 'real', f: 'x', a: '-pi', b: 'pi', n: '7' }, { method: 'real', f: 'sign(x)', a: '-pi', b: 'pi', n: '15' }, { method: 'phase', f: 'abs(x)', a: '-1', b: '1', n: '5' }, { method: 'real', f: 'x^2', a: '-pi', b: 'pi', n: '6' }, { method: 'real', f: 'abs(sin(x))', a: '-pi', b: 'pi', n: '8' }, { method: 'complex', f: 'e^x', a: '-1', b: '1', n: '10' }, { method: 'complex', f: 'rect(x)', a: '-2', b: '2', n: '12' }] },
  { id: 'spectrum', name: 'Spectrum (FFT)', hint: 'Which frequencies a signal has: DFT, fast transform, its inverse and DTFT, with windows', button: 'Calculate', methods: () => SPECTRA,
    boxes: [signal('2 sin(2 pi 50 t) + sin(2 pi 120 t)', not('back')), { k: 'spec', label: 'Values X(0), X(1), …, with commas', kind: 'area', or: '10, -2+2i, -2, -2-2i', when: is('back') }, FS('1000'), DUR('0.5', not('back')), ...WINDOW('rect', not('back')), { k: 'nfft', label: 'Transform length', kind: 'text', or: '', hint: 'as the signal', when: is('fft') }, { k: 'scale', label: 'Scale', kind: 'choice', or: 'amp', options: [['amp', 'Amplitude'], ['db', 'Decibels']], when: is('fft') }, NOISE(not('back'))],
    tags: ['Two waves', 'Waves in noise', 'Four samples', 'Between two steps', 'Square wave', 'Back to samples', 'DTFT of three samples'],
    examples: [{ method: 'fft', x: '2 sin(2 pi 50 t) + sin(2 pi 120 t)', fs: '1000', dur: '0.5', window: 'rect' }, { method: 'fft', x: 'sin(2 pi 50 t) + 0.5 sin(2 pi 120 t)', fs: '1000', dur: '1', window: 'hann', noise: '1' }, { method: 'fft', x: '1, 2, 3, 4', fs: '1', window: 'rect' }, { method: 'fft', x: 'cos(2 pi 10.4 t)', fs: '100', dur: '1', window: 'blackman', nfft: '1024', scale: 'db' }, { method: 'fft', x: 'square(2 pi 5 t)', fs: '500', dur: '2', window: 'rect' }, { method: 'back', spec: '10, -2+2i, -2, -2-2i', fs: '1' }, { method: 'dtft', x: '1, 1, 1', fs: '1', window: 'rect' }], keys: KEYS },
  { id: 'psd', name: 'Power spectrum', hint: 'How the power of a signal is spread over the frequencies', button: 'Calculate', methods: () => POWERS,
    boxes: [signal('sin(2 pi 60 t) + 0.3 sin(2 pi 170 t)'), FS('1000'), DUR('4'), ...WINDOW('hann'), { k: 'seg', label: 'Length of a part', kind: 'text', or: '', hint: 'automatic', when: is('welch') }, { k: 'scale', label: 'Scale', kind: 'choice', or: 'db', options: [['db', 'Decibels'], ['linear', 'Linear']] }, { k: 'flat', label: 'Take off the mean', kind: 'choice', or: 'yes', options: [['yes', 'Yes'], ['no', 'No']], more: true }, { ...NOISE(), more: false, or: '0.8' }],
    tags: ['Waves in noise', 'Only noise', 'Rough and sharp'],
    examples: [{ method: 'welch', x: 'sin(2 pi 60 t) + 0.3 sin(2 pi 170 t)', fs: '1000', dur: '4', noise: '0.8' }, { method: 'welch', x: '0 t', fs: '1000', dur: '8', noise: '1', seg: '256', scale: 'linear' }, { method: 'period', x: 'sin(2 pi 60 t) + sin(2 pi 61 t)', fs: '500', dur: '4', noise: '0.5' }], keys: KEYS },
  { id: 'stft', name: 'Spectrogram', hint: 'How the frequencies change with time: the short-time Fourier transform', button: 'Calculate', methods: () => STFT,
    boxes: [signal('sin(2 pi (20 t + 40 t^2))'), FS('1000'), DUR('2'), ...WINDOW('hann'), { k: 'seg', label: 'Window length (samples)', kind: 'text', or: '', hint: 'automatic' }, { k: 'over', label: 'Overlap (%)', kind: 'text', or: '75' }, { k: 'nfft', label: 'Transform length', kind: 'text', or: '', hint: 'as the window', more: true }, NOISE()],
    tags: ['Rising tone', 'Two tones, one after the other', 'Swinging tone', 'A click in a tone'],
    examples: [{ x: 'sin(2 pi (20 t + 40 t^2))', fs: '1000', dur: '2', over: '75' }, { x: 'sin(2 pi 80 t) u(1-t) + sin(2 pi 200 t) u(t-1)', fs: '1000', dur: '2', over: '75' }, { x: 'sin(2 pi 150 t + 30 sin(2 pi t))', fs: '800', dur: '3', over: '80' }, { x: '0.5 sin(2 pi 100 t) + 3 rect((t-0.5)/0.004)', fs: '1000', dur: '1', seg: '64', over: '75' }], keys: KEYS },
  { id: 'convolve', name: 'Convolution and correlation', hint: 'Lists, functions, delays between two signals, and repeats in one signal', button: 'Calculate', methods: () => CONVOLUTIONS,
    boxes: [{ k: 'f', label: 'f(t)', kind: 'text', or: 'e^(-t) u(t)', when: is('cont') }, { k: 'g', label: 'g(t)', kind: 'text', or: 'e^(-2 t) u(t)', when: is('cont') }, { k: 'a', label: 'First signal a', kind: 'area', or: '1, 2, 3', hint: HINT, when: not('cont') }, { k: 'b', label: 'Second signal b', kind: 'area', or: '0, 1, 0.5', hint: HINT, when: not('cont', 'auto') }, { k: 'len', label: 'Length', kind: 'text', or: '', hint: 'the longer list', when: is('circular') }, FS('1', is('cross', 'auto')), DUR('1', is('cross', 'auto')), NOISE(is('cross', 'auto')), { k: 'norm', label: 'Scale to at most 1', kind: 'choice', or: 'no', options: [['no', 'No'], ['yes', 'Yes']], when: is('cross', 'auto') }, { k: 'flat', label: 'Take off the mean', kind: 'choice', or: 'no', options: [['no', 'No'], ['yes', 'Yes']], when: is('cross', 'auto'), more: true }],
    tags: ['Two lists', 'Circular', 'Two exponentials', 'Two pulses', 'Pulse and exponential', 'Find a delay', 'Repeat in noise'],
    examples: [{ method: 'linear', a: '1, 2, 3', b: '0, 1, 0.5' }, { method: 'circular', a: '1, 2, 3, 4', b: '1, 0, 0, 1' }, { method: 'cont', f: 'e^(-t) u(t)', g: 'e^(-2 t) u(t)' }, { method: 'cont', f: 'rect(t)', g: 'rect(t)' }, { method: 'cont', f: 'u(t) - u(t-2)', g: 'e^(-t) u(t)' }, { method: 'cross', a: 'tri((t-0.62)/0.1)', b: 'tri((t-0.4)/0.1)', fs: '100', dur: '1' }, { method: 'auto', a: 'sin(2 pi 5 t)', fs: '200', dur: '2', noise: '0.7', norm: 'yes' }], keys: KEYS },
  { id: 'filter', name: 'Filters', hint: 'Design low-pass, high-pass, band-pass and band-stop filters, and run a signal through them', button: 'Design and run', methods: () => FILTERS,
    boxes: [{ k: 'band', label: 'What passes', kind: 'choice', or: 'low', options: [['low', 'Low frequencies'], ['high', 'High frequencies'], ['pass', 'A band'], ['stop', 'All but a band']], when: made }, { k: 'f1', label: 'Edge, or lower edge (Hz)', kind: 'text', or: '80', when: made }, { k: 'f2', label: 'Upper edge (Hz)', kind: 'text', or: '150', when: f => !!made(f) && two(f) }, FS('1000'), { k: 'n', label: 'Order', kind: 'whole', or: '4', min: 1, max: 20, when: is('butter', 'cheby1', 'cheby2') }, { k: 'ripple', label: 'Ripple (dB)', kind: 'text', or: '1', when: is('cheby1') }, { k: 'stop', label: 'Damping where it stops (dB)', kind: 'text', or: '40', when: is('cheby2') }, { k: 'taps', label: 'Length (samples)', kind: 'whole', or: '61', min: 2, max: 2001, when: is('fir', 'mean') }, ...WINDOW('hamming', is('fir')), { k: 'bs', label: 'Numbers b', kind: 'text', or: '0.2, 0.2', when: is('own') }, { k: 'as', label: 'Numbers a', kind: 'text', or: '1, -0.6', hint: '1', when: is('own') }, { ...signal('sin(2 pi 20 t) + 0.6 sin(2 pi 200 t)', undefined, 'Signal to filter, if you have one'), or: '' }, DUR('0.3'), { k: 'both', label: 'Remove the delay', kind: 'choice', or: 'no', options: [['no', 'No'], ['yes', 'Yes, filter in both directions']] }, NOISE()],
    tags: ['Remove a fast wave', 'Remove hum at 50 Hz', 'Keep a band', 'Steep edge', 'FIR filter', 'Smooth noise', 'Your own', 'Not stable'],
    examples: [{ method: 'butter', band: 'low', f1: '80', fs: '1000', n: '4', x: 'sin(2 pi 20 t) + 0.6 sin(2 pi 200 t)', dur: '0.3' }, { method: 'butter', band: 'stop', f1: '45', f2: '55', fs: '500', n: '2', x: 'sin(2 pi 5 t) + 0.5 sin(2 pi 50 t)', dur: '1', both: 'yes' }, { method: 'cheby2', band: 'pass', f1: '100', f2: '200', fs: '1000', n: '5', stop: '50', x: '' }, { method: 'cheby1', band: 'high', f1: '100', fs: '1000', n: '6', ripple: '0.5', x: '' }, { method: 'fir', band: 'low', f1: '100', fs: '1000', taps: '61', window: 'hamming', x: 'square(2 pi 10 t)', dur: '0.4' }, { method: 'mean', taps: '15', fs: '200', x: 'sin(2 pi t)', dur: '2', noise: '0.3' }, { method: 'own', bs: '0.2, 0.2', as: '1, -0.6', fs: '100', x: '' }, { method: 'own', bs: '1', as: '1, -2.1, 1.2', fs: '1', x: '' }], keys: KEYS },
  { id: 'sampling', name: 'Sampling', hint: 'False frequencies, the signal between its samples, and another sampling rate', button: 'Calculate', methods: () => SAMPLINGS,
    boxes: [{ k: 'f0', label: 'Frequency of the wave (Hz)', kind: 'text', or: '9', when: is('alias') }, signal('sin(2 pi 3 t) + 0.5 cos(2 pi 7 t)', not('alias')), FS('10'), DUR('1.5', not('alias')), { k: 'fs2', label: 'New sampling frequency (Hz)', kind: 'text', or: '30', when: is('resample') }, NOISE(not('alias'))],
    tags: ['A wave that looks slow', 'A safe wave', 'Rebuild a signal', 'Sampled too slowly', 'To a lower rate', 'To a higher rate'],
    examples: [{ method: 'alias', f0: '9', fs: '10' }, { method: 'alias', f0: '440', fs: '8000' }, { method: 'rebuild', x: 'sin(2 pi 3 t) + 0.5 cos(2 pi 7 t)', fs: '20', dur: '2' }, { method: 'rebuild', x: 'sin(2 pi 7 t)', fs: '10', dur: '2' }, { method: 'resample', x: 'sin(2 pi 5 t) + 0.5 sin(2 pi 70 t)', fs: '200', dur: '1', fs2: '100' }, { method: 'resample', x: '0, 1, 0, -1, 0, 1, 0, -1, 0', fs: '4', fs2: '16' }], keys: KEYS },
]
export function solveSignal(id: SignalId, r0: Reader): NumAnswer {
  const r = signalReader(r0)
  const a = ((): NumAnswer => { switch (id) {
    case 'ftrans': return solveTransform(r)
    case 'fseries': return solveSeries(r)
    case 'spectrum': return solveSpectrum(r)
    case 'psd': return solvePower(r)
    case 'stft': return solveStft(r)
    case 'convolve': return solveConvolve(r)
    case 'filter': return solveFilter(r)
    case 'sampling': return solveSampling(r)
  } })()
  a.notes.push(...r.notes)
  // A narrow peak is the answer here, so nothing is cut off, except next to poles and in a gain that falls to nothing
  if (id !== 'ftrans') for (const p of a.plots) p.full = p.title !== 'Gain'
  return a
}
