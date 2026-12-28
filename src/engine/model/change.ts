import { MathError } from '../errors'
import { blank, type Reader, tex, text } from '../numerical/read'
import { follow, type Rhs } from '../numerical/steppers'
import type { Fact, NumAnswer, Plot, Series } from '../numerical/types'
import { table } from '../integers/read'

/** Models of things that change with time: growth, motion, springs, epidemics, species, tanks and medicine. */
export const pick = (id: string, name: string, about: string, group?: string) => ({ id, name, about, ...(group && { group }) })
/** A number for a sentence. */
export const say = (v: number, d = 4) => text(v, d).replace('-', '−')
export const at = (v: number, what: string, ok: boolean, rule: string) => { if (!ok || !Number.isFinite(v)) throw new MathError(`${what} must be ${rule}`); return v }
export const above = (r: Reader, k: string, what: string) => { const v = r.value(k, what); return at(v, what[0].toUpperCase() + what.slice(1), v > 0, 'above 0') }
/** A factor in front of a letter. One is left out. */
export const times = (v: number, d = 12) => (v === 1 ? '' : `${tex(v, d)}\\,`)
/** Rounding noise next to values of the given size counts as 0. */
export const calmed = (v: number, size: number) => (Math.abs(v) < 1e-9 * size ? 0 : v)
export const from0 = (r: Reader, k: string, what: string) => { const v = r.value(k, what); return at(v, what[0].toUpperCase() + what.slice(1), v >= 0, '0 or more') }
export const fact = (name: string, value: string | number, tip?: string, digits = 5): Fact => ({ name, value, digits, ...(tip && { tip }) })
export const line = (name: string, points: [number, number][], hue: number): Series => ({ name, points, look: 'main', hue })
export const level = (name: string, y: number, a: number, b: number): Series => ({ name, points: [[a, y], [b, y]], look: 'true' })

export interface Track { t: number[]; u: number[][]; /** Why it stopped before the end. */ why: string }
/** Follows u' = f(t, u) and keeps the values at evenly spaced times. */
export function track(f: Rhs, u0: number[], T: number, n = 300, t0 = 0, tol = 1e-9): Track {
  const t = [t0], u = [u0]
  let left = 150000
  for (let i = 1; i <= n; i++) {
    const b = i === n ? T : t0 + ((T - t0) * i) / n, p = follow('rk45', f, t[i - 1], u[i - 1], b, 1, tol, left)
    left -= p.t.length
    if (!p.ok) return { t, u, why: p.why }
    t.push(b); u.push(p.u[p.u.length - 1])
  }
  return { t, u, why: '' }
}
/** Follows until g changes its sign from plus to minus, and finds that moment. Null when it does not happen before T. */
export function until(f: Rhs, u0: number[], g: (u: number[]) => number, T: number, tol = 1e-9): { t: number[]; u: number[][] } | null {
  const p = follow('rk45', f, 0, u0, T, 1, tol)
  for (let i = 1; i < p.t.length; i++) {
    if (g(p.u[i]) > 0) continue
    let a = 0, b = p.t[i] - p.t[i - 1], end = p.u[i]
    const go = (h: number) => follow('rk4', f, p.t[i - 1], p.u[i - 1], p.t[i - 1] + h, 8).u[8]
    for (let k = 0; k < 60 && b - a > 1e-15 * Math.max(1, p.t[i]); k++) { const m = (a + b) / 2, u = go(m); if (g(u) > 0) a = m; else { b = m; end = u } }
    return { t: [...p.t.slice(0, i), p.t[i - 1] + b], u: [...p.u.slice(0, i), end] }
  }
  return null
}
export const column = (p: Track, i: number): [number, number][] => p.t.map((t, k) => [t, p.u[k][i]])
/** About ten rows of a track, for a table. */
export function rows(p: Track, more: (u: number[], t: number) => number[] = u => u): number[][] { const n = p.t.length, m = Math.min(11, n); return Array.from({ length: m }, (_, i) => { const k = Math.round((i * (n - 1)) / Math.max(1, m - 1)); return [p.t[k], ...more(p.u[k], p.t[k])] }) }
/** The first time at which the values cross a level, by a straight line between two times. */
export function crossing(p: [number, number][], y: number): number | null { for (let i = 1; i < p.length; i++) { const a = p[i - 1][1] - y, b = p[i][1] - y; if (a === 0) return p[i - 1][0]; if (a * b <= 0 && a !== b) return p[i - 1][0] + ((p[i][0] - p[i - 1][0]) * a) / (a - b) } return null }

// ------------------------------------------------------------ growth and decay

