import { type Expr, isNum, num, PI, sym } from '../ast'
import { trace } from '../errors'
import { approx } from '../evalnum'
import type { Form, Result, Scope } from '../evaluate'
import { odeLatex, odeText, readOde, readStart, solveOde } from '../ode'
import { D, type Dec } from '../numeric'
import { toLatex, toText } from '../print'
import { Q } from '../rational'
import { add_, fn_, mul_, pow_, simplify } from '../simplify'
import { FUNCTIONS } from '../functions'
import { define, fail } from './define'

// ------------------------------------------------------------- differential equations
/** Commas outside of all brackets. */
function split(s: string): string[] { const out: string[] = []; let d = 0, cur = ''; for (const c of s) { if ('([{'.includes(c)) d++; if (')]}'.includes(c)) d--; if (c === ',' && !d) { out.push(cur); cur = '' } else cur += c } return [...out, cur].map(t => t.trim()) }
FUNCTIONS.dsolve = { n: [1, 9], cat: 'Calculus', doc: "Solves a differential equation, with starting values if you add them", eg: "dsolve(y' = 2x y, y(0) = 3)", soft: true }
/** dsolve is read apart, because a prime means the transpose elsewhere. */
export function dsolve(src: string, s: Scope): Result | null {
  const t = src.trim().replace(/\\left|\\right/g, '').replace(/^\\(?:operatorname|mathrm)\s*\{\s*dsolve\s*\}/, 'dsolve').replace(/\\,/g, ' '), m = /^dsolve\s*\(([\s\S]*)\)$/.exec(t)
  if (!m || Object.hasOwn(s.fns, 'dsolve')) return null
  const all = split(m[1]), letters = all.slice(1).filter(p => /^[a-zA-Z]$/.test(p)), starts = all.slice(1).filter(p => !/^[a-zA-Z]$/.test(p)), o = readOde(all[0], s)
  const x = letters.find(l => l !== o.y), q = x && x !== o.x ? readOde(all[0], s, x) : o, start = readStart(starts.join(', '), q, s), a = solveOde(q, start)
  const name = `${q.y}`, input = { text: `dsolve(${[`${odeText(q.l, q.y)} = ${odeText(q.r, q.y)}`, ...starts].join(', ')})`, latex: t.includes('\\') ? t.replace(/^dsolve/, '\\operatorname{dsolve}') : `\\operatorname{dsolve}\\left(${[`${odeLatex(q.l, q.y)}=${odeLatex(q.r, q.y)}`, ...starts].join(',\\,')}\\right)` }
  if (a.points) { const [px, py] = a.points[a.points.length - 1], v = (n: number) => +n.toPrecision(10); return { kind: 'relation', input, main: { text: `${name}(${v(px)}) = ${v(py)}`, latex: `${name}(${v(px)})\\approx ${v(py)}` }, approx: null, status: 'numerical', forms: [], notes: [...a.notes, 'The differential equations topic of the workbench draws the whole curve'], store: `${v(py)}`, free: [] } }
  const eq = (e: Expr) => ({ text: `${name} = ${toText(e)}`, latex: `${name}=${toLatex(e)}` }), main = a.implicit && !a.solutions.length ? { text: toText(a.implicit), latex: toLatex(a.implicit) } : { text: a.solutions.map(e => eq(e).text).join(' or '), latex: a.solutions.map(e => eq(e).latex).join('\\;\\text{or}\\;') }
  return { kind: 'relation', input, main, approx: null, status: trace.numerical ? 'numerical' : 'exact', forms: [], notes: [a.kind, ...a.notes].filter(Boolean), store: a.solutions.length ? toText(a.solutions[0]) : main.text, free: [] }
}

// ------------------------------------------------------------- a number in another base
export function inBase(r: Result, n: Expr, b: Expr): Result {
  if (!isNum(n) || !isNum(b)) return r
  const base = Number(b.v.n), t = (n.v.n < 0n ? '-' : '') + (n.v.n < 0n ? -n.v.n : n.v.n).toString(base).toUpperCase()
  return { ...r, main: { text: `${t} (base ${base})`, latex: `\\mathtt{${t}}_{${base}}` }, approx: base === 10 ? null : { text: n.v.toString(), latex: n.v.toString() } }
}

