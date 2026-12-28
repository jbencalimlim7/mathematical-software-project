import { type Expr, freeSyms, isNum, isSym, num, subst, sym } from '../ast'
import { compileReal } from '../compile'
import { PHYSICAL } from '../constants'
import { MathError } from '../errors'
import { table } from '../integers/read'
import { quiet, type Reader, blank, split, store, tex, text, traced } from '../numerical/read'
import type { Fact, NumAnswer } from '../numerical/types'
import { toLatex } from '../print'
import { Q, Q0 } from '../rational'
import { simplify, sub_ } from '../simplify'
import { solveEquation, solveSystem } from '../solve'
import { BASE, convertExpr, describe, type Dim, dimEq, engineering, fromSI, isNone, KINDS, likeUnits, pairOf, parseUnit, PREFIXES, siUnit, type Unit, UNITS, unitTex, unitText, unitWords } from '../units'
import { Clash, dimSay, dimTex, dimText, fits, ownUnits, Quantities } from './quantity'

const say = (v: number, d = 6) => text(v, d).replace('-', '−')
const show = (v: number, u: Unit, d = 6) => { const t = unitText(u.parts); return `${say(v, d)}${t ? (/^[°′″]$/.test(t) ? t : ` ${t}`) : ''}` }
const showTex = (v: number, u: Unit, d = 10) => { const t = unitTex(u.parts); return `${tex(v, d)}${t ? `\\,${t}` : ''}` }
const quantities = (r: Reader, unknown: string[] = []) => { const q = new Quantities(r.scope, ownUnits(r.text('own')), unknown); q.define(r.text('letters')); return q }
const finish = (a: NumAnswer, r: Reader, q?: Quantities) => { a.notes.push(...r.notes.filter(n => !/^Angles/.test(n)), ...(q?.notes ?? [])); return a }
/** The unit for an answer: the wanted one, the first one that was written, or the usual SI unit. */
function unitFor(q: Quantities, d: Dim, want: string): Unit {
  if (want) {
    const u = /^(?:°|deg(?:rees?)?\s*)?[CFK]$/.test(want) && dimEq(d, parseUnit('K').dim) ? pairOf(want, 'K')[0] : parseUnit(want, q.own)
    if (!fits(u, d)) throw new MathError(`The result is ${dimSay(d)}, so it cannot be given in ${want}, which is ${dimSay(u.dim)}`, 'dimension')
    return u
  }
  return q.first && !q.first.off && fits(q.first, d) && !isNone(d) ? q.first : siUnit(d)
}
/** The same amount in other units, each with a sensible size. */
function others(to: (u: Unit) => Expr, d: Dim, not: Unit, most = 60, loose = false) {
  const own = unitText(not.parts), rows: (string | number)[][] = []
  for (const u of likeUnits(d, loose)) { if (unitText(u.parts) === own) continue; const v = quiet(() => numeric(to(u))); if (v !== null && Number.isFinite(v)) rows.push([say(v, 8), unitText(u.parts), unitWords(u.parts)]) }
  return rows.slice(0, most)
}
const Z = new Quantities({ vars: {}, fns: {}, settings: { angle: 'rad', digits: 12, notation: 'norm', places: 4, complexForm: 'rect' } })
const numeric = (e: Expr) => Z.number(e)
/** How many digits of a typed number count. */
export const sigFigs = (t: string): number => { const m = t.replace(/^[-+−]/, '').replace(/[e×x*].*$/i, ''), d = m.replace('.', '').replace(/^0+/, ''); return m.includes('.') ? Math.max(1, d.length) : Math.max(1, d.replace(/0+$/, '').length) }
/** Rounds to n digits and keeps the zeros at the end, which count too. */
export function rounded(v: number, n: number): string { if (!v) return '0'; const e = Math.floor(Math.log10(Math.abs(+v.toPrecision(n)))); return e < -4 || e >= Math.max(n, 6) ? v.toExponential(n - 1).replace('e+', 'e') : e + 1 > n ? String(+v.toPrecision(n)) : v.toFixed(Math.max(0, n - 1 - e)) }

