import { compileReal } from '../engine/compile'
import { diff } from '../engine/calculus'
import { MathError } from '../engine/errors'
import { toLatex, toText } from '../engine/print'
import { simplifyFull } from '../engine/algebra'
import { simplify } from '../engine/simplify'
import type { Expr } from '../engine/ast'
import type { F } from './model'
import { pretty } from './analysis'

export interface Spot { x: number; y: number; z: number; label: string; type?: 'maximum' | 'minimum' | 'saddle' | 'undecided' }
export interface Surface3 {
  /** Partial derivatives as formulas, when they have one. */
  partials: { name: string; latex: string; text: string }[]
  critical: Spot[]; many: boolean
  highest: Spot | null; lowest: Spot | null
  volume: number | null; average: number | null; area: number | null
  point: { x: number; y: number; z: number; fx: number; fy: number; steepest: number; heading: number | null; plane: string; normal: [number, number, number]; along: number | null } | null
  notes: string[]
}
const G5 = [[-0.906179845938664, 0.23692688505618908], [-0.5384693101056831, 0.47862867049936647], [0, 0.5688888888888889], [0.5384693101056831, 0.47862867049936647], [0.906179845938664, 0.23692688505618908]]
/** Rounds to the digits on which two grids agree, or null when they do not agree. */
function settled(f: (n: number) => number): number | null {
  let a = f(6)
  for (const n of [12, 24, 48]) { const b = f(n), e = Math.abs(a - b), size = Math.max(Math.abs(b), 1e-12); if (!Number.isFinite(b)) return null; if (e <= 1e-9 * size || e < 1e-11) return Number(b.toPrecision(10)); if (n === 48) return e < 0.02 * size ? Number(b.toPrecision(Math.max(2, Math.min(10, Math.floor(-Math.log10(e / size)))))) : null; a = b }
  return null
}
export const integral1 = (f: F, a: number, b: number) => settled(n => { const h = (b - a) / (2 * n); let s = 0; for (let i = 0; i < n; i++) { const m = a + h * (2 * i + 1); for (const [t, w] of G5) s += w * f(m + t * h) } return s * h })
export const integral2 = (f: F, x0: number, x1: number, y0: number, y1: number) => settled(n => { const h = (x1 - x0) / (2 * n), k = (y1 - y0) / (2 * n); let s = 0; for (let i = 0; i < n; i++) for (const [t, w] of G5) { const x = x0 + h * (2 * i + 1) + t * h; for (let j = 0; j < n; j++) { const m = y0 + k * (2 * j + 1); for (const [q, v] of G5) s += w * v * f(x, m + q * k) } } return s * h * k })
const clean = (v: number, scale: number) => { const r = Number(v.toPrecision(10)); return Math.abs(r) < 1e-9 * scale ? 0 : r }
const at = (x: number, y: number) => `(${pretty(x)}, ${pretty(y)})`
const g = (v: number) => Number(v.toPrecision(8)).toString()

