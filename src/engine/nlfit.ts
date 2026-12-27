import { dec, type Expr, freeSyms, has, isSym, neg, subst } from './ast'
import { diff } from './calculus'
import { compileReal } from './compile'
import { type Curve, improve } from './curvefit'
import { DISTS, quantile } from './distributions'
import { MathError } from './errors'
import { approx } from './evalnum'
import { emptyScope, readInput, resolve, type Scope } from './evaluate'
import type { Coef, Fit } from './fit'
import { linear, random } from './numerical/types'
import { D } from './numeric'
import { toLatex, toText } from './print'
import { simplify } from './simplify'

/** Least squares with any formula: y = f(x) with letters whose best values are found (Levenberg-Marquardt). */
export interface OwnFit extends Fit, Omit<OwnData, 'spread' | 'crit' | 's2'> {}
/** A fit without its functions, so that a worker can send it. */
export interface OwnData extends Omit<Fit, 'predict'> { latex: string; /** The sum of squares after each step. */ history: number[]; start: number[]; /** Whether the search began at values that were given. */ given: boolean; /** What the intervals of a prediction need: the inverse for scaled columns, and the scales. */ spread: { inv: number[][]; w: number[] }; crit: number; s2: number }
export interface Model { e: Expr; params: string[]; latex: string }

