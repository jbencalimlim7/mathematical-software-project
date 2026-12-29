import { chance } from './random'
import { ALIASES, FUNCTIONS, reserved } from './functions'
import { MathError, trace } from './errors'
import { compileReal } from './compile'
import { D } from './numeric'
import { hasNumericForm, realValue } from './evalnum'
import { names, resolve, type Scope, toStore } from './evaluate'
import { GREEK } from './parser'
import { FAST, Halt, MAX_LINES, type Part, ProgramError, type Run, shown, whole } from './program'
import { type Ex, type Param, pyAsks, readPython, readValue, type St } from './pyread'
import { toText } from './print'
import { Q, Q0, Q1 } from './rational'
import { decide, simplify } from './simplify'
import { BINDERS, contains, dec, type Expr, fn, freeSyms, isConst, isFn, key, list, mat, num, same, subst, sym } from './ast'

/**
 * Runs programs that are written like Python. Whole numbers and fractions stay exact, letters that
 * have no value are unknowns, and what is not plain arithmetic goes to the engine of the calculator.
 */
class Tup { constructor(readonly a: Val[]) {} }
class Dict { readonly m = new Map<string, [Val, Val]>() }
class Range { readonly length: number; constructor(readonly from: number, readonly to: number, readonly step: number) { this.length = Math.max(0, Math.ceil((to - from) / step)) } }
class Func { constructor(readonly name: string, readonly params: string[], readonly or: (Val | undefined)[], readonly body: (f: Frame) => Flow, readonly up: Frame) {} }
class Built { constructor(readonly name: string, readonly call: (a: Val[], kw: Kw) => Val) {} }
class Module { constructor(readonly name: string) {} }
type Val = Q | number | boolean | string | null | Val[] | Tup | Dict | Range | Func | Built | Module | Expr
type Kw = Map<string, Val>
interface Frame { v: Map<string, Val>; up: Frame | null }
type Flow = 'break' | 'next' | { v: Val } | undefined
type Get = (f: Frame) => Val
interface Ctx { sc: Names; /** Letters that stay unknowns here, such as x in diff(…, x). */ held: ReadonlySet<string>; loop: boolean; fn: boolean }

/** The names of a program, a function or a comprehension. */
class Names {
  readonly own = new Set<string>(); readonly global = new Set<string>(); readonly defs = new Set<string>()
  constructor(readonly up: Names | null) {}
  root(): Names { return this.up?.root() ?? this }
  /** How many frames up a name lives, or -1. */
  find(n: string): number { if (this.global.has(n)) { let k = 0; for (let s: Names = this; s.up; s = s.up) k++; return k } let k = 0; for (let s: Names | null = this; s; s = s.up, k++) if (s.own.has(n)) return k; return -1 }
}
function bound(x: Ex, add: (n: string) => void): void { if (x.k === 'name') add(x.n); else if (x.k === 'tuple' || x.k === 'list') x.a.forEach(y => bound(y, add)) }
/** Every name that gets a value in these lines. A function keeps its own. */
function collect(body: St[], sc: Names): void {
  const out = new Set<string>(), found: string[] = [], add = (n: string) => { found.push(n) }
  const go = (b: St[]): void => { for (const s of b) switch (s.t) {
    case 'set': s.to.forEach(x => bound(x, add)); break
    case 'change': bound(s.to, add); break
    case 'for': bound(s.to, add); go(s.body); go(s.other); break
    case 'while': go(s.body); go(s.other); break
    case 'if': s.arms.forEach(a => go(a.body)); go(s.other); break
    case 'def': add(s.n); sc.defs.add(s.n); break
    case 'outer': s.n.forEach(n => { out.add(n); if (s.global && sc.up) { sc.global.add(n); sc.root().own.add(n) } }); break
    case 'import': if (s.names) s.names.forEach(([a, b2]) => { if (a === '*') Object.keys(MODULES[s.of] ?? {}).forEach(add); else add(b2) }); else add(s.as ?? s.of)
  } }
  go(body)
  found.forEach(n => { if (!out.has(n)) sc.own.add(n) })
}

const LONG = 10n ** 1500n, HUGE = 1n << 400000n, TINY = -HUGE, MAX_ITEMS = 1000000
const isExpr = (v: Val): v is Expr => typeof v === 'object' && v !== null && 'k' in v
const isSeq = (v: Val): v is Val[] | Tup | Range | string => Array.isArray(v) || v instanceof Tup || v instanceof Range || typeof v === 'string'
const numOf = (v: Val): Q | number | undefined => (v instanceof Q || typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? Q1 : Q0) : undefined)
const asNumber = (v: Q | number) => (typeof v === 'number' ? v : v.toNumber())
const kind = (v: Val): string => (v === null ? 'None' : typeof v === 'string' ? 'text' : typeof v === 'boolean' ? 'True or False' : v instanceof Q || typeof v === 'number' ? 'a number' : Array.isArray(v) ? 'a list' : v instanceof Tup ? 'a tuple' : v instanceof Dict ? 'a dictionary' : v instanceof Range ? 'a range' : v instanceof Func || v instanceof Built ? 'a function' : v instanceof Module ? 'a module' : v.k === 'mat' ? 'a matrix' : v.k === 'rel' ? 'an equation' : 'an expression')
const fail = (m: string): never => { throw new MathError(m) }
const ANGLES = (e: Expr) => contains(e, x => x.k === 'fn' && !!FUNCTIONS[x.name]?.angle)

function toExpr(v: Val): Expr {
  if (v instanceof Q) return num(v)
  if (typeof v === 'number') return Number.isFinite(v) ? dec(new D(v)) : v > 0 ? sym('inf') : { k: 'neg', x: sym('inf') }
  if (typeof v === 'boolean') return num(v ? 1 : 0)
  if (Array.isArray(v)) return list(v.map(toExpr))
  if (v instanceof Tup) return list(v.a.map(toExpr))
  if (v instanceof Range) return list(items(v).map(toExpr))
  if (isExpr(v)) return v
  return fail(v === null ? 'A value is missing here: None cannot be used in a calculation. Does a function end without return?' : `${kind(v)[0].toUpperCase()}${kind(v).slice(1)} cannot be used in this calculation`)
}
/** A list of lists is a matrix for the matrix functions, and a list of numbers is a row or a column. */
function toMat(v: Val, column = false): Expr {
  if (!isSeq(v) || typeof v === 'string') return toExpr(v)
  const a = items(v)
  if (!a.length) fail('A matrix needs at least one row')
  if (!isSeq(a[0])) return column ? mat(a.map(x => [toExpr(x)])) : mat([a.map(toExpr)])
  const rows = a.map(r => (isSeq(r) && typeof r !== 'string' ? items(r).map(toExpr) : fail('Every row of a matrix must be a list')))
  if (rows.some(r => r.length !== rows[0].length || !r.length)) fail('The rows of the matrix do not have the same length')
  return mat(rows)
}
/** The items of a value, as a list that may be the value itself. */
function items(v: Val): Val[] {
  if (Array.isArray(v)) return v
  if (v instanceof Tup) return v.a
  if (typeof v === 'string') return [...v]
  if (v instanceof Dict) return [...v.m.values()].map(p => p[0])
  if (v instanceof Range) { if (v.length > MAX_ITEMS) fail('This range is too long to become a list'); return Array.from({ length: v.length }, (_, i) => Q.of(v.from + i * v.step)) }
  if (isExpr(v) && v.k === 'mat') return v.rows.map(r => r.map(x => (x.k === 'num' ? x.v : x)))
  return fail(numOf(v) !== undefined ? 'A number cannot be used as a list. Use range(n) to count.' : `${kind(v)} cannot be used as a list`)
}

// ------------------------------------------------------------------ text

