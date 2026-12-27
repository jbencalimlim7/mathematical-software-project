import { contour, grid, isosurface, type Box, type Mesh } from './mesh'
import type { F, Plot } from './model'
import { type Expr, num, subst, sym } from '../engine/ast'
import { D, decToQ } from '../engine/numeric'
import { toText } from '../engine/print'
import { simplify } from '../engine/simplify'

export type P3 = [number, number, number]
/** Half the side of the cube that the scene is drawn in. */
export const S = 5
export interface Frame { box: Box; half: P3; /** Real coordinates to the scene. */ to: (p: ArrayLike<number>) => P3; /** And back. */ from: (p: ArrayLike<number>) => P3 }
/** Places the box in the scene. With `equal`, one unit has the same length on every axis. */
export function frame(box: Box, equal: boolean): Frame {
  const span = [box[1] - box[0], box[3] - box[2], box[5] - box[4]], top = Math.max(...span), half = span.map(s => (equal ? Math.max(0.02, s / top) * S : S)) as P3
  const mid = [0, 1, 2].map(i => (box[2 * i] + box[2 * i + 1]) / 2), k = span.map((s, i) => (2 * half[i]) / s)
  return { box, half, to: p => [(p[0] - mid[0]) * k[0], (p[1] - mid[1]) * k[1], (p[2] - mid[2]) * k[2]], from: p => [p[0] / k[0] + mid[0], p[1] / k[1] + mid[1], p[2] / k[2] + mid[2]] }
}
/** Height limits that show the surfaces z = f(x, y) well. Poles are cut off. */
export function autoZ(fs: F[], [x0, x1, y0, y1]: ArrayLike<number> & Iterable<number>, or: [number, number]): [number, number] {
  const z: number[] = [], b = Math.max(x1 - x0, y1 - y0) / 2
  for (const f of fs) for (let i = 0; i <= 30; i++) for (let j = 0; j <= 30; j++) { const v = f(x0 + ((x1 - x0) * i) / 30, y0 + ((y1 - y0) * j) / 30); if (Number.isFinite(v)) z.push(v) }
  if (!z.length) return or
  z.sort((p, q) => p - q)
  const lo = z[Math.floor(z.length * 0.02)], hi = z[Math.ceil(z.length * 0.98) - 1], pad = (hi - lo) * 0.08 || 1
  let z0 = Math.max(z[0], lo - pad * 3), z1 = Math.min(z[z.length - 1], hi + pad * 3)
  if (z1 - z0 < 1e-9 * Math.max(1, Math.abs(z0))) return [z0 - Math.max(1, Math.abs(z0) * 0.1), z1 + Math.max(1, Math.abs(z1) * 0.1)]
  const m = (z1 - z0) * 0.05
  z0 -= m; z1 += m
  // Gentle surfaces keep some empty room, so that a ripple does not look like a mountain
  if (z1 - z0 < 2 * b && z0 > -b && z1 < b) { const c = (z0 + z1) / 2, h = Math.max(z1 - z0, b * 0.8) / 2; return [c - h, c + h] }
  return [z0, z1]
}
const angle = (x: number, y: number) => { const a = Math.atan2(y, x); return a < 0 ? a + 2 * Math.PI : a }
/** A function that is 0 exactly on the surface, or null when there is none. */
export function implicitOf({ kind, f }: Plot): F | null {
  if (kind === 'surface') return (x, y, z) => z - f[0](x, y)
  if (kind === 'implicit3') return f[0]
  if (kind === 'cylindrical') return (x, y, z) => Math.hypot(x, y) - f[0](angle(x, y), z)
  if (kind === 'spherical') return (x, y, z) => { const r = Math.hypot(x, y, z); return r - f[0](angle(x, y), r ? Math.acos(z / r) : 0) }
  return null
}
export interface Sheet { p: (u: number, v: number) => P3; u: [number, number]; v: [number, number] }
/** The surface as a sheet of two parameters. An implicit surface has none. */
export function sheetOf({ kind, f }: Plot, box: Box, u: [number, number] = [0, 2 * Math.PI], v: [number, number] = [0, 2 * Math.PI]): Sheet | null {
  const turn: [number, number] = [0, 2 * Math.PI]
  if (kind === 'surface') return { p: (x, y) => [x, y, f[0](x, y)], u: [box[0], box[1]], v: [box[2], box[3]] }
  if (kind === 'psurface') return { p: (a, b) => [f[0](a, b), f[1](a, b), f[2](a, b)], u, v }
  if (kind === 'spherical') return { p: (t, q) => { const r = f[0](t, q); return [r * Math.sin(q) * Math.cos(t), r * Math.sin(q) * Math.sin(t), r * Math.cos(q)] }, u: turn, v: [0, Math.PI] }
  if (kind === 'cylindrical') return { p: (t, z) => { const r = f[0](t, z); return [r * Math.cos(t), r * Math.sin(t), z] }, u: turn, v: [box[4], box[5]] }
  return null
}
/** Triangles of a surface, cut off cleanly at the box. */
export function meshOf(plot: Plot, box: Box, n: number, u?: [number, number], v?: [number, number]): Mesh | null {
  if (plot.kind === 'implicit3') return isosurface(plot.f[0], box, Math.round(n * 0.52))
  const s = sheetOf(plot, box, u, v)
  return s && clip(grid(s.p, ...s.u, ...s.v, n, n, box), box)
}
export function clip(m: Mesh, box: Box): Mesh {
  let pos = Array.from(m.positions), idx: number[] = Array.from(m.indices)
  for (let axis = 0; axis < 3; axis++) for (const side of [0, 1]) {
    const lim = box[2 * axis + side], pad = (box[2 * axis + 1] - box[2 * axis]) * 1e-6, d = (i: number) => (side ? lim - pos[3 * i + axis] : pos[3 * i + axis] - lim) + pad
    let any = false
    for (const i of idx) if (d(i) < 0) { any = true; break }
    if (!any) continue
    const out: number[] = [], seen = new Map<string, number>(), cut = (a: number, b: number) => { const k = a < b ? `${a},${b}` : `${b},${a}`, old = seen.get(k); if (old !== undefined) return old; const t = d(a) / (d(a) - d(b)), id = pos.length / 3; for (let c = 0; c < 3; c++) pos.push(pos[3 * a + c] + t * (pos[3 * b + c] - pos[3 * a + c])); seen.set(k, id); return id }
    for (let i = 0; i < idx.length; i += 3) {
      const t = [idx[i], idx[i + 1], idx[i + 2]], ok = t.map(q => d(q) >= 0), n = +ok[0] + +ok[1] + +ok[2]
      if (n === 3) out.push(...t)
      else if (n) { const s = n === 1 ? ok.indexOf(true) : ok.indexOf(false), a = t[s], b = t[(s + 1) % 3], c = t[(s + 2) % 3], p = cut(a, b), q = cut(a, c); if (n === 1) out.push(a, p, q); else out.push(p, b, c, p, c, q) }
    }
    idx = out
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx), values: new Float32Array(pos.filter((_, i) => i % 3 === 2)) }
}
/** Where a function changes sign along the triangles, as pairs of points. */
export function meet(m: Mesh, g: F): number[] {
  const { positions: p, indices: q } = m, val = new Float64Array(p.length / 3), out: number[] = []
  for (let i = 0; i < val.length; i++) { const v = g(p[3 * i], p[3 * i + 1], p[3 * i + 2]); val[i] = v === 0 ? 1e-300 : v }
  for (let i = 0; i < q.length; i += 3) {
    const t = [q[i], q[i + 1], q[i + 2]]
    if (!t.every(k => Number.isFinite(val[k]))) continue
    const cut: number[] = []
    for (let e = 0; e < 3; e++) { const a = t[e], b = t[(e + 1) % 3]; if (val[a] > 0 !== val[b] > 0) { const s = val[a] / (val[a] - val[b]); for (let c = 0; c < 3; c++) cut.push(p[3 * a + c] + s * (p[3 * b + c] - p[3 * a + c])) } }
    if (cut.length === 6) out.push(...cut)
  }
  return out
}
export const slice = (m: Mesh, axis: 0 | 1 | 2, at: number) => meet(m, (...p) => p[axis] - at)
/** The curve in which two surfaces meet, or null when neither has an equation. */
export function crossing(a: Plot, b: Plot, ma: Mesh, mb: Mesh, box: Box, n: number): number[] | null {
  if (a.kind !== 'surface' && b.kind === 'surface') return crossing(b, a, mb, ma, box, n)
  const g = implicitOf(b)
  if (a.kind === 'surface' && g) {
    const f = a.f[0], inside = (z: number) => z >= box[4] && z <= box[5]
    return contour((x, y) => g(x, y, f(x, y)), 0, box[0], box[1], box[2], box[3], n).flatMap(([x, y, u, v]) => { const p = f(x, y), q = f(u, v); return inside(p) && inside(q) ? [x, y, p, u, v, q] : [] })
  }
  if (g) return meet(ma, g)
  const h = implicitOf(a)
  return h ? meet(mb, h) : null
}
/** The cut through a surface as an expression for the 2D graph, or null when it has no equation. The axes that stay become x and y. */
export function sliceText(p: Plot, axis: 'x' | 'y' | 'z', at: number): string | null {
  if (!p.expr) return null
  const c: Expr = num(decToQ(new D(at))), text = (e: Expr) => toText(simplify(e))
  if (p.kind === 'surface') return axis === 'z' ? `${text(p.expr)} = ${toText(c)}` : `y = ${text(subst(p.expr, new Map<string, Expr>(axis === 'x' ? [['x', c], ['y', sym('x')]] : [['y', c]])))}`
  if (p.kind === 'implicit3') return `${text(subst(p.expr, new Map<string, Expr>(axis === 'x' ? [['x', c], ['y', sym('x')], ['z', sym('y')]] : axis === 'y' ? [['y', c], ['z', sym('y')]] : [['z', c]])))} = 0`
  return null
}
