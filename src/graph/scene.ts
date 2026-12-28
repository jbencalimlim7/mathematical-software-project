import type { F, Plot } from './model'
import { contour } from './mesh'
import { curveP, curveR, curveX, curveY, fwd, holds, implicit, join, region, sharpen, step, sx, sy, type Poly, ux, uy, type View } from './sample'
import type { Surface } from './surface'

export interface Theme { bg: string; text: string; text2: string; grid: string; minor: string; axis: string }
export interface Layer { id: number; plot: Plot; color: string; width: number; dash: number[]; label: string; range: [number, number]; selected: boolean }
export interface Mark { x: number; y: number; color: string; label?: string; hollow?: boolean }
export interface SceneOptions { grid: boolean; minor: boolean; axes: boolean; numbers: boolean; polar: boolean; pi: boolean; xLabel: string; yLabel: string; heat: boolean }
export interface Shade { f: F; g: F; a: number; b: number; color: string }
export interface Scene { view: View; layers: Layer[]; opts: SceneOptions; theme: Theme; marks: Mark[]; guides: { v?: number; h?: number; m?: number; b?: number; color: string }[]; shade?: Shade | null; coarse?: boolean }
export interface Traced { id: number; lines: Poly[] }

const tickText = (v: number, st: number, pi: boolean): string => {
  if (Math.abs(v) < st * 1e-6) return '0'
  if (pi) { const q = v / Math.PI, d = [1, 2, 3, 4, 6, 8, 12].find(k => Math.abs(q * k - Math.round(q * k)) < 1e-6); if (d) { const n = Math.round(q * d); return `${n < 0 ? '−' : ''}${Math.abs(n) === 1 ? '' : Math.abs(n)}π${d > 1 ? `/${d}` : ''}` } }
  const a = Math.abs(v)
  return (a >= 1e6 || a < 1e-4 ? v.toExponential(Math.max(0, Math.floor(Math.log10(a)) - Math.floor(Math.log10(st) + 1e-9))).replace('e+', 'e') : v.toFixed(Math.max(0, Math.min(12, -Math.floor(Math.log10(st) + 1e-9))))).replace('-', '−')
}
function ticks(a: number, b: number, n: number, log?: boolean, pi?: boolean): { v: number; minor?: boolean; t?: string }[] {
  const out: { v: number; minor?: boolean; t?: string }[] = []
  if (log) {
    const lo = Math.floor(Math.log10(a)), hi = Math.ceil(Math.log10(b)), every = Math.max(1, Math.ceil((hi - lo) / n))
    for (let e = lo; e <= hi; e++) { if (e % every === 0) out.push({ v: 10 ** e, t: Math.abs(e) < 5 ? String(Number((10 ** e).toPrecision(1))) : `1e${e}` }); if (hi - lo < 8) for (let k = 2; k < 10; k++) out.push({ v: k * 10 ** e, minor: true }) }
    return out.filter(t => t.v >= a && t.v <= b)
  }
  let st = step(a, b, n)
  if (pi) st = [1 / 12, 1 / 6, 1 / 4, 1 / 2, 1, 2, 5, 10, 20, 50, 100].map(k => k * Math.PI).find(k => (b - a) / k <= n * 1.3) ?? st
  const lead = Math.round(st / 10 ** Math.floor(Math.log10(st) + 1e-9)), sub = pi ? 2 : lead === 2 ? 4 : 5
  for (let i = Math.ceil((a / st) * sub); i <= Math.floor((b / st) * sub); i++) out.push(i % sub ? { v: (i * st) / sub, minor: true } : { v: (i * st) / sub, t: tickText((i * st) / sub, st, !!pi) })
  return out
}
const heatColor = (t: number, dark: boolean): string => { const s = dark ? [[30, 42, 92], [91, 156, 246], [52, 211, 153], [251, 191, 36]] : [[222, 232, 252], [91, 140, 230], [20, 140, 110], [180, 100, 10]], x = Math.max(0, Math.min(2.9999, t * 3)), i = Math.floor(x), u = x - i; return `#${[0, 1, 2].map(k => Math.round(s[i][k] + (s[i + 1][k] - s[i][k]) * u).toString(16).padStart(2, '0')).join('')}` }

