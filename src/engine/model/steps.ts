import { MathError } from '../errors'
import { readInput } from '../evaluate'
import { eig, Z } from '../linalg/numeric'
import { blank, type Reader, split, tex, text } from '../numerical/read'
import { linear, type NumAnswer, type Plot, type Series } from '../numerical/types'
import { table } from '../integers/read'
import { above, fact, from0, level, line, pick, say } from './change'

/** Models that move in steps, waiting lines and stock. */
export const STAGES = [
  pick('markov', 'Chances to change state (Markov chain)', 'Each row of the table has the chances to go from one state to every other in one step.'),
  pick('leslie', 'Age groups (Leslie matrix)', 'How many young each age group has, and what share lives on to the next group.'),
]
const labels = (r: Reader, n: number, word: string) => { const t = r.text('names'), l = t ? t.split(/[,;\n]/).map(s => s.trim()).filter(Boolean) : []; if (l.length && l.length !== n) throw new MathError(`There are ${l.length} names for ${n} ${word}`); return l.length ? l : Array.from({ length: n }, (_, i) => `${word === 'states' ? 'State' : 'Age group'} ${i + 1}`) }
const grid = (r: Reader, k: string, what: string) => { const t = r.text(k); if (!t) throw new MathError(`Enter ${what}`, 'syntax'); const m = t.split('\n').filter(l => l.trim()).map(l => split(l).map(t => r.constant(readInput(t, r.scope), what))); if (m.some(q => q.length !== m.length)) throw new MathError(`${what[0].toUpperCase()}${what.slice(1)} needs as many rows as columns`, 'dimension'); if (m.length > 12) throw new MathError('Use at most 12 rows', 'limit'); return m }
const matTex = (m: number[][]) => `\\begin{pmatrix}${m.map(q => q.map(v => tex(v, 4)).join('&')).join('\\\\')}\\end{pmatrix}`
const step = (u: number[], P: number[][]) => P[0].map((_, j) => u.reduce((s, v, i) => s + v * P[i][j], 0))
/** Which states can be reached from each state. */
function reach(P: number[][]): boolean[][] { const n = P.length, R = P.map((q, i) => q.map((v, j) => v > 0 || i === j)); for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (R[i][k] && R[k][j]) R[i][j] = true; return R }
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
export function chain(P: number[][]): { classes: { at: number[]; closed: boolean; period: number; stay: number[] | null }[]; toClass: number[][] | null; steps: number[] | null; loose: number[] } {
  const n = P.length, R = reach(P), seen = new Set<number>(), classes: ReturnType<typeof chain>['classes'] = []
  for (let i = 0; i < n; i++) {
    if (seen.has(i)) continue
    const at = P.map((_, j) => j).filter(j => R[i][j] && R[j][i]); at.forEach(j => seen.add(j))
    const closed = at.every(a => P[a].every((v, j) => !v || at.includes(j)))
    // The period is the greatest common divisor of the differences between distances around the class
    const d = new Map([[at[0], 0]]), line = [at[0]]; let period = 0
    for (const a of line) for (const b of at) if (P[a][b] > 0) { if (!d.has(b)) { d.set(b, d.get(a)! + 1); line.push(b) } else period = gcd(period, Math.abs(d.get(a)! + 1 - d.get(b)!)) }
    const m = at.length, A = at.map((b, r) => at.map(a => (r === m - 1 ? 1 : P[a][b] - +(a === b))))
    classes.push({ at, closed, period: period || 1, stay: closed ? linear(A, at.map((_, r) => +(r === m - 1))) : null })
  }
  const loose = classes.filter(c => !c.closed).flatMap(c => c.at).sort((a, b) => a - b), ends = classes.filter(c => c.closed), I = loose.map(i => loose.map(j => +(i === j) - P[i][j]))
  return { classes, loose, steps: loose.length ? linear(I, loose.map(() => 1)) : null, toClass: loose.length && ends.length > 1 ? ends.map(c => linear(I, loose.map(i => c.at.reduce((s, j) => s + P[i][j], 0))) ?? []) : null }
}
export function solveStages(r: Reader): NumAnswer {
  const n = r.whole('n', 'the number of steps', 1, 1000), markov = r.q.method === 'markov', P = grid(r, 'P', markov ? 'the table of chances' : 'the matrix'), k = P.length, names = labels(r, k, markov ? 'states' : 'age groups'), u0 = r.numbers('u0', 'the start')
  if (u0.length !== k) throw new MathError(`The start needs ${k} numbers, one for each ${markov ? 'state' : 'age group'}`, 'dimension')
  if ([...u0, ...P.flat()].some(v => v < 0)) throw new MathError('The numbers cannot be negative')
  if (k > 8) r.notes.push('The chart shows the first 8 groups, and the table has all of them.')
  const hist = [u0]
  if (markov) {
    P.forEach((q, i) => { const s = q.reduce((a, b) => a + b, 0); if (Math.abs(s - 1) > 1e-6) throw new MathError(`Row ${i + 1} adds up to ${say(s, 6)}. The chances of each row must add up to 1.`) })
    for (let i = 0; i < n; i++) hist.push(step(hist[i], P))
    const c = chain(P), total = u0.reduce((a, b) => a + b, 0), one = Math.abs(total - 1) < 1e-9, ends = c.classes.filter(q => q.closed), out = blank(`P=${matTex(P)},\\quad p_0=(${u0.map(v => tex(v, 5)).join(',\\,')})`), last = hist[n]
    if (!total) throw new MathError('The start must have a number above 0')
    const unit = (v: number) => (one ? `${say(100 * v, 4)}%` : say(v, 5))
    out.answer = `p_{${n}}\\approx(${last.map(v => tex(v, 5)).join(',\\,')})`; out.store = `[${last.map(v => text(v, 12).replace(/e(.*)/, '*10^($1)')).join('; ')}]`
    const same = ends.length === 1 && ends[0].stay
    if (same) {
      const w = names.map((_, i) => { const j = ends[0].at.indexOf(i); return j < 0 ? 0 : same[j] }), top = w.indexOf(Math.max(...w))
      out.say = ends[0].period > 1 ? `The chain jumps around in turns of ${ends[0].period} steps. Over a long time it spends ${say(100 * w[top], 3)}% of the steps in ${names[top]}.` : k > ends[0].at.length && ends[0].at.length === 1 ? `Sooner or later everything ends in ${names[top]}.` : `In the long run the start does not matter: ${say(100 * w[top], 4)}% are in ${names[top]}.`
      out.facts.push({ name: 'Long run', value: '', tex: `\\pi\\approx(${w.map(v => tex(v, 6)).join(',\\,')})` })
      if (!c.loose.length) out.tables.push(table('Long run', ['State', 'Share', 'Steps until it comes back'], names.map((q, i) => [q, w[i], w[i] ? 1 / w[i] : '–'])))
    } else out.say = `There are ${ends.length} groups of states that cannot be left, so the start decides where it ends.`
    if (c.steps) {
      const closed = ends.map(e => e.at.map(i => names[i]).join(', '))
      out.tables.push({ ...table('From the states that are left for good', ['Start in', 'Steps until then', ...(c.toClass ? closed.map(q => `Ends in ${q}`) : [])], c.loose.map((i, a) => [names[i], c.steps![a], ...(c.toClass ? c.toClass.map(q => q[a]) : [])])), note: 'The steps are the average number of steps before it reaches a state or group that it never leaves.' })
    }
    out.facts.push(fact('States', k), fact('Groups that cannot be left', ends.map(e => `{${e.at.map(i => names[i]).join(', ')}}`).join(', ')))
    out.plots.push(chart(one ? 'Chance of each state' : 'Number in each state', one ? 'Chance' : 'Number', hist, names))
    out.tables.push(table('Step by step', ['Step', ...names], hist.slice(0, 61).map((q, i) => [i, ...q.map(unit)])))
    out.notes.push(...r.notes.filter(q => q.startsWith('The chart')))
    if (n > 60) out.notes.push('The table shows the first 60 steps.')
    if (k <= 9) out.diagram = { title: 'States', directed: true, nodes: names.map((q, i) => ({ name: q, x: 2.2 * Math.cos((2 * Math.PI * i) / k - Math.PI / 2) * (k > 5 ? 1.5 : 1), y: 2.2 * Math.sin((2 * Math.PI * i) / k - Math.PI / 2) * (k > 5 ? 1.5 : 1), look: c.loose.includes(i) ? 'dim' as const : 'main' as const })), edges: P.flatMap((q, i) => q.flatMap((v, j) => (v > 0 && i !== j ? [{ from: i, to: j, label: say(v, 3) }] : []))), note: `${P.some((q, i) => q[i] > 0) ? `Chance to stay: ${names.map((q, i) => (P[i][i] ? `${q} ${say(P[i][i], 3)}` : '')).filter(Boolean).join(', ')}.` : ''}${c.loose.length ? ' Pale states are left for good at some time.' : ''}`.trim() }
    return out
  }
  P.forEach((q, i) => q.forEach((v, j) => { if (i && v && j !== i - 1 && !(i === j && i === k - 1)) throw new MathError(`Row ${i + 1} can only have the share that lives on from group ${i}${i === k - 1 ? ', and the share that stays in the last group' : ''}. The young ones go in the first row.`) ; if (i && v > 1) throw new MathError(`The share in row ${i + 1} is above 1, but not more than all can live on`) }))
  for (let i = 0; i < n; i++) hist.push(P.map(q => q.reduce((s, v, j) => s + v * hist[i][j], 0)))
  const { values, V } = eig(Z.from(P)), top = values.reduce((b, v, i) => (v[0] > values[b][0] + 1e-12 && Math.abs(v[1]) < 1e-9 ? i : Math.abs(values[b][1]) > 1e-9 ? i : b), 0), l = values[top][0], w = P.map((_, i) => V.R(i, top)), sw = w.reduce((a, b) => a + b, 0), shares = w.map(v => v / sw), sums = hist.map(q => q.reduce((a, b) => a + b, 0)), out = blank(`L=${matTex(P)},\\quad u_0=(${u0.map(v => tex(v, 6)).join(',\\,')})`), last = hist[n]
  const tE = eig(Z.from(P[0].map((_, j) => P.map(q => q[j])))), ti = tE.values.reduce((b, v, i) => (Math.hypot(v[0] - l, v[1]) < Math.hypot(tE.values[b][0] - l, tE.values[b][1]) ? i : b), 0), lv = P.map((_, i) => tE.V.R(i, ti)), dot = lv.reduce((s, v, i) => s + v * shares[i], 0)
  out.answer = `\\lambda\\approx ${tex(l, 6)}`; out.store = `approx(${text(l, 15)})`
  out.say = l > 1 + 1e-9 ? `In the long run the total grows by ${say(100 * (l - 1), 3)}% in each step.` : l < 1 - 1e-9 ? `In the long run the total falls by ${say(100 * (1 - l), 3)}% in each step, so the population dies out.` : 'In the long run the total stays the same.'
  const rivals = values.filter((v, i) => i !== top && Math.abs(Math.hypot(...v) - l) < 1e-9 * Math.max(1, l)).length
  if (rivals) out.notes.push('The shares of the age groups go on changing in turns, because another eigenvalue is just as large.')
  let net = 0, alive = 1
  P[0].forEach((v, j) => { net += alive * v; if (j < k - 1) alive *= P[j + 1][j]; if (j === k - 2 && P[k - 1][k - 1] < 1) alive /= 1 - P[k - 1][k - 1] })
  out.facts.push(fact(`Total after ${n} steps`, sums[n]), fact('Young ones for each newborn', net, 'Over its whole life. Above 1 the population grows.'), ...(l > 0 && l !== 1 ? [fact(l > 1 ? 'Doubles in' : 'Halves in', `${say(Math.abs(Math.LN2 / Math.log(l)))} steps`)] : []))
  out.plots.push(chart('Number in each age group', 'Number', hist, names, Math.max(...sums) / Math.max(1e-300, Math.min(...sums.filter(v => v > 0))) > 200), { title: 'Total number', xLabel: 'Step', yLabel: 'Number', series: [{ ...line('Total', sums.map((v, i) => [i, v]), 0), dots: n <= 60 }] })
  out.tables.push(table('Long run', ['Age group', 'Share of all', 'Effect of one more', ...(l > 0 && Math.abs(dot) > 1e-12 ? ['λ changes by, with 1% more young and survival of this group'] : [])], names.map((q, i) => [q, shares[i], lv[0] ? lv[i] / lv[0] : '–', ...(l > 0 && Math.abs(dot) > 1e-12 ? [`${say(P.reduce((s, row, j) => s + (row[i] * lv[j] * shares[i]) / dot, 0) / l, 3)}%`] : [])])))
  out.tables.push(table('Step by step', ['Step', ...names, 'Total'], hist.slice(0, 61).map((q, i) => [i, ...q, sums[i]])))
  out.notes.push(...r.notes.filter(q => q.startsWith('The chart')))
  if (last.some(v => !Number.isFinite(v))) throw new MathError('The numbers become too large. Use fewer steps.', 'limit')
  return out
}
const chart = (title: string, y: string, h: number[][], names: string[], log = false): Plot => ({ title, xLabel: 'Step', yLabel: y, logY: log, series: names.slice(0, 8).map((q, i): Series => ({ ...line(q, h.map((u, k) => [k, u[i]] as [number, number]).filter(p => !log || p[1] > 0), i), dots: h.length <= 41 })) })

