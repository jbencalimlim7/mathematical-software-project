import { MathError } from '../errors'
import { EPS, type Machine, type Node, type Rule } from './machine'

export type Re = { k: 'none' } | { k: 'eps' } | { k: 'sym'; s: string } | { k: 'or' | 'cat'; a: Re[] } | { k: 'star'; a: Re }
export const NONE: Re = { k: 'none' }, EMPTY: Re = { k: 'eps' }
export const sym = (s: string): Re => (s ? { k: 'sym', s } : EMPTY)

const LEVEL = { or: 0, cat: 1, star: 2, sym: 3, eps: 3, none: 3 }
const SPECIAL = /[|+*?()\\ελ∅]/
export function reText(r: Re, above = 0): string {
  const t = r.k === 'none' ? '∅' : r.k === 'eps' ? EPS : r.k === 'sym' ? (SPECIAL.test(r.s) ? `\\${r.s}` : r.s) : r.k === 'star' ? `${reText(r.a, 3)}*` : r.a.map(q => reText(q, LEVEL[r.k] + 1)).join(r.k === 'or' ? '|' : '')
  return LEVEL[r.k] < above ? `(${t})` : t
}
// ---------------------------------------------------------------- building with the plain rules of simplification
/** a | b, without repeats. ε | aa* and ε | a* become a*. */
export function or(...parts: Re[]): Re {
  const seen = new Map<string, Re>()
  for (const p of parts.flatMap(q => (q.k === 'or' ? q.a : [q]))) if (p.k !== 'none') seen.set(reText(p), p)
  if (seen.has(EPS)) {
    for (const [t, p] of seen) {
      const s = p.k === 'cat' && p.a[p.a.length - 1].k === 'star' ? (p.a[p.a.length - 1] as { a: Re }).a : null
      if (s && reText(cat(...(p as { a: Re[] }).a.slice(0, -1))) === reText(s)) { seen.delete(t); const q = star(s); seen.set(reText(q), q) }
    }
    if ([...seen.values()].some(p => p.k === 'star')) seen.delete(EPS)
  }
  for (const p of [...seen.values()]) if (p.k === 'star') { const inside = new Set((p.a.k === 'or' ? p.a.a : [p.a]).map(q => reText(q))); for (const t of [...seen.keys()]) if (inside.has(t)) seen.delete(t) }
  const a = [...seen.values()]
  return a.length > 1 ? { k: 'or', a } : a[0] ?? NONE
}
export function cat(...parts: Re[]): Re {
  const a: Re[] = []
  for (const p of parts.flatMap(q => (q.k === 'cat' ? q.a : [q]))) {
    if (p.k === 'none') return NONE
    const last = a[a.length - 1]
    if (p.k === 'eps' || (p.k === 'star' && last?.k === 'star' && reText(p) === reText(last))) continue
    // (ε | a)a* is a*
    if (p.k === 'star' && last && reText(or(EMPTY, p.a)) === reText(last)) a.pop()
    a.push(p)
  }
  return a.length > 1 ? { k: 'cat', a } : a[0] ?? EMPTY
}
export function star(r: Re): Re {
  if (r.k === 'none' || r.k === 'eps') return EMPTY
  if (r.k === 'star') return r
  if (r.k === 'or') return { k: 'star', a: or(...r.a.filter(q => q.k !== 'eps').map(q => (q.k === 'star' ? q.a : q))) }
  return { k: 'star', a: r }
}

/**
 * Reads a regular expression. `|` means or, `*` any number of times, `?` once or not at all.
 * `+` between two parts means or, as in textbooks; behind a part, as in (ab)+, it means once or more.
 */
export function parseRegex(src: string): { re: Re; plusIsOr: boolean } {
  let i = 0, plusIsOr = false
  if (src.length > 300) throw new MathError('The expression has at most 300 characters', 'limit')
  const skip = () => { while (/\s/.test(src[i] ?? '')) i++ }
  const peek = () => { skip(); return src[i] }
  /** Whether the + here has nothing to join to its right. */
  const behind = () => /^\s*(?:$|[)|*?+])/.test(src.slice(i + 1))
  function union(): Re {
    const a = [chain()]
    for (let c = peek(); c === '|' || c === '+'; c = peek()) { if (c === '+') plusIsOr = true; i++; a.push(chain()) }
    return a.length > 1 ? { k: 'or', a } : a[0]
  }
  function chain(): Re {
    const a: Re[] = []
    for (let c = peek(); c !== undefined && c !== ')' && c !== '|' && c !== '+'; c = peek()) a.push(times())
    if (!a.length) throw new MathError(src.trim() ? `Something is missing ${i >= src.length ? 'at the end' : `before “${src[i]}”`}. Write ε for the empty word.` : 'Write a regular expression, such as (a|b)*abb', 'syntax', i)
    return a.length > 1 ? { k: 'cat', a } : a[0]
  }
  function times(): Re {
    let r = atom()
    for (let c = peek(); c === '*' || c === '?' || (c === '+' && behind()); c = peek()) { i++; r = c === '*' ? { k: 'star', a: r } : c === '?' ? { k: 'or', a: [r, EMPTY] } : { k: 'cat', a: [r, { k: 'star', a: r }] } }
    return r
  }
  function atom(): Re {
    const c = peek()!
    i++
    if (c === '(') { const r = union(); if (peek() !== ')') throw new MathError('A bracket is not closed', 'syntax', i); i++; return r }
    if (c === '*' || c === '?') throw new MathError(`Nothing stands before “${c}”`, 'syntax', i - 1)
    if (c === EPS || c === 'λ') return EMPTY
    if (c === '∅') return NONE
    if (c === '\\') { const d = src[i++]; if (!d) throw new MathError('A symbol is missing after \\', 'syntax', i); return { k: 'sym', s: d } }
    return { k: 'sym', s: c }
  }
  const re = union()
  if (peek() === ')') throw new MathError('There is a closing bracket without an opening one', 'syntax', i)
  return { re, plusIsOr }
}

/** Thompson's construction: a small automaton for each part, joined with ε-moves. */
export function thompson(re: Re): Machine {
  const states: Node[] = [], rules: Rule[] = []
  const fresh = () => { const id = states.length; if (id > 600) throw new MathError('This expression needs too many states', 'limit'); states.push({ id, name: `q${id}`, x: 0, y: 0 }); return id }
  const go = (from: number, to: number, read = '') => { rules.push({ from, to, read }) }
  function make(r: Re): [number, number] {
    if (r.k === 'cat') { const p = r.a.map(make); p.slice(1).forEach((q, i) => go(p[i][1], q[0])); return [p[0][0], p[p.length - 1][1]] }
    const a = fresh()
    if (r.k === 'or') { const p = r.a.map(make), b = fresh(); for (const [s, e] of p) { go(a, s); go(e, b) } return [a, b] }
    if (r.k === 'star') { const [s, e] = make(r.a), b = fresh(); go(a, s); go(e, b); go(e, s); go(a, b); return [a, b] }
    const b = fresh()
    if (r.k !== 'none') go(a, b, r.k === 'sym' ? r.s : '')
    return [a, b]
  }
  const [s, e] = make(re)
  states[s].start = true; states[e].accept = true
  return { name: 'NFA', kind: 'fa', states, rules }
}
