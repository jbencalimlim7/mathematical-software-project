/** One up or down from the number typed in a box. Exact for whole numbers, decimals and fractions.
 *  An empty box counts as 0. Gives null for anything else, such as a letter, a root or a complex number. */
export function stepText(text: string, by: 1 | -1, min = -Infinity, max = Infinity): string | null {
  const t = text.trim().replace(/−/g, '-'); if (t.length > 60) return null
  let out: string, at: number, m: RegExpExecArray | null
  if (!t) { out = String(by); at = by }
  else if ((m = /^([+-]?)(\d+(?:\.\d*)?|\.\d+)$/.exec(t))) {
    const [whole, part = ''] = m[2].split('.'), n = BigInt(whole + part) * (m[1] === '-' ? -1n : 1n) + BigInt(by) * 10n ** BigInt(part.length)
    const d = String(n < 0n ? -n : n).padStart(part.length + 1, '0'), cut = d.length - part.length
    out = `${n < 0n ? '-' : ''}${d.slice(0, cut)}${part && `.${d.slice(cut)}`}`; at = Number(out)
  } else if ((m = /^([+-]?\d+)\s*\/\s*(\d+)$/.exec(t)) && !/^0+$/.test(m[2])) {
    const n = BigInt(m[1]) + BigInt(by) * BigInt(m[2]); out = n ? `${n}/${m[2]}` : '0'; at = Number(n) / Number(m[2])
  } else return null
  return at < min ? String(min) : at > max ? String(max) : out
}
