import { chance } from './random'
import { MathError, trace } from './errors'
import { FUNCTIONS, reserved } from './functions'
import { compileReal } from './compile'
import { D } from './numeric'
import { hasNumericForm, realValue } from './evalnum'
import { formatApprox, formatNumber, names, resolve, type Scope, type Shown, toStore } from './evaluate'
import { parse } from './parser'
import { toLatex, toText } from './print'
import { isPrime, isqrt, Q, Q0, Q1, bgcd } from './rational'
import { decide, simplify } from './simplify'
import { BINDERS, contains, dec, type Expr, freeSyms, has, isConst, isFn, list, mapChildren, mat, num, subst, sym } from './ast'

/**
 * The first language for programs, which saved programs may still use. New ones are read by pyread.ts. Every expression goes to the same engine as the calculator, so
 * numbers stay exact and all its functions work. Whole numbers and fractions take a short cut that
 * skips the engine, because loops need it.
 */
type Val = Q | number | Val[] | Expr
type Get = (name: string) => Val
type Fast = Q | number | boolean | undefined
interface Plain { k: 'plain'; expr: Expr; /** Internal name to program name. */ needs: Map<string, string>; calls: Map<string, Call>; quick: (g: Get) => Fast; still: boolean; kept?: Val }
type Code = Plain | { k: 'logic'; op: 'and' | 'or' | 'not'; a: Code[] } | { k: 'list'; a: Code[] }
interface Call { name: string; a: Code[] }
interface Target { name: string; at: Code[] | null }
type Step = { line: number } & (
  | { t: 'let'; to: Target[]; v: Code[]; /** L := append(L, x) grows the list in place. */ grow?: Code } | { t: 'if'; arms: { c: Code; body: Step[] }[]; other: Step[] }
  | { t: 'for'; v: string; from: Code; to: Code; by: Code | null; body: Step[] } | { t: 'each'; v: string; of: Code; body: Step[] } | { t: 'while'; c: Code; body: Step[] } | { t: 'repeat'; n: Code; body: Step[] }
  | { t: 'break' | 'next' | 'stop' } | { t: 'return'; v: Code | null } | { t: 'print'; a: (string | Code)[] } | { t: 'show'; v: Code } | { t: 'plot'; e: Expr } | { t: 'point'; x: Code; y: Code } | { t: 'save'; name: string; as: string }
)
interface Fn { name: string; params: string[]; body: Step[]; locals: Set<string> }
export interface Ask { name: string; label: string; or: string; line: number }
export interface Program { asks: Ask[]; body: Step[]; fns: Map<string, Fn>; decimals: boolean; globals: Set<string> }
export type Part = { s: string } | (Shown & { about?: boolean })
export interface Run {
  out: { line: number; parts: Part[] }[]; plots: string[]; points: [number, number][]; saved: { name: string; text: string }[]
  decimals: boolean; error?: { message: string; line: number }; /** Why the program was ended early. */ stopped?: string
  /** How many steps a program in the style of Python took. */ steps?: number
}
export class ProgramError extends MathError { constructor(message: string, readonly line: number) { super(message, 'syntax') } }

const NAME = /^[A-Za-z]+(?:_?[A-Za-z0-9]+)?$/, HELPERS: Record<string, [number, number]> = { elem: [2, 3], len: [1, 1], append: [2, 2], sort: [1, 1] }
export const KEYWORDS = ['input', 'if', 'then', 'else', 'elseif', 'for', 'from', 'to', 'step', 'in', 'while', 'repeat', 'times', 'end', 'break', 'continue', 'function', 'return', 'stop', 'print', 'plot', 'point', 'save', 'as', 'decimals', 'and', 'or', 'not', 'mod', 'true', 'false']
const TAKEN = new Set([...KEYWORDS, 'pi', 'inf', 'Ans', 'PreAns', 'xor', 'xnor', ...Object.keys(HELPERS)])
export const MAX_LINES = 2000, LONG = 10n ** 1500n

// ------------------------------------------------------------------ reading

/** Runs over text outside of quotes and brackets. `f` returns true to stop there. */
function outside(s: string, f: (i: number) => boolean | void): number {
  let depth = 0, quote = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (c === '"') { quote = !quote; continue }
    if (quote) continue
    if (')]}'.includes(c)) depth--
    if (!depth && f(i)) return i
    if ('([{'.includes(c)) depth++
  }
  return -1
}
function split(s: string): string[] { const out: string[] = []; let from = 0; outside(s, i => { if (s[i] === ',') { out.push(s.slice(from, i)); from = i + 1 } }); return [...out, s.slice(from)].map(t => t.trim()) }
const word = (s: string, w: string) => outside(s, i => s.slice(i, i + w.length).toLowerCase() === w && !/\w/.test(s[i - 1] ?? ' ') && !/\w/.test(s[i + w.length] ?? ' '))
const uncomment = (s: string) => { let quote = false; for (let i = 0; i < s.length; i++) { if (s[i] === '"') quote = !quote; else if (s[i] === '#' && !quote) return s.slice(0, i) } return s }
/** Finds the assignment sign, also with an operator before it, as in x += 1. */
function assignment(s: string): { left: string; op: string; right: string } | null {
  const i = outside(s, k => s[k] === '=' && !'<>!='.includes(s[k - 1] ?? ' ') && s[k + 1] !== '=')
  if (i < 0) return null
  const op = ':+-*/'.includes(s[i - 1] ?? ' ') ? s[i - 1] : ''
  return { left: s.slice(0, i - op.length).trim(), op: op === ':' ? '' : op, right: s.slice(i + 1).trim() }
}
const TARGET = /^([A-Za-z]\w*)(?:\[(.+)\])?$/
const targets = (left: string) => { const t = split(left).map(x => TARGET.exec(x)); return t.length && t.every(Boolean) ? t.map(m => ({ name: m![1], at: m![2] })) : null }

