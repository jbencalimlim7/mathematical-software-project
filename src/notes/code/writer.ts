import { children, type Expr, freeSyms, isSym, num } from '../../engine/ast'
import { MathError } from '../../engine/errors'
import { readInput, type Scope } from '../../engine/evaluate'
import { PHYSICAL } from '../../engine/constants'
import { Q } from '../../engine/rational'
import { HELP, NEEDS } from './helpers'
import { MORE } from './more'

export type Lang = 'python' | 'r'
/** This feature has no counterpart in the language. The text says why. */
export class NoCode extends Error {}
const PY_TAKEN = new Set('False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield sp np pd plt math stats sm smf io show each values print sum len range list set int float abs min max round'.split(' '))
const R_TAKEN = new Set('if else repeat while function for next break in TRUE FALSE NULL Inf NaN NA T F pi show each'.split(' ')), R_CALLED = new Set('c t exp log sin cos tan sqrt abs sum prod mean max min det solve diag rbind cbind sapply seq data df print plot lines matrix length sort order var sd median round floor ceiling trunc beta gamma factorial choose outer rep apply list'.split(' '))
export const quoted = (t: string) => `"${t.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`
type Shape = 'one' | 'list' | 'mat'
type Env = ReadonlyMap<string, string>
const NONE: Env = new Map()
const LOW = 1, TIMES = 2, POWER = 4, ATOM = 5
interface Piece { s: string; p: number }
const at = (s: string, p = ATOM): Piece => ({ s, p })
const wrap = (q: Piece, p: number) => (q.p < p ? `(${q.s})` : q.s)
const MATS = new Set('inv transpose ctranspose ref rref identity hadamard kron pinv expm logm sqrtm linsolve cross unit'.split(' '))
const MIXED = new Set('sin cos tan asin acos atan sinh cosh tanh exp ln log sqrt abs round floor ceil'.split(' '))

