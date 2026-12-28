import { MathError } from '../errors'
import { blank, type Reader, tex, text } from '../numerical/read'
import type { Rhs } from '../numerical/steppers'
import type { NumAnswer, Series } from '../numerical/types'
import { table } from '../integers/read'
import { above, column, crossing, fact, from0, level, line, pick, rows, say, track } from './change'

/** Epidemics, species that live together, tanks and medicine. */
export const SPREADS = [
  pick('sir', 'People get well and stay immune (SIR)', 'Healthy people catch it, are sick for some days, and are immune after that.'),
  pick('seir', 'With days before it spreads (SEIR)', 'Between catching it and passing it on there are some days, as with many viruses.'),
  pick('sirs', 'Immunity fades (SIRS)', 'After some time people can catch it again, so it can stay forever.'),
  pick('sis', 'No immunity (SIS)', 'People can catch it again at once, as with a cold.'),
]
/** The share that has caught it at the end, for the start share s: z = s (1 - e^(-R (z + i))). */
export function finalSize(R: number, s: number, i: number): number { let a = 0, b = s; for (let k = 0; k < 200; k++) { const z = (a + b) / 2; if (s * -Math.expm1(-R * (z + i)) > z) a = z; else b = z } return (a + b) / 2 }
export function solveSpread(r: Reader): NumAnswer {
  const m = r.q.method, N = above(r, 'N', 'the number of people'), I0 = above(r, 'I0', 'the number of sick people'), R0 = from0(r, 'R0', 'R₀'), D = above(r, 'D', 'the number of days sick'), share = from0(r, 'imm', 'the immune share'), T = above(r, 'T', 'the number of days'), E = m === 'seir' ? above(r, 'E', 'the days before it spreads') : 0, W = m === 'sirs' ? above(r, 'W', 'the days of immunity') : 0
  if (share > 100) throw new MathError('The immune share must be at most 100%')
  const immune = m === 'sis' ? 0 : (N * share) / 100, S0 = N - I0 - immune
  if (S0 < 0) throw new MathError('There are more sick and immune people than people')
  const g = 1 / D, b = R0 * g, a = E ? 1 / E : 0, w = W ? 1 / W : 0, names = m === 'seir' ? ['Healthy', 'Caught it, not yet infectious', 'Sick', 'Immune'] : m === 'sis' ? ['Healthy', 'Sick'] : ['Healthy', 'Sick', 'Immune'], at = m === 'seir' ? 2 : 1
  const f: Rhs = (_, u) => {
    const fresh = (b * u[0] * u[at]) / N
    return m === 'seir' ? [-fresh, fresh - a * u[1], a * u[1] - g * u[2], g * u[2]] : m === 'sis' ? [g * u[1] - fresh, fresh - g * u[1]] : [w * u[2] - fresh, fresh - g * u[1], g * u[1] - w * u[2]]
  }
  const p = track(f, m === 'seir' ? [S0, 0, I0, immune] : m === 'sis' ? [S0, I0] : [S0, I0, immune], T, 400), sick = column(p, at)
  let k = 0
  sick.forEach((q, i) => { if (q[1] > sick[k][1]) k = i })
  const Re = (R0 * S0) / N, out = blank(`${{ sir: "S'=-\\beta\\frac{SI}{N},\\;I'=\\beta\\frac{SI}{N}-\\gamma I,\\;R'=\\gamma I", seir: "S'=-\\beta\\frac{SI}{N},\\;E'=\\beta\\frac{SI}{N}-\\alpha E,\\;I'=\\alpha E-\\gamma I,\\;R'=\\gamma I", sirs: "S'=\\omega R-\\beta\\frac{SI}{N},\\;I'=\\beta\\frac{SI}{N}-\\gamma I,\\;R'=\\gamma I-\\omega R", sis: "S'=\\gamma I-\\beta\\frac{SI}{N},\\;I'=\\beta\\frac{SI}{N}-\\gamma I" }[m]}`)
  out.answer = `I_{\\max}\\approx ${tex(Math.round(sick[k][1]), 8)}\\ \\text{on day}\\ ${tex(sick[k][0], 4)}`; out.store = `approx(${text(sick[k][1], 15)})`
  const lasts = (m === 'sis' || m === 'sirs') && R0 > 1, stay = !lasts ? 0 : m === 'sis' ? N * (1 - 1 / R0) : (N * (1 - 1 / R0)) / (1 + W / D)
  out.say = lasts && k > 380 ? `It does not disappear. The number of sick people rises to about ${Math.round(stay).toLocaleString('en-US')}, which is ${say((100 * stay) / N, 3)}% of all, and stays there.` : Re <= 1 && !lasts ? `Each sick person infects ${say(Re, 3)} others at the start, so it dies out by itself.` : `At the worst moment, day ${say(sick[k][0], 3)}, about ${Math.round(sick[k][1]).toLocaleString('en-US')} people are sick at the same time, which is ${say((100 * sick[k][1]) / N, 3)}% of all.`
  out.facts.push(fact('Each sick person infects at the start', Re, 'R₀ times the share of people who can still catch it'), fact('β', b, 'Contacts of one sick person each day that would infect'), fact('γ', g, 'Share of the sick who get well each day'), ...(E ? [fact('α', a, 'Share who begin to spread it each day')] : []), ...(W ? [fact('ω', w, 'Share who lose their immunity each day')] : []))
  if (R0 > 1) out.facts.push(fact('Share that must be immune to stop it', `${say(100 * (1 - 1 / R0), 3)}%`, 'Herd immunity, 1 − 1/R₀'))
  if (lasts) { out.facts.push(fact('Sick in the long run', Math.round(stay), 'The number at which it settles')); if (k <= 380) out.notes.push(`It does not disappear. It settles near ${Math.round(stay).toLocaleString('en-US')} sick people.`) } else if (m !== 'sis' && m !== 'sirs') {
    const z = finalSize(R0, S0 / N, I0 / N)
    out.facts.push(fact('Catch it in the end', `${say(100 * z, 4)}% of all people`, 'From the final size equation, without the people who were sick at the start'))
    if (sick[sick.length - 1][1] > 0.001 * N && sick[sick.length - 1][1] > 0.02 * sick[k][1]) out.notes.push('It is not over at the end of the time that is shown. Use more days to see all of it.')
  }
  out.plots.push({ title: 'People over time', xLabel: 'Day', yLabel: 'Number of people', series: names.map((n, i) => line(n, column(p, i), [0, 1, 2, 3][m === 'seir' ? [0, 3, 1, 2][i] : i])) }, { title: 'Sick at the same time', xLabel: 'Day', yLabel: 'Number of people', area: true, series: [line('Sick', sick, 1), { name: 'Worst day', points: [sick[k]], look: 'main', hue: 1, dots: true, line: false }] })
  out.tables.push(table('Values', ['Day', ...names], rows(p, u => u.map(v => Math.round(v)))))
  out.notes.push('The model mixes all people evenly, so real epidemics differ from it. It is for learning and not a forecast.')
  return out
}

