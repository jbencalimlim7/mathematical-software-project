import type { Fields } from '../engine/numerical/topics'
import type { WaveletId } from '../engine/numerical/types'
import type { Intent } from './interpret'

const go = (topic: WaveletId, fields: Fields, say: string, run = true): Intent => ({ op: 'numerical', topic, fields, run, say })
const N = String.raw`\d+(?:\.\d+)?`, IN_T = /(?<![a-z])t(?![a-z(])/i
/** The short name of a wavelet, such as db4 for "Daubechies 4". */
const WAVE = String.raw`(haar|(?:db|daubechies|sym|symlets?|coif|coiflets?)[\s-]*\d*)`
const short = (w: string): string => { const t = w.toLowerCase(), n = /\d+/.exec(t)?.[0]; return t.startsWith('h') || (/^d/.test(t) && n === '1') ? 'haar' : t.startsWith('d') ? `db${n ?? 4}` : t.startsWith('s') ? `sym${n ?? 4}` : `coif${n ?? 1}` }
/** Requests about wavelets and the transforms next to them. */
export function wavelets(s0: string): Intent | null {
  let s = s0.trim().replace(/[.?!]+$/, '').replace(/^(?:(?:please|find|calculate|compute|determine|show|draw|plot|make|give\s+me|what\s+is|what's|take|get|do)\s+)*(?:(?:the|an?)\s+)?/i, ''), m: RegExpExecArray | null
  const take = (re: RegExp): string | null => { const q = re.exec(s); if (!q) return null; s = `${s.slice(0, q.index)} ${s.slice(q.index + q[0].length)}`.replace(/\s+/g, ' ').trim(); return q[1] }
  if (/^(?:list\s+of\s+)?wavelets$/i.test(s)) return go('dwt', {}, 'Wavelets', false)

  // Formulas
  if ((m = /^(?:(inverse)\s+)?hilbert\s+transform(?:\s+(?:of|for)\s+(.+))?$/i.exec(s))) return m[2] ? (IN_T.test(m[2]) || !/^[-\d.,\s]+$/.test(m[2]) ? go('hilbert', { method: m[1] ? 'back' : 'formula', f: m[2] }, m[1] ? 'The inverse Hilbert transform' : 'The Hilbert transform') : go('hilbert', { method: 'samples', x: m[2], fs: '1' }, 'The Hilbert transform of the samples')) : go('hilbert', { method: m[1] ? 'back' : 'formula' }, 'Hilbert transform', false)
  if ((m = /^inverse\s+mellin\s+transform(?:\s+(?:of|for)\s+(.+?)(?:\s*,?\s+(?:at|with|for|where)\s+(?:the\s+)?(?:re\s*\(?\s*s\s*\)?|c|real\s+part(?:\s+of\s+s)?)\s*(?:=|of|is)?\s*(-?[\d.]+))?)?$/i.exec(s))) return m[1] ? go('integrals', { method: 'unmellin', F: m[1], c: m[2] ?? (/sin/i.test(m[1]) ? '0.5' : '1') }, 'The inverse Mellin transform') : go('integrals', { method: 'unmellin' }, 'Inverse Mellin transform', false)
  if ((m = /^mellin\s+transform(?:\s+(?:of|for)\s+(.+))?$/i.exec(s))) return m[1] ? go('integrals', { method: 'mellin', f: m[1] }, 'The Mellin transform') : go('integrals', { method: 'mellin' }, 'Mellin transform', false)
  if (/hankel\s+transform/i.test(s)) {
    const n = take(/\s*,?\s*(?:(?:of|with)\s+)?order\s*(?:of|=|is)?\s*(\d+)/i) ?? take(/\b(\d+)(?:st|nd|rd|th)[\s-]*order\b/i) ?? (/\bzero(?:th|eth)?[\s-]*order\b/i.test(s) ? '0' : /\bfirst[\s-]*order\b/i.test(s) ? '1' : null); s = s.replace(/\b(?:zero(?:th|eth)?|first)[\s-]*order\b\s*/i, '').trim()
    if ((m = /^(?:inverse\s+)?hankel\s+transform(?:\s+(?:of|for)\s+(.+))?$/i.exec(s))) return m[1] ? go('integrals', { method: 'hankel', f: m[1], n: n ?? '0' }, 'The Hankel transform') : go('integrals', { method: 'hankel', ...(n && { n }) }, 'Hankel transform', false)
    return null
  }

  // Pictures
  if ((m = /^(?:inverse\s+)?radon\s+transform(?:\s+(?:of|for)\s+(?:the\s+area\s+)?(.+?))?(?:\s+with\s+(\d+)\s+(?:views|angles))?$/i.exec(s))) return go('pictures', { method: 'radon', ...(m[1] && /[xy]/i.test(m[1]) && !/head|picture/i.test(m[1]) ? { scene: 'own', own: m[1] } : { scene: 'head' }), ...(m[2] && { angles: m[2] }) }, 'The Radon transform and the picture from it')
  if (/^(?:ct\s+scan|tomography|sinogram)$/i.test(s)) return go('pictures', { method: 'radon' }, 'A scan and the picture from it')
  if ((m = /^(?:detect\s+|find\s+)?edges?(?:\s+detection)?\s+(?:of|in|for)\s+(?:the\s+|a\s+)?(?:picture|image)(?:\s+(?:of\s+)?(.+))?$/i.exec(s) ?? /^(?:edge\s+detection)()$/i.exec(s))) return go('pictures', { method: 'edges', ...(m[1] ? { scene: 'own', own: m[1] } : { scene: 'forms' }) }, 'The edges of the picture')
  if (/^(?:wavelets?\s+(?:transform\s+)?(?:of|for)\s+(?:a\s+|the\s+)?(?:picture|image)|(?:2d|two[\s-]dimensional)\s+wavelet\s+transform|image\s+wavelets?)$/i.test(s)) return go('pictures', { method: 'split' }, 'Wavelets of a picture')
  if (/^compress\s+(?:a\s+|the\s+)?(?:picture|image)$/i.test(s)) return go('pictures', { method: 'squeeze' }, 'Compress a picture')

  // Everything below takes a signal, which can come with a sampling frequency and a duration
  const zoom = /\bchirp[\s-]*z\b|\bczt\b|\bzoom\s*fft\b/i.test(s) ? new RegExp(String.raw`\s*,?\s+(?:from|between)\s+(${N})\s*(?:hz)?\s+(?:to|and)\s+(${N})\s*hz`, 'i').exec(s) : null; if (zoom) s = s.replace(zoom[0], '')
  const fs = take(new RegExp(String.raw`(?:\s*,)?\s+(?:sampled\s+)?(?:at|with\s+(?:a\s+)?(?:sampling\s+(?:rate|frequency)|sample\s+rate)(?:\s+of)?)\s+(${N})\s*hz`, 'i')), dur = take(new RegExp(String.raw`(?:\s*,)?\s+(?:for|over|during)\s+(${N})\s*(?:s|sec|seconds?)\b`, 'i'))
  const fill = (x: string, least = 64): Fields => { const f: Fields = { ...(fs && { fs }), ...(dur && { dur }), x }; if (IN_T.test(x)) { const hz = [...x.matchAll(/2\s*\*?\s*(?:pi|π)\s*\*?\s*\(?\s*(\d+(?:\.\d+)?)/gi)].map(q => Number(q[1])), top = Math.max(1, ...hz) * (/2\s*\*?\s*(?:pi|π).*t\s*\^/i.test(x) ? 6 : 1); f.dur ??= String(+Math.max(1, 4 / Math.min(...(hz.length ? hz : [4]))).toPrecision(4)); f.fs ??= String(2 ** Math.ceil(Math.log2(Math.max(8 * top, least / Number(f.dur))))) } else f.fs ??= '1'; return f }
  if ((m = /^(?:chirp[\s-]*z[\s-]*transform|czt|zoom\s*fft)(?:\s+(?:of|for)\s+(.+))?$/i.exec(s))) return m[1] ? go('lists', { method: 'czt', ...fill(m[1], 100), ...(zoom && { f1: zoom[1], f2: zoom[2] }) }, 'The chirp Z-transform') : go('lists', { method: 'czt' }, 'Chirp Z-transform', false)
  if ((m = /^(?:(inverse)\s+)?(?:(?:discrete\s+|fast\s+)?(cosine|sine|hartley|walsh(?:[\s–-]*hadamard)?|hadamard)\s+transform|(i?)(dct|dst|dht|f?w[ha]t))(?:\s+(?:of|for)\s+(.+))?$/i.exec(s))) {
    const w = (m[2] ?? m[4]).toLowerCase(), method = /^cos|dct/.test(w) ? 'dct' : /^sin|dst/.test(w) ? 'dst' : /^har|dht/.test(w) ? 'dht' : 'wht', back = !!(m[1] || m[3]), name = { dct: 'cosine', dst: 'sine', dht: 'Hartley', wht: 'Walsh–Hadamard' }[method]
    return m[5] ? go('lists', { method, ...fill(m[5].replace(/^[[{(]([^()]*)[\])}]$/, '$1')), way: back ? 'back' : 'forward' }, `The ${back ? 'inverse ' : ''}${name} transform`) : go('lists', { method, way: back ? 'back' : 'forward' }, `${name[0].toUpperCase()}${name.slice(1)} transform`, false)
  }
  if ((m = /^(?:envelope|instantaneous\s+(?:frequency|amplitude|phase)|analytic\s+signal)(?:\s+(?:of|for)\s+(.+))?$/i.exec(s))) return m[1] ? (IN_T.test(m[1]) || /,/.test(m[1]) ? go('hilbert', { method: 'samples', ...fill(m[1]) }, 'The envelope of the signal') : null) : go('hilbert', { method: 'samples' }, 'Envelope', false)
  if ((m = /^(?:scalogram|cwt|(?:continuous|morlet|mexican[\s-]hat|ricker)\s+wavelet\s+transform)(?:\s+(?:of|for)\s+(.+))?$/i.exec(s))) { const method = /mexican|ricker/i.test(s0) ? 'mexican' : 'morlet'; return m[1] ? go('cwt', { method, ...fill(m[1], 128) }, 'The continuous wavelet transform') : go('cwt', { method }, 'Continuous wavelets', false) }

  const levels = take(/(?:\s*,)?\s+(?:with|to|in|using|and)\s+(\d+)\s+levels?/i), noise = take(new RegExp(String.raw`(?:\s*,)?\s+with\s+(?:a\s+)?noise\s+(?:of\s+)?(${N})`, 'i')), by = take(new RegExp(String.raw`(?:\s*,)?\s+(?:with|using|by)\s+(?:the\s+|a\s+)?${WAVE}(?:\s+wavelets?)?$`, 'i')), more: Fields = { ...(levels && { levels }), ...(by && { wavelet: short(by) }) }
  if ((m = /^(?:denoise|(?:remove|filter)\s+(?:the\s+)?noise\s+from|clean|wavelet\s+denoising\s+(?:of|for))\s+(?:the\s+)?(?:signal\s+)?(.+)$/i.exec(s))) return IN_T.test(m[1]) || /,/.test(m[1]) ? go('denoise', { method: 'noise', ...fill(m[1], 512), noise: noise ?? '0', ...more }, 'The signal without noise') : null
  if (/^(?:denoise(?:\s+a\s+signal)?|wavelet\s+denoising|remove\s+noise(?:\s+from\s+a\s+signal)?)$/i.test(s)) return go('denoise', { method: 'noise' }, 'Remove noise', false)
  if ((m = new RegExp(String.raw`^compress\s+(?:the\s+)?(?:signal\s+)?(.+?)(?:\s+to\s+(${N})\s*(?:%|percent))?$`, 'i').exec(s)) && (IN_T.test(m[1]) || /,/.test(m[1]))) return go('denoise', { method: 'compress', ...fill(m[1], 256), noise: noise ?? '0', ...(m[2] && { keep: m[2] }), ...more }, 'The compressed signal')
  if ((m = /^(?:detect\s+|find\s+)?jumps?\s+(?:in|of)\s+(?:the\s+)?(?:signal\s+)?(.+)$/i.exec(s)) && (IN_T.test(m[1]) || /,/.test(m[1]))) return go('denoise', { method: 'jumps', ...fill(m[1], 256), noise: noise ?? '0' }, 'The jumps of the signal')
  if ((m = new RegExp(String.raw`^(?:inverse\s+(?:discrete\s+)?(?:(${WAVE.slice(1, -1)})\s+)?(?:wavelet\s+)?transform|idwt)(?:\s+(?:of|for)\s+(.+))?$`, 'i').exec(s)) && (/wavelet|idwt/i.test(s) || m[1])) return m[2] ? go('dwt', { method: 'back', c: m[2].split(/\s*;\s*/).join('\n'), wavelet: 'haar', ...(m[1] && { wavelet: short(m[1]) }), ...more }, 'The signal from its coefficients') : go('dwt', { method: 'back' }, 'Back from the coefficients', false)
  if ((m = /^(?:wavelet\s+packets?|wavelet\s+packet\s+(?:transform|decomposition))(?:\s+(?:of|for)\s+(.+))?$/i.exec(s))) return m[1] ? go('dwt', { method: 'packet', ...fill(m[1], 128), ...more }, 'The wavelet packets') : go('dwt', { method: 'packet' }, 'Wavelet packets', false)
  if ((m = /^(?:multi[\s-]?resolution\s+(?:analysis|decomposition)|wavelet\s+decomposition)(?:\s+(?:of|for)\s+(.+))?$/i.exec(s))) return m[1] ? go('dwt', { method: 'parts', ...fill(m[1], 128), ...more }, 'The parts of the signal by scale') : go('dwt', { method: 'parts' }, 'Parts by scale', false)
  if ((m = new RegExp(String.raw`^(?:discrete\s+)?(?:(${WAVE.slice(1, -1)})\s+)?(?:wavelet\s+)?transform(?:\s+(?:of|for)\s+(.+))?$`, 'i').exec(s) ?? /^()dwt(?:\s+(?:of|for)\s+(.+))?$/i.exec(s)) && (/wavelet|dwt/i.test(s) || m[1])) { const w: Fields = m[1] ? { wavelet: short(m[1]) } : {}; return m[2] ? go('dwt', { method: IN_T.test(m[2]) ? 'parts' : 'coef', ...fill(m[2], 128), wavelet: 'haar', ...w, ...more }, 'The wavelet transform') : go('dwt', w, 'Wavelet transform', false) }
  return null
}