// ------------------------------------------------------------ waiting lines and stock

export const QUEUES = [
  pick('open', 'Waiting line', 'People come and are served by chance, at one or more counters, and everybody waits (M/M/c).'),
  pick('full', 'Waiting line with limited room', 'Who comes when the room is full goes away again (M/M/c/K).'),
  pick('stock', 'Order size for a stock', 'How much to order at once, so that ordering and storing together cost the least.'),
]
export interface Line { rho: number; p: number[]; wait: number; Lq: number; L: number; Wq: number; W: number; lost: number }
/** A line with c counters. Without a limit K the chances are listed as far as they matter. */
export function queue(l: number, m: number, c: number, K = Infinity): Line {
  const a = l / m, rho = a / c, p = [1], stop = Number.isFinite(K) ? K : Infinity
  let sum = 1
  for (let n = 1; n <= stop && n < 200000; n++) { const v = p[n - 1] * (a / Math.min(n, c)); p.push(v); sum += v; if (stop === Infinity && n > c && v < 1e-14 * sum) break; if (sum > 1e200) { p.forEach((q, i) => { p[i] = q / sum }); sum = 1 } }
  // The rest of the endless sum is geometric
  if (stop === Infinity) sum += (p[p.length - 1] * rho) / (1 - rho)
  const q = p.map(v => v / sum), lost = stop === Infinity ? 0 : q[K], real = l * (1 - lost)
  let busy = 0
  for (let n = 0; n < Math.min(c, q.length); n++) busy += q[n]
  const wait = 1 - busy, Lq = stop === Infinity ? (wait * rho) / (1 - rho) : q.reduce((s, v, n) => s + Math.max(0, n - c) * v, 0), Wq = Lq / real, W = Wq + 1 / m
  return { rho, p: q, wait: stop === Infinity ? wait : q.slice(c, K).reduce((s, v) => s + v, 0) / (1 - lost), Lq, L: real * W, Wq, W, lost }
}
export function solveQueue(r: Reader): NumAnswer {
  if (r.q.method === 'stock') return stock(r)
  const l = above(r, 'l', 'the arrivals'), m = above(r, 'm', 'the number served'), c = r.whole('c', 'the number of counters', 1, 500), room = r.q.method === 'full', K = room ? r.whole('K', 'the number that fit in', 1, 5000) : Infinity, out = blank(`\\lambda=${tex(l)},\\quad \\mu=${tex(m)},\\quad c=${c}${room ? `,\\quad K=${K}` : ''}`)
  if (K < c) throw new MathError('The room must hold at least one person for each counter')
  const least = Math.floor(l / m + 1e-12) + 1
  if (!room && l >= m * c) {
    out.answer = `\\rho=${tex(l / (m * c), 5)}\\ge 1`; out.say = `The line grows without end, because ${say(l)} come in the time in which ${say(m * c)} can be served. It needs at least ${least} counters.`; out.ok = true
    out.plots.push(waits(l, m, least)); return out
  }
  const q = queue(l, m, c, K), min = (v: number) => (v * 60 >= 1 ? `${say(v * 60)} minutes` : `${say(v * 3600)} seconds`), rate = r.text('unit') || 'hour', show = (v: number) => (rate === 'hour' ? min(v) : `${say(v)} ${rate}s`)
  out.answer = `W_q\\approx ${tex(rate === 'hour' ? q.Wq * 60 : q.Wq, 5)}\\ \\text{${rate === 'hour' ? 'minutes' : `${rate}s`}}`; out.store = `approx(${text(rate === 'hour' ? q.Wq * 60 : q.Wq, 15).replace(/e(.*)/, '*10^($1)')})`
  out.say = `On average people wait ${show(q.Wq)}, and ${say(q.Lq)} people stand in the line. ${room ? `${say(100 * q.lost, 3)}% go away because it is full.` : `${say(100 * q.wait, 3)}% have to wait at all.`}`
  out.facts.push(fact('Counters are busy', `${say(100 * (room ? q.rho * (1 - q.lost) : q.rho), 4)}% of the time`), fact('Average time in all', show(q.W), 'Waiting and being served'), fact('People there on average', q.L, 'In the line and at the counters. This is λ times W (Little’s law).'), fact('Chance that nobody is there', `${say(100 * q.p[0], 4)}%`))
  if (!room && r.text('limit')) { const t = above(r, 'limit', 'the longest wait') / (rate === 'hour' ? 60 : 1); out.facts.push(fact(`Wait longer than ${say(t * (rate === 'hour' ? 60 : 1))} ${rate === 'hour' ? 'minutes' : `${rate}s`}`, `${say(100 * q.wait * Math.exp(-(m * c - l) * t), 3)}%`)) }
  const show2 = Math.min(q.p.length - 1, Math.max(c + 3, q.p.findIndex((_, i) => q.p.slice(0, i + 1).reduce((s, v) => s + v, 0) > 0.995)), 80)
  out.plots.push({ title: 'Chance of each number of people', xLabel: 'People in the line and at the counters', yLabel: 'Chance', whole: true, series: [{ ...line('Chance', q.p.slice(0, show2 + 1).map((v, i) => [i, v]), 0), dots: true }] })
  if (!room) out.plots.push(waits(l, m, least))
  const from = room ? 1 : least, list = Array.from({ length: 6 }, (_, i) => Math.max(from, c - 2) + i).filter(v => v <= K), k = rate === 'hour' ? 60 : 1
  out.tables.push({ ...table('With another number of counters', ['Counters', `Average wait in ${rate === 'hour' ? 'minutes' : `${rate}s`}`, 'People in the line', 'Busy', ...(room ? ['Go away'] : ['Have to wait'])], list.map(v => { const o = queue(l, m, v, K); return [v, o.Wq * k, o.Lq, `${say(100 * o.rho * (1 - o.lost), 3)}%`, `${say(100 * (room ? o.lost : o.wait), 3)}%`] })), chosen: list.indexOf(c) })
  out.notes.push('The model takes arrivals at random moments and serving times that vary by chance. With regular arrivals the wait is shorter.')
  return out
}
/** How the wait grows as the counters get busier. */
function waits(l: number, m: number, least: number): Plot {
  return { title: 'Average wait for different numbers of arrivals', xLabel: 'Arrivals in each unit of time', yLabel: 'Average wait, in units of time', series: [0, 1, 2].map(i => { const c = least + i, top = m * c; return line(`${c} ${c === 1 ? 'counter' : 'counters'}`, Array.from({ length: 81 }, (_, j) => { const x = (0.96 * top * (j + 0.5)) / 81; return [x, queue(x, m, c).Wq] as [number, number] }).filter(p => p[0] < 1.6 * l), i) }) }
}
function stock(r: Reader): NumAnswer {
  const D = above(r, 'D', 'the demand'), S = above(r, 'S', 'the cost of one order'), H = above(r, 'H', 'the storage cost'), lead = r.text('lead') ? from0(r, 'lead', 'the delivery time') : 0, days = 365
  const Q = Math.sqrt((2 * D * S) / H), cost = (q: number) => (D / q) * S + (q / 2) * H, best = Q < 1 ? 1 : cost(Math.floor(Q)) <= cost(Math.ceil(Q)) ? Math.floor(Q) : Math.ceil(Q), top = 3 * Q, every = days / (D / Q), out = blank(`C(Q)=\\frac{${tex(D)}}{Q}\\cdot ${tex(S)}+\\frac{Q}{2}\\cdot ${tex(H)}`), P = (f: (q: number) => number): [number, number][] => Array.from({ length: 200 }, (_, i) => { const q = Q * 0.18 + ((top - Q * 0.18) * i) / 199; return [q, f(q)] })
  out.answer = `Q^{*}=\\sqrt{\\frac{2DS}{H}}\\approx ${tex(Q, 6)}`; out.store = `sqrt(2*${text(D, 15)}*${text(S, 15)}/${text(H, 15)})`.replace(/e([-\d]+)/g, '*10^($1)')
  out.say = `Order ${best.toLocaleString('en-US')} pieces at a time, about every ${say(every, 3)} days. Ordering and storing then cost ${say(cost(best), 6)} a year.`
  out.facts.push(fact('Orders in a year', D / best), fact('Average stock', best / 2), fact('Cost of ordering', (D / best) * S), fact('Cost of storing', (best / 2) * H), fact('If you order 50% more each time', `${say(100 * (cost(1.5 * Q) / cost(Q) - 1), 3)}% more cost`, 'The curve is flat near the best size, so a rough choice is good enough'))
  if (lead) out.facts.push(fact('Order again when the stock is', Math.ceil((D * lead) / days - 1e-9), 'So that it lasts until the delivery'))
  out.plots.push({ title: 'Cost for each order size', xLabel: 'Pieces in one order', yLabel: 'Cost in a year', series: [line('Both together', P(cost), 0), line('Ordering', P(q => (D / q) * S), 1), line('Storing', P(q => (q / 2) * H), 2), { name: 'Best size', points: [[Q, cost(Q)]], look: 'true', dots: true, line: false }] }, { title: 'Stock over time', xLabel: 'Day', yLabel: 'Pieces', series: [line('Stock', Array.from({ length: 5 }, (_, i) => [[i * every, 0], [i * every, Q]] as [number, number][]).flat().slice(1).concat([[5 * every, 0]]), 0), ...(lead ? [level('Order again', (D * lead) / days, 0, 5 * every)] : [])] })
  const near = [0.5, 0.75, 1, 1.5, 2].map(k => Math.max(1, Math.round(k * Q)))
  out.tables.push({ ...table('Other order sizes', ['Pieces', 'Orders in a year', 'Ordering', 'Storing', 'Together'], near.map(q => [q, D / q, (D / q) * S, (q / 2) * H, cost(q)])), chosen: 2 })
  return out
}
