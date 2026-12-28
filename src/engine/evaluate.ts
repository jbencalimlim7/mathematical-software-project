import { MathError, trace } from './errors'
import { FUNCTIONS, reserved } from './functions'
import { PHYSICAL } from './constants'
import { latexToText, looksLikeLatex } from './latexInput'
import { parse } from './parser'
import { D, type Dec, decToQ, guessRational, qToDec, withPrec } from './numeric'
import { approx, hasNumericForm, truth } from './evalnum'
import { decText, recurring, toLatex, toText } from './print'
import { Q, factorInt } from './rational'
import { fn_, mul_, parts, pow_, rules, simplify, sub_ } from './simplify'
import {
  BINDERS, type Expr, HALF, type Of, PI, ZERO, contains, dec, fn, freeSyms, isConst, isFn, isInt, isNum, isSym, list, mapChildren, num, subst, sym,
} from './ast'
import './calculus'
import './apart'
import './limits'
import './infsum'
import './solve'
import './stats'
import './statfns'
import './linalg/index'
import './calc/lists'
import './calc/special'
import './calc/whole'
import './calc/algebra'
import './calc/linear'
import './calc/everyday'
import { convertTo, evaluateUnits, isUnit, unitNote } from './calc/units'
import { dsolve, inBase, looksLike } from './calc/extra'

export type AngleMode = 'deg' | 'rad' | 'grad'
export interface Settings {
  angle: AngleMode
  /** Significant digits shown for decimals. */
  digits: number
  notation: 'norm' | 'fix' | 'sci' | 'eng'
  /** Decimal places for fix; significant digits for sci. */
  places: number
  complexForm: 'rect' | 'polar'
}
export const DEFAULT_SETTINGS: Settings = { angle: 'rad', digits: 12, notation: 'norm', places: 4, complexForm: 'rect' }
/** Variables and functions are stored as calculator text, so a session is plain JSON. */
export interface Scope { vars: Record<string, string>; fns: Record<string, { params: string[]; body: string }>; settings: Settings }
export const emptyScope = (): Scope => ({ vars: {}, fns: {}, settings: { ...DEFAULT_SETTINGS } })

const PHYS = new Map(PHYSICAL.map(c => [c.id, num(Q.parse(c.value))]))
export const names = (s: Scope) => ({ vars: [...Object.keys(s.vars), ...PHYS.keys(), 'Ans', 'PreAns'], fns: Object.keys(s.fns) })

/** Keeps the "approximate" mark when a value is written as text. */
rules.approx = x => { if (isNum(x)) return dec(qToDec(x.v)); return isConst(x) && hasNumericForm(x) ? complexDec(x) : x }
FUNCTIONS.approx = { n: [1, 1], cat: 'Conversion', doc: 'Decimal value of an exact expression', eg: 'approx(sqrt(2))', num: z => z, js: x => x }
const complexDec = (e: Expr): Expr => { const z = approx(e, 30); return z.im.isZero() ? dec(z.re) : { k: 'add', a: [dec(z.re), { k: 'mul', a: [dec(z.im), sym('i')] }] } }
export const toStore = (e: Expr): string => toText(((): Expr => { const go = (x: Expr): Expr => (x.k === 'dec' ? fn('approx', num(decToQ(x.v))) : mapChildren(x, go)); return go(e) })())

rules.tofraction = (x, max = num(100000)) => {
  if (isNum(x)) return x
  const v = isConst(x) ? approx(x, 17) : null
  if (!v?.im.isZero() || !isInt(max)) throw new MathError('tofraction needs a real number')
  const limit = Number(max.v.n)
  let [h0, k0, h1, k1] = [0n, 1n, 1n, 0n], y = v.re
  for (let i = 0; i < 60; i++) {
    const a = BigInt(y.floor().toFixed(0)), h2 = a * h1 + h0, k2 = a * k1 + k0
    if (k2 > BigInt(limit)) break
    ;[h0, k0, h1, k1] = [h1, k1, h2, k2]
    const f = y.minus(y.floor())
    if (f.lt('1e-15')) break
    y = new D(1).div(f)
  }
  trace.notes.add('Nearest fraction by continued fractions; it is not exactly equal')
  return num(new Q(h1, k1))
}

