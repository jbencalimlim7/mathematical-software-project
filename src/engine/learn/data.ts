import { MathError } from '../errors'
import type { Reader } from '../numerical/read'
import { shuffle } from '../study/data'

/** Rows of numbers with the names of their columns, and one more column that is to be predicted. */
export interface Rows { names: string[]; X: number[][]; /** The column to predict, or the one that only names the rows. */ y: string[] | null; target: string; left: number }
const num = (t: string) => { const v = Number(t.replace('−', '-')); return t !== '' && Number.isFinite(v) ? v : null }, MOST = 2000
const cut = (l: string) => (/[,;\t]/.test(l) ? l.split(/[,;\t]/) : l.split(/\s+/)).map(t => t.trim())
/** Reads a table with commas, semicolons, tabs or spaces. The first line can hold the names of the columns. */
export function rowsOf(r: Reader, want: 'words' | 'number' | 'maybe', least = 4): Rows {
  let lines = r.text('data').split('\n').map(l => l.trim()).filter(Boolean)
  if (!lines.length) throw new MathError('Give the data, with one row on each line', 'syntax')
  // Names of columns that are already in the app, such as hours, score
  if (lines.length === 1) { const n = cut(lines[0]), v = n.map(k => r.scope.vars[k]); if (n.length > 0 && v.every(t => t?.startsWith('['))) { const q = v.map(t => t.replace(/^\[|\]$/g, '').split(',').map(c => c.trim())), m = Math.max(...q.map(c => c.length)); if (q.some(c => c.length !== m)) throw new MathError('These columns do not have the same number of values'); lines = [n.join(', '), ...Array.from({ length: m }, (_, i) => q.map(c => c[i]).join(', '))] } }
  let rows = lines.map(cut), w = rows[0].length
  const head = rows[0].every(t => num(t) === null) && rows.length > 1, names = head ? rows[0] : Array.from({ length: w }, (_, i) => `x${i + 1}`)
  if (head) rows = rows.slice(1)
  if (new Set(names).size !== names.length) throw new MathError('Two columns have the same name')
  const odd = rows.findIndex(q => q.length !== w)
  if (odd >= 0) throw new MathError(`Line ${odd + 1 + (head ? 1 : 0)} has ${rows[odd].length} entries, but the first line has ${w}`, 'syntax')
  if (rows.length > MOST) throw new MathError(`Use at most ${MOST} rows`, 'limit')
  const full = rows.filter(q => q.every(t => t !== '' && !/^(?:na|nan|\?)$/i.test(t))), left = rows.length - full.length; rows = full
  if (rows.length < least) throw new MathError(`This needs at least ${least} complete rows`)
  const words = names.map((_, j) => rows.some(q => num(q[j]) === null)), asked = r.text('target')
  let t = asked ? names.findIndex(n => n.toLowerCase() === asked.toLowerCase()) : want === 'number' ? w - 1 : words.lastIndexOf(true)
  if (asked && t < 0) throw new MathError(`There is no column called ${asked}. The columns are ${names.join(', ')}.`)
  if (t < 0 && want === 'words') t = w - 1
  if (t >= 0 && want === 'number' && words[t]) throw new MathError(`The column ${names[t]} has words. Choose a column of numbers to predict, or use Classification.`)
  if (w - (t >= 0 ? 1 : 0) < 1) throw new MathError('At least one column of numbers is needed besides the one to predict')
  const X: number[][] = rows.map(() => []), cols: string[] = []
  names.forEach((n, j) => {
    if (j === t) return
    if (!words[j]) { cols.push(n); rows.forEach((q, i) => X[i].push(num(q[j])!)); return }
    const kinds = [...new Set(rows.map(q => q[j]))]
    if (kinds.length > 10) throw new MathError(`The column ${n} has more than 10 different words, so it cannot be used as an input. Leave it out.`)
    for (const k of kinds.slice(kinds.length === 2 ? 1 : 0)) { cols.push(`${n} = ${k}`); rows.forEach((q, i) => X[i].push(q[j] === k ? 1 : 0)) }
  })
  if (cols.length > 60) throw new MathError('Use at most 60 columns', 'limit')
  return { names: cols, X, y: t >= 0 ? rows.map(q => q[t]) : null, target: t >= 0 ? names[t] : '', left }
}
/** Average and spread of each column. A column that never changes keeps a spread of 1. */
export function scaleOf(X: number[][]) { const p = X[0].length, n = X.length, m = Array<number>(p).fill(0), s = Array<number>(p).fill(0); for (const x of X) for (let j = 0; j < p; j++) m[j] += x[j] / n; for (const x of X) for (let j = 0; j < p; j++) s[j] += (x[j] - m[j]) ** 2; for (let j = 0; j < p; j++) { s[j] = Math.sqrt(s[j] / Math.max(1, n - 1)); if (!(s[j] > 1e-12 * Math.max(1, Math.abs(m[j])))) s[j] = 1 } return { m, s, to: (x: number[]) => x.map((v, j) => (v - m[j]) / s[j]) } }
/** Shares the rows out to k parts of nearly equal size. Every class is spread over the parts evenly. */
export function folds(y: number[], k: number, classes: number, rnd: () => number): number[] { const out = Array<number>(y.length).fill(0); let at = 0; for (let c = 0; c < Math.max(1, classes); c++) for (const i of shuffle(y.map((_, i) => i).filter(i => !classes || y[i] === c), rnd)) out[i] = at++ % k; return out }
/** Rows for the test: a share of every class. At least one row of each class stays for training. */
export function testRows(y: number[], share: number, classes: number, rnd: () => number): Set<number> { const out = new Set<number>(); for (let c = 0; c < Math.max(1, classes); c++) { const g = shuffle(y.map((_, i) => i).filter(i => !classes || y[i] === c), rnd); g.slice(0, Math.min(g.length - 1, Math.round(share * g.length))).forEach(i => out.add(i)) } return out }
export const dist2 = (a: ArrayLike<number>, b: ArrayLike<number>) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return s }
/** Rows of new inputs, in the order of the columns. */
export function newRows(r: Reader, k: string, d: Rows): number[][] { return r.text(k).split('\n').map(l => l.trim()).filter(Boolean).slice(0, 200).map(l => { const v = cut(l).map(num); if (v.length !== d.names.length || v.some(q => q === null)) throw new MathError(`Each new row needs ${d.names.length} numbers: ${d.names.join(', ')}`, 'syntax'); return v as number[] }) }
