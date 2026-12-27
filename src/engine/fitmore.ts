import { compileReal } from './compile'
import { improve, logisticFit, sineFit } from './curvefit'
import { DISTS, quantile } from './distributions'
import { MathError } from './errors'
import { polyFit } from './fit'
import { curveOf, fitOwn, type OwnData, type OwnWays, readModel } from './nlfit'
import { linear, random } from './numerical/types'

const sum = (v: number[]) => v.reduce((a, b) => a + b, 0), mean = (v: number[]) => sum(v) / v.length
type Seeds = (x: number[], y: number[]) => Record<string, number>[]
export type ShapeId = 'exp' | 'abexp' | 'power' | 'log' | 'inverse' | 'logistic' | 'sine' | 'sigmoid' | 'gauss' | 'rational' | 'bend'
const quiet = <T>(f: () => T[]): T[] => { try { return f() } catch (e) { if (e instanceof MathError) return []; throw e } }
/** Straight line through logarithms, as a place to begin. */
const slope = (u: number[], v: number[]) => { const a = mean(u), b = mean(v); return sum(u.map((q, i) => (q - a) * (v[i] - b))) / sum(u.map(q => (q - a) ** 2)) }
/** Curves that are fitted straight to the data, without logarithms. Places to begin come from the data. */
export const SHAPES: Record<ShapeId, { label: string; f: string; tex: string; seeds?: Seeds; letters?: Record<string, string> }> = {
  exp: { label: 'e exponential', f: 'a*e^(b*x)', tex: 'y=ae^{bx}', seeds: (x, y) => { const s = Math.sign(sum(y)), k = y.map((v, i) => i).filter(i => y[i] * s > 0); return k.length > 1 ? [{ b: slope(k.map(i => x[i]), k.map(i => Math.log(y[i] * s))) }] : [] } },
  abexp: { label: 'ab exponential', f: 'a*b^x', tex: 'y=ab^x', seeds: (x, y) => (y.every(v => v > 0) ? [{ b: Math.exp(slope(x, y.map(Math.log))) }] : []) },
  power: { label: 'Power', f: 'a*x^b', tex: 'y=ax^b', seeds: (x, y) => (x.every(v => v > 0) && y.every(v => v > 0) ? [{ b: slope(x.map(Math.log), y.map(Math.log)) }] : []) },
  log: { label: 'Logarithmic', f: 'a + b*ln(x)', tex: 'y=a+b\\ln x' }, inverse: { label: 'Inverse', f: 'a + b/x', tex: 'y=a+b/x' },
  logistic: { label: 'Logistic (S-curve)', f: 'a/(1 + e^(-b*(x - c)))', tex: 'y=\\dfrac{a}{1+e^{-b(x-c)}}', seeds: (x, y) => quiet(() => { const { b, c } = logisticFit(x, y); return [{ b, c }] }), letters: { a: 'the level it approaches', b: 'how fast it changes', c: 'where half the level is reached' } },
  sigmoid: { label: 'S-curve between two levels', f: 'a + d/(1 + e^(-b*(x - c)))', tex: 'y=a+\\dfrac{d}{1+e^{-b(x-c)}}', seeds: (x, y) => { const lo = Math.min(...x), w = Math.max(...x) - lo || 1; return [2, 5, 12, 30].flatMap(k => [0.2, 0.35, 0.5, 0.65, 0.8].map(q => ({ b: k / w, c: lo + q * w }))).concat(quiet(() => { const m = Math.min(...y), { b, c } = logisticFit(x, y.map(v => v - m)); return [{ b, c }] })) }, letters: { a: 'the first level', b: 'how fast it changes', c: 'the middle of the step', d: 'the height of the step' } },
  gauss: { label: 'Gaussian (bell)', f: 'a*e^(-(x - m)^2/(2*s^2))', tex: 'y=a\\,e^{-(x-m)^2/(2s^2)}', seeds: (x, y) => { const lo = Math.min(...x), w = Math.max(...x) - lo || 1, top = y.reduce((b, v, i) => (Math.abs(v) > Math.abs(y[b]) ? i : b), 0); return [0.03, 0.08, 0.2, 0.5].flatMap(k => [x[top], lo + w / 2, lo, lo + w].map(m => ({ m, s: k * w }))) }, letters: { a: 'the height', m: 'the middle', s: 'the width, as a standard deviation' } },
  sine: { label: 'Sine wave', f: 'a*sin(b*x + c) + d', tex: 'y=a\\sin(bx+c)+d', seeds: (x, y) => quiet(() => [sineFit(x, y)].map(({ a, b, c, d }) => ({ a, b, c, d }))), letters: { a: 'the height of the wave', b: 'the speed, in radians', c: 'the shift, in radians', d: 'the middle' } },
  rational: { label: 'Rational', f: '(a + b*x)/(1 + c*x)', tex: 'y=\\dfrac{a+bx}{1+cx}', seeds: x => { const w = Math.max(...x.map(Math.abs)) || 1, neg = Math.min(...x) < 0; return [0.1, 0.5, 2, 10, 50].flatMap(k => [k / w, ...(neg ? [] : [-0.5 / w])]).map(c => ({ c: neg ? c / 60 : c })) } },
  bend: { label: 'Two lines that meet', f: 'a + b*x + d*(x - c + abs(x - c))/2', tex: 'y=a+bx+d\\,\\max(x-c,\\,0)', seeds: x => { const q = [...new Set(x)].sort((a, b) => a - b); return Array.from({ length: Math.min(40, 2 * q.length) }, (_, i, l = Math.min(40, 2 * q.length)) => { const t = ((i + 0.5) / l) * (q.length - 1), k = Math.floor(t); return { c: q[k] + (t - k) * (q[Math.min(k + 1, q.length - 1)] - q[k]) } }) }, letters: { a: 'the height at x = 0', b: 'the first slope', c: 'where the lines meet', d: 'the change of slope' } },
}
export const SHAPE_IDS = Object.keys(SHAPES) as ShapeId[]
/** Fits one of the curves above, with a check for a jump to infinity inside the data. */
export function fitShape(id: ShapeId, x: number[], y: number[], level = 0.95, ways: OwnWays = {}): OwnData {
  if ((id === 'log' || id === 'power') && x.some(v => v <= 0)) throw new MathError('This curve needs every x value to be positive')
  if (id === 'inverse' && x.includes(0)) throw new MathError('This curve cannot use x = 0')
  const flat = 'The data shows no bend, so one straight line is enough'
  let d: OwnData
  try { d = fitOwn(readModel(SHAPES[id].f), x, y, new Map(), level, { ...ways, seeds: SHAPES[id].seeds?.(x, y) }) } catch (e) { throw id === 'bend' && e instanceof MathError && e.message.includes('apart') ? new MathError(flat) : e }
  const c = d.coef.find(q => q.name === 'c')?.value ?? 0, lo = Math.min(...x), hi = Math.max(...x)
  if (id === 'rational' && c && -1 / c >= lo && -1 / c <= hi) throw new MathError('The best rational curve jumps to infinity between the points, so it does not suit this data')
  if (id === 'bend' && (c <= lo || c >= hi)) throw new MathError(flat)
  return d
}

