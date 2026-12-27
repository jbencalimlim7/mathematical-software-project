import { toPoly } from '../algebra'
import { MathError } from '../errors'
import { neg_, simplify } from '../simplify'
import { readOde } from '../ode'
import { pickOther } from './curves'
import { boundary, type Ends, GRIDS, type Line, march, type Moving, plate, type PdeKind, type PdeMethod, type Settled } from './pde'
import { pickRows } from './peaks'
import { asTyped, blank, curveOf, type Fun, logPoints, type Reader, relative, store, tex, text } from './read'
import { type NumAnswer, powerOf, type Series } from './types'

const nameOf = (id: string) => GRIDS.find(m => m.id === id)!.name
const whole = (n: number, d: number) => Math.max(d, Math.round(n))
const largest = (v: number[]) => v.reduce((a, b) => (b > a || Number.isNaN(b) ? b : a), 0)
/** The boxes without an entry count as zero. */
function part(r: Reader, k: string, v: string[], what: string): Fun { const t = r.text(k); if (!t) return { e: simplify({ k: 'neg', x: r.expr('zero', what) }), f: () => 0, latex: '0' }; const e = r.expr(k, what); return r.fun(e.k === 'rel' ? e.r : e, v, what[0].toUpperCase() + what.slice(1)) }