// ------------------------------------------------------------------ resolve

const perRadian: Record<AngleMode, Expr> = { rad: num(1), deg: mul_(num(180), pow_(PI, -1)), grad: mul_(num(200), pow_(PI, -1)) }
const toRad = (x: Expr, m: AngleMode): Expr => (m === 'rad' ? x : mul_(x, pow_(perRadian[m], -1)))
const fromRad = (x: Expr, m: AngleMode): Expr => (m === 'rad' ? x : { k: 'mul', a: [x, perRadian[m]] })

const parsed = new Map<string, Expr>()
export function parseIn(src: string, s: Scope): Expr {
  const n = names(s), k = `${src}\u0000${n.vars.length}:${Object.keys(s.vars)}|${n.fns}`
  let e = parsed.get(k)
  if (!e) { e = parse(src, n); if (parsed.size > 500) parsed.clear(); parsed.set(k, e) }
  return e
}
/**
 * Substitutes variables and user functions, and converts angles to radians.
 * It runs once per input; everything after it is independent of the angle mode.
 */
export function resolve(e: Expr, s: Scope, bound: readonly string[] = [], depth = 0): Expr {
  if (depth > 40) throw new MathError('A variable or function is defined in terms of itself')
  const m = s.settings.angle, go = (x: Expr) => resolve(x, s, bound, depth)
  if (e.k === 'sym') {
    if (bound.includes(e.name)) return e
    if (Object.hasOwn(s.vars, e.name)) return resolve(parseIn(s.vars[e.name], { ...s, vars: Object.fromEntries(Object.entries(s.vars).filter(([k]) => k !== e.name)) }), { ...s, settings: { ...s.settings, angle: 'rad' } }, bound, depth + 1)
    if (PHYS.has(e.name)) return PHYS.get(e.name)!
    if (e.name === 'Ans' || e.name === 'PreAns') return ZERO
    if (e.name === 'phi') return mul_(HALF, { k: 'add', a: [num(1), pow_(num(5), HALF)] })
    return e
  }
  if (e.k === 'assign') return { ...e, value: resolve(e.value, s, [...bound, ...(e.params ?? [])], depth) }
  if (e.k !== 'fn') return mapChildren(e, go)
  const f = Object.hasOwn(s.fns, e.name) ? s.fns[e.name] : null
  if (f) {
    if (e.a.length !== f.params.length) throw new MathError(`${e.name} takes ${f.params.length} argument${f.params.length > 1 ? 's' : ''}, but got ${e.a.length}`)
    const body = resolve(parseIn(f.body, s), s, f.params, depth + 1)
    return subst(body, new Map(f.params.map((p, i) => [p, go(e.a[i])])))
  }
  if (BINDERS.has(e.name) && e.a.length > 1) {
    const v = e.a[1], inner = v.k === 'sym' ? [...bound, v.name] : v.k === 'list' ? [...bound, ...v.a.flatMap(x => (x.k === 'sym' ? [x.name] : []))] : bound
    return { ...e, a: e.a.map((x, i) => (i < 2 ? resolve(x, s, inner, depth) : go(x))) }
  }
  const a = e.a.map(go)
  switch (e.name) {
    case 'degrees': return m === 'deg' ? a[0] : { k: 'mul', a: [a[0], m === 'rad' ? mul_(PI, num(1, 180)) : num(10, 9)] }
    case 'radians': return fromRad(a[0], m)
    case 'gradians': return m === 'grad' ? a[0] : { k: 'mul', a: [a[0], m === 'rad' ? mul_(PI, num(1, 200)) : num(9, 10)] }
    case 'polar': return fn('polar', a[0], toRad(a[1], m))
    case 'cis': return fn('cis', toRad(a[0], m))
    case 'angle': return fromRad(fn('angle', ...a), m)
    case 'pol': return list([fn('abs', { k: 'add', a: [a[0], { k: 'mul', a: [sym('i'), a[1]] }] }), fromRad(fn('atan2', a[1], a[0]), m)])
    case 'rec': return list([{ k: 'mul', a: [a[0], fn('cos', toRad(a[1], m))] }, { k: 'mul', a: [a[0], fn('sin', toRad(a[1], m))] }])
  }
  const kind = FUNCTIONS[e.name]?.angle
  if (!FUNCTIONS[e.name] && !rules[e.name]) throw new MathError(`${e.name} is not defined`)
  // A quantity such as 30_° already says what it is
  if (kind === 'in') return fn(e.name, ...a.map(x => (contains(x, q => q.k === 'sym' && isUnit(q.name)) ? x : toRad(x, m))))
  if (kind === 'out') return fromRad(fn(e.name, ...a), m)
  return { ...e, a }
}