/** Numbers that judge a fit with k letters. Lower AICc and BIC are better, and only differences between fits of the same data matter. */
export function scores(res: number[], k: number, w?: number[]) {
  const n = res.length, sse = res.reduce((s, r, i) => s + (w ? w[i] : 1) * r * r, 0), K = k + 1, base = n * Math.log(Math.max(sse, 1e-300) / n)
  return { rmse: Math.sqrt(sse / n), mae: mean(res.map(Math.abs)), aicc: n - K - 1 > 0 ? base + 2 * K + (2 * K * (K + 1)) / (n - K - 1) : Infinity, bic: base + K * Math.log(n) }
}
/** Shapiro-Wilk test of a bell shape, after Royston (1995). */
export function shapiro(v: number[]): { w: number; p: number } | null {
  const n = v.length, x = [...v].sort((a, b) => a - b), m0 = mean(x), ss = sum(x.map(t => (t - m0) ** 2))
  if (n < 4 || n > 5000 || !(ss > 0)) return null
  const z = (q: number) => quantile(DISTS.normal, q, [0, 1]), m = x.map((_, i) => z((i + 1 - 0.375) / (n + 0.25))), mm = sum(m.map(t => t * t)), u = 1 / Math.sqrt(n), poly = (c: number[], t: number) => c.reduceRight((s, q) => s * t + q, 0)
  const an = poly([m[n - 1] / Math.sqrt(mm), 0.221157, -0.147981, -2.07119, 4.434685, -2.706056], u), a = Array<number>(n).fill(0)
  if (n > 5) { const an1 = poly([m[n - 2] / Math.sqrt(mm), 0.042981, -0.293762, -1.752461, 5.682633, -3.582633], u), e = (mm - 2 * m[n - 1] ** 2 - 2 * m[n - 2] ** 2) / (1 - 2 * an ** 2 - 2 * an1 ** 2); m.forEach((t, i) => { a[i] = t / Math.sqrt(e) }); a[n - 2] = an1; a[1] = -an1 }
  else { const e = (mm - 2 * m[n - 1] ** 2) / (1 - 2 * an ** 2); m.forEach((t, i) => { a[i] = t / Math.sqrt(e) }) }
  a[n - 1] = an; a[0] = -an
  const w = Math.min(1, sum(a.map((t, i) => t * x[i])) ** 2 / ss), l = Math.log(n)
  if (w > 1 - 1e-14) return { w: 1, p: 1 }
  let g = Math.log(1 - w), mu: number, sd: number
  if (n <= 11) { const c = -2.273 + 0.459 * n; if (g >= c) return { w, p: 0 }; g = -Math.log(c - g); mu = poly([0.544, -0.39978, 0.025054, -0.0006714], n); sd = Math.exp(poly([1.3822, -0.77857, 0.062767, -0.0020322], n)) } else { mu = poly([-1.5861, -0.31082, -0.083751, 0.0038915], l); sd = Math.exp(poly([-0.4803, -0.082676, 0.0030302], l)) }
  return { w, p: DISTS.normal.sf((g - mu) / sd, [0, 1]) }
}
export interface Check { name: string; value: string; p: number; good: string; bad: string }
/** Tests of what the residuals should look like: bell-shaped, without a pattern along x, and with an even spread. */
export function checks(res: number[], along: number[], fitted: number[], k: number, line: { x: number[]; y: number[] } | null): { list: Check[]; dw: number } {
  const n = res.length, order = along.map((_, i) => i).sort((a, b) => along[a] - along[b] || a - b), r = order.map(i => res[i]), ss = sum(r.map(v => v * v)), list: Check[] = []
  if (!(ss > 0) || n <= k + 1) return { list, dw: NaN }
  const sw = shapiro(res)
  if (sw) list.push({ name: 'Bell-shaped (Shapiro-Wilk)', value: `W = ${sw.w.toFixed(4)}`, p: sw.p, good: 'The errors look bell-shaped.', bad: 'The errors are not bell-shaped, so the intervals are rough. Look for outliers.' })
  const signs = r.filter(v => v !== 0).map(Math.sign), up = signs.filter(v => v > 0).length, down = signs.length - up
  if (up > 1 && down > 1 && signs.length >= 10) { const runs = 1 + signs.slice(1).filter((v, i) => v !== signs[i]).length, m = 1 + (2 * up * down) / (up + down), v = ((m - 1) * (m - 2)) / (up + down - 1), z = (runs - m) / Math.sqrt(v); list.push({ name: 'No pattern along x (runs test)', value: `${runs} runs, ${m.toFixed(1)} expected`, p: 2 * DISTS.normal.sf(Math.abs(z), [0, 1]), good: 'The errors change sign as often as chance would.', bad: runs < m ? 'Errors of the same sign come in groups, so another shape may fit better.' : 'The errors change sign more often than chance would.' }) }
  const sq = res.map(v => v * v), mf = mean(fitted), sf = sum(fitted.map(v => (v - mf) ** 2)), ms = mean(sq), st = sum(sq.map(v => (v - ms) ** 2))
  if (sf > 0 && st > 0 && n >= 8) { const c = sum(sq.map((v, i) => (v - ms) * (fitted[i] - mf))), lm = (n * c * c) / (sf * st); list.push({ name: 'Even spread (Breusch-Pagan)', value: `χ² = ${lm.toFixed(3)}`, p: DISTS.chisq.sf(lm, [1]), good: 'The errors are about as large everywhere.', bad: 'The errors grow or shrink along the curve. Weights can help.' }) }
  // Rows with the same x show how large the errors are without any curve
  if (line) {
    const groups = new Map<number, number[]>(); line.x.forEach((v, i) => groups.set(v, [...(groups.get(v) ?? []), line.y[i]]))
    const pure = sum([...groups.values()].map(g => { const m = mean(g); return sum(g.map(v => (v - m) ** 2)) })), dp = n - groups.size, dl = groups.size - k
    if (dp > 0 && dl > 0 && pure > 0) { const F = Math.max(0, ss - pure) / dl / (pure / dp); list.push({ name: 'Right shape (lack of fit)', value: `F = ${F.toFixed(3)}`, p: DISTS.f.sf(F, [dl, dp]), good: 'Repeated x values show no sign of a wrong shape.', bad: 'The curve misses the averages at repeated x values, so the shape is wrong.' }) }
  }
  return { list, dw: sum(r.slice(1).map((v, i) => (v - r[i]) ** 2)) / ss }
}

