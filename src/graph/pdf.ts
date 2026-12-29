import type { Picture } from './picture'

/** Widths of Helvetica from the space to the tilde, in thousandths of the size. */
const WIDTHS = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584]
/** Signs of the Symbol font: the code there, and the width. */
const SYMBOL: Record<string, [number, number]> = {
  α: [0x61, 631], β: [0x62, 549], γ: [0x67, 411], δ: [0x64, 494], ε: [0x65, 439], ζ: [0x7a, 494], η: [0x68, 603], θ: [0x71, 521], ι: [0x69, 329], κ: [0x6b, 549], λ: [0x6c, 549], μ: [0x6d, 576], ν: [0x6e, 521], ξ: [0x78, 493], π: [0x70, 549], ρ: [0x72, 549], σ: [0x73, 603], τ: [0x74, 439], υ: [0x75, 576], φ: [0x66, 521], ϕ: [0x6a, 603], χ: [0x63, 549], ψ: [0x79, 686], ω: [0x77, 686],
  Γ: [0x47, 603], Δ: [0x44, 612], Θ: [0x51, 741], Λ: [0x4c, 686], Ξ: [0x58, 645], Π: [0x50, 768], Σ: [0x53, 592], Φ: [0x46, 763], Ψ: [0x59, 795], Ω: [0x57, 768],
  '−': [0x2d, 549], '≤': [0xa3, 549], '≥': [0xb3, 549], '≠': [0xb9, 549], '≈': [0xbb, 549], '≡': [0xba, 549], '∞': [0xa5, 713], '√': [0xd6, 549], '∂': [0xb6, 494], '∇': [0xd1, 713], '→': [0xae, 987], '←': [0xac, 987], '↔': [0xab, 1042], '↑': [0xad, 603], '↓': [0xaf, 603], '∈': [0xce, 713], '∉': [0xcf, 713], '∑': [0xe5, 713], '∏': [0xd5, 823], '∫': [0xf2, 274], '∧': [0xd9, 603], '∨': [0xda, 603], '∅': [0xc6, 823], '∪': [0xc8, 768], '∩': [0xc7, 768], '⊂': [0xcc, 713], '⊆': [0xcd, 713], '⊕': [0xc5, 768], '⊗': [0xc4, 768], '∠': [0xd0, 768], '∀': [0x22, 713], '∃': [0x24, 549], '¬': [0xd8, 713], '′': [0xa2, 247], '″': [0xb2, 411], '⋅': [0xd7, 250], '∝': [0xb5, 713], '⟨': [0xe1, 329], '⟩': [0xf1, 329],
}
const LATIN: Record<string, number> = { '€': 0x80, '…': 0x85, '‰': 0x89, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99 }
const RAISED = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁽⁾ⁿ', RAISED_AS = '0123456789+−()n', LOWERED = '₀₁₂₃₄₅₆₇₈₉₊₋₍₎', LOWERED_AS = '0123456789+−()'
interface Run { font: 1 | 3; codes: number[]; w: number; size: number; up: number }
/** Splits a text into pieces of one font. PDF readers have Helvetica and Symbol built in, so no font has to be sent along. */
export function runsOf(text: string): Run[] {
  const out: Run[] = []
  for (const c of text.normalize('NFC')) {
    const hi = RAISED.indexOf(c), lo = LOWERED.indexOf(c), size = hi < 0 && lo < 0 ? 1 : 0.62, up = hi >= 0 ? 0.36 : lo >= 0 ? -0.14 : 0, t = hi >= 0 ? RAISED_AS[hi] : lo >= 0 ? LOWERED_AS[lo] : c
    const sym = SYMBOL[t], n = t.codePointAt(0)!, code = sym ? sym[0] : n < 127 && n > 31 ? n : LATIN[t] ?? (n >= 0xa0 && n < 0x100 ? n : 0x3f), w = (sym ? sym[1] : code < 127 ? WIDTHS[code - 32] : { 0x97: 1000, 0xb7: 278, 0xb0: 400, 0xd7: 584, 0xf7: 584, 0xb1: 584, 0xa0: 278, 0x91: 222, 0x92: 222, 0x93: 333, 0x94: 333, 0x95: 350, 0x85: 1000 }[code] ?? 556) * size
    const last = out[out.length - 1], font = sym ? 3 : 1
    if (last && last.font === font && last.size === size && last.up === up) { last.codes.push(code); last.w += w } else out.push({ font, codes: [code], w, size, up })
  }
  return out
}
const n3 = (v: number) => { const r = Math.round(v * 1000) / 1000; return String(Object.is(r, -0) ? 0 : r) }
const rgb = (c: string) => [1, 3, 5].map(i => n3(parseInt(c.slice(i, i + 2), 16) / 255)).join(' ')
/** The pixels of an image, already packed by the browser. */
export interface Pixels { w: number; h: number; rgb: Uint8Array; alpha?: Uint8Array }
export interface PdfPage { picture: Picture; /** Width on paper in points, 72 to an inch. */ width: number }

