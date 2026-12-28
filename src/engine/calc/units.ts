import { type Expr, freeSyms, isFn, isNum, mapChildren, mul, neg, num, type Of, sym, add } from '../ast'
import { MathError, trace } from '../errors'
import { approx } from '../evalnum'
import { type Form, formatDec, present, resolve, type Result, type Scope, type Shown, toStore } from '../evaluate'
import { FUNCTIONS } from '../functions'
import { fits, Quantities } from '../measure/quantity'
import { PHYSICAL } from '../constants'
import { D, qToDec } from '../numeric'
import { toLatex, toText } from '../print'
import { Q, Q1 } from '../rational'
import { dimEq, engineering, fromSI, isNone, likeUnits, NONE, type Part, siUnit, toSI, tryUnit, type Unit, unitMul, unitPow, unitTex, unitText, convertExpr } from '../units'
import { rules, simplify } from '../simplify'

/** Quantities with units on the line of the calculator: 5_km + 300_m. A unit is a letter whose name starts with an underscore. */
export const isUnit = (name: string) => name[0] === '_'
rules.qty = () => undefined
FUNCTIONS.convert = { n: [2, 2], cat: 'Units', doc: 'Changes a quantity to another unit. 5_km -> _mi does the same', eg: 'convert(60_km/h, _m/s)', soft: true }
const CONSTANTS = PHYSICAL.map(c => c.id), IDS = new Map(PHYSICAL.map(c => [c.id, c]))
const read = (name: string): Unit => tryUnit(name.slice(1)) ?? (() => { throw new MathError(`"${name.slice(1)}" is not a unit that is known here`, 'syntax') })()
const kelvin = (u: Unit) => ({ ...u, off: undefined })
const unitsIn = (e: Expr): string[] => { const out: string[] = [], go = (x: Expr): Expr => { if (x.k === 'sym' && isUnit(x.name) && !out.includes(x.name)) out.push(x.name); return mapChildren(x, go) }; go(e); return out }
const temperature = (e: Of<'fn'>): boolean => !!read((e.a[1] as Of<'sym'>).name).off
/** {1, 2}_km is {1_km, 2_km}. */
const spread = (e: Expr): Expr => (isFn(e, 'qty') && e.a[0].k === 'list' ? { k: 'list', a: e.a[0].a.map(x => ({ ...e, a: [x, e.a[1]] })) } : e)
/** Readings in °C and °F become kelvin, and every other quantity a product. */
function open(e: Expr, seen: { readings: number }): Expr {
  const go = (x: Expr) => open(x, seen)
  if (e.k === 'neg' && isFn(e.x, 'qty') && temperature(e.x)) return go({ ...e.x, a: [neg(e.x.a[0]), e.x.a[1]] })
  if (e.k === 'add') return add(...e.a.map((x, i) => (i && x.k === 'neg' ? neg(go(x.x)) : go(x))))
  if (e.k === 'fn' && e.name === 'convert') return go(e.a[0])
  // Sums and means of a list of quantities, which the units can follow one by one
  const l = e.k === 'fn' && e.a.length === 1 ? spread(e.a[0]) : null
  if (e.k === 'fn' && l?.k === 'list' && l.a.length && ['sum', 'mean', 'min', 'max'].includes(e.name)) { const a = l.a.map(go); return e.name === 'sum' ? add(...a) : e.name === 'mean' ? mul(num(1, a.length), add(...a)) : { ...e, a } }
  if (e.k !== 'fn' || e.name !== 'qty') return mapChildren(e, go)
  const [v, u] = e.a as [Expr, Of<'sym'>], unit = read(u.name)
  if (!unit.off) return mul(go(v), u)
  seen.readings++; return mul(toSI(go(v), unit), sym('_K'))
}
/** Parts that measure the same thing are written with the first of them: ft·in as ft². */
function tidy(u: Unit): Unit {
  const parts: Part[] = []
  for (const p of u.parts) { const d = tryUnit(p.s)?.dim, hit = d && parts.find(q => { const o = tryUnit(q.s); return !!o && dimEq(o.dim, d) }); if (hit) hit.e = hit.e.add(p.e); else parts.push({ ...p }) }
  return build(parts.filter(p => !p.e.isZero()))
}
const build = (parts: Part[]): Unit => parts.reduce((r: Unit, p) => unitMul(r, unitPow({ ...kelvin(read(`_${p.s}`)) }, p.e)), { k: Q1, pi: 0, dim: NONE, parts: [] })
/** The unit that follows from the units that were written. */
function natural(e: Expr, q: Quantities): Unit | null {
  const go = (x: Expr) => natural(x, q), one = (): Unit => ({ k: Q1, pi: 0, dim: NONE, parts: [] })
  switch (e.k) {
    case 'sym': return q.known(e.name)?.unit ? kelvin(q.known(e.name)!.unit!) : one()
    case 'num': case 'dec': return one()
    case 'neg': return go(e.x)
    case 'add': return e.a.map(go).find(u => u?.parts.length) ?? one()
    case 'mul': return e.a.map(go).reduce((a, b) => (a && b ? unitMul(a, b) : null))
    case 'div': { const a = go(e.n), b = go(e.d); return a && b ? unitMul(a, b, -1) : null }
    case 'pow': { const b = go(e.b); if (!b?.parts.length) return b; const v = q.value(e.e); return isNum(v) ? unitPow(tidy(b), v.v) : null }
    case 'fn': return ['sqrt', 'cbrt'].includes(e.name) ? (u => u && unitPow(tidy(u), Q.of(1, e.name === 'sqrt' ? 2 : 3)))(go(e.a[0])) : ['abs', 'min', 'max', 'round'].includes(e.name) ? go(e.a[0]) : null
    default: return null
  }
}
const calm = <T,>(f: () => T): T | null => { try { return f() } catch (e) { if (e instanceof MathError) return null; throw e } }
const size = (e: Expr) => Math.abs(approx(e, 18).re.toNumber())
/** A number with its unit, as a decimal where that is the whole value. */
function write(v: Expr, u: Unit, s: Scope): Shown & { whole: boolean } {
  const z = approx(v, s.settings.digits + 6), t = unitText(u.parts), n = formatDec(z.re, s.settings), whole = isNum(v) && qToDec(v.v).eq(new D(n.text)) && v.v.d % 3n !== 0n
  return { text: `${n.text} ${t}`, latex: `${n.latex}\\,\\relax{${unitTex(u.parts)}}`, whole: whole || isNum(v) && v.v.isInt() && n.text === v.v.toString() }
}
const store = (v: Expr, u: Unit) => `${toStore({ k: 'fn', name: 'qty', a: [v, sym(`_${unitText(u.parts)}`)] })}`

