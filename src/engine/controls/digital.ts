import { num, ONE, subst, sym } from '../ast'
import { cabs, csub, type Z as P } from '../complex/plane'
import { MathError } from '../errors'
import { table } from '../integers/read'
import { fact, line, pick, say } from '../model/change'
import { blank, type Reader, tex, text } from '../numerical/read'
import type { NumAnswer } from '../numerical/types'
import { toLatex } from '../print'
import { add_, div_, mul_, simplify, sub_ } from '../simplify'
import { read } from './classic'
import { closed, dec, freq, held, hold, horizon, loopPoles, margins, order, parse, polyAt, ratio, rootsOf, shapeOf, simulate, states, tf, type TF, verdict } from './core'
import { fromRoots, join } from './design'
import { bode, clean, form, list, map, marginFacts, NUM, openRun, plain, poleTable, shapeFacts, span, texOf, textOf, trace, VERDICTS } from './view'

/** Systems in steps: from s to z, and a computer in the loop. */
export const DIGITALS = [pick('zoh', 'Held input (zero-order hold)', 'Exact at the samples for an input that stays constant between them. Use it for a plant.', 'From s to z'), pick('tustin', 'Trapezoid (Tustin)', 'Replaces s by 2(z−1)/(T(z+1)). Use it for a controller or a filter.', 'From s to z'), pick('forward', 'Forward difference (Euler)', 'Replaces s by (z−1)/T. Can become unstable.', 'From s to z'), pick('back', 'Backward difference', 'Replaces s by (z−1)/(Tz). Always stays stable.', 'From s to z'), pick('match', 'Matched poles and zeros', 'Every pole and zero goes to e^(sT), and the gain is kept.', 'From s to z'), pick('loop', 'A digital controller with a real plant', 'The computer measures and acts every T seconds, and the plant runs on in between.', 'Digital control')]
export function convert(g: TF, how: string, T: number, warp = 0): TF {
  if (how === 'zoh') return held(g, T)
  if (g.delay) { const k = g.delay / T; if (Math.abs(k - Math.round(k)) > 1e-6) throw new MathError('The delay must be a whole number of sampling times here'); const c = convert({ ...g, delay: 0 }, how, T, warp); return join(c, tf([1], [...Array<number>(Math.round(k)).fill(0), 1], T)) }
  if (how === 'match') {
    const { zeros, poles } = rootsOf(g), to = (q: P): P => [Math.exp(q[0] * T) * Math.cos(q[1] * T), Math.exp(q[0] * T) * Math.sin(q[1] * T)], extra = Math.max(0, poles.length - zeros.length - 1), n = fromRoots([...zeros.map(to), ...Array.from({ length: extra }, (): P => [-1, 0])]), d = fromRoots(poles.map(to))
    let s0 = 0; while (cabs(polyAt(g.n, [s0, 0])) < 1e-12 || cabs(polyAt(g.d, [s0, 0])) < 1e-12) s0 += 0.1 / T; const z0 = Math.exp(s0 * T), k = polyAt(g.n, [s0, 0])[0] / polyAt(g.d, [s0, 0])[0] / (polyAt(n, [z0, 0])[0] / polyAt(d, [z0, 0])[0]); return tf(n.map(v => v * k), d, T)
  }
  const z = sym('z'), t = dec(T), c = warp > 0 ? dec(warp / Math.tan((warp * T) / 2)) : div_(num(2), t), s = how === 'tustin' ? mul_(c, div_(sub_(z, ONE), add_(z, ONE))) : how === 'forward' ? div_(sub_(z, ONE), t) : div_(sub_(z, ONE), mul_(t, z))
  return parse(plain(simplify(subst(ratio(g), new Map([['s', s]])))), 'the system', 'z', { vars: {}, fns: {}, settings: { angle: 'rad' } } as never, T).g
}
/** The rule that a computer runs at every step. */
export const recipe = (g: TF, out = 'u', inp = 'e'): string => { const n = order(g), a = g.d.map(v => v / g.d[n]), b = g.n.map(v => v / g.d[n]), part = (c: number, q: string, k: number) => (Math.abs(c) < 1e-13 ? '' : `${c < 0 ? ' - ' : ' + '}${Math.abs(Math.abs(c) - 1) < 1e-13 ? '' : `${text(Math.abs(c), 8)}·`}${q}[k${k ? `-${k}` : ''}]`), l = [...a.slice(0, n).map((_, i) => part(-a[n - 1 - i], out, i + 1)), ...Array.from({ length: n + 1 }, (_, i) => part(b[n - i] ?? 0, inp, i))].join(''); return `${out}[k] = ${l.replace(/^ \+ /, '').replace(/^ - /, '-') || '0'}` }
export function solveDigital(r: Reader): NumAnswer {
  const m = r.q.method, T = r.value('T', 'the sampling time'); if (!(T > 0)) throw new MathError('The sampling time must be above 0'); if (m === 'loop') return loop(r, T)
  const { g, raw } = read(r, 'G', 'the system G', 0), a = blank(`G(s)=${toLatex(raw)},\\quad T=${tex(T)}`), w = m === 'tustin' && r.text('warp') ? r.value('warp', 'the frequency to keep') : 0; if (w < 0 || w * T >= Math.PI) throw new MathError(`The frequency to keep must lie between 0 and π/T = ${say(Math.PI / T)} rad/s`); if (g.n.length > g.d.length && m !== 'tustin' && m !== 'back') throw new MathError('This system takes slopes of its input. Use the trapezoid or the backward difference.')
  const z = convert(g, m, T, w), p = rootsOf(z), v = verdict(p.poles, T), v0 = verdict(rootsOf(g).poles, 0), sp = rootsOf(g).poles, fast = Math.max(0, ...sp.map(q => Math.abs(q[1])), ...sp.map(cabs))
  a.answer = `G(z)=${texOf(clean(z, 8))}`; a.store = textOf(clean(z, 12)); a.ok = !(v0 === 'stable' && v !== 'stable'); a.say = v0 === 'stable' && v !== 'stable' ? 'The system in s is stable, but this rule makes it unstable with this sampling time. Use a shorter time or another rule.' : `The system in steps is ${VERDICTS[v]}${v0 === v ? ', like the one in s' : ''}.`
  a.facts.push(fact('Rule for a computer', recipe(z, 'y', 'u'), 'The newest value of y from older values of y and values of u.'), fact('Poles in s', list(sp)), fact('Poles in z', list(p.poles)), fact('Zeros in z', list(p.zeros)), fact('Highest frequency that the samples can show', `${say(Math.PI / T)} rad/s, or ${say(0.5 / T)} Hz`)); if (fast * T > 1) a.warnings.push(`The sampling time is long for this system. For its fastest pole at ${say(fast)} rad/s, use about ${say(0.2 / fast, 2)} s or less.`)
  if (m !== 'zoh') a.notes.push(m === 'tustin' ? w ? `The size and the angle are exact at ${say(w)} rad/s.` : 'High frequencies are bent a little. A frequency to keep makes the rule exact at one place.' : m === 'match' ? 'The gain for a constant input is kept when it is finite.' : 'The rule is a good fit only for short sampling times.')
  const d = map(p, T); if (d) a.drawings = [d]; a.tables.push(poleTable(p.poles, T, 'Poles in z')); const time = verdict(sp, 0) === 'unstable' ? Math.min(span(g), 60 * T) : span(g), proper = g.n.length <= g.d.length, n = Math.min(300, Math.round(time / T))
  if (proper && n > 2) { const q = openRun(z, n * T, n, () => 1); a.plots.push({ title: 'Answer to a step', xLabel: 't (s)', series: [trace('G(s)', openRun(g, n * T, 800, () => 1), 0), { name: 'G(z)', points: q.t.map((t, i) => [t, q.y[i]]), look: 'main', hue: 1, dots: true, line: n > 100 }] }) }
  const M = margins(g, [Math.PI / T / 300, Math.PI / T]), Mz = margins(z); a.plots.push(...bode([{ name: 'G(s)', m: M, hue: 0 }, { name: 'G(z)', m: Mz, hue: 1 }], Math.PI / T / 300, (Math.PI / T) * 0.9999)); const at = Math.PI / T / 10, e = Math.abs(20 * Math.log10(cabs(freq(z, at)) / cabs(freq(g, at)))); if (Number.isFinite(e)) a.facts.push(fact('Difference in size at a tenth of that frequency', `${say(e, 3)} dB`)); a.proof = NUM; return a
}
function loop(r: Reader, T: number): NumAnswer {
  const { g: G, raw } = read(r, 'G', 'the plant G', 0), src = r.text('C'), inS = /(?<![A-Za-z])s(?![A-Za-z])/.test(src) && !/(?<![A-Za-z])z(?![A-Za-z])/.test(src), q = read(r, 'C', 'the controller C', inS ? 0 : T), at = (t: number): TF => (inS ? convert(q.g, 'tustin', t) : q.g), C = at(T), H = held(G, T), L = join(C, H), p = loopPoles(L), v = verdict(p, T), a = blank(`C(${inS ? 's' : 'z'})=${toLatex(q.raw)},\\quad G(s)=${toLatex(raw)},\\quad T=${tex(T)}`); if (G.n.length >= G.d.length) throw new MathError('The plant must have more poles than zeros')
  a.answer = `C(z)=${texOf(clean(C, 8))}`; a.store = textOf(clean(C, 12)); a.ok = v === 'stable'; a.say = `The loop with the computer is ${VERDICTS[v]}.${inS ? ' The controller was turned into steps by the trapezoid rule.' : ''}`
  a.facts.push(fact('Rule for the computer', recipe(C)), form('Plant between two samples', `G(z)=${texOf(clean(H))}`), fact('Poles of the loop', list(p)), ...marginFacts(margins(L)))
  // The plant moves on between the samples
  const t0 = v === 'stable' ? Math.min(400, Math.max(12, Math.ceil(7 / Math.max(0.015, -Math.log(Math.max(1e-3, ...p.map(cabs))))))) : 30, fine = Math.max(1, Math.round(800 / t0)), lag = Math.round(G.delay / T), S = states({ ...G, delay: 0 }), { F, G: B } = hold(S.A, S.B, T / fine), ys: [number, number][] = [], us: [number, number][] = [], zs: [number, number][] = [], Cs = states(C); let x = S.A.map(() => 0), c = Cs.A.map(() => 0); const old: number[] = []
  for (let k = 0; k <= t0; k++) { const y = S.C[0].reduce((s, w, i) => s + w * x[i], 0), e = 1 - y, u = Cs.C[0].reduce((s, w, i) => s + w * c[i], Cs.D[0][0] * e); c = Cs.A.map((l, i) => l.reduce((s, w, j) => s + w * c[j], Cs.B[i][0] * e)); old.push(u); zs.push([k * T, y]); us.push([k * T, u], [(k + 1) * T, u]); const go = k >= lag ? old[k - lag] : 0; for (let i = 0; i < fine; i++) { ys.push([k * T + (i * T) / fine, S.C[0].reduce((s, w, j) => s + w * x[j], 0)]); x = F.map((l, j) => l.reduce((s, w, z) => s + w * x[z], B[j][0] * go)) } if (Math.hypot(...x) > 1e9) break }
  a.plots.push({ title: 'Output for the wanted value 1', xLabel: 't (s)', series: [line('y between the samples', ys, 0), { name: 'samples', points: zs, look: 'main', hue: 1, dots: true, line: false }] }, { title: 'Control u, held between the samples', xLabel: 't (s)', series: [line('u', us.slice(0, -1), 0)] })
  if (v === 'stable') { const W = closed(L), end = polyAt(W.n, [1, 0])[0] / polyAt(W.d, [1, 0])[0]; if (Math.abs(end) > 1e-9) a.facts.push(...shapeFacts(shapeOf(ys.map(z => z[0]), ys.map(z => z[1]), end))) }
  if (inS) {
    const safe = (t: number) => { try { return verdict(loopPoles(join(at(t), held(G, t))), t) === 'stable' } catch { return false } }, ts = G.delay ? [] : [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10].map(k => k * T); if (ts.length) a.tables.push(table('Other sampling times', ['T (s)', 'Loop', 'Largest pole size'], ts.map(t => [say(t), safe(t) ? 'stable' : 'not stable', say(Math.max(...loopPoles(join(at(t), held(G, t))).map(cabs)))])))
    if (!G.delay && safe(T)) { let lo = T, hi = T; for (let i = 0; i < 24 && safe(hi); i++) { lo = hi; hi *= 1.5 } if (hi > lo) { for (let i = 0; i < 50; i++) { const z = (lo + hi) / 2; if (safe(z)) lo = z; else hi = z } a.facts.push(fact('Longest sampling time', `about ${say(lo)} s`, 'Beyond it the loop is no longer stable.')) } }
  }
  const d = map({ zeros: [], poles: p }, T); if (d) { d.title = 'Poles of the loop, with the circle of the radius 1'; a.drawings = [d] } a.proof = NUM; return a
}
export { csub, horizon, simulate }
