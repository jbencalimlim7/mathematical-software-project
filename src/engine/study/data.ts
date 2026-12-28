import { MathError } from '../errors'
import type { Reader } from '../numerical/read'
import { DISTS, quantile } from '../distributions'

/** Groups of values, and the usual numbers about them. */
export const avg = (v: ArrayLike<number>) => { let s = 0; for (let i = 0; i < v.length; i++) s += v[i]; return s / v.length }, sq = (v: ArrayLike<number>) => { const m = avg(v); let s = 0; for (let i = 0; i < v.length; i++) s += (v[i] - m) ** 2; return s }, sd = (v: ArrayLike<number>) => Math.sqrt(sq(v) / (v.length - 1))
export const middle = (v: ArrayLike<number>) => { const s = Float64Array.from(v).sort(), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2 }
export function values(r: Reader, k: string, what: string, least = 2): number[] { const p = r.text(k).split(/[\s,;]+/).filter(Boolean).map(c => Number(c.replace('−', '-'))), v = p.length && p.every(Number.isFinite) ? p : r.numbers(k, `a value of ${what}`); if (v.length < least) throw new MathError(`${what[0].toUpperCase()}${what.slice(1)} needs at least ${least} values`); if (v.length > 5000) throw new MathError('Use at most 5000 values', 'limit'); return v }
export interface Group { name: string; v: number[] }
/** Lines such as "A: 1, 2, 3". A line without a name gets a number. */
export function groups(r: Reader, k = 'groups', least = 2, size = 2): Group[] {
  const l = r.text(k).split('\n').map(q => q.trim()).filter(Boolean).map((q, i) => { const m = /^([^:]*[^\d\s:.,−-][^:]*|[^:]+):\s*(.+)$/.exec(q), v = (m ? m[2] : q).split(/[\s,;]+/).filter(Boolean).map(c => Number(c.replace('−', '-'))); if (!v.every(Number.isFinite)) throw new MathError(`The line "${q.slice(0, 40)}" could not be read. Write a name, a colon and the values, such as A: 1, 2, 3.`, 'syntax'); return { name: m ? m[1].trim() : `Group ${i + 1}`, v } })
  if (l.length < least) throw new MathError(`Give at least ${least} groups, one on each line, such as A: 1, 2, 3`); if (l.length > 20) throw new MathError('Use at most 20 groups', 'limit'); if (new Set(l.map(q => q.name)).size !== l.length) throw new MathError('Two groups have the same name'); const few = l.find(q => q.v.length < size); if (few) throw new MathError(`${few.name} needs at least ${size} values`); return l
}
export const share = (r: Reader, k: string, what: string, lo = 0, hi = 1) => { let v = r.value(k, what); if (v >= 1 && v <= 100 && hi === 1 && /%|^\s*\d/.test(r.text(k)) && v > 1) v /= 100; if (!(v > lo && v < hi)) throw new MathError(`${what[0].toUpperCase()}${what.slice(1)} must be between ${lo} and ${hi}`); return v }
export const tail = (z: number) => 2 * DISTS.normal.sf(Math.abs(z), [0, 1]), zAt = (L: number) => quantile(DISTS.normal, (1 + L) / 2, [0, 1])
/** Ranks from 1, with the average for equal values, and the sum of t³ − t over the ties. */
export function ranked(v: ArrayLike<number>): { r: number[]; ties: number } { const n = v.length, o = Array.from({ length: n }, (_, i) => i).sort((a, b) => v[a] - v[b]), r = new Array<number>(n); let ties = 0; for (let a = 0; a < n;) { let b = a; while (b + 1 < n && v[o[b + 1]] === v[o[a]]) b++; const t = b - a + 1; ties += t ** 3 - t; for (let k = a; k <= b; k++) r[o[k]] = (a + b) / 2 + 1; a = b + 1 } return { r, ties } }
/** Raises p-values so that they stay honest for many tests. */
export type Fix = 'bonf' | 'holm' | 'hoch' | 'bh' | 'by'
export function adjust(p: number[], how: Fix): number[] { const m = p.length, o = p.map((_, i) => i).sort((a, b) => p[a] - p[b]), out = new Array<number>(m), H = p.reduce((s, _, i) => s + 1 / (i + 1), 0); if (how === 'bonf') return p.map(x => Math.min(1, x * m)); if (how === 'holm') { let top = 0; o.forEach((i, k) => { top = Math.max(top, Math.min(1, (m - k) * p[i])); out[i] = top }); return out } let low = 1; for (let k = m - 1; k >= 0; k--) { const i = o[k], f = how === 'hoch' ? m - k : how === 'bh' ? m / (k + 1) : (H * m) / (k + 1); low = Math.min(low, f * p[i]); out[i] = low } return out }
export function shuffle<T>(v: T[], rnd: () => number): T[] { const a = v.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
