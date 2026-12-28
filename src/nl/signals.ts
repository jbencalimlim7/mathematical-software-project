import type { Fields } from '../engine/numerical/topics'
import type { SignalId } from '../engine/numerical/types'
import type { Intent } from './interpret'

const go = (topic: SignalId, fields: Fields, say: string, run = true): Intent => ({ op: 'numerical', topic, fields, run, say })
const N = String.raw`\d+(?:\.\d+)?`
/** Requests about transforms, spectra, filters and sampling. */
export function signals(s0: string): Intent | null {
  let s = s0.trim().replace(/[.?!]+$/, '').replace(/^(?:(?:find|calculate|compute|determine|show|draw|plot|make|give\s+me|what\s+is|what's|take|get)\s+)?(?:(?:the|an?)\s+)?/i, '')
  let m: RegExpExecArray | null
  /** Takes a part such as "sampled at 1000 Hz" out of the request. */
  const take = (re: RegExp): string | null => { const q = re.exec(s); if (!q) return null; s = `${s.slice(0, q.index)} ${s.slice(q.index + q[0].length)}`.replace(/\s+/g, ' ').trim(); return q[1] }
  const kilo = (v: string | null, q: string) => (v && new RegExp(`${v.replace('.', '\\.')}\\s*khz`, 'i').test(q) ? String(+(Number(v) * 1000).toPrecision(12)) : v)

  if ((m = /^(inverse\s+)?fourier\s+transform(?:\s+(?:of|for)\s+(.+))?$/i.exec(s))) return m[2] ? go('ftrans', { method: m[1] ? 'back' : 'forward', f: m[2] }, m[1] ? 'The inverse Fourier transform' : 'The Fourier transform') : go('ftrans', {}, 'Fourier transform', false)
  if ((m = /^(complex\s+)?fourier\s+(?:series|expansion|coefficients)(?:\s+(?:of|for)\s+(.+))?$/i.exec(s))) {
    if (!m[2]) return go('fseries', {}, 'Fourier series', false)
    const f: Fields = { method: m[1] ? 'complex' : 'real' }; s = m[2]
    const n = take(new RegExp(String.raw`(?:\s*,)?\s+(?:with|to|using|up to)\s+(\d+)\s+(?:terms?|harmonics?)`, 'i')); if (n) f.n = n
    const p = take(/(?:\s*,)?\s+(?:with\s+(?:a\s+)?|of\s+)?period\s+(?:of\s+)?([^,]+)$/i), r = p ? null : /^(.+?)(?:\s*,)?\s+(?:from|on|over|for|in|between)\s+(?:the\s+interval\s+)?[[(]?\s*(.+?)\s*(?:,|\bto\b|\band\b|\.\.|<\s*[xt]\s*<)\s*(.+?)\s*[\])]?$/i.exec(s)
    if (p) { f.a = `-(${p})/2`; f.b = `(${p})/2` } else { f.a = r ? r[2] : '-pi'; f.b = r ? r[3] : 'pi' }
    return go('fseries', { ...f, f: r ? r[1] : s }, 'The Fourier series')
  }
  if ((m = new RegExp(String.raw`^(?:alias(?:ing)?|false\s+frequency)(?:\s+frequency)?\s+(?:of|for)\s+(?:a\s+)?(${N})\s*k?hz(?:\s+\w+)?\s+(?:sampled\s+)?(?:at|with)\s+(${N})\s*(k?)hz$`, 'i').exec(s)) || (m = new RegExp(String.raw`^(?:a\s+)?(${N})\s*k?hz(?:\s+(?:wave|sine|tone|signal|cosine))?\s+sampled\s+(?:at|with)\s+(${N})\s*(k?)hz$`, 'i').exec(s))) { const f0 = kilo(m[1], s)!; return go('sampling', { method: 'alias', f0, fs: m[3] ? String(Number(m[2]) * 1000) : m[2] }, 'Sampling a wave') }
  // Filters: the numbers can come in any order
  if ((m = /\b(low|high|band)[\s-]*(pass|stop|reject)\b.*\bfilter\b|\bfilter\b.*\b(low|high|band)[\s-]*(pass|stop|reject)\b|\b(notch)\s+filter\b/i.exec(s))) {
    const all = s, kind = (m[1] ?? m[3] ?? 'band').toLowerCase(), f: Fields = { x: '', band: kind === 'band' ? (/pass/i.test(m[2] ?? m[4] ?? 'stop') ? 'pass' : 'stop') : kind }
    f.method = /chebyshev(?:\s+(?:type\s+)?(?:ii|2))\b/i.test(s) ? 'cheby2' : /chebyshev/i.test(s) ? 'cheby1' : /\bfir\b|windowed/i.test(s) ? 'fir' : 'butter'
    const fs = kilo(take(new RegExp(String.raw`(?:sampled\s+at|sampling\s+(?:frequency|rate)\s*(?:of|is|=|at)?|sample\s+rate\s*(?:of|is|=)?|fs\s*=)\s*(${N})(?:\s*k?hz)?`, 'i')), all), n = take(/\border\s*(?:of|=)?\s*(\d+)/i) ?? take(/(\d+)(?:st|nd|rd|th)[\s-]*order/i)
    if (fs) f.fs = fs
    if (n) f.n = n
    const two = new RegExp(String.raw`(${N})\s*(?:k?hz)?\s*(?:to|and|-|–)\s*(${N})\s*(k?)hz`, 'i').exec(s), one = new RegExp(String.raw`(${N})\s*(k?)hz`, 'i').exec(s), by = (v: string, k: string) => String(+(Number(v) * (k ? 1000 : 1)).toPrecision(12))
    if (two && kind === 'band') { f.f1 = by(two[1], two[3]); f.f2 = by(two[2], two[3]) } else if (one) { f.f1 = by(one[1], one[2]); if (kind === 'band') { f.f1 = String(+(0.9 * Number(f.f1)).toPrecision(6)); f.f2 = String(+(1.1 * Number(by(one[1], one[2]))).toPrecision(6)) } }
    // Without a sampling frequency, ten times the highest edge leaves room above it
    if (!fs && one) f.fs = String(10 * Number(f.f2 ?? f.f1))
    return go('filter', f, 'A digital filter', !!one)
  }
  const fs = kilo(take(new RegExp(String.raw`(?:\s*,)?\s+(?:sampled\s+)?(?:at|with\s+(?:a\s+)?(?:sampling\s+(?:rate|frequency)|sample\s+rate)(?:\s+of)?)\s+(${N})\s*k?hz`, 'i')), s0), dur = take(new RegExp(String.raw`(?:\s*,)?\s+(?:for|over|during)\s+(${N})\s*(?:s|sec|seconds?)$`, 'i')), base: Fields = { ...(fs && { fs }), ...(dur && { dur }) }
  // A formula without a sampling frequency gets one from its fastest wave
  const fill = (x: string): Fields => { const f: Fields = { ...base, x }; if (/(?<![a-z])t(?![a-z(])/i.test(x)) { const hz = [...x.matchAll(/2\s*\*?\s*(?:pi|π)\s*\*?\s*\(?\s*(\d+(?:\.\d+)?)/gi)].map(q => Number(q[1])), top = Math.max(1, ...hz); f.fs ??= String(10 * top); f.dur ??= String(+(Math.max(1, 10 / Math.min(...(hz.length ? hz : [1])))).toPrecision(4)) } else f.fs ??= '1'; return f }
  if ((m = /^(?:(?:the\s+)?(inverse)\s+)?(?:(?:fast|discrete)\s+fourier\s+transform|i?fft|i?dft|dtft|(?:frequency|amplitude)\s+spectrum|spectrum)(?:\s+(?:of|for)\s+(.+))?$/i.exec(s))) {
    if (!m[2]) return /^spectrum$/i.test(s) ? null : go('spectrum', {}, 'Spectrum', false)
    if (/^(?:matrix\s+)?[A-Z]$/.test(m[2]) || /\bmatrix\b/i.test(m[2])) return null
    if (m[1] || /^i[fd]ft/i.test(s)) return go('spectrum', { method: 'back', spec: m[2].replace(/^[[{(]|[\])}]$/g, ''), fs: fs ?? '1' }, 'Back from the spectrum to the samples')
    return go('spectrum', { method: /^dtft/i.test(s) ? 'dtft' : 'fft', ...fill(m[2]) }, 'The spectrum of the signal')
  }
  if ((m = /^spectrogram(?:\s+(?:of|for)\s+(.+))?$/i.exec(s) ?? /^(?:stft|short[\s-]time\s+fourier\s+transform)(?:\s+(?:of|for)\s+(.+))?$/i.exec(s))) return m[1] ? go('stft', fill(m[1]), 'The spectrogram') : go('stft', {}, 'Spectrogram', false)
  if ((m = /^(?:(periodogram)|power\s+spectr(?:um|al\s+density)|psd)(?:\s+(?:of|for)\s+(.+))?$/i.exec(s))) return m[2] ? go('psd', { method: m[1] ? 'period' : 'welch', noise: '', ...fill(m[2]) }, 'The power spectrum') : go('psd', {}, 'Power spectrum', false)
  if ((m = /^auto[\s-]?correlation(?:\s+(?:of|for)\s+(.+))?$/i.exec(s))) { if (!m[1]) return go('convolve', { method: 'auto' }, 'Autocorrelation', false); const { x, ...f } = fill(m[1]); return go('convolve', { method: 'auto', a: x, ...f }, 'The autocorrelation') }
  if ((m = /^(?:(circular)\s+)?(convolution|convolve|cross[\s-]?correlation|cross[\s-]?correlate)(?:\s+(?:of\s+)?(.+))?$/i.exec(s))) {
    const cross = /corr/i.test(m[2]), method = cross ? 'cross' : m[1] ? 'circular' : 'linear', p = m[3] && /^(.+?)\s+(?:and|with|by)\s+(.+)$/i.exec(m[3])
    if (!p) return m[3] ? null : go('convolve', { method }, 'Convolution', false)
    if (!cross && !m[1] && /\bt\b/.test(m[3])) return go('convolve', { method: 'cont', f: p[1], g: p[2] }, 'The convolution of two functions')
    const { x, ...f } = fill(p[1]); return go('convolve', { method, a: x, b: p[2], ...(cross && f) }, cross ? 'The cross-correlation' : 'The convolution')
  }
  if (/^(?:nyquist(?:\s+(?:frequency|theorem|rate))?|sampling\s+theorem|aliasing)$/i.test(s)) return go('sampling', { method: 'alias' }, 'Sampling', false)
  if (/^(?:digital\s+filters?|filter\s+design|design\s+(?:a\s+)?(?:digital\s+)?filter|butterworth(?:\s+filter)?|chebyshev\s+filter)$/i.test(s)) return go('filter', {}, 'Filters', false)
  return null
}
