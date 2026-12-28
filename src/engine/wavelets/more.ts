import { MathError } from '../errors'
import { fft, wave, type Wave } from '../signals/fft'

/** Transforms of lists. With `even` they keep the energy, so that the way back uses the same numbers. */
export type ListId = 'dct' | 'dst' | 'dht' | 'wht'
const N0 = (v: ArrayLike<number>) => v.length
/** Σ x(n) cos(π(2n+1)k/(2N)), through a fast transform of the same length. */
export function dct(x: ArrayLike<number>, even = true): Float64Array {
  const n = N0(x), v = new Float64Array(n); for (let i = 0; i < n; i++) v[i % 2 ? n - 1 - (i - 1) / 2 : i / 2] = x[i]
  const X = fft(wave(v)), out = new Float64Array(n)
  for (let k = 0; k < n; k++) { const a = (Math.PI * k) / (2 * n); out[k] = (X.re[k] * Math.cos(a) + X.im[k] * Math.sin(a)) * (even ? Math.sqrt((k ? 2 : 1) / n) : 1) }
  return out
}
export function idct(X: ArrayLike<number>, even = true): Float64Array {
  const n = N0(X), a = new Float64Array(n), b = new Float64Array(n), c = Array.from(X, (v, k) => (even ? v * Math.sqrt((k ? 2 : 1) / n) : (v * (k ? 2 : 1)) / n)), out = new Float64Array(n)
  // The spectrum of the reordered list, as Re of c(k) e^(iπk/2N) with its mirror
  for (let k = 0; k < n; k++) { const o = (Math.PI * k) / (2 * n), p = k ? c[k] / 2 : c[0], q = k ? -c[n - k] / 2 : 0; a[k] = p * Math.cos(o) - q * Math.sin(o); b[k] = p * Math.sin(o) + q * Math.cos(o) }
  const v = fft(wave(a, b), true); for (let i = 0; i < n; i++) out[i] = v.re[i % 2 ? n - 1 - (i - 1) / 2 : i / 2] * n
  return out
}
/** Σ x(n) sin(π(2n+1)(k+1)/(2N)). It is a cosine transform with the signs and the order changed. */
export const dst = (x: ArrayLike<number>, even = true): Float64Array => { const n = N0(x), X = dct(Array.from(x, (v, i) => (i % 2 ? -v : v)), false).reverse(); return X.map((v, k) => v * (even ? Math.sqrt((k === n - 1 ? 1 : 2) / n) : 1)) }
export const idst = (X: ArrayLike<number>, even = true): Float64Array => { const n = N0(X), c = Array.from(X, (v, k) => (even ? v / Math.sqrt((k === n - 1 ? 1 : 2) / n) : v)).reverse(); return idct(c, false).map((v, i) => (i % 2 ? -v : v)) }
/** Σ x(n) (cos(2πkn/N) + sin(2πkn/N)) */
export const dht = (x: ArrayLike<number>, even = true): Float64Array => { const n = N0(x), X = fft(wave(x)), s = even ? 1 / Math.sqrt(n) : 1; return X.re.map((v, k) => (v - X.im[k]) * s) }
export const idht = (X: ArrayLike<number>, even = true): Float64Array => { const n = N0(X); return dht(X, even).map(v => (even ? v : v / n)) }
export function wht(x: ArrayLike<number>, even = true): Float64Array {
  const n = N0(x), v = Float64Array.from(x); if (n & (n - 1)) throw new MathError('This transform needs 2, 4, 8, 16 or another power of two of values')
  for (let h = 1; h < n; h *= 2) for (let i = 0; i < n; i += 2 * h) for (let j = i; j < i + h; j++) { const a = v[j], b = v[j + h]; v[j] = a + b; v[j + h] = a - b }
  return even ? v.map(q => q / Math.sqrt(n)) : v
}
export const iwht = (X: ArrayLike<number>, even = true): Float64Array => { const n = N0(X); return wht(X, even).map(v => (even ? v : v / n)) }
/** How often each row of the Walsh matrix changes its sign, for the order by frequency. */
export function changes(k: number, n: number): number { let s = 0, last = 1; for (let i = 0; i < n; i++) { let b = k & i, p = 1; while (b) { p = -p; b &= b - 1 } if (i && p !== last) s++; last = p } return s }

