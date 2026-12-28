import { cabs, cadd, cdiv, cmul, csub, sqrt, type Z } from '../complex/plane'
import { MathError } from '../errors'

/** The filters of an orthogonal wavelet. `lo` and `hi` take a signal apart, and the same numbers in reverse order put it together. */
export interface Bank { id: string; name: string; lo: number[]; hi: number[]; /** Vanishing moments: polynomials below this degree leave no details. */ moments: number }

const COIF: Record<number, number[]> = {
  1: [1 - Math.sqrt(7), 5 + Math.sqrt(7), 14 + 2 * Math.sqrt(7), 14 - 2 * Math.sqrt(7), 1 - Math.sqrt(7), -3 + Math.sqrt(7)].map(v => v / (16 * Math.SQRT2)),
  2: [0.01638733646352211, -0.0414649367817592, -0.0673725547219629, 0.3861100668211622, 0.8127236354455423, 0.4170051844216925, -0.0764885990783064, -0.0594344186464569, 0.0236801719463341, 0.0056114348193945, -0.0018232088707030, -0.0007205494453645],
  3: [-0.0037935128644910, 0.0077825964273254, 0.0234526961418363, -0.0657719112818555, -0.0611233900026729, 0.4051769024096169, 0.7937772226256206, 0.4284834763776187, -0.0717998216193120, -0.0823019271068860, 0.0345550275730616, 0.0158805448636159, -0.0090079761366617, -0.0025745176887502, 0.0011175187708906, 0.0004662169601129, -0.0000709833031381, -0.0000345997728362],
}
/** All roots of a real polynomial, with the coefficient of the power 0 first. */
function rootsOf(c: number[]): Z[] {
  const n = c.length - 1, at = (z: Z): Z => { let v: Z = [0, 0]; for (let i = n; i >= 0; i--) v = cadd(cmul(v, z), [c[i], 0]); return v }, size = Math.abs(c[0] / c[n]) ** (1 / n)
  let z: Z[] = Array.from({ length: n }, (_, k) => [size * Math.cos((2 * Math.PI * k) / n + 0.4), size * Math.sin((2 * Math.PI * k) / n + 0.4)])
  for (let s = 0; s < 500; s++) { let off = 0; z = z.map((q, i) => { let d: Z = [c[n], 0]; z.forEach((p, j) => { if (j !== i) d = cmul(d, csub(q, p)) }); const step = cdiv(at(q), d); off = Math.max(off, cabs(step)); return csub(q, step) }); if (off < 1e-15) break }
  return z
}
/** The groups of roots of Daubechies' polynomial. Each group can stay inside the circle with the radius 1 or go outside. */
function groups(N: number): Z[][] {
  if (N < 2) return []
  const P = [1]; for (let k = 1; k < N; k++) P.push((P[k - 1] * (N - 1 + k)) / k)
  return rootsOf(P).filter(y => y[1] > -1e-9).map(y => { const b: Z = [1 - 2 * y[0], -2 * y[1]], r = sqrt(csub(cmul(b, b), [1, 0])), p = cadd(b, r), z = cabs(p) < 1 ? p : csub(b, r); return Math.abs(y[1]) < 1e-9 ? [[z[0], 0]] : [z, [z[0], -z[1]]] })
}
function build(N: number, roots: Z[]): number[] {
  let p: Z[] = [[1, 0]]
  const times = (r: Z) => { const q: Z[] = Array.from({ length: p.length + 1 }, () => [0, 0]); p.forEach((c, i) => { q[i] = cadd(q[i], c); q[i + 1] = csub(q[i + 1], cmul(c, r)) }); p = q }
  for (let i = 0; i < N; i++) times([-1, 0])
  roots.forEach(times)
  const h = p.map(c => c[0]), s = h.reduce((a, b) => a + b, 0); return h.map(v => (v * Math.SQRT2) / s)
}
/** How far the phase of a filter is from a straight line. A symmetric filter gives 0. */
function bent(h: number[]): number {
  const w: number[] = [], ph: number[] = []; let last = 0
  for (let i = 1; i < 90; i++) { const o = (Math.PI * i) / 100; let a = 0, b = 0; h.forEach((v, k) => { a += v * Math.cos(k * o); b -= v * Math.sin(k * o) }); let p = Math.atan2(b, a); while (p - last > Math.PI) p -= 2 * Math.PI; while (p - last < -Math.PI) p += 2 * Math.PI; last = p; w.push(o); ph.push(p) }
  // The slope must be a multiple of 1/2, because the middle of a symmetric filter is at a place or between two
  const k = Math.round((2 * w.reduce((s, o, i) => s + o * ph[i], 0)) / w.reduce((s, o) => s + o * o, 0)) / 2
  return w.reduce((s, o, i) => s + (ph[i] - k * o) ** 2, 0)
}
const made = new Map<string, Bank>()
export const WAVELETS: [string, string][] = [['haar', 'Haar'], ...[2, 3, 4, 5, 6, 8, 10].map((n): [string, string] => [`db${n}`, `Daubechies ${n}`]), ...[4, 5, 6, 8].map((n): [string, string] => [`sym${n}`, `Symlet ${n}`]), ...[1, 2, 3].map((n): [string, string] => [`coif${n}`, `Coiflet ${n}`])]
export function bankOf(id: string): Bank {
  const old = made.get(id), name = WAVELETS.find(w => w[0] === id)?.[1]
  if (old) return old
  if (!name) throw new MathError('Choose a wavelet from the list')
  const n = Number(/\d+$/.exec(id)?.[0] ?? 1), g = id.startsWith('coif') || id === 'haar' ? [] : groups(n)
  let r: number[]
  if (id.startsWith('coif')) r = COIF[n]
  else if (id.startsWith('sym')) {
    let best = Infinity; r = []
    for (let m = 0; m < 1 << g.length; m++) { const h = build(n, g.flatMap((q, i) => ((m >> i) & 1 ? q.map(z => cdiv([1, 0], z)) : q))), b = bent(h); if (b < best - 1e-9) { best = b; r = h } }
  } else r = build(n, g.flat())
  const L = r.length, lo = [...r].reverse(), b: Bank = { id, name, lo, hi: r.map((v, j) => (j % 2 ? v : -v)), moments: id.startsWith('coif') ? 2 * n : n }
  if (L % 2) throw new MathError('This wavelet cannot be built')
  made.set(id, b); return b
}

