import { MathError, trace } from './errors'
import { realValue } from './evalnum'
import { readInput, resolve, formatNumber, type Scope } from './evaluate'
import { simplify, sub_ } from './simplify'
import { solveEquation, solveInequality } from './solve'
import { toLatex } from './print'
import { type Expr, freeSyms, isFn, isSym, type Of } from './ast'

/** One end of a piece. An open end is not part of the piece. */
export interface End { v: number; tex: string; approx: string; open: boolean }
/** From `a` to `b`; null means that the piece goes on without end. A point has the same end twice. */
export interface Piece { a: End | null; b: End | null }
export interface LineSet { pieces: Piece[]; tex: string; variable: string; numerical: boolean }

const near = (p: number, q: number) => Math.abs(p - q) <= 1e-12 * Math.max(1, Math.abs(p), Math.abs(q))
const lo = (p: Piece) => p.a?.v ?? -Infinity, hi = (p: Piece) => p.b?.v ?? Infinity
export function intersect(p: Piece[], q: Piece[]): Piece[] {
  const out: Piece[] = []
  for (const x of p) for (const y of q) {
    const a = !x.a ? y.a : !y.a ? x.a : near(x.a.v, y.a.v) ? (x.a.open ? x.a : y.a) : x.a.v > y.a.v ? x.a : y.a
    const b = !x.b ? y.b : !y.b ? x.b : near(x.b.v, y.b.v) ? (x.b.open ? x.b : y.b) : x.b.v < y.b.v ? x.b : y.b
    if (a && b && (near(a.v, b.v) ? a.open || b.open : a.v > b.v)) continue
    out.push({ a, b })
  }
  return join(out)
}
/** Sorts the pieces and joins those that touch. */
export function join(p: Piece[]): Piece[] {
  const s = [...p].sort((x, y) => lo(x) - lo(y) || +!!x.a?.open - +!!y.a?.open), out: Piece[] = []
  for (const x of s) {
    const last = out[out.length - 1]
    if (last && (!last.b || !x.a || (near(last.b.v, x.a.v) ? !last.b.open || !x.a.open : last.b.v > x.a.v))) {
      if (last.b && (!x.b || (near(last.b.v, x.b.v) ? last.b.open && !x.b.open : hi(x) > hi(last)))) last.b = x.b
    } else out.push({ ...x })
  }
  return out
}
export const intervals = (p: Piece[]): string => (p.length ? p.map(({ a, b }) => (!a && !b ? '\\mathbb{R}' : a && b && near(a.v, b.v) ? `\\{${a.tex}\\}` : `${a && !a.open ? '[' : '('}${a?.tex ?? '-\\infty'},\\;${b?.tex ?? '\\infty'}${b && !b.open ? ']' : ')'}`)).join('\\cup ') : '\\varnothing')

function end(e: Expr, s: Scope, open: boolean): End {
  const v = realValue(e, 20)
  if (!v) throw new MathError('The ends must be real numbers')
  return { v: v.toNumber(), tex: toLatex(e), approx: formatNumber(e, { ...s.settings, digits: 8, notation: 'norm' }).text, open }
}
/** A solved relation, such as x > 2 or −2 ≤ x < 5, as pieces of the line. */
function pieces(e: Expr, x: string, s: Scope): Piece[] {
  if (e.k === 'list') return join(e.a.flatMap(q => (q.k === 'rel' ? pieces(q, x, s) : [{ a: end(q, s, false), b: end(q, s, false) }])))
  if (e.k === 'fn' && e.name === 'or') return join(e.a.flatMap(q => pieces(q, x, s)))
  if (e.k === 'fn' && e.name === 'and') return e.a.map(q => pieces(q, x, s)).reduce(intersect)
  if (e.k !== 'rel') throw new MathError('Write an equation or an inequality, such as x < 3')
  const left = isSym(e.l, x), other = left ? e.r : e.l, inf = (q: Expr) => isSym(q, 'inf') || (q.k === 'mul' && q.a.some(t => isSym(t, 'inf')))
  if (!left && !isSym(e.r, x) || freeSyms(other).size) return solved(e, x, s)
  if (inf(other)) return [{ a: null, b: null }]
  const op = left ? e.op : ({ '<': '>', '>': '<', '<=': '>=', '>=': '<=' } as Record<string, string>)[e.op] ?? e.op, at = (open: boolean) => end(other, s, open)
  switch (op) {
    case '=': return [{ a: at(false), b: at(false) }]
    case '!=': return [{ a: null, b: at(true) }, { a: at(true), b: null }]
    case '<': return [{ a: null, b: at(true) }]
    case '<=': return [{ a: null, b: at(false) }]
    case '>': return [{ a: at(true), b: null }]
    default: return [{ a: at(false), b: null }]
  }
}
function solved(e: Of<'rel'>, x: string, s: Scope): Piece[] {
  if (e.op === '=' || e.op === '!=') {
    if (simplify(sub_(e.l, e.r)).k === 'num') throw new MathError('This equation does not depend on the letter')
    const p = join(solveEquation(e, x).filter(r => realValue(r)).map(r => ({ a: end(r, s, false), b: end(r, s, false) })))
    return e.op === '=' ? p : p.reduce<Piece[]>((all, q) => intersect(all, [{ a: null, b: { ...q.a!, open: true } }, { a: { ...q.a!, open: true }, b: null }]), [{ a: null, b: null }])
  }
  const r = solveInequality(e, x)
  return r.k === 'list' && !r.a.length ? [] : pieces(r, x, s)
}
/** Reads an equation, an inequality, a chain such as −2 ≤ x < 5, or a set of numbers, and gives the values that make it true. */
export function lineSet(src: string, s: Scope): LineSet {
  trace.reset()
  const raw = readInput(src, s), e = resolve(raw.k === 'assign' && !raw.params ? { k: 'rel', op: '=', l: { k: 'sym', name: raw.name }, r: raw.value } : raw, s), free = [...freeSyms(e)]
  if (free.length > 1) throw new MathError(`Use one letter. This has ${free.join(' and ')}.`)
  if (!free.length && e.k !== 'list') throw new MathError('Write an equation or an inequality with one letter, such as x < 3, or a set such as {1, 2, 3}')
  const x = free[0] ?? 'x', norm = (q: Expr): Expr => (isFn(q, 'and') || isFn(q, 'or') ? { ...q, a: q.a.map(norm) } : q.k === 'rel' ? { ...q, l: simplify(q.l), r: simplify(q.r) } : simplify(q)), p = pieces(norm(e), x, s)
  return { pieces: p, tex: intervals(p), variable: x, numerical: trace.numerical }
}
/** A range of the line that shows every end, with room on both sides. */
export function window(sets: Piece[][]): [number, number] {
  const v = sets.flat().flatMap(p => [p.a, p.b]).filter((e): e is End => !!e).map(e => e.v)
  if (!v.length) return [-5, 5]
  const a = Math.min(...v, 0), b = Math.max(...v, 0), m = Math.max((b - a) * 0.25, 1)
  return [a - m, b + m]
}