/** Studies z = f(x, y) over a rectangle: slopes, critical points, extremes and integrals. `dir` is a direction in the plane. */
export function analyzeSurface(expr: Expr, params: Record<string, number>, box: [number, number, number, number], point: [number, number] | null, dir: [number, number] | null): Surface3 {
  const names = Object.keys(params), vals = names.map(n => params[n]), comp = (e: Expr): F => { const h = compileReal(e, ['x', 'y', ...names]); return (x, y) => h(x, y, ...vals) }
  const [x0, x1, y0, y1] = box, full = simplify(expr), f = comp(full), notes: string[] = [], sx = x1 - x0, sy = y1 - y0
  let fx: F, fy: F, fxx: F, fxy: F, fyy: F, partials: Surface3['partials'] = []
  try {
    const d = (e: Expr, v: string) => simplifyFull(diff(e, v)), a = d(full, 'x'), b = d(full, 'y'), xx = d(a, 'x'), xy = d(a, 'y'), yy = d(b, 'y')
    ;[fx, fy, fxx, fxy, fyy] = [a, b, xx, xy, yy].map(comp)
    partials = ([['f_x', a], ['f_y', b], ['f_{xx}', xx], ['f_{xy}', xy], ['f_{yy}', yy]] as [string, Expr][]).map(([name, e]) => ({ name, latex: toLatex(e), text: toText(e) }))
  } catch {
    const h = sx * 1e-5, k = sy * 1e-5, H = sx * 1e-4, K = sy * 1e-4
    fx = (x, y) => (f(x + h, y) - f(x - h, y)) / (2 * h); fy = (x, y) => (f(x, y + k) - f(x, y - k)) / (2 * k)
    fxx = (x, y) => (f(x + H, y) - 2 * f(x, y) + f(x - H, y)) / (H * H); fyy = (x, y) => (f(x, y + K) - 2 * f(x, y) + f(x, y - K)) / (K * K); fxy = (x, y) => (f(x + H, y + K) - f(x + H, y - K) - f(x - H, y + K) + f(x - H, y - K)) / (4 * H * K)
    notes.push('The derivatives have no formula here, so they were estimated numerically')
  }
  const inside = (x: number, y: number) => x >= x0 - 1e-9 * sx && x <= x1 + 1e-9 * sx && y >= y0 - 1e-9 * sy && y <= y1 + 1e-9 * sy
  // Grid values set the scale, and give the starting points
  const N = 60, val: number[][] = Array.from({ length: N + 1 }, (_, i) => Array.from({ length: N + 1 }, (_, j) => f(x0 + (sx * i) / N, y0 + (sy * j) / N))), flat = val.flat().filter(Number.isFinite)
  if (!flat.length) throw new MathError('This surface has no real values over the visible region')
  if (flat.length < val.flat().length) notes.push('The surface is not defined over the whole region')
  const top = flat.reduce((a, b) => Math.max(a, b)), low = flat.reduce((a, b) => Math.min(a, b)), rise = top - low || 1
  // Newton's method on the gradient
  const critical: Spot[] = [], M = 14, eps = 1e-8 * rise * (1 / sx + 1 / sy)
  let degenerate = 0
  if (top > low) for (let i = 0; i <= M; i++) for (let j = 0; j <= M; j++) {
    let x = x0 + sx * (0.013 + (0.97 * i) / M), y = y0 + sy * (0.017 + (0.97 * j) / M), ok = false
    for (let k = 0; k < 40; k++) {
      const a = fx(x, y), b = fy(x, y), p = fxx(x, y), q = fxy(x, y), r = fyy(x, y), D = p * r - q * q
      if (![a, b, p, q, r].every(Number.isFinite)) break
      if (Math.abs(a) + Math.abs(b) < 1e-13 * rise * (1 / sx + 1 / sy)) { ok = true; break }
      if (Math.abs(D) < 1e-14 * (rise / (sx * sy)) ** 2) break
      let u = (a * r - b * q) / D, v = (b * p - a * q) / D
      const m = Math.max(Math.abs(u) / sx, Math.abs(v) / sy); if (m > 0.2) { u *= 0.2 / m; v *= 0.2 / m }
      x -= u; y -= v
      if (Math.abs(u) < 1e-14 * sx && Math.abs(v) < 1e-14 * sy) { ok = true; break }
    }
    if (!ok || !inside(x, y) || Math.abs(fx(x, y)) + Math.abs(fy(x, y)) > eps || !Number.isFinite(f(x, y))) continue
    x = clean(x, sx); y = clean(y, sy)
    if (critical.some(c => Math.abs(c.x - x) < 1e-5 * sx && Math.abs(c.y - y) < 1e-5 * sy)) continue
    const p = fxx(x, y), q = fxy(x, y), r = fyy(x, y), D = p * r - q * q, size = Math.max(Math.abs(p), Math.abs(q), Math.abs(r)) ** 2
    if (Math.abs(D) <= 1e-6 * size || !size) degenerate++
    critical.push({ x, y, z: clean(f(x, y), rise), label: at(x, y), type: Math.abs(D) <= 1e-6 * size || !size ? 'undecided' : D < 0 ? 'saddle' : p > 0 ? 'minimum' : 'maximum' })
  }
  const many = degenerate > 12 || critical.length > 40
  if (many && degenerate > 12) notes.push('The surface is level along a whole curve, so it has endlessly many critical points')
  critical.sort((a, b) => a.x - b.x || a.y - b.y)
  // Extremes over the closed rectangle: the best grid points, improved step by step
  const best = (sign: 1 | -1): Spot | null => {
    const l: [number, number, number][] = []
    val.forEach((r, i) => r.forEach((v, j) => { if (Number.isFinite(v)) l.push([sign * v, x0 + (sx * i) / N, y0 + (sy * j) / N]) }))
    for (const c of critical) l.push([sign * f(c.x, c.y), c.x, c.y])
    l.sort((a, b) => b[0] - a[0])
    let win: [number, number, number] | null = null
    for (const s of l.slice(0, 6)) {
      let [v, x, y] = s
      for (let h = 1 / N; h > 1e-10;) { let moved = false; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const p = Math.max(x0, Math.min(x1, x + a * h * sx)), q = Math.max(y0, Math.min(y1, y + b * h * sy)), w = sign * f(p, q); if (w > v + 1e-15 * rise) { v = w; x = p; y = q; moved = true; break } } if (!moved) h /= 2 }
      if (!win || v > win[0] + 1e-12 * rise) win = [v, x, y]
    }
    if (!win) return null
    // A nearby critical point is the same place, with more digits
    const c = critical.find(q => Math.abs(q.x - win![1]) < 1e-3 * sx && Math.abs(q.y - win![2]) < 1e-3 * sy), x = c?.x ?? Number(win[1].toPrecision(7)), y = c?.y ?? Number(win[2].toPrecision(7))
    return { x: clean(x, sx), y: clean(y, sy), z: clean(sign * win[0], rise), label: at(clean(x, sx), clean(y, sy)) }
  }
  const wild = !!flat.length && Math.abs(best(1)?.z ?? 0) > 1e8 * (Math.abs(flat[flat.length >> 1]) + 1)
  const raw = integral2(f, x0, x1, y0, y1), volume = raw !== null && Math.abs(raw) < 1e-12 * Math.max(Math.abs(top), Math.abs(low)) * sx * sy ? 0 : raw, area = integral2((x, y) => Math.sqrt(1 + fx(x, y) ** 2 + fy(x, y) ** 2), x0, x1, y0, y1)
  if (volume === null) notes.push('The integrals did not settle, because the surface is not smooth or not defined everywhere here')
  let spot: Surface3['point'] = null
  if (point) {
    const [x, y] = point, z = f(x, y), a = fx(x, y), b = fy(x, y)
    if ([z, a, b].every(Number.isFinite)) { const [A, B, Z] = [clean(a, rise / sx), clean(b, rise / sy), clean(z, rise)], n = dir ? Math.hypot(...dir) : 0; spot = { x, y, z: Z, fx: A, fy: B, steepest: Math.hypot(A, B), heading: A || B ? (Math.atan2(B, A) * 180) / Math.PI : null, plane: `z = ${g(Z)} + (${g(A)})*(x - (${g(x)})) + (${g(B)})*(y - (${g(y)}))`, normal: [-A, -B, 1], along: n ? (A * dir![0] + B * dir![1]) / n : null } }
    else notes.push('There is no tangent plane at the chosen point')
  }
  return { partials, critical: many ? critical.slice(0, 12) : critical, many, highest: wild ? null : best(1), lowest: wild ? null : best(-1), volume, average: volume === null ? null : volume / (sx * sy), area, point: spot, notes }
}
export interface Curve3 { length: number | null; velocity: string[]; t: number; position: number[]; v: number[]; a: number[]; speed: number; curvature: number | null; tangent: string; notes: string[] }
/** Studies a curve (x(t), y(t), z(t)): its length, and its motion at one t. */
export function analyzeCurve(e: Expr[], params: Record<string, number>, a: number, b: number, t: number): Curve3 {
  const names = Object.keys(params), vals = names.map(n => params[n]), comp = (x: Expr): F => { const h = compileReal(x, ['t', ...names]); return u => h(u, ...vals) }
  const f = e.map(x => comp(simplify(x))), notes: string[] = []
  let v: F[], w: F[], velocity: string[] = []
  try { const d = e.map(x => simplifyFull(diff(simplify(x), 't'))), dd = d.map(x => simplifyFull(diff(x, 't'))); v = d.map(comp); w = dd.map(comp); velocity = d.map(toLatex) }
  catch { const h = (b - a) * 1e-5 || 1e-5, H = h * 10; v = f.map(q => u => (q(u + h) - q(u - h)) / (2 * h)); w = f.map(q => u => (q(u + H) - 2 * q(u) + q(u - H)) / (H * H)); notes.push('The derivatives were estimated numerically') }
  const V = v.map(q => q(t)), W = w.map(q => q(t)), P = f.map(q => q(t)), speed = Math.hypot(...V), cross = [V[1] * W[2] - V[2] * W[1], V[2] * W[0] - V[0] * W[2], V[0] * W[1] - V[1] * W[0]]
  return { length: integral1(u => Math.hypot(...v.map(q => q(u))), a, b), velocity, t, position: P, v: V, a: W, speed, curvature: speed > 1e-12 ? Math.hypot(...cross) / speed ** 3 : null, tangent: `(${P.map((p, i) => `${g(p)} + (${g(V[i])})*t`).join(', ')})`, notes }
}
