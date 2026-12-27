import { EPS, finite } from './types'

type F = (x: number) => number
export type RootMethod = 'bisection' | 'falsi' | 'brent' | 'newton' | 'secant' | 'fixed'
export const ROOTS: { id: RootMethod; name: string; bracket: boolean; about: string }[] = [
  { id: 'bisection', name: 'Bisection', bracket: true, about: 'Halves the interval at every step. Slow, but it always works when the sign changes.' },
  { id: 'falsi', name: 'False position', bracket: true, about: 'Cuts the interval where the straight line between its ends is zero (Illinois form).' },
  { id: 'brent', name: 'Brent', bracket: true, about: 'As safe as bisection, and usually as fast as the secant method.' },
  { id: 'newton', name: 'Newton-Raphson', bracket: false, about: 'Follows the tangent. Very fast near the root, but it can run away from a poor start.' },
  { id: 'secant', name: 'Secant', bracket: false, about: 'Like Newton, but it needs no derivative. It starts with both ends of the interval.' },
  { id: 'fixed', name: 'Fixed point', bracket: false, about: 'Repeats x = g(x). It settles only where the slope of g is between -1 and 1.' },
]
/** One line of the table. `gap` is the method's own estimate of the error. */
export interface RootStep { x: number; fx: number; gap: number; a?: number; b?: number }
export interface RootRun { steps: RootStep[]; x: number; ok: boolean; why: string; evals: number }
export interface RootTask { f: F; df: F; g: F | null; a: number; b: number; start: number; tol: number; max: number }

export function findRoot(id: RootMethod, t: RootTask): RootRun {
  let evals = 0
  const f: F = x => { evals++; return t.f(x) }, steps: RootStep[] = [], end = (ok: boolean, why = ''): RootRun => ({ steps, x: steps[steps.length - 1]?.x ?? NaN, ok, why, evals }), near = (x: number) => Math.max(t.tol, 2 * EPS * Math.abs(x))
  const many = `It did not get there in ${t.max} steps`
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
/** Places where the sign changes, seen from many points of the interval. */
export function signChanges(f: F, a: number, b: number, n = 400): [number, number][] {
  const out: [number, number][] = []
  let x = a, y = f(a)
  for (let i = 1; i <= n; i++) { const u = a + ((b - a) * i) / n, v = f(u); if (finite(y, v) && (y * v < 0 || (v === 0 && y !== 0 && i < n))) out.push([x, v === 0 ? a + ((b - a) * (i + 0.5)) / n : u]); if (v !== 0) { x = u; y = v } }
  return out
}
