import { DEFAULT_SETTINGS, type Settings } from '../engine/evaluate'
import { MathError } from '../engine/errors'
import { OPS } from '../engine/linalg/index'
import { TOPICS } from '../engine/numerical/topics'
import { PLANS } from '../engine/optimize/topics'
import { BENCHES } from '../engine/workbenches'
import type { Picture, Shape } from '../graph/picture'
import { SOLVERS } from '../state/cas'
import { SPACES } from '../state/pages'
import { type Block, type Given, type GraphLine, newId, type Notebook, type Out, type PageState, type Part, runs, type Was } from './types'
import { short } from './plan'

/** A notebook as a file. It is read with care, because it can come from anyone: only what is known is kept. */
export const KIND = 'ultramath-notebook', VERSION = 1, MOST = 60e6
export function writeFile(nb: Notebook, outs: Record<string, Out>, was: Record<string, Was> = {}): string {
  const results = Object.fromEntries(nb.blocks.filter(runs).flatMap(b => { const o = outs[b.id]; return o ? [[b.id, { answer: short(o), ms: o.ms }]] : was[b.id] ? [[b.id, was[b.id]]] : [] }))
  return JSON.stringify({ format: KIND, version: VERSION, saved: new Date().toISOString(), notebook: { ...nb, id: undefined }, results }, null, 1)
}
type Any = Record<string, unknown>
const isObj = (v: unknown): v is Any => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown, most = 2e6) => (typeof v === 'string' ? v.slice(0, most) : ''), num = (v: unknown, lo: number, hi: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : or), pick = <T extends string>(v: unknown, l: readonly T[], or: T): T => (l.includes(v as T) ? v as T : or), arr = (v: unknown, most: number) => (Array.isArray(v) ? v.slice(0, most) : [])
const NAME = /^[A-Za-z]\w*$/, safe = (k: string) => !/^(?:__proto__|constructor|prototype)$/.test(k)
const texts = (v: unknown, ok: (k: string) => boolean = safe): Record<string, string> => (isObj(v) ? Object.fromEntries(Object.entries(v).filter(([k, x]) => safe(k) && ok(k) && typeof x === 'string').slice(0, 2000).map(([k, x]) => [k, text(x)])) : {})
function settings(v: unknown): Settings { const s = isObj(v) ? v : {}, d = DEFAULT_SETTINGS; return { angle: pick(s.angle, ['rad', 'deg', 'grad'], d.angle), digits: Math.round(num(s.digits, 1, 200, d.digits)), notation: pick(s.notation, ['norm', 'fix', 'sci', 'eng'], d.notation), places: Math.round(num(s.places, 0, 50, d.places)), complexForm: pick(s.complexForm, ['rect', 'polar'], d.complexForm) } }
function given(v: unknown): Given { const g = isObj(v) ? v : {}; return { vars: texts(g.vars, k => NAME.test(k)), fns: isObj(g.fns) ? Object.fromEntries(Object.entries(g.fns).filter(([k, f]) => safe(k) && NAME.test(k) && isObj(f) && typeof f.body === 'string').map(([k, f]) => [k, { params: arr((f as Any).params, 20).filter((p): p is string => typeof p === 'string' && NAME.test(p)), body: text((f as Any).body) }])) : {} } }
const COLOR = /^#[0-9a-f]{6}$/i, color = (v: unknown) => (typeof v === 'string' && COLOR.test(v) ? v : undefined), n = (v: unknown) => num(v, -1e6, 1e6, 0), part1 = (v: unknown) => (v === undefined ? undefined : num(v, 0, 1, 1))
/** Only drawing commands, colors and pictures that the page itself has made. */
export function picture(v: unknown): Picture | null {
  if (!isObj(v)) return null
  const items = arr(v.items, 60000).flatMap((s): Shape[] => {
    if (!isObj(s)) return []
    switch (s.t) {
      case 'path': return typeof s.d === 'string' && /^[MLCZ\d\s.\-e]*$/.test(s.d) ? [{ t: 'path', d: s.d, ...(color(s.fill) && { fill: color(s.fill), fo: part1(s.fo) }), ...(s.even === true && { even: true }), ...(color(s.stroke) && { stroke: color(s.stroke), so: part1(s.so), sw: num(s.sw, 0, 200, 1), dash: arr(s.dash, 12).map(x => num(x, 0, 1000, 1)) }), ...(s.flat === true && { flat: true }) }] : []
      case 'text': return typeof s.s === 'string' ? [{ t: 'text', x: n(s.x), y: n(s.y), s: s.s.slice(0, 2000), size: num(s.size, 1, 400, 12), at: pick(s.at, ['start', 'middle', 'end'], 'start'), color: color(s.color) ?? '#000000', o: part1(s.o), ...(s.bold === true && { bold: true }), ...(s.italic === true && { italic: true }), ...(s.mono === true && { mono: true }), ...(s.turn !== undefined && { turn: num(s.turn, -360, 360, 0) }), ...(color(s.halo) && { halo: color(s.halo), hw: num(s.hw, 0, 50, 3) }) }] : []
      case 'image': return typeof s.href === 'string' && /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]*$/.test(s.href) ? [{ t: 'image', x: n(s.x), y: n(s.y), w: n(s.w), h: n(s.h), href: s.href, o: part1(s.o) }] : []
      case 'clip': return [{ t: 'clip', x: n(s.x), y: n(s.y), w: n(s.w), h: n(s.h) }]
      case 'end': return [{ t: 'end' }]
      default: return []
    }
  })
  let open = 0
  const even = items.filter(s => (s.t === 'clip' ? ++open > 0 : s.t === 'end' ? open > 0 && open-- > 0 : true))
  return { w: num(v.w, 1, 2e4, 400), h: num(v.h, 1, 2e4, 300), ...(color(v.bg) && { bg: color(v.bg) }), items: [...even, ...Array.from({ length: open }, (): Shape => ({ t: 'end' }))] }
}
const rows = (v: unknown) => arr(v, 5000).map(r => arr(r, 200).map(c => text(typeof c === 'number' ? String(c) : c, 5000)))
function parts(v: unknown): Part[] {
  return arr(v, 2000).flatMap((p): Part[] => {
    if (!isObj(p)) return []
    switch (p.t) {
      case 'head': case 'text': case 'code': return [{ t: p.t, text: text(p.text, 2e5) }]
      case 'mark': return [{ t: 'mark', src: text(p.src, 2e5) }]
      case 'tex': return [{ t: 'tex', tex: text(p.tex, 2e5), ...(typeof p.name === 'string' && { name: text(p.name, 500) }) }]
      case 'facts': return [{ t: 'facts', rows: rows(p.rows).map(r => [r[0] ?? '', r[1] ?? '']) }]
      case 'table': return [{ t: 'table', ...(typeof p.title === 'string' && { title: text(p.title, 500) }), head: rows([p.head])[0], rows: rows(p.rows), ...(typeof p.note === 'string' && { note: text(p.note, 5000) }) }]
      case 'picture': { const q = picture(p.picture); return q ? [{ t: 'picture', title: text(p.title, 500), picture: q, ...(typeof p.note === 'string' && { note: text(p.note, 5000) }) }] : [] }
      default: return []
    }
  })
}
const TOPIC = new Set([...TOPICS, ...PLANS, ...BENCHES.flatMap(b => b.list)].map(t => t.id as string)), columns = (v: unknown) => arr(v, 200).filter(isObj).map((c, i) => ({ name: text(c.name, 200) || `column${i + 1}`, cells: arr(c.cells, 20000).map(x => text(typeof x === 'number' ? String(x) : x, 5000)) }))
/** Plain data without functions, dates or names that JavaScript itself uses. */
function plain(v: unknown, deep = 0): unknown { return deep > 12 ? null : Array.isArray(v) ? v.slice(0, 20000).map(x => plain(x, deep + 1)) : isObj(v) ? Object.fromEntries(Object.entries(v).filter(([k]) => safe(k)).map(([k, x]) => [k, plain(x, deep + 1)])) : v }
function block(v: unknown, id: string): Block | null {
  if (!isObj(v)) return null
  const more = { id, ...(isObj(v.given) && { given: given(v.given) }), ...(isObj(v.settings) && { settings: settings(v.settings) }) }, seed = text(v.seed, 40) || '1'
  switch (v.k) {
    case 'text': case 'formula': return { id, k: v.k, src: text(v.src) }
    case 'calc': return { ...more, k: 'calc', src: text(v.src), seed }
    case 'data': return { id, k: 'data', name: text(v.name, 80) || 'data', columns: columns(v.columns) }
    case 'graph': { const w = arr(v.view, 4).map(x => text(x, 200)), l = arr(v.lines, 60).filter(isObj).map((q): GraphLine => { const r = arr(q.range, 2); return { src: text(q.src, 1e5), color: Math.round(num(q.color, 0, 7, 0)), width: num(q.width, 0.5, 20, 2.5), style: pick(q.style, ['solid', 'dashed', 'dotted'], 'solid'), label: text(q.label, 200), range: [text(r[0], 200) || '0', text(r[1], 200) || '2pi'] } }), a = arr(v.names, 2)
      return { ...more, k: 'graph', title: text(v.title, 300), lines: l, view: [w[0] || '-10', w[1] || '10', w[2] || '-7', w[3] || '7'], square: v.square === true, logX: v.logX === true, logY: v.logY === true, polar: v.polar === true, pi: v.pi === true, names: [text(a[0], 80) || 'x', text(a[1], 80) || 'y'] } }
    case 'result': return TOPIC.has(v.topic as string) ? { ...more, k: 'result', topic: v.topic as never, fields: texts(v.fields) } : null
    case 'cas': return SOLVERS.some(s => s.id === v.solver) ? { ...more, k: 'cas', solver: v.solver as never, fields: texts(v.fields, k => /^[fgvabnc]$/.test(k)) } : null
    case 'matrix': return OPS.some(o => o.id === v.op) ? { ...more, k: 'matrix', op: v.op as string, A: text(v.A), ...(typeof v.B === 'string' && { B: text(v.B) }), ...(typeof v.n === 'string' && { n: text(v.n, 200) }) } : null
    case 'program': return { ...more, k: 'program', name: text(v.name, 200) || 'Program', src: text(v.src), py: v.py !== false, inputs: texts(v.inputs), seed }
    case 'page': return SPACES.some(s => s.id === v.from) ? { id, k: 'page', from: v.from as never, title: text(v.title, 300), when: text(v.when, 60), inputs: rows(v.inputs).map(r => [r[0] ?? '', r[1] ?? '']), parts: parts(v.parts), state: (isObj(v.state) ? { ...plain(v.state) as PageState, form: texts(v.state.form) } : {}) } : null
    default: return null
  }
}
export function readFile(src: string): { notebook: Notebook; was: Record<string, Was>; left: number } {
  if (src.length > MOST) throw new MathError('This file is too large for a notebook')
  let v: unknown
  try { v = JSON.parse(src) } catch { throw new MathError('This is not a notebook file. Choose a file that was saved from a notebook.') }
  if (!isObj(v) || v.format !== KIND || !isObj(v.notebook)) throw new MathError('This is not a notebook file. Choose a file that was saved from a notebook.')
  if (typeof v.version !== 'number' || v.version > VERSION) throw new MathError('This notebook comes from a newer version of the app. Load the page again, and then open the file.')
  const q = v.notebook, was: Record<string, Was> = {}, saved = isObj(v.results) ? v.results : {}, all = arr(q.blocks, 3000), blocks = all.flatMap(b => { const id = newId(), r = block(b, id), old = isObj(b) && typeof b.id === 'string' && Object.hasOwn(saved, b.id) ? saved[b.id] : null; if (r && isObj(old)) was[id] = { answer: text(old.answer), ms: num(old.ms, 0, 1e9, 0) }; return r ? [r] : [] })
  return { notebook: { id: newId(), title: text(q.title, 300) || 'Notebook', by: text(q.by, 300), made: text(q.made, 60), settings: settings(q.settings), auto: q.auto !== false, blocks }, was, left: all.length - blocks.length }
}