export const GROWTHS = [
  pick('logistic', 'Growth with a limit (logistic)', 'Growth slows down as the number comes near the limit K. Used for populations, spread of news and sales of a new product.', 'Growth'),
  pick('exp', 'Free growth or decay (exponential)', 'Each unit of time adds the same share. A negative rate is decay, as in radioactivity.', 'Growth'),
  pick('gompertz', 'Slow approach to a limit (Gompertz)', 'Like the logistic model, but it slows down earlier. Used for tumors and for growth of animals.', 'Growth'),
  pick('allee', 'Growth with a lower limit (Allee)', 'Below the number A the population dies out, because too few are left.', 'Growth'),
  pick('harvest', 'Fishing or hunting', 'Logistic growth from which the same number is taken in each unit of time.', 'Growth'),
  pick('cooling', 'Cooling and warming (Newton)', 'The temperature moves toward that of the room, and faster when the difference is large.', 'Temperature'),
]
export function solveGrowth(r: Reader): NumAnswer {
  const m = r.q.method, T = above(r, 'T', 'the time to show')
  if (m === 'cooling') return cooling(r, T)
  const P0 = from0(r, 'P0', 'the number at the start'), rate = r.value('r', 'the rate r'), free = m === 'exp', K = free ? 0 : above(r, 'K', 'the limit K'), A = m === 'allee' ? above(r, 'A', 'the lower limit A') : 0, h = m === 'harvest' ? from0(r, 'h', 'the number taken') : 0
  if (m === 'allee' && A >= K) throw new MathError('The lower limit A must be below the limit K')
  if (m === 'gompertz' && !P0) throw new MathError('This model needs a number above 0 at the start')
  if (!free && rate <= 0) throw new MathError('The rate r must be above 0 for growth with a limit')
  const f = (p: number) => (free ? rate * p : m === 'logistic' ? rate * p * (1 - p / K) : m === 'gompertz' ? (p > 0 ? rate * p * Math.log(K / p) : 0) : m === 'allee' ? rate * p * (1 - p / K) * (p / A - 1) : p > 0 ? rate * p * (1 - p / K) - h : 0)
  const exact = free ? (t: number) => P0 * Math.exp(rate * t) : m === 'logistic' ? (t: number) => (P0 ? K / (1 + (K / P0 - 1) * Math.exp(-rate * t)) : 0) : m === 'gompertz' ? (t: number) => K * Math.exp(Math.log(P0 / K) * Math.exp(-rate * t)) : null
  const equation = { exp: 'rP', logistic: 'rP\\left(1-\\frac{P}{K}\\right)', gompertz: 'rP\\ln\\frac{K}{P}', allee: 'rP\\left(1-\\frac{P}{K}\\right)\\left(\\frac{P}{A}-1\\right)', harvest: 'rP\\left(1-\\frac{P}{K}\\right)-h' }[m]!
  const out = blank(`\\frac{dP}{dt}=${equation},\\quad P(0)=${tex(P0)},\\quad r=${tex(rate)}${free ? '' : `,\\quad K=${tex(K)}`}${A ? `,\\quad A=${tex(A)}` : ''}${m === 'harvest' ? `,\\quad h=${tex(h)}` : ''}`)
  let gone: number | null = null, p: [number, number][]
  if (exact) p = Array.from({ length: 301 }, (_, i) => [(T * i) / 300, exact((T * i) / 300)])
  else {
    const dies = m === 'harvest' && P0 > 0 && h > 0 ? until((_, u) => [rate * u[0] * (1 - u[0] / K) - h], [P0], u => u[0], T) : null
    if (dies) { gone = dies.t[dies.t.length - 1]; const q = track((_, u) => [rate * u[0] * (1 - u[0] / K) - h], [P0], gone, 200); p = [...column(q, 0).slice(0, -1), [gone, 0], [T, 0]] } else p = column(track((_, u) => [f(u[0])], [P0], T), 0)
  }
  const end = p[p.length - 1][1]
  if (!Number.isFinite(end)) throw new MathError('The number grows beyond what can be shown. Use a shorter time or a smaller rate.', 'limit')
  out.store = `approx(${text(end, 15).replace(/e(.*)/, '*10^($1)')})`
  out.facts.push(fact(`P(${say(T)})`, end, 'The number at the end'))
  if (exact) out.facts.push({ name: 'Formula', value: '', tex: free ? `P(t)=${tex(P0, 6)}\\,e^{${tex(rate, 6)}t}` : m === 'gompertz' ? `P(t)=${tex(K, 6)}\\,e^{${tex(Math.log(P0 / K), 6)}\\,e^{-${tex(rate, 6)}t}}` : P0 ? `P(t)=\\frac{${tex(K, 6)}}{1${K >= P0 ? '+' : '-'}${tex(Math.abs(K / P0 - 1), 6)}\\,e^{-${tex(rate, 6)}t}}` : 'P(t)=0' })
  const looks: Series[] = [line('P(t)', p, 0)]
  out.answer = `P(${tex(T, 6)})\\approx ${tex(end, 6)}`
  if (free) {
    out.say = rate > 0 ? `The number doubles every ${say(Math.LN2 / rate)} units of time, and it is ${say(end)} at the end.` : rate < 0 ? `Half of it is gone every ${say(-Math.LN2 / rate)} units of time, and ${say(end)} is left at the end.` : 'With the rate 0 nothing changes.'
    if (rate) out.facts.push(fact(rate > 0 ? 'Doubling time' : 'Half-life', Math.LN2 / Math.abs(rate), 'ln 2 divided by the size of the rate'), fact('Change in one unit of time', `${say(100 * Math.expm1(rate), 4)}%`, 'e^r − 1'))
  } else {
    looks.push(level(`Limit K = ${say(K)}`, K, 0, T))
    if (m === 'logistic' || m === 'gompertz') {
      const top = m === 'logistic' ? K / 2 : K / Math.E, when = P0 > 0 && P0 < top ? (m === 'logistic' ? Math.log(K / P0 - 1) / rate : Math.log(Math.log(K / P0)) / rate) : null, near = P0 > 0 && P0 < 0.9 * K ? (m === 'logistic' ? Math.log((K / P0 - 1) * 9) / rate : Math.log(Math.log(K / P0) / Math.log(1 / 0.9)) / rate) : null
      out.say = !P0 ? 'Nothing grows from 0.' : P0 > K ? `It starts above the limit and falls toward ${say(K)}.` : `It rises toward ${say(K)} and ${end > 0.9995 * K ? 'is almost there' : `reaches ${say((100 * end) / K, 3)}% of that`} by the end.`
      if (when !== null) out.facts.push(fact('Grows fastest at', when, `The time at which P = ${say(top)}`), fact('Fastest growth', f(top), 'New ones in each unit of time at that moment'))
      if (near !== null) out.facts.push(fact('Reaches 90% of K at', near))
      if (when !== null && when < T) looks.push({ name: 'Fastest growth', points: [[when, top]], look: 'main', hue: 1, dots: true, line: false })
    } else if (m === 'allee') {
      looks.push(level(`Lower limit A = ${say(A)}`, A, 0, T))
      out.say = P0 < A ? `It starts below ${say(A)}, so it dies out.` : P0 === A ? 'It starts exactly on the lower limit and stays there, but the smallest change makes it leave.' : `It starts above ${say(A)}, so it goes to the limit ${say(K)}.`
    } else {
      const most = (rate * K) / 4, d = 1 - h / most
      out.facts.push(fact('Largest catch that can last', most, 'rK/4, taken while the population is half of K'))
      if (d >= 0) { const low = (K / 2) * (1 - Math.sqrt(d)), high = (K / 2) * (1 + Math.sqrt(d)); out.facts.push(fact('Settles at', high), fact('Dies out below', low)); if (h) looks.push(level(`Dies out below ${say(low)}`, low, 0, T)) }
      out.say = gone !== null ? `The population is gone after ${say(gone)} units of time. ${d < 0 ? `Taking ${say(h)} is more than the largest catch that can last, ${say(most)}.` : 'It started too small for this catch.'}` : d < 0 ? `Taking ${say(h)} is more than the largest catch that can last, ${say(most)}, so the population will die out after the time that is shown.` : `The population lasts, and it settles near ${say((K / 2) * (1 + Math.sqrt(d)))}.`
    }
  }
  out.plots.push({ title: 'Number over time', xLabel: 'Time t', yLabel: 'P', series: looks, area: false })
  if (!free) { const top = Math.max(K, P0) * 1.15, z: [number, number][] = Array.from({ length: 241 }, (_, i) => [(top * i) / 240, m === 'harvest' ? rate * ((top * i) / 240) * (1 - (top * i) / 240 / K) - h : f((top * i) / 240)]); out.plots.push({ title: 'Speed of growth at each size', xLabel: 'Number P', yLabel: 'dP/dt', series: [line('dP/dt', z, 0)], note: 'Above 0 the number grows, and below 0 it falls. Where the curve crosses 0 it stays the same.' }) }
  out.tables.push(table('Values', ['Time', 'P', 'Change in each unit of time'], Array.from({ length: 11 }, (_, i) => { const t = (T * i) / 10, k = p.findIndex(q => q[0] >= t - 1e-12), v = exact ? exact(t) : p[k][1] + (k && p[k][0] !== p[k - 1][0] ? ((p[k - 1][1] - p[k][1]) * (p[k][0] - t)) / (p[k][0] - p[k - 1][0]) : 0); return [t, v, v > 0 || m !== 'harvest' ? calmed(f(v), K || Math.abs(v)) : 0] })))
  return out
}
function cooling(r: Reader, T: number): NumAnswer {
  const T0 = r.value('T0', 'the temperature at the start'), Ts = r.value('Ts', 'the temperature of the room'), given = r.text('t1') || r.text('T1')
  let k: number
  const out = blank('')
  if (given) {
    const t1 = above(r, 't1', 'the time of the measurement'), m1 = r.value('T1', 'the measured temperature'), q = (m1 - Ts) / (T0 - Ts)
    if (!(q > 0) || q === 1) throw new MathError('The measured temperature must lie between the start and the room, or further away on the same side')
    k = -Math.log(q) / t1
    out.notes.push(`The rate k comes from the measurement: ${say(m1)} after ${say(t1)}. The slider for k is not used.`)
  } else k = above(r, 'k', 'the rate k')
  const f = (t: number) => Ts + (T0 - Ts) * Math.exp(-k * t), end = f(T)
  out.asked = `\\frac{d\\Theta}{dt}=-k(\\Theta-${tex(Ts)}),\\quad \\Theta(0)=${tex(T0)},\\quad k=${tex(k, 6)}`
  out.answer = `\\Theta(t)=${tex(Ts, 6)}${T0 >= Ts ? '+' : '-'}${tex(Math.abs(T0 - Ts), 6)}\\,e^{${tex(-k, 6)}t}`
  out.store = `${text(Ts, 15)} + (${text(T0 - Ts, 15)})*e^(${text(-k, 15).replace(/e(.*)/, '*10^($1)')}*x)`
  out.say = `After ${say(T)} units of time the temperature is ${say(end)}.`
  out.facts.push(fact('Half of the difference is gone after', Math.LN2 / k), fact('Rate k', k), fact('Temperature at the end', end))
  const looks = [line('Temperature', Array.from({ length: 301 }, (_, i) => [(T * i) / 300, f((T * i) / 300)]), 0), level('Room', Ts, 0, T)]
  if (r.text('goal')) {
    const g = r.value('goal', 'the temperature to reach'), q = (g - Ts) / (T0 - Ts), when = -Math.log(q) / k
    if (q > 0 && when >= 0) { out.say = `The temperature is ${say(g)} after ${say(when)} units of time.`; out.facts.unshift(fact(`Reaches ${say(g)} at`, when)); if (when <= T) looks.push({ name: `${say(g)} reached`, points: [[when, g]], look: 'main', hue: 1, dots: true, line: false }) } else out.warnings.push(`It never reaches ${say(g)}, because it moves from ${say(T0)} toward ${say(Ts)}.`)
  }
  out.plots.push({ title: 'Temperature over time', xLabel: 'Time t', yLabel: 'Temperature', series: looks })
  out.tables.push(table('Values', ['Time', 'Temperature'], Array.from({ length: 11 }, (_, i) => [(T * i) / 10, f((T * i) / 10)])))
  return out
}