export function solvePde(r: Reader): NumAnswer {
  r.q.zero = '0'
  const kind = r.q.kind as PdeKind, exact = r.text('exact') ? part(r, 'exact', kind === 'poisson' ? ['x', 'y'] : kind === 'bvp' ? ['x'] : ['x', 't'], 'the exact solution') : null
  return kind === 'poisson' ? steady(r, exact) : kind === 'bvp' ? twoEnds(r, exact) : moving(r, exact, kind)
}
function moving(r: Reader, exact: Fun | null, kind: 'heat' | 'wave'): NumAnswer {
  const id = r.q.method as PdeMethod, heat = kind === 'heat', [a, b] = r.range(), T = r.value('T', 'the time'), k = r.value(heat ? 'k' : 'k2', heat ? 'the rate k' : 'the speed c'), nx = r.whole('nx', 'the pieces along x', 2, 400), nt = r.whole('nt', 'the time steps', 1, 100000)
  if (!(T > 0)) throw new MathError('The time must be above 0')
  if (!(k > 0)) throw new MathError(heat ? 'The rate k must be above 0' : 'The speed c must be above 0')
  if (nx * nt > 4e6) throw new MathError('This grid is too large. Use fewer pieces or fewer time steps.')
  const u0 = part(r, 'u0', ['x'], 'the start'), v0 = heat ? null : part(r, 'v0', ['x'], 'the speed at the start'), s = part(r, 's', ['x', 't'], 'the source'), left = part(r, 'left', ['t'], 'the value at the left'), right = part(r, 'right', ['t'], 'the value at the right')
  const line = (p: number, q: number): Line => ({ a, b, nx: p, T, nt: q, k, s: (x, t) => s.f(x, t), start: x => u0.f(x), speed: x => v0?.f(x) ?? 0, left: t => left.f(t), right: t => right.f(t) }), run = (m: PdeMethod, p = nx, q = nt, frames?: number) => march(m, line(p, q), frames), main = run(id)
  if (!main.u[0].every(Number.isFinite)) throw new MathError('The start has no value at some places of the interval')
  if (![0, T / 2, T].every(t => Number.isFinite(left.f(t)) && Number.isFinite(right.f(t)))) throw new MathError('The value at an end is not defined at some times')
  const dx = (b - a) / nx, dt = T / nt, ratio = heat ? (k * dt) / dx ** 2 : (k * dt) / dx, limit = heat ? 0.5 : 1, bound = id === 'ftcs' || id === 'leapfrog', stable = !bound || ratio <= limit * (1 + 1e-9), last = main.u[main.u.length - 1], mid = Math.floor(nx / 2)
  const out = blank(`${heat ? `u_t=${k === 1 ? '' : tex(k, 6)}u_{xx}` : `u_{tt}=${k === 1 ? '' : `${tex(k * k, 6)}\\,`}u_{xx}`}${s.latex === '0' ? '' : `+${s.latex}`},\\quad u(x,0)=${u0.latex}`)
  out.notes = r.notes; out.ok = main.ok && stable
  out.answer = main.ok ? `u(${tex(main.x[mid], 6)},\\,${tex(T, 6)})\\approx ${tex(last[mid], 10)}` : '\\text{The calculation exploded}'
  if (out.ok) out.store = store(last[mid])
  out.say = `${nameOf(id)} on a grid with ${nx} pieces and ${nt} time ${nt === 1 ? 'step' : 'steps'}. ${main.ok ? 'The value in the middle is shown here, and all others are below.' : ''}`.trim()
  out.facts = [{ name: 'Piece Δx', value: dx, digits: 5 }, { name: 'Time step Δt', value: dt, digits: 5 }, { name: heat ? 'k Δt/Δx²' : 'c Δt/Δx', value: ratio, digits: 4, tip: heat ? 'The explicit method is stable up to 0.5.' : 'The explicit method is stable up to 1 (the CFL condition).' }]
  if (!stable) out.warnings.push(`This grid is not stable: ${heat ? 'k Δt/Δx²' : 'c Δt/Δx'} is ${text(ratio, 3)}, and the explicit method needs at most ${limit}. Use at least ${Math.ceil((T * k) / (heat ? limit * dx ** 2 : dx) - 1e-9)} time steps, or the implicit method.`)
  // Without a formula, the error comes from a grid that is twice as fine
  const at = (q: Moving, p: number) => q.u[q.u.length - 1].filter((_, i) => i % (p / nx) === 0), time = heat && id !== 'cn' ? 4 : 2, small = nx * 2 * nt * time <= 4e6, finer = !exact && small && stable && main.ok ? at(run(id, nx * 2, nt * time, 2), nx * 2) : null, exactAt = (p: number) => Array.from({ length: p + 1 }, (_, i) => exact!.f(a + ((b - a) * i) / p, T))
  if (main.ok && stable) {
    const factor = 4 / 3, e = exact ? largest(last.map((v, i) => Math.abs(v - exactAt(nx)[i]))) : finer ? largest(last.map((v, i) => Math.abs(v - finer[i]))) * factor : NaN
    if (Number.isFinite(e)) { out.error = { value: e, relative: relative(e, largest(last.map(Math.abs))), kind: exact ? 'known' : 'estimated' }; out.notes.push(exact ? 'The error is the largest one on the whole line, at the last time.' : 'The error is the largest one on the line at the last time. It is estimated from a grid that is twice as fine.') }
  }
  const all = GRIDS.filter(m => m.kind === kind), other = pickOther(r, all.map(m => m.id), id, heat ? ['btcs', 'cn'] : ['newmark', 'leapfrog'], () => true) as PdeMethod
  const base = Math.max(4, Math.min(nx, 32)), sizes = [base / 4, base / 2, base, base * 2, base * 4].map(p => whole(p, 2)).filter((p, i, l) => l.indexOf(p) === i), steps = (p: number) => Math.max(1, Math.ceil(nt * (p / nx) ** (heat && id !== 'cn' ? 2 : 1))), ok = sizes.filter(p => p * steps(p) <= 1.2e6)
  if (stable) {
    const fine = exact ? null : run(heat ? 'cn' : id, ok[ok.length - 1] * 2, Math.min(40000, Math.max(200, steps(ok[ok.length - 1]) * 2)), 2), errs = (m: PdeMethod): [number, number][] => ok.map(p => { const q = run(m, p, steps(p), 2), u = q.u[q.u.length - 1]; if (!q.ok) return [(b - a) / p, NaN]; const f = fine?.u[fine.u.length - 1]; return [(b - a) / p, largest(u.map((v, i) => { const z = exact ? exact.f(q.x[i], T) : f![Math.round((i * (f!.length - 1)) / p)]; return ok[ok.length - 1] % p && !exact ? 0 : Math.abs(v - z) }))] }), mine = errs(id), p = powerOf(mine.map(q => q[0]), mine.map(q => q[1]), 1e-12)
    if (p) out.facts.push({ name: 'Order of convergence', value: p, digits: 3, tip: 'The error falls with this power of Δx, when the time steps shrink along with it.' })
    out.plots.push({ title: 'Convergence', xLabel: 'Piece Δx', yLabel: exact ? 'Largest error at the last time' : 'Largest difference from a much finer grid', logX: true, logY: true, series: [{ name: nameOf(id), look: 'main', dots: true, line: true, points: logPoints(mine) }, { name: nameOf(other), look: 'other', dots: true, line: true, points: logPoints(errs(other)) }] })
  }
  out.film = { title: heat ? 'The temperature along the line' : 'The shape of the string', x: main.x, t: main.t, u: main.u, xLabel: 'x' }
  if (main.ok && stable && exact) out.plots.unshift({ title: `At the time ${text(T, 5)}`, xLabel: 'x', series: [{ name: nameOf(id), look: 'main', dots: nx <= 60, line: true, points: main.x.map((x, i) => [x, last[i]]) }, { name: 'Exact solution', look: 'true', points: curveOf(x => exact.f(x, T), a, b) }] })
  const rows = pickRows(nx + 1), E = exact && exactAt(nx)
  out.tables.push({ title: `Values at the time ${text(main.t[main.t.length - 1], 5)}`, head: ['x', 'u', ...(E ? ['Exact', 'Error'] : [])], digits: [6, 10, 10, 3], rows: rows.map(i => [main.x[i], last[i], ...(E ? [E[i], Math.abs(last[i] - E[i])] : [])]) })
  out.tables.push({ title: 'All methods on this question', head: ['Method', `u(${text(main.x[mid], 4)}, ${text(T, 4)})`, ...(E ? ['Largest error'] : []), 'Outcome'], digits: [0, 10, ...(E ? [3] : []), 0], chosen: all.findIndex(m => m.id === id), rows: all.map(m => { const q = m.id === id ? main : run(m.id, nx, nt, 2), u = q.u[q.u.length - 1], good = (m.id !== 'ftcs' && m.id !== 'leapfrog') || ratio <= limit * (1 + 1e-9); return [m.name, q.ok ? u[mid] : '–', ...(E ? [q.ok ? largest(u.map((v, i) => Math.abs(v - E[i]))) : '–'] : []), good ? 'Stable' : 'Not stable'] }) })
  return out
}
function steady(r: Reader, exact: Fun | null): NumAnswer {
  const id = r.q.method as PdeMethod, [a, b] = r.range(), c = r.value('c', 'the start of y'), d = r.value('d', 'the end of y'), nx = r.whole('nx', 'the pieces along x', 2, 200), ny = r.whole('ny', 'the pieces along y', 2, 200), tol = r.tol(), max = r.whole('max', 'the number of rounds', 1, 50000)
  if (!(d > c)) throw new MathError('y must end above its start')
  const f = part(r, 's2', ['x', 'y'], 'f(x, y)'), side = (['left', 'right', 'low', 'top'] as const).map(k => part(r, k, [k === 'left' || k === 'right' ? 'y' : 'x'], `the value at the ${k === 'low' ? 'bottom' : k}`)), w = Math.max(b - a, d - c) * 1e-12
  const edge = (x: number, y: number) => (Math.abs(y - d) < w ? side[3].f(x) : Math.abs(y - c) < w ? side[2].f(x) : x - a < w ? side[0].f(y) : side[1].f(y)), run = (m: PdeMethod, p = nx, q = ny, e = tol): Settled => plate(m, { a, b, c, d, nx: p, ny: q, f: (x, y) => f.f(x, y), edge, tol: e, max }), work = nx * ny
  const main = run(id), i = Math.floor(nx / 2), j = Math.floor(ny / 2), out = blank(`u_{xx}+u_{yy}=${f.latex}`)
  out.ok = main.ok; out.notes = r.notes; out.answer = `u(${tex(main.x[i], 6)},\\,${tex(main.y[j], 6)})\\approx ${tex(main.u[j][i], 10)}`; out.store = store(main.u[j][i])
  out.say = main.ok ? `${nameOf(id)} settled after ${main.change.length} rounds over the ${(nx - 1) * (ny - 1)} inner points. The value in the middle is shown here.` : `${nameOf(id)} did not settle in ${max} rounds. The values still change by ${text(main.change[main.change.length - 1], 2)}.`
  if (!main.ok) out.warnings.push('Use over-relaxation, a coarser grid or more steps.')
  const against = (q: Settled) => largest(q.u.flatMap((row, m) => row.map((v, k) => Math.abs(v - exact!.f(q.x[k], q.y[m])))))
  if (exact) { const e = against(main); if (!Number.isFinite(e)) throw new MathError('The exact solution has no value at some points of the rectangle'); out.error = { value: e, relative: relative(e, largest(main.u.flat().map(Math.abs))), kind: 'known' }; out.notes.push('The error is the largest one on the whole grid.') }
  else if (main.ok && nx * 2 <= 200 && ny * 2 <= 200 && work <= 3600) { const q = run('sor', nx * 2, ny * 2, tol / 10), e = (largest(main.u.flatMap((row, m) => row.map((v, k) => Math.abs(v - q.u[2 * m][2 * k])))) * 4) / 3; if (q.ok) { out.error = { value: e, relative: relative(e, largest(main.u.flat().map(Math.abs))), kind: 'estimated' }; out.notes.push('The error is the largest one on the whole grid. It is estimated from a grid that is twice as fine.') } }
  if (id === 'sor') out.facts.push({ name: 'Relaxation factor', value: main.omega, digits: 5, tip: 'The best factor for this grid. 1 would be the Gauss-Seidel method.' })
  const tail = main.change.slice(-6), rate = tail.length === 6 ? (tail[5] / tail[0]) ** (1 / 5) : NaN
  if (rate > 0 && rate < 1) out.facts.push({ name: 'Change from round to round', value: rate, digits: 4, tip: 'Each round multiplies the remaining change by about this number. Near 1 means slow.' })
  out.field = { title: 'The solution on the rectangle', x: main.x, y: main.y, z: main.u, names: ['x', 'y'] }
  const all = GRIDS.filter(m => m.kind === 'poisson'), runs = all.map(m => (m.id === id ? main : run(m.id))), look: Series['look'][] = ['other', 'third'], rest = all.filter(m => m.id !== id), show = r.q.versus ? rest.filter(m => m.id === r.q.versus) : rest, thin = (v: number[]) => { const e = Math.ceil(v.length / 300); return v.map((y, k) => [k + 1, y] as [number, number]).filter((_, k) => k % e === 0) }
  out.plots.push({ title: 'Convergence', xLabel: 'Round', yLabel: 'Largest change in the round', logX: true, logY: true, series: [{ name: nameOf(id), look: 'main', line: true, points: logPoints(thin(main.change)) }, ...show.map((m, k) => ({ name: m.name, look: look[k], line: true, points: logPoints(thin(runs[all.indexOf(m)].change)) }))] })
  if (exact) { const sizes = [4, 8, 16, 32, 64], e = sizes.map(p => against(run('sor', p, p, 1e-12))), p = powerOf(sizes.map(q => 1 / q), e, 1e-11); if (p) out.facts.push({ name: 'Order of convergence', value: p, digits: 3, tip: 'The error falls with this power of the piece length.' }); if (e.some(v => v > 0)) out.plots.push({ title: 'Error on finer grids', xLabel: 'Pieces along each side', yLabel: 'Largest error', logX: true, logY: true, series: [{ name: 'Finite differences', look: 'main', dots: true, line: true, points: logPoints(sizes.map((q, k) => [q, e[k]])) }] }) }
  const cols = Array.from({ length: Math.min(nx, 8) + 1 }, (_, k) => Math.round((k * nx) / Math.min(nx, 8))), rowsAt = Array.from({ length: Math.min(ny, 12) + 1 }, (_, k) => Math.round((k * ny) / Math.min(ny, 12))).reverse()
  out.tables.push({ title: 'Values on the grid', head: ['y \\ x', ...cols.map(k => text(main.x[k], 4))], digits: [4, ...cols.map(() => 6)], rows: rowsAt.map(m => [main.y[m], ...cols.map(k => main.u[m][k])]), note: cols.length < nx + 1 || rowsAt.length < ny + 1 ? 'Only some of the points are shown.' : undefined })
  out.tables.push({ title: 'All methods on this question', head: ['Method', 'Rounds', `u(${text(main.x[i], 4)}, ${text(main.y[j], 4)})`, ...(exact ? ['Largest error'] : []), 'Outcome'], digits: [0, 0, 10, ...(exact ? [3] : []), 0], chosen: all.findIndex(m => m.id === id), rows: all.map((m, k) => [m.name, runs[k].change.length, runs[k].u[j][i], ...(exact ? [against(runs[k])] : []), runs[k].ok ? 'Settled' : 'Not settled']) })
  return out
}
function twoEnds(r: Reader, exact: Fun | null): NumAnswer {
  const id = r.q.method as PdeMethod, src = r.text('f'), o = readOde(src, r.scope), bad = () => new MathError(`The equation must be linear, such as ${o.y}'' + 2${o.y}' + ${o.y} = ${o.x}. For other ones, use Differential equation with starting values.`, 'unsupported')
  if (o.order !== 2) throw new MathError(`With one value at each end, the equation needs a second derivative ${o.y}'' and no higher one`)
  const y = [o.y, `${o.y}_91`, `${o.y}_92`], parts: ReturnType<typeof simplify>[] = []
  let rest = o.F
  for (const v of [...y].reverse()) { const p = toPoly(rest, v); if (!p || p.length > 2) throw bad(); parts.push(p[1] ?? simplify({ k: 'neg', x: r.expr('zero', '0') })); rest = p[0] }
  const [p, q, z] = parts.map(e => { try { return r.fun(e, [o.x]).f } catch { throw bad() } }), f = r.fun(simplify(neg_(rest)), [o.x]).f, [a, b] = r.range(), nx = r.whole('nx', 'the pieces along x', 2, 400), ends: Ends = { a, b, ya: r.value('left', 'the value at the left'), yb: r.value('right', 'the value at the right'), p: t => p(t), q: t => q(t), r: t => z(t), f: t => f(t) }
  const run = (m: PdeMethod, n = nx) => boundary(m, ends, n), main = run(id), mid = Math.floor(nx / 2), out = blank(`${asTyped(src, r)},\\quad ${o.y}(${tex(a, 6)})=${tex(ends.ya, 6)},\\;${o.y}(${tex(b, 6)})=${tex(ends.yb, 6)}`)
  out.notes = r.notes; out.answer = `${o.y}(${tex(main.x[mid], 6)})\\approx ${tex(main.y[mid], 10)}`; out.store = store(main.y[mid])
  out.say = `${nameOf(id)} with ${nx} pieces gives a system of ${nx - 1} equations. The value in the middle is shown here.`
  const fine = run('fd', 2048), against = (s: { x: number[]; y: number[] }) => largest(s.y.map((v, i) => Math.abs(v - (exact ? exact.f(s.x[i]) : NaN)))), finer = run(id, nx * 2), e = exact ? against(main) : (largest(main.y.map((v, i) => Math.abs(v - finer.y[2 * i]))) * 4) / 3
  if (exact && !Number.isFinite(e)) throw new MathError('The exact solution has no value at some points')
  out.error = { value: e, relative: relative(e, largest(main.y.map(Math.abs))), kind: exact ? 'known' : 'estimated' }; out.notes.push(exact ? 'The error is the largest one at the points.' : 'The error is the largest one at the points. It is estimated from a grid that is twice as fine.')
  if (exact && e > 0.05 * Math.max(1e-9, largest(main.y.map(Math.abs))) && against(fine) > 0.02 * largest(fine.y.map(Math.abs))) out.warnings.push('A much finer grid does not come closer to your exact solution. Check that it solves this equation with these ends.')
  const sizes = [4, 8, 16, 32, 64, 128, 256], line = (m: PdeMethod): [number, number][] => sizes.map(n => { const s = run(m, n); return [(b - a) / n, exact ? against(s) : largest(s.y.map((v, i) => Math.abs(v - fine.y[(i * 2048) / n])))] }), other = id === 'fd' ? 'fem' : 'fd', mine = line(id), order = powerOf(mine.map(q => q[0]), mine.map(q => q[1]), 1e-11)
  if (order) out.facts.push({ name: 'Order of convergence', value: order, digits: 3, tip: 'The error falls with this power of the piece length.' })
  out.facts.push({ name: 'Piece length', value: (b - a) / nx, digits: 5 })
  out.plots.push({ title: 'The solution', xLabel: o.x, series: [{ name: nameOf(id), look: 'main', dots: nx <= 60, line: true, points: main.x.map((x, i) => [x, main.y[i]]) }, { name: exact ? 'Exact solution' : 'Accurate solution', look: 'true', points: exact ? curveOf(t => exact.f(t), a, b) : fine.x.filter((_, i) => i % 8 === 0).map((x, i) => [x, fine.y[8 * i]]) }] }, { title: 'Convergence', xLabel: 'Piece length', yLabel: exact ? 'Largest error' : 'Largest difference from a much finer grid', logX: true, logY: true, series: [{ name: nameOf(id), look: 'main', dots: true, line: true, points: logPoints(mine) }, { name: nameOf(other), look: 'other', dots: true, line: true, points: logPoints(line(other)) }] })
  const rows = pickRows(nx + 1)
  out.tables.push({ title: 'Values', head: [o.x, o.y, ...(exact ? ['Exact', 'Error'] : [])], digits: [6, 10, 10, 3], rows: rows.map(i => [main.x[i], main.y[i], ...(exact ? [exact.f(main.x[i]), Math.abs(main.y[i] - exact.f(main.x[i]))] : [])]) })
  const all = GRIDS.filter(m => m.kind === 'bvp')
  out.tables.push({ title: 'All methods on this question', head: ['Method', `${o.y}(${text(main.x[mid], 4)})`, ...(exact ? ['Largest error'] : [])], digits: [0, 12, 3], chosen: all.findIndex(m => m.id === id), rows: all.map(m => { const s = run(m.id); return [m.name, s.y[mid], ...(exact ? [against(s)] : [])] }) })
  return out
}
