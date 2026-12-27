import { MathError, trace } from '../engine/errors'
import { evaluate, prepare, present, resolve, readInput, toStore, type Result, type Scope, type Shown } from '../engine/evaluate'
import { diff, type Step } from '../engine/calculus'
import { simplifyFull } from '../engine/algebra'
import { runOp, type OpResult } from '../engine/linalg/index'
import { solveEquation } from '../engine/solve'
import { approx } from '../engine/evalnum'
import { toLatex, toText } from '../engine/print'
import { convert, UNITS } from '../engine/units'
import { currencyName, exchange, money } from '../engine/currency'
import { simplify, sub_ } from '../engine/simplify'
import { Q } from '../engine/rational'
import { decToQ } from '../engine/numeric'
import { type Expr, fn, freeSyms, isInt, isNum, num, sym } from '../engine/ast'
import { interpret, type Intent, type NlContext } from './interpret'

export interface Answer {
  intent: Intent
  result?: Result
  matrix?: OpResult
  steps?: { title: string; latex: string }[]
  /** Expressions to draw, when the request is a graph. */
  graph?: { items: string[]; range?: [number, number]; three: boolean; fill?: [string, string] }
}
export const nice = (rules: Step[]) => rules.map(r => ({ title: r.rule, latex: `\\left(${toLatex(r.from!)}\\right)'=${toLatex(simplifyFull(r.to))}` }))

/** Routes an Intent to the engine that owns it. Every number in the answer comes from an engine. */
export function run(intent: Intent, s: Scope): Answer {
  switch (intent.op) {
    case 'evaluate': return { intent, result: evaluate(intent.expr, s) }
    case 'steps': return differentiate(intent, s)
    case 'matrix': {
      const m = (t: string) => simplify(resolve(readInput(t, s), s))
      return { intent, matrix: runOp(intent.id, { A: m(intent.A), B: intent.B ? m(intent.B) : undefined, k: intent.k ? m(intent.k) : undefined }) }
    }
    case 'convert': {
      trace.reset()
      const v = simplify(resolve(readInput(intent.value, s), s)), q = isNum(v) ? v.v : decToQ(approx(v, 25).re)
      const r = num(convert(q, intent.from, intent.to)), shown: Shown = { text: `${intent.value} ${intent.from}`, latex: `${toLatex(v)}\\;\\text{${intent.from}}` }
      const out = present(r, shown, s), u = Object.values(UNITS).find(c => intent.to in c)![intent.to]
      const main = out.approx ?? out.main
      return { intent, result: { ...out, main: { text: `${main.text} ${intent.to}`, latex: `${main.latex}\\;\\text{${intent.to}}` }, approx: null, notes: [u.label] } }
    }
    case 'currency': {
      const { from, to, rate } = intent
      if (!rate) return { intent }
      trace.reset()
      const v = simplify(resolve(readInput(intent.value, s), s)), q = isNum(v) ? v.v : decToQ(approx(v, 25).re), sum = money(exchange(q, rate).toNumber(), to), one = money(exchange(Q.of(1), rate).toNumber(), to, true)
      const day = new Date(`${rate.date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
      const out = present(num(Q.parse(sum)), { text: `${intent.value} ${from}`, latex: `${toLatex(v)}\\;\\text{${from}}` }, s)
      return { intent, result: { ...out, main: { text: `${sum} ${to}`, latex: `${sum}\\;\\text{${to}}` }, approx: null, status: 'approximate', forms: [], notes: [`${currencyName(from)} to ${currencyName(to)}: 1 ${from} = ${one} ${to}`, `Reference rate of ${day}`] } }
    }
    case 'base': {
      const r = evaluate(intent.expr, s), v = simplify(resolve(readInput(intent.expr, s), s))
      if (!isInt(v)) throw new MathError('Only whole numbers can be written in another base here')
      const d = (v.v as Q).n.toString(intent.base).toUpperCase()
      return { intent, result: { ...r, main: { text: d, latex: `\\mathtt{${d}}_{${intent.base}}` }, approx: r.main } }
    }
    case 'area': return area(intent, s)
    case 'graph': {
      const range = intent.range?.map(t => approx(simplify(prepare(t, [], s)), 15).re.toNumber()) as [number, number] | undefined
      if (range && !(range[0] < range[1])) throw new MathError('The range must go from a smaller to a larger number')
      return { intent, graph: { items: intent.items, range, three: intent.three } }
    }
    case 'analyze': return { intent, graph: { items: [intent.expr], three: false } }
    default: return { intent }
  }
}
function differentiate(i: Extract<Intent, { op: 'steps' }>, s: Scope): Answer {
  trace.reset()
  const f = simplify(prepare(i.expr, [i.variable], s)), rules: Step[] = [], d = simplifyFull(diff(f, i.variable, rules))
  const raw = readInput(i.expr, s), shown = { text: `diff(${toText(raw)}, ${i.variable})`, latex: `\\frac{d}{d${i.variable}}\\left(${toLatex(raw)}\\right)` }
  return { intent: i, result: present(d, shown, s), steps: nice(rules) }
}
function area(i: Extract<Intent, { op: 'area' }>, s: Scope): Answer {
  trace.reset()
  const f = simplify(prepare(i.f, ['x'], s)), g = simplify(prepare(i.g, ['x'], s)), h = sub_(f, g), at = (e: Expr) => approx(e, 20).re
  if ([...freeSyms(h)].some(v => v !== 'x')) throw new MathError('The curves must be functions of x')
  const cuts = solveEquation(h, 'x').filter(e => approx(e, 12).im.isZero()).sort((a, b) => at(a).cmp(at(b)))
  let pts = cuts
  if (i.range) {
    const [a, b] = i.range.map(t => simplify(prepare(t, [], s)))
    pts = [a, ...cuts.filter(c => at(c).gt(at(a)) && at(c).lt(at(b))), b]
  }
  if (pts.length < 2) throw new MathError('The curves do not enclose an area. Give a range, such as "from 0 to 2".')
  const pieces = pts.slice(1).map((b, k) => simplify(fn('abs', fn('integral', h, sym('x'), pts[k], b))))
  const total = simplify({ k: 'add', a: pieces }), shown = { text: `area between ${toText(f)} and ${toText(g)}`, latex: `\\int\\left|\\left(${toLatex(f)}\\right)-\\left(${toLatex(g)}\\right)\\right|dx` }
  const steps = [{ title: i.range ? 'Limits, and crossings between them' : 'The curves cross at', latex: pts.map(p => `x=${toLatex(p)}`).join(',\\;') }, ...pieces.map((p, k) => ({ title: `Piece ${k + 1}`, latex: `\\left|\\int_{${toLatex(pts[k])}}^{${toLatex(pts[k + 1])}}\\left(${toLatex(h)}\\right)dx\\right|=${toLatex(p)}` }))]
  return { intent: i, result: present(total, shown, s), steps, graph: { items: [i.f, i.g], three: false, range: [at(pts[0]).toNumber() - 1, at(pts[pts.length - 1]).toNumber() + 1], fill: [toStore(pts[0]), toStore(pts[pts.length - 1])] } }
}
export const ask = (text: string, ctx: NlContext): Answer => run(interpret(text, ctx), ctx.scope)
