import { MathError } from '../errors'
import { alphabet, BLANK, BOTTOM, byOf, type Machine, nameOf, type Rule, startOf } from './machine'

/**
 * One branch of a run. `parent` is its place in the step before, and `via` holds the rules used since then.
 * `pos` is the number of symbols read. The stack is written with its top first. `head` is the place of the head on `tape`.
 */
export interface Config { state: number; pos: number; parent: number; via: number[]; stack?: string; tape?: string; head?: number; /** On the way to acceptance. */ path?: boolean; accept?: boolean; /** No rule fits. */ stuck?: boolean }
export type Verdict = 'accept' | 'reject' | 'open'
export interface Trace { word: string; steps: Config[][]; verdict: Verdict; why: string; /** What is left on the tape of a Turing machine. */ output?: string }

const LIMIT = 10000, DEEP = 1000
/** The input that people type: ε alone is the empty word. */
export const wordOf = (t: string) => { const s = t.trim(); return s === 'ε' || s === 'λ' ? '' : s.replace(/\s+/g, '') }
export const showWord = (w: string) => w || 'ε'

/** Runs a machine on a word and keeps every step. All branches of a machine with choices advance together. */
export function run(m: Machine, input: string): Trace {
  const word = wordOf(input), first = startOf(m)
  if (word.length > 2000) throw new MathError('The input has at most 2000 symbols', 'limit')
  const from = new Map<number, [Rule, number][]>()
  m.rules.forEach((r, i) => from.set(r.from, [...(from.get(r.from) ?? []), [r, i]]))
  const t = m.kind === 'fa' ? runFA(m, word, first.id, from) : runBranches(m, word, first.id, from)
  const last = t.steps[t.steps.length - 1], win = last.findIndex(c => c.accept)
  if (t.verdict === 'accept') for (let i = win, k = t.steps.length - 1; k >= 0; k--) { const c = t.steps[k][i]; c.path = true; i = c.parent }
  return { word, ...t }
}
type From = Map<number, [Rule, number][]>
type Out = Omit<Trace, 'word'>

/** One step reads one symbol and then follows every ε-move. */
function runFA(m: Machine, word: string, first: number, from: From): Out {
  const accept = new Set(m.states.filter(s => s.accept).map(s => s.id))
  const spread = (list: Config[]) => {
    const seen = new Set(list.map(c => c.state))
    for (let i = 0; i < list.length; i++) for (const [r, k] of from.get(list[i].state) ?? []) if (!r.read && !seen.has(r.to)) { seen.add(r.to); list.push({ ...list[i], state: r.to, via: [...list[i].via, k] }) }
    return list
  }
  const steps = [spread([{ state: first, pos: 0, parent: -1, via: [] }])]
  for (let k = 0; k < word.length; k++) {
    const now = steps[k], next: Config[] = [], seen = new Set<number>()
    now.forEach((c, i) => {
      const fit = (from.get(c.state) ?? []).filter(([r]) => r.read === word[k])
      if (!fit.length) c.stuck = true
      for (const [r, j] of fit) if (!seen.has(r.to)) { seen.add(r.to); next.push({ state: r.to, pos: k + 1, parent: i, via: [j] }) }
    })
    if (!next.length) return { steps, verdict: 'reject', why: `Symbol ${k + 1} is ${word[k]}, and no arrow leads on. ${alphabet(m).includes(word[k]) ? '' : `No arrow of this machine has ${word[k]}.`}`.trim() }
    steps.push(spread(next))
  }
  const end = steps[word.length], names = end.map(c => nameOf(m, c.state)).join(', ')
  end.forEach(c => { if (accept.has(c.state)) c.accept = true })
  const ok = end.find(c => c.accept)
  return ok ? { steps, verdict: 'accept', why: `The input ends in ${nameOf(m, ok.state)}, which accepts.` } : { steps, verdict: 'reject', why: `The input ends in ${names}, which ${end.length > 1 ? 'do' : 'does'} not accept.` }
}

