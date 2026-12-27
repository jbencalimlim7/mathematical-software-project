import { readInput, type Scope } from '../engine/evaluate'
import type { Expr } from '../engine/ast'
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
  try { return FIELD.test(src) ? `\\operatorname{field}${tex(readInput(src.replace(FIELD, ''), s))}` : tex(readInput(src, s)) } catch { return src }
}
