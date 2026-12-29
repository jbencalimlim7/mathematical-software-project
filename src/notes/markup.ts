/** The text of a notebook: headings, lists, bold, italic, code, links and formulas between dollar signs. */
export type Inline = { t: 'text' | 'bold' | 'italic' | 'code' | 'tex'; s: string } | { t: 'link'; s: string; to: string }
export type Para = { k: 'head'; level: 1 | 2 | 3; body: Inline[] } | { k: 'p'; body: Inline[] } | { k: 'list'; ordered: boolean; items: Inline[][] } | { k: 'tex'; s: string } | { k: 'code'; s: string } | { k: 'quote'; body: Inline[] }

const INLINE = /\\([$*`\\_[\]])|\$((?:\\.|[^$\\\n])+)\$|\*\*((?:\\.|[^*\\]|\*(?!\*))+)\*\*|\*((?:\\.|[^*\\\s])(?:(?:\\.|[^*\\])*(?:\\.|[^*\\\s]))?)\*|`([^`\n]+)`|\[([^\]\n]+)\]\((https?:\/\/[^\s()]+(?:\([^\s()]*\))?[^\s()]*|mailto:[^\s()]+)\)/g
export function inline(s: string): Inline[] {
  const out: Inline[] = [], text = (t: string) => { if (!t) return; const l = out[out.length - 1]; if (l?.t === 'text') l.s += t; else out.push({ t: 'text', s: t }) }
  let at = 0
  for (const m of s.matchAll(INLINE)) {
    const [all, esc, tex, bold, italic, code, name, to] = m
    // An amount such as $5 and $6 is not a formula
    if (tex !== undefined && (/^\s|\s$/.test(tex) || /^\d/.test(s.slice(m.index + all.length)))) { text(s.slice(at, m.index + all.length)); at = m.index + all.length; continue }
    text(s.slice(at, m.index)); at = m.index + all.length
    if (esc !== undefined) text(esc)
    else if (tex !== undefined) out.push({ t: 'tex', s: tex })
    else if (bold !== undefined) out.push({ t: 'bold', s: bold })
    else if (italic !== undefined) out.push({ t: 'italic', s: italic })
    else if (code !== undefined) out.push({ t: 'code', s: code })
    else out.push({ t: 'link', s: name, to })
  }
  text(s.slice(at))
  return out
}
export function markup(src: string): Para[] {
  const out: Para[] = [], lines = src.replace(/\r\n?/g, '\n').split('\n')
  let p: string[] = []
  const flush = () => { if (p.length) out.push({ k: 'p', body: inline(p.join('\n')) }); p = [] }
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], h = /^(#{1,3})\s+(.*)$/.exec(l), item = /^\s*(?:([-*•])|(\d+)[.)])\s+(.*)$/.exec(l), one = /^\s*\$\$(.*)\$\$\s*$/.exec(l), quote = /^>\s?(.*)$/.exec(l)
    if (/^```/.test(l)) { flush(); const c: string[] = []; for (i++; i < lines.length && !/^```/.test(lines[i]); i++) c.push(lines[i]); out.push({ k: 'code', s: c.join('\n') }) }
    else if (one && one[1].trim()) { flush(); out.push({ k: 'tex', s: one[1].trim() }) }
    else if (/^\s*\$\$/.test(l)) { flush(); const c = [l.replace(/^\s*\$\$/, '')]; for (i++; i < lines.length && !/\$\$\s*$/.test(lines[i]); i++) c.push(lines[i]); c.push((lines[i] ?? '').replace(/\$\$\s*$/, '')); if (c.join('').trim()) out.push({ k: 'tex', s: c.join('\n').trim() }) }
    else if (h) { flush(); out.push({ k: 'head', level: h[1].length as 1 | 2 | 3, body: inline(h[2]) }) }
    else if (item) { flush(); const ordered = !!item[2], last = out[out.length - 1], fresh = !lines[i - 1]?.trim() || last?.k !== 'list' || last.ordered !== ordered; if (fresh && !(last?.k === 'list' && last.ordered === ordered)) out.push({ k: 'list', ordered, items: [inline(item[3])] }); else (out[out.length - 1] as Extract<Para, { k: 'list' }>).items.push(inline(item[3])) }
    else if (quote) { flush(); const last = out[out.length - 1]; if (last?.k === 'quote' && /^>/.test(lines[i - 1] ?? '')) last.body.push({ t: 'text', s: '\n' }, ...inline(quote[1])); else out.push({ k: 'quote', body: inline(quote[1]) }) }
    else if (!l.trim()) flush()
    else p.push(l)
  }
  flush()
  return out
}
