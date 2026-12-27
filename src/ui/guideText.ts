export type Block = { k: 'h2'; text: string } | { k: 'h3'; text: string } | { k: 'p'; text: string } | { k: 'ul'; items: string[] } | { k: 'table'; rows: string[][] }
/** Reads the small part of Markdown that docs/GUIDE.md uses: headings, paragraphs, lists and tables. The title line is left out. */
export function parseGuide(md: string): Block[] {
  return md.replace(/\r/g, '').split(/\n{2,}/).map(s => s.trim()).filter(s => s && !s.startsWith('# ')).map((s): Block => {
    const l = s.split('\n')
    if (s.startsWith('### ')) return { k: 'h3', text: s.slice(4) }
    if (s.startsWith('## ')) return { k: 'h2', text: s.slice(3) }
    if (s.startsWith('- ')) return { k: 'ul', items: l.map(x => x.slice(2)) }
    if (s[0] === '|') return { k: 'table', rows: l.filter((_, i) => i !== 1).map(r => r.slice(1, -1).split('|').map(c => c.trim())) }
    return { k: 'p', text: l.join(' ') }
  })
}