// -------------------------------------------------------------------- convert
export function solveConvert(r: Reader): NumAnswer {
  const own = ownUnits(r.text('own')), from = r.text('from'), to = r.text('to')
  if (!from) throw new MathError('Enter the unit to change, such as km/h', 'syntax')
  if (r.q.method === 'table') return solveTable(r, own)
  const e = r.expr('x', 'the value'), n = r.constant(e, 'the value'), v = simplify(e), [a, b] = to ? pairOf(from, to, own) : [pairOf(from, 'K', own)[0], null], exact = isNum(v) ? v : e
  const kind = describe(a), si = siUnit(a.dim)
  const goal = b ?? (unitText(a.parts) === unitText(si.parts) ? null : si), w = goal ? convertExpr(exact, a, goal) : exact, x = numeric(w), out = blank(`${showTex(n, a)}`), hot = !!(a.off || goal?.off)
  const temperature = goal && dimEq(a.dim, parseUnit('K').dim) && hot
  out.answer = `${toLatex(e)}\\,${unitTex(a.parts) || ''}=${showTex(x, goal ?? a)}`
  out.store = store(x)
  out.say = goal ? `${show(n, a, 12)} is ${show(x, goal, 10)}.` : `${show(n, a, 12)} in other units is in the table.`
  const one = goal && !hot ? numeric(convertExpr(num(1), a, goal)) : null
  const facts: Fact[] = [{ name: 'Quantity', value: kind }, { name: 'In base units', value: dimText(a.dim) }]
  if (one !== null) facts.push({ name: 'Factor', value: `1 ${unitText(a.parts)} = ${say(one, 12)} ${unitText(goal!.parts)}` })
  if (goal && isNum(w) && w.v.d !== 1n && String(w.v).length < 24) facts.push({ name: 'Exact value', value: `${w.v} ${unitText(goal.parts)}` })
  const eng = engineering(x, goal ?? a); if (eng && ![a, goal ?? a].some(q => unitText(q.parts) === unitText(eng.u.parts))) facts.push({ name: 'With a prefix', value: show(eng.v, eng.u, 8) })
  out.facts = facts
  if (temperature) out.notes.push(`Temperature scales do not start at the same place, so the change is ${rule(unitText(a.parts), unitText(goal.parts))}. This is for a reading, not for a difference.`)
  if ((a.turns || goal?.turns) && Math.abs(numeric(sub_(convertExpr(num(1), a, goal ?? a), num(1)))) > 0 && goal && !a.dim[7].eq(goal.dim[7])) out.notes.push('One turn is one cycle and 2π radians.')
  if (a.measured || goal?.measured) out.notes.push('The size of the unit u is a measured value, not an exact one.')
  const steps = goal && !hot ? [table('How it is changed', ['Step', 'Value'], [[`1 ${unitText(a.parts)} in base units`, `${say(numeric(convertExpr(num(1), a, { k: Q.of(1), pi: 0, dim: a.dim, parts: [] })), 12)} ${dimText(a.dim)}`], [`1 ${unitText(goal.parts)} in base units`, `${say(numeric(convertExpr(num(1), goal, { k: Q.of(1), pi: 0, dim: goal.dim, parts: [] })), 12)} ${dimText(goal.dim)}`], ['Multiply by the first and divide by the second', show(x, goal, 12)]])] : []
  const spin = (!!a.turns || !a.dim[7].isZero()) && describe(a) !== 'angle', rows = others(u => convertExpr(exact, a, u), a.dim, a, 60, spin)
  out.tables = [...steps, ...(rows.length ? [table(`${show(n, a, 8)} in other units`, ['Value', 'Unit', 'Name'], rows)] : [])]
  return finish(out, r)
}
const SCALE: Record<string, [number, number]> = { K: [1, 0], '°C': [1, 273.15], '°F': [5 / 9, 459.67], '°R': [5 / 9, 0] }
function rule(a: string, b: string): string {
  if (a === '°C' && b === '°F') return 'F = 9/5 · C + 32'
  if (a === '°F' && b === '°C') return 'C = 5/9 · (F − 32)'
  const [p, o] = SCALE[a], [q, m] = SCALE[b], k = p / q
  return `${b} = ${k === 1 ? '' : k < 1 ? '5/9 · ' : '9/5 · '}${o ? `(${a} + ${o})` : a}${m ? ` − ${m}` : ''}`
}
function solveTable(r: Reader, own: ReadonlyMap<string, Unit>): NumAnswer {
  const from = r.text('from'), to = r.text('to')
  if (!to) throw new MathError('A conversion table needs both units', 'syntax')
  const [a, b] = pairOf(from, to, own), lo = r.value('a', 'the first value'), hi = r.value('b', 'the last value'), h = r.value('step', 'the step')
  if (!(h > 0) || hi < lo) throw new MathError('The last value must be above the first, and the step above 0')
  const n = Math.floor((hi - lo) / h + 1e-9) + 1
  if (n > 500) throw new MathError('A table can have up to 500 rows. Use a larger step.', 'limit')
  const f = (x: number) => numeric(convertExpr(num(Q.parse(String(x))), a, b)), pts = Array.from({ length: n }, (_, i): [number, number] => { const x = +(lo + i * h).toPrecision(12); return [x, f(x)] })
  const out = blank(`${unitTex(a.parts)}\\to ${unitTex(b.parts)}`)
  out.answer = `1\\,${unitTex(a.parts)}=${showTex(f(1), b)}`; out.store = store(f(1)); out.say = `The table has ${n} value${n > 1 ? 's' : ''} from ${show(lo, a)} to ${show(pts[n - 1][0], a)}.`
  out.facts = [{ name: 'Quantity', value: describe(a) }]
  out.tables = [table(`${unitWords(a.parts)} to ${unitWords(b.parts)}`, [unitText(a.parts), unitText(b.parts)], pts.map(([x, y]) => [say(x, 10), say(y, 8)]))]
  if (n > 1) out.plots = [{ title: 'Conversion line', xLabel: unitText(a.parts), yLabel: unitText(b.parts), series: [{ name: unitText(b.parts), points: pts, look: 'main' }] }]
  return finish(out, r)
}