/** Σ x(n) (A W^(−k))^(−n) at m places on a spiral, by Bluestein's convolution. A = r0 e^(iθ0), and W^(−1) = r e^(iθ). */
export function chirp(x: ArrayLike<number>, m: number, r0: number, th0: number, r: number, th: number): Wave {
  const n = N0(x); let L = 1; while (L < n + m) L *= 2
  if (L > 1 << 18) throw new MathError('This is too long. Use fewer samples or fewer places.', 'limit')
  // w(k) = W^(k²/2), with W = r^(−1) e^(−iθ)
  const w = (k: number, back = false): [number, number] => { const s = (k * k) / 2, a = r ** (back ? s : -s), o = back ? s * th : -s * th; return [a * Math.cos(o), a * Math.sin(o)] }
  const a = wave(new Float64Array(L)), b = wave(new Float64Array(L))
  for (let i = 0; i < n; i++) { const [p, q] = w(i), g = x[i] * r0 ** -i, c = Math.cos(-th0 * i), d = Math.sin(-th0 * i); a.re[i] = g * (p * c - q * d); a.im[i] = g * (p * d + q * c) }
  for (let k = 0; k < m; k++) { const [p, q] = w(k, true); b.re[k] = p; b.im[k] = q }
  for (let k = 1; k < n; k++) { const [p, q] = w(k, true); b.re[L - k] = p; b.im[L - k] = q }
  const A = fft(a), B = fft(b), C = wave(new Float64Array(L)); for (let k = 0; k < L; k++) { C.re[k] = A.re[k] * B.re[k] - A.im[k] * B.im[k]; C.im[k] = A.re[k] * B.im[k] + A.im[k] * B.re[k] }
  const y = fft(C, true), out = wave(new Float64Array(m)); for (let k = 0; k < m; k++) { const [p, q] = w(k); out.re[k] = y.re[k] * p - y.im[k] * q; out.im[k] = y.re[k] * q + y.im[k] * p }
  return out
}

/** The signal with its Hilbert transform as the imaginary part. */
export function analytic(x: ArrayLike<number>): Wave {
  const n = N0(x), X = fft(wave(x)); for (let k = 1; k < n; k++) { const g = 2 * k < n ? 2 : 2 * k === n ? 1 : 0; X.re[k] *= g; X.im[k] *= g }
  return fft(X, true)
}

// ------------------------------------------------------------ continuous wavelets
export type Mother = 'morlet' | 'mexican' | 'slope'
export const MOTHERS: [string, string][] = [['morlet', 'Morlet (a wave in a bell curve)'], ['mexican', 'Mexican hat (Ricker)'], ['slope', 'Slope of a bell curve, for edges']]
/** The place of the peak of each wavelet, in radians for a width of 1. */
export const CENTER: Record<Mother, number> = { morlet: 6, mexican: Math.SQRT2, slope: 1 }
/** The spectrum of the wavelet for a width of 1. Its peak is 1. */
const bell = (m: Mother, w: number): number => (m === 'morlet' ? (w > 0 ? Math.exp(-((w - 6) ** 2) / 2) : 0) : m === 'mexican' ? ((w * w) / 2) * Math.exp(1 - (w * w) / 2) : w * Math.exp((1 - w * w) / 2))
/** One row for each frequency. A wave with the amplitude 1 gives the size 1 where its frequency fits. */
export function cwt(x: ArrayLike<number>, fs: number, f: number[], m: Mother): Wave[] {
  const n = N0(x), mean = Array.from(x).reduce((s, v) => s + v, 0) / n; let L = 1; while (L < 2 * n) L *= 2
  const p = new Float64Array(L); for (let i = 0; i < n; i++) p[i] = x[i] - mean
  const X = fft(wave(p))
  return f.map(q => {
    const a = (CENTER[m] * fs) / (2 * Math.PI * q), Y = wave(new Float64Array(L))
    for (let k = 0; k < L; k++) { const w = (2 * Math.PI * (k <= L / 2 ? k : k - L)) / L, g = bell(m, a * w) * (m === 'morlet' ? 2 : 1); if (Math.abs(g) < 1e-14) continue; if (m === 'slope') { Y.re[k] = -g * X.im[k]; Y.im[k] = g * X.re[k] } else { Y.re[k] = g * X.re[k]; Y.im[k] = g * X.im[k] } }
    const y = fft(Y, true); return { re: y.re.slice(0, n), im: y.im.slice(0, n) }
  })
}
/** Adds all rows again. The rows must have even steps on a logarithmic scale. */
export function rebuild(W: Wave[], f: number[], m: Mother): Float64Array {
  let c = 0; for (let u = -8; u < 5; u += 0.001) c += (m === 'morlet' ? 1 : 1) * bell(m, Math.exp(u)) * 0.001
  const step = Math.log(f[1] / f[0]), out = new Float64Array(W[0].re.length); for (const r of W) for (let i = 0; i < out.length; i++) out[i] += (r.re[i] * step) / c
  return out
}

