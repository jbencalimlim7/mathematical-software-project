import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { parse } from '../engine/parser'
import { toText } from '../engine/print'
import { DEFAULT_SETTINGS, type Result, type Scope, type Settings } from '../engine/evaluate'
import type { OpResult } from '../engine/linalg/index'
import type { Answer } from '../nl/run'
import type { CasAnswer, SolverId } from '../engine/cas'
import type { BenchId, NumAnswer, TopicId } from '../engine/numerical/types'
import type { Obj } from '../engine/geometry'
import type { Notebook } from '../notes/types'
import type { Machine } from '../engine/automata/machine'
import { type Column, lists, SAMPLES } from './data'
import { migrate } from './migrate'
import { RAIL } from './pages'

import type { Net } from '../engine/graphs/graph'
export type Workspace = 'home' | 'cas' | 'calculator' | 'graph' | 'graph3d' | 'matrix' | 'stats' | 'geometry' | 'programs' | 'mathbox' | 'numerical' | 'automata' | 'optimize' | 'networks' | 'charts' | 'features' | 'notebook' | BenchId
export interface Entry {
  id: number
  /** What was typed: LaTeX from the textbook editor, or text. */
  src: string
  /** The words, when the entry came from natural language. */
  words?: string
  say?: string
  result?: Result
  error?: string
  steps?: Answer['steps']
  graph?: Answer['graph']
}
export type LineStyle = 'solid' | 'dashed' | 'dotted'
export interface GraphItem { id: number; src: string; color: number; visible: boolean; width: number; style: LineStyle; label: string; range: [string, string]; fill?: number; /** Second parameter of a surface. */ range2?: [string, string] }
export interface Slider { value: number; min: number; max: number; step: number; play: boolean; speed: number }
export interface GraphOptions {
  grid: boolean; minor: boolean; axes: boolean; numbers: boolean; polar: boolean; logX: boolean; logY: boolean; pi: boolean; xLabel: string; yLabel: string; square: boolean; points: boolean
  wire: boolean; contours: boolean; colorBy: 'height' | 'solid'; opacity: number; heat: boolean; intersect: boolean
  /** The 3D box: x, y and z limits. With autoZ the z limits follow the surfaces. */
  range3: [number, number, number, number, number, number]; autoZ: boolean; equal3: boolean; slice: 'off' | 'x' | 'y' | 'z'; sliceAt: number
}
export const DEFAULT_GRAPH: GraphOptions = { grid: true, minor: true, axes: true, numbers: true, polar: false, logX: false, logY: false, pi: false, xLabel: 'x', yLabel: 'y', square: true, points: true, wire: true, contours: false, colorBy: 'height', opacity: 1, heat: true, intersect: true, range3: [-5, 5, -5, 5, -5, 5], autoZ: true, equal3: false, slice: 'off', sliceAt: 0 }
export const OPTIONS3 = ['wire', 'contours', 'colorBy', 'opacity', 'intersect', 'range3', 'autoZ', 'equal3', 'slice', 'sliceAt'] as const
export type Mat = string[][]
/** A saved program of the Programs page. */
export interface Script { name: string; src: string; /** Written in the Python style. Programs saved before that have no mark. */ py?: boolean }
interface Data { figure: Obj[]; programs: Script[]; machines: Machine[]; graphs: Net[]; vars: Record<string, string>; fns: Scope['fns']; mats: Record<string, Mat>; items: GraphItem[]; items3: GraphItem[]; sliders: Record<string, Slider>; data: Column[]; notes: Notebook[] }
export interface State extends Data {
  workspace: Workspace; /** What the side bar shows. */ rail: Workspace[]; theme: 'dark' | 'light'; settings: Settings
  ans: string; preAns: string; history: Entry[]; nextId: number; decimalFirst: boolean
  opts: GraphOptions; view: [number, number, number, number]; selected: number | null; selected3: number | null; shade: { f: string; g: string; a: string; b: string } | null
  matrix: string; matrixB: string; op: { id: string; result?: OpResult; error?: string; busy?: boolean; A: string; B?: string } | null
  past: Data[]; future: Data[]
  busy: string | null; toast: { text: string; bad?: boolean; key: number } | null; palette: boolean; /** The guide is open at the section whose title starts with this text. */ guide: string | null; keyboard: boolean; tool: string; side: number
  /** The last question to the Computer Algebra System. `asked` is what was filled in then. */
  cas: { id: SolverId; asked: string; answer?: CasAnswer; error?: string; busy?: boolean } | null
  /** The last question of the Numerical page or the Optimization page. */
  numerical: { topic: TopicId; asked: string; answer?: NumAnswer; error?: string; busy?: boolean; /** It follows a slider. */ live?: boolean } | null
  /** What is filled in on the pages with forms, such as Statistics and the Computer Algebra System. */
  form: Record<string, string>
  set: (p: Partial<State>) => void
  /** Changes shared mathematical objects, and remembers the previous state for undo. Quick edits with the same tag, such as typing in one cell, are one step. */
  edit: (f: (d: Data) => Partial<Data>, tag?: string) => void
  undo: () => void
  redo: () => void
  setting: (p: Partial<Settings>) => void
  option: (p: Partial<GraphOptions>) => void
  addItems: (src: string[], three?: boolean) => number[]
  fill: (p: Record<string, string>) => void
  push: (e: Omit<Entry, 'id'>) => void
  define: (r: Result) => void
  say: (text: string, bad?: boolean) => void
}
const pick = (s: State): Data => ({ figure: s.figure, programs: s.programs, machines: s.machines, graphs: s.graphs, vars: s.vars, fns: s.fns, mats: s.mats, items: s.items, items3: s.items3, sliders: s.sliders, data: s.data, notes: s.notes })
export const matText = (m: Mat) => `[${m.map(r => r.map(c => c.trim() || '0').join(', ')).join('; ')}]`
export const toMat = (text: string): Mat | null => { const e = parse(text); return e.k === 'mat' ? e.rows.map(r => r.map(toText)) : null }
const without = <T,>(o: Record<string, T>, k: string) => Object.fromEntries(Object.entries(o).filter(([n]) => n !== k)) as Record<string, T>

