import { simplify } from '../simplify'
import { diff } from '../calculus'
import { compileReal } from '../compile'
import { MathError } from '../errors'
import { eig, Z } from '../linalg/numeric'
import { toLatex, toText } from '../print'
import { findLow, LOWS, type LowMethod, type LowRun, type LowTask, measuredGrad, measuredHess } from './optimise'
import { blank, curveOf, logPoints, quiet, type Reader, relative, sharpRoot, split, store, tex, text } from './read'
import { pickOther } from './curves'
import { finite, linear, type NumAnswer, orderOf, type Series } from './types'
import { readInput } from '../evaluate'

const nameOf = (id: string) => LOWS.find(m => m.id === id)!.name
/** The lowest or highest point of a function of one or more letters. */
export function solveOptimum(r: Reader): NumAnswer {
  const id = r.q.method as LowMethod, M = LOWS.find(m => m.id === id)!, top = r.q.goal === 'max', word = top ? 'highest' : 'lowest', sign = top ? -1 : 1
  let raw = r.expr('f', 'a function')
  if (raw.k === 'rel' && raw.op === '=') raw = raw.r
  const v = r.letters(raw), n = v.length
  if (!n) throw new MathError('The function has no letter that can change')
  if (n > 6) throw new MathError('Use at most 6 letters')
  if (M.one && n > 1) throw new MathError(`${M.name} works with one letter, and this function has ${v.join(', ')}. Use a gradient method or a direct method, such as BFGS or Nelder-Mead.`)
  const F = r.fun(raw, v), f = (x: number[]) => sign * F.f(...x), one = n === 1, d1 = quiet(() => v.map(q => simplify(diff(F.e, q)))), d2 = d1 && quiet(() => d1.map(e => v.map(q => simplify(diff(e, q)))))
  const c1 = d1 && quiet(() => d1.map(e => compileReal(e, v))), c2 = d2 && quiet(() => d2.map(row => row.map(e => compileReal(e, v)))), grad = c1 ? (x: number[]) => c1.map(g => sign * g(...x)) : measuredGrad(f), hess = c2 ? (x: number[]) => c2.map(row => row.map(g => sign * g(...x))) : measuredHess(f)
  if (!c1 && M.slope) r.notes.push('The derivative has no formula here, so slopes are measured from nearby values.')
  let [a, b] = [0, 0], start: number[]
  if (M.one) { [a, b] = r.range(); start = [(a + b) / 2] } else {
    const s = split(r.text('start')).map(t => r.constant(readInput(t, r.scope), 'the start'))
    if (s.length !== n) throw new MathError(`Give a start for ${v.join(', ')}: ${n === 1 ? 'one number' : `${n} numbers with commas between them, such as ${v.map((_, i) => i + 1).join(', ')}`}`)
    start = s
  }
  const rate = id === 'descent' && r.text('rate') ? r.value('rate', 'the step size') : null
  if (rate !== null && !(rate > 0)) throw new MathError('The step size must be above 0')
  const task: LowTask = { f, grad, hess, a, b, start, tol: r.tol(), max: r.whole('max', 'the number of steps', 1, 20000), rate }, run = (m: LowMethod) => findLow(m, task), able = LOWS.filter(m => m.one === M.one), runs = new Map(able.map(m => [m.id, run(m.id)])), main = runs.get(id)!
  const point = (x: number[], d = 12) => (one ? `${toLatex({ k: 'sym', name: v[0] })}\\approx ${tex(x[0], d)}` : `(${v.map(q => toLatex({ k: 'sym', name: q })).join(',')})\\approx(${x.map(q => tex(q, d)).join(',\\;')})`), out = blank(`\\text{${top ? 'Highest' : 'Lowest'} point of }\\;${F.latex}`)
  out.ok = main.ok; out.notes = r.notes
  const x = main.x, H = main.ok ? hess(x) : null, bend = H && finite(...H.flat()) ? eig(Z.from(H)).values.map(z => z[0]) : null, g = main.ok ? grad(x) : [NaN], level = finite(...g) && Math.hypot(...g) < 1e-3 * Math.max(1, Math.abs(f(x))), size = bend ? Math.max(...bend.map(Math.abs)) : 0
  const kind = !bend || !level ? 'unknown' : bend.every(q => q > 1e-7 * Math.max(1, size)) ? 'low' : bend.every(q => q < -1e-7 * Math.max(1, size)) ? 'high' : bend.some(q => q < -1e-7 * Math.max(1, size)) ? 'saddle' : 'flat'
  // The answer is made sharper with a few Newton steps, and the difference is the error
  let best: number[] | null = null
  if (kind === 'low') {
    const s = one && d1 && d2 ? sharpRoot(d1[0], d2[0][0], v[0], x[0]) : null
    if (s !== null) best = [s]; else { let y = x; for (let k = 0; k < 6; k++) { const h = linear(hess(y), grad(y).map(q => -q)); if (!h) break; y = y.map((q, i) => q + h[i]) } if (finite(...y) && Math.hypot(...y.map((q, i) => q - x[i])) < 1e-2 * Math.max(1, Math.hypot(...x))) best = y }
  }
  const away = (y: number[]) => (best ? Math.hypot(...y.map((q, i) => q - best![i])) : NaN), last = main.steps[main.steps.length - 1], count = (q: LowRun) => Math.max(0, q.steps.length - 1), wrong = kind === 'high' || kind === 'saddle'
  out.answer = main.ok ? `${point(x)},\\quad f\\approx ${tex(sign * last.f)}` : '\\text{No result}'
  if (main.ok) out.store = one ? store(x[0]) : `{${x.map(store).join(', ')}}`
  out.say = main.ok ? `${M.name} stopped after ${count(main)} ${count(main) === 1 ? 'step' : 'steps'}, with ${main.evals} evaluations${M.slope ? ' of the function and its slopes' : ''}.` : `${main.why}${/\.$/.test(main.why) ? '' : '.'}`
  if (wrong) { out.ok = false; out.answer = `${point(x)}\\;\\text{ is not a ${word} point}` ; out.store = ''; out.warnings.push(`${kind === 'saddle' ? 'This is a saddle: the function rises in one direction and falls in another.' : `This is a ${top ? 'lowest' : 'highest'} point.`} ${id === 'newtonmin' || id === 'newton1' ? "Newton's method goes to any level place. Start closer, or use BFGS." : 'Start somewhere else.'}`) }
  if (main.ok && !wrong) { const e = best ? away(x) : last.gap; out.error = { value: e, relative: relative(e, Math.hypot(...(best ?? x))), kind: best ? 'known' : 'estimated' } }
  if (main.ok) {
    out.facts.push({ name: 'Value of the function', value: sign * last.f, digits: 14 })
    if (c1 && level) out.facts.push({ name: n > 1 ? 'Length of the gradient' : 'Slope there', value: Math.hypot(...g), digits: 3, tip: 'At a lowest or highest point of a smooth function this is zero.' })
    if (bend && level) { out.facts.push({ name: n > 1 ? 'Bends (eigenvalues of the Hessian)' : 'Second derivative there', value: bend.map(q => text(sign * q, 5)).join(', '), tip: 'All above zero at a lowest point, and all below zero at a highest point.' }); const lo = Math.min(...bend.map(Math.abs)); if (n > 1 && lo > 0) out.facts.push({ name: 'Condition number', value: size / lo, digits: 4, tip: 'How narrow the valley is. Above about 100, gradient descent becomes very slow.' }) }
    if (kind === 'flat') out.warnings.push(`The function is almost flat here in some direction, so the place is less certain than the value.`)
    if (!level && c1 && finite(...g) && !M.one) out.warnings.push('The slope is not zero here. The function has a corner at this place, or the search stopped too early.')
  }
  const e = main.steps.map(s => away(s.x)), p = best && ['newtonmin', 'newton1', 'golden'].includes(id) ? orderOf(e) : null
  if (p) out.facts.push({ name: 'Order of convergence', value: p, digits: 3, tip: 'Measured from the last steps. 1 means that the error shrinks by the same factor each time, and 2 that the number of correct digits doubles.' })
  if (M.one) {
    if (main.ok && (x[0] < a || x[0] > b)) out.warnings.push('This place lies outside the interval.')
    const at = Array.from({ length: 801 }, (_, i) => a + ((b - a) * i) / 800), low = at.reduce((s, t) => (f([t]) < f([s]) ? t : s), at[0])
    if (main.ok && f([low]) < last.f - 1e-9 * Math.max(1, Math.abs(last.f))) out.warnings.push(`There is a ${top ? 'higher' : 'lower'} place in this interval, near ${v[0]} = ${text(low, 4)}. These methods expect a single ${top ? 'hill' : 'valley'}, so choose a smaller interval.`)
    if (main.ok && kind === 'unknown' && Math.min(x[0] - a, b - x[0]) < 1e-5 * (b - a)) out.notes.push('The result is at an end of the interval. The function keeps going in the same direction beyond it.')
  } else if (main.ok && !wrong) out.notes.push(`This is the ${word} point near the start. The function can have ${top ? 'higher' : 'lower'} ones elsewhere.`)
  const line = (q: LowRun, title: string, look: Series['look']): Series => ({ name: title, look, line: true, dots: q.steps.length < 40, points: logPoints(q.steps.map((s, i) => [i, best ? away(s.x) : s.gap])) }), other = pickOther(r, able.map(m => m.id), id, id === 'descent' ? ['cg', 'bfgs'] : ['descent', 'golden', 'brentmin'], m => runs.get(m as LowMethod)!.ok || m === 'descent') as LowMethod | null
  if (main.steps.length > 1) out.plots.push({ title: 'Convergence', xLabel: 'Step', yLabel: best ? 'Distance from the result' : 'Size of the step', logY: true, whole: true, series: [line(main, M.name, 'main'), ...(other ? [line(thin(runs.get(other)!, 4 * Math.max(20, main.steps.length)), nameOf(other), 'other')] : [])] })
  if (one) {
    const X = main.steps.map(s => s.x[0]).filter(Number.isFinite), w = M.one ? b - a : Math.max(1, Math.max(...X) - Math.min(...X)), lo = M.one ? a : Math.min(...X) - w * 0.4, hi = M.one ? b : Math.max(...X) + w * 0.4, d = Math.min(1e6, hi - lo)
    out.plots.unshift({ title: `The function f(${v[0]})`, xLabel: v[0], series: [{ name: `f(${v[0]})`, look: 'main', points: curveOf(t => F.f(t), lo, lo + d) }, { name: 'Steps', look: 'other', dots: true, line: false, points: main.steps.map(s => [s.x[0], sign * s.f]) }, ...(main.ok ? [{ name: 'Result', look: 'true' as const, dots: true, line: false, points: [[x[0], sign * last.f]] as [number, number][] }] : [])] })
  } else if (n === 2) {
    const path = main.steps.map(s => [s.x[0], s.x[1]] as [number, number]).filter(q => finite(...q) && Math.hypot(...q) < 1e6), near = path.filter(q => Math.hypot(q[0] - start[0], q[1] - start[1]) < 1e4), X = near.map(q => q[0]), Y = near.map(q => q[1]), cx = (Math.min(...X) + Math.max(...X)) / 2, cy = (Math.min(...Y) + Math.max(...Y)) / 2, w = Math.max(0.5, Math.max(...X) - Math.min(...X), Math.max(...Y) - Math.min(...Y)) * 0.75, N = 90, grid = (c: number) => Array.from({ length: N + 1 }, (_, i) => c - w + (2 * w * i) / N), gx = grid(cx), gy = grid(cy)
    out.field = { title: 'The path of the search', x: gx, y: gy, z: gy.map(q => gx.map(t => F.f(t, q))), path: path.length > 400 ? path.filter((_, i) => i % Math.ceil(path.length / 400) === 0 || i === path.length - 1) : path, names: [v[0], v[1]], note: 'Each colour is a range of heights. The line starts at your point.' }
  }
  const show = pickRows(main.steps.length)
  out.tables.push({ title: 'Steps', head: ['Step', ...v, 'f', best ? 'Distance' : 'Step size', ...(M.slope ? ['Slope'] : [])], digits: [0, ...v.map(() => 10), 10, 3, 3], rows: show.map(i => { const s = main.steps[i]; return [i, ...s.x, sign * s.f, best ? e[i] : s.gap, ...(M.slope ? [s.slope ?? '–'] : [])] }), note: show.length < main.steps.length ? 'Only some of the steps are shown.' : undefined })
  out.tables.push({ title: 'All methods on this question', head: ['Method', 'Steps', 'Evaluations', 'f', best ? 'Distance' : 'Last step', 'Outcome'], digits: [0, 0, 0, 10, 3, 0], chosen: able.findIndex(m => m.id === id), rows: able.map(m => { const q = runs.get(m.id)!, s = q.steps[q.steps.length - 1], same = best && Number.isFinite(away(q.x)) && away(q.x) < 1e-2 * Math.max(1, Math.hypot(...best)); return [m.name, count(q), q.evals, Number.isFinite(s.f) ? sign * s.f : '–', best ? away(q.x) : s.gap, !q.ok ? q.why : best && !same ? 'Found another place' : 'Reached'] }) })
  if (one || n === 2) out.graph = [one ? `y = ${toText(F.e).replace(new RegExp(`(?<![a-zA-Z_])${v[0]}(?![a-zA-Z_(])`, 'g'), 'x')}` : `z = ${toText(F.e)}`]
  if (n === 2 && !(v[0] === 'x' && v[1] === 'y')) out.graph = []
  return out
}
const thin = (q: LowRun, most: number): LowRun => (q.steps.length > most ? { ...q, steps: q.steps.slice(0, most) } : q)
/** Which rows of a long table are shown: the first ones, some in between, and the last ones. */
export function pickRows(n: number, most = 120): number[] { if (n <= most) return Array.from({ length: n }, (_, i) => i); const every = Math.ceil(n / (most - 30)); return Array.from({ length: n }, (_, i) => i).filter(i => i < 15 || i >= n - 15 || i % every === 0) }