/** The answer when the input holds units, otherwise null. */
export function evaluateUnits(raw: Expr, input: Shown, s: Scope): Result | null {
  const first = resolve(raw, s)
  if (!unitsIn(first).length) return null
  const wanted = isFn(raw, 'convert') && raw.a[1].k === 'sym' && isUnit(raw.a[1].name) ? raw.a[1].name : null
  // The constants of physics keep their units here
  const full = spread(wanted ? (resolve(raw, s, CONSTANTS) as Of<'fn'>).a[0] : resolve(raw, s, CONSTANTS))
  if (full.k === 'list') { const all = full.a.map(e => evaluateUnits(wanted ? { k: 'fn', name: 'convert', a: [e, sym(wanted)] } : e, input, s) ?? present(simplify(resolve(e, s)), input, s)); return { ...all[0], kind: 'list', forms: [], approx: null, status: all.some(r => r.status !== 'exact') ? 'approximate' : 'exact', main: { text: `{${all.map(r => r.main.text).join(', ')}}`, latex: `\\left\\{${all.map(r => r.main.latex).join(',\\;')}\\right\\}` }, store: `{${all.map(r => r.store).join(', ')}}`, notes: [...new Set(all.flatMap(r => r.notes))] } }
  const seen = { readings: 0 }, e = open(full, seen), q = new Quantities(s), written = unitsIn(full)
  for (const n of unitsIn(e)) { const u = kelvin(read(n)); q.letters.set(n, { v: toSI(num(1), u), d: u.dim, unit: u, text: unitText(u.parts), tex: unitTex(u.parts) }) }
  const letters = [...freeSyms(e)].filter(n => !isUnit(n) && !IDS.has(n))
  if (letters.length) throw new MathError(`${letters.join(' and ')} ${letters.length > 1 ? 'have' : 'has'} no value yet. Store one first, such as ${letters[0]} := 5_m`)
  if (seen.readings && !(isFn(full, 'qty') || full.k === 'neg')) trace.notes.add('A temperature in °C or °F is a reading, so it is changed to kelvin first. Write a difference of temperatures in K')
  if (e.k === 'rel' || isFn(e, 'and') || isFn(e, 'or')) { q.form(e); return present(q.value(e), input, s) }
  const d = q.dim(e), v = q.value(e)
  if ([...freeSyms(v)].length) throw new MathError('This is not a single quantity', 'unsupported')
  if (!approx(v, 18).im.isZero()) throw new MathError('A quantity with a unit must be a real number')
  const nat = calm(() => { const u = natural(e, q); return u && tidy(u) }), own = written.map(read), angle = !d[7].isZero(), target = wanted ? read(wanted) : null
  if (!target && isNone(d) && !(angle && nat?.parts.length === 1)) return present(v, input, s)
  let u: Unit, x: Expr
  if (target) {
    const si = siUnit(d); x = convertExpr(v, si, target); u = target
  } else {
    const si = siUnit(d), named = si.parts.length === 1 && si.parts[0].e.isOne(), good = (w: Unit | null | undefined): w is Unit => !!w && fits(w, d) && w.parts.length > 0 && w.parts.every(p => p.e.isInt())
    const reading = own.find(w => w.off), offset = reading && seen.readings === 1 && fits(reading, d) ? reading : null
    u = offset ?? (good(nat) && (nat.parts.length === 1 || !named) && nat.parts.length < 4 ? nat : own.find(w => good(w) && !w.off) ?? si)
    if (u === si && named) { const n = size(v), g = n >= 1000 || n < 0.1 ? engineering(approx(v, 18).re.toNumber(), si) : null; if (g) u = g.u }
    x = fromSI(v, u)
  }
  const shown = write(x, u, s), forms: Form[] = [], put = (label: string, w: Unit) => { const f = write(fromSI(v, w), w, s); if (f.latex !== shown.latex && !forms.some(p => p.latex === f.latex)) forms.push({ label, text: f.text, latex: f.latex }) }
  if (!shown.whole && toLatex(x).length < 80 && x.k !== 'dec') forms.push({ label: 'Exact', text: `${toText(x)} ${unitText(u.parts)}`, latex: `${toLatex(x)}\\,\\relax{${unitTex(u.parts)}}` })
  put('SI unit', siUnit(d))
  if (good2(nat, d)) put('Units as written', nat!)
  const n = size(v), near = (w: Unit) => { const k = Math.abs(Math.log10(size(fromSI(v, { ...w, off: undefined })) || 1) - 1); return k }
  if (n) for (const w of likeUnits(d).filter(w => !w.off || /^°[CF]$/.test(unitText(w.parts))).sort((a, b) => near(a) - near(b)).slice(0, 6)) put('Other unit', w)
  const measured = own.some(w => w.measured) || [...freeSyms(e)].some(n => IDS.get(n)?.u)
  return { kind: 'number', input, main: { text: shown.text, latex: shown.latex }, approx: null, status: trace.numerical ? 'numerical' : shown.whole && !measured && x.k !== 'dec' ? 'exact' : 'approximate', forms, notes: [...trace.notes], store: store(x, u), free: [] }
}
/** 5_km -> m changes the unit, because m measures the same thing. 5_km -> x stores the value in x. */
export function convertTo(value: Expr, name: string, s: Scope): Result | null {
  if (!tryUnit(name)) return null
  const e: Expr = { k: 'fn', name: 'convert', a: [value, sym(`_${name}`)] }, notes = [...trace.notes]
  const r = calm(() => evaluateUnits(e, { text: toText(e), latex: toLatex(e) }, s)); if (!r) { trace.notes.clear(); notes.forEach(n => trace.notes.add(n)) }
  return r
}
const good2 = (u: Unit | null, d: Unit['dim']) => !!u && u.parts.length > 0 && u.parts.every(p => p.e.isInt()) && fits(u, d)
const PLAIN = /(?<![A-Za-z_\d.])\d+(?:\.\d+)?\s*\*?\s*(k\*m|c\*m|m\*m|k\*g|m\*p\*h|m\*L|k\*W|k\*P\*a|M\*P\*a)(?![A-Za-z_*])/
/** A hint for letters that look like a unit, such as 5 km. */
export const unitNote = (text: string): string | null => { const m = PLAIN.exec(text); return m ? `Letters are multiplied here. For the unit ${m[1].replace(/\*/g, '')}, write an underscore before it, as in 5_${m[1].replace(/\*/g, '')}` : null }
