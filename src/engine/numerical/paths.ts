import { toPoly } from '../algebra'
import { key } from '../ast'
import { compileReal } from '../compile'
import { MathError } from '../errors'
import { toText } from '../print'
import { div_, neg_, simplify } from '../simplify'
import { eig, Z } from '../linalg/numeric'
import { readOde, readStart } from '../ode'
import { readStarts, readSystem } from '../odesys'
import { pickOther } from './curves'
import { asTyped, blank, curveOf, logPoints, type Reader, relative, store, tex, text } from './read'
import { pickRows } from './peaks'
import { follow, growth, jacobian, type Path, type Rhs, type StepMethod, STEPPERS } from './steppers'
import { finite, type NumAnswer, powerOf, type Series } from './types'

const nameOf = (id: string) => STEPPERS.find(m => m.id === id)!.name
/** Follows an equation of any order, or a system, from its starting values. */
export function solveOdeSteps(r: Reader): NumAnswer {
  const id = r.q.method as StepMethod, M = STEPPERS.find(m => m.id === id)!, lines = r.text('f').split('\n').map(l => l.trim()).filter(Boolean), one = lines.length < 2
  if (!lines.length) throw new MathError("Enter a differential equation, such as y' = x + y")
  let rhs: Rhs, u0: number[], t0: number, names: string[], t: string, asked: string, graph = ''
  const point = (e: Parameters<Reader['constant']>[0], what: string) => r.constant(e, what)
  if (one) {
    const o = readOde(lines[0], r.scope), top = `${o.y}_9${o.order}`, p = toPoly(o.F, top)
    if (p?.length !== 2) throw new MathError(`The equation must give ${o.y}${"'".repeat(o.order)} directly, so it cannot be inside a power or a function`, 'unsupported')
    const g = simplify(neg_(div_(p[0], p[1]))), y = Array.from({ length: o.order }, (_, i) => (i ? `${o.y}_9${i}` : o.y)), fn = r.fun(g, [o.x, ...y], 'The equation').f, s = readStart(r.text('start'), o, r.scope)
    if (!s.length) throw new MathError(`Enter ${o.order > 1 ? `${o.order} starting values, such as ${o.y}(0) = 1, ${o.y}'(0) = 0` : `a starting value, such as ${o.y}(0) = 1`}`)
    if (s.some(q => key(q.at) !== key(s[0].at))) throw new MathError(`All starting values must belong to the same ${o.x}. For values at two ends, use Boundary value problem under Partial differential equation.`)
    if (new Set(s.map(q => q.k)).size < s.length) throw new MathError('The same starting value is given twice')
    t = o.x; t0 = point(s[0].at, 'the start'); u0 = Array(o.order).fill(0); s.forEach(q => { u0[q.k] = point(q.value, 'a starting value') })
    rhs = (x, u) => { const v = Array<number>(o.order); for (let i = 0; i + 1 < o.order; i++) v[i] = u[i + 1]; v[o.order - 1] = fn(x, ...u); return v }
    names = y.map((_, i) => `${o.y}${"'".repeat(i)}`); asked = asTyped(lines[0], r)
  } else {
    const { sys, latex } = readSystem(lines, r.scope), s = readStarts(r.text('start'), sys, r.scope), f = sys.f.map(e => r.fun(e, [sys.t, ...sys.vars], 'The system').f)
    if (!s) throw new MathError(`Enter the starting values, such as ${sys.vars.map((v, i) => `${v}(0) = ${i + 1}`).join(', ')}`)
    t = sys.t; t0 = point(s.at, 'the start'); u0 = s.values.map(e => point(e, 'a starting value')); names = sys.vars; asked = latex; rhs = (x, u) => f.map(q => q(x, ...u))
  }
  const t1 = r.value('b', 'the end'), adaptive = id === 'rk45', n = adaptive ? 0 : r.whole('n', 'the number of steps', 1, 20000), tol = adaptive ? r.tol() : 1e-6
  if (t1 === t0) throw new MathError(`Follow the solution to another ${t} than the start, ${text(t0)}`)
  if (!finite(...rhs(t0, u0))) throw new MathError(`The equation has no value at the start, ${t} = ${text(t0)}`)
  const h = (t1 - t0) / n, run = (m: StepMethod, k = n, e = tol): Path => follow(m, rhs, t0, u0, t1, k, e), main = run(id), end = main.u[main.u.length - 1], tEnd = main.t[main.t.length - 1]
  let truth: ((x: number) => number) | null = null
  if (one && r.text('exact')) { const e = r.expr('exact', 'the exact solution'), side = e.k === 'rel' ? e.r : e; truth = r.fun(side, [t], 'The exact solution').f; graph = toText(r.fun(side, [t]).e); if (Math.abs(truth(t0) - u0[0]) > 1e-6 * Math.max(1, Math.abs(u0[0]))) throw new MathError(`This exact solution gives ${text(truth(t0))} at the start, and not ${text(u0[0])}`) }
  // Without a formula, a far more accurate run takes its place
  const fine = run('rk45', 0, 1e-12), sure = fine.ok, target = truth ? truth(t1) : sure ? fine.u[fine.u.length - 1][0] : null, refEnd = sure ? fine.u[fine.u.length - 1] : null
  const out = blank(`${asked},\\quad ${names.map((q, i) => `${q}(${tex(t0, 6)})=${tex(u0[i], 6)}`).join(',\\;')}`)
  out.ok = main.ok; out.notes = r.notes
  const shown = one ? 1 : names.length
  out.answer = `${names.slice(0, shown).map((q, i) => `${q}(${tex(tEnd, 6)})\\approx ${tex(end[i], 10)}`).join(',\\quad ')}`
  if (main.ok) out.store = one ? store(end[0]) : `{${end.map(store).join(', ')}}`
  out.say = main.ok ? `${M.name} took ${main.t.length - 1} ${main.t.length === 2 ? 'step' : 'steps'}${adaptive ? '' : ` of the length ${text(Math.abs(h))}`}, with ${main.evals} evaluations of the equation.` : `${main.why}. The values up to there are shown.`
  const errOf = (p: Path): number => { if (!p.ok) return NaN; const u = p.u[p.u.length - 1]; return one ? (target === null ? NaN : Math.abs(u[0] - target)) : refEnd ? Math.max(...u.map((v, i) => Math.abs(v - refEnd[i]))) : NaN }
  if (main.ok && Number.isFinite(errOf(main))) { const e = errOf(main); out.error = { value: e, relative: relative(e, one ? target! : Math.max(...refEnd!.map(Math.abs))), kind: truth ? 'known' : 'estimated' }; if (!truth) out.notes.push('The error compares the result with a run of the adaptive method at the tolerance 1e-12.') }
  // The error along the way, where the accurate solution is known
  const ref = (x: number, i: number): number => { if (truth && !i) return truth(x); if (x === t0) return u0[i]; let lo = 0, hi = fine.t.length - 1; const up = t1 > t0; if (up ? x > fine.t[hi] : x < fine.t[hi]) return NaN; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (up ? fine.t[m] <= x : fine.t[m] >= x) lo = m; else hi = m } const w = fine.t[hi] - fine.t[lo], s = (x - fine.t[lo]) / w, a = fine.u[lo], b = fine.u[hi], da = rhs(fine.t[lo], a), db = rhs(fine.t[hi], b); return a[i] * (1 + 2 * s) * (1 - s) ** 2 + b[i] * s * s * (3 - 2 * s) + w * (da[i] * s * (1 - s) ** 2 + db[i] * s * s * (s - 1)) }
  const other = pickOther(r, STEPPERS.map(m => m.id), id, id === 'rk4' ? ['euler'] : ['rk4'], () => true) as StepMethod | null, k0 = n || Math.max(4, main.t.length - 1)
  const cut = (p: Path, i: number): [number, number][] => { const every = Math.ceil(p.t.length / 1500); return p.t.map((x, k) => [x, p.u[k][i]] as [number, number]).filter((_, k) => k % every === 0 || k === p.t.length - 1) }
  const looks: Series['look'][] = ['main', 'other', 'third', 'true']
  if (one) out.plots.push({ title: 'The solution', xLabel: t, series: [{ name: M.name, look: 'main', points: cut(main, 0), line: true, dots: main.t.length < 60 }, ...(truth || sure ? [{ name: truth ? 'Exact solution' : 'Accurate solution', look: 'true' as const, points: truth ? curveOf(truth, Math.min(t0, t1), Math.max(t0, t1)) : curveOf(x => ref(x, 0), Math.min(t0, t1), Math.max(t0, t1)) }] : [])] })
  else {
    out.plots.push({ title: 'The solution', xLabel: t, series: names.slice(0, 4).map((q, i) => ({ name: q, look: looks[i], points: cut(main, i), line: true })) })
    if (names.length === 2) out.plots.push({ title: `${names[1]} against ${names[0]}`, xLabel: names[0], yLabel: names[1], series: [{ name: M.name, look: 'main', points: main.u.map(u => [u[0], u[1]]) }, { name: 'Start', look: 'true', dots: true, line: false, points: [[u0[0], u0[1]]] }] })
  }
  if ((one ? target !== null : !!refEnd) && !adaptive) {
    const sizes = Array.from({ length: 13 }, (_, i) => Math.round(n * 2 ** (i - 4))).filter((k, i, all) => k >= 1 && k <= Math.max(4096, 2 * n) && all.indexOf(k) === i), line = (m: StepMethod, look: Series['look']): Series => ({ name: nameOf(m), look, dots: true, line: true, points: logPoints(sizes.map(k => [Math.abs(t1 - t0) / k, errOf(run(m, k))])) }), mine = line(id, 'main'), p = powerOf(mine.points.map(q => q[0]), mine.points.map(q => q[1]), 1e-11)
    if (p) out.facts.push({ name: 'Order of convergence', value: p, digits: 3, tip: `The error falls with this power of the step. For a smooth equation it is ${M.order}.` })
    out.plots.push({ title: 'Convergence', xLabel: `Step length`, yLabel: `Error at ${t} = ${text(t1, 5)}`, logX: true, logY: true, series: [mine, ...(other && other !== 'rk45' ? [line(other, 'other')] : [])] })
  } else if (adaptive && fine.ok) {
    const T = [1e-2, 1e-3, 1e-4, 1e-5, 1e-6, 1e-7, 1e-8, 1e-9, 1e-10], q = T.map(e => run('rk45', 0, e))
    out.plots.push({ title: 'Convergence', xLabel: 'Tolerance', yLabel: `Error at ${t} = ${text(t1, 5)}`, logX: true, logY: true, series: [{ name: M.name, look: 'main', dots: true, line: true, points: logPoints(q.map((p, i) => [T[i], errOf(p)])) }] })
  }
  if (adaptive) { const w = main.t.slice(1).map((x, i) => Math.abs(x - main.t[i])); out.facts.push({ name: 'Shortest and longest step', value: `${text(Math.min(...w), 3)} and ${text(Math.max(...w), 3)}` }, { name: 'Steps tried again', value: main.again ?? 0, digits: 6, tip: 'Steps that missed the tolerance and were repeated with a shorter length.' }) }
  // A step can be too long for a part of the solution that dies out
  if (!adaptive) {
    let worst = 0, need = Infinity
    const along = fine.ok ? fine : main
    for (let i = 0; i <= 24; i++) {
      const j = Math.round(((along.t.length - 1) * i) / 24), J = jacobian(rhs, along.t[j], along.u[j])
      if (!finite(...J.flat())) continue
      for (const z of eig(Z.from(J)).values) if (z[0] * h < -1e-9) { const q = growth(id, z[0] * h, z[1] * h); if (q !== null && q > worst) worst = q; if (q !== null && q > 1.0001) { let lo = 0, hi = 1; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (growth(id, z[0] * h * m, z[1] * h * m)! > 1) hi = m; else lo = m } need = Math.min(need, lo * Math.abs(h)) } }
    }
    if (worst > 1.0001) { out.warnings.push(`This step is too long to be stable: errors are multiplied by up to ${text(worst, 3)} at every step, although the solution calms down.${need > 0 && Number.isFinite(need) ? ` Use at least ${Math.ceil(Math.abs(t1 - t0) / need - 1e-6)} steps, or an implicit method.` : ''}`); out.facts.push({ name: 'Stability', value: 'Not stable', tip: 'Tested with the eigenvalues of the equation along the solution.' }) } else if (worst > 0) out.facts.push({ name: 'Stability', value: 'Stable', tip: `Errors that should die out are multiplied by at most ${text(worst, 3)} at every step.` })
  }
  const rows = pickRows(main.t.length), exactCol = truth || sure
  out.tables.push({ title: 'Steps', head: ['Step', t, ...names, ...(exactCol && one ? ['Error'] : [])], digits: [0, 8, ...names.map(() => 10), 3], rows: rows.map(i => [i, main.t[i], ...main.u[i], ...(exactCol && one ? [Math.abs(main.u[i][0] - ref(main.t[i], 0))] : [])]), note: rows.length < main.t.length ? 'Only some of the steps are shown.' : undefined })
  out.tables.push({ title: 'All methods on this question', head: ['Method', 'Steps', 'Evaluations', `${names[0]}(${text(t1, 5)})`, 'Error'], digits: [0, 0, 0, 12, 3], chosen: STEPPERS.findIndex(m => m.id === id), rows: STEPPERS.map(m => { const p = m.id === id ? main : m.id === 'rk45' ? run('rk45', 0, tol) : run(m.id, k0); return [m.name, p.t.length - 1, p.evals, p.ok ? p.u[p.u.length - 1][0] : 'Broke down', p.ok ? errOf(p) : '–'] }) })
  if (graph && t === 'x') out.graph = [`y = ${graph}`]
  return out
}
