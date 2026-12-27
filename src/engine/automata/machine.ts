import { MathError } from '../errors'

export type Kind = 'fa' | 'pda' | 'tm'
export interface Node { id: number; name: string; x: number; y: number; start?: boolean; accept?: boolean }
/**
 * One arrow with one label. An empty `read`, `pop` or `push` is ε, and an empty `read` or `write` of a Turing machine is a blank.
 * `push` is written with the new top of the stack first.
 */
export interface Rule { from: number; to: number; read: string; pop?: string; push?: string; write?: string; move?: Move }
export type Move = 'L' | 'R' | 'S'
export interface Machine { name: string; kind: Kind; states: Node[]; rules: Rule[]; /** How a pushdown automaton accepts. */ by?: 'final' | 'empty' }

export const EPS = 'ε', BLANK = '□', BOTTOM = 'Z'
export const KINDS: { id: Kind; name: string; about: string }[] = [
  { id: 'fa', name: 'Finite automaton', about: 'Reads the input once. With or without choices and ε-moves.' },
  { id: 'pda', name: 'Pushdown automaton', about: `Has a stack as memory. The stack starts with ${BOTTOM}.` },
  { id: 'tm', name: 'Turing machine', about: 'Reads and writes on a tape without end.' },
]
export const kindName = (k: Kind) => KINDS.find(q => q.id === k)!.name
export const nameOf = (m: Machine, id: number) => m.states.find(s => s.id === id)?.name ?? '?'
export const startOf = (m: Machine): Node => { const s = m.states.find(q => q.start); if (!s) throw new MathError(m.states.length ? 'Choose a start state first: select a state and turn on Start' : 'Draw a state first'); return s }
export const need = (m: Machine, kind: Kind) => { if (m.kind !== kind) throw new MathError(`This works with a ${kindName(kind).toLowerCase()}`) }
/** The input symbols that the rules read, in order. */
export const alphabet = (m: Machine): string[] => [...new Set(m.rules.map(r => r.read).filter(Boolean))].sort()
export const byOf = (m: Machine) => m.by ?? 'final'

/** The label of a rule as it is written on the arrow. */
export const ruleText = (k: Kind, r: Rule) => (k === 'fa' ? r.read || EPS : k === 'pda' ? `${r.read || EPS}, ${r.pop || EPS} → ${r.push || EPS}` : `${r.read || BLANK} → ${r.write || BLANK}, ${r.move ?? 'R'}`)
const same = (a: Rule, b: Rule) => a.from === b.from && a.to === b.to && a.read === b.read && (a.pop ?? '') === (b.pop ?? '') && (a.push ?? '') === (b.push ?? '') && (a.write ?? '') === (b.write ?? '') && a.move === b.move
export const distinct = (rules: Rule[]) => rules.filter((r, i) => rules.findIndex(q => same(q, r)) === i)

/** One symbol as people type it. ε, λ and nothing mean "no symbol"; for a tape, □ and _ mean a blank. */
export function symbol(t: string, tape = false): string {
  const s = t.trim()
  if (!s || s === EPS || s === 'λ' || (tape && (s === BLANK || s === '_'))) return ''
  if (s.length > 1) throw new MathError(`Write one symbol at a time. “${s.slice(0, 20)}” has ${s.length}.`)
  return s
}
/** The symbols on an arrow of a finite automaton, such as "a, b". */
export const symbols = (t: string): string[] => { const s = t.split(/[\s,]+/).filter(Boolean); return s.length ? [...new Set(s.map(q => symbol(q)))] : [''] }
const word = (t: string) => t.replace(/[ελ\s]/g, '')

export const freeName = (m: { states: Node[] }) => { const used = new Set(m.states.map(s => s.name)); let i = 0; while (used.has(`q${i}`)) i++; return `q${i}` }
export const freeId = (m: { states: Node[] }) => Math.max(-1, ...m.states.map(s => s.id)) + 1

const FORM: Record<Kind, string> = { fa: 'q0, a -> q1', pda: 'q0, a, Z -> q1, AZ', tm: 'q0, a -> q1, b, R' }
export const ruleForm = (k: Kind) => FORM[k]
/** Adds a typed rule such as "q0, a -> q1". States that are not there yet are made. */
export function typeRule(m: Machine, line: string): Machine {
  const fail = () => new MathError(`Write it like this: ${FORM[m.kind]}`, 'syntax'), [l, r, more] = line.split(/->|→/)
  if (r === undefined || more !== undefined) throw fail()
  const a = l.split(',').map(s => s.trim()), b = r.split(',').map(s => s.trim()), states = [...m.states]
  if (!a[0] || !b[0] || a.length !== (m.kind === 'pda' ? 3 : 2) || b.length !== (m.kind === 'fa' ? 1 : m.kind === 'pda' ? 2 : 3)) throw fail()
  const id = (name: string) => {
    const old = states.find(s => s.name === name)
    if (old) return old.id
    if (name.length > 12) throw new MathError('A state name has at most 12 characters')
    const right = Math.max(...states.map(s => s.x), -130), s: Node = { id: freeId({ states }), name, x: right + 130, y: 0, ...(states.length ? {} : { start: true }) }
    states.push(s)
    return s.id
  }
  const from = id(a[0]), to = id(b[0]), tape = m.kind === 'tm', read = symbol(a[1], tape), move = b[2]?.toUpperCase()
  if (tape && move !== 'L' && move !== 'R' && move !== 'S') throw new MathError('The last part is the move: L, R or S for stay')
  const rule: Rule = { from, to, read, ...(m.kind === 'pda' ? { pop: symbol(a[2]), push: word(b[1]) } : tape ? { write: symbol(b[1], true), move: move as Move } : {}) }
  return { ...m, states, rules: distinct([...m.rules, rule]) }
}
/** Builds a machine from typed rules. The first state named is the start. */
export function build(kind: Kind, name: string, accept: string[], rules: string[], extra: Partial<Machine> = {}): Machine {
  const m = rules.reduce(typeRule, { name, kind, states: [], rules: [], ...extra } as Machine)
  return { ...m, states: m.states.map(s => (accept.includes(s.name) ? { ...s, accept: true } : s)) }
}

/** Why a machine is not deterministic, in words. An empty list means that it is. */
export function choices(m: Machine): string[] {
  const out: string[] = [], shown = new Set<string>(), add = (key: string, t: string) => { if (!shown.has(key)) { shown.add(key); out.push(t) } }
  const clash = (a: string, b: string) => a.startsWith(b) || b.startsWith(a)
  m.rules.forEach((r, i) => {
    const q = nameOf(m, r.from)
    if (m.kind === 'fa' && !r.read) { add(`e${r.from}`, `${q} has an ε-move`); return }
    for (const o of m.rules.slice(i + 1)) {
      if (o.from !== r.from || (m.kind === 'fa' && !o.read)) continue
      if (m.kind === 'pda' ? clash(o.read, r.read) && clash(o.pop ?? '', r.pop ?? '') : o.read === r.read) add(`${r.from} ${r.read}`, m.kind === 'pda' ? `${q} has a choice between ${ruleText('pda', r)} and ${ruleText('pda', o)}` : `${q} has more than one move for ${r.read || BLANK}`)
    }
  })
  return out
}