// ------------------------------------------------------------------ calculate
export function solveWork(r: Reader): NumAnswer {
  const q = quantities(r), src = r.text('f')
  if (!src) throw new MathError('Enter a formula, such as 5 kg * 9.8 m/s^2', 'syntax')
  const raw0 = q.read(src), named = raw0.k === 'rel' && raw0.op === '=' && isSym(raw0.l) && !q.known(raw0.l.name) ? raw0.l.name : ''
  if (raw0.k === 'rel' && !named) throw new MathError('This is an equation. Use the topic Check an equation or Solve with units.', 'syntax')
  const raw = named && raw0.k === 'rel' ? raw0.r : raw0
  const e = q.resolved(raw), d = q.dim(e), si = q.value(e), u = unitFor(q, d, r.text('want')), v = q.number(fromSI(si, u)), out = blank(q.tex(raw0)), base = q.number(si)
  out.answer = `${named ? `${toLatex(sym(named))}=` : ''}${showTex(v, u)}`; out.store = store(v)
  out.say = `The result is ${show(v, u, 8)}${isNone(d) ? '' : `, which is ${/^[aeiou]/.test(describe(u)) ? 'an' : 'a'} ${describe(u)}`}.`.replace(/, which is an? (.*(?: or |, ).*)\./, ' ($1).')
  const least = Math.min(...q.typed.filter(t => Number(t)).map(t => (t.includes('.') ? sigFigs(t) : t.replace(/^0+|e.*$/gi, '').length))), eng = engineering(v, u)
  out.facts = [...(isNone(d) ? [] : [{ name: 'Quantity', value: describe(u) }, { name: 'In base units', value: `${say(base, 10)} ${dimText(d)}` }]), ...(eng && unitText(eng.u.parts) !== unitText(u.parts) ? [{ name: 'With a prefix', value: show(eng.v, eng.u, 8) }] : []), ...(least > 1 && least < 12 ? [{ name: 'Rounded to the data', value: `${rounded(v, least).replace('-', '−')} ${unitText(u.parts)}`.trim(), tip: `The number with the fewest significant figures has ${least}, so the result keeps ${least}. All digits of a whole number are counted.` }] : [])]
  const used = [...freeSyms(e)].filter(n => q.known(n)), rows = used.map(n => { const k = q.known(n)!, si = k.v ? q.number(k.v) : NaN; return [k.text, k.v ? `${say(si, 10)} ${dimText(k.d) === '1' ? '' : dimText(k.d)}`.trim() : 'no value', isNone(k.d) ? 'pure number' : describe({ k: Q.of(1), pi: 0, dim: k.d, parts: [] })] })
  if (rows.length) out.tables.push(table('What went in, in base units', ['Quantity', 'Value', 'What it is'], rows))
  const more = isNone(d) ? [] : others(w => fromSI(si, w), d, u, 40); if (more.length) out.tables.push(table('The result in other units', ['Value', 'Unit', 'Name'], more))
  const over = r.text('over')
  if (over) sweep(out, q, e, over, u, r)
  return finish(out, r, q)
}
/** Draws the result against one letter, in the unit in which the letter was given. */
function sweep(out: NumAnswer, q: Quantities, e: Expr, over: string, u: Unit, r: Reader) {
  const k = q.letters.get(over)
  if (!k?.v) throw new MathError(`${over} is not one of the letters with a value`)
  const at = q.number(k.v), lu = k.unit && !k.unit.off ? k.unit : siUnit(k.d), one = q.number(convertExpr(num(1), lu, { ...siUnit(k.d), k: Q.of(1), pi: 0, dim: lu.dim })), lo = r.text('a') ? r.value('a', 'the start') : 0, hi = r.text('b') ? r.value('b', 'the end') : at ? (2 * at) / one : 10
  if (hi === lo) throw new MathError('The two ends of the drawing must be different')
  const map = new Map<string, Expr>(); for (const n of freeSyms(e)) { const g = q.known(n); if (g?.v && n !== over) map.set(n, g.v) }
  const f = compileReal(fromSI(simplify(subst(e, map)), u), [over]), pts = Array.from({ length: 241 }, (_, i): [number, number] => { const x = lo + ((hi - lo) * i) / 240; return [x, f(x * one)] })
  const name = (t: string, w: Unit) => `${t}${unitText(w.parts) ? ` in ${unitText(w.parts)}` : ''}`
  out.plots = [{ title: `The result against ${over}`, xLabel: name(over, lu), yLabel: name('result', u), series: [{ name: 'result', points: pts, look: 'main' }, { name: 'the given value', points: [[at / one, f(at)]], look: 'other', dots: true, line: false }] }]
}

