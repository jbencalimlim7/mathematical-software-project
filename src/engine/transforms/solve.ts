import { contains, type Expr, has, I, isNum, key, mapChildren, num, ONE, subst, sym, ZERO } from '../ast'
import { cancel, expand, factorExpr, toPoly } from '../algebra'
import { antiderivative, diff, quad } from '../calculus'
import { cabs, compileC, type Z } from '../complex/plane'
import { MathError } from '../errors'
import { readInput, resolve, type Scope } from '../evaluate'
import { table } from '../integers/read'
import { fact, line, pick } from '../model/change'
import { asTyped, blank, curveOf, quiet, type Reader, split as splitText, store, tex, text } from '../numerical/read'
import type { Drawing, NumAnswer, Series } from '../numerical/types'
import { plain as primesOut, readOde, readStart } from '../ode'
import { toLatex, toText } from '../print'
import { add_, div_, fn_, mul_, neg_, pow_, simplify, sub_ } from '../simplify'
import { curve } from '../signals/formula'
import { broken, lettersOf, valueOf, withLetters, zero } from '../signals/pieces'
import { decimals, fractionExpr, fractions, places, quotient } from './fractions'
import { type Back, backExpr, type Image, laplace, unlaplace } from './laplace'
import { longDivision, type Ring, seqExpr, type Sequence, term, unz, ztransform } from './zeta'

const plain = (e: Expr) => toText(e).replace(/\s{2,}/g, ' '), t = sym('t'), s = sym('s'), z = sym('z'), n = sym('n')
const nice = (e: Expr) => toLatex(decimals(e)), form = (name: string, tex: string) => ({ name, value: '', tex })
const EXACT = (how: { rule: string }[]) => ({ level: 'proved' as const, tag: 'Exact', text: how.length === 1 ? `Rule: ${how[0].rule}.` : 'The table shows the rules that were used.' })
const rules = (how: { part: Expr; rule: string; e: Expr }[], last: string) => { const seen = new Set<string>(), l = how.filter(h => { const k = `${key(h.part)}|${h.rule}`; if (seen.has(k)) return false; seen.add(k); return true }); return l.length ? [table('Rules that were used', ['Part', 'Rule', last], l.slice(0, 24).map(h => [plain(decimals(h.part)), h.rule, h.rule.startsWith('A factor e^(−as)') ? `t becomes ${plain(decimals(h.e))}` : plain(decimals(h.e))]))] : [] }
const said = (a: NumAnswer, l: string[]) => { if (l.length) a.notes.push(`${l.join(', ')} ${l.length > 1 ? 'have' : 'has'} no value, so ${l.length > 1 ? 'they count' : 'it counts'} as positive.`) }
/** Reads a formula of one letter. Another single letter is accepted in its place. */
function read(r: Reader, k: string, v: string, what: string, also: string[] = []): { raw: Expr; e: Expr; letters: string[] } {
  let raw = r.expr(k, what)
  if (raw.k === 'rel' && raw.op === '=') raw = raw.r
  if (!has(raw, v)) { const o = also.find(q => has(raw, q) && r.letters(raw).includes(q)); if (o) raw = subst(raw, new Map([[o, sym(v)]])) }
  const e = simplify(resolve(raw, r.scope, [v]))
  if (e.k === 'rel' || e.k === 'list' || e.k === 'mat') throw new MathError('Enter one formula', 'type')
  return { raw, e, letters: lettersOf(e, v).filter(q => q !== 'i') }
}
const number = (r: Reader, k: string, what: string): number | null => (r.text(k) ? r.value(k, what) : null)

/** A transform at places in the complex plane. */
const spread = (e: Expr, v: string): ((z: Z) => Z) => { const f = compileC(e, v); return q => quiet(() => f(q)) ?? [NaN, NaN] }

// ------------------------------------------------------------ drawings
/** Poles and zeros over the region of convergence: a strip of Re s, or a ring of |z|. */
export function plane(p: { zeros: Z[]; poles: Z[] }, kind: 's' | 'z', lo: number | null, hi: number | null, note = ''): Drawing | null {
  const all = [...p.zeros, ...p.poles]
  if (all.length > 60) return null
  const far = Math.max(kind === 'z' ? 1.35 : 1, ...all.map(q => 1.35 * Math.max(Math.abs(q[0]), Math.abs(q[1]))), ...[lo, hi].filter((q): q is number => q !== null && Number.isFinite(q)).map(q => 1.35 * Math.abs(q))), shapes: Drawing['shapes'] = []
  const ring = (r: number, back = false): [number, number][] => Array.from({ length: 121 }, (_, i) => { const o = ((back ? -1 : 1) * 2 * Math.PI * i) / 120; return [r * Math.cos(o), r * Math.sin(o)] })
  if (lo !== null && hi !== null) {
    if (kind === 's') { const a = Math.max(-far, lo), b = Math.min(far, hi); if (b > a) shapes.push({ t: 'line', p: [[a, -far], [b, -far], [b, far], [a, far]], closed: true, fill: true, soft: true, look: 'main' }); for (const q of [lo, hi]) if (Number.isFinite(q)) shapes.push({ t: 'line', p: [[q, -far], [q, far]], look: 'dim' }) }
    else {
      const outer: [number, number][] = Number.isFinite(hi) ? ring(hi) : [[far, 0], [far, far], [-far, far], [-far, -far], [far, -far], [far, 0]]
      shapes.push({ t: 'line', p: lo > 1e-9 ? [...outer, ...ring(lo, true)] : outer, closed: true, fill: true, soft: true, look: 'main' })
      for (const q of [lo, hi]) if (Number.isFinite(q) && q > 1e-9 && Math.abs(q - 1) > 1e-9) shapes.push({ t: 'line', p: ring(q), closed: true, look: 'dim' })
    }
  }
  if (kind === 'z') shapes.push({ t: 'line', p: ring(1), closed: true, look: 'third' })
  const dots = (l: Z[], look: 'main' | 'other', name: string, mark: 'cross' | 'ring') => { const near = (a: Z, b: Z) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-5 * far, one = l.filter((q, i) => !l.slice(0, i).some(p => near(p, q))); one.forEach((q, i) => { const m = l.filter(p => near(p, q)).length; shapes.push({ t: 'dot', p: [q[0], q[1]], look, mark, ...(m > 1 && { name: `${name}, ${m} times` }) }) }) }
  dots(p.zeros, 'other', 'zero', 'ring'); dots(p.poles, 'main', 'pole', 'cross')
  return { title: 'Poles and zeros', shapes, box: [-far, -far, far, far], note: `${p.poles.length ? 'A cross is a pole. ' : ''}${p.zeros.length ? 'A ring is a zero. ' : ''}${lo !== null ? 'The shaded part is the region of convergence. ' : ''}${kind === 'z' ? 'The solid circle has the radius 1. ' : ''}${note}`.trim() }
}
const zText = (q: Z) => `${text(q[0], 6)}${q[1] ? ` ${q[1] < 0 ? '-' : '+'} ${text(Math.abs(q[1]), 6)}i` : ''}`
const listed = (l: Z[]) => (l.length ? l.slice(0, 8).map(zText).join(', ') + (l.length > 8 ? ', …' : '') : 'none')
const stems = (name: string, f: (k: number) => number, a: number, b: number, hue: number): Series => ({ name, points: Array.from({ length: b - a + 1 }, (_, i): [number, number] => [a + i, f(a + i)]), look: 'main', hue, stem: true, dots: b - a <= 60 })
/** Poles and zeros with numbers, or only the poles as formulas when the transform has letters. */
function roots(a: NumAnswer, e: Expr, v: string, p: { zeros: Z[]; poles: Z[] }, letters: string[]) {
  if (!letters.length) { a.facts.push(fact('Poles', listed(p.poles)), fact('Zeros', listed(p.zeros))); return }
  const l = quiet(() => fractions(e, v)), all = new Map<string, Expr>(), free: Expr[] = []
  for (const m of l && !l.near ? l.modes : []) { const x = zero(m.im) ? m.re : add_(m.re, mul_(m.im, I)); if (!all.has(key(x))) { all.set(key(x), x); if (letters.some(q => has(x, q))) free.push(m.re) } }
  if (all.size) a.facts.push(form('Poles', [...all.values()].map(x => { const s1 = toLatex(simplify(x)); return l!.modes.some(m => m.pair && key(x) === key(add_(m.re, mul_(m.im, I)))) ? `${s1}\\text{ and its conjugate}` : s1 }).join(',\\;')))
  if (new Set(free.map(key)).size > 1) a.notes.push(`Which pole decides about convergence and stability depends on the letters. The answer is for ${letters.map(q => `${q} = ${text(valueOf(sym(q))[0], 4)}`).join(', ')}.`)
}
/** How long to draw a signal, from its slowest pole. */
const span = (poles: Z[], more = 0) => { const slow = Math.min(...poles.map(p => (p[0] < -1e-9 ? 5 / -p[0] : p[0] > 1e-9 ? 2 / p[0] : p[1] ? 25 / Math.abs(p[1]) : 5)), 25), wave = Math.max(0, ...poles.filter(p => p[1]).map(p => Math.min(12 / Math.abs(p[1]), 30))); return Math.max(poles.length ? Math.max(slow, poles.some(p => p[0] > 1e-9) ? 0 : wave) : 5, 1.6 * more, 0.05) }
const stepsAt = (e: Expr, v: string, x: number): Expr => mapSteps(e, y => { const q = valueOf(subst(y, new Map([[v, num(Math.round(x * 1e6), 1e6)]])))[0]; return q > 0 ? ONE : ZERO })
const mapSteps = (e: Expr, f: (arg: Expr) => Expr): Expr => (e.k === 'fn' && e.name === 'heaviside' ? f(e.a[0]) : e.k === 'fn' && e.name === 'dirac' ? ZERO : mapChildren(e, x => mapSteps(x, f)))