/** One step uses one rule on every branch. A branch that repeats an earlier one is dropped, because it can lead to nothing new. */
function runBranches(m: Machine, word: string, first: number, from: From): Out {
  const accept = new Set(m.states.filter(s => s.accept).map(s => s.id)), tm = m.kind === 'tm', empty = byOf(m) === 'empty'
  const good = (c: Config) => (tm ? accept.has(c.state) : c.pos === word.length && (empty ? !c.stack : accept.has(c.state)))
  const key = (c: Config) => { if (!tm) return `${c.state}|${c.pos}|${c.stack}`; const [l, r] = around(c); return `${c.state}|${l}|${r}` }
  const steps: Config[][] = [[tm ? { state: first, pos: 0, parent: -1, via: [], tape: word || BLANK, head: 0 } : { state: first, pos: 0, parent: -1, via: [], stack: BOTTOM }]], seen = new Set([key(steps[0][0])])
  const least = tm ? null : need(m, first, accept)
  let total = 1, repeat = false, cut = false, stopped: Config | undefined
  for (;;) {
    const now = steps[steps.length - 1], win = now.find(good)
    if (win) {
      now.forEach(c => { if (good(c)) c.accept = true })
      return tm ? { steps, verdict: 'accept', why: `The machine reaches ${nameOf(m, win.state)}, which accepts.`, output: written(win) } : { steps, verdict: 'accept', why: empty ? 'All input is read and the stack is empty.' : `All input is read, and ${nameOf(m, win.state)} accepts.` }
    }
    const next: Config[] = []
    now.forEach((c, i) => {
      let any = false
      for (const [r, k] of from.get(c.state) ?? []) {
        const d = tm ? tapeMove(c, r) : stackMove(c, r, word)
        if (!d) continue
        any = true
        if (least && least(d) > word.length - d.pos) continue
        if ((d.stack?.length ?? 0) > DEEP) { cut = true; continue }
        const id = key(d)
        if (seen.has(id)) { repeat = true; continue }
        seen.add(id); total++
        next.push({ ...d, parent: i, via: [k] })
      }
      if (!any) { c.stuck = true; stopped = c }
    })
    if (!next.length) break
    if (total > LIMIT) { cut = true; break }
    steps.push(next)
  }
  if (cut) return { steps, verdict: 'open', why: tm ? `It is still running after ${steps.length - 1} steps. It may stop later or never.` : `Not decided: there are more than ${LIMIT} branches, or the stack grows without end.` }
  if (!tm) return { steps, verdict: 'reject', why: `No branch reads all the input and ${empty ? 'empties the stack' : 'ends in an accepting state'}.` }
  if (!stopped || (repeat && !stopped)) return { steps, verdict: 'reject', why: 'It comes back to a situation that it was in before, so it runs for ever and never accepts.' }
  return { steps, verdict: 'reject', why: `It stops in ${nameOf(m, stopped.state)}, where no rule fits ${stopped.tape![stopped.head!]}, and that state does not accept.${repeat ? ' Other branches go round in circles.' : ''}`, output: written(stopped) }
}
/**
 * The least number of input symbols that a branch must still read before it can accept, as a function of its stack.
 * It counts only where acceptance needs everything above the bottom of the stack to go: with an empty stack,
 * or when every arrow into an accepting state takes the bottom symbol. A branch that needs more than is left is hopeless.
 */
function need(m: Machine, first: number, accept: Set<number>): ((c: Config) => number) | null {
  const empty = byOf(m) === 'empty', single = m.rules.every(r => (r.pop ?? '').length < 2)
  const bottom = m.rules.every(r => !r.push?.includes(BOTTOM) || (r.pop === BOTTOM && r.push.indexOf(BOTTOM) === r.push.length - 1))
  if (!single || (!empty && (!bottom || accept.has(first) || m.rules.some(r => accept.has(r.to) && !accept.has(r.from) && r.pop !== BOTTOM)))) return null
  const cost = new Map<string, number>(), sum = (t: string) => [...t].reduce((n, s) => n + (cost.get(s) ?? Infinity), 0)
  for (let more = true; more;) { more = false; for (const r of m.rules) if (r.pop) { const n = (r.read ? 1 : 0) + sum(r.push ?? ''); if (n < (cost.get(r.pop) ?? Infinity)) { cost.set(r.pop, n); more = true } } }
  return c => (empty ? sum(c.stack!) : accept.has(c.state) ? 0 : sum(c.stack!.slice(0, -1)))
}
function stackMove(c: Config, r: Rule, word: string): Config | null {
  if (r.read && word[c.pos] !== r.read) return null
  if (!c.stack!.startsWith(r.pop ?? '')) return null
  return { ...c, state: r.to, pos: c.pos + (r.read ? 1 : 0), stack: (r.push ?? '') + c.stack!.slice((r.pop ?? '').length), stuck: undefined }
}
function tapeMove(c: Config, r: Rule): Config | null {
  const at = c.head!
  if (c.tape![at] !== (r.read || BLANK)) return null
  let tape = c.tape!.slice(0, at) + (r.write || BLANK) + c.tape!.slice(at + 1), head = at + (r.move === 'L' ? -1 : r.move === 'S' ? 0 : 1)
  if (head < 0) { tape = BLANK + tape; head = 0 } else if (head === tape.length) tape += BLANK
  return { ...c, state: r.to, tape, head, stuck: undefined }
}
const START = new RegExp(`^${BLANK}+`), END = new RegExp(`${BLANK}+$`)
/** The tape left of the head and from the head on, without the blanks outside. Two tapes with the same parts behave the same. */
const around = (c: Config) => [c.tape!.slice(0, c.head).replace(START, ''), c.tape!.slice(c.head).replace(END, '')]
const written = (c: Config) => c.tape!.replace(START, '').replace(END, '')
