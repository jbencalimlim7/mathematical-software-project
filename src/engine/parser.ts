import { MathError } from './errors'
import { ALIASES, FUNCTIONS } from './functions'
import { Q, babs } from './rational'
import { type Expr, type RelOp, add, div, fn, list, mat, mul, neg, num, pow, rel, sub, sym } from './ast'

export interface ParseOptions {
  /** User-defined names, so that they are not split into single letters. */
  vars?: Iterable<string>
  fns?: Iterable<string>
}
type Tok =
  | { t: 'num'; v: Q; int: boolean; pos: number; end: number }
  | { t: 'id'; v: string; pos: number; end: number }
  | { t: 'op'; v: string; pos: number; end: number }
  | { t: 'end'; v: ''; pos: number; end: number }

export const GREEK = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'iota', 'kappa', 'lambda', 'mu', 'nu', 'xi', 'rho', 'sigma', 'tau', 'phi', 'chi', 'psi', 'omega']
const GREEK_CHARS: Record<string, string> = { α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'epsilon', θ: 'theta', λ: 'lambda', μ: 'mu', ρ: 'rho', σ: 'sigma', τ: 'tau', φ: 'phi', ω: 'omega', π: 'pi', '∞': 'inf' }
const CONST_WORDS: Record<string, string> = { pi: 'pi', inf: 'inf', infinity: 'inf', eulergamma: 'eulergamma', catalan: 'catalan', apery: 'apery', Ans: 'Ans', ans: 'Ans', PreAns: 'PreAns' }
const INFIX_WORDS = new Set(['mod', 'and', 'or', 'xor', 'xnor'])
const NORMAL: [RegExp, string][] = [
  [/[−–—]/g, '-'], [/[×⋅·∙]/g, '*'], [/÷/g, '/'], [/≤/g, '<='], [/≥/g, '>='], [/≠/g, '!='], [/²/g, '^2'], [/³/g, '^3'], [/⁻¹/g, '^(-1)'],
  [/√/g, ' sqrt '], [/∛/g, ' cbrt '], [/[“”″]/g, '"'], [/[′’]/g, "'"], [/\*\*/g, '^'], [/Ran#/g, 'random()'], [/→/g, ' -> '],
]
const OPS = ['->', ':=', '<=', '>=', '!=', '==', '.*', '+', '-', '*', '/', '^', '(', ')', '[', ']', '{', '}', ',', ';', ':', '=', '<', '>', '!', '%', '|', '°', "'", '"', '∠', '_']

function repeating(whole: string, fixed: string, rep: string): Q {
  const scale = 10n ** BigInt(fixed.length)
  return new Q(BigInt((whole || '0') + fixed), scale).add(new Q(BigInt(rep), scale * (10n ** BigInt(rep.length) - 1n)))
}
export function parseBase(digits: string, base: number): bigint {
  let v = 0n
  for (const ch of digits.toLowerCase()) {
    const d = parseInt(ch, 36)
    if (Number.isNaN(d) || d >= base) throw new MathError(`"${ch}" is not a digit in base ${base}`, 'syntax')
    v = v * BigInt(base) + BigInt(d)
  }
  return v
}

/** A whole number from 2 up, straight before a bracket. */
const LOG_BASE = /^(?!1\()[1-9]\d*(?=\()/

function lex(src: string, vars: Set<string>, fns: Set<string>): Tok[] {
  for (const [re, to] of NORMAL) src = src.replace(re, to)
  const out: Tok[] = []
  const lookup = (w: string): string | null =>
    vars.has(w) || fns.has(w) ? w : w in FUNCTIONS ? w : Object.hasOwn(ALIASES, w) ? ALIASES[w] : Object.hasOwn(CONST_WORDS, w) ? CONST_WORDS[w] : INFIX_WORDS.has(w) || GREEK.includes(w) || w === 'golden' ? w : null
  let i = 0
  while (i < src.length) {
    const rest = src.slice(i), pos = i
    let m: RegExpExecArray | null
    if ((m = /^\s+/.exec(rest))) { i += m[0].length; continue }
    // log2(8) has base 2. With a space, as in log 2(8), the 2 belongs to what follows.
    const prev = out[out.length - 1]
    if (prev?.t === 'id' && prev.v === 'log' && prev.end === i && !vars.has('log') && !fns.has('log') && (m = LOG_BASE.exec(rest))) {
      i += m[0].length
      out.push({ t: 'op', v: '_', pos, end: pos }, { t: 'num', v: Q.parse(m[0]), int: true, pos, end: i }); continue
    }
    if ((m = /^0([xXbBoO])([0-9a-fA-F]+)/.exec(rest))) {
      const base = { x: 16, b: 2, o: 8 }[m[1].toLowerCase()]!
      i += m[0].length
      out.push({ t: 'num', v: new Q(parseBase(m[2], base)), int: true, pos, end: i }); continue
    }
    if ((m = /^(\d*)\.(\d*)\((\d+)\)/.exec(rest)) && (m[1] || m[2] || m[3])) {
      i += m[0].length
      out.push({ t: 'num', v: repeating(m[1], m[2], m[3]), int: false, pos, end: i }); continue
    }
    if ((m = /^(\d+\.?\d*|\.\d+)(?:E([+-]?\d+)|e([+-]?\d+)(?![\d.]*[a-zA-Z(]))?/.exec(rest)) && !(/^\d+$/.test(m[1]) && rest.startsWith(m[1] + '.*'))) {
      i += m[0].length
      out.push({ t: 'num', v: Q.parse(m[0]), int: /^\d+$/.test(m[0]), pos, end: i }); continue
    }
    if ((m = /^\d+/.exec(rest))) { i += m[0].length; out.push({ t: 'num', v: Q.parse(m[0]), int: true, pos, end: i }); continue }
    if (GREEK_CHARS[rest[0]]) { i++; out.push({ t: 'id', v: GREEK_CHARS[rest[0]], pos, end: i }); continue }
    if ((m = /^[A-Za-z]+/.exec(rest))) {
      const withSub = /^[A-Za-z]+(?:_?[A-Za-z0-9]+)?/.exec(rest)![0]
      const whole = lookup(withSub)
      const digits = /^[A-Za-z]+\d+/.exec(rest)?.[0]
      if (whole) { i += withSub.length; out.push({ t: 'id', v: whole, pos, end: i }); continue }
      if (digits && lookup(digits)) { i += digits.length; out.push({ t: 'id', v: lookup(digits)!, pos, end: i }); continue }
      let run = m[0]
      const found = lookup(run)
      if (found) { i += run.length; out.push({ t: 'id', v: found, pos, end: i }); continue }
      const parts: string[] = []
      let known = false
      while (run) {
        let len = run.length
        while (len > 1 && !lookup(run.slice(0, len))) len--
        if (len > 1) known = true
        parts.push(run.slice(0, len)); run = run.slice(len)
      }
      if (!known && m[0].length > 4) throw new MathError(`I don't know the name "${m[0]}". Define it with ${m[0]} := value, or write * between variables.`, 'syntax', pos)
      parts.forEach((p, j) => { out.push({ t: 'id', v: p.length > 1 ? lookup(p)! : p, pos: i, end: i += p.length }); void j })
      // x_1 style subscripts belong to the last letter
      const sub = /^_([A-Za-z0-9]+)/.exec(src.slice(i))
      const last = out[out.length - 1]
      if (sub && last.t === 'id' && last.v.length === 1) { last.v += `_${sub[1]}`; i += sub[0].length; last.end = i }
      continue
    }
    const op = OPS.find(o => rest.startsWith(o))
    if (!op) throw new MathError(`I can't read the character "${[...rest][0]}"`, 'syntax', pos)
    i += op.length
    out.push({ t: 'op', v: op === '==' ? '=' : op, pos, end: i })
  }
  out.push({ t: 'end', v: '', pos: src.length, end: src.length })
  return out
}

const RELS = new Set(['=', '<', '>', '<=', '>=', '!='])

class Parser {
  i = 0
  bars = 0
  constructor(readonly toks: Tok[], readonly vars: Set<string>, readonly fns: Set<string>) {}
  get t() { return this.toks[this.i] }
  is(v: string, off = 0) { const t = this.toks[this.i + off]; return !!t && t.t !== 'num' && t.v === v }
  eat(v: string) { if (this.is(v)) { this.i++; return true } return false }
  fail(msg: string, t = this.t): never { throw new MathError(msg, 'syntax', t.pos) }
  need(v: string, what: string) { if (!this.eat(v)) this.fail(this.t.t === 'end' ? `Something is missing at the end: expected "${v}" ${what}` : `Expected "${v}" ${what}, but found "${this.text()}"`) }
  text() { const t = this.t; return t.t === 'num' ? t.v.toString() : t.v }

  statement(): Expr {
    const start = this.i, t = this.t
    if (t.t === 'id') {
      this.i++
      let params: string[] | null = null
      if (this.eat('(')) {
        params = []
        do { const p = this.t; if (p.t !== 'id') { params = null; break } params.push(p.v); this.i++ } while (this.eat(','))
        if (params && !this.eat(')')) params = null
      }
      const plain = this.toks[start + 1]
      if ((params || plain?.v === ':=' || plain?.v === '=') && (this.is(':=') || this.is('='))) {
        const strict = this.is(':=')
        const taken = !!params && (t.v in FUNCTIONS)
        if (!taken && (strict || params || t.v.length > 0)) {
          this.i++
          const value = this.relation()
          this.finish()
          if (strict || (params && !this.vars.has(t.v))) return { k: 'assign', name: t.v, params, value }
          if (!params) return { k: 'rel', op: '=', l: sym(t.v), r: value }
        }
      }
      this.i = start
    }
    let e = this.relation()
    if (this.eat('->')) {
      const n = this.t
      if (n.t !== 'id') this.fail('Give a variable name after →')
      this.i++
      e = { k: 'assign', name: n.v as string, params: null, value: e }
    }
    this.finish()
    return e
  }
  finish() {
    if (this.t.t === 'end') return
    if (this.is(')') || this.is(']') || this.is('}')) this.fail(`There is an extra "${this.text()}"`)
    this.fail(`I don't understand "${this.text()}" here`)
  }

  relation(): Expr {
    let e = this.conj()
    while (this.eat('or')) e = merge('or', e, this.conj())
    for (;;) {
      if (this.is('xor') || this.is('xnor')) { const name = this.text(); this.i++; e = fn(name, e, this.conj()) } else break
    }
    // Domain restriction: y = x^2 {0 < x < 2}
    while (this.is('{')) { this.i++; const c = this.relation(); this.need('}', 'to close the condition'); e = fn('restrict', e, c) }
    return e
  }
  conj(): Expr {
    let e = this.comparison()
    while (this.eat('and')) e = merge('and', e, this.comparison())
    return e
  }
  comparison(): Expr {
    const parts = [this.sum()], ops: RelOp[] = []
    while (this.t.t === 'op' && RELS.has(this.t.v)) { ops.push(this.t.v as RelOp); this.i++; parts.push(this.sum()) }
    if (!ops.length) return parts[0]
    const rels = ops.map((o, i) => rel(o, parts[i], parts[i + 1]))
    return rels.length === 1 ? rels[0] : fn('and', ...rels)
  }
  sum(): Expr {
    const terms: Expr[] = []
    let sign = 1
    if (this.eat('-')) sign = -1
    else this.eat('+')
    const bracket = this.is('(')
    for (;;) {
      const x = this.product()
      // -7 mod 3 means (-7) mod 3
      if (sign < 0 && !terms.length && !bracket && x.k === 'fn' && x.name === 'mod') terms.push(fn('mod', neg(x.a[0]), x.a[1]))
      else terms.push(sign < 0 ? neg(x) : x)
      if (this.eat('+')) sign = 1
      else if (this.eat('-')) sign = -1
      else break
    }
    return add(...terms)
  }
  startsAtom() {
    const t = this.t
    if (t.t === 'num') return true
    if (t.t === 'id') return !INFIX_WORDS.has(t.v)
    if (t.t !== 'op') return false
    return t.v === '(' || t.v === '[' || (t.v === '|' && this.bars === 0)
  }
  product(): Expr {
    let e = this.unary()
    for (;;) {
      if (this.eat('*')) e = times(e, this.unary())
      else if (this.eat('/')) e = div(e, this.unary())
      else if (this.eat('.*')) e = fn('hadamard', e, this.unary())
      else if (this.eat('mod')) e = fn('mod', e, this.unary())
      else if (this.startsAtom()) {
        const prev = this.toks[this.i - 1]
        if (this.t.t === 'num' && prev.t === 'num') this.fail('An operator is missing between two numbers')
        e = times(e, this.power())
      } else return e
    }
  }
  unary(): Expr {
    if (this.eat('-')) return neg(this.unary())
    if (this.eat('+')) return this.unary()
    if (this.is('not')) { this.i++; return fn('not', this.unary()) }
    return this.power()
  }
  power(): Expr {
    let b = this.postfix()
    if (this.eat('∠')) b = fn('polar', b, this.unary())
    if (!this.eat('^')) return b
    return this.raise(b)
  }
  raise(b: Expr): Expr {
    if (this.is('T') && !this.vars.has('T')) { this.i++; return fn('transpose', b) }
    if (this.eat('-')) return pow(b, neg(this.exponent()))
    this.eat('+')
    return pow(b, this.exponent())
  }
  exponent(): Expr { const x = this.postfix(); return this.eat('^') ? this.raise(x) : x }
  postfix(): Expr {
    let e = this.atom()
    for (;;) {
      if (this.is('!')) { this.i++; if (this.is('!') && this.t.pos === this.toks[this.i - 1].end) { this.i++; e = fn('dfactorial', e) } else e = fn('factorial', e) }
      else if (this.eat('%')) e = fn('percent', e)
      else if (this.is('°')) {
        this.i++
        // 12°30'15"
        const m = this.t
        if (m.t === 'num' && (this.is("'", 1))) {
          this.i += 2
          const s = this.t
          if (s.t === 'num' && (this.is('"', 1) || (this.is("'", 1) && this.is("'", 2)))) { this.i += this.is('"', 1) ? 2 : 3; e = fn('degrees', fn('dms', e, num(m.v), num(s.v))) }
          else e = fn('degrees', fn('dms', e, num(m.v)))
        } else e = fn('degrees', e)
      }
      else if (this.is("'")) { this.i++; e = fn('transpose', e) }
      else return e
    }
  }
  args(close = ')'): Expr[] {
    const a: Expr[] = []
    if (this.eat(close)) return a
    const bars = this.bars
    this.bars = 0
    do a.push(this.relation()); while (this.eat(','))
    this.bars = bars
    this.need(close, 'to close the brackets')
    return a
  }
  /** Argument of a function written without brackets: sin 2x, ln x. */
  bareArg(): Expr {
    if (this.eat('-')) return neg(this.bareArg())
    let e = this.power()
    while (this.startsAtom() && !(this.t.t === 'id' && this.isCallable(this.t.v))) e = times(e, this.power())
    return e
  }
  isCallable(v: string) { return v in FUNCTIONS && !this.vars.has(v) && !(GREEK.includes(v) && !this.is('(', 1)) }
  atom(): Expr {
    const t = this.t
    if (t.t === 'end') this.fail(this.i === 0 ? 'Type an expression first' : 'The expression ends too early')
    if (t.t === 'num') {
      this.i++
      const [a, s, b] = [this.t, this.toks[this.i + 1], this.toks[this.i + 2]]
      // 2 1/3 is a mixed number
      if (t.int && a.t === 'num' && a.int && s?.t === 'op' && s.v === '/' && b?.t === 'num' && b.int && a.pos > t.end) { this.i += 3; return fn('mixed', num(t.v), num(a.v), num(b.v)) }
      return num(t.v)
    }
    if (t.t === 'id') return this.ident(t.v)
    if (this.eat('(')) {
      const a = this.args()
      if (!a.length) this.fail('The brackets are empty', t)
      return a.length === 1 ? a[0] : list(a)
    }
    if (this.eat('|')) {
      this.bars++
      const e = this.relation()
      this.bars--
      this.need('|', 'to close the absolute value')
      return fn('abs', e)
    }
    if (this.eat('[')) return this.matrix()
    if (this.eat('{')) return this.braces()
    if (INFIX_WORDS.has(this.text()) || ['*', '/', '^', '='].includes(this.text())) this.fail(`Something is missing before "${this.text()}"`)
    this.fail(`I didn't expect "${this.text()}" here`)
  }
  matrix(): Expr {
    if (this.is('[')) {
      const rows: Expr[][] = []
      do { this.need('[', 'to start a row'); rows.push(this.args(']')) } while (this.eat(','))
      this.need(']', 'to close the matrix')
      return checkedMat(rows)
    }
    const rows: Expr[][] = [[]]
    const bars = this.bars
    this.bars = 0
    for (;;) {
      rows[rows.length - 1].push(this.relation())
      if (this.eat(',')) continue
      if (this.eat(';')) { rows.push([]); continue }
      break
    }
    this.bars = bars
    this.need(']', 'to close the matrix')
    return checkedMat(rows)
  }
  braces(): Expr {
    const a: Expr[] = []
    let piecewise = false
    if (this.eat('}')) return list([])
    do {
      const x = this.relation()
      a.push(x)
      if (this.eat(':')) { piecewise = true; a.push(this.relation()) }
    } while (this.eat(','))
    this.need('}', 'to close the list')
    return piecewise ? fn('piecewise', ...a) : list(a)
  }
  ident(v: string): Expr {
    const at = this.t
    this.i++
    if (this.fns.has(v)) {
      let order = 0
      while (this.is("'")) { this.i++; order++ }
      if (this.eat('(')) {
        const a = this.args()
        return order ? fn('diffat', fn(v, sym('x')), sym('x'), a[0]) : fn(v, ...a)
      }
      if (order) return fn('diff', fn(v, sym('x')), sym('x'), num(order))
      return sym(v)
    }
    if (this.vars.has(v)) return sym(v)
    if (v in FUNCTIONS && !(GREEK.includes(v) && !this.is('('))) {
      let power: Expr | null = null
      if (v === 'log' && this.eat('_')) {
        const base = this.is('(') ? (this.i++, this.args()[0]) : this.atom()
        if (this.eat('^')) power = this.exponent()
        const l = fn('log', this.eat('(') ? this.args()[0] : this.bareArg(), base)
        return power ? pow(l, power) : l
      }
      if (this.eat('^')) power = this.eat('-') ? neg(this.exponent()) : this.exponent()
      let a: Expr[]
      if (this.eat('(')) a = this.args()
      else if (this.t.t === 'end' || !(this.startsAtom() || this.is('-'))) this.fail(`${v} needs an argument, for example ${FUNCTIONS[v].eg ?? `${v}(x)`}`)
      else a = [this.bareArg()]
      const [lo, hi] = FUNCTIONS[v].n
      if (a.length < lo || a.length > hi) this.fail(`${v} takes ${lo === hi ? lo : hi > 50 ? `at least ${lo}` : `${lo} to ${hi}`} argument${lo === 1 && hi === 1 ? '' : 's'}, but got ${a.length}`, at)
      if (!power) return fn(v, ...a)
      const inverse = power.k === 'neg' && power.x.k === 'num' && power.x.v.isOne()
      const inv = `a${v}`
      if (inverse && inv in FUNCTIONS) return fn(inv, ...a)
      return pow(fn(v, ...a), power)
    }
    return sym(v === 'golden' ? 'phi' : v)
  }
}
const merge = (name: string, a: Expr, b: Expr) => (a.k === 'fn' && a.name === name ? fn(name, ...a.a, b) : fn(name, a, b))
const times = (a: Expr, b: Expr): Expr => (a.k === 'mul' ? { k: 'mul', a: [...a.a, b] } : mul(a, b))
function checkedMat(rows: Expr[][]): Expr {
  const n = rows[0].length
  if (rows.some(r => r.length !== n)) throw new MathError(`Every row of a matrix needs the same number of entries. The rows here have ${rows.map(r => r.length).join(', ')}.`, 'dimension')
  return mat(rows)
}

/** Parses calculator syntax. The result keeps the structure that was typed. */
export function parse(src: string, opts: ParseOptions = {}): Expr {
  const vars = new Set(opts.vars ?? []), fns = new Set(opts.fns ?? [])
  // A definition may introduce a new multi-letter name.
  const def = /^\s*([A-Za-z][A-Za-z]*(?:_?[A-Za-z0-9]+)?)\s*(\([^()]*\))?\s*:=/.exec(src) ?? /(?:→|->)\s*([A-Za-z]\w*)\s*$/.exec(src)
  if (def) (def[2] ? fns : vars).add(def[1])
  const fdef = /^\s*([A-Za-z]\w*)\s*\(\s*[A-Za-z]\w*(?:\s*,\s*[A-Za-z]\w*)*\s*\)\s*=/.exec(src)
  if (fdef && !(fdef[1] in FUNCTIONS) && !vars.has(fdef[1])) fns.add(fdef[1])
  const p = new Parser(lex(src, vars, fns), vars, fns)
  return p.statement()
}
export { sub, babs }