let settings: Scope['settings']
const about = (v: Q | number | Expr) => (typeof v === 'number' && !Number.isFinite(v) ? { text: Number.isNaN(v) ? 'nan' : v > 0 ? 'inf' : '-inf', latex: v > 0 ? '\\infty' : '-\\infty' } : shown(toExpr(v), v instanceof Q && v.isInt(), settings))
const REL: Record<string, string> = { '=': '==' }
function str(v: Val, quoted = false): string {
  if (typeof v === 'string') return quoted ? `'${v.replace(/\n/g, '\\n')}'` : v
  if (v === null) return 'None'
  if (typeof v === 'boolean') return v ? 'True' : 'False'
  if (Array.isArray(v)) return `[${v.map(x => str(x, true)).join(', ')}]`
  if (v instanceof Tup) return `(${v.a.map(x => str(x, true)).join(', ')}${v.a.length === 1 ? ',' : ''})`
  if (v instanceof Dict) return `{${[...v.m.values()].map(([k, x]) => `${str(k, true)}: ${str(x, true)}`).join(', ')}}`
  if (v instanceof Range) return `range(${v.from}, ${v.to}${v.step === 1 ? '' : `, ${v.step}`})`
  if (v instanceof Func || v instanceof Built) return `<function ${v.name}>`
  if (v instanceof Module) return `<module ${v.name}>`
  return about(v).text
}
const part = (v: Val): Part => (v instanceof Q || typeof v === 'number' || (isExpr(v) && v.k !== 'list') ? about(v) : { s: str(v) })
/** The part after the colon in f"{x:.2f}". */
function format(v: Val, spec: string): string {
  if (!spec) return str(v)
  const m = /^(?:(.)?([<>^]))?([+ ])?(0)?(\d+)?(,)?(?:\.(\d+))?([dfFeEgGs%])?$/.exec(spec)
  if (!m) return fail(`":${spec}" is not a known format. Use for example :.2f for two decimals or :>8 for a width of 8.`)
  const [, pad, side, sign, zero, wide, comma, places, type] = m
  let t = str(v), n = numOf(v)
  if (n === undefined && isExpr(v) && isConst(v) && hasNumericForm(v)) n = realValue(v, 40)?.toNumber()
  if (type && type !== 's' && n === undefined) fail(`":${spec}" needs a number`)
  const numeric = n !== undefined && type !== 's'
  if (numeric && (type || places || comma || sign)) {
    let x = n instanceof Q ? new D(n.n.toString()).div(n.d.toString()) : isExpr(v) ? realValue(v, 40)! : new D(n!)
    const neg = x.lt(0), p = places === undefined ? 6 : Number(places)
    x = x.abs()
    if (type === 'd') { if (!x.isInteger()) fail(`":${spec}" needs a whole number. Use :.2f for decimals.`); t = x.toFixed(0) }
    else if (type === 'f' || type === 'F') t = x.toFixed(p); else if (type === '%') t = `${x.times(100).toFixed(p)}%`
    else if (type === 'e' || type === 'E') { t = x.toExponential(p).replace(/e([+-])(\d)$/, 'e$10$2'); if (type === 'E') t = t.toUpperCase() }
    else if (type || places) { const r = x.toSignificantDigits(Math.max(1, p)); t = r.e < -4 || r.e >= Math.max(1, p) ? r.toExponential().replace(/e([+-])(\d)$/, 'e$10$2') : r.toFixed() }
    else t = about(n instanceof Q ? n.abs() : Math.abs(n!)).text
    if (comma) t = t.replace(/^\d+/, d => d.replace(/\B(?=(\d{3})+$)/g, ','))
    t = `${neg ? '-' : sign ?? ''}${t}`
  } else if (places && !numeric) t = t.slice(0, Number(places))
  const w = Number(wide ?? 0), gap = w - t.length, fill = pad ?? (zero ? '0' : ' ')
  if (w > 1000) fail('This width is too large')
  if (gap <= 0) return t
  if (zero && !side && /^[+ -]/.test(t)) return `${t[0]}${'0'.repeat(gap)}${t.slice(1)}`
  const how = side ?? (numeric ? '>' : '<')
  return how === '<' ? t + fill.repeat(gap) : how === '>' ? fill.repeat(gap) + t : fill.repeat(Math.floor(gap / 2)) + t + fill.repeat(Math.ceil(gap / 2))
}
/** The known name that is closest to a misspelt one. */
export function nearest(n: string, all: Iterable<string>): string | null {
  let best: string | null = null, least = n.length < 4 ? 1.5 : 2.5
  const low = n.toLowerCase()
  for (const c of all) {
    if (Math.abs(c.length - n.length) >= least) continue
    const b = c.toLowerCase(); let row = Array.from({ length: b.length + 1 }, (_, i) => i)
    for (let i = 1; i <= low.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (low[i - 1] === b[j - 1] ? 0 : 1)); row = next }
    if (row[b.length] < least) { least = row[b.length]; best = c }
  }
  return best
}
const hint = (n: string, all: Iterable<string>) => { const c = nearest(n, all); return c ? ` Did you mean ${c}?` : '' }

