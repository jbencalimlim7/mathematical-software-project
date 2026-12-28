import { cadd, cdiv, cmul, csub, exp, sqrt, times, type Z } from '../complex/plane'
import { MathError } from '../errors'
import { windowOf } from './fft'

/** A digital filter as zeros, poles and a gain. An FIR filter has only the list b. */
export interface Filter { z: Z[]; p: Z[]; k: number; b: number[]; a: number[]; fir: boolean }
export type Band = 'low' | 'high' | 'pass' | 'stop'

/** The polynomial with the given roots, highest power first. */
export function polyOf(r: Z[]): Z[] { let c: Z[] = [[1, 0]]; for (const q of r) { const n: Z[] = [...c, [0, 0]]; c.forEach((v, i) => { n[i + 1] = csub(n[i + 1], cmul(q, v)) }); c = n } return c }
/** The value of H at the angle w on the unit circle, by the factors, which keeps the digits of a high order. */
export function valueAt(f: Filter, w: number): Z {
  const e = exp([0, w])
  if (f.fir || !f.p.length && !f.z.length) { let s: Z = [0, 0]; f.b.forEach((v, n) => { s = cadd(s, times(v, exp([0, -w * n]))) }); if (f.fir) return s; let d: Z = [0, 0]; f.a.forEach((v, n) => { d = cadd(d, times(v, exp([0, -w * n]))) }); return cdiv(s, d) }
  let h: Z = [f.k, 0]
  for (let i = 0; i < Math.max(f.z.length, f.p.length); i++) h = cmul(h, cdiv(f.z[i] ? csub(e, f.z[i]) : [1, 0], f.p[i] ? csub(e, f.p[i]) : [1, 0]))
  return cmul(h, exp([0, w * (f.p.length - f.z.length)]))
}
/** Poles and zeros in s of a low-pass filter with its edge at 1. */
function prototype(kind: string, n: number, ripple: number, stop: number): { z: Z[]; p: Z[]; k: number } {
  const angle = (i: number) => (Math.PI * (2 * i + 1)) / (2 * n), all = Array.from({ length: n }, (_, i) => i)
  const round = (p: Z[]): number => p.reduce<Z>((s, q) => cmul(s, times(-1, q)), [1, 0])[0]
  if (kind === 'butter') return { z: [], p: all.map(i => [-Math.sin(angle(i)), Math.cos(angle(i))]), k: 1 }
  const eps = kind === 'cheby1' ? Math.sqrt(10 ** (ripple / 10) - 1) : 1 / Math.sqrt(10 ** (stop / 10) - 1), mu = Math.asinh(1 / eps) / n
  const p = all.map((i): Z => [-Math.sinh(mu) * Math.sin(angle(i)), Math.cosh(mu) * Math.cos(angle(i))])
  if (kind === 'cheby1') return { z: [], p, k: round(p) / (n % 2 ? 1 : Math.sqrt(1 + eps * eps)) }
  const z = all.filter(i => 2 * i + 1 !== n).map((i): Z => [0, 1 / Math.cos(angle(i))]), q = p.map(v => cdiv([1, 0], v))
  return { z, p: q, k: round(q) / round(z) }
}
/** Butterworth and Chebyshev filters by the bilinear transform. Edges are in hertz, and they keep their place. */
export function iir(kind: string, band: Band, n: number, fs: number, f1: number, f2: number, ripple = 1, stop = 40): Filter {
  const T = (f: number) => 2 * fs * Math.tan((Math.PI * f) / fs), w1 = T(f1), w2 = T(f2), P = prototype(kind, n, ripple, stop), more = P.p.length - P.z.length
  let z: Z[], p: Z[], k = P.k
  const neg = (l: Z[]) => l.reduce<Z>((s, q) => cmul(s, times(-1, q)), [1, 0])[0]
  if (band === 'low') { z = P.z.map(q => times(w1, q)); p = P.p.map(q => times(w1, q)); k *= w1 ** more }
  else if (band === 'high') { z = [...P.z.map(q => cdiv([w1, 0], q)), ...Array.from({ length: more }, (): Z => [0, 0])]; p = P.p.map(q => cdiv([w1, 0], q)); k *= neg(P.z) / neg(P.p) }
  else {
    const bw = w2 - w1, w0 = w1 * w2, two = (h: Z): Z[] => { const d = sqrt(csub(cmul(h, h), [w0, 0])); return [cadd(h, d), csub(h, d)] }
    if (band === 'pass') { z = [...P.z.flatMap(q => two(times(bw / 2, q))), ...Array.from({ length: more }, (): Z => [0, 0])]; p = P.p.flatMap(q => two(times(bw / 2, q))); k *= bw ** more }
    else { z = [...P.z.flatMap(q => two(cdiv([bw / 2, 0], q))), ...Array.from({ length: more }, (): Z[] => [[0, Math.sqrt(w0)], [0, -Math.sqrt(w0)]]).flat()]; p = P.p.flatMap(q => two(cdiv([bw / 2, 0], q))); k *= neg(P.z) / neg(P.p) }
  }
  const c = 2 * fs, map = (q: Z): Z => cdiv(cadd([c, 0], q), csub([c, 0], q)), top = z.reduce<Z>((s, q) => cmul(s, csub([c, 0], q)), [1, 0]), low = p.reduce<Z>((s, q) => cmul(s, csub([c, 0], q)), [1, 0])
  k *= cdiv(top, low)[0]
  const zd = [...z.map(map), ...Array.from({ length: p.length - z.length }, (): Z => [-1, 0])], pd = p.map(map)
  if (pd.some(q => Math.hypot(...q) >= 1)) throw new MathError('This filter is not stable with ordinary decimals. Use a lower order or a wider band.')
  return { z: zd, p: pd, k, b: polyOf(zd).map(v => v[0] * k), a: polyOf(pd).map(v => v[0]), fir: false }
}
const fromList = (b: number[]): Filter => ({ z: [], p: [], k: 1, b, a: [1], fir: true })
/** An ideal response cut off by a window. The gain is made exactly 1 in the middle of the band that passes. */
export function fir(band: Band, n: number, fs: number, f1: number, f2: number, win: string, beta: number): Filter {
  const w = windowOf(win, n, beta), m = (n - 1) / 2, low = (f: number, t: number) => (t ? Math.sin((2 * Math.PI * f * t) / fs) / (Math.PI * t) : (2 * f) / fs), all = (t: number) => (t ? Math.sin(Math.PI * t) / (Math.PI * t) : 1)
  const b = Array.from(w, (v, i) => { const t = i - m; return v * (band === 'low' ? low(f1, t) : band === 'high' ? all(t) - low(f1, t) : band === 'pass' ? low(f2, t) - low(f1, t) : all(t) - low(f2, t) + low(f1, t)) })
  const at = band === 'low' || band === 'stop' ? 0 : band === 'high' ? fs / 2 : (f1 + f2) / 2, g = Math.hypot(...valueAt(fromList(b), (2 * Math.PI * at) / fs))
  return fromList(b.map(v => v / g))
}
export const average = (n: number): Filter => fromList(Array<number>(n).fill(1 / n))
/** Your own b and a, highest power of z first. Its poles are found elsewhere. */
export const ownFilter = (b: number[], a: number[]): Filter => (a.length === 1 ? fromList(b.map(v => v / a[0])) : { z: [], p: [], k: 1, b: b.map(v => v / a[0]), a: a.map(v => v / a[0]), fir: false })

