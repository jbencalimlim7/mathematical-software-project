import { zAt } from '../study/data'
import { ranked } from '../study/data'

/** How good a prediction is. Row c of the table holds the true class c, and column d the predicted one. */
export const confusion = (y: number[], p: number[], K: number) => { const m = Array.from({ length: K }, () => Array<number>(K).fill(0)); y.forEach((c, i) => { m[c][p[i]]++ }); return m }
const over = (a: number, b: number) => (b ? a / b : NaN)
export interface Marks { right: number; balanced: number; kappa: number; f1: number; each: { precision: number; recall: number; f1: number; n: number }[] }
export function marks(m: number[][]): Marks {
  const K = m.length, n = m.flat().reduce((a, b) => a + b, 0), row = m.map(r => r.reduce((a, b) => a + b, 0)), col = m.map((_, j) => m.reduce((s, r) => s + r[j], 0)), hit = m.reduce((s, r, i) => s + r[i], 0)
  const each = m.map((r, c) => ({ precision: over(r[c], col[c]), recall: over(r[c], row[c]), f1: over(2 * r[c], row[c] + col[c]), n: row[c] })), real = each.filter(e => e.n), chance = row.reduce((s, v, i) => s + v * col[i], 0) / n ** 2, right = hit / n
  return { right, balanced: real.reduce((s, e) => s + e.recall, 0) / real.length, kappa: chance < 1 ? (right - chance) / (1 - chance) : NaN, f1: real.reduce((s, e) => s + (e.f1 || 0), 0) / Math.min(K, real.length), each }
}
/** Points of the ROC curve and of precision against recall, from the strictest border to the loosest one. */
export function curves(yes: boolean[], s: number[]) {
  const o = s.map((_, i) => i).sort((a, b) => s[b] - s[a]), P = yes.filter(Boolean).length, N = yes.length - P, roc: [number, number][] = [[0, 0]], pr: [number, number][] = [], cuts: { at: number; tp: number; fp: number }[] = []; let tp = 0, fp = 0
  for (let k = 0; k < o.length; k++) { if (yes[o[k]]) tp++; else fp++; if (k + 1 < o.length && s[o[k + 1]] === s[o[k]]) continue; roc.push([fp / N, tp / P]); pr.push([tp / P, tp / (tp + fp)]); cuts.push({ at: s[o[k]], tp, fp }) }
  // The area is the chance that a random yes gets a higher score than a random no
  const r = ranked(s).r, auc = (r.reduce((a, v, i) => a + (yes[i] ? v : 0), 0) - (P * (P + 1)) / 2) / (P * N); let ap = 0, last = 0; for (const [rc, p] of pr) { ap += (rc - last) * p; last = rc }
  // Its error by Hanley and McNeil
  const q1 = auc / (2 - auc), q2 = (2 * auc * auc) / (1 + auc), se = Math.sqrt(Math.max(0, (auc * (1 - auc) + (P - 1) * (q1 - auc * auc) + (N - 1) * (q2 - auc * auc)) / (P * N)))
  return { roc, pr, auc, ap, se, cuts, P, N }
}
/** Interval of Wilson for a share. */
export function wilson(k: number, n: number, L = 0.95): [number, number] { const z = zAt(L), p = k / n, d = 1 + z * z / n, m = (p + z * z / (2 * n)) / d, h = (z / d) * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n)); return [Math.max(0, m - h), Math.min(1, m + h)] }
export const errors = (y: number[], p: number[]) => { const n = y.length, m = y.reduce((a, b) => a + b, 0) / n, sse = y.reduce((s, v, i) => s + (v - p[i]) ** 2, 0), sst = y.reduce((s, v) => s + (v - m) ** 2, 0); return { rmse: Math.sqrt(sse / n), mae: y.reduce((s, v, i) => s + Math.abs(v - p[i]), 0) / n, r2: sst ? 1 - sse / sst : NaN } }