/** What each module offers, with the name of the calculator's function. `*` marks what is made below. */
const MODULES: Record<string, Record<string, string>> = {
  math: { ...Object.fromEntries(['sqrt', 'cbrt', 'exp', 'floor', 'ceil', 'trunc', 'gcd', 'lcm', 'factorial', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh', 'gamma', 'erf', 'erfc'].map(n => [n, n])), fabs: 'abs', comb: 'nCr', perm: 'nPr', ...Object.fromEntries(['log', 'log2', 'log10', 'pow', 'hypot', 'isqrt', 'prod', 'degrees', 'radians', 'isclose', 'fsum', 'pi', 'e', 'tau', 'inf'].map(n => [n, '*'])) },
  random: { random: '*', randint: '*', uniform: '*', choice: '*', shuffle: '*', sample: '*' },
  fractions: { Fraction: '*' },
}
/** Functions of the modules that also work without import, unless the calculator has one with that name. */
const EXTRA = ['log2', 'log10', 'hypot', 'isqrt', 'uniform', 'choice', 'shuffle', 'sample', 'Fraction', 'isclose', 'fabs', 'fsum'], HOME: Record<string, string> = Object.fromEntries(EXTRA.map(n => [n, Object.keys(MODULES).find(m => n in MODULES[m])!]))
const CORE = ['print', 'input', 'len', 'range', 'sum', 'min', 'max', 'abs', 'round', 'sorted', 'reversed', 'enumerate', 'zip', 'map', 'filter', 'list', 'tuple', 'dict', 'str', 'int', 'float', 'bool', 'any', 'all', 'pow', 'divmod', 'prod', 'exit', 'quit', 'Matrix', 'plot', 'point', 'save', 'decimals']
/** The names that the editor colours as functions. */
export const PY_NAMES = new Set([...CORE, ...EXTRA, 'math', 'random', 'append'])
const METHODS: Record<string, string[]> = {
  'a list': ['append', 'pop', 'insert', 'remove', 'sort', 'reverse', 'index', 'count', 'extend', 'copy', 'clear'], text: ['upper', 'lower', 'strip', 'split', 'join', 'replace', 'startswith', 'endswith', 'count', 'find', 'isdigit', 'title'],
  'a dictionary': ['keys', 'values', 'items', 'get', 'pop', 'copy', 'clear'], 'a tuple': ['index', 'count'],
}

/** Runs a program. It ends by itself after `limit` milliseconds and keeps what it has printed so far. */
/** Looks at a program before each of its lines runs: the line, and the names with their values, from the innermost function out. */
export type Watch = (line: number, vars: { name: string; of: string; v: string }[], run: Run) => void
export function runPython(src: string, inputs: Record<string, string>, s: Scope, limit = 10000, watch?: Watch): Run {
  const run: Run = { out: [], plots: [], points: [], saved: [], decimals: false }, until = Date.now() + limit
  let line = 1, steps = 0, depth = 0, open: string | null = null, D10 = false, drawing = false
  settings = s.settings
  const say = (parts: Part[]) => { if (run.out.length >= MAX_LINES) throw new Halt(`The program printed ${MAX_LINES} lines, which is the limit`); run.out.push({ line, parts }) }
  const flush = () => { if (open !== null && run.out.length < MAX_LINES) run.out.push({ line, parts: [{ s: open }] }); open = null }
  const tick = () => { if ((++steps & 127) === 0 && Date.now() > until) throw new Halt(`The program was stopped after ${limit / 1000} seconds. Does a loop never end?`) }
  const N = (k: number | bigint): Val => (D10 ? Number(k) : Q.of(k))

  // -- numbers
  const fit = (q: Q | number): Val => {
    if (typeof q === 'number') { if (Number.isNaN(q)) fail('This has no value as a decimal number'); return q }
    if (D10) return q.toNumber()
    if (q.d !== 1n && q.d > LONG) throw new MathError('These fractions have become too long to keep exact. Write decimals() on the first line to calculate with decimals instead.', 'limit')
    if (q.n > HUGE || q.n < TINY) throw new MathError('This number has become too large', 'limit')
    return q
  }
  function toVal(e: Expr): Val {
    if (e.k === 'num') return fit(e.v)
    if (e.k === 'dec') return e.v.toNumber()
    if (e.k === 'list') return e.a.map(toVal)
    if (e.k === 'sym') return e.name === 'inf' ? Infinity : D10 && isConst(e) && hasNumericForm(e) ? realValue(e, 17)?.toNumber() ?? e : e
    if (e.k === 'rel' || isFn(e, 'and') || isFn(e, 'or')) return decide(e) ?? e
    if (e.k !== 'mat' && isConst(e) && (D10 || contains(e, x => x.k === 'dec')) && hasNumericForm(e)) { const v = realValue(e, 17); if (v) return v.toNumber() }
    return e
  }
  const solveFor = (e: Expr) => toVal(simplify(e))
  const intOf = (v: Val, what: string): number => { const n = numOf(v), k = n === undefined ? null : whole(n); return k ?? fail(`${what} must be a whole number${typeof v === 'string' ? '. Use int(…) to turn text into a number.' : ''}`) }
  const realOf = (v: Val, what: string): number => { const n = numOf(v) ?? (isExpr(v) && isConst(v) && hasNumericForm(v) ? realValue(v, 17)?.toNumber() : undefined); return n === undefined || !Number.isFinite(asNumber(n)) ? fail(`${what} must be a real number`) : asNumber(n) }
  const NAMES: Record<string, string> = { '+': 'add', '-': 'subtract', '*': 'multiply', '/': 'divide', '//': 'divide', '%': 'divide', '**': 'raise', '@': 'multiply' }
  function arith(op: string, a: Val, b: Val): Val {
    const x = numOf(a), y = numOf(b)
    if (x !== undefined && y !== undefined) {
      if (x instanceof Q && y instanceof Q) switch (op) {
        case '+': return fit(x.add(y)); case '-': return fit(x.sub(y)); case '*': return fit(x.mul(y)); case '/': return fit(x.div(y))
        case '//': return fit(new Q(x.div(y).floor())); case '%': return fit(FAST.mod([x, y])!)
        case '**': { const k = whole(y); if (k !== null && Math.abs(k) <= 20000 && !(x.isZero() && k < 0)) return fit(x.pow(k)); if (k !== null && Math.abs(k) > 20000 && !x.abs().isOne() && !x.isZero()) fail('This power is too large to calculate exactly. Use float(…) for a decimal number.') }
      } else {
        const p = asNumber(x), q = asNumber(y)
        if ('/%'.includes(op[0]) && !q) fail('Division by zero')
        switch (op) { case '+': return fit(p + q); case '-': return fit(p - q); case '*': return fit(p * q); case '/': return fit(p / q); case '//': return Math.floor(p / q); case '%': return p - q * Math.floor(p / q); case '**': { const r = p ** q; if (!p && q < 0) fail('Division by zero'); if (!Number.isNaN(r)) { if (!Number.isFinite(r) && Number.isFinite(p) && Number.isFinite(q)) fail('This number is too large for a decimal'); return r } } }
      }
    }
    const L = isSeq(a) && !(a instanceof Range), R = isSeq(b) && !(b instanceof Range)
    if (L || R) {
      const matrix = (isExpr(a) && a.k === 'mat') || (isExpr(b) && b.k === 'mat')
      if (matrix && typeof a !== 'string' && typeof b !== 'string') return arith(op, L ? toMat(a, true) : a, R ? toMat(b, true) : b)
      if (op === '+') { if (typeof a === 'string' && typeof b === 'string') { if (a.length + b.length > MAX_ITEMS) fail('This text has become too long'); return a + b } if (Array.isArray(a) && Array.isArray(b)) return [...a, ...b]; if (a instanceof Tup && b instanceof Tup) return new Tup([...a.a, ...b.a]) }
      if (op === '*' && (x !== undefined || y !== undefined)) {
        const v = L ? a : b, k = L ? y : x
        if (typeof v !== 'string' && (k === undefined || whole(k) === null)) fail('A list can only be repeated a whole number of times. To multiply every item, write [2*x for x in L].')
        const n = Math.max(0, intOf(L ? b : a, 'The number of copies')), size = (v instanceof Tup ? v.a : v as string).length * n
        if (size > MAX_ITEMS) fail('This is too long')
        return typeof v === 'string' ? v.repeat(n) : v instanceof Tup ? new Tup(Array.from({ length: n }, () => v.a).flat()) : Array.from({ length: n }, () => v as Val[]).flat()
      }
      const text = typeof a === 'string' || typeof b === 'string'
      fail(text ? `You cannot ${NAMES[op]} ${kind(a)} and ${kind(b)}. ${op === '+' ? 'Use str(x) to turn a number into text, or put a comma between them in print.' : 'Use int(…) or float(…) to turn text into a number.'}` : `You cannot ${NAMES[op]} ${kind(a)} and ${kind(b)}. To work on every item, write [2*x for x in L].`)
    }
    const p = toExpr(a), q = toExpr(b)
    if (op === '//' || op === '%') return engine(op === '%' ? 'mod' : 'floor', op === '%' ? [a, b] : [arith('/', a, b)])
    return solveFor(op === '+' ? { k: 'add', a: [p, q] } : op === '-' ? { k: 'add', a: [p, { k: 'neg', x: q }] } : op === '/' ? { k: 'div', n: p, d: q } : op === '**' ? { k: 'pow', b: p, e: q } : { k: 'mul', a: [p, q] })
  }
  const minus = (v: Val): Val => { const n = numOf(v); return n === undefined ? (isSeq(v) || !isExpr(v) ? fail(`${kind(v)} cannot have a minus sign`) : solveFor({ k: 'neg', x: v })) : typeof n === 'number' ? -n : n.neg() }

  // -- comparing
  function equal(a: Val, b: Val): boolean | Expr {
    const x = numOf(a), y = numOf(b)
    if (x !== undefined && y !== undefined) return x instanceof Q && y instanceof Q ? x.eq(y) : asNumber(x) === asNumber(y)
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => equal(v, b[i]) === true)
    if (a instanceof Tup && b instanceof Tup) return equal(a.a, b.a)
    if (a instanceof Dict && b instanceof Dict) return a.m.size === b.m.size && [...a.m].every(([k, v]) => { const w = b.m.get(k); return !!w && equal(v[1], w[1]) === true })
    if ((isExpr(a) || x !== undefined) && (isExpr(b) || y !== undefined)) { const p = toExpr(a), q = toExpr(b); if (p.k === 'mat' || q.k === 'mat') return same(p, q); if (same(p, q)) return true; const e = { k: 'rel', op: '=', l: p, r: q } as Expr; return decide(e) ?? e }
    return a === b
  }
  function order(a: Val, b: Val): number | null {
    const x = numOf(a), y = numOf(b)
    if (x !== undefined && y !== undefined) return x instanceof Q && y instanceof Q ? x.cmp(y) : asNumber(x) - asNumber(y) || 0
    if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0
    const p = Array.isArray(a) && Array.isArray(b) ? [a, b] : a instanceof Tup && b instanceof Tup ? [a.a, b.a] : null
    if (p) { for (let i = 0; i < Math.min(p[0].length, p[1].length); i++) { const c = equal(p[0][i], p[1][i]) === true ? 0 : order(p[0][i], p[1][i]); if (c) return c } return p[0].length - p[1].length }
    if ((isExpr(a) || x !== undefined) && (isExpr(b) || y !== undefined)) { const t = decide({ k: 'rel', op: '<', l: toExpr(a), r: toExpr(b) }); return t === null ? null : t ? -1 : equal(a, b) === true ? 0 : 1 }
    return fail(`You cannot compare ${kind(a)} with ${kind(b)}.${typeof a === 'string' || typeof b === 'string' ? ' Use int(…) or float(…) to turn text into a number.' : ''}`)
  }
  const sure = (a: Val, b: Val): number => order(a, b) ?? fail(`${str(a)} and ${str(b)} cannot be put in order`)
  function compare(op: string, a: Val, b: Val): boolean | Expr {
    switch (op) {
      case '==': return equal(a, b)
      case '!=': { const t = equal(a, b); return typeof t === 'boolean' ? !t : { k: 'rel', op: '!=', l: toExpr(a), r: toExpr(b) } as Expr }
      case 'is': return a === b || (a !== null && b !== null && equal(a, b) === true)
      case 'is not': return compare('is', a, b) !== true
      case 'not in': return !compare('in', a, b)
      case 'in': return typeof b === 'string' ? (typeof a === 'string' ? b.includes(a) : fail('Only text can be looked for inside text')) : b instanceof Dict ? b.m.has(keyOf(a)) : items(b).some(v => equal(v, a) === true)
    }
    const c = order(a, b)
    if (c === null) return { k: 'rel', op, l: toExpr(a), r: toExpr(b) } as Expr
    return Number.isNaN(c) ? false : op === '<' ? c < 0 : op === '>' ? c > 0 : op === '<=' ? c <= 0 : c >= 0
  }
  function truth(v: Val): boolean {
    if (typeof v === 'boolean') return v
    if (v === null) return false
    if (v instanceof Q) return !v.isZero()
    if (typeof v === 'number') return v !== 0
    if (typeof v === 'string') return !!v
    if (isExpr(v)) {
      const free = [...freeSyms(v)]
      if (free.length) fail(`This condition cannot be decided, because ${free.join(' and ')} ${free.length > 1 ? 'have' : 'has'} no value`)
      const n = isConst(v) && hasNumericForm(v) ? realValue(v, 15) : null
      return n ? !n.isZero() : v.k === 'mat' || fail('This is not a condition. Compare two values, for example x > 0')
    }
    return isSeq(v) ? (v instanceof Tup ? v.a : v).length > 0 : v instanceof Dict ? v.m.size > 0 : true
  }
  function keyOf(v: Val): string {
    const n = numOf(v)
    if (n !== undefined) { const k = whole(n); return `n${k ?? (n instanceof Q ? n.toString() : n)}` }
    if (typeof v === 'string') return `s${v}`
    if (v instanceof Tup) return `t${v.a.map(x => { const k = keyOf(x); return `${k.length}:${k}` }).join('')}`
    return v === null ? '-' : isExpr(v) ? `e${key(v)}` : fail(`${kind(v)} cannot be a key of a dictionary. Use a number, text or a tuple.`)
  }

  // -- the functions of the calculator
  const fast = new Map<string, ((...x: number[]) => number) | null>()
  function engine(name: string, a: Val[], radians = false): Val {
    const mine = Object.hasOwn(s.fns, name), f = mine ? null : FUNCTIONS[name], n = a.map(numOf), real = n.every(x => x !== undefined)
    if (f && (a.length < f.n[0] || a.length > f.n[1])) fail(`${name} takes ${f.n[0] === f.n[1] ? f.n[0] : f.n[1] > 90 ? `${f.n[0]} or more` : `${f.n[0]} to ${f.n[1]}`} value${f.n[1] === 1 ? '' : 's'}, but got ${a.length}`)
    if (!mine && real && Object.hasOwn(FAST, name)) { const r = FAST[name](n as Q[]); if (r !== undefined) return name === 'isprime' ? !(r as Q).isZero() : fit(r) }
    const set = { ...s, settings: { ...s.settings, angle: radians || drawing ? 'rad' as const : s.settings.angle } }
    // Decimals are compiled the way graphs do it
    if (f && real && a.length && !BINDERS.has(name) && n.some(x => typeof x === 'number') && f.cat !== 'Integers' && !drawing) {
      const id = `${name} ${a.length} ${set.settings.angle}`
      let g = fast.get(id)
      if (g === undefined) { try { const v = a.map((_, i) => `x${i}`); g = compileReal(resolve(fn(name, ...v.map(sym)), set, v), v) } catch { g = null } fast.set(id, g) }
      const r = g?.(...n.map(x => asNumber(x!)))
      if (r !== undefined && Number.isFinite(r)) return r
    }
    const cat = f?.cat ?? '', x = a.map((v, i) => { const k = typeof v === 'number' ? whole(v) : null; return k !== null && cat === 'Integers' ? num(k) : cat === 'Matrix' || cat === 'Vector' ? toMat(v, name === 'linsolve' && i === 1) : toExpr(v) })
    if (BINDERS.has(name) && x.length > 1) {
      const v = x[1]
      if (v.k !== 'sym' && !(v.k === 'list' && v.a.every(y => y.k === 'sym'))) fail(`The second value of ${name} must be a letter, as in ${name === 'sum' || name === 'prod' ? `${name}(k**2, k, 1, 10)` : name === 'solve' ? 'solve(x**2 == 4, x)' : `${name}(x**2, x)`}`)
    }
    // The values have their angle unit already, so only the function itself is resolved
    const ids = x.map((_, i) => `#${i}`), shell = fn(name, ...x.map((v, i) => (i === 1 && BINDERS.has(name) ? v : sym(ids[i]))))
    const go = (w: Scope) => solveFor(subst(resolve(shell, w, ids), new Map(x.map((v, i) => [ids[i], v]))))
    if (drawing && s.settings.angle !== 'rad' && f?.angle && x.every(isConst)) { const r = go(s); return isExpr(r) && hasNumericForm(r) ? realValue(r, 17)?.toNumber() ?? r : r }
    const r = go(set)
    if (name === 'solve') return solutions(r)
    return name === 'isprime' ? truth(r) : r
  }
  /** The engine writes solutions as x = 2. A program needs the values: a list, or a dictionary for each solution of a system. */
  function solutions(v: Val): Val {
    if (!Array.isArray(v) || !v.length) return v
    type Eq = Extract<Expr, { k: 'rel' }>
    const eq = (w: Val): w is Eq => !Array.isArray(w) && isExpr(w) && w.k === 'rel' && w.op === '=' && w.l.k === 'sym', set = (w: Eq[]) => dict(w.map(e => [e.l, toVal(e.r)] as [Val, Val]))
    if (v.every(w => Array.isArray(w) && w.every(eq))) return v.map(w => set(w as Eq[]))
    if (!v.every(eq)) return v
    const of = new Set((v as Eq[]).map(e => key(e.l)))
    return of.size === 1 ? (v as Eq[]).map(e => toVal(e.r)) : [set(v as Eq[])]
  }
  const calc = (name: string) => new Built(name, (a, kw) => { if (kw.size) fail(`${name} does not take ${[...kw.keys()][0]}=`); return engine(name, a) })
  function fromModule(m: string, n: string): Val {
    const how = MODULES[m][n]
    if (how === undefined) return fail(`${m} has no ${n}.${hint(n, Object.keys(MODULES[m]))}`)
    if (how !== '*') return new Built(n, a => engine(how, a, true))
    const b = (lo: number, hi: number, f: (a: Val[]) => Val) => new Built(n, a => { if (a.length < lo || a.length > hi) fail(`${n} takes ${lo === hi ? lo : `${lo} to ${hi}`} value${hi === 1 ? '' : 's'}, but got ${a.length}`); return f(a) })
    const any = (lo: number, hi: number) => lo + Math.floor(chance() * (hi - lo + 1))
    switch (n) {
      case 'log': return b(1, 2, a => (a.length === 1 ? engine('ln', a) : engine('log', a)))
      case 'log2': return b(1, 1, a => engine('log', [a[0], N(2)])); case 'log10': return b(1, 1, a => engine('log', a))
      case 'pow': return b(2, 2, a => arith('**', a[0], a[1])); case 'hypot': return new Built(n, a => engine('sqrt', [a.reduce((t, x) => arith('+', t, arith('*', x, x)), N(0))]))
      case 'isqrt': return b(1, 1, a => { if (intOf(a[0], 'The value') < 0) fail('isqrt needs a value of 0 or more'); return engine('floor', [engine('sqrt', a)]) })
      case 'prod': return b(1, 1, a => items(a[0]).reduce((t, x) => arith('*', t, x), N(1))); case 'fsum': return b(1, 1, a => items(a[0]).reduce((t, x) => arith('+', t, x), N(0)))
      case 'degrees': return b(1, 1, a => arith('/', arith('*', a[0], N(180)), pi())); case 'radians': return b(1, 1, a => arith('/', arith('*', a[0], pi()), N(180)))
      case 'isclose': return b(2, 2, a => { const x = realOf(a[0], 'The first value'), y = realOf(a[1], 'The second value'); return Math.abs(x - y) <= 1e-9 * Math.max(Math.abs(x), Math.abs(y)) })
      case 'pi': return pi(); case 'e': return toVal(sym('e')); case 'tau': return arith('*', N(2), pi()); case 'inf': return Infinity
      case 'random': return b(0, 0, () => chance()); case 'uniform': return b(2, 2, a => { const x = realOf(a[0], 'The first value'), y = realOf(a[1], 'The second value'); return x + (y - x) * chance() })
      case 'randint': return b(2, 2, a => { const x = intOf(a[0], 'The first value'), y = intOf(a[1], 'The second value'); return x > y ? fail('randint needs the smaller number first') : N(any(x, y)) })
      case 'choice': return b(1, 1, a => { const v = items(a[0]); return v.length ? v[any(0, v.length - 1)] : fail('choice needs a list with items') })
      case 'shuffle': return b(1, 1, a => { const v = a[0]; if (!Array.isArray(v)) return fail('shuffle needs a list'); for (let i = v.length - 1; i > 0; i--) { const j = any(0, i); [v[i], v[j]] = [v[j], v[i]] } return null })
      case 'sample': return b(2, 2, a => { const v = [...items(a[0])], k = intOf(a[1], 'The number of items'); if (k < 0 || k > v.length) fail(`The list has only ${v.length} items`); return Array.from({ length: k }, () => v.splice(any(0, v.length - 1), 1)[0]) })
      default: return b(1, 2, a => (a.length === 2 ? arith('/', a[0], a[1]) : typeof a[0] === 'string' ? toVal(num(a[0].split('/').map(t => Q.parse(t.trim())).reduce((x, y) => x.div(y)))) : typeof a[0] === 'number' ? Q.parse(String(a[0])) : a[0]))
    }
  }
  const pi = () => toVal(sym('pi'))

  // -- calling
  function invoke(g: Val, a: Val[], kw: Kw): Val {
    if (g instanceof Built) return g.call(a, kw)
    if (!(g instanceof Func)) return fail(g instanceof Module ? `${g.name} is a module. Write ${g.name}.${g.name === 'random' ? 'random' : Object.keys(MODULES[g.name])[0]}(…)` : `${kind(g)} cannot be called like a function. ${numOf(g) !== undefined || isExpr(g) ? 'Write * to multiply.' : isSeq(g) ? 'Use square brackets for an item: L[0].' : ''}`.trim())
    const v = new Map<string, Val>(), p = g.params, need = g.or.filter(x => x === undefined).length
    if (a.length > p.length) fail(`${g.name} takes ${p.length} value${p.length === 1 ? '' : 's'}, but got ${a.length}`)
    a.forEach((x, i) => v.set(p[i], x))
    for (const [n, x] of kw) { if (!p.includes(n)) fail(`${g.name} has no value called ${n}.${hint(n, p)}`); if (v.has(n)) fail(`${g.name} gets ${n} twice`); v.set(n, x) }
    p.forEach((n, i) => { if (!v.has(n)) { const d = g.or[i]; if (d === undefined) fail(`${g.name} takes ${need}${need < p.length ? ' or more' : ''} value${need === 1 ? '' : 's'}, but ${n} is missing`); v.set(n, d!) } })
    if (++depth > 1000) fail(`${g.name} calls itself too many times. Does it have a case where it stops?`)
    tick()
    const back = line, r = g.body({ v, up: g.up })
    depth--; line = back
    return typeof r === 'object' ? r.v : null
  }
  const NONE: Kw = new Map()
  const flag = (kw: Kw, n: string) => { const v = kw.get(n); return v !== undefined && truth(v) }
  const only = (name: string, kw: Kw, ok: string[]) => { for (const n of kw.keys()) if (!ok.includes(n)) fail(`${name} does not take ${n}=.${ok.length ? ` It takes ${ok.join(' and ')}.` : ''}`) }
  const arranged = (v: Val[], kw: Kw): Val[] => { const k = kw.get('key'), w = v.map(x => ({ x, k: k === undefined || k === null ? x : invoke(k, [x], NONE) })), d = flag(kw, 'reverse') ? -1 : 1; return w.sort((p, q) => d * sure(p.k, q.k)).map(p => p.x) }
  const best = (name: string, d: number) => (a: Val[], kw: Kw): Val => {
    only(name, kw, ['key', 'default'])
    const v = a.length === 1 ? items(a[0]) : a, k = kw.get('key')
    if (!v.length) return kw.get('default') ?? fail(`${name} needs at least one value`)
    if (k === undefined && v.some(x => isExpr(x) && !isConst(x))) return engine(name, v)
    let b = v[0], c = k ? invoke(k, [b], NONE) : b
    for (const x of v.slice(1)) { const y = k ? invoke(k, [x], NONE) : x; if (d * sure(y, c) > 0) { b = x; c = y } }
    return b
  }
  const integer = (v: Val, base?: Val): Val => {
    if (typeof v === 'string') { const t = v.trim().replace(/_/g, ''); if (base !== undefined) { const b = intOf(base, 'The base'), n = [...t.toLowerCase().replace(/^0[xbo]/, '')].reduce((k, c) => { const d = parseInt(c, 36); return Number.isNaN(d) || d >= b ? fail(`"${v}" is not a whole number in base ${b}`) : k * BigInt(b) + BigInt(d) }, 0n); return N(n) } return /^[+-]?\d+$/.test(t) ? N(BigInt(t)) : fail(`int cannot read "${v}" as a whole number`) }
    const n = numOf(v)
    if (n instanceof Q) return N(n.n / n.d)
    if (typeof n === 'number') return Number.isFinite(n) ? N(BigInt(Math.trunc(n))) : fail('This number is too large')
    const e = toExpr(v), x = isConst(e) && hasNumericForm(e) ? realValue(e, 60) : null
    return x ? N(BigInt(x.trunc().toFixed(0))) : fail(`int needs a number, but got ${kind(v)}`)
  }
  const decimal = (v: Val): Val => { if (typeof v === 'string') { const t = v.trim().toLowerCase().replace(/_/g, ''); if (/^[+-]?inf(?:inity)?$/.test(t)) return t[0] === '-' ? -Infinity : Infinity; return t && Number.isFinite(Number(t)) ? Number(t) : fail(`float cannot read "${v}" as a number`) } const n = numOf(v); return n !== undefined ? asNumber(n) : realOf(v, 'The value of float') }
  const rounded = (a: Val[]): Val => {
    const n = numOf(a[0]), k = a.length > 1 && a[1] !== null ? intOf(a[1], 'The number of places') : 0
    if (n === undefined || Math.abs(k) > 300) return engine('round', a)
    const ten = Q.of(10n ** BigInt(Math.abs(k))), up = k < 0 ? ten.inv() : ten, half = Q.of(1, 2)
    if (n instanceof Q) { const x = n.abs().mul(up).add(half), r = new Q(x.floor()).div(up); return fit(n.sign() < 0 ? r.neg() : r) }
    if (!Number.isFinite(n)) return n
    const r = Number(new D(n).toFixed(Math.max(0, k))), z = k < 0 ? Math.round(n / 10 ** -k) * 10 ** -k : r
    return a.length > 1 ? z : N(z)
  }
  const len = (v: Val): number => (v instanceof Dict ? v.m.size : v instanceof Tup ? v.a.length : isSeq(v) ? v.length : isExpr(v) && v.k === 'mat' ? v.rows.length : fail(`len needs a list or text, but got ${kind(v)}`))
  const dict = (pairs: [Val, Val][]) => { const d = new Dict(); for (const [k, v] of pairs) d.m.set(keyOf(k), [k, v]); return d }
  const pair = (v: Val): [Val, Val] => { const a = items(v); return a.length === 2 ? [a[0], a[1]] : fail('Each item must be a pair, such as (key, value)') }
  const print = (a: Val[], kw: Kw): Val => {
    only('print', kw, ['sep', 'end'])
    const text = (n: string, or: string) => { const v = kw.get(n); return v === undefined || v === null ? or : typeof v === 'string' ? v : fail(`${n}= needs text`) }
    if (open === null && !kw.size && !a.some(v => typeof v === 'string' && v.includes('\n'))) { say(a.map(part)); return null }
    const rows = ((open ?? '') + a.map(v => str(v)).join(text('sep', ' ')) + text('end', '\n')).split('\n')
    open = rows.pop()!; rows.forEach(t => say([{ s: t }])); if (!open) open = null
    if (open && open.length > 100000) throw new Halt('The program printed too much on one line')
    return null
  }
  const CORES: Record<string, [number, number, (a: Val[], kw: Kw) => Val, string[]?]> = {
    len: [1, 1, a => N(len(a[0]))], str: [0, 1, a => (a.length ? str(a[0]) : '')], int: [0, 2, a => (a.length ? integer(a[0], a[1]) : N(0))], float: [0, 1, a => (a.length ? decimal(a[0]) : 0)], bool: [0, 1, a => a.length > 0 && truth(a[0])],
    range: [1, 3, a => { const [x, y, z] = a.map((v, i) => intOf(v, `The ${a.length === 1 ? 'end' : ['start', 'end', 'step'][i]} of range`)), r = a.length === 1 ? new Range(0, x, 1) : new Range(x, y, z ?? 1); return r.step ? r : fail('The step of range cannot be 0') }],
    sum: [1, 2, a => items(a[0]).reduce((t, x) => { if (typeof x === 'string') fail('sum adds numbers. Use "".join(L) for text.'); return arith('+', t, x) }, a[1] ?? N(0))], min: [1, 99999, best('min', -1), ['key', 'default']], max: [1, 99999, best('max', 1), ['key', 'default']],
    abs: [1, 1, a => engine('abs', a)], round: [1, 2, rounded], sorted: [1, 1, (a, kw) => arranged(items(a[0]), kw), ['key', 'reverse']], reversed: [1, 1, a => [...items(a[0])].reverse()],
    enumerate: [1, 2, (a, kw) => { const from = intOf(a[1] ?? kw.get('start') ?? Q0, 'The start'); return items(a[0]).map((v, i) => new Tup([N(from + i), v])) }, ['start']], zip: [1, 99, a => { const v = a.map(items); return Array.from({ length: Math.min(...v.map(x => x.length)) }, (_, i) => new Tup(v.map(x => x[i]))) }],
    map: [2, 9, a => { const v = a.slice(1).map(items); return Array.from({ length: Math.min(...v.map(x => x.length)) }, (_, i) => { tick(); return invoke(a[0], v.map(x => x[i]), NONE) }) }], filter: [2, 2, a => items(a[1]).filter(x => { tick(); return truth(a[0] === null ? x : invoke(a[0], [x], NONE)) })],
    list: [0, 1, a => (a.length ? [...items(a[0])] : [])], tuple: [0, 1, a => new Tup(a.length ? [...items(a[0])] : [])], dict: [0, 1, (a, kw) => dict([...(a.length ? (a[0] instanceof Dict ? [...a[0].m.values()] : items(a[0]).map(pair)) : []), ...kw] as [Val, Val][])],
    any: [1, 1, a => items(a[0]).some(truth)], all: [1, 1, a => items(a[0]).every(truth)], divmod: [2, 2, a => new Tup([arith('//', a[0], a[1]), arith('%', a[0], a[1])])], prod: [1, 1, a => items(a[0]).reduce((t, x) => arith('*', t, x), N(1))],
    pow: [2, 3, a => { if (a.length < 3) return arith('**', a[0], a[1]); let b = BigInt(intOf(a[0], 'The base')), e = BigInt(intOf(a[1], 'The power')), r = 1n; const m = BigInt(intOf(a[2], 'The divisor')); if (m <= 0n || e < 0n) fail('pow with three values needs a power of 0 or more and a positive divisor'); for (b %= m; e; e >>= 1n) { if (e & 1n) r = r * b % m; b = b * b % m } return N(((r % m) + m) % m) }],
    print: [0, 99999, print, ['sep', 'end']], exit: [0, 1, () => { throw new Halt('') }], quit: [0, 1, () => { throw new Halt('') }], Matrix: [1, 1, a => { const m = toMat(a[0], true); return m.k === 'mat' ? m : fail('Write a matrix as: Matrix([[1, 2], [3, 4]])') }],
    point: [1, 2, a => { const p = a.length === 1 ? items(a[0]) : a; if (p.length !== 2) fail('Write a point as: point(x, y)'); if (run.points.length >= 5000) throw new Halt('The program drew 5000 points, which is the limit'); run.points.push([realOf(p[0], 'x'), realOf(p[1], 'y')]); return null }],
  }
  const core = (n: string): Built => { const [lo, hi, f, kws] = CORES[n]; return new Built(n, (a, kw) => { if (a.length < lo || a.length > hi) fail(`${n} takes ${lo === hi ? lo : hi > 90 ? `${lo} or more` : `${lo} to ${hi}`} value${hi === 1 ? '' : 's'}, but got ${a.length}`); if (n !== 'dict') only(n, kw, kws ?? []); return f(a, kw) }) }

  // -- lists, text and dictionaries
  const place = (i: Val, n: number, what: string, add = false): number => { const k = intOf(i, 'A position'), j = k < 0 ? k + n : k; if (j < 0 || j >= n + (add ? 1 : 0)) fail(n ? `The ${what} has ${n} ${what === 'text' ? 'character' : 'item'}${n === 1 ? '' : 's'}, numbered 0 to ${n - 1}, so there is no ${what === 'text' ? 'character' : 'item'} ${k}` : `The ${what} is empty, so it has no item ${k}`); return j }
  const entry = (m: Extract<Expr, { k: 'mat' }>, i: Val, j: Val): [number, number] => [place(i, m.rows.length, 'column'), place(j, m.rows[0].length, 'row')]
  function item(o: Val, i: Val): Val {
    if (Array.isArray(o)) return o[place(i, o.length, 'list')]
    if (o instanceof Dict) { const v = o.m.get(keyOf(i)); return v ? v[1] : fail(`The dictionary has no key ${str(i, true)}`) }
    if (o instanceof Tup) return o.a[place(i, o.a.length, 'tuple')]
    if (o instanceof Range) return N(o.from + place(i, o.length, 'range') * o.step)
    if (typeof o === 'string') { const c = [...o]; return c[place(i, c.length, 'text')] }
    if (isExpr(o) && o.k === 'mat') { if (i instanceof Tup) { if (i.a.length !== 2) fail('A matrix has a row and a column: M[0, 1]'); const [r, c] = entry(o, i.a[0], i.a[1]); return toVal(o.rows[r][c]) } return o.rows[place(i, o.rows.length, 'column')].map(toVal) }
    return fail(`Square brackets need a list, but this is ${kind(o)}`)
  }
  function slice(o: Val, a: Val, b: Val, c: Val): Val {
    const v = items(o), n = v.length, step = c === null ? 1 : intOf(c, 'The step'), end = (x: Val, or: number) => { if (x === null) return or; const k = intOf(x, 'A position'); return k < 0 ? Math.max(k + n, step < 0 ? -1 : 0) : Math.min(k, step < 0 ? n - 1 : n) }
    if (!step) fail('The step cannot be 0')
    const from = end(a, step < 0 ? n - 1 : 0), to = end(b, step < 0 ? -1 : n), out: Val[] = []
    for (let i = from; step < 0 ? i > to : i < to; i += step) out.push(v[i])
    return typeof o === 'string' ? out.join('') : o instanceof Tup ? new Tup(out) : out
  }
  function method(o: Val, n: string, a: Val[], kw: Kw): Val {
    const text = (i: number) => (typeof a[i] === 'string' ? a[i] as string : fail(`${n} needs text`)), takes = (lo: number, hi: number) => { if (a.length < lo || a.length > hi) fail(`${n} takes ${lo === hi ? lo : `${lo} to ${hi}`} value${hi === 1 ? '' : 's'}, but got ${a.length}`) }
    if (o instanceof Module) return invoke(fromModule(o.name, n), a, kw)
    if (n !== 'sort') only(n, kw, [])
    if (Array.isArray(o) || o instanceof Tup) {
      const L = Array.isArray(o) ? o : o.a, at = () => L.findIndex(v => equal(v, a[0]) === true)
      if (n === 'index') { takes(1, 1); const k = at(); return k < 0 ? fail(`${str(a[0], true)} is not in the list`) : N(k) }
      if (n === 'count') { takes(1, 1); return N(L.filter(v => equal(v, a[0]) === true).length) }
      if (Array.isArray(o)) switch (n) {
        case 'append': takes(1, 1); if (o.length >= MAX_ITEMS) fail('This list has become too long'); o.push(a[0]); return null
        case 'pop': takes(0, 1); return o.splice(place(a[0] ?? N(-1), o.length, 'list'), 1)[0]
        case 'insert': { takes(2, 2); const k = intOf(a[0], 'A position'); o.splice(k < 0 ? Math.max(0, k + o.length) : k, 0, a[1]); return null }
        case 'remove': { takes(1, 1); const k = at(); if (k < 0) fail(`${str(a[0], true)} is not in the list`); o.splice(k, 1); return null }
        case 'sort': { takes(0, 0); only(n, kw, ['key', 'reverse']); const v = arranged([...o], kw); o.length = 0; for (const x of v) o.push(x); return null }
        case 'reverse': o.reverse(); return null
        case 'extend': takes(1, 1); for (const x of [...items(a[0])]) o.push(x); return null
        case 'copy': return [...o]; case 'clear': o.length = 0; return null
      }
    } else if (typeof o === 'string') switch (n) {
      case 'upper': return o.toUpperCase(); case 'lower': return o.toLowerCase(); case 'strip': return o.trim(); case 'title': return o.toLowerCase().replace(/\p{L}+/gu, w => w[0].toUpperCase() + w.slice(1))
      case 'split': takes(0, 1); return a.length ? (text(0) ? o.split(text(0)) : fail('split needs a separator that is not empty')) : o.split(/\s+/).filter(Boolean)
      case 'join': takes(1, 1); return items(a[0]).map(v => (typeof v === 'string' ? v : fail(`join needs a list of text. Write ${str(o, true)}.join(str(x) for x in L)`))).join(o)
      case 'replace': takes(2, 2); return o.split(text(0)).join(text(1)); case 'startswith': takes(1, 1); return o.startsWith(text(0)); case 'endswith': takes(1, 1); return o.endsWith(text(0))
      case 'count': takes(1, 1); return N(o.split(text(0)).length - 1); case 'find': takes(1, 1); return N(o.indexOf(text(0))); case 'isdigit': return /^\d+$/.test(o)
    } else if (o instanceof Dict) switch (n) {
      case 'keys': return items(o); case 'values': return [...o.m.values()].map(p => p[1]); case 'items': return [...o.m.values()].map(p => new Tup([p[0], p[1]]))
      case 'get': takes(1, 2); return o.m.get(keyOf(a[0]))?.[1] ?? a[1] ?? null
      case 'pop': { takes(1, 2); const k = keyOf(a[0]), v = o.m.get(k); o.m.delete(k); return v ? v[1] : a[1] ?? fail(`The dictionary has no key ${str(a[0], true)}`) }
      case 'copy': return dict([...o.m.values()]); case 'clear': o.m.clear(); return null
    }
    const all = METHODS[kind(o)]
    if (n === 'format') return fail('Use f"…" to put values into text, as in f"x is {x}"')
    return fail(`${kind(o)[0].toUpperCase()}${kind(o).slice(1)} has no .${n}${all ? `.${hint(n, all) || ` It has ${all.slice(0, 6).join(', ')}.`}` : ''}`)
  }

  // -- from the tree to functions that run
  const memory = names(s), known = new Set([...memory.vars])
  const asks = pyAsks(src)
  /** What a name means when the program does not give it a value. */
  function given(n: string): Val | undefined {
    if (Object.hasOwn(CORES, n)) return core(n)
    if (known.has(n)) return solveFor(resolve(sym(n), s))
    if (Object.hasOwn(s.fns, n)) return calc(n)
    if (reserved(n)) return calc(n)
    if (Object.hasOwn(HOME, n)) return fromModule(HOME[n], n)
    if (Object.hasOwn(FUNCTIONS, n)) return calc(n)
    if (Object.hasOwn(ALIASES, n)) return calc(ALIASES[n])
    if (['pi', 'e', 'i', 'phi', 'inf'].includes(n)) return solveFor(resolve(sym(n), s))
    return undefined
  }
  const letter = (n: string) => /^[A-Za-z]_?\d*$/.test(n) || GREEK.includes(n)
  function load(n: string, c: Ctx): Get {
    if (c.held.has(n)) { const v = sym(n); return () => v }
    const k = c.sc.find(n)
    if (k >= 0) {
      const outside = k === 0 && c.sc.up?.find(n) !== -1 && c.sc.up, late = [c.sc, c.sc.root()].some(x => x.defs.has(n))
      return f => {
        let g = f
        for (let i = 0; i < k; i++) g = g.up!
        const v = g.v.get(n)
        if (v === undefined) fail(late ? `${n} is defined further down. Put its def above the line that uses it.` : outside ? `${n} has no value yet in this function. To change the ${n} outside, write global ${n} first.` : `${n} has no value yet`)
        if (drawing && isExpr(v!) && s.settings.angle !== 'rad' && ANGLES(v!)) fail('Set the angle unit to RAD to plot a stored result that contains sin, cos or tan')
        return v!
      }
    }
    const v = given(n)
    if (v !== undefined) return () => v
    if (letter(n)) { const x = sym(n); return () => x }
    if (n === 'true' || n === 'false') fail(`Write ${n === 'true' ? 'True' : 'False'} with a capital letter`)
    if (Object.hasOwn(MODULES, n)) fail(`Write import ${n} on the first line`)
    const near: string[] = [...PY_NAMES, ...Object.keys(FUNCTIONS), ...memory.fns]
    for (let x: Names | null = c.sc; x; x = x.up) near.push(...x.own)
    return fail(`${n} has no value.${hint(n, near)}`)
  }
  const hold = (c: Ctx, x: Ex | undefined): Ctx => { const held = new Set(c.held); if (x) bound(x, n => { if (n.length < 2 || letter(n)) held.add(n) }); return { ...c, held } }
  function callOf(x: Extract<Ex, { k: 'call' }>, c: Ctx): Get {
    const name = x.f.k === 'name' && !c.held.has(x.f.n) && c.sc.find(x.f.n) < 0 ? x.f.n : null, plain = x.a.every(a => !a.star && !a.kw)
    if (name === 'input') {
      if (c.loop) fail('input is asked before the program starts, so it cannot stand in a loop')
      if (x.a.length > 2 || (x.a[0] && x.a[0].x.k !== 'str') || x.a.some(a => a.kw || a.star)) fail('Write input as: n = input("How many?", 10)')
      const a = asks.filter(q => q.line === x.line)[x.ask ?? 0]
      if (!a) fail('Write input on one line, as in: n = input("How many?", 10)')
      return () => answer((inputs[a.name] ?? a.or).trim(), a.label)
    }
    if (name === 'save') {
      const v = x.a[0]?.x, as = x.a[1]?.x
      if (!plain || v?.k !== 'name' || x.a.length > 2 || (as && as.k !== 'str')) return fail('Write the name of a variable: save(total), or save(total, "T")')
      const to = as?.k === 'str' ? as.s : v.n, get = load(v.n, c)
      if (!/^[A-Za-z]+(?:_?[A-Za-z0-9]+)?$/.test(to) || reserved(to) || Object.hasOwn(CORES, to) || ['e', 'i', 'pi', 'inf', 'Ans', 'PreAns'].includes(to)) fail(`${to} already has a meaning in the calculator or is not a simple name. Choose another one: save(${v.n}, "my${v.n[0].toUpperCase()}${v.n.slice(1).replace(/_/g, '')}")`)
      return f => { const w = get(f); if (typeof w === 'string') fail('Text cannot be saved in the calculator'); const text = toStore(toExpr(w)); run.saved = [...run.saved.filter(q => q.name !== to), { name: to, text }]; return null }
    }
    if (name === 'plot') {
      if (!plain || !x.a.length) fail('Write a graph as: plot(x**2)')
      const g = x.a.map(a => make(a.x, hold(c, { k: 'name', line: 0, n: 'x' })))
      return f => {
        for (const h of g) {
          drawing = true
          let v: Val
          try { v = h(f) } finally { drawing = false }
          if (typeof v === 'boolean' || typeof v === 'string' || v === null || isSeq(v) || v instanceof Func || v instanceof Built || (isExpr(v) && v.k === 'mat')) fail(v instanceof Func || v instanceof Built ? `Give the function its x: plot(${v.name}(x))` : 'plot draws a formula in x, such as plot(x**2). Use point(x, y) in a loop for single points.')
          if (run.plots.length >= 30) throw new Halt('The program drew 30 graphs, which is the limit')
          const t = toText(toExpr(v)); if (!run.plots.includes(t)) run.plots.push(t)
        }
        return null
      }
    }
    if (name === 'decimals') fail('Write decimals() alone on its line')
    let g: Get, inner = c
    // sum(L) and prod(L) are Python's, sum(k**2, k, 1, 10) is the calculator's
    const real = name && (Object.hasOwn(ALIASES, name) && !Object.hasOwn(CORES, name) ? ALIASES[name] : name)
    if (real && BINDERS.has(real) && !(Object.hasOwn(CORES, real) && FUNCTIONS[real]?.soft) && x.a.length > 1 && !(real === 'sum' && x.a.length === 2) && !Object.hasOwn(s.fns, name)) { const b = calc(real); g = () => b; inner = hold(c, x.a[1].x) } else if (x.f.k === 'attr') { const o = make(x.f.o, c), n = x.f.n, a = many(x.a, c); return f => { const w = o(f), [v, kw] = a(f); return method(w, n, v, kw) } } else g = make(x.f, c)
    const a = many(x.a, inner)
    return f => { const h = g(f), [v, kw] = a(f); return invoke(h, v, kw) }
  }
  function many(a: { x: Ex; star: boolean; kw: string | null }[], c: Ctx): (f: Frame) => [Val[], Kw] {
    const g = a.map(p => ({ g: make(p.x, c), star: p.star, kw: p.kw }))
    if (g.every(p => !p.star && !p.kw)) { const h = g.map(p => p.g); return f => [h.map(q => q(f)), NONE] }
    return f => { const v: Val[] = [], kw: Kw = new Map(); for (const p of g) { const w = p.g(f); if (p.star) v.push(...items(w)); else if (p.kw) kw.set(p.kw, w); else v.push(w) } return [v, kw] }
  }
  /** The answer to a question: a number or a list when it reads as one, and otherwise text. */
  function answer(t: string, label: string): Val {
    if (!t) fail(`Fill in "${label}" first`)
    try {
      const v = make(readValue(t), { sc: new Names(null), held: new Set(), loop: false, fn: false })({ v: new Map(), up: null }), ok = (w: Val): boolean => numOf(w) !== undefined || typeof w === 'string' || (Array.isArray(w) ? w.every(ok) : w instanceof Tup ? w.a.every(ok) : isExpr(w) && (isConst(w) || w.k === 'mat'))
      if (ok(v)) return v
    } catch (e) { if (e instanceof Halt || !(e instanceof MathError)) throw e }
    return t
  }
  function closure(name: string, params: Param[], c: Ctx, body: (inner: Ctx) => (f: Frame) => Flow, sc: Names): Get {
    params.forEach(p => sc.own.add(p.n))
    const or = params.map(p => (p.or ? make(p.or, c) : null)), b = body({ sc, held: new Set(), loop: false, fn: true }), ps = params.map(p => p.n)
    return f => new Func(name, ps, or.map(g => g?.(f)), b, f)
  }
  function make(x: Ex, c: Ctx): Get {
    switch (x.k) {
      case 'num': { const v: Val = x.im ? solveFor({ k: 'mul', a: [num(x.v), sym('i')] }) : D10 || x.dec ? x.v.toNumber() : x.v; return () => v }
      case 'str': return () => x.s
      case 'const': return () => x.v
      case 'text': { const a = x.a.map(p => { if (typeof p === 'string') return () => p; const g = make(p.e, c); return (f: Frame) => format(g(f), p.spec) }); return f => a.map(g => g(f)).join('') }
      case 'name': return load(x.n, c)
      case 'list': { const a = x.a.map(y => make(y, c)); return f => a.map(g => g(f)) }
      case 'tuple': { const a = x.a.map(y => make(y, c)); return f => new Tup(a.map(g => g(f))) }
      case 'dict': { const a = x.a.map(([k, v]) => [make(k, c), make(v, c)] as const); return f => dict(a.map(([k, v]) => [k(f), v(f)])) }
      case 'comp': {
        const sc = new Names(c.sc)
        x.fors.forEach(l => bound(l.to, n => sc.own.add(n)))
        const inner: Ctx = { ...c, sc, held: new Set([...c.held].filter(n => !sc.own.has(n))), loop: true }, first = make(x.fors[0].of, c), el = make(x.el, inner), val = x.val && make(x.val, inner)
        const loops = x.fors.map((l, i) => ({ of: i ? make(l.of, inner) : null, put: target(l.to, inner), when: l.when.map(w => make(w, inner)) }))
        return f => {
          const g: Frame = { v: new Map(), up: f }, out: Val[] = [], pairs: [Val, Val][] = []
          const go = (i: number, of: Val) => { const l = loops[i]; each(of, v => { tick(); l.put(g, v); if (!l.when.every(w => truth(w(g)))) return; if (i + 1 < loops.length) go(i + 1, loops[i + 1].of!(g)); else if (val) pairs.push([el(g), val(g)]); else { if (out.length >= MAX_ITEMS) fail('This list has become too long'); out.push(el(g)) } }) }
          go(0, first(f))
          return val ? dict(pairs) : out
        }
      }
      case 'call': return callOf(x, c)
      case 'attr': { const o = make(x.o, c); return f => { const v = o(f); if (v instanceof Module) return fromModule(v.name, x.n); return new Built(x.n, (a, kw) => method(v, x.n, a, kw)) } }
      case 'index': {
        const o = make(x.o, c)
        if (x.i.k === 'slice') { const [a, b, d] = [x.i.a, x.i.b, x.i.c].map(y => (y ? make(y, c) : () => null)); return f => slice(o(f), a(f), b(f), d(f)) }
        const i = make(x.i, c); return f => item(o(f), i(f))
      }
      case 'slice': return fail('A colon does not belong here')
      case 'un': { const g = make(x.x, c); if (x.op === 'not') return f => !truth(g(f)); if (x.op === '-') return f => minus(g(f)); return g }
      case 'bin': { const a = make(x.a, c), b = make(x.b, c), { op } = x; return f => arith(op, a(f), b(f)) }
      case 'cmp': {
        const a = make(x.a, c), r = x.rest.map(([op, y]) => [op, make(y, c)] as const)
        if (r.length === 1) { const [op, b] = r[0]; return f => compare(op, a(f), b(f)) }
        return f => { let l = a(f); const open_: Expr[] = []; for (const [op, g] of r) { const v = g(f), t = compare(op, l, v); if (t === false) return false; if (t !== true) open_.push(t); l = v } return open_.length ? (open_.length === 1 ? open_[0] : fn('and', ...open_)) : true }
      }
      case 'and': { const a = make(x.a, c), b = make(x.b, c); return f => { const v = a(f); return truth(v) ? b(f) : v } }
      case 'or': { const a = make(x.a, c), b = make(x.b, c); return f => { const v = a(f); return truth(v) ? v : b(f) } }
      case 'if': { const t = make(x.c, c), a = make(x.a, c), b = make(x.b, c); return f => (truth(t(f)) ? a(f) : b(f)) }
      case 'lambda': return closure('lambda', x.params, c, inner => { const g = make(x.body, inner); return f => ({ v: g(f) }) }, new Names(c.sc))
    }
  }
  /** Goes through the items of a value. A list may grow while the loop runs, as in Python. `f` returns true to stop. */
  function each(v: Val, f: (x: Val) => boolean | void): void {
    if (v instanceof Range) { for (let i = 0; i < v.length; i++) if (f(N(v.from + i * v.step))) return; return }
    const a = items(v)
    for (let i = 0; i < a.length; i++) if (f(a[i])) return
  }
  function target(x: Ex, c: Ctx): (f: Frame, v: Val) => void {
    if (x.k === 'name') {
      const k = c.sc.find(x.n), n = x.n
      return (f, v) => { let g = f; for (let i = 0; i < k; i++) g = g.up!; g.v.set(n, v) }
    }
    if (x.k === 'tuple' || x.k === 'list') { const t = x.a.map(y => target(y, c)); return (f, v) => { const a = isSeq(v) || v instanceof Dict ? items(v) : fail(`There are ${t.length} names but only one value`); if (a.length !== t.length) fail(`There are ${t.length} names but ${a.length} value${a.length === 1 ? '' : 's'}`); t.forEach((p, i) => p(f, a[i])) } }
    if (x.k !== 'index') return fail('The left side of = must be a name')
    const o = make(x.o, c), i = make(x.i, c), deep = x.o.k === 'index' ? { o: make(x.o.o, c), i: make(x.o.i, c), put: () => target((x.o as Extract<Ex, { k: 'index' }>).o, c) } : null, back = x.o.k === 'name' || x.o.k === 'index' ? x.o : null
    const change = (m: Extract<Expr, { k: 'mat' }>, a: Val, b: Val, v: Val) => { const [r, q] = entry(m, a, b); return mat(m.rows.map((row, y) => (y === r ? row.map((e, z) => (z === q ? toExpr(v) : e)) : row))) }
    return (f, v) => {
      if (deep) { const m = deep.o(f); if (isExpr(m) && m.k === 'mat') { deep.put()(f, change(m, deep.i(f), i(f), v)); return } }
      const w = o(f), at = i(f)
      if (Array.isArray(w)) { w[place(at, w.length, 'list')] = v; return }
      if (w instanceof Dict) { const k = keyOf(at), had = w.m.get(k); w.m.set(k, [had ? had[0] : at, v]); return }
      if (isExpr(w) && w.k === 'mat' && back) { if (!(at instanceof Tup) || at.a.length !== 2) fail('Change one entry of a matrix at a time: M[0, 1] = 5'); target(back, c)(f, change(w, (at as Tup).a[0], (at as Tup).a[1], v)); return }
      fail(w instanceof Tup ? 'A tuple cannot be changed. Use a list with square brackets instead.' : typeof w === 'string' ? 'Text cannot be changed in place. Build a new text instead.' : `Square brackets need a list, but this is ${kind(w)}`)
    }
  }
  const quoted = (v: Val) => { try { return str(v, true) } catch { return '…' } }
  const see = (f: Frame) => { const vars: { name: string; of: string; v: string }[] = []; for (let q: Frame | null = f; q; q = q.up) for (const [name, v] of q.v) if (!(v instanceof Func) && !(v instanceof Module) && !(v instanceof Built)) vars.push({ name, of: q.up ? 'function' : '', v: quoted(v).slice(0, 160) }); watch!(line, vars, run) }
  const seq = (body: St[], c: Ctx): ((f: Frame) => Flow) => { const a = body.filter(x => x.t !== 'pass').map(x => statement(x, c)); return f => { for (const g of a) { const r = g(f); if (r) return r } return undefined } }
  function statement(x: St, c: Ctx): (f: Frame) => Flow {
    const at = x.line
    line = at
    const step = (g: (f: Frame) => Flow) => (f: Frame) => { line = at; tick(); if (watch) see(f); return g(f) }
    switch (x.t) {
      case 'expr': {
        const g = make(x.x, c), quiet = c.fn || x.x.k === 'str' || (x.x.k === 'call' && (x.x.f.k !== 'name' || c.sc.find(x.x.f.n) >= 0))
        if (x.x.k === 'name' && (Object.hasOwn(CORES, x.x.n) && c.sc.find(x.x.n) < 0)) fail(`Write brackets after ${x.x.n}: ${x.x.n}()`)
        return step(f => { const v = g(f); if (x.x.k === 'attr' && v instanceof Built) fail(`Write brackets after .${x.x.n}: .${x.x.n}()`); if (!quiet && v !== null) print([v], NONE); return undefined })
      }
      case 'set': { const g = make(x.x, c), t = x.to.map(y => target(y, c)); return step(f => { const v = g(f); t.forEach(p => p(f, v)); return undefined }) }
      case 'change': {
        const g = make(x.x, c), old = make(x.to, c), put = target(x.to, c), { op } = x
        return step(f => { const v = old(f), w = g(f); if (op === '+' && Array.isArray(v)) { for (const y of [...items(w)]) v.push(y); return undefined } put(f, arith(op, v, w)); return undefined })
      }
      case 'if': {
        const arms = x.arms.map(a => { line = a.line; return { at: a.line, c: make(a.c, c), body: seq(a.body, c) } }), other = seq(x.other, c)
        return step(f => { for (const a of arms) { line = a.at; if (truth(a.c(f))) return a.body(f) } return other(f) })
      }
      case 'while': {
        const t = make(x.c, c), body = seq(x.body, { ...c, loop: true }), other = seq(x.other, c)
        return step(f => { while (truth(t(f))) { tick(); const r = body(f); if (r === 'break') return undefined; if (typeof r === 'object') return r; line = at; if (watch) see(f) } return other(f) })
      }
      case 'for': {
        const of = make(x.of, c), put = target(x.to, c), body = seq(x.body, { ...c, loop: true }), other = seq(x.other, c)
        return step(f => {
          let end: Flow, again = false
          each(of(f), v => { line = at; tick(); if (watch && again) see(f); again = true; put(f, v); const r = body(f); if (r === 'break' || typeof r === 'object') { end = r; return true } return false })
          return end === 'break' ? undefined : end ?? other(f)
        })
      }
      case 'def': {
        const sc = new Names(c.sc)
        x.params.forEach(p => sc.own.add(p.n)); collect(x.body, sc)
        const g = closure(x.n, x.params, c, inner => seq(x.body, inner), sc), put = target({ k: 'name', line: at, n: x.n }, c)
        return step(f => { put(f, g(f)); return undefined })
      }
      case 'return': { if (!c.fn) fail('return works only inside a function. Use exit() to end the program.'); const g = x.x ? make(x.x, c) : () => null; return step(f => ({ v: g(f) })) }
      case 'break': if (!c.loop) fail('break works only inside a loop'); return step(() => 'break')
      case 'continue': if (!c.loop) fail('continue works only inside a loop'); return step(() => 'next')
      case 'decimals': if (c.fn || c.loop) fail('Write decimals() on the first line of the program'); return () => undefined
      case 'import': {
        if (!Object.hasOwn(MODULES, x.of)) fail(`${x.of} is not available here. Leave this line out: the functions of the calculator, such as sin, solve, diff, det and mean, work without import.`)
        const put = (n: string, v: Val) => { const p = target({ k: 'name', line: at, n }, c); return (f: Frame) => p(f, v) }
        const all = x.names?.flatMap(([a, b]) => (a === '*' ? Object.keys(MODULES[x.of]).map(n => [n, n]) : [[a, b]])).map(([a, b]) => put(b, fromModule(x.of, a))) ?? [put(x.as ?? x.of, new Module(x.of))]
        return step(f => { all.forEach(p => p(f)); return undefined })
      }
      default: return () => undefined
    }
  }

  try {
    const tree = readPython(src)
    D10 = run.decimals = tree.some(x => x.t === 'decimals')
    trace.reset()
    const sc = new Names(null)
    collect(tree, sc)
    const main = seq(tree, { sc, held: new Set(), loop: false, fn: false })
    line = 1
    main({ v: new Map(), up: null })
  } catch (e) {
    if (e instanceof Halt) { if (e.why) run.stopped = e.why } else if (e instanceof ProgramError) run.error = { message: e.message, line: e.line }
    else if (e instanceof MathError) run.error = { message: e.message[0].toUpperCase() === e.message[0] || !/^(?:a|an|text|None) /.test(e.message) ? e.message : e.message[0].toUpperCase() + e.message.slice(1), line }
    else if (e instanceof RangeError) run.error = { message: /stack/i.test(e.message) ? 'The functions call each other too many times. Do they have a case where they stop?' : 'A number has become too large', line }
    else throw e
  } finally { flush(); run.steps = steps }
  return run
}
