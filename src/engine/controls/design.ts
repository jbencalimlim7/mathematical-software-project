import { cabs, cadd, cmul, type Z as P } from '../complex/plane'
import { compileC } from '../complex/plane'
import { MathError } from '../errors'
import { readInput, resolve } from '../evaluate'
import { table } from '../integers/read'
import { simplify } from '../simplify'
import { solveLqr } from '../special/control'
import { fact, line, pick, say } from '../model/change'
import { blank, Reader, split, tex } from '../numerical/read'
import type { NumAnswer } from '../numerical/types'
import { toLatex } from '../print'
import { ctrb, rankOf, read, readStates, rowsOf, statesTex } from './classic'
import { eigen, eye, flip, freq, fromStates, hold, horizon, inverse, lettered, loopPoles, madd, margins, mm, order, polyAdd, polyAt, polyMul, rootsOf, shapeOf, simulate, type SS, states, tf, type TF, verdict, worstGain, worstPhase } from './core'
import { bode, clean, cx, deg, form, list, map, marginFacts, matrix, NUM, poleTable, shapeFacts, stepOf, store, texOf, textOf, trace, VERDICTS } from './view'

// ------------------------------------------------------------ a loop with everything in it
export interface Loop { t: number[]; y: number[]; u: number[] }
/** Controller C and plant G step by step, with a load on the input of the plant, and with limits of the control. */
export function loopSim(pid: { kp: number; ki: number; kd: number; tf: number }, G: TF, r: (t: number) => number, d: (t: number) => number, time: number, lim: [number, number] = [-Infinity, Infinity], n = 6000): Loop {
  let h = time / n; if (G.delay) h = G.delay / Math.max(1, Math.round(G.delay / h)); const m = Math.min(40000, Math.round(time / h)), S = states({ ...G, delay: 0 }), k = S.A.length, { F, G: B } = hold(S.A, S.B, h), lag = Math.round(G.delay / h), line0: number[] = Array(lag + 1).fill(0), t: number[] = [], y: number[] = [], u: number[] = []; if (S.D[0][0]) throw new MathError('The plant must answer with at least a small lag: it needs more poles than zeros')
  let x = Array<number>(k).fill(0), I = 0, w = 0, last = NaN; const a = pid.tf > 0 ? Math.exp(-h / pid.tf) : 0
  for (let i = 0; i <= m; i++) {
    const at = i * h, out = S.C[0].reduce((s, c, j) => s + c * x[j], 0), e = r(at) - out; w = a * w + (Number.isNaN(last) ? (pid.tf > 0 ? e / pid.tf : 0) : ((1 - a) * (e - last)) / h); last = e
    const want = pid.kp * e + I + pid.kd * w, v = Math.min(lim[1], Math.max(lim[0], want)); if (v === want || (want > v) !== e * pid.ki > 0) I += pid.ki * e * h
    t.push(at); y.push(out); u.push(v); line0[i % (lag + 1)] = v; const go = i >= lag ? line0[(i - lag) % (lag + 1)] + d(at) : d(at); x = F.map((l, j) => l.reduce((s, c, q) => s + c * x[q], B[j][0] * go)); if (!x.every(q => Math.abs(q) < 1e14)) break
  }
  return { t, y, u }
}

