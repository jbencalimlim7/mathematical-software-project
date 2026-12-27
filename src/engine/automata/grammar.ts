import { MathError } from '../errors'
import { arrange } from './layout'
import { BOTTOM, EPS, type Machine, type Node, type Rule } from './machine'
import { type Note, reverse } from './convert'

/** A context-free grammar. A variable is one capital letter, or a name in angle brackets. */
export interface Grammar { start: string; rules: { left: string; right: string[] }[] }
export interface Tree { s: string; kids?: Tree[] }
export const isVar = (t: string) => /^(?:[A-Z]|<.+>)$/.test(t)
const same = (a: string[], b: string[]) => a.length === b.length && a.every((s, i) => s === b[i])
export const rightText = (r: string[]) => r.join('') || EPS
export const variables = (g: Grammar) => [...new Set([g.start, ...g.rules.map(r => r.left), ...g.rules.flatMap(r => r.right.filter(isVar))])]
export const terminals = (g: Grammar) => [...new Set(g.rules.flatMap(r => r.right.filter(s => !isVar(s))))].sort()

/** Reads rules such as "S -> aSb | ε", one variable on a line. The first variable is the start. */
export function parseGrammar(src: string): Grammar {
  const rules: Grammar['rules'] = []
  src.split('\n').forEach((line, i) => {
    if (!line.trim()) return
    const at = `Line ${i + 1}: `, m = /^\s*(.*?)\s*(?:->|→|::=)(.*)$/.exec(line)
    if (!m) throw new MathError(`${at}write a rule such as S -> aSb | ε`, 'syntax')
    if (!isVar(m[1])) throw new MathError(`${at}one variable stands before the arrow, a capital letter such as S. Grammars with more on the left are not supported.`, 'syntax')
    for (const part of m[2].split('|')) {
      const right = (part.replace(/[\sελ]/g, '').match(/<[^<>]+>|[\s\S]/g) ?? []) as string[]
      if (right.some(s => s === '<' || s === '>')) throw new MathError(`${at}a name in angle brackets is not closed`, 'syntax')
      if (!rules.some(r => r.left === m[1] && same(r.right, right))) rules.push({ left: m[1], right })
    }
  })
  if (!rules.length) throw new MathError('Write a rule, such as S -> aSb | ε', 'syntax')
  if (rules.length > 400) throw new MathError('A grammar has at most 400 rules here', 'limit')
  return { start: rules[0].left, rules }
}
export function grammarText(g: Grammar): string {
  return variables(g).map(v => ({ v, r: g.rules.filter(q => q.left === v) })).filter(q => q.r.length).map(q => `${q.v} -> ${q.r.map(x => rightText(x.right)).join(' | ')}`).join('\n')
}
export type Shape = 'right' | 'left' | 'free'
/** Right-linear and left-linear grammars describe regular languages. */
export function shapeOf(g: Grammar): Shape {
  const only = (at: (r: string[]) => number) => g.rules.every(r => r.right.every((s, i) => !isVar(s) || i === at(r.right)))
  return only(r => r.length - 1) ? 'right' : only(() => 0) ? 'left' : 'free'
}

// ---------------------------------------------------------------- words
/**
 * Looks for a parse tree of a word. The table says for each variable and each part of the word which rule gives it.
 * An entry is made only from entries that exist already, so trees never go round in circles.
 */