// ------------------------------------------------------------ throwing and falling

export const MOTIONS = [
  pick('throw', 'Throw without air', 'The path is a parabola. Only gravity acts.'),
  pick('drag', 'Throw with air resistance', 'The air pushes back with the force c v², against the direction of movement.'),
  pick('fall', 'Fall with air resistance', 'A body falls straight down until the air holds it at its final speed.'),
]
export function solveMotion(r: Reader): NumAnswer {
  const g = above(r, 'g', 'gravity'), h0 = from0(r, 'h', 'the height at the start')
  if (r.q.method === 'fall') {
    const m = above(r, 'm', 'the mass'), c = above(r, 'c', 'the drag number c'), vt = Math.sqrt((m * g) / c), T = (vt / g) * Math.acosh(Math.exp((g * h0) / (vt * vt)))
    if (!h0) throw new MathError('The body needs a height above 0 to fall')
    const v = (t: number) => vt * Math.tanh((g * t) / vt), fell = (t: number) => ((vt * vt) / g) * Math.log(Math.cosh((g * t) / vt)), t = Number.isFinite(T) ? T : h0 / vt + (vt / g) * Math.LN2, free = Math.sqrt((2 * h0) / g), out = blank(`${tex(m)}\\,v'=${tex(m)}\\cdot ${tex(g)}-${tex(c)}\\,v^2,\\quad h=${tex(h0)}`)
    const drop = (x: number) => ((g * x) / vt > 300 ? vt * x - ((vt * vt) / g) * Math.LN2 : fell(x)), n = 300, P = (f: (x: number) => number, b = t): [number, number][] => Array.from({ length: n + 1 }, (_, i) => [(b * i) / n, f((b * i) / n)])
    out.answer = `t\\approx ${tex(t, 5)}\\ \\text{s},\\quad v\\approx ${tex(v(t), 5)}\\ \\text{m/s}`; out.store = `approx(${text(t, 15)})`
    out.say = `It lands after ${say(t)} seconds at ${say(v(t))} m/s. Without air it would take ${say(free)} seconds and land at ${say(g * free)} m/s.`
    out.facts.push(fact('Final speed in a long fall', `${say(vt)} m/s`, '√(m g / c), where the air balances the weight'), fact('95% of that after', `${say((vt / g) * Math.atanh(0.95))} s`), fact('Speed at the ground', `${say(v(t))} m/s`), fact('Energy lost to the air', `${say(100 * (1 - v(t) ** 2 / (2 * g * h0)), 3)}%`), { name: 'Formulas', value: '', tex: `v(t)=v_e\\tanh\\frac{g t}{v_e},\\quad s(t)=\\frac{v_e^2}{g}\\ln\\cosh\\frac{g t}{v_e},\\quad v_e=${tex(vt, 5)}` })
    out.plots.push({ title: 'Speed', xLabel: 'Time in seconds', yLabel: 'Speed in m/s', series: [line('With air', P(v), 0), { name: 'Without air', points: P(x => g * x, Math.min(free, t)), look: 'other', hue: 1 }, level('Final speed', vt, 0, t)] }, { title: 'Height', xLabel: 'Time in seconds', yLabel: 'Height in m', series: [line('With air', P(x => h0 - drop(x)), 0), { name: 'Without air', points: P(x => h0 - (g * x * x) / 2, free), look: 'other', hue: 1 }] })
    out.tables.push(table('Values', ['Time in s', 'Height in m', 'Speed in m/s'], Array.from({ length: 11 }, (_, i) => { const x = (t * i) / 10; return [x, Math.max(0, calmed(h0 - drop(x), h0)), v(x)] })))
    return out
  }
  const v0 = above(r, 'v', 'the speed at the start'), deg = r.value('a', 'the angle'), drag = r.q.method === 'drag', m = drag ? above(r, 'm', 'the mass') : 1, c = drag ? from0(r, 'c', 'the drag number c') : 0
  if (deg < 0 || deg > 90) throw new MathError('The angle must be from 0 to 90 degrees')
  if (!deg && !h0) throw new MathError('A flat throw from the ground does not fly. Use an angle or a height above 0.')
  const ideal = (d: number) => { const a = (d * Math.PI) / 180, vx = v0 * Math.cos(a), vy = v0 * Math.sin(a), t = (vy + Math.sqrt(vy * vy + 2 * g * h0)) / g; return { t, x: d === 90 ? 0 : vx * t, top: h0 + (vy * vy) / (2 * g), vx, vy } }
  const f: Rhs = (_, u) => { const s = Math.hypot(u[2], u[3]); return [u[2], u[3], (-c / m) * s * u[2], -g - (c / m) * s * u[3]] }
  const real = (d: number, tol = 1e-9) => { const q = ideal(d); return until(f, [0, h0, q.vx, q.vy], u => u[1] || (u[3] > 0 ? 1 : 0), q.t * 1.5 + 100 * Math.sqrt((c * h0) / (m * g)) + 1, tol) }
  const i = ideal(deg), out = blank(`v_0=${tex(v0)}\\ \\text{m/s},\\quad \\alpha=${tex(deg)}^\\circ,\\quad h=${tex(h0)}\\ \\text{m},\\quad g=${tex(g)}${drag ? `,\\quad m=${tex(m)},\\quad c=${tex(c)}` : ''}`), arc = (q: ReturnType<typeof ideal>): [number, number][] => Array.from({ length: 201 }, (_, k) => { const t = (q.t * k) / 200; return [q.vx * t, k === 200 ? 0 : h0 + q.vy * t - (g * t * t) / 2] })
  const best0 = (Math.atan(v0 / Math.sqrt(v0 * v0 + 2 * g * h0)) * 180) / Math.PI
  if (!drag) {
    const s = Math.hypot(i.vx, g * i.t - i.vy)
    out.answer = `x\\approx ${tex(i.x, 5)}\\ \\text{m},\\quad t\\approx ${tex(i.t, 5)}\\ \\text{s}`; out.store = `approx(${text(i.x, 15)})`
    out.say = `It flies ${say(i.x)} m, rises to ${say(i.top)} m, and lands after ${say(i.t)} seconds.`
    out.facts.push(fact('Highest point', `${say(i.top)} m after ${say(i.vy / g)} s`), fact('Speed at the ground', `${say(s)} m/s`), fact('Angle for the longest throw', `${say(best0)}°`, h0 ? 'Below 45° because the throw starts above the ground' : 'Always 45° from the ground'), fact('Longest throw', `${say(ideal(best0).x)} m`))
    if (deg !== 90) out.facts.push({ name: 'Path', value: '', tex: `y=${h0 ? `${tex(h0, 6)}+` : ''}${times(i.vy / i.vx, 6)}x-${tex(g / (2 * i.vx * i.vx), 6)}\\,x^2` })
    out.plots.push({ title: 'Path', xLabel: 'Distance in m', yLabel: 'Height in m', series: [line(`${say(deg)}°`, arc(i), 0), ...(Math.abs(best0 - deg) > 0.5 ? [{ ...line(`Longest throw, ${say(best0)}°`, arc(ideal(best0)), 1), look: 'other' as const }] : [])] })
    if (deg !== 90) out.graph = [`y = ${h0 ? `${text(h0, 12)} + ` : ''}${text(i.vy / i.vx, 12)}x - ${text(g / (2 * i.vx * i.vx), 12).replace(/e(.*)/, '*10^($1)')}x^2`]
    out.tables.push(table('Values', ['Time in s', 'Distance in m', 'Height in m'], Array.from({ length: 11 }, (_, k) => { const t = (i.t * k) / 10; return [t, i.vx * t, k === 10 ? 0 : h0 + i.vy * t - (g * t * t) / 2] })))
    return out
  }
  const q = real(deg)
  if (!q) throw new MathError('The body does not land within the time that was followed')
  const n = q.t.length - 1, end = q.u[n], T = q.t[n], p = track(f, q.u[0], T, 200), top = Math.max(...p.u.map(u => u[1]))
  let a = 0, b = 90
  for (let k = 0; k < 18; k++) { const s = a + 0.382 * (b - a), e = a + 0.618 * (b - a), x = (d: number) => { const w = real(d || 0.01, 1e-6); return w ? w.u[w.u.length - 1][0] : 0 }; if (x(s) < x(e)) a = s; else b = e }
  const best = (a + b) / 2, far = real(best)!
  out.answer = `x\\approx ${tex(end[0], 5)}\\ \\text{m},\\quad t\\approx ${tex(T, 5)}\\ \\text{s}`; out.store = `approx(${text(end[0], 15)})`
  out.say = `It flies ${say(end[0])} m and lands after ${say(T)} seconds.${i.x > 1e-9 ? ` Without air it would fly ${say(i.x)} m.` : ''}`
  out.facts.push(fact('Highest point', `${say(top)} m`), fact('Speed at the ground', `${say(Math.hypot(end[2], end[3]))} m/s`), fact('Angle for the longest throw', `${say(best, 3)}°`, 'Found by trying angles. It is smaller than without air.'), fact('Longest throw', `${say(far.u[far.u.length - 1][0])} m`))
  if (c) out.facts.push(fact('Final speed in a long fall', `${say(Math.sqrt((m * g) / c))} m/s`))
  out.plots.push({ title: 'Path', xLabel: 'Distance in m', yLabel: 'Height in m', series: [line('With air', p.u.map(u => [u[0], u[1]]), 0), { ...line('Without air', arc(i), 1), look: 'other' }] }, { title: 'Speed', xLabel: 'Time in seconds', yLabel: 'Speed in m/s', series: [line('With air', p.t.map((t, k) => [t, Math.hypot(p.u[k][2], p.u[k][3])]), 0)] })
  out.tables.push(table('Values', ['Time in s', 'Distance in m', 'Height in m', 'Speed in m/s'], rows(p, u => [u[0], calmed(u[1], top), Math.hypot(u[2], u[3])])))
  return out
}