interface Line { n: number; s: string }
/** The names that a block gives a value to. Functions keep their own. */
function assigned(lines: Line[]): { main: Set<string>; fns: Map<string, { params: string[]; locals: Set<string> }> } {
  const main = new Set<string>(), fns = new Map<string, { params: string[]; locals: Set<string> }>()
  let into = main, depth = 0, start = 0
  for (const { n, s } of lines) {
    const add = (name: string) => { if (reserved(name)) throw new ProgramError(`${name} is a function of the calculator. Choose another name, such as my${name[0].toUpperCase()}${name.slice(1)}`, n); if (!NAME.test(name) || TAKEN.has(name)) throw new ProgramError(TAKEN.has(name) ? `${name} has a fixed meaning, so it cannot be a name` : `"${name}" cannot be a name. Use letters, then digits if you like, such as total or x2.`, n); into.add(name) }
    let m: RegExpExecArray | null
    if ((m = /^function\s+(\w+)\s*\(([^)]*)\)$/i.exec(s))) {
      if (depth) throw new ProgramError('A function must stand on its own, not inside another block', n)
      if (reserved(m[1]) || TAKEN.has(m[1]) || !NAME.test(m[1])) throw new ProgramError(`${m[1]} cannot be the name of a function, because it already has a meaning`, n)
      if (fns.has(m[1])) throw new ProgramError(`There are two functions called ${m[1]}`, n)
      const params = m[2].split(',').map(p => p.trim()).filter(Boolean)
      into = new Set(); fns.set(m[1], { params, locals: into }); params.forEach(add); depth = 1; start = 1
      continue
    }
    if ((m = /^for\s+(\w+)\b/i.exec(s))) add(m[1])
    if ((m = /^input\s+(\w+)/i.exec(s))) add(m[1])
    if (opens(s)) depth++
    else if (/^end\b/i.test(s)) { depth--; if (start && !depth) { into = main; start = 0 } }
    else for (const part of oneLine(s)) { const a = simple(part) ? assignment(part) : null, t = a && targets(a.left); t?.forEach(x => add(x.name)) }
  }
  return { main, fns }
}
const opens = (s: string) => /^(?:for|while|repeat|function)\b/i.test(s) || (/^if\b/i.test(s) && (() => { const i = word(s, 'then'); return i < 0 || !s.slice(i + 4).trim() })())
const simple = (s: string) => !/^(?:print|plot|point|save|input|return|if|else|while|repeat|for|function|end|break|continue|stop)\b/i.test(s)
/** The statements of "if c then a else b", or the line itself. */
const oneLine = (s: string): string[] => { if (!/^if\b/i.test(s)) return [s]; const i = word(s, 'then'), rest = i < 0 ? '' : s.slice(i + 4).trim(); if (!rest) return []; const j = word(rest, 'else'); return j < 0 ? [rest] : [rest.slice(0, j).trim(), rest.slice(j + 4).trim()] }

/** not x = 4 means not (x = 4) in a program. The calculator would take not x first. */
function negate(t: string): string {
  const i = word(t, 'not')
  if (i < 0) return t
  const rest = t.slice(i + 3), ends = [word(rest, 'and'), word(rest, 'or'), outside(rest, k => rest[k] === ',')].filter(k => k >= 0), end = ends.length ? Math.min(...ends) : rest.length
  return `${t.slice(0, i)}not(${negate(rest.slice(0, end))}) ${negate(rest.slice(end))}`
}

