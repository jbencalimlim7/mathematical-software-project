import { filled, topicOf } from '../engine/numerical/topics'
import { freeSyms } from '../engine/ast'
import { parse } from '../engine/parser'
import { toText } from '../engine/print'
import type { Scope, Settings } from '../engine/evaluate'
import { lists } from '../state/data'
import { toCsv } from '../state/csv'
import type { Block, Given, Notebook, Of, Out, Runs } from './types'
import { runs } from './types'

/** What each block can use, and whether its answer still belongs to its inputs. Blocks see only what stands above them. */
export interface Step { block: Block; /** Names that the blocks above define. */ given: Given; /** The scope for the engine, or null for a block that is not worked out. */ scope: Scope | null; key: string; /** Names from the blocks above that this block uses. */ uses: string[]; /** A block above has to be worked out first. */ waits: boolean; state: 'none' | 'fresh' | 'old' | 'missing' }

export const tableName = (b: Of<'data'>) => b.name.trim().replace(/\W+/g, '_')
/** A table as text, for the boxes that take one. */
export const tableText = (b: Of<'data'>) => { const n = Math.max(0, ...b.columns.map(c => c.cells.length)); return toCsv([b.columns.map(c => c.name), ...Array.from({ length: n }, (_, i) => b.columns.map(c => c.cells[i] ?? '')).filter(r => r.some(c => c.trim()))]) }
/** The whole text that a block is worked out from. */
const textOf = (b: Block): string => {
  switch (b.k) {
    case 'calc': case 'program': return `${b.src}\n${b.k === 'program' ? Object.values(b.inputs).join('\n') : ''}`
    case 'result': case 'cas': return Object.entries(b.fields).filter(([k]) => k !== 'method' && k !== 'versus').map(([, v]) => v).join('\n')
    case 'matrix': return [b.A, b.B ?? '', b.n ?? ''].join('\n')
    case 'graph': return [...b.lines.flatMap(l => [l.src, ...l.range]), ...b.view].join('\n')
    default: return ''
  }
}
/** Which of the names stand in a text. In LaTeX, letters can stand side by side, so one letter is looked for on its own. */
export function namesIn(text: string, all: string[]): string[] {
  const t = text.replace(/\\(?:begin|end)\{[^}]*\}/g, ' ').replace(/\\(?:operatorname|mathrm|text)\{([^}]*)\}/g, ' $1 ').replace(/\\([a-zA-Z]+)/g, ' $1 '), plain = !/\\/.test(text), words = new Set(t.match(/[A-Za-z][A-Za-z0-9_]*/g) ?? []), bare = t.replace(/[{}\s\\]/g, '')
  return all.filter(n => words.has(n) || (n.length === 1 ? (plain ? [...words].some(w => w.length < 4 && w.includes(n)) : [...words].some(w => w.includes(n) && w.length < 6)) : bare.includes(n)))
}
const all = (g: Given) => [...Object.keys(g.vars), ...Object.keys(g.fns)]
/** The names that a text uses, and those that their definitions use. */
export function used(text: string, g: Given): string[] {
  const names = all(g), out = new Set<string>(), look = (t: string) => { for (const n of namesIn(t, names)) if (!out.has(n)) { out.add(n); look(g.fns[n]?.body ?? '') } }
  look(text)
  return names.filter(n => out.has(n))
}
export const only = (g: Given, names: string[]): Given => ({ vars: Object.fromEntries(names.filter(n => Object.hasOwn(g.vars, n)).map(n => [n, g.vars[n]])), fns: Object.fromEntries(names.filter(n => Object.hasOwn(g.fns, n)).map(n => [n, g.fns[n]])) })
const without = <T,>(o: Record<string, T>, k: string) => Object.fromEntries(Object.entries(o).filter(([n]) => n !== k)) as Record<string, T>
/** The names after a definition. */
export function define(g: Given, a: { name: string; params: string[] | null; text: string }): Given {
  return a.params ? { vars: without(g.vars, a.name), fns: { ...g.fns, [a.name]: { params: a.params, body: a.text } } } : { vars: { ...g.vars, [a.name]: a.text }, fns: without(g.fns, a.name) }
}
/** A short name for a long text. */
export function hash(t: string): string { let a = 0x811c9dc5, b = 0x9e3779b9; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 0x85ebca6b) ^ (b >>> 13) } return (a >>> 0).toString(36) + (b >>> 0).toString(36) }

