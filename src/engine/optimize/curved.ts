import { MathError } from '../errors'
import { readInput } from '../evaluate'
import { symTex, toLatex, toText } from '../print'
import { simplify } from '../simplify'
import { blank, curveOf, logPoints, type Reader, relative, split, store, tex, text } from '../numerical/read'
import { finite, type Field, type NumAnswer, random, type Series } from '../numerical/types'
import { isStraight, lettersOf, type Limit, readGoal, readLimits, readLp } from './limits'
import { askedOf } from './linear'
import { dotQ, simplex } from './lp'
import { around, check, easyStart, findBest, missOf, type NlpMethod, type NlpRun, NLPS, oneValley, type Problem, problemOf, sharpen } from './nlp'
import { Q } from '../rational'

type V = number[]
const size = (v: V) => Math.hypot(...v), off = (a: V, b: V) => size(a.map((v, i) => v - b[i])), names = (v: string[]) => (v.length > 1 ? `(${v.map(symTex).join(',')})` : symTex(v[0])), place = (x: V, d = 10) => (x.length > 1 ? `(${x.map(q => tex(q, d)).join(',\\;')})` : tex(x[0], d)), plain = (x: V, d = 5) => (x.length > 1 ? `(${x.map(q => text(q, d)).join(', ')})` : text(x[0], d))
/** Rounding dust such as 1e-17 is shown as zero. */
const clean = (x: V) => { const s = Math.max(1, ...x.map(Math.abs)); return x.map(v => (Math.abs(v) < 1e-13 * s ? 0 : v)) }