export type Shrink = 'ridge' | 'lasso' | 'net'
export interface Shrunk { coef: { name: string; value: number }[]; lambda: number; auto: boolean; text: string; r2: number; fitted: number[]; residuals: number[]; n: number; /** The scaled coefficients for every strength. */ path: { lambda: number; b: number[] }[]; cv: { lambda: number; error: number }[]; predict: (x: number[]) => number }
/** Coefficients of scaled columns: least of |y - Xb|²/2n + λ(α|b|₁ + (1 - α)|b|²/2). G and c are XᵀX/n and Xᵀy/n. */
function settle(G: number[][], c: number[], l: number, mix: number, b0: number[]): number[] {
  const k = c.length
  if (mix === 0) return linear(G.map((r, i) => r.map((v, j) => v + (i === j ? l : 0))), c) ?? b0
  const b = [...b0], size = Math.max(...c.map(Math.abs)) || 1
  for (let turn = 0; turn < 5000; turn++) {
    let moved = 0
    for (let j = 0; j < k; j++) { let g = c[j]; for (let i = 0; i < k; i++) if (i !== j) g -= G[j][i] * b[i]; const v = (Math.sign(g) * Math.max(0, Math.abs(g) - l * mix)) / (G[j][j] + l * (1 - mix)); moved = Math.max(moved, Math.abs(v - b[j])); b[j] = v }
    if (moved < 1e-10 * size) break
  }
  return b
}
/** Ridge, lasso and elastic net for several inputs, or for powers of one input. The strength λ comes from 10-fold cross-validation when it is not given. */
export function shrink(cols: number[][], y: number[], names: string[], terms: string[], kind: Shrink, given: number | null, mix0 = 0.5, row: (x: number[]) => number[] = x => x): Shrunk {
  const n = y.length, k = cols.length, mix = kind === 'ridge' ? 0 : kind === 'lasso' ? 1 : mix0
  if (n < 4) throw new MathError('Shrinkage needs at least four complete rows')
  if (given !== null && !(given >= 0)) throw new MathError('The strength λ must be zero or more')
  if (!(mix >= 0 && mix <= 1)) throw new MathError('The share of lasso must be from 0 to 1')
  const prepare = (use: number[]) => {
    const m = cols.map(c => mean(use.map(i => c[i]))), s = cols.map((c, j) => Math.sqrt(mean(use.map(i => (c[i] - m[j]) ** 2)))), my = mean(use.map(i => y[i])), Z = cols.map((c, j) => use.map(i => (s[j] > 0 ? (c[i] - m[j]) / s[j] : 0))), t = use.map(i => y[i] - my), N = use.length
    return { m, s, my, G: Z.map((a, i) => Z.map((b, j) => a.reduce((q, v, r) => q + v * b[r], 0) / N + (i === j && !(s[i] > 0) ? 1 : 0))), c: Z.map(a => a.reduce((q, v, r) => q + v * t[r], 0) / N) }
  }
  const all = prepare(y.map((_, i) => i)), flat = all.s.findIndex(v => !(v > 0))
  if (flat >= 0) throw new MathError(`Every ${names[flat]} value is the same, so it cannot help. Remove it.`)
  const top = (Math.max(...all.c.map(Math.abs)) || 1) / Math.max(mix, 0.01), L = Array.from({ length: 60 }, (_, i) => top * 10 ** ((-i * (mix < 0.01 ? 7 : 5)) / 59)), track = (d: typeof all) => { let b = Array<number>(k).fill(0); return L.map(l => (b = settle(d.G, d.c, l, mix, b))) }
  const path = track(all).map((b, i) => ({ lambda: L[i], b })), next = random(11), mixed = y.map((_, i) => i)
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [mixed[i], mixed[j]] = [mixed[j], mixed[i]] }
  const folds = Math.min(10, n), miss = L.map(() => 0)
  for (let q = 0; q < folds; q++) { const out = mixed.filter((_, i) => i % folds === q), d = prepare(mixed.filter((_, i) => i % folds !== q)); track(d).forEach((b, i) => { for (const r of out) miss[i] += (y[r] - d.my - b.reduce((s, v, j) => s + (d.s[j] > 0 ? (v * (cols[j][r] - d.m[j])) / d.s[j] : 0), 0)) ** 2 }) }
  const cv = L.map((lambda, i) => ({ lambda, error: Math.sqrt(miss[i] / n) })), pick = cv.reduce((a, b) => (b.error < a.error * (1 - 1e-9) ? b : a)), lambda = given ?? pick.lambda, near = path.reduce((a, b) => (Math.abs(b.lambda - lambda) < Math.abs(a.lambda - lambda) ? b : a))
  const b = settle(all.G, all.c, lambda, mix, near.b), v = b.map((q, j) => q / all.s[j]), c0 = all.my - sum(v.map((q, j) => q * all.m[j])), at = (r: number[]) => c0 + sum(v.map((q, j) => q * r[j])), fitted = y.map((_, i) => at(cols.map(c => c[i]))), residuals = y.map((q, i) => q - fitted[i]), sst = sum(y.map(q => (q - all.my) ** 2)), g = (q: number) => Number(Math.abs(q).toPrecision(12))
  return { coef: [{ name: 'constant', value: c0 }, ...names.map((name, j) => ({ name, value: v[j] }))], lambda, auto: given === null, n, path, cv, fitted, residuals, r2: sst ? 1 - sum(residuals.map(q => q * q)) / sst : 1, predict: x => at(row(x)), text: `${c0 < 0 ? '-' : ''}${g(c0)}${v.map((q, j) => (q ? ` ${q < 0 ? '-' : '+'} ${g(q)}*${terms[j]}` : '')).join('')}` }
}

