import { create } from 'zustand'
import type { Picture } from '../graph/picture'
import { type Pixels, toPdf } from '../graph/pdf'
import { onPaper, pictureOf } from './capture'

/** Something that can be saved as a picture. */
export interface Source {
  title: string
  /** Its size on the page. */
  w: number; h: number
  /** It is drawn again for another width, so that its letters keep their size. */
  flows: boolean
  make: (o: { w?: number; light: boolean; title: string }) => Promise<Picture> | Picture
}
/** The dialog that saves pictures shows this source. */
export const useFigure = create<{ now: Source | null }>(() => ({ now: null }))
export const openFigure = (now: Source) => useFigure.setState({ now })

const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
/** The size of the letters on a chart. */
export const LETTERS = 12.5
/** Opens the dialog for a drawing of the page. */
export function savePicture(svg: SVGSVGElement, title: string) {
  const r = svg.getBoundingClientRect(), fig = svg.closest<HTMLElement>('figure'), flows = 'flow' in svg.dataset && !!fig
  openFigure({ title, w: r.width, h: r.height, flows, make: async o => {
    if (!flows || !o.w || Math.abs(o.w - r.width) < 1) return pictureOf(svg, o)
    const before = fig.style.cssText
    fig.style.width = fig.style.maxWidth = fig.style.minWidth = `${Math.round(o.w)}px`
    try { for (let i = 0; i < 20 && Math.abs(svg.clientWidth - Math.round(o.w)) > 1; i++) await wait(25); return pictureOf(svg, o) } finally { fig.style.cssText = before }
  } })
}
const loaded = new Map<string, Promise<HTMLImageElement>>()
function image(href: string): Promise<HTMLImageElement> {
  if (!loaded.has(href)) { if (loaded.size > 12) loaded.clear(); loaded.set(href, new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('A picture inside this chart could not be read')); i.src = href })) }
  return loaded.get(href)!
}
/** Draws a picture with `k` pixels for each of its units. */
export async function paint(p: Picture, k: number): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas'), images = new Map<string, HTMLImageElement>()
  for (const s of p.items) if (s.t === 'image') images.set(s.href, await image(s.href))
  c.width = Math.max(1, Math.round(p.w * k)); c.height = Math.max(1, Math.round(p.h * k))
  const g = c.getContext('2d')
  if (!g) throw new Error('This picture is too large for the browser. Choose a smaller width or resolution.')
  g.scale(k, k); g.lineJoin = g.lineCap = 'round'
  if (p.bg) { g.fillStyle = p.bg; g.fillRect(0, 0, p.w, p.h) }
  for (const s of p.items) {
    if (s.t === 'path') {
      const d = new Path2D(s.d)
      if (s.fill) { g.globalAlpha = s.fo ?? 1; g.fillStyle = s.fill; g.fill(d, s.even ? 'evenodd' : 'nonzero') }
      if (s.stroke) { g.globalAlpha = s.so ?? 1; g.strokeStyle = s.stroke; g.lineWidth = s.sw ?? 1; g.setLineDash(s.dash ?? []); g.stroke(d) }
    } else if (s.t === 'text') {
      g.save(); g.globalAlpha = s.o ?? 1; g.translate(s.x, s.y); if (s.turn) g.rotate((s.turn * Math.PI) / 180)
      g.font = `${s.italic ? 'italic ' : ''}${s.bold ? 600 : 400} ${s.size}px ${s.mono ? 'Consolas, monospace' : '"DM Sans Variable", system-ui, sans-serif'}`; g.textAlign = s.at === 'middle' ? 'center' : s.at; g.setLineDash([])
      if (s.halo) { g.strokeStyle = s.halo; g.lineWidth = s.hw ?? 3; g.strokeText(s.s, 0, 0) }
      g.fillStyle = s.color; g.fillText(s.s, 0, 0); g.restore()
    } else if (s.t === 'image') { g.globalAlpha = s.o ?? 1; g.imageSmoothingEnabled = images.get(s.href)!.width > s.w * k; g.drawImage(images.get(s.href)!, s.x, s.y, s.w, s.h) }
    else if (s.t === 'clip') { g.save(); g.beginPath(); g.rect(s.x, s.y, s.w, s.h); g.clip() }
    else g.restore()
  }
  g.globalAlpha = 1
  return c
}
async function packed(d: Uint8Array<ArrayBuffer>): Promise<Uint8Array> { return new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()) }
/** The images inside pictures, as a PDF needs them. */
export async function pixels(all: Picture[]): Promise<Map<string, Pixels>> {
  const out = new Map<string, Pixels>()
  for (const p of all) for (const s of p.items) {
    if (s.t !== 'image' || out.has(s.href)) continue
    const i = await image(s.href), c = document.createElement('canvas'); c.width = i.width; c.height = i.height
    const g = c.getContext('2d')!; g.drawImage(i, 0, 0)
    const d = g.getImageData(0, 0, c.width, c.height).data, n = c.width * c.height, rgb = new Uint8Array(3 * n), alpha = new Uint8Array(n); let clear = false
    for (let q = 0; q < n; q++) { rgb[3 * q] = d[4 * q]; rgb[3 * q + 1] = d[4 * q + 1]; rgb[3 * q + 2] = d[4 * q + 2]; alpha[q] = d[4 * q + 3]; if (alpha[q] < 255) clear = true }
    out.set(s.href, { w: c.width, h: c.height, rgb: await packed(rgb), ...(clear && { alpha: await packed(alpha) }) })
  }
  return out
}
export const pdfOf = async (p: Picture, points: number) => toPdf([{ picture: p, width: points }], await pixels([p]))
export { onPaper }
export const fileName = (t: string) => t.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'chart'
