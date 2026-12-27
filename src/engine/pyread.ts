import { MathError } from './errors'
import { ProgramError } from './program'
import { Q } from './rational'

/** Reads programs that are written like Python. It only builds the tree; pyrun.ts gives it a meaning. */
export type Ex = { line: number } & (
  | { k: 'num'; v: Q; /** 3j */ im?: boolean; /** Written with a point, so a decimal number and not a fraction. */ dec?: boolean } | { k: 'str'; s: string } | { k: 'text'; a: (string | { e: Ex; spec: string })[] } | { k: 'const'; v: boolean | null } | { k: 'name'; n: string }
  | { k: 'list' | 'tuple'; a: Ex[] } | { k: 'dict'; a: [Ex, Ex][] } | { k: 'comp'; el: Ex; val: Ex | null; fors: Each[] }
  | { k: 'call'; f: Ex; a: Arg[]; /** Set for input(…): which question of its line this is. */ ask?: number } | { k: 'attr'; o: Ex; n: string } | { k: 'index'; o: Ex; i: Ex } | { k: 'slice'; a: Ex | null; b: Ex | null; c: Ex | null }
  | { k: 'un'; op: '-' | '+' | 'not'; x: Ex } | { k: 'bin'; op: string; a: Ex; b: Ex } | { k: 'cmp'; a: Ex; rest: [string, Ex][] } | { k: 'and' | 'or'; a: Ex; b: Ex }
  | { k: 'if'; c: Ex; a: Ex; b: Ex } | { k: 'lambda'; params: Param[]; body: Ex }
)
export interface Each { to: Ex; of: Ex; when: Ex[] }
export interface Arg { x: Ex; star: boolean; kw: string | null }
export interface Param { n: string; or: Ex | null }
export type St = { line: number } & (
  | { t: 'expr'; x: Ex } | { t: 'set'; to: Ex[]; x: Ex } | { t: 'change'; to: Ex; op: string; x: Ex } | { t: 'if'; arms: { line: number; c: Ex; body: St[] }[]; other: St[] }
  | { t: 'while'; c: Ex; body: St[]; other: St[] } | { t: 'for'; to: Ex; of: Ex; body: St[]; other: St[] } | { t: 'def'; n: string; params: Param[]; body: St[] } | { t: 'return'; x: Ex | null }
  | { t: 'break' | 'continue' | 'pass' | 'decimals' } | { t: 'outer'; n: string[]; global: boolean } | { t: 'import'; of: string; as: string | null; names: [string, string][] | null }
)
export const PY_WORDS = ['and', 'as', 'break', 'continue', 'def', 'elif', 'else', 'False', 'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'None', 'nonlocal', 'not', 'or', 'pass', 'return', 'True', 'while']
/** Words of Python that this language leaves out, and what to write instead. */
const ABSENT: Record<string, string> = { class: 'Use functions, lists and dictionaries.', try: 'Test a value with if before you use it.', except: '', finally: '', with: '', raise: 'Print a message and use exit() instead.', yield: 'Collect the values in a list and return it.', del: 'Use L.pop(i) to take an item out of a list.', assert: 'Use if and print instead.', async: '', await: '' }
const RESERVED = new Set([...PY_WORDS, ...Object.keys(ABSENT)])

interface Tok { t: 'num' | 'name' | 'str' | 'op' | 'nl' | 'in' | 'out' | 'end'; v: string; line: number; /** Where it starts and ends in the text. */ at: number; to: number; f?: boolean }
const OPS = ['**=', '//=', '**', '//', '==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '%=', '->', ':=', '<>', '&&', '||', '++', '--', ...'+-*/%@^<>=()[]{},:.;!&|~$?\\'], SIGNS: Record<string, string> = { '≤': '<=', '≥': '>=', '≠': '!=', '×': '*', '·': '*', '÷': '/', '−': '-' }
const HAND: Record<string, string> = { '&&': 'Write and instead of &&', '||': 'Write or instead of ||', '!': 'Write not instead of !', '<>': 'Write != instead of <>', ':=': 'Write = to store a value', '~': 'The sign ~ is not used here', '&': 'Write and to join conditions', '|': 'Write or to join conditions', $: 'The sign $ is not used here', '?': 'The sign ? is not used here' }

function tokens(src: string, first = 1): Tok[] {
  const s = src.replace(/\r\n?/g, '\n').replace(/[“”]/g, '"'), out: Tok[] = [], indents = [0]
  let i = 0, line = first, depth = 0, fresh = true
  const bad = (m: string): never => { throw new ProgramError(m, line) }
  while (i < s.length) {
    if (fresh && !depth) {
      let w = 0
      for (; s[i] === ' ' || s[i] === '\t' || s[i] === '\u00a0'; i++) w += s[i] === '\t' ? 4 : 1
      if (i >= s.length) break
      if (s[i] === '\n') { i++; line++; continue }
      if (s[i] === '#') { while (i < s.length && s[i] !== '\n') i++; continue }
      if (w > indents[indents.length - 1]) { indents.push(w); out.push({ t: 'in', v: '', line, at: i, to: i }) }
      while (w < indents[indents.length - 1]) { indents.pop(); out.push({ t: 'out', v: '', line, at: i, to: i }) }
      if (w !== indents[indents.length - 1]) bad('This line does not line up with any line above it. Give the lines of one block the same number of spaces.')
      fresh = false
    }
    const c = s[i], at = i
    if (c === '\n') { i++; if (!depth) { out.push({ t: 'nl', v: '', line, at, to: at }); fresh = true } line++; continue }
    if (/\s/.test(c)) { i++; continue }
    if (c === '#') { while (i < s.length && s[i] !== '\n') i++; continue }
    if (c === '\\' && /^\\[ \t]*\n/.test(s.slice(i, i + 80))) { i = s.indexOf('\n', i) + 1; line++; continue }
    const pre = /^(?:[fFrR]|[fF][rR]|[rR][fF])?(?=['"‘’])/.exec(s.slice(i, i + 3))
    if (pre) {
      const raw = /r/i.test(pre[0]), from = line
      let j = i + pre[0].length, q = s[j]
      const three = q !== '‘' && q !== '’' && s.startsWith(q.repeat(3), j), shut = (k: number) => (three ? s.startsWith(q.repeat(3), k) : q === '‘' || q === '’' ? s[k] === '’' || s[k] === '‘' : s[k] === q)
      j += three ? 3 : 1
      let t = ''
      for (; !shut(j); j++) {
        if (j >= s.length || (s[j] === '\n' && !three)) bad('A quotation mark is missing')
        if (s[j] === '\n') line++
        if (s[j] === '\\' && !raw && j + 1 < s.length) { j++; const e = ({ n: '\n', t: '    ', '\\': '\\', "'": "'", '"': '"', '\n': '' } as Record<string, string>)[s[j]]; if (s[j] === '\n') line++; t += e ?? `\\${s[j]}` } else t += s[j]
      }
      i = j + (three ? 3 : 1)
      out.push({ t: 'str', v: t, line: from, at, to: i, f: /f/i.test(pre[0]) })
      continue
    }
    const m = /^(?:0[xX][\da-fA-F]+|0[bB][01]+|0[oO][0-7]+|(?:\d[\d_]*(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)/.exec(s.slice(i, i + 5000))
    if (m) {
      i += m[0].length
      if (/[jJ]/.test(s[i] ?? '') && !/\w/.test(s[i + 1] ?? ' ')) { i++; out.push({ t: 'num', v: `${m[0]}j`, line, at, to: i }); continue }
      const next = /^[A-Za-z_]\w*/.exec(s.slice(i, i + 40))
      if (next && !['and', 'or', 'if', 'else', 'for', 'in', 'is', 'not'].includes(next[0])) bad(`Write the multiplication sign: ${m[0]}*${next[0]}`)
      out.push({ t: 'num', v: m[0], line, at, to: i }); continue
    }
    const w = /^[\p{L}_][\p{L}\p{N}_]*/u.exec(s.slice(i, i + 200))
    if (w) { i += w[0].length; out.push({ t: 'name', v: w[0] === 'π' ? 'pi' : w[0], line, at, to: i }); continue }
    if (SIGNS[c]) { i++; out.push({ t: 'op', v: SIGNS[c], line, at, to: i }); continue }
    const op = OPS.find(o => s.startsWith(o, i)) ?? bad(`The sign ${c} is not used here`)
    // a--b and 2**--3 are signs, but i++ is a habit from other languages
    if ((op === '++' || op === '--') && !/^(?:\+\+|--)\s*(?:[;#\n)]|$)/.test(s.slice(i, i + 40))) { i++; out.push({ t: 'op', v: op[0], line, at, to: i }); continue }
    if (op === '++' || op === '--') bad(`Write ${op[0]}= 1 instead of ${op}, as in n ${op[0]}= 1`)
    if (HAND[op]) bad(HAND[op])
    if ('([{'.includes(op)) depth++
    if (')]}'.includes(op)) depth = Math.max(0, depth - 1)
    i += op.length; out.push({ t: 'op', v: op, line, at, to: i })
  }
  if (out.length && !fresh) out.push({ t: 'nl', v: '', line, at: i, to: i })
  while (indents.length > 1) { indents.pop(); out.push({ t: 'out', v: '', line, at: i, to: i }) }
  out.push({ t: 'end', v: '', line, at: i, to: i })
  return out
}

const CLOSE: Record<string, string> = { '(': ')', '[': ']', '{': '}' }, COMPARE = new Set(['==', '!=', '<', '>', '<=', '>=', 'in', 'is'])
class Parser {
  private i = 0
  /** How many questions the current line has asked. */
  private asked = new Map<number, number>()
  constructor(private readonly a: Tok[]) {}
  private get t(): Tok { return this.a[this.i] }
  private at(...k: Tok['t'][]) { return k.includes(this.t.t) }
  private is(v: string) { const t = this.t; return (t.t === 'op' || t.t === 'name') && t.v === v }
  private eat(v: string) { if (!this.is(v)) return false; this.i++; return true }
  private fail(m: string, line = this.t.line): never { throw new ProgramError(m, line) }
  private what() { const t = this.t; return t.t === 'nl' || t.t === 'end' || t.t === 'in' || t.t === 'out' ? 'the end of the line' : t.t === 'str' ? 'this text' : t.v }
  private shut(open: string, line: number) { if (!this.eat(CLOSE[open])) { if (this.is('=') && open === '(') this.fail('Use == to compare two values'); this.fail(this.t.t === 'end' || this.t.line > line ? `The bracket ${open} is not closed` : `Something is missing before ${this.what()}, such as a comma or a sign`, this.t.t === 'end' || this.t.line > line ? line : undefined) } }
  private name(what: string): string { const t = this.t; if (t.t !== 'name') this.fail(`${what} needs a name here`); if (RESERVED.has(t.v)) this.fail(`${t.v} is a word of the language, so it cannot be a name`); this.i++; return t.v }

  // -- values
  expr(): Ex {
    const line = this.t.line
    if (this.eat('lambda')) { const params = this.params(':'); if (!this.eat(':')) this.fail('Write a short function as: lambda x: x**2'); return { k: 'lambda', line, params, body: this.expr() } }
    const a = this.or()
    if (!this.is('if')) return a
    this.i++
    const c = this.or()
    if (!this.eat('else')) this.fail('Add else and the other value, as in: a if x > 0 else b')
    return { k: 'if', line, c, a, b: this.expr() }
  }
  private or(): Ex { let a = this.and(); while (this.is('or')) { const line = this.t.line; this.i++; a = { k: 'or', line, a, b: this.and() } } return a }
  private and(): Ex { let a = this.not(); while (this.is('and')) { const line = this.t.line; this.i++; a = { k: 'and', line, a, b: this.not() } } return a }
  private not(): Ex { const line = this.t.line; return this.eat('not') ? { k: 'un', op: 'not', line, x: this.not() } : this.compare() }
  private compare(): Ex {
    const a = this.sum(), rest: [string, Ex][] = [], line = a.line
    for (;;) {
      const t = this.t, notIn = this.is('not') && this.a[this.i + 1].v === 'in' && this.a[this.i + 1].t === 'name'
      if (!notIn && !((t.t === 'op' || t.t === 'name') && COMPARE.has(t.v))) break
      this.i += notIn ? 2 : 1
      const op = notIn ? 'not in' : t.v === 'is' ? (this.eat('not') ? 'is not' : 'is') : t.v
      rest.push([op, this.sum()])
    }
    return rest.length ? { k: 'cmp', line, a, rest } : a
  }
  private left(next: () => Ex, ops: string[]): Ex { let a = next(); while (this.t.t === 'op' && ops.includes(this.t.v)) { const { v: op, line } = this.t; this.i++; a = { k: 'bin', op, line, a, b: next() } } return a }
  private sum(): Ex { return this.left(() => this.product(), ['+', '-']) }
  private product(): Ex { return this.left(() => this.sign(), ['*', '/', '//', '%', '@']) }
  private sign(): Ex { const { line, v } = this.t; if (this.eat('-') || this.eat('+')) return { k: 'un', op: v as '-', line, x: this.sign() }; return this.power() }
  private power(): Ex { const a = this.tail(this.atom()), { line } = this.t; return this.eat('**') || this.eat('^') ? { k: 'bin', op: '**', line, a, b: this.sign() } : a }
  private tail(a: Ex): Ex {
    for (;;) {
      const line = this.t.line
      if (this.eat('.')) { const t = this.t; if (t.t !== 'name') this.fail('A name is missing after the dot'); this.i++; a = { k: 'attr', line, o: a, n: t.v } }
      else if (this.is('(')) {
        if (a.k === 'num') this.fail('Write the multiplication sign before the bracket, as in 2*(x + 1)')
        this.i++
        const ask = a.k === 'name' && a.n === 'input' ? (this.asked.get(a.line) ?? 0) : undefined
        if (ask !== undefined) this.asked.set(a.line, ask + 1)
        a = { k: 'call', line, f: a, a: this.args(line), ...(ask === undefined ? {} : { ask }) }
      } else if (this.eat('[')) { const i = this.sub(line); this.shut('[', line); a = { k: 'index', line, o: a, i } } else return a
    }
  }
  private args(line: number): Arg[] {
    const out: Arg[] = []
    while (!this.is(')')) {
      if (this.eat('**')) this.fail('Give the values one by one here')
      const star = this.eat('*'), t = this.t
      if (!star && t.t === 'name' && this.a[this.i + 1].t === 'op' && this.a[this.i + 1].v === '=') { this.i += 2; out.push({ x: this.expr(), star, kw: t.v }) }
      else {
        const x = this.expr()
        if (this.is('for')) out.push({ x: { k: 'comp', line: x.line, el: x, val: null, fors: this.fors() }, star, kw: null }); else out.push({ x, star, kw: null })
        if (this.is('=')) this.fail('Use == for an equation, as in solve(x**2 == 4, x)')
      }
      if (!this.eat(',')) break
    }
    this.shut('(', line)
    return out
  }
  private sub(line: number): Ex {
    const one = (): Ex => {
      const stop = () => this.is(':') || this.is(']') || this.is(','), at = this.t.line, a = stop() ? null : this.expr()
      if (!this.is(':')) return a ?? this.fail('A position is missing between the square brackets')
      this.i++
      const b = stop() ? null : this.expr(), c = this.eat(':') && !stop() ? this.expr() : null
      return { k: 'slice', line: at, a, b, c }
    }
    const a = [one()]
    while (this.eat(',')) if (!this.is(']')) a.push(one())
    return a.length > 1 ? { k: 'tuple', line, a } : a[0]
  }
  private fors(): Each[] {
    const out: Each[] = []
    while (this.eat('for')) { const to = this.target(); if (!this.eat('in')) this.fail('Write in after the name, as in: for k in range(5)'); const of = this.or(), when: Ex[] = []; while (this.eat('if')) when.push(this.or()); out.push({ to, of, when }) }
    return out
  }
  private atom(): Ex {
    const t = this.t, line = t.line
    if (t.t === 'num') {
      this.i++
      if (/^0[xbo]/i.test(t.v)) return { k: 'num', line, v: new Q(BigInt(t.v)) }
      const im = t.v.endsWith('j'); return { k: 'num', line, v: Q.parse(t.v.replace(/[_j]/g, '')), ...(im ? { im } : {}), ...(/[.eE]/.test(t.v) ? { dec: true } : {}) }
    }
    if (t.t === 'str') {
      const parts: (string | { e: Ex; spec: string })[] = []
      while (this.t.t === 'str') { const s = this.t; this.i++; if (s.f) parts.push(...inside(s.v, s.line)); else parts.push(s.v) }
      return parts.every(p => typeof p === 'string') ? { k: 'str', line, s: parts.join('') } : { k: 'text', line, a: parts }
    }
    if (t.t === 'name') {
      if (t.v === 'True' || t.v === 'False' || t.v === 'None') { this.i++; return { k: 'const', line, v: t.v === 'None' ? null : t.v === 'True' } }
      if (Object.hasOwn(ABSENT, t.v)) this.fail(`${t.v} is not part of this language. ${ABSENT[t.v]}`.trim())
      if (RESERVED.has(t.v)) this.fail(`A value is missing before ${t.v}`)
      this.i++; return { k: 'name', line, n: t.v }
    }
    if (this.eat('(')) {
      if (this.eat(')')) return { k: 'tuple', line, a: [] }
      const x = this.expr()
      if (this.is('for')) { const e: Ex = { k: 'comp', line, el: x, val: null, fors: this.fors() }; this.shut('(', line); return e }
      if (!this.is(',')) { this.shut('(', line); return x }
      const a = [x]
      while (this.eat(',')) if (!this.is(')')) a.push(this.expr())
      this.shut('(', line); return { k: 'tuple', line, a }
    }
    if (this.eat('[')) {
      if (this.eat(']')) return { k: 'list', line, a: [] }
      const x = this.expr()
      if (this.is('for')) { const e: Ex = { k: 'comp', line, el: x, val: null, fors: this.fors() }; this.shut('[', line); return e }
      const a = [x]
      while (this.eat(',')) if (!this.is(']')) a.push(this.expr())
      this.shut('[', line); return { k: 'list', line, a }
    }
    if (this.eat('{')) {
      if (this.eat('}')) return { k: 'dict', line, a: [] }
      const pair = (): [Ex, Ex] => { const x = this.expr(); if (!this.eat(':')) this.fail('Write a list with square brackets: [1, 2, 3]. Curly brackets are for dictionaries: {"a": 1}'); return [x, this.expr()] }, p = pair()
      if (this.is('for')) { const e: Ex = { k: 'comp', line, el: p[0], val: p[1], fors: this.fors() }; this.shut('{', line); return e }
      const a = [p]
      while (this.eat(',')) if (!this.is('}')) a.push(pair())
      this.shut('{', line); return { k: 'dict', line, a }
    }
    if (t.t === 'nl' || t.t === 'end') this.fail('The line stops too early. A value is missing at the end.')
    if (this.is('=')) this.fail('Use == to compare two values')
    return this.fail(`A value is missing before ${this.what()}`)
  }
  /** One value, or several with commas between them, which make a tuple. */
  values(): Ex { const x = this.expr(); if (!this.is(',')) return x; const a = [x]; while (this.eat(',')) { if (this.t.t === 'nl' || this.is('=') || this.is(')') || this.is(':') || this.is('in')) break; a.push(this.expr()) } return { k: 'tuple', line: x.line, a } }
  private target(): Ex {
    const one = (): Ex => { const line = this.t.line; if (this.eat('(')) { const x = this.target(); this.shut('(', line); return x } return this.tail(this.atom()) }
    const x = one()
    if (!this.is(',')) return this.check(x)
    const a = [x]
    while (this.eat(',')) if (!this.is('in')) a.push(one())
    return this.check({ k: 'tuple', line: x.line, a })
  }
  private check(x: Ex): Ex {
    if (x.k === 'tuple' || x.k === 'list') { x.a.forEach(y => this.check(y)); return x }
    if (x.k === 'name' || (x.k === 'index' && x.i.k !== 'slice')) return x
    return this.fail(x.k === 'index' ? 'Change the items of a list one by one, or build a new list' : 'The left side of = must be a name, as in total = 5. Use == to compare.', x.line)
  }
  private params(end: string): Param[] {
    const out: Param[] = []
    while (!this.is(end)) {
      if (this.is('*') || this.is('**')) this.fail('A function takes a fixed number of values here. Give it a list instead.')
      const n = this.name('A function')
      if (out.some(p => p.n === n)) this.fail(`${n} appears twice`)
      if (end === ')' && this.eat(':')) this.expr()
      const or = this.eat('=') ? this.expr() : null
      if (!or && out.some(p => p.or)) this.fail(`${n} needs a value too, because the one before it has one`)
      out.push({ n, or })
      if (!this.eat(',')) break
    }
    return out
  }

  // -- statements
  program(): St[] { const out: St[] = []; while (this.t.t !== 'end') { if (this.t.t === 'in') this.fail('This line starts too far to the right. Only the lines of a block, under a line that ends with a colon, move in.'); if (this.t.t === 'out') { this.i++; continue } out.push(...this.line()) } return out }
  private block(head: string, line: number): St[] {
    if (this.is('then')) this.fail('Write a colon (:) instead of then')
    if (this.is('=')) this.fail('Use == to compare two values')
    if (!this.eat(':')) this.fail(this.t.t === 'nl' ? `This line needs a colon (:) at its end` : `Something is wrong before ${this.what()}. A line with ${head} ends with a colon (:).`, line)
    if (this.t.t !== 'nl') return this.simple()
    this.i++
    const first = this.a[this.i]
    if (first.t !== 'in') this.fail(`The lines that belong to ${head} must be indented. Start them with 4 spaces.`, first.t === 'end' ? line : undefined)
    this.i++
    const out: St[] = []
    while (!this.at('out', 'end')) { if (this.at('in')) this.fail('This line starts too far to the right. Line it up with the one above.'); out.push(...this.line()) }
    if (this.at('out')) this.i++
    return out
  }
  private line(): St[] {
    const { line, v, t } = this.t, next = this.a[this.i + 1]
    if (t === 'name') {
      const alone = next.t === 'nl' || next.t === 'end' || next.t === 'name' || next.t === 'num' || next.t === 'str'
      if (alone && v === 'end') this.fail('There is no end here. A block stops where the lines are no longer indented.')
      if (alone && v === 'repeat') this.fail('Write a loop as: for k in range(10):')
      if (alone && v === 'function') this.fail('Write a function as: def f(x):')
      if (alone && next.t !== 'nl' && ['print', 'plot', 'point', 'save', 'input'].includes(v)) this.fail(v === 'input' ? 'Write input as: n = input("How many?", 10)' : `Write ${v} with brackets: ${v}(${v === 'point' ? 'x, y' : 'x'})`)
    }
    switch (t === 'name' ? v : '') {
      case 'if': {
        this.i++
        const arms = [{ line, c: this.expr(), body: this.block('if', line) }]
        let other: St[] = []
        for (;;) {
          const at = this.t.line
          if (this.eat('elif')) { arms.push({ line: at, c: this.expr(), body: this.block('elif', at) }); continue }
          if (this.eat('else')) { if (this.is('if')) this.fail('Write elif instead of else if'); other = this.block('else', at) }
          return [{ t: 'if', line, arms, other }]
        }
      }
      case 'while': { this.i++; const c = this.expr(), body = this.block('while', line); return [{ t: 'while', line, c, body, other: this.after() }] }
      case 'for': {
        this.i++
        const to = this.target()
        if (this.is('from') || this.is('=')) this.fail('Write a loop as: for k in range(1, 11):, which counts from 1 to 10')
        if (!this.eat('in')) this.fail('Write a loop as: for k in range(5):')
        const of = this.values(), body = this.block('for', line)
        return [{ t: 'for', line, to, of, body, other: this.after() }]
      }
      case 'def': {
        this.i++
        const n = this.name('def'), at = this.t.line
        if (!this.eat('(')) this.fail(`Write a function as: def ${n}(x):`)
        const params = this.params(')')
        this.shut('(', at)
        if (this.eat('->')) this.expr()
        return [{ t: 'def', line, n, params, body: this.block('def', line) }]
      }
      case 'elif': case 'else': return this.fail(`This ${v} has no if. Line it up with the if that it belongs to.`)
    }
    return this.simple()
  }
  private after(): St[] { const { line } = this.t; return this.eat('else') ? this.block('else', line) : [] }
  /** The short statements of one line, with semicolons between them. */
  private simple(): St[] {
    const out: St[] = []
    do { if (this.t.t === 'nl') break; out.push(this.small()) } while (this.eat(';'))
    if (this.t.t !== 'nl' && this.t.t !== 'end') this.fail(this.is(':') ? 'This colon does not belong here' : this.is(')') || this.is(']') || this.is('}') ? `The bracket ${this.t.v} has no beginning` : `Something is missing before ${this.what()}, such as a sign or a comma`)
    if (this.t.t === 'nl') this.i++
    return out
  }
  private small(): St {
    const { line, v, t } = this.t
    switch (t === 'name' ? v : '') {
      case 'break': case 'continue': case 'pass': this.i++; return { t: v as 'pass', line }
      case 'return': this.i++; return { t: 'return', line, x: this.t.t === 'nl' || this.is(';') ? null : this.values() }
      case 'global': case 'nonlocal': { this.i++; const n = [this.name(v)]; while (this.eat(',')) n.push(this.name(v)); return { t: 'outer', line, n, global: v === 'global' } }
      case 'import': { this.i++; const of = this.name('import'); while (this.eat('.')) this.name('import'); const as = this.eat('as') ? this.name('as') : null; return { t: 'import', line, of, as, names: null } }
      case 'from': {
        this.i++
        const of = this.name('from')
        if (!this.eat('import')) this.fail('Write: from math import sqrt')
        if (this.eat('*')) return { t: 'import', line, of, as: null, names: [['*', '*']] }
        const names: [string, string][] = []
        do { const n = this.name('import'); names.push([n, this.eat('as') ? this.name('as') : n]) } while (this.eat(','))
        return { t: 'import', line, of, as: null, names }
      }
      case 'decimals': { const a = this.a[this.i + 1]; if (a.t === 'nl') { this.i++; return { t: 'decimals', line } } if (a.v === '(' && this.a[this.i + 2].v === ')') { this.i += 3; return { t: 'decimals', line } } }
    }
    const x = this.values()
    if (this.t.t === 'op' && /^(?:\*\*|\/\/|[-+*/%])=$/.test(this.t.v)) { const op = this.t.v.slice(0, -1); this.i++; if (x.k === 'tuple') this.fail(`${op}= works with one name`); return { t: 'change', line, to: this.check(x), op, x: this.values() } }
    if (x.k === 'name' && this.eat(':')) { this.expr(); if (!this.is('=')) return { t: 'pass', line } }
    if (!this.is('=')) return { t: 'expr', line, x }
    const all = [x]
    while (this.eat('=')) all.push(this.values())
    const last = all.pop()!
    all.forEach(y => this.check(y))
    return { t: 'set', line, to: all, x: last }
  }
  done() { if (this.t.t === 'nl') this.i++; if (this.t.t !== 'end') this.fail(`Something is missing before ${this.what()}`) }
}
/** The parts of f"… {value:.2f} …". */
function inside(s: string, line: number): (string | { e: Ex; spec: string })[] {
  const out: (string | { e: Ex; spec: string })[] = []
  let t = ''
  for (let i = 0; i < s.length; i++) {
    if ((s[i] === '{' || s[i] === '}') && s[i + 1] === s[i]) { t += s[i++]; continue }
    if (s[i] === '}') throw new ProgramError('A curly bracket } in this text has no beginning', line)
    if (s[i] !== '{') { t += s[i]; continue }
    let d = 0, q = '', colon = -1, j = i + 1
    for (; j < s.length; j++) {
      if (q) { if (s[j] === q) q = ''; continue }
      if (s[j] === '"' || s[j] === "'") q = s[j]; else if ('([{'.includes(s[j])) d++; else if (s[j] === '}' && !d) break; else if (')]}'.includes(s[j])) d--; else if (s[j] === ':' && !d && colon < 0) colon = j
    }
    if (j >= s.length) throw new ProgramError('A curly bracket { in this text is not closed', line)
    let e = s.slice(i + 1, colon < 0 ? j : colon)
    if (/[^=!<>]=\s*$/.test(e)) { t += e; e = e.replace(/=\s*$/, '') }
    if (!e.trim()) throw new ProgramError('A value is missing between the curly brackets', line)
    if (t) out.push(t)
    t = ''; out.push({ e: readValue(e.trim(), line), spec: colon < 0 ? '' : s.slice(colon + 1, j) }); i = j
  }
  if (t || !out.length) out.push(t)
  return out
}
const lined = <T>(line: number, f: () => T): T => { try { return f() } catch (e) { throw e instanceof MathError && !(e instanceof ProgramError) ? new ProgramError(e.message, line) : e } }
export const readPython = (src: string): St[] => lined(1, () => new Parser(tokens(src)).program())
/** Reads one value, for text in curly brackets and for the answers to input. */
export function readValue(src: string, line = 1): Ex { return lined(line, () => { const p = new Parser(tokens(src, line)), x = p.values(); p.done(); return x }) }

/** The questions of a program, found line by line so that an unfinished program shows them too. */
export function pyAsks(src: string): { name: string; label: string; or: string; line: number }[] {
  const seen = new Map<string, number>()
  return src.replace(/\r\n?/g, '\n').split('\n').flatMap((text, n) => {
    if (!text.includes('input')) return []
    let a: Tok[]
    const s = text.trim().replace(/[“”]/g, '"')
    try { a = tokens(s, n + 1) } catch { return [] }
    return a.flatMap((t, i) => {
      if (t.t !== 'name' || t.v !== 'input' || a[i + 1]?.v !== '(' || a[i - 1]?.v === '.') return []
      const label = a[i + 2]?.t === 'str' ? a[i + 2] : null, from = a[label ? i + 3 : i + 2]
      let or = ''
      if (from && (!label || from.v === ',')) { let d = 0, j = label ? i + 4 : i + 2; const at = a[j]?.at ?? 0; for (; j < a.length; j++) { if ('([{'.includes(a[j].v) && a[j].t === 'op') d++; if (')]}'.includes(a[j].v) && a[j].t === 'op' && --d < 0) break } or = a[j] ? s.slice(at, a[j].at).trim() : '' }
      const first = a[0].t === 'name' && a[1]?.v === '=' ? a[0].v : 'answer', k = (seen.get(first) ?? 0) + 1
      seen.set(first, k)
      const name = k > 1 ? `${first} ${k}` : first
      return [{ name, label: label?.v.trim() || name, or: /^(["'])(.*)\1$/.exec(or)?.[2] ?? or, line: n + 1 }]
    })
  })
}
