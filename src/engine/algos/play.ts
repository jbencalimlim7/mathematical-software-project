import type { Mark, Play, PlayStep } from '../numerical/types'

/** Keeps the steps of a method. Only the first ones are kept, but the counts go on. */
export class Film { steps: PlayStep[] = []; cut = false; constructor(readonly quiet = false, readonly most = 1500) {} add(s: () => PlayStep) { if (this.quiet) return; if (this.steps.length >= this.most) { this.cut = true; return } this.steps.push(s()) } /** The end is always kept. */ last(s: PlayStep) { if (!this.quiet) this.steps.push(s) } }
export const played = (title: string, f: Film, counts: string[], keys: [Mark, string][], more: Partial<Play> = {}): Play => ({ title, steps: f.steps, counts, keys, ...(f.cut && { cut: true }), ...more })
export const marksOf = (...m: [number | string, Mark][]) => Object.fromEntries(m.map(([k, v]) => [String(k), v]))
/** Things in a list, compared as numbers, or as words when one is not a number. */
export interface Item { t: string; v: number }
export function itemsOf(t: string): { list: Item[]; words: boolean } {
  const s = t.split(/[\n,;]+|\s+/).map(q => q.trim()).filter(Boolean), n = s.map(q => Number(q.replace('−', '-'))); if (n.every(Number.isFinite)) return { list: s.map((q, i) => ({ t: q, v: n[i] })), words: false }
  const o = [...new Set(s)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)); return { list: s.map(q => ({ t: q, v: o.indexOf(q) + 1 })), words: true }
}
