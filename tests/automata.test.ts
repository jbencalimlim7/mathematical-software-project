import { describe, expect, it } from 'vitest'
import { interpret } from '../src/nl/interpret'
import { scope } from './helpers'
import { complement, complete, difference, draw, join, minimise, reverse, size, subsets, toDFA, toGrammar, toMinimal, toRegex, words } from '../src/engine/automata/convert'
import { chomsky, derivation, type Grammar, grammarText, grammarWords, isVar, parseGrammar, parseTree, shapeOf, toFA, toPDA, type Tree } from '../src/engine/automata/grammar'
import { fromJff, toJff } from '../src/engine/automata/jff'
import { arrange, arrows } from '../src/engine/automata/layout'
import { build, choices, type Machine, symbols, typeRule } from '../src/engine/automata/machine'
import { parseRegex, type Re, reText, thompson } from '../src/engine/automata/regex'
import { run } from '../src/engine/automata/run'
import { GRAMMARS, REGEXES, SAMPLES } from '../src/engine/automata/samples'

/** Every word over an alphabet, up to a length. */
const all = (alpha: string, n: number): string[] => { let line = ['']; const out = ['']; for (let k = 0; k < n; k++) { line = line.flatMap(w => [...alpha].map(a => w + a)); out.push(...line) } return out }
const accepts = (m: Machine, w: string) => run(m, w).verdict === 'accept'
const sample = (name: string) => SAMPLES.find(s => s.name === name)!.make()
const nfa = (re: string) => thompson(parseRegex(re).re)
/** A matcher of its own, so that the automata are compared with something independent. */
const js = (re: string) => new RegExp(`^(?:${re})$`)
/** Random automata with ε-moves, from a fixed seed. */
function random(seed: number): Machine {
  let x = seed * 7919 + 13
  const r = (n: number) => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor((x / 2147483648) * n) }
  const n = 2 + r(4), states = Array.from({ length: n }, (_, id) => ({ id, name: `q${id}`, x: 0, y: 0, ...(id ? {} : { start: true }), ...(r(3) === 0 ? { accept: true } : {}) }))
  return { name: `R${seed}`, kind: 'fa', states, rules: Array.from({ length: 2 + r(7) }, () => ({ from: r(n), to: r(n), read: ['a', 'b', 'a', 'b', ''][r(5)] })) }
}
const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1), AB = all('ab', 6)

