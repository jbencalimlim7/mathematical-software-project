import { has, isSym, num, sym } from '../ast'

import { definite, diff } from '../calculus'
import { MathError, trace } from '../errors'
import { approx } from '../evalnum'
import { decToQ, D } from '../numeric'
import { fromPoly, numericRoots, qPoly, squareFree, toPoly } from '../algebra'

import { toLatex, toText } from '../print'
import { Q } from '../rational'
import { simplify, sub_ } from '../simplify'
import { resolve } from '../evaluate'
import { AREAS, area, type AreaMethod, type AreaRun } from './quadrature'
import { CURVES, curve, type CurveMethod, differences, exactPoly, isPoly, nearest, nevilleTable, nodes, weights } from './interpolate'
import { blank, bothSides, curveOf, type F1, logPoints, quiet, type Reader, relative, sharpRoot, store, tex, text, valueAt } from './read'
import { bairstow, findRoot, ROOTS, type RootMethod, type RootRun, signChanges } from './roots'
import { deriv, type DerivMethod } from './topics'
import { EPS, finite, type NumAnswer, orderOf, powerOf, type Series, type Table } from './types'

const name = (list: readonly { id: string; name: string }[], id: string) => list.find(m => m.id === id)!.name
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

export function solveRoots(r: Reader): NumAnswer {
  if (r.q.method === 'bairstow') return solvePolynomial(r)
  const id = r.q.method as RootMethod, raw0 = r.text('f') ? r.expr('f', 'an equation') : null, gText = id === 'fixed' ? r.text('g') : ''
  if (!raw0 && !gText) r.expr('f', 'an equation, or a function whose root you want')
  const gRaw = gText ? r.expr('g', 'g(x)') : null, gSide = gRaw?.k === 'rel' ? (isSym(gRaw.l) ? gRaw.r : isSym(gRaw.r) ? gRaw.l : bothSides(gRaw)) : gRaw
  const raw = raw0 ?? sub_(sym('x'), gSide!), v = r.letter(raw), fun = r.fun(bothSides(raw), [v]), f = fun.f as F1
  // An equation x = g(x) is ready for the fixed-point method
  const own = raw.k === 'rel' ? (isSym(raw.l, v) && !has(raw.r, v) ? raw.r : isSym(raw.l, v) ? raw.r : isSym(raw.r, v) ? raw.l : null) : null, gE = gSide ?? own
  if (id === 'fixed' && !gE) throw new MathError(`Write the equation as ${v} = g(${v}), and enter g(${v}). For ${v}^2 - ${v} - 1 = 0 it can be sqrt(1 + ${v}).`)
  const g = gE ? r.fun(gE, [v], 'g') : null, dE = simplify(diff(fun.e, v)), df = r.fun(dE, [v]).f as F1, d2 = quiet(() => simplify(diff(dE, v)))
  const [a, b] = r.range(), start = r.text('start') && (id === 'newton' || id === 'fixed') ? r.value('start', 'the start') : (a + b) / 2, tol = r.tol(), max = r.whole('max', 'the number of steps', 1, 1000), parts = id === 'incremental' ? r.whole('parts', 'the pieces of the interval', 2, 1000) : 10
  const run = (m: RootMethod) => findRoot(m, { f, df, g: g ? (g.f as F1) : null, a, b, start, tol, max, parts }), main = run(id), able = ROOTS.filter(m => m.id !== 'bairstow' && (m.id !== 'fixed' || g)), lead = ROOTS.find(m => m.id === id)!.lead, runs = new Map(able.map(m => [m.id, m.id === id ? main : run(m.id)]))
  const out = blank(toLatex(raw.k === 'rel' ? raw : { k: 'rel', op: '=', l: raw, r: num(0) })), sharp = (x: number) => (Number.isFinite(x) ? sharpRoot(fun.e, dE, v, x) : null), truth = main.ok ? sharp(main.x) : null
  const err = (q: RootRun, x: number) => { const t = q === main ? truth : sharp(q.x); return t === null ? null : Math.abs(x - t) }
  out.ok = main.ok; out.notes = r.notes
  out.answer = main.ok ? `${v}\\approx ${tex(main.x)}` : '\\text{No root found}'
  if (main.ok) out.store = store(main.x)
  const last = main.steps[main.steps.length - 1], count = plural(Math.max(0, main.steps.length - lead), 'step')
  out.say = main.ok ? `${name(ROOTS, id)} reached the tolerance in ${count}, with ${plural(main.evals, 'evaluation')} of the function.` : `${main.why}.`.replace('..', '.')
  if (main.ok) { const e = truth === null ? last.gap : Math.abs(main.x - truth); out.error = { value: e, relative: relative(e, truth ?? main.x), kind: truth === null ? 'estimated' : 'known' } }
  if (id === 'fixed' && main.ok && Math.abs(f(main.x)) > 1e-6 * Math.max(1, Math.abs(df(main.x)))) { out.warnings.push(`This is where ${v} = g(${v}), but it is not a root of the equation, because f = ${text(f(main.x))} there. Check that both forms say the same.`); out.error = { value: last.gap, relative: relative(last.gap, main.x), kind: 'estimated' } }
  const seen = signChanges(f, a, b), ends = f(a) * f(b)
  if (!main.ok && ends > 0 && ROOTS.find(m => m.id === id)!.bracket) out.warnings.push(seen.length ? `The sign does change between ${text(seen[0][0], 4)} and ${text(seen[0][1], 4)}. Use these as the ends.` : 'No sign change was seen in this interval. Look at the chart for a better one, or use Newton-Raphson, which needs no sign change.')
  if (main.ok && seen.length > 1) out.warnings.push(`The sign changes ${seen.length} times in this interval, so there are more roots: near ${seen.slice(0, 6).map(s => text((s[0] + s[1]) / 2, 3)).join(', ')}${seen.length > 6 ? ', …' : ''}. Choose a smaller interval for each one.`)
  if (main.ok && id !== 'fixed' && (main.x < a - 1e-9 || main.x > b + 1e-9)) out.warnings.push('This root lies outside the interval.')
  const best = truth ?? main.x, slope = df(best), errors = main.steps.map(s => (truth === null ? s.gap : Math.abs(s.x - truth))), p = ['newton', 'secant', 'fixed', 'muller'].includes(id) ? orderOf(errors) : null, bend = d2 ? valueAt(d2, v, best) : null
  if (main.ok) {
    const double = Math.abs(slope) < 1e-6 * Math.max(1, Math.abs(bend ?? 1))
    out.facts = [{ name: `f(${v}) at the root`, value: last.fx, digits: 3 }, { name: 'Slope at the root', value: slope, digits: 6 }, { name: 'Condition number', value: slope ? 1 / Math.abs(slope) : Infinity, digits: 4, tip: 'How far the root moves when the function changes by 1. A large number means that small errors in the function matter.' }]
    if (p) out.facts.push({ name: 'Order of convergence', value: p, digits: 3, tip: 'Measured from the last steps. 1 means that the error shrinks by the same factor each time, and 2 that the number of correct digits doubles.' })
    if (id === 'fixed') out.facts.push({ name: 'Slope of g there', value: r.fun(simplify(diff(g!.e, v)), [v]).f(best), digits: 4, tip: 'The error is multiplied by this number at each step.' })
    if (double) out.warnings.push('The function only touches zero here (a multiple root). Every method is slower and less accurate at such a root.')
  }
  const other = pickOther(r, able.map(m => m.id), id, id === 'bisection' ? ['newton', 'brent'] : ['bisection', 'newton', 'brent'], m => runs.get(m as RootMethod)!.ok), rival = other && runs.get(other as RootMethod)!
  const line = (q: RootRun, title: string, look: Series['look']): Series => ({ name: title, look, dots: true, line: true, points: logPoints(q.steps.map((s, i) => [i, err(q, s.x) ?? s.gap])) })
  if (main.steps.length > 1) out.plots.push({ title: 'Convergence', xLabel: 'Step', yLabel: truth === null ? 'Estimated error' : 'Error', logY: true, whole: true, series: [line(main, name(ROOTS, id), 'main'), ...(rival ? [line(rival, name(ROOTS, other!), 'other')] : [])] })
  const w = b - a, pts = main.steps.filter(s => s.x > a - 2 * w && s.x < b + 2 * w && finite(s.fx)), lo = Math.min(a, ...pts.map(s => s.x)), hi = Math.max(b, ...pts.map(s => s.x))
  if (id === 'fixed') {
    const web: [number, number][] = []
    main.steps.slice(0, 60).forEach((s, i, all) => { if (i + 1 < all.length) web.push(i ? [s.x, s.x] : [s.x, lo], [s.x, all[i + 1].x]) })
    out.plots.unshift({ title: 'Steps between g and the line', xLabel: v, series: [{ name: `y = g(${v})`, look: 'main', points: curveOf(g!.f as F1, lo, hi) }, { name: `y = ${v}`, look: 'other', points: [[lo, lo], [hi, hi]] }, { name: 'Steps', look: 'third', points: web }] })
  } else out.plots.unshift({ title: `The function f(${v})`, xLabel: v, series: [{ name: `f(${v})`, look: 'main', points: curveOf(f, lo, hi) }, { name: 'Steps', look: 'other', points: pts.map(s => [s.x, s.fx]), dots: true, line: false }, ...(main.ok ? [{ name: 'Root', look: 'true' as const, points: [[main.x, 0]] as [number, number][], dots: true, line: false }] : [])] })
  const inside = ROOTS.find(m => m.id === id)!.bracket
  out.tables.push({ title: 'Steps', head: ['Step', ...(inside ? ['From', 'To'] : []), v, `f(${v})`, truth === null ? 'Estimated error' : 'Error'], digits: [0, ...(inside ? [8, 8] : []), 15, 3, 3], rows: main.steps.map((s, i) => [i, ...(inside ? [s.a!, s.b!] : []), s.x, s.fx, errors[i]]) })
  if (id === 'incremental') { const w = (b - a) / parts, X = Array.from({ length: parts + 1 }, (_, i) => a + i * w), rows = X.slice(1).flatMap((x, i) => (f(X[i]) * f(x) < 0 ? [[X[i], x, f(X[i]), f(x)]] : [])); if (rows.length) out.tables.push({ title: 'Where the sign changes', head: ['From', 'To', 'f there', 'f there'], digits: [8, 8, 5, 5], rows, note: 'Found with the steps of the first walk. Two roots inside the same step leave the sign as it was, so use more pieces to be sure.' }) }
  out.tables.push({ title: 'All methods on this question', head: ['Method', 'Steps', 'Evaluations', v, 'Error', 'Outcome'], digits: [0, 0, 0, 12, 3, 0], chosen: able.findIndex(m => m.id === id), rows: able.map(m => { const q = runs.get(m.id)!, e = q.ok ? err(q, q.x) ?? q.steps[q.steps.length - 1].gap : NaN; return [m.name, Math.max(0, q.steps.length - m.lead), q.evals, q.ok ? q.x : '–', q.ok ? e : '–', q.ok ? 'Reached' : q.why] }) })
  out.graph = [`y = ${toText(fun.e).replace(new RegExp(`(?<![a-zA-Z_])${v}(?![a-zA-Z_(])`, 'g'), 'x')}`]
  return out
}
/** All roots of a polynomial by Bairstow's method. */
function solvePolynomial(r: Reader): NumAnswer {
  const raw = r.expr('f', 'a polynomial, such as x^3 - 2x - 5'), v = r.letter(raw), F = r.fun(bothSides(raw), [v]), c = quiet(() => toPoly(F.e, v, 60)), p = c && quiet(() => c.map(q => r.constant(q, 'a coefficient')))
  if (!p) throw new MathError("Bairstow's method works with polynomials only, such as x^3 - 2x - 5. For other functions, use Muller's method.")
  while (p.length > 1 && p[p.length - 1] === 0) p.pop()
  if (p.length < 2) throw new MathError(`There is no ${v} in this equation`)
  if (p.length > 31) throw new MathError('Use a polynomial of degree 30 or less')
  const given = r.text('rs') ? r.numbers('rs', 'r or s') : null
  if (given && given.length !== 2) throw new MathError('Give two numbers for the start, r and s, such as -1, -1')
  const q = bairstow(p, given as [number, number] | null, r.tol(), r.whole('max', 'the number of steps', 1, 1000)), out = blank(toLatex(raw.k === 'rel' ? raw : { k: 'rel', op: '=', l: raw, r: num(0) })), n = p.length - 1, f = F.f as F1, last = q.steps[q.steps.length - 1]
  // Accurate roots for the comparison. A very small imaginary part belongs to a real root.
  const exact = quiet(() => { const whole = qPoly(c); return (whole ? squareFree(whole).flatMap(s => numericRoots(s.f, 30).flatMap(z => Array(s.k).fill(z) as (typeof z)[])) : numericRoots(p.map(x => ({ re: new D(x), im: new D(0) })), 30)).map(z => [z.re.toNumber(), z.im.toNumber()]) }) ?? [], near = (z: number[]) => exact.reduce((m, w) => Math.min(m, Math.hypot(w[0] - z[0], w[1] - z[1])), Infinity)
  const same = q.roots.map(z => Math.hypot(...z)), size = Math.max(1e-300, ...same), order = [...q.roots].sort((a, b) => a[0] - b[0] || a[1] - b[1]), real = order.filter(z => z[1] === 0).map(z => z[0]), show = (z: number[]) => (z[1] === 0 ? tex(z[0], 10) : `${tex(z[0], 8)}${z[1] < 0 ? '-' : '+'}${tex(Math.abs(z[1]), 8)}i`)
  out.ok = q.ok; out.notes = r.notes
  out.answer = q.ok ? `${v}\\approx ${order.map(show).join(',\\;')}` : '\\text{Not all roots were found}'
  if (q.ok && real.length) out.store = real.length === 1 ? store(real[0]) : `{${real.map(store).join(', ')}}`
  out.say = q.ok ? `Bairstow split the polynomial of degree ${n} into ${plural(q.factors.length, 'factor')} in ${plural(q.steps.length, 'step')}: ${plural(real.length, 'real root')} and ${n - real.length} complex.` : 'The factors did not settle. Use more steps, or another start for r and s.'
  if (q.ok) {
    const off = exact.length === n ? Math.max(...order.map(near)) : NaN
    out.error = Number.isFinite(off) ? { value: off, relative: relative(off, size), kind: 'known' } : { value: last?.gap ?? 0, relative: null, kind: 'estimated' }
    const quad = (k: number[]) => toLatex(simplify(fromPoly(k.map(x => num(fraction(+x.toPrecision(8)))), sym(v)))), top = +p[n].toPrecision(8)
    out.facts.push({ name: 'The factors', value: '', tex: `${top === 1 ? '' : top === -1 ? '-' : tex(top, 8)}${q.factors.map(k => `\\left(${quad(k)}\\right)`).join('')}` }, { name: 'Sum of the roots', value: order.reduce((s, z) => s + z[0], 0), digits: 10, tip: `It must be -a/b, where a and b are the numbers in front of ${v}^${n - 1} and ${v}^${n}. Here that is ${text(-p[n - 1] / p[n], 10)}.` })
    if (order.some((z, i) => order.some((w, j) => j > i && Math.hypot(z[0] - w[0], z[1] - w[1]) < 1e-3 * Math.max(1, size)))) out.warnings.push('Some roots are equal or very close together (a multiple root). They are less accurate than the others.')
    if (q.retries) out.notes.push(`The first start did not settle, so ${plural(q.retries, 'other start')} ${q.retries === 1 ? 'was' : 'were'} tried.`)
  }
  const w = real.length ? [Math.min(...real), Math.max(...real)] : [-1, 1], room = Math.max(0.5, (w[1] - w[0]) * 0.25)
  out.plots.push({ title: `The function f(${v})`, xLabel: v, series: [{ name: `f(${v})`, look: 'main', points: curveOf(f, w[0] - room, w[1] + room) }, ...(real.length ? [{ name: 'Real roots', look: 'true' as const, dots: true, line: false, points: real.map(x => [x, 0] as [number, number]) }] : [])] })
  const rounds = [...new Set(q.steps.map(s => s.factor))]
  if (q.steps.length > 1) out.plots.push({ title: 'Convergence', xLabel: 'Step', yLabel: 'Change of r and s', logY: true, whole: true, series: rounds.slice(0, 3).map((k, i) => ({ name: `Factor ${k}`, look: (['main', 'other', 'third'] as const)[i], dots: true, line: true, points: logPoints(q.steps.filter(s => s.factor === k).map((s, j) => [j + 1, s.gap])) })), note: rounds.length > 3 ? 'The first three factors are shown.' : undefined })
  if (order.some(z => z[1] !== 0)) out.plots.push({ title: 'The roots in the complex plane', xLabel: 'Real part', yLabel: 'Imaginary part', series: [{ name: 'Roots', look: 'main', dots: true, line: false, points: order.map(z => [z[0], z[1]]) }] })
  if (q.steps.length) out.tables.push({ title: 'Steps', head: ['Factor', 'Step', 'r', 's', 'Change'], digits: [0, 0, 10, 10, 3], rows: q.steps.map((s, i) => [s.factor, i - q.steps.findIndex(z => z.factor === s.factor) + 1, s.r, s.s, s.gap]), note: `Each factor is ${v}² − r ${v} − s. The remainder of the division becomes zero as r and s settle.` })
  out.tables.push({ title: 'The roots', head: ['Root', 'Real part', 'Imaginary part', ...(exact.length === n ? ['Error'] : [])], digits: [0, 13, 13, 3], rows: order.map((z, i) => [i + 1, z[0], z[1], ...(exact.length === n ? [near(z)] : [])]) })
  out.graph = [`y = ${toText(F.e).replace(new RegExp(`(?<![a-zA-Z_])${v}(?![a-zA-Z_(])`, 'g'), 'x')}`]
  return out
}
/** The method for comparison: the one that was asked for, or the first of the usual ones that works. */
export function pickOther(r: Reader, all: string[], id: string, usual: string[], good: (m: string) => boolean): string | null {
  if (r.q.versus && all.includes(r.q.versus)) return r.q.versus
  return usual.find(m => m !== id && all.includes(m) && good(m)) ?? null
}

export function solveInterpolation(r: Reader): NumAnswer {
  const id = r.q.method as CurveMethod, made = r.q.source === 'function', fun = made ? r.one('f', 'a function') : null, [a, b] = made ? r.range() : [0, 0], cheb = r.q.spread === 'chebyshev'
  let x: number[], y: number[], exact: { x: Q[]; y: Q[] } | null = null
  if (made) { const n = r.whole('n', 'the number of points', CURVES.find(c => c.id === id)!.least, 60); x = nodes(a, b, n, cheb); y = x.map(v => fun!.f(v)); const bad = y.findIndex(v => !Number.isFinite(v)); if (bad >= 0) throw new MathError(`The function has no value at ${fun!.v} = ${text(x[bad])}`) } else {
    x = r.numbers('x', 'an x value'); y = r.numbers('y', 'a y value')
    if (!x.length) throw new MathError('Enter the x values, such as 1, 2, 4')
    if (x.length !== y.length) throw new MathError(`There are ${plural(x.length, 'x value')} and ${plural(y.length, 'y value')}. Both lists must have the same length.`)
    if (x.length > 200) throw new MathError('Use at most 200 points')
    const order = x.map((_, i) => i).sort((p, q) => x[p] - x[q])
    x = order.map(i => x[i]); y = order.map(i => y[i])
    const twice = x.findIndex((v, i) => i > 0 && v === x[i - 1])
    if (twice > 0) throw new MathError(`x = ${text(x[twice])} is there twice. A curve can have only one value at each x.`)
    if (x.length <= 12) { const X = x.map(q => fraction(q)), Y = y.map(q => fraction(q)); exact = { x: X, y: Y } }
  }
  const n = x.length, c = curve(id, x, y), at = r.value('at', 'the place where you want the value'), value = c.at(at), out = blank(made ? `${fun!.latex},\\quad ${plural(n, 'point').replace(' ', '\\text{ ')}}` : `(${x.slice(0, 6).map((v, i) => `${tex(v, 5)},\\,${tex(y[i], 5)}`).join('),\\;(')})${n > 6 ? ',\\;\\dots' : ''}`)
  out.notes = r.notes
  out.answer = `y(${tex(at, 8)})\\approx ${tex(value)}`; out.store = store(value)
  const far = at < x[0] || at > x[n - 1], P = exact && isPoly(id) ? exactPoly(exact.x, exact.y) : null
  if (P) {
    const shown = fromPoly(P.map(q => num(q)), sym('x')), exactAt = pAt(P, fraction(at))
    out.answer = `y(${tex(at, 8)})${exactAt.d === 1n ? '=' : exactAt.d < 100000n ? `=${toLatex(num(exactAt))}${fraction(+value.toPrecision(12)).eq(exactAt) ? '=' : '\\approx'}` : '\\approx'}${exactAt.d === 1n ? toLatex(num(exactAt)) : ` ${tex(value)}`}`; if (exactAt.d < 100000n) out.store = toText(num(exactAt))
    out.facts.push({ name: 'The polynomial', value: '', tex: `y=${toLatex(shown)}` }); out.graph.push(`y = ${toText(shown)}`)
  }
  out.say = `${name(CURVES, id)} through ${plural(n, 'point')}.`
  if (far) out.warnings.push(`x = ${text(at)} lies outside the points, so this is a guess beyond the data (extrapolation). It can be far off.`)
  // Without the function, the error is judged by leaving the nearest point out, or the farthest one for a polynomial
  if (made) { const t = fun!.f(at); if (Number.isFinite(t)) out.error = { value: Math.abs(value - t), relative: relative(value - t, t), kind: 'known' }; out.facts.push({ name: 'The function there', value: t, digits: 12 }) }
  else if (n > CURVES.find(q => q.id === id)!.least && n > 2) {
    const near = x.map((_, i) => i).sort((p, q) => Math.abs(x[q] - at) - Math.abs(x[p] - at)), drop = isPoly(id) || id === 'quadratic' ? near[0] : near.filter(i => i > 0 && i < n - 1).pop() ?? near[0], keep = x.map((_, i) => i).filter(i => i !== drop), other = curve(id, keep.map(i => x[i]), keep.map(i => y[i])).at(at)
    out.error = { value: Math.abs(other - value), relative: relative(other - value, value), kind: 'estimated' }; out.notes.push(`The error is estimated by leaving the point at x = ${text(x[drop])} out, which gives ${text(other, 8)}.`)
  }
  const lo = Math.min(x[0], at), hi = Math.max(x[n - 1], at), other = pickOther(r, CURVES.map(m => m.id), id, isPoly(id) ? ['notaknot', 'natural', 'linear'] : ['poly'], m => n >= CURVES.find(q => q.id === m)!.least) as CurveMethod | null, rival = other && n >= CURVES.find(q => q.id === other)!.least ? curve(other, x, y) : null
  out.plots.push({ title: 'The curve through the points', xLabel: 'x', series: [{ name: name(CURVES, id), look: 'main', points: curveOf(c.at, lo, hi, 500) }, ...(rival ? [{ name: name(CURVES, other!), look: 'other' as const, points: curveOf(rival.at, lo, hi, 500) }] : []), ...(made ? [{ name: 'The function', look: 'true' as const, points: curveOf(fun!.f, lo, hi, 500) }] : []), { name: 'Points', look: 'third', dots: true, line: false, points: x.map((v, i) => [v, y[i]]) }, { name: `x = ${text(at, 5)}`, look: 'main', dots: true, line: false, points: [[at, value]] }] })
  if (made) {
    const worst = (q: F1) => { let m = 0; for (let i = 0; i <= 1000; i++) { const t = a + ((b - a) * i) / 1000, e = Math.abs(q(t) - fun!.f(t)); if (e > m) m = e } return m }
    out.facts.push({ name: 'Largest error in the interval', value: worst(c.at), digits: 3 })
    const sizes = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 21, 25, 31, 41, 51, 60].filter(m => m <= Math.max(21, 2 * n)), line = (m: CurveMethod, look: Series['look'], ch: boolean, title = name(CURVES, m)): Series => ({ name: title, look, dots: true, line: true, points: logPoints(sizes.filter(s => s >= CURVES.find(q => q.id === m)!.least).map(s => { const X = nodes(a, b, s, ch), Y = X.map(v => fun!.f(v)); return [s, finite(...Y) ? worst(curve(isPoly(m) ? 'poly' : m, X, Y).at) : NaN] })) })
    out.plots.push({ title: 'Convergence', xLabel: 'Number of points', yLabel: 'Largest error in the interval', logY: true, whole: true, series: [line(id, 'main', cheb), ...(isPoly(id) ? [line('poly', 'third', !cheb, cheb ? 'Even spacing' : 'Chebyshev points')] : []), ...(other ? [line(other, 'other', cheb)] : [])] })
    if (isPoly(id) && !cheb && n > 6) { const [e1, e2] = [n - 2, n].map(s => { const X = nodes(a, b, s, false); return worst(curve('poly', X, X.map(v => fun!.f(v))).at) }); if (e2 > e1 && e2 > 1e-9) out.warnings.push('More points make this worse: the polynomial swings near the ends (the Runge phenomenon). Use Chebyshev points or a spline.') }
  }
  if (c.pieces) out.tables.push({ title: 'The pieces', head: ['From', 'To', 'a', 'b', 'c', 'd'], digits: [6, 6, 8, 8, 8, 8], rows: c.pieces.map((p, i) => [x[i], x[i + 1], ...p]), note: 'Each piece is a + b t + c t² + d t³, where t is the distance from the start of the piece.' })
  byHand(out, id, x, y, at, value)
  const all = CURVES.filter(m => n >= m.least)
  out.tables.push({ title: 'All methods on this question', head: ['Method', `y(${text(at, 5)})`, ...(made ? ['Error'] : [])], digits: [0, 12, 3], chosen: all.findIndex(m => m.id === id), rows: all.map(m => { const q = curve(m.id, x, y).at(at); return [m.name, q, ...(made ? [Math.abs(q - fun!.f(at))] : [])] }) })
  if (made) out.graph.push(`y = ${toText(fun!.e)}`)
  return out
}
/** The working of the methods that can be done on paper. */
function byHand(out: NumAnswer, id: CurveMethod, x: number[], y: number[], at: number, value: number) {
  const n = x.length, few = Math.min(n, 12), only = n > few ? ` The first ${few} points are shown.` : '', ord = (k: number) => `${k}${['th', 'st', 'nd', 'rd'][k % 10 > 3 || (k > 10 && k < 14) ? 0 : k % 10]}`, place = (q: number) => (q === 0 ? 'x' : `(x${q > 0 ? '-' : '+'}${tex(Math.abs(q), 6)})`), term = (c: number, k: string, first: boolean) => `${c < 0 ? '-' : first ? '' : '+'}${tex(Math.abs(c), 6)}${k}`
  const triangle = (T: number[][], head: string[], title: string, note: string): Table => ({ title, head: ['x', ...head.slice(0, few)], digits: [6, ...Array(few).fill(8)], rows: T.slice(0, few).map((r, i) => [x[i], ...r, ...Array(few - r.length).fill('')]), note: note + only })
  if (id === 'lagrange') { const L = weights(x, at); out.tables.push({ title: 'The weights', head: ['Point', 'x', 'y', 'Weight L', 'L · y'], digits: [0, 6, 8, 8, 8], rows: x.map((v, i) => [i + 1, v, y[i], L[i], L[i] * y[i]]), note: `The last column adds up to ${text(value, 10)}. The weights always add up to 1.` }) }
  if (id === 'divided') { const T = differences(x, y), c = T.map(r => r[r.length - 1]); out.tables.push(triangle(T, ['y', ...Array.from({ length: n - 1 }, (_, k) => `${ord(k + 1)} difference`)], 'Divided differences', 'Each entry is the entry to its left minus the one above that, divided by the distance between the x values. The last number in each row is used in the formula.')); if (n <= 6) out.facts.push({ name: "Newton's form", value: '', tex: `y=${c.map((q, i) => term(q, x.slice(0, i).map(place).join(''), !i)).join('')}` }) }
  if (id === 'neville') out.tables.push(triangle(nevilleTable(x, y, at), ['y', ...Array.from({ length: n - 1 }, (_, k) => `${k + 2} points`)], "Neville's table", `Each entry is the value at x = ${text(at, 6)} of the polynomial through the points up to that row. The last entry is the result.`))
  if (id === 'linear' || id === 'quadratic') {
    const k = id === 'linear' ? 2 : 3
    let i = id === 'linear' ? 0 : nearest(x, at, 3)
    if (id === 'linear') while (i < n - 2 && at >= x[i + 1]) i++
    const X = x.slice(i, i + k), T = differences(X, y.slice(i, i + k)), c = T.map(r => r[r.length - 1])
    out.facts.push({ name: id === 'linear' ? 'The line used here' : 'The parabola used here', value: '', tex: `y=${c.map((q, j) => term(q, X.slice(0, j).map(place).join(''), !j)).join('')}` })
    out.tables.push({ title: 'The points used here', head: ['x', 'y', 'Slope', ...(k > 2 ? ['Bend'] : [])], digits: [6, 8, 8, 8], rows: T.map((r, j) => [X[j], ...r, ...Array(k - r.length).fill('')]), note: 'These are divided differences. The last number in each row is used in the formula.' })
  }
}
const fraction = (v: number): Q => decToQ(new D(v))
const pAt = (p: Q[], x: Q) => p.reduceRight((s, c) => s.mul(x).add(c), Q.of(0))

/** A derivative from values of f with the step h. */
export function slopeBy(m: DerivMethod, f: F1, x: number, h: number, k: 1 | 2): number {
  if (k === 1) switch (m) {
    case 'forward': return (f(x + h) - f(x)) / h
    case 'backward': return (f(x) - f(x - h)) / h
    case 'central': return (f(x + h) - f(x - h)) / (2 * h)
    case 'five': return (f(x - 2 * h) - 8 * f(x - h) + 8 * f(x + h) - f(x + 2 * h)) / (12 * h)
  } else switch (m) {
    case 'forward': return (f(x + 2 * h) - 2 * f(x + h) + f(x)) / h ** 2
    case 'backward': return (f(x) - 2 * f(x - h) + f(x - 2 * h)) / h ** 2
    case 'central': return (f(x + h) - 2 * f(x) + f(x - h)) / h ** 2
    case 'five': return (-f(x - 2 * h) + 16 * f(x - h) - 30 * f(x) + 16 * f(x + h) - f(x + 2 * h)) / (12 * h ** 2)
  }
  return neville(f, x, h, k)[4][4]
}
function neville(f: F1, x: number, h: number, k: 1 | 2): number[][] {
  const T: number[][] = []
  for (let i = 0; i < 5; i++) { const r = [slopeBy('central', f, x, h / 2 ** i, k)]; for (let j = 1; j <= i; j++) r.push(r[j - 1] + (r[j - 1] - T[i - 1][j - 1]) / (4 ** j - 1)); T.push(r) }
  return T
}
const EVALS: Record<DerivMethod, [number, number]> = { forward: [2, 3], backward: [2, 3], central: [2, 3], five: [4, 5], richardson: [10, 11] }
export function solveDerivative(r: Reader): NumAnswer {
  const id = r.q.method as DerivMethod, fun = r.one('f', 'a function'), f = fun.f as F1, x = r.value('at', 'the point'), h = r.value('h', 'the step h'), k = r.q.order === '2' ? 2 : 1, v = fun.v
  if (!(h > 0)) throw new MathError('The step h must be above 0')
  if (x + h === x) throw new MathError('This step is too small: x + h is the same number as x on a computer')
  const out = blank(`${k === 1 ? `\\frac{d}{d${v}}` : `\\frac{d^{2}}{d${v}^{2}}`}\\left(${fun.latex}\\right)\\;\\text{ at }\\;${v}=${tex(x, 8)}`), value = slopeBy(id, f, x, h, k)
  if (!Number.isFinite(f(x)) && id !== 'central' && id !== 'five') throw new MathError(`The function has no value at ${v} = ${text(x)}`)
  if (!Number.isFinite(value)) throw new MathError(`The function has no value close to ${v} = ${text(x)}. Try a smaller step, or a difference that looks to the other side.`)
  const d = quiet(() => { const e = simplify(diff(fun.e, v)); return k === 1 ? e : simplify(diff(e, v)) }), sides = (['forward', 'backward'] as const).map(m => slopeBy(m, f, x, 1e-6 * Math.max(1, Math.abs(x)), 1)), corner = finite(...sides) && Math.abs(sides[0] - sides[1]) > 1e-2 * Math.max(1, Math.abs(sides[0])), truth = corner || !d ? null : valueAt(d, v, x), dash = k === 1 ? "f'" : "f''"
  out.notes = r.notes; out.answer = `${dash}(${tex(x, 8)})\\approx ${tex(value)}`; out.store = store(value)
  out.say = `${name(deriv, id)} with the step h = ${text(h)}, which needs ${EVALS[id][k - 1]} values of the function.`
  const rough = Math.abs(slopeBy(id, f, x, h / 2, k) - value), e = truth === null ? rough : Math.abs(value - truth)
  out.error = { value: e, relative: relative(e, truth ?? value), kind: truth === null ? 'estimated' : 'known' }
  if (truth !== null) out.facts.push({ name: 'Exact derivative', value: truth, digits: 14 })
  else out.warnings.push('There is no exact derivative to compare with here. The function may have a corner or a gap at this point.')
  const H = Array.from({ length: 53 }, (_, i) => 10 ** (-i / 4)), errs = (m: DerivMethod) => H.map(q => Math.abs(slopeBy(m, f, x, q, k) - (truth ?? NaN)))
  if (truth !== null) {
    const E = errs(id), best = H.reduce((s, _, i) => (Number.isFinite(E[i]) && !(E[i] > E[s]) ? i : s), E.findIndex(Number.isFinite)), other = pickOther(r, deriv.map(m => m.id), id, ['forward', 'central'], () => true) as DerivMethod
    out.facts.push({ name: 'Best step in the chart', value: H[best], digits: 2, tip: 'Larger steps leave out too much of the curve. Smaller ones lose digits, because two almost equal numbers are subtracted.' }, { name: 'Smallest error there', value: E[best], digits: 2 })
    const p = powerOf([8, 4, 2, 1].map(q => (h * q) / 4), [8, 4, 2, 1].map(q => Math.abs(slopeBy(id, f, x, (h * q) / 4, k) - truth)), 1e-11)
    if (p && p > 0.3) out.facts.push({ name: 'Power of h in the error', value: p, digits: 3, tip: 'Measured near your step. With the power 2, half the step gives a quarter of the error.' })
    const line = (m: DerivMethod, look: Series['look']): Series => ({ name: name(deriv, m), look, points: logPoints(H.map((q, i) => [q, (m === id ? E : errs(m))[i]])), line: true })
    const o = line(other, 'other')
    out.plots.push({ title: 'Convergence', xLabel: 'Step h', yLabel: 'Error', logX: true, logY: true, series: [line(id, 'main'), o, { name: 'Your step', look: 'true', dots: true, line: false, points: logPoints([[h, e]]) }], note: 'From right to left, a smaller step first helps. Then rounding takes over and the error grows again.' })
    if (h < H[best] / 30 && e > 10 * E[best]) out.warnings.push(`This step is so small that rounding spoils the result. A step near ${text(H[best], 1)} is better.`)
  }
  const w = Math.max(4 * h, 1), span = (t: number) => f(x) + (k === 1 ? value : slopeBy('central', f, x, Math.min(h, 1e-4), 1)) * (t - x) + (k === 2 ? (value * (t - x) ** 2) / 2 : 0)
  if (Number.isFinite(f(x))) out.plots.unshift({ title: k === 1 ? 'The slope at the point' : 'The bend at the point', xLabel: v, series: [{ name: 'The function', look: 'main', points: curveOf(f, x - w, x + w) }, { name: k === 1 ? 'Line with the slope that was found' : 'Parabola with the bend that was found', look: 'other', points: curveOf(span, x - w * 0.8, x + w * 0.8, 60) }, { name: 'The point', look: 'true', dots: true, line: false, points: [[x, f(x)]] }] })
  if (id === 'richardson') { const T = neville(f, x, h, k); out.tables.push({ title: 'Extrapolation', head: ['h', 'Central', 'h⁴', 'h⁶', 'h⁸', 'h¹⁰'], digits: [4, 13, 13, 13, 13, 13], rows: T.map((q, i) => [h / 2 ** i, ...q, ...Array(4 - i).fill('')]), note: 'Each column combines the two results to its left, and removes one more power of h from the error.' }) }
  else out.tables.push({ title: 'Smaller steps', head: ['h', `${dash}(${text(x, 5)})`, 'Error'], digits: [4, 14, 3], rows: Array.from({ length: 12 }, (_, i) => { const q = h / 2 ** i, z = slopeBy(id, f, x, q, k); return [q, z, truth === null ? '–' : Math.abs(z - truth)] }) })
  out.tables.push({ title: 'All methods on this question', head: ['Method', 'Evaluations', 'Result', 'Error'], digits: [0, 0, 14, 3], chosen: deriv.findIndex(m => m.id === id), rows: deriv.map(m => { const z = slopeBy(m.id, f, x, h, k); return [m.name, EVALS[m.id][k - 1], z, truth === null ? '–' : Math.abs(z - truth)] }) })
  out.graph = [`y = ${toText(fun.e)}`]
  return out
}

export function solveIntegral(r: Reader): NumAnswer {
  const id = r.q.method as AreaMethod, M = AREAS.find(m => m.id === id)!, fun = r.one('f', 'a function'), v = fun.v, [a0, b0] = r.range(true), sign = a0 > b0 ? -1 : 1, [a, b] = sign < 0 ? [b0, a0] : [a0, b0], f = fun.f as F1
  const out = blank(`\\int_{${toLatex(r.expr('a', 'the start'))}}^{${toLatex(r.expr('b', 'the end'))}}${fun.latex}\\,d${v}`)
  out.notes = r.notes
  // Infinite limits become finite ones by a change of the letter
  const [lo, hi, g0]: [number, number, F1] = a === -Infinity && b === Infinity ? [-1, 1, t => (f(t / (1 - t * t)) * (1 + t * t)) / (1 - t * t) ** 2] : b === Infinity ? [0, 1, t => f(a + t / (1 - t)) / (1 - t) ** 2] : a === -Infinity ? [0, 1, t => f(b - t / (1 - t)) / (1 - t) ** 2] : [a, b, f]
  const far = g0 !== f, w = hi - lo, fixed = new Map<number, number>(), noEnd: number[] = [], filledIn: number[] = []
  for (const [e, d] of [[lo, 1], [hi, -1]]) if (!Number.isFinite(g0(e))) {
    // A hole such as sin(x)/x at 0 has a value nearby that settles, and a pole does not
    const [p, q] = [g0(e + d * w * 1e-6), g0(e + d * w * 1e-8)]
    if (finite(p, q) && Math.abs(p - q) <= 1e-4 * Math.max(1e-3, Math.abs(q))) { fixed.set(e, Math.abs(q) < 1e-300 ? 0 : q); if (!far) filledIn.push(e) } else noEnd.push(e)
  }
  const g: F1 = t => fixed.get(t) ?? g0(t), start = far ? null : [a, b]
  if (filledIn.length) out.notes.push(`The function has no value at ${v} = ${filledIn.map(e => text(e)).join(' and ')}, so the value that it approaches is used there.`)
  if (far) out.notes.push('The infinite interval is squeezed into a finite one first, and the method works on that.')
  if (M.closed && noEnd.length) throw new MathError(`${M.name} needs the height at both ends, and the function has none at ${far ? 'an infinite end' : `${v} = ${text(noEnd[0])}`}. Use Gauss-Legendre, Adaptive or Double exponential.`)
  const tol = M.n ? 1e-10 : r.tol()
  let n = M.n ? r.whole('n', M.n.toLowerCase(), id === 'monte' ? 2 : 1, id === 'gauss' ? 100 : 1000000) : 1
  if (id === 'simpson' && n % 2) { n++; out.notes.push(`Simpson's rule needs an even number of strips, so ${n} are used.`) }
  if (id === 'romberg') { const m = 2 ** Math.min(16, Math.ceil(Math.log2(n))); if (m !== n) { n = m; out.notes.push(`Romberg's method doubles the strips, so ${n} are used.`) } }
  const run = (m: AreaMethod, k = n): AreaRun => { const q = area(m, g, lo, hi, k, tol); return { ...q, value: sign * q.value } }, main = run(id)
  // The engine's own integral is the reference. When it finds that the area is infinite, no rule can help.
  let truth: number | null = null, known = false, form: string | null = null
  try {
    trace.reset()
    const E = [r.expr('a', 'the start of the interval'), r.expr('b', 'the end of the interval')].map(e => simplify(resolve(e, r.scope))), I = definite(fun.e, v, E[0], E[1]), z = approx(I, 18)
    if (z.im.isZero()) { truth = z.re.toNumber(); known = !trace.numerical; if (known) form = toLatex(I) }
  } catch (err) { if (!(err instanceof MathError)) throw err; if (/does not converge\. /.test(err.message) || (/^This integral does not converge/.test(err.message) && !area('tanhsinh', g, lo, hi, 1, 1e-10).ok)) throw err }
  if (truth === null) { const q = area('tanhsinh', g, lo, hi, 1, 1e-12); if (q.ok) truth = sign * q.value }
  if (!Number.isFinite(main.value)) throw new MathError('The function has no value at some places in the interval, so there is no area to measure')
  out.ok = main.ok; out.answer = `${out.asked}\\approx ${tex(main.value)}`; out.asked = `${out.asked}`; out.store = store(main.value)
  out.say = `${M.name}${id === 'gauss' || id === 'monte' ? ` with ${plural(n, 'point')}` : M.n ? ` with ${plural(n, 'strip')}` : ''} used ${plural(main.evals, 'value')} of the function.${main.ok ? '' : ' It did not reach the tolerance.'}`
  const guess = main.error ?? (id === 'gauss' ? Math.abs(run('gauss', Math.min(100, n + 5)).value - main.value) : (Math.abs(run(id, 2 * n).value - main.value) * 2 ** M.order!) / (2 ** M.order! - 1))
  out.error = known ? { value: Math.abs(main.value - truth!), relative: relative(main.value - truth!, truth!), kind: 'known' } : { value: Math.max(guess, EPS * Math.abs(main.value)), relative: relative(Math.max(guess, EPS * Math.abs(main.value)), main.value), kind: 'estimated' }
  if (known) out.facts.push({ name: 'Exact value', value: truth!, digits: 15, tex: form!.length < 90 ? form! : undefined })
  out.facts.push({ name: id === 'monte' ? 'Standard error' : 'Error that the method expects', value: guess, digits: 2, tip: id === 'monte' ? 'The error stays below this number about two times out of three.' : 'Estimated without the exact value, from a finer result.' })
  const T = truth, other = pickOther(r, AREAS.map(m => m.id), id, id === 'trapezoid' ? ['simpson', 'gauss'] : ['trapezoid', 'midpoint'], m => !AREAS.find(q => q.id === m)!.closed || !noEnd.length) as AreaMethod | null
  if (T !== null) {
    const spread = (m: AreaMethod): [number, number][] => {
      const list = m === 'gauss' ? [1, 2, 3, 4, 5, 6, 8, 10, 13, 16, 20, 26, 32, 48, 64, 100] : m === 'monte' ? Array.from({ length: 15 }, (_, i) => 4 * 2 ** i) : m === 'adaptive' || m === 'tanhsinh' ? [] : Array.from({ length: m === 'romberg' ? 11 : 13 }, (_, i) => 2 ** (i + 1))
      if (!list.length) return [1, 1e-1, 1e-2, 1e-3, 1e-4, 1e-5, 1e-6, 1e-8, 1e-10, 1e-12, 1e-14].map(t => { const q = area(m, g, lo, hi, 1, t); return [q.evals, Math.abs(sign * q.value - T)] })
      return list.map(k => { const q = run(m, k); return [q.evals, Math.abs(q.value - T)] })
    }
    const mine = spread(id), series: Series[] = [{ name: M.name, look: 'main', dots: true, line: true, points: logPoints(mine) }]
    if (other && !(AREAS.find(q => q.id === other)!.closed && noEnd.length)) series.push({ name: name(AREAS, other), look: 'other', dots: true, line: true, points: logPoints(spread(other)) })
    out.plots.push({ title: 'Convergence', xLabel: 'Values of the function', yLabel: known ? 'Error' : 'Difference from a very accurate result', logX: true, logY: true, series })
    if (M.order) { const p = powerOf([1, 2, 4, 8].map(k => 1 / (n * k)), [1, 2, 4, 8].map(k => Math.abs(run(id, n * k).value - T)), 1e-13); if (p && p > 0.2) { out.facts.push({ name: 'Order of convergence', value: p, digits: 3, tip: `The error falls with this power of the strip width. For a smooth function it is ${M.order}.` }); if (p < M.order - 0.6) out.warnings.push('The error falls more slowly than usual. The function has a corner, or a slope or bend without a limit, somewhere in the interval.') } }
  }
  if (start) {
    const s: Series[] = [{ name: `f(${v})`, look: 'main', points: curveOf(f, a, b, 500) }], few = Math.min(n, 60), h = (b - a) / few, x = Array.from({ length: few + 1 }, (_, i) => a + h * i)
    if (n <= 60) {
      if (id === 'trapezoid' || id === 'romberg') s.push({ name: 'Strips', look: 'other', points: x.map(q => [q, g(q)]), dots: true, line: true })
      if (id === 'midpoint') s.push({ name: 'Strips', look: 'other', line: true, points: x.slice(0, -1).flatMap(q => { const y = f(q + h / 2); return [[q, 0], [q, y], [q + h, y], [q + h, 0]] as [number, number][] }) })
      if (id === 'simpson') s.push({ name: 'Parabolas', look: 'other', line: true, points: x.flatMap((q, i) => { if (i % 2 || i + 2 > few) return i === few ? [[q, g(q)]] : []; const [p, m, e] = [g(q), g(q + h), g(q + 2 * h)]; return Array.from({ length: 12 }, (_, j) => { const t = j / 6; return [q + t * h, p + t * (m - p) + (t * (t - 1) * (e - 2 * m + p)) / 2] as [number, number] }) }) })
    }
    out.plots.unshift({ title: 'The area', xLabel: v, series: s, area: true })
  }
  if (main.table) out.tables.push({ title: "Romberg's table", head: ['Strips', 'Trapezoid', ...main.table.slice(1).map((_, i) => `Column ${i + 2}`)], digits: [0, ...main.table.map(() => 12)], rows: main.table.map((q, i) => [2 ** i, ...q.map(z => sign * z), ...Array(main.table!.length - i - 1).fill('')]) })
  else if (M.n) {
    const doubling = Array.from({ length: id === 'gauss' ? 7 : 8 }, (_, i) => (id === 'gauss' ? n + i : n * 2 ** i)).filter(k => k <= (id === 'gauss' ? 100 : 2e6))
    out.tables.push({ title: id === 'gauss' ? 'More points' : id === 'monte' ? 'More random points' : 'More strips', head: [id === 'gauss' || id === 'monte' ? 'Points' : 'Strips', 'Result', T === null ? 'Change' : 'Error'], digits: [0, 14, 3], rows: doubling.map((k, i, all) => { const q = run(id, k).value; return [k, q, T === null ? (i ? Math.abs(q - run(id, all[i - 1]).value) : '–') : Math.abs(q - T)] }) })
  }
  const all = AREAS.filter(m => !(m.closed && noEnd.length)), k = M.n ? n : 32, table: Table = { title: 'All methods on this question', head: ['Method', 'Evaluations', 'Result', T === null ? 'Estimated error' : 'Error'], digits: [0, 0, 14, 3], chosen: all.findIndex(m => m.id === id), rows: all.map(m => { const c = m.id === 'gauss' ? Math.min(100, k) : m.id === 'simpson' ? k + (k % 2) : m.id === 'romberg' ? 2 ** Math.min(16, Math.ceil(Math.log2(k))) : m.id === 'monte' ? Math.max(2, k) : k, q = m.id === id ? main : run(m.id, c); return [m.name, q.evals, q.value, T === null ? q.error ?? '–' : Math.abs(q.value - T)] }) }
  out.tables.push(table)
  out.graph = [`y = ${toText(fun.e)}`]
  return out
}
