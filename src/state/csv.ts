/** Reads pasted cells or a CSV file: tabs, commas or semicolons, with optional quotes. Missing cells become `blank`. */
export function parseCells(text: string, blank = '0'): string[][] {
  const t = text.replace(/\r\n?/g, '\n').replace(/^\ufeff/, '').replace(/\n+$/, ''), first = t.split('\n')[0], sep = first.includes('\t') ? '\t' : first.includes(';') ? ';' : first.includes(',') ? ',' : /\S\s+\S/.test(first) ? ' ' : ','
  const rows: string[][] = [[]]
  let cur = '', quoted = false
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (quoted) { if (c === '"' && t[i + 1] === '"') { cur += '"'; i++ } else if (c === '"') quoted = false; else cur += c }
    else if (c === '"' && !cur.trim()) quoted = true
    else if (c === sep) { if (sep !== ' ' || cur) rows[rows.length - 1].push(cur.trim()); cur = '' }
    else if (c === '\n') { rows[rows.length - 1].push(cur.trim()); cur = ''; rows.push([]) }
    else cur += c
  }
  rows[rows.length - 1].push(cur.trim())
  const w = Math.max(...rows.map(r => r.length))
  return rows.map(r => Array.from({ length: w }, (_, i) => r[i] || blank))
}
export const toCsv = (m: string[][]) => m.map(r => r.map(c => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n')