describe('running machines', () => {
  it.each<[string, string, (w: string) => boolean]>([
    ['Ends in 01', '01', w => w.endsWith('01')], ['Even number of zeros', '01', w => w.split('0').length % 2 === 1], ['Divisible by 3', '01', w => parseInt(w || '0', 2) % 3 === 0],
    ['aⁿbⁿ', 'ab', w => /^a*b*$/.test(w) && w.split('a').length === w.split('b').length], ['Palindromes', 'ab', w => w === [...w].reverse().join('')],
    ['Matching brackets', '()', w => { let t = w; while (t.includes('()')) t = t.replace('()', ''); return !t }],
    ['aⁿbⁿcⁿ', 'abc', w => { const n = w.length / 3; return n > 0 && w === 'a'.repeat(n) + 'b'.repeat(n) + 'c'.repeat(n) }],
  ])('%s accepts the right words', (name, alpha, is) => { const m = sample(name); for (const w of all(alpha, alpha.length === 3 ? 6 : 8)) expect(accepts(m, w), w || 'ε').toBe(is(w)) })
  it('adds 1 in binary', () => { const m = sample('Add 1 in binary'); for (let n = 0; n < 40; n++) expect(run(m, n.toString(2)).output).toBe((n + 1).toString(2)) })
  it('runs the busy beaver with three states: 14 steps and six ones', () => { const t = run(sample('Busy beaver'), 'ε'); expect(t.steps).toHaveLength(15); expect(t.output).toBe('111111') })
  it('shows all states of an automaton with choices, and the way to acceptance', () => {
    const t = run(sample('Ends in 01'), '101')
    expect(t.steps.map(s => s.map(c => c.state))).toEqual([[0], [0], [0, 1], [0, 2]])
    expect(t.steps.map(s => s.find(c => c.path)!.state)).toEqual([0, 0, 1, 2])
  })
  it('follows ε-moves, also in circles', () => { const m = build('fa', 'm', ['q2'], ['q0, ε -> q1', 'q1, ε -> q0', 'q1, a -> q2']); expect(accepts(m, 'a')).toBe(true); expect(accepts(m, 'ε')).toBe(false) })
  it('accepts with an empty stack', () => { const m = build('pda', 'm', [], ['q0, a, ε -> q0, A', 'q0, b, A -> q0, ε', 'q0, ε, Z -> q0, ε'], { by: 'empty' }); expect(accepts(m, 'abab')).toBe(true); expect(accepts(m, 'abb')).toBe(false); expect(run(m, 'abb').verdict).toBe('reject') })
  it('decides a grammar with left recursion, because hopeless branches are dropped', () => {
    const m = toPDA(parseGrammar('E -> E+T | T\nT -> T*F | F\nF -> (E) | x'))
    for (const [w, v] of [['x+x*x', 'accept'], ['(x+x)*x', 'accept'], ['x+*x', 'reject'], ['x+x+', 'reject'], ['ε', 'reject']]) expect(run(m, w).verdict, w).toBe(v)
  })
  it('says when a run is not decided, and when it goes round for ever', () => {
    expect(run(build('pda', 'm', ['q1'], ['q0, ε, ε -> q0, A', 'q0, ε, A -> q0, ε', 'q0, b, Z -> q1, Z']), 'a').verdict).toBe('open')
    expect(run(build('tm', 'm', [], ['q0, _ -> q0, 1, R']), '')).toMatchObject({ verdict: 'open' })
    expect(run(build('tm', 'm', [], ['q0, _ -> q1, _, R', 'q1, _ -> q0, _, L']), '')).toMatchObject({ verdict: 'reject', why: expect.stringContaining('for ever') })
  })
  it('names choices', () => { expect(choices(sample('Even number of zeros'))).toEqual([]); expect(choices(sample('Ends in 01'))).toEqual(['q0 has more than one move for 0']); expect(choices(sample('aⁿbⁿ')).length).toBeGreaterThan(0); expect(choices(sample('Matching brackets')).length).toBeGreaterThan(0); expect(choices(sample('aⁿbⁿcⁿ'))).toEqual([]) })
  it('explains input that it cannot use', () => { expect(() => run({ name: '', kind: 'fa', states: [], rules: [] }, 'a')).toThrow(/Draw a state/); expect(() => symbols('ab')).toThrow(/one symbol at a time/); expect(symbols('a, b a')).toEqual(['a', 'b']); expect(symbols(' ')).toEqual(['']); expect(() => typeRule(sample('Ends in 01'), 'q0 a q1')).toThrow(/q0, a -> q1/) })
})