/** Boxes of a result with the tables that they name, such as @heights. */
export function fieldsOf(b: Of<'result'>, tables: Map<string, string>): Record<string, string> {
  return filled(topicOf(b.topic), Object.fromEntries(Object.entries(b.fields).map(([k, v]) => { const m = /^\s*@(\w+)\s*$/.exec(v); return [k, m && tables.has(m[1]) ? tables.get(m[1])! : v] })))
}
export function plan(nb: Notebook, outs: Record<string, Out>): Step[] {
  let g: Given = { vars: {}, fns: {} }, ans: string | undefined, before: string | undefined, broken = new Set<string>(), openAns = false
  const tables = new Map<string, string>()
  return nb.blocks.map((block): Step => {
    const step: Step = { block, given: g, scope: null, key: '', uses: [], waits: false, state: 'none' }
    if (block.k === 'data') { g = { vars: { ...g.vars, ...lists(block.columns) }, fns: g.fns }; for (const n of Object.keys(lists(block.columns))) broken.delete(n); tables.set(tableName(block), tableText(block)); return { ...step, given: g } }
    if (block.k === 'text' || block.k === 'formula' || block.k === 'page') return step
    const text = textOf(block), own = block.given ?? { vars: {}, fns: {} }, names = used(text, { vars: { ...own.vars, ...g.vars }, fns: { ...own.fns, ...g.fns } }), uses = names.filter(n => Object.hasOwn(g.vars, n) || Object.hasOwn(g.fns, n)), mine = only(g, uses), rest = only(own, names.filter(n => !uses.includes(n)))
    const settings: Settings = block.settings ?? nb.settings, wantsAns = /Ans/.test(text), scope: Scope = { vars: { ...rest.vars, ...mine.vars, ...(wantsAns && { Ans: ans ?? '0', PreAns: before ?? '0' }) }, fns: { ...rest.fns, ...mine.fns }, settings }
    const waits = names.some(n => broken.has(n)) || (wantsAns && openAns)
    if (!runs(block)) return { ...step, scope, uses, waits, state: 'none', key: hash(JSON.stringify([text, scope])) }
    const key = keyOf(block, scope, tables), out = outs[block.id], state = !out ? 'missing' : out.key === key ? 'fresh' : 'old', now: Step = { ...step, scope, key, uses, waits, state }
    if (block.k === 'calc') {
      const r = out?.result, a = r?.assign
      if (state === 'fresh' && r) {
        if (a) { g = define(g, a); broken = new Set([...broken].filter(n => n !== a.name)) }
        if (r.kind !== 'definition' && r.kind !== 'relation') { before = ans; ans = r.store; openAns = false }
      } else {
        // Until it is worked out, nothing below can use its value
        const n = a?.name ?? nameOf(block.src)
        if (n) { broken = new Set([...broken, n]); if (!Object.hasOwn(g.vars, n) && !Object.hasOwn(g.fns, n)) g = { vars: { ...g.vars, [n]: '0' }, fns: g.fns } } else if (!out?.error || state !== 'fresh') openAns = true
      }
    }
    return now
  })
}
/** The name that a line defines, before it is worked out. */
export function nameOf(src: string): string | null {
  try { const e = parse(src); return e.k === 'assign' ? e.name : e.k === 'rel' && e.op === '=' && e.l.k === 'sym' && !['e', 'i', 'pi'].includes(e.l.name) && !freeSyms(e.r).has(e.l.name) ? e.l.name : null } catch { return null }
}
function keyOf(b: Runs, scope: Scope, tables: Map<string, string>): string {
  const q = b.k === 'result' ? [b.topic, fieldsOf(b, tables)] : b.k === 'cas' ? [b.solver, b.fields] : b.k === 'matrix' ? [b.op, b.A, b.B, b.n] : b.k === 'program' ? [b.src, b.py, b.inputs, b.seed] : [b.src, /rand|shuffle|sample/i.test(b.src) || Object.values(scope.fns).some(f => /rand/.test(f.body)) ? b.seed : '']
  return hash(JSON.stringify([b.k, q, scope]))
}
/** All tables of a notebook that stand above a block. */
export function tablesAbove(nb: Notebook, id: string): Map<string, string> {
  const m = new Map<string, string>()
  for (const b of nb.blocks) { if (b.id === id) break; if (b.k === 'data') m.set(tableName(b), tableText(b)) }
  return m
}
/** An answer in one line, to compare two runs. */
export function short(o: Out): string {
  if (o.error) return `error: ${o.error}`
  if (o.result) return o.result.main.text
  if (o.answer) return o.answer.answer
  if (o.cas) return o.cas.result.main.text
  if (o.matrix) return o.matrix.items.map(i => i.text ?? i.latex).join('; ')
  if (o.run) return o.run.out.map(l => l.parts.map(p => ('s' in p ? p.s : p.text)).join(' ')).join('\n')
  return ''
}
/** Calculator text of a formula that may be LaTeX. */
export const plainOf = (src: string) => { try { return toText(parse(src)) } catch { return src } }