/** Draws everything and returns the curves in screen coordinates, for tracing with the pointer. */
export function drawScene(s: Surface, scene: Scene): Traced[] {
  const { view: v, opts: o, theme: t } = scene, X = ticks(v.x0, v.x1, v.w / 95, v.logX, o.pi && !v.logX), Y = ticks(v.y0, v.y1, v.h / 70, v.logY)
  const px = (x: number) => Math.round(sx(v, x)) + 0.5, py = (y: number) => Math.round(sy(v, y)) + 0.5, traced: Traced[] = []
  // Heat maps go under the grid
  for (const l of scene.layers) if (l.plot.kind === 'surface') heat(s, l, scene)
  if (o.grid && o.polar && !v.logX && !v.logY) {
    const st = step(v.x0, v.x1, v.w / 95), R = Math.hypot(Math.max(Math.abs(v.x0), Math.abs(v.x1)), Math.max(Math.abs(v.y0), Math.abs(v.y1))), near = Math.hypot(Math.max(0, v.x0, -v.x1), Math.max(0, v.y0, -v.y1)), circles: Poly[] = []
    for (let r = Math.max(st, Math.floor(near / st) * st); r <= R && circles.length < 60; r += st) circles.push(Array.from({ length: 181 }, (_, i) => [sx(v, r * Math.cos((i * Math.PI) / 90)), sy(v, r * Math.sin((i * Math.PI) / 90))] as [number, number]))
    s.lines(circles, { color: t.grid, width: 1 })
    s.lines(Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 12; return [[sx(v, -R * Math.cos(a)), sy(v, -R * Math.sin(a))], [sx(v, R * Math.cos(a)), sy(v, R * Math.sin(a))]] as Poly }), { color: t.minor, width: 1 })
  } else if (o.grid) {
    const g = (minor: boolean): Poly[] => [...X.filter(k => !!k.minor === minor).map(k => [[px(k.v), 0], [px(k.v), v.h]] as Poly), ...Y.filter(k => !!k.minor === minor).map(k => [[0, py(k.v)], [v.w, py(k.v)]] as Poly)]
    const busy = o.heat && scene.layers.some(l => l.plot.kind === 'surface')
    if (o.minor && !busy) s.lines(g(true), { color: t.minor, width: 1 })
    s.lines(g(false), { color: t.grid, width: 1, alpha: busy ? 0.4 : 1 })
  }
  const ax = v.logY ? v.h : Math.max(0, Math.min(v.h, sy(v, 0))), ay = v.logX ? 0 : Math.max(0, Math.min(v.w, sx(v, 0)))
  if (o.axes) s.lines([[[0, Math.round(ax) + 0.5], [v.w, Math.round(ax) + 0.5]], [[Math.round(ay) + 0.5, 0], [Math.round(ay) + 0.5, v.h]]], { color: t.axis, width: 1.5 })
  if (scene.shade) shade(s, scene.shade, v)
  for (const l of scene.layers) { const lines = layer(s, l, scene); if (lines) traced.push({ id: l.id, lines }) }
  for (const g of scene.guides) { const p: Poly = g.v !== undefined ? [[sx(v, g.v), 0], [sx(v, g.v), v.h]] : g.h !== undefined ? [[0, sy(v, g.h)], [v.w, sy(v, g.h)]] : [[0, sy(v, g.m! * v.x0 + g.b!)], [v.w, sy(v, g.m! * v.x1 + g.b!)]]; s.lines([p], { color: g.color, width: 1.5, dash: [6, 6], alpha: 0.8 }) }
  if (o.numbers) {
    const ly = Math.max(12, Math.min(v.h - 12, ax + 14)), right = ay < 44, lx = right ? Math.max(8, ay + 8) : Math.min(v.w - 6, ay - 7)
    for (const k of X) if (k.t && (k.t !== '0' || !o.axes) && sx(v, k.v) > 24 && sx(v, k.v) < v.w - 24) s.text(sx(v, k.v), ly, k.t, { color: t.text2, size: 12.5, align: 'center', halo: t.bg })
    for (const k of Y) if (k.t && k.t !== '0' && sy(v, k.v) > 14 && sy(v, k.v) < v.h - 14 && Math.abs(sy(v, k.v) - ly) > 8) s.text(lx, sy(v, k.v), k.t, { color: t.text2, size: 12.5, align: right ? 'left' : 'right', halo: t.bg })
    if (!v.logX && !v.logY && ax > 0 && ax < v.h && ay > 14 && ay < v.w) s.text(ay - 7, ax + 14, '0', { color: t.text2, size: 12.5, align: 'right', halo: t.bg })
  }
  if (o.axes) {
    if (o.xLabel) s.text(v.w - 10, Math.max(12, ax - 14), o.xLabel, { color: t.text, size: 14, align: 'right', bold: true, halo: t.bg })
    if (o.yLabel) s.text(ay > v.w - 60 ? ay - 10 : Math.max(ay, 0) + 10, 14, o.yLabel, { color: t.text, size: 14, align: ay > v.w - 60 ? 'right' : 'left', bold: true, halo: t.bg })
  }
  for (const m of scene.marks) { const x = sx(v, m.x), y = sy(v, m.y); if (!Number.isFinite(x + y) || x < -20 || x > v.w + 20 || y < -20 || y > v.h + 20) continue; s.dot(x, y, 4.5, m.hollow ? t.bg : m.color, m.hollow ? m.color : t.bg); if (m.label) s.text(x + (x > v.w - 130 ? -10 : 10), y - 13, m.label, { color: t.text, size: 13, halo: t.bg, align: x > v.w - 130 ? 'right' : 'left' }) }
  return traced
}
function heat(s: Surface, l: Layer, { view: v, opts, theme, coarse }: Scene) {
  if (!opts.heat) return
  const c = coarse ? 14 : 7, f = l.plot.f[0], nx = Math.ceil(v.w / c), ny = Math.ceil(v.h / c), z = new Float64Array(nx * ny)
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) z[j * nx + i] = f(ux(v, (i + 0.5) * c), uy(v, (j + 0.5) * c))
  const [lo, hi] = spread(z), dark = parseInt(theme.bg.slice(1, 3), 16) < 128, by = new Map<number, [number, number, number, number][]>()
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const w = z[j * nx + i]; if (!Number.isFinite(w)) continue; const k = Math.round(39 * Math.max(0, Math.min(1, (w - lo) / (hi - lo || 1)))), r = by.get(k) ?? by.set(k, []).get(k)!, last = r[r.length - 1]; if (last && last[1] === j * c && last[0] + last[2] === i * c) last[2] += c; else r.push([i * c, j * c, c, c]) }
  for (const [k, r] of by) s.rects(r, heatColor(k / 39, dark), 0.75)
}
/** Range without the extreme 1% at each end, so that a pole does not flatten the colours. */
function spread(z: ArrayLike<number>): [number, number] { const a = Array.from(z).filter(Number.isFinite).sort((p, q) => p - q); return a.length ? [a[Math.floor(a.length * 0.01)], a[Math.ceil(a.length * 0.99) - 1]] : [0, 1] }
export function levels(f: F, x0: number, x1: number, y0: number, y1: number, n = 12): number[] {
  const z: number[] = []
  for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) z.push(f(x0 + ((x1 - x0) * (i + 0.5)) / 40, y0 + ((y1 - y0) * (j + 0.5)) / 40))
  const [lo, hi] = spread(z), st = step(lo, hi, n)
  if (!(hi > lo)) return []
  return Array.from({ length: Math.min(60, Math.floor(hi / st) - Math.ceil(lo / st) + 1) }, (_, i) => (Math.ceil(lo / st) + i) * st)
}
function shade(s: Surface, h: Shade, v: View) {
  const n = 300, top: Poly = [], bottom: Poly = [], clampY = (y: number) => Math.max(-10, Math.min(v.h + 10, sy(v, y)))
  for (let i = 0; i <= n; i++) { const x = h.a + ((h.b - h.a) * i) / n, p = h.f(x), q = h.g(x); if (Number.isFinite(p + q)) { top.push([sx(v, x), clampY(p)]); bottom.unshift([sx(v, x), clampY(q)]) } }
  s.area([...top, ...bottom], h.color, 0.28)
}
function layer(s: Surface, l: Layer, { view: v, coarse, theme }: Scene): Poly[] | null {
  const { plot: p, color } = l, pen = { color, width: l.width + (l.selected ? 0.7 : 0), dash: l.dash }
  const draw = (lines: Poly[]) => { s.lines(lines, pen); if (l.label) label(s, lines, l.label, color, v, theme); return lines }
  const cell = coarse ? 11 : 6
  switch (p.kind) {
    case 'function': return draw(curveY(p.f[0], v))
    case 'functionY': return draw(curveX(p.f[0], v))
    case 'polar': return draw(curveR(p.f[0], ...l.range, v))
    case 'parametric': return draw(curveP(p.f[0], p.f[1], ...l.range, v))
    case 'implicit': return draw(sharpen(p.f[0], v, join(implicit(p.f[0], v, cell).segs), cell))
    case 'inequality': case 'polarInequality': {
      const f = p.f[0], op = p.op!
      s.rects(region((x, y) => holds(f(x, y), op), v, coarse ? 6 : 3), color, 0.2)
      const lines = sharpen(f, v, join(implicit(f, v, cell).segs), cell)
      s.lines(lines, { ...pen, dash: op.includes('=') && op !== '!=' ? l.dash : [7, 6] })
      return lines
    }
    case 'points': { const q = p.points!; q.forEach(([x, y]) => { if (Number.isFinite(x + y)) s.dot(sx(v, x), sy(v, y), l.selected ? 6 : 5, color, theme.bg) }); if (l.label && q[0]) s.text(sx(v, q[0][0]) + 11, sy(v, q[0][1]) - 12, l.label, { color, size: 14, bold: true, halo: theme.bg }); return q.map(([x, y]) => [[sx(v, x), sy(v, y)]]) }
    case 'surface': {
      const f = p.f[0], lines: Poly[] = [], n = coarse ? 60 : 130
      levels((a, b) => f(ux(v, a), uy(v, b)), 0, v.w, 0, v.h).forEach((k, i) => {
        const c = join(contour((a, b) => f(ux(v, a), uy(v, b)), k, 0, v.w, 0, v.h, n).map(q => q as [number, number, number, number]))
        s.lines(c, { color: theme.text, width: 1.2, alpha: 0.75 }); lines.push(...c)
        const long = c.reduce<Poly | null>((m, q) => (q.length > (m?.length ?? 24) ? q : m), null)
        if (long && !coarse) { const at = long[Math.floor(long.length * ((i % 3) * 0.2 + 0.3))]; s.text(at[0], at[1], String(Number(k.toPrecision(6))).replace('-', '−'), { color: theme.text, size: 11.5, align: 'center', halo: theme.bg }) }
      })
      return lines
    }
    case 'field2': {
      const gap = 36, arrows: Poly[] = [], q: [number, number, number, number][] = []
      for (let x = gap / 2; x < v.w; x += gap) for (let y = gap / 2; y < v.h; y += gap) { const a = ux(v, x), b = uy(v, y), dx = p.f[0](a, b) * v.w / (v.x1 - v.x0), dy = -p.f[1](a, b) * v.h / (v.y1 - v.y0); if (Number.isFinite(dx + dy)) q.push([x, y, dx, dy]) }
      const [, top] = spread(q.map(a => Math.hypot(a[2], a[3])))
      for (const [x, y, dx, dy] of q) { const m = Math.hypot(dx, dy); if (!m) continue; const k = (gap * 0.9 * Math.max(0.18, Math.sqrt(Math.min(1, m / top)))) / m, ex = x + (dx * k) / 2, ey = y + (dy * k) / 2, h = Math.min(7, m * k * 0.4), a = Math.atan2(dy, dx); arrows.push([[x - (dx * k) / 2, y - (dy * k) / 2], [ex, ey]], [[ex - h * Math.cos(a - 0.5), ey - h * Math.sin(a - 0.5)], [ex, ey], [ex - h * Math.cos(a + 0.5), ey - h * Math.sin(a + 0.5)]]) }
      s.lines(arrows, { color, width: 1.5 })
      return null
    }
  }
  return null
}
function label(s: Surface, lines: Poly[], text: string, color: string, v: View, theme: Theme) {
  const pts = lines.flat().filter(([x, y]) => x > 30 && x < v.w - 90 && y > 24 && y < v.h - 24), p = pts[Math.floor(pts.length * 0.8)]
  if (p) s.text(p[0] + 8, p[1] - 12, text, { color, size: 14, bold: true, halo: theme.bg })
}
/** Closest traced point to the pointer, within `reach` pixels. */
export function nearest(traced: Traced[], x: number, y: number, reach: number): { id: number; x: number; y: number; d: number } | null {
  let best: { id: number; x: number; y: number; d: number } | null = null
  for (const t of traced) for (const l of t.lines) for (let i = 0; i < l.length; i++) {
    const [ax, ay] = l[Math.max(0, i - 1)], [bx, by] = l[i], dx = bx - ax, dy = by - ay, k = dx || dy ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))) : 0, qx = ax + k * dx, qy = ay + k * dy, d = Math.hypot(qx - x, qy - y)
    if (d < reach && (!best || d < best.d)) best = { id: t.id, x: qx, y: qy, d }
  }
  return best
}
export { fwd }
