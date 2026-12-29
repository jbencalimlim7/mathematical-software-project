import { create } from 'zustand'
import type { Picture } from '../graph/picture'
import { fieldsOf, only, plan, type Step, tablesAbove, used } from '../notes/plan'
import { type Block, type Given, newId, type Notebook, type Out, type Part, runs, type Was } from '../notes/types'
import { DEFAULT_SETTINGS } from '../engine/evaluate'
import { Cancelled, compute } from './client'
import { scopeOf, useStore } from './store'

/**
 * Notebooks are part of the session, so undo works for them, but they are kept in the browser's database:
 * pictures and answers would fill the small storage that the rest of the session uses.
 */
interface Outs { ready: boolean; /** The browser keeps notebooks. */ kept: boolean; outs: Record<string, Out>; was: Record<string, Was>; now: string | null; /** Slow blocks that were asked to run. */ wanted: string[] }
export const useOuts = create<Outs>(() => ({ ready: false, kept: true, outs: {}, was: {}, now: null, wanted: [] }))
const S = () => useStore.getState()

const NAME = 'ultramath', STORE = 'notes'
let db: Promise<IDBDatabase> | null = null
const open = () => (db ??= new Promise((ok, no) => { const r = indexedDB.open(NAME, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked')) }))
const ask = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T> => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction(STORE, mode), r = f(t.objectStore(STORE)); t.oncomplete = () => ok(r.result as T); t.onerror = t.onabort = () => no(t.error) }) }
const read = <T>(k: string) => ask<T | undefined>('readonly', s => s.get(k)), write = (k: string, v: unknown) => ask('readwrite', s => s.put(v, k))

const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('ultramath-notes') : null
let saved: Notebook[] | null = null, savedOuts: Record<string, Out> | null = null, timer = 0
/** Takes over what is stored. Undo steps from before keep the notebooks, which they did not know. */
async function load(fresh: boolean) {
  const [notes, outs] = await Promise.all([read<Notebook[]>('all'), read<{ outs: Record<string, Out>; was: Record<string, Was> }>('outs')])
  const early = fresh ? S().notes : []
  saved = [...(notes ?? []), ...early.filter(n => !notes?.some(q => q.id === n.id))]
  useOuts.setState(s => ({ outs: { ...(outs?.outs ?? {}), ...(fresh ? s.outs : {}) }, was: outs?.was ?? {} })); savedOuts = useOuts.getState().outs
  useStore.setState(s => ({ notes: saved!, past: fresh ? s.past.map(p => ({ ...p, notes: saved! })) : [], future: [] }))
}
async function flush() {
  const notes = S().notes, { outs, was } = useOuts.getState()
  try {
    if (notes !== saved) { saved = notes; await write('all', notes); channel?.postMessage('notes') }
    if (outs !== savedOuts) { savedOuts = outs; const ids = new Set(notes.flatMap(n => n.blocks.map(b => b.id))), keep = Object.fromEntries(Object.entries(outs).filter(([k]) => ids.has(k))); await write('outs', { outs: keep, was: Object.fromEntries(Object.entries(was).filter(([k]) => ids.has(k))) }) }
  } catch { useOuts.setState({ kept: false }) }
}
let ready: Promise<void> | null = null
export function startNotes(): Promise<void> {
  return (ready ??= (async () => {
    try { await load(true) } catch { useOuts.setState({ kept: false }) }
    useOuts.setState({ ready: true })
    const later = () => { clearTimeout(timer); timer = window.setTimeout(() => void flush(), 350) }
    useStore.subscribe((s, o) => { if (s.notes !== o.notes && s.notes !== saved) later() }); useOuts.subscribe((s, o) => { if (s.outs !== o.outs && s.outs !== savedOuts) later() })
    if (S().notes !== saved) later()
    addEventListener('pagehide', () => { clearTimeout(timer); void flush() })
    if (channel) channel.onmessage = () => { clearTimeout(timer); void load(false).catch(() => {}) }
  })())
}

// ---------------------------------------------------------------- editing
export const fresh = (title = 'My notebook'): Notebook => ({ id: newId(), title, by: '', made: new Date().toISOString(), settings: { ...DEFAULT_SETTINGS, ...S().settings }, auto: true, blocks: [] })
export const current = (): Notebook | undefined => { const { notes, form } = S(); return notes.find(n => n.id === form.note) ?? notes[0] }
export const edit = (id: string, f: (n: Notebook) => Notebook, tag?: string) => S().edit(d => ({ notes: d.notes.map(n => (n.id === id ? f(n) : n)) }), tag && `note ${id} ${tag}`)
export function add(n: Notebook) { S().edit(d => ({ notes: [...d.notes, n] })); S().fill({ note: n.id }) }
/** Puts blocks at the end of the open notebook, or after one of its blocks. */
export function put(blocks: Block[], after?: string) {
  let n = current()
  if (!n) { n = fresh(); add(n) }
  const id = n.id
  edit(id, q => { const i = after === undefined ? q.blocks.length : after === '' ? 0 : q.blocks.findIndex(b => b.id === after) + 1; return { ...q, blocks: [...q.blocks.slice(0, i), ...blocks, ...q.blocks.slice(i)] } })
}
/** The values that a text uses now, to take along into a notebook. */
export function takeAlong(text: string): { given?: Given; settings?: Notebook['settings'] } {
  const { vars, fns, settings } = scopeOf(), all = { vars: Object.fromEntries(Object.entries(vars).filter(([k]) => /Ans/.test(k) ? new RegExp(`\\b${k}\\b`).test(text) : true)), fns }, names = used(text, all), nb = current(), same = !nb || JSON.stringify(nb.settings) === JSON.stringify(settings)
  return { ...(names.length && { given: only(all, names) }), ...(!same && { settings: { ...settings } }) }
}
export async function addBlock(b: Block, ask = true) {
  await startNotes()
  put([b])
  if (runs(b) && ask) useOuts.setState(s => ({ wanted: [...s.wanted, b.id] }))
}
export async function addPicture(title: string, picture: Picture) { await addPage(title, [{ t: 'picture', title, picture }], [], {}) }
export async function addPage(title: string, parts: Part[], inputs: [string, string][], state: Record<string, unknown>) { await addBlock({ id: newId(), k: 'page', from: S().workspace, title, when: new Date().toISOString(), inputs, parts, state }) }

// ---------------------------------------------------------------- running
export const SLOW = 1500
/** The next block to work out: what is quick, and what was asked for. */
export function due(steps: Step[], nb: Notebook, o: Outs): Step | undefined {
  // What was asked for can need slow blocks above it
  const last = steps.reduce((m, s, i) => (s.waits && o.wanted.includes(s.block.id) ? i : m), -1)
  return steps.find((s, i) => (s.state === 'missing' || s.state === 'old') && !s.waits && (i < last || o.wanted.includes(s.block.id) || (nb.auto && (o.outs[s.block.id]?.ms ?? o.was[s.block.id]?.ms ?? 0) < SLOW)))
}
export async function runStep(nb: Notebook, s: Step): Promise<void> {
  const b = s.block, scope = s.scope!, at = performance.now()
  if (!runs(b)) return
  useOuts.setState({ now: b.id }); S().set({ busy: 'Working out the notebook' })
  let out: Partial<Out> = {}, stopped = false
  try {
    if (b.k === 'calc') out = { result: await compute({ t: 'eval', src: b.src, scope, seed: b.seed }) }
    else if (b.k === 'result') out = { answer: await compute({ t: 'numerical', q: { topic: b.topic, fields: fieldsOf(b, tablesAbove(nb, b.id)) }, scope }, 'main', 60000) }
    else if (b.k === 'cas') out = { cas: await compute({ t: 'cas', q: { id: b.solver, f: '', ...b.fields }, scope }) }
    else if (b.k === 'matrix') out = { matrix: (await compute({ t: 'intent', intent: { op: 'matrix', id: b.op, A: b.A, B: b.B, k: b.n, say: '' }, scope }, 'main', 20000)).matrix }
    else out = { run: await compute({ t: 'program', src: b.src, py: b.py, inputs: b.inputs, scope, seed: b.seed }, 'main', 30000) }
  } catch (e) { if (e instanceof Cancelled) stopped = true; else out = { error: e instanceof Error ? e.message : String(e) } }
  S().set({ busy: null })
  // A block that was stopped waits until it is asked for again
  const ms = Math.round(performance.now() - at)
  useOuts.setState(o => ({ now: null, wanted: o.wanted.filter(i => i !== b.id), outs: stopped ? (o.outs[b.id] ? { ...o.outs, [b.id]: { ...o.outs[b.id], ms: SLOW } } : o.outs) : { ...o.outs, [b.id]: { key: s.key, ms, ...out } }, was: stopped ? { ...o.was, [b.id]: { answer: o.was[b.id]?.answer ?? '', ms: Math.max(ms, SLOW) } } : o.was }))
}
export function runAgain(ids: string[]) { useOuts.setState(o => ({ wanted: [...new Set([...o.wanted, ...ids])], outs: Object.fromEntries(Object.entries(o.outs).map(([k, v]) => [k, ids.includes(k) ? { ...v, key: '' } : v])) })) }
export { plan }
