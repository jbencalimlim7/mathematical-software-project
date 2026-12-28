import { eigen } from '../controls/core'
import { MathError } from '../errors'
import { readInput } from '../evaluate'
import { say } from '../model/change'
import { readOwn, readValues } from '../model/own'
import type { Reader } from '../numerical/read'
import type { Rhs } from '../numerical/steppers'
import { linear, random } from '../numerical/types'

/** Systems that change with time: reading them, following them, and the places where they rest. */
export type P = [number, number]
export interface Sys { vars: string[]; latex: string; par: [string, number][]; f: Rhs; at: (p: number[]) => Rhs; steps: boolean }
/** The equations with their letters. `loose` is a letter that changes, so it needs no value. */
export function readSys(r: Reader, steps: boolean, loose = ''): Sys {
  const par = (r.text('par') ? readValues(r.text('par'), r, 'the letters') : []).filter(q => q[0] !== loose), names = [...par.map(q => q[0]), ...(loose ? [loose] : [])]; if (new Set(names).size !== names.length) throw new MathError('A letter has two values')
  const m = readOwn(r.text('eq'), names, r, steps), v = par.map(q => q[1]); return { vars: m.vars, latex: m.latex, par, f: loose ? m.with([...v, 0]) : m.with(v), at: x => m.with([...v, ...x]), steps }
}
/** Start values for every quantity, or several starts with one on each line. */
export function readStarts(r: Reader, vars: string[], k = 'u0', most = 8): number[][] {
  const lines = r.text(k).split('\n').map(l => l.trim()).filter(Boolean); if (!lines.length) throw new MathError(`Give the start values, such as ${vars.map(v => `${v} = 1`).join(', ')}`, 'syntax'); if (lines.length > most) throw new MathError(`Use at most ${most} starts`, 'limit')
  return lines.map(l => { if (!l.includes('=')) { const q = l.replace(/^\(|\)$/g, '').split(/[,;\s]+/).filter(Boolean).map(t => r.constant(readInput(t, r.scope), 'a start value')); if (q.length !== vars.length) throw new MathError(`A start needs ${vars.length} ${vars.length > 1 ? 'values' : 'value'}, for ${vars.join(', ')}`, 'dimension'); return q } const m = new Map(readValues(l, r, 'the start values')), odd = [...m.keys()].find(q => !vars.includes(q)); if (odd) throw new MathError(`${odd} has a start value, but no equation`); return vars.map(v => { const x = m.get(v); if (x === undefined) throw new MathError(`${v} needs a start value, such as ${v} = 1`); return x }) })
}
const A = [[1 / 5], [3 / 40, 9 / 40], [44 / 45, -56 / 15, 32 / 9], [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729], [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656], [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84]], C = [1 / 5, 3 / 10, 4 / 5, 8 / 9, 1, 1], E = [71 / 57600, 0, -71 / 16695, 71 / 1920, -17253 / 339200, 22 / 525, -1 / 40]
/** One step of a path, with its slopes at both ends, so that every place between them is known. */
export interface Leg { t: number; h: number; u: number[]; v: number[]; a: number[]; b: number[] }
export const inside = (s: Leg, x: number): number[] => { const x2 = x * x, x3 = x2 * x, p = 1 + 2 * x3 - 3 * x2, q = (x3 - 2 * x2 + x) * s.h, w = 3 * x2 - 2 * x3, z = (x3 - x2) * s.h; return s.u.map((u, i) => p * u + q * s.a[i] + w * s.v[i] + z * s.b[i]) }
/** Follows u' = f(t, u) with steps that fit the tolerance (Dormand and Prince). `on` can end the path by returning true. */
export function travel(f: Rhs, u0: number[], t0: number, t1: number, tol = 1e-8, on?: (s: Leg) => boolean | void, most = 2e6): { u: number[]; t: number; ok: boolean; ended: boolean } {
  let t = t0, u = u0, k1 = f(t, u); const way = Math.sign(t1 - t0) || 1, size = Math.max(...u0.map(Math.abs), 1e-3), sp = Math.max(...k1.map(Math.abs), 1e-9); let h = way * Math.min(Math.abs(t1 - t0), 0.05 * Math.max(1e-6, Math.min(100, size / sp))), n = u.length
  if (!k1.every(Number.isFinite)) return { u, t, ok: false, ended: false }
  for (let i = 0; i < most; i++) {
    if ((t1 - t - h) * way <= 0) h = t1 - t; const K = [k1]; let y = u
    for (let j = 0; j < 6; j++) { const a = A[j]; y = new Array<number>(n); for (let c = 0; c < n; c++) { let s = 0; for (let m = 0; m <= j; m++) s += a[m] * K[m][c]; y[c] = u[c] + h * s } K.push(f(t + C[j] * h, y)) }
    let e = 0; for (let c = 0; c < n; c++) { let s = 0; for (let m = 0; m < 7; m++) s += E[m] * K[m][c]; const q = Math.abs(h * s) / (tol * Math.max(1e-2, Math.abs(u[c]), Math.abs(y[c]))); if (!(q <= e)) e = q }
    if (e <= 1) { const s: Leg = { t, h, u, v: y, a: k1, b: K[6] }; t = h === t1 - t ? t1 : t + h; u = y; k1 = K[6]; if (on?.(s)) return { u, t, ok: true, ended: true }; if (t === t1) return { u, t, ok: true, ended: false }; for (const v of u) if (!(Math.abs(v) < 1e12)) return { u, t, ok: false, ended: false } }
    h *= Number.isFinite(e) ? Math.min(5, Math.max(0.2, 0.9 * Math.max(e, 1e-10) ** -0.2)) : 0.2; if (!(Math.abs(h) > 1e-13 * Math.max(1e-3, Math.abs(t)))) return { u, t, ok: false, ended: false }
  } return { u, t, ok: false, ended: false }
}
/** Slopes of every equation for every quantity, by central differences. */
export function slopes(f: Rhs, t: number, u: number[]): number[][] { const n = u.length, J = Array.from({ length: n }, () => new Array<number>(n)); for (let j = 0; j < n; j++) { const h = 6e-6 * Math.max(1e-1, Math.abs(u[j])), p = u.slice(), q = u.slice(); p[j] += h; q[j] -= h; const a = f(t, p), b = f(t, q); for (let i = 0; i < n; i++) J[i][j] = (a[i] - b[i]) / (2 * h) } return J }
/** Newton's method for a place that does not move. A map rests where f(u) = u. */
export function rest(f: Rhs, u0: number[], steps: boolean): number[] | null {
  const g: Rhs = steps ? (t, u) => f(t, u).map((v, i) => v - u[i]) : f; let u = u0; for (let k = 0; k < 40; k++) { const v = g(0, u); if (!v.every(Number.isFinite)) return null; const d = linear(slopes(g, 0, u), v.map(q => -q)); if (!d) return Math.max(...v.map(Math.abs)) < 1e-12 ? u : null; u = u.map((q, i) => q + d[i]); if (!u.every(q => Math.abs(q) < 1e9)) return null; if (Math.max(...d.map((q, i) => Math.abs(q) / Math.max(1, Math.abs(u[i])))) < 1e-12) return u.map(q => (Math.abs(q) < 1e-11 ? 0 : q)) } return null
}
/** Resting places that are found from many starts in a box. */
export function rests(f: Rhs, box: P[], steps: boolean, tries = 80): number[][] {
  const rnd = random(5), out: number[][] = [], w = box.map(b => Math.max(1e-3, b[1] - b[0])), add = (u: number[] | null) => { if (u && u.every((v, i) => v >= box[i][0] - 0.5 * w[i] && v <= box[i][1] + 0.5 * w[i]) && !out.some(q => q.every((v, i) => Math.abs(v - u[i]) < 1e-6 * Math.max(1, w[i])))) out.push(u) }
  add(rest(f, box.map(b => (b[0] <= 0 && b[1] >= 0 ? 1e-4 * b[1] : (b[0] + b[1]) / 2)), steps)); for (let i = 0; i < tries; i++) add(rest(f, box.map((b, j) => b[0] + w[j] * rnd()), steps)); return out.sort((a, b) => a[0] - b[0] || (a[1] ?? 0) - (b[1] ?? 0)).slice(0, 24)
}
/** The kind of a resting place, from its eigenvalues. */
export function kindOf(e: P[], steps: boolean): { name: string; stable: boolean | null } {
  const g = e.map(z => (steps ? Math.hypot(...z) - 1 : z[0])), tol = 1e-6 * Math.max(1, ...e.map(z => Math.hypot(...z))), turn = e.some(z => Math.abs(z[1]) > tol), up = g.filter(v => v > tol).length, down = g.filter(v => v < -tol).length
  if (up + down < e.length) return { name: up ? 'unstable, on a border' : turn && e.length === 2 && !steps ? 'center in the linear part' : 'on the border of stability', stable: up ? false : null }
  if (up && down) return { name: turn ? 'saddle with turning' : 'saddle', stable: false }; return { name: `${up ? 'unstable' : 'stable'} ${turn ? 'spiral' : steps ? 'point' : 'node'}`, stable: !up }
}
export const eig = (f: Rhs, u: number[]): P[] => eigen(slopes(f, 0, u)).map((z): P => [z[0], z[1]])
export const zs = ([a, b]: P) => { const s = Math.max(1e-300, Math.hypot(a, b)), x = Math.abs(a) < 1e-9 * Math.max(s, 1) ? 0 : a; return Math.abs(b) < 1e-9 * Math.max(s, 1) ? say(x) : `${x ? `${say(x)} ` : ''}${b < 0 ? '−' : x ? '+' : ''}${x ? ' ' : ''}${Math.abs(Math.abs(b) - 1) < 1e-9 ? '' : say(Math.abs(b))}i` }
export const place = (u: number[], d = 4) => (u.length > 1 ? `(${u.map(v => say(v, d)).join(', ')})` : say(u[0], d))
/** The smallest box around places. */
export const boxOf = (l: number[][]): P[] => (l[0] ?? []).map((_, i) => { let a = Infinity, b = -Infinity; for (const u of l) if (Number.isFinite(u[i])) { a = Math.min(a, u[i]); b = Math.max(b, u[i]) } return [a, b] })
export const NAMED = (v: string) => (/^[A-Za-z]$/.test(v) ? v : /^([A-Za-z])_?(\w+)$/.test(v) && v.length <= 3 ? v.replace(/^([A-Za-z])_?(\w+)$/, '$1_{$2}') : `\\mathrm{${v.replace(/_/g, '\\_')}}`)
export const GONE = 'The path grows without bound, or is not defined any more'
/** Counts how often each small cell is visited. */
export function cells(p: P[], w: number, h: number, box?: [number, number, number, number]): { px: number[]; box: [number, number, number, number] } { const b = boxOf(p), m = b.map(q => (q[1] - q[0] || Math.abs(q[0]) || 1) * 0.04), B = box ?? [b[0][0] - m[0], b[1][0] - m[1], b[0][1] + m[0], b[1][1] + m[1]], px = new Array<number>(w * h).fill(0); for (const [x, y] of p) { const i = Math.floor(((x - B[0]) / (B[2] - B[0])) * w), j = Math.floor(((y - B[1]) / (B[3] - B[1])) * h); if (i >= 0 && j >= 0 && i < w && j < h) px[j * w + i]++ } return { px, box: B } }