// ------------------------------------------------------------ PID
const GROUP = ['By hand', 'From rules', 'From a goal']
export const PIDS = [pick('own', 'Your own Kp, Ki and Kd', 'Move the three numbers and watch the answer.', GROUP[0]), pick('zn1', 'Ziegler and Nichols, from the step', 'Uses the delay and the time constant of a simple model of the plant.', GROUP[1]), pick('zn2', 'Ziegler and Nichols, from the limit', 'Uses the gain at which the loop starts to swing, and the period of the swing.', GROUP[1]), pick('cohen', 'Cohen and Coon', 'From a simple model of the plant. Works for a longer delay.', GROUP[1]), pick('lambda', 'Internal model (lambda)', 'You choose the time constant of the loop. Calm, without much overshoot.', GROUP[1]), pick('margin', 'Phase margin at a frequency', 'Finds the numbers that give the wanted phase margin at the wanted frequency.', GROUP[2]), pick('best', 'Smallest error', 'Searches for the numbers with the smallest ∫ t|e| dt, with a limit for the sensitivity.', GROUP[2])]
export interface Pid { kp: number; ki: number; kd: number; tf: number }
export const pidTf = (c: Pid): TF => { const d = [1, c.tf]; if (!c.ki) return c.kd ? tf(polyAdd(d.map(v => v * c.kp), [0, c.kd]), d) : tf([c.kp], [1]); return tf(polyAdd(polyMul([c.ki, c.kp], d), [0, 0, c.kd]), polyMul([0, 1], d)) }
export const join = (C: TF, G: TF): TF => { let n = polyMul(C.n, G.n), d = polyMul(C.d, G.d); while (n.length > 1 && d.length > 1 && n[0] === 0 && d[0] === 0) { n = n.slice(1); d = d.slice(1) } return tf(n, d, G.T, C.delay + G.delay) }
/** K e^(−Ls)/(Ts + 1), from the times at which the step answer has 28.3% and 63.2% of its end. */
export function simple(G: TF): { K: number; T: number; L: number } {
  const p = rootsOf(G).poles; if (verdict(p, 0) !== 'stable') throw new MathError('This rule needs a plant that settles by itself. Use the rule from the limit, a phase margin, or your own numbers.')
  const K = G.n[0] / G.d[0]; if (!K) throw new MathError('The plant has the gain 0 for a constant input, so it cannot be held at a value'); const time = horizon(p, G.delay), n = 8000, y = simulate(G, Array(n + 1).fill(1), time / n), at = (v: number) => { const i = y.findIndex(q => q / K >= v); return i < 1 ? 0 : ((i - 1 + (v * K - y[i - 1]) / (y[i] - y[i - 1])) * time) / n }, a = at(0.283), b = at(0.632), T = 1.5 * (b - a); return { K, T, L: Math.max(0, b - T) }
}
type Kind = 'p' | 'pi' | 'pid'
const only = (k: Kind, kp: number, ti: number, td: number, N: number): Pid => ({ kp, ki: k === 'p' ? 0 : kp / ti, kd: k === 'pid' ? kp * td : 0, tf: k === 'pid' ? td / N : 0 })
export function tune(method: string, kind: Kind, G: TF, N: number, want: { lambda?: number; pm?: number; w?: number } = {}): { c: Pid; how: string; facts: NumAnswer['facts'] } {
  if (method === 'zn2') {
    const m = margins(G), q = m.phase.filter(p => p.gm > 0).sort((a, b) => a.gm - b.gm)[0]; if (!q) throw new MathError('This loop never starts to swing, so the rule from the limit does not work here'); const Ku = q.gm, Tu = (2 * Math.PI) / q.w
    const c = kind === 'p' ? only(kind, 0.5 * Ku, 1, 0, N) : kind === 'pi' ? only(kind, 0.45 * Ku, Tu / 1.2, 0, N) : only(kind, 0.6 * Ku, Tu / 2, Tu / 8, N); return { c, how: 'The rule of Ziegler and Nichols from the limit aims at a quarter of the swing after each turn, so the overshoot is large.', facts: [fact('Gain at the limit Ku', say(Ku, 5)), fact('Period of the swing Tu', `${say(Tu, 5)} s`)] }
  }
  if (method === 'margin') {
    const w = want.w!, pm = want.pm!, g = freq(G, w), k = cabs(g), at = (Math.atan2(g[1], g[0]) * 180) / Math.PI; let f = pm - 180 - at; f = ((((f + 180) % 360) + 360) % 360) - 180; const t = Math.tan((f * Math.PI) / 180), kp = Math.cos((f * Math.PI) / 180) / k
    if (kind === 'p') { if (Math.abs(f) > 1) throw new MathError(`With P alone the phase margin at this frequency is ${say(180 + (at > 0 ? at - 360 : at))}°. Choose PI or PID.`); return { c: only(kind, 1 / k, 1, 0, N), how: 'The gain makes the size 1 at the wanted frequency.', facts: [] } }
    if (kind === 'pi') { if (!(f < -0.01 && f > -89.9)) throw new MathError(f >= 0 ? `PI can only lower the angle, but ${say(f)}° more ${f === 1 ? 'is' : 'are'} needed here. Choose PID, a lower frequency or a smaller margin.` : 'PI cannot lower the angle by that much. Choose a higher frequency.'); return { c: only(kind, kp, 1 / (w * Math.tan((-f * Math.PI) / 180)), 0, N), how: 'The angle of the controller fills what is missing at the wanted frequency.', facts: [fact('Angle from the controller', deg(f))] } }
    if (!(Math.abs(f) < 88)) throw new MathError(`The controller would have to turn the angle by ${say(f)}°. PID can do less than 90°. Choose a lower frequency.`)
    // The filter of the slope costs a part of the angle, so its effect is included
    let td = 0, ti = 0, kk = kp, turn = t; for (let i = 0; i < 60; i++) { const x = (turn + Math.sqrt(turn * turn + 1)) / 2; td = x / w; ti = 4 * td; const c = freq(pidTf(only('pid', 1, ti, td, N)), w), a = (Math.atan2(c[1], c[0]) * 180) / Math.PI, off = f - a; kk = 1 / (k * cabs(c)); if (Math.abs(off) < 1e-10) break; const o = Math.atan(turn) + (off * Math.PI) / 180; if (Math.abs(o) > 1.55) throw new MathError('The filter of the slope takes too much of the angle. Use a larger filter number or a lower frequency.'); turn = Math.tan(o) }
    return { c: only('pid', kk, ti, td, N), how: 'The integral time is 4 times the derivative time, and the angle of the controller fills what is missing at the wanted frequency.', facts: [fact('Angle from the controller', deg(f))] }
  }
  const { K, T, L } = simple(G), l = Math.max(L, 1e-9), facts = [form('Simple model of the plant', `\\frac{${L ? `${Math.abs(K - 1) < 1e-9 ? '' : `${tex(K, 5)}\\,`}e^{-${tex(L, 4)}s}` : tex(K, 5)}}{${tex(T, 5)}s+1}`)], a = l / T
  if (method !== 'lambda' && L < T / 200) throw new MathError('The plant has almost no delay, so this rule asks for an endless gain. Use the lambda rule, a phase margin or the smallest error.')
  if (method === 'zn1') { const c = kind === 'p' ? only(kind, T / (K * l), 1, 0, N) : kind === 'pi' ? only(kind, (0.9 * T) / (K * l), l / 0.3, 0, N) : only(kind, (1.2 * T) / (K * l), 2 * l, l / 2, N); return { c, how: 'The rule of Ziegler and Nichols from the step is quick, and usually swings a lot.', facts } }
  if (method === 'cohen') { const c = kind === 'p' ? only(kind, (1 / K / a) * (1 + a / 3), 1, 0, N) : kind === 'pi' ? only(kind, (1 / K / a) * (0.9 + a / 12), (l * (30 + 3 * a)) / (9 + 20 * a), 0, N) : only(kind, (1 / K / a) * (4 / 3 + a / 4), (l * (32 + 6 * a)) / (13 + 8 * a), (4 * l) / (11 + 2 * a), N); return { c, how: 'The rule of Cohen and Coon takes the ratio of delay and time constant into account.', facts } }
  const lam = want.lambda ?? Math.max(T / 3, L); if (kind === 'p') throw new MathError('The lambda rule gives PI or PID, not P alone'); facts.push(fact('Time constant of the loop λ', `${say(lam)} s`)); return { c: kind === 'pi' ? only(kind, T / (K * (lam + L)), T, 0, N) : only(kind, (T + L / 2) / (K * (lam + L / 2)), T + L / 2, (T * L) / (2 * T + L), N), how: 'The zeros of the controller cancel the slow pole of the simple model.', facts }
}
const peakS = (L: TF, m = margins(L)) => Math.max(...m.L.map(q => 1 / Math.hypot(1 + q[0], q[1])))
function best(kind: Kind, G: TF, N: number): Pid {
  const p = rootsOf(G), first: Pid[] = []; for (const way of ['lambda', 'zn2', 'zn1']) try { first.push(tune(way, kind === 'p' && way === 'lambda' ? 'pi' : kind, G, N).c) } catch { /* the next rule */ }
  const w = Math.max(1e-3, ...[...p.poles].map(cabs)), k0 = 1 / Math.max(1e-9, cabs(freq(G, w))); for (const s of [0.1, 0.5, 2]) first.push(only(kind, s * k0, 4 / w, 1 / w, N))
  const g = p.poles.filter(q => cabs(q) > 1e-9).map(q => 1 / cabs(q)), T = Math.min(...[G.delay ? 40 * G.delay : Infinity, g.length ? 12 * Math.max(...g) : 20 / w]), get = (v: number[]): Pid => { const [a, b, c] = v.map(Math.exp); return { kp: a, ki: kind === 'p' ? 0 : a / b, kd: kind === 'pid' ? a * c : 0, tf: kind === 'pid' ? c / N : 0 } }
  const cost = (v: number[]) => { const c = get(v), L = join(pidTf(c), G); try { if (verdict(loopPoles(L), 0) !== 'stable') return 1e12 } catch { return 1e12 } const S = peakS(L), run = loopSim(c, G, () => 1, () => 0, T, undefined, 500); if (run.t[run.t.length - 1] < T * 0.99) return 1e12; let s = 0; for (let i = 1; i < run.t.length; i++) s += run.t[i] * Math.abs(1 - run.y[i]) * (run.t[i] - run.t[i - 1]); return (s / (T * T)) * (1 + 50 * Math.max(0, S - 1.8)) }
  const n = kind === 'p' ? 1 : kind === 'pi' ? 2 : 3, to = (c: Pid) => [Math.log(Math.abs(c.kp)), Math.log(c.ki ? Math.abs(c.kp / c.ki) : 1), Math.log(c.kd ? Math.abs(c.kd / c.kp) : 1 / w)].slice(0, 3), start = first.map(to).map(v => ({ v, c: cost(v) })).sort((a, b) => a.c - b.c)[0]
  if (!(start.c < 1e12)) throw new MathError('No starting point was found that makes this loop stable. Try your own numbers or a phase margin.')
  let pts = [start, ...Array.from({ length: n }, (_, i) => { const v = start.v.map((q, j) => (i === j ? q + 0.4 : q)); return { v, c: cost(v) } })]
  for (let i = 0; i < 90 * n && Math.max(...pts.map(q => q.c)) - Math.min(...pts.map(q => q.c)) > 1e-9; i++) { pts.sort((a, b) => a.c - b.c); const mid = start.v.map((_, j) => pts.slice(0, n).reduce((s, q) => s + q.v[j], 0) / n), last = pts[n], go = (f: number) => { const v = mid.map((q, j) => q + f * (last.v[j] - q)); return { v, c: cost(v) } }, a = go(-1); if (a.c < pts[0].c) { const b = go(-2); pts[n] = b.c < a.c ? b : a } else if (a.c < pts[n - 1].c) pts[n] = a; else { const b = go(a.c < last.c ? -0.5 : 0.5); if (b.c < last.c) pts[n] = b; else pts = pts.map((q, j) => { if (!j) return q; const v = q.v.map((z, i) => (z + pts[0].v[i]) / 2); return { v, c: cost(v) } }) } }
  return get(pts.sort((a, b) => a.c - b.c)[0].v)
}
const pidTex = (c: Pid) => { const l = [tex(c.kp, 5)]; if (c.ki) l.push(`\\frac{${tex(c.ki, 5)}}{s}`); if (c.kd) l.push(c.tf ? `\\frac{${c.kd === 1 ? '' : `${tex(c.kd, 5)}\\,`}s}{${c.tf === 1 ? '' : tex(c.tf, 4)}s+1}` : `${c.kd === 1 ? '' : `${tex(c.kd, 5)}\\,`}s`); return l.join('+').replace(/\+-/g, '-').replace(/\+\\frac\{-/g, '-\\frac{') }
export function solvePid(r: Reader): NumAnswer {
  const m = r.q.method, { g: G, raw } = read(r, 'G', 'the plant G', 0), a = blank(`G(s)=${toLatex(raw)}`), kind = r.q.kind as Kind, N = r.text('N') ? r.value('N', 'the filter number') : 10; if (!(N > 0)) throw new MathError('The filter number must be above 0'); if (G.n.length >= G.d.length) throw new MathError('The plant must have more poles than zeros')
  let c: Pid, how = ''
  if (m === 'own') { const kp = r.value('Kp', 'Kp'), ki = r.value('Ki', 'Ki'), kd = r.value('Kd', 'Kd'); c = { kp, ki, kd, tf: kd && kp ? Math.abs(kd / kp) / N : kd ? 1 / N : 0 }; if (!kp && !ki && !kd) throw new MathError('At least one of the three numbers must not be 0') }
  else if (m === 'best') { c = best(kind, G, N); how = 'The numbers come from a search, with the highest sensitivity kept near 1.8 or below.' }
  else { const t = tune(m, kind, G, N, { lambda: r.text('lambda') ? r.value('lambda', 'λ') : undefined, pm: m === 'margin' ? r.value('pm', 'the phase margin') : 0, w: m === 'margin' ? r.value('w', 'the frequency') : 0 }); c = t.c; how = t.how; a.facts.push(...t.facts) }
  const C = pidTf(c), L = join(C, G), s = stepOf(L), M = margins(L), Ti = c.ki ? c.kp / c.ki : 0, Td = c.kp ? c.kd / c.kp : 0, names = [`K_p=${tex(c.kp, 5)}`, ...(c.ki ? [`K_i=${tex(c.ki, 5)}`] : []), ...(c.kd ? [`K_d=${tex(c.kd, 5)}`] : [])]
  a.answer = names.join(',\\quad '); a.store = `[${[c.kp, c.ki, c.kd].map(v => +v.toPrecision(12)).join(', ')}]`; a.ok = s.stable; a.say = `${s.stable ? s.shape ? `The loop is stable${s.shape.settle !== null ? ` and settles after about ${say(s.shape.settle, 3)} s` : ''}${s.shape.over > 5e-5 ? `, with ${say(s.shape.over * 100, 3)}% overshoot` : ''}.` : 'The loop is stable.' : `The loop is ${VERDICTS[verdict(loopPoles(L), 0)]} with these numbers.`}${how ? ` ${how}` : ''}`
  a.facts.unshift(form('Controller C(s)', pidTex(c))); if (Ti || Td) a.facts.push(fact('As times', [Ti ? `Ti = ${say(Ti)} s` : '', Td ? `Td = ${say(Td)} s` : ''].filter(Boolean).join(', '))); if (c.tf) a.facts.push(fact('Filter of the slope', `${say(c.tf)} s`, 'A pure slope would make every small noise large, so it is smoothed with this time constant.'))
  if (s.shape) a.facts.push(...shapeFacts(s.shape)); a.facts.push(...marginFacts(M)); if (s.stable) a.facts.push(fact('Highest sensitivity Ms', say(peakS(L, M)), 'Values from 1.2 to 2 are usual. A smaller value is more robust.'))
  const time = s.stable ? s.time : Math.min(s.time, horizon(rootsOf(G).poles, G.delay)), low = r.text('lo') ? r.value('lo', 'the lowest control') : -Infinity, high = r.text('hi') ? r.value('hi', 'the highest control') : Infinity, bound = low > -Infinity || high < Infinity; if (low >= high) throw new MathError('The lowest control must be below the highest')
  const plain = stepOf(G, time), sim = loopSim(c, G, () => 1, () => 0, time, [low, high]), load = loopSim(c, G, () => 0, () => 1, time), few = (q: number[]): [number, number][] => { const k = Math.ceil(q.length / 800); return q.flatMap((v, i) => (i % k ? [] : [[sim.t[i], v] as [number, number]])) }
  a.plots.push({ title: 'Answer to a step of the wanted value', xLabel: 't (s)', series: [trace('with this controller', s.run, 0), ...(plain.stable ? [trace('feedback only, C = 1', plain.run, 1)] : []), ...(bound ? [line('with the limits', few(sim.y), 2)] : []), { name: 'wanted', points: [[0, 1], [time, 1]], look: 'true' }] })
  const cut = Math.max(2, Math.round(sim.u.length * 0.002)), top = [...sim.u.slice(cut)].map(Math.abs).reduce((x, y) => Math.max(x, y), 0); a.plots.push({ title: 'Control u', xLabel: 't (s)', series: [line('u', few(sim.u).filter(q => Math.abs(q[1]) <= top * 4 || bound), 0)] }); a.facts.push(fact('Highest control', say(Math.max(...sim.u.map(Math.abs)))))
  if (load.t.length === sim.t.length) a.plots.push({ title: 'Answer to a load step on the plant', xLabel: 't (s)', series: [line('y', few(load.y), 0)] })
  if (bound) a.notes.push('With the limits, the integral stops adding up while the control is at a limit (anti-windup).')
  if (m !== 'own') { const rows: (string | number)[][] = []; for (const [id, name] of [['zn1', 'Ziegler and Nichols, step'], ['zn2', 'Ziegler and Nichols, limit'], ['cohen', 'Cohen and Coon'], ['lambda', 'Lambda']]) { try { const t = tune(id, kind, G, N).c, q = stepOf(join(pidTf(t), G)); rows.push([name, say(t.kp), say(t.ki), say(t.kd), q.shape ? `${say(q.shape.over * 100, 3)}%` : 'unstable', q.shape?.settle != null ? say(q.shape.settle, 3) : '–', q.stable ? say(peakS(join(pidTf(t), G)), 3) : '–']) } catch (e) { if (!(e instanceof MathError)) throw e } } if (rows.length > 1) a.tables.push(table('The rules compared', ['Rule', 'Kp', 'Ki', 'Kd', 'Overshoot', 'Settling time (s)', 'Ms'], rows)) }
  a.proof = NUM; return a
}

// ------------------------------------------------------------ lead and lag
export const LEADS = [pick('lead', 'Lead', 'Adds angle where the size is 1. The loop becomes faster and swings less.'), pick('lag', 'Lag', 'Lowers the size at high frequencies. The error that stays becomes smaller, and the loop slower.'), pick('both', 'Lead and lag', 'Lead gives the angle at a frequency you choose, and lag sets the size there.'), pick('own', 'Your own controller C(s)', 'Compares the loop with and without your controller.')]
export function solveLead(r: Reader): NumAnswer {
  const m = r.q.method, { g: G, raw } = read(r, 'G', 'the plant G', 0), a = blank(`G(s)=${toLatex(raw)}`); let C: TF, base = G, K = 1
  if (m === 'own') { const q = read(r, 'C', 'the controller C', 0); C = q.g; a.asked += `,\\quad C(s)=${toLatex(q.raw)}` } else {
    const pm = r.value('pm', 'the phase margin'); if (!(pm > 0 && pm < 90)) throw new MathError('The phase margin must lie between 0° and 90°')
    if (r.text('kv')) { const kv = r.value('kv', 'the error constant'), i = G.d.findIndex(c => c !== 0), c = G.n[0] / G.d[i]; if (!(kv > 0) || !c) throw new MathError('The error constant must be above 0'); K = kv / c; a.facts.push(fact('Gain for the error constant', say(K, 5), i ? 'The error constant is the limit of s^n L(s) at 0.' : 'The error constant is L(0).')) } else if (r.text('K')) K = r.value('K', 'the gain'); if (!(K > 0)) throw new MathError('The gain must be above 0')
    base = tf(G.n.map(v => K * v), G.d, 0, G.delay); const M = margins(base), sizes = M.L.map(cabs), ang = M.angle.map(v => (v * 180) / Math.PI), where = (f: (i: number) => number) => { for (let i = 1; i < M.grid.length; i++) if (f(i - 1) >= 0 && f(i) < 0) { const x = f(i - 1), y = f(i); return M.grid[i - 1] * (M.grid[i] / M.grid[i - 1]) ** (x / (x - y)) } return NaN }, old = worstPhase(M)
    if (old && old.pm >= pm && m !== 'both') a.notes.push('The loop has this phase margin already, so the controller could be left out.')
    if (m === 'lead') {
      let bestC: TF | null = null
      for (let extra = 0; extra <= 60; extra += 0.5) { const need = Math.min(75, Math.max(1, pm - (old?.pm ?? 0) + extra)), sn = Math.sin((need * Math.PI) / 180), al = (1 - sn) / (1 + sn), w = where(i => sizes[i] - Math.sqrt(al)); if (!Number.isFinite(w)) break; const T = 1 / (w * Math.sqrt(al)), c = tf([K, K * T], [1, al * T]), q = worstPhase(margins(join(c, G))); if (q && q.pm >= pm - 1e-6) { bestC = c; a.facts.push(fact('Angle that the lead adds', deg(need)), fact('Zero and pole', `${say(-1 / T)} and ${say(-1 / (al * T))}`)); break } if (need === 75) break }
      if (!bestC) throw new MathError('One lead cannot give this phase margin here, because the angle falls too fast. Try a smaller margin, a lower gain, or lead and lag.'); C = bestC
    } else {
      let w: number, lead: TF = tf([1], [1])
      if (m === 'both') { w = r.value('w', 'the frequency'); if (!(w > 0)) throw new MathError('The frequency must be above 0'); const g = freq(base, w), at = (Math.atan2(g[1], g[0]) * 180) / Math.PI; let need = pm + 5.8 - 180 - at; need = ((((need + 180) % 360) + 360) % 360) - 180; if (need > 75) throw new MathError(`At this frequency ${say(need)}° are missing. One lead gives at most about 75°. Choose a lower frequency.`); if (need > 0) { const sn = Math.sin((need * Math.PI) / 180), al = (1 - sn) / (1 + sn), T = 1 / (w * Math.sqrt(al)); lead = tf([1, T], [1, al * T]); a.facts.push(fact('Angle that the lead adds', deg(need))) } else a.notes.push('The angle is large enough at this frequency, so only the lag is used.') }
      else { w = where(i => ang[i] - (-180 + pm + 5.8)); if (!Number.isFinite(w)) throw new MathError('No frequency has enough angle for this phase margin. Use a lead.') }
      const b = cabs(freq(join(lead, base), w)); if (b < 1 && m === 'both') { C = tf(lead.n.map(v => (v * K) / b), lead.d); a.notes.push(`The size is below 1 at this frequency, so the gain is raised by the factor ${say(1 / b)} in place of a lag.`) } else if (b <= 1) throw new MathError('The size is already below 1 there, so a lag is not needed') ; else { const z = w / 10; C = join(tf([K, K / z], [1, b / z]), lead); a.facts.push(fact('Zero and pole of the lag', `${say(-z)} and ${say(-z / b)}`)) }
      a.facts.push(fact('Frequency where the size becomes 1', `${say(w)} rad/s`))
    }
  }
  const L = join(C, G), M0 = margins(base), M1 = margins(L), s0 = stepOf(base), s1 = stepOf(L), show = clean(C), end = s1.stable ? s1.time : s0.time; a.answer = `C(s)=${texOf(show)}`; a.store = textOf(show); a.ok = s1.stable
  const row = (n: string, M: typeof M0, s: typeof s0) => { const p = worstPhase(M), g = worstGain(M); return [n, p ? `${say(p.pm)}°` : '∞', g ? `${say(20 * Math.log10(g.gm))} dB` : '∞', p ? say(p.w) : '–', s.shape ? `${say(s.shape.over * 100, 3)}%` : 'unstable', s.shape?.settle != null ? say(s.shape.settle, 3) : '–'] }, p0 = worstPhase(M0), p1 = worstPhase(M1)
  a.say = `The phase margin changes from ${p0 ? deg(p0.pm) : 'no limit'} to ${p1 ? deg(p1.pm) : 'no limit'}. The loop with this controller is ${VERDICTS[verdict(loopPoles(L), 0)]}.`; a.facts.push(...marginFacts(M1)); if (s1.shape) a.facts.push(...shapeFacts(s1.shape))
  const wo = m === 'own' ? 'without C' : 'gain only'; a.tables.push(table('Before and after', ['Loop', 'Phase margin', 'Gain margin', 'Size 1 at (rad/s)', 'Overshoot', 'Settling time (s)'], [row(wo, M0, s0), row('with C', M1, s1)]))
  a.plots.push(...bode([{ name: 'with C', m: M1, hue: 0 }, { name: wo, m: M0, hue: 1 }], M1.grid[0] * 100, M1.grid[M1.grid.length - 1] / 100)); const second = s0.stable ? stepOf(base, end) : null; a.plots.push({ title: 'Answer to a step', xLabel: 't (s)', series: [trace('with C', s1.stable ? s1.run : stepOf(L, end).run, 0), ...(second ? [trace(wo, second.run, 1)] : [])] }); a.proof = NUM; return a
}

// ------------------------------------------------------------ states
export const SPACES = [pick('place', 'State feedback, by choosing poles', 'u = −K x + N r puts the poles where you want them.'), pick('observer', 'Observer', 'Estimates all states from the output, with poles you choose.'), pick('joint', 'Feedback from an observer', 'The control uses the estimate. Both parts can be designed alone.'), pick('lqr', 'Smallest cost (LQR)', 'The K that makes the integral of xᵀQx + uᵀRu smallest.')]
/** Poles from a list. A pole with an imaginary part needs its mirror image. */
export function readPoles(r: Reader, k: string, n: number): P[] {
  const p = split(r.text(k)).map((t): P => { const e = simplify(resolve(readInput(t, r.scope), r.scope)), z = compileC(e, 'zz')([0, 0]); if (!Number.isFinite(z[0]) || !Number.isFinite(z[1])) throw new MathError(`"${t}" is not a pole`); return [z[0], z[1]] }); if (p.length !== n) throw new MathError(`Give ${n} pole${n > 1 ? 's' : ''} here, one for each state`)
  const left = p.filter(q => Math.abs(q[1]) > 1e-12); for (const q of left) if (left.filter(w => Math.abs(w[0] - q[0]) < 1e-9 && Math.abs(w[1] - q[1]) < 1e-9).length !== left.filter(w => Math.abs(w[0] - q[0]) < 1e-9 && Math.abs(w[1] + q[1]) < 1e-9).length) throw new MathError(`The pole ${cx(q)} needs its mirror image ${cx([q[0], -q[1]])}`); return p
}
export const fromRoots = (p: P[]): number[] => { let c: P[] = [[1, 0]]; for (const q of p) { const o: P[] = Array.from({ length: c.length + 1 }, () => [0, 0]); c.forEach((v, i) => { o[i + 1] = cadd(o[i + 1], v); o[i] = cadd(o[i], cmul(v, [-q[0], -q[1]])) }); c = o } return c.map(v => v[0]) }
/** K with the poles of A − B K at the given places, after Ackermann. Several inputs are first joined into one. */
export function place(A: number[][], B: number[][], p: P[]): number[][] {
  const n = A.length, m = B[0].length, want = fromRoots(p), tries = m === 1 ? [[1]] : [...Array.from({ length: m }, (_, i) => Array.from({ length: m }, (_, j) => (i === j ? 1 : 0))), Array(m).fill(1), ...Array.from({ length: 8 }, (_, i) => Array.from({ length: m }, (_, j) => Math.cos(1 + i * 1.7 + j * 2.3)))]
  let hit: { k: number[]; g: number[]; size: number } | null = null
  for (const g of tries) { const b = B.map(l => [l.reduce((s, v, j) => s + v * g[j], 0)]), W = ctrb(A, b); if (rankOf(W) < n) continue; let I: number[][]; try { I = inverse(W) } catch { continue } let F = eye(n, want[n]); for (let i = n - 1; i >= 0; i--) F = madd(mm(F, A), eye(n), want[i]); const k = mm([I[n - 1]], F)[0], size = Math.hypot(...k) * Math.hypot(...g); if (!hit || size < hit.size) hit = { k, g, size } }
  if (!hit) throw new MathError(rankOf(ctrb(A, B)) < n ? 'This system is not controllable, so its poles cannot all be moved' : 'No single mix of the inputs reaches all states. Change one entry of A slightly, or use the smallest cost (LQR).'); return hit.g.map(g => hit!.k.map(k => g * k))
}
/** Follows x′ = A x + B u with a constant u, or the same in steps. */
export function follow(A: number[][], B: number[][], u: number[], x0: number[], h: number, n: number, T: number): number[][] { const q = T ? { F: A, G: B } : hold(A, B, h), out = [x0]; for (let i = 0; i < n; i++) { const x = out[i]; out.push(q.F.map((l, j) => l.reduce((s, v, k) => s + v * x[k], q.G[j].reduce((s, v, k) => s + v * u[k], 0)))) } return out }
export const startOf = (r: Reader, n: number, or = 0): number[] => { if (!r.text('x0')) return Array(n).fill(or); const x = split(r.text('x0')).map(t => r.constant(readInput(t, r.scope), 'the start')); if (x.length !== n) throw new MathError(`The start needs ${n} numbers`, 'dimension'); return x }
const sub = (i: number) => String(i).replace(/\d/g, d => '₀₁₂₃₄₅₆₇₈₉'[+d])
export function solveSpace(r: Reader): NumAnswer {
  const m = r.q.method; if (m === 'lqr') { const T = r.q.time === 'z', S = readStates(r, T ? 1 : 0), one = (k: string, n: number) => (r.text(k) ? r.text(k) : eye(n).map(l => l.join(' ')).join('\n')), q = new Reader({ method: T ? 'disc' : 'cont', A: S.A.map(l => l.join(' ')).join('\n'), B: S.B.map(l => l.join(' ')).join('\n'), Q: one('Q', S.A.length), R: one('R', S.B[0].length), x0: r.text('x0') }, r.scope), a = solveLqr(q), K = q.text('A') ? a.store : ''; void K; return a }
  const T = r.q.time === 'z' ? r.value('T', 'the sampling time') : 0; if (r.q.time === 'z' && !(T > 0)) throw new MathError('The sampling time must be above 0'); const S = readStates(r, T), n = S.A.length, a = blank(statesTex(S)), slow = (p: P[]) => p.some(q => (T ? cabs(q) >= 1 : q[0] >= 0))
  const feed = m !== 'observer', see = m !== 'place', pk = feed ? readPoles(r, 'poles', n) : [], pl = see ? readPoles(r, 'fast', n) : []; for (const p of [pk, pl]) if (slow(p)) a.warnings.push(`A chosen pole ${T ? 'does not lie inside the circle of the radius 1' : 'does not have a real part below 0'}, so that part does not fade.`)
  const K = feed ? place(S.A, S.B, pk) : S.B[0].map(() => Array<number>(n).fill(0)); let L: number[][] = []; if (see) { if (rankOf(ctrb(flip(S.A), flip(S.C))) < n) throw new MathError('This system is not observable, so the states cannot all be found from the output'); L = flip(place(flip(S.A), flip(S.C), pl)) }
  const Ac = madd(S.A, mm(S.B, K), -1), Ao = see ? madd(S.A, mm(L, S.C), -1) : [], got = [...(feed ? eigen(Ac) : []), ...(see ? eigen(Ao) : [])]
  a.answer = [feed ? `K=${matrix(K)}` : '', see ? `L=${matrix(L)}` : ''].filter(Boolean).join(',\\quad '); a.store = store(feed ? K : L)
  a.say = m === 'place' ? 'With u = −K x + N r the poles lie at the chosen places.' : m === 'observer' ? 'The error of the estimate fades with the chosen poles, whatever the control does.' : 'The control uses the estimate. The poles of the whole system are the poles of the two parts together.'
  a.facts.push(fact('Eigenvalues without control', list(eigen(S.A)))); if (feed) a.facts.push(fact('Eigenvalues of A − B K', list(eigen(Ac)))); if (see) a.facts.push(fact('Eigenvalues of A − L C', list(eigen(Ao))))
  const want = [...pk, ...pl], off = Math.max(0, ...want.map(q => Math.min(...got.map(w => Math.hypot(w[0] - q[0], w[1] - q[1]))))); if (off > 1e-3 * (1 + Math.max(...want.map(cabs)))) a.notes.push(`Repeated poles react strongly to rounding, so the check shows them up to ${say(off, 2)} away from their places.`)
  // The gain N makes the output reach the wanted value
  let N = 0; const single = S.B[0].length === 1 && S.C.length === 1; if (feed && single) { try { const G = fromStates({ ...S, A: Ac, C: madd(S.C, mm(S.D, K), -1) }), e = polyAt(G.n, [T ? 1 : 0, 0])[0] / polyAt(G.d, [T ? 1 : 0, 0])[0]; if (Math.abs(e) > 1e-12 && Number.isFinite(e)) { N = 1 / e; a.facts.push(fact('Gain N for the wanted value', say(N, 6), 'With u = −K x + N r the output settles at r.')) } } catch { /* no gain */ } }
  if (m === 'joint' && single) { const Cs = fromStates({ A: madd(Ao, mm(S.B, K), -1), B: L, C: K, D: [[0]], T }); a.facts.push(form(`Controller from y to −u`, `C(${T ? 'z' : 's'})=${texOf(clean(Cs))}`)) }
  const x0 = startOf(r, n, 1), p = got, time = T ? T * Math.min(200, Math.max(12, Math.ceil(7 / Math.max(0.02, -Math.log(Math.max(1e-3, ...p.map(cabs))))))) : horizon(p), steps = T ? Math.round(time / T) : 600, h = T || time / steps, t = Array.from({ length: steps + 1 }, (_, i) => i * h), ok = !slow(p), pts = (f: (i: number) => number): [number, number][] => t.map((q, i) => [q, f(i)]), draw = (name: string, f: (i: number) => number, hue: number) => trace(name, { t, y: pts(f).map(q => q[1]) }, hue, !!T)
  if (ok) {
    if (m === 'place') { const x = follow(Ac, S.B, S.B[0].map(() => 0), x0, h, steps, T); a.plots.push({ title: 'States from the start', xLabel: 't (s)', series: x0.slice(0, 5).map((_, j) => draw(`x${sub(j + 1)}`, i => x[i][j], j)) }, { title: 'Control u = −K x', xLabel: 't (s)', series: K.slice(0, 4).map((k, j) => draw(K.length > 1 ? `u${sub(j + 1)}` : 'u', i => -k.reduce((s, v, q) => s + v * x[i][q], 0), j)) }) }
    else { const big = [...S.A.map((l, i) => [...l.map((v, j) => v - mm(S.B, K)[i][j]), ...mm(S.B, K)[i]]), ...Ao.map(l => [...Array<number>(n).fill(0), ...l])], x = follow(big, big.map(() => [0]), [0], [...x0, ...x0], h, steps, T); a.plots.push(...x0.slice(0, 4).map((_, j) => ({ title: `State x${sub(j + 1)} and its estimate`, xLabel: 't (s)', series: [draw('state', i => x[i][j], 0), draw('estimate', i => x[i][j] - x[i][n + j], 1)] }))); a.notes.push('The observer starts at 0, and the states start at the given values.') }
    if (N) { const x = follow(Ac, S.B.map(l => [l[0] * N]), [1], Array(n).fill(0), h, steps, T), C = madd(S.C, mm(S.D, K), -1)[0], y = x.map(q => q.reduce((s, v, i) => s + v * C[i], S.D[0][0] * N)), s = shapeOf(t, y, 1); a.plots.push({ title: 'Output for the wanted value 1', xLabel: 't (s)', series: [trace('y', { t, y }, 0, !!T)] }); a.facts.push(...shapeFacts(s).slice(1)) }
  }
  a.tables.push(poleTable(got, T)); const d = map({ zeros: [], poles: got }, T); if (d) a.drawings = [d]; a.proof = NUM; return a
}
export { lettered, order, rowsOf, sub, type SS }
