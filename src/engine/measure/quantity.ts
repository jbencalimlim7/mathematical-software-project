import { CONSTANT_NAMES, contains, type Expr, freeSyms, isNum, isSym, isZero, num, subst } from '../ast'
import { PHYSICAL } from '../constants'
import { MathError } from '../errors'
import { approx } from '../evalnum'
import { names, resolve, type Scope } from '../evaluate'
import { FUNCTIONS } from '../functions'
import { decToQ } from '../numeric'
import { parse } from '../parser'
import { toLatex, toText } from '../print'
import { Q, Q0, Q1 } from '../rational'
import { simplify } from '../simplify'
import { baseParts, BASE, describe, type Dim, dimEq, dimMul, dimPow, isNone, kindNamed, NONE, parseUnit, tidyUnit, toSI, tryUnit, type Unit, unitAt, unitTex, unitText } from '../units'

/** Formulas in which numbers carry units. Everything is calculated in SI units, and the dimensions are followed beside it. */
const RAD = BASE.indexOf('rad')
/** A dimension that can still hold letters whose unit is not known: d plus the sum of u. */
export interface Form { d: Dim; u: Map<string, Q>; /** Zero has every dimension. */ any?: boolean }
export interface Known { /** The value in SI units, or none when only the unit is given. */ v?: Expr; d: Dim; unit?: Unit; tex: string; text: string }
const flat = (d: Dim): Form => ({ d, u: new Map() })
const PURE = flat(NONE)
const join = (a: Form, b: Form, k = Q1): Form => { const u = new Map(a.u); for (const [n, c] of b.u) { const v = (u.get(n) ?? Q0).add(c.mul(k)); if (v.isZero()) u.delete(n); else u.set(n, v) } return { d: dimMul(a.d, b.d, k), u } }
const scale = (a: Form, k: Q): Form => ({ d: dimPow(a.d, k), u: new Map(k.isZero() ? [] : [...a.u].map(([n, c]): [string, Q] => [n, c.mul(k)])) })
export const dimText = (d: Dim) => unitText(baseParts(d)) || '1'
export const dimTex = (d: Dim) => unitTex(baseParts(d)) || '1'
/** A dimension in words with its units: force (kg·m/s²). */
export const dimSay = (d: Dim) => { const n = describe({ k: Q1, pi: 0, dim: d, parts: [] }), t = dimText(d); return isNone(d) ? 'a pure number' : n === t ? t : `${n} (${t})` }

/** A clash of dimensions, with the two parts that do not fit. */
export class Clash extends MathError { constructor(message: string, readonly a: string, readonly b: string) { super(message, 'dimension') } }

const LETTER = String.raw`[A-Za-zα-ωΑ-Ω][A-Za-z0-9_α-ωΑ-Ω]*`
const GREEKS: Record<string, string> = { α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'epsilon', θ: 'theta', λ: 'lambda', μ: 'mu', ρ: 'rho', σ: 'sigma', τ: 'tau', φ: 'varphi', ω: 'omega', η: 'eta', ν: 'nu' }
const latin = (s: string) => s.replace(/[αβγδεθλμρστφωην]/g, c => GREEKS[c])
/** Lines such as 1 smoot = 1.7018 m. */
export function ownUnits(text: string): Map<string, Unit> {
  const out = new Map<string, Unit>()
  for (const l of text.split(/[\n;]/).map(x => x.trim()).filter(Boolean)) {
    const m = /^(?:1\s+)?([A-Za-z][A-Za-z_]*)\s*=\s*(-?\d+(?:\.\d+)?(?:e[-+]?\d+)?)\s*(.*)$/i.exec(l)
    if (!m) throw new MathError(`Write your own unit as 1 smoot = 1.7018 m, not "${l}"`, 'syntax')
    const u = parseUnit(m[3], out), k = Q.parse(m[2])
    if (k.sign() <= 0) throw new MathError(`The size of ${m[1]} must be above 0`)
    if (u.off) throw new MathError('Your own unit cannot start from a temperature scale. Use K.')
    if (tryUnit(m[1])) throw new MathError(`${m[1]} is already a unit. Choose another name.`)
    out.set(m[1], { ...u, k: u.k.mul(k), parts: [{ s: m[1], name: m[1], e: Q1 }] })
  }
  return out
}
const numTex = (t: string) => { const m = /^(.*?)e\+?(-?\d+)$/i.exec(t); return m ? `${m[1]}\\times 10^{${m[2]}}` : /^\d+\/\d+$/.test(t) ? `\\frac{${t.split('/')[0]}}{${t.split('/')[1]}}` : t }
const constants = new Map(PHYSICAL.map((c): [string, Known] => [c.id, { v: num(Q.parse(c.value)), d: c.unit ? parseUnit(c.unit).dim : NONE, tex: c.tex, text: c.id }]))