// ---------------------------------------------------------------------- check
export function solveCheck(r: Reader): NumAnswer {
  const q = quantities(r), src = r.text('f')
  if (!src) throw new MathError('Enter an equation, such as F = m a', 'syntax')
  const raw = q.read(src), e = q.resolved(raw), out = blank(q.tex(raw))
  try { q.form(e) } catch (err) {
    if (!(err instanceof Clash)) throw err
    out.ok = false; out.answer = `${q.tex(raw)}\\quad\\text{does not fit}`; out.say = `The dimensions are not consistent. ${err.message}.`
    out.facts = [{ name: 'Verdict', value: 'not consistent' }]
    pieces(out, q, e, true)
    return finish(out, r, q)
  }
  const free = [...freeSyms(e)].filter(n => !q.known(n)), rows = free.map(n => { const d = q.dimOf(n); return [n, d ? (dimText(d) === '1' ? 'a pure number' : dimText(d)) : 'not settled by this equation', d ? describe({ k: Q.of(1), pi: 0, dim: d, parts: [] }) : ''] }), open = free.filter(n => !q.dimOf(n))
  const side = q.reduce(q.form(raw.k === 'rel' ? q.resolved(raw.l) : e))
  out.answer = side.u.size ? `${q.tex(raw)}\\quad\\text{can fit}` : `\\left[${raw.k === 'rel' ? q.tex(raw.l) : q.tex(raw)}\\right]=${dimTex(side.d)}`
  out.say = open.length ? `Nothing in this equation clashes, but ${open.join(' and ')} ${open.length > 1 ? 'are' : 'is'} not settled. Say below what ${open.length > 1 ? 'they are' : 'it is'}.` : `The equation is dimensionally consistent: ${raw.k === 'rel' ? 'both sides are' : 'it is'} ${dimSay(side.d)}.${free.length ? ` This holds when ${free.map(n => `${n} is ${dimSay(q.dimOf(n)!)}`).join(' and ')}.` : ''}`
  out.facts = [{ name: 'Verdict', value: open.length ? 'no clash found' : 'consistent' }]
  out.notes.push('A check of dimensions cannot see a wrong pure number, such as a missing 1/2.')
  if (rows.length) out.tables.push(table('Units that were worked out', ['Letter', 'Units', 'Quantity'], rows))
  pieces(out, q, e, false)
  return finish(out, r, q)
}
/** The dimension of each term. */
function pieces(out: NumAnswer, q: Quantities, e: Expr, bad: boolean) {
  const terms: [string, Expr][] = [], side = (x: Expr, name: string) => { if (x.k === 'add') x.a.forEach((t, i) => terms.push([`${name}, term ${i + 1}`, t])); else terms.push([name, x]) }
  if (e.k === 'rel') { side(e.l, 'Left side'); side(e.r, 'Right side') } else side(e, 'Expression')
  const rows = terms.map(([n, t]) => { const f = quiet(() => q.reduce(q.form(t))); return [n, q.text(t), !f ? 'does not fit in itself' : f.any ? 'zero fits everything' : f.u.size ? 'not settled' : dimText(f.d), f && !f.u.size && !f.any ? describe({ k: Q.of(1), pi: 0, dim: f.d, parts: [] }) : ''] })
  out.tables.push(table(bad ? 'Where it does not fit' : 'The dimension of each term', ['Part', 'Term', 'Units', 'Quantity'], rows))
}

