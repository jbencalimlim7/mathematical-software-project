import type { Scope } from '../engine/evaluate'
import { MathError } from '../engine/errors'
import { classify } from '../graph/model'
import { type Picture, PictureSurface, plainPath, type Shape } from '../graph/picture'
import { drawScene, type Layer, type Theme } from '../graph/scene'
import type { Block, Of } from '../notes/types'
import { numberOf } from './graphItems'
import { onPaper } from './capture'

/** The colors of a 2D graph, for the screen or for white paper. */
export function inks(light: boolean): { theme: Theme; colors: string[] } {
  return onPaper(light, () => {
    const css = getComputedStyle(document.documentElement), v = (n: string) => css.getPropertyValue(n).trim(), dark = document.documentElement.dataset.theme === 'dark'
    return { theme: { bg: light ? '#ffffff' : v('--bg'), text: v('--text'), text2: v('--text2'), grid: dark ? '#262a36' : '#d5d9e4', minor: dark ? '#171a22' : '#eceff5', axis: dark ? '#7b8194' : '#6b7183' }, colors: Array.from({ length: 8 }, (_, i) => v(`--p${i}`)) }
  })
}
/** Puts a title above a picture. */
export function titled(q: Picture, title: string, color: string): Picture {
  if (!title) return q
  const up = 26
  return { ...q, h: q.h + up, items: [{ t: 'text', x: 8, y: 17, s: title, size: 14, at: 'start', color, bold: true }, { t: 'clip', x: 0, y: up, w: q.w, h: q.h }, ...q.items.map((s): Shape => (s.t === 'path' ? { ...s, d: plainPath(s.d, [1, 0, 0, 1, 0, up]) } : s.t === 'end' ? s : { ...s, y: s.y + up })), { t: 'end' }] }
}
export const DASHES = { solid: [], dashed: [10, 7], dotted: [1, 6] } as Record<string, number[]>
/** The lines of a graph block that cannot be drawn, with the reason. */
export interface Drawn { picture: Picture; bad: Record<number, string> }
export function drawGraph(b: Of<'graph'>, scope: Scope, o: { w: number; light: boolean; title?: string }): Drawn {
  const { theme, colors } = inks(o.light), bad: Record<number, string> = {}, [a, z, lo, hi] = b.view.map((t, i) => numberOf(t, scope, [-10, 10, -7, 7][i]))
  let x0 = Math.min(a, z), x1 = Math.max(a, z), y0 = Math.min(lo, hi), y1 = Math.max(lo, hi)
  if (!(x1 > x0)) { x0 -= 1; x1 += 1 } if (!(y1 > y0)) { y0 -= 1; y1 += 1 }
  if (b.logX && !(x0 > 0)) { x1 = Math.max(x1, 10); x0 = x1 / 1e4 } if (b.logY && !(y0 > 0)) { y1 = Math.max(y1, 10); y0 = y1 / 1e4 }
  const w = o.w, h = Math.round(w * (b.square && !b.logX && !b.logY ? Math.max(0.3, Math.min(1.2, (y1 - y0) / (x1 - x0))) : 0.62))
  if (b.square && !b.logX && !b.logY) { const c = (y0 + y1) / 2, half = ((x1 - x0) * h) / w / 2; y0 = c - half; y1 = c + half }
  const layers = b.lines.flatMap((l, i): Layer[] => {
    if (!l.src.trim()) return []
    try { const plot = classify(l.src, scope); if (plot.three && plot.kind !== 'surface') { bad[i] = 'This needs the 3D graph'; return [] } return [{ id: i, plot, color: colors[l.color] ?? colors[0], width: l.width, dash: DASHES[l.style] ?? [], label: l.label, range: [numberOf(l.range[0], scope, 0), numberOf(l.range[1], scope, 2 * Math.PI)], selected: false }] } catch (e) { bad[i] = e instanceof MathError ? e.message : `This cannot be drawn: ${(e as Error).message}`; return [] }
  })
  const p = new PictureSurface(w, h, theme.bg)
  drawScene(p, { view: { x0, x1, y0, y1, w, h, logX: b.logX, logY: b.logY }, layers, theme, marks: [], guides: [], opts: { grid: true, minor: true, axes: true, numbers: true, polar: !!b.polar, pi: !!b.pi, xLabel: b.names[0], yLabel: b.names[1], heat: true } })
  return { picture: titled(p.done(), o.title ?? '', theme.text), bad }
}
export const isGraph = (b: Block): b is Of<'graph'> => b.k === 'graph'
