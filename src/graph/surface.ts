import type { Poly } from './sample'

export interface Stroke { color: string; width: number; dash?: number[]; alpha?: number }
export interface TextStyle { color: string; size: number; align?: 'left' | 'center' | 'right'; halo?: string; bold?: boolean }
/** Where a graph is drawn. The scene code is the same for the screen, SVG and PDF. */
export interface Surface {
  lines(p: Poly[], s: Stroke): void
  rects(r: [number, number, number, number][], color: string, alpha: number): void
  area(p: Poly, color: string, alpha: number): void
  dot(x: number, y: number, r: number, fill: string, stroke: string): void
  text(x: number, y: number, t: string, s: TextStyle): void
}
export class CanvasSurface implements Surface {
  constructor(private readonly c: CanvasRenderingContext2D) { c.lineJoin = c.lineCap = 'round' }
  lines(ps: Poly[], s: Stroke) { const c = this.c; c.globalAlpha = s.alpha ?? 1; c.strokeStyle = s.color; c.lineWidth = s.width; c.setLineDash(s.dash ?? []); c.beginPath(); for (const p of ps) p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); c.setLineDash([]); c.globalAlpha = 1 }
  rects(r: [number, number, number, number][], color: string, alpha: number) { const c = this.c; c.globalAlpha = alpha; c.fillStyle = color; for (const [x, y, w, h] of r) c.fillRect(x, y, w, h); c.globalAlpha = 1 }
  area(p: Poly, color: string, alpha: number) { const c = this.c; c.globalAlpha = alpha; c.fillStyle = color; c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); c.globalAlpha = 1 }
  dot(x: number, y: number, r: number, fill: string, stroke: string) { const c = this.c; c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = fill; c.fill(); c.strokeStyle = stroke; c.lineWidth = 2; c.stroke() }
  text(x: number, y: number, t: string, s: TextStyle) { const c = this.c; c.font = `${s.bold ? 600 : 400} ${s.size}px "DM Sans Variable", system-ui, sans-serif`; c.textAlign = s.align ?? 'left'; c.textBaseline = 'middle'; if (s.halo) { c.strokeStyle = s.halo; c.lineWidth = 4; c.strokeText(t, x, y) } c.fillStyle = s.color; c.fillText(t, x, y) }
}
