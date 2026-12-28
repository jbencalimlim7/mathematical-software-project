import { MathError } from '../errors'
import { table } from '../integers/read'
import { line, pick } from '../model/change'
import { blank, type Reader, text } from '../numerical/read'
import type { Drawing, NumAnswer, Plot } from '../numerical/types'
import { type Bar, type Frame, type Hold, inside, type Push, solveFrame } from './frame'
import { arrow, CHECKED, F, got, LEARN, linesOf, path, pieces, poly, S, say, scale, seg, sign, st, T, val, word, Work } from './kit'

/** Straight beams with any supports and loads. Loads point down, and x starts at the left end. */
export const BEAMS = [pick('solve', 'Reactions, diagrams and deflection', 'Reactions, shear force, bending moment and deflection, also with more supports than balance alone can solve.'), pick('size', 'Section that is needed', 'The smallest section modulus and moment of inertia for an allowed stress and an allowed deflection.')]
export interface Beam { L: number; holds: { x: number; kind: Hold['kind']; k: number; sink: number; line: number }[]; hinges: { x: number; line: number }[]; forces: { x: number; P: number; line: number }[]; turns: { x: number; M: number; line: number }[]; loads: { a: number; b: number; p: number; q: number; line: number }[] }
const HINT = 'point 3 m 20 kN'
export function readBeam(src: string, r: Reader): Beam {
  const b: Beam = { L: 0, holds: [], hinges: [], forces: [], turns: [], loads: [] }, at = (t: string) => got(t, 'm', 'the place', r, 'from0')
  linesOf(src).forEach((l, i) => {
    if (!l) return; const { words, values: v } = pieces(l), w = words.map(q => q.toLowerCase()), k = w[0] ?? '', need = (n: number, how: string) => { if (v.length < n) throw new MathError(`"${l}" is not complete. Write such as ${how}.`, 'syntax') }, up = w.includes('up') ? -1 : 1
    if (/^(?:length|span|l)$/.test(k)) { need(1, 'length 6 m'); b.L = got(v[0], 'm', 'the length', r) }
    else if (/^(?:pin|pinned|pinn?ed|roller|support|simple|fixed|fix|clamp|clamped|spring)$/.test(k)) { need(1, `${k} 0 m`); const kind = /^spring/.test(k) ? 'spring' : /^(?:fix|clamp)/.test(k) ? 'fixed' : /^pin/.test(k) ? 'pin' : 'roller', sinks = w.some(q => /^sinks?$/.test(q)); if (kind === 'spring') need(2, 'spring 3 m 500 kN/m'); if (sinks) need(2, 'roller 6 m sinks 5 mm'); b.holds.push({ x: at(v[0]), kind, k: kind === 'spring' ? got(v[1], 'kN/m', 'the stiffness of the spring', r) : 0, sink: sinks ? got(v[1], 'm', 'the movement of the support', r, 'any') : 0, line: i }) }
    else if (/^(?:hinge|joint)$/.test(k)) { need(1, 'hinge 3 m'); b.hinges.push({ x: at(v[0]), line: i }) }
    else if (/^(?:moment|couple|torque)$/.test(k)) { need(2, 'moment 3 m 10 kN m'); b.turns.push({ x: at(v[0]), M: got(v[1], 'kN·m', 'the moment', r, 'any') * (w.some(q => /^(?:cw|clockwise)$/.test(q)) ? -1 : 1), line: i }) }
    else if (/^(?:point|force|load|p|f|udl|uniform|distributed|w|line)$/.test(k)) {
      if (v.length === 2 && !/^(?:udl|uniform|distributed|w|line)$/.test(k)) { b.forces.push({ x: at(v[0]), P: got(v[1], 'kN', 'the force', r, 'any') * up, line: i }); return }
      need(3, /^(?:point|force|p|f)$/.test(k) ? HINT : 'load 0 to 5 m 4 kN/m'); const x = at(v[0]), y = at(v[1]), p = got(v[2], 'kN/m', 'the line load', r, 'any') * up, q = v[3] ? got(v[3], 'kN/m', 'the line load', r, 'any') * up : p; if (x === y) throw new MathError(`The line load in "${l}" has the length 0`); b.loads.push(x < y ? { a: x, b: y, p, q, line: i } : { a: y, b: x, p: q, q: p, line: i })
    } else throw new MathError(`"${l}" starts with a word that is not known. Use length, pin, roller, fixed, spring, hinge, point, load or moment.`, 'syntax')
  })
  const far = Math.max(0, ...b.holds.map(h => h.x), ...b.hinges.map(h => h.x), ...b.forces.map(h => h.x), ...b.turns.map(h => h.x), ...b.loads.map(h => h.b)); if (!b.L) b.L = far; if (!(b.L > 0)) throw new MathError('Give the length of the beam, such as length 6 m', 'syntax'); if (far > b.L * (1 + 1e-9)) throw new MathError(`Something stands at ${S(far, 'm')}, but the beam ends at ${S(b.L, 'm')}`)
  if (!b.holds.length) throw new MathError('The beam needs a support, such as pin 0 m and roller 6 m, or fixed 0 m', 'syntax'); if (!b.forces.length && !b.turns.length && !b.loads.length && !b.holds.some(h => h.sink)) throw new MathError(`Give at least one load, such as ${HINT}`, 'syntax')
  if (b.forces.length + b.turns.length + b.loads.length + b.holds.length + b.hinges.length > 60) throw new MathError('At most 60 supports and loads fit here'); return b
}
/** The beam as bars between all places where something happens. */
export function beamFrame(b: Beam, E: number, I: number): { f: Frame; xs: number[] } {
  const tol = b.L * 1e-9, xs: number[] = []; [0, b.L, ...b.holds.map(h => h.x), ...b.hinges.map(h => h.x), ...b.forces.map(h => h.x), ...b.turns.map(h => h.x), ...b.loads.flatMap(h => [h.a, h.b])].sort((p, q) => p - q).forEach(x => { if (!xs.length || x - xs[xs.length - 1] > tol) xs.push(x) })
  const near = (x: number) => xs.reduce((u, v, i) => (Math.abs(v - x) < Math.abs(xs[u] - x) ? i : u), 0), hinged = new Set(b.hinges.map(h => near(h.x)))
  for (const h of hinged) if (h === 0 || h === xs.length - 1) throw new MathError('A hinge must be between the ends of the beam'); for (const t of b.turns) if (hinged.has(near(t.x))) throw new MathError('A moment cannot act exactly at a hinge. Move it a little to the left or right.')
  const bars: Bar[] = xs.slice(1).map((x, i) => { const a = xs[i], m = (a + x) / 2; let p = 0, q = 0; b.loads.forEach(l => { if (m > l.a && m < l.b) { const k = (t: number) => l.p + ((l.q - l.p) * (t - l.a)) / (l.b - l.a); p -= k(a); q -= k(x) } }); return { a: i, b: i + 1, E, A: 1, I, ...(hinged.has(i + 1) && { hb: true }), ...((p || q) && { w: [0, p, 0, q] as [number, number, number, number] }) } })
  const seen = new Set<number>(), holds: Hold[] = b.holds.map(h => { const node = near(h.x); if (seen.has(node)) throw new MathError(`There are two supports at ${S(h.x, 'm')}`); seen.add(node); return { node, kind: h.kind === 'pin' ? 'roller' : h.kind, dir: Math.PI / 2, k: h.k, sink: h.sink, line: h.line } })
  const pushes: Push[] = [...b.forces.map(h => ({ node: near(h.x), fx: 0, fy: -h.P, m: 0 })), ...b.turns.map(h => ({ node: near(h.x), fx: 0, fy: 0, m: h.M }))]
  return { f: { nodes: xs.map((x, i) => ({ name: String(i), x, y: 0 })), bars, holds, pushes }, xs }
}
/** Holds a beam lengthwise, which only its supports up and down do not do. */
function solveBeamFrame(f: Frame) { const n = f.nodes.length, extra = f.holds.some(h => h.kind === 'fixed') ? 0 : 1; if (!extra) return { s: solveFrame(f), spare: solveFrame(f).spare - f.holds.filter(h => h.kind === 'fixed').length }; const k = f.holds.find(h => h.kind !== 'spring') ?? f.holds[0], g: Frame = k.kind === 'spring' ? { ...f, nodes: [...f.nodes, { name: '', x: f.nodes[n - 1].x + 1, y: 0 }], bars: [...f.bars, { a: n - 1, b: n, E: 1, A: 1, I: 1, ha: true, hb: true }], holds: [...f.holds, { node: n, kind: 'pin', dir: Math.PI / 2 }] } : { ...f, holds: f.holds.map(h => (h === k ? { ...h, kind: 'pin' as const } : h)) }; const s = solveFrame(g); return { s, spare: k.kind === 'spring' ? f.holds.length - 2 : s.spare } }