describe('conversions keep the language', () => {
  it.each(SEEDS)('random automaton %i', k => {
    const m = random(k), yes = AB.filter(w => accepts(m, w)), got = (q: Machine) => AB.filter(w => accepts(q, w)), t = subsets(m, ['a', 'b'])
    for (const q of [toDFA(m).machine, toMinimal(m).machine, complete(toDFA(m).machine).machine]) { expect(choices(q)).toEqual([]); expect(got(q)).toEqual(yes); expect(difference(m, q)).toBeNull() }
    const re = toRegex(m).re, text = reText(re)
    if (re.k !== 'none') { const r = js(text.replace(/ε/g, '(?:)')); expect(AB.filter(w => r.test(w)), text).toEqual(yes); expect(reText(parseRegex(text).re), text).toBe(text) } else expect(yes).toEqual([])
    expect(got(toFA(parseGrammar(toGrammar(m))))).toEqual(yes)
    expect(got(reverse(m).machine).sort()).toEqual(yes.map(w => [...w].reverse().join('')).sort())
    expect(words(t, 500).filter(w => w.length <= 6).sort()).toEqual([...yes].sort().filter(w => words(t, 500).length < 500 || words(t, 500).includes(w)))
    expect(size(t) === Infinity || size(t) === yes.length).toBe(true)
  })
  it.each(SEEDS.slice(0, 25))('random pair %i', k => {
    const a = random(k), b = random(k + 100), A = new Set(AB.filter(w => accepts(a, w))), B = new Set(AB.filter(w => accepts(b, w)))
    const is = (m: Machine, f: (w: string) => boolean) => expect(AB.filter(w => accepts(m, w))).toEqual(AB.filter(f))
    is(join(a, b, 'union').machine, w => A.has(w) || B.has(w)); is(join(a, b, 'both').machine, w => A.has(w) && B.has(w)); is(join(a, b, 'without').machine, w => A.has(w) && !B.has(w))
    const d = difference(a, b)
    if (d !== null) { expect(accepts(a, d)).not.toBe(accepts(b, d)); for (const w of AB) if (w.length < d.length) expect(A.has(w)).toBe(B.has(w)) } else expect([...A]).toEqual([...B])
  })
  it('complement', () => { const m = sample('Ends in 01'), c = complement(m).machine; for (const w of all('01', 7)) expect(accepts(c, w)).toBe(!w.endsWith('01')) })
  it('finds the known smallest sizes', () => {
    // The textbook automaton of (a|b)*abb has 4 states, and the third symbol from the end needs 8
    expect(minimise(subsets(nfa('(a|b)*abb'))).next).toHaveLength(4); expect(minimise(subsets(nfa('(a|b)*a(a|b)(a|b)'))).next).toHaveLength(8)
    expect(toMinimal(sample('Divisible by 3')).machine.states).toHaveLength(3)
  })
  it('leaves the trap out of the drawing', () => { const t = subsets(nfa('ab')); expect(draw(t, '').machine.states).toHaveLength(3); expect(draw(t, '', true).machine.states).toHaveLength(4) })
  it('counts words', () => { expect(size(subsets(nfa('(a|b)(a|b|ε)')))).toBe(6); expect(words(subsets(nfa('a*b')), 3)).toEqual(['b', 'ab', 'aab']); expect(words(subsets(nfa('(aaaaaaa)*')), 3).map(w => w.length)).toEqual([0, 7, 14]); expect(words(subsets(nfa('∅')), 3)).toEqual([]) })
  it('stops when there are too many states', () => expect(() => subsets(nfa(`(a|b)*a${'(a|b)'.repeat(12)}`))).toThrow(/more than 1000/))
})

describe('regular expressions', () => {
  it.each([...REGEXES, 'a?b+', '(a|b)?a+', '((a))*|b', 'a|bc*'])('%s', re => { const m = nfa(re), r = js(re), alpha = [...new Set(re.replace(/[()|*?+]/g, ''))].join(''); for (const w of all(alpha, alpha.length > 2 ? 5 : 7)) expect(accepts(m, w), w).toBe(r.test(w)) })
  it('reads + as or between two parts, and as repetition behind one', () => { expect(parseRegex('a+b')).toEqual({ re: parseRegex('a|b').re, plusIsOr: true }); expect(parseRegex('(a+b)+').re).toEqual(parseRegex('(a|b)(a|b)*').re); expect(parseRegex('a+').plusIsOr).toBe(false) })
  it('takes symbols after a backslash', () => { const m = nfa('\\(a\\)'); expect(accepts(m, '(a)')).toBe(true); expect(reText(parseRegex('\\*\\*').re as Re)).toBe('\\*\\*') })
  it.each(['', '(a', 'a)', '*a', 'a|', '|a', 'a\\'])('refuses “%s”', t => expect(() => parseRegex(t)).toThrow())
})

