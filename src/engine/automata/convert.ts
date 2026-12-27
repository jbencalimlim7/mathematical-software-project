import { MathError } from '../errors'
import { arrange } from './layout'
import { alphabet, distinct, EPS, freeId, freeName, type Machine, nameOf, need, type Node, type Rule, startOf } from './machine'
import { cat, NONE, or, type Re, reText, star, sym } from './regex'

/** A complete deterministic automaton as a table. State 0 is the start. */
export interface Table { alpha: string[]; next: number[][]; accept: boolean[] }
/** What a conversion did, as a heading and a table or lines of text. */
export interface Note { title: string; head?: string[]; rows?: string[][]; lines?: string[] }
export interface Made { machine: Machine; notes: Note[] }

const MOST = 1000
/** The subset construction. `sets` holds the old states behind each new one; the empty set is the trap. */
export function subsets(m: Machine, alpha = alphabet(m)): Table & { sets: number[][] } {
  need(m, 'fa')
  const spread = (ids: number[]) => { const all = [...new Set(ids)]; for (const a of all) for (const r of m.rules) if (r.from === a && !r.read && !all.includes(r.to)) all.push(r.to); return all.sort((a, b) => a - b) }
  const accept = new Set(m.states.filter(s => s.accept).map(s => s.id)), sets = [spread([startOf(m).id])], next: number[][] = [], known = new Map([[sets[0].join(), 0]])
  for (let i = 0; i < sets.length; i++) next.push(alpha.map(a => {
    const to = spread(m.rules.filter(r => r.read === a && sets[i].includes(r.from)).map(r => r.to)), key = to.join()
    if (!known.has(key)) { if (sets.length >= MOST) throw new MathError(`The deterministic automaton has more than ${MOST} states`, 'limit'); known.set(key, sets.length); sets.push(to) }
    return known.get(key)!
  }))
  return { alpha, next, accept: sets.map(s => s.some(q => accept.has(q))), sets }
}
/** States from which acceptance is possible. */
function alive(t: Table): boolean[] {
  const live = [...t.accept]
  for (let more = true; more;) { more = false; t.next.forEach((row, i) => { if (!live[i] && row.some(j => live[j])) live[i] = more = true }) }
  return live
}
/** Splits the states into groups that no word tells apart. `rounds` holds the groups after each round. */
export function minimise(t: Table): Table & { group: number[]; rounds: number[][][] } {
  let group = t.accept.map(Number), rounds: number[][][] = []
  const members = (g: number[]) => { const out: number[][] = []; g.forEach((k, i) => (out[k] ??= []).push(i)); return out }
  const number = (keys: string[]) => { const seen = new Map<string, number>(); return keys.map(k => { if (!seen.has(k)) seen.set(k, seen.size); return seen.get(k)! }) }
  group = number(group.map(String)); rounds.push(members(group))
  for (;;) {
    const finer = number(group.map((g, i) => `${g}:${t.next[i].map(j => group[j]).join()}`))
    if (Math.max(...finer) === Math.max(...group)) break
    group = finer; rounds.push(members(group))
  }
  const first = rounds[rounds.length - 1].map(g => g[0])
  return { alpha: t.alpha, next: first.map(i => t.next[i].map(j => group[j])), accept: first.map(i => t.accept[i]), group, rounds }
}
/** Draws a table. The trap state is left out, unless the machine should be complete. */
export function draw(t: Table, name: string, whole = false): { machine: Machine; names: string[]; hidden: boolean } {
  const live = alive(t), keep = t.next.map((_, i) => whole || live[i] || i === 0), names: string[] = []
  let n = 0
  keep.forEach((k, i) => { names[i] = !live[i] && i ? 'trap' : `q${n}`; if (k) n++ })
  // Several dead states can exist before minimising
  names.forEach((v, i) => { const twin = names.indexOf(v); if (v === 'trap' && twin < i) names[i] = `trap${i}` })
  const states: Node[] = t.next.flatMap((_, i) => (keep[i] ? [{ id: i, name: names[i], x: 0, y: 0, ...(i ? {} : { start: true }), ...(t.accept[i] ? { accept: true } : {}) }] : []))
  const rules: Rule[] = t.next.flatMap((row, i) => (keep[i] ? row.flatMap((j, k) => (keep[j] ? [{ from: i, to: j, read: t.alpha[k] }] : [])) : []))
  return { machine: arrange({ name, kind: 'fa', states, rules }), names, hidden: keep.includes(false) }
}
const TRAP = 'A missing arrow means that the word is rejected. The trap state that would catch it is not drawn.'
const set = (m: Machine, ids: number[]) => (ids.length ? `{${ids.map(i => nameOf(m, i)).join(', ')}}` : '∅')

