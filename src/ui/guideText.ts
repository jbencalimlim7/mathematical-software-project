import { plainText } from '../state/pages'

export type Block = { k: 'h2'; text: string } | { k: 'h3'; text: string } | { k: 'p'; text: string } | { k: 'ul' | 'ol'; items: string[] } | { k: 'table'; rows: string[][] }
/** Reads the small part of Markdown that docs/GUIDE.md uses: headings, paragraphs, lists, numbered steps and tables. The title line is left out. */
export function parseGuide(md: string): Block[] {
  return md.replace(/\r/g, '').split(/\n{2,}/).map(s => s.trim()).filter(s => s && !s.startsWith('# ')).map((s): Block => {
    const l = s.split('\n')
    if (s.startsWith('### ')) return { k: 'h3', text: s.slice(4) }
    if (s.startsWith('## ')) return { k: 'h2', text: s.slice(3) }
    if (s.startsWith('- ')) return { k: 'ul', items: l.map(x => x.slice(2)) }
    if (/^\d+\. /.test(s)) return { k: 'ol', items: l.map(x => x.replace(/^\d+\. /, '')) }
    if (s[0] === '|') return { k: 'table', rows: l.filter((_, i) => i !== 1).map(r => r.slice(1, -1).split('|').map(c => c.trim())) }
    return { k: 'p', text: l.join(' ') }
  })
}
/** The anchor of a heading, the same as on GitHub, so that links work in both places. */
export const slug = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replace(/ /g, '-')
const words = (b: Block) => plainText(b.k === 'table' ? b.rows.flat().join(' ') : 'items' in b ? b.items.join(' ') : b.text)
/** The parts of the guide, each from one heading to the next, that hold every word of the search. */
export function searchGuide(blocks: Block[], q: string): Block[] {
  const w = plainText(q).split(/\s+/).filter(Boolean), parts: Block[][] = []
  let top = ''
  for (const b of blocks) { if (b.k === 'h2') top = b.text; if (b.k === 'h2' || b.k === 'h3') parts.push([b.k === 'h3' ? { k: 'h3', text: `${top}: ${b.text}` } : b]); else parts[parts.length - 1]?.push(b) }
  return parts.filter(p => p.length > 1).map(p => ({ p, t: p.map(words).join(' '), head: words(p[0]) })).filter(x => w.every(k => x.t.includes(k))).sort((a, b) => +w.every(k => b.head.includes(k)) - +w.every(k => a.head.includes(k))).flatMap(x => x.p)
}
