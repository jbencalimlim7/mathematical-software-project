import type { Poly } from './sample'
import type { Stroke, Surface, TextStyle } from './surface'

/**
 * A picture as plain data: paths, texts and small images. A drawing on the page becomes one, and it is
 * then saved as SVG or as PDF, so every chart of the app can be saved in both forms.
 */
export type Shape =
  /** `d` holds only the commands M, L, C and Z, with places from the top left corner. */
  | { t: 'path'; d: string; fill?: string; fo?: number; even?: boolean; stroke?: string; so?: number; sw?: number; dash?: number[]; flat?: boolean }
  | { t: 'text'; x: number; y: number; s: string; size: number; at: 'start' | 'middle' | 'end'; color: string; o?: number; bold?: boolean; italic?: boolean; mono?: boolean; /** Degrees, clockwise. */ turn?: number; halo?: string; hw?: number }
  | { t: 'image'; x: number; y: number; w: number; h: number; href: string; o?: number }
  /** Everything up to the matching `end` is cut off at this box. */
  | { t: 'clip'; x: number; y: number; w: number; h: number } | { t: 'end' }
export interface Picture { w: number; h: number; bg?: string; items: Shape[] }
/** x' = a x + c y + e, y' = b x + d y + f, as in SVG. */
export type Matrix = [number, number, number, number, number, number]
export const SAME: Matrix = [1, 0, 0, 1, 0, 0]
const r2 = (n: number) => { const v = Math.round(n * 100) / 100; return String(Object.is(v, -0) ? 0 : v) }