/** Heights inside the limits, and the border lines, by following each small square. */
export function mapOf(p: Problem, sign: number, v: string[], seen: V[], title: string, path?: V[], box?: [number, number][]): Field {
  const N = 90, span = (i: number): [number, number] => { if (box) return box[i]; const s = seen.map(q => q[i]).filter(q => Math.abs(q) < 1e6), a = Math.min(...s), b = Math.max(...s); return [a, b] }, a = span(0), b = span(1), w = Math.max(1, a[1] - a[0], b[1] - b[0]) * 0.7, mid = [(a[0] + a[1]) / 2, (b[0] + b[1]) / 2], axis = (i: number) => { const [lo, hi] = box ? box[i] : [mid[i] - w, mid[i] + w]; return Array.from({ length: N + 1 }, (_, k) => lo + ((hi - lo) * k) / N) }
  const x = axis(0), y = axis(1), edges: Field['edges'] = [], bad = y.map(() => x.map(() => false))
  for (const c of [...p.eq, ...p.le]) {
    const z = y.map(q => x.map(t => c.f([t, q])))
    if (p.le.includes(c)) z.forEach((r, j) => r.forEach((q, i) => { if (!(q <= 0)) bad[j][i] = true }))
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const at: [number, number][] = [], go = (q: number, r: number, A: [number, number], B: [number, number]) => { if (finite(q, r) && q > 0 !== r > 0) { const t = q / (q - r); at.push([A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1])]) } }, P: [number, number] = [x[i], y[j]], R: [number, number] = [x[i + 1], y[j]], S: [number, number] = [x[i + 1], y[j + 1]], T: [number, number] = [x[i], y[j + 1]]
      go(z[j][i], z[j][i + 1], P, R); go(z[j][i + 1], z[j + 1][i + 1], R, S); go(z[j + 1][i + 1], z[j + 1][i], S, T); go(z[j + 1][i], z[j][i], T, P)
      for (let k = 0; k + 1 < at.length; k += 2) edges.push([...at[k], ...at[k + 1]])
    }
  }
  const none = bad.every(r => r.every(Boolean))
  return { title, x, y, z: y.map((q, j) => x.map((t, i) => (bad[j][i] && !none ? NaN : sign * p.f.f([t, q])))), path: path?.map(q => [q[0], q[1]] as [number, number]), names: [v[0], v[1]], edges, note: `${p.le.length ? 'Places outside the limits stay empty. ' : ''}${p.eq.length ? 'The dark line is the equation. ' : ''}${path ? 'The search starts at the first dot.' : ''}` }
}
function setUp(r: Reader): { max: boolean; sign: number; goal: ReturnType<typeof readGoal>; limits: Limit[]; v: string[]; p: Problem } {
  const max = r.q.goal === 'max', goal = readGoal(r), limits = readLimits(r), v = lettersOf(r, [goal.e, ...limits.flatMap(l => [l.l, l.r])], 8)
  return { max, sign: max ? -1 : 1, goal, limits, v, p: problemOf(r, goal.e, limits, v, max) }
}
/** What a point is worth: proved, only the best one nearby, or not a best point at all. */
function judge(out: NumAnswer, p: Problem, x: V, max: boolean, c: ReturnType<typeof check>) {
  const word = max ? 'highest' : 'lowest', valley = oneValley(p)
  if (c.kind === 'saddle') { out.ok = false; out.store = ''; out.warnings.push(`This place balances the slopes, but it is not a ${word} point: the function gets ${max ? 'higher' : 'lower'} in some direction that the limits allow. Start somewhere else.`); return false }
  if (c.kind === 'unbalanced') { out.warnings.push(c.apart ? 'The slopes are not balanced here. The function or a limit may have a corner, or the search stopped too early.' : 'The limits touch each other here, so the usual test does not apply.'); out.proof = { level: 'found', text: 'The conditions for a best point could not be confirmed.' }; return true }
  if (valley) out.proof = { level: 'proved', text: `This is the ${word} value of all. ${p.eq.length + p.le.length ? 'The function and the limits have no dents' : 'The function has no dents'}, so there is only one ${max ? 'peak' : 'valley'} (a convex problem).` }
  else out.proof = { level: 'local', text: `This is the ${word} point nearby. ${c.kind === 'flat' ? 'The second-order test cannot decide, because the function is flat in some direction. ' : 'The first-order and second-order conditions hold. '}Nothing here proves that no better one exists far away.` }
  return true
}
/** The limits with their prices. `ahead` is what one more unit on the right side does to the value. */
function limitTable(p: Problem, limits: Limit[], x: V, c: ReturnType<typeof check>, sign: number) {
  let e = 0, l = p.eq.length
  return { title: 'The limits', head: ['Limit', 'Room left', 'Holds it back', 'Multiplier', 'One more on the right side'], digits: [0, 6, 0, 7, 6], rows: limits.map(q => { const i = q.op === '=' ? e++ : l++, f = i < p.eq.length ? p.eq[i] : p.le[i - p.eq.length], u = Math.abs(c.price[i]) < 1e-9 ? 0 : c.price[i], room = i < p.eq.length ? '–' : Math.max(0, -f.f(x)) < 1e-9 ? 0 : -f.f(x); return [q.text, room, c.on.includes(i) ? 'yes' : 'no', u, sign * (q.op === '>=' ? u : -u) || 0] }), note: 'The multiplier (Lagrange, or KKT) is zero for limits that do not hold the point back. The last column is about what the best value gains when the right side grows by one, for small changes.' }
}
export function solveNonlinear(r: Reader): NumAnswer {
  const id = r.q.method as NlpMethod, M = NLPS.find(m => m.id === id)!, { max, sign, goal, limits, v, p } = setUp(r), n = v.length, word = max ? 'highest' : 'lowest', tol = r.tol(), most = r.whole('max', 'the number of steps', 1, 5000), given = split(r.text('start')).map(t => r.constant(readInput(t, r.scope), 'the start'))
  if (given.length && given.length !== n) throw new MathError(`Give a start for ${v.join(', ')}: ${n === 1 ? 'one number' : `${n} numbers with commas between them, such as ${v.map((_, i) => i + 1).join(', ')}`}. Or leave the box empty.`)
  const start = given.length ? given : easyStart(p), out = blank(askedOf(max, `${goal.name ? `${symTex(goal.name)}=` : ''}${toLatex(goal.e)}`, limits, [])), runs = new Map(NLPS.map(m => [m.id, findBest(m.id, p, start, tol, most)])), main = runs.get(id)!
  out.notes = r.notes
  if (!given.length) out.notes.push(`The search started at ${plain(start)}.`)
  if (!p.f.formula) out.notes.push('The slope has no formula here, so slopes are measured from nearby values.')
  // Other starts show whether a better place exists somewhere else
  const from = around(start, 24), others = [...[...runs.values()].filter(q => q.ok), ...from.map(s => findBest('sqp', p, s, 1e-7, 120)).filter(q => q.ok)].map(q => q.x).filter(q => missOf(p, q) < 1e-6 && check(p, q).kind !== 'saddle')
  const c = main.ok ? check(p, main.x) : null, best = main.ok && c && c.kind !== 'unbalanced' ? sharpen(p, main.x, c) : null, x = clean(main.x), last = main.steps[main.steps.length - 1]
  if (!main.ok) {
    out.ok = false; out.answer = '\\text{No result}'; out.say = `${main.why}${/\.$/.test(main.why) ? '' : '.'}`
    if (/ran away/.test(main.why) && !others.length) out.warnings.push(`The function may go on ${max ? 'rising' : 'falling'} without end inside the limits.`)
  } else {
    out.answer = `${names(v)}\\approx${place(x)},\\quad ${goal.name ? symTex(goal.name) : 'f'}\\approx ${tex(sign * last.f)}`; out.store = n > 1 ? `{${x.map(store).join(', ')}}` : store(x[0])
    out.say = `${M.name} stopped after ${main.steps.length - 1} ${main.steps.length === 2 ? 'step' : 'steps'}.`
    if (judge(out, p, x, max, c!)) { const e = best ? off(x, best) : last.gap; out.error = { value: e, relative: relative(e, size(best ?? x)), kind: best ? 'known' : 'estimated' } }
    if (c && !c.apart) out.warnings.push('Some limits say the same here, so their multipliers are not the only possible ones.')
    out.facts.push({ name: 'Value of the function', value: sign * last.f, digits: 12 })
    if (limits.length) out.facts.push({ name: 'Limits missed by', value: last.miss < 1e-13 ? 0 : last.miss, digits: 3, tip: 'The largest amount by which a limit does not hold. Methods from outside leave a little.' })
    out.facts.push({ name: 'Slope left over', value: c!.slope, digits: 3, tip: 'The slope of the function minus what the limits hold back (KKT). It is zero at a best point.' })
    out.facts.push({ name: 'Bends in the free directions', value: c!.free ? c!.bend.map(q => text(sign * q, 5)).join(', ') || 'not known' : 'no free direction', tip: `The second-order test. All ${max ? 'below' : 'above'} zero at a ${word} point.` })
  }
  const mine = main.ok ? last.f : Infinity, top = others.reduce<V | null>((a, b) => (!a || p.f.f(b) < p.f.f(a) ? b : a), null)
  if (top && p.f.f(top) < mine - 1e-6 * Math.max(1, Math.abs(p.f.f(top)))) out.warnings.push(`${main.ok ? 'A' : 'Another start reached a'} ${max ? 'higher' : 'lower'} place ${main.ok ? 'was found from another start' : ''}: ${plain(clean(top))}, with the value ${text(sign * p.f.f(top), 7)}. Use it as the start to go there.`.replace(/ {2,}/g, ' ').replace(' :', ':'))
  else if (main.ok && out.proof?.level === 'local') out.notes.push(`${from.length} other starts found nothing ${max ? 'higher' : 'lower'}. That is a good sign, and not a proof.`)
  const away = (q: V) => (best ? off(q, best) : NaN), line = (q: NlpRun, name: string, look: Series['look']): Series => ({ name, look, line: true, dots: q.steps.length < 40, points: logPoints(q.steps.map((s, i) => [i, best ? away(s.x) : s.gap])) }), rival = (r.q.versus || (id === 'sqp' ? 'auglag' : 'sqp')) as NlpMethod
  if (main.steps.length > 1) {
    out.plots.push({ title: 'Convergence', xLabel: 'Step', yLabel: best ? 'Distance from the result' : 'Size of the step', logY: true, whole: true, series: [line(main, M.name, 'main'), ...(runs.get(rival)!.ok ? [line(runs.get(rival)!, NLPS.find(m => m.id === rival)!.name, 'other')] : [])] })
    if (limits.length && main.steps.some(s => s.miss > 1e-12)) out.plots.push({ title: 'How far the limits are missed', xLabel: 'Step', yLabel: 'Largest miss', logY: true, whole: true, series: [{ name: M.name, look: 'main', line: true, dots: true, points: logPoints(main.steps.map((s, i) => [i, s.miss])) }] })
  }
  const seen = [start, ...main.steps.map(s => s.x), ...(top ? [top] : [])].filter(q => finite(...q))
  if (n === 2) out.field = mapOf(p, sign, v, seen.filter(q => off(q, main.ok ? x : start) < 200 * Math.max(1, off(start, main.ok ? x : start))), 'The path of the search', main.steps.map(s => s.x).filter(q => finite(...q) && size(q) < 1e6))
  if (n === 1) { const X = seen.map(q => q[0]).filter(q => Math.abs(q) < 1e6), w = Math.max(1, Math.max(...X) - Math.min(...X)) * 0.6, lo = Math.min(...X) - w, hi = Math.max(...X) + w; out.plots.unshift({ title: `The function f(${v[0]})`, xLabel: v[0], series: [{ name: `f(${v[0]}) inside the limits`, look: 'main', points: curveOf(t => (missOf(p, [t]) <= 1e-9 ? sign * p.f.f([t]) : NaN), lo, hi, 600) }, { name: 'Steps', look: 'other', dots: true, line: false, points: main.steps.map(s => [s.x[0], sign * s.f]) }] }) }
  out.tables.push({ title: 'Steps', head: ['Step', ...v, 'f', 'Limits missed by', best ? 'Distance' : 'Step size'], digits: [0, ...v.map(() => 9), 9, 3, 3], rows: main.steps.slice(0, 150).map((s, i) => [i, ...s.x, sign * s.f, s.miss < 1e-14 ? 0 : s.miss, best ? away(s.x) : s.gap]) })
  out.tables.push({ title: 'All methods on this question', head: ['Method', 'Steps', 'Evaluations', 'f', 'Limits missed by', 'Outcome'], digits: [0, 0, 0, 10, 3, 0], chosen: NLPS.findIndex(m => m.id === id), rows: NLPS.map(m => { const q = runs.get(m.id)!, s = q.steps[q.steps.length - 1]; return [m.name, q.steps.length - 1, q.evals, Number.isFinite(s.f) ? sign * s.f : '–', s.miss < 1e-14 ? 0 : s.miss, !q.ok ? q.why : best && away(q.x) > 1e-2 * Math.max(1, size(best)) ? 'Found another place' : 'Reached'] }) })
  if (main.ok && limits.length) out.tables.push(limitTable(p, limits, x, c!, sign))
  if (n === 2 && v[0] === 'x' && v[1] === 'y') out.graph = [`z = ${toText(simplify(goal.e))}`]
  return out
}

