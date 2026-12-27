import { type Expr, freeSyms, isFn, isNum, type RelOp, subst, ZERO } from '../ast'
import { diff } from '../calculus'
import { MathError } from '../errors'
import { approx } from '../evalnum'
import { readInput, resolve } from '../evaluate'
import { expand } from '../algebra'
import { decToQ } from '../numeric'
import { toLatex, toText } from '../print'
import { Q } from '../rational'
import { simplify, sub_ } from '../simplify'
import type { Reader } from '../numerical/read'
import type { Region } from '../numerical/types'
import type { Lp, Op, Row } from './lp'

/** Reads objectives and limits such as "x + y <= 4", "0 <= x <= 5" and "x, y >= 0". */
export interface Limit { l: Expr; r: Expr; op: Op; text: string; tex: string }
/** A limit as people write it, for sentences and tables. */
const pretty = (e: Expr) => toText(e).replace(/(\d)\*(?=[a-zA-Z(])/g, '$1').replace(/\*/g, '·').replace(/<=/g, '≤').replace(/>=/g, '≥')
const REL = /<=|>=|[<>=≤≥≠]|\\(?:le|ge|lt|gt|leq|geq|leqslant|geqslant|ne|neq)(?![a-zA-Z])/
/** Splits at lines, commas and the word "and", outside brackets. */
function pieces(t: string): string[] {
  const out: string[] = []
  let depth = 0, cur = ''
  for (const c of t.replace(/\\left|\\right/g, '').replace(/\\(?:text|mathrm|operatorname)\{\s*and\s*\}|\band\b/g, ',').replace(/\\[,;:! ]/g, ' ')) { if ('([{'.includes(c)) depth++; if (')]}'.includes(c)) depth--; if (depth <= 0 && /[,;\n]/.test(c)) { out.push(cur); cur = '' } else cur += c }
  return [...out, cur].map(s => s.trim()).filter(Boolean)
}
export function readLimits(r: Reader, k = 'limits'): Limit[] {
  const out: Limit[] = [], waiting: string[] = []
  const put = (e: Expr) => {
    if (isFn(e, 'and')) { e.a.forEach(put); return }
    if (e.k !== 'rel') throw new MathError(`Write each limit with ≤, ≥ or =, such as x + y <= 4`, 'syntax')
    if (e.op === '!=') throw new MathError('A limit cannot use ≠', 'unsupported')
    const op = (e.op === '<' ? '<=' : e.op === '>' ? '>=' : e.op) as Exclude<RelOp, '<' | '>' | '!='>
    if (op !== e.op) { const t = 'Limits with < or > are read as ≤ or ≥, because a best value needs the border too.'; if (!r.notes.includes(t)) r.notes.push(t) }
    const q = { ...e, op }
    out.push({ l: e.l, r: e.r, op, text: pretty(q), tex: toLatex(q) })
  }
  const read = (t: string) => { const e = readInput(t, r.scope); put(e.k === 'assign' ? { k: 'rel', op: '=', l: { k: 'sym', name: e.name }, r: e.value } : e) }
  for (const p of pieces(r.text(k))) {
    const m = REL.exec(p)
    if (!m) { waiting.push(p); continue }
    // "x, y >= 0" gives the same limit to both letters
    for (const w of waiting.splice(0)) read(`${w} ${p.slice(m.index)}`)
    read(p)
  }
  if (waiting.length) throw new MathError(`"${waiting[0]}" is not a limit. Write it with ≤, ≥ or =, such as ${waiting[0]} >= 0.`, 'syntax')
  if (out.length > 40) throw new MathError('Use at most 40 limits', 'limit')
  return out
}
/** The objective: a formula, or the right side of P = 3x + 2y. */
export function readGoal(r: Reader, k = 'f', what = 'the value to improve'): { e: Expr; name: string } {
  const e = r.expr(k, what)
  if (e.k === 'rel') { if (e.op === '=' && e.l.k === 'sym') return { e: e.r, name: e.l.name }; throw new MathError(`Enter a formula for ${what}, such as 3x + 2y. Limits go in their own box.`, 'syntax') }
  return { e, name: '' }
}
/** All letters without a value, x_2 before x_10. */
export function lettersOf(r: Reader, all: Expr[], most: number): string[] {
  const v = [...new Set(all.flatMap(e => r.letters(e)))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  if (!v.length) throw new MathError('There is no letter that can change. Letters with a stored value count as numbers.')
  if (v.length > most) throw new MathError(`Use at most ${most} letters`, 'limit')
  return v
}
/** An exact number. Roots and π become a fraction of 15 digits. */
export function exactly(e: Expr, r: Reader): Q {
  if (isNum(e)) return e.v
  const z = approx(e, 20)
  if (!z.im.isZero() || !z.re.isFinite()) throw new MathError('The numbers must be real')
  if (e.k !== 'dec') { const t = 'Numbers such as √2 and π are rounded to 15 digits, and everything after that is exact.'; if (!r.notes.includes(t)) r.notes.push(t) }
  return decToQ(z.re.toSignificantDigits(15))
}
/** The numbers of a c1 x1 + c2 x2 + … + k, or null when a formula is not a straight one. */
export function straight(e0: Expr, v: string[], r: Reader): { a: Q[]; k: Q } | null {
  const e = simplify(expand(simplify(resolve(e0, r.scope, v)))), left = [...freeSyms(e)].filter(q => !v.includes(q))
  if (left.length) throw new MathError(`${left.join(', ')} has no value yet`)
  const a: Q[] = []
  for (const q of v) { let d: Expr; try { d = simplify(diff(e, q)) } catch (err) { if (err instanceof MathError) return null; throw err } if (freeSyms(d).size) return null; a.push(exactly(d, r)) }
  return { a, k: exactly(simplify(subst(e, new Map(v.map(q => [q, ZERO])))), r) }
}
export const isStraight = (e: Expr, v: string[], r: Reader) => straight(e, v, r) !== null
export interface Read { lp: Lp; v: string[]; k: Q; name: string; goal: Expr; limits: Limit[]; /** Which limit each row came from. */ rows: Limit[] }
/** A linear problem from the boxes of the page. */
export function readLp(r: Reader, max: boolean, zero: boolean): Read {
  const g = readGoal(r), limits = readLimits(r), v = lettersOf(r, [g.e, ...limits.flatMap(c => [c.l, c.r])], 16), c = straight(g.e, v, r)
  const wrong = (what: string) => new MathError(`${what} is not linear: letters may only be multiplied by numbers and added. Use Nonlinear programming for this.`, 'type')
  if (!c) throw wrong('The value to improve')
  const rows: Row[] = [], from: Limit[] = [], low = new Set<number>()
  for (const q of limits) {
    const d = straight(sub_(q.l, q.r), v, r)
    if (!d) throw wrong(q.text)
    const b = d.k.neg(), used = d.a.flatMap((x, i) => (x.isZero() ? [] : [i]))
    if (!used.length) { const s = b.sign(); if (q.op === '=' ? s : q.op === '<=' ? s < 0 : s > 0) throw new MathError(`${q.text} is never true`); continue }
    if (used.length === 1) {
      // A smallest value that is given for one letter takes the place of "at least 0"
      const i = used[0], up = d.a[i].sign() > 0, at = b.div(d.a[i])
      if (q.op !== '=' && (q.op === '>=') === up) { if (at.sign() < 0) low.add(i); else if (at.isZero() && zero) continue }
      if (q.op === '=' && at.sign() < 0) low.add(i)
    }
    rows.push({ a: d.a, op: q.op, b }); from.push(q)
  }
  if (!rows.length) rows.push({ a: v.map(() => Q.of(0)), op: '<=', b: Q.of(0) }), from.push({ l: ZERO, r: ZERO, op: '<=', text: '0 ≤ 0', tex: '0\\le 0' })
  return { lp: { max, c: c.a, rows, free: v.map((_, i) => !zero || low.has(i)) }, v, k: c.k, name: g.name, goal: g.e, limits, rows: from }
}

type P2 = [number, number]
/** Cuts a polygon along a x + b y ≤ c. */
export function cut(poly: P2[], a: number, b: number, c: number): P2[] {
  const out: P2[] = [], size = Math.hypot(a, b) || 1, at = (p: P2) => (a * p[0] + b * p[1] - c) / size, eps = 1e-10 * Math.max(1, ...poly.flat().map(Math.abs))
  poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], s = at(p), t = at(q); if (s <= eps) out.push(p); if ((s < -eps && t > eps) || (s > eps && t < -eps)) out.push([p[0] + ((q[0] - p[0]) * s) / (s - t), p[1] + ((q[1] - p[1]) * s) / (s - t)]) })
  return out
}
/** The picture of a linear problem with two letters. */
export function regionOf(p: Lp, v: string[], names: string[], add0: number, best: number[] | null, more: { path?: number[][]; whole?: boolean[]; title?: string } = {}): Region {
  const half = p.rows.flatMap(r => { const a = r.a[0].toNumber(), b = r.a[1].toNumber(), c = r.b.toNumber(); return r.op === '<=' ? [[a, b, c]] : r.op === '>=' ? [[-a, -b, -c]] : [[a, b, c], [-a, -b, -c]] }).filter(h => h[0] || h[1]), all = [...half, ...(p.free[0] ? [] : [[-1, 0, 0]]), ...(p.free[1] ? [] : [[0, -1, 0]])], inside = (q: P2) => all.every(([a, b, c]) => a * q[0] + b * q[1] <= c + 1e-7 * Math.max(1, Math.abs(c), Math.abs(a * q[0]) + Math.abs(b * q[1])))
  const meet: P2[] = []
  all.forEach(([a, b, c], i) => all.slice(i + 1).forEach(([d, e, f]) => { const w = a * e - b * d; if (Math.abs(w) > 1e-12 * Math.hypot(a, b) * Math.hypot(d, e)) meet.push([(c * e - b * f) / w, (a * f - c * d) / w]) }))
  const corner = meet.filter(inside).filter((q, i, l) => l.findIndex(w => Math.hypot(w[0] - q[0], w[1] - q[1]) < 1e-9 * Math.max(1, Math.hypot(...q))) === i), seen: P2[] = [...(corner.length ? corner : meet), ...(best ? [[best[0], best[1]] as P2] : []), ...(p.free[0] || p.free[1] ? [] : [[0, 0] as P2])]
  if (!seen.length) seen.push([0, 0])
  const open = !corner.length || (() => { const far = 1e7 * Math.max(1, ...seen.flat().map(Math.abs)); return all.reduce((s: P2[], h) => (s.length ? cut(s, h[0], h[1], h[2]) : s), [[-far, -far], [far, -far], [far, far], [-far, far]]).some(q => Math.max(Math.abs(q[0]), Math.abs(q[1])) > far * 0.9) })()
  const range = (i: 0 | 1): P2 => { const s = seen.map(q => q[i]), a = Math.min(...s), b = Math.max(...s), w = b - a || Math.max(1, Math.abs(a)), k = open ? 0.6 : 0.14; return [a - w * (p.free[i] ? k : 0.06), b + w * k] }
  const x = range(0), y = range(1), box: P2[] = [[x[0], y[0]], [x[1], y[0]], [x[1], y[1]], [x[0], y[1]]], area = all.reduce((s: P2[], h) => (s.length ? cut(s, h[0], h[1], h[2]) : s), box)
  const across = (a: number, b: number, c: number): [P2, P2] | null => { const e = cut(cut(box, a, b, c), -a, -b, -c); if (e.length < 2) return null; let far: [P2, P2] = [e[0], e[1]]; for (const s of e) for (const t of e) if (Math.hypot(s[0] - t[0], s[1] - t[1]) > Math.hypot(far[0][0] - far[1][0], far[0][1] - far[1][1])) far = [s, t]; return Math.hypot(far[0][0] - far[1][0], far[0][1] - far[1][1]) > 0 ? far : null }
  const borders = p.rows.flatMap((r, i) => { const e = across(r.a[0].toNumber(), r.a[1].toNumber(), r.b.toNumber()); return e ? [{ name: names[i], from: e[0], to: e[1] }] : [] }), c = [p.c[0].toNumber(), p.c[1].toNumber()], f = (q: P2) => c[0] * q[0] + c[1] * q[1]
  const heights = area.map(f), lo = Math.min(...heights), hi = Math.max(...heights), top = best ? f([best[0], best[1]]) : null, levels = c[0] || c[1] ? (top === null ? [0.25, 0.5, 0.75].map(t => lo + t * (hi - lo)) : [top, ...[0.33, 0.66].map(t => top + t * ((p.max ? lo : hi) - top))]).flatMap(h => { const e = across(c[0], c[1], h); return e ? [e] : [] }) : []
  let whole: P2[] | undefined
  if (more.whole?.every(Boolean) && (x[1] - x[0]) * (y[1] - y[0]) < 2500) { whole = []; for (let i = Math.ceil(x[0]); i <= x[1]; i++) for (let j = Math.ceil(y[0]); j <= y[1]; j++) if (inside([i, j])) whole.push([i, j]) }
  const bestF = best && f([best[0], best[1]])
  return { title: more.title ?? 'The region that the limits allow', names: [v[0], v[1]], x, y, area, borders, levels, corners: corner.map(at => ({ at, value: f(at) + add0, best: bestF !== null && Math.abs(f(at) - bestF) < 1e-9 * Math.max(1, Math.abs(bestF)) })), path: more.path?.map(q => [q[0], q[1]]), whole, best: best ? [best[0], best[1]] : undefined, note: `${open ? 'The region has no end in some direction. ' : ''}Dashed lines join places with the same value.` }
}
