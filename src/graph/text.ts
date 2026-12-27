import Decimal from 'decimal.js'
import { Q } from '../engine/rational'
import { readInput, type Scope } from '../engine/evaluate'
import { dec, type Expr, mapChildren } from '../engine/ast'
import { looksLikeLatex } from '../engine/latexInput'
import { toLatex } from '../engine/print'

const FIELD = /^\s*(?:vector\s*)?field\s*(?=\()/i
/** Points and curves are written with round brackets, and a set of points with braces. */
const tex = (e: Expr): string => (e.k !== 'list' ? toLatex(e) : e.a.some(x => x.k === 'list') ? `\\left\\{${e.a.map(tex).join(',\\;')}\\right\\}` : `\\left(${e.a.map(toLatex).join(',\\;')}\\right)`)
/** LaTeX for the textbook editor, from text that natural language or an example produced. */
export function itemLatex(src: string, s: Scope): string {
  if (!src || looksLikeLatex(src)) return src
  // A dragged point keeps its decimals instead of turning into fractions.
  const p = /^\((-?[\d.]+), *(-?[\d.]+)\)$/.exec(src)
  if (p) return `\\left(${p[1]},\\;${p[2]}\\right)`
  // A decimal stays the decimal that was typed. The engine itself keeps it as an exact fraction.
  const typed = new Map((src.match(/(?<![\w.])\d+\.\d+(?![\w.])/g) ?? []).map(t => [Q.parse(t).toString(), t] as const))
  const keep = (e: Expr): Expr => { const t = e.k === 'num' && !e.v.isInt() ? typed.get(e.v.toString()) : undefined; return t ? dec(new Decimal(t)) : mapChildren(e, keep) }
  const read = (t: string) => { const e = readInput(t, s); return tex(typed.size ? keep(e) : e) }
  try { return FIELD.test(src) ? `\\operatorname{field}${read(src.replace(FIELD, ''))}` : read(src) } catch { return src }
}
