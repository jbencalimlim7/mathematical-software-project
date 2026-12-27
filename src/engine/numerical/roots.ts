import { EPS, finite } from './types'

type F = (x: number) => number
export type RootMethod = 'incremental' | 'bisection' | 'falsi' | 'brent' | 'newton' | 'secant' | 'fixed' | 'muller' | 'bairstow'
const IN = 'Bracketing methods', OPEN = 'Open methods', MANY = 'Multiple roots'
/** `lead` is the number of lines in the table that are only starting points. */
export const ROOTS: { id: RootMethod; name: string; group: string; bracket: boolean; lead: number; about: string }[] = [
  { id: 'incremental', name: 'Incremental search', group: IN, bracket: true, lead: 0, about: 'Walks through the interval in equal steps until the sign changes, then searches that step again with smaller ones. It finds the first root.' },
  { id: 'bisection', name: 'Bisection', group: IN, bracket: true, lead: 0, about: 'Halves the interval at every step. Slow, but it always works when the sign changes.' },
  { id: 'falsi', name: 'False position', group: IN, bracket: true, lead: 0, about: 'Cuts the interval where the straight line between its ends is zero (Illinois form).' },
  { id: 'brent', name: 'Brent', group: IN, bracket: true, lead: 0, about: 'As safe as bisection, and usually as fast as the secant method.' },
  { id: 'newton', name: 'Newton-Raphson', group: OPEN, bracket: false, lead: 1, about: 'Follows the tangent. Very fast near the root, but it can run away from a poor start.' },
  { id: 'secant', name: 'Secant', group: OPEN, bracket: false, lead: 2, about: 'Like Newton, but it needs no derivative. It starts with both ends of the interval.' },
  { id: 'fixed', name: 'Fixed-point iteration', group: OPEN, bracket: false, lead: 1, about: 'Repeats x = g(x). It settles only where the slope of g is between -1 and 1.' },
  { id: 'muller', name: 'Muller', group: MANY, bracket: false, lead: 3, about: 'Puts a parabola through three points and goes to where it meets the axis. It needs no derivative, and starts with both ends and the middle.' },
  { id: 'bairstow', name: 'Bairstow', group: MANY, bracket: false, lead: 0, about: 'Finds all roots of a polynomial at once, also the complex ones, by dividing out one quadratic factor after another.' },
]
/** One line of the table. `gap` is the method's own estimate of the error. */
export interface RootStep { x: number; fx: number; gap: number; a?: number; b?: number }
export interface RootRun { steps: RootStep[]; x: number; ok: boolean; why: string; evals: number }
export interface RootTask { f: F; df: F; g: F | null; a: number; b: number; start: number; tol: number; max: number; /** Pieces of the interval for the incremental search. */ parts?: number }

