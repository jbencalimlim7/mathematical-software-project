import { describe, type Described, histogram } from '../engine/describe'
import { MathError } from '../engine/errors'
import { cellNumber, type Column, isText, numbers } from './data'

/** Gets the data table ready for a chart. Nothing here draws, so that it can be tested on its own. */
export type Kind = 'bar' | 'line' | 'area' | 'scatter' | 'bubble' | 'pie' | 'hist' | 'box' | 'heat' | 'cross' | 'pareto' | 'flow'
export const KINDS: { id: Kind; name: string; about: string; use: string }[] = [
  { id: 'bar', name: 'Bars', about: 'Compare amounts between names or groups', use: 'Compare amounts' }, { id: 'line', name: 'Lines', about: 'How something changes, with one line for each column or group', use: 'See a change over time' },
  { id: 'area', name: 'Areas', about: 'How a total changes and what it is made of', use: 'See a change over time' }, { id: 'scatter', name: 'Points', about: 'Do two measurements belong together? With a trend line', use: 'Find a connection' },
  { id: 'bubble', name: 'Bubbles', about: 'Three measurements at once: right, up and size', use: 'Find a connection' }, { id: 'pie', name: 'Shares (ring)', about: 'What part of the whole each name has', use: 'See the parts of a whole' },
  { id: 'hist', name: 'Histogram', about: 'Which values are common and which are rare', use: 'See the spread' }, { id: 'box', name: 'Box plots', about: 'Compare the spread of columns or groups', use: 'See the spread' },
  { id: 'heat', name: 'Correlations', about: 'How strongly each pair of columns moves together, as colors', use: 'Find a connection' }, { id: 'cross', name: 'Heat map', about: 'Amounts for two kinds of names at once, as colors', use: 'Compare amounts' },
  { id: 'pareto', name: 'Pareto', about: 'Which few names make up most of the total', use: 'See the parts of a whole' }, { id: 'flow', name: 'Ups and downs (waterfall)', about: 'How gains and losses add up step by step', use: 'See a change over time' },
]
export type How = 'sum' | 'mean' | 'median' | 'count' | 'max' | 'min'
export const HOWS: [How, string][] = [['sum', 'Add them'], ['mean', 'Average'], ['median', 'Median'], ['count', 'Count the rows'], ['max', 'Highest'], ['min', 'Lowest']]
export type Order = 'data' | 'big' | 'small' | 'name'
export const MOST = 8

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], DAY = 86400000
/** A date such as 2025-03-01, 2025-03, 1 Mar 2025 or Mar 2025, as days since 1970. Orders that differ between countries, as in 3/4/2025, are not read. */
export function cellDate(t: string): number | null {
  const s = t.trim().toLowerCase(), day = (y: number, m: number, d: number) => { const v = Date.UTC(y, m - 1, d), q = new Date(v); return q.getUTCMonth() === m - 1 && q.getUTCDate() === d ? v / DAY : null }, name = (w: string) => MONTHS.indexOf(w.slice(0, 3)) + 1
  let m = /^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2})(?:[t ]\d\d:\d\d.*)?)?$/.exec(s)
  if (m) return +m[2] >= 1 && +m[2] <= 12 ? day(+m[1], +m[2], +(m[3] ?? 1)) : null
  if ((m = /^(?:(\d{1,2})\.?\s+)?([a-z]{3,9})\.?,?\s+(\d{4})$/.exec(s)) && name(m[2])) return day(+m[3], name(m[2]), +(m[1] ?? 1))
  if ((m = /^([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(s)) && name(m[1])) return day(+m[3], name(m[1]), +m[2])
  return null
}
export type Type = 'number' | 'date' | 'words' | 'empty'
export function typeOf(c: Column): Type { const f = c.cells.filter(t => t.trim()); return !f.length ? 'empty' : f.every(t => cellDate(t) !== null) ? 'date' : isText(c) ? 'words' : 'number' }
export const dateText = (d: number, long = true) => { const q = new Date(d * DAY), m = MONTHS[q.getUTCMonth()]; return `${long ? `${q.getUTCDate()} ` : ''}${m[0].toUpperCase()}${m.slice(1)} ${q.getUTCFullYear()}` }
/** Marks for an axis of dates, at days, months or years. */
export function dateTicks(a: number, b: number, most: number): { v: number; t: string }[] {
  const span = b - a, out: { v: number; t: string }[] = [], need = span / Math.max(1, most)
  if (need <= 14) { const s = [1, 2, 7, 14].find(q => q >= need) ?? 14; for (let v = Math.ceil(a / s) * s; v <= b; v += s) { const q = new Date(v * DAY); out.push({ v, t: `${q.getUTCDate()} ${MONTHS[q.getUTCMonth()].replace(/^./, c => c.toUpperCase())}` }) } return out }
  const s = [1, 2, 3, 6, 12, 24, 60, 120, 240, 600, 1200].find(q => q * 30.44 >= need) ?? 1200, q = new Date(a * DAY)
  for (let m = Math.floor((q.getUTCFullYear() * 12 + q.getUTCMonth()) / s) * s; ; m += s) { const v = Date.UTC(Math.floor(m / 12), m % 12, 1) / DAY; if (v > b) break; if (v >= a) out.push({ v, t: s >= 12 ? String(Math.floor(m / 12)) : dateText(v, false) }) }
  return out
}
export function combine(v: number[], how: How): number | null {
  if (how === 'count') return v.length
  if (!v.length) return null
  if (how === 'sum') return v.reduce((a, b) => a + b, 0)
  if (how === 'mean') return v.reduce((a, b) => a + b, 0) / v.length
  if (how === 'max' || how === 'min') return v.reduce((a, b) => (how === 'max' ? Math.max(a, b) : Math.min(a, b)))
  const s = [...v].sort((a, b) => a - b), k = s.length >> 1
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2
}
export interface Series { name: string; values: (number | null)[] }
export interface Bars { names: string[]; series: Series[]; /** Rows without a name or a number. */ left: number; /** How many small ones were put together. */ folded: number; repeated: boolean }
const rowsOf = (d: Column[]) => Math.max(0, ...d.map(c => c.cells.length))
/** The names of a column in the order of their first row. */
const distinct = (c: Column) => [...new Set(c.cells.map(t => t.trim()).filter(Boolean))]
/** Puts rows with the same name together: one value for each name and each series. */
export function bars(x: Column | undefined, ys: Column[], by: Column | undefined, how: How, order: Order, limit = 30): Bars {
  const n = rowsOf([...(x ? [x] : []), ...ys, ...(by ? [by] : [])]), names = x ? distinct(x) : Array.from({ length: n }, (_, i) => `Row ${i + 1}`)
  if (!names.length) throw new MathError('The column with the names is empty')
  const place = new Map(names.map((q, i) => [q, i])), at = (i: number) => (x ? place.get(x.cells[i]?.trim() ?? '') : i), split = by ? groupsOf(by) : null, y = ys[0], count = how === 'count' || !y
  const heads = split ? split.names : count && !y ? ['Rows'] : ys.slice(0, MOST).map(c => c.name), bins = heads.map(() => names.map((): number[] => []))
  let left = 0
  for (let i = 0; i < n; i++) {
    const p = at(i)
    if (p === undefined) { if ([...ys, ...(by ? [by] : [])].some(c => c.cells[i]?.trim())) left++; continue }
    if (split || !y) { const s = split ? split.of(by!.cells[i] ?? '') : 0, v = y ? cellNumber(y.cells[i] ?? '') : 1; if (s < 0 || (v === null && !(count && y?.cells[i]?.trim()))) { left++; continue } bins[s][p].push(v ?? 1) } else ys.slice(0, MOST).forEach((c, s) => { const v = cellNumber(c.cells[i] ?? ''); if (v !== null || (how === 'count' && c.cells[i]?.trim())) bins[s][p].push(v ?? 1); else if (c.cells[i]?.trim()) left++ })
  }
  const repeated = bins.some(b => b.some(q => q.length > 1)), all = heads.map((name, s) => ({ name, values: bins[s].map(v => (count ? (v.length || split || !y ? v.length : null) : combine(v, how))) })), total = names.map((_, i) => all.reduce((s, q) => s + (q.values[i] ?? 0), 0))
  let o = names.map((_, i) => i)
  if (order === 'big') o.sort((a, b) => total[b] - total[a]); if (order === 'small') o.sort((a, b) => total[a] - total[b]); if (order === 'name') o.sort((a, b) => names[a].localeCompare(names[b], 'en', { numeric: true }))
  // With too many names, the smallest go together. An average of averages would be wrong, so they are only left out there.
  let rest: number[] = []
  if (o.length > limit) { const keep = new Set([...o].sort((a, b) => Math.abs(total[b]) - Math.abs(total[a])).slice(0, limit - 1)); rest = o.filter(i => !keep.has(i)); o = o.filter(i => keep.has(i)) }
  const adds = how === 'sum' || count
  return { names: [...o.map(i => names[i]), ...(rest.length && adds ? ['Other'] : [])], series: all.map(q => ({ name: q.name, values: [...o.map(i => q.values[i]), ...(rest.length && adds ? [rest.reduce((s, i) => s + (q.values[i] ?? 0), 0)] : [])] })), left, folded: rest.length, repeated }
}
/** Groups by a column, at most eight. The rare ones become "Other". */
export function groupsOf(by: Column, most = MOST): { names: string[]; of: (cell: string) => number; folded: number } {
  const all = distinct(by), few = all.length <= most, size = new Map<string, number>()
  by.cells.forEach(t => size.set(t.trim(), (size.get(t.trim()) ?? 0) + 1))
  const keep = few ? all : (() => { const top = new Set([...all].sort((a, b) => size.get(b)! - size.get(a)!).slice(0, most - 1)); return all.filter(q => top.has(q)) })(), at = new Map(keep.map((q, i) => [q, i]))
  return { names: few ? keep : [...keep, 'Other'], folded: all.length - keep.length, of: t => (t.trim() ? at.get(t.trim()) ?? (few ? -1 : most - 1) : -1) }
}
export interface Curves { type: 'number' | 'date' | 'words'; labels: string[]; series: { name: string; points: [number, number][] }[]; left: number }
/** Lines over a column of numbers, dates or words. Rows with the same place are put together. */
export function curves(x: Column | undefined, ys: Column[], by: Column | undefined, how: How): Curves {
  if (!ys.length) throw new MathError('Choose at least one column with numbers to draw')
  const type = x ? typeOf(x) : 'number', labels = type === 'words' ? distinct(x!) : [], place = new Map(labels.map((q, i) => [q, i])), n = rowsOf([...(x ? [x] : []), ...ys]), split = by ? groupsOf(by) : null, heads = split ? split.names : ys.slice(0, MOST).map(c => c.name), bins = heads.map(() => new Map<number, number[]>())
  if (type === 'empty') throw new MathError('The column for the bottom axis is empty')
  let left = 0
  for (let i = 0; i < n; i++) {
    const t = x?.cells[i] ?? '', u = !x ? i + 1 : type === 'words' ? place.get(t.trim()) ?? null : type === 'date' ? cellDate(t) : cellNumber(t)
    if (u === null) { if (ys.some(c => c.cells[i]?.trim())) left++; continue }
    const put = (s: number, c: Column) => { const v = cellNumber(c.cells[i] ?? ''); if (v === null || s < 0) { if (c.cells[i]?.trim()) left++; return } bins[s].set(u, [...(bins[s].get(u) ?? []), v]) }
    if (split) put(split.of(by!.cells[i] ?? ''), ys[0]); else ys.slice(0, MOST).forEach((c, s) => put(s, c))
  }
  const series = heads.map((name, s) => ({ name, points: [...bins[s]].sort((a, b) => a[0] - b[0]).map(([u, v]) => [u, combine(v, how)!] as [number, number]) })).filter(s => s.points.length)
  if (!series.length) throw new MathError('No row has a number for both axes')
  return { type: type as Curves['type'], labels, series, left }
}
/** Stacks lines on top of each other. Every line gets a value at every place, by a straight line between its neighbours. */
export function stacked(c: Curves, share: boolean): { name: string; x: number[]; low: number[]; high: number[] }[] {
  const x = [...new Set(c.series.flatMap(s => s.points.map(p => p[0])))].sort((a, b) => a - b)
  const value = (p: [number, number][], u: number) => { if (u < p[0][0] || u > p[p.length - 1][0]) return 0; const i = p.findIndex(q => q[0] >= u); return p[i][0] === u || !i ? p[i][1] : p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * (u - p[i - 1][0])) / (p[i][0] - p[i - 1][0]) }
  if (c.series.some(s => s.points.some(p => p[1] < 0))) throw new MathError('Areas on top of each other need numbers that are 0 or more. Use lines instead.')
  const v = c.series.map(s => x.map(u => value(s.points, u))), total = x.map((_, i) => v.reduce((s, q) => s + q[i], 0)), base = x.map(() => 0)
  return c.series.map((s, k) => { const low = x.map((_, i) => base[i]), high = x.map((_, i) => (base[i] += share ? (total[i] ? (100 * v[k][i]) / total[i] : 0) : v[k][i])); return { name: s.name, x, low, high: [...high] } })
}
export interface Dot { x: number; y: number; size?: number; name?: string; group: number }
export function dots(x: Column, y: Column, size: Column | undefined, by: Column | undefined, label: Column | undefined): { dots: Dot[]; groups: string[]; left: number; folded: number } {
  // Points lie close together, so only the three colors that stay apart for everyone are used
  const split = by ? groupsOf(by, 3) : null, out: Dot[] = [], dx = typeOf(x) === 'date'
  let left = 0
  for (let i = 0; i < rowsOf([x, y]); i++) {
    const u = (dx ? cellDate : cellNumber)(x.cells[i] ?? ''), v = cellNumber(y.cells[i] ?? ''), s = size ? cellNumber(size.cells[i] ?? '') : undefined, g = split ? split.of(by!.cells[i] ?? '') : 0
    if (u === null || v === null || s === null || g < 0 || (s !== undefined && s < 0)) { if (x.cells[i]?.trim() || y.cells[i]?.trim()) left++; continue }
    out.push({ x: u, y: v, group: g, ...(s !== undefined && { size: s }), ...(label?.cells[i]?.trim() && { name: label.cells[i].trim() }) })
  }
  if (!out.length) throw new MathError('No row has a number for both axes')
  return { dots: out, groups: split?.names ?? [], left, folded: split?.folded ?? 0 }
}
/** The parts of a whole, the largest first, and at most eight. */
export function shares(b: Bars): { name: string; value: number; share: number }[] {
  const v = b.series[0].values.map((q, i) => ({ name: b.names[i], value: q ?? 0 }))
  if (v.some(q => q.value < 0)) throw new MathError('Parts of a whole cannot be negative. Use bars instead.')
  const total = v.reduce((s, q) => s + q.value, 0)
  if (!total) throw new MathError('All values are 0, so there are no shares')
  const own = v.filter(q => q.name !== 'Other').sort((a, b) => b.value - a.value), few = v.length <= MOST ? own : own.slice(0, MOST - 1), rest = v.length <= MOST ? v.filter(q => q.name === 'Other') : [{ name: 'Other', value: total - few.reduce((s, q) => s + q.value, 0) }]
  return [...few, ...rest].filter(q => q.value > 0).map(q => ({ ...q, share: q.value / total }))
}
/** Bars from the largest to the smallest with their growing sum, both as a part of the total, so that one axis is enough. */
export function pareto(b: Bars): { names: string[]; part: number[]; sum: number[]; values: number[]; vital: number } {
  const s = shares({ ...b, names: b.names, series: [b.series[0]] }), rows = b.names.length <= MOST ? s : b.series[0].values.map((v, i) => ({ name: b.names[i], value: v ?? 0 })).filter(q => q.value > 0).sort((p, q) => +(p.name === 'Other') - +(q.name === 'Other') || q.value - p.value), total = rows.reduce((t, q) => t + q.value, 0)
  let run = 0
  const sum = rows.map(q => (100 * (run += q.value)) / total)
  return { names: rows.map(q => q.name), values: rows.map(q => q.value), part: rows.map(q => (100 * q.value) / total), sum, vital: sum.findIndex(v => v >= 80 - 1e-9) + 1 }
}
/** Each column or group as a box. */
export function boxes(ys: Column[], by: Column | undefined): { name: string; d: Described }[] {
  const sets = by && ys[0] ? (() => { const g = groupsOf(by, 12); return g.names.map((name, k) => ({ name, v: by.cells.flatMap((t, i) => { const v = cellNumber(ys[0].cells[i] ?? ''); return g.of(t) === k && v !== null ? [v] : [] }) })) })() : ys.slice(0, 12).map(c => ({ name: c.name, v: numbers(c) }))
  const out = sets.filter(s => s.v.length).map(s => ({ name: s.name, d: describe(s.v) }))
  if (!out.length) throw new MathError('Choose at least one column with numbers')
  return out
}
export const spread = (c: Column, n?: number) => { const v = numbers(c); if (!v.length) throw new MathError('This column has no numbers'); return histogram(v, undefined, n) }
/** The straight line with the smallest squares, and the correlation r. */
export function trend(p: { x: number; y: number }[]): { a: number; b: number; r: number } | null {
  const n = p.length, mx = p.reduce((s, q) => s + q.x, 0) / n, my = p.reduce((s, q) => s + q.y, 0) / n, sxx = p.reduce((s, q) => s + (q.x - mx) ** 2, 0), syy = p.reduce((s, q) => s + (q.y - my) ** 2, 0), sxy = p.reduce((s, q) => s + (q.x - mx) * (q.y - my), 0)
  return n > 2 && sxx > 0 ? { a: my - (sxy / sxx) * mx, b: sxy / sxx, r: syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0 } : null
}
/** Correlations of every pair, each from the rows where both columns have a number. */
export function relations(cols: Column[]): (number | null)[][] {
  return cols.map((a, i) => cols.map((b, j) => { if (i === j) return 1; const p = a.cells.flatMap((t, k) => { const x = cellNumber(t), y = cellNumber(b.cells[k] ?? ''); return x === null || y === null ? [] : [{ x, y }] }), t = trend(p); return t && p.some(q => q.y !== p[0].y) ? Math.max(-1, Math.min(1, t.r)) : null }))
}
/** Gains and losses one after the other, with the total at the end. */
export function flow(b: Bars): { name: string; from: number; to: number; total?: boolean }[] {
  let run = 0
  const out = b.names.map((name, i) => { const from = run; run += b.series[0].values[i] ?? 0; return { name, from, to: run } as { name: string; from: number; to: number; total?: boolean } })
  return [...out, { name: 'Total', from: 0, to: run, total: true }]
}
/** What to draw first for a table that was just opened. */
export function suggest(data: Column[]): { kind: Kind; x: string; ys: string[]; by: string } {
  const full = data.filter(c => typeOf(c) !== 'empty'), words = full.filter(c => typeOf(c) === 'words'), date = full.find(c => typeOf(c) === 'date'), nums = full.filter(c => typeOf(c) === 'number'), rows = rowsOf(data)
  if (date && nums.length) return { kind: 'line', x: date.name, ys: nums.slice(0, MOST).map(c => c.name), by: words[0] && distinct(words[0]).length < rows ? words[0].name : '' }
  if (words.length) return { kind: 'bar', x: words[0].name, ys: nums.slice(0, 1).map(c => c.name), by: '' }
  if (nums.length > 1) return { kind: 'scatter', x: nums[0].name, ys: [nums[nums.length - 1].name], by: '' }
  return { kind: 'hist', x: '', ys: nums.map(c => c.name), by: '' }
}