// ------------------------------------------------------------ species

export const SPECIES = [
  pick('hunt', 'Hunters and prey', 'The prey grows by itself, and the hunters live on it (Lotka-Volterra).'),
  pick('limit', 'Hunters and prey with limited food', 'The prey also has a limit K, so that the swings can calm down.'),
  pick('compete', 'Two species that compete', 'Both live on the same food. One can push the other out, or both can stay.'),
  pick('help', 'Two species that help each other', 'Each one raises the limit of the other, as bees and flowers do.'),
]
export function solveSpecies(r: Reader): NumAnswer {
  const m = r.q.method, T = above(r, 'T', 'the time to show'), x0 = from0(r, 'x0', 'the first number'), y0 = from0(r, 'y0', 'the second number'), hunt = m === 'hunt' || m === 'limit', out = blank('')
  let f: Rhs, names: [string, string], J: (x: number, y: number) => number[], rest: [number, number] | null
  if (hunt) {
    const a = above(r, 'a', 'the growth of the prey'), b = above(r, 'b', 'the hunting rate'), c = above(r, 'c', 'the death rate of the hunters'), d = above(r, 'd', 'the growth of the hunters per prey'), K = m === 'limit' ? above(r, 'K', 'the limit of the prey') : Infinity, q = a / K
    f = (_, u) => [a * u[0] - q * u[0] * u[0] - b * u[0] * u[1], d * u[0] * u[1] - c * u[1]]; names = ['Prey', 'Hunters']; J = (x, y) => [a - 2 * q * x - b * y, -b * x, d * y, d * x - c]
    const X = c / d, Y = (a - q * X) / b
    rest = Y > 0 ? [X, Y] : null
    out.asked = `x'=${tex(a)}x${m === 'limit' ? `\\left(1-\\frac{x}{${tex(K)}}\\right)` : ''}-${tex(b)}xy,\\quad y'=${tex(d)}xy-${tex(c)}y`
    if (!rest) out.say = `The prey can feed no hunters: they would need ${say(X)} prey, but the limit is ${say(K)}. The hunters die out.`
    else if (m === 'hunt') { out.say = 'Both numbers rise and fall again and again, and the hunters follow the prey a little later.'; out.facts.push(fact('Time of a small swing', (2 * Math.PI) / Math.sqrt(a * c), '2π/√(ac). Large swings take longer.')); const n = crossings(track(f, [x0, y0], T, 1500), X); if (n) out.facts.push(fact('Time of these swings', n, 'Measured on the curve')) }
  } else {
    const r1 = above(r, 'r1', 'the first growth rate'), r2 = above(r, 'r2', 'the second growth rate'), K1 = above(r, 'K1', 'the first limit'), K2 = above(r, 'K2', 'the second limit'), s = m === 'compete' ? 1 : -1, A = from0(r, 'p', 'the effect of the second on the first'), B = from0(r, 'q', 'the effect of the first on the second'), D = 1 - A * B
    f = (_, u) => [r1 * u[0] * (1 - (u[0] + s * A * u[1]) / K1), r2 * u[1] * (1 - (u[1] + s * B * u[0]) / K2)]; names = ['First species', 'Second species']; J = (x, y) => [r1 * (1 - (2 * x + s * A * y) / K1), (-r1 * s * A * x) / K1, (-r2 * s * B * y) / K2, r2 * (1 - (2 * y + s * B * x) / K2)]
    const X = (K1 - s * A * K2) / D, Y = (K2 - s * B * K1) / D
    rest = D && X > 0 && Y > 0 ? [X, Y] : null
    out.asked = `x'=${tex(r1)}x\\left(1-\\frac{x${s > 0 ? '+' : '-'}${tex(A)}y}{${tex(K1)}}\\right),\\quad y'=${tex(r2)}y\\left(1-\\frac{y${s > 0 ? '+' : '-'}${tex(B)}x}{${tex(K2)}}\\right)`
    if (s > 0) { const one = K1 > A * K2, two = K2 > B * K1; out.say = one && two ? 'Both species can live together, because each one limits itself more than the other.' : one ? 'The first species pushes the second one out, whatever the start is.' : two ? 'The second species pushes the first one out, whatever the start is.' : 'Only one of them stays, and the start decides which one.' } else out.say = D > 0 ? `Both do better together than alone: ${say(X)} instead of ${say(K1)}, and ${say(Y)} instead of ${say(K2)}.` : 'They help each other so much that this model grows without end, which no real species does.'
  }
  const p = track(f, [x0, y0], T, 600), end = p.u[p.u.length - 1], E = p.t[p.t.length - 1]
  if (p.why) out.warnings.push(`The curve stops at the time ${say(E)}, because the numbers grow without bound.`)
  if (rest) {
    const [A, B, C, D] = J(...rest), tr = A + D, det = A * D - B * C, big = Math.abs(A) + Math.abs(D) + 1e-300, kind = det < 0 ? 'unstable, a saddle' : Math.abs(tr) < 1e-12 * big ? 'a center, with swings around it that go on forever' : tr > 0 ? 'unstable' : tr * tr < 4 * det ? 'stable, reached in swings that get smaller' : 'stable, reached without swings'
    out.facts.unshift(fact('Both stay the same at', `${say(rest[0])} and ${say(rest[1])}`, 'The point where neither number changes'), fact('This point is', kind))
    if (m === 'limit') out.say = tr * tr < 4 * det ? `The swings get smaller, and the numbers settle at ${say(rest[0])} prey and ${say(rest[1])} hunters.` : `The numbers settle at ${say(rest[0])} prey and ${say(rest[1])} hunters.`
  }
  out.answer = rest ? `x^{*}=${tex(rest[0], 6)},\\quad y^{*}=${tex(rest[1], 6)}` : `x(${tex(E, 4)})\\approx ${tex(end[0], 5)},\\quad y(${tex(E, 4)})\\approx ${tex(end[1], 5)}`
  const dot = (n: string, q: [number, number], hue: number): Series => ({ name: n, points: [q], look: 'main', hue, dots: true, line: false })
  out.plots.push({ title: 'Numbers over time', xLabel: 'Time', yLabel: 'Number', series: names.map((n, i) => line(n, column(p, i), i)) }, { title: 'One against the other', xLabel: names[0], yLabel: names[1], series: [line('Path', p.u.map(u => [u[0], u[1]]), 0), dot('Start', [x0, y0], 1), ...(rest ? [dot('No change', rest, 2)] : [])] })
  out.tables.push(table('Values', ['Time', ...names], rows(p)))
  return out
}
/** The time between two upward passes of the first number through x. */
function crossings(p: { t: number[]; u: number[][] }, x: number): number | null {
  const at: number[] = []
  for (let i = 1; i < p.t.length; i++) if (p.u[i - 1][0] < x && p.u[i][0] >= x) at.push(p.t[i - 1] + ((p.t[i] - p.t[i - 1]) * (x - p.u[i - 1][0])) / (p.u[i][0] - p.u[i - 1][0]))
  return at.length > 1 ? (at[at.length - 1] - at[0]) / (at.length - 1) : null
}