// ------------------------------------------------------------ one level
export type Edge = 'period' | 'mirror' | 'zero'
export const EDGES: [string, string][] = [['period', 'The signal repeats'], ['mirror', 'A mirror at each end'], ['zero', 'Zero outside']]
const mod = (a: number, n: number) => ((a % n) + n) % n
const outside = (x: ArrayLike<number>, i: number, e: Edge): number => { const n = x.length; if (i >= 0 && i < n) return x[i]; if (e === 'zero') return 0; if (e === 'period') return x[mod(i, n)]; const m = mod(i, 2 * n); return x[m < n ? m : 2 * n - 1 - m] }
export function split(x: ArrayLike<number>, b: Bank, e: Edge): [Float64Array<ArrayBuffer>, Float64Array<ArrayBuffer>] {
  const L = b.lo.length
  // A signal that repeats needs an even length, so its last value is written twice
  if (e === 'period' && x.length % 2) x = Float64Array.from([...Array.from(x), x[x.length - 1]])
  const m = e === 'period' ? x.length / 2 : Math.floor((x.length + L - 1) / 2), A = new Float64Array(m), B = new Float64Array(m)
  for (let k = 0; k < m; k++) { let p = 0, q = 0; for (let j = 0; j < L; j++) { const v = outside(x, 2 * k + 1 - j, e); p += b.lo[j] * v; q += b.hi[j] * v } A[k] = p; B[k] = q }
  return [A, B]
}
export function join(a: ArrayLike<number>, d: ArrayLike<number>, n: number, b: Bank, e: Edge): Float64Array {
  const L = b.lo.length, N = e === 'period' ? 2 * a.length : n, out = new Float64Array(N)
  for (let k = 0; k < a.length; k++) for (let j = 0; j < L; j++) { const v = b.lo[j] * a[k] + b.hi[j] * d[k]; let i = 2 * k + 1 - j; if (e === 'period') i = mod(i, N); if (i >= 0 && i < N) out[i] += v }
  return out.slice(0, n)
}
/** Details of each level, finest first, what is left, and the lengths on the way. */
export interface Tree { d: Float64Array[]; a: Float64Array; n: number[]; bank: Bank; edge: Edge }
export const deepest = (n: number, b: Bank) => Math.max(1, Math.floor(Math.log2(n / (b.lo.length - 1))))
export function forward(x: ArrayLike<number>, bank: Bank, levels: number, edge: Edge): Tree {
  const d: Float64Array[] = [], n: number[] = []; let a = Float64Array.from(x)
  for (let i = 0; i < levels && a.length > 1; i++) { n.push(a.length); const [p, q] = split(a, bank, edge); a = p; d.push(q) }
  return { d, a, n, bank, edge }
}
export function backward(t: Tree, only?: number): Float64Array {
  // `only` keeps one level of details, and −1 keeps only what is left at the end
  let a: Float64Array = only === undefined || only === -1 ? t.a : new Float64Array(t.a.length)
  for (let i = t.d.length - 1; i >= 0; i--) a = join(a, only === undefined || only === i ? t.d[i] : new Float64Array(t.d[i].length), t.n[i], t.bank, t.edge)
  return a
}
/** The wavelet and its scaling function as curves, by going back from a single coefficient. */
export function shapes(b: Bank, levels = 8): { x: number[]; psi: number[]; phi: number[] } {
  const L = b.lo.length, r = [...b.lo].reverse(), g = [...b.hi].reverse(), up = (v: number[], h: number[]) => { const out = Array(2 * v.length + L - 2).fill(0) as number[]; v.forEach((q, k) => h.forEach((c, j) => { out[2 * k + j] += q * c })); return out }
  let p = r, w = g
  for (let i = 1; i < levels; i++) { p = up(p, r); w = up(w, r) }
  const s = 2 ** (levels / 2); return { x: p.map((_, i) => i / 2 ** levels), phi: p.map(v => v * s), psi: w.map(v => v * s) }
}

