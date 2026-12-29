
import type { CasFields } from './cas'
import { homeOf } from './numerical'
import { spaceOf } from './pages'
import { asksIn } from '../engine/script'
import { SAMPLES as PROGRAMS } from '../ui/samples'
import { itemLatex } from '../graph/text'
import { type Block, type GraphLine, newId, type PageState, type Part } from '../notes/types'
import { takeAlong } from './notes'
import { fieldLatex, toText } from '../engine/print'
import { parse } from '../engine/parser'
import { DEFAULT_GRAPH, type Entry, matText, scopeOf, sliderValues, type State, useStore, type Workspace } from './store'
import type { Machine } from '../engine/automata/machine'
import type { Net } from '../engine/graphs/graph'
import type { Obj } from '../engine/geometry'
import type { Fields } from '../engine/numerical/topics'

/** The answer of a page as blocks of a notebook that can be worked out again. Null for pages that are saved as a copy. */
const S = useStore.getState
const seed = '1'
export const ofEntry = (e: Entry): Block => ({ id: newId(), k: 'calc', src: e.result && (e.words || !/\\/.test(e.src)) ? fieldLatex(e.result.input.latex.replace(':=', '=')) : e.src, seed, ...takeAlong(e.result?.input.text ?? e.src) })
const plain = (t: string) => { try { return toText(parse(t)) } catch { return t } }
const all = (f: Record<string, string | undefined>) => Object.values(f).flatMap(v => (v ?? '').split('\n').map(plain)).join('\n')
/** What the 2D graph shows, with the values of its sliders. */
function graph(s: State): Block | null {
  const items = s.items.filter(i => i.visible && i.src.trim())
  if (!items.length) return null
  const scope = scopeOf(s), more = takeAlong(items.map(i => [i.src, plain(i.src), ...i.range].join('\n')).join('\n')), slid = Object.fromEntries(Object.entries(sliderValues(s.sliders)).filter(([k]) => !(k in scope.vars) && items.some(i => new RegExp(`(?<![A-Za-z])${k}(?![A-Za-z(])`).test(plain(i.src)))).map(([k, v]) => [k, String(v)]))
  return { id: newId(), k: 'graph', title: '', lines: items.map((i): GraphLine => ({ src: i.src, color: i.color, width: i.width, style: i.style, label: i.label, range: i.range })), view: s.view.map(v => String(+v.toPrecision(6))) as [string, string, string, string], square: s.opts.square, logX: s.opts.logX, logY: s.opts.logY, polar: s.opts.polar, pi: s.opts.pi, names: [s.opts.xLabel, s.opts.yLabel], ...more, ...((more.given || Object.keys(slid).length) && { given: { vars: { ...more.given?.vars, ...slid }, fns: more.given?.fns ?? {} } }) }
}
/** Blocks for the page that is open. A text says why there is nothing to add, and null asks for a copy of the page. */
export function blocksHere(): Block[] | string | null {
  const s = S(), w = s.workspace, none = 'There is no answer on this page yet. Work one out first.'
  if (w === 'calculator') { const e = [...s.history].reverse().find(q => q.result); return e ? [ofEntry(e)] : none }
  if (w === 'cas') { const c = s.cas; if (!c?.answer || c.busy) return none; const q = JSON.parse(c.asked) as CasFields; return [{ id: newId(), k: 'cas', solver: c.id, fields: q, ...takeAlong(all(q)) }] }
  if (w === 'matrix') { const o = s.op, r = o?.result; if (!o || !r) return none; const text = (n: string) => (s.mats[n] ? matText(s.mats[n]) : n); return [{ id: newId(), k: 'matrix', op: o.id, A: text(o.A), ...(o.B && s.mats[o.B] && { B: text(o.B) }), ...takeAlong([o.A, o.B ?? ''].map(text).join('\n')) }] }
  if (w === 'graph') { const g = graph(s); return g ? [g] : 'There is no graph on this page yet.' }
  if (w === 'programs') { const p = s.programs.find(q => q.name === s.form.prog) ?? s.programs[0] ?? { ...PROGRAMS[0], py: true }; if (!p.src.trim()) return 'The program is empty.'; return [{ id: newId(), k: 'program', name: p.name, src: p.src, py: !!p.py, inputs: Object.fromEntries(asksIn(p.src, !!p.py).map(a => [a.name, s.form[`in ${p.name} ${a.name}`] ?? a.or])), seed, ...takeAlong(p.src) }] }
  const n = s.numerical
  if (w === 'numerical' || w === 'optimize' || !COPIED.includes(w)) { const h = n && homeOf(n.topic); if (!n?.answer || n.busy || !h || !(h.workspace === w || (w === 'optimize' && n.topic === 'optimum'))) return none; const q = JSON.parse(n.asked) as Fields; return [{ id: newId(), k: 'result', topic: n.topic, fields: q, ...takeAlong(all(q)) }] }
  return null
}
/** Pages that are saved as a copy of what they show. */
export const COPIED: Workspace[] = ['stats', 'geometry', 'networks', 'automata', 'mathbox', 'charts', 'graph3d']
const own = (k: string) => /^(num\.|cas\b|auto\.|net\.|chart\.|pic\.|in |note|prog$|opt$)/.exec(k)?.[1]
/** What a page needs to show the same again. */
export function stateOf(w: Workspace): PageState {
  const s = S(), part = (p: (k: string) => boolean) => Object.fromEntries(Object.entries(s.form).filter(([k]) => p(k)))
  if (w === 'geometry') return { figure: s.figure }
  if (w === 'networks') { const g = s.graphs.find(q => q.name === s.form['net.name']) ?? s.graphs[0]; return { form: part(k => own(k) === 'net.'), ...(g && { graph: g }) } }
  if (w === 'automata') { const m = s.machines.find(q => q.name === s.form['auto.name']) ?? s.machines[0]; return { form: part(k => own(k) === 'auto.'), ...(m && { machine: m }) } }
  if (w === 'charts') return { form: part(k => own(k) === 'chart.'), data: s.data }
  if (w === 'graph3d') return { items: s.items3, range: s.opts.range3 }
  return { form: part(k => !own(k)), ...(w === 'stats' && { data: s.data }) }
}
/** More to say about a page than its picture shows. */
export const before = (w: Workspace): Part[] => (w === 'graph3d' ? S().items3.filter(i => i.visible && i.src.trim()).map((i): Part => { let tex = i.src; try { tex = itemLatex(i.src, scopeOf()) } catch { /* as it was typed */ } return { t: 'tex', tex } }) : [])