export function toDFA(m: Machine): Made {
  const t = subsets(m), d = draw(t, `${m.name}, DFA`)
  return { machine: d.machine, notes: [{ title: 'Each new state stands for a set of old states', head: ['New', 'Old states', ...t.alpha], rows: t.sets.map((s, i) => [`${i ? '' : '→ '}${t.accept[i] ? '* ' : ''}${d.names[i]}`, set(m, s), ...t.next[i].map(j => set(m, t.sets[j]))]) }, { title: 'How to read it', lines: ['The start is the old start with everything that ε-moves reach from it. A new state accepts, marked *, when one of its old states does.', ...(d.hidden ? [TRAP] : [])] }] }
}
export function toMinimal(m: Machine): Made {
  const t = subsets(m), s = minimise(t), d = draw(s, `${m.name}, minimized DFA`), old = draw(t, '', true).names, plain = m.rules.every(r => r.read) && t.sets.every(q => q.length < 2), label = (i: number) => (plain && t.sets[i].length ? nameOf(m, t.sets[i][0]) : old[i])
  return { machine: d.machine, notes: [...(plain ? [] : [{ title: 'First made deterministic', head: ['State', 'Old states'], rows: t.sets.map((q, i) => [label(i), set(m, q)]) }]),
    { title: 'Groups of states', head: ['Round', 'Groups'], rows: s.rounds.map((g, i) => [i ? String(i) : 'Start', g.map(q => `{${q.map(label).join(', ')}}`).join('  ')]) },
    { title: 'How to read it', lines: ['The first groups are the accepting states and the others. A group is split when a symbol leads its states to different groups. States that are never told apart become one state.', ...(d.hidden ? [TRAP] : [])] }] }
}
/** Adds a trap state, so that every state has an arrow for every symbol. */
export function complete(m: Machine): Made {
  need(m, 'fa')
  const alpha = alphabet(m), missing = m.states.flatMap(s => alpha.filter(a => !m.rules.some(r => r.from === s.id && r.read === a)).map(a => ({ from: s.id, read: a })))
  if (!missing.length) return { machine: { ...m, name: `${m.name}, complete` }, notes: [{ title: 'Nothing to add', lines: ['Every state has an arrow for every symbol already.'] }] }
  const id = freeId(m), used = m.states.some(s => s.name === 'trap'), trap: Node = { id, name: used ? freeName(m) : 'trap', x: Math.min(...m.states.map(s => s.x)) + 140, y: Math.max(...m.states.map(s => s.y)) + 130 }
  return { machine: { ...m, name: `${m.name}, complete`, states: [...m.states, trap], rules: [...m.rules, ...[...missing, ...alpha.map(read => ({ from: id, read }))].map(r => ({ ...r, to: id }))] }, notes: [{ title: 'Arrows added', lines: missing.map(r => `${nameOf(m, r.from)} goes to ${trap.name} with ${r.read}`) }] }
}
export function complement(m: Machine): Made {
  const t = subsets(m), s = minimise({ ...t, accept: t.accept.map(a => !a) })
  return { machine: draw(s, `Not ${m.name}`, true).machine, notes: [{ title: 'How it was made', lines: ['The automaton was made deterministic and complete. Then accepting states and the others changed places, and equal states were joined.', `It accepts every word over {${t.alpha.join(', ')}} that the old one rejects.`] }] }
}
export function reverse(m: Machine): Made {
  need(m, 'fa')
  const start = startOf(m), ends = m.states.filter(s => s.accept), id = freeId(m), one = ends.length === 1
  const states = [...m.states.map(({ start: _, accept: __, ...s }) => ({ ...s, ...(s.id === start.id ? { accept: true } : {}), ...(one && s.id === ends[0].id ? { start: true } : {}) })), ...(one ? [] : [{ id, name: freeName(m), x: 0, y: 0, start: true }])]
  const rules = [...m.rules.map(r => ({ ...r, from: r.to, to: r.from })), ...(one ? [] : ends.map(e => ({ from: id, to: e.id, read: '' })))]
  return { machine: arrange({ name: `${m.name}, reversed`, kind: 'fa', states, rules }), notes: [{ title: 'How it was made', lines: ['Every arrow is turned round, and the start and accepting states change places. The new automaton reads the words backwards.', ...(one ? [] : ['A new start state leads to each old accepting state with ε.'])] }] }
}