let last: { tag?: string; at: number } = { at: 0 }

export const useStore = create<State>()(persist((set, get) => ({
  workspace: 'home', rail: RAIL, theme: 'dark', settings: { ...DEFAULT_SETTINGS },
  figure: [], programs: [], machines: [], graphs: [], vars: {}, fns: {}, mats: { A: [['2', '1'], ['1', '3']], B: [['1'], ['2']] }, items: [], items3: [], sliders: {}, data: SAMPLES[0].columns, notes: [],
  ans: '0', preAns: '0', history: [], nextId: 1, decimalFirst: false,
  opts: { ...DEFAULT_GRAPH }, view: [-10, 10, -7, 7], selected: null, selected3: null, shade: null,
  matrix: 'A', matrixB: 'B', op: null, cas: null, numerical: null, past: [], future: [],
  busy: null, toast: null, palette: false, guide: null, keyboard: typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches, tool: 'variables', side: 380, form: {},
  set: p => set(p),
  edit: (f, tag) => set(s => { const d = pick(s), same = !!tag && tag === last.tag && Date.now() - last.at < 1500; last = { tag, at: Date.now() }; if (same) return f(d); return { ...f(d), past: [...s.past.slice(-60), d], future: [] } }),
  undo: () => set(s => { const d = s.past[s.past.length - 1]; return d ? { ...d, past: s.past.slice(0, -1), future: [...s.future, pick(s)] } : {} }),
  redo: () => set(s => { const d = s.future[s.future.length - 1]; return d ? { ...d, future: s.future.slice(0, -1), past: [...s.past, pick(s)] } : {} }),
  setting: p => set(s => ({ settings: { ...s.settings, ...p } })),
  option: p => set(s => ({ opts: { ...s.opts, ...p } })),
  fill: p => set(s => ({ form: { ...s.form, ...p } })),
  addItems: (src, three = false) => {
    const ids: number[] = []
    get().edit(d => {
      const old = three ? d.items3 : d.items, items = old.filter(i => i.src.trim())
      for (const t of src) {
        const same = items.find(i => i.src === t)
        if (same) { ids.push(same.id); continue }
        const id = Math.max(0, ...items.map(i => i.id), ...old.map(i => i.id)) + 1, used = new Set(items.map(i => i.color))
        items.push({ id, src: t, color: [0, 1, 2, 3, 4, 5, 6, 7].find(c => !used.has(c)) ?? id % 8, visible: true, width: 2.5, style: 'solid', label: '', range: ['0', '2pi'] })
        ids.push(id)
      }
      return three ? { items3: items } : { items }
    })
    return ids
  },
  push: e => set(s => ({ history: [...s.history.slice(-199), { ...e, id: s.nextId }], nextId: s.nextId + 1 })),
  define: r => {
    if (r.kind !== 'definition' && r.kind !== 'relation') set(s => ({ ans: r.store, preAns: s.ans }))
    const a = r.assign
    if (!a) return
    const m = a.params ? null : toMat(a.text)
    get().edit(d => a.params ? { fns: { ...d.fns, [a.name]: { params: a.params, body: a.text } }, vars: without(d.vars, a.name), mats: without(d.mats, a.name) }
      : m ? { mats: { ...d.mats, [a.name]: m }, vars: without(d.vars, a.name), fns: without(d.fns, a.name) }
        : { vars: { ...d.vars, [a.name]: a.text }, mats: without(d.mats, a.name), fns: without(d.fns, a.name) })
  },
  say: (text, bad) => set({ toast: { text, bad, key: Date.now() } }),
}), {
  // The app's first name. Changing this key would lose everyone's saved work.
  name: 'masapp', version: 1,
  // The address holds the workspace, so that two windows can show different ones.
  partialize: ({ rail, figure, programs, machines, graphs, theme, settings, vars, fns, mats, items, items3, data, form, sliders, ans, preAns, history, nextId, decimalFirst, opts, view, matrix, matrixB, tool, side, keyboard }) => ({
    rail, figure, programs, machines, graphs, theme, settings, vars, fns, mats, items, items3, data, form, sliders: Object.fromEntries(Object.entries(sliders).map(([k, v]) => [k, { ...v, play: false }])), ans, preAns, history: history.slice(-100), nextId, decimalFirst, opts, view, matrix, matrixB, tool, side, keyboard,
  }),
  merge: (saved, now) => { const { workspace: _, ...p } = migrate((saved ?? {}) as Partial<State>); return { ...now, ...p, opts: { ...now.opts, ...p.opts }, settings: { ...now.settings, ...p.settings } } },
}))
/** Columns of the data table, unless their name already means something else. */
const columns = (s: State) => Object.fromEntries(Object.entries(lists(s.data)).filter(([k]) => !(k in s.fns)))
/** The engine's view of the session. Matrices are ordinary variables there. */
export function scopeOf(s: State = useStore.getState()): Scope {
  const mats = Object.fromEntries(Object.entries(s.mats).map(([k, m]) => [k, matText(m)]))
  return { vars: { ...columns(s), ...s.vars, ...mats, Ans: s.ans, PreAns: s.preAns }, fns: s.fns, settings: s.settings }
}
export const sliderValues = (s: Record<string, Slider>) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.value]))
