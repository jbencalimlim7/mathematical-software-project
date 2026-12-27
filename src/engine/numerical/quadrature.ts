import { finite, random } from './types'

type F = (x: number) => number
export type AreaMethod = 'midpoint' | 'trapezoid' | 'simpson' | 'romberg' | 'gauss' | 'adaptive' | 'tanhsinh' | 'monte'
/** `closed` methods use the ends of the interval. `order` is the power of the width in the error. */
export const AREAS: { id: AreaMethod; name: string; closed: boolean; order: number | null; n: string | null; about: string }[] = [
  { id: 'trapezoid', name: 'Trapezoid rule', closed: true, order: 2, n: 'Strips', about: 'Joins the points with straight lines.' },
  { id: 'midpoint', name: 'Midpoint rule', closed: false, order: 2, n: 'Strips', about: 'Uses the height in the middle of each strip. It does not need the ends.' },
  { id: 'simpson', name: "Simpson's rule", closed: true, order: 4, n: 'Strips (even)', about: 'Puts a parabola through every three points.' },
  { id: 'romberg', name: 'Romberg', closed: true, order: null, n: 'Strips (a power of 2)', about: 'Combines trapezoid results so that their errors cancel.' },
  { id: 'gauss', name: 'Gauss-Legendre', closed: false, order: null, n: 'Points (up to 100)', about: 'Chooses the best places to measure. Few points are enough for a smooth function.' },
  { id: 'adaptive', name: 'Adaptive (Gauss-Kronrod)', closed: false, order: null, n: null, about: 'Splits the interval where the function is difficult, until the tolerance is met.' },
  { id: 'tanhsinh', name: 'Double exponential', closed: false, order: null, n: null, about: 'Crowds the points near the ends. Good when the function grows without bound there.' },
  { id: 'monte', name: 'Monte Carlo', closed: false, order: null, n: 'Random points', about: 'The average height at random places. The error falls slowly, with the square root of the number of points.' },
]
export interface AreaRun { value: number; evals: number; /** The method's own estimate of its error, when it has one. */ error: number | null; ok: boolean; table?: number[][] }

