import { MathError } from '../errors'
import { readInput, resolve } from '../evaluate'
import { Q, Q0 } from '../rational'
import { simplify } from '../simplify'
import { blank, type Reader, split } from '../numerical/read'
import type { NumAnswer, Table } from '../numerical/types'
import { exactly } from './limits'
import { cell, listed } from './linear'

export type StartMethod = 'vogel' | 'least' | 'northwest'
export const STARTS: { id: StartMethod; name: string; about: string }[] = [
  { id: 'vogel', name: "Vogel's method, then improved", about: 'Fills first where a second choice would cost much more. It often starts at or near the best plan.' },
  { id: 'least', name: 'Least cost, then improved', about: 'Fills the cheapest routes first, and then improves the plan.' },
  { id: 'northwest', name: 'North-west corner, then improved', about: 'Fills from the top left corner without looking at the costs. Easy by hand, but it starts far from the best plan.' },
]
export const ASSIGNS = [{ id: 'hungarian', name: 'Hungarian method', about: 'Finds a price for each row and column. Where the prices add up to the cost, a pair is a candidate.' }]
/** Rows of numbers, or the name of a stored matrix. */
export function readGrid(r: Reader, k: string, what: string): Q[][] {
  const t = r.text(k), number = (s: string) => exactly(simplify(resolve(readInput(s, r.scope), r.scope)), r)
  if (!t) throw new MathError(`Enter ${what}`, 'syntax')
  let rows: Q[][]
  if (/^[a-zA-Z]\w*$|^\[/.test(t)) { const e = simplify(resolve(readInput(t, r.scope), r.scope)); if (e.k !== 'mat') throw new MathError(`${t} is not a stored matrix. Enter ${what} as rows of numbers.`, 'type'); rows = e.rows.map(q => q.map(c => exactly(c, r))) }
  else rows = t.split(/[\n;]/).filter(l => l.trim()).map(l => split(l.replace(/\t/g, ',')).map(number))
  if (rows.some(q => q.length !== rows[0].length)) throw new MathError(`Every row needs the same number of entries. The first one has ${rows[0].length}.`, 'dimension')
  if (rows.length > 20 || rows[0].length > 20) throw new MathError('Use at most 20 rows and 20 columns', 'limit')
  return rows
}
const total = (v: Q[]) => v.reduce((a, b) => a.add(b), Q0)
interface Cell { i: number; j: number; q: Q }
/** A first plan with one entry fewer than rows and columns together. Some of its entries can be zero. */
export function firstPlan(id: StartMethod, cost: Q[][], supply: Q[], demand: Q[]): Cell[] {
  const s = [...supply], d = [...demand], R = new Set(s.keys()), C = new Set(d.keys()), plan: Cell[] = []
  while (R.size && C.size) {
    let at: [number, number] = [[...R][0], [...C][0]]
    const cheapest = (cells: [number, number][]) => cells.reduce((a, b) => (cost[b[0]][b[1]].cmp(cost[a[0]][a[1]]) < 0 ? b : a)), row = (i: number) => [...C].map(j => [i, j] as [number, number]), col = (j: number) => [...R].map(i => [i, j] as [number, number])
    if (id === 'least') at = cheapest([...R].flatMap(row))
    if (id === 'vogel') { let most: Q | null = null; for (const line of [...[...R].map(row), ...[...C].map(col)]) { const v = line.map(([i, j]) => cost[i][j]).sort((a, b) => a.cmp(b)), gap = v.length > 1 ? v[1].sub(v[0]) : v[0], c = cheapest(line); if (!most || gap.cmp(most) > 0 || (gap.eq(most) && cost[c[0]][c[1]].cmp(cost[at[0]][at[1]]) < 0)) { most = gap; at = c } } }
    const [i, j] = at, q = s[i].cmp(d[j]) < 0 ? s[i] : d[j]
    plan.push({ i, j, q }); s[i] = s[i].sub(q); d[j] = d[j].sub(q)
    // Only one line closes at a time, so that the plan keeps the right number of entries
    if (s[i].isZero() && (R.size > 1 || C.size === 1)) R.delete(i); else C.delete(j)
  }
  return plan
}
export interface Round { plan: Cell[]; u: Q[]; v: Q[]; cost: Q; enter?: [number, number]; gain?: Q; move?: Q }
/** The MODI method: prices for rows and columns show which unused route would save most. */
export function improvePlan(cost: Q[][], first: Cell[]): Round[] {
  const m = cost.length, n = cost[0].length, rounds: Round[] = []
  let plan = first.map(c => ({ ...c }))
  for (let turn = 0; turn < 1000; turn++) {
    const u: (Q | null)[] = Array(m).fill(null), v: (Q | null)[] = Array(n).fill(null)
    u[0] = Q0
    for (let k = 0; k < m + n; k++) for (const c of plan) { if (u[c.i] && !v[c.j]) v[c.j] = cost[c.i][c.j].sub(u[c.i]!); else if (!u[c.i] && v[c.j]) u[c.i] = cost[c.i][c.j].sub(v[c.j]!) }
    const round: Round = { plan: plan.map(c => ({ ...c })), u: u as Q[], v: v as Q[], cost: total(plan.map(c => c.q.mul(cost[c.i][c.j]))) }
    rounds.push(round)
    let best: Q = Q0, at: [number, number] | null = null
    cost.forEach((r, i) => r.forEach((c, j) => { const g = c.sub(u[i]!).sub(v[j]!); if (g.sign() < 0 && (turn > 200 ? !at : g.cmp(best) < 0)) { best = g; at = [i, j] } }))
    if (!at) break
    const [i0, j0] = at as [number, number]
    // The loop goes from the row of the new route back to its column, along used routes
    const way = (i: number, j: number): Cell[] => { const from = new Map<string, Cell | null>([[`r${i}`, null]]), list = [`r${i}`]; for (const at of list) for (const c of plan) { const a = `r${c.i}`, b = `c${c.j}`, to = at === a ? b : at === b ? a : ''; if (to && !from.has(to)) { from.set(to, c); list.push(to) } } const out: Cell[] = []; let k = `c${j}`; for (;;) { const c = from.get(k); if (!c) break; out.push(c); k = k === `c${c.j}` ? `r${c.i}` : `c${c.j}` } return out }
    const loop = way(i0, j0), less = loop.filter((_, k) => k % 2 === 0), out = less.reduce((a, b) => (b.q.cmp(a.q) < 0 ? b : a)), t = out.q
    round.enter = [i0, j0]; round.gain = best; round.move = t
    loop.forEach((c, k) => { c.q = k % 2 ? c.q.add(t) : c.q.sub(t) })
    plan = [...plan.filter(c => c !== out), { i: i0, j: j0, q: t }]
  }
  return rounds
}
export function solveTransport(r: Reader): NumAnswer {
  const id = r.q.method as StartMethod, M = STARTS.find(m => m.id === id)!, max = r.q.goal === 'max', given = readGrid(r, 'cost', 'the costs'), read = (k: string, what: string) => { const v = split(r.text(k)).map(t => exactly(simplify(resolve(readInput(t, r.scope), r.scope)), r)); if (v.some(q => q.sign() < 0)) throw new MathError(`The ${what} cannot be below 0`); return v }, supply = read('supply', 'supply'), demand = read('demand', 'demand')
  if (supply.length !== given.length) throw new MathError(`There are ${given.length} rows of costs, so give ${given.length} supplies. There ${supply.length === 1 ? 'is' : 'are'} ${supply.length}.`, 'dimension')
  if (demand.length !== given[0].length) throw new MathError(`There are ${given[0].length} columns of costs, so give ${given[0].length} demands. There ${demand.length === 1 ? 'is' : 'are'} ${demand.length}.`, 'dimension')
  const m = supply.length, n = demand.length, S = total(supply), D = total(demand), from = supply.map((_, i) => `Source ${i + 1}`), to = demand.map((_, j) => `Place ${j + 1}`), cost = given.map(q => q.map(c => (max ? c.neg() : c))), out = blank(`\\text{${max ? 'Highest' : 'Lowest'} total for sending goods from ${m} sources to ${n} places}`)
  if (!S.sign() || !D.sign()) throw new MathError('Supply and demand must be above 0')
  out.notes = r.notes
  if (S.cmp(D) > 0) { cost.forEach(q => q.push(Q0)); demand.push(S.sub(D)); to.push('Not sent'); out.notes.push(`Supply is larger than demand, so ${cell(S.sub(D))} units stay where they are.`) }
  if (D.cmp(S) > 0) { cost.push(demand.map(() => Q0)); supply.push(D.sub(S)); from.push('Missing'); out.warnings.push(`Demand is larger than supply, so ${cell(D.sub(S))} units are missing. The plan shows where.`) }
  const rounds = improvePlan(cost, firstPlan(id, cost, supply, demand)), end = rounds[rounds.length - 1], turn = (q: Q) => (max ? q.neg() : q), sheet = (t: Round): (string | number)[][] => [...supply.map((q, i) => [from[i], ...demand.map((_, j) => { const c = t.plan.find(p => p.i === i && p.j === j); return c ? cell(c.q) : '·' }), cell(q)]), ['Demand', ...demand.map(cell), cell(total(demand))]]
  const value = turn(end.cost), routes = end.plan.filter(c => c.q.sign() > 0 && c.i < m && c.j < n), other = cost.flatMap((q, i) => q.map((c, j) => ({ i, j, g: c.sub(end.u[i]).sub(end.v[j]) }))).filter(t => t.g.isZero() && !end.plan.some(c => c.i === t.i && c.j === t.j))
  out.answer = `\\text{Total }${max ? '' : '\\text{cost }'}=${value.isInt() ? value.toString() : `${cell(value)}`}`; out.store = value.toString()
  out.say = rounds.length === 1 ? `The first plan by ${M.name.replace(/, then improved/, '').replace(/^L/, 'l')} is already the best one.` : `The first plan had the total ${cell(turn(rounds[0].cost))}. It became the best one after ${rounds.length - 1} ${rounds.length === 2 ? 'change' : 'changes'}.`
  out.proof = { level: 'proved', text: 'No unused route could improve the total, by the prices of rows and columns. All numbers are exact.' }
  if (other.length) out.notes.push('Another plan may have the same total, because an unused route would change nothing.')
  out.facts.push({ name: 'Routes in use', value: routes.length })
  const steps: Table[] = rounds.map((t, k) => ({ title: k ? `Plan ${k + 1}` : 'First plan', head: ['', ...to, 'Supply'], digits: [], rows: sheet(t), note: `Total ${cell(turn(t.cost))}. ${t.enter ? `The route from ${from[t.enter[0]].toLowerCase()} to ${to[t.enter[1]].toLowerCase()} would ${max ? 'add' : 'save'} ${cell(t.gain!.abs())} for each unit, so ${cell(t.move!)} ${t.move!.isOne() ? 'unit moves' : 'units move'} there.` : 'No unused route would improve it.'}` }))
  if (rounds.length > 1) out.steps = steps
  out.tables.push({ title: 'All starts on this question', head: ['Start', 'First total', 'Changes', 'Best total'], digits: [], chosen: STARTS.findIndex(q => q.id === id), rows: STARTS.map(q => { const t = q.id === id ? rounds : improvePlan(cost, firstPlan(q.id, cost, supply, demand)); return [q.name.replace(/, then improved/, ''), cell(turn(t[0].cost)), t.length - 1, cell(turn(t[t.length - 1].cost))] }) })
  out.tables.push({ title: 'Routes', head: ['From', 'To', 'Units', 'Cost of one', 'Together'], digits: [], rows: routes.sort((a, b) => a.i - b.i || a.j - b.j).map(c => [from[c.i], to[c.j], cell(c.q), cell(given[c.i][c.j]), cell(c.q.mul(given[c.i][c.j]))]) })
  out.tables.push({ title: 'The best plan', head: ['', ...to, 'Supply'], digits: [], rows: sheet(end), note: 'A dot is a route that is not used.' })
  return out
}
/** The lowest total with one column for each row, and prices that prove it. Needs at least as many columns as rows. */
export function hungarian(a: Q[][]): { pick: number[]; u: Q[]; v: Q[] } {
  const n = a.length, m = a[0].length, u: Q[] = Array(n + 1).fill(Q0), v: Q[] = Array(m + 1).fill(Q0), p: number[] = Array(m + 1).fill(0), way: number[] = Array(m + 1).fill(0)
  for (let i = 1; i <= n; i++) {
    p[0] = i
    let j0 = 0
    const least: (Q | null)[] = Array(m + 1).fill(null), used: boolean[] = Array(m + 1).fill(false)
    do {
      used[j0] = true
      const i0 = p[j0]; let d: Q | null = null, j1 = 0
      for (let j = 1; j <= m; j++) if (!used[j]) { const c = a[i0 - 1][j - 1].sub(u[i0]).sub(v[j]); if (!least[j] || c.cmp(least[j]!) < 0) { least[j] = c; way[j] = j0 } if (!d || least[j]!.cmp(d) < 0) { d = least[j]; j1 = j } }
      for (let j = 0; j <= m; j++) if (used[j]) { u[p[j]] = u[p[j]].add(d!); v[j] = v[j].sub(d!) } else if (least[j]) least[j] = least[j]!.sub(d!)
      j0 = j1
    } while (p[j0])
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1 } while (j0)
  }
  const pick: number[] = Array(n).fill(-1)
  for (let j = 1; j <= m; j++) if (p[j]) pick[p[j] - 1] = j - 1
  return { pick, u: u.slice(1), v: v.slice(1) }
}
export function solveAssign(r: Reader): NumAnswer {
  const max = r.q.goal === 'max', a = readGrid(r, 'cost', 'the costs'), m = a.length, n = a[0].length, turned = m > n, base = turned ? a[0].map((_, j) => a.map(q => q[j])) : a, { pick, u, v } = hungarian(base.map(q => q.map(c => (max ? c.neg() : c)))), pairs = pick.map((j, i) => (turned ? [j, i] : [i, j])).sort((x, y) => x[0] - y[0]), value = total(pairs.map(([i, j]) => a[i][j])), out = blank(`\\text{${max ? 'Highest' : 'Lowest'} total when ${m} ${m === 1 ? 'person takes' : 'people take'} ${n} ${n === 1 ? 'job' : 'jobs'}}`)
  out.notes = r.notes
  out.answer = `\\text{Total }=${cell(value)}`; out.store = value.toString()
  out.say = `${listed(pairs.map(([i, j]) => `Person ${i + 1} takes job ${j + 1}`)).replace(/, Person/g, ', person').replace(/ and Person/, ' and person')}.`
  if (m !== n) out.notes.push(m > n ? `${m - n} ${m - n === 1 ? 'person gets' : 'people get'} no job.` : `${n - m} ${n - m === 1 ? 'job stays' : 'jobs stay'} open.`)
  const by = (max ? total([...u, ...v]).neg() : total([...u, ...v]))
  out.proof = { level: 'proved', text: `The prices of the rows and columns add up to ${cell(by)}, and no assignment can ${max ? 'be above' : 'be below'} that sum.` }
  const byRow = turned ? v : u, byCol = turned ? u : v, sign = (q: Q) => (max ? q.neg() : q)
  out.tables.push({ title: 'Prices that prove it', head: ['', ...a[0].map((_, j) => `Job ${j + 1}`), 'Price of the row'], digits: [], rows: [...a.map((q, i) => [`Person ${i + 1}`, ...q.map((c, j) => cell(c.sub(sign(byRow[i])).sub(sign(byCol[j])))), cell(sign(byRow[i]))]), ['Price of the column', ...byCol.map(q => cell(sign(q))), cell(by)]], note: `Each entry is the ${max ? 'value' : 'cost'} minus both prices. The chosen pairs have 0, and ${max ? 'no entry is above' : 'no entry is below'} 0.` })
  out.tables.push({ title: 'The assignment', head: ['', ...a[0].map((_, j) => `Job ${j + 1}`)], digits: [], rows: a.map((q, i) => [`Person ${i + 1}`, ...q.map((c, j) => (pairs.some(p => p[0] === i && p[1] === j) ? `✓ ${cell(c)}` : cell(c)))]) })
  return out
}
