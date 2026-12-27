import { MathError } from '../engine/errors'
import { evaluate, type Scope } from '../engine/evaluate'

export interface CellValue { text: string; error?: string; number?: number }
const REF = /\b([A-H])([1-9]\d?)\b/g
export const expandRanges = (f: string) => f.replace(/\b([A-H])([1-9]\d?):([A-H])([1-9]\d?)\b/g, (_, a: string, r: string, b: string, s: string) => {
  const out: string[] = []
  for (let c = Math.min(a.charCodeAt(0), b.charCodeAt(0)); c <= Math.max(a.charCodeAt(0), b.charCodeAt(0)); c++) for (let i = Math.min(+r, +s); i <= Math.max(+r, +s); i++) out.push(String.fromCharCode(c) + i)
  return `{${out.join(', ')}}`
}).replace(/\b(sum|avg|average|count|product)\s*(?=\()/gi, (_, n: string) => ({ sum: 'total', avg: 'mean', average: 'mean' })[n.toLowerCase()] ?? n)
/** Evaluates a small spreadsheet. Formulas start with = and may refer to other cells and to calculator variables. */
export function sheet(cells: Record<string, string>, scope: Scope): Record<string, CellValue> {
  const out: Record<string, CellValue> = {}, store: Record<string, string> = {}, open = new Set<string>()
  const go = (id: string) => {
    if (out[id]) return
    if (open.has(id)) throw new MathError('Circular reference')
    open.add(id)
    const raw = (cells[id] ?? '').trim()
    try {
      if (!raw) { store[id] = '0'; return }
      const f = expandRanges(raw.replace(/^=/, '').replace(/\$/g, ''))
      if (raw[0] !== '=' && !/^[-+]?[\d.]+(?:e[-+]?\d+)?$/i.test(raw)) { out[id] = { text: raw }; return }
      const vars: Record<string, string> = {}
      for (const [ref] of f.matchAll(REF)) { go(ref); if (out[ref]?.error) throw new MathError(`${ref}: ${out[ref].error}`); if (store[ref] === undefined) throw new MathError(`${ref} is text`); vars[ref] = store[ref] }
      const r = evaluate(f, { ...scope, vars: { ...scope.vars, ...vars } }), shown = r.approx ?? r.main
      store[id] = r.store
      out[id] = { text: shown.text, number: Number(shown.text) }
    } catch (e) { out[id] = { text: '', error: e instanceof Error ? e.message : String(e) } } finally { open.delete(id) }
  }
  for (const id of Object.keys(cells)) go(id)
  return out
}
