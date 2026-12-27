import { MathError } from '../errors'
import { symTex, toLatex } from '../print'
import { Q, Q0, Q1 } from '../rational'
import { blank, logPoints, type Reader, relative, split, store, tex, text } from '../numerical/read'
import type { NumAnswer, Table } from '../numerical/types'
import { type Limit, type Read, readLp, regionOf } from './limits'
import { another, conflict, dotQ, type Inner, interior, type Lp, type LpRun, sense, simplex, type Span } from './lp'

export type LpMethod = 'twophase' | 'dual' | 'interior'
export const LPS: { id: LpMethod; name: string; about: string }[] = [
  { id: 'twophase', name: 'Simplex, two phases', about: 'Walks from corner to corner with exact fractions. Phase 1 looks for a first corner, and phase 2 climbs to the best one.' },
  { id: 'dual', name: 'Dual simplex', about: 'Starts beyond the limits, where the value is already as good as can be, and comes back. It suits lowest costs with ≥ limits.' },
  { id: 'interior', name: 'Interior point', about: 'Goes through the inside of the region with decimals. Large problems in industry are solved this way.' },
]
export const TREES = [{ id: 'branch', name: 'Branch and bound', about: 'Solves the problem without whole numbers first, and then splits it at each fraction. A branch ends when it cannot beat the best result so far.' }]

/** A fraction for a table. Long ones are shown as decimals. */
export const cell = (q: Q): string => { const s = q.toString(); return s.length > 13 ? text(q.toNumber(), 8) : s }
const texQ = (q: Q) => { const s = q.abs().toString(), m = q.sign() < 0 ? '-' : ''; return s.length > 24 ? `${m}${tex(q.abs().toNumber())}` : q.isInt() ? `${m}${s}` : `${m}\\frac{${q.abs().n}}{${q.d}}` }
const calc = (q: Q) => (q.toString().length > 40 ? store(q.toNumber()) : q.toString())
const upTo = (s: Span) => (s.lo && s.hi ? (s.lo.eq(s.hi) ? `only ${cell(s.lo)}` : `${cell(s.lo)} to ${cell(s.hi)}`) : s.lo ? `${cell(s.lo)} or more` : s.hi ? `${cell(s.hi)} or less` : 'any number')
export const listed = (t: string[]) => (t.length < 2 ? t.join('') : `${t.slice(0, -1).join(', ')} and ${t[t.length - 1]}`)
const sumTex = (a: Q[], v: string[]) => a.flatMap((q, i) => (q.isZero() ? [] : [[q, v[i]] as const])).map(([q, n], i) => `${q.sign() < 0 ? '-' : i ? '+' : ''}${q.abs().isOne() ? '' : texQ(q.abs())}${n}`).join('') || '0'
const OP = { '<=': '\\le', '>=': '\\ge', '=': '=' }
export const askedOf = (max: boolean, goal: string, limits: Limit[], zero: string[], extra = '') => `\\begin{aligned}\\text{${max ? 'Highest' : 'Lowest'} value of}\\;\\;&${goal}${limits.length ? `\\\\\\text{with}\\;\\;&${limits.map(l => l.tex).join('\\\\&')}` : ''}${zero.length ? `${limits.length ? '\\\\&' : '\\\\\\text{with}\\;\\;&'}${zero.join(',')}\\ge 0` : ''}${extra ? `${limits.length || zero.length ? '\\\\&' : '\\\\\\text{with}\\;\\;&'}${extra}` : ''}\\end{aligned}`

