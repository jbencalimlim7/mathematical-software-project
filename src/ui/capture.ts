import { box, ellipse, type Matrix, type Picture, plainPath, SAME, type Shape, trimmed } from '../graph/picture'
import type { Part } from '../notes/types'

/** Reads what a page shows: a drawing as a picture, and a whole answer as parts for a notebook or for LaTeX. */
const pixel = () => { const c = document.createElement('canvas'); c.width = c.height = 1; return c.getContext('2d', { willReadFrequently: true })! }
let brush: CanvasRenderingContext2D | null = null
const known = new Map<string, { c: string; o: number } | null>()
/** Any color of a style sheet as #rrggbb, with how much it covers. */
function ink(css: string): { c: string; o: number } | null {
  if (!css || css === 'none' || css === 'transparent') return null
  if (known.has(css)) return known.get(css)!
  brush ??= pixel(); brush.clearRect(0, 0, 1, 1); brush.fillStyle = '#000'; brush.fillStyle = css; brush.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = brush.getImageData(0, 0, 1, 1).data, v = a ? { c: `#${[r, g, b].map(x => x.toString(16).padStart(2, '0')).join('')}`, o: a / 255 } : null
  known.set(css, v)
  return v
}
/** A color as a component writes it, such as var(--c1). */
export function resolve(css: string): string {
  const e = document.createElement('i'); e.style.color = css; document.body.append(e)
  const v = ink(getComputedStyle(e).color); e.remove()
  return v?.c ?? '#000000'
}
let pen: CanvasRenderingContext2D | null = null
const wide = (t: string, size: number, bold = false) => { pen ??= pixel(); pen.font = `${bold ? 600 : 400} ${size}px "DM Sans Variable", system-ui, sans-serif`; return pen.measureText(t).width }
/** Runs `f` while the page has the colors for light paper. The screen is not drawn in between. */
export function onPaper<T>(light: boolean, f: () => T): T {
  const root = document.documentElement, before = root.dataset.theme, still = document.createElement('style')
  if (!light || before === 'light') return f()
  still.textContent = '*,*::before,*::after{transition:none!important;animation:none!important}'; document.head.append(still); root.dataset.theme = 'light'
  try { return f() } finally { root.dataset.theme = before; still.remove() }
}
const px = (t: string) => parseFloat(t) || 0
/** A drawing with its colors, its names and, if wanted, its title. */
export function pictureOf(svg: SVGSVGElement, o: { title?: string; light?: boolean; font?: number } = {}): Picture {
  return onPaper(!!o.light, () => {
    const r = svg.getBoundingClientRect(), text = resolve('var(--text)'), text2 = resolve('var(--text2)')
    let w = r.width, h = r.height, items: Shape[] = []
    for (const c of svg.parentElement?.querySelectorAll<HTMLCanvasElement>(':scope > canvas') ?? []) { const b = c.getBoundingClientRect(); if (c.width && b.width) items.push({ t: 'image', x: b.left - r.left, y: b.top - r.top, w: b.width, h: b.height, href: c.toDataURL('image/png') }) }
    // Places in the units of the drawing go to places on the screen, from the corner of the drawing
    const place = (e: SVGGraphicsElement): Matrix => { const m = e.getScreenCTM(); return m ? [m.a, m.b, m.c, m.d, m.e - r.left, m.f - r.top] : SAME }
    const read = (e: Element, over: number) => {
      if (!(e instanceof SVGGraphicsElement) || /^(defs|title|desc|marker|clipPath|style)$/.test(e.tagName)) return
      const s = getComputedStyle(e)
      if (s.display === 'none' || s.visibility === 'hidden') return
      const all = over * Number(s.opacity || 1), m = place(e), k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1, tag = e.tagName
      if (tag === 'g' || tag === 'a' || tag === 'svg') {
        const clip = /url\(["']?#([^"')]+)/.exec(s.clipPath)?.[1], cut = clip ? svg.querySelector<SVGRectElement>(`[id="${clip}"] rect`) : null
        if (cut) { const q = place(e), a = cut.x.baseVal.value, b = cut.y.baseVal.value; items.push({ t: 'clip', x: q[0] * a + q[4], y: q[3] * b + q[5], w: q[0] * cut.width.baseVal.value, h: q[3] * cut.height.baseVal.value }) }
        for (const c of e.children) read(c, all)
        if (cut) items.push({ t: 'end' })
        return
      }
      if (tag === 'image') { const i = e as SVGImageElement, href = i.getAttribute('href') ?? '', x = i.x.baseVal.value, y = i.y.baseVal.value; if (/^data:image\/(png|jpeg);base64,/.test(href)) items.push({ t: 'image', x: m[0] * x + m[4], y: m[3] * y + m[5], w: m[0] * i.width.baseVal.value, h: m[3] * i.height.baseVal.value, href, o: all }); return }
      const fill = ink(s.fill), stroke = ink(s.stroke), sw = px(s.strokeWidth) * k
      if (tag === 'text') { letters(e as SVGTextElement, m, k, all); return }
      const at = (n: string) => px(e.getAttribute(n) ?? '0'), len = (n: 'width' | 'height' | 'rx') => (e as unknown as Record<string, SVGAnimatedLength>)[n]?.baseVal.value ?? 0
      const d = tag === 'path' ? e.getAttribute('d') ?? '' : tag === 'line' ? `M${at('x1')} ${at('y1')}L${at('x2')} ${at('y2')}` : tag === 'circle' ? ellipse(at('cx'), at('cy'), at('r')) : tag === 'ellipse' ? ellipse(at('cx'), at('cy'), at('rx'), at('ry')) : tag === 'rect' ? box((e as SVGRectElement).x.baseVal.value, (e as SVGRectElement).y.baseVal.value, len('width'), len('height'), px(s.rx) || at('rx')) : /^poly/.test(tag) ? `M${(e.getAttribute('points') ?? '').trim()}${tag === 'polygon' ? 'Z' : ''}` : ''
      if (!d) return
      const path = plainPath(d, m), dash = s.strokeDasharray === 'none' ? [] : s.strokeDasharray.split(/[\s,]+/).map(v => px(v) * k)
      if (!path || !(fill || (stroke && sw))) return
      items.push({ t: 'path', d: path, ...(fill && tag !== 'line' && { fill: fill.c, fo: fill.o * Number(s.fillOpacity) * all, ...(s.fillRule === 'evenodd' && { even: true }) }), ...(stroke && sw > 0 && { stroke: stroke.c, so: stroke.o * Number(s.strokeOpacity) * all, sw, ...(dash.some(Boolean) && { dash }) }) })
      // The point of an arrow
      if (stroke) for (const [where, name] of [['end', s.markerEnd], ['start', s.markerStart]]) if (name && name !== 'none') {
        const p = [...path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(q => [+q[1], +q[2]]), list = where === 'end' ? p.reverse() : p, tip = list[0], from = list.find(q => Math.hypot(q[0] - tip[0], q[1] - tip[1]) > 0.5)
        if (!tip || !from) continue
        const l = Math.hypot(tip[0] - from[0], tip[1] - from[1]), u = [(tip[0] - from[0]) / l, (tip[1] - from[1]) / l], z = 5.6 * Math.max(1, sw), y = 0.48 * z, q = [[tip[0], tip[1]], [tip[0] - z * u[0] - y * u[1], tip[1] - z * u[1] + y * u[0]], [tip[0] - z * u[0] + y * u[1], tip[1] - z * u[1] - y * u[0]]]
        items.push({ t: 'path', d: `${q.map((v, i) => `${i ? 'L' : 'M'}${v[0].toFixed(2)} ${v[1].toFixed(2)}`).join('')}Z`, fill: stroke.c, fo: stroke.o * all })
      }
    }
    /** Every piece of a text, with the place that the browser gave it. */
    const letters = (e: SVGTextElement, m: Matrix, k: number, over: number) => {
      let n = 0
      const walk = (q: Element) => { for (const c of q.childNodes) if (c.nodeType === 3) { const t = c.textContent ?? '', shown = t.trim() ? t : ''; if (shown && n < e.getNumberOfChars()) piece(q, shown, n); n += t.length } else if (c instanceof SVGTSpanElement) walk(c) }
      const piece = (q: Element, t: string, i: number) => {
        const s = getComputedStyle(q), fill = ink(s.fill), stroke = ink(s.stroke), p = e.getStartPositionOfChar(i), size = px(s.fontSize)
        if (!fill) return
        const long = e.getSubStringLength(i, Math.min(t.length, e.getNumberOfChars() - i)), at = s.textAnchor as 'start' | 'middle' | 'end', x = p.x + long * (at === 'middle' ? 0.5 : at === 'end' ? 1 : 0), low = /central|middle/.test(s.dominantBaseline) ? size * 0.33 : 0, turn = (Math.atan2(m[1], m[0]) * 180) / Math.PI
        items.push({ t: 'text', x: m[0] * x + m[2] * (p.y + low) + m[4], y: m[1] * x + m[3] * (p.y + low) + m[5], s: t.replace(/\s+/g, ' '), size: size * k, at, color: fill.c, ...(fill.o * over < 1 && { o: fill.o * over }), ...(+s.fontWeight >= 550 && { bold: true }), ...(s.fontStyle === 'italic' && { italic: true }), ...(/mono/i.test(s.fontFamily) && { mono: true }), ...(Math.abs(turn) > 0.1 && { turn }), ...(stroke && px(s.strokeWidth) > 0 && { halo: stroke.c, hw: px(s.strokeWidth) * k }) })
      }
      walk(e)
    }
    for (const c of svg.children) read(c, 1)
    // A diagram on a large stage has much empty room around it
    if (!svg.closest('figure')) ({ w, h, items } = trimmed({ w, h, items }))
    // The title and the names of the colors stand beside the drawing on the page, and above it in the picture
    const f = o.font ?? 12.5, head: Shape[] = []
    let y = 0
    if (o.title) { let line = ''; for (const word of `${o.title}`.split(' ')) { if (line && wide(`${line} ${word}`, f * 1.12, true) > w - 16) { y += f * 1.45; head.push({ t: 'text', x: 8, y, s: line, size: f * 1.12, at: 'start', color: text, bold: true }); line = word } else line = line ? `${line} ${word}` : word } y += f * 1.45; head.push({ t: 'text', x: 8, y, s: line, size: f * 1.12, at: 'start', color: text, bold: true }); y += f * 0.35 }
    const fig = svg.closest('figure'), keys = [...(fig?.querySelectorAll('.keys li, .net-key, .phase figcaption span') ?? [])].map(li => { const i = li.querySelector('i'), s = i && getComputedStyle(i), raw = i?.style.getPropertyValue('--c'); return { name: li.textContent?.trim() ?? '', kind: i?.classList.contains('line') ? 'line' : i?.classList.contains('dot') ? 'dot' : 'box', c: raw ? shade(raw) : s ? ink(s.backgroundColor) ?? ink(s.borderColor) : null } }).filter(q => q.name && q.c)
    if (keys.length) {
      let x = 8; y += f * 1.35
      for (const q of keys) { const l = f * 1.5 + wide(q.name, f) + f * 1.2; if (x > 8 && x + l > w) { x = 8; y += f * 1.45 } head.push(q.kind === 'line' ? { t: 'path', d: `M${x} ${y - f * 0.35}L${x + f * 1.1} ${y - f * 0.35}`, stroke: q.c!.c, so: q.c!.o, sw: 2.2 } : { t: 'path', d: plainPath(q.kind === 'dot' ? ellipse(x + f * 0.5, y - f * 0.35, f * 0.34) : box(x, y - f * 0.75, f * 0.8, f * 0.8, 2)), fill: q.c!.c, fo: q.c!.o }, { t: 'text', x: x + f * 1.5, y, s: q.name, size: f, at: 'start', color: text2 }); x += l }
      y += f * 0.6
    }
    const down = (s: Shape): Shape => (s.t === 'path' ? { ...s, d: plainPath(s.d, [1, 0, 0, 1, 0, y]) } : s.t === 'end' ? s : { ...s, y: s.y + y })
    return { w, h: h + y, bg: resolve('var(--surface)'), items: [...head, ...(y ? items.map(down) : items)] }
  })
}
const shade = (css: string) => { const e = document.createElement('i'); e.style.color = css; document.body.append(e); const v = ink(getComputedStyle(e).color); e.remove(); return v }

// ------------------------------------------------------------- whole pages
const formula = (e: Element) => e.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.replace(/^\\def\\arraystretch\{[^}]*\}/, '') ?? ''
const escape = (t: string) => t.replace(/[\\$*`[]/g, '\\$&')
const SKIP = 'aside, .keys, .net-key, .empty, details.more, button, form, label, legend, summary, .lab, .lab-group, .seg, .controls, .geo-tools, [role=toolbar], [role=tablist], input, select, textarea, nav, script, style, .tip, .sr, .cas-try, .panel-head, .stage-tools, .small-tools, [role=log] .entry-more, [data-skip], math-field'
/** The text of an element with its formulas between dollar signs. Null when it holds nothing. */
function sentence(e: Node): { mark: string; tex: boolean } {
  if (e.nodeType === 3) return { mark: escape((e.textContent ?? '').replace(/\s+/g, ' ')), tex: false }
  if (!(e instanceof Element) || e.matches(SKIP) || e.tagName === 'svg') return { mark: '', tex: false }
  if (e.classList.contains('katex')) return { mark: `$${formula(e)}$`, tex: true }
  const all = [...e.childNodes].map(sentence)
  return { mark: all.map(q => q.mark).join(/grid|flex/.test(getComputedStyle(e).display) ? ' ' : ''), tex: all.some(q => q.tex) }
}
const say = (e: Node): Part[] => { const q = sentence(e), t = q.mark.replace(/\s+/g, ' ').trim(); return t ? [q.tex ? { t: 'mark', src: t } : { t: 'text', text: t.replace(/\\([\\$*`[])/g, '$1') }] : [] }
const cellOf = (e: Element) => { const k = e.querySelectorAll('.katex'), t = (e.textContent ?? '').trim(); return k.length === 1 && [...e.childNodes].every(c => c.nodeType !== 3 || !c.textContent?.trim()) && !e.querySelector('button') ? `$${formula(k[0])}` : k.length ? sentence(e).mark.replace(/\s+/g, ' ').trim() : t.replace(/\s+/g, ' ') }
/** A canvas as a picture, without the empty room around a drawing in space. */
export function still(c: HTMLCanvasElement, w: number, h: number): Picture {
  const q = document.createElement('canvas'), g = q.getContext('2d', { willReadFrequently: true })!; q.width = c.width; q.height = c.height; g.drawImage(c, 0, 0)
  const v = g.getImageData(0, 0, q.width, q.height).data, W = q.width, k = W / w; let x0 = W, y0 = q.height, x1 = -1, y1 = -1
  for (let i = 0, n = 0; i < v.length; i += 4, n++) if (Math.abs(v[i] - v[0]) + Math.abs(v[i + 1] - v[1]) + Math.abs(v[i + 2] - v[2]) + Math.abs(v[i + 3] - v[3]) > 12) { const x = n % W, y = (n / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  if (x1 < 0) return { w, h, items: [{ t: 'image', x: 0, y: 0, w, h, href: c.toDataURL('image/png') }] }
  const pad = Math.round(16 * k); x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W, x1 + 1 + pad); y1 = Math.min(q.height, y1 + 1 + pad)
  const cut = document.createElement('canvas'); cut.width = x1 - x0; cut.height = y1 - y0; cut.getContext('2d')!.drawImage(q, -x0, -y0)
  return { w: cut.width / k, h: cut.height / k, items: [{ t: 'image', x: 0, y: 0, w: cut.width / k, h: cut.height / k, href: cut.toDataURL('image/png') }] }
}
export function partsOfPage(root: Element, light = true): Part[] {
  const out: Part[] = [], seen = new Set<Element>()
  const go = (e: Element) => {
    if (seen.has(e) || e.matches(SKIP) || (e.getAttribute('aria-hidden') === 'true' && !e.closest('.katex')) || getComputedStyle(e).display === 'none') return
    seen.add(e)
    const tag = e.tagName.toLowerCase()
    if (e.classList.contains('katex')) { out.push({ t: 'tex', tex: formula(e) }); return }
    if (/^h[1-6]$/.test(tag)) { const t = (e.textContent ?? '').trim(); if (t) out.push({ t: 'head', text: t }); return }
    if (tag === 'table') { const rows = [...e.querySelectorAll('tr')], top = rows.filter(r => r.closest('thead')), rest = rows.filter(r => !r.closest('thead')), line = (r: Element) => [...r.children].map(cellOf); if (rows.length) out.push({ t: 'table', head: top.length ? line(top[top.length - 1]) : [], rows: rest.map(line) }); return }
    if (tag === 'dl') { const rows = [...e.querySelectorAll('dt')].map((d): [string, string] => [(d.textContent ?? '').trim(), d.nextElementSibling ? cellOf(d.nextElementSibling) : '']); if (rows.length) out.push({ t: 'facts', rows }); return }
    if (tag === 'svg') { const s = e as SVGSVGElement, r = s.getBoundingClientRect(); if (r.width >= 90 && r.height >= 40) out.push({ t: 'picture', title: titleOf(s), picture: pictureOf(s, { light }) }); return }
    if (tag === 'canvas') { const c = e as HTMLCanvasElement, r = c.getBoundingClientRect(); c.dispatchEvent(new Event('still')); if (r.width >= 90 && !c.parentElement?.querySelector(':scope > svg')) try { out.push({ t: 'picture', title: titleOf(c.closest('[aria-label]') ?? c), picture: still(c, r.width, r.height) }) } catch { /* a picture that the browser does not give out */ } return }
    if (tag === 'figcaption') return
    const blocks = [...e.children].some(c => /^(div|p|section|article|figure|table|dl|ul|ol|h[1-6]|svg|canvas|details|fieldset|header)$/i.test(c.tagName) || c.querySelector('div,p,table,svg,canvas,dl,ul,ol,figure,.katex-display'))
    if (!blocks) { if (e.querySelector(':scope > .katex-display, :scope > .katex') && ![...e.childNodes].some(c => c.nodeType === 3 && c.textContent?.trim())) for (const k of e.querySelectorAll('.katex')) out.push({ t: 'tex', tex: formula(k) }); else out.push(...say(e)); return }
    for (const c of e.childNodes) if (c instanceof Element) go(c); else if (c.nodeType === 3 && c.textContent?.trim()) out.push({ t: 'text', text: c.textContent.trim() })
  }
  go(root)
  // What to do with the mouse is no part of an answer
  return out.filter((p, i) => !(p.t === 'text' && /^(Drag|Click|Tap|Scroll|Choose a tool)\b/.test(p.text)) && !(p.t === 'text' && out[i - 1]?.t === 'text' && (out[i - 1] as { text: string }).text === p.text))
}
export const titleOf = (s: Element) => { const f = s.closest('figure'), b = f?.querySelector('figcaption b'); return (b?.textContent ?? f?.getAttribute('aria-label') ?? s.getAttribute('aria-label') ?? 'Picture').trim().split(/\. (?=Drag|Points|[A-Z])/)[0].slice(0, 160) }
/** What is filled in on the page, as names with values. */
export function inputsOf(root: Element): [string, string][] {
  const out: [string, string][] = []
  for (const l of root.querySelectorAll('label.lab, label.check')) {
    const i = l.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input,select,textarea')
    if (!i || i.type === 'file' || i.type === 'range') continue
    const name = [...l.childNodes].filter(c => c.nodeType === 3 || (c instanceof Element && !c.querySelector('input,select,textarea') && !c.matches('input,select,textarea,.small'))).map(c => c.textContent).join('').trim(), v = i instanceof HTMLSelectElement ? i.selectedOptions[0]?.textContent ?? '' : i.type === 'checkbox' ? ((i as HTMLInputElement).checked ? 'yes' : 'no') : i.value || (i as HTMLInputElement).placeholder
    if (name && v && v.length < 400 && !out.some(q => q[0] === name)) out.push([name.replace(/\s+/g, ' '), v])
  }
  return out.slice(0, 24)
}