/** Everything the parser of one block has to know about names. */
class Reader {
  constructor(readonly s: Scope, readonly fns: Map<string, { params: string[]; locals: Set<string> }>, readonly mine: Set<string>, readonly decimals: boolean) {}
  /** L[i] in the program is elem(L, i) for the parser, which would read a product with a matrix. */
  index(t: string): string {
    let out = '', i = 0
    while (i < t.length) {
      const m = /^[A-Za-z]\w*/.exec(t.slice(i))
      if (!m) { out += t[i++]; continue }
      i += m[0].length
      let e = m[0]
      while (t[i] === '[' && (this.mine.has(m[0]) || Object.hasOwn(this.s.vars, m[0]))) {
        let d = 0, j = i
        for (; j < t.length; j++) { if (t[j] === '[') d++; if (t[j] === ']' && !--d) break }
        if (j === t.length) throw new MathError('A square bracket is not closed', 'syntax')
        e = `elem(${e}, ${this.index(t.slice(i + 1, j))})`; i = j + 1
      }
      out += e
    }
    return out
  }
  raw(t: string): Expr {
    if (!t.trim()) throw new MathError('Something is missing here', 'syntax')
    if (t.includes('"')) throw new MathError('Text in quotes can only be used with print and input', 'syntax')
    const n = names(this.s), own = [...this.mine, 'true', 'false']
    return parse(this.index(t.replace(/(?<![<>!=:])==(?!=)/g, '=')), { vars: [...n.vars, ...own], fns: [...n.fns.filter(f => !this.mine.has(f)), ...this.fns.keys(), ...Object.keys(HELPERS)] })
  }
  code(t: string): Code { return this.make(this.raw(`(${negate(t)})`)) }
  private count = 0
  make(e: Expr): Code {
    if (e.k === 'list') return { k: 'list', a: e.a.map(x => this.make(x)) }
    if (e.k === 'fn' && (e.name === 'not' || ((e.name === 'and' || e.name === 'or') && e.a.some(truthy)))) return { k: 'logic', op: e.name as 'and', a: e.a.map(x => this.make(x)) }
    const calls = new Map<string, Call>(), needs = new Map<string, string>()
    // Calls of the program's own functions are worked out first, and stand in the expression as a name.
    const lift = (x: Expr, bound: string[]): Expr => {
      if (x.k === 'fn' && (this.fns.has(x.name) || x.name in HELPERS)) {
        const f = this.fns.get(x.name), [lo, hi] = f ? [f.params.length, f.params.length] : HELPERS[x.name]
        if (x.a.length < lo || x.a.length > hi) throw new MathError(`${x.name} takes ${lo === hi ? lo : `${lo} or ${hi}`} value${hi === 1 ? '' : 's'}, but got ${x.a.length}`)
        if (bound.some(b => has(x, b))) throw new MathError(`${x.name === 'elem' ? 'An item of a list' : x.name} cannot depend on ${bound.join(', ')} here. Use a loop instead.`)
        const id = `#${this.count++}`
        calls.set(id, { name: x.name, a: x.a.map(y => this.make(y)) })
        return sym(id)
      }
      if (x.k === 'fn' && BINDERS.has(x.name) && x.a[1]) { const v = x.a[1].k === 'sym' ? [x.a[1].name] : x.a[1].k === 'list' ? x.a[1].a.flatMap(y => (y.k === 'sym' ? [y.name] : [])) : []; return { ...x, a: x.a.map((y, i) => lift(y, i ? bound : [...bound, ...v])) } }
      return mapChildren(x, y => lift(y, bound))
    }
    const lifted = lift(e, [])
    // The unknowns of solve({...}, {x, y}) stay letters, like every bound variable.
    const held = new Set<string>()
    contains(lifted, x => { if (x.k === 'fn' && BINDERS.has(x.name) && x.a[1]?.k === 'list') x.a[1].a.forEach(y => { if (y.k === 'sym') held.add(y.name) }); return false })
    const map = new Map<string, Expr>([['true', num(1)], ['false', num(0)]])
    for (const v of this.mine) if (!held.has(v)) map.set(v, sym(`@${v}`))
    const named = subst(lifted, map), free = freeSyms(named)
    for (const v of this.mine) if (free.has(`@${v}`)) needs.set(`@${v}`, v)
    // A name in the text of a stored function has the calculator's meaning, not the program's.
    const expr = resolve(named, this.s, [...needs.keys(), ...calls.keys()]), chance = contains(expr, x => isFn(x, 'random') || isFn(x, 'randint'))
    return { k: 'plain', expr, needs, calls, quick: quick(expr, this.decimals), still: !needs.size && !calls.size && !chance }
  }
}
const truthy = (e: Expr): boolean => e.k === 'rel' || isFn(e, 'not') || isFn(e, 'and') || isFn(e, 'or') || isFn(e, 'isprime') || (e.k === 'sym' && (e.name === 'true' || e.name === 'false'))