// ---------------------------------------------------------------------- solve
/** Places where f is zero, over many powers of ten and both signs. */
function hunt(f: (x: number) => number): number[] {
  const grid: number[] = []; for (let e = -15; e <= 15; e += 0.02) grid.push(10 ** e)
  const xs = [...grid.map(x => -x).reverse(), 0, ...grid], out: number[] = []
  let [x0, y0] = [xs[0], f(xs[0])]
  for (const x of xs.slice(1)) {
    const y = f(x)
    if (y === 0) out.push(x)
    else if (Number.isFinite(y0) && Number.isFinite(y) && y0 * y < 0) {
      let [a, fa, b] = [x0, y0, x]; for (let i = 0; i < 200 && Math.abs(b - a) > 4e-16 * Math.abs(a + b); i++) { const m = (a + b) / 2, fm = f(m); if (fm === 0) { a = b = m; break } if (fa * fm < 0) b = m; else { a = m; fa = fm } }
      const m = (a + b) / 2; if (Math.abs(f(m)) <= Math.min(Math.abs(y0), Math.abs(y))) out.push(m)
    }
    ;[x0, y0] = [x, y]
  }
  return out
}
export function solveUnits(r: Reader): NumAnswer {
  const lines = r.text('f').split('\n').map(l => l.trim()).filter(Boolean), names = split(r.text('x'))
  if (!lines.length) throw new MathError('Enter an equation, such as F = m a', 'syntax')
  const q = quantities(r, names), raws = lines.map(l => q.read(l)), eqs = raws.map(e => q.resolved(e))
  if (eqs.some(e => e.k !== 'rel' || e.op !== '=')) throw new MathError('Each line must be an equation with =', 'syntax')
  const free = [...new Set(eqs.flatMap(e => [...freeSyms(e)]))].filter(n => !q.known(n)?.v), want = names.length ? names : free
  if (!want.length) throw new MathError('Every letter has a value already, so there is nothing to solve for')
  if (names.some(n => q.letters.get(n)?.v)) throw new MathError(`${names.find(n => q.letters.get(n)?.v)} has a value already, so it cannot be the unknown`)
  const loose = free.filter(n => !want.includes(n))
  if (loose.length) throw new MathError(`Give ${loose.join(' and ')} a value with a unit, such as ${loose[0]} = 2 m`)
  if (want.length !== eqs.length) throw new MathError(`There ${want.length === 1 ? 'is one unknown' : `are ${want.length} unknowns (${want.join(', ')})`} and ${eqs.length === 1 ? 'one equation' : `${eqs.length} equations`}. Both counts must be the same.`)
  for (const e of eqs) try { q.form(e) } catch (err) { if (err instanceof Clash) throw new MathError(`The equation does not fit: ${err.message[0].toLowerCase()}${err.message.slice(1)}`, 'dimension'); throw err }
  const dims = want.map(n => { const d = q.dimOf(n); if (!d) throw new MathError(`The unit of ${n} does not follow from the equation. Write below what it is, such as ${n}: length.`); return d })
  const wants = split(r.text('want')), units = want.map((_, i) => unitFor(q, dims[i], wants[i] ?? '')), out = blank(raws.map(e => q.tex(e)).join(',\\;'))
  const sols: Expr[][] = [], put = (v: number) => num(Q.parse(v.toExponential()))
  let searched = false
  if (want.length === 1) {
    const x = want[0], eq = q.value(eqs[0]), exact = quiet(() => { const { v: e, numerical } = traced(() => solveEquation(eq, x)); return e.length && !numerical && e.every(v => !freeSyms(v).size) ? e : null }), f = compileReal(eq.k === 'rel' ? sub_(eq.l, eq.r) : eq, [x])
    const good = exact?.filter(v => quiet(() => q.number(v)) !== null)
    if (good?.length) good.forEach(v => sols.push([v])); else { searched = true; hunt(f).forEach(v => sols.push([put(v)])) }
    const letters = quiet(() => { const e = solveEquation(eqs[0], x); return e.length === 1 && [...freeSyms(e[0])].length ? e[0] : null })
    if (letters && !/zq/.test([...freeSyms(letters)].join())) out.tables.push(table('Rearranged', ['Formula'], [[`${x} = ${q.text(letters)}`]]))
  } else {
    const s = solveSystem(eqs.map(e => q.value(e)), want)
    if (s.kind === 'infinite') throw new MathError('These equations have endless solutions, because one follows from the others')
    for (const m of s.solutions) { const l = want.map(n => m.get(n)!); if (l.every(v => quiet(() => q.number(v)) !== null)) sols.push(l) }
    searched = s.numerical
  }
  if (!sols.length) { out.ok = false; out.answer = '\\text{no solution found}'; out.say = 'No real solution was found.'; return finish(out, r, q) }
  const vals = sols.map(l => l.map((v, i) => q.number(fromSI(v, units[i]))))
  out.answer = vals.map(l => l.map((v, i) => `${toLatex(sym(want[i]))}=${showTex(v, units[i])}`).join(',\\;')).join('\\quad\\text{or}\\quad '); out.store = vals.length === 1 && want.length === 1 ? store(vals[0][0]) : ''
  out.say = `${vals.length > 1 ? `There are ${vals.length} solutions: ` : ''}${vals.map(l => l.map((v, i) => `${want[i]} = ${show(v, units[i], 8)}`).join(', ')).join(' or ')}.`
  out.say = out.say[0].toUpperCase() === out.say[0] || vals.length > 1 ? out.say : `The solution is ${out.say}`
  out.facts = want.map((n, i) => ({ name: want.length > 1 ? `${n} is` : 'Quantity', value: describe(units[i]) }))
  if (vals.length === 1) want.forEach((n, i) => { const g = engineering(vals[0][i], units[i]); if (g && unitText(g.u.parts) !== unitText(units[i].parts)) out.facts.push({ name: want.length > 1 ? `${n} with a prefix` : 'With a prefix', value: show(g.v, g.u, 8) }) })
  if (searched) out.notes.push('Found by a search over sizes from 1e-15 to 1e15 in SI units. Another solution can exist.')
  const check = raws.map((_, j) => { const e = eqs[j] as Extract<Expr, { k: 'rel' }>, m = new Map(want.map((n, i): [string, Expr] => [n, sols[0][i]])), v = (x: Expr) => quiet(() => q.number(simplify(subst(q.value(x), m)))), a = v(e.l), b = v(e.r), d = quiet(() => q.reduce(q.form(e.l)).d); return [lines[j], a === null ? 'no value' : `${say(a, 9)} ${d ? dimText(d) : ''}`, b === null ? 'no value' : `${say(b, 9)} ${d ? dimText(d) : ''}`] })
  out.tables.push(table('Check: both sides in base units', ['Equation', 'Left side', 'Right side'], check))
  if (want.length === 1 && vals.length === 1) { const rows = others(w => fromSI(sols[0][0], w), dims[0], units[0], 40); if (rows.length) out.tables.push(table(`${want[0]} in other units`, ['Value', 'Unit', 'Name'], rows)) }
  return finish(out, r, q)
}