export function parseTree(g: Grammar, word: string): Tree | null {
  const w = [...word], n = w.length
  if (n > 60) throw new MathError('Words of up to 60 symbols can be checked', 'limit')
  type Entry = { rule: number; cuts: number[] }
  const known = new Map<string, Entry>(), id = (v: string, i: number, j: number) => `${v} ${i} ${j}`
  const fits = (s: string, i: number, j: number) => (isVar(s) ? known.has(id(s, i, j)) : j === i + 1 && w[i] === s)
  /** Where the parts of a right side can end so that together they give i to j. */
  function cut(right: string[], i: number, j: number): number[] | null {
    const from: Map<number, number>[] = [new Map([[i, -1]])]
    for (const s of right) { const next = new Map<number, number>(); for (const a of from[from.length - 1].keys()) for (let b = a; b <= j; b++) if (!next.has(b) && fits(s, a, b)) next.set(b, a); from.push(next) }
    if (!from[right.length].has(j)) return null
    const cuts = [j]
    for (let k = right.length; k > 0; k--) cuts.unshift(from[k].get(cuts[0])!)
    return cuts
  }
  for (let len = 0; len <= n; len++) for (let i = 0; i + len <= n; i++) for (let more = true; more;) {
    more = false
    g.rules.forEach((r, k) => { const key = id(r.left, i, i + len); if (known.has(key)) return; const cuts = cut(r.right, i, i + len); if (cuts) { known.set(key, { rule: k, cuts }); more = true } })
  }
  const grow = (s: string, i: number, j: number): Tree => { if (!isVar(s)) return { s }; const e = known.get(id(s, i, j))!, right = g.rules[e.rule].right; return { s, kids: right.length ? right.map((q, k) => grow(q, e.cuts[k], e.cuts[k + 1])) : [{ s: EPS }] } }
  return known.has(id(g.start, 0, n)) ? grow(g.start, 0, n) : null
}
/** The steps from the start variable to the word. The leftmost variable is always replaced first. */
export function derivation(t: Tree): { text: string; rule: string }[] {
  const out = [{ text: t.s, rule: '' }]
  let line: Tree[] = [t]
  for (;;) {
    const i = line.findIndex(q => q.kids)
    if (i < 0) return out
    const kids = line[i].kids!, rule = `${line[i].s} → ${kids.map(k => k.s).join('')}`
    line = [...line.slice(0, i), ...kids.filter(k => k.s !== EPS), ...line.slice(i + 1)]
    out.push({ text: rightText(line.map(q => q.s)), rule })
  }
}
/** The shortest words of a grammar, in order of length. `more` says that longer ones may exist. */
export function grammarWords(g: Grammar, count = 12): { words: string[]; more: boolean } {
  let found: string[] = []
  for (let longest = 0; longest <= 16; longest++) {
    const made = new Map<string, Set<string>>(variables(g).map(v => [v, new Set<string>()]))
    let total = 0
    for (let more = true; more;) {
      more = false
      for (const r of g.rules) {
        let list = new Set([''])
        for (const s of r.right) { const next = new Set<string>(); for (const a of list) for (const b of isVar(s) ? made.get(s)! : [s]) if (a.length + b.length <= longest) next.add(a + b); list = next; if (!list.size) break; if (list.size > 20000) return { words: found.slice(0, count), more: true } }
        const to = made.get(r.left)!
        for (const w of list) if (!to.has(w)) { to.add(w); more = true; total++ }
        if (total > 4000) return { words: found.slice(0, count), more: true }
      }
    }
    found = [...made.get(g.start)!].sort((a, b) => a.length - b.length || (a < b ? -1 : 1))
    if (found.length > count) return { words: found.slice(0, count), more: true }
  }
  return { words: found, more: infinite(g) }
}
/** Whether a grammar gives words without end: a useful variable that gives itself with something around it. */
function infinite(g0: Grammar): boolean {
  const g = clean(units(drop(g0).g).g).g, next = new Map(variables(g).map(v => [v, new Set(g.rules.filter(r => r.left === v).flatMap(r => r.right.filter(isVar)))]))
  return [...next.keys()].some(v => { const seen = new Set<string>(), line = [...next.get(v)!]; for (const q of line) if (!seen.has(q)) { seen.add(q); line.push(...(next.get(q) ?? [])) } return seen.has(v) })
}