const NUMBERS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }
/** Any SVG path as M, L, C and Z with absolute places, after the matrix. */
export function plainPath(d: string, m: Matrix = SAME): string {
  const out: string[] = [], put = (c: string, ...p: number[]) => { const q: string[] = []; for (let i = 0; i < p.length; i += 2) q.push(r2(m[0] * p[i] + m[2] * p[i + 1] + m[4]), r2(m[1] * p[i] + m[3] * p[i + 1] + m[5])); out.push(c + q.join(' ')) }
  let x = 0, y = 0, sx = 0, sy = 0, cx = 0, cy = 0, before = ''
  for (const part of d.match(/[a-zA-Z][^a-zA-Z]*(?:e[-+]?\d+[^a-zA-Z]*)*/g) ?? []) {
    let cmd = part[0]
    const up = cmd.toUpperCase(), n = NUMBERS[up]
    if (n === undefined) continue
    const all = up === 'A' ? arcNumbers(part.slice(1)) : (part.slice(1).match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number)
    if (up === 'Z') { out.push('Z'); x = sx; y = sy; before = 'Z'; continue }
    for (let i = 0; i + n <= all.length; i += n) {
      const v = all.slice(i, i + n), rel = cmd !== cmd.toUpperCase(), X = (k: number) => v[k] + (rel ? x : 0), Y = (k: number) => v[k] + (rel ? y : 0), C = cmd.toUpperCase()
      let nx = x, ny = y
      switch (C) {
        case 'M': nx = X(0); ny = Y(1); put('M', nx, ny); sx = nx; sy = ny; cmd = rel ? 'l' : 'L'; break
        case 'L': nx = X(0); ny = Y(1); put('L', nx, ny); break
        case 'H': nx = X(0); put('L', nx, ny); break
        case 'V': ny = Y(0); put('L', nx, ny); break
        case 'C': nx = X(4); ny = Y(5); put('C', X(0), Y(1), X(2), Y(3), nx, ny); cx = X(2); cy = Y(3); break
        case 'S': { const a = /[CS]/.test(before) ? [2 * x - cx, 2 * y - cy] : [x, y]; nx = X(2); ny = Y(3); put('C', a[0], a[1], X(0), Y(1), nx, ny); cx = X(0); cy = Y(1); break }
        case 'Q': case 'T': {
          const q = C === 'Q' ? [X(0), Y(1)] : /[QT]/.test(before) ? [2 * x - cx, 2 * y - cy] : [x, y]
          nx = X(C === 'Q' ? 2 : 0); ny = Y(C === 'Q' ? 3 : 1)
          put('C', x + (2 * (q[0] - x)) / 3, y + (2 * (q[1] - y)) / 3, nx + (2 * (q[0] - nx)) / 3, ny + (2 * (q[1] - ny)) / 3, nx, ny); cx = q[0]; cy = q[1]; break
        }
        case 'A': nx = X(5); ny = Y(6); for (const c of arc(x, y, v[0], v[1], v[2], !!v[3], !!v[4], nx, ny)) put(c.length === 2 ? 'L' : 'C', ...c); break
      }
      x = nx; y = ny; before = C
    }
  }
  return out.join('')
}
/** The two flags of an arc may stand without a space between them. */
function arcNumbers(t: string): number[] {
  const out: number[] = []; let s = t
  for (;;) { const flag = out.length % 7 === 3 || out.length % 7 === 4, m = (flag ? /^[\s,]*([01])/ : /^[\s,]*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/i).exec(s); if (!m) return out; out.push(Number(m[1])); s = s.slice(m[0].length) }
}
/** An arc of an ellipse as curves of the third degree, each at most a quarter turn. */
function arc(x0: number, y0: number, rx: number, ry: number, turn: number, large: boolean, sweep: boolean, x: number, y: number): number[][] {
  rx = Math.abs(rx); ry = Math.abs(ry)
  if (!rx || !ry) return [[x, y]]
  if (x0 === x && y0 === y) return []
  const f = (turn * Math.PI) / 180, c = Math.cos(f), s = Math.sin(f), dx = (x0 - x) / 2, dy = (y0 - y) / 2, u = c * dx + s * dy, v = -s * dx + c * dy, over = (u / rx) ** 2 + (v / ry) ** 2
  if (over > 1) { rx *= Math.sqrt(over); ry *= Math.sqrt(over) }
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * v * v - ry * ry * u * u) / (rx * rx * v * v + ry * ry * u * u))), a = (k * rx * v) / ry, b = (-k * ry * u) / rx
  const ox = c * a - s * b + (x0 + x) / 2, oy = s * a + c * b + (y0 + y) / 2, from = Math.atan2((v - b) / ry, (u - a) / rx), to = Math.atan2((-v - b) / ry, (-u - a) / rx)
  let sweepBy = to - from
  if (sweep && sweepBy < 0) sweepBy += 2 * Math.PI
  if (!sweep && sweepBy > 0) sweepBy -= 2 * Math.PI
  const n = Math.max(1, Math.ceil(Math.abs(sweepBy) / (Math.PI / 2) - 1e-9)), h = sweepBy / n, t = (4 / 3) * Math.tan(h / 4), at = (p: number, q: number) => [ox + c * rx * p - s * ry * q, oy + s * rx * p + c * ry * q]
  return Array.from({ length: n }, (_, i) => { const p = from + i * h, q = p + h, cp = Math.cos(p), sp = Math.sin(p), cq = Math.cos(q), sq = Math.sin(q); return [...at(cp - t * sp, sp + t * cp), ...at(cq + t * sq, sq - t * cq), ...(i === n - 1 ? [x, y] : at(cq, sq))] })
}
export const ellipse = (cx: number, cy: number, rx: number, ry = rx) => `M${cx - rx} ${cy}A${rx} ${ry} 0 1 1 ${cx + rx} ${cy}A${rx} ${ry} 0 1 1 ${cx - rx} ${cy}Z`
export function box(x: number, y: number, w: number, h: number, r = 0): string {
  const q = Math.min(r, w / 2, h / 2)
  return q > 0 ? `M${x + q} ${y}H${x + w - q}A${q} ${q} 0 0 1 ${x + w} ${y + q}V${y + h - q}A${q} ${q} 0 0 1 ${x + w - q} ${y + h}H${x + q}A${q} ${q} 0 0 1 ${x} ${y + h - q}V${y + q}A${q} ${q} 0 0 1 ${x + q} ${y}Z` : `M${x} ${y}h${w}v${h}h${-w}Z`
}