// ------------------------------------------------------------ tanks and medicine

export const FLOWS = [
  pick('tank', 'Mixing in a tank', 'A solution flows in, is mixed at once, and flows out.'),
  pick('dose', 'Medicine again and again', 'The same dose at equal times, while the body removes a fixed share in each hour.'),
]
export function solveFlow(r: Reader): NumAnswer {
  if (r.q.method === 'dose') return dose(r)
  const V0 = above(r, 'V', 'the volume at the start'), qi = from0(r, 'in', 'the flow in'), ci = from0(r, 'ci', 'the concentration of the flow in'), qo = from0(r, 'out', 'the flow out'), s0 = from0(r, 's0', 'the amount at the start'), room = r.text('max') ? above(r, 'max', 'the size of the tank') : Infinity, asked = above(r, 'T', 'the time to show'), d = qi - qo
  if (V0 > room) throw new MathError('The volume at the start is larger than the tank')
  const ends = d > 0 ? (room - V0) / d : d < 0 ? -V0 / d : Infinity, T = Math.min(asked, ends), out = blank(`S'=${tex(qi)}\\cdot ${tex(ci)}-\\frac{${tex(qo)}\\,S}{V},\\quad V=${tex(V0)}${d ? `${d > 0 ? '+' : '-'}${tex(Math.abs(d))}t` : ''},\\quad S(0)=${tex(s0)}`)
  // The amount has a formula in both cases, so nothing has to be followed step by step
  const V = (t: number) => (d < 0 && t >= ends ? 0 : V0 + d * t), S = (t: number) => (d === 0 ? (qo ? ci * V0 + (s0 - ci * V0) * Math.exp((-qo * t) / V0) : s0) : ci * V(t) + (s0 - ci * V0) * (V(t) / V0) ** (-qo / d)), C = (t: number) => (d === 0 ? S(t) / V0 : ci + (s0 / V0 - ci) * Math.max(0, 1 + (d * Math.min(t, ends)) / V0) ** (-qo / d - 1))
  const P = (f: (t: number) => number): [number, number][] => Array.from({ length: 301 }, (_, i) => [(T * i) / 300, f((T * i) / 300)]), c = P(C), s = P(S)
  out.answer = `S(${tex(T, 5)})\\approx ${tex(S(T), 6)},\\quad c\\approx ${tex(C(T), 5)}`; out.store = `approx(${text(S(T), 15).replace(/e(.*)/, '*10^($1)')})`
  out.say = `${T < asked ? `The tank is ${d > 0 ? 'full' : 'empty'} after ${say(T)} units of time, and the model ends there. ` : ''}At the end it holds ${say(S(T))} units in a volume of ${say(V(T))}, with the concentration ${say(C(T))}.`
  out.facts.push(fact('Volume at the end', V(T)), fact('Concentration at the start', s0 / V0), fact('Concentration that it approaches', qi ? ci : 'none, nothing flows in'))
  if (!d && qo) { out.facts.push(fact('Half of the difference is gone after', (V0 / qo) * Math.LN2), fact('Time to replace the volume once', V0 / qo)); out.facts.push({ name: 'Formula', value: '', tex: `S(t)=${tex(ci * V0, 6)}${s0 >= ci * V0 ? '+' : '-'}${tex(Math.abs(s0 - ci * V0), 6)}\\,e^{-${tex(qo / V0, 6)}t}` }) }
  if (r.text('goal')) { const g = r.value('goal', 'the concentration to reach'), when = crossing(c, g); out.facts.unshift(fact(`Concentration ${say(g)} at`, when === null ? 'not reached in this time' : when)) }
  out.plots.push({ title: 'Amount in the tank', xLabel: 'Time', yLabel: 'Amount', series: [line('Amount', s, 0)] }, { title: 'Concentration', xLabel: 'Time', yLabel: 'Amount in each unit of volume', series: [line('Concentration', c, 0), ...(qi ? [level('Flow in', ci, 0, T)] : [])] })
  out.tables.push(table('Values', ['Time', 'Volume', 'Amount', 'Concentration'], Array.from({ length: 11 }, (_, i) => { const t = (T * i) / 10; return [t, V(t), S(t), C(t)] })))
  return out
}
function dose(r: Reader): NumAnswer {
  const D = above(r, 'dose', 'the dose'), V = above(r, 'vol', 'the volume'), h = above(r, 'half', 'the half-life'), tau = above(r, 'tau', 'the time between two doses'), n = r.whole('n', 'the number of doses', 1, 1000), part = above(r, 'f', 'the share that reaches the blood') / 100, abs = r.text('abs') ? from0(r, 'abs', 'the half-life of the uptake') : 0
  if (part > 1) throw new MathError('The share that reaches the blood is at most 100%')
  const k = Math.LN2 / h, ka = abs ? Math.LN2 / abs : 0, same = Math.abs(ka - k) < 1e-9 * k, C0 = (D * part) / V
  const one = (t: number) => (t < 0 ? 0 : !ka ? C0 * Math.exp(-k * t) : same ? C0 * k * t * Math.exp(-k * t) : ((C0 * ka) / (ka - k)) * (Math.exp(-k * t) - Math.exp(-ka * t)))
  // Sums of equal doses are geometric, so any number of them costs the same
  const sum = (q: number, t: number, m: number) => (Math.exp(-q * t) * (1 - Math.exp(-q * tau * m))) / (1 - Math.exp(-q * tau)), many = (t: number, m: number) => { if (m <= 0) return 0; const u = t - (m - 1) * tau; if (same) { let s = 0; for (let i = 0; i < m; i++) s += one(t - i * tau); return s } return !ka ? C0 * sum(k, u, m) : ((C0 * ka) / (ka - k)) * (sum(k, u, m) - sum(ka, u, m)) }
  const peak = (m: number) => { const base = (m - 1) * tau; if (!ka) return { t: base, c: many(base, m) }; let a = 0, b = tau; for (let i = 0; i < 80; i++) { const p = a + 0.382 * (b - a), q = a + 0.618 * (b - a); if (many(base + p, m) < many(base + q, m)) a = p; else b = q } return { t: base + (a + b) / 2, c: many(base + (a + b) / 2, m) } }
  const last = peak(n), low = many(n * tau, n), first = peak(1), long = Math.ceil(60 / (k * tau)) + 1, steady = peak(long), bottom = many(long * tau, long), mean = C0 / (k * tau), shown = Math.min(n, 40)
  const out = blank(`D=${tex(D)},\\quad V=${tex(V)},\\quad t_{1/2}=${tex(h)},\\quad \\tau=${tex(tau)}${part < 1 ? `,\\quad F=${tex(part)}` : ''}`)
  out.answer = `c_{\\max}\\approx ${tex(steady.c, 5)},\\quad c_{\\min}\\approx ${tex(bottom, 5)}`; out.store = `approx(${text(steady.c, 15).replace(/e(.*)/, '*10^($1)')})`
  out.say = `After many doses the concentration goes up and down between ${say(bottom)} and ${say(steady.c)}. It is within 10% of that after ${say(Math.log(10) / k)} hours.`
  out.facts.push(fact('Highest after the first dose', first.c), fact(`Highest after dose ${n}`, last.c), fact(`Lowest after dose ${n}`, low), fact('Average in the long run', mean, 'Dose divided by what is removed in the time between doses'), fact('Builds up to', `${say(1 / -Math.expm1(-k * tau), 4)} times one dose`, 'How much of the medicine is in the body right after a dose, in the long run'))
  const points: [number, number][] = [], m = Math.max(12, Math.round(480 / shown))
  for (let i = 0; i < shown; i++) for (let j = 0; j <= m; j++) { const t = i * tau + (tau * j) / m; points.push([t, many(t, i + 1)]) }
  const looks: Series[] = [line('Concentration', points, 0), level('Average in the long run', mean, 0, shown * tau)]
  const safe = r.text('lo') ? from0(r, 'lo', 'the lowest concentration that works') : null, risky = r.text('hi') ? above(r, 'hi', 'the highest safe concentration') : null
  if (safe !== null) { looks.push({ ...line('Lowest that works', [[0, safe], [shown * tau, safe]], 2), look: 'main' }); out.facts.push(fact('Works all the time in the long run', bottom >= safe ? 'yes' : 'no')) }
  if (risky !== null) { looks.push(line('Highest safe value', [[0, risky], [shown * tau, risky]], 1)); out.facts.push(fact('Stays below the highest safe value', steady.c <= risky ? 'yes' : 'no')) }
  out.plots.push({ title: 'Concentration over time', xLabel: 'Hours', yLabel: 'Concentration', series: looks, note: shown < n ? `The first ${shown} doses are shown.` : undefined })
  out.tables.push(table('Dose by dose', ['Dose', 'Given at hour', 'Highest', 'Lowest before the next'], Array.from({ length: Math.min(n, 30) }, (_, i) => [i + 1, i * tau, peak(i + 1).c, many((i + 1) * tau, i + 1)])))
  out.notes.push('This is a model with one compartment, for learning. It is not medical advice.')
  if (n > 30) out.notes.push('The table shows the first 30 doses.')
  return out
}