/** Reads a program. Throws a ProgramError that names the line. */
export function readProgram(src: string, s: Scope): Program {
  const lines: Line[] = src.replace(/\r/g, '').split('\n').map((t, i) => ({ n: i + 1, s: uncomment(t).replace(/[“”]/g, '"').trim() })).filter(l => l.s)
  for (const l of lines) if ((l.s.match(/"/g)?.length ?? 0) % 2) throw new ProgramError('A quotation mark is missing', l.n)
  const { main, fns } = assigned(lines), decimals = lines.some(l => /^decimals$/i.test(l.s)), asks: Ask[] = [], made = new Map<string, Fn>()
  let at = 0
  const reader = (names: Set<string>) => new Reader(s, fns, names, decimals)
  const top = reader(main)
  function block(r: Reader, opener: Line | null, inFn: boolean, loop: boolean): { body: Step[]; by: string } {
    const body: Step[] = []
    while (at < lines.length) {
      const l = lines[at++], line = l.n
      try {
        if (/^(?:end\b|else)/i.test(l.s)) { if (!opener) throw new ProgramError(`This "${l.s.split(/\s/)[0]}" has no beginning`, line); if (/^end\b/i.test(l.s) && !/^end(?:\s+(?:if|for|while|repeat|function))?$/i.test(l.s)) throw new ProgramError('Write end alone on its line', line); return { body, by: l.s } }
        const f = /^function\b/i.test(l.s) ? /^function\s+(\w+)\s*\(([^)]*)\)$/i.exec(l.s) : null
        if (/^function\b/i.test(l.s)) {
          if (!f) throw new ProgramError('Write a function as: function name(a, b)', line)
          const d = fns.get(f[1])!, inner = reader(new Set([...main, ...d.locals]))
          const b = block(inner, l, true, false)
          made.set(f[1], { name: f[1], params: d.params, body: b.body, locals: d.locals })
          if (!/^end/i.test(b.by)) throw new ProgramError('This else has no if', lines[at - 1].n)
          continue
        }
        body.push(...statement(r, l, inFn, loop, !opener))
      } catch (e) { if (e instanceof ProgramError || !(e instanceof MathError)) throw e; throw new ProgramError(e.message, line) }
    }
    if (opener) throw new ProgramError(`This "${opener.s.split(/\W/)[0]}" has no end`, opener.n)
    return { body, by: '' }
  }
  function inner(r: Reader, l: Line, inFn: boolean, loop: boolean): Step[] { const b = block(r, l, inFn, loop); if (!/^end/i.test(b.by)) throw new ProgramError('This else has no if', lines[at - 1].n); return b.body }
  function statement(r: Reader, l: Line, inFn: boolean, loop: boolean, outer: boolean): Step[] {
    const { s, n: line } = l, key = /^[A-Za-z]+/.exec(s)?.[0].toLowerCase() ?? '', rest = s.slice(key.length).trim()
    let m: RegExpExecArray | null
    // A variable may share its name with a keyword-like start, such as point = 3 being refused earlier by its name.
    switch (key) {
      case 'decimals': if (!rest) return []; break
      case 'input': {
        if (!(m = /^(\w+)\s*(?:=\s*([^"]*?))?\s*,?\s*(?:"([^"]*)")?$/.exec(rest))) throw new MathError('Write input as: input n = 10 "How many?"')
        if (!outer || inFn) throw new MathError('Put input outside of loops and conditions, because it is filled in before the program starts')
        if (asks.some(a => a.name === m![1])) throw new MathError(`${m[1]} is asked for twice`)
        asks.push({ name: m[1], or: m[2]?.trim() ?? '', label: m[3] || m[1], line }); return []
      }
      case 'if': {
        const i = word(rest, 'then'), tail = i < 0 ? '' : rest.slice(i + 4).trim(), c = r.code(i < 0 ? rest : rest.slice(0, i))
        if (tail) { const [yes, no] = oneLine(s), one = (t: string) => { if (opens(t) || /^(?:function|input|else|end)\b/i.test(t)) throw new MathError('Only a short statement can follow then on the same line. Use several lines and end.'); return statement(r, { s: t, n: line }, inFn, loop, false) }; return [{ t: 'if', line, arms: [{ c, body: one(yes) }], other: no === undefined ? [] : one(no) }] }
        const arms = [{ c, body: [] as Step[] }]
        let other: Step[] = []
        for (let last = false; ;) {
          const b = block(r, l, inFn, loop), here = lines[at - 1].n
          if (last) other = b.body; else arms[arms.length - 1].body = b.body
          if (/^end/i.test(b.by)) break
          if (last) throw new ProgramError('Nothing can follow else but end', here)
          const e = /^else\s*if\b(.*)$/i.exec(b.by)
          if (!e) { if (!/^else$/i.test(b.by)) throw new ProgramError('Put else alone on its line', here); last = true; continue }
          const t = word(e[1], 'then')
          if (t >= 0 && e[1].slice(t + 4).trim()) throw new ProgramError('Put the statements after else if on their own lines', here)
          try { arms.push({ c: r.code(t < 0 ? e[1] : e[1].slice(0, t)), body: [] }) } catch (x) { throw x instanceof MathError && !(x instanceof ProgramError) ? new ProgramError(x.message, here) : x }
        }
        return [{ t: 'if', line, arms, other }]
      }
      case 'for': {
        if ((m = /^(\w+)\s+in\s+(.+)$/i.exec(rest))) { const of = r.code(m[2]); return [{ t: 'each', line, v: m[1], of, body: inner(r, l, inFn, true) }] }
        if (!(m = /^(\w+)\s*(?:\bfrom\b|:?=)\s*(.+)$/i.exec(rest))) throw new MathError('Write a loop as: for k from 1 to 10')
        const i = word(m[2], 'to')
        if (i < 0) throw new MathError('The loop needs an end value: for k from 1 to 10')
        const after = m[2].slice(i + 2), j = word(after, 'step'), from = r.code(m[2].slice(0, i)), to = r.code(j < 0 ? after : after.slice(0, j)), by = j < 0 ? null : r.code(after.slice(j + 4))
        return [{ t: 'for', line, v: m[1], from, to, by, body: inner(r, l, inFn, true) }]
      }
      case 'while': { const c = r.code(rest); return [{ t: 'while', line, c, body: inner(r, l, inFn, true) }] }
      case 'repeat': { const n = r.code(rest.replace(/\btimes$/i, '')); return [{ t: 'repeat', line, n, body: inner(r, l, inFn, true) }] }
      case 'break': case 'continue': if (rest) break; if (!loop) throw new MathError(`${key} works only inside a loop`); return [{ t: key === 'break' ? 'break' : 'next', line }]
      case 'stop': if (!rest) return [{ t: 'stop', line }]; break
      case 'return': if (!inFn) throw new MathError('return works only inside a function. Use stop to end the program.'); return [{ t: 'return', line, v: rest ? r.code(rest) : null }]
      case 'print': return [{ t: 'print', line, a: rest ? split(rest).map(p => (/^"[^"]*"$/.test(p) ? p.slice(1, -1) : r.code(p))) : [] }]
      case 'plot': return [{ t: 'plot', line, e: r.raw(rest) }]
      case 'point': { const p = split(rest.replace(/^\((.*)\)$/, (all, t: string) => (split(t).length === 2 ? t : all))); if (p.length !== 2) throw new MathError('Write a point as: point x, y'); return [{ t: 'point', line, x: r.code(p[0]), y: r.code(p[1]) }] }
      case 'save': {
        if (!(m = /^(\w+)(?:\s+as\s+(\w+))?$/i.exec(rest)) || !r.mine.has(m[1])) throw new MathError('Write the name of a variable of this program: save total, or save total as T')
        const as = m[2] ?? m[1]
        if (!NAME.test(as) || TAKEN.has(as) || reserved(as) || ['e', 'i'].includes(as)) throw new MathError(`${as} already has a meaning in the calculator. Choose another name: save ${m[1]} as my${m[1][0].toUpperCase()}${m[1].slice(1)}`)
        return [{ t: 'save', line, name: m[1], as }]
      }
    }
    const a = assignment(s), to = a && targets(a.left)
    if (a && to) {
      const v = split(a.right)
      if (v.length !== to.length) throw new MathError(to.length > 1 ? `There are ${to.length} names but ${v.length} values` : 'Give one value. Write a list with braces: {1, 2, 3}')
      if (a.op && to.length > 1) throw new MathError(`${a.op}= works with one name`)
      const T = to.map(x => ({ name: x.name, at: x.at ? split(x.at).map(y => r.code(y)) : null })), V = v.map((x, i) => r.code(a.op ? `${split(a.left)[i]} ${a.op} (${x})` : x))
      const g = to.length === 1 && !to[0].at && !a.op ? /^append\(\s*(\w+)\s*,(.+)\)$/.exec(v[0]) : null
      return [{ t: 'let', line, to: T, v: V, ...(g && g[1] === to[0].name && split(`${g[1]},${g[2]}`).length === 2 ? { grow: r.code(g[2]) } : {}) }]
    }
    if (a && a.op) throw new MathError('The left side must be a name')
    return [{ t: 'show', line, v: r.code(s) }]
  }
  const { body } = block(top, null, false, false)
  return { asks, body, fns: made, decimals, globals: main }
}

// ------------------------------------------------------------------ values

const isExpr = (v: Val): v is Expr => typeof v === 'object' && !(v instanceof Q) && !Array.isArray(v)
const toExpr = (v: Val): Expr => (v instanceof Q ? num(v) : typeof v === 'number' ? dec(new D(v)) : Array.isArray(v) ? list(v.map(toExpr)) : v)
function toVal(e: Expr, decimals: boolean): Val {
  if (e.k === 'num') return decimals ? e.v.toNumber() : e.v
  if (e.k === 'list') return e.a.map(x => toVal(x, decimals))
  if (e.k === 'rel' || isFn(e, 'and') || isFn(e, 'or')) { const t = decide(e); return t === null ? e : t ? Q1 : Q0 }
  if (decimals && isConst(e) && hasNumericForm(e)) { const v = realValue(e, 17); if (v) return v.toNumber() }
  return e
}
const asNumber = (v: Q | number) => (typeof v === 'number' ? v : v.toNumber())
const near = (a: number, b: number) => a === b || Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b))
const compare = (op: string, a: Q | number, b: Q | number): boolean => {
  const c = a instanceof Q && b instanceof Q ? a.cmp(b) : near(asNumber(a), asNumber(b)) ? 0 : asNumber(a) < asNumber(b) ? -1 : 1
  return op === '=' ? c === 0 : op === '!=' ? c !== 0 : op === '<' ? c < 0 : op === '>' ? c > 0 : op === '<=' ? c <= 0 : c >= 0
}
export const whole = (v: Q | number): number | null => (typeof v === 'number' ? (Number.isInteger(v) ? v : null) : v.isInt() && v.n < 9007199254740991n && v.n > -9007199254740991n ? Number(v.n) : null)
type Num = Q | number
export const FAST: Record<string, (a: Num[]) => Num | undefined> = {
  mod: ([a, b]) => { if (a instanceof Q && b instanceof Q) { if (b.isZero()) throw new MathError('Modulo by zero'); return a.isInt() && b.isInt() ? new Q(((a.n % b.n) + b.n) % b.n) : a.sub(b.mul(new Q(a.div(b).floor()))) } const y = asNumber(b), x = asNumber(a); if (!y) throw new MathError('Modulo by zero'); return x - y * Math.floor(x / y) },
  floor: ([a]) => (a instanceof Q ? new Q(a.floor()) : Math.floor(a)), ceil: ([a]) => (a instanceof Q ? new Q(-a.neg().floor()) : Math.ceil(a)), abs: ([a]) => (a instanceof Q ? a.abs() : Math.abs(a)),
  min: a => a.reduce((x, y) => (compare('<', y, x) ? y : x)), max: a => a.reduce((x, y) => (compare('>', y, x) ? y : x)),
  gcd: a => (a.every(x => x instanceof Q && x.isInt()) ? new Q((a as Q[]).map(x => x.n).reduce(bgcd)) : undefined),
  isprime: ([a]) => { const n = a instanceof Q ? (a.isInt() ? a.n : null) : Number.isInteger(a) ? BigInt(a) : null; if (n === null) throw new MathError('isprime needs a whole number'); return isPrime(n) ? Q1 : Q0 },
  sqrt: ([a]) => { if (!(a instanceof Q)) return a >= 0 ? Math.sqrt(a) : undefined; if (a.sign() < 0) return undefined; const n = isqrt(a.n), d = isqrt(a.d); return n * n === a.n && d * d === a.d ? new Q(n, d) : undefined },
  random: () => chance(),
  randint: ([a, b]) => { const x = whole(a), y = whole(b); if (x === null || y === null || x > y) throw new MathError('randint needs whole numbers a ≤ b'); return Q.of(x + Math.floor(chance() * (y - x + 1))) },
}
/** The short cut for real numbers. It gives undefined for everything that the engine has to do. */
function quick(e: Expr, decimals: boolean): (g: Get) => Fast {
  const nums = (a: readonly Expr[]) => { const f = a.map(x => quick(x, decimals)); return (g: Get): Num[] | undefined => { const out: Num[] = []; for (const h of f) { const v = h(g); if (v === undefined || typeof v === 'boolean') return undefined; out.push(v) } return out } }
  const fold = (a: readonly Expr[], q: (x: Q, y: Q) => Q, n: (x: number, y: number) => number) => { const f = nums(a); return (g: Get): Fast => { const v = f(g); return v && v.reduce((x, y) => (x instanceof Q && y instanceof Q ? q(x, y) : n(asNumber(x), asNumber(y)))) } }
  switch (e.k) {
    case 'num': { const v = decimals ? e.v.toNumber() : e.v; return () => v }
    case 'dec': { const v = e.v.toNumber(); return () => (decimals ? v : undefined) }
    case 'sym': {
      if (e.name[0] === '@' || e.name[0] === '#') { const n = e.name; return g => { const v = g(n); return typeof v === 'number' ? v : v instanceof Q ? (decimals ? v.toNumber() : v) : undefined } }
      const v = decimals ? ({ pi: Math.PI, e: Math.E } as Record<string, number>)[e.name] : undefined
      return () => v
    }
    case 'neg': { const f = quick(e.x, decimals); return g => { const v = f(g); return v instanceof Q ? v.neg() : typeof v === 'number' ? -v : undefined } }
    case 'add': return fold(e.a, (x, y) => x.add(y), (x, y) => x + y)
    case 'mul': return fold(e.a, (x, y) => x.mul(y), (x, y) => x * y)
    case 'div': return fold([e.n, e.d], (x, y) => x.div(y), (x, y) => { if (!y) throw new MathError('Division by zero'); return x / y })
    case 'pow': { const f = nums([e.b, e.e]); return g => { const v = f(g); if (!v) return undefined; const [b, x] = v, k = whole(x); if (b instanceof Q && x instanceof Q) return k === null || Math.abs(k) > 20000 || (b.isZero() && k <= 0) ? undefined : b.pow(k); const r = asNumber(b) ** asNumber(x); return Number.isFinite(r) ? r : undefined } }
    case 'rel': { const f = nums([e.l, e.r]); return g => { const v = f(g); return v && compare(e.op, v[0], v[1]) } }
    case 'fn': {
      const h = Object.hasOwn(FAST, e.name) ? FAST[e.name] : null
      if (h) { const f = nums(e.a); return g => { const v = f(g); return v && h(v) } }
      if (!decimals) return () => undefined
      // Every other function on decimals, compiled the way graphs do it
      const vars = [...freeSyms(e)].filter(v => /^[@#]/.test(v))
      let f: ((...x: number[]) => number) | null = null
      try { if (!contains(e, x => x.k === 'fn' && BINDERS.has(x.name))) f = compileReal(e, vars) } catch { f = null }
      if (!f) return () => undefined
      return g => { const x: number[] = []; for (const n of vars) { const v = g(n); if (typeof v === 'number') x.push(v); else if (v instanceof Q) x.push(v.toNumber()); else return undefined } const r = f(...x); return Number.isFinite(r) ? r : undefined }
    }
    default: return () => undefined
  }
}

// ------------------------------------------------------------------ running

/** A value as the output shows it. Very long exact values become decimals. */
export function shown(e: Expr, whole: boolean, set: Scope['settings']): Shown & { about?: boolean } {
  const exact: Shown = !contains(e, x => x.k === 'dec') ? { text: toText(e), latex: toLatex(e) } : formatApprox(e, set) ?? { text: toText(e), latex: toLatex(e) }
  if (exact.latex.length <= 90 || (whole && exact.text.length <= 1000)) return exact
  const a = isConst(e) && hasNumericForm(e) ? formatNumber(e, set) : null
  return a ? { ...a, about: true } : exact
}
export class Halt extends Error { constructor(readonly why: string) { super(why) } }
type Flow = 'break' | 'next' | { v: Val | undefined } | undefined

/** Runs a program. It ends by itself after `limit` milliseconds and keeps what it has printed so far. */
export function runProgram(src: string, inputs: Record<string, string>, s: Scope, limit = 10000): Run {
  const run: Run = { out: [], plots: [], points: [], saved: [], decimals: false }, until = Date.now() + limit
  let line = 0, steps = 0, depth = 0
  try {
    const p = readProgram(src, s), D10 = p.decimals, globals = new Map<string, Val>()
    run.decimals = D10
    trace.reset()
    const read = (name: string, local: Map<string, Val> | null, fn: Fn | null): Val => { const v = (fn?.locals.has(name) ? local! : globals).get(name); if (v === undefined) throw new MathError(`${name} has no value yet`); return v }
    interface Frame { local: Map<string, Val> | null; fn: Fn | null }
    const tick = () => { if ((++steps & 127) === 0 && Date.now() > until) throw new Halt(`The program was stopped after ${limit / 1000} seconds. Does a loop never end?`) }
    const value = (c: Code, f: Frame, what = 'A value'): Val => { const v = work(c, f); if (v === undefined) throw new MathError(`${what} is missing: the function ended without return`); return v }
    const test = (c: Code, f: Frame): boolean => {
      if (c.k === 'logic') return c.op === 'not' ? !test(c.a[0], f) : c.op === 'and' ? c.a.every(x => test(x, f)) : c.a.some(x => test(x, f))
      const v = value(c, f)
      if (v instanceof Q) return !v.isZero()
      if (typeof v === 'number') return v !== 0
      const e = toExpr(v), free = [...freeSyms(e)]
      if (free.length) throw new MathError(`This condition cannot be decided, because ${free.join(' and ')} ${free.length > 1 ? 'have' : 'has'} no value`)
      const n = isConst(e) && hasNumericForm(e) ? realValue(e, 15) : null
      if (!n) throw new MathError('This is not a condition. Compare two values, for example x > 0')
      return !n.isZero()
    }
    const work = (c: Code, f: Frame): Val | undefined => {
      if (c.k === 'logic') return test(c, f) ? Q1 : Q0
      if (c.k === 'list') return c.a.map(x => value(x, f))
      if (c.kept !== undefined) return c.kept
      const done = new Map<string, Val>(), get: Get = n => { let v = done.get(n); if (v === undefined) { v = n[0] === '@' ? read(c.needs.get(n)!, f.local, f.fn) : must(c.calls.get(n)!, f); done.set(n, v) } return v }
      if (c.expr.k === 'sym') { if (c.expr.name[0] === '#') return call(c.calls.get(c.expr.name)!, f); if (c.expr.name[0] === '@') { const v = get(c.expr.name); return Array.isArray(v) ? [...v] : v } }
      const q = c.quick(get)
      let r: Val
      if (q !== undefined) r = typeof q === 'boolean' ? (q ? Q1 : Q0) : q
      else r = toVal(simplify(subst(c.expr, new Map([...c.needs.keys(), ...c.calls.keys()].map(n => [n, toExpr(get(n))])))), D10)
      if (r instanceof Q && (r.d > LONG || r.d < 0n)) throw new MathError('These fractions have become too long to keep exact. Write decimals on the first line to calculate with decimals instead.', 'limit')
      if (c.still) c.kept = r
      return Array.isArray(r) && c.still ? [...r] : r
    }
    const must = (k: Call, f: Frame): Val => { const v = call(k, f); if (v === undefined) throw new MathError(`${k.name} ended without return, so it has no value`); return v }
    const at = (v: Val, i: Val[]): [number, number?] => {
      const k = i.map(x => (x instanceof Q || typeof x === 'number' ? whole(x) : null))
      if (k.some(x => x === null)) throw new MathError('A position in a list must be a whole number')
      const size = Array.isArray(v) ? [v.length] : isExpr(v) && v.k === 'mat' ? [v.rows.length, v.rows[0].length] : null
      if (!size) throw new MathError('Square brackets after a name need a list or a matrix')
      if (size.length !== k.length) throw new MathError(size.length === 1 ? 'A list has one position: L[2]' : 'A matrix has a row and a column: A[1, 2]')
      k.forEach((x, j) => { if (x! < 1 || x! > size[j]) throw new MathError(size.length === 1 ? `The list has ${size[0]} item${size[0] === 1 ? '' : 's'}, so there is no item ${x}` : `The matrix is ${size[0]} by ${size[1]}, so there is no entry ${k.join(', ')}`) })
      return k as [number, number?]
    }
    const call = (k: Call, f: Frame): Val | undefined => {
      if (k.name === 'elem' || k.name === 'len') {
        // Reading from a list that has a name does not copy it
        const c = k.a[0], bare = c.k === 'plain' && c.expr.k === 'sym' && c.expr.name[0] === '@' ? read(c.needs.get(c.expr.name)!, f.local, f.fn) : value(c, f)
        if (k.name === 'len') { if (Array.isArray(bare)) return Q.of(bare.length); if (isExpr(bare) && bare.k === 'mat') return Q.of(bare.rows.length); throw new MathError('len needs a list') }
        const [i, j] = at(bare, k.a.slice(1).map(x => value(x, f)))
        return Array.isArray(bare) ? bare[i - 1] : toVal((bare as Extract<Expr, { k: 'mat' }>).rows[i - 1][j! - 1], D10)
      }
      const a = k.a.map(x => value(x, f))
      if (k.name === 'append') { if (!Array.isArray(a[0])) throw new MathError('append needs a list first: append(L, 5)'); return [...a[0], a[1]] }
      if (k.name === 'sort') {
        if (!Array.isArray(a[0])) throw new MathError('sort needs a list')
        const n = a[0].map(v => ({ v, n: v instanceof Q || typeof v === 'number' ? v : (() => { const r = isConst(toExpr(v)) && hasNumericForm(toExpr(v)) ? realValue(toExpr(v), 17) : null; if (!r) throw new MathError('sort needs real numbers'); return r.toNumber() })() }))
        return n.sort((x, y) => (compare('<', x.n, y.n) ? -1 : compare('>', x.n, y.n) ? 1 : 0)).map(x => x.v)
      }
      const fn = p.fns.get(k.name)!, back = line
      if (++depth > 400) throw new MathError(`${k.name} calls itself too many times. Does it have a case where it stops?`)
      const r = steps_(fn.body, { local: new Map(fn.params.map((n, i) => [n, a[i]])), fn })
      depth--; line = back
      return typeof r === 'object' ? r.v : undefined
    }
    const put = (t: Target, v: Val, f: Frame) => {
      const box = f.fn?.locals.has(t.name) ? f.local! : globals
      if (!t.at) { box.set(t.name, v); return }
      const old = read(t.name, f.local, f.fn), k = t.at.map(c => value(c, f))
      if (Array.isArray(old)) { const n = k.length === 1 && (k[0] instanceof Q || typeof k[0] === 'number') ? whole(k[0]) : null; if (n === old.length + 1) { old.push(v); return } old[at(old, k)[0] - 1] = v; return }
      const [i, j] = at(old, k)
      box.set(t.name, mat((old as Extract<Expr, { k: 'mat' }>).rows.map((r, a) => (a === i - 1 ? r.map((x, b) => (b === j! - 1 ? toExpr(v) : x)) : r))))
    }
    const show = (v: Val): Part => shown(toExpr(v), v instanceof Q && v.isInt(), s.settings)
    const print = (parts: Part[]) => { if (run.out.length >= MAX_LINES) throw new Halt(`The program printed ${MAX_LINES} lines, which is the limit`); run.out.push({ line, parts }) }
    const real = (v: Val, what: string): number => { const n = v instanceof Q || typeof v === 'number' ? asNumber(v) : (() => { const e = toExpr(v); return isConst(e) && hasNumericForm(e) ? realValue(e, 17)?.toNumber() : undefined })(); if (n === undefined || !Number.isFinite(n)) throw new MathError(`${what} must be a real number`); return n }
    const simpleNum = (v: Val, what: string): Num => (v instanceof Q || typeof v === 'number' ? v : real(v, what))
    const loop = (body: Step[], f: Frame): Flow | 'go' => { tick(); const r = steps_(body, f); return r === 'break' ? 'break' : typeof r === 'object' ? r : 'go' }
    function steps_(body: Step[], f: Frame): Flow {
      for (const c of body) {
        line = c.line
        tick()
        switch (c.t) {
          case 'let': {
            const old = c.grow ? (f.fn?.locals.has(c.to[0].name) ? f.local! : globals).get(c.to[0].name) : undefined
            if (c.grow && Array.isArray(old)) { old.push(value(c.grow, f)); break }
            const v = c.v.map(x => value(x, f)); c.to.forEach((t, i) => put(t, v[i], f)); break
          }
          case 'if': { const arm = c.arms.find(a => { line = c.line; return test(a.c, f) }), r = steps_(arm ? arm.body : c.other, f); if (r) return r; break }
          case 'for': {
            let k = simpleNum(value(c.from, f), 'The start of the loop')
            const to = simpleNum(value(c.to, f), 'The end of the loop'), by = c.by ? simpleNum(value(c.by, f), 'The step') : D10 ? 1 : Q1, down = asNumber(by) < 0
            if (!asNumber(by)) throw new MathError('The step cannot be 0')
            const first = k
            for (let i = 0; compare(down ? '>=' : '<=', k, to); i++) {
              put({ name: c.v, at: null }, k, f)
              const r = loop(c.body, f)
              if (r === 'break') break
              if (typeof r === 'object') return r
              // Decimals are multiplied, not added up, so that small errors do not grow
              k = first instanceof Q && by instanceof Q ? (k as Q).add(by) : asNumber(first) + (i + 1) * asNumber(by)
            }
            break
          }
          case 'each': { const v = value(c.of, f); if (!Array.isArray(v)) throw new MathError('for … in needs a list'); for (const x of [...v]) { put({ name: c.v, at: null }, x, f); const r = loop(c.body, f); if (r === 'break') break; if (typeof r === 'object') return r } break }
          case 'while': while (test(c.c, f)) { const r = loop(c.body, f); if (r === 'break') break; if (typeof r === 'object') return r; line = c.line } break
          case 'repeat': { const n = whole(simpleNum(value(c.n, f), 'The number of repeats')); if (n === null || n < 0) throw new MathError('repeat needs a whole number, 0 or larger'); for (let i = 0; i < n; i++) { const r = loop(c.body, f); if (r === 'break') break; if (typeof r === 'object') return r } break }
          case 'break': return 'break'
          case 'next': return 'next'
          case 'stop': throw new Halt('')
          case 'return': return { v: c.v ? value(c.v, f) : undefined }
          case 'print': print(c.a.map(x => (typeof x === 'string' ? { s: x } : show(value(x, f))))); break
          case 'show': { const v = work(c.v, f); if (v !== undefined) print([show(v)]); break }
          case 'point': { if (run.points.length >= 5000) throw new Halt('The program drew 5000 points, which is the limit'); run.points.push([real(value(c.x, f), 'x'), real(value(c.y, f), 'y')]); break }
          case 'plot': {
            const names = [...(f.fn ? new Set([...globals.keys(), ...f.local!.keys()]) : globals.keys())], vals = new Map(names.filter(n => has(c.e, n)).map(n => [n, toExpr(read(n, f.local, f.fn))] as const))
            // The graph applies the angle unit to what it reads, and a stored result already has it.
            if (s.settings.angle !== 'rad' && [...vals.values()].some(e => contains(e, x => x.k === 'fn' && !!FUNCTIONS[x.name]?.angle))) throw new MathError('Set the angle unit to RAD to plot a result that contains sin, cos or tan')
            if (contains(c.e, x => x.k === 'fn' && (p.fns.has(x.name) || x.name in HELPERS))) throw new MathError('plot cannot use a function of the program. Store its value in a variable first, or draw it with point.')
            if (run.plots.length >= 30) throw new Halt('The program drew 30 graphs, which is the limit')
            const t = toText(subst(c.e, vals)); if (!run.plots.includes(t)) run.plots.push(t); break
          }
          case 'save': { const text = toStore(toExpr(read(c.name, f.local, f.fn))); run.saved = [...run.saved.filter(q => q.name !== c.as), { name: c.as, text }]; break }
        }
      }
      return undefined
    }
    const plain = new Reader(s, new Map(), new Set(), D10), zero: Frame = { local: null, fn: null }
    for (const a of p.asks) { line = a.line; const t = (inputs[a.name] ?? a.or).trim(); if (!t) throw new MathError(`Fill in "${a.label}" first`); try { globals.set(a.name, value(plain.code(t), zero)) } catch (e) { throw e instanceof MathError ? new MathError(`"${a.label}": ${e.message}`) : e } }
    steps_(p.body, zero)
  } catch (e) {
    if (e instanceof Halt) { if (e.why) run.stopped = e.why } else if (e instanceof ProgramError) run.error = { message: e.message, line: e.line }
    else if (e instanceof MathError) run.error = { message: e.message, line }
    else if (e instanceof RangeError) run.error = { message: /stack/i.test(e.message) ? 'The functions call each other too many times' : 'A number has become too large', line }
    else throw e
  }
  return run
}
/** The questions a program asks before it starts. An unfinished program gives what can be read. */
export function asksOf(src: string): Ask[] {
  return src.split('\n').flatMap((t, i) => { const m = /^input\s+([A-Za-z]\w*)\s*(?:=\s*([^"]*?))?\s*,?\s*(?:"([^"]*)")?$/i.exec(uncomment(t).replace(/[“”]/g, '"').trim()); return m ? [{ name: m[1], or: m[2]?.trim() ?? '', label: m[3] || m[1], line: i + 1 }] : [] })
}