/** Collects lines of code, and what they need: packages, helper functions, and values with names. */
export class Code {
  lines: string[] = []
  packages = new Set<string>()
  helpers = new Set<string>()
  /** Names that have a value in the code, with the text they came from. */
  private known = new Map<string, string>()
  private shapes = new Map<string, Shape>()
  private notes = new Set<string>()
  /** For the block that is written now: the values of the notebook that it uses, those that need another name, and the lines that define them. */
  private used = new Set<string>()
  private other = new Set<string>()
  private managed = new Set<string>()
  scope!: Scope
  constructor(readonly lang: Lang) {}
  get py() { return this.lang === 'python' }
  put(...l: string[]) { this.lines.push(...l) }
  say(text: string) { this.put(...text.split('\n').map(l => `# ${l}`)) }
  /** Says something only once in a file. */
  once(text: string) { if (!this.notes.has(text)) { this.notes.add(text); this.say(text) } }
  use(...p: string[]) { for (const q of p) this.packages.add(q); return this }
  help(name: string): string { if (!this.helpers.has(name)) { const h = HELP[this.lang][name]; if (h === undefined) throw new Error(`No helper ${name}`); for (const n of NEEDS[this.lang][name] ?? []) if (n.startsWith(':')) this.help(n.slice(1)); else this.use(n); this.helpers.add(name) } return name }
  /** Tries to write something. When it has no counterpart, nothing of it stays. */
  attempt(f: () => void): string | null {
    const n = this.lines.length, known = new Map(this.known), shapes = new Map(this.shapes), packages = new Set(this.packages), helpers = new Set(this.helpers), notes = new Set(this.notes)
    try { f(); return null } catch (e) {
      if (!(e instanceof NoCode || e instanceof MathError)) throw e
      this.lines.length = n; this.known = known; this.shapes = shapes; this.packages = packages; this.helpers = helpers; this.notes = notes
      return e.message
    }
  }
  /** A name that the language allows. */
  safe(n: string, called = false): string {
    let t = n.normalize('NFKD').replace(/[^\p{L}\p{N}_]/gu, '_')
    if (!/^[\p{L}]/u.test(t)) t = `v${t.startsWith('_') ? '' : '_'}${t}`
    return (this.py ? PY_TAKEN : R_TAKEN).has(t) || (called && !this.py && R_CALLED.has(t)) ? `${t}_` : t
  }
  /** Marks a name as given by a line that was just written. */
  /** Writes a block. When it uses names of its own, they are kept inside, so that they cannot change a value of another block. */
  apart(name: string | null, f: () => void) {
    const from = this.lines.length, known = new Map(this.known), shapes = new Map(this.shapes)
    const run = () => { this.used = new Set(); this.managed = new Set(); f(); return this.lines.splice(from) }
    // Names that the block gives a value of its own
    const names = (l: string[]) => l.filter(q => !this.managed.has(q)).flatMap(q => (this.py ? [...q.split('\n')[0].matchAll(/(?:^|; )\s*(\w+(?:, \w+)*) = /g)] : [...q.split('\n')[0].matchAll(/(?:^|[;{(] ?)\s*(\w+) <- /g)]).flatMap(m => m[1].split(', ')))
    let mine = run(), own = names(mine), first: string[] = []; const clash = own.filter(n => this.used.has(n))
    if (clash.length) {
      this.known = new Map(known); this.shapes = new Map(shapes); this.other = new Set(clash); mine = run(); own = names(mine)
      const had = [...known.keys()].map(n => [n, this.safe(n.replace(/[()']/g, ''), n.endsWith(')')) + (n.endsWith("'") ? '_' : '')]).filter(([, n]) => clash.includes(n) && this.used.has(n)).map(([, n]) => n)
      first = [...new Set(had)].map(n => (this.py ? `${n}_given = ${n}` : `${n}_given <- ${n}`)); if (!this.py || !name) { mine.unshift(...first); first = [] } this.other = new Set()
    }
    if (!own.length) { this.lines.push(...mine); return }
    this.known = known; this.shapes = shapes
    if (!name) this.lines.push(...mine); else if (this.py) this.lines.push(...first, `def ${name}():`, ...mine.map(l => `    ${l}`), '', '', `${name}()`); else this.lines.push('local({', ...mine.map(l => `  ${l}`), '})')
  }
  /** The name in the code, or another one when the block uses it for something else. */
  private nm(t: string) { this.used.add(t); return this.other.has(t) ? `${t}_given` : t }
  private keep(l: string) { this.managed.add(l); this.put(l) }
  define(n: string, shape: Shape, from = '\0calc') { this.known.set(n, from); this.shapes.set(n, shape) }
  defineFn(n: string) { this.known.set(`${n}()`, '\0calc') }
  private set(n: string, value: string) { this.keep(this.py ? `${this.nm(this.safe(n))} = ${value}` : `${this.nm(this.safe(n))} <- ${value}`) }
  assign(n: string, value: string) { this.set(n, value) }
  read(src: string): Expr { return readInput(src, this.scope) }
  /** A letter without a value, such as the unknown of an equation. */
  letter(n: string): string {
    if (!this.py) return this.safe(n)
    const k = this.known.get(n)
    if (k === '\0letter') return this.nm(this.safe(n))
    if (k === undefined && !Object.hasOwn(this.scope.vars, n)) { this.use('sp'); const m = this.nm(this.safe(n)); this.keep(`${m} = sp.Symbol(${quoted(n)})`); this.known.set(n, '\0letter'); return m }
    const m = this.nm(`${this.safe(n)}_`)
    if (this.known.get(`${n}'`) !== '\0letter') { this.use('sp'); this.keep(`${m} = sp.Symbol(${quoted(n)})`); this.known.set(`${n}'`, '\0letter') }
    return m
  }
  private value(n: string): string {
    const given = Object.hasOwn(this.scope.vars, n) ? this.scope.vars[n] : undefined, k = this.known.get(n)
    if (given === undefined) {
      if (k !== undefined && k !== '\0letter') return this.nm(this.safe(n))
      const c = PHYSICAL.find(q => q.id === n)
      if (c) { this.put(`# ${c.id}`); this.set(n, this.expr(num(Q.parse(c.value)))); this.known.set(n, c.value); this.shapes.set(n, 'one'); return this.nm(this.safe(n)) }
      if (this.py) return this.letter(n)
      throw new NoCode(`${n} has no value. R works with numbers, so every letter needs one.`)
    }
    if (k === '\0calc' || k === given) return this.nm(this.safe(n))
    const e = readInput(given, this.scope), v = this.expr(e)
    this.set(n, this.whole(e, v)); this.known.set(n, given); this.shapes.set(n, this.shape(e))
    return this.nm(this.safe(n))
  }
  /** A whole number that keeps later divisions exact. */
  whole(e: Expr, v: string) { return this.py && /^-?\d+$/.test(v) && (e.k === 'num' || e.k === 'neg') ? (this.use('sp'), `sp.Integer(${v})`) : v }
  private called(n: string): string {
    const f = this.scope.fns[n], k = this.known.get(`${n}()`), name = this.nm(this.safe(n, true))
    if (!f || k === '\0calc') return name
    if (k === JSON.stringify(f)) return name
    this.known.set(`${n}()`, JSON.stringify(f))
    this.fn(n, f.params, readInput(f.body, this.scope))
    return name
  }
  fn(n: string, params: readonly string[], body: Expr) {
    const env = new Map(params.map(p => [p, this.safe(p)])), s = this.expr(body, env), name = this.nm(this.safe(n, true)), l = params.map(p => env.get(p)).join(', ')
    if (this.py) this.put(`def ${name}(${l}):`, `    return ${s}`, ''); else this.keep(`${name} <- function(${l}) ${s}`)
  }
  shape(e: Expr): Shape {
    if (e.k === 'mat') return 'mat'
    if (e.k === 'list') return 'list'
    if (e.k === 'sym') { if (!Object.hasOwn(this.scope.vars, e.name) && !this.shapes.has(e.name)) return 'one'; const s = this.shapes.get(e.name); if (s) return s; const v = this.scope.vars[e.name]; return v.startsWith('[') ? 'mat' : v.startsWith('{') ? 'list' : 'one' }
    if (e.k === 'fn') return MATS.has(e.name) ? 'mat' : MIXED.has(e.name) ? this.shape(e.a[0]) : 'one'
    if (e.k === 'rel' || e.k === 'assign') return 'one'
    const l = children(e).map(q => this.shape(q))
    return l.includes('mat') ? 'mat' : l.includes('list') ? 'list' : 'one'
  }
  expr(e: Expr, env: Env = NONE): string { return this.go(e, env).s }
  /** A formula as a function of numbers. */
  numeric(e: Expr, vars: string[]): string {
    if (this.py) { this.use('sp', 'np'); const l = vars.map(v => this.letter(v)), env = new Map(vars.map((v, i) => [v, l[i]])); return `sp.lambdify(${l.length === 1 ? l[0] : `[${l.join(', ')}]`}, ${this.expr(e, env)}, ["numpy", "scipy"])` }
    const env = new Map(vars.map(v => [v, this.safe(v)])), s = this.expr(e, env), free = freeSyms(e)
    return `function(${vars.map(v => env.get(v)).join(', ')}) ${vars.some(v => free.has(v)) ? s : `0 * ${env.get(vars[0])} + ${wrap(this.go(e, env), TIMES)}`}`
  }
  private rad(e: Expr, env: Env): Piece {
    const u = this.scope.settings.angle, inside = e.k === 'fn' && e.a.length === 1 ? { degrees: 'deg', gradians: 'grad', radians: 'rad' }[e.name] : undefined, x = this.go(inside ? (e as Extract<Expr, { k: 'fn' }>).a[0] : e, env), how = inside ?? u, pi = this.pi()
    return how === 'rad' ? x : at(`${wrap(x, TIMES)} * ${pi} / ${how === 'deg' ? 180 : 200}`, TIMES)
  }
  private back(s: string): Piece { const u = this.scope.settings.angle; return u === 'rad' ? at(s) : at(`${s} * ${u === 'deg' ? 180 : 200} / ${this.pi()}`, TIMES) }
  private pi() { if (this.py) { this.use('sp'); return 'sp.pi' } return 'pi' }
  private number(v: Q): Piece {
    const low = v.sign() < 0 ? LOW : ATOM
    if (v.isInt()) return at(v.floor().toString(), low)
    let d = v.d, k = 0; while (d % 10n === 0n) { d /= 10n; k++ } while (d % 2n === 0n) { d /= 2n; k++ } while (d % 5n === 0n) { d /= 5n; k++ }
    const text = d === 1n && k < 30 ? decimal(v) : null
    if (this.py) { this.use('sp'); return at(text ? `sp.Rational("${text}")` : `sp.Rational(${v.n}, ${v.d})`) }
    return text ? at(text, low) : at(`${v.n}/${v.d}`, v.sign() < 0 ? LOW : TIMES)
  }
  private go(e: Expr, env: Env): Piece {
    const py = this.py, go = (x: Expr) => this.go(x, env)
    switch (e.k) {
      case 'num': return this.number(e.v)
      case 'dec': { const t = e.v.toString(); if (py) { this.use('sp'); return at(`sp.Float("${t}")`) } return at(t, t.startsWith('-') ? LOW : ATOM) }
      case 'sym': {
        const own = env.get(e.name); if (own) return at(own)
        const c = (py ? { pi: 'sp.pi', e: 'sp.E', i: 'sp.I', inf: 'sp.oo', undef: 'sp.nan' } : { pi: 'pi', e: 'exp(1)', i: '1i', inf: 'Inf', undef: 'NaN' } as Record<string, string>)[e.name]
        if (c && !Object.hasOwn(this.scope.vars, e.name)) { if (py) this.use('sp'); return at(c) }
        return at(this.value(e.name))
      }
      case 'add': return at(e.a.map((x, i) => { if (x.k === 'neg' && i) return ` - ${wrap(go(x.x), TIMES)}`; const q = go(x); return i ? (q.s.startsWith('-') && q.p === LOW && x.k === 'num' ? ` - ${q.s.slice(1)}` : ` + ${q.p === LOW && x.k === 'neg' ? `(${q.s})` : q.s}`) : q.s }).join(''), LOW)
      case 'neg': return at(`-${wrap(go(e.x), TIMES)}`, LOW)
      case 'mul': {
        if (!py) { const mats = e.a.filter(x => this.shape(x) === 'mat').length; if (mats > 1) { let s = '', was = false; e.a.forEach((x, i) => { const m = this.shape(x) === 'mat', q = wrap(go(x), ATOM); s += i ? `${was && m ? ' %*% ' : ' * '}${q}` : q; was ||= m }); return at(s, TIMES) } }
        return at(e.a.map((x, i) => wrap(go(x), i && x.k === 'div' ? 3 : TIMES)).join(' * '), TIMES)
      }
      case 'div': {
        if (!py && this.shape(e.d) === 'mat') return at(`${wrap(go(e.n), TIMES)} ${this.shape(e.n) === 'mat' ? '%*%' : '*'} solve(${go(e.d).s})`, TIMES)
        const n = go(e.n), d = go(e.d); return at(`${py && plain(e.n) && plain(e.d) ? (this.use('sp'), `sp.S(${n.s})`) : wrap(n, TIMES)} / ${wrap(d, 3)}`, TIMES)
      }
      case 'pow': {
        if (this.shape(e.b) === 'mat') { if (py) return at(`${wrap(go(e.b), ATOM)}**${wrap(go(e.e), ATOM)}`, POWER); this.help('mpower'); return at(`mpower(${go(e.b).s}, ${go(e.e).s})`) }
        if (isSym(e.b, 'e') && !Object.hasOwn(this.scope.vars, 'e') && !env.has('e')) { if (py) this.use('sp'); return py && this.shape(e.e) === 'list' ? at(`${this.help('each')}(sp.exp, ${go(e.e).s})`) : at(`${py ? 'sp.exp' : 'exp'}(${go(e.e).s})`) }
        const b = go(e.b), x = go(e.e), exact = py && plain(e.b) && !/^\d+$/.test(x.s)
        return at(`${exact ? (this.use('sp'), `sp.S(${b.s})`) : wrap(b, ATOM)}${py ? '**' : '^'}${wrap(x, POWER)}`, POWER)
      }
      case 'mat': { const rows = e.rows.map(r => r.map(x => go(x).s).join(', ')); if (py) { this.use('sp'); return at(`sp.Matrix([${rows.map(r => `[${r}]`).join(', ')}])`) } return at(`rbind(${rows.map(r => `c(${r})`).join(', ')})`) }
      case 'list': { const l = e.a.map(x => go(x).s); if (py) { this.use('np', 'sp'); return at(`np.array([${l.map((s, i) => this.whole(e.a[i], s)).join(', ')}], dtype=object)`) } if (e.a.some(x => x.k === 'list' || x.k === 'mat')) throw new NoCode('A list of lists has no counterpart here'); return at(`c(${l.join(', ')})`) }
      case 'rel': {
        const l = go(e.l).s, r = go(e.r).s
        if (py) { const f = { '=': 'Eq', '!=': 'Ne', '<': 'Lt', '>': 'Gt', '<=': 'Le', '>=': 'Ge' }[e.op as string]; if (!f) throw new NoCode('This comparison has no counterpart'); this.use('sp'); if (e.l.k === 'rel') { const last = go(e.l.r).s; return at(`sp.And(${l}, sp.${f}(${last}, ${r}))`) } return at(`sp.${f}(${l}, ${r})`) }
        if (e.l.k === 'rel') return at(`(${l} & ${go(e.l.r).s} ${e.op} ${r})`); return at(`${l} ${e.op === '=' ? '==' : e.op} ${r}`, 0)
      }
      case 'assign': throw new NoCode('A definition inside another line has no counterpart')
      case 'fn': return this.call(e.name, e.a, env)
    }
  }
  /** The letter of an integral, sum or derivative, with the letters that it hides. */
  private bound(v: Expr | undefined, f: Expr, env: Env): { x: string; env: Env } {
    const n = v ? (v.k === 'sym' ? v.name : null) : [...freeSyms(f)].find(q => !env.has(q) && !Object.hasOwn(this.scope.vars, q)) ?? 'x'
    if (!n) throw new NoCode('This needs a letter')
    const x = this.letter(n); return { x, env: new Map([...env, [n, x]]) }
  }
  private call(name: string, a: readonly Expr[], env: Env): Piece {
    const py = this.py, go = (x: Expr) => this.go(x, env).s, all = () => a.map(go).join(', '), sp = (s: string) => { this.use('sp'); return at(`sp.${s}`) }, sh = a.length ? this.shape(a[0]) : 'one', help = (h: string, args = all()) => at(`${this.help(h)}(${args})`)
    if (Object.hasOwn(this.scope.fns, name) || (this.known.has(`${name}()`))) { const f = this.called(name); return at(`${f}(${a.map(x => this.whole(x, go(x))).join(', ')})`) }
    const sym = (f: string, x = go(a[0])) => (py && sh === 'list' ? (this.use('sp'), at(`${this.help('each')}(sp.${f}, ${x})`)) : py ? sp(`${f}(${x})`) : at(`${f}(${x})`))
    switch (name) {
      case 'sin': case 'cos': case 'tan': return sym(name, this.rad(a[0], env).s)
      case 'sec': case 'csc': case 'cot': { const f = { sec: 'cos', csc: 'sin', cot: 'tan' }[name]!, q = this.rad(a[0], env).s; return py ? sp(`${name}(${q})`) : at(`1 / ${f}(${q})`, TIMES) }
      case 'asin': case 'acos': case 'atan': return this.back(sym(name).s)
      case 'asec': case 'acsc': case 'acot': return this.back(py ? (name === 'acot' ? (this.use('sp'), `(sp.pi/2 - sp.atan(${go(a[0])}))`) : sp(`${name}(${go(a[0])})`).s) : name === 'acot' ? `(pi/2 - atan(${go(a[0])}))` : `${name === 'asec' ? 'acos' : 'asin'}(1 / (${go(a[0])}))`)
      case 'atan2': return this.back(py ? sp(`atan2(${all()})`).s : `atan2(${all()})`)
      case 'sinh': case 'cosh': case 'tanh': case 'asinh': case 'acosh': case 'atanh': return sym(name)
      case 'sech': case 'csch': case 'coth': return py ? sp(`${name}(${go(a[0])})`) : at(`1 / ${{ sech: 'cosh', csch: 'sinh', coth: 'tanh' }[name]}(${go(a[0])})`, TIMES)
      case 'asech': case 'acsch': case 'acoth': return py ? sp(`${name}(${go(a[0])})`) : at(`${{ asech: 'acosh', acsch: 'asinh', acoth: 'atanh' }[name]}(1 / (${go(a[0])}))`)
      case 'exp': case 'sqrt': return sym(name)
      case 'ln': return sym('log')
      case 'log': return py ? (sh === 'list' ? (this.use('sp'), at(`${this.help('each')}(lambda q: sp.log(q, ${a[1] ? go(a[1]) : 10}), ${go(a[0])})`)) : sp(`log(${go(a[0])}, ${a[1] ? go(a[1]) : 10})`)) : a[1] ? at(`log(${go(a[0])}, base = ${go(a[1])})`) : at(`log10(${go(a[0])})`)
      case 'cbrt': return py ? sp(`real_root(${go(a[0])}, 3)`) : help('root', `${go(a[0])}, 3`)
      case 'root': return py ? sp(`real_root(${all()})`) : help('root')
      case 'abs': return sym(py ? 'Abs' : 'abs')
      case 'sign': return sym('sign')
      case 'floor': return sym('floor')
      case 'ceil': return sym('ceiling')
      case 'trunc': if (a.length > 1) return help('cut'); return py ? help('cut') : at(`trunc(${all()})`)
      case 'round': return help('rounded')
      case 'roundsig': return py ? sp(`Float(${go(a[0])}, ${go(a[1])})`) : at(`signif(${all()})`)
      case 'frac': return py ? help('fraction') : at(`(${go(a[0])}) %% 1`, TIMES)
      case 'min': case 'max': return a.length === 1 || sh !== 'one' ? (py ? (this.use('sp'), at(`sp.${name === 'min' ? 'Min' : 'Max'}(*${this.help('values')}(${all()}))`)) : at(`${name}(${all()})`)) : py ? sp(`${name === 'min' ? 'Min' : 'Max'}(${all()})`) : at(`p${name}(${all()})`)
      case 'mod': return py ? sp(`Mod(${all()})`) : at(`${wrap(this.go(a[0], env), POWER)} %% ${wrap(this.go(a[1], env), POWER)}`, TIMES)
      case 'rem': return help('remainder')
      case 'gcd': case 'lcm': { if (a.length < 2) break; const s = a.slice(1).reduce((q, x) => `${py ? `sp.${name}` : this.help(name)}(${q}, ${go(x)})`, go(a[0])); if (py) this.use('sp'); return at(s) }
      case 'factorial': return py ? sp(`factorial(${go(a[0])})`) : at(`factorial(${go(a[0])})`)
      case 'dfactorial': return py ? sp(`factorial2(${go(a[0])})`) : help('double_factorial')
      case 'nCr': return py ? sp(`binomial(${all()})`) : at(`choose(${all()})`)
      case 'nPr': return py ? sp(`ff(${all()})`) : at(`choose(${all()}) * factorial(${go(a[1])})`, TIMES)
      case 'factorint': return py ? sp(`factorint(${go(a[0])})`) : help('prime_factors')
      case 'isprime': return py ? (this.use('sp'), at(`int(sp.isprime(${go(a[0])}))`)) : at(`as.numeric(length(${this.help('prime_factors')}(${go(a[0])})) == 1)`)
      case 're': case 'im': case 'conj': return py ? sp(`${name === 'conj' ? 'conjugate' : name}(${go(a[0])})`) : at(`${{ re: 'Re', im: 'Im', conj: 'Conj' }[name]}(${go(a[0])})`)
      case 'arg': return this.back(py ? sp(`arg(${go(a[0])})`).s : `Arg(${go(a[0])})`)
      case 'polar': return at(`${wrap(this.go(a[0], env), TIMES)} * ${py ? 'sp.exp(sp.I * ' : 'exp(1i * '}${wrap(this.rad(a[1], env), TIMES)})`, TIMES)
      case 'gamma': case 'beta': return py ? sp(`${name}(${all()})`) : at(`${name}(${all()})`)
      case 'erf': return py ? sp(`erf(${go(a[0])})`) : at(`(2 * pnorm((${go(a[0])}) * sqrt(2)) - 1)`)
      case 'erfc': return py ? sp(`erfc(${go(a[0])})`) : at(`(2 * pnorm(-(${go(a[0])}) * sqrt(2)))`)
      case 'gammainc': return py ? (this.use('sp'), at(`(1 - sp.uppergamma(${all()}) / sp.gamma(${go(a[0])}))`)) : at(`pgamma(${go(a[1])}, ${go(a[0])})`)
      case 'normpdf': case 'invnorm': return py ? (this.use('stats'), at(`stats.norm.${name === 'normpdf' ? 'pdf' : 'ppf'}(${a.map(x => `float(${go(x)})`).join(', ')})`)) : at(`${name === 'normpdf' ? 'dnorm' : 'qnorm'}(${all()})`)
      case 'normcdf': { const more = a.slice(2).map(x => (py ? `, float(${go(x)})` : `, ${go(x)}`)).join(''), f = py ? (this.use('stats'), 'stats.norm.cdf') : 'pnorm', v = (x: Expr) => (py ? `float(${go(x)})` : go(x)); return at(`(${f}(${v(a[1])}${more}) - ${f}(${v(a[0])}${more}))`) }
      case 'binompdf': case 'binomcdf': case 'poissonpdf': case 'poissoncdf': { const b = name.startsWith('binom'), c = name.endsWith('cdf'); return py ? (this.use('stats'), at(`stats.${b ? 'binom' : 'poisson'}.${c ? 'cdf' : 'pmf'}(${a.map(x => `float(${go(x)})`).join(', ')})`)) : at(`${c ? 'p' : 'd'}${b ? 'binom' : 'pois'}(${a.map(go).join(', ')})`) }
      case 'random': if (py) { this.use('np'); this.once('Random numbers differ from the ones of the app'); return at('np.random.default_rng().random()') } return at('runif(1)')
      case 'randint': if (py) { this.use('np'); return at(`int(np.random.default_rng().integers(int(${go(a[0])}), int(${go(a[1])}) + 1))`) } return at(`sample(${go(a[0])}:${go(a[1])}, 1)`)
      case 'mean': case 'median': if (!py) return at(`${name}(c(${all()}))`); return help(name)
      case 'total': case 'variance': case 'svariance': case 'stdev': case 'sstdev': case 'mode': return help(name)
      case 'simplify': case 'expand': case 'factor': return py ? sp(`${name}(${go(a[0])})`) : (() => { throw new NoCode('Base R has no computer algebra') })()
      case 'approx': return py ? (this.use('sp'), at(`sp.N(${go(a[0])})`)) : this.go(a[0], env)
      case 'solve': return this.solve(a[0], a[1], env)
      case 'nsolve': { const v = a.length > 2 ? a[1] : undefined, { x, env: q } = this.bound(v, a[0], env), g = go(a[a.length - 1]); return py ? sp(`nsolve(${this.zero(a[0], q)}, ${x}, ${g})`) : help('near', `function(${x}) ${this.zero(a[0], q)}, ${g}`) }
      case 'diff': { const { x, env: q } = this.bound(a[1], a[0], env); if (py) return sp(`diff(${this.go(a[0], q).s}, ${x}${a[2] ? `, ${go(a[2])}` : ''})`); if (a[2] || !env.has(x)) throw new NoCode('Base R has no computer algebra. The solver page writes a derivative with D().'); return help('slope', `function(${x}) ${this.go(a[0], q).s}, ${env.get(x)}`) }
      case 'diffat': { const { x, env: q } = this.bound(a[1], a[0], env); return py ? (this.use('sp'), at(`sp.diff(${this.go(a[0], q).s}, ${x}).subs(${x}, ${go(a[2])})`)) : help('slope', `function(${x}) ${this.go(a[0], q).s}, ${go(a[2])}`) }
      case 'integral': {
        const lim = a.length > 2, { x, env: q } = this.bound(a[1], a[0], env)
        if (py) return sp(`integrate(${this.go(a[0], q).s}, ${lim ? `(${x}, ${go(a[2])}, ${go(a[3])})` : x})`)
        if (!lim) throw new NoCode('Base R has no computer algebra, so it finds integrals only between limits')
        return at(`integrate(${this.numeric2(a[0], x, q)}, ${go(a[2])}, ${go(a[3])}, rel.tol = 1e-10)$value`)
      }
      case 'sum': case 'prod': {
        if (a.length < 3) { if (sh === 'one') break; return py ? (name === 'sum' ? help('total') : (this.use('sp'), at(`sp.prod(${this.help('values')}(${all()}))`))) : at(`${name}(${all()})`) }
        const { x, env: q } = this.bound(a[1], a[0], env)
        if (py) return sp(`${name === 'sum' ? 'summation' : 'product'}(${this.go(a[0], q).s}, (${x}, ${go(a[2])}, ${go(a[3])}))`)
        if (isSym(a[3], 'inf')) throw new NoCode('Base R cannot add endlessly many terms')
        return at(`${name}(sapply(${wrap(this.go(a[2], env), ATOM)}:${wrap(this.go(a[3], env), ATOM)}, function(${x}) ${this.go(a[0], q).s}))`)
      }
      case 'limit': case 'series': {
        if (!py) throw new NoCode('Base R has no computer algebra')
        const { x, env: q } = this.bound(a[1], a[0], env), f = this.go(a[0], q).s
        if (name === 'series') return sp(`series(${f}, ${x}, ${a[2] ? go(a[2]) : 0}, ${a[3] ? go(a[3]) : 6} + 1).removeO()`)
        const side = a[3] ? go(a[3]) : '', far = isSym(a[2], 'inf') || (a[2].k === 'neg' && isSym(a[2].x, 'inf')); return sp(`limit(${f}, ${x}, ${go(a[2])}${far ? '' : `, "${!side ? '+-' : side.startsWith('-') ? '-' : '+'}"`})`)
      }
      case 'det': return py ? at(`${wrap(this.go(a[0], env), ATOM)}.det()`) : at(`det(${go(a[0])})`)
      case 'inv': return py ? at(`${wrap(this.go(a[0], env), ATOM)}.inv()`) : at(`solve(${go(a[0])})`)
      case 'transpose': return py ? at(`${wrap(this.go(a[0], env), ATOM)}.T`) : at(`t(${go(a[0])})`)
      case 'ctranspose': return py ? at(`${wrap(this.go(a[0], env), ATOM)}.H`) : at(`Conj(t(${go(a[0])}))`)
      case 'trace': return py ? at(`${wrap(this.go(a[0], env), ATOM)}.trace()`) : at(`sum(diag(${go(a[0])}))`)
      case 'rank': return py ? at(`${wrap(this.go(a[0], env), ATOM)}.rank()`) : at(`qr(${go(a[0])})$rank`)
      case 'nullity': return py ? at(`len(${wrap(this.go(a[0], env), ATOM)}.nullspace())`) : at(`(ncol(${go(a[0])}) - qr(${go(a[0])})$rank)`)
      case 'rref': return py ? at(`${wrap(this.go(a[0], env), ATOM)}.rref()[0]`) : help('rref')
      case 'ref': if (py) return at(`${wrap(this.go(a[0], env), ATOM)}.echelon_form()`); break
      case 'identity': return py ? sp(`eye(${go(a[0])})`) : at(`diag(${go(a[0])})`)
      case 'hadamard': return py ? at(`${wrap(this.go(a[0], env), ATOM)}.multiply_elementwise(${go(a[1])})`) : at(`${wrap(this.go(a[0], env), TIMES)} * ${wrap(this.go(a[1], env), 3)}`, TIMES)
      case 'kron': return py ? sp(`kronecker_product(${all()})`) : at(`kronecker(${all()})`)
      case 'eigenvalues': return py ? at(`${wrap(this.go(a[0], env), ATOM)}.eigenvals(multiple=True)`) : at(`eigen(${go(a[0])})$values`)
      case 'charpoly': if (py) { const x = a[1] && a[1].k === 'sym' ? a[1].name : 'lambda'; return at(`${wrap(this.go(a[0], env), ATOM)}.charpoly(${this.letter(x)}).as_expr()`) } break
      case 'pinv': return py ? at(`${wrap(this.go(a[0], env), ATOM)}.pinv()`) : help('pinv')
      case 'expm': return py ? at(`${wrap(this.go(a[0], env), ATOM)}.exp()`) : help('expm')
      case 'logm': case 'sqrtm': if (py) { this.use('linalg', 'np'); return at(`sp.Matrix(linalg.${name}(np.array(${go(a[0])}, dtype=float)))`) } break
      case 'cond': return py ? (this.use('np'), at(`np.linalg.cond(np.array(${go(a[0])}, dtype=float))`)) : at(`kappa(${go(a[0])}, exact = TRUE)`)
      case 'linsolve': return py ? at(`${wrap(this.go(a[0], env), ATOM)}.LUsolve(${go(a[1])})`) : at(`solve(${all()})`)
      case 'dot': return py ? at(`${wrap(this.go(a[0], env), ATOM)}.dot(${go(a[1])})`) : at(`sum((${go(a[0])}) * (${go(a[1])}))`)
      case 'cross': return py ? at(`${wrap(this.go(a[0], env), ATOM)}.cross(${go(a[1])})`) : help('cross')
      case 'norm': return py ? at(`${wrap(this.go(a[0], env), ATOM)}.norm()`) : at(`sqrt(sum(Mod(${go(a[0])})^2))`)
      case 'unit': return py ? at(`${wrap(this.go(a[0], env), ATOM)}.normalized()`) : help('unit')
      case 'angle': return this.back(py ? (this.use('sp'), `sp.acos(${wrap(this.go(a[0], env), ATOM)}.dot(${go(a[1])}) / (${go(a[0])}).norm() / (${go(a[1])}).norm())`) : help('angle').s)
      case 'heaviside': return py ? sp(`Heaviside(${go(a[0])}, sp.Rational(1, 2))`) : at(`((sign(${go(a[0])}) + 1) / 2)`)
      case 'rect': return this.go({ k: 'fn', name: 'piecewise', a: [{ k: 'rel', op: '<=', l: { k: 'fn', name: 'abs', a: [a[0]] }, r: num(1, 2) }, num(1), num(0)] }, env)
      case 'tri': return py ? sp(`Max(0, 1 - sp.Abs(${go(a[0])}))`) : at(`pmax(0, 1 - abs(${go(a[0])}))`)
      case 'sinc': return py ? sp(`sinc(sp.pi * (${go(a[0])}))`) : help('sinc')
      case 'square': case 'sawtooth': return py ? help(name) : help(name)
      case 'mixed': return this.go({ k: 'add', a: [a[0], { k: 'div', n: a[1], d: a[2] }] }, env)
      case 'dms': return this.go({ k: 'add', a: a.map((x, i): Expr => (i ? { k: 'div', n: x, d: num(60 ** i) } : x)) }, env)
      case 'percent': return this.go({ k: 'div', n: a[0], d: num(100) }, env)
      case 'degrees': case 'radians': case 'gradians': return this.back2(this.rad({ k: 'fn', name, a }, env))
      case 'tofraction': return py ? sp(`nsimplify(${go(a[0])}, rational=True)${a[1] ? `.limit_denominator(${go(a[1])})` : ''}`) : this.go(a[0], env)
      case 'piecewise': { const parts: string[] = []; let end = ''; for (let i = 0; i < a.length; i += 2) if (i + 1 < a.length) parts.push(py ? `(${go(a[i + 1])}, ${go(a[i])})` : `ifelse(${go(a[i])}, ${go(a[i + 1])}, `); else end = go(a[i]); if (py) return sp(`Piecewise(${[...parts, `(${end || 'sp.nan'}, True)`].join(', ')})`); return at(`${parts.join('')}${end || 'NaN'}${')'.repeat(parts.length)}`) }
      case 'restrict': return py ? sp(`Piecewise((${go(a[0])}, ${go(a[1])}), (sp.nan, True))`) : at(`ifelse(${go(a[1])}, ${go(a[0])}, NaN)`)
      case 'cis': return this.call('polar', [num(1), a[0]], env)
      case 'and': case 'or': if (a.every(x => x.k === 'rel')) return py ? sp(`${name === 'and' ? 'And' : 'Or'}(${all()})`) : at(`(${a.map(go).join(name === 'and' ? ' & ' : ' | ')})`)
    }
    const t = MORE[name]?.[py ? 0 : 1]
    if (t) {
      const v = a.map(go), need = new Set([...t.matchAll(/\{(\d)\}/g)].map(m => +m[1])); if ([...need].every(i => i < v.length)) {
        if (py) for (const p of ['sp', 'np', 'stats']) if (new RegExp(`\\b${p}\\.`).test(t)) this.use(p)
        if (py && /default_rng/.test(t)) this.once('Random numbers differ from the ones of the app')
        return at(t.replace(/\(\{(\d)\}\)/g, (_, i) => `(${v[+i]})`).replace(/\{(\d|\*)\}/g, (_, i) => (i === '*' ? v.join(', ') : v[+i])), TIMES)
      }
    }
    throw new NoCode(`The function ${name} has no counterpart in ${py ? 'Python' : 'R'} here`)
  }
  /** An angle in radians, in the unit of the app. */
  private back2(q: Piece): Piece { const u = this.scope.settings.angle; return u === 'rad' ? q : at(`${wrap(q, TIMES)} * ${u === 'deg' ? 180 : 200} / ${this.pi()}`, TIMES) }
  private numeric2(f: Expr, x: string, env: Env) { const s = this.go(f, env); return `function(${x}) ${[...freeSyms(f)].some(n => env.get(n) === x) ? s.s : `0 * ${x} + ${wrap(s, TIMES)}`}` }
  /** An equation as a formula that is zero where it holds. */
  zero(e: Expr, env: Env = NONE): string { return e.k === 'rel' && e.op === '=' ? (e.r.k === 'num' && e.r.v.isZero() ? this.expr(e.l, env) : `${this.go(e.l, env).s} - ${wrap(this.go(e.r, env), TIMES)}`) : this.expr(e, env) }
  solve(e: Expr, v: Expr | undefined, env: Env = NONE): Piece {
    const { x, env: q } = this.bound(v, e, env)
    if (this.py) { this.use('sp'); return e.k === 'rel' && e.op !== '=' ? at(`sp.reduce_inequalities(${this.expr(e, q)}, ${x})`) : at(`sp.solve(${this.zero(e, q)}, ${x})`) }
    if (e.k === 'rel' && e.op !== '=') throw new NoCode('Base R has no solver for inequalities')
    this.once('Base R finds real solutions by a search. This one looks from -100 to 100.')
    return at(`${this.help('zeros')}(function(${x}) ${this.zero(e, q)}, -100, 100)`)
  }
  show(name: string, value: string) { if (this.py) { this.help('show'); this.put(`show(${quoted(name)}, ${value})`) } else this.put(`cat(${quoted(`${name}\n`)})`, `print(${value}, digits = 10)`) }
}
const plain = (e: Expr): boolean => (e.k === 'num' ? true : e.k !== 'sym' && e.k !== 'fn' && e.k !== 'mat' && e.k !== 'list' && e.k !== 'dec' && children(e).every(plain))
/** A fraction as a decimal number that ends. */
export function decimal(v: Q): string {
  const neg = v.sign() < 0, a = v.abs(); let k = 0, n = a.n; const d = a.d
  while (n % d !== 0n) { n *= 10n; k++ }
  const s = (n / d).toString().padStart(k + 1, '0')
  return `${neg ? '-' : ''}${k ? `${s.slice(0, -k)}.${s.slice(-k)}` : s}`
}