// ------------------------------------------------------------ springs and pendulums

export const SWINGS = [
  pick('spring', 'Mass on a spring', 'The spring pulls back and the damper slows the mass down.'),
  pick('driven', 'Spring with a push', 'A force F cos(wt) pushes the mass. Near its own frequency the swings grow large.'),
  pick('pendulum', 'Pendulum', 'The full equation, also for large angles, where the time of one swing gets longer.'),
]
export function solveSwing(r: Reader): NumAnswer {
  const T = above(r, 'T', 'the time to show'), out = blank('')
  if (r.q.method === 'pendulum') {
    const L = above(r, 'L', 'the length'), g = above(r, 'g', 'gravity'), c = from0(r, 'c', 'the damping'), deg = r.value('a0', 'the angle at the start')
    if (Math.abs(deg) > 180) throw new MathError('The angle at the start must be from −180 to 180 degrees')
    const th = (deg * Math.PI) / 180, small = 2 * Math.PI * Math.sqrt(L / g)
    // The exact time of one swing, by the arithmetic-geometric mean
    let x = 1, y = Math.abs(Math.cos(th / 2))
    for (let k = 0; k < 40 && x - y > 1e-16; k++) [x, y] = [(x + y) / 2, Math.sqrt(x * y)]
    const period = Math.abs(deg) === 180 ? Infinity : small / x, p = track((_, u) => [u[1], (-g / L) * Math.sin(u[0]) - c * u[1]], [th, 0], T, 500), D = 180 / Math.PI, w = Math.sqrt(g / L)
    out.asked = `\\theta''=-\\frac{${tex(g)}}{${tex(L)}}\\sin\\theta${c ? `-${tex(c)}\\,\\theta'` : ''},\\quad \\theta(0)=${tex(deg)}^\\circ`
    out.answer = Number.isFinite(period) ? `T\\approx ${tex(period, 6)}\\ \\text{s}` : 'T=\\infty'; if (Number.isFinite(period)) out.store = `approx(${text(period, 15)})`
    out.say = !Number.isFinite(period) ? 'At exactly 180 degrees the pendulum stands on its head and does not move.' : `One full swing takes ${say(period, 5)} seconds${c ? ' at the start angle without damping' : ''}. The simple formula 2π√(L/g) gives ${say(small, 5)} seconds.`
    out.facts.push(fact('Small swings', `${say(small, 5)} s`, '2π√(L/g)'), ...(Number.isFinite(period) ? [fact('Difference', `${say(100 * (period / small - 1), 3)}%`)] : []), fact('Largest speed', `${say(Math.max(...p.u.map(u => Math.abs(u[1]))) * L)} m/s`))
    out.plots.push({ title: 'Angle over time', xLabel: 'Time in seconds', yLabel: 'Angle in degrees', series: [line('Pendulum', p.t.map((t, k) => [t, p.u[k][0] * D]), 0), ...(c ? [] : [{ ...line('Simple formula for small angles', p.t.map(t => [t, deg * Math.cos(w * t)] as [number, number]), 1), look: 'other' as const }])] }, { title: 'Angle and speed', xLabel: 'Angle in degrees', yLabel: 'Turning speed in degrees for each second', series: [line('Path', p.u.map(u => [u[0] * D, u[1] * D]), 0)], note: 'A closed loop means that the movement repeats.' })
    out.tables.push(table('Values', ['Time in s', 'Angle in degrees', 'Degrees for each second'], rows(p, u => [u[0] * D, u[1] * D])))
    return out
  }
  const m = above(r, 'm', 'the mass'), c = from0(r, 'c', 'the damping'), k = above(r, 'k', 'the stiffness'), x0 = r.value('x0', 'the start position'), v0 = r.value('v0', 'the start speed'), push = r.q.method === 'driven', F = push ? r.value('F', 'the force') : 0, w = push ? above(r, 'w', 'the frequency of the push') : 0
  const w0 = Math.sqrt(k / m), z = c / (2 * Math.sqrt(k * m)), wd = w0 * Math.sqrt(Math.max(0, 1 - z * z)), kind = z === 0 ? 'no damping' : Math.abs(z - 1) < 1e-12 ? 'critical damping' : z < 1 ? 'weak damping' : 'strong damping'
  const p = track((t, u) => [u[1], (F * Math.cos(w * t) - c * u[1] - k * u[0]) / m], [x0, v0], T, 500), pos = column(p, 0)
  out.asked = `${times(m)}x''${c ? `+${times(c)}x'` : ''}+${times(k)}x=${push ? `${times(F)}\\cos(${times(w)}t)` : '0'},\\quad x(0)=${tex(x0)},\\quad x'(0)=${tex(v0)}`
  out.facts.push(fact('Own frequency', `${say(w0)} rad/s`, '√(k/m)'), fact('Time of one swing', z < 1 ? `${say((2 * Math.PI) / wd)} s` : 'it does not swing'), fact('Damping ratio', z, `c / (2√(km)). Below 1 it swings, and above 1 it creeps back.`))
  if (!push) {
    const a = z * w0
    let f: string
    if (z < 1 && kind !== 'critical damping') { const B = (v0 + a * x0) / wd, R = Math.hypot(x0, B), ph = Math.atan2(B, x0); f = `${tex(R, 5)}\\,${a ? `e^{-${tex(a, 5)}t}` : ''}\\cos(${tex(wd, 5)}\\,t${ph ? `${ph > 0 ? '-' : '+'}${tex(Math.abs(ph), 5)}` : ''})` } else if (kind === 'critical damping') { const B = v0 + a * x0; f = `(${tex(x0, 5)}${B < 0 ? '-' : '+'}${tex(Math.abs(B), 5)}\\,t)\\,e^{-${tex(a, 5)}t}` } else { const s = w0 * Math.sqrt(z * z - 1), A = (v0 + (a + s) * x0) / (2 * s), B = x0 - A; f = `${tex(A, 5)}\\,e^{${tex(s - a, 5)}t}${B < 0 ? '-' : '+'}${tex(Math.abs(B), 5)}\\,e^{${tex(-s - a, 5)}t}` }
    out.answer = `x(t)=${f}`
    out.say = z === 0 ? `It swings forever, once every ${say((2 * Math.PI) / w0)} seconds.` : z < 1 && kind !== 'critical damping' ? `It swings with ${kind}, and each swing is ${say(100 * Math.exp((-2 * Math.PI * a) / wd), 3)}% as wide as the one before.` : kind === 'critical damping' ? 'It returns as fast as it can without swinging.' : 'It creeps back without swinging, because the damping is strong.'
    if (z > 0) out.facts.push(fact('Down to 2% after about', `${say(4 / (z < 1 ? a : a - w0 * Math.sqrt(z * z - 1)))} s`, 'Four times the slowest time constant'))
    out.plots.push({ title: 'Position over time', xLabel: 'Time in seconds', yLabel: 'Position x', series: [line('x(t)', pos, 0), ...(z > 0 && z < 1 && kind !== 'critical damping' ? ([1, -1] as const).map(s => ({ name: s > 0 ? 'Largest swing' : 'Largest swing, other side', points: p.t.map(t => [t, s * Math.hypot(x0, (v0 + a * x0) / wd) * Math.exp(-a * t)] as [number, number]), look: 'true' as const })) : [])] })
  } else {
    const amp = (q: number) => Math.abs(F) / Math.hypot(k - m * q * q, c * q), A = amp(w), ph = Math.atan2(c * w, k - m * w * w), peak = 1 - 2 * z * z > 0 ? w0 * Math.sqrt(1 - 2 * z * z) : 0, still = F / k
    out.answer = Number.isFinite(A) ? `x(t)\\to ${tex(A, 5)}\\cos(${tex(w, 5)}\\,t-${tex(ph, 5)})` : `x(t)\\approx ${tex(F / (2 * m * w0), 5)}\\,t\\sin(${tex(w0, 5)}\\,t)`
    out.say = !Number.isFinite(A) ? 'The push has exactly the own frequency and nothing damps it, so the swings grow without end. This is resonance.' : c ? `After the start has died away, it swings ${say(A)} to each side, which is ${say(A / Math.abs(still))} times as far as the same force would push it when it stands still.` : `Without damping, two swings lie on top of each other forever: its own, and the one of the push, which goes ${say(A)} to each side.`
    if (Number.isFinite(A)) out.facts.push(fact('Swing of the push', A), fact('Behind the push by', `${say((ph * 180) / Math.PI)}°`))
    out.facts.push(fact('Largest swings at', peak ? `${say(peak)} rad/s` : 'the slowest push', 'The resonance frequency'), ...(c && peak ? [fact('Largest swing there', amp(peak))] : []))
    const top = Math.max(2.5 * w0, 1.3 * w), roof = 12 * Math.abs(still)
    out.plots.push({ title: 'Position over time', xLabel: 'Time in seconds', yLabel: 'Position x', series: [line('x(t)', pos, 0), ...(Number.isFinite(A) ? [{ ...line('Steady swing', p.t.map(t => [t, Math.sign(F) * A * Math.cos(w * t - ph)] as [number, number]), 1), look: 'other' as const }] : [])] }, { title: 'How strongly each frequency swings', xLabel: 'Frequency of the push in rad/s', yLabel: 'Swing to each side', series: [line('Swing', Array.from({ length: 401 }, (_, i) => { const q = (top * i) / 400; return [q, amp(q) > roof ? NaN : amp(q)] as [number, number] }), 0), ...(A < roof ? [{ name: 'This push', points: [[w, A]] as [number, number][], look: 'main' as const, hue: 1, dots: true, line: false }] : [])] })
  }
  out.tables.push(table('Values', ['Time in s', 'Position', 'Speed'], rows(p)))
  return out
}