describe('grammars', () => {
  const leaves = (t: Tree): string => (t.kids ? t.kids.map(leaves).join('') : t.s === 'ε' ? '' : t.s)
  const G: [string, string, (w: string) => boolean][] = [
    ['S -> aSb | ε', 'ab', w => /^a*b*$/.test(w) && w.split('a').length === w.split('b').length], ['S -> aSa | bSb | a | b | ε', 'ab', w => w === [...w].reverse().join('')],
    // As many a as b, with unit rules, ε and a variable that is never useful
    ['S -> SS | A | B | ε\nA -> aSb\nB -> bSa\nC -> cC', 'ab', w => w.split('a').length === w.split('b').length],
    ['S -> ABA\nA -> a | ε\nB -> b | A', 'ab', w => /^(?:a?(?:b|a?)a?)$/.test(w)],
  ]
  it.each(G)('%s', (src, alpha, is) => {
    const g = parseGrammar(src), n = chomsky(g).g, p = toPDA(g)
    for (const r of n.rules) expect((r.right.length === 2 && r.right.every(s => isVar(s) && s !== n.start)) || (r.right.length === 1 && !isVar(r.right[0])) || (!r.right.length && r.left === n.start), grammarText(n)).toBe(true)
    for (const w of all(alpha, 6)) {
      const t = parseTree(g, w)
      expect(!!t, w).toBe(is(w)); expect(!!parseTree(n, w), `normal form ${w}`).toBe(is(w))
      if (t) { expect(leaves(t)).toBe(w); expect(derivation(t).pop()!.text).toBe(w || 'ε'); if (w.length < 5) expect(accepts(p, w), `pushdown ${w}`).toBe(true) } else if (w.length < 4) expect(accepts(p, w)).toBe(false)
    }
    const list = grammarWords(g, 500), short = all(alpha, 6).filter(is)
    expect(short.filter(w => list.words.includes(w) || w.length > (list.words[list.words.length - 1] ?? '').length || list.words.length === 500).length).toBe(short.length)
    for (const w of list.words) expect(is(w)).toBe(true)
  })
  it('follows the usual order of operations in a parse tree', () => { const g = parseGrammar(GRAMMARS.find(q => q.name === 'Sums and products')!.text), t = parseTree(g, 'x+x*x')!; expect(t.kids!.map(leaves)).toEqual(['x', '+', 'x*x']); expect(derivation(t)[1]).toEqual({ text: 'E+T', rule: 'E → E+T' }) })
  it('the examples give their words', () => { for (const q of GRAMMARS) expect(parseTree(parseGrammar(q.text), q.word), q.name).toBeTruthy() })
  it('tells kinds apart, and builds finite automata', () => {
    expect(['S -> aS | b', 'S -> Sa | b', 'S -> aSb | ε', 'S -> aS | Sb'].map(t => shapeOf(parseGrammar(t)))).toEqual(['right', 'left', 'free', 'free'])
    for (const [t, r] of [['S -> abS | c | A\nA -> aA | ε', /^(?:ab)*(?:c|a*)$/], ['S -> Sab | A\nA -> Aa | c', /^ca*(?:ab)*$/]] as const) { const m = toFA(parseGrammar(t)); for (const w of all('abc', 5)) expect(accepts(m, w), w).toBe(r.test(w)) }
    expect(() => toFA(parseGrammar('S -> aSb'))).toThrow(/pushdown/)
  })
  it('knows when a language ends', () => { expect(grammarWords(parseGrammar('S -> AB\nA -> a | b\nB -> c | S\nS -> c'), 3).more).toBe(true); expect(grammarWords(parseGrammar('S -> aA\nA -> b | c'))).toEqual({ words: ['ab', 'ac'], more: false }); expect(grammarWords(parseGrammar('S -> S | A\nA -> S | a'))).toEqual({ words: ['a'], more: false }); expect(grammarWords(parseGrammar('S -> aS'))).toEqual({ words: [], more: false }) })
  it('takes names in brackets, and a variable Z beside the bottom of the stack', () => { const g: Grammar = parseGrammar('Z -> a<more>\n<more> -> b | bZ'); expect(accepts(toPDA(g), 'abab')).toBe(true); expect(accepts(toPDA(g), 'aba')).toBe(false); expect(parseTree(g, 'ab')).toBeTruthy() })
  it.each(['', 'S', 'aS -> b', 'S -> <A'])('refuses “%s”', t => expect(() => parseGrammar(t)).toThrow())
})