// ------------------------------------------------------------------ numbers

export interface Shown { text: string; latex: string }
const trimZeros = (s: string) => (s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s)
export function formatDec(x: Dec, s: Settings): Shown {
  if (x.isZero()) return { text: s.notation === 'fix' && s.places ? `0.${'0'.repeat(s.places)}` : '0', latex: s.notation === 'fix' && s.places ? `0.${'0'.repeat(s.places)}` : '0' }
  const pow = (m: string, e: number): Shown => (e ? { text: `${m}e${e}`, latex: `${m}\\times 10^{${e}}` } : { text: m, latex: m })
  return withPrec(Math.max(60, s.digits + 10), () => {
    if (s.notation === 'fix' && x.e < 40) { const t = x.toFixed(s.places); return { text: t, latex: t } }
    if (s.notation === 'sci') { const r = x.toSignificantDigits(Math.max(1, s.places)); return pow(r.div(new D(10).pow(r.e)).toFixed(Math.max(0, s.places - 1)), r.e) }
    const r = x.toSignificantDigits(s.digits)
    if (s.notation === 'eng') { const e = Math.floor(r.e / 3) * 3; return pow(trimZeros(r.div(new D(10).pow(e)).toFixed()), e) }
    if (r.e >= Math.max(10, s.digits) || r.e < -4) return pow(trimZeros(r.div(new D(10).pow(r.e)).toFixed()), r.e)
    const t = r.toFixed()
    return { text: t, latex: t }
  })
}
const degreesOf = (rad: Dec, m: AngleMode) => (m === 'rad' ? rad : rad.times(m === 'deg' ? 180 : 200).div(D.acos(-1)))
const unitMark = (m: AngleMode) => (m === 'deg' ? '^{\\circ}' : m === 'grad' ? '^{\\mathrm g}' : '')
export function formatNumber(e: Expr, s: Settings): Shown {
  const z = approx(e, Math.max(s.digits, s.notation === 'fix' ? s.places + 12 : 0) + 3)
  if (z.im.isZero()) return formatDec(z.re, s)
  if (s.complexForm === 'polar') { const r = formatDec(z.abs(), s), t = formatDec(degreesOf(z.arg(), s.angle), s); return { text: `${r.text}∠${t.text}`, latex: `${r.latex}\\angle ${t.latex}${unitMark(s.angle)}` } }
  const a = formatDec(z.re, s), b = formatDec(z.im.abs(), s), one = b.text === '1', sign = z.im.lt(0) ? '-' : z.re.isZero() ? '' : '+'
  const re = z.re.isZero() ? { text: '', latex: '' } : a
  return { text: `${re.text}${sign}${one ? '' : `${b.text}*`}i`, latex: `${re.latex}${sign}${one ? '' : b.latex}i` }
}
export function formatApprox(e: Expr, s: Settings): Shown | null {
  switch (e.k) {
    case 'mat': { const r = e.rows.map(x => x.map(y => formatApprox(y, s))); if (r.some(x => x.some(y => !y))) return null; return { text: `[${r.map(x => x.map(y => y!.text).join(', ')).join('; ')}]`, latex: `\\begin{bmatrix}${r.map(x => x.map(y => y!.latex).join('&')).join('\\\\')}\\end{bmatrix}` } }
    case 'list': { const r = e.a.map(y => formatApprox(y, s)); if (r.some(y => !y)) return null; return { text: `{${r.map(y => y!.text).join(', ')}}`, latex: `\\left\\{${r.map(y => y!.latex).join(',\\;')}\\right\\}` } }
    case 'rel': { const l = isSym(e.l) ? { text: e.l.name, latex: toLatex(e.l) } : formatApprox(e.l, s), r = isSym(e.r) && !isConst(e.r) ? { text: e.r.name, latex: toLatex(e.r) } : formatApprox(e.r, s); return l && r ? { text: `${l.text} ${e.op} ${r.text}`, latex: `${l.latex}${{ '=': '=', '<': '<', '>': '>', '<=': '\\le ', '>=': '\\ge ', '!=': '\\ne ' }[e.op]}${r.latex}` } : null }
    case 'fn': if (e.name === 'and' || e.name === 'or') { const r = e.a.map(y => formatApprox(y, s)); return r.every(Boolean) ? { text: r.map(y => y!.text).join(` ${e.name} `), latex: r.map(y => y!.latex).join(`\\;\\text{${e.name}}\\;`) } : null }
  }
  if (!isConst(e) || !hasNumericForm(e) || isSym(e, 'inf') || contains(e, x => isSym(x, 'inf'))) return null
  try { return formatNumber(e, s) } catch { return null }
}