// ---------------------------------------------------------------- Chomsky normal form
const unique = (rules: Grammar['rules']) => rules.filter((r, i) => rules.findIndex(q => q.left === r.left && same(q.right, r.right)) === i)
/** Removes ε-rules. Only the start may keep one. */
function drop(g: Grammar): { g: Grammar; empty: string[] } {
  const empty = new Set<string>()
  for (let more = true; more;) { more = false; for (const r of g.rules) if (!empty.has(r.left) && r.right.every(s => empty.has(s))) { empty.add(r.left); more = true } }
  const rules = g.rules.flatMap(r => {
    if (r.right.filter(s => empty.has(s)).length > 12) throw new MathError('A rule has too many variables that can vanish', 'limit')
    let all: string[][] = [[]]
    for (const s of r.right) all = empty.has(s) ? all.flatMap(a => [[...a, s], a]) : all.map(a => [...a, s])
    return all.filter(a => a.length).map(right => ({ left: r.left, right }))
  })
  if (empty.has(g.start)) rules.push({ left: g.start, right: [] })
  return { g: { ...g, rules: unique(rules) }, empty: [...empty] }
}
/** Replaces rules such as A → B by the rules of B. */
function units(g: Grammar): { g: Grammar; gone: string[] } {
  const unit = (r: { right: string[] }) => r.right.length === 1 && isVar(r.right[0]), rules = variables(g).flatMap(v => {
    const reach = [v]
    for (const a of reach) for (const r of g.rules) if (r.left === a && unit(r) && !reach.includes(r.right[0])) reach.push(r.right[0])
    return reach.flatMap(a => g.rules.filter(r => r.left === a && !unit(r) && (r.right.length || v === g.start)).map(r => ({ left: v, right: r.right })))
  })
  return { g: { ...g, rules: unique(rules) }, gone: g.rules.filter(unit).map(r => `${r.left} → ${r.right[0]}`) }
}
/** Removes variables that never give a word, then those that the start never reaches. */
function clean(g: Grammar): { g: Grammar; gone: string[] } {
  const ends = new Set<string>()
  for (let more = true; more;) { more = false; for (const r of g.rules) if (!ends.has(r.left) && r.right.every(s => !isVar(s) || ends.has(s))) { ends.add(r.left); more = true } }
  const rules = g.rules.filter(r => ends.has(r.left) && r.right.every(s => !isVar(s) || ends.has(s))), reach = [g.start]
  for (const a of reach) for (const r of rules) if (r.left === a) for (const s of r.right) if (isVar(s) && !reach.includes(s)) reach.push(s)
  return { g: { ...g, rules: rules.filter(r => reach.includes(r.left)) }, gone: variables(g).filter(v => !ends.has(v) || !reach.includes(v)) }
}
export function chomsky(g0: Grammar): { g: Grammar; notes: Note[] } {
  const used = new Set(variables(g0)), fresh = (like?: string) => { const v = [...(like ? [like] : []), ...'ABCDEFGHIJKLMNOPQRTUVWXYZ'].find(c => !used.has(c)) ?? `<V${used.size}>`; used.add(v); return v }
  const notes: Note[] = [], note = (title: string, g: Grammar, line: string) => notes.push({ title, lines: [line, ...grammarText(g).split('\n')] })
  let g = g0
  if (g.rules.some(r => r.right.includes(g.start))) { const s = fresh(); g = { start: s, rules: [{ left: s, right: [g.start] }, ...g.rules] }; note('1. New start', g, `${g0.start} stands on a right side, so ${s} becomes the start.`) } else note('1. Start', g, 'The start stands on no right side, so it can stay.')
  const d = drop(g); g = d.g; note('2. Remove ε-rules', g, d.empty.length ? `These can give the empty word: ${d.empty.join(', ')}. Every rule is written with and without them.` : 'There are none.')
  const u = units(g); g = u.g; note('3. Remove unit rules', g, u.gone.length ? `Replaced by what they lead to: ${u.gone.join(', ')}.` : 'There are none.')
  const c = clean(g); g = c.g
  if (c.gone.length) note('4. Remove useless variables', g, `Never part of a word: ${c.gone.join(', ')}.`)
  const letter = new Map<string, string>(), rules: Grammar['rules'] = [], pairs = new Map<string, string>(), extra: Grammar['rules'] = []
  const forLetter = (s: string) => { if (!letter.has(s)) { const own = g.rules.find(r => r.right.length === 1 && r.right[0] === s && g.rules.filter(q => q.left === r.left).length === 1 && r.left !== g.start)?.left, v = own ?? fresh(/[a-z]/.test(s) ? s.toUpperCase() : undefined); letter.set(s, v); if (!own) extra.push({ left: v, right: [s] }) } return letter.get(s)! }
  const forRest = (rest: string[]): string => { const key = rest.join(' '); if (!pairs.has(key)) { const v = fresh(); pairs.set(key, v); extra.push({ left: v, right: [rest[0], rest.length > 2 ? forRest(rest.slice(1)) : rest[1]] }) } return pairs.get(key)! }
  for (const r of g.rules) { const right = r.right.length > 1 ? r.right.map(s => (isVar(s) ? s : forLetter(s))) : r.right; rules.push({ left: r.left, right: right.length > 2 ? [right[0], forRest(right.slice(1))] : right }) }
  g = { ...g, rules: unique([...rules, ...extra]) }
  note(`${c.gone.length ? 5 : 4}. Two variables or one symbol`, g, extra.length ? 'New variables stand for single symbols and for the rest of a long rule.' : 'Every rule has this form already.')
  return { g, notes }
}

