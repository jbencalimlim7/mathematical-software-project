import { Cancelled, compute } from './client'
import { scopeOf, useStore, type State } from './store'
import type { Intent, NlContext } from '../nl/interpret'
import type { Answer } from '../nl/run'
import type { SolverId } from '../engine/cas'
import { type CasFields, casOf, fieldsIn, formOf } from './cas'
import { homeOf, keyOf, numericalFields, numericalForm } from './numerical'
import type { Fields } from '../engine/numerical/topics'
import type { TopicId } from '../engine/numerical/types'
import { rateFor } from './rates'

const S = () => useStore.getState()
const isMatrixText = (t: string) => t.startsWith('[')
export function context(): NlContext {
  const s = S(), h = [...s.history].reverse().find(e => e.result), r = h?.result
  const last = r ? (r.kind === 'definition' && r.assign?.params ? r.assign.text : r.free.length ? (r.kind === 'relation' || r.kind === 'list' ? r.input.text : r.store) : r.store) : undefined
  return { scope: scopeOf(s), last, matrices: Object.keys(s.mats), columns: s.data.filter(c => c.cells.some(x => x.trim())).map(c => c.name), lastMatrix: s.workspace === 'matrix' ? s.matrix : last && isMatrixText(last) ? last : s.matrix }
}
async function guard<T>(what: string, f: () => Promise<T>, fail: (m: string) => void): Promise<T | undefined> {
  S().set({ busy: what })
  try { return await f() } catch (e) { if (e instanceof Cancelled) S().say('Stopped'); else fail(e instanceof Error ? e.message : String(e)) } finally { S().set({ busy: null }) }
}
/** Evaluates calculator input (LaTeX or text) and adds it to the history. Returns true on success. */
export async function calculate(src: string, more: { words?: string; say?: string } = {}): Promise<boolean> {
  if (!src.trim()) return false
  const r = await guard('Calculating', () => compute({ t: 'eval', src, scope: scopeOf() }), error => S().push({ src, error, ...more }))
  if (!r) return false
  S().push({ src, result: r, ...more })
  S().define(r)
  return true
}
/** Money needs today's rate, which only this side can load. */
const priced = async (a: Answer): Promise<Answer> => (a.intent.op === 'currency' && !a.intent.rate ? compute({ t: 'intent', intent: { ...a.intent, rate: await rateFor(a.intent.from, a.intent.to) }, scope: scopeOf() }) : a)
/** Runs a sentence. Returns true when it was understood. */
export async function ask(text: string): Promise<boolean> {
  if (!text.trim()) return false
  let ok = true
  const a = await guard('Working on it', () => compute({ t: 'ask', text, ctx: context() }).then(priced), error => { ok = false; if (S().workspace === 'calculator') S().push({ src: text, words: text, error }); else S().say(error, true) })
  if (!a) return false
  apply(a, text)
  return ok
}
export async function runIntent(intent: Intent, words?: string) {
  const a = await guard('Working on it', () => compute({ t: 'intent', intent, scope: scopeOf() }).then(priced), error => S().push({ src: words ?? '', words, error }))
  if (a) apply(a, words)
}
export function showGraph(g: NonNullable<Answer['graph']>, extra: Partial<State> = {}) {
  const s = S(), ids = s.addItems(g.items, g.three), last = ids[ids.length - 1] ?? null
  if (g.three) { s.set({ workspace: 'graph3d', selected3: last, ...(g.range ? { opts: { ...s.opts, range3: [...g.range, ...g.range, s.opts.range3[4], s.opts.range3[5]] } } : {}), ...extra }); return }
  const p: Partial<State> = { workspace: 'graph', selected: last, shade: g.fill ? { f: g.items[0], g: g.items[1], a: g.fill[0], b: g.fill[1] } : null, ...extra }
  if (g.range) { const [a, b] = g.range, w = (b - a) / 2, y = (s.view[2] + s.view[3]) / 2, h = (w * (s.view[3] - s.view[2])) / (s.view[1] - s.view[0]); p.view = [a, b, y - h, y + h] }
  s.set(p)
}
function apply(a: Answer, words?: string) {
  const s = S(), i = a.intent
  // On the algebra page, a request in words is answered there, with its working.
  if (s.workspace === 'cas') { const q = i.op === 'evaluate' ? casOf(i.expr, scopeOf(s)) : i.op === 'steps' ? { id: 'derivative' as const, fields: { f: i.expr, v: i.variable } } : null; if (q) { openSolver(q.id, q.fields); return } }
  switch (i.op) {
    case 'graph': showGraph(a.graph!); s.say(i.say); return
    case 'analyze': showGraph(a.graph!); s.say('The analysis is in the side panel'); return
    case 'matrix': {
      const named = (t?: string) => (t && t in s.mats ? t : undefined)
      s.set({ workspace: 'matrix', matrix: named(i.A) ?? s.matrix, matrixB: named(i.B) ?? s.matrixB, op: { id: i.id, result: a.matrix, A: i.A, B: i.B } })
      return
    }
    case 'setting': if (i.key === 'theme') s.set({ theme: i.value as State['theme'] }); else if (i.key === 'angle') s.setting({ angle: i.value as 'deg' }); else s.setting({ digits: Math.max(1, Math.min(200, +i.value)) }); s.say(i.say); return
    case 'open': { const { tool, ...set } = i.set ?? {}; s.fill(set); s.set({ workspace: i.workspace, ...(tool && { tool }) }); return }
    case 'solver': openSolver(i.id, i.fields); s.say(i.say); return
    case 'numerical': if (i.run) openNumerical(i.topic, i.fields); else { s.fill({ [homeOf(i.topic).k]: i.topic, ...Object.fromEntries(Object.entries(i.fields).map(([k, v]) => [keyOf(i.topic, k), v])) }); s.set({ workspace: homeOf(i.topic).workspace }) } s.say(i.say); return
    case 'stats': s.fill(i.set); s.set({ workspace: 'stats' }); s.say(i.say); return
    case 'unsupported': s.say(i.phase, true); return
    default:
      s.push({ src: 'expr' in i ? i.expr : words ?? '', words, say: i.say, result: a.result, steps: a.steps, graph: a.graph })
      if (a.result) s.define(a.result)
      s.set({ workspace: 'calculator' })
  }
}
/** Runs a solver of the Computer Algebra System on what is filled in. */
export async function solve(id: SolverId) {
  const q = fieldsIn(S().form, id), asked = JSON.stringify(q), mine = () => S().cas?.id === id && S().cas?.asked === asked
  S().set({ cas: { id, asked, busy: true } })
  let error: string | undefined
  const answer = await guard('Solving', () => compute({ t: 'cas', q: { id, f: '', ...q }, scope: scopeOf() }), m => { error = m })
  if (mine()) S().set({ cas: answer || error ? { id, asked, answer, error } : null })
}
/** Opens a solver, and fills it in and runs it when fields (calculator text) are given. */
export function openSolver(id: SolverId, fields?: CasFields) {
  S().fill({ cas: id, ...(fields && formOf(id, fields, scopeOf())) })
  S().set({ workspace: 'cas' })
  if (fields) void solve(id)
}
/** Runs a topic of the Numerical page or the Optimization page on what is filled in. */
export async function runNumerical(topic: TopicId) {
  const fields = numericalFields(S().form, topic), asked = JSON.stringify(fields), mine = () => S().numerical?.topic === topic && S().numerical?.asked === asked
  S().set({ numerical: { topic, asked, busy: true } })
  let error: string | undefined
  const answer = await guard('Calculating', () => compute({ t: 'numerical', q: { topic, fields }, scope: scopeOf() }, 'main', 30000), m => { error = m })
  if (mine()) S().set({ numerical: answer || error ? { topic, asked, answer, error } : null })
}
/** Runs a topic again while a slider moves. The answer before stays on the page until the new one is there. */
export async function runLive(topic: TopicId) {
  const fields = numericalFields(S().form, topic), asked = JSON.stringify(fields), same = () => JSON.stringify(numericalFields(S().form, topic)) === asked
  try { const answer = await compute({ t: 'numerical', q: { topic, fields }, scope: scopeOf() }, 'preview', 15000); S().set({ numerical: { topic, asked, answer, live: true } }) } catch (e) { if (!(e instanceof Cancelled) && same()) S().set({ numerical: { topic, asked, error: e instanceof Error ? e.message : String(e), live: true } }) }
}
/** Opens a topic of either page, and fills it in and runs it when fields (calculator text) are given. */
export function openNumerical(topic: TopicId, fields?: Fields) {
  S().fill(fields ? numericalForm(topic, fields, scopeOf()) : { [homeOf(topic).k]: topic })
  // This topic stands on two pages, and an example stays on the page where it was chosen
  if (topic === 'optimum' && S().workspace === 'optimize') S().fill({ opt: topic })
  else S().set({ workspace: homeOf(topic).workspace })
  if (fields) void runNumerical(topic)
}
export async function runMatrixOp(id: string, k?: string) {
  const s = S(), A = s.matrix, B = s.matrixB
  s.set({ op: { id, busy: true, A, B } })
  try {
    const a = await compute({ t: 'intent', intent: { op: 'matrix', id, A, B: s.mats[B] ? B : undefined, k, say: '' }, scope: scopeOf(s) }, 'main', 20000)
    if (S().op?.id === id) S().set({ op: { id, A, B, result: a.matrix } })
  } catch (e) { if (S().op?.id === id) S().set({ op: { id, A, B, error: e instanceof Error ? e.message || 'Stopped' : String(e) } }) }
}
/** M+ and M- keep an independent memory in the variable M. */
export async function memory(op: '+' | '-' | 'clear') {
  const s = S()
  if (op === 'clear') { s.edit(d => ({ vars: Object.fromEntries(Object.entries(d.vars).filter(([k]) => k !== 'M')) })); s.say('Memory cleared'); return }
  const r = await guard('Calculating', () => compute({ t: 'eval', src: `(${s.vars.M ?? '0'}) ${op} (${s.ans})`, scope: scopeOf(s) }), m => s.say(m, true))
  if (r) { s.edit(d => ({ vars: { ...d.vars, M: r.store } })); s.say(`M = ${(r.approx ?? r.main).text}`) }
}
export async function copy(text: string) { try { await navigator.clipboard.writeText(text); S().say('Copied') } catch { S().say('The browser did not allow copying', true) } }
