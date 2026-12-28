import { MathError } from '../errors'
import { realValue } from '../evalnum'
import { type Category, type FnDef, FUNCTIONS } from '../functions'
import { rules } from '../simplify'
import { type Expr, intOf } from '../ast'

export type Rule = (...a: Expr[]) => Expr | undefined
/** Adds a function to the calculator. Its name counts only in front of a bracket. */
export function define(cat: Category, name: string, n: number | [number, number], doc: string, eg: string, rule?: Rule, more: Partial<FnDef> = {}) {
  FUNCTIONS[name] = { n: typeof n === 'number' ? [n, n] : n, cat, doc, eg, soft: true, ...more }
  if (rule) rules[name] = rule
}
export const fail = (text: string): never => { throw new MathError(text) }
/** The items of a list, or of a matrix with one row or one column. */
export function items(e: Expr, what: string): Expr[] {
  if (e.k === 'list') return [...e.a]
  if (e.k === 'mat' && (e.rows.length === 1 || e.rows[0].length === 1)) return e.rows.flat()
  return fail(`${what} needs a list, such as {1, 2, 3}`)
}
export function whole(e: Expr, what: string, least = 0, most = Number.MAX_SAFE_INTEGER): number {
  const n = intOf(e)
  return n === null || n < least || n > most ? fail(`${what} must be a whole number ${most === Number.MAX_SAFE_INTEGER ? `of ${least} or more` : `from ${least} to ${most}`}`) : n
}
export const letter = (e: Expr, what: string): string => (e.k === 'sym' ? e.name : fail(`${what} needs a letter there, such as x`))
export const value = (e: Expr, what: string): number => { const v = realValue(e, 18); return v ? v.toNumber() : fail(`${what} needs numbers`) }
