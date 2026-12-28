import { type Expr, has, isNum, num, ONE, sym, ZERO } from '../ast'
import { expand, numDen, toPoly } from '../algebra'
import { cabs, type Z as P } from '../complex/plane'
import { table } from '../integers/read'
import { fact, line, say } from '../model/change'
import { quiet, tex, text } from '../numerical/read'
import type { Drawing, Fact, NumAnswer, Plot, Proof, Series, Table } from '../numerical/types'
import { toLatex, toText } from '../print'
import { valueOf, zero } from '../signals/pieces'
import { neg_, simplify, sub_ } from '../simplify'
import { decimals } from '../transforms/fractions'
import { plane } from '../transforms/solve'
import { closed, delayed, horizon, points, loopPoles, type Margins, margins, order, pade, polyAdd, polyMul, ratio, rootsOf, type Shape, shapeOf, simulate, type TF, tf, varOf, verdict, worstGain, worstPhase } from './core'

/** What the topics of the Control page share: formulas, tables and pictures of a system. */
export const NUM: Proof = { level: 'found', tag: 'Numbers', text: 'Calculated with decimals of about 15 digits. The results are rounded.' }
export const EXACT = (t: string): Proof => ({ level: 'proved', tag: 'Exact', text: t })
export const form = (name: string, tex: string, tip?: string): Fact => ({ name, value: '', tex, ...(tip && { tip }) })
export const nice = (e: Expr) => { const d = decimals(e); return isNum(d) && /\d{5}/.test(toText(d)) && /\//.test(toText(d)) ? tex(valueOf(d)[0], 6) : toLatex(d) }
export const plain = (e: Expr) => toText(decimals(e)).replace(/\s{2,}/g, ' ')
/** Rounds away the noise of a calculation, so that formulas stay short. */
export const clean = (g: TF, d = 6): TF => { const r = (v: number) => +v.toPrecision(d); return { ...tf(g.n.map(r), g.d.map(r), g.T, g.delay) } }
/** A system as LaTeX. Exact coefficients keep their form, and decimals are rounded. */
export function texOf(g: TF): string {
  const v = varOf(g), f = fair(g), poly = (p: Expr[] | number[]) => polyTex(p, v), one = f.N ? f.D!.length === 1 && zero(sub_(f.D![0], ONE)) : f.d.length === 1
  const body = one ? poly(f.N ?? f.n) : `\\frac{${poly(f.N ?? f.n)}}{${poly(f.D ?? f.d)}}`
  return g.delay ? `${body === '1' ? '' : body}\\,e^{-${g.delay === 1 ? '' : text(g.delay)}s}` : body
}
export function textOf(g: TF): string { const v = varOf(g), f = fair(g, 12), num9 = (p: number[]) => p.map((c, i) => ({ c, i })).reverse().filter(o => o.c).map((o, k) => `${o.c < 0 ? (k ? ' - ' : '-') : k ? ' + ' : ''}${text(Math.abs(o.c), 12).replace(/e(-?\d+)/, '*10^($1)')}${o.i ? `*${v}${o.i > 1 ? `^${o.i}` : ''}` : ''}`).join('') || '0', e = f.N ? quiet(() => toText(ratio(g)).replace(/\s{2,}/g, ' ')) : null; return `${e ?? `(${num9(f.n)})/(${num9(f.d)})`}${g.delay ? ` e^(-${g.delay} s)` : ''}` }
/** Whole numbers when they are short. Otherwise decimals, with 1 in front of the highest power below. */
export function fair(g: TF, digits = 6): { N?: Expr[]; D?: Expr[]; n: number[]; d: number[] } {
  const e = quiet(() => { const nd = numDen(ratio(g)), v = varOf(g), N = toPoly(expand(nd[0]), v), D = toPoly(expand(nd[1]), v); return N && D && [...N, ...D].every(c => !/\d{5}/.test(toText(c))) ? { N, D } : null }), k = g.d[g.d.length - 1], big = Math.max(...g.n.map(Math.abs)) / Math.abs(k), r = (c: number) => (Math.abs(c / k) < 1e-13 * big ? 0 : +(c / k).toPrecision(digits)); return { ...(e ?? {}), n: g.n.map(r), d: g.d.map(c => +(c / k).toPrecision(digits)) }
}
/** A polynomial from the highest power down. */
export function polyTex(p: Expr[] | number[], v: string): string {
  const l = (p as (Expr | number)[]).map((c, i) => ({ c, i })).reverse().filter(o => (typeof o.c === 'number' ? o.c !== 0 : !zero(o.c))); if (!l.length) return '0'
  return l.map((o, k) => { const x = o.i > 1 ? `${v}^{${o.i}}` : o.i ? v : ''; let neg: boolean, m: string; if (typeof o.c === 'number') { neg = o.c < 0; m = tex(Math.abs(o.c), 6) } else { neg = o.c.k === 'neg' || (isNum(o.c) && valueOf(o.c)[0] < 0); const q = neg ? simplify(neg_(o.c)) : o.c; m = q.k === 'add' && x ? `\\left(${nice(q)}\\right)` : nice(q); if (q.k === 'add' && !x && neg) m = `\\left(${m}\\right)` } return `${neg ? '-' : k ? '+' : ''}${m === '1' && x ? '' : m}${x}` }).join('').replace(/\+-/g, '-')
}
export const cx = (z: P, d = 5): string => { const near = 1e-11 * Math.hypot(...z), a = Math.abs(z[0]) < near ? 0 : z[0], b = Math.abs(z[1]) < near ? 0 : z[1], re = say(a, d); if (!b) return re; const im = `${text(Math.abs(b), d) === '1' ? '' : text(Math.abs(b), d)}i`; return !a ? `${b < 0 ? '−' : ''}${im}` : `${re} ${b < 0 ? '−' : '+'} ${im}` }
/** Poles from right to left. A pair with ± i is one entry. */
export function list(p: P[], d = 5): string { const out: string[] = [], rest = [...p]; while (rest.length) { const q = rest.shift()!, k = q[1] ? rest.findIndex(w => cabs([w[0] - q[0], w[1] + q[1]]) < 1e-7 * (1 + cabs(q))) : -1; if (k >= 0) { rest.splice(k, 1); out.push(cx([q[0], Math.abs(q[1])], d).replace(' + ', ' ± ').replace(/^(?=[\d.]*i$)/, '±')) } else out.push(cx(q, d)) } return out.join(', ') || 'none' }
export const matrix = (m: number[][], d = 6) => `\\begin{pmatrix}${m.map(l => l.map(v => text(Math.abs(v) < 1e-13 ? 0 : v, d)).join('&')).join('\\\\')}\\end{pmatrix}`
export const store = (m: number[][]) => `[${m.map(l => `[${l.map(v => text(v, 14)).join(', ')}]`).join(', ')}]`
export const deg = (v: number) => `${say(v, 4)}°`
export const dB = (v: number) => 20 * Math.log10(v)

/** One row for each pole: how fast it fades, and how it swings. */
export function poleTable(poles: P[], T: number, title = 'Poles'): Table {
  const rows: (string | number)[][] = [], seen: P[] = []
  for (const p of poles) {
    if (seen.some(q => cabs([q[0] - p[0], Math.abs(q[1]) - Math.abs(p[1])]) < 1e-9 * (1 + cabs(p)))) continue
    seen.push(p); const many = poles.filter(q => cabs([q[0] - p[0], q[1] - p[1]]) < 1e-6 * (1 + cabs(p))).length, s: P = T ? (cabs(p) < 1e-12 ? [-Infinity, 0] : [Math.log(cabs(p)) / T, Math.abs(Math.atan2(p[1], p[0])) / T]) : [p[0], Math.abs(p[1])], w = Math.hypot(...s)
    const calm = Math.abs(s[0]) < 1e-9 * (1 + s[1])
    rows.push([p[1] ? `${say(p[0], 5)} ± ${text(Math.abs(p[1]), 5) === '1' ? '' : text(Math.abs(p[1]), 5)}i` : cx(p), many, calm ? 'does not fade' : s[0] > 0 ? 'grows' : Number.isFinite(s[0]) ? say(-1 / s[0], 4) : 'at once', s[1] && Number.isFinite(w) ? say(w, 4) : '–', s[1] && Number.isFinite(w) ? say(calm ? 0 : -s[0] / w, 4) : '–', s[1] ? say((2 * Math.PI) / s[1], 4) : '–'])
  }
  return table(title, ['Pole', 'Times', 'Time constant (s)', 'Natural frequency (rad/s)', 'Damping ratio ζ', 'Period (s)'], rows)
}
export const map = (p: { zeros: P[]; poles: P[] }, T: number, note = ''): Drawing | null => { const d = plane(p, T ? 'z' : 's', null, null, note); if (d) d.title = T ? 'Poles and zeros, with the circle of the radius 1' : 'Poles and zeros'; return d }
export const VERDICTS = { stable: 'stable', border: 'on the border of stability', unstable: 'unstable' }
export const why = (v: 'stable' | 'border' | 'unstable', T: number) => (v === 'stable' ? `every pole ${T ? 'lies inside the circle of the radius 1' : 'has a real part below 0'}` : v === 'border' ? `a single pole lies on the ${T ? 'circle of the radius 1' : 'imaginary axis'}, and none lies beyond it` : `at least one pole ${T ? 'lies outside the circle of the radius 1, or a repeated pole lies on it' : 'has a real part above 0, or a repeated pole lies on the imaginary axis'}`)

// ------------------------------------------------------------ answers in time
export interface Run { t: number[]; y: number[] }
/** The loop with the input r at evenly spaced times. With a delay the step fits into it. */
export function loopRun(L: TF, time: number, n: number, r: (t: number) => number): Run {
  if (L.T) { const m = Math.min(4000, Math.max(8, Math.round(time / L.T))), t = Array.from({ length: m + 1 }, (_, i) => i * L.T); return { t, y: simulate(closed(L), t.map(r), L.T) } }
  if (L.delay) { const h = L.delay / Math.min(400, Math.max(1, Math.ceil((L.delay * n) / time))), m = Math.min(60000, Math.ceil(time / h)), t = Array.from({ length: m + 1 }, (_, i) => i * h); return { t, y: delayed(L, t.map(r), h) } }
  const c = closed(L), k = points(n, time, rootsOf(c).poles), t = Array.from({ length: k + 1 }, (_, i) => (i * time) / k); return { t, y: simulate(c, t.map(r), time / k) }
}
export function openRun(g: TF, time: number, n: number, u: (t: number) => number): Run { const k = g.T ? n : points(n, time, rootsOf(g).poles), h = g.T || time / k, m = g.T ? Math.min(4000, Math.max(8, Math.round(time / h))) : k, t = Array.from({ length: m + 1 }, (_, i) => i * h); return { t, y: simulate(g, t.map(u), h) } }
const thin = (q: Run, most = 900): [number, number][] => { const k = Math.ceil(q.t.length / most); return q.t.flatMap((t, i) => (i % k === 0 || i === q.t.length - 1 ? [[t, q.y[i]] as [number, number]] : [])) }
export const trace = (name: string, q: Run, hue: number, steps = false): Series => (steps && q.t.length < 160 ? { name, points: thin(q), look: 'main', hue, dots: true, line: false, stem: q.t.length < 60 } : line(name, thin(q), hue))
export const until = (L: TF) => { const p = loopPoles(L); return L.T ? stepsFor(p, L.T) : horizon(p.filter(q => q[0] > -1e5), L.delay) }
export const stepsFor = (p: P[], T: number) => { const m = Math.max(0, ...p.map(cabs)); return T * Math.min(300, Math.max(12, Math.ceil(m > 1 + 1e-7 ? 5 / Math.log(m) : m > 1 - 1e-7 ? 40 : m < 1e-9 ? 12 : 7 / -Math.log(m)))) }
export const span = (g: TF) => { const p = rootsOf(g).poles; return g.T ? stepsFor(p, g.T) : horizon(p, g.delay) }
/** Rise, settling and overshoot as facts. */
export function shapeFacts(s: Shape): Fact[] { return [fact('Final value', say(s.end, 6)), fact('Rise time, 10% to 90%', s.rise === null ? 'not reached' : `${say(s.rise)} s`), fact('Settling time, within 2%', s.settle === null ? 'not in this time' : `${say(s.settle)} s`), fact('Overshoot', s.over < 5e-5 ? 'none' : `${say(s.over * 100)}%`), ...(s.over < 5e-5 ? [] : [fact('Peak', `${say(s.peak, 5)} at ${say(s.at)} s`)])] }
/** Step answer of a loop with its numbers. */
export function stepOf(L: TF, time?: number): { run: Run; shape: Shape | null; stable: boolean; time: number } {
  const p = loopPoles(L), v = verdict(p, L.T), T = time ?? until(L), run = loopRun(L, T, 1500, () => 1), at = L.T ? 1 : 0, val = (q: number[]) => q.reduceRight((s, c) => s * at + c, 0), n = val(L.n), d = val(L.d), end = Math.abs(n + d) < 1e-12 * (Math.abs(n) + Math.abs(d)) ? NaN : n / (n + d)
  return { run, stable: v === 'stable', shape: v === 'stable' && Number.isFinite(end) && Math.abs(end) > 1e-9 ? shapeOf(run.t, run.y, end) : null, time: T }
}

// ------------------------------------------------------------ frequencies
export function marginFacts(m: Margins): Fact[] {
  const g = worstGain(m), p = worstPhase(m)
  return [fact('Gain margin', g ? `${say(g.gm)} (${say(dB(g.gm))} dB) at ${say(g.w)} rad/s` : 'no limit', g ? 'The gain can grow by this factor before the loop with feedback reaches the border of stability. A factor below 1 says how far it must fall.' : 'The angle does not cross −180°.'), fact('Phase margin', p ? `${deg(p.pm)} at ${say(p.w)} rad/s` : 'no limit', p ? 'The angle that is left above −180° where the size is 1.' : 'The size does not cross 1.'), ...(p && p.pm > 0 ? [fact('Delay margin', `${say((p.pm * Math.PI) / 180 / p.w)} s`, 'The extra delay that brings the loop to the border of stability.')] : [])]
}
const cut = (m: Margins, y: (i: number) => number, most = 700): [number, number][] => { const k = Math.ceil(m.grid.length / most); return m.grid.flatMap((w, i) => (i % k === 0 || i === m.grid.length - 1 ? [[w, y(i)] as [number, number]] : [])) }
/** The two pictures of a Bode plot, for one or more systems. */
export function bode(l: { name: string; m: Margins; hue: number }[], from = 0, to = Infinity): Plot[] {
  const keep = (p: [number, number][]) => p.filter(q => q[0] >= from && q[0] <= to && Number.isFinite(q[1])), ends = [Math.min(...l.flatMap(q => keep(cut(q.m, () => 0)).map(p => p[0]))), Math.max(...l.flatMap(q => keep(cut(q.m, () => 0)).map(p => p[0])))]
  return [{ title: 'Size', xLabel: 'ω (rad/s)', yLabel: 'dB', logX: true, series: [...l.map(q => line(q.name, keep(cut(q.m, i => Math.max(-400, dB(cabs(q.m.L[i]))))), q.hue)), { name: '0 dB', points: [[ends[0], 0], [ends[1], 0]], look: 'true' }] },
    { title: 'Angle', xLabel: 'ω (rad/s)', yLabel: 'degrees', logX: true, series: [...l.map(q => line(q.name, keep(cut(q.m, i => (q.m.angle[i] * 180) / Math.PI)), q.hue)), { name: '−180°', points: [[ends[0], -180], [ends[1], -180]], look: 'true' }] }]
}
export { closed, has, margins, num, ONE, order, pade, polyAdd, polyMul, sym, ZERO }
export const finish = (a: NumAnswer): NumAnswer => { a.open = true; return a }