// ------------------------------------------------------------ packets
export interface Packet { level: number; /** The place of the band, from low to high frequencies. */ band: number; v: Float64Array; cost: number; best: number; keep: boolean; kids: [Packet, Packet] | null }
/** Splits the details as well. The best basis has the lowest total cost. */
export function packets(x: ArrayLike<number>, b: Bank, levels: number): Packet {
  const all = Array.from(x).reduce((s, v) => s + v * v, 0) || 1, cost = (v: Float64Array) => v.reduce((s, q) => { const p = (q * q) / all; return p > 1e-300 ? s - p * Math.log(p) : s }, 0)
  const go = (v: Float64Array, level: number, band: number): Packet => {
    const c = cost(v), o: Packet = { level, band, v, cost: c, best: c, keep: true, kids: null }
    if (level === levels || v.length < 2) return o
    const [lo, hi] = split(v, b, 'period'), odd = band % 2 === 1
    // After a high band the order of the frequencies turns around
    const p = go(odd ? hi : lo, level + 1, 2 * band), q = go(odd ? lo : hi, level + 1, 2 * band + 1)
    o.kids = [p, q]; if (p.best + q.best < c - 1e-12) { o.best = p.best + q.best; o.keep = false }
    return o
  }
  return go(Float64Array.from(x), 0, 0)
}
export const leaves = (p: Packet): Packet[] => (p.keep || !p.kids ? [p] : p.kids.flatMap(leaves))

// ------------------------------------------------------------ pictures
export type Picture = number[][]
/** One level of a picture: low and high in both directions, with the low part in the corner. */
export function split2(p: Picture, b: Bank): { ll: Picture; lh: Picture; hl: Picture; hh: Picture } {
  const rows = p.map(r => split(r, b, 'period')), turn = (m: ArrayLike<number>[]) => Array.from({ length: m[0].length }, (_, i) => m.map(r => r[i])), down = (m: ArrayLike<number>[]) => { const c = turn(m).map(q => split(q, b, 'period')); return [turn(c.map(q => q[0])), turn(c.map(q => q[1]))] }
  const [ll, lh] = down(rows.map(r => r[0])), [hl, hh] = down(rows.map(r => r[1])); return { ll, lh, hl, hh }
}
export function join2(q: { ll: Picture; lh: Picture; hl: Picture; hh: Picture }, b: Bank): Picture {
  const n = 2 * q.ll.length, m = 2 * q.ll[0].length, turn = (x: ArrayLike<number>[]) => Array.from({ length: x[0].length }, (_, i) => x.map(r => r[i])), up = (l: Picture, h: Picture) => { const a = turn(l), c = turn(h); return turn(a.map((v, i) => join(v, c[i], n, b, 'period'))) }
  const lo = up(q.ll, q.lh), hi = up(q.hl, q.hh); return lo.map((r, i) => Array.from(join(r, hi[i], m, b, 'period')))
}