export type SearchMethod = 'multistart' | 'evolution' | 'annealing' | 'swarm'
export const SEARCHES: { id: SearchMethod; name: string; about: string }[] = [
  { id: 'multistart', name: 'Many starts', about: 'Runs SQP from many places that are spread over the box, and keeps the best end. For smooth functions.' },
  { id: 'evolution', name: 'Differential evolution', about: 'A crowd of points. Each one tries a step made from the difference of two others, and moves when that is better.' },
  { id: 'annealing', name: 'Simulated annealing', about: 'One point that wanders. At first it also accepts worse places, and it becomes strict as it cools down.' },
  { id: 'swarm', name: 'Particle swarm', about: 'Points that fly. Each one is pulled to its own best place and to the best place of all.' },
]
export interface Hunt { x: V; f: number; miss: number; /** The best value so far, after a number of evaluations. */ log: [number, number][]; seen: V[]; evals: number }
/** Searches a box by chance. Every run with the same seed is the same. */
export function hunt(id: SearchMethod, p: Problem, box: [number, number][], budget: number, seed: number): Hunt {
  const next = random(seed), n = p.n, wide = box.map(b => b[1] - b[0]), log: Hunt['log'] = [], seen: V[] = [], into = (x: V) => x.map((v, i) => { const [a, b] = box[i]; if (v < a) v = 2 * a - v; if (v > b) v = 2 * b - v; return v < a || v > b || !Number.isFinite(v) ? a + next() * (b - a) : v })
  let evals = 0, top = { x: box.map(b => (b[0] + b[1]) / 2), f: Infinity, miss: Infinity }
  // A point inside the limits always beats one outside, and among points outside the smaller miss wins
  const better = (a: { f: number; miss: number }, b: { f: number; miss: number }) => (a.miss <= 1e-6 && b.miss <= 1e-6 ? a.f < b.f : a.miss < b.miss)
  const look = (x: V, count = true) => { if (count) evals++; const f = p.f.f(x), miss = missOf(p, x), q = { x, f: Number.isFinite(f) ? f : Infinity, miss: Number.isFinite(miss) && Number.isFinite(f) ? miss : Infinity }; if (better(q, top)) { top = q; if (q.miss <= 1e-6) log.push([evals, q.f]) } if (seen.length < 400 || evals % 20 === 0) if (seen.length < 900) seen.push(x); return q }
  const any = () => box.map(([a, b]) => a + next() * (b - a)), gauss = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next())
  if (id === 'multistart') {
    const walls: Problem = { ...p, le: [...p.le, ...box.flatMap(([a, b], i) => [-1, 1].map(s => ({ f: (x: V) => s * x[i] - (s > 0 ? b : -a), grad: (x: V) => x.map((_, j) => (i === j ? s : 0)), hess: (x: V) => x.map(() => x.map(() => 0)), formula: true, bend: null })))] }
    // Halton points fill the box evenly
    const base = [2, 3, 5, 7, 11, 13, 17, 19], halton = (k: number, b: number) => { let f = 1, r = 0; while (k > 0) { f /= b; r += f * (k % b); k = Math.floor(k / b) } return r }
    for (let k = 1; evals < budget && k < 400; k++) { const s = box.map(([a, b], i) => a + ((halton(k + seed, base[i])) % 1) * (b - a)); look(s, false); const q = findBest('sqp', walls, s, 1e-9, 60); evals += q.evals; if (q.ok) look(into(q.x), false) }
  } else if (id === 'evolution') {
    const N = Math.max(12, Math.min(80, 10 * n)); let crowd = Array.from({ length: N }, () => look(any()))
    while (evals < budget) { const F = 0.5 + 0.4 * next(); crowd = crowd.map((me, i) => { const pick = () => { let k = i; while (k === i) k = Math.floor(next() * N); return crowd[k].x }, a = pick(), b = pick(), c = pick(), sure = Math.floor(next() * n), t = look(into(me.x.map((v, j) => (j === sure || next() < 0.9 ? a[j] + F * (b[j] - c[j]) : v)))); return better(me, t) ? me : t }) }
  } else if (id === 'swarm') {
    const N = Math.max(15, Math.min(60, 10 * n)), fly = Array.from({ length: N }, () => { const q = look(any()); return { x: q.x, v: wide.map(w => (next() - 0.5) * w * 0.4), own: q } })
    while (evals < budget) for (const b of fly) { const w = 0.73, g = 1.5; b.v = b.v.map((v, j) => w * v + g * next() * (b.own.x[j] - b.x[j]) + g * next() * (top.x[j] - b.x[j])); b.x = into(b.x.map((v, j) => v + b.v[j])); const q = look(b.x); if (better(q, b.own)) b.own = q }
  } else {
    const probe = Array.from({ length: 40 }, () => look(any())), hs = probe.map(q => q.f).filter(Number.isFinite), cost = (q: { f: number; miss: number }) => q.f + 1e3 * (heat0 + 1) * q.miss, heat0 = Math.max(1e-9, hs.length ? (Math.max(...hs) - Math.min(...hs)) / 4 : 1)
    let me = { ...top }
    for (const T0 = evals; evals < budget;) { const t = (evals - T0) / Math.max(1, budget - T0), heat = heat0 * 1e-7 ** t, reach = 0.5 * 1e-4 ** t, q = look(into(me.x.map((v, j) => v + gauss() * reach * wide[j]))); if (cost(q) < cost(me) || next() < Math.exp((cost(me) - cost(q)) / heat)) me = q; if (next() < 0.002) me = { ...top } }
  }
  return { ...top, log, seen, evals }
}
/** The box: "-5, 5" for all letters, or two numbers for each of them. */
function readBox(r: Reader, v: string[]): [number, number][] {
  const lo = split(r.text('lo')).map(t => r.constant(readInput(t, r.scope), 'the smallest values')), hi = split(r.text('hi')).map(t => r.constant(readInput(t, r.scope), 'the largest values'))
  for (const [q, what] of [[lo, 'smallest'], [hi, 'largest']] as const) if (q.length !== 1 && q.length !== v.length) throw new MathError(`Give one ${what} value for all letters, or one for each of ${v.join(', ')}`)
  return v.map((n, i) => { const a = lo[lo.length > 1 ? i : 0], b = hi[hi.length > 1 ? i : 0]; if (!(a < b)) throw new MathError(`The smallest value of ${n} must be below its largest value`); return [a, b] })
}
export function solveGlobal(r: Reader): NumAnswer {
  const id = r.q.method as SearchMethod, M = SEARCHES.find(m => m.id === id)!, { max, sign, goal, limits, v, p } = setUp(r), n = v.length, box = readBox(r, v), budget = r.whole('n', 'the evaluations', 100, 200000), seed = r.whole('seed', 'the seed', 1, 1000000), word = max ? 'highest' : 'lowest'
  const out = blank(askedOf(max, `${goal.name ? `${symTex(goal.name)}=` : ''}${toLatex(goal.e)}`, limits, [], v.map((q, i) => `${tex(box[i][0], 5)}\\le ${symTex(q)}\\le ${tex(box[i][1], 5)}`).join(',\\;'))), runs = new Map(SEARCHES.map(m => [m.id, hunt(m.id, p, box, budget, seed)])), main = runs.get(id)!, good = (h: Hunt) => h.miss <= 1e-6 && Number.isFinite(h.f)
  out.notes = r.notes
  const inBox = (x: V) => x.every((q, i) => q >= box[i][0] - 1e-9 && q <= box[i][1] + 1e-9), polish = (h: Hunt) => { const q = findBest('sqp', p, h.x, 1e-10, 80); return q.ok && inBox(q.x) && missOf(p, q.x) < 1e-7 && p.f.f(q.x) <= h.f + 1e-9 * Math.max(1, Math.abs(h.f)) && off(q.x, h.x) < 0.05 * size(box.map(b => b[1] - b[0])) ? q.x : null }
  if (!good(main)) { out.ok = false; out.answer = '\\text{No result}'; out.say = 'No place inside the limits was found. Allow more evaluations, or choose a box that contains such places.'; if (limits.some(l => l.op === '=')) out.notes.push('Searches by chance rarely hit an equation. Many starts is the best choice here.') } else {
    const y = polish(main), x = clean(y ?? main.x).map((q, i) => (Math.abs(q) < 1e-8 * (box[i][1] - box[i][0]) ? 0 : q)), f = p.f.f(x), ends = [...runs.values()].filter(good), top = ends.reduce((a, b) => (b.f < a.f ? b : a)), near = 1e-4 * Math.max(1, Math.abs(f)), agree = ends.filter(h => h.f <= Math.min(f, top.f) + near).length, wall = x.some((q, i) => Math.min(q - box[i][0], box[i][1] - q) < 1e-6 * (box[i][1] - box[i][0]))
    out.answer = `${names(v)}\\approx${place(x)},\\quad ${goal.name ? symTex(goal.name) : 'f'}\\approx ${tex(sign * f)}`; out.store = n > 1 ? `{${x.map(store).join(', ')}}` : store(x[0])
    out.say = `${M.name} used ${main.evals} evaluations.${y ? ' The result was then made sharper with SQP.' : ''}`
    out.proof = oneValley(p) && y && check(p, y).kind === 'low' ? { level: 'proved', text: `This is the ${word} value of all, because the function has only one ${max ? 'peak' : 'valley'} inside the limits.` } : { level: 'found', text: `This is the best place that was found. A search by chance cannot prove that nothing ${max ? 'higher' : 'lower'} exists. ${agree} of the 4 methods agree on the value.` }
    if (top.f < f - near) out.warnings.push(`${SEARCHES.find(m => runs.get(m.id) === top)!.name} found a ${max ? 'higher' : 'lower'} place: ${plain(clean(top.x))}, with the value ${text(sign * top.f, 7)}.`)
    if (wall) out.notes.push('The result lies at the edge of the box. A larger box may hold a better one.')
    out.facts.push({ name: 'Value of the function', value: sign * f, digits: 12 }, { name: 'Before it was made sharper', value: sign * main.f, digits: 12 }, ...(limits.length ? [{ name: 'Limits missed by', value: missOf(p, x) < 1e-13 ? 0 : missOf(p, x), digits: 3 }] : []))
  }
  const steps = (h: Hunt): [number, number][] => { const q = h.log.map(([k, f]) => [Math.max(1, k), sign * f] as [number, number]); return q.flatMap((s, i) => (i ? [[s[0], q[i - 1][1]] as [number, number], s] : [s])).concat(q.length ? [[h.evals, q[q.length - 1][1]]] : []) }, rival = (r.q.versus || (id === 'evolution' ? 'annealing' : 'evolution')) as SearchMethod
  out.plots.push({ title: 'The best value so far', xLabel: 'Evaluations', yLabel: 'Value', logX: true, series: [{ name: M.name, look: 'main', points: steps(main) }, { name: SEARCHES.find(m => m.id === rival)!.name, look: 'other', points: steps(runs.get(rival)!) }] })
  if (n === 2) { out.field = mapOf(p, sign, v, [], 'The box that was searched', undefined, box); if (good(main)) out.field.path = [[main.x[0], main.x[1]]] }
  if (n === 1) out.plots.unshift({ title: `The function f(${v[0]})`, xLabel: v[0], series: [{ name: `f(${v[0]})`, look: 'main', points: curveOf(t => (missOf(p, [t]) <= 1e-9 ? sign * p.f.f([t]) : NaN), box[0][0], box[0][1], 800) }, ...(good(main) ? [{ name: 'Result', look: 'other' as const, dots: true, line: false, points: [[main.x[0], sign * main.f]] as [number, number][] }] : [])] })
  out.tables.push({ title: 'All methods on this question', head: ['Method', 'Evaluations', ...v, 'f', 'Outcome'], digits: [0, 0, ...v.map(() => 6), 9, 0], chosen: SEARCHES.findIndex(m => m.id === id), rows: SEARCHES.map(m => { const h = runs.get(m.id)!, best = Math.min(...[...runs.values()].filter(good).map(q => q.f)); return [m.name, h.evals, ...(good(h) ? h.x : v.map(() => '–')), good(h) ? sign * h.f : '–', !good(h) ? 'Nothing inside the limits' : h.f <= best + 1e-3 * Math.max(1, Math.abs(best)) ? 'Best value' : 'Stopped at a worse place'] }) })
  return out
}

