import { type Expr, freeSyms } from '../ast'
import { probit, fixedLaw, type Fixed, Phi } from '../bayes/laws'
import { cholesky, share } from '../bayes/mcmc'
import { compileReal } from '../compile'
import { MathError } from '../errors'
import { readInput, resolve, type Scope } from '../evaluate'
import { say } from '../model/change'
import { type Reader } from '../numerical/read'
import { random, type Plot, type Series } from '../numerical/types'
import { toLatex } from '../print'
import { simplify } from '../simplify'

/** Inputs that are not known exactly, runs through a formula, and pictures of what comes out. */
export type P = [number, number]
export interface Input { name: string; law: Fixed }
const NAME = '[A-Za-z][A-Za-z0-9]*(?:_\\w+)?', TAKEN = new Set(['e', 'i', 'pi', 'inf'])
export const sum = (v: ArrayLike<number>) => { let s = 0; for (let i = 0; i < v.length; i++) s += v[i]; return s }, avg = (v: ArrayLike<number>) => sum(v) / v.length
export const sdOf = (v: ArrayLike<number>) => { const m = avg(v); let s = 0; for (let i = 0; i < v.length; i++) s += (v[i] - m) ** 2; return Math.sqrt(s / Math.max(1, v.length - 1)) }
/** Lines such as a ~ normal(10, 0.5), b = 10 ± 0.2 and c = 5. A line with one number is a fixed value. */
export function readInputs(src: string, r: Reader, empty = false): { inputs: Input[]; fixed: [string, number][] } {
  const inputs: Input[] = [], fixed: [string, number][] = [], seen = new Set<string>(); for (const l of src.split(/[\n;]/).map(t => t.trim()).filter(Boolean)) { const m = new RegExp(`^(${NAME})\\s*(?:\\(0\\))?\\s*([~∼=])\\s*(.+)$`).exec(l); if (!m) throw new MathError(`"${l}" could not be read. Write an input as a ~ normal(10, 0.5) or a = 10 ± 0.5.`, 'syntax'); if (TAKEN.has(m[1])) throw new MathError(`${m[1]} has a fixed meaning, so use another letter`); if (seen.has(m[1])) throw new MathError(`${m[1]} has two lines`); seen.add(m[1]); if (m[2] === '=' && !/±|\+\/?-/.test(m[3]) && !/^\s*[a-z]+\s*\(.*\)\s*$/i.test(m[3])) fixed.push([m[1], r.constant(readInput(m[3], r.scope), m[1])]); else if (m[2] === '=' && !/±|\+\/?-/.test(m[3])) { let v: number | null = null; try { v = r.constant(readInput(m[3], r.scope), m[1]) } catch { v = null } if (v !== null) fixed.push([m[1], v]); else inputs.push({ name: m[1], law: fixedLaw(m[3], r, m[1]) }) } else inputs.push({ name: m[1], law: fixedLaw(m[3], r, m[1]) }) }
  if (!inputs.length && !empty) throw new MathError('Give at least one input with a law, such as a ~ normal(10, 0.5)'); if (inputs.length > 20) throw new MathError('Use at most 20 uncertain inputs', 'limit'); return { inputs, fixed }
}
/** A letter, or a name of several letters, for a formula. */
export const TX = (v: string) => { const [a, ...b] = v.split('_'), m = /^([A-Za-z])(\d+)$/.exec(a); return `${m ? `${m[1]}_{${m[2]}}` : a.length > 1 ? `\\mathrm{${a}}` : a}${b.length && !m ? `_{${b.join('')}}` : ''}` }
export interface Rule { name: string; f: (x: ArrayLike<number>) => number; latex: string }
/** Formulas such as y = a b, where a later one can use the ones above it. */
export function readRules(src: string, names: string[], fixed: [string, number][], r: Reader, most = 6): Rule[] {
  const lines = src.split(/[\n;]/).map(t => t.trim()).filter(Boolean); if (!lines.length) throw new MathError('Enter a formula, such as y = a b', 'syntax'); if (lines.length > most) throw new MathError(`Use at most ${most} formulas`, 'limit'); const own = (extra: string[]): Scope => ({ ...r.scope, vars: { ...r.scope.vars, ...Object.fromEntries(fixed.map(q => [q[0], String(q[1]).replace(/e(.*)/, '*10^($1)')])), ...Object.fromEntries([...names, ...extra].map(v => [v, '1'])) }, settings: { ...r.scope.settings, angle: 'rad' } }), done: string[] = [], out: Rule[] = []
  lines.forEach((l, i) => { const m = new RegExp(`^(${NAME})\\s*=(?!=)\\s*(.+)$`).exec(l), name = m ? m[1] : i ? `y${i + 1}` : 'y'; if (names.includes(name) || fixed.some(q => q[0] === name)) throw new MathError(`${name} is an input already, so give the result another letter`); if (done.includes(name)) throw new MathError(`${name} has two formulas`); const vars = [...names, ...done], sc = own(done), raw = readInput(m ? m[2] : l, sc), e: Expr = simplify(resolve(raw, sc, vars)), none = [...freeSyms(e)].filter(v => !vars.includes(v)); if (none.length) throw new MathError(`${none.join(', ')} ${none.length > 1 ? 'have' : 'has'} no value. Add a line such as ${none[0]} ~ normal(1, 0.1) to the inputs.`); if (['rel', 'list', 'mat'].includes(e.k)) throw new MathError(`The formula for ${name} must give one number`, 'type'); const g = compileReal(e, vars), before = [...out]; out.push({ name, latex: `${TX(name)}=${toLatex(raw)}`, f: x => g(...Array.from(x as number[]), ...before.reduce<number[]>((v, q) => { v.push(q.f(x)); return v }, [])) }); done.push(name) }); return out
}
/** Lines such as a, b: 0.6. The numbers are correlations of the ranks behind the laws. */
export function links(src: string, names: string[], r: Reader): Float64Array[] | null {
  const lines = src.split(/[\n;]/).map(t => t.trim()).filter(Boolean); if (!lines.length) return null; const C = names.map((_, i) => names.map((_, j) => +(i === j))); for (const l of lines) { const m = new RegExp(`^(${NAME})\\s*(?:,|and|\\s)\\s*(${NAME})\\s*[:=]\\s*(.+)$`).exec(l); if (!m) throw new MathError(`"${l}" could not be read. Write two inputs and their correlation, such as a, b: 0.6`, 'syntax'); const i = names.indexOf(m[1]), j = names.indexOf(m[2]), v = r.constant(readInput(m[3], r.scope), 'the correlation'); if (i < 0 || j < 0) throw new MathError(`${i < 0 ? m[1] : m[2]} is not an input with a law`); if (i === j) throw new MathError('An input always has the correlation 1 with itself'); if (!(Math.abs(v) < 1)) throw new MathError('A correlation must lie between −1 and 1'); C[i][j] = C[j][i] = v } const L = cholesky(C); if (!L) throw new MathError('These correlations contradict each other'); return L
}
/** Shares from 0 to 1 for every run and input: free ones, or one in each of n equal slices (Latin hypercube). */
export function shares(n: number, k: number, rnd: () => number, even: boolean): Float64Array[] { const c = Array.from({ length: k }, () => { const v = new Float64Array(n); if (!even) { for (let i = 0; i < n; i++) v[i] = rnd(); return v } for (let i = 0; i < n; i++) v[i] = (i + rnd()) / n; for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), t = v[i]; v[i] = v[j]; v[j] = t } return v }); return Array.from({ length: n }, (_, i) => Float64Array.from(c, q => Math.min(1 - 1e-12, Math.max(1e-12, q[i])))) }
export const values = (inputs: Input[], u: Float64Array, L: Float64Array[] | null = null): Float64Array => { if (L) { const z = u.map(probit); u = u.map((_, i) => { let s = 0; for (let j = 0; j <= i; j++) s += L[i][j] * z[j]; return Phi(s) }) } return Float64Array.from(inputs, (q, i) => q.law.law.at(u[i], q.law.p)) }
/** Points that cover a cube evenly (Sobol's sequence, moved by a random amount). */
export function even(n: number, d: number, rnd: () => number): Float64Array[] {
  // Primitive polynomials and first numbers of Joe and Kuo (2008)
  const T: [number, number, number[]][] = [[1, 0, [1]], [2, 1, [1, 3]], [3, 1, [1, 3, 1]], [3, 2, [1, 1, 1]], [4, 1, [1, 1, 3, 3]], [4, 4, [1, 3, 5, 13]], [5, 2, [1, 1, 5, 5, 17]], [5, 4, [1, 1, 5, 5, 5]], [5, 7, [1, 1, 7, 11, 19]], [5, 11, [1, 1, 5, 1, 1]], [5, 13, [1, 1, 1, 3, 11]], [5, 14, [1, 3, 5, 5, 31]], [6, 1, [1, 3, 3, 9, 7, 49]], [6, 13, [1, 1, 1, 15, 21, 21]], [6, 16, [1, 3, 1, 13, 27, 49]], [6, 19, [1, 1, 1, 15, 7, 5]], [6, 22, [1, 3, 1, 15, 13, 25]], [6, 25, [1, 1, 5, 5, 19, 61]], [7, 1, [1, 3, 7, 11, 23, 15, 103]], [7, 4, [1, 3, 7, 13, 13, 15, 69]], [7, 7, [1, 1, 3, 13, 7, 35, 63]], [7, 8, [1, 3, 5, 9, 1, 25, 53]], [7, 14, [1, 3, 1, 13, 9, 35, 107]], [7, 19, [1, 3, 1, 5, 27, 61, 31]], [7, 21, [1, 1, 5, 11, 19, 41, 61]], [7, 28, [1, 3, 5, 3, 3, 13, 69]], [7, 31, [1, 1, 7, 13, 1, 19, 1]], [7, 32, [1, 3, 7, 5, 13, 19, 59]], [7, 37, [1, 1, 3, 9, 25, 29, 41]], [7, 41, [1, 3, 5, 13, 23, 1, 55]], [7, 42, [1, 3, 7, 3, 13, 59, 17]], [7, 50, [1, 3, 1, 3, 5, 53, 69]], [7, 55, [1, 1, 5, 5, 23, 33, 13]], [7, 56, [1, 1, 7, 7, 1, 61, 123]], [7, 59, [1, 1, 7, 9, 13, 61, 49]], [7, 62, [1, 3, 3, 5, 3, 55, 33]], [8, 14, [1, 3, 7, 5, 21, 89, 13, 173]], [8, 21, [1, 3, 5, 15, 39, 23, 77, 83]], [8, 22, [1, 1, 3, 1, 21, 39, 39, 49]]]
  const B = 31, dir = Array.from({ length: d }, (_, j) => { const v = Array<number>(B); if (!j) { for (let i = 0; i < B; i++) v[i] = 2 ** (B - 1 - i); return v } const [s, a, m0] = T[j - 1], m = [...m0]; for (let i = s; i < B; i++) { let x = m[i - s] ^ (m[i - s] * 2 ** s); for (let k = 1; k < s; k++) if ((a >> (s - 1 - k)) & 1) x ^= m[i - k] * 2 ** k; m.push(x >>> 0) } for (let i = 0; i < B; i++) v[i] = m[i] * 2 ** (B - 1 - i); return v }), x = Array<number>(d).fill(0), move = Array.from({ length: d }, rnd), out: Float64Array[] = []
  for (let i = 0; i < n; i++) { out.push(Float64Array.from(x, (v, j) => { const u = (v / 2 ** B + move[j]) % 1; return Math.min(1 - 1e-12, Math.max(1e-12, u)) })); let c = 0, q = i; while (q & 1) { q >>= 1; c++ } for (let j = 0; j < d; j++) x[j] = (x[j] ^ dir[j][c]) >>> 0 } return out
}
/** The places of the values in order, from 1, with equal ones sharing their place. */
export function ranks(v: ArrayLike<number>): Float64Array { const n = v.length, o = Array.from({ length: n }, (_, i) => i).sort((a, b) => v[a] - v[b]), r = new Float64Array(n); for (let a = 0; a < n;) { let b = a; while (b + 1 < n && v[o[b + 1]] === v[o[a]]) b++; for (let k = a; k <= b; k++) r[o[k]] = (a + b) / 2 + 1; a = b + 1 } return r }
export const like = (a: ArrayLike<number>, b: ArrayLike<number>) => { const x = avg(a), y = avg(b); let s = 0, p = 0, q = 0; for (let i = 0; i < a.length; i++) { s += (a[i] - x) * (b[i] - y); p += (a[i] - x) ** 2; q += (b[i] - y) ** 2 } return p && q ? s / Math.sqrt(p * q) : 0 }
/** Bars that show how often each part of the range came out. */
export function bars(title: string, name: string, v0: number[], extra: Series[] = [], note?: string): Plot {
  const v = [...v0].sort((a, b) => a - b), a = share(v, 0.002), b = share(v, 0.998), whole = v.every(Number.isInteger), iqr = share(v, 0.75) - share(v, 0.25), n = v.length; let w = Math.max((b - a) / 70, Math.min((b - a) / 12, (2.2 * iqr) / Math.cbrt(n))) || Math.max(1e-9, Math.abs(a) * 1e-3) || 1; if (whole) w = Math.max(1, Math.round(w)); const from = whole ? a - 0.5 : a, count = Math.max(1, Math.ceil((b - from) / w + (whole ? 0.49 : 0))), c = Array<number>(count).fill(0); for (const x of v) { const i = Math.floor((x - from) / w); if (i >= 0 && i < count) c[i]++; else if (x === b) c[count - 1]++ }
  const pts: P[] = [[from, 0]]; c.forEach((k, i) => { const y = k / n / w; pts.push([from + i * w, y], [from + (i + 1) * w, y]) }); pts.push([from + count * w, 0]); return { title, xLabel: name, yLabel: 'density', full: true, area: true, series: [{ name: 'runs', points: pts, look: 'main', hue: 0 }, ...extra], ...(note && { note }) }
}
/** The number of runs that a box asks for. */
export const runsOf = (r: Reader, or: number, lo: number, hi: number) => (r.text('runs') ? r.whole('runs', 'the number of runs', lo, hi) : or)
export const seedOf = (r: Reader) => (r.text('seed') ? r.whole('seed', 'the start of the random numbers', 0, 1e6) : 1)
export { random, say, share }
