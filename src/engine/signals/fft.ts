import { MathError } from '../errors'

/** Real and imaginary parts, side by side. */
export interface Wave { re: Float64Array; im: Float64Array }
export const wave = (re: ArrayLike<number>, im?: ArrayLike<number>): Wave => ({ re: Float64Array.from(re), im: im ? Float64Array.from(im) : new Float64Array(re.length) })

/** The fast transform for a length that is a power of two, in place. */
function radix2(x: Wave, back: boolean) {
  const { re, im } = x, n = re.length
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t } }
  const c = new Float64Array(n >> 1), s = new Float64Array(n >> 1)
  for (let i = 0; i < n >> 1; i++) { const a = ((back ? 2 : -2) * Math.PI * i) / n; c[i] = Math.cos(a); s[i] = Math.sin(a) }
  for (let len = 2; len <= n; len <<= 1) {
    const h = len >> 1, step = n / len
    for (let i = 0; i < n; i += len) for (let k = 0; k < h; k++) {
      const a = i + k, b = a + h, wr = c[k * step], wi = s[k * step], tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr
      re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti
    }
  }
}
/** Sum of x(n) e^(∓2πi kn/N) for a length of any size. Bluestein's method turns other lengths into a convolution. The inverse divides by N. */
export function fft(x: Wave, back = false): Wave {
  const n = x.re.length
  if (n > 1 << 18) throw new MathError('This is longer than 262144 values', 'limit')
  const out = wave(x.re, x.im)
  if (n > 1 && (n & (n - 1)) === 0) radix2(out, back)
  else if (n > 1) {
    let m = 1; while (m < 2 * n - 1) m <<= 1
    const c = new Float64Array(n), s = new Float64Array(n), a = wave(new Float64Array(m)), b = wave(new Float64Array(m))
    // k² is reduced modulo 2N first, so that the angle keeps its digits
    for (let k = 0; k < n; k++) { const t = ((back ? 1 : -1) * Math.PI * ((k * k) % (2 * n))) / n; c[k] = Math.cos(t); s[k] = Math.sin(t) }
    for (let k = 0; k < n; k++) { a.re[k] = x.re[k] * c[k] - x.im[k] * s[k]; a.im[k] = x.re[k] * s[k] + x.im[k] * c[k]; b.re[k] = c[k]; b.im[k] = -s[k]; if (k) { b.re[m - k] = c[k]; b.im[m - k] = -s[k] } }
    radix2(a, false); radix2(b, false)
    for (let k = 0; k < m; k++) { const r = a.re[k] * b.re[k] - a.im[k] * b.im[k]; a.im[k] = a.re[k] * b.im[k] + a.im[k] * b.re[k]; a.re[k] = r }
    radix2(a, true)
    for (let k = 0; k < n; k++) { const r = a.re[k] / m, i = a.im[k] / m; out.re[k] = r * c[k] - i * s[k]; out.im[k] = r * s[k] + i * c[k] }
  }
  if (back) for (let k = 0; k < n; k++) { out.re[k] /= n; out.im[k] /= n }
  return out
}
export const size = (x: Wave, k: number) => Math.hypot(x.re[k], x.im[k])

/** Ordinary convolution. Long signals go through the fast transform. */
export function convolve(a: ArrayLike<number>, b: ArrayLike<number>): Float64Array {
  const n = a.length + b.length - 1, out = new Float64Array(n)
  if (a.length * b.length < 40000) { for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) out[i + j] += a[i] * b[j]; return out }
  let m = 1; while (m < n) m <<= 1
  const x = new Float64Array(m), y = new Float64Array(m); x.set(Array.from(a)); y.set(Array.from(b))
  const p = fft(wave(x)), q = fft(wave(y)), z = wave(new Float64Array(m))
  for (let k = 0; k < m; k++) { z.re[k] = p.re[k] * q.re[k] - p.im[k] * q.im[k]; z.im[k] = p.re[k] * q.im[k] + p.im[k] * q.re[k] }
  return fft(z, true).re.slice(0, n)
}
/** Sum over n of a(n + lag) b(n), for the lags from −(length of b − 1) to length of a − 1. */
export const correlate = (a: ArrayLike<number>, b: ArrayLike<number>) => convolve(a, Array.from(b).reverse())

export const WINDOWS: [string, string][] = [['rect', 'Rectangular (none)'], ['hann', 'Hann'], ['hamming', 'Hamming'], ['blackman', 'Blackman'], ['bartlett', 'Triangular (Bartlett)'], ['flattop', 'Flat top'], ['kaiser', 'Kaiser']]
function bessel0(x: number) { let s = 1, t = 1; for (let k = 1; k < 200; k++) { t *= (x / (2 * k)) ** 2; s += t; if (t < 1e-17 * s) break } return s }
/** A window. The periodic form fits spectra, and the symmetric form fits filters. */
export function windowOf(name: string, n: number, beta = 8.6, periodic = false): Float64Array {
  if (n === 1) return Float64Array.of(1)
  const m = periodic ? n : n - 1, cosines = (...c: number[]) => Float64Array.from({ length: n }, (_, k) => c.reduce((s, v, j) => s + (j % 2 ? -v : v) * Math.cos((2 * Math.PI * j * k) / m), 0))
  switch (name) {
    case 'hann': return cosines(0.5, 0.5)
    case 'hamming': return cosines(0.54, 0.46)
    case 'blackman': return cosines(0.42, 0.5, 0.08)
    case 'flattop': return cosines(0.21557895, 0.41663158, 0.277263158, 0.083578947, 0.006947368)
    case 'bartlett': return Float64Array.from({ length: n }, (_, k) => 1 - Math.abs((2 * k) / m - 1))
    case 'kaiser': return Float64Array.from({ length: n }, (_, k) => bessel0(beta * Math.sqrt(Math.max(0, 1 - ((2 * k) / m - 1) ** 2))) / bessel0(beta))
    default: return new Float64Array(n).fill(1)
  }
}
/** Power for each hertz, one-sided for a real signal. The segments overlap by half, and each one loses its mean when `flat` is on. */
export function welch(x: ArrayLike<number>, fs: number, seg: number, win: string, beta: number, flat: boolean): { f: number[]; p: number[]; parts: number } {
  const n = x.length, w = windowOf(win, seg, beta, true), hop = seg >= n ? seg : Math.max(1, Math.floor(seg / 2)), half = Math.floor(seg / 2), p = Array<number>(half + 1).fill(0)
  let u = 0, parts = 0
  for (const v of w) u += v * v
  for (let a = 0; a + seg <= n; a += hop) {
    let m = 0
    if (flat) { for (let k = 0; k < seg; k++) m += x[a + k]; m /= seg }
    const X = fft(wave(Float64Array.from({ length: seg }, (_, k) => (x[a + k] - m) * w[k])))
    for (let k = 0; k <= half; k++) p[k] += ((k === 0 || 2 * k === seg ? 1 : 2) * (X.re[k] ** 2 + X.im[k] ** 2)) / (fs * u)
    parts++
  }
  return { f: p.map((_, k) => (k * fs) / seg), p: p.map(v => v / parts), parts }
}