export type GoalMethod = 'epsilon' | 'weights'
export const TRADES: { id: GoalMethod; name: string; about: string }[] = [
  { id: 'epsilon', name: 'One goal as a limit', about: 'Holds the second goal at a level and improves the first one, for one level after another. It finds every part of the front.' },
  { id: 'weights', name: 'Weighted sum', about: 'Adds the goals with changing weights. Simple, but it jumps over parts of the front that bend inwards.' },
]
/** The trade-off between two goals: points where one goal can only gain when the other one loses. */
export function solveGoals(r: Reader): NumAnswer {
  const id = r.q.method as GoalMethod, M = TRADES.find(m => m.id === id)!, up = [r.q.goal === 'max', r.q.goal2 === 'max'], goals = [readGoal(r, 'f', 'the first goal'), readGoal(r, 'g', 'the second goal')], limits = readLimits(r), v = lettersOf(r, [...goals.map(g => g.e), ...limits.flatMap(l => [l.l, l.r])], 6), count = r.whole('n', 'the number of points', 3, 60), sign = up.map(u => (u ? -1 : 1)), called = goals.map((g, i) => g.name || (i ? 'second' : 'first'))
  const P = goals.map((g, i) => problemOf(r, g.e, limits, v, up[i])), both = goals.map((_, i) => P[i].f), out = blank(`\\begin{aligned}\\text{${up[0] ? 'Highest' : 'Lowest'}}\\;\\;&${toLatex(goals[0].e)}\\\\\\text{${up[1] ? 'highest' : 'lowest'}}\\;\\;&${toLatex(goals[1].e)}${limits.length ? `\\\\\\text{with}\\;\\;&${limits.map(l => l.tex).join('\\\\&')}` : ''}\\end{aligned}`)
  out.notes = r.notes
  const flat = goals.every(g => isStraight(g.e, v, r)) && limits.every(l => isStraight(l.l, v, r) && isStraight(l.r, v, r)), begin = easyStart(P[0]), spread = [begin, ...around(begin, 5)], hold = (level: number): Problem => ({ ...P[0], le: [...P[0].le, { ...both[1], f: x => both[1].f(x) - level }] }), mixed = (w: number, a: number, b: number): Problem => ({ ...P[0], f: { f: x => (w * both[0].f(x)) / a + ((1 - w) * both[1].f(x)) / b, grad: x => { const p = both[0].grad(x), q = both[1].grad(x); return p.map((t, i) => (w * t) / a + ((1 - w) * q[i]) / b) }, hess: x => { const p = both[0].hess(x), q = both[1].hess(x); return p.map((t, i) => t.map((s, j) => (w * s) / a + ((1 - w) * q[i][j]) / b)) }, formula: true, bend: null } })
  const lowest = (p: Problem, from: V[]): V | null => { const e = from.map(s => findBest('sqp', p, s, 1e-9, 150)).filter(q => q.ok && missOf(p, q.x) < 1e-6).map(q => q.x); return e.length ? e.reduce((a, b) => (p.f.f(b) < p.f.f(a) ? b : a)) : null }
  // Straight goals with straight limits are solved exactly
  const lp = flat ? goals.map((_, i) => readLp(withGoal(r, i ? 'g' : 'f'), up[i], false).lp) : null, fall = (rows: typeof lp, i: number, more: { c?: Q[]; level?: number }) => { const p = rows![i], o = rows![1 - i], s = simplex({ ...p, max: more.c ? false : p.max, c: more.c ?? p.c, rows: more.level === undefined ? p.rows : [...p.rows, { a: o.c, op: o.max ? '>=' : '<=', b: Q.parse(more.level.toExponential(14)) }] }, 'twophase', false); return s.status === 'optimal' ? s.x.map(q => q.toNumber()) : null }
  const alone = [0, 1].map(i => (lp ? fall(lp, i, {}) : lowest(P[i], spread)))
  if (!alone[0] || !alone[1]) { out.ok = false; out.answer = '\\text{No result}'; const w = alone[0] ? 1 : 0; out.say = `The ${w ? 'second' : 'first'} goal has no ${up[w] ? 'highest' : 'lowest'} value inside the limits, or no start was found. Add limits that keep every letter in a range.`; return out }
  // The ends: the best of one goal, and among its ties the best of the other
  const tie = (i: number): V => { const x = alone[i]!, level = both[i].f(x), k = lp ? (() => { const o = lp[i], t = lp[1 - i], s = simplex({ ...t, rows: [...t.rows, { a: o.c, op: o.max ? '>=' : '<=', b: dotQ(o.c, simplex(o, 'twophase', false).x) }] }, 'twophase', false); return s.status === 'optimal' ? s.x.map(q => q.toNumber()) : null })() : lowest({ ...P[1 - i], le: [...P[1 - i].le, { ...both[i], f: y => both[i].f(y) - level - 1e-7 * Math.max(1, Math.abs(level)) }] }, [x]); return k && (lp || both[1 - i].f(k) < both[1 - i].f(x) - 1e-3 * Math.max(1e-3, Math.abs(both[1 - i].f(x)))) ? k : x }, ends = [tie(0), tie(1)], F = (x: V): [number, number] => [both[0].f(x), both[1].f(x)], A = F(ends[0]), B = F(ends[1]), range = [Math.abs(B[0] - A[0]), Math.abs(A[1] - B[1])]
  const points: { x: V; f: [number, number] }[] = [{ x: ends[0], f: A }]
  if (range[0] > 1e-7 * Math.max(1, Math.abs(A[0])) && range[1] > 1e-7 * Math.max(1, Math.abs(B[1]))) {
    let from = ends[0]
    for (let k = 1; k < count - 1; k++) {
      const t = k / (count - 1), level = A[1] + t * (B[1] - A[1]), w = 1 - t, x = id === 'epsilon' ? (lp ? fall(lp, 0, { level: sign[1] * level }) : lowest(hold(level), [from, ends[1], ends[0].map((q, i) => q + t * (ends[1][i] - q)), ...spread.slice(0, 2)])) : lp ? fall(lp, 0, { c: lp[0].c.map((c, i) => Q.parse((((w * sign[0]) / range[0]) * c.toNumber() + (((1 - w) * sign[1]) / range[1]) * lp[1].c[i].toNumber()).toExponential(14))) }) : lowest(mixed(w, range[0], range[1]), [from, ends[1], ...spread.slice(0, 3)])
      if (x) { points.push({ x, f: F(x) }); from = x }
    }
    points.push({ x: ends[1], f: B })
  }
  const small = (a: number, b: number, i: number) => a < b - 1e-6 * Math.max(range[i], 1e-9), front = points.filter((p, i) => !points.some((q, j) => j !== i && !small(p.f[0], q.f[0], 0) && !small(p.f[1], q.f[1], 1) && (small(q.f[0], p.f[0], 0) || small(q.f[1], p.f[1], 1)))).filter((p, i, l) => l.findIndex(q => !small(p.f[0], q.f[0], 0) && !small(q.f[0], p.f[0], 0) && !small(p.f[1], q.f[1], 1) && !small(q.f[1], p.f[1], 1)) === i).sort((a, b) => a.f[0] - b.f[0])
  const far = (p: { f: [number, number] }) => Math.hypot((p.f[0] - A[0]) / (range[0] || 1), (p.f[1] - B[1]) / (range[1] || 1)), mid = front.reduce((a, b) => (far(b) < far(a) - 1e-12 ? b : a)), real = (f: [number, number]) => [sign[0] * f[0] || 0, sign[1] * f[1] || 0], show = clean(mid.x), at = real(mid.f)
  if (front.length === 1) { out.say = 'The goals do not work against each other: one point is best for both.' } else out.say = `${M.name} found ${front.length} points of the front. The answer is the balanced one, closest to having the best of both.`
  out.answer = `${names(v)}\\approx${place(show, 6)},\\quad \\text{goals }${tex(at[0], 6)}\\text{ and }${tex(at[1], 6)}`; out.store = v.length > 1 ? `{${show.map(store).join(', ')}}` : store(show[0])
  out.proof = lp || (oneValley(P[0]) && oneValley(P[1])) ? { level: 'proved', text: `Each point is the best of its kind${lp ? ', by the exact simplex method' : ', because both goals have only one valley'}. Points between them were not calculated.` } : { level: 'local', text: 'Each point is the best one that the search found from several starts. Better trades may exist elsewhere.' }
  out.facts.push({ name: `Best of the ${called[0]} goal alone`, value: `${text(real(A)[0], 6)}, with ${text(real(A)[1], 6)} for the other` }, { name: `Best of the ${called[1]} goal alone`, value: `${text(real(B)[1], 6)}, with ${text(real(B)[0], 6)} for the other` })
  out.plots.push({ title: 'The trade-off (Pareto front)', xLabel: `First goal, ${up[0] ? 'higher' : 'lower'} is better`, yLabel: `Second goal, ${up[1] ? 'higher' : 'lower'} is better`, series: [{ name: 'Best trades', look: 'main', dots: true, line: lp ? true : id === 'epsilon', points: front.map(p => real(p.f) as [number, number]) }, { name: 'Balanced', look: 'other', dots: true, line: false, points: [at as [number, number]] }] })
  if (v.length === 2 && front.length > 1) out.plots.push({ title: 'Where these points are', xLabel: v[0], yLabel: v[1], series: [{ name: 'Best trades', look: 'main', dots: true, line: true, points: front.map(p => [p.x[0], p.x[1]]) }, { name: 'Balanced', look: 'other', dots: true, line: false, points: [[show[0], show[1]]] }] })
  out.tables.push({ title: 'The best trades', head: ['Point', ...v, 'First goal', 'Second goal'], digits: [0, ...v.map(() => 6), 7, 7], chosen: front.indexOf(mid), rows: front.map((p, i) => [i + 1, ...clean(p.x), ...real(p.f)]) })
  return out
}
/** The same boxes with another formula as the objective. */
const withGoal = (r: Reader, k: string): Reader => Object.assign(Object.create(r) as Reader, { q: { ...r.q, f: r.q[k] } })