const colNames = (p: Lp, r: LpRun, v: string[]) => r.cols.map(q => (q.kind === 'var' ? (p.free[q.j] ? `${v[q.j]}${q.sign > 0 ? '⁺' : '⁻'}` : v[q.j]) : `${q.kind === 'art' ? 'a' : 's'}${q.i + 1}`))
/** Every tableau of the simplex method, with the reason for each exchange. */
function tableaus(p: Lp, r: LpRun, v: string[], dual: boolean): Table[] {
  // Helpers are cut off after phase 1, so names are made for the longest table
  const cols = r.cols.length, base = colNames(p, r, v), arts = r.tableaus.some(t => t.z.length - 1 > cols) ? r.tableaus[0].basis.map((_, i) => i).filter(i => { const row = p.rows[i], flip = row.b.sign() < 0 || (row.b.isZero() && row.op === '>='); return row.op === '=' || (row.op === '<=') === flip }).map(i => `a${i + 1}`) : [], names = [...base.filter(n => !arts.includes(n)), ...arts]
  return r.tableaus.map((t, k): Table => {
    const n = t.z.length - 1, end = n, why = t.enter === undefined ? (t.leave !== undefined ? `Row ${names[t.basis[t.leave]]} needs a value below zero, and nothing can enter to repair it.` : t.phase === 1 ? 'Phase 1 ends here.' : dual ? 'No right side is negative any more, so this is the answer.' : 'No number in the z row is negative, so nothing can improve the value any more.')
      : t.leave === undefined ? `${names[t.enter]} can grow without end, because no row stops it.` : dual ? `${names[t.basis[t.leave]]} leaves, because its right side is the most negative one. ${names[t.enter]} enters with the smallest ratio.` : `${names[t.enter]} enters, because it has the ${t.z[t.enter].isZero() ? 'next' : 'most negative'} number in the z row. ${names[t.basis[t.leave]]} leaves, because ${cell(t.rows[t.leave][end])} ÷ ${cell(t.rows[t.leave][t.enter])} = ${cell(t.rows[t.leave][end].div(t.rows[t.leave][t.enter]))} is the smallest ratio.`
    return { title: `Tableau ${k + 1}${t.phase === 1 ? ', phase 1' : ''}`, head: ['Basis', ...names.slice(0, n), 'Right side'], digits: [], rows: [...t.rows.map((row, i) => [names[t.basis[i]], ...row.map(cell)]), ['z', ...t.z.map(cell)]], note: why, chosen: t.leave }
  })
}
/** The dual problem, whose best value is the same. */
function dualTex(p: Lp): string {
  const y = p.rows.map((_, i) => `y_{${i + 1}}`), sign = (op: string) => (op === '=' ? 'free' : (op === '<=') === p.max ? 'up' : 'down'), up = y.filter((_, i) => sign(p.rows[i].op) === 'up'), down = y.filter((_, i) => sign(p.rows[i].op) === 'down')
  return `\\begin{aligned}\\text{${p.max ? 'Lowest' : 'Highest'} value of}\\;\\;&${sumTex(p.rows.map(r => r.b), y)}\\\\\\text{with}\\;\\;&${p.c.map((c, j) => `${sumTex(p.rows.map(r => r.a[j]), y)}${p.free[j] ? '=' : p.max ? '\\ge' : '\\le'}${texQ(c)}`).join('\\\\&')}${up.length ? `\\\\&${up.join(',')}\\ge 0` : ''}${down.length ? `\\\\&${down.join(',')}\\le 0` : ''}\\end{aligned}`
}
const standardTex = (p: Lp, v: string[]) => `\\begin{aligned}${p.rows.map((r, i) => `&${sumTex(r.a, v)}${r.op === '=' ? '' : `${r.op === '<=' ? '+' : '-'}s_{${i + 1}}`}=${texQ(r.b)}`).join('\\\\')}\\end{aligned}`