// ------------------------------------------------------------------ results

export interface Form extends Shown { label: string }
export interface Result {
  kind: 'number' | 'expression' | 'matrix' | 'list' | 'relation' | 'definition'
  /** The input as it was understood. */
  input: Shown
  /** What to show first. */
  main: Shown
  /** Decimal value, when it differs from `main`. */
  approx: Shown | null
  status: 'exact' | 'approximate' | 'numerical'
  forms: Form[]
  notes: string[]
  /** Text that reproduces the value, for Ans and for variables. */
  store: string
  assign?: { name: string; params: string[] | null; text: string }
  /** Free variables, so that the interface can offer to graph or solve. */
  free: string[]
}
const SHORT = 600

function numberForms(e: Expr, s: Settings): Form[] {
  const out: Form[] = [], put = (label: string, f: Shown | null) => { if (f) out.push({ label, ...f }) }
  const z = approx(e, Math.max(30, s.digits + 3))
  if (!z.im.isZero()) {
    put('Polar', formatNumber(e, { ...s, complexForm: 'polar' }))
    const r = formatDec(z.abs(), s), t = formatDec(z.arg(), s)
    put('Exponential', { text: `${r.text}*e^(${t.text}*i)`, latex: `${r.latex}\\,e^{${t.latex}\\,i}` })
    put('Rectangular', formatNumber(e, { ...s, complexForm: 'rect' }))
    const p = parts(e)
    if (p) put('Modulus', { text: toText(fn_('abs', e)), latex: toLatex(fn_('abs', e)) })
    return out
  }
  if (isNum(e)) {
    const q = e.v
    if (!q.isInt()) {
      const a = q.abs(), w = a.floor(), f = a.sub(new Q(w))
      if (a.d < 10n ** 12n) {
        put('Fraction', { text: q.toString(), latex: toLatex(e) })
        if (w > 0n) put('Mixed number', { text: `${q.sign() < 0 ? '-' : ''}${w} ${f}`, latex: `${q.sign() < 0 ? '-' : ''}${w}\\tfrac{${f.n}}{${f.d}}` })
      }
      if (a.d < 10n ** 9n) put('Recurring decimal', recurring(q))
      put('Percent', { text: `${formatDec(qToDec(q.mul(Q.of(100))), s).text}%`, latex: `${formatDec(qToDec(q.mul(Q.of(100))), s).latex}\\%` })
    } else if (q.n !== 0n) {
      const n = q.n < 0n ? -q.n : q.n
      if (n > 3n && n < 10n ** 18n) { const { factors, complete } = factorInt(n); if (complete && (factors.size > 1 || [...factors.values()][0] > 1)) { const t = fn_('factorint', e); put('Prime factors', { text: toText(t), latex: toLatex(t) }) } }
      if (n < 2n ** 64n) { const g = q.n < 0n ? '-' : ''; put('Hexadecimal', { text: `${g}0x${n.toString(16).toUpperCase()}`, latex: `${g}\\mathtt{${n.toString(16).toUpperCase()}}_{16}` }); put('Binary', { text: `${g}0b${n.toString(2)}`, latex: `${g}\\mathtt{${n.toString(2)}}_{2}` }); put('Octal', { text: `${g}0o${n.toString(8)}`, latex: `${g}\\mathtt{${n.toString(8)}}_{8}` }) }
    }
  }
  if (z.re.isZero()) return out
  if (z.re.abs().gte(1000) || z.re.abs().lt(0.01)) put('Scientific', formatDec(z.re, { ...s, notation: 'sci', places: Math.min(s.digits, 10) }))
  put('Engineering', formatDec(z.re, { ...s, notation: 'eng' }))
  if (z.re.abs().lt(1e6) && !(isNum(e) && e.v.isInt())) {
    const total = z.re.abs().times(3600).toDecimalPlaces(2), d = total.div(3600).floor(), m = total.minus(d.times(3600)).div(60).floor(), sec = total.minus(d.times(3600)).minus(m.times(60)), g = z.re.lt(0) ? '-' : ''
    put('Degrees, minutes, seconds', { text: `${g}${d}°${m}'${sec}"`, latex: `${g}${d}^{\\circ}${m}'${sec}''` })
  }
  return out
}
const clip = (f: Shown, alt: Shown | null): Shown => (f.latex.length > SHORT && alt ? alt : f)