const decimal = (v: number): Expr => { const q = dec(new D(+Math.abs(v).toPrecision(12))); return v < 0 ? neg(q) : q }
/** Every letter but x is a parameter, also when it has a stored value. */
export function readModel(src: string): Model {
  if (!src.trim()) throw new MathError('Enter a formula with x, such as a e^(-b x) + c', 'syntax')
  const own = emptyScope(), raw0 = readInput(src, own), raw = raw0.k === 'assign' ? raw0.value : raw0.k === 'rel' && raw0.op === '=' && isSym(raw0.l) ? raw0.r : raw0
  if (raw.k === 'rel' || raw.k === 'list' || raw.k === 'mat') throw new MathError('Enter one formula for y, such as a e^(-b x) + c', 'syntax')
  const params = [...freeSyms(raw)].filter(v => v !== 'x').sort(), e = simplify(resolve(raw, own, ['x', ...params]))
  if (!has(e, 'x')) throw new MathError('The formula needs the letter x, which stands for the input column')
  const left = params.filter(v => has(e, v))
  if (!left.length) throw new MathError('The formula has no letter to find besides x, such as a or b')
  if (left.length > 8) throw new MathError('Use at most 8 letters besides x')
  return { e, params: left, latex: toLatex(raw) }
}
/** Start values such as "a = 200, b = 0.001". */
export function readGuess(src: string, params: string[], scope: Scope): Map<string, number> {
  const out = new Map<string, number>()
  for (const p of src.split(/[,;\n]/).map(t => t.trim()).filter(Boolean)) {
    const m = /^([a-zA-Z]\w*)\s*=\s*(.+)$/.exec(p), k = m && params.find(q => q === m[1] || q.replace('_', '') === m[1])
    if (!m || !k) throw new MathError(m ? `The formula has no letter ${m[1]}. It has ${params.join(', ')}.` : `Write the start values as ${params.map((q, i) => `${q} = ${i + 1}`).join(', ')}`, 'syntax')
    const z = approx(simplify(resolve(readInput(m[2], scope), scope)), 17)
    if (!z.im.isZero()) throw new MathError('Start values must be real')
    out.set(k, z.re.toNumber())
  }
  return out
}
/** Adds the predictions to a fit that came from the worker. */
export function withPredict(m: Model, d: OwnData): OwnFit {
  const v = ['x', ...m.params], value = compileReal(m.e, v), slopes = m.params.map(p => compileReal(simplify(diff(m.e, p)), v)), p = d.coef.map(c => c.value), { inv, w } = d.spread
  return { ...d, predict: ([t]) => { const q = value(t, ...p), u = slopes.map((s, i) => s(t, ...p) / w[i]), h = Math.max(0, u.reduce((s, r, i) => s + r * inv[i].reduce((a, z, j) => a + z * u[j], 0), 0)), a = d.crit * Math.sqrt(d.s2 * h), b = d.crit * Math.sqrt(d.s2 * (1 + h)); return { y: q, mean: [q - a, q + a], single: [q - b, q + b] } } }
}
export const ownFit = (m: Model, x: number[], y: number[], guess: Map<string, number>, level = 0.95): OwnFit => withPredict(m, fitOwn(m, x, y, guess, level))
export function fitOwn(m: Model, x: number[], y: number[], guess: Map<string, number>, level = 0.95): OwnData {
  const n = y.length, k = m.params.length, df = n - k
  if (df < 0) throw new MathError(`This formula has ${k} letters to find, so it needs at least ${k} complete rows. There ${n === 1 ? 'is' : 'are'} ${n}.`)
  if (new Set(x).size < k) throw new MathError(`This formula needs at least ${k} different x values`)
  const v = ['x', ...m.params], value = compileReal(m.e, v), slopes = m.params.map(p => { const e = simplify(diff(m.e, p)); return { e, f: compileReal(e, v) } }), f: Curve = (t, p) => [value(t, ...p), slopes.map(s => s.f(t, ...p))]
  // Letters that only multiply something are solved for exactly at each start, so that just the others are searched
  const straight: number[] = []
  m.params.forEach((_, i) => { if ([...straight, i].every(j => !has(slopes[i].e, m.params[j]) && !has(slopes[j].e, m.params[i]))) straight.push(i) })
  const curved = m.params.map((_, i) => i).filter(i => !straight.includes(i)), every = Math.ceil(n / 200), X = x.filter((_, i) => i % every === 0), Y = y.filter((_, i) => i % every === 0)
  const cost = (p: number[]) => { let s = 0; for (let i = 0; i < X.length; i++) s += (Y[i] - value(X[i], ...p)) ** 2; return Number.isFinite(s) ? s : Infinity }
  const settle = (p0: number[], free: number[]): number[] | null => {
    if (!free.length) return p0
    const p = p0.map((q, i) => (free.includes(i) ? 0 : q)), J = X.map(t => free.map(i => slopes[i].f(t, ...p))), w = free.map((_, j) => Math.hypot(...J.map(r => r[j])) || 1), r = X.map((t, i) => Y[i] - value(t, ...p))
    const A = free.map((_, a) => free.map((__, b) => J.reduce((s, q) => s + (q[a] / w[a]) * (q[b] / w[b]), 0) + (a === b ? 1e-12 : 0))), s = linear(A, free.map((_, a) => J.reduce((q, row, i) => q + (row[a] / w[a]) * r[i], 0)))
    return s && p.map((q, i) => (free.includes(i) ? s[free.indexOf(i)] / w[free.indexOf(i)] : q))
  }
  const next = random(4), lo = Math.min(...x), hi = Math.max(...x), wide = hi - lo || 1, big = Math.max(...x.map(Math.abs)) || 1, tall = Math.max(...y.map(Math.abs)) || 1, sign = () => (next() < 0.35 ? -1 : 1)
  const draw = () => { const t = next(), s = 10 ** (next() * 2.5 - 1.2); return t < 0.35 ? (sign() * s * 2) / wide : t < 0.55 ? lo - 0.2 * wide + 1.4 * wide * next() : t < 0.85 ? sign() * s : t < 0.93 ? sign() * s * big : sign() * s * tall }
  const free = straight.filter(i => !guess.has(m.params[i])), starts: { p: number[]; c: number }[] = [], given = guess.size > 0, tries = curved.every(i => guess.has(m.params[i])) ? 1 : 250 * curved.length + 50
  for (let t = 0; t < tries; t++) { const p = settle(m.params.map((q, i) => guess.get(q) ?? (straight.includes(i) ? 0 : t ? draw() : 1)), free); if (p) { const c = cost(p); if (c < Infinity) starts.push({ p, c }) } }
  if (!starts.length) throw new MathError('The formula has no value at some of the data, whatever its letters are. Give start values, or check the formula.')
  starts.sort((a, b) => a.c - b.c)
  const picked = starts.filter((s, i) => i < 4 || s.c > starts[i - 1].c * (1 + 1e-6)).slice(0, 16)
  // A quick search on at most 200 rows, then the best few on all of them
  const quick = picked.map(s => ({ s, r: improve(f, s.p, X, Y, undefined, 60) })).filter(q => q.r.p.every(Number.isFinite) && Number.isFinite(q.r.sse)).sort((a, b) => a.r.sse - b.r.sse), runs = quick.filter((q, i) => i < 3 || q.r.sse <= quick[0].r.sse * (1 + 1e-6)).map(q => ({ s: q.s, r: improve(f, q.r.p, x, y) })).filter(q => q.r.p.every(Number.isFinite) && Number.isFinite(q.r.sse))
  if (!runs.length) throw new MathError('No fit was found from these start values. Try others.')
  // Different values can give the same curve, as for a wave. Then the smallest ones are used, with few minus signs.
  const least = Math.min(...runs.map(q => q.r.sse)), size = (p: number[]) => p.reduce((s, q) => s + Math.abs(q) * (q < 0 ? 1.01 : 1), 0), win = runs.filter(q => q.r.sse <= least * (1 + 1e-7) + 1e-22 * tall * tall * n).reduce((a, b) => (size(b.r.p) < size(a.r.p) * (1 - 1e-7) ? b : a)), history: number[] = [], { p, sse } = improve(f, win.s.p, x, y, s => history.push(s))
  if (p.some(q => Math.abs(q) > 1e12)) throw new MathError('The best values grow without limit, so this formula does not suit the data. Try another one, or give start values.')
  const fitted = x.map(t => value(t, ...p)), residuals = y.map((q, i) => q - fitted[i]), my = y.reduce((a, b) => a + b, 0) / n, sst = y.reduce((s, q) => s + (q - my) ** 2, 0), J = x.map(t => slopes.map(s => s.f(t, ...p))), w = m.params.map((_, j) => Math.hypot(...J.map(r => r[j])))
  const A = m.params.map((_, a) => m.params.map((__, b) => J.reduce((s, r) => s + (r[a] / w[a]) * (r[b] / w[b]), 0))), inv = w.every(q => q > 0) ? m.params.map((_, j) => linear(A, m.params.map((__, i) => +(i === j)))) : [null]
  // Every scaled column has the length 1, so a large inverse means that two letters do the same work
  if (inv.some((r, j) => !r || !(r[j] > 0 && r[j] < 1e10))) throw new MathError('The data cannot tell the letters of this formula apart: other values fit just as well. Use fewer letters.')
  const s2 = df ? sse / df : NaN, crit = df ? quantile(DISTS.t, (1 - level) / 2, [df], true) : NaN, exact = sse <= 1e-22 * Math.max(sst, 1e-300)
  const coef = m.params.map((name, i): Coef => { const se = Math.sqrt(s2 * inv[i]![i]) / w[i], t = p[i] / se; return { name, value: p[i], se, t: exact ? NaN : t, p: df && !exact ? 2 * DISTS.t.sf(Math.abs(t), [df]) : NaN, ci: [p[i] - crit * se, p[i] + crit * se] } })
  return {
    coef, n, df, sse, ssr: Math.max(0, sst - sse), s: Math.sqrt(s2), r2: sst ? 1 - sse / sst : 1, adj: df && sst ? 1 - (sse / df) / (sst / (n - 1)) : NaN, f: NaN, p: NaN, fitted, residuals, latex: m.latex, history, start: win.s.p, given, spread: { inv: inv as number[][], w }, crit, s2,
    text: toText(subst(m.e, new Map(m.params.map((q, i) => [q, decimal(p[i])])))),
  }
}
