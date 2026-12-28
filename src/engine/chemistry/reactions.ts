import { MathError } from '../errors'
import { chemTex, type Formula, formula } from './elements'

export interface Reaction { left: Formula[]; right: Formula[]; /** Counts in the order left, right. All are positive. */ n: number[] }
const gcd = (a: bigint, b: bigint): bigint => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a }
/** One side: 2 H2 + O2. The counts in front are kept, or null where none is written. */
function side(t: string): { f: Formula; n: number | null }[] {
  return t.split(/\s\+\s|\+(?=\s*(?:\d+(?:\.\d+|\/\d+)?\s*)?[A-Z([])(?<!\^\d*\+)|\+(?=\s*\d*\s*e(?:\^?-)?\s*(?:$|\+))/).map(q => q.trim()).filter(Boolean).map(q => {
    const m = /^(\d+(?:\.\d+)?(?:\/\d+)?)?\s*(.+)$/.exec(q)!, [a, b] = (m[1] ?? '').split('/').map(Number); if (m[1] !== undefined && !(b === undefined ? a > 0 : a > 0 && b > 0)) throw new MathError(`The count in "${q}" must be above 0`); return { f: formula(m[2]), n: m[1] === undefined ? null : b ? a / b : a }
  })
}
export const ARROW = /\s*(?:<=>|<->|⇌|-->|->|=>|→|=)\s*/
/** Reads A + B -> C + D, with or without counts. */
export function readReaction(src: string): { left: Formula[]; right: Formula[]; given: (number | null)[] } {
  const p = src.trim().split(ARROW); if (p.length !== 2 || !p[0].trim() || !p[1].trim()) throw new MathError('Write the reaction with an arrow, such as CH4 + O2 -> CO2 + H2O', 'syntax')
  const l = side(p[0]), r = side(p[1]); if (l.length + r.length > 24) throw new MathError('At most 24 substances fit here'); const k = [...l, ...r].map(q => q.f.src + q.f.state)
  if (new Set(k).size < k.length) throw new MathError('A substance appears twice. Write each one only once.'); return { left: l.map(q => q.f), right: r.map(q => q.f), given: [...l, ...r].map(q => q.n) }
}
/** The rows of atoms and charge, with products negative. */
export const atomRows = (left: Formula[], right: Formula[]) => { const all = [...left, ...right], els = [...new Set(all.flatMap(f => [...f.atoms.keys()]))], rows = els.map(e => ({ name: e, v: all.map((f, i) => (f.atoms.get(e) ?? 0) * (i < left.length ? 1 : -1)) })); if (all.some(f => f.charge)) rows.push({ name: 'charge', v: all.map((f, i) => f.charge * (i < left.length ? 1 : -1)) }); return rows }
/** Whole-number solutions of the balance of atoms, by exact elimination. */
export function freeWays(rows: number[][], n: number): bigint[][] {
  const M = rows.map(r => r.map(BigInt)), piv: number[] = []; let k = 0
  for (let c = 0; c < n && k < M.length; c++) { const p = M.findIndex((r, i) => i >= k && r[c] !== 0n); if (p < 0) continue; [M[k], M[p]] = [M[p], M[k]]; for (let i = 0; i < M.length; i++) if (i !== k && M[i][c] !== 0n) { const a = M[k][c], b = M[i][c]; M[i] = M[i].map((v, j) => v * a - M[k][j] * b); const g = M[i].reduce(gcd, 0n); if (g > 1n) M[i] = M[i].map(v => v / g) } piv.push(c); k++ }
  return Array.from({ length: n }, (_, j) => j).filter(j => !piv.includes(j)).map(j => { const L = piv.reduce((u, c, i) => { const a = M[i][c]; return M[i][j] === 0n ? u : (u * (a < 0n ? -a : a)) / gcd(u, a) }, 1n), x = Array<bigint>(n).fill(0n); x[j] = L; piv.forEach((c, i) => { x[c] = (-M[i][j] * L) / M[i][c] }); const g = x.reduce(gcd, 0n); return x.map(v => v / g) })
}
export function balance(left: Formula[], right: Formula[]): Reaction {
  const rows = atomRows(left, right), all = [...left, ...right], n = all.length, ways = freeWays(rows.map(r => r.v), n)
  for (const r of rows) if (r.name !== 'charge') { const l = left.some(f => f.atoms.has(r.name)), q = right.some(f => f.atoms.has(r.name)); if (l !== q) throw new MathError(`${r.name} appears only on the ${l ? 'left' : 'right'} side, so nothing can balance it`) }
  if (!ways.length) throw new MathError('No counts balance this reaction. Check the formulas, or add a missing substance.')
  if (ways.length > 1) throw new MathError(`These substances can react in ${ways.length} independent ways, so the counts are not decided. Split it into single reactions.`)
  const x = ways[0].every(v => v <= 0n) ? ways[0].map(v => -v) : ways[0]; if (x.some(v => v <= 0n)) { const i = x.findIndex(v => v <= 0n); throw new MathError(x[i] === 0n ? `${all[i].src} takes no part in this reaction` : `${all[i].src} would have to stand on the other side`) }
  return { left, right, n: x.map(Number) }
}
/** The counts that were typed, when they already balance, and otherwise the smallest whole ones. */
export function settled(src: string): Reaction & { typed: boolean } {
  const { left, right, given } = readReaction(src), n = given.map(v => v ?? 1), fits = given.some(v => v !== null) && atomRows(left, right).every(r => Math.abs(r.v.reduce((s, v, i) => s + v * n[i], 0)) < 1e-9)
  return fits ? { left, right, n, typed: true } : { ...balance(left, right), typed: false }
}
const count = (n: number) => (n === 1 ? '' : `${+n.toPrecision(6)}\\,`)
export const reactionTex = (q: Reaction, arrow = '\\longrightarrow') => `${q.left.map((f, i) => count(q.n[i]) + chemTex(f)).join(' + ')} ${arrow} ${q.right.map((f, i) => count(q.n[q.left.length + i]) + chemTex(f)).join(' + ')}`
export const reactionText = (q: Reaction, arrow = '->') => { const one = (f: Formula, n: number) => `${n === 1 ? '' : `${+n.toPrecision(6)} `}${f.src}${f.state ? `(${f.state})` : ''}`; return `${q.left.map((f, i) => one(f, q.n[i])).join(' + ')} ${arrow} ${q.right.map((f, i) => one(f, q.n[q.left.length + i])).join(' + ')}` }