const goalTex = (r: Read) => `${r.name ? `${symTex(r.name)}=` : ''}${toLatex(r.goal)}`
const pointTex = (v: string[], x: Q[]) => v.map((n, i) => `${symTex(n)}=${texQ(x[i])}`).join(',\\;')
const valueOf = (r: Read, x: Q[]) => dotQ(r.lp.c, x).add(r.k)
/** Fills in what is said when there is no best point. */
function without(out: NumAnswer, r: Read, status: 'infeasible' | 'unbounded', ray?: Q[], x?: Q[]) {
  out.ok = false
  if (status === 'unbounded') {
    out.answer = `\\text{No ${r.lp.max ? 'highest' : 'lowest'} value}`
    out.say = `The value can ${r.lp.max ? 'grow' : 'fall'} without end, so the limits leave out something.${r.lp.free.some(Boolean) ? ' If no letter can be below zero, choose "0 or more".' : ''}`
    if (ray && x) out.facts.push({ name: 'One way without end', value: '', tex: `(${r.v.map(symTex).join(',')})=(${x.map(texQ).join(',')})+t\\,(${ray.map(texQ).join(',')}),\\quad t\\ge 0` })
    out.proof = { level: 'proved', text: 'Every point on the way shown satisfies all limits, and the value keeps improving along it.' }
    return
  }
  const bad = conflict(r.lp), names = bad.map(i => r.rows[i].text), zero = r.v.filter((_, i) => !r.lp.free[i])
  out.answer = '\\text{No solution}'
  out.say = names.length > 1 ? `These limits cannot all hold: ${listed(names)}. Without any one of them, the others can.` : `${names[0]} cannot hold${zero.length ? ` while ${listed(zero)} ${zero.length > 1 ? 'are' : 'is'} at least 0` : ''}.`
  out.proof = { level: 'proved', text: 'Exact fractions show that no point satisfies every limit.' }
}
const LIMITS_HEAD = ['Limit', 'Reached', 'Left over', 'Shadow price', 'Price holds for a right side of']
export function solveLinear(r: Reader): NumAnswer {
  const id = r.q.method as LpMethod, max = r.q.goal !== 'min', p = readLp(r, max, r.q.zero !== 'any'), { lp, v } = p, word = max ? 'highest' : 'lowest', out = blank(askedOf(max, goalTex(p), p.limits, v.filter((_, i) => !lp.free[i]).map(symTex)))
  out.notes = r.notes
  const exact = simplex(lp), main = id === 'dual' ? simplex(lp, 'dual') : exact
  if (exact.status !== 'optimal') {
    without(out, p, exact.status, exact.ray, exact.x)
    if (id === 'interior') out.notes.push('The simplex method decided this, because the interior-point method can only show it by going wrong.')
    out.steps = tableaus(lp, main.status === exact.status ? main : exact, v, id === 'dual')
    if (v.length === 2) out.region = regionOf(lp, v, p.rows.map(l => l.text), p.k.toNumber(), null)
    return out
  }
  const inner: Inner | null = id === 'interior' ? interior(lp, r.tol(), 200) : null, x = main.x, value = valueOf(p, x), a = sense(lp, exact), other = another(lp, exact), z = value.toNumber()
  if (inner) {
    const last = inner.steps[inner.steps.length - 1], got = last.f + p.k.toNumber()
    out.answer = `(${v.map(symTex).join(',')})\\approx(${inner.x.map(q => tex(q, 9)).join(',\\;')}),\\quad ${p.name ? `${symTex(p.name)}` : `\\text{${word} value}`}\\approx ${tex(got, 10)}`
    out.store = `{${inner.x.map(store).join(', ')}}`; out.ok = inner.ok
    out.say = inner.ok ? `The path through the inside took ${inner.steps.length - 1} steps.` : 'The path stopped early. The limits may leave no inside, only a border.'
    out.error = { value: Math.abs(got - z), relative: relative(got - z, z), kind: 'known' }
    out.proof = { level: 'proved', text: `The simplex method gives exactly ${cell(value)}, and the error is measured against that.` }
    out.plots.push({ title: 'Convergence', xLabel: 'Step', yLabel: 'Gap', logY: true, whole: true, series: [{ name: 'Gap between the problem and its dual', look: 'main', line: true, dots: true, points: logPoints(inner.steps.map((s, i) => [i, s.gap])) }, { name: 'How far the limits are missed', look: 'other', line: true, dots: true, points: logPoints(inner.steps.map((s, i) => [i, s.miss])) }] })
  } else {
    out.answer = `${pointTex(v, x)},\\quad ${p.name ? symTex(p.name) : `\\text{${word} value}`}=${texQ(value)}`
    out.store = v.length > 1 ? `{${x.map(calc).join(', ')}}` : calc(x[0])
    out.say = `The simplex method reached the best corner after ${main.pivots} ${main.pivots === 1 ? 'exchange' : 'exchanges'}.`
    out.proof = { level: 'proved', text: 'Nothing in the last z row can improve the value, and every step used exact fractions.' }
    out.steps = tableaus(lp, main, v, id === 'dual')
    if (main.pivots >= main.tableaus.length && main.pivots > 40) out.notes.push('Only the first 40 tableaus are shown.')
  }
  const used = p.rows.filter((_, i) => { const d = dotQ(lp.rows[i].a, x).sub(lp.rows[i].b); return d.isZero() })
  out.facts.push({ name: 'Value', value: cell(value) }, { name: 'Limits that hold it back', value: used.map(l => l.text).join(', ') || 'none', tip: 'These limits are used up completely.' })
  if (other) out.facts.push({ name: 'Another best point', value: `(${other.map(cell).join(', ')})`, tip: 'It gives the same value.' }), out.warnings.push('There is more than one best point. Every point between the two shown is as good.')
  if (a.degenerate) out.notes.push('More limits meet at this corner than are needed, so the shadow prices may hold in one direction only.')
  const priced = p.rows.map((l, i) => ({ l, i, q: a.price[i] })).filter(t => !t.q.isZero()).sort((s, t) => t.q.abs().cmp(s.q.abs()))[0]
  if (priced) out.notes.unshift(`One more unit on the right side of ${priced.l.text} changes the ${word} value by ${cell(priced.q)}.`)
  out.tables.push({ title: 'All methods on this question', head: ['Method', 'Steps', 'Value', 'Outcome'], digits: [0, 0, 10, 0], chosen: LPS.findIndex(m => m.id === id), rows: LPS.map(m => {
    if (m.id === 'interior') { const s = inner ?? interior(lp, 1e-9, 200), l = s.steps[s.steps.length - 1]; return [m.name, s.steps.length - 1, l.f + p.k.toNumber(), s.ok ? 'Reached' : 'Stopped early'] }
    try { const s = m.id === 'dual' ? simplex(lp, 'dual', false) : exact; return [m.name, s.pivots, cell(valueOf(p, s.x)), 'Reached, exactly'] } catch (e) { if (e instanceof MathError) return [m.name, '–', '–', 'Does not suit this problem']; throw e }
  }) })
  out.tables.push({ title: 'How far the objective can change', head: ['Letter', 'Best value', 'Number in the objective', 'Same point for', 'Reduced cost'], digits: [], rows: v.map((n, j) => [n, cell(x[j]), cell(lp.c[j]), upTo(a.cost[j]), cell(a.reduced[j])]), note: 'The best point stays the same while one number of the objective moves inside its range. A reduced cost is what one unit of an unused letter would add.' })
  out.tables.push({ title: 'The limits', head: LIMITS_HEAD, digits: [], rows: p.rows.map((l, i) => { const s = dotQ(lp.rows[i].a, x); return [l.text, cell(s), cell(s.sub(lp.rows[i].b).abs()), cell(a.price[i]), upTo(a.right[i])] }), note: 'A shadow price is the change of the best value for one more unit on the right side of a limit.' })
  if (lp.rows.length <= 10 && v.length <= 8) out.facts.push({ name: 'Standard form, with a slack letter for each limit', value: '', tex: standardTex(lp, v.map(symTex)) }, { name: 'Dual problem, whose best value is the same', value: '', tex: dualTex(lp) })
  if (v.length === 2) out.region = regionOf(lp, v, p.rows.map(l => l.text), p.k.toNumber(), x.map(q => q.toNumber()), { path: inner ? inner.steps.map(s => s.x) : main.path.map(s => s.map(q => q.toNumber())) })
  return out
}