// ---------------------------------------------------------- opening again
type Any = Record<string, unknown>
const is = (v: unknown): v is Any => typeof v === 'object' && v !== null && !Array.isArray(v), num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v), str = (v: unknown): v is string => typeof v === 'string', opt = (v: unknown, f: (v: unknown) => boolean) => v === undefined || f(v), every = (v: unknown, f: (v: Any) => boolean) => Array.isArray(v) && v.length <= 5000 && v.every(q => is(q) && f(q))
const node = (n: Any) => num(n.id) && str(n.name) && num(n.x) && num(n.y)
const okMachine = (m: unknown): m is Machine => { if (!is(m) || !str(m.name) || !['fa', 'pda', 'tm'].includes(m.kind as string) || !every(m.states, node)) return false; const ids = new Set((m.states as Any[]).map(q => q.id)); return every(m.rules, r => ids.has(r.from) && ids.has(r.to) && str(r.read) && [r.pop, r.push, r.write].every(q => opt(q, str)) && opt(r.move, v => ['L', 'R', 'S'].includes(v as string))) }
const okNet = (g: unknown): g is Net => { if (!is(g) || !str(g.name) || typeof g.directed !== 'boolean' || typeof g.weighted !== 'boolean' || !every(g.nodes, node)) return false; const ids = new Set((g.nodes as Any[]).map(q => q.id)); return every(g.edges, e => num(e.id) && num(e.w) && ids.has(e.from) && ids.has(e.to)) }
const KINDS = 'point on midpoint meet corner segment line ray vector side distance perpendicular parallel bisector anglebisector circle radius circle3 tangent polygon regular angle reflect rotate translate dilate locus'.split(' ')
const okFigure = (f: unknown): f is Obj[] => { const seen = new Set<unknown>(); return every(f, o => { const ok = num(o.id) && KINDS.includes(o.kind as string) && str(o.name) && num(o.color) && Array.isArray(o.of) && o.of.every(q => seen.has(q)) && opt(o.v, v => Array.isArray(v) && v.every(num)) && opt(o.hide, v => typeof v === 'boolean') && opt(o.label, v => ['name', 'value', 'both', 'none'].includes(v as string)); seen.add(o.id); return ok }) }
const pair = (v: unknown) => Array.isArray(v) && v.length === 2 && v.every(str)
const okItems = (l: unknown): l is State['items3'] => every(l, i => num(i.id) && str(i.src) && num(i.color) && typeof i.visible === 'boolean' && num(i.width) && ['solid', 'dashed', 'dotted'].includes(i.style as string) && str(i.label) && pair(i.range) && opt(i.range2, pair) && opt(i.fill, num))
const okData = (d: unknown): d is State['data'] => Array.isArray(d) && d.length <= 30 && every(d, c => str(c.name) && Array.isArray(c.cells) && c.cells.length <= 5000 && c.cells.every(str))
/** Opens the page of a saved copy as it was then. The state can come from a file, so its shape is checked first. */
export function openCopy(w: Workspace, st: PageState) {
  const s = S(), form = { ...st.form }, free = (n: string, l: { name: string }[]) => { let t = n; for (let i = 2; l.some(q => q.name === t); i++) t = `${n} ${i}`; return t }
  if (okData(st.data)) { const data = st.data; s.edit(() => ({ data })) }
  if (w === 'geometry' && okFigure(st.figure)) { const figure = st.figure; s.edit(() => ({ figure })) }
  if (w === 'networks' && okNet(st.graph)) { const g = st.graph, old = s.graphs.find(q => JSON.stringify(q) === JSON.stringify(g)), name = old?.name ?? free(g.name, s.graphs); if (!old) s.edit(d => ({ graphs: [...d.graphs, { ...g, name }] })); form['net.name'] = name }
  if (w === 'automata' && okMachine(st.machine)) { const m = st.machine, old = s.machines.find(q => JSON.stringify(q) === JSON.stringify(m)), name = old?.name ?? free(m.name, s.machines); if (!old) s.edit(d => ({ machines: [...d.machines, { ...m, name }] })); form['auto.name'] = name }
  if (w === 'graph3d' && okItems(st.items)) { const items3 = st.items, r = st.range; s.edit(() => ({ items3 })); if (Array.isArray(r) && r.length === 6 && r.every(num)) s.option({ range3: r as typeof DEFAULT_GRAPH.range3 }) }
  if (Object.keys(form).length) s.fill(form)
  s.set({ workspace: w })
}
export const placeOf = (w: Workspace) => spaceOf(w).title