export interface Rival { id: string; label: string; k: number; r2: number; adj: number; rmse: number; aicc: number; bic: number; /** The usual error on rows that the fit did not see. */ cv: number; text: string; f: string; p: number[] }
export interface Contest { rows: Rival[]; left: { label: string; why: string }[]; pick: string; say: string; warn: string[] }
const POWERS = ['a + b*x', 'a + b*x + c*x^2', 'a + b*x + c*x^2 + d*x^3', 'a + b*x + c*x^2 + d*x^3 + k*x^4']
/** Fits every shape to the same rows and compares them. The choice rests on AICc, with a check on rows that were left out, and never on R² alone. */
export function contest(x: number[], y: number[], w?: number[]): Contest {
  const n = y.length, rows: Rival[] = [], left: Contest['left'] = [], my = mean(y), sst = sum(y.map(v => (v - my) ** 2))
  if (n < 5) throw new MathError('A comparison needs at least five complete rows')
  if (new Set(x).size < 3) throw new MathError('A comparison needs at least three different x values')
  if (!(sst > 0)) throw new MathError('Every y value is the same, so there is nothing to compare')
  const next = random(7), mixed = x.map((_, i) => i), folds = Math.min(10, n)
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [mixed[i], mixed[j]] = [mixed[j], mixed[i]] }
  const cross = (fit: (use: number[]) => (t: number) => number) => { let s = 0; for (let q = 0; q < folds; q++) { const f = fit(mixed.filter((_, i) => i % folds !== q)); for (const r of mixed.filter((_, i) => i % folds === q)) s += (y[r] - f(x[r])) ** 2 } return Math.sqrt(s / n) }
  const add = (id: string, label: string, f: string, p: number[], res: number[], text: string, cv: () => number) => {
    const k = p.length, s = scores(res, k, w), sse = sum(res.map(v => v * v)), tiny = sse <= 1e-20 * sst
    if (n - k - 2 <= 0) { left.push({ label, why: `It needs at least ${k + 3} rows` }); return }
    let e = NaN; try { e = cv() } catch (q) { if (!(q instanceof MathError)) throw q }
    const K = k + 1, perfect = n * Math.log((1e-20 * sst) / n)
    rows.push({ id, label, k, r2: 1 - sse / sst, adj: 1 - sse / (n - k) / (sst / (n - 1)), rmse: s.rmse, aicc: tiny ? perfect + 2 * K + (2 * K * (K + 1)) / (n - K - 1) : s.aicc, bic: tiny ? perfect + K * Math.log(n) : s.bic, cv: e, text, f, p })
  }
  const go = (label: string, f: () => void) => { try { f() } catch (e) { if (!(e instanceof MathError)) throw e; left.push({ label, why: e.message }) } }
  POWERS.forEach((f, i) => { const label = ['Straight line', 'Quadratic', 'Cubic', 'Polynomial of degree 4'][i]; go(label, () => { if (new Set(x).size < i + 3) throw new MathError(`It needs at least ${i + 3} different x values`); const d = polyFit(x, y, i + 1, 0.95, { w }); add(i ? `poly${i + 1}` : 'line', label, f, d.coef.map(c => c.value), d.residuals, d.text, () => cross(u => { const q = polyFit(u.map(r => x[r]), u.map(r => y[r]), i + 1, 0.95, { w: w && u.map(r => w[r]) }); return t => q.predict([t]).y })) }) })
  for (const id of SHAPE_IDS) if (id !== 'abexp') go(SHAPES[id].label, () => {
    const d = fitShape(id, x, y, 0.95, { w }), f = curveOf(readModel(SHAPES[id].f)), p = d.coef.map(c => c.value)
    add(id, id === 'exp' ? 'Exponential' : SHAPES[id].label, SHAPES[id].f, p, d.residuals, d.text, () => cross(u => { const q = improve(f, p, u.map(r => x[r]), u.map(r => y[r]), undefined, 60, { u: w && u.map(r => Math.sqrt(w[r])) }).p; return t => f(t, q)[0] }))
  })
  if (!rows.length) throw new MathError('No shape could be fitted to this data')
  rows.sort((a, b) => a.aicc - b.aicc || a.k - b.k)
  // Differences of less than 2 say nothing, so the simplest of those shapes wins, and then the one that predicts best
  const close = rows.filter(r => r.aicc < rows[0].aicc + 2), k = Math.min(...close.map(r => r.k)), pick = close.filter(r => r.k === k).reduce((a, b) => (b.cv < a.cv ? b : a)), high = rows.reduce((a, b) => (b.r2 > a.r2 + 1e-12 ? b : a)), warn: string[] = []
  if (high.id !== pick.id) warn.push(`${high.label} has the highest R², but that alone is no reason to choose it: a curve with more letters always comes closer to the points.`)
  for (const r of rows) if (r.cv > 1.8 * r.rmse && r.cv > 1.3 * pick.cv && r.r2 >= pick.r2) warn.push(`${r.label} predicts rows that it did not see much worse than the rows it was fitted to, which is a sign of overfitting.`)
  const rival = rows.filter(r => Number.isFinite(r.cv)).reduce((a, b) => (b.cv < a.cv ? b : a), pick)
  if (rival.cv < 0.9 * pick.cv) warn.push(`${rival.label} predicts rows that were left out better, so it deserves a look too.`)
  if (n < 12) warn.push(`With ${n} rows no comparison is certain.`)
  return { rows, left, pick: pick.id, warn, say: close.length > 1 ? `${pick.label} is a good choice. ${close.length - 1} other ${close.length === 2 ? 'shape is' : 'shapes are'} about as likely, and this one ${close.every(r => r === pick || r.k > k) ? 'has the fewest letters' : 'is among the simplest'}.` : `${pick.label} is the best choice. The next best shape${rows[1] ? `, ${rows[1].label.toLowerCase()},` : ''} is clearly less likely.` }
}
/** The value of a compared curve, or of a curve with other letters. */
export const curveAt = (f: string, p: number[]): ((x: number) => number) => { const m = readModel(f), g = compileReal(m.e, ['x', ...m.params]); return x => g(x, ...p) }
/** Powers of one input as columns, for shrinkage. */
export const powers = (x: number[], degree: number) => ({ cols: Array.from({ length: degree }, (_, i) => x.map(v => v ** (i + 1))), names: Array.from({ length: degree }, (_, i) => (i ? `x^${i + 1}` : 'x')), row: ([v]: number[]) => Array.from({ length: degree }, (_, i) => v ** (i + 1)) })