// --------------------------------------------------------------------- groups
/** Whole numbers x with A x = 0, one list for each free column, by exact elimination. */
export function nullspace(A: Q[][], n: number): Q[][] {
  const m = A.map(r => [...r]), piv: number[] = []
  let r = 0
  for (let c = 0; c < n && r < m.length; c++) {
    const p = m.findIndex((row, i) => i >= r && !row[c].isZero()); if (p < 0) continue
    ;[m[r], m[p]] = [m[p], m[r]]
    const k = m[r][c]; m[r] = m[r].map(v => v.div(k))
    for (let i = 0; i < m.length; i++) if (i !== r && !m[i][c].isZero()) { const f = m[i][c]; m[i] = m[i].map((v, j) => v.sub(f.mul(m[r][j]))) }
    piv.push(c); r++
  }
  const lcm = (a: bigint, b: bigint): bigint => { let [x, y] = [a, b]; while (y) [x, y] = [y, x % y]; return (a / x) * b }
  return Array.from({ length: n }, (_, c) => c).filter(c => !piv.includes(c)).map(c => { const x = Array.from({ length: n }, () => Q0); x[c] = Q.of(1); piv.forEach((p, i) => { x[p] = m[i][c].neg() }); const l = x.reduce((a, v) => lcm(a, v.d), 1n), g = x.map(v => v.mul(new Q(l))), s = x[c].sign(); return g.map(v => (s < 0 ? v.neg() : v)) })
}
export function solveGroups(r: Reader): NumAnswer {
  const q = quantities(r), names = [...q.letters.keys()], n = names.length, dims = names.map(k => q.letters.get(k)!.d)
  if (n < 2) throw new MathError('Write at least two quantities, one on each line, such as v: speed', 'syntax')
  const rows = BASE.map((_, i) => i).filter(i => i !== 7 && dims.some(d => !d[i].isZero())), A = rows.map(i => dims.map(d => d[i])), groups = nullspace(A, n), rank = n - groups.length, out = blank(names.map(k => toLatex(sym(k))).join(',\\;'))
  const power = (g: Q[], up: boolean) => names.map((k, i) => ({ k, e: up ? g[i] : g[i].neg() })).filter(x => x.e.sign() > 0), one = (l: { k: string; e: Q }[]) => l.map(x => `${toLatex(sym(x.k))}${x.e.isOne() ? '' : `^{${x.e}}`}`).join('\\,') || '1'
  const plain = (g: Q[]) => { const t = (l: { k: string; e: Q }[]) => l.map(x => `${x.k}${x.e.isOne() ? '' : `^${x.e}`}`).join('·') || '1', b = power(g, false); return `${t(power(g, true))}${b.length ? `/${b.length > 1 ? `(${t(b)})` : t(b)}` : ''}` }
  const form = (g: Q[]) => { const b = power(g, false); return b.length ? `\\frac{${one(power(g, true))}}{${one(b)}}` : one(power(g, true)) }
  out.answer = groups.length ? groups.map((g, i) => `\\Pi_{${i + 1}}=${form(g)}`).join(',\\quad ') : '\\text{no dimensionless group}'
  out.ok = groups.length > 0
  out.say = groups.length ? `${n} quantities with ${rank} independent dimension${rank === 1 ? '' : 's'} give ${groups.length} dimensionless group${groups.length > 1 ? 's' : ''}. ${groups.length > 1 ? 'A law between the quantities can be written with these groups alone.' : 'So this group is a constant in any law between them.'}` : 'No product of powers of these quantities is a pure number, so a quantity is missing from the list.'
  out.facts = [{ name: 'Quantities', value: n }, { name: 'Independent dimensions', value: rank }, { name: 'Groups', value: groups.length }]
  const values = groups.map(g => (dims.length && names.every((k, i) => g[i].isZero() || q.letters.get(k)!.v) ? names.reduce((p, k, i) => p * (g[i].isZero() ? 1 : q.number(q.letters.get(k)!.v!) ** g[i].toNumber()), 1) : null))
  if (values.some(v => v !== null)) out.facts.push(...values.flatMap((v, i) => (v === null ? [] : [{ name: `Value of group ${i + 1}`, value: say(v, 8) }])))
  if (groups.length) out.tables.push(table('The groups', ['Group', 'Formula'], groups.map((g, i) => [`Π${i + 1}`, plain(g)])))
  out.tables.push(table('Matrix of the dimensions', ['', ...names], rows.map((i, j) => [BASE[i], ...A[j].map(v => String(v).replace('-', '−'))])))
  out.notes.push('This is the Buckingham Pi theorem. Products of the groups are dimensionless too, so books can show other forms.')
  return finish(out, r, q)
}