/** Vector PDF with one page for each picture. */
export function toPdf(pages: PdfPage[], images: Map<string, Pixels> = new Map()): Uint8Array {
  const chunks: (string | Uint8Array)[] = [], at: number[] = [], names = new Map<string, string>()
  let size = 0
  const raw = (c: string | Uint8Array) => { chunks.push(c); size += c.length }
  const object = (i: number, head: string, body?: string | Uint8Array) => { at[i] = size; raw(`${i} 0 obj\n${head}`); if (body !== undefined) { raw('\nstream\n'); raw(body); raw('\nendstream') } raw('\nendobj\n') }
  raw('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
  const FONTS = 3, first = 3 + FONTS, used = [...images.keys()], imageAt = first, pageAt = imageAt + used.reduce((s, k) => s + (images.get(k)!.alpha ? 2 : 1), 0)
  let next = imageAt
  for (const k of used) {
    const m = images.get(k)!, id = next++, mask = m.alpha ? next++ : 0
    names.set(k, `/I${id}`)
    object(id, `<</Type/XObject/Subtype/Image/Width ${m.w}/Height ${m.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/FlateDecode/Length ${m.rgb.length}${mask ? `/SMask ${mask} 0 R` : ''}>>`, m.rgb)
    if (mask) object(mask, `<</Type/XObject/Subtype/Image/Width ${m.w}/Height ${m.h}/ColorSpace/DeviceGray/BitsPerComponent 8/Filter/FlateDecode/Length ${m.alpha!.length}>>`, m.alpha!)
  }
  const xobjects = used.map(k => `${names.get(k)} ${names.get(k)!.slice(2)} 0 R`).join('')
  pages.forEach(({ picture: p, width }, i) => {
    const k = width / p.w, W = n3(width), H = n3(p.h * k), alphas: string[] = [], o: string[] = [`${n3(k)} 0 0 ${n3(-k)} 0 ${H} cm 1 j 1 J`]
    const gs = (fill = 1, stroke = 1) => { const q = `${fill.toFixed(2)} ${stroke.toFixed(2)}`; let j = alphas.indexOf(q); if (j < 0) j = alphas.push(q) - 1; return `/A${j} gs` }
    if (p.bg) o.push(`${rgb(p.bg)} rg 0 0 ${n3(p.w)} ${n3(p.h)} re f`)
    for (const s of p.items) {
      if (s.t === 'path') {
        const d = s.d.replace(/([MLCZ])([^MLCZ]*)/g, (_, c: string, v: string) => (c === 'Z' ? 'h ' : `${v.trim()} ${{ M: 'm', L: 'l', C: 'c' }[c]} `))
        if (!s.fill && !s.stroke) continue
        o.push(gs(s.fo, s.so), s.fill ? `${rgb(s.fill)} rg` : '', s.stroke ? `${rgb(s.stroke)} RG ${n3(s.sw ?? 1)} w [${(s.dash ?? []).map(n3).join(' ')}] 0 d ${s.flat ? '0 J 0 j' : '1 J 1 j'}` : '', d + (s.fill && s.stroke ? (s.even ? 'B*' : 'B') : s.fill ? (s.even ? 'f*' : 'f') : 'S'))
      } else if (s.t === 'text') {
        const runs = runsOf(s.s), wide = (runs.reduce((q, r) => q + r.w, 0) / 1000) * s.size * (s.bold ? 1.05 : 1), a = ((s.turn ?? 0) * Math.PI) / 180, c = Math.cos(a), t = Math.sin(a)
        const from = s.at === 'middle' ? -wide / 2 : s.at === 'end' ? -wide : 0, draw = (mode: string) => {
          let x = from
          for (const r of runs) {
            const y = -r.up * s.size
            o.push(`BT ${mode} ${r.font === 3 ? '/F3' : s.bold ? '/F2' : '/F1'} ${n3(s.size * r.size)} Tf ${n3(c)} ${n3(t)} ${n3(t)} ${n3(-c)} ${n3(s.x + c * x - t * y)} ${n3(s.y + t * x + c * y)} Tm <${r.codes.map(q => q.toString(16).padStart(2, '0')).join('')}> Tj ET`)
            x += (r.w / 1000) * s.size * (s.bold && r.font === 1 ? 1.05 : 1)
          }
        }
        if (s.halo) { o.push(`${gs()} ${rgb(s.halo)} RG ${n3(s.hw ?? 3)} w [] 0 d 1 J 1 j`); draw('1 Tr') }
        o.push(`${gs(s.o)} ${rgb(s.color)} rg`); draw('0 Tr')
      } else if (s.t === 'image') { const n = names.get(s.href); if (n) o.push(`q ${gs(s.o)} ${n3(s.w)} 0 0 ${n3(-s.h)} ${n3(s.x)} ${n3(s.y + s.h)} cm ${n} Do Q`) }
      else if (s.t === 'clip') o.push(`q ${n3(s.x)} ${n3(s.y)} ${n3(s.w)} ${n3(s.h)} re W n`)
      else o.push('Q')
    }
    const body = o.filter(Boolean).join('\n'), id = pageAt + 2 * i
    object(id, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Contents ${id + 1} 0 R/Resources<</Font<</F1 3 0 R/F2 4 0 R/F3 5 0 R>>${xobjects ? `/XObject<<${xobjects}>>` : ''}/ExtGState<<${alphas.map((q, j) => `/A${j}<</ca ${q.split(' ')[0]}/CA ${q.split(' ')[1]}>>`).join('')}>>>>>>`)
    object(id + 1, `<</Length ${body.length}>>`, body)
  })
  object(1, '<</Type/Catalog/Pages 2 0 R>>')
  object(2, `<</Type/Pages/Kids[${pages.map((_, i) => `${pageAt + 2 * i} 0 R`).join(' ')}]/Count ${pages.length}>>`)
  object(3, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>'); object(4, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>'); object(5, '<</Type/Font/Subtype/Type1/BaseFont/Symbol>>')
  const n = pageAt + 2 * pages.length, x = size
  raw(`xref\n0 ${n}\n0000000000 65535 f \n${Array.from({ length: n - 1 }, (_, i) => `${String(at[i + 1]).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${n}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`)
  const out = new Uint8Array(size); let p = 0
  for (const c of chunks) { if (typeof c === 'string') for (let i = 0; i < c.length; i++) out[p++] = c.charCodeAt(i) & 255; else { out.set(c, p); p += c.length } }
  return out
}