const rules = new Map<number, [number[], number[]]>()
/** Points and weights of the Gauss-Legendre rule on [-1, 1]. */
export function legendre(n: number): [number[], number[]] {
  let r = rules.get(n)
  if (r) return r
  const x = Array<number>(n), w = Array<number>(n)
  for (let i = 0; i < Math.ceil(n / 2); i++) {
    let z = Math.cos((Math.PI * (i + 0.75)) / (n + 0.5)), d = 0
    for (let k = 0; k < 100; k++) {
      let p = 1, q = 0
      for (let j = 0; j < n; j++) { const s = q; q = p; p = ((2 * j + 1) * z * q - j * s) / (j + 1) }
      d = (n * (z * p - q)) / (z * z - 1)
      const s = p / d
      z -= s
      if (Math.abs(s) < 1e-16) break
    }
    x[i] = -z; x[n - 1 - i] = z; w[i] = w[n - 1 - i] = 2 / ((1 - z * z) * d * d)
  }
  if (n % 2) x[(n - 1) / 2] = 0
  rules.set(n, (r = [x, w]))
  return r
}
const XK = [0.991455371120812639206854697526329, 0.949107912342758524526189684047851, 0.864864423359769072789712788640926, 0.741531185599394439863864773280788, 0.58608723546769113029414483825873, 0.405845151377397166906606412076961, 0.207784955007898467600689403773245, 0]
const WK = [0.022935322010529224963732008058970, 0.063092092629978553290700663189204, 0.104790010322250183839876322541518, 0.140653259715525918745189590510238, 0.16900472663926790282829543732797, 0.190350578064785409913256402421014, 0.204432940075298892414161999234649, 0.209482141084727828012999174891714]
const WG = [0.129484966168869693270611432679082, 0.27970539148927666790146777142378, 0.381830050505118944950369775488975, 0.417959183673469387755102040816327]
function kronrod(f: F, a: number, b: number): [number, number] {
  const m = (a + b) / 2, h = (b - a) / 2
  let k = 0, g = 0
  for (let i = 0; i < 8; i++) { const s = i === 7 ? f(m) : f(m - h * XK[i]) + f(m + h * XK[i]); k += WK[i] * s; if (i % 2) g += WG[(i - 1) / 2] * s }
  return [k * h, Math.abs((k - g) * h)]
}
/** The integral of f from a to b. The caller has moved infinite limits to finite ones. */
export function area(id: AreaMethod, f0: F, a: number, b: number, n: number, tol: number): AreaRun {
  let evals = 0
  const f: F = x => { evals++; return f0(x) }, h = (b - a) / n, out = (value: number, error: number | null = null, ok = true, table?: number[][]): AreaRun => ({ value, evals, error, ok: ok && finite(value), table })
  switch (id) {
    case 'midpoint': { let s = 0; for (let i = 0; i < n; i++) s += f(a + h * (i + 0.5)); return out(s * h) }
    case 'trapezoid': { let s = (f(a) + f(b)) / 2; for (let i = 1; i < n; i++) s += f(a + h * i); return out(s * h) }
    case 'simpson': { let s = f(a) + f(b); for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(a + h * i); return out((s * h) / 3) }
    case 'romberg': {
      const R = [[((b - a) * (f(a) + f(b))) / 2]], levels = Math.round(Math.log2(n))
      for (let k = 1; k <= levels; k++) {
        const w = (b - a) / 2 ** k
        let s = 0
        for (let i = 1; i < 2 ** k; i += 2) s += f(a + w * i)
        const r = [R[k - 1][0] / 2 + s * w]
        for (let j = 1; j <= k; j++) r.push(r[j - 1] + (r[j - 1] - R[k - 1][j - 1]) / (4 ** j - 1))
        R.push(r)
      }
      const last = R[levels]
      return out(last[levels], levels ? Math.abs(last[levels] - last[levels - 1]) : null, true, R)
    }
    case 'gauss': { const [x, w] = legendre(n), m = (a + b) / 2, r = (b - a) / 2; return out(x.reduce((s, v, i) => s + w[i] * f(m + r * v), 0) * r) }
    case 'adaptive': {
      const part = (p: number, q: number) => { const [v, e] = kronrod(f, p, q); return { p, q, v, e } }, all = [part(a, b)]
      let e = all[0].e
      while (e > tol && evals < 200000) {
        let w = 0
        for (let i = 1; i < all.length; i++) if (all[i].e > all[w].e) w = i
        const { p, q } = all[w], m = (p + q) / 2
        if (m <= Math.min(p, q) || m >= Math.max(p, q) || !finite(all[w].v)) break
        all.splice(w, 1, part(p, m), part(m, q))
        e = all.reduce((s, x) => s + x.e, 0)
      }
      const v = all.reduce((s, x) => s + x.v, 0)
      return out(v, e, e <= Math.max(tol, 1e-14 * Math.abs(v)))
    }
    case 'tanhsinh': {
      const r = (b - a) / 2
      let s = (Math.PI / 2) * f(a + r), old = NaN, value = NaN, error = Infinity
      // Distances to the ends are kept, so that points very near an end do not fall on it
      const pair = (t: number) => { const u = (Math.PI / 2) * Math.sinh(t), gap = 1 / (Math.exp(u) * Math.cosh(u)), w = ((Math.PI / 2) * Math.cosh(t)) / Math.cosh(u) ** 2, x = a + r * gap, y = b - r * gap, p = x === a ? 0 : f(x), q = y === b ? 0 : f(y); return w * ((Number.isFinite(p) ? p : 0) + (Number.isFinite(q) ? q : 0)) }
      for (let k = 0; k <= 10; k++) {
        const w = 2 ** -k
        for (let i = 1; i * w < 6.2; i++) if (!k || i % 2) s += pair(i * w)
        old = value; value = s * w * r; error = Math.abs(value - old)
        if (k > 2 && error <= Math.max(tol, 1e-15 * Math.abs(value))) return out(value, error)
      }
      return out(value, error, false)
    }
    case 'monte': {
      const next = random(20261227)
      let m = 0, s = 0
      for (let i = 1; i <= n; i++) { const y = f(a + (b - a) * next()), d = y - m; m += d / i; s += d * (y - m) }
      return out(m * (b - a), n > 1 ? Math.abs(b - a) * Math.sqrt(s / (n - 1) / n) : null)
    }
  }
}