// --------------------------------------------------------------------- digits
export function solveDigits(r: Reader): NumAnswer {
  const src = r.text('x').replace(/−/g, '-').replace(/\s*[×x*]\s*10\s*\^\s*\(?(-?\d+)\)?/i, 'e$1'), m = /^\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*(.*)$/i.exec(src)
  if (!m) throw new MathError('Enter a number, with a unit if you like, such as 0.004560 A', 'syntax')
  const u = m[2] ? parseUnit(m[2], ownUnits(r.text('own'))) : parseUnit(''), v = Number(m[1]), had = sigFigs(m[1]), n = r.text('digits') ? r.whole('digits', 'the number of digits', 1, 15) : had
  if (!Number.isFinite(v)) throw new MathError('This number is too large', 'limit')
  const t = v ? rounded(v, n) : '0', w = Number(t), e = v ? Math.floor(Math.log10(Math.abs(w))) : 0, e3 = Math.floor(e / 3) * 3, U = unitText(u.parts), ut = unitTex(u.parts), hold = (x: number) => x.toFixed(Math.max(0, n - 1 - Math.floor(Math.log10(Math.abs(x) || 1) + 1e-12))), sci = v ? w.toExponential(n - 1).split('e')[0] : '0', eng = v ? hold(w / 10 ** e3) : '0', pre = engineering(w, u)
  const out = blank(`${tex(v, 15)}${ut ? `\\,${ut}` : ''}`), pow = (a: string, k: number) => `${a}${k ? `\\times 10^{${k}}` : ''}`, plain = (a: string, k: number) => `${a}${k ? ` × 10^${k}` : ''} ${U}`.trim().replace(/-/g, '−')
  out.answer = `${pow(eng, e3)}${ut ? `\\,${ut}` : ''}`; out.store = store(w)
  out.say = `With ${n} significant figure${n > 1 ? 's' : ''} this is ${plain(eng, e3)} in engineering notation.`
  out.facts = [{ name: 'Significant figures typed', value: had }, { name: 'Rounded', value: `${t.replace('-', '−')} ${U}`.trim() }, { name: 'Scientific notation', value: plain(sci, e) }, { name: 'Engineering notation', value: plain(eng, e3) }, ...(pre ? [{ name: 'With a prefix', value: `${hold(pre.v).replace('-', '−')} ${unitText(pre.u.parts)}` }] : []), ...(v ? [{ name: 'Half of the last digit', value: `± ${say(0.5 * 10 ** (e - n + 1), 3)} ${U}`.trim() }, { name: 'Change by rounding', value: `${say(v === w ? 0 : (100 * (w - v)) / v, 3)}%` }] : [])]
  if (!m[1].includes('.') && /0(?:e|$)/i.test(m[1]) && v) out.notes.push('Zeros at the end of a whole number are not counted, because it does not show whether they were measured. Write 1.200e3 to count them.')
  if (v) out.tables.push(table('With more or fewer digits', ['Figures', 'Rounded', 'Engineering notation'], Array.from({ length: 6 }, (_, i) => { const k = i + 1, z = Number(rounded(v, k)), p = Math.floor(Math.floor(Math.log10(Math.abs(z))) / 3) * 3, y = z / 10 ** p; return [k, rounded(v, k).replace('-', '−'), plain(y.toFixed(Math.max(0, k - 1 - Math.floor(Math.log10(Math.abs(y)) + 1e-12))), p)] })))
  return finish(out, r)
}

