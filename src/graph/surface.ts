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
const f = (n: number) => String(Math.round(n * 100) / 100), esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
export class SvgSurface implements Surface {
  private out: string[] = []
  constructor(private readonly w: number, private readonly h: number, private readonly bg: string) {}
  lines(ps: Poly[], s: Stroke) { const d = ps.map(p => p.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x)} ${f(y)}`).join('')).join(''); if (d) this.out.push(`<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width}" stroke-linejoin="round" stroke-linecap="round"${s.dash?.length ? ` stroke-dasharray="${s.dash.join(' ')}"` : ''}${s.alpha !== undefined ? ` opacity="${s.alpha}"` : ''}/>`) }
  rects(r: [number, number, number, number][], color: string, alpha: number) { if (r.length) this.out.push(`<path d="${r.map(([x, y, w, h]) => `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}z`).join('')}" fill="${color}" opacity="${alpha}"/>`) }
  area(p: Poly, color: string, alpha: number) { if (p.length) this.out.push(`<path d="${p.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x)} ${f(y)}`).join('')}z" fill="${color}" opacity="${alpha}"/>`) }
  dot(x: number, y: number, r: number, fill: string, stroke: string) { this.out.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`) }
  text(x: number, y: number, t: string, s: TextStyle) { this.out.push(`<text x="${f(x)}" y="${f(y)}" font-family="DM Sans, Arial, sans-serif" font-size="${s.size}"${s.bold ? ' font-weight="600"' : ''} fill="${s.color}" text-anchor="${{ left: 'start', center: 'middle', right: 'end' }[s.align ?? 'left']}" dominant-baseline="central"${s.halo ? ` stroke="${s.halo}" stroke-width="4" paint-order="stroke" stroke-linejoin="round"` : ''}>${esc(t)}</text>`) }
  toString() { return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}"><rect width="100%" height="100%" fill="${this.bg}"/>${this.out.join('')}</svg>` }
}
const rgb = (c: string) => { const h = c.replace('#', ''), v = h.length === 3 ? [...h].map(x => x + x).join('') : h; return [0, 2, 4].map(i => (parseInt(v.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ') }
/** Glyph widths of Helvetica for digits and common letters, in thousandths, for alignment. */
const width = (t: string) => [...t].reduce((s, c) => s + (/[0-9a-zA-Z]/.test(c) ? (/[iljt.,]/.test(c) ? 260 : /[mwMW]/.test(c) ? 800 : 556) : /[.,: ]/.test(c) ? 278 : 584), 0) / 1000
/** One page of vector PDF. Only what a graph needs, so no library is required. */
export class PdfSurface implements Surface {
  private out: string[] = []
  private alphas: string[] = []
  constructor(private readonly w: number, private readonly h: number, bg: string) { this.out.push(`${rgb(bg)} rg 0 0 ${w} ${h} re f 1 j 1 J`) }
  private gs(a = 1) { const k = a.toFixed(2); let i = this.alphas.indexOf(k); if (i < 0) i = this.alphas.push(k) - 1; return `/A${i} gs` }
  private path(p: Poly) { return p.map(([x, y], i) => `${f(x)} ${f(this.h - y)} ${i ? 'l' : 'm'}`).join(' ') }
  lines(ps: Poly[], s: Stroke) { this.out.push(`${this.gs(s.alpha)} ${rgb(s.color)} RG ${s.width} w [${(s.dash ?? []).join(' ')}] 0 d`, ...ps.map(p => `${this.path(p)} S`)) }
  rects(r: [number, number, number, number][], color: string, alpha: number) { if (r.length) this.out.push(`${this.gs(alpha)} ${rgb(color)} rg ${r.map(([x, y, w, h]) => `${f(x)} ${f(this.h - y - h)} ${f(w)} ${f(h)} re`).join(' ')} f`) }
  area(p: Poly, color: string, alpha: number) { if (p.length) this.out.push(`${this.gs(alpha)} ${rgb(color)} rg ${this.path(p)} f`) }
  dot(x: number, y: number, r: number, fill: string, stroke: string) { const p: Poly = Array.from({ length: 25 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 12), y + r * Math.sin((i * Math.PI) / 12)]); this.out.push(`${this.gs()} ${rgb(fill)} rg ${rgb(stroke)} RG 2 w [] 0 d ${this.path(p)} b`) }
  text(x: number, y: number, t: string, s: TextStyle) {
    // The built-in PDF fonts have no Greek, so those letters are spelled out.
    const v = t.replace(/π/g, 'pi').replace(/θ/g, 'theta').replace(/−/g, '-').replace(/[^\x20-\x7e]/g, '?'), w = width(v) * s.size, at = s.align === 'center' ? x - w / 2 : s.align === 'right' ? x - w : x
    this.out.push(`${this.gs()} ${rgb(s.color)} rg BT /F1 ${s.size} Tf ${f(at)} ${f(this.h - y - s.size * 0.35)} Td (${v.replace(/[\\()]/g, '\\$&')}) Tj ET`)
  }
  toString() {
    const body = this.out.join('\n'), objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${this.w} ${this.h}]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>/ExtGState<<${this.alphas.map((a, i) => `/A${i}<</ca ${a}/CA ${a}>>`).join('')}>>>>>>`, `<</Length ${body.length}>>stream\n${body}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>']
    let s = '%PDF-1.4\n'
    const at = objs.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj${o}endobj\n`; return p }), x = s.length
    return `${s}xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(p => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`
  }
}
