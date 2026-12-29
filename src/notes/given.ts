import { topicOf } from '../engine/numerical/topics'
import { OPS } from '../engine/linalg/index'
import { type CasField, solverOf } from '../state/cas'
import type { Block, Part, Runs } from './types'

/** The name of what a block works out, for the page and for a report. */
export const nameOf = (b: Block): string => (b.k === 'program' ? b.name : b.k === 'result' ? topicOf(b.topic).name : b.k === 'cas' ? solverOf(b.solver).name : b.k === 'matrix' ? `Matrix: ${OPS.find(o => o.id === b.op)?.label ?? b.op}` : '')
/** What a block was given, in words that a reader of the report understands. */
export function givenRows(b: Runs): [string, string][] {
  switch (b.k) {
    case 'calc': return []
    case 'result': {
      const t = topicOf(b.topic), f = b.fields, all = t.methods(f), way = all.find(m => m.id === f.method)
      return [...(way && all.length > 1 ? [['Method', way.name] as [string, string]] : []), ...t.boxes.filter(x => !x.when || x.when(f)).map((x): [string, string] => { const v = f[x.k] ?? ''; return [x.label, x.kind === 'choice' ? x.options?.find(([y]) => y === v)?.[1] ?? v : v] })].filter(([, v]) => v.trim())
    }
    case 'cas': return solverOf(b.solver).fields.map(([k, label]): [string, string] => [label, b.fields[k as CasField] ?? '']).filter(([, v]) => v.trim())
    case 'matrix': return ([['A', b.A], ['B', b.B ?? ''], ['n', b.n ?? '']] as [string, string][]).filter(([, v]) => v.trim())
    case 'program': return Object.entries(b.inputs)
  }
}
/** The same as parts of a report: short inputs in one list, long data as tables of their own. */
export function givenParts(b: Runs): Part[] {
  const rows = givenRows(b), long = rows.filter(([, v]) => v.split('\n').length > 6), short = rows.filter(r => !long.includes(r)).map(([k, v]): [string, string] => [k, /\\/.test(v) && !v.includes('\n') ? `$${v}` : v])
  return [...(short.length ? [{ t: 'facts', rows: short } as Part] : []), ...long.map(([title, v]): Part => {
    const cells = v.split('\n').filter(l => l.trim()).map(l => l.split(/[,;\t]/).map(c => c.trim())), n = cells[0]?.length ?? 0, named = cells[0]?.some(c => /[A-Za-z]/.test(c)) && !cells[1]?.every((c, i) => /[A-Za-z]/.test(c) === /[A-Za-z]/.test(cells[0][i]))
    return n > 1 && n < 13 && cells.every(l => l.length === n) ? { t: 'table', title, head: named ? cells[0] : [], rows: named ? cells.slice(1) : cells } : { t: 'code', text: `${title}\n${v}` }
  }), ...(b.k === 'program' ? [{ t: 'code', text: b.src } as Part] : [])]
}