// ---------------------------------------------------------------------- lists
export function solveLists(r: Reader): NumAnswer {
  const out = blank('')
  if (r.q.method === 'prefixes') {
    out.asked = '\\text{Prefixes}'; out.answer = '\\text{from }10^{-30}\\text{ to }10^{30}'; out.say = 'There are 24 prefixes of the SI, from quecto to quetta. For data there are also kibi, mebi, gibi and tebi, which are powers of 1024.'
    out.tables = [table('Prefixes for data', ['Sign', 'Name', 'Factor'], [['Ki', 'kibi', '1024'], ['Mi', 'mebi', '1024²'], ['Gi', 'gibi', '1024³'], ['Ti', 'tebi', '1024⁴']]), table('Prefixes of the SI', ['Sign', 'Name', 'Factor', 'Example'], PREFIXES.map(([s, n, e]) => [s, n, `10^${e}`.replace('-', '−'), `1 ${s}m = 10^${e} m`.replace('-', '−')]))]
    return out
  }
  if (r.q.method === 'constants') {
    out.asked = '\\text{Physical constants}'; out.answer = `\\text{${PHYSICAL.length} constants}`; out.say = 'These names work in formulas on this page, with their units. The values are those of CODATA 2022.'
    out.tables = [table('Constants', ['Name', 'Meaning', 'Value', 'Unit', 'Quantity'], PHYSICAL.map(c => [c.id, c.label, c.value, c.unit || '1', c.unit ? describe(parseUnit(c.unit)) : 'pure number']))]
    return out
  }
  if (r.q.method === 'quantities') {
    out.asked = '\\text{Quantities}'; out.answer = `\\text{${KINDS.length} quantities}`; out.say = 'Each quantity has a usual SI unit, and each unit is made of base units.'
    out.tables = [table('Quantities and their units', ['Quantity', 'SI unit', 'In base units'], KINDS.map(([n, t]) => { const u = parseUnit(t); return [n, unitText(u.parts), dimText(u.dim)] }))]
    return out
  }
  const cat = r.text('cat'), l = UNITS[cat]
  if (!l) throw new MathError('Choose a quantity from the list')
  const first = Object.values(l)[0].u, si = siUnit(first.dim), all = likeUnits(first.dim).filter(u => cat !== 'Torque' && cat !== 'Energy' || Object.values(l).some(c => unitText(c.u.parts) === unitText(u.parts)))
  const base = { k: Q.of(1), pi: 0, dim: first.dim, parts: [] }, name = unitText((cat === 'Torque' ? first : si).parts)
  out.asked = `\\text{Units of ${cat.toLowerCase()}}`; out.answer = `\\left[\\text{${cat.toLowerCase()}}\\right]=${dimTex(first.dim)}`; out.say = `${all.length} units measure this. The usual SI unit is ${name || '1'}${dimText(first.dim) !== name ? `, which is ${dimText(first.dim)} in base units` : ''}.`
  out.facts = [{ name: 'SI unit', value: name }, { name: 'In base units', value: dimText(first.dim) }]
  out.tables = [table(`Units of ${cat.toLowerCase()}`, ['Unit', 'Name', `Size in ${name}`], all.map(u => [unitText(u.parts), unitWords(u.parts), u.off ? `(x + ${say(u.off.toNumber(), 6)}) · ${say(u.k.toNumber(), 8)}` : say(numeric(convertExpr(num(1), u, base)), 12)]))]
  return out
}
