import { dec, type Expr, freeSyms, has, isSym, neg, subst } from './ast'
import { diff } from './calculus'
import { compileReal } from './compile'
import { type Curve, improve } from './curvefit'
import { DISTS, quantile } from './distributions'
import { MathError } from './errors'
import { approx } from './evalnum'
import { emptyScope, readInput, resolve, type Scope } from './evaluate'
import { type Coef, even, type Fit, soften, type Ways } from './fit'
import { linear, random } from './numerical/types'
import { D } from './numeric'
import { toLatex, toText } from './print'
import { simplify } from './simplify'

/** Least squares with any formula: y = f(x) with letters whose best values are found (Levenberg-Marquardt). */
export interface OwnFit extends Fit, Omit<OwnData, 'spread' | 'crit' | 's2'> {}
/** A fit without its functions, so that a worker can send it. */
export interface OwnData extends Omit<Fit, 'predict'> { latex: string; /** The sum of squares after each step. */ history: number[]; start: number[]; /** Whether the search began at values that were given. */ given: boolean; /** What the intervals of a prediction need: the inverse for scaled columns, and the scales. */ spread: { inv: number[][]; w: number[] }; crit: number; s2: number; /** Letters that stopped at one of their limits. */ stuck?: boolean[] }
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
/** Limits on the letters, such as "a > 0, 0 <= b <= 1, c = 2". */
export function readBox(src: string, params: string[], scope: Scope): [number, number][] | undefined {
  const box = params.map((): [number, number] => [-Infinity, Infinity]), value = (t: string) => { const z = approx(simplify(resolve(readInput(t, scope), scope)), 17); if (!z.im.isZero()) throw new MathError('Limits must be real'); return z.re.toNumber() }
  const parts = src.split(/[,;\n]/).map(t => t.trim()).filter(Boolean), fix = (t: string) => t.replace('≤', '<=').replace('≥', '>=')
  for (const t of parts.map(fix)) {
    const q = t.split(/\s*(<=|>=|<|>|=)\s*/), at = q.findIndex((w, i) => i % 2 === 0 && params.some(k => k === w || k.replace('_', '') === w))
    if (at < 0 || (q.length !== 3 && q.length !== 5) || q.some(w => !w)) throw new MathError(`Write limits on ${params.join(', ')} such as ${params[0]} > 0 or 0 <= ${params[0]} <= 10`, 'syntax')
    const j = params.findIndex(k => k === q[at] || k.replace('_', '') === q[at])
    const put = (op: string, v: number) => { if (op !== '>' && op !== '>=') box[j][1] = Math.min(box[j][1], v); if (op !== '<' && op !== '<=') box[j][0] = Math.max(box[j][0], v) }
    if (at + 2 < q.length) put(q[at + 1], value(q[at + 2]))
    if (at > 1) put(q[at - 1].replace(/[<>]/, c => (c === '<' ? '>' : '<')), value(q[at - 2]))
    if (box[j][0] > box[j][1]) throw new MathError(`No value of ${params[j]} meets these limits`)
  }
  return parts.length ? box : undefined
}
export interface OwnWays extends Ways {
  box?: [number, number][]
  /** Errors in x too. The number says how large they are beside the errors in y. */
  across?: number
  /** Good places to begin, beside the random ones. Letters that are left out are found by the search. */
  seeds?: Record<string, number>[]
}
/** The formula with its slope by each letter, for the search. */
export function curveOf(m: Model): Curve {
  const v = ['x', ...m.params], value = compileReal(m.e, v), slopes = m.params.map(p => compileReal(simplify(diff(m.e, p)), v))
  return (t, p) => [value(t, ...p), slopes.map(s => s(t, ...p))]
}
/** Adds the predictions to a fit that came from the worker. */
export function withPredict(m: Model, d: OwnData): OwnFit {
  const v = ['x', ...m.params], value = compileReal(m.e, v), slopes = m.params.map(p => compileReal(simplify(diff(m.e, p)), v)), p = d.coef.map(c => c.value), { inv, w } = d.spread
  return { ...d, predict: ([t]) => { const q = value(t, ...p), u = slopes.map((s, i) => s(t, ...p) / w[i]), h = Math.max(0, u.reduce((s, r, i) => s + r * inv[i].reduce((a, z, j) => a + z * u[j], 0), 0)), a = d.crit * Math.sqrt(d.s2 * h), b = d.crit * Math.sqrt(d.s2 * (1 + h)); return { y: q, mean: [q - a, q + a], single: [q - b, q + b] } } }
}
export const ownFit = (m: Model, x: number[], y: number[], guess: Map<string, number>, level = 0.95, ways?: OwnWays): OwnFit => withPredict(m, fitOwn(m, x, y, guess, level, ways))
export function fitOwn(m: Model, x: number[], y: number[], guess: Map<string, number>, level = 0.95, ways: OwnWays = {}): OwnData {
  const n = y.length, k = m.params.length, df = n - k
  if (df < 0) throw new MathError(`This formula has ${k} letters to find, so it needs at least ${k} complete rows. There ${n === 1 ? 'is' : 'are'} ${n}.`)
  if (new Set(x).size < k) throw new MathError(`This formula needs at least ${k} different x values`)
  const v = ['x', ...m.params], value = compileReal(m.e, v), slopes = m.params.map(p => { const e = simplify(diff(m.e, p)); return { e, f: compileReal(e, v) } }), f: Curve = (t, p) => [value(t, ...p), slopes.map(s => s.f(t, ...p))]
  const W = even(ways.w), u = W?.map(Math.sqrt), { box } = ways, hold = (p: number[]) => (box ? p.map((q, i) => Math.min(box[i][1], Math.max(box[i][0], q))) : p)
  // Letters that only multiply something are solved for exactly at each start, so that just the others are searched
  const straight: number[] = []
  m.params.forEach((_, i) => { if ([...straight, i].every(j => !has(slopes[i].e, m.params[j]) && !has(slopes[j].e, m.params[i]))) straight.push(i) })
  const curved = m.params.map((_, i) => i).filter(i => !straight.includes(i)), every = Math.ceil(n / 200), X = x.filter((_, i) => i % every === 0), Y = y.filter((_, i) => i % every === 0), U = u?.filter((_, i) => i % every === 0)
  const cost = (p: number[]) => { let s = 0; for (let i = 0; i < X.length; i++) s += ((U ? U[i] : 1) * (Y[i] - value(X[i], ...p))) ** 2; return Number.isFinite(s) ? s : Infinity }
  const settle = (p0: number[], free: number[]): number[] | null => {
    if (!free.length) return p0
    const p = p0.map((q, i) => (free.includes(i) ? 0 : q)), J = X.map((t, r) => free.map(i => (U ? U[r] : 1) * slopes[i].f(t, ...p))), w = free.map((_, j) => Math.hypot(...J.map(r => r[j])) || 1), r = X.map((t, i) => (U ? U[i] : 1) * (Y[i] - value(t, ...p)))
    const A = free.map((_, a) => free.map((__, b) => J.reduce((s, q) => s + (q[a] / w[a]) * (q[b] / w[b]), 0) + (a === b ? 1e-12 : 0))), s = linear(A, free.map((_, a) => J.reduce((q, row, i) => q + (row[a] / w[a]) * r[i], 0)))
    return s && p.map((q, i) => (free.includes(i) ? s[free.indexOf(i)] / w[free.indexOf(i)] : q))
  }
  const next = random(4), lo = Math.min(...x), hi = Math.max(...x), wide = hi - lo || 1, big = Math.max(...x.map(Math.abs)) || 1, tall = Math.max(...y.map(Math.abs)) || 1, sign = () => (next() < 0.35 ? -1 : 1)
  const draw = () => { const t = next(), s = 10 ** (next() * 2.5 - 1.2); return t < 0.35 ? (sign() * s * 2) / wide : t < 0.55 ? lo - 0.2 * wide + 1.4 * wide * next() : t < 0.85 ? sign() * s : t < 0.93 ? sign() * s * big : sign() * s * tall }
  const free = straight.filter(i => !guess.has(m.params[i])), starts: { p: number[]; c: number }[] = [], given = guess.size > 0, tries = curved.every(i => guess.has(m.params[i])) ? 1 : 250 * curved.length + 50
  const seeds = given ? [] : ways.seeds ?? []
  for (let t = -seeds.length; t < tries; t++) { const seed = t < 0 ? seeds[t + seeds.length] : {}, raw = settle(hold(m.params.map((q, i) => guess.get(q) ?? seed[q] ?? (straight.includes(i) ? 0 : t ? draw() : 1))), free.filter(i => !(m.params[i] in seed))), p = raw && hold(raw); if (p) { const c = cost(p); if (c < Infinity) starts.push({ p, c }) } }
  if (!starts.length) throw new MathError('The formula has no value at some of the data, whatever its letters are. Give start values, or check the formula.')
  starts.sort((a, b) => a.c - b.c)
  const picked = starts.filter((s, i) => i < 4 || s.c > starts[i - 1].c * (1 + 1e-6)).slice(0, 16)
  // A quick search on at most 200 rows, then the best few on all of them
  const quick = picked.map(s => ({ s, r: improve(f, s.p, X, Y, undefined, 60, { u: U, box }) })).filter(q => q.r.p.every(Number.isFinite) && Number.isFinite(q.r.sse)).sort((a, b) => a.r.sse - b.r.sse), runs = quick.filter((q, i) => i < 3 || q.r.sse <= quick[0].r.sse * (1 + 1e-6)).map(q => ({ s: q.s, r: improve(f, q.r.p, x, y, undefined, 300, { u, box }) })).filter(q => q.r.p.every(Number.isFinite) && Number.isFinite(q.r.sse))
  if (!runs.length) throw new MathError('No fit was found from these start values. Try others.')
  // Different values can give the same curve, as for a wave. Then the smallest ones are used, with few minus signs.
  const least = Math.min(...runs.map(q => q.r.sse)), size = (p: number[]) => p.reduce((s, q) => s + Math.abs(q) * (q < 0 ? 1.01 : 1), 0), win = runs.filter(q => q.r.sse <= least * (1 + 1e-7) + 1e-22 * tall * tall * n).reduce((a, b) => (size(b.r.p) < size(a.r.p) * (1 - 1e-7) ? b : a)), history: number[] = []
  let { p, sse } = improve(f, win.s.p, x, y, s => history.push(s), 300, { u, box }), h: number[] | undefined, sized = NaN
  // Rows far from the curve lose weight, and the curve is fitted again until nothing changes
  if (ways.soft) {
    const far = () => y.map((q, i) => (u ? u[i] : 1) * (q - value(x[i], ...p)))
    for (const kind of ways.soft === 'huber' ? ['huber'] as const : ['huber', 'bisquare'] as const) for (let turn = 0; turn < 100; turn++) { const now = soften(far(), kind, k, 1e-12 * tall).h, next = improve(f, p, x, y, undefined, 40, { u: now.map((q, i) => Math.sqrt(q) * (u ? u[i] : 1)), box }).p, still = next.every((q, i) => Math.abs(q - p[i]) <= 1e-9 * (Math.abs(q) + 1e-9)); p = next; if (still) break }
    ({ h, s: sized } = soften(far(), ways.soft, k, 1e-12 * tall)); sse = far().reduce((a, q) => a + q * q, 0)
  }
  // With errors in x too, the distance is measured to the nearest place of the curve
  let near: ((i: number, p: number[]) => [number, number[]]) | undefined
  if (ways.across) {
    const r2 = ways.across ** 2, climb = compileReal(simplify(diff(m.e, 'x')), v), nil = y.map(() => 0), rows = y.map((_, i) => i)
    near = (i, p) => {
      const c = (d: number) => (y[i] - value(x[i] + d, ...p)) ** 2 + (d * d) / r2
      let d = 0, at = c(0)
      for (let turn = 0; turn < 60; turn++) { const s = climb(x[i] + d, ...p), e = y[i] - value(x[i] + d, ...p) + s * d; let to = (r2 * s * e) / (1 + r2 * s * s), cost = c(to), cut = 0; while (!(cost <= at) && cut++ < 30) { to = (to + d) / 2; cost = c(to) } if (!(cost <= at) || Math.abs(to - d) <= 1e-13 * (Math.abs(x[i]) + Math.abs(to))) break; d = to; at = cost }
      const e = y[i] - value(x[i] + d, ...p), s = climb(x[i] + d, ...p), long = Math.sqrt(at), g = Math.sqrt(1 + r2 * s * s)
      return [Math.sign(e || -d * s) * -long, slopes.map(q => q.f(x[i] + d, ...p) / g)]
    }
    history.length = 0; ({ p, sse } = improve(near, p, rows, nil, s => history.push(s), 300, { u, box }))
  }
  if (p.some(q => Math.abs(q) > 1e12)) throw new MathError('The best values grow without limit, so this formula does not suit the data. Try another one, or give start values.')
  const mass = (i: number) => (W ? W[i] : 1), fitted = x.map(t => value(t, ...p)), residuals = y.map((q, i) => q - fitted[i]), my = y.reduce((a, b, i) => a + b * mass(i), 0) / n, sst = y.reduce((s, q, i) => s + mass(i) * (q - my) ** 2, 0), plain = residuals.reduce((s, q, i) => s + mass(i) * q * q, 0), J = x.map((t, i) => (near ? near(i, p)[1] : slopes.map(s => s.f(t, ...p))).map((q, j) => (box && !(p[j] > box[j][0] && p[j] < box[j][1]) ? 0 : (u ? u[i] : 1) * q))), stuck = m.params.map((_, j) => !!box && !(p[j] > box[j][0] && p[j] < box[j][1])), w = m.params.map((_, j) => (stuck[j] ? 1 : Math.hypot(...J.map(r => r[j]))))
  const A = m.params.map((_, a) => m.params.map((__, b) => J.reduce((s, r) => s + (r[a] / w[a]) * (r[b] / w[b]), 0) + +(a === b && stuck[a]))), inv = w.every(q => q > 0) ? m.params.map((_, j) => linear(A, m.params.map((__, i) => +(i === j)))) : [null]
  // Every scaled column has the length 1, so a large inverse means that two letters do the same work
  if (inv.some((r, j) => !r || !(r[j] > 0 && r[j] < 1e10))) throw new MathError('The data cannot tell the letters of this formula apart: other values fit just as well. Use fewer letters.')
  // A letter that stopped at its limit counts as known
  stuck.forEach((q, j) => { if (q) { inv[j] = m.params.map(() => 0); inv.forEach(r => { r![j] = 0 }) } })
  const s2 = df ? (ways.soft ? sized ** 2 : sse / df) : NaN, crit = df ? quantile(DISTS.t, (1 - level) / 2, [df], true) : NaN, exact = sse <= 1e-22 * Math.max(sst, 1e-300)
  const coef = m.params.map((name, i): Coef => { const se = stuck[i] ? NaN : Math.sqrt(s2 * inv[i]![i]) / w[i], t = p[i] / se; return { name, value: p[i], se, t: exact ? NaN : t, p: df && !exact && !stuck[i] ? 2 * DISTS.t.sf(Math.abs(t), [df]) : NaN, ci: [p[i] - crit * se, p[i] + crit * se] } })
  return {
    ...(h && { weights: h }), ...(box && { stuck }), coef, n, df, sse, ssr: Math.max(0, sst - plain), s: Math.sqrt(s2), r2: sst ? 1 - plain / sst : 1, adj: df && sst ? 1 - (plain / df) / (sst / (n - 1)) : NaN, f: NaN, p: NaN, fitted, residuals, latex: m.latex, history, start: win.s.p, given, spread: { inv: inv as number[][], w }, crit, s2,
    text: toText(subst(m.e, new Map(m.params.map((q, i) => [q, decimal(p[i])])))),
  }
}