// ---------------------------------------------------------------- to automata
const node = (id: number, name: string, x: number, more: Partial<Node> = {}): Node => ({ id, name, x, y: 0, ...more })
/** The usual pushdown automaton of a grammar: one state that replaces variables and matches symbols. */
export function toPDA(g: Grammar): Machine {
  const long = variables(g).filter(v => v.length > 1), taken = new Set([...variables(g).filter(v => v.length === 1), ...terminals(g), BOTTOM]), as = new Map(long.map(v => { const c = [...'ABCDEFGHIJKLMNOPQRSTUVWXYΑΒΓΔΘΛΞΠΣΦΨΩ'].find(q => !taken.has(q)); if (!c) throw new MathError('This grammar has too many variables for the stack', 'limit'); taken.add(c); return [v, c] }))
  // Z marks the bottom of the stack, so a variable Z gets another letter
  if (variables(g).includes(BOTTOM) || terminals(g).includes(BOTTOM)) { const c = [...'ABCDEFGHIJKLMNOPQRSTUVWXYΑΒΓΔΘΛΞΠΣΦΨΩ'].find(q => !taken.has(q))!; as.set(BOTTOM, c) }
  const s = (t: string) => as.get(t) ?? t
  const rules: Rule[] = [{ from: 0, to: 1, read: '', pop: BOTTOM, push: s(g.start) + BOTTOM }, ...g.rules.map(r => ({ from: 1, to: 1, read: '', pop: s(r.left), push: r.right.map(s).join('') })), ...terminals(g).map(a => ({ from: 1, to: 1, read: a, pop: a, push: '' })), { from: 1, to: 2, read: '', pop: BOTTOM, push: BOTTOM }]
  return { name: 'PDA of a grammar', kind: 'pda', states: [node(0, 'q0', 0, { start: true }), node(1, 'q1', 220), node(2, 'q2', 440, { accept: true })], rules }
}
/** The finite automaton of a right-linear or left-linear grammar. */
export function toFA(g: Grammar): Machine {
  const shape = shapeOf(g)
  if (shape === 'free') throw new MathError('Only a right-linear or left-linear grammar gives a finite automaton directly. This one gives a pushdown automaton.')
  // A left-linear grammar read backwards is right-linear
  if (shape === 'left') return { ...reverse(toFA({ ...g, rules: g.rules.map(r => ({ left: r.left, right: [...r.right].reverse() })) })).machine, name: 'NFA of a grammar' }
  const vars = variables(g), states: Node[] = vars.map((v, i) => node(i, v.replace(/[<>]/g, '').slice(0, 12), 0, i ? {} : { start: true })), rules: Rule[] = []
  const fresh = () => { let k = 0; while (states.some(s => s.name === `q${k}`)) k++; states.push(node(states.length, `q${k}`, 0)); return states.length - 1 }, end = fresh()
  states[end].accept = true
  for (const r of g.rules) {
    const last = r.right[r.right.length - 1], to = last && isVar(last) ? vars.indexOf(last) : end, read = last && isVar(last) ? r.right.slice(0, -1) : r.right
    let at = vars.indexOf(r.left)
    if (!read.length) { rules.push({ from: at, to, read: '' }); continue }
    read.forEach((a, i) => { const b = i === read.length - 1 ? to : fresh(); rules.push({ from: at, to: b, read: a }); at = b })
  }
  return arrange({ name: 'NFA of a grammar', kind: 'fa', states, rules })
}