const names = (b: Beam) => { const l = [...b.holds].sort((p, q) => p.x - q.x); return new Map(l.map((h, i) => [h, l.length <= 26 ? String.fromCharCode(65 + i) : String(i + 1)])) }
/** A polynomial in (x − a) as one in x, written with the numbers of the diagram. */
export function shifted(c: number[], a: number, unit: number): string {
  const o = c.map(() => 0); c.forEach((v, n) => { let k = 1; for (let j = 0; j <= n; j++) { o[n - j] += v * k * (-a) ** j; k = (k * (n - j)) / (j + 1) } }); const size = c.reduce((u, v, i) => Math.max(u, Math.abs(v) * Math.max(1, a) ** i), 1e-300)
  const t = o.map((v, i) => [Math.abs(v) < 1e-9 * size ? 0 : v / unit, i]).filter(([v]) => v).reverse(); if (!t.length) return '0'
  return t.map(([v, i], n) => { const q = text(Math.abs(v), 5).replace(/^(.*)e(.*)$/, '$1\\times 10^{$2}'); return `${v < 0 ? '-' : n ? '+' : ''}${q === '1' && i ? '' : q}${i ? `${q === '1' ? '' : '\\,'}x${i > 1 ? `^{${i}}` : ''}` : ''}` }).join('')
}
const down = (v: number) => (v < 0 ? S(-v, 'm') : v > 0 ? `${S(v, 'm')} up` : '0')