// ------------------------------------------------------------ Laplace
export const LAPLACES = [pick('one', 'f(t) to F(s), for t ≥ 0', 'The one-sided Laplace transform, for signals that start at t = 0.'), pick('two', 'f(t) to F(s), for all t', 'The two-sided Laplace transform. The region of convergence is part of the answer.'), pick('back', 'F(s) back to f(t)', 'The inverse Laplace transform, by partial fractions and a table.')]
const strip = (r: Image): string => { const a = Number.isFinite(r.lo), b = Number.isFinite(r.hi); return !a && !b ? '\\text{all }s' : `${a ? `${toLatex(r.low!)}<` : ''}\\operatorname{Re}s${b ? `<${toLatex(r.high!)}` : ''}` }
export function solveLaplace(r: Reader): NumAnswer { return r.q.method === 'back' ? inverse(r) : forward(r, r.q.method === 'two') }
function forward(r: Reader, two: boolean): NumAnswer {
  const { raw, e, letters } = read(r, 'f', 't', 'a signal', ['x'])
  return withLetters(letters, () => {
    const a = blank(`\\mathcal{L}\\left\\{${toLatex(raw)}\\right\\}=\\int_{${two ? '-\\infty' : '0^-'}}^{\\infty}\\left(${toLatex(raw)}\\right)e^{-st}\\,dt`), F = laplace(e, 't', two), f = letters.length ? null : curve(e, 't'), sharp = contains(e, x => x.k === 'fn' && x.name === 'dirac')
    said(a, letters)
    if (!F) {
      if (two) throw new MathError('No rule fits this signal. A two-sided transform needs a sum of powers, exponentials and waves, with steps.')
      if (!f) throw new MathError(`No rule fits this signal. Give ${letters.join(', ')} a value, and it can be calculated with numbers.`)
      return byNumbers(a, f)
    }
    const e1 = simplify(F.e), q = quotient(e1, 's')
    a.answer = `F(s)=${toLatex(e1)}`; a.store = plain(e1); a.say = 'The transform is exact.'; a.proof = EXACT(F.how); a.steps = rules(F.how, 'Its transform')
    a.facts.push(form('Region of convergence', strip(F)))
    if (q && !two && !letters.length) theorems(a, q, e1)
    if (f && !sharp) {
      // The integral at one value of s in the region, as a check by numbers
      const at = Number.isFinite(F.lo) && Number.isFinite(F.hi) ? 0.5 * F.lo + 0.5 * F.hi : Number.isFinite(F.lo) ? F.lo + 1 : Number.isFinite(F.hi) ? F.hi - 1 : 1, wide = 45, w = integral(x => f([x, 0])[0] * Math.exp(-at * x), two ? -wide : 0, wide), v = valueOf(subst(e1, new Map([['s', num(Math.round(at * 1e6), 1e6)]])))[0]
      if (Number.isFinite(w) && Number.isFinite(v)) { a.facts.push(fact(`Check: the integral at s = ${text(at)}`, `${text(Math.abs(w) < 1e-12 ? 0 : w, 7)}, and F(${text(at)}) = ${text(v, 7)}`)); if (Math.abs(w - v) > 1e-3 * (1 + Math.abs(v))) a.warnings.push('The integral by numbers does not agree with the formula. Check the signal for places where it has no value.') }
    }
    const p = q && places(q)
    if (p) { roots(a, e1, 's', p, letters); const d = plane(p, 's', F.lo, F.hi); if (d && !letters.length) a.drawings = [d] }
    if (f) {
      const T = Math.max(two ? 4 : 0, span(p?.poles ?? [])), lo = two ? -T : 0
      if (!sharp) a.plots.push({ title: 'The signal', xLabel: 't', series: [line('f', curveOf(x => f([x + 1e-9, 0])[0], lo, T, 500), 0)] })
      sizes(a, e1, F)
    }
    return a
  })
}
/** |F(iω)| where the imaginary axis is in the region, and F(s) for real s where it is not. */
function sizes(a: NumAnswer, F: Expr, r: Pick<Image, 'lo' | 'hi'>) {
  const c = spread(F, 's')
  if (r.lo < 0 && r.hi > 0) a.plots.push({ title: 'Frequency response |F(iω)|', xLabel: 'ω', series: [line('|F(iω)|', curveOf(w => cabs(quiet(() => c([0, w + 1e-9])) ?? [NaN, NaN]), 0, 12, 400), 1)] })
  else { const lo = Number.isFinite(r.lo) ? r.lo + 0.15 : Math.max(-4, r.hi - 6), hi = Number.isFinite(r.hi) ? r.hi - 0.15 : lo + 6; if (hi > lo) a.plots.push({ title: 'F(s) for real s', xLabel: 's', series: [line('F', curveOf(x => (quiet(() => c([x, 0])) ?? [NaN])[0], lo, hi, 300), 1)] }) }
}
const integral = (g: (x: number) => number, a: number, b: number) => { let v = 0; const m = 180; for (let i = 0; i < m; i++) { const p = a + ((b - a) * i) / m, q = a + ((b - a) * (i + 1)) / m; v += quad(g, p, q, 1e-10).value } return v }
/** The initial and final value theorems, with the condition under which each one holds. */
function theorems(a: NumAnswer, q: { n: Expr[]; d: Expr[] }, F: Expr) {
  const m = q.d.length - q.n.length
  a.facts.push(m < 1 ? fact('Value at the start, f(0+)', 'the theorem does not apply', 'F(s) does not go to 0 for large s, so the signal has an impulse at 0.') : form('Value at the start: lim s F(s) for s → ∞', `f(0^+)=${toLatex(m > 1 ? ZERO : simplify(div_(q.n[q.n.length - 1], q.d[q.d.length - 1])))}`))
  const p = places(q)
  if (!p) return
  const at0 = p.poles.filter(x => cabs(x) < 1e-9).length, bad = p.poles.some(x => cabs(x) >= 1e-9 && x[0] > -1e-9) || at0 > 1
  a.facts.push(bad ? fact('Final value, f(∞)', 'the theorem does not apply', 'It needs all poles of s F(s) on the left side, where Re s < 0.') : form('Final value: lim s F(s) for s → 0', `f(\\infty)=${toLatex(at0 ? simplify(subst(cancel(simplify(mul_(s, F))), new Map([['s', ZERO]]))) : ZERO)}`))
}
function byNumbers(a: NumAnswer, f: (z: Z) => Z): NumAnswer {
  const g = (x: number) => f([x, 0])[0], tail = [20, 30, 40].map(x => Math.abs(g(x) * Math.exp(-3 * x)))
  if (tail.some(v => !(v < 1e-6))) throw new MathError('This signal grows faster than any exponential, or has places without a value, so it has no Laplace transform here')
  // A place where the signal grows without limit, such as in tan t
  const m = 6000, w = Array.from({ length: m }, (_, i) => Math.abs(g(1e-3 + (30 * i) / m)))
  for (let i = 1; i < m - 1; i++) if (w[i] >= w[i - 1] && w[i] >= w[i + 1] && w[i] > 20) { let c = 1e-3 + (30 * i) / m; for (let d = 30 / m; d > 1e-13; d /= 2) for (const y of [c - d, c + d]) if (Math.abs(g(y)) > Math.abs(g(c))) { c = y; break } if (Math.abs(g(c)) > 1e9) throw new MathError(`The signal has no value near t = ${text(c, 5)} and grows without limit there, so it has no Laplace transform`) }
  const F = (x: number) => integral(y => g(y) * Math.exp(-x * y), 0, 45 / Math.min(1, x / 1)), v = [0.5, 1, 1.5, 2, 3, 4, 5, 7, 10].map(x => [x, F(x)] as [number, number]).filter(q => Number.isFinite(q[1]))
  if (v.length < 4) throw new MathError('No rule fits this signal, and its integral has no value')
  a.answer = `F(1)\\approx ${tex(F(1), 8)}`; a.store = store(F(1)); a.say = 'No rule gives a formula here, so F(s) was calculated with numbers.'
  a.plots.push({ title: 'The signal', xLabel: 't', series: [line('f', curveOf(x => g(x + 1e-9), 0, 12, 500), 0)] }, { title: 'F(s) for real s', xLabel: 's', series: [{ ...line('F', v, 1), dots: true }] })
  a.tables.push({ title: 'Values', head: ['s', 'F(s)'], digits: [4, 9], rows: v })
  return a
}
/** Every part of a signal, one row for each delay. */
const delayed = (a: NumAnswer, b: Back) => { if (b.parts.length > 1) a.tables.push(table('The signal in parts', ['From t =', 'This part is added'], b.parts.slice(0, 12).map(p => [plain(decimals(p.at)), plain(decimals(simplify(subst(p.right, new Map([['t', sub_(t, p.at)]])))))]))) }
function partial(a: NumAnswer, l: Back['splits'], name = 'F(s)') { const q = l.filter(x => x.s.modes.length + x.s.whole.length > 1); if (q.length === 1 && zero(q[0].by)) a.facts.push(form('Partial fractions', `${name}=${nice(fractionExpr(q[0].s, name.includes('z') ? 'z' : 's'))}`)) }
function inverse(r: Reader): NumAnswer {
  const { raw, e, letters } = read(r, 'F', 's', 'a transform F(s)', ['p', 'x']), at = number(r, 'region', 'the place in the region of convergence')
  return withLetters(letters, () => {
    const a = blank(`\\mathcal{L}^{-1}\\left\\{${toLatex(raw)}\\right\\}`), b = unlaplace(e, at), c = letters.length ? null : spread(e, 's')
    said(a, letters)
    if (!b) {
      if (at !== null) throw new MathError('A region of convergence can be chosen only for a quotient of polynomials, with delays')
      if (!c) throw new MathError('No rule fits this transform. Give all letters a value, and it can be calculated with numbers.')
      return talbots(a, c)
    }
    const f = backExpr(b, at !== null), q = quotient(e, 's'), p = q && places(q)
    a.answer = `f(t)=${nice(f)}${b.more ? '+\\cdots' : ''}`; a.store = plain(f)
    a.say = b.near ? 'The roots of the denominator have no simple formula, so the numbers are rounded.' : `The signal is exact${at === null && !b.parts.some(x => x.v < 0) ? ', for t > 0' : ''}.`
    if (b.more) a.notes.push('The signal goes on for ever. The answer shows the parts that start first.')
    if (!b.near) a.proof = EXACT(b.how); a.steps = rules(b.how, 'Result')
    partial(a, b.splits); delayed(a, b)
    if (p) {
      roots(a, e, 's', p, letters)
      const re = p.poles.map(x => x[0]), lo = at === null ? Math.max(-Infinity, ...re) : Math.max(-Infinity, ...re.filter(x => x < at)), hi = at === null ? Infinity : Math.min(Infinity, ...re.filter(x => x > at))
      if (at !== null && re.some(x => Math.abs(x - at) < 1e-9)) throw new MathError('The place in the region cannot be next to a pole. Choose another value of Re s.')
      const d = plane(p, 's', lo, hi); if (d && !letters.length) a.drawings = [d]
      if (at === null && q && !letters.length) theorems(a, q, e)
    }
    if (c) {
      const g = curve(f, 't'), poles = b.splits.flatMap(x => x.s.modes.map(m => m.p)), late = Math.max(0, ...b.parts.map(x => x.v)), two = at !== null && b.parts.some(x => !zero(x.left)), T = two ? Math.max(span(poles, late), 4 / Math.min(...poles.map(x => Math.abs(x[0]) || 1), 4)) : span(poles, late), lo = two ? -T : Math.min(0, ...b.parts.map(x => x.v))
      if (b.parts.length) a.plots.push({ title: 'The signal', xLabel: 't', series: [line('f', curveOf(x => g([x + 1e-9, 0])[0], lo, b.more ? late : T, 600), 0)], ...(b.d.length && { note: 'An impulse is not drawn.' }) })
    }
    return a
  })
}
/** The inverse transform by numbers, along a contour around the left half plane. */
function talbot(F: (z: Z) => Z, x: number, M: number): number {
  const r = (2 * M) / (5 * x), z0 = F([r, 0]); let v = 0.5 * Math.exp(r * x) * z0[0]
  for (let k = 1; k < M; k++) { const o = (k * Math.PI) / M, c = 1 / Math.tan(o), q = F([r * o * c, r * o]), g = Math.exp(r * o * c * x), C = g * Math.cos(r * o * x), S = g * Math.sin(r * o * x), w = o + (o * c - 1) * c, a = q[0] * C - q[1] * S, b = q[0] * S + q[1] * C; v += a - b * w }
  return (r / M) * v
}
/** The same along a vertical line, as an alternating series with Euler's average. It also works with cuts that reach far up. */
function upright(F: (z: Z) => Z, x: number, A: number): number {
  const re = (k: number) => F([A / (2 * x), (k * Math.PI) / x])[0]; let v = 0.5 * re(0), out = 0, c = 1
  for (let k = 1; k <= 30; k++) v += (k % 2 ? -1 : 1) * re(k)
  for (let k = 0; k <= 12; k++) { if (k) { v += ((30 + k) % 2 ? -1 : 1) * re(30 + k); c = (c * (13 - k)) / k } out += (c * v) / 4096 }
  return (Math.exp(A / 2) / x) * out
}
function talbots(a: NumAnswer, F: (z: Z) => Z): NumAnswer {
  const xs = Array.from({ length: 120 }, (_, i) => 0.1 * (i + 1)), pair = (f: (x: number) => number, g: (x: number) => number) => { const v = xs.map(f), w = xs.map(g); return { v, top: Math.max(...v.map(Math.abs)), off: Math.max(...v.map((q, i) => Math.abs(q - w[i]))) } }, good = (q: { top: number; off: number }) => Number.isFinite(q.top) && q.off < 1e-3 * (q.top || 1)
  let q = pair(x => talbot(F, x, 20), x => talbot(F, x, 26)), move = 0
  // Poles on the right side need a line further to the right
  for (const d of [0, 1, 3, 6]) if (!good(q)) { move = d; const G = (z: Z) => F([z[0] + d, z[1]]); q = pair(x => upright(G, x, 19), x => upright(G, x, 23)) }
  const v = q.v.map((y, i) => y * Math.exp(move * xs[i])), off = (q.off / (q.top || 1)) * Math.abs(v[9])
  if (!good(q)) throw new MathError('No rule fits this transform, and the calculation with numbers does not settle, so the signal is not known')
  a.answer = `f(1)\\approx ${tex(v[9], 7)}`; a.store = store(+v[9].toPrecision(8)); a.say = 'No rule gives a formula here, so the signal was calculated with numbers.'; a.error = { value: Math.max(off, 1e-9 * Math.abs(v[9])), relative: null, kind: 'estimated' }
  a.plots.push({ title: 'The signal', xLabel: 't', series: [line('f', xs.map((x, i) => [x, v[i]]), 0)] }); a.tables.push({ title: 'Values', head: ['t', 'f(t)'], digits: [4, 7], rows: xs.map((x, i) => [+x.toFixed(6), v[i]]).filter((_, i) => i % 10 === 9) })
  return a
}

