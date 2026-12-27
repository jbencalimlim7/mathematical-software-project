import { MathError } from '../errors'
import { arrange } from './layout'
import { distinct, freeId, freeName, type Machine, type Move, type Node, type Rule } from './machine'

const TYPE = { fa: 'fa', pda: 'pda', tm: 'turing' } as const
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const plain = (s: string) => s.replace(/&#(?:x([\da-f]+)|(\d+));/gi, (_, h, d) => { const c = h ? parseInt(h, 16) : +d; return c <= 0x10ffff ? String.fromCodePoint(c) : '' }).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

/** The machine as a JFLAP 7 file. */
export function toJff(m: Machine): string {
  const tag = m.kind === 'tm' ? 'block' : 'state', one = (n: string, v: string, more = '') => (v ? `<${n}${more}>${esc(v)}</${n}>` : `<${n}${more}/>`)
  // JFLAP has no negative places
  const left = Math.min(0, ...m.states.map(s => s.x - 60)), top = Math.min(0, ...m.states.map(s => s.y - 60))
  const states = m.states.map(s => `<${tag} id="${s.id}" name="${esc(s.name)}">${m.kind === 'tm' ? `<tag>Machine${s.id}</tag>` : ''}<x>${(s.x - left).toFixed(1)}</x><y>${(s.y - top).toFixed(1)}</y>${s.start ? '<initial/>' : ''}${s.accept ? '<final/>' : ''}</${tag}>`)
  const rules = m.rules.map(r => `<transition><from>${r.from}</from><to>${r.to}</to>${one('read', r.read)}${m.kind === 'pda' ? one('pop', r.pop ?? '') + one('push', r.push ?? '') : m.kind === 'tm' ? `${one('write', r.write ?? '')}<move>${r.move ?? 'R'}</move>` : ''}</transition>`)
  return `<?xml version="1.0" encoding="UTF-8" standalone="no"?><!--Created with UltraMath, for JFLAP 7.--><structure>\n<type>${TYPE[m.kind]}</type>\n<automaton>\n${[...states, ...rules].join('\n')}\n</automaton>\n</structure>\n`
}
/** Reads the finite automata, pushdown automata and Turing machines with one tape of JFLAP. */
export function fromJff(text: string, name: string): Machine {
  const src = text.replace(/<!--[\s\S]*?-->/g, ''), type = /<type>\s*([\w-]+)\s*<\/type>/.exec(src)?.[1]
  if (!type) throw new MathError('This is not a JFLAP file')
  const kind = type === 'fa' ? 'fa' : type === 'pda' ? 'pda' : type === 'turing' ? 'tm' : null
  if (!kind) throw new MathError(`JFLAP files of the type “${type}” cannot be opened. Finite automata, pushdown automata and Turing machines can.`)
  if (kind === 'tm' && +(/<tapes>\s*(\d+)/.exec(src)?.[1] ?? 1) > 1) throw new MathError('Turing machines with several tapes cannot be opened')
  const get = (body: string, n: string) => plain(new RegExp(`<${n}(?:\\s[^>]*)?>([^<]*)</${n}>`).exec(body)?.[1] ?? ''), has = (body: string, n: string) => new RegExp(`<${n}\\s*/?>`).test(body)
  const ids = new Map<string, number>(), names = new Set<string>()
  let states: Node[] = [], rules: Rule[] = [], started = false
  for (const [, , attrs, body] of src.matchAll(/<(state|block)\s([^>]*)>([\s\S]*?)<\/\1>/g)) {
    const id = states.length, own = /\bid="([^"]*)"/.exec(attrs)?.[1] ?? String(id), start: boolean = !started && has(body, 'initial')
    let label = (get(body, 'label') || plain(/\bname="([^"]*)"/.exec(attrs)?.[1] ?? '')).trim().slice(0, 12)
    if (!label || names.has(label)) label = freeName({ states })
    names.add(label); ids.set(own, id); started ||= start
    states.push({ id, name: label, x: Number(get(body, 'x')) || 0, y: Number(get(body, 'y')) || 0, ...(start ? { start } : {}), ...(has(body, 'final') ? { accept: true } : {}) })
  }
  const between = (from: number, to: number) => { const a = states[from], b = states[to], s: Node = { id: freeId({ states }), name: freeName({ states }), x: (a.x + b.x) / 2 + 20, y: (a.y + b.y) / 2 + 50 }; states.push(s); return s.id }
  for (const [, body] of src.matchAll(/<transition>([\s\S]*?)<\/transition>/g)) {
    const a = ids.get(get(body, 'from').trim()), to = ids.get(get(body, 'to').trim())
    if (a === undefined || to === undefined) throw new MathError('An arrow in this file leads to a state that is not there')
    const read = get(body, 'read'), pop = get(body, 'pop'), push = get(body, 'push'), write = get(body, 'write')
    if (kind === 'tm') { if (read.length > 1 || write.length > 1) throw new MathError(`This Turing machine uses “${read.length > 1 ? read : write}” on an arrow. Only single symbols can be opened.`); const move = get(body, 'move').trim(); rules.push({ from: a, to, read, write, move: (move === 'L' || move === 'S' ? move : 'R') as Move }); continue }
    if (kind === 'fa' && /^\[.-.\]$/.test(read)) { const lo = read.charCodeAt(1), hi = read.charCodeAt(3); for (let c = lo; c <= hi && c < lo + 200; c++) rules.push({ from: a, to, read: String.fromCharCode(c) }); continue }
    // An arrow that reads several symbols becomes several arrows
    const letters = read.length > 1 ? [...read] : [read]
    let from = a
    letters.forEach((s, i) => { const b = i === letters.length - 1 ? to : between(a, to); rules.push({ from, to: b, read: s, ...(kind === 'pda' ? { pop: i ? '' : pop, push: i === letters.length - 1 ? push : '' } : {}) }); from = b })
  }
  if (!states.length) throw new MathError('This file has no states')
  rules = distinct(rules)
  const m: Machine = { name, kind, states, rules }, flat = states.every(s => s.x === states[0].x && s.y === states[0].y)
  return flat && states.length > 1 ? arrange(m) : m
}