/** Pairs of poles and zeros as sections of the second order, which keep a filter of high order accurate. */
export function sections(f: Filter): { b: number[]; a: number[] }[] {
  if (f.fir || !f.p.length) return [{ b: f.b, a: f.a }]
  const pairs = (l: Z[]): Z[][] => {
    const up = l.filter(q => q[1] > 1e-9 * (1 + Math.abs(q[0]))).map((q): Z[] => [q, [q[0], -q[1]]]), flat = l.filter(q => Math.abs(q[1]) <= 1e-9 * (1 + Math.abs(q[0]))).sort((a, b) => a[0] - b[0]), out = [...up]
    for (let i = 0; i < flat.length; i += 2) out.push(flat.slice(i, i + 2))
    return out
  }
  const P = pairs(f.p).sort((x, y) => Math.hypot(...x[0]) - Math.hypot(...y[0])), Q = pairs(f.z), out: { b: number[]; a: number[] }[] = []
  for (const p of P) {
    const near = Q.map((q, i) => ({ i, d: (q.length === p.length ? 0 : 1e3) + Math.hypot(q[0][0] - p[0][0], q[0][1] - p[0][1]) })).sort((a, b) => a.d - b.d)[0], q = near ? Q.splice(near.i, 1)[0] : []
    const b = polyOf(q).map(v => v[0]), a = polyOf(p).map(v => v[0])
    out.push({ b: [...Array<number>(Math.max(0, a.length - b.length)).fill(0), ...b], a: [...Array<number>(Math.max(0, b.length - a.length)).fill(0), ...a] })
  }
  if (out.some(s => s.a[0] === 0)) return [{ b: f.b, a: f.a }]
  out[0].b = out[0].b.map(v => v * f.k)
  return out
}
/** The output of the filter, which starts at rest. */
export function run(f: Filter, x: ArrayLike<number>): Float64Array {
  let y = Float64Array.from(x)
  for (const { b, a } of sections(f)) {
    const n = Math.max(a.length, b.length), s = new Float64Array(n), out = new Float64Array(y.length)
    for (let i = 0; i < y.length; i++) { const v = y[i], o = (b[0] ?? 0) * v + s[0]; for (let j = 1; j < n; j++) s[j - 1] = (j < n - 1 ? s[j] : 0) + (b[j] ?? 0) * v - (a[j] ?? 0) * o; out[i] = o }
    y = out
  }
  return y
}
/** Forward and then backward, so that nothing is delayed. The ends are continued by reflection. */
export function runBoth(f: Filter, x: ArrayLike<number>): Float64Array {
  const n = x.length, m = Math.min(n - 1, Math.max(3 * Math.max(f.a.length, f.b.length), 30)), long = Float64Array.from({ length: n + 2 * m }, (_, i) => { const k = i - m; return k < 0 ? 2 * x[0] - x[-k] : k >= n ? 2 * x[n - 1] - x[2 * n - 2 - k] : x[k] })
  // The mean level at each start is taken off, so that the filter does not have to rise from zero
  const g = valueAt(f, 0)[0], once = (v: Float64Array) => { const c = v[0]; return run(f, v.map(q => q - c)).map(q => q + g * c) }
  return once(once(long).reverse()).reverse().slice(m, m + n)
}