// ------------------------------------------------------------ pictures seen from the side
/** Line sums of a square picture on [−1, 1]². Each row is one angle, and the places run over the same width. */
export function radon(p: number[][], angles: number): number[][] {
  const n = p.length, h = 2 / n, at = (x: number, y: number) => { const u = (x + 1) / h - 0.5, v = (y + 1) / h - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, g = (r: number, c: number) => p[r]?.[c] ?? 0; return g(j, i) * (1 - a) * (1 - b) + g(j, i + 1) * a * (1 - b) + g(j + 1, i) * (1 - a) * b + g(j + 1, i + 1) * a * b }
  const m = Math.ceil(n * 1.5) | 1, w = 1.5, ds = h / 1.5, steps = Math.ceil((2 * Math.SQRT2) / ds)
  return Array.from({ length: angles }, (_, k) => { const o = (Math.PI * k) / angles, c = Math.cos(o), s = Math.sin(o); return Array.from({ length: m }, (_, i) => { const q = -w + (2 * w * i) / (m - 1); let v = 0; for (let t = 0; t <= steps; t++) { const u = -Math.SQRT2 + t * ds; v += at(q * c - u * s, q * s + u * c) } return v * ds }) })
}
/** Back to the picture: each row goes through the filter |ω|, and is then spread over the picture along its lines. */
export function unradon(R: number[][], n: number, filtered = true): number[][] {
  const m = R[0].length, w = 1.5, ds = (2 * w) / (m - 1); let L = 1; while (L < 2 * m) L *= 2
  // The exact samples of the filter keep the mean value right
  const g = new Float64Array(L); g[0] = 1 / (4 * ds * ds); for (let k = 1; k < L / 2; k += 2) g[k] = g[L - k] = -1 / (Math.PI * k * ds) ** 2
  const G = fft(wave(g)).re, F = R.map(r => { if (!filtered) return Float64Array.from(r); const x = new Float64Array(L); x.set(r); const X = fft(wave(x)); for (let k = 0; k < L; k++) { X.re[k] *= G[k]; X.im[k] *= G[k] } return fft(X, true).re.slice(0, m).map(v => v * ds) })
  return Array.from({ length: n }, (_, j) => Array.from({ length: n }, (_, i) => { const x = -1 + (2 * i + 1) / n, y = -1 + (2 * j + 1) / n; let v = 0; F.forEach((r, k) => { const o = (Math.PI * k) / R.length, q = (x * Math.cos(o) + y * Math.sin(o) + w) / ds, a = Math.floor(q); if (a >= 0 && a < m - 1) v += r[a] + (r[a + 1] - r[a]) * (q - a) }); return (v * Math.PI) / R.length / (filtered ? 1 : Math.PI) }))
}