export function solveBeam(r: Reader): NumAnswer {
  const src = r.text('lines'), b = readBeam(src, r), size = r.q.method === 'size', E = val(r, 'E', 'GPa', 'Young’s modulus E'), I = size ? 1e-5 : val(r, 'I', 'cm^4', 'the moment of inertia I'), { f, xs } = beamFrame(b, E, I), { s, spare } = solveBeamFrame(f), who = names(b), a = blank(`L=${T(b.L, 'm')}`), bars = xs.slice(1).map((_, i) => inside(f, s, i))
  // Highest values of the shear force, the moment and the deflection
  const all: { x: number; V: number; M: number }[] = [], low: [number, number][] = []; bars.forEach((q, i) => { for (const x of [0, ...q.tops, q.L]) all.push({ x: xs[i] + x, V: q.V(x), M: q.M(x) }); for (let j = 0; j <= 60; j++) low.push([xs[i] + (q.L * j) / 60, q.y((q.L * j) / 60)]) })
  bars.forEach((q, i) => { for (let j = 0; j < 60; j++) { let p = (q.L * j) / 60, z = (q.L * (j + 1)) / 60; const u = q.turn(p); if (u * q.turn(z) < 0) { for (let k = 0; k < 50; k++) { const m = (p + z) / 2; if (u * q.turn(m) > 0) p = m; else z = m } low.push([xs[i] + p, q.y(p)]) } } }); low.sort((p, q) => p[0] - q[0])
  const mSize = Math.max(...all.map(q => Math.abs(q.M))), vSize = Math.max(...all.map(q => Math.abs(q.V))), calm = (v: number, z: number) => (Math.abs(v) < 1e-9 * z ? 0 : v), best = all.reduce((u, v) => (Math.abs(v.M) > Math.abs(u.M) * (1 + 1e-9) ? v : u)), topV = all.reduce((u, v) => (Math.abs(v.V) > Math.abs(u.V) * (1 + 1e-9) ? v : u)), sag = low.reduce((u, v) => (Math.abs(v[1]) > Math.abs(u[1]) * (1 + 1e-9) ? v : u))
  const react = b.holds.map((h, i) => ({ h, name: who.get(h)!, R: calm(s.react[i][1], vSize), M: calm(s.react[i][2], mSize) })).sort((p, q) => p.h.x - q.h.x)
  // Balance of the whole beam, worked out from the loads alone
  const sumP = b.forces.reduce((u, p) => u + p.P, 0) + b.loads.reduce((u, l) => u + ((l.p + l.q) / 2) * (l.b - l.a), 0), arm = (l: Beam['loads'][0]) => { const L = l.b - l.a, W = ((l.p + l.q) / 2) * L; return W * l.a + (L * L * (l.p + 2 * l.q)) / 6 }, sumM = b.forces.reduce((u, p) => u + p.P * p.x, 0) + b.loads.reduce((u, l) => u + arm(l), 0) - b.turns.reduce((u, t) => u + t.M, 0)
  const offV = Math.abs(react.reduce((u, q) => u + q.R, 0) - sumP), offM = Math.abs(react.reduce((u, q) => u + q.R * q.h.x + q.M, 0) - sumM), fine = offV < 1e-6 * (vSize + 1e-9) * xs.length && offM < 1e-6 * (mSize + vSize * b.L + 1e-9) * xs.length
  if (size) {
    const allow = val(r, 'stress', 'MPa', 'the allowed stress'), n = got(r.text('limit').replace(/^\s*L\s*\/\s*/i, ''), '1', 'the limit of the deflection', r), W = Math.abs(best.M) / allow, need = (Math.abs(sag[1]) * I * n) / b.L; if (b.holds.some(h => h.sink || h.kind === 'spring')) throw new MathError('With springs or moving supports the forces depend on the section, so this method does not apply. Use the diagrams with a chosen I.')
    a.answer = `W\\ge ${T(W, 'm³')},\\quad I\\ge ${T(need, 'm⁴')}`; a.store = `[${text(W, 12)}, ${text(need, 12)}]`; a.say = `The first number keeps the stress below ${S(allow, 'Pa')}, and the second keeps the deflection below L/${say(n)}, which is ${S(b.L / n, 'm')}. A section needs both.`
    new Work().add('Stress', `W=\\frac{M_{\\max}}{\\sigma}=\\frac{${T(Math.abs(best.M), 'N·m')}}{${T(allow, 'Pa')}}`).add('Deflection', `I=\\frac{(E\\,I\\,v)_{\\max}}{E\\,\\frac{L}{${text(n)}}}`, 'The moments do not depend on I, so the deflection is in proportion to 1/I.').to(a); const h = Math.cbrt(12 * W / 1), rect = Math.max(Math.cbrt(12 * W), (24 * need) ** 0.25); a.facts.push(F('Rectangle twice as high as wide', rect, 'm', `Height for both limits. For the stress alone it is ${S(h, 'm')}.`))
    a.notes.push('The weight of the beam itself counts only if you typed it as a load.', LEARN)
  } else { a.answer = `M_{\\max}=${T(calm(best.M, mSize), 'N·m')}\\ \\text{ at }\\ x=${T(best.x, 'm')}`; a.store = st(best.M) }
  a.facts.push(...react.flatMap(q => [F(`Reaction at ${q.name} (${S(q.h.x, 'm')})`, q.R, 'N', 'Up is positive.'), ...(q.h.kind === 'fixed' ? [F(`Moment at ${q.name}`, q.M, 'N·m', 'Counterclockwise is positive.')] : [])]), F('Largest shear force', calm(topV.V, vSize), 'N', `At x = ${S(topV.x, 'm')}`), F('Largest bending moment', calm(best.M, mSize), 'N·m', `At x = ${S(best.x, 'm')}. A positive moment pulls at the lower side.`)); if (!size) a.facts.push({ name: 'Largest deflection', value: `${down(sag[1])} at ${S(sag[0], 'm')}` })
  if (!size) {
    const w = new Work(), two = react.length === 2 && !b.hinges.length && spare === 0 && react.every(q => q.h.kind !== 'fixed')
    if (two) { const [p, q] = react, m0 = sumM - sumP * p.h.x; w.add(`Moments around ${p.name}`, `R_{${q.name}}=\\frac{${T(m0, 'N·m')}}{${T(q.h.x - p.h.x, 'm')}}=${T(q.R, 'N')}`, 'The moments of all loads around this support, divided by the distance of the supports.').add('Forces up and down', `R_{${p.name}}=${T(sumP, 'N')}-(${T(q.R, 'N')})=${T(p.R, 'N')}`) } else if (react.length === 1 && spare === 0) { const [p] = react; w.add('Forces up and down', `R_{${p.name}}=${T(sumP, 'N')}`).add(`Moments around ${p.name}`, `M_{${p.name}}=${T(p.M, 'N·m')}`) }
    const [ku, uu] = scale(mSize, 'N·m'), [kv, uv] = scale(vSize, 'N'); if (bars.length <= 7) bars.forEach((q, i) => { const range = `${text(xs[i], 4)}\\le x\\le ${text(xs[i + 1], 4)}`; w.add(`From ${S(xs[i], 'm')} to ${S(xs[i + 1], 'm')}`, `\\begin{aligned}V(x)&=${shifted(q.vs, xs[i], kv)}&&\\text{in ${uv}}\\\\M(x)&=${shifted(q.ms, xs[i], ku)}&&\\text{in ${uu}},\\quad ${range}\\end{aligned}`) }); w.to(a)
    a.say = `${spare > 0 ? `The beam has ${spare} more support force${spare > 1 ? 's' : ''} than balance alone can find, so its bending decides about the reactions.` : 'The balance of forces and moments gives all reactions.'} It moves ${down(sag[1]).replace(/ up$/, '')} at most${sag[1] > 0 ? ', upward' : ''}, which is ${Math.abs(sag[1]) > 0 ? `1/${say(b.L / Math.abs(sag[1]), 3)} of its length` : 'nothing'}.`
    a.steps = [table('Values along the beam', ['x (m)', `V before (${uv})`, `V after (${uv})`, `M (${uu})`, 'Deflection (mm)'], xs.map((x, i) => { const l = bars[i - 1], q = bars[i], M = q ? q.M(0) : l.M(l.L), M0 = l ? l.M(l.L) : M; return [x, i ? calm(l.V(l.L), vSize) / kv : '', q ? calm(q.V(0), vSize) / kv : '', Math.abs(M - M0) > 1e-9 * mSize ? `${say(calm(M0, mSize) / ku, 5)}, then ${say(calm(M, mSize) / ku, 5)}` : calm(M, mSize) / ku, calm((q ? q.y(0) : l.y(l.L)) * 1000, Math.abs(sag[1]) * 1000)] }))]; if (Math.abs(sag[1]) > b.L / 100) a.warnings.push('The beam bends by more than 1/100 of its length. The theory for small deflections is not exact here.'); a.notes.push('Bending only, by Euler and Bernoulli: small deflections, an elastic material and one section along the whole beam. Shear deformation is left out.', LEARN)
  }
  a.proof = fine ? CHECKED('The reactions balance all loads, in force and in moment.') : { level: 'found', tag: 'Not certain', text: 'The balance of forces is not exact here.' }; if (!fine) a.ok = false
  a.drawings = [beamDrawing(b, react, src)]; a.plots = beamPlots(xs, bars, size ? null : low); return a
}
const steps = (xs: number[], bars: ReturnType<typeof inside>[], g: (q: ReturnType<typeof inside>, x: number) => number, k: number, jump: boolean): [number, number][] => { const o: [number, number][] = jump ? [[xs[0], 0]] : []; bars.forEach((q, i) => { for (let j = 0; j <= 40; j++) o.push([xs[i] + (q.L * j) / 40, g(q, (q.L * j) / 40) / k]) }); if (jump) o.push([xs[xs.length - 1], 0]); return o }
function beamPlots(xs: number[], bars: ReturnType<typeof inside>[], low: [number, number][] | null): Plot[] {
  const V = steps(xs, bars, (q, x) => q.V(x), 1, true), M = steps(xs, bars, (q, x) => q.M(x), 1, false), top = (p: [number, number][]) => Math.max(...p.map(q => Math.abs(q[1]))), [kv, uv] = scale(top(V), 'N'), [km, um] = scale(top(M), 'N·m')
  return [{ title: 'Shear force', xLabel: 'x (m)', yLabel: uv, area: true, full: true, series: [line('V', V.map(([x, y]) => [x, y / kv]), 0)] }, { title: 'Bending moment', xLabel: 'x (m)', yLabel: um, area: true, full: true, series: [line('M', M.map(([x, y]) => [x, y / km]), 1)] }, ...(low ? [{ title: 'Deflection', xLabel: 'x (m)', yLabel: 'mm', full: true, series: [line('v', low.map(([x, y]): [number, number] => [x, y * 1000]), 2)] }] : [])]
}
export function beamDrawing(b: Beam, react: { h: Beam['holds'][0]; name: string; R: number; M: number }[], src: string): Drawing {
  const L = b.L, H = 0.13 * L, o: Drawing['shapes'] = [], wTop = Math.max(...b.loads.flatMap(l => [Math.abs(l.p), Math.abs(l.q)]), 1e-300)
  b.loads.forEach(l => { const h = (v: number) => (0.1 * L * v) / wTop, n = Math.max(2, Math.round((l.b - l.a) / L * 14)); o.push(poly([[l.a, 0], [l.a, h(l.p)], [l.b, h(l.q)], [l.b, 0]], 'third', true, l.line)); for (let i = 0; i <= n; i++) { const x = l.a + ((l.b - l.a) * i) / n, y = h(l.p + ((l.q - l.p) * i) / n); if (Math.abs(y) > 0.025 * L) o.push(arrow([x, y], [x, 0], 'third', l.line)) } const w = l.p === l.q ? S(Math.abs(l.p), 'N/m') : `${S(Math.abs(l.p), 'N/m')} to ${S(Math.abs(l.q), 'N/m')}`; o.push(word([(l.a + l.b) / 2, l.p + l.q < 0 ? Math.min(h(l.p), h(l.q)) : Math.max(h(l.p), h(l.q))], w, 'middle', l.p + l.q < 0 ? 10 : -9)) })
  o.push(path([[0, 0], [L, 0]], 'main')); b.holds.forEach(h => o.push(sign([h.x, 0], h.kind, h.kind === 'fixed' ? (h.x < L / 2 ? -90 : 90) : 0, 'dim', h.line)))
  b.hinges.forEach(h => o.push(sign([h.x, 0], 'hinge', 0, 'main', h.line)))
  b.forces.forEach(p => { const t = b.loads.some(l => p.x >= l.a && p.x <= l.b) ? 1.45 : 1, y = p.P < 0 ? -H * t : H * t; o.push(arrow([p.x, y], [p.x, 0], 'other', p.line), word([p.x, y], S(Math.abs(p.P), 'N'), 'middle', p.P < 0 ? 10 : -9)) })
  b.turns.forEach(t => o.push(sign([t.x, 0], t.M < 0 ? 'cw' : 'ccw', 0, 'other', t.line), word([t.x, 0], S(Math.abs(t.M), 'N·m'), 'middle', 24)))
  react.forEach(q => { const y = -0.075 * L; if (q.R) o.push(q.R > 0 ? arrow([q.h.x, y - 0.1 * L], [q.h.x, y], 'main') : arrow([q.h.x, y], [q.h.x, y - 0.1 * L], 'main')); o.push(word([q.h.x, y - 0.1 * L], `${q.name}: ${S(q.R, 'N')}`, 'middle', 10)); if (q.M) o.push(word([q.h.x, y - 0.1 * L], S(q.M, 'N·m'), 'middle', 24)) })
  return { title: 'Loads and reactions', shapes: o, bare: true, box: [-0.1 * L, -0.27 * L, 1.1 * L, 0.27 * L], edit: { box: 'lines', lines: src.split('\n'), what: 'load or support', hint: HINT } }
}