describe('drawing and files', () => {
  it('one arrow for rules between the same states, and bends round a state in the way', () => {
    const m = { ...build('fa', 'm', ['c'], ['a, 0 -> b', 'a, 1 -> b', 'b, 0 -> c', 'a, 2 -> c', 'c, 0 -> c']) }, a = arrows(m)
    expect(a.map(q => q.rules)).toEqual([[0, 1], [2], [3], [4]]); expect(Math.abs(a[2].label[1])).toBeGreaterThan(40)
  })
  it('puts no two states on one place', () => { for (const m of [...SEEDS.map(k => arrange(random(k))), ...SAMPLES.map(s => s.make()), nfa(REGEXES[1])].map((m, i) => (i < 69 ? m : arrange(m)))) for (const s of m.states) for (const q of m.states) if (q.id < s.id) expect(Math.hypot(q.x - s.x, q.y - s.y)).toBeGreaterThan(60) })
  it.each(SAMPLES.map(s => [s.name, s] as const))('%s survives a JFLAP file', (_, s) => { const m = s.make(), back = fromJff(toJff(m), m.name), tidy = (q: Machine) => ({ rules: q.rules.map(r => ({ ...r })), states: q.states.map(({ x: _x, y: _y, ...o }) => o) }); expect(tidy(back)).toEqual(tidy(m)) })
  it('opens files that JFLAP wrote', () => {
    const m = fromJff(`<?xml version="1.0"?><!--Created with JFLAP 7.1.--><structure>&#13;
	<type>fa</type>&#13;
	<automaton>&#13;
		<!--The list of states.-->&#13;
		<state id="3" name="q0">&#13;
			<x>84.0</x>&#13;
			<y>93.0</y>&#13;
			<initial/>&#13;
		</state>&#13;
		<state id="7" name="q1"><x>222.0</x><y>93.0</y><final/></state>
		<transition><from>3</from><to>7</to><read>abb</read></transition>
		<transition><from>7</from><to>7</to><read/></transition>
		<transition><from>7</from><to>3</to><read>&lt;</read></transition>
	</automaton></structure>`, 'x')
    expect(m.states).toHaveLength(4); expect(accepts(m, 'abb')).toBe(true); expect(accepts(m, 'abb<abb')).toBe(true); expect(accepts(m, 'ab')).toBe(false)
  })
  it('refuses other files', () => { expect(() => fromJff('hello', '')).toThrow(/not a JFLAP/); expect(() => fromJff('<structure><type>mealy</type></structure>', '')).toThrow(/mealy/) })
})

describe('words for automata', () => {
  const ask = (t: string) => interpret(t, { scope: scope(), matrices: [] } as never)
  it.each<[string, Record<string, string>]>([
    ['open automata', { 'auto.tab': 'machine' }], ['open turing machines', { 'auto.tab': 'machine' }], ['regular expressions', { 'auto.tab': 'regex' }], ['open grammars', { 'auto.tab': 'grammar' }],
    ['dfa for (a|b)*abb', { 'auto.regex': '(a|b)*abb', 'auto.show': 'dfa' }], ['make an NFA for the regular expression A(bA)*', { 'auto.regex': 'A(bA)*', 'auto.show': 'nfa' }], ['minimal dfa of a?b', { 'auto.regex': 'a?b', 'auto.show': 'min' }], ['minimized dfa for a?b', { 'auto.regex': 'a?b', 'auto.show': 'min' }],
    ['does (0|1)*01 accept 1101?', { 'auto.regex': '(0|1)*01', 'auto.rword': '1101' }], ['grammar S -> aB; B -> b', { 'auto.grammar': 'S -> aB\nB -> b' }],
  ])('%s', (t, set) => expect(ask(t)).toMatchObject({ op: 'open', workspace: 'automata', set }))
  it('leaves other requests alone', () => { for (const t of ['solve x^2 = 4', 'open matrix', 'plot sin x']) expect(ask(t)).not.toMatchObject({ workspace: 'automata' }) })
})
