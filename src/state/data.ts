import { MathError } from '../engine/errors'
import { ALIASES, reserved } from '../engine/functions'
import { PHYSICAL } from '../engine/constants'
import { parseCells } from './csv'

/** One column of the data table. Cells keep the text that was typed; an empty cell is a missing value. */
export interface Column { name: string; cells: string[] }
export const MAX_ROWS = 5000, MAX_COLS = 30

/** Reads a cell: a number, a fraction such as 3/4, or a percentage. Returns null for anything else. */
export function cellNumber(t: string): number | null {
  const s = t.trim().replace(/−/g, '-')
  if (!s) return null
  const q = /^([-+]?[\d.]+)\s*\/\s*([\d.]+)$/.exec(s), pc = /^([-+]?[\d.]+)\s*%$/.exec(s), v = q ? Number(q[1]) / Number(q[2]) : pc ? Number(pc[1]) / 100 : /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(s) ? Number(s) : NaN
  return Number.isFinite(v) ? v : null
}
export const numbers = (c: Column): number[] => c.cells.map(cellNumber).filter((v): v is number => v !== null)
/** Cells that are neither empty nor a number. */
/** A column of names or dates. It has no numbers at all, so its cells are not mistakes. */
export const isText = (c: Column) => c.cells.some(t => t.trim()) && !c.cells.some(t => cellNumber(t) !== null)
export const badCells = (c: Column) => isText(c) ? 0 : c.cells.filter(t => t.trim() && cellNumber(t) === null).length
/** The rows in which every given column has a number, as one list per column. */
export function together(cols: Column[]): { lists: number[][]; rows: number[]; left: number } {
  const n = Math.max(0, ...cols.map(c => c.cells.length)), rows: number[] = [], lists: number[][] = cols.map(() => [])
  let used = 0
  for (let i = 0; i < n; i++) {
    const v = cols.map(c => cellNumber(c.cells[i] ?? ''))
    if (cols.some(c => c.cells[i]?.trim())) used++
    if (v.every(x => x !== null)) { rows.push(i); v.forEach((x, j) => lists[j].push(x!)) }
  }
  return { lists, rows, left: used - rows.length }
}
const TAKEN = new Set(['pi', 'inf', 'Ans', 'PreAns', 'theta', 'phi', 'rho', 'and', 'or', 'xor', 'xnor', 'not', 'mod', ...PHYSICAL.map(c => c.id)])
/**
 * The name of a column in the calculator, such as height_cm for "Height (cm)", or null when there is none.
 * Single letters are left out: x and y have to stay free for formulas.
 */