export type Join = 'union' | 'both' | 'without'
export const JOINS: { id: Join; name: string; sign: string; about: string }[] = [
  { id: 'union', name: 'Union', sign: 'or', about: 'Words that at least one of them accepts' }, { id: 'both', name: 'Intersection', sign: 'and', about: 'Words that both accept' }, { id: 'without', name: 'Difference', sign: 'but not', about: 'Words that this one accepts and the other one rejects' },
]
function product(a: Machine, b: Machine, f: (x: boolean, y: boolean) => boolean): Table {
  const alpha = [...new Set([...alphabet(a), ...alphabet(b)])].sort(), s = subsets(a, alpha), t = subsets(b, alpha), pairs: [number, number][] = [[0, 0]], known = new Map([['0 0', 0]]), next: number[][] = []
  for (let i = 0; i < pairs.length; i++) next.push(alpha.map((_, k) => {
    const x = s.next[pairs[i][0]][k], y = t.next[pairs[i][1]][k], key = `${x} ${y}`
    if (!known.has(key)) { if (pairs.length > 20000) throw new MathError('Together these automata need too many states', 'limit'); known.set(key, pairs.length); pairs.push([x, y]) }
    return known.get(key)!
  }))
  return { alpha, next, accept: pairs.map(([x, y]) => f(s.accept[x], t.accept[y])) }
}
export function join(a: Machine, b: Machine, how: Join): Made {
  const t = product(a, b, how === 'union' ? (x, y) => x || y : how === 'both' ? (x, y) => x && y : (x, y) => x && !y), s = minimise(t), j = JOINS.find(q => q.id === how)!, d = draw(s, `${a.name} ${j.sign} ${b.name}`)
  return { machine: d.machine, notes: [{ title: 'How it was made', lines: [`Both automata run side by side. That gives ${t.next.length} pairs of states, and joining equal ones leaves ${s.next.length}.`, `${j.about}.`, ...(d.hidden ? [TRAP] : [])] }] }
}

/** The shortest accepted words, shortest first and in alphabetical order. */
export function words(t: Table, count: number): string[] {
  const out: string[] = [], endless = size(t) === Infinity, exact = [t.accept]
  // exact[k] marks the states that accept some word of k symbols, so the search below never enters a dead end
  const walk = (s: number, w: string, k: number) => { if (out.length >= count) return; if (!k) { out.push(w); return } t.next[s].forEach((j, i) => { if (exact[k - 1][j]) walk(j, w + t.alpha[i], k - 1) }) }
  for (let n = 0; out.length < count && (endless || n < t.next.length); n++) { exact[n] ??= t.next.map(row => row.some(j => exact[n - 1][j])); if (exact[n][0]) walk(0, '', n) }
  return out
}
/** The number of accepted words: a number, or Infinity. */
export function size(t: Table): number {
  const live = alive(t), done = new Map<number, number>(), open = new Set<number>()
  const count = (s: number): number => {
    if (!live[s]) return 0
    if (open.has(s)) return Infinity
    if (done.has(s)) return done.get(s)!
    open.add(s)
    let n = t.accept[s] ? 1 : 0
    for (const j of t.next[s]) { n += count(j); if (n === Infinity) break }
    open.delete(s); done.set(s, n)
    return n
  }
  return count(0)
}
/** The shortest word that only one of two automata accepts, or null when they accept the same words. */
export function difference(a: Machine, b: Machine): string | null {
  const t = product(a, b, (x, y) => x !== y), found = [''], line = [0]
  for (const s of line) { if (t.accept[s]) return found[s]; t.next[s].forEach((j, k) => { if (found[j] === undefined) { found[j] = found[s] + t.alpha[k]; line.push(j) } }) }
  return null
}