interface Node { id: number; from: number; cut: string; rows: Lp['rows']; bound: Q; x: Q[]; outcome: string }
export interface Tree { nodes: Node[]; best: { x: Q[]; value: Q } | null; done: boolean; bound: Q | null; first: LpRun }
/** Branch and bound. The most promising branch is always next, so the bound falls evenly. */
export function branch(p: Lp, whole: boolean[], names: string[], most = 3000, time = 6000): Tree {
  const first = simplex(p, 'twophase', false), nodes: Node[] = [], better = (a: Q, b: Q) => (p.max ? a.cmp(b) > 0 : a.cmp(b) < 0), until = Date.now() + time, open: Node[] = []
  if (first.status !== 'optimal') return { nodes, best: null, done: true, bound: null, first }
  let best: Tree['best'] = null
  const visit = (rows: Lp['rows'], from: number, cut: string) => {
    const s = rows.length === p.rows.length ? first : simplex({ ...p, rows }, 'twophase', false), node: Node = { id: nodes.length + 1, from, cut, rows, bound: s.value, x: s.x, outcome: '' }
    nodes.push(node)
    if (s.status !== 'optimal') { node.outcome = 'No solution'; node.x = []; return }
    if (best && !better(s.value, best.value)) { node.outcome = 'Cannot beat the best so far'; return }
    if (s.x.every((q, i) => !whole[i] || q.isInt())) { best = { x: s.x, value: s.value }; node.outcome = 'Whole numbers: the best so far'; return }
    open.push(node)
  }
  visit(p.rows, 0, '–')
  while (open.length && nodes.length < most && Date.now() < until) {
    let at = 0
    open.forEach((n, i) => { if (better(n.bound, open[at].bound) || (n.bound.eq(open[at].bound) && n.id > open[at].id)) at = i })
    const n = open.splice(at, 1)[0], b = best as Tree['best']
    if (b && !better(n.bound, b.value)) { n.outcome = 'Cannot beat the best so far'; continue }
    // The letter whose fraction is nearest to one half is split
    let j = -1, far = Q0
    n.x.forEach((q, i) => { if (!whole[i] || q.isInt()) return; const f = q.sub(new Q(q.floor())), d = f.cmp(Q.of(1, 2)) > 0 ? Q1.sub(f) : f; if (j < 0 || d.cmp(far) > 0) { j = i; far = d } })
    const low = new Q(n.x[j].floor()), a = p.c.map((_, i) => (i === j ? Q1 : Q0))
    n.outcome = `Split at ${names[j]} = ${cell(n.x[j])}`
    visit([...n.rows, { a, op: '<=', b: low }], n.id, `${names[j]} ≤ ${low}`); visit([...n.rows, { a, op: '>=', b: low.add(Q1) }], n.id, `${names[j]} ≥ ${low.add(Q1)}`)
  }
  const b = best as Tree['best'], left = open.filter(n => !b || better(n.bound, b.value)), bound = left.length ? left.reduce((m, n) => (better(n.bound, m) ? n.bound : m), left[0].bound) : b?.value ?? null
  open.forEach(n => { n.outcome ||= left.includes(n) ? 'Not looked at yet' : 'Cannot beat the best so far' })
  return { nodes, best: b, done: !left.length, bound, first }
}
export function solveInteger(r: Reader): NumAnswer {
  const max = r.q.goal !== 'min', word = max ? 'highest' : 'lowest', p = readLp(r, max, r.q.zero !== 'any'), { lp, v } = p, pick = (k: string) => { const t = split(r.text(k).replace(/_\{?(\w+)\}?/g, '_$1')); for (const n of t) if (!v.includes(n)) throw new MathError(`The problem has no letter ${n}. It has ${listed(v)}.`); return v.map(n => t.includes(n)) }
  const every = /^all$/i.test(r.text('yesno')), yes = every ? v.map(() => true) : pick('yesno'), chosen = pick('whole'), whole = v.map((_, i) => yes[i] || (r.text('whole') ? chosen[i] : !yes.some(Boolean) || !r.text('yesno')))
  yes.forEach((y, i) => { if (y) { lp.rows.push({ a: v.map((_, j) => (i === j ? Q1 : Q0)), op: '<=', b: Q1 }); lp.free[i] = false; p.rows.push({ ...p.rows[0], text: `${v[i]} ≤ 1` }) } })
  const names = v.filter((_, i) => whole[i] && !yes[i]), bits = v.filter((_, i) => yes[i]), out = blank(askedOf(max, goalTex(p), p.limits, v.filter((_, i) => !lp.free[i] && !yes[i]).map(symTex), [names.length ? `${names.map(symTex).join(',')}\\;\\text{whole}` : '', bits.length ? `${bits.map(symTex).join(',')}\\in\\{0,1\\}` : ''].filter(Boolean).join(',\\;'))), t = branch(lp, whole, v)
  out.notes = r.notes
  if (t.first.status !== 'optimal') { without(out, p, t.first.status, t.first.ray, t.first.x); if (t.first.status === 'unbounded') out.say += ' This is so even before whole numbers are asked for.'; if (v.length === 2) out.region = regionOf(lp, v, p.rows.map(l => l.text), p.k.toNumber(), null, { whole }); return out }
  const free = valueOf(p, t.first.x), rows = t.nodes.slice(0, 200).map(n => [n.id, n.from || '–', n.cut, n.x.length ? cell(n.bound.add(p.k)) : '–', n.x.length ? `(${n.x.map(cell).join(', ')})` : '–', n.outcome])
  out.facts.push({ name: 'Without whole numbers', value: `${cell(free)} at (${t.first.x.map(cell).join(', ')})`, tip: 'The best value cannot be better than this.' }, { name: 'Branches looked at', value: t.nodes.length })
  if (!t.best) {
    out.ok = false; out.answer = t.done ? '\\text{No solution in whole numbers}' : '\\text{No result yet}'
    out.say = t.done ? 'The limits leave room, but no point with whole numbers lies in it.' : `No point with whole numbers was found in ${t.nodes.length} branches. Add an upper limit for each letter, which makes the search shorter.`
    if (t.done) out.proof = { level: 'proved', text: 'Every branch was followed to its end.' }
  } else {
    const x = t.best.x, value = valueOf(p, x), near = t.first.x.map((q, i) => (whole[i] ? new Q(q.add(Q.of(1, 2)).floor()) : q)), fits = lp.rows.every(w => { const d = dotQ(w.a, near).cmp(w.b); return w.op === '=' ? !d : w.op === '<=' ? d <= 0 : d >= 0 })
    out.answer = `${pointTex(v, x)},\\quad ${p.name ? symTex(p.name) : `\\text{${word} value}`}=${texQ(value)}`; out.store = v.length > 1 ? `{${x.map(calc).join(', ')}}` : calc(x[0])
    out.say = t.nodes.length === 1 ? 'The best corner already has whole numbers, so no split was needed.' : `Branch and bound looked at ${t.nodes.length} branches.`
    if (t.done) out.proof = { level: 'proved', text: 'Every branch was followed to its end, or cannot reach a better value.' }
    else { const b = t.bound!.add(p.k), gap = b.sub(value).abs().toNumber(); out.proof = { level: 'found', text: `This is the best one so far, and not proved. The true ${word} value lies between ${cell(value)} and ${cell(b)}.` }; out.error = { value: gap, relative: relative(gap, value.toNumber()), kind: 'estimated' } }
    if (!near.every((q, i) => q.eq(x[i]))) out.notes.unshift(`Rounding the answer without whole numbers would give (${near.map(cell).join(', ')}), which ${fits ? `reaches only ${cell(valueOf(p, near))}` : 'breaks a limit'}.`)
    out.tables.push({ title: 'The limits', head: ['Limit', 'Reached', 'Left over'], digits: [], rows: p.rows.map((l, i) => { const s = dotQ(lp.rows[i].a, x); return [l.text, cell(s), cell(s.sub(lp.rows[i].b).abs())] }) })
    if (v.length === 2) out.region = regionOf(lp, v, p.rows.map(l => l.text), p.k.toNumber(), x.map(q => q.toNumber()), { whole })
  }
  if (!out.region && v.length === 2) out.region = regionOf(lp, v, p.rows.map(l => l.text), p.k.toNumber(), null, { whole })
  out.tables.push({ title: 'Branches', head: ['Branch', 'Comes from', 'Added limit', 'Best without whole numbers', 'At', 'Outcome'], digits: [], rows, note: t.nodes.length > 200 ? 'Only the first 200 branches are shown.' : undefined })
  return out
}
