import { MathError } from './errors'

/** Dice and coins: random trials, and the exact chances to compare them with. */
export type Measure = 'sum' | 'diff' | 'high' | 'low' | 'heads'
export const MEASURES: Record<Exclude<Measure, 'heads'>, { name: string; of: (v: number[]) => number }> = {
  sum: { name: 'Sum', of: v => v.reduce((a, b) => a + b, 0) }, diff: { name: 'Difference', of: v => Math.max(...v) - Math.min(...v) },
  high: { name: 'Highest', of: v => Math.max(...v) }, low: { name: 'Lowest', of: v => Math.min(...v) },
}
export const MAX_TRIES = 100000

/** Numbers from 0 up to 1. The same seed always gives the same numbers; without a seed they come from the system's random source. */
export function randomSource(seed = ''): () => number {
  if (!seed) {
    const box = new Uint32Array(1024)
    let i = box.length
    return () => { if (i === box.length) { crypto.getRandomValues(box); i = 0 } return box[i++] / 4294967296 }
  }
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.codePointAt(0)!, 16777619)
  // mulberry32
  return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
const whole = (v: number, lo: number, hi: number, what: string) => { if (!Number.isInteger(v) || v < lo || v > hi) throw new MathError(`${what} must be a whole number from ${lo} to ${hi}`) }
/** Every trial as its faces. A coin has the faces 0 (tails) and 1 (heads); a die starts at 1. */
export function trials(count: number, items: number, sides: number, seed?: string): number[][] {
  whole(count, 1, MAX_TRIES, 'The number of tries'); whole(items, 1, 10, 'The number of dice or coins'); whole(sides, 2, 100, 'The number of sides')
  const next = randomSource(seed), first = sides === 2 ? 0 : 1
  return Array.from({ length: count }, () => Array.from({ length: items }, () => first + Math.floor(next() * sides)))
}
export interface Chance { v: number; ways: number }
/** How many of the equally likely results give each value. The total is sides^items, which stays an exact integer here. */
export function chances(items: number, sides: number, m: Measure): Chance[] {
  const all = sides ** items
  if (!Number.isSafeInteger(all)) throw new MathError('This is too large for an exact count', 'limit')
  if (m === 'heads') { let c = 1; return Array.from({ length: items + 1 }, (_, k) => { const r = { v: k, ways: c }; c = (c * (items - k)) / (k + 1); return r }) }
  if (m === 'high') return Array.from({ length: sides }, (_, i) => ({ v: i + 1, ways: (i + 1) ** items - i ** items }))
  if (m === 'low') return Array.from({ length: sides }, (_, i) => ({ v: i + 1, ways: (sides - i) ** items - (sides - i - 1) ** items }))
  // Highest minus lowest is d: the lowest face has sides − d places, and both ends must occur
  if (m === 'diff') return items === 1 ? [{ v: 0, ways: sides }] : Array.from({ length: sides }, (_, d) => ({ v: d, ways: d ? (sides - d) * ((d + 1) ** items - 2 * d ** items + (d - 1) ** items) : sides }))
  let w = [1]
  for (let i = 0; i < items; i++) { const n = Array<number>(w.length + sides).fill(0); w.forEach((c, s) => { for (let f = 1; f <= sides; f++) n[s + f] += c }); w = n }
  return w.map((ways, v) => ({ v, ways })).filter(c => c.ways)
}
/** How often each value came up, in the order of `values`. */
export function tally(results: number[], values: number[]): number[] {
  const c = new Map<number, number>()
  for (const r of results) c.set(r, (c.get(r) ?? 0) + 1)
  return values.map(v => c.get(v) ?? 0)
}
/** The share of tries with the value `v` after 1, 2, 3, … tries, at no more than `points` places. */
export function running(results: number[], v: number, points = 400): [number, number][] {
  const every = Math.max(1, Math.floor(results.length / points)), out: [number, number][] = []
  let hit = 0
  results.forEach((r, i) => { if (r === v) hit++; if ((i + 1) % every === 0 || i === results.length - 1 || i < 20) out.push([i + 1, hit / (i + 1)]) })
  return out
}
