import { EPS, finite, linear } from './types'

type F = (x: number) => number
type Fn = (x: number[]) => number
export type LowMethod = 'golden' | 'brentmin' | 'descent' | 'cg' | 'newtonmin' | 'bfgs' | 'simplex'
export const LOWS: { id: LowMethod; name: string; one: boolean; slope: boolean; about: string }[] = [
  { id: 'golden', name: 'Golden section', one: true, slope: false, about: 'Shrinks an interval by the golden ratio. For one letter, and it needs no derivative.' },
  { id: 'brentmin', name: 'Brent (parabolas)', one: true, slope: false, about: 'Golden section, made faster with parabolas. For one letter.' },
  { id: 'descent', name: 'Gradient descent', one: false, slope: true, about: 'Walks straight downhill. Simple, but it zigzags through narrow valleys.' },
  { id: 'cg', name: 'Conjugate gradient', one: false, slope: true, about: 'Downhill, with a memory of the last direction, which avoids most of the zigzag.' },
  { id: 'newtonmin', name: 'Newton', one: false, slope: true, about: 'Jumps to the lowest point of a parabola that fits the function here. Very fast near the answer.' },
  { id: 'bfgs', name: 'BFGS', one: false, slope: true, about: 'Learns the bend of the function on the way. A good first choice.' },
  { id: 'simplex', name: 'Nelder-Mead', one: false, slope: false, about: 'Moves a triangle downhill. It needs no derivative, so corners do not stop it.' },
]
export interface LowStep { x: number[]; f: number; /** The size of the last step, or half the interval. */ gap: number; slope: number | null }
export interface LowRun { steps: LowStep[]; x: number[]; ok: boolean; why: string; evals: number }
export interface LowTask { f: Fn; grad: (x: number[]) => number[]; hess: (x: number[]) => number[][]; a: number; b: number; start: number[]; tol: number; max: number; /** A fixed step size for gradient descent, or null for a search along the line. */ rate: number | null }
const size = (v: number[]) => Math.hypot(...v), dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0)
const G = (3 - Math.sqrt(5)) / 2