/** Reads LaTeX or calculator syntax. */
export function readInput(src: string, s: Scope): Expr {
  if (src.length > 20000) throw new MathError('This input is too long', 'limit')
  return parseIn(looksLikeLatex(src) ? latexToText(src) : src, s)
}
/** Evaluates one input. This is the entry point for the calculator and for natural language. */
export function evaluate(src: string, s: Scope): Result {
  trace.reset()
  const ode = dsolve(src, s)
  if (ode) return ode
  let raw = readInput(src, s)
  const input = { text: toText(raw), latex: toLatex(raw) }
  // a = 5 stores a value when the right side has one; y = x^2 stays an equation.
  if (raw.k === 'rel' && raw.op === '=' && isSym(raw.l) && !['e', 'i', 'pi'].includes(raw.l.name)) {
    const r = resolve(raw.r, s)
    if (![...freeSyms(r)].some(v => !isUnit(v))) raw = { k: 'assign', name: raw.l.name, params: null, value: raw.r }
  }
  if (raw.k === 'assign') return define(raw, input, s)
  const u = evaluateUnits(raw, input, s)
  if (u) return u
  const e = simplify(resolve(raw, s))
  if (isFn(raw, 'tobase')) return inBase(present(e, input, s), e, simplify(resolve(raw.a[1], s)))
  const r = present(e, input, s)
  if (r.free.length) { const n = unitNote(input.text); if (n) r.notes.push(n) }
  return r
}
function define(a: Of<'assign'>, input: Shown, s: Scope): Result {
  if (['e', 'i', 'pi', 'inf', 'Ans', 'PreAns'].includes(a.name) || PHYS.has(a.name)) throw new MathError(`${a.name} is a built-in constant, so it cannot be redefined`)
  if (reserved(a.name)) throw new MathError(`${a.name} is a built-in function, so the name cannot be reused`)
  if (a.params) {
    const body = toText(a.value), next: Scope = { ...s, fns: { ...s.fns, [a.name]: { params: [...a.params], body } } }
    if (contains(a.value, x => isFn(x, a.name))) throw new MathError('A function cannot be defined in terms of itself')
    const free = [...freeSyms(resolve(parseIn(body, next), next, a.params))].filter(v => !a.params!.includes(v) && !isUnit(v))
    return { kind: 'definition', input, main: { text: toText(a), latex: toLatex(a) }, approx: null, status: 'exact', forms: [], notes: free.length ? [`${free.join(', ')} ${free.length > 1 ? 'have' : 'has'} no value yet`] : [], store: body, assign: { name: a.name, params: [...a.params], text: body }, free: [...a.params] }
  }
  const u = evaluateUnits(a.value, input, s), to = u && a.arrow && !Object.hasOwn(s.vars, a.name) ? convertTo(a.value, a.name, s) : null
  if (to) return to
  if (u) return { ...u, assign: { name: a.name, params: null, text: u.store } }
  const v = simplify(resolve(a.value, s))
  if (freeSyms(v).has(a.name)) throw new MathError(`${a.name} cannot be defined in terms of itself, because it has no value yet`)
  const r = present(v, input, s)
  return { ...r, assign: { name: a.name, params: null, text: toStore(v) } }
}
export function present(e: Expr, input: Shown, s: Scope): Result {
  const st = s.settings, free = [...freeSyms(e)], approximate = contains(e, x => x.k === 'dec')
  const exact: Shown = { text: toText(e), latex: toLatex(e) }, ap = formatApprox(e, st)
  const status = trace.numerical ? 'numerical' : approximate ? 'approximate' : 'exact'
  const base = { input, forms: [] as Form[], store: toStore(e), free, status: status as Result['status'] }
  const both = (): Pick<Result, 'main' | 'approx'> => {
    if (!ap) return { main: exact, approx: null }
    if (approximate) return { main: ap, approx: null }
    const m = clip(exact, ap)
    return { main: m, approx: m.latex === ap.latex ? null : ap }
  }
  const done = (kind: Result['kind'], more: Partial<Result> = {}): Result => ({ kind, ...both(), ...base, notes: [...trace.notes], ...more })
  if (e.k === 'mat') return done('matrix')
  if (e.k === 'list') return done('list')
  if (e.k === 'rel' || isFn(e, 'and') || isFn(e, 'or')) {
    if (!free.length) {
      const t = (() => { try { return withPrec(approximate ? 17 : 50, () => truth(e)) } catch { return null } })()
      if (t !== null) return done('relation', { main: { text: t ? 'true' : 'false', latex: `\\text{${t ? 'true' : 'false'}}` }, approx: null })
    }
    return done('relation')
  }
  if (free.length) return done('expression')
  if (!ap && contains(e, x => isSym(x, 'inf'))) return done('number')
  if (!ap) approx(e, st.digits) // reports why there is no value
  const r = done('number')
  if (exact.latex.length > SHORT && r.main !== exact && !approximate) { r.status = 'approximate'; r.notes.push(isNum(e) && e.v.isInt() ? `The exact value has ${(e.v.n < 0n ? -e.v.n : e.v.n).toString().length} digits. Copy the exact form to see them all.` : 'The exact form is too long to display') }
  try { r.forms = [...(approximate ? looksLike(e) : []), ...numberForms(e, st)] } catch (err) { if (!(err instanceof MathError)) throw err }
  return r
}
/** Expression ready for compileReal: `vars` stay free, everything else is substituted. */
export function prepare(src: string, vars: readonly string[], s: Scope): Expr {
  return resolve(readInput(src, s), s, vars)
}
export { decText, guessRational, isFn, sub_ }