// ------------------------------------------------------------- the exact form behind a decimal
const CONST: [Expr, string][] = [[PI, 'π'], [pow_(PI, 2), 'π²'], [pow_(PI, -1), '1/π'], [pow_(PI, num(1, 2)), '√π'], [sym('e'), 'e'], [pow_(sym('e'), -1), '1/e'], [fn_('ln', num(2)), 'ln 2'], [fn_('ln', num(3)), 'ln 3'], [fn_('ln', num(5)), 'ln 5'], [fn_('ln', num(10)), 'ln 10'], [sym('eulergamma'), 'γ'], [sym('catalan'), 'G'], [sym('apery'), 'ζ(3)']]
/** The fraction with the smallest denominator within the tolerance. */
function ratio(v: Dec, tol: Dec, most: number): Q | null {
  let [h0, k0, h1, k1] = [0n, 1n, 1n, 0n], y = v
  most = Math.floor(most)
  for (let i = 0; i < 40; i++) {
    const a = BigInt(y.floor().toFixed(0)), h = a * h1 + h0, k = a * k1 + k0; if (k > BigInt(most)) return null
    if (new D(h.toString()).div(k.toString()).minus(v).abs().lte(tol)) return new Q(h, k)
    ;[h0, k0, h1, k1] = [h1, k1, h, k]; const f = y.minus(y.floor()); if (f.isZero()) return null; y = new D(1).div(f)
  }
  return null
}
/** A short exact number that agrees with every digit of a decimal, or null. */
export function recognize(v: Dec): Expr | null {
  if (v.isZero() || !v.isFinite()) return null
  const digits = Math.min(v.precision(), 30); if (digits < 8) return null
  // Half a unit in the last place, but never finer than 25 digits
  const tol = new D(10).pow(v.e - digits + 1).times(digits > 20 ? 100 : 0.6), room = 10 ** Math.min(12, (digits - 3) / 2), a = v.abs(), back = (e: Expr) => simplify(v.lt(0) ? mul_(num(-1), e) : e)
  const q = ratio(a, tol, Math.min(1e5, room)); if (q) return q.d === 1n ? null : back(num(q))
  const tolFor = (c: Dec) => tol.div(c.abs()), small = Math.min(200, room / 4)
  for (const [e] of CONST) { const c = approx(e, 35).re, r = ratio(a.div(c), tolFor(c), small); if (r && r.n <= 2000n) return back(mul_(num(r), e)) }
  const s = ratio(a.times(a), tol.times(a).times(2), Math.min(2000, room)); if (s && s.n < BigInt(Math.ceil(room * 20))) return back(pow_(num(s), num(1, 2)))
  const c = ratio(a.pow(3), tol.times(a.pow(2)).times(3), Math.min(200, room / 10)); if (c && c.n < 5000n) return back(pow_(num(c), num(1, 3)))
  // (p + q√n)/d with small numbers
  if (digits >= 10) for (const n of [2, 3, 5, 6, 7, 10, 11, 13]) { const root = new D(n).sqrt(); for (let d = 1; d <= 6; d++) for (let k = -12; k <= 12; k++) if (k) { const p = a.times(d).minus(root.times(k)), w = p.round(); if (p.minus(w).abs().lte(tol.times(d)) && w.abs().lte(100)) return back(add_(num(new Q(BigInt(w.toFixed(0)), BigInt(d))), mul_(num(k, d), pow_(num(n), num(1, 2))))) } }
  const l = ratio(a.exp(), tol.times(a.exp()), Math.min(50, room / 10)); if (l && l.n < 200n) return back(fn_('ln', num(l)))
  return null
}
const valueOf = (e: Expr): Dec | null => { if (e.k === 'dec') return e.v; if (isNum(e)) { const v = approx(e, 40).re; return v } return null }
define('Conversion', 'identify', 1, 'Finds a short exact number behind a decimal', 'identify(1.4142135623731)', x => {
  const v = valueOf(x); if (!v) return fail('identify needs a decimal number, such as 1.41421356')
  const r = recognize(v); if (!r) return fail('No short exact number has these digits')
  trace.notes.add('This is a guess: it agrees with all digits that were given'); return r
})
export function looksLike(e: Expr): Form[] {
  if (e.k !== 'dec' || e.v.precision() < 10) return []
  const r = recognize(e.v.toSignificantDigits(14)); return r ? [{ label: 'Looks like', text: toText(r), latex: toLatex(r) }] : []
}