/** Collects the drawing of a 2D graph as a picture. */
export class PictureSurface implements Surface {
  readonly items: Shape[] = []
  constructor(private readonly w: number, private readonly h: number, private readonly bg: string) {}
  private d = (p: Poly) => p.map(([x, y], i) => `${i ? 'L' : 'M'}${r2(x)} ${r2(y)}`).join('')
  lines(ps: Poly[], s: Stroke) { const d = ps.filter(p => p.length > 1).map(this.d).join(''); if (d) this.items.push({ t: 'path', d, stroke: s.color, sw: s.width, ...(s.dash?.length && { dash: s.dash }), ...(s.alpha !== undefined && { so: s.alpha }) }) }
  rects(r: [number, number, number, number][], color: string, alpha: number) { if (r.length) this.items.push({ t: 'path', d: r.map(([x, y, w, h]) => plainPath(box(x, y, w, h))).join(''), fill: color, fo: alpha }) }
  area(p: Poly, color: string, alpha: number) { if (p.length) this.items.push({ t: 'path', d: `${this.d(p)}Z`, fill: color, fo: alpha }) }
  dot(x: number, y: number, r: number, fill: string, stroke: string) { this.items.push({ t: 'path', d: plainPath(ellipse(x, y, r)), fill, stroke, sw: 2 }) }
  text(x: number, y: number, t: string, s: TextStyle) { this.items.push({ t: 'text', x, y: y + s.size * 0.35, s: t, size: s.size, at: s.align === 'center' ? 'middle' : s.align === 'right' ? 'end' : 'start', color: s.color, ...(s.bold && { bold: true }), ...(s.halo && { halo: s.halo, hw: 4 }) }) }
  done(): Picture { return { w: this.w, h: this.h, bg: this.bg, items: this.items } }
}

const numbers = (d: string) => (d.match(/-?[\d.]+/g) ?? []).map(Number)
/** Leaves out the empty room around a drawing. Lines from edge to edge, such as a grid, do not count as part of it. */
export function trimmed(p: Picture, pad = 24): Picture {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, open = 0
  const add = (a: number, b: number) => { x0 = Math.min(x0, a); y0 = Math.min(y0, b); x1 = Math.max(x1, a); y1 = Math.max(y1, b) }, words: [number, number][] = []
  let grid = false
  for (const s of p.items) {
    if (s.t === 'path') {
      const v = numbers(s.d), xs = v.filter((_, i) => i % 2 === 0), ys = v.filter((_, i) => i % 2), a = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
      if (a[1] - a[0] > 0.97 * p.w || a[3] - a[2] > 0.97 * p.h) { grid = true; continue }
      add(Math.max(0, a[0]), Math.max(0, a[2])); add(Math.min(p.w, a[1]), Math.min(p.h, a[3]))
    } else if (s.t === 'image') { add(s.x, s.y); add(s.x + s.w, s.y + s.h) } else if (s.t === 'text') { const l = s.s.length * s.size * 0.55, a = s.x - l * (s.at === 'middle' ? 0.5 : s.at === 'end' ? 1 : 0); words.push([a, s.y - s.size], [a + l, s.y + s.size * 0.3]) } else if (s.t === 'clip') open++
  }
  if (open) return p
  if (!grid) for (const [a, b] of words) add(a, b)
  if (!(x1 > x0 || y1 > y0)) { if (!grid) return p; x0 = x1 = p.w / 2; y0 = y1 = p.h / 2 }
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(p.w, x1 + pad); y1 = Math.min(p.h, y1 + pad)
  // A plane with a grid keeps its width and the shape of a picture in a book
  if (grid) { x0 = 0; x1 = p.w; const h = Math.min(p.h, Math.max(y1 - y0, 0.62 * p.w)), m = Math.max(0, Math.min(p.h - h, (y0 + y1) / 2 - h / 2)); y0 = m; y1 = m + h }
  const m: Matrix = [1, 0, 0, 1, -x0, -y0], w = x1 - x0, h = y1 - y0, items = p.items.map((s): Shape => (s.t === 'path' ? { ...s, d: plainPath(s.d, m) } : s.t === 'end' ? s : { ...s, x: s.x - x0, y: s.y - y0 }))
  return { ...p, w, h, items: [{ t: 'clip', x: 0, y: 0, w, h }, ...items, { t: 'end' }] }
}