export function findRoot(id: RootMethod, t: RootTask): RootRun {
  let evals = 0
  const f: F = x => { evals++; return t.f(x) }, steps: RootStep[] = [], end = (ok: boolean, why = ''): RootRun => ({ steps, x: steps[steps.length - 1]?.x ?? NaN, ok, why, evals }), near = (x: number) => Math.max(t.tol, 2 * EPS * Math.abs(x))
  const many = `It did not get there in ${t.max} steps`
  if (id === 'incremental') {
    const n = t.parts ?? 10
    let a = t.a, b = t.b, big = 0
    for (let k = 0; k < t.max; k++) {
      let x = a, fx = f(a), hit = false
      if (k === 0 && fx === 0) { steps.push({ x, fx, gap: 0, a, b }); return end(true) }
      for (let i = 1; i <= n && !hit; i++) {
        const u = i === n ? b : a + ((b - a) * i) / n, fu = f(u)
        if (fu === 0) { steps.push({ x: u, fx: 0, gap: 0, a: x, b: u }); return end(true) }
        if (finite(fx, fu) && fx * fu < 0) { hit = true; if (!k) big = Math.max(Math.abs(fx), Math.abs(fu)); a = x; b = u } else { x = u; fx = fu }
      }
      if (!hit) return end(false, k ? 'The search lost the sign change to rounding' : 'No sign change was found with these steps. Use more pieces, or another interval')
      const m = a + (b - a) / 2, fm = f(m), gap = (b - a) / 2
      steps.push({ x: m, fx: fm, gap, a, b })
      if (gap <= near(m)) return Math.abs(fm) > big || !finite(fm) ? end(false, 'The sign changes at a gap of the function, and not at a root') : end(true)
    }
    return end(false, many)
  }
  if (id === 'muller') {
    let p = t.a, q = t.b, x = (t.a + t.b) / 2, fp = f(p), fq = f(q), fx = f(x)
    steps.push({ x: p, fx: fp, gap: Math.abs(q - p) }, { x: q, fx: fq, gap: Math.abs(q - p) }, { x, fx, gap: Math.abs(q - p) / 2 })
    if (!finite(fp, fq, fx)) return end(false, 'The function has no value at one of the three starting points')
    for (let k = 0; k < t.max; k++) {
      if (fx === 0) { steps[steps.length - 1].gap = 0; return end(true) }
      // The parabola a(t - x)^2 + b(t - x) + c through the last three points
      const h0 = q - p, h1 = x - q, d0 = (fq - fp) / h0, d1 = (fx - fq) / h1, a = (d1 - d0) / (h1 + h0), b = a * h1 + d1
      // Where the parabola misses the axis, its turning point is the closest real place
      const r = Math.sqrt(Math.max(0, b * b - 4 * a * fx)), den = b >= 0 ? b + r : b - r, y = x - (2 * fx) / den
      if (!Number.isFinite(y)) return Math.abs(h1) <= 1e-7 * Math.max(1, Math.abs(x)) ? end(true) : end(false, 'The parabola through the last three points is level, so it never meets the axis')
      p = q; fp = fq; q = x; fq = fx; x = y; fx = f(x)
      steps.push({ x, fx, gap: Math.abs(x - q) })
      if (!finite(fx) || Math.abs(x) > 1e15) return end(false, 'The steps ran away from the root. Choose an interval that is closer to it.')
      if (Math.abs(x - q) <= near(x)) return end(true)
      if (x === p) return end(false, 'The steps go back and forth between two places. Choose another interval.')
    }
    return end(false, many)
  }
  if (ROOTS.find(m => m.id === id)!.bracket) {
    let a = t.a, b = t.b, fa = f(a), fb = f(b)
    if (!finite(fa, fb)) return end(false, `The function has no value at x = ${finite(fa) ? b : a}`)
    if (fa === 0 || fb === 0) { steps.push({ x: fa === 0 ? a : b, fx: 0, gap: 0, a, b }); return end(true) }
    if (fa * fb > 0) return end(false, 'The function has the same sign at both ends, so this method cannot start')
    // A sign change can also be a gap, as in 1/x. There the values grow instead of shrinking.
    const big = Math.max(Math.abs(fa), Math.abs(fb)), judge = () => { const s = steps[steps.length - 1]; return Math.abs(s.fx) > big ? end(false, 'The sign changes at a gap of the function, and not at a root') : end(true) }
    if (id === 'bisection') {
      for (let k = 0; k < t.max; k++) {
        const x = a + (b - a) / 2, fx = f(x)
        steps.push({ x, fx, gap: Math.abs(b - a) / 2, a, b })
        if (!finite(fx)) return end(false, `The function has no value at x = ${x}`)
        if (fx === 0 || Math.abs(b - a) / 2 <= near(x)) return judge()
        if (fa * fx < 0) b = x; else { a = x; fa = fx }
      }
      return end(false, many)
    }
    if (id === 'falsi') {
      let side = 0, old = NaN
      for (let k = 0; k < t.max; k++) {
        const x = (a * fb - b * fa) / (fb - fa), fx = f(x), gap = k ? Math.abs(x - old) : Math.abs(b - a)
        steps.push({ x, fx, gap: fx === 0 ? 0 : gap, a, b })
        if (!finite(x, fx)) return end(false, `The function has no value at x = ${x}`)
        if (fx === 0 || (k && gap <= near(x)) || Math.abs(b - a) <= near(x)) return judge()
        old = x
        if (fx * fb > 0) { b = x; fb = fx; if (side === -1) fa /= 2; side = -1 } else { a = x; fa = fx; if (side === 1) fb /= 2; side = 1 }
      }
      return end(false, many)
    }
    let c = a, fc = fa, d = b - a, e = d
    for (let k = 0; k <= t.max; k++) {
      if (fb * fc > 0) { c = a; fc = fa; d = e = b - a }
      if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa }
      const tol = near(b) / 2, m = (c - b) / 2
      steps.push({ x: b, fx: fb, gap: fb === 0 ? 0 : Math.abs(m), a: Math.min(b, c), b: Math.max(b, c) })
      if (Math.abs(m) <= tol || fb === 0) return judge()
      if (k === t.max) break
      if (Math.abs(e) >= tol && Math.abs(fa) > Math.abs(fb)) {
        const s = fb / fa
        let p: number, q: number
        if (a === c) { p = 2 * m * s; q = 1 - s } else { const u = fa / fc, r = fb / fc; p = s * (2 * m * u * (u - r) - (b - a) * (r - 1)); q = (u - 1) * (r - 1) * (s - 1) }
        if (p > 0) q = -q; else p = -p
        if (2 * p < Math.min(3 * m * q - Math.abs(tol * q), Math.abs(e * q))) { e = d; d = p / q } else { d = m; e = m }
      } else { d = m; e = m }
      a = b; fa = fb
      b += Math.abs(d) > tol ? d : m > 0 ? tol : -tol
      fb = f(b)
      if (!finite(fb)) return end(false, `The function has no value at x = ${b}`)
    }
    return end(false, many)
  }
  if (id === 'secant') {
    let a = t.a, b = t.b, fa = f(a), fb = f(b)
    steps.push({ x: a, fx: fa, gap: Math.abs(b - a) }, { x: b, fx: fb, gap: Math.abs(b - a) })
    if (!finite(fa, fb)) return end(false, `The function has no value at x = ${finite(fa) ? b : a}`)
    for (let k = 0; k < t.max; k++) {
      if (fb === 0) { steps[steps.length - 1].gap = 0; return end(true) }
      if (fa === fb) return end(false, 'The line through the last two points is level, so it never meets the axis')
      const x = b - (fb * (b - a)) / (fb - fa)
      a = b; fa = fb; b = x; fb = f(x)
      steps.push({ x, fx: fb, gap: Math.abs(b - a) })
      if (!finite(x, fb) || Math.abs(x) > 1e15) return end(false, 'The steps ran away from the root. Try points that are closer to it.')
      if (Math.abs(b - a) <= near(x)) return end(true)
    }
    return end(false, many)
  }
  if (id === 'fixed') {
    const g = t.g!
    let x = t.start
    steps.push({ x, fx: f(x), gap: NaN })
    for (let k = 0; k < t.max; k++) {
      const y = g(x), gap = Math.abs(y - x)
      evals++
      if (!finite(y) || Math.abs(y) > 1e15) return end(false, 'The steps ran away. The slope of g is too steep near the root, so write the equation as x = g(x) in another way.')
      x = y
      steps.push({ x, fx: t.f(x), gap })
      if (gap <= near(x)) return end(true)
    }
    return end(false, `${many}. The slope of g may be too steep near the root.`)
  }
  let x = t.start, fx = f(x)
  steps.push({ x, fx, gap: NaN })
  if (!finite(fx)) return end(false, `The function has no value at x = ${x}`)
  for (let k = 0; k < t.max; k++) {
    if (fx === 0) { steps[steps.length - 1].gap = 0; return end(true) }
    const d = t.df(x)
    evals++
    if (!finite(d) || d === 0) return end(false, `The tangent at x = ${+x.toPrecision(6)} is level, so it never meets the axis. Start somewhere else.`)
    const y = x - fx / d, gap = Math.abs(y - x)
    x = y; fx = f(x)
    steps.push({ x, fx, gap })
    if (!finite(x, fx) || Math.abs(x) > 1e15) return end(false, 'The steps ran away from the root. Start closer to it.')
    if (gap <= near(x)) return end(true)
  }
  return end(false, many)
}
/** One round of Bairstow's method: a factor x² - r x - s, and how much r and s still changed. */
export interface Factoring { factor: number; r: number; s: number; gap: number }
/** All roots of a polynomial, given from the constant up. Each round finds a quadratic factor and divides by it. */
export function bairstow(p: number[], start: [number, number] | null, tol: number, max: number): { steps: Factoring[]; factors: number[][]; roots: [number, number][]; ok: boolean; retries: number } {
  const steps: Factoring[] = [], factors: number[][] = [], roots: [number, number][] = [], random = [[0.5, -0.5], [-1, -1], [1, -2], [2, 1], [-3, -4], [0.1, -10], [5, 3]]
  let a = [...p], retries = 0
  /** The change of r and s that removes the remainder, and the quotient. */
  const round = (a: number[], r: number, s: number) => {
    const n = a.length - 1, b = Array<number>(n + 3).fill(0), c = Array<number>(n + 3).fill(0)
    for (let i = n; i >= 0; i--) { b[i] = a[i] + r * b[i + 1] + s * b[i + 2]; c[i] = b[i] + r * c[i + 1] + s * c[i + 2] }
    const det = c[2] * c[2] - c[3] * c[1], size = a.reduce((q, v) => q + Math.abs(v), 0)
    return { dr: (c[3] * b[0] - c[2] * b[1]) / det, ds: (c[1] * b[1] - c[2] * b[0]) / det, left: (Math.abs(b[0]) + Math.abs(b[1])) / size, q: b.slice(2, n + 1) }
  }
  const pair = (r: number, s: number): [number, number][] => { const d = r * r + 4 * s; if (d < 0) return [[r / 2, Math.sqrt(-d) / 2], [r / 2, -Math.sqrt(-d) / 2]]; const u = (r + (r >= 0 ? 1 : -1) * Math.sqrt(d)) / 2; return [[u, 0], [u === 0 ? 0 : -s / u, 0]] }
  while (a.length > 3) {
    const n = a.length - 1, tries: number[][] = [start && !factors.length ? start : [-a[n - 1] / a[n], -a[n - 2] / a[n]], ...random], size = Math.max(1, ...a.slice(0, n).map((v, i) => Math.abs(v / a[n]) ** (1 / (n - i))))
    let done = false
    for (let k = 0; k < tries.length && !done; k++) {
      let [r, s] = k ? [tries[k][0] * size, tries[k][1] * size * size] : tries[k]
      const kept = steps.length
      for (let i = 0; i < max; i++) {
        const q = round(a, r, s)
        if (q.left <= 4 * EPS) { steps.push({ factor: factors.length + 1, r, s, gap: 0 }); done = true; break }
        if (!finite(q.dr, q.ds)) break
        r += q.dr; s += q.ds
        const gap = Math.abs(q.dr) + Math.abs(q.ds)
        steps.push({ factor: factors.length + 1, r, s, gap })
        if (!finite(r, s) || Math.abs(r) + Math.abs(s) > 1e12) break
        if (gap <= Math.max(tol, 4 * EPS * (Math.abs(r) + Math.abs(s)))) { done = true; break }
      }
      if (!done) { if (k + 1 < tries.length) { steps.length = kept; retries++ } continue }
      a = round(a, r, s).q
      // Division adds small errors, so the factor is made sharper with the whole polynomial
      for (let i = 0, was = round(p, r, s); i < 4; i++) { const u = r + was.dr, v = s + was.ds, now = finite(u, v) ? round(p, u, v) : null; if (!now || !(now.left < was.left)) break; r = u; s = v; was = now }
      factors.push([-s, -r, 1]); roots.push(...pair(r, s))
    }
    if (!done) return { steps, factors, roots, ok: false, retries }
  }
  if (a.length === 3) { const r = -a[1] / a[2], s = -a[0] / a[2]; factors.push([-s, -r, 1]); roots.push(...pair(r, s)) }
  if (a.length === 2) { factors.push([a[0] / a[1], 1]); roots.push([-a[0] / a[1], 0]) }
  return { steps, factors, roots, ok: true, retries }
}
/** Places where the sign changes, seen from many points of the interval. */
export function signChanges(f: F, a: number, b: number, n = 400): [number, number][] {
  const out: [number, number][] = []
  let x = a, y = f(a)
  for (let i = 1; i <= n; i++) { const u = a + ((b - a) * i) / n, v = f(u); if (finite(y, v) && (y * v < 0 || (v === 0 && y !== 0 && i < n))) out.push([x, v === 0 ? a + ((b - a) * (i + 0.5)) / n : u]); if (v !== 0) { x = u; y = v } }
  return out
}