/** The lowest point near the start. For a highest point the caller turns the function over. */
export function findLow(id: LowMethod, t: LowTask): LowRun {
  let evals = 0
  const f: Fn = x => { evals++; return t.f(x) }, steps: LowStep[] = [], end = (ok: boolean, why = ''): LowRun => ({ steps, x: steps[steps.length - 1]?.x ?? [], ok, why, evals }), many = `It did not get there in ${t.max} steps`
  if (id === 'golden') {
    let a = t.a, b = t.b, x = a + G * (b - a), y = b - G * (b - a), u = f([x]), v = f([y])
    for (let k = 0; k <= t.max; k++) {
      const m = u < v ? x : y
      steps.push({ x: [m], f: Math.min(u, v), gap: (b - a) / 2, slope: null })
      if (!finite(u, v)) return end(false, 'The function has no value at some places in the interval')
      if ((b - a) / 2 <= Math.max(t.tol, 1e-8 * Math.abs(m) * 0.5)) return end(true)
      if (u < v) { b = y; y = x; v = u; x = a + G * (b - a); u = f([x]) } else { a = x; x = y; u = v; y = b - G * (b - a); v = f([y]) }
    }
    return end(false, many)
  }
  if (id === 'brentmin') {
    let a = t.a, b = t.b, x = a + G * (b - a), w = x, v = x, fx = f([x]), fw = fx, fv = fx, d = 0, e = 0
    for (let k = 0; k <= t.max; k++) {
      const m = (a + b) / 2, tol = Math.max(t.tol, 1e-8 * Math.abs(x)) / 2
      steps.push({ x: [x], f: fx, gap: Math.max(x - a, b - x), slope: null })
      if (!finite(fx)) return end(false, 'The function has no value at some places in the interval')
      if (Math.abs(x - m) <= 2 * tol - (b - a) / 2) return end(true)
      let p = 0, q = 0, r = 0
      if (Math.abs(e) > tol) { r = (x - w) * (fx - fv); q = (x - v) * (fx - fw); p = (x - v) * q - (x - w) * r; q = 2 * (q - r); if (q > 0) p = -p; else q = -q; r = e; e = d }
      if (Math.abs(p) < Math.abs((q * r) / 2) && p > q * (a - x) && p < q * (b - x)) { d = p / q; const u = x + d; if (u - a < 2 * tol || b - u < 2 * tol) d = x < m ? tol : -tol } else { e = (x < m ? b : a) - x; d = G * e }
      const u = x + (Math.abs(d) >= tol ? d : d > 0 ? tol : -tol), fu = f([u])
      if (fu <= fx) { if (u < x) b = x; else a = x; v = w; fv = fw; w = x; fw = fx; x = u; fx = fu } else { if (u < x) a = u; else b = u; if (fu <= fw || w === x) { v = w; fv = fw; w = u; fw = fu } else if (fu <= fv || v === x || v === w) { v = u; fv = fu } }
    }
    return end(false, many)
  }
  const n = t.start.length
  if (id === 'simplex') {
    let s = [t.start, ...t.start.map((_, i) => t.start.map((v, j) => (i === j ? v + (Math.abs(v) > 1e-3 ? 0.1 * Math.abs(v) + 0.05 : 0.25) : v)))].map(x => ({ x, f: f(x) }))
    if (!finite(s[0].f)) return end(false, 'The function has no value at the start')
    const val = (q: number) => (Number.isFinite(q) ? q : Infinity)
    for (let k = 0; k <= t.max; k++) {
      s.sort((p, q) => val(p.f) - val(q.f))
      const gap = Math.max(...s.slice(1).map(p => size(p.x.map((v, i) => v - s[0].x[i]))))
      steps.push({ x: s[0].x, f: s[0].f, gap, slope: null })
      if (gap <= Math.max(t.tol, 4 * EPS * size(s[0].x))) return end(true)
      if (size(s[0].x) > 1e12) return end(false, 'The search ran away. The function may have no lowest or highest point.')
      const c = t.start.map((_, i) => s.slice(0, n).reduce((q, p) => q + p.x[i], 0) / n), at = (m: number) => { const x = c.map((v, i) => v + m * (s[n].x[i] - v)); return { x, f: val(f(x)) } }, r = at(-1)
      if (r.f < s[0].f) { const e = at(-2); s[n] = e.f < r.f ? e : r } else if (r.f < s[n - 1].f) s[n] = r
      else { const c2 = r.f < s[n].f ? at(-0.5) : at(0.5); if (c2.f < Math.min(r.f, val(s[n].f))) s[n] = c2; else s = s.map((p, i) => { if (!i) return p; const x = p.x.map((v, j) => (v + s[0].x[j]) / 2); return { x, f: f(x) } }) }
    }
    return end(false, many)
  }
  const slope = (x: number[]) => { evals += n; return t.grad(x) }
  let x = t.start, y = f(x), g = slope(x), H = x.map((_, i) => x.map((__, j) => +(i === j))), p = g.map(v => -v), last = 1, fresh = true
  steps.push({ x, f: y, gap: NaN, slope: size(g) })
  if (!finite(y, ...g)) return end(false, 'The function or its slope has no value at the start')
  for (let k = 0; k < t.max; k++) {
    if (size(g) === 0) return end(true)
    if (id === 'descent') p = g.map(v => -v)
    if (id === 'bfgs') { p = H.map(r => -dot(r, g)); if (!(dot(p, g) < 0)) { H = x.map((_, i) => x.map((__, j) => +(i === j))); p = g.map(v => -v); fresh = true } }
    if (id === 'cg' && !(dot(p, g) < 0)) p = g.map(v => -v)
    if (id === 'newtonmin') {
      const s = linear(t.hess(x), g.map(v => -v))
      evals += (n * (n + 1)) / 2
      if (!s) return end(false, 'The function has no bend here, so the method cannot tell how far to go. Start somewhere else.')
      p = s
    }
    let h = 1, z = x, w = y
    if (id === 'newtonmin' || (id === 'descent' && t.rate !== null)) { h = id === 'descent' ? t.rate! : 1; z = x.map((v, i) => v + h * p[i]); w = f(z) } else {
      // Shorter steps until the function falls enough, and longer ones while that helps
      const d = dot(p, g), go = (q: number) => { const u = x.map((v, i) => v + q * p[i]); return { u, w: f(u) } }
      h = id === 'bfgs' && !fresh ? 1 : Math.min(last * 2, 1 / size(p) > 1e3 ? last * 2 : Math.max(1e-6, 1 / size(p)))
      let r = go(h), cut = 0
      while (!(r.w <= y + 1e-4 * h * d) && cut++ < 60) { const q = -(d * h * h) / (2 * (r.w - y - d * h)); h = Number.isFinite(q) && q > 0.1 * h && q < 0.6 * h ? q : h / 2; r = go(h) }
      if (!(r.w <= y)) { steps[steps.length - 1].gap = Math.min(steps[steps.length - 1].gap || 0, t.tol); return size(g) <= 1e-5 * Math.max(1, Math.abs(y)) ? end(true) : end(false, 'No lower point was found along the slope. The function may have a corner here: try Nelder-Mead.') }
      if (id !== 'bfgs') {
        // A parabola through the slope and the new height gives the best length on this line
        const q = -(d * h * h) / (2 * (r.w - y - d * h))
        if (Number.isFinite(q) && q > 0 && q < 20 * h && Math.abs(q - h) > 1e-3 * h) { const b = go(q); if (b.w < r.w) { r = b; h = q } }
      }
      z = r.u; w = r.w; last = h
    }
    const G2 = finite(...z) ? slope(z) : [NaN], step = z.map((v, i) => v - x[i]), gap = size(step)
    steps.push({ x: z, f: w, gap, slope: size(G2) })
    if (!finite(w, ...z, ...G2) || size(z) > 1e12) return end(false, id === 'descent' && t.rate !== null ? 'The steps grew without end. Make the step size smaller.' : 'The search ran away. The function may have no lowest or highest point, or the start is too far from it.')
    if (id === 'bfgs') {
      const q = G2.map((v, i) => v - g[i]), sy = dot(step, q)
      if (sy > 1e-14 * size(step) * size(q)) {
        if (fresh) { const c = sy / dot(q, q); H = H.map(r => r.map(v => v * c)); fresh = false }
        const Hq = H.map(r => dot(r, q)), m = (1 + dot(q, Hq) / sy) / sy
        H = H.map((r, i) => r.map((v, j) => v + m * step[i] * step[j] - (Hq[i] * step[j] + step[i] * Hq[j]) / sy))
      }
    }
    if (id === 'cg') { const b = Math.max(0, dot(G2, G2.map((v, i) => v - g[i])) / dot(g, g)); p = G2.map((v, i) => -v + ((k + 1) % (4 * n) ? b * p[i] : 0)) }
    x = z; y = w; g = G2
    if (gap <= Math.max(t.tol, 2 * EPS * size(x))) return end(true)
  }
  return end(false, many)
}
/** Slopes and bends measured from values, for functions whose derivative has no formula. */
export const measuredGrad = (f: Fn) => (x: number[]) => x.map((v, i) => { const h = 6e-6 * Math.max(1, Math.abs(v)), at = (d: number) => f(x.map((q, j) => (i === j ? q + d : q))); return (at(h) - at(-h)) / (2 * h) })
export const measuredHess = (f: Fn) => (x: number[]) => { const h = x.map(v => 1e-4 * Math.max(1, Math.abs(v))), at = (i: number, a: number, j: number, b: number) => f(x.map((v, k) => v + (k === i ? a * h[i] : 0) + (k === j ? b * h[j] : 0))); return x.map((_, i) => x.map((__, j) => (i === j ? (at(i, 1, j, 0) - 2 * f(x) + at(i, -1, j, 0)) / h[i] ** 2 : (at(i, 1, j, 1) - at(i, 1, j, -1) - at(i, -1, j, 1) + at(i, -1, j, -1)) / (4 * h[i] * h[j])))) }
export type { F }