/** State elimination: arrows carry expressions, and the states go one after the other. */
export function toRegex(m: Machine): { re: Re; notes: Note[] } {
  need(m, 'fa')
  const S = -1, F = -2, arrow = new Map<string, Re>(), get = (a: number, b: number) => arrow.get(`${a} ${b}`) ?? NONE, put = (a: number, b: number, r: Re) => { if (r.k === 'none') arrow.delete(`${a} ${b}`); else arrow.set(`${a} ${b}`, r) }
  put(S, startOf(m).id, sym(''))
  for (const s of m.states) if (s.accept) put(s.id, F, sym(''))
  for (const r of m.rules) put(r.from, r.to, or(get(r.from, r.to), sym(r.read)))
  const left = new Set(m.states.map(s => s.id)), rows: string[][] = [], name = (i: number) => (i === S ? 'start' : i === F ? 'end' : nameOf(m, i))
  while (left.size) {
    // The state with the fewest ways through it goes first, which keeps the expressions short
    const sides = (q: number) => { const all = [S, F, ...left].filter(i => i !== q); return { ins: all.filter(i => arrow.has(`${i} ${q}`)), outs: all.filter(i => arrow.has(`${q} ${i}`)) } }
    const cost = (q: number) => { const { ins, outs } = sides(q); return ins.reduce((n, i) => n + reText(get(i, q)).length, 0) * outs.length + outs.reduce((n, i) => n + reText(get(q, i)).length, 0) * ins.length + reText(get(q, q)).length * ins.length * outs.length }
    const q = [...left].reduce((a, b) => (cost(b) < cost(a) ? b : a)), { ins, outs } = sides(q), round = star(get(q, q)), made: string[] = []
    for (const i of ins) for (const o of outs) { const r = or(get(i, o), cat(get(i, q), round, get(q, o))); if (reText(r).length > 20000) throw new MathError('The expression becomes too long. Try the minimized DFA first.', 'limit'); put(i, o, r); made.push(`${name(i)} → ${name(o)}: ${reText(r)}`) }
    left.delete(q)
    for (const i of ins) arrow.delete(`${i} ${q}`)
    for (const o of outs) arrow.delete(`${q} ${o}`)
    arrow.delete(`${q} ${q}`)
    rows.push([name(q), made.join('\n') || 'nothing goes through it'])
  }
  return { re: get(S, F), notes: [{ title: 'States removed one by one', head: ['Removed', 'New arrows'], rows }] }
}

/** A right-linear grammar: every arrow becomes a rule. */
export function toGrammar(m: Machine): string {
  need(m, 'fa')
  const start = startOf(m), letters = [...'ABCDEFGHIJKLMNOPQRTUVWXYZ'], order = [start, ...m.states.filter(s => s.id !== start.id)], v = new Map(order.map((s, i) => [s.id, i ? letters[i - 1] ?? `<${i}>` : 'S']))
  for (const a of m.rules) if (/[A-Z<>|ελ]/.test(a.read)) throw new MathError(`A grammar cannot use ${a.read} as an input symbol here. Capital letters are variables.`)
  // A start without arrows gives no word. S -> S says so.
  return order.map(s => ({ s, right: [...distinct(m.rules).filter(r => r.from === s.id).map(r => r.read + v.get(r.to)), ...(s.accept ? [EPS] : [])] })).filter(q => q.right.length || q.s === start).map(q => `${v.get(q.s.id)} -> ${q.right.join(' | ') || 'S'}`).join('\n')
}