export function calcName(name: string): string | null {
  const n = name.trim().replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  return /^[A-Za-z]\w+$/.test(n) && !reserved(n) && !(Object.hasOwn(ALIASES, n) && reserved(ALIASES[n])) && !TAKEN.has(n) ? n : null
}
const cache = new WeakMap<Column[], Record<string, string>>()
/** Columns as calculator lists. Names that the session already uses for something else are left out by the caller. */
export function lists(data: Column[]): Record<string, string> {
  let r = cache.get(data)
  if (!r) {
    r = {}
    for (const c of data) { const n = calcName(c.name), t = c.cells.filter(x => cellNumber(x) !== null); if (n && t.length && !(n in r)) r[n] = `{${t.map(x => { const s = x.trim().replace(/−/g, '-').replace(/^\+/, ''); return s.endsWith('%') ? `${s.slice(0, -1).trim()}/100` : s }).join(', ')}}` }
    cache.set(data, r)
  }
  return r
}
export const freeName = (data: Column[], base = 'column') => { let i = data.length + 1; while (data.some(c => c.name === `${base}${i}`)) i++; return `${base}${i}` }
export function uniqueNames(names: string[], old: string[] = []): string[] {
  const seen = new Set(old)
  return names.map((n, i) => { const b = n.trim() || `column${i + 1}`; let t = b, k = 2; while (seen.has(t)) t = `${b}_${k++}`; seen.add(t); return t })
}
/** Turns pasted text or a CSV file into columns. The first row becomes the names when it holds words and the rows below hold numbers. */
export function readTable(text: string, old: string[] = []): Column[] {
  const rows = parseCells(text, '').filter(r => r.some(Boolean))
  if (!rows.length) throw new MathError('There is no data in this file or text')
  const head = rows.length > 1 && rows[0].some(c => c && cellNumber(c) === null) && rows[0].every((c, j) => !c || cellNumber(c) === null || rows.slice(1).every(r => cellNumber(r[j]) === null)), body = head ? rows.slice(1) : rows
  if (body.length > MAX_ROWS) throw new MathError(`This has ${body.length} rows. The limit is ${MAX_ROWS}.`)
  if (rows[0].length > MAX_COLS) throw new MathError(`This has ${rows[0].length} columns. The limit is ${MAX_COLS}.`)
  const names = uniqueNames(rows[0].map((c, j) => (head ? c : `column${old.length + j + 1}`)), old)
  return names.map((name, j) => ({ name, cells: body.map(r => r[j]) }))
}
const S = (name: string, t: string): Column => ({ name, cells: t.split(' ') })
/** Small invented sets, so that every page has something to try. The interface says that they are examples. */
export const SAMPLES: { name: string; about: string; columns: Column[] }[] = [
  { name: 'Study hours and scores', about: 'One line of best fit', columns: [S('hours', '1 2 2.5 3 4 4.5 5 6 7 8'), S('score', '52 55 61 60 68 71 70 79 83 91')] },
  { name: 'Three teaching methods', about: 'Compare the means of several groups', columns: [S('lecture', '64 70 68 72 66 61 69 71'), S('video', '71 75 69 78 74 72 70 77'), S('practice', '80 76 83 79 85 81 74 82')] },
  { name: 'Before and after training', about: 'A paired test', columns: [S('before', '12.1 13.4 11.8 14.0 12.9 13.1 12.4 13.8'), S('after', '12.9 14.1 12.0 14.9 13.0 14.2 13.1 14.4')] },
  { name: 'House prices', about: 'Several inputs, one result', columns: [S('area', '80 95 110 120 135 150 160 175 190 210'), S('age', '30 22 25 12 18 9 14 5 8 2'), S('price', '152 185 199 238 246 291 296 338 352 401')] },
  { name: 'Rolls of a die', about: 'Counts in groups, for a chi-square test', columns: [S('face', '1 2 3 4 5 6'), S('count', '8 9 12 11 6 14')] },
  { name: 'Waiting times', about: 'A long tail and an outlier', columns: [S('minutes', '1.2 0.8 3.1 2.2 0.4 5.6 1.9 2.8 0.9 4.1 1.1 2.5 7.4 0.6 3.3 1.5 2.0 14.2 1.7 3.9')] },
  { name: 'Sales of three shops', about: 'Dates, for lines and areas', columns: [S('month', '2025-01 2025-02 2025-03 2025-04 2025-05 2025-06 2025-07 2025-08 2025-09 2025-10 2025-11 2025-12'), S('North', '42 45 51 49 56 61 64 60 58 66 74 88'), S('South', '30 28 35 39 44 52 57 55 47 41 43 56'), S('Online', '12 15 19 24 27 33 38 45 49 57 71 92')] },
  { name: 'Products', about: 'Names, groups and several numbers', columns: [S('product', 'Pen Notebook Eraser Backpack Lamp Chair Desk Clock Vase Rug Mug Plate'), S('group', 'School School School School Office Office Office Home Home Home Kitchen Kitchen'), S('price', '2 5 1 38 24 85 160 19 22 70 8 11'), S('sold', '940 610 720 150 210 95 48 180 130 64 420 350'), S('rating', '4.1 4.4 3.9 4.6 4.2 4.5 4.7 3.8 4.0 4.3 4.5 4.1')] },
]