/** One question: its own units, its letters, and what is known about the dimensions so far. */
export class Quantities {
  /** The quantities that were written in the formulas, by a name that the parser takes. */
  readonly written = new Map<string, Known>()
  readonly letters = new Map<string, Known>()
  /** Letters whose unit was worked out: each one in terms of the others. */
  readonly found = new Map<string, Form>()
  /** Numbers as they were typed, for the count of significant figures. */
  readonly typed: string[] = []
  readonly notes = new Set<string>()
  /** A value such as 4 m is read now, where m is never a letter. */
  private plain = false
  /** The first unit that was written. It is the unit of the answer when it fits. */
  first: Unit | null = null
  constructor(readonly scope: Scope, readonly own: ReadonlyMap<string, Unit> = new Map(), /** Letters that are never read as units. */ readonly unknown: string[] = []) {}

  private isLetter(rest: string) {
    const w = /^[A-Za-zα-ωΑ-Ω][A-Za-z0-9_α-ωΑ-Ω]*/.exec(rest)?.[0]
    return !!w && (this.letters.has(latin(w)) || this.unknown.includes(latin(w)) || (rest[w.length] === '(' && !!FUNCTIONS[w]) || constants.has(w))
  }
  /** The unit behind a number. A letter of the formula is not a unit, unless something that can only be a unit follows, as in m/s with a letter m. */
  private unitOf(t: string) {
    if (this.plain) return unitAt(t, this.own)
    const free = unitAt(t, this.own), stop = unitAt(t, this.own, r => this.isLetter(r))
    if (!free || stop && stop.end === free.end) return free
    if (stop) return stop
    const words = t.slice(0, free.end).match(new RegExp(LETTER, 'gu')) ?? []
    return words.some(w => !this.isLetter(w)) ? free : null
  }
  /** Reads a formula. A number and the unit behind it are taken together. */
  read(src: string): Expr {
    const s = tidyUnit(src), put = (k: Known) => { const n = `zq_${this.written.size}`; this.written.set(n, k); return n }
    let out = '', i = 0
    while (i < s.length) {
      const rest = s.slice(i), prev = out.trimEnd().slice(-1), glued = /[A-Za-z0-9_.]$/.test(out)
      const n = glued ? null : /^(?:\d+\/\d+(?![\d.])(?=\s*[A-Za-zµμΩ°%])|(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/i.exec(rest)
      if (n && !(n[0].includes('/') && prev === '^')) {
        const u = this.unitOf(s.slice(i + n[0].length))
        if (u) {
          const unit = u.u, t = n[0], [a, b] = t.split('/'), q = b ? Q.parse(a).div(Q.parse(b)) : Q.parse(t), known = (one: boolean): Known => ({ v: toSI(num(one ? Q1 : q), unit), d: unit.dim, unit, text: one ? unitText(unit.parts) : `${t} ${unitText(unit.parts)}`, tex: one ? unitTex(unit.parts) : `${numTex(t)}\\,${unitTex(unit.parts)}` })
          if (!b) this.typed.push(t)
          this.first ??= unit
          if (unit.off) this.notes.add('A temperature in °C or °F is a reading, so it is changed to kelvin first. Write a difference of temperatures in K.')
          if (unit.measured) this.notes.add('The size of the unit u is a measured value.')
          out += /[\^-]$/.test(out) && /\^\s*-?$/.test(out) ? `${t}*${put(known(true))}` : ` ${put(known(false))} `
          i += t.length + u.end
          continue
        }
        out += n[0]; i += n[0].length; continue
      }
      if (rest[0] === '[') {
        const j = rest.indexOf(']'), u = j > 0 ? tryUnit(rest.slice(1, j), this.own) : null
        if (u) { out += `${/[A-Za-z0-9_)]/.test(prev) ? '*' : ''} ${put({ v: toSI(num(1), { ...u, off: undefined }), d: u.dim, unit: u, text: unitText(u.parts), tex: unitTex(u.parts) })} `; this.first ??= u; i += j + 1; continue }
      }
      out += rest[0]; i++
    }
    const base = names(this.scope), e = parse(latin(out), { vars: [...this.letters.keys(), ...this.unknown, ...this.written.keys(), ...base.vars], fns: base.fns })
    return e.k === 'assign' ? { k: 'rel', op: '=', l: { k: 'sym', name: e.name }, r: e.value } : e
  }
  /** Lines such as m = 5 kg, or F: force for a letter without a value. */
  define(text: string) {
    for (const l of text.split(/[\n;]|,(?=\s*[A-Za-zα-ω][\w]*\s*(?:=|:|\bis\b|\bin\b))/).map(x => x.trim()).filter(Boolean)) {
      const m = new RegExp(`^(${LETTER})\\s*(?:(=)|:|\\bis\\b|\\bin\\b)\\s*(.*)$`, 'u').exec(l)
      if (!m) throw new MathError(`Write what a letter is as m = 5 kg, or as F: force. "${l}" could not be read.`, 'syntax')
      const name = latin(m[1]), t = m[3].trim()
      if (CONSTANT_NAMES.has(name)) throw new MathError(`${name} already has a meaning, so use another letter`)
      if (!t) continue
      if (!m[2]) {
        const w = t.replace(/^(?:an?|the)\s+/i, ''), u = tryUnit(w, this.own) ?? kindNamed(w)
        if (!u && !/^\d/.test(w)) throw new MathError(`"${w}" is neither a unit nor a quantity that is known here`, 'syntax')
        if (u) { this.letters.set(name, { d: u.dim, unit: u, text: name, tex: toLatex({ k: 'sym', name }) }); continue }
      }
      const n0 = this.written.size, one = /^[-−]?\s*(?:\d+\/\d+|(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*(.*)$/i.exec(t)
      this.plain = !!one?.[1] && !!tryUnit(one[1], this.own)
      const e = this.resolved(this.read(t)), d = this.dim(e), v = this.value(e), unit = this.written.size === n0 + 1 ? this.written.get(`zq_${n0}`)!.unit : undefined
      this.plain = false
      this.letters.set(name, { v, d, ...(unit && { unit }), text: name, tex: toLatex({ k: 'sym', name }) })
    }
    this.first = null
  }
  known(name: string): Known | undefined { return this.letters.get(name) ?? this.written.get(name) ?? constants.get(name) }
  /** Stored letters and functions of the calculator, and angles, are put in here. */
  resolved(e: Expr): Expr { return resolve(e, this.scope, [...this.letters.keys(), ...this.unknown, ...this.written.keys(), ...constants.keys()]) }
  /** A formula with its quantities as they were typed. */
  tex(e: Expr): string { return toLatex(e).replace(/(?:\\mathrm\{zq\}|\\operatorname\{zq\}|zq)_\{?(\d+)\}?/g, (_, n: string) => this.written.get(`zq_${n}`)?.tex ?? '') }
  text(e: Expr): string { return toText(e).replace(/\*?_\(([^()]*(?:\([^()]*\))?[^()]*)\)/g, ' $1').trim().replace(/zq_(\d+)/g, m => this.written.get(m)?.text ?? m) }
  /** The value in SI units. Letters without a value stay. */
  value(e: Expr): Expr {
    const map = new Map<string, Expr>(); for (const n of freeSyms(e)) { const k = this.known(n); if (k?.v) map.set(n, k.v) }
    let r = simplify(subst(e, map))
    // The letter of a derivative is bound at first, and gets its value when the derivative is done
    if ([...freeSyms(r)].some(n => this.known(n)?.v)) r = simplify(subst(r, new Map([...freeSyms(r)].flatMap((n): [string, Expr][] => { const v = this.known(n)?.v; return v ? [[n, v]] : [] }))))
    return r
  }

  // ---------------------------------------------------------------- dimensions
  /** Replaces the letters that were worked out already. */
  reduce(f: Form): Form { let r = f; for (const [n, g] of this.found) { const c = r.u.get(n); if (c) { const u = new Map(r.u); u.delete(n); r = join({ d: r.d, u }, g, c) } } return r }
  /** Makes two dimensions equal. It works out a letter, or reports a clash. */
  same(a: Form, b: Form, say: (a: Dim, b: Dim) => Clash) {
    if (a.any || b.any) return
    const g = this.reduce(join(a, b, Q.of(-1)))
    if (!g.u.size) { if (!isNone(g.d)) { const x = this.reduce(a), y = this.reduce(b); throw say(x.u.size ? g.d : x.d, y.u.size ? NONE : y.d) } return }
    const [n, c] = [...g.u][0], u = new Map(g.u); u.delete(n)
    const v = scale({ d: g.d.map((q, i) => (i === RAD ? Q0 : q)), u }, c.inv().neg())
    for (const [k, h] of this.found) { const w = h.u.get(n); if (w) { const t = new Map(h.u); t.delete(n); this.found.set(k, join({ d: h.d, u: t }, v, w)) } }
    this.found.set(n, v)
  }
  private pure(e: Expr, what: string, env: ReadonlyMap<string, Form>) { const f = this.form(e, env); this.same(f, PURE, a => new Clash(`${what} needs a pure number, but ${this.text(e)} is ${dimSay(a)}`, this.tex(e), '1')) }
  /** The dimension of a formula. */
  form(e: Expr, env: ReadonlyMap<string, Form> = new Map()): Form {
    const go = (x: Expr) => this.form(x, env)
    switch (e.k) {
      case 'num': case 'dec': return isZero(e) ? { ...PURE, any: true } : PURE
      case 'sym': {
        if (e.name === 'inf') return { ...PURE, any: true }
        if (CONSTANT_NAMES.has(e.name)) return PURE
        const b = env.get(e.name); if (b) return b
        const k = this.known(e.name); return k ? flat(k.d) : { d: NONE, u: new Map([[e.name, Q1]]) }
      }
      case 'neg': return go(e.x)
      case 'add': {
        const all = e.a.map(x => ({ x, f: go(x) })), one = all.find(q => !q.f.any)
        if (!one) return all[0].f
        for (const q of all) if (q !== one) this.same(one.f, q.f, (a, b) => new Clash(`${this.text(one.x)} is ${dimSay(a)}, but ${this.text(q.x)} is ${dimSay(b)}, so they cannot be added`, this.tex(one.x), this.tex(q.x)))
        return one.f
      }
      case 'mul': return e.a.map(go).reduce((a, b) => ({ ...join(a, b), ...((a.any || b.any) && { any: true }) }))
      case 'div': { const n = go(e.n); return { ...join(n, go(e.d), Q.of(-1)), ...(n.any && { any: true }) } }
      case 'pow': {
        this.pure(e.e, 'An exponent', env)
        const b = go(e.b), v = this.value(e.e), q = isNum(v) ? v.v : v.k === 'dec' ? decToQ(v.v) : null
        if (q) return scale(b, q)
        this.pure(e.b, 'A power with a letter in the exponent', env); return PURE
      }
      case 'rel': { const a = go(e.l), b = go(e.r); this.same(a, b, (x, y) => new Clash(`The left side is ${dimSay(x)}, but the right side is ${dimSay(y)}`, this.tex(e.l), this.tex(e.r))); return a }
      case 'fn': return this.fn(e, env)
      default: throw new MathError('Units work in formulas with single values here, not in lists or matrices', 'unsupported')
    }
  }
  private fn(e: Extract<Expr, { k: 'fn' }>, env: ReadonlyMap<string, Form>): Form {
    const go = (x: Expr) => this.form(x, env), a = e.a, bind = (f: Form) => new Map(env).set((a[1] as { name: string }).name, f)
    const alike = (l: readonly Expr[]) => { const f = go(l[0]); for (const x of l.slice(1)) this.same(f, go(x), (p, q) => new Clash(`${this.text(l[0])} is ${dimSay(p)}, but ${this.text(x)} is ${dimSay(q)}, so they cannot be compared`, this.tex(l[0]), this.tex(x))); return f }
    switch (e.name) {
      case 'sqrt': return scale(go(a[0]), Q.of(1, 2))
      case 'cbrt': return scale(go(a[0]), Q.of(1, 3))
      case 'root': case 'nthroot': { const v = this.value(a[1]); if (isNum(v) && !v.v.isZero()) return scale(go(a[0]), v.v.inv()); break }
      case 'abs': case 'approx': case 're': case 'im': case 'conj': return go(a[0])
      case 'min': case 'max': return alike(a)
      case 'atan2': alike(a); return PURE
      case 'diff': { const n = a[2] ? this.value(a[2]) : num(1); return join(go(a[0]), go(a[1]), isNum(n) ? n.v.neg() : Q.of(-1)) }
      case 'diffat': { const at = go(a[2]); return join(this.form(a[0], bind(at)), at, Q.of(-1)) }
      case 'integral': { const x = a.length === 4 ? alike([...a.slice(2)].sort((p, q) => Number(isZero(p) || isSym(p, 'inf')) - Number(isZero(q) || isSym(q, 'inf')))) : go(a[1]), t = x.any ? go(a[1]) : x; return join(this.form(a[0], bind(t)), t) }
      case 'limit': return this.form(a[0], bind(go(a[2])))
      case 'sum': return this.form(a[0], bind(PURE))
    }
    for (const x of a) this.pure(x, `The function ${e.name}`, env)
    return PURE
  }
  /** The dimension of a formula in which every letter is known. */
  dim(e: Expr): Dim {
    const f = this.reduce(this.form(e))
    if (f.u.size) throw new MathError(`Say what ${[...f.u.keys()].join(' and ')} ${f.u.size > 1 ? 'are' : 'is'}, such as ${[...f.u.keys()][0]} = 2 m`, 'syntax')
    return f.d
  }
  /** The dimension of a letter, if it is known or was worked out. */
  dimOf(n: string): Dim | null { const k = this.known(n); if (k) return k.d; const f = this.reduce({ d: NONE, u: new Map([[n, Q1]]) }); return f.u.size ? null : f.d }
  number(e: Expr, what = 'The result'): number {
    const left = [...freeSyms(e)]
    if (left.length) throw new MathError(`${left.join(' and ')} ${left.length > 1 ? 'have' : 'has'} no value yet. Write it below, such as ${left[0]} = 2 m.`)
    if (contains(e, x => isSym(x, 'inf'))) throw new MathError(`${what} is not finite`)
    const z = approx(e, 20)
    if (!z.im.isZero()) throw new MathError(`${what} is not a real number`)
    return z.re.toNumber()
  }
}
/** A unit can stand for a result when only the size differs. */
export const fits = (u: Unit, d: Dim) => dimEq(u.dim, d)