// ------------------------------------------------------------ Z
export const ZS = [pick('one', 'x(n) to X(z), for n ≥ 0', 'The one-sided Z-transform of a formula or a list.'), pick('two', 'x(n) to X(z), for all n', 'The two-sided Z-transform. The region of convergence is part of the answer.'), pick('back', 'X(z) back to x(n)', 'The inverse Z-transform, by partial fractions of X(z)/z.')]
const ringTex = (r: Ring): string => (r.finite ? `\\text{all }z${(r.first ?? 0) < 0 ? '' : '\\ne 0'}` : `${r.lo > 0 ? `${toLatex(r.low!)}<` : ''}\\left|z\\right|${Number.isFinite(r.hi) ? `<${toLatex(r.high!)}` : ''}`)
const reach = (poles: Z[]) => { const big = Math.max(0, ...poles.map(cabs)); return big > 1.02 ? 12 : big > 0.995 ? 24 : big > 0.05 ? Math.min(60, Math.max(10, Math.ceil(-4 / Math.log(big)))) : 10 }
export function solveZ(r: Reader): NumAnswer {
  if (r.q.method === 'back') return inverseZ(r)
  const two = r.q.method === 'two', src = r.text('x'), listIn = splitText(src).length > 1 && !/\bn\b/.test(src) && !/[a-z]\s*\(/i.test(src)
  const { raw, e, letters } = listIn ? fromList(r, src) : read(r, 'x', 'n', 'a sequence', ['k', 't'])
  return withLetters(letters, () => {
    const shown = listIn ? src : toLatex(raw), a = blank(listIn ? `x=\\left[${splitText(shown).slice(0, 12).join(',\\,')}${splitText(shown).length > 12 ? ',\\ldots' : ''}\\right],\\quad n=0,1,\\ldots` : `\\mathcal{Z}\\left\\{${shown}\\right\\}=\\sum_{n=${two ? '-\\infty' : '0'}}^{\\infty}\\left(${shown}\\right)z^{-n}`), X = ztransform(e, two)
    said(a, letters)
    if (!X) throw new MathError('No rule fits this sequence. It must be a sum of powers of n, powers such as a^n, and waves, with steps and impulses.')
    const X1 = X.finite ? X.e : simplify(X.e), one = X.finite ? null : quiet(() => factorExpr(cancel(X1))), q = quotient(X1, 'z')
    a.answer = `X(z)=${toLatex(X1)}`; a.store = plain(X1); a.say = 'The transform is exact.'; a.proof = { level: 'proved', tag: 'Exact', text: X.finite ? 'It is the sum itself.' : 'It comes from the sums of geometric series and their derivatives.' }
    if (one && X1.k === 'add' && !letters.length) a.facts.push(form('As one fraction', `X(z)=${toLatex(one)}`))
    a.facts.push(form('Region of convergence', ringTex(X)))
    const p = q && places(q)
    if (q && !two && !letters.length) theoremsZ(a, q, X1)
    if (p) { roots(a, X1, 'z', p, letters); const d = plane(p, 'z', X.lo, X.hi); if (d && !letters.length) a.drawings = [d] }
    if (!letters.length) {
      const m = reach(p?.poles ?? []), f = (k: number) => valueOf(term(e, k))[0], end = X.finite ? Math.max(8, p?.poles.length ?? 8) : m
      a.plots.push({ title: 'The sequence', xLabel: 'n', whole: true, series: [stems('x', f, two ? -Math.min(end, 20) : 0, end, 0)] })
      if (X.lo < 1 && X.hi > 1) circle(a, X1, 'Frequency response |X(e^(iω))|')
    }
    return a
  })
}
function fromList(r: Reader, src: string) { const v = splitText(src).map(q => simplify(resolve(readInput(q, r.scope), r.scope))); if (v.length > 200) throw new MathError('Use at most 200 values', 'limit'); const e = simplify(add_(...v.map((c, i) => mul_(c, fn_('dirac', sub_(n, num(i))))), ZERO)); return { raw: e, e, letters: lettersOf(e, 'n') } }
const circle = (a: NumAnswer, X: Expr, title: string) => { const c = spread(X, 'z'); a.plots.push({ title, xLabel: 'ω (radians for each step)', series: [line('size', curveOf(w => cabs(quiet(() => c([Math.cos(w), Math.sin(w)])) ?? [NaN, NaN]), 0, Math.PI, 400), 1)] }) }
function theoremsZ(a: NumAnswer, q: { n: Expr[]; d: Expr[] }, X: Expr) {
  const m = q.d.length - q.n.length, p = places(q)
  if (m >= 0) a.facts.push(form('First value: lim X(z) for z → ∞', `x(0)=${toLatex(m ? ZERO : simplify(div_(q.n[q.n.length - 1], q.d[q.d.length - 1])))}`))
  if (!p) return
  const at1 = p.poles.filter(x => Math.hypot(x[0] - 1, x[1]) < 1e-7).length, bad = at1 > 1 || p.poles.some(x => Math.hypot(x[0] - 1, x[1]) >= 1e-7 && cabs(x) > 1 - 1e-9)
  a.facts.push(bad ? fact('Final value, x(∞)', 'the theorem does not apply', 'It needs all poles of (z − 1) X(z) inside the circle with the radius 1.') : form('Final value: lim (z − 1) X(z) for z → 1', `x(\\infty)=${toLatex(at1 ? simplify(subst(cancel(simplify(mul_(sub_(z, ONE), X))), new Map([['z', ONE]]))) : ZERO)}`))
}
function inverseZ(r: Reader): NumAnswer {
  const { raw, e, letters } = read(r, 'X', 'z', 'a transform X(z)', ['x']), at = number(r, 'size', 'the value of |z| in the region of convergence')
  if (at !== null && !(at > 0)) throw new MathError('The value of |z| must be above 0')
  return withLetters(letters, () => {
    const a = blank(`\\mathcal{Z}^{-1}\\left\\{${toLatex(raw)}\\right\\}`), b = unz(e, at)
    said(a, letters)
    if (!b) throw new MathError('No rule fits this transform. It must be a quotient of polynomials in z or 1/z.')
    const x = seqExpr(b, at !== null), q = quotient(e, 'z')!, p = places(q)
    a.answer = `x(n)=${nice(x)}`; a.store = plain(x); a.say = b.near ? 'The roots of the denominator have no simple formula, so the numbers are rounded.' : `The sequence is exact${at === null ? ', for n ≥ 0' : ''}.`
    if (!b.near) a.proof = { level: 'proved', tag: 'Exact', text: 'Each partial fraction of X(z)/z belongs to one entry of the table.' }
    if (b.split.modes.length > 1) a.facts.push(form('Partial fractions of X(z)/z', nice(fractionExpr(b.split, 'z'))))
    if (p) {
      const size = p.poles.map(cabs); if (at !== null && size.some(v => Math.abs(v - at) < 1e-9)) throw new MathError('The value of |z| cannot be the size of a pole. Choose another one.')
      roots(a, e, 'z', p, letters)
      const lo = Math.max(0, ...size.filter(v => at === null || v < at)), hi = at === null ? Infinity : Math.min(Infinity, ...size.filter(v => v > at)), d = plane(p, 'z', lo, hi); if (d && !letters.length) a.drawings = [d]
      if (at === null && !letters.length) theoremsZ(a, q, e)
    }
    if (!letters.length) values(a, b, x, at === null, p?.poles ?? [])
    return a
  })
}
/** The first values, from the formula and by long division. */
function values(a: NumAnswer, b: Sequence, x: Expr, compare: boolean, poles: Z[]) {
  const f = (k: number) => valueOf(term(x, k))[0], m = reach(poles), l = compare ? longDivision(b.split, 12) : null, from = compare ? Math.min(0, ...b.d.map(q => q.at)) : -Math.min(m, 15)
  if (l) { const ok = l.every((v, k) => Math.abs(v - f(k)) < 1e-6 * (1 + Math.abs(v))); a.tables.push({ title: 'First values', head: ['n', 'By the formula', 'By long division'], digits: [0, 9, 9], rows: l.map((v, k) => [k, f(k), v]), ...(ok && { note: 'Both ways give the same values.' }) }); if (!ok) a.warnings.push('The formula and the long division do not agree, so do not use this result.') }
  a.plots.push({ title: 'The sequence', xLabel: 'n', whole: true, series: [stems('x', f, from, m, 0)] })
}

// ------------------------------------------------------------ equations
export const EQUATIONS = [pick('ode', 'Differential equation (Laplace)', 'Linear equations with constant coefficients, also with steps and impulses on the right side.'), pick('diff', 'Difference equation (Z)', 'Linear rules between neighbors of a sequence, such as y(n) − y(n−1)/2 = u(n).')]
export function solveWith(r: Reader): NumAnswer { return r.q.method === 'diff' ? difference(r) : differential(r) }
/** Nothing drives the equation: the right side is 0, also without impulses and steps. */
const quietly = (g: Expr) => !contains(g, x => x.k === 'fn' && (x.name === 'dirac' || x.name === 'heaviside')) && zero(g)
const token = (y: string, k: number) => (k ? `${y}_9${k}` : y)
function differential(r: Reader): NumAnswer {
  const src = r.text('eq'); if (!src) throw new MathError("Enter an equation, such as y'' + 3y' + 2y = e^(-t)", 'syntax')
  let o = readOde(src, r.scope)
  if (o.x === 'x' && !/(?<![A-Za-z])x(?![A-Za-z])/.test(src)) o = readOde(src, r.scope, 't')
  // Starting values that are not named are 0
  const words = r.text('start'), missing = words ? Array.from({ length: o.order }, (_, k) => k).filter(k => !new RegExp(`(?<![A-Za-z'])${o.y}\\s*'{${k}}\\s*\\(`).test(words.replace(/[′’]/g, "'"))) : [], given = readStart([words, ...missing.map(k => `${o.y}${"'".repeat(k)}(0) = 0`)].filter(Boolean).join(', '), o, r.scope), to = (e: Expr) => (o.x === 't' ? e : subst(e, new Map([[o.x, t]])))
  if (given.some(q => !zero(q.at))) throw new MathError(`The Laplace transform needs all starting values at ${o.x} = 0`)
  const all = Array.from({ length: o.order + 1 }, (_, k) => token(o.y, k)), c = all.map(v => simplify(expand(diff(o.F, v))))
  if (c.some(q => has(q, o.x) || all.some(v => has(q, v)))) throw new MathError('This way needs a linear equation with constant coefficients. The Differential equations topic of the CAS page has more methods.')
  const g = to(simplify(neg_(subst(o.F, new Map(all.map(v => [v, ZERO as Expr])))))), free = !given.length && quietly(g), y0 = Array.from({ length: o.order }, (_, k) => given.find(q => q.k === k)?.value ?? (free ? sym(`${o.y}_${k}`) : ZERO)), letters = lettersOf(add_(g, ...c, ...y0), 't').filter(q => q !== 'i')
  return withLetters(letters, () => {
    const a = blank(`${asTyped(src, r)}${given.length ? `,\\quad ${given.map(q => `${o.y}${"'".repeat(q.k)}(0)=${toLatex(q.value)}`).join(',\\;')}` : ''}`), G = laplace(g, 't')
    said(a, letters); if (free) a.notes.push(`No starting values were given, so they stay as letters: ${y0.map((_, k) => `${o.y}_${k} is ${o.y}${"'".repeat(k)}(0)`).join(', ')}.`); else if (!given.length) a.notes.push('No starting values were given, so all of them are 0.'); else if (missing.length) a.notes.push(`${missing.map(k => `${o.y}${"'".repeat(k)}(0)`).join(', ')} was not given, so it is 0.`)
    if (!G) throw new MathError('No rule gives the Laplace transform of the right side')
    const A = simplify(add_(...c.map((q, k) => mul_(q, pow_(s, k))))), start = simplify(expand(add_(...c.flatMap((q, k) => Array.from({ length: k }, (_, j) => mul_(q, pow_(s, k - 1 - j), y0[j]))), ZERO)))
    const Y0 = simplify(div_(add_(G.e, start), A)), Y = contains(Y0, x => x.k === 'pow' && has(x.e, 's')) ? Y0 : cancel(Y0), b = unlaplace(Y)
    a.facts.push(form('Transformed equation', `\\left(${toLatex(A)}\\right)Y(s)=${toLatex(simplify(G.e))}${zero(start) ? '' : `+${start.k === 'add' ? `\\left(${toLatex(start)}\\right)` : toLatex(start)}`}`), form('Solved for Y(s)', `Y(s)=${toLatex(quiet(() => factorExpr(Y)) ?? Y)}`))
    if (!b) throw new MathError('The transform Y(s) was found, but no rule gives its inverse')
    const f = backExpr(b), out = simplify(subst(f, new Map([['t', sym(o.x)]])))
    a.answer = `${o.y}(${o.x})=${nice(out)}${b.more ? '+\\cdots' : ''}`; a.store = plain(out)
    partial(a, b.splits, 'Y(s)'); delayed(a, b); a.steps = rules([...G.how, ...b.how], 'Result')
    a.say = `The equation became an algebraic equation for Y(s), which was turned back into a signal for ${o.x} > 0.`
    // The solution goes back into the equation at some places between the jumps
    const ok = b.more || [0.37, 1.31, 2.93, 5.17].every(x => { const h = simplify(stepsAt(f, 't', x)), put = new Map(all.map((v, k): [string, Expr] => { let d = h; for (let i = 0; i < k; i++) d = diff(d, 't'); return [v, d] })), v = valueOf(subst(stepsAt(sub_(add_(...c.map((q, k) => mul_(q, put.get(token(o.y, k))!))), g), 't', x), new Map([['t', num(Math.round(x * 100), 100)]]))), size = 1 + Math.abs(valueOf(subst(h, new Map([['t', num(Math.round(x * 100), 100)]])))[0]); return Math.hypot(...v) < 1e-6 * size })
    if (ok && !b.near && !b.more) a.proof = { level: 'proved', tag: 'Checked', text: 'The solution was put back into the equation, and both sides agree.' }
    else if (!ok) a.warnings.push('The solution does not fit the equation at every place that was tested, so do not use it.')
    if (b.near) a.notes.push('The roots of the denominator have no simple formula, so the numbers are rounded.')
    if (!letters.length) {
      const q = curve(f, 't'), h = curve(g, 't'), poles = b.splits.flatMap(x => x.s.modes.map(m => m.p)), T = span(poles, Math.max(0, ...b.parts.map(x => x.v))), sharp = contains(g, x => x.k === 'fn' && x.name === 'dirac')
      a.plots.push({ title: 'The solution', xLabel: o.x, series: [line(o.y, curveOf(x => q([x + 1e-9, 0])[0], 0, T, 600), 0), ...(sharp || zero(g) ? [] : [line('right side', curveOf(x => h([x + 1e-9, 0])[0], 0, T, 600), 1)])] })
      const p = quotient(div_(ONE, A), 's'), w = p && places(p), d = w && plane(w, 's', null, null, 'These poles come from the left side alone.'); if (d) a.drawings = [d]
    }
    return a
  })
}
/** Reads y(n − 1), y[n+2] or y_{n-1} as letters that stand for the shifted values. */
function readRule(src: string, scope: Scope, inputs: string[] = []): { F: Expr; y: string; x: string | null; ks: Map<string, Set<number>>; show: string } {
  const ks = new Map<string, Set<number>>(), skip = new Set(['u', ...Object.keys(scope.fns).filter(q => q.length === 1)])
  const put = (all: string, f: string, sign?: string, k?: string) => { if (skip.has(f) && !inputs.includes(f)) return all; const d = k ? (sign === '+' ? 1 : -1) * Number(k) : 0; if (Math.abs(d) > 20) throw new MathError('Shifts of up to 20 steps are supported', 'limit'); ks.set(f, (ks.get(f) ?? new Set()).add(d)); return ` ${f}_9${50 + d} ` }
  const flat = src.replace(/−/g, '-').replace(/([A-Za-z]+)\s*\[([^[\]]*)\]/g, '$1($2)').replace(/(?<![A-Za-z])([A-Za-z])\s*[[(]\s*n\s*(?:([+-])\s*(\d+)\s*)?[\])]/g, put).replace(/(?<![A-Za-z])([A-Za-z])_\{?\s*n\s*(?:([+-])\s*(\d+))?\s*\}?/g, put), letters = [...ks.keys()]
  const y = letters.includes('y') ? 'y' : letters.find(q => !inputs.includes(q)); if (!y) throw new MathError('Write the rule with a sequence of n, such as y(n) - 0.5 y(n-1) = u(n)', 'syntax')
  const x = letters.find(q => q !== y) ?? null, own: Scope = { ...scope, vars: Object.fromEntries(Object.entries(scope.vars).filter(([q]) => !letters.includes(q) && q !== 'n')) }, e = readInput(flat, own)
  if (e.k !== 'rel' || e.op !== '=') throw new MathError('Enter a rule with an = sign, such as y(n) - 0.5 y(n-1) = u(n)', 'syntax')
  const bound = ['n', ...letters.flatMap(q => [...ks.get(q)!].map(k => `${q}_9${50 + k}`))], show = toLatex(e).replace(/([A-Za-z])_\{9(\d\d)\}/g, (_, f, k) => { const d = Number(k) - 50; return `${f}(n${d ? (d > 0 ? `+${d}` : d) : ''})` })
  return { F: simplify(sub_(resolve(e.l, own, bound), resolve(e.r, own, bound))), y, x, ks, show }
}
/** The coefficients of f(n + k), by k. They must be constants. */
const weights = (F: Expr, f: string, ks: Set<number>, bound: string[]): Map<number, Expr> => new Map([...ks].map(k => { const c = simplify(expand(diff(F, `${f}_9${50 + k}`))); if (has(c, 'n') || bound.some(b => has(c, b))) throw new MathError('This way needs a linear rule with constant coefficients'); return [k, c] as [number, Expr] }).filter(q => !zero(q[1])))
function difference(r: Reader): NumAnswer {
  const src = r.text('rule'); if (!src) throw new MathError('Enter a rule, such as y(n) - 0.5 y(n-1) = u(n)', 'syntax')
  const R = readRule(src, r.scope); if (R.x) throw new MathError(`Write the input ${R.x}(n) as a formula of n, or use the Transfer function topic`)
  const names = [...R.ks.get(R.y)!].map(k => `${R.y}_9${50 + k}`), c = weights(R.F, R.y, R.ks.get(R.y)!, names), top = Math.max(...c.keys()), low = Math.min(...c.keys()), N = top - low, g0 = simplify(neg_(subst(R.F, new Map(names.map(v => [v, ZERO as Expr]))))), move = (e: Expr, k: number) => (k ? simplify(subst(e, new Map([['n', add_(n, num(k))]]))) : e)
  if (!N) throw new MathError('This rule has only one place of the sequence, so there is nothing to solve')
  const given = new Map<number, Expr>()
  for (const p of r.text('first').replace(/−/g, '-').split(/[,;\n]| and /).map(q => q.trim()).filter(Boolean)) { const m = new RegExp(`^${R.y}\\s*(?:[[(]\\s*(-?\\d+)\\s*[\\])]|_\\{?(-?\\d+)\\}?)\\s*=\\s*(.+)$`).exec(p); if (!m) throw new MathError(`Write a starting value as ${R.y}(0) = 1. "${p}" could not be read.`, 'syntax'); given.set(Number(m[1] ?? m[2]), simplify(resolve(readInput(m[3], r.scope), r.scope))) }
  const free = !given.size && quietly(g0); if (free) for (let i = 0; i < N; i++) given.set(i, sym(`${R.y}_${i}`))
  const at = [...given.keys()].sort((a, b) => a - b), before = !at.length || at[at.length - 1] === -1, want = Array.from({ length: N }, (_, i) => (before ? i - N : i))
  if (at.length && (at.length !== N || at.some((v, i) => v !== want[i]))) throw new MathError(`This rule needs ${N === 1 ? 'one starting value' : `${N} starting values`}: ${R.y}(${Array.from({ length: N }, (_, i) => i).join(`), ${R.y}(`)}), or ${R.y}(${Array.from({ length: N }, (_, i) => -1 - i).join(`), ${R.y}(`)})`)
  const y0 = (i: number) => given.get(i) ?? ZERO, letters = lettersOf(add_(g0, ...c.values(), ...given.values()), 'n').filter(q => q !== 'i')
  return withLetters(letters, () => {
    // Values before 0 go with the delays y(n − j), and values from 0 on with y(n + j)
    const g = move(g0, before ? -top : -low), G = ztransform(g), a = blank(`${R.show}${at.length ? `,\\quad ${at.map(k => `${R.y}(${k})=${toLatex(given.get(k)!)}`).join(',\\;')}` : ''}`)
    said(a, letters); if (free) a.notes.push(`No starting values were given, so they stay as letters: ${at.map(k => `${R.y}_${k} is ${R.y}(${k})`).join(', ')}.`); if (!at.length) a.notes.push(`No starting values were given, so ${R.y}(n) is 0 for n < 0.`)
    if (!G) throw new MathError('No rule gives the Z-transform of the right side')
    const w = [...c].map(([k, q]) => [before ? top - k : k - low, q] as [number, Expr]), A = simplify(add_(...w.map(([j, q]) => mul_(q, pow_(z, before ? -j : j))))), B = simplify(expand(add_(...w.flatMap(([j, q]) => Array.from({ length: j }, (_, i) => (before ? neg_(mul_(q, y0(-1 - i), pow_(z, i + 1 - j))) : mul_(q, y0(i), pow_(z, j - i))))), ZERO)))
    const Y = cancel(simplify(div_(add_(G.e, B), A))), b = unz(Y)
    a.facts.push(form('Transformed rule', `\\left(${toLatex(A)}\\right)Y(z)=${toLatex(simplify(add_(G.e, B)))}`), form('Solved for Y(z)', `Y(z)=${toLatex(quiet(() => factorExpr(Y)) ?? Y)}`))
    if (!b) throw new MathError('The transform Y(z) was found, but no rule gives its inverse')
    const y = seqExpr(b), f = (k: number) => valueOf(term(y, k))[0]
    if (b.split.modes.length > 1) a.facts.push(form('Partial fractions of Y(z)/z', nice(fractionExpr(b.split, 'z'))))
    a.answer = `${R.y}(n)=${nice(y)}`; a.store = plain(y); a.say = 'The rule became an algebraic equation for Y(z), which was turned back into a formula for n ≥ 0.'
    // The rule itself, step by step
    const num0 = new Map([...given].map(([k, v]) => [k, valueOf(v)[0]])), run = new Map<number, number>(num0), W = w.map(([j, q]) => [j, valueOf(q)[0]] as [number, number]), lead = W.find(q => q[0] === (before ? 0 : N))![1], last = 14
    for (let k = before ? 0 : N; k <= last; k++) { const m = before ? k : k - N; let v = valueOf(term(g, m))[0]; for (const [j, q] of W) { const i = before ? k - j : m + j; if (i !== k) v -= q * (run.get(i) ?? 0) } run.set(k, v / lead) }
    const ks = Array.from({ length: last + 1 }, (_, k) => k), ok = ks.every(k => Math.abs(f(k) - run.get(k)!) < 1e-6 * (1 + Math.abs(run.get(k)!)))
    if (ok) a.proof = { level: 'proved', tag: 'Checked', text: `The rule, applied step by step, gives the same values up to n = ${last}.` }; else a.warnings.push('The formula does not agree with the rule, so do not use it.')
    if (b.near) a.notes.push('The roots of the denominator have no simple formula, so the numbers are rounded.')
    if (!letters.length) { const p = b.split.modes.map(m => m.p); a.tables.push({ title: 'First values', head: ['n', 'By the formula', 'By the rule'], digits: [0, 9, 9], rows: ks.map(k => [k, Math.abs(f(k)) < 1e-12 ? 0 : f(k), run.get(k)!]) }); a.plots.push({ title: 'The solution', xLabel: 'n', whole: true, series: [stems(R.y, f, 0, reach(p), 0)] }); const q = quotient(div_(ONE, A), 'z'), v = q && places(q), d = v && plane(v, 'z', null, null, 'These poles come from the left side alone.'); if (d) a.drawings = [d] }
    return a
  })
}

// ------------------------------------------------------------ transfer functions
export const TRANSFERS = [pick('ode', 'From a differential equation', 'H(s) is Y(s)/X(s) with all starting values 0.'), pick('diff', 'From a difference equation', 'H(z) is Y(z)/X(z) with all starting values 0.'), pick('s', 'H(s) itself', 'The behavior of a system with a known H(s).'), pick('z', 'H(z) itself', 'The behavior of a system with a known H(z).')]
/** H from an equation between an output y and an input: a difference equation, or a differential equation. `full` is the order before factors cancel. */
export function fromEquation(r: Reader, disc: boolean): { H: Expr; asked: string; full: number } {
  let H: Expr, asked: string, full = 0
  if (disc) {
    const R = readRule(r.text('rule'), r.scope, ['x', 'u', 'r', 'v']); if (!R.x) throw new MathError('The rule needs an output y(n) and an input x(n), such as y(n) - 0.5 y(n-1) = x(n)', 'syntax')
    const b = [R.y, R.x].flatMap(q => [...R.ks.get(q)!].map(k => `${q}_9${50 + k}`)), [c, d] = [R.y, R.x].map(q => weights(R.F, q, R.ks.get(q)!, b)), poly = (l: Map<number, Expr>) => add_(...[...l].map(([k, q]) => mul_(q, pow_(z, k))), ZERO)
    if (!zero(subst(R.F, new Map(b.map(q => [q, ZERO as Expr]))))) throw new MathError('Every part of the rule must have y(n) or x(n) in it')
    H = simplify(neg_(div_(poly(d), poly(c)))); asked = R.show; full = Math.max(...c.keys()) - Math.min(...c.keys())
  } else {
    const src = r.text('eq'); if (!src) throw new MathError("Enter an equation, such as y'' + 3y' + 2y = x", 'syntax')
    const x = ['x', 'u', 'r', 'v', 'f'].find(q => new RegExp(`(?<![A-Za-z_])${q}(?![A-Za-z_])`).test(src)); if (!x) throw new MathError("The equation needs an output y and an input x, such as y' + 2y = x", 'syntax')
    const { text: flat } = primesOut(src.replace(new RegExp(`(?<![A-Za-z])${x}\\s*\\(\\s*t\\s*\\)`, 'g'), ` ${x} `).replace(/(?<![A-Za-z])y\s*\(\s*t\s*\)/g, ' y '), new Set(['y', x])), own: Scope = { ...r.scope, vars: Object.fromEntries(Object.entries(r.scope.vars).filter(([q]) => q !== 'y' && q !== x)), fns: Object.fromEntries(Object.entries(r.scope.fns).filter(([q]) => q !== x)) }, e = readInput(flat, own), names = (q: string) => Array.from({ length: 7 }, (_, k) => token(q, k)), b = [...names('y'), ...names(x)]
    if (e.k !== 'rel' || e.op !== '=') throw new MathError("Enter an equation with an = sign, such as y' + 2y = x", 'syntax')
    const F = simplify(sub_(resolve(e.l, own, b), resolve(e.r, own, b))), poly = (q: string) => add_(...names(q).map((w, k) => { const c = simplify(expand(diff(F, w))); if (has(c, 't') || b.some(y => has(c, y))) throw new MathError('This needs a linear equation with constant coefficients'); return mul_(c, pow_(s, k)) }))
    if (!zero(subst(F, new Map(b.map(q => [q, ZERO as Expr]))))) throw new MathError(`Every part of the equation must have y or ${x} in it`)
    if (zero(poly('y'))) throw new MathError('The equation needs the output y')
    H = simplify(neg_(div_(poly(x), poly('y')))); full = (toPoly(expand(poly('y')), 's') ?? [ZERO]).length - 1; asked = asTyped(src, r)
  }
  return { H, asked, full }
}
export function solveTransfer(r: Reader): NumAnswer {
  const m = r.q.method, disc = m === 'diff' || m === 'z', v = disc ? 'z' : 's'
  let H: Expr, asked: string, full = 0
  if (m === 's' || m === 'z') { const q = read(r, m === 's' ? 'H' : 'Hz', v, `the transfer function H(${v})`, ['x']); H = q.e; asked = `H(${v})=${toLatex(q.raw)}` }
  else ({ H, asked, full } = fromEquation(r, disc))
  const letters = lettersOf(H, v).filter(q => q !== 'i')
  return withLetters(letters, () => {
    const h = cancel(H), q = quotient(h, v); if (!q) throw new MathError(`H(${v}) must be a quotient of polynomials`)
    const a = blank(asked), p = places(q), order = q.d.length - 1, at = disc ? ONE : ZERO, dc = quiet(() => { const d = simplify(subst(toPoly(expand(q.den), v) ? q.den : ONE, new Map([[v, at]]))); return zero(d) ? null : simplify(subst(h, new Map([[v, at]]))) })
    said(a, letters)
    const real = p ? p.poles.map(x => (disc ? cabs(x) : x[0])) : [], edge = disc ? 1 : 0, off = Math.max(...real, -Infinity), stable = off < edge - 1e-9, twice = p ? p.poles.some((x, i) => Math.abs(real[i] - edge) < 1e-9 && p.poles.some((y, j) => j !== i && Math.hypot(x[0] - y[0], x[1] - y[1]) < 1e-6)) : false, border = Math.abs(off - edge) <= 1e-9 && !twice
    a.answer = `H(${v})=${toLatex(h)}`; a.store = plain(h); a.say = p ? (stable ? disc || q.n.length <= q.d.length ? `The system is stable${letters.length ? ' for these letters' : ''}, because every pole ${disc ? 'lies inside the circle with the radius 1' : 'has a real part below 0'}.` : 'Every pole has a real part below 0, but the gain grows with the frequency, so even a small fast input can give a large output.' : border ? `The system is on the border of stability: a single pole lies on the ${disc ? 'circle with the radius 1' : 'imaginary axis'}.` : `The system is not stable, because a pole ${disc ? 'does not lie inside the circle with the radius 1' : 'does not have a real part below 0'}.`) : 'This is the transfer function.'
    if (p) roots(a, h, v, p, letters)
    a.facts.push(fact('Order', String(order)), ...(dc ? [form(`Gain for a constant input, H(${disc ? 1 : 0})`, toLatex(dc))] : [fact('Gain for a constant input', 'without limit', 'A pole lies at the place for a constant input.')]))
    if (full > order) a.warnings.push('A factor cancels in H, so a part of the system does not show in it. That part can still be unstable.')
    if (q.n.length > q.d.length) { a.warnings.push(disc ? 'The output needs values of the input that come later, so the system cannot run in real time.' : 'The system takes derivatives of its input, so its answer to a step has impulses.') }
    if (p) { const d = plane(p, v, null, null); if (d && !letters.length) a.drawings = [d] }
    if (disc) {
      const hn = unz(h), sn = unz(simplify(mul_(h, div_(z, sub_(z, ONE)))))
      if (hn) a.facts.push(form('Answer to an impulse', `h(n)=${nice(seqExpr(hn))}`)); if (sn) a.facts.push(form('Answer to a step', nice(seqExpr(sn))))
      if (!letters.length && hn && sn) { const e1 = seqExpr(hn), e2 = seqExpr(sn), m = reach(p?.poles ?? []); a.plots.push({ title: 'Answer to an impulse', xLabel: 'n', whole: true, series: [stems('h', k => valueOf(term(e1, k))[0], 0, m, 0)] }, { title: 'Answer to a step', xLabel: 'n', whole: true, series: [stems('step', k => valueOf(term(e2, k))[0], 0, m, 1)] }); circle(a, h, 'Gain |H(e^(iω))|') }
    } else {
      const ht = unlaplace(h), st = unlaplace(simplify(div_(h, s)))
      if (ht) a.facts.push(form('Answer to an impulse', `h(t)=${nice(backExpr(ht))}`)); if (st) a.facts.push(form('Answer to a step', nice(backExpr(st))))
      if (!letters.length && ht && st) {
        const T = span(p?.poles ?? []), [c1, c2] = [ht, st].map(b => curve(backExpr(b), 't')), c = spread(h, 's'), size = [...(p?.poles ?? []), ...(p?.zeros ?? [])].map(cabs).filter(x => x > 1e-6), lo = Math.log10(Math.min(1, ...size)) - 1, hi = Math.log10(Math.max(1, ...size)) + 1
        a.plots.push({ title: 'Answer to an impulse and to a step', xLabel: 't', series: [line('impulse', curveOf(x => c1([x + 1e-9, 0])[0], 0, T, 500), 0), line('step', curveOf(x => c2([x + 1e-9, 0])[0], 0, T, 500), 1)], ...(ht.d.length && { note: 'The impulse in h(t) is not drawn.' }) }, { title: 'Gain |H(iω)|', xLabel: 'ω', yLabel: 'dB', logX: true, series: [line('gain', Array.from({ length: 400 }, (_, i): [number, number] => { const w = 10 ** (lo + ((hi - lo) * i) / 399); return [w, 20 * Math.log10(cabs(c([0, w])))] }), 2)] })
      }
    }
    return a
  })
}

// ------------------------------------------------------------ laws and tables
export const LAWS = [pick('laws', 'Laws of the Laplace transform', 'Every law with your own functions: once directly, and once by the law.'), pick('zlaws', 'Laws of the Z-transform', 'Every law with your own sequences: once directly, and once by the law.'), pick('pairs', 'Table of Laplace transforms', 'Common signals with their transforms and regions of convergence.'), pick('zpairs', 'Table of Z-transforms', 'Common sequences with their transforms and regions of convergence.')]
const PAIRS = ['delta(t)', 'u(t)', 't', 't^2', 't^3', 'sqrt(t)', '1/sqrt(t)', 'e^(-a t)', 't e^(-a t)', 't^2 e^(-a t)', '1-e^(-a t)', 'sin(b t)', 'cos(b t)', 't sin(b t)', 't cos(b t)', 'e^(-a t) sin(b t)', 'e^(-a t) cos(b t)', 'sinh(b t)', 'cosh(b t)', 'u(t-c)', 'delta(t-c)', 'sin(b t)/t', 'ln(t)', 'erf(sqrt(t))', 'e^(-t^2)']
const ZPAIRS = ['delta(n)', 'delta(n-3)', 'u(n)', 'n', 'n^2', 'n^3', 'a^n', 'n a^n', 'n^2 a^n', '(-1)^n', 'sin(b n)', 'cos(b n)', 'a^n sin(b n)', 'a^n cos(b n)', 'u(n-3)', 'u(n)-u(n-4)']
const agree = (a: Expr, b: Expr, v: string, from: number) => [1.137, 1.91, 3.3].every(k => { const m = new Map([[v, num(Math.round((from + k) * 1000), 1000)]]), p = quiet(() => valueOf(subst(a, m))), q = quiet(() => valueOf(subst(b, m))); return !!p && !!q && Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-8 * (1 + Math.hypot(...p)) })
export function solveLaws(r: Reader): NumAnswer {
  const m = r.q.method, disc = m === 'zlaws' || m === 'zpairs', v = disc ? 'n' : 't', S1 = disc ? 'z' : 's'
  if (m === 'pairs' || m === 'zpairs') {
    const own: Scope = { ...r.scope, vars: Object.fromEntries(Object.entries(r.scope.vars).filter(([q]) => !['a', 'b', 'c', 't', 'n'].includes(q))) }, a = blank(disc ? 'X(z)=\\sum_{n=0}^{\\infty}x(n)\\,z^{-n}' : 'F(s)=\\int_{0}^{\\infty}f(t)\\,e^{-st}\\,dt'), rows: string[][] = []
    for (const f of disc ? ZPAIRS : PAIRS) { const e = simplify(resolve(readInput(f, own), own, [v])); withLetters(['a', 'b', 'c'], () => { const F = disc ? null : laplace(e, 't'), X = disc ? ztransform(e) : null; if (F) rows.push([f, plain(F.e), Number.isFinite(F.lo) ? `Re s > ${plain(F.low!)}` : 'all s']); if (X) rows.push([f, plain(X.e), X.finite ? (X.lo === 0 && zero(sub_(X.e, ONE)) ? 'all z' : 'z ≠ 0') : `|z| > ${plain(X.low!)}`]) }) }
    a.answer = `\\text{${rows.length} pairs}`; a.say = 'Every entry was calculated now by the same rules as the other topics. The letters a, b and c are positive.'
    a.tables.push(table(disc ? 'Z-transforms' : 'Laplace transforms', [disc ? 'x(n), for n ≥ 0' : 'f(t), for t ≥ 0', disc ? 'X(z)' : 'F(s)', 'Region'], rows)); return a
  }
  const f = read(r, disc ? 'x1' : 'f', v, 'the first function'), g = read(r, disc ? 'x2' : 'g', v, 'the second function'), c = simplify(resolve(r.expr('a', 'the number a'), r.scope)), k = disc ? r.whole('k', 'the delay', 1, 20) : 0, letters = [...new Set([...f.letters, ...g.letters, ...lettersOf(c)])]
  return withLetters(letters, () => {
    const T = (e: Expr) => (disc ? ztransform(e) : laplace(e, 't')), F0 = T(f.e), G0 = T(g.e), a = blank(disc ? `x=${toLatex(f.raw)},\\quad y=${toLatex(g.raw)}` : `f=${toLatex(f.raw)},\\quad g=${toLatex(g.raw)}`)
    if (!F0 || !G0) throw new MathError('Both functions need a transform. Choose simpler ones, such as powers, exponentials and waves.')
    if (!(valueOf(c)[0] > 0)) throw new MathError('Use a positive number for a')
    said(a, letters)
    const F = F0.e, G = G0.e, X = sym(v), S0 = sym(S1), at = (e: Expr, w: string, y: Expr) => simplify(subst(e, new Map([[w, y]]))), rows: [string, string, Expr | null, Expr][] = [], late = (e: Expr, d: Expr) => mul_(at(e, v, sub_(X, d)), fn_('heaviside', sub_(X, d))), smooth = !broken(f.e, v)
    rows.push(['Sum', disc ? '2x + 3y gives 2X + 3Y' : '2f + 3g gives 2F + 3G', add_(mul_(num(2), f.e), mul_(num(3), g.e)), add_(mul_(num(2), F), mul_(num(3), G))])
    if (disc) {
      rows.push(['Delay', `x(n − k) u(n − k) gives z^(−k) X(z), here k = ${k}`, late(f.e, num(k)), mul_(pow_(z, -k), F)], ['Advance', 'x(n + 1) gives z (X(z) − x(0))', at(f.e, 'n', add_(n, ONE)), mul_(z, sub_(F, term(f.e, 0)))], ['Factor a^n', 'a^n x(n) gives X(z/a)', mul_(pow_(c, n), f.e), at(F, 'z', div_(z, c))], ['Factor n', 'n x(n) gives −z X′(z)', mul_(n, f.e), neg_(mul_(z, diff(F, 'z')))])
    } else {
      rows.push(['Delay', 'f(t − a) u(t − a) gives e^(−as) F(s)', late(f.e, c), mul_(pow_(sym('e'), neg_(mul_(c, s))), F)], ['Factor e^(−at)', 'e^(−at) f(t) gives F(s + a)', mul_(pow_(sym('e'), neg_(mul_(c, t))), f.e), at(F, 's', add_(s, c))], ['Scale', 'f(at) gives F(s/a)/a', at(f.e, 't', mul_(c, t)), div_(at(F, 's', div_(s, c)), c)], ['Factor t', 't f(t) gives −F′(s)', mul_(t, f.e), neg_(diff(F, 's'))])
      const start = smooth ? quiet(() => simplify(subst(f.e, new Map([['t', ZERO]])))) : null
      if (start) rows.push(['Derivative', 'f′(t) gives s F(s) − f(0)', simplify(diff(f.e, 't')), sub_(mul_(s, F), start)])
      if (smooth) { const J = quiet(() => antiderivative(f.e, 't')); if (J) rows.push(['Integral', '∫ f from 0 to t gives F(s)/s', simplify(sub_(J, at(J, 't', ZERO))), div_(F, s)]) }
      if (smooth && !broken(g.e, 't')) { const w = sym('x_9'), J = quiet(() => antiderivative(simplify(expand(mul_(at(f.e, 't', w), at(g.e, 't', sub_(t, w))))), 'x_9')); if (J) rows.push(['Convolution', '∫ f(x) g(t − x) dx from 0 to t gives F(s) G(s)', simplify(expand(sub_(at(J, 'x_9', t), at(J, 'x_9', ZERO)))), mul_(F, G)]) }
    }
    let good = 0
    const out = rows.map(([name, law, e, by]) => { const d = quiet(() => T(simplify(e!))), q = simplify(by), ok = !!d && (zero(sub_(d.e, q)) || agree(d.e, q, S1, 'lo' in d && Number.isFinite(d.lo) ? Math.max(0, d.lo) : 0)); if (ok) good++; return [name, law, d ? plain(d.e) : 'no rule', plain(q), ok ? 'yes' : d ? 'no' : 'not tested'] })
    if (disc) { const l = (e: Expr) => Array.from({ length: 10 }, (_, i) => valueOf(term(e, i))[0]), x = l(f.e), y = l(g.e), w = unz(simplify(mul_(F, G))), sum = x.map((_, i) => x.slice(0, i + 1).reduce((q, u, j) => q + u * y[i - j], 0)), ok = !!w && sum.every((q, i) => Math.abs(q - valueOf(term(seqExpr(w), i))[0]) < 1e-7 * (1 + Math.abs(q))); if (ok) good++; out.push(['Convolution', 'Σ x(k) y(n − k) gives X(z) Y(z)', w ? 'first 10 values compared' : 'no rule', plain(simplify(mul_(F, G))), ok ? 'yes' : w ? 'no' : 'not tested']) }
    a.answer = `\\text{${good} of ${out.length} laws agree}`; a.ok = good === out.length; a.say = good === out.length ? 'Both ways give the same transform for every law.' : 'Some laws could not be tested with these functions.'
    a.facts.push(form(disc ? 'Transforms' : 'Transforms', disc ? `X(z)=${toLatex(F)},\\quad Y(z)=${toLatex(G)}` : `F(s)=${toLatex(F)},\\quad G(s)=${toLatex(G)}`)); void S0; void I; void isNum
    a.tables.push(table('The laws', ['Law', 'What it says', 'Directly', 'By the law', 'Equal'], out)); return a
  })
}