// ----------------------------------------------------------------- colors
const channels = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16))
/** The same color as a gray that is as bright. */
export const grayOf = (c: string) => { const [r, g, b] = channels(c), v = Math.round(0.299 * r + 0.587 * g + 0.114 * b).toString(16).padStart(2, '0'); return `#${v}${v}${v}` }
const DASHES = [[], [7, 4], [2, 3], [9, 3, 2, 3], [4, 2], [12, 4], [1, 4], [9, 3, 2, 3, 2, 3]]
/** Shades of gray for a printer without color. Lines that only a color told apart get different dashes. */
export function gray(p: Picture): Picture {
  const seen = new Map<string, number>(), plain = new Set([p.bg, '#ffffff', '#000000'])
  const dash = (s: Extract<Shape, { t: 'path' }>) => { if (!s.stroke || s.fill || s.dash?.length || (s.sw ?? 1) < 1.6 || plain.has(s.stroke)) return undefined; const [r, g, b] = channels(s.stroke); if (Math.max(r, g, b) - Math.min(r, g, b) < 30) return undefined; if (!seen.has(s.stroke)) seen.set(s.stroke, seen.size); return DASHES[seen.get(s.stroke)! % DASHES.length] }
  return { ...p, bg: p.bg && grayOf(p.bg), items: p.items.map(s => (s.t === 'path' ? { ...s, ...(dash(s)?.length && { dash: dash(s) }), ...(s.fill && { fill: grayOf(s.fill) }), ...(s.stroke && { stroke: grayOf(s.stroke) }) } : s.t === 'text' ? { ...s, color: grayOf(s.color), ...(s.halo && { halo: grayOf(s.halo) }) } : s)) }
}

// -------------------------------------------------------------------- SVG
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
/** `width` is the size on paper, such as 160mm. */
export function toSvg(p: Picture, width?: string): string {
  let clips = 0
  const op = (n: string, v?: number) => (v !== undefined && v < 0.999 ? ` ${n}="${r2(v)}"` : ''), body = p.items.map(s => {
    switch (s.t) {
      case 'path': return `<path d="${s.d}" fill="${s.fill ?? 'none'}"${op('fill-opacity', s.fo)}${s.even ? ' fill-rule="evenodd"' : ''}${s.stroke ? ` stroke="${s.stroke}" stroke-width="${r2(s.sw ?? 1)}"${op('stroke-opacity', s.so)}${s.dash?.length ? ` stroke-dasharray="${s.dash.map(r2).join(' ')}"` : ''}${s.flat ? '' : ' stroke-linejoin="round" stroke-linecap="round"'}` : ''}/>`
      case 'text': return `<text x="${r2(s.x)}" y="${r2(s.y)}" font-family="${s.mono ? 'Consolas, monospace' : "'DM Sans', Arial, Helvetica, sans-serif"}" font-size="${r2(s.size)}"${s.bold ? ' font-weight="600"' : ''}${s.italic ? ' font-style="italic"' : ''} fill="${s.color}"${op('fill-opacity', s.o)}${s.at === 'start' ? '' : ` text-anchor="${s.at}"`}${s.turn ? ` transform="rotate(${r2(s.turn)} ${r2(s.x)} ${r2(s.y)})"` : ''}${s.halo ? ` stroke="${s.halo}" stroke-width="${r2(s.hw ?? 3)}" paint-order="stroke" stroke-linejoin="round"` : ''} xml:space="preserve">${esc(s.s)}</text>`
      case 'image': return `<image x="${r2(s.x)}" y="${r2(s.y)}" width="${r2(s.w)}" height="${r2(s.h)}" href="${esc(s.href)}" preserveAspectRatio="none" style="image-rendering:pixelated"${op('opacity', s.o)}/>`
      case 'clip': clips++; return `<clipPath id="c${clips}"><path d="${plainPath(box(s.x, s.y, s.w, s.h))}"/></clipPath><g clip-path="url(#c${clips})">`
      case 'end': return '</g>'
    }
  })
  const unit = width && /^([\d.]+)([a-z]+)$/.exec(width), size = unit ? `width="${unit[1]}${unit[2]}" height="${r2((+unit[1] * p.h) / p.w)}${unit[2]}"` : `width="${r2(p.w)}" height="${r2(p.h)}"`
  return `<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="0 0 ${r2(p.w)} ${r2(p.h)}">${p.bg ? `<path d="M0 0H${r2(p.w)}V${r2(p.h)}H0Z" fill="${p.bg}"/>` : ''}${body.join('')}</svg>`
}
