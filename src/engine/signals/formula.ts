import { contains, type Expr, has, nodeCount, sym } from '../ast'
import { compileC, type CF } from '../complex/plane'
import { quad } from '../calculus'
import { MathError } from '../errors'
import { readInput, resolve } from '../evaluate'
import { fact, line, pick } from '../model/change'
import { blank, curveOf, quiet, type Reader, store, tex, text } from '../numerical/read'
import type { NumAnswer, Series as Line } from '../numerical/types'
import { table } from '../integers/read'
import { toLatex, toText } from '../print'
import { mul_, simplify } from '../simplify'
import { lettersOf, realFn, valueOf, withLetters } from './pieces'
import { coefficients } from './series'
import { backward, forward, type Impulse, type Norm, show } from './transform'

const ANGULAR = '\\omega'
export const NORMS: [string, string][] = [['angular', 'ω: ∫ f(t) e^(−iωt) dt'], ['hertz', 'f in hertz: ∫ x(t) e^(−2πift) dt'], ['unitary', 'ω with 1/√(2π) in front']]
export const TRANSFORMS = [pick('forward', 'Signal to spectrum', 'The Fourier transform of a formula. It is exact when a rule fits, and calculated with numbers when not.'), pick('back', 'Spectrum to signal', 'The inverse Fourier transform of a formula.')]
/** ω in a formula can be typed as w, omega or ω. */
const inOmega = (s: string) => s.replace(/ω|\\omega\b/g, ' omega ')
const kernel = (norm: Norm, back: boolean) => (norm === 'angular' ? [back ? '\\frac{1}{2\\pi}' : '', '\\omega t'] : norm === 'hertz' ? ['', '2\\pi f t'] : ['\\frac{1}{\\sqrt{2\\pi}}', '\\omega t'])

/** Values of the formula, where |x|, steps and the like are read for real numbers. */
export function curve(e: Expr, v: string): CF { const g = has(e, 'i') ? null : realFn(e, v); if (g) return z => [g(z[0]), 0]; const f = compileC(e, v); return z => { const q = quiet(() => f(z)); return q ?? [NaN, NaN] } }
function spikes(d: Impulse[], top: number): Line[] {
  const l = d.filter(q => !q.n).map(q => { const c = valueOf(q.c); return [valueOf(q.at)[0], Math.hypot(...c)] as const }), m = Math.max(...l.map(q => q[1]), 1e-300)
  return l.length ? [{ name: 'impulse', points: l.flatMap(([x, h]): [number, number][] => [[x, 0], [x, (h / m) * top], [x, NaN]]), look: 'main', hue: 5 }] : []
}
export function solveTransform(r: Reader): NumAnswer {
  const back = r.q.method === 'back', norm = (r.q.norm || 'angular') as Norm, given = back ? (norm === 'hertz' ? 'f' : 'omega') : 't', out = back ? 't' : norm === 'hertz' ? 'f' : 'omega'
  const src = back ? inOmega(r.text('f')) : r.text('f')
  if (!src) throw new MathError(`Enter ${back ? 'a spectrum' : 'a signal'}`, 'syntax')
  let raw = readInput(src, r.scope)
  if (raw.k === 'assign') raw = raw.value
  if (raw.k === 'rel') raw = raw.r
  let v = given
  if (!has(raw, v)) { const l = r.letters(raw).filter(q => q !== 'i'), o = [back ? 'w' : 'x', 'x', 'w'].find(q => l.includes(q)); if (o) v = o; else if (l.length === 1 && !['a', 'b', 'c', 'k'].includes(l[0])) v = l[0] }
  const e = simplify(resolve(raw, r.scope, [v])), letters = lettersOf(e, v), name = back ? 'F' : 'f', V = v === 'omega' ? ANGULAR : v
  if (e.k === 'rel' || e.k === 'list' || e.k === 'mat') throw new MathError('Enter one formula', 'type')
  return withLetters(letters, () => {
    const [front, arg] = kernel(norm, back), a = blank(`${front}\\int_{-\\infty}^{\\infty}\\left(${toLatex(raw)}\\right)e^{${back ? '' : '-'}i${arg.replace('\\omega', norm === 'hertz' ? '\\omega' : back ? V : ANGULAR).replace(/ t$/, back ? ' t' : ` ${V}`)}}\\,d${V}`)
    const left = back ? `f(t)` : norm === 'hertz' ? 'X(f)' : 'F(\\omega)', w0 = quiet(() => r.value('width', 'the width of the drawing')) ?? 0, L = w0 > 0 ? w0 : 0
    const res = back ? backward(e, v, norm, out) : forward(e, v, norm, out), f0 = letters.length ? null : curve(e, v)
    if (letters.length) a.notes.push(`${letters.join(', ')} ${letters.length > 1 ? 'have' : 'has'} no value, so ${letters.length > 1 ? 'they count' : 'it counts'} as positive.`)
    const input = back ? 'The spectrum' : 'The signal', output = back ? 'The signal' : 'The spectrum'
    if (res) {
      const F = show(res, out)
      a.answer = `${left}=${toLatex(F)}`; a.store = letters.length ? toText(F).replace(/\s{2,}/g, ' ') : toText(F).replace(/\s{2,}/g, ' ')
      a.say = `${output} is exact${res.d.length ? `, and it has ${res.d.length === 1 ? 'an impulse' : `${res.d.length} impulses`}` : ''}.`
      a.proof = { level: 'proved', tag: 'Exact', text: res.how.length === 1 ? `Rule: ${res.how[0].rule}.` : 'The table shows the rules that were used.' }
      if (res.how.length) a.steps = [table('Rules that were used', ['Part', 'Rule', back ? 'Its integral, before the change of letters' : 'Its transform in ω'], res.how.slice(0, 24).map(h => [toText(h.part), h.rule, toText(h.e).replace(/\s{2,}/g, ' ')]))]
      const G = letters.length ? null : curve(res.e, out)
      if (f0 && G) {
        const W = L || view(G, res.d), P = curveOf(x => x, -W, W, 500).map(([x]) => ({ x, z: G([x + 1e-9, 0]) })), top = Math.max(...P.map(p => Math.hypot(...p.z)).filter(q => Number.isFinite(q) && q < 1e6), 0) || 1
        const xLabel = back ? 't' : norm === 'hertz' ? 'f (Hz)' : 'ω', real = P.every(p => !(Math.abs(p.z[1]) > 1e-9 * top)), cut = (y: number) => (Math.abs(y) > 40 * mid ? NaN : y), sizes = P.map(p => Math.hypot(...p.z)).filter(Number.isFinite).sort((x, y) => x - y), mid = Math.max(sizes[Math.floor(sizes.length * 0.9)] ?? 1, 1e-12)
        const T = view(f0, []), Q = curveOf(x => f0([x + 1e-9, 0])[0], -T, T, 500), im = curveOf(x => f0([x + 1e-9, 0])[1], -T, T, 500), hasIm = im.some(p => Math.abs(p[1]) > 1e-9)
        if (!contains(e, x => x.k === 'fn' && x.name === 'dirac')) a.plots.push({ title: input, xLabel: back ? (norm === 'hertz' ? 'f (Hz)' : 'ω') : v, series: [line(hasIm ? 'real part' : back ? 'F' : name, Q, 0), ...(hasIm ? [line('imaginary part', im, 1)] : [])] })
        if (real) a.plots.push({ title: output, xLabel, series: [line(back ? 'f' : 'F', P.map(p => [p.x, cut(p.z[0])]), 0), ...spikes(res.d, Math.max(...P.map(p => Math.abs(cut(p.z[0])) || 0)) || 1)] })
        else {
          a.plots.push({ title: back ? 'Real and imaginary part of the signal' : 'Amplitude spectrum', xLabel, series: back ? [line('real part', P.map(p => [p.x, cut(p.z[0])]), 0), line('imaginary part', P.map(p => [p.x, cut(p.z[1])]), 1)] : [line('|F|', P.map(p => [p.x, cut(Math.hypot(...p.z))]), 0), ...spikes(res.d, Math.max(...P.map(p => cut(Math.hypot(...p.z)) || 0)) || 1)] })
          if (!back) { a.plots.push({ title: 'Phase spectrum', xLabel, yLabel: 'radians', series: [line('phase', P.map(p => [p.x, Math.hypot(...p.z) > 1e-9 * top ? Math.atan2(p.z[1], p.z[0]) : NaN]), 2)] }) }
        }
        if (res.d.length) a.notes.push('An impulse has no height. The drawing shows the areas of the impulses, one against the other.')
        const z0 = quiet(() => G([0, 0]))
        if (!back && !res.d.length && z0 && z0.every(Number.isFinite)) a.facts.push(fact('Area under the signal, F(0)', +z0[0].toPrecision(10), 'The spectrum at zero is the area under the signal.', 8))
      }
      if (res.d.length) a.tables.push(table('Impulses', ['At', 'Area', 'Order'], res.d.map(q => [toText(q.at), toText(q.c), q.n ? `derivative ${q.n}` : 'plain'])))
      return a
    }
    if (letters.length) throw new MathError(`No rule fits this ${back ? 'spectrum' : 'signal'}. Give ${letters.join(', ')} a value, and it can be calculated with numbers.`)
    // By numbers: the trapezoid rule is very exact for a function that fades away on both sides
    const T = wide(f0!, []), edge = Math.max(...[-T, T].map(x => Math.hypot(...f0!([x, 0])))), N = 6000, S = Array.from({ length: N + 1 }, (_, i) => { const x = -T + (2 * T * i) / N; return { x, z: f0!([x, 0]) } })
    if (S.some(p => !p.z.every(Number.isFinite))) throw new MathError('No rule fits this formula, and it has places without a value, so its transform cannot be calculated')
    if (!(edge < 1e-7 * Math.max(...S.map(p => Math.hypot(...p.z))))) throw new MathError('No rule fits this formula, and it does not fade to zero on both sides, so its transform cannot be calculated with numbers')
    const k = norm === 'hertz' ? 2 * Math.PI : 1, c = norm === 'unitary' ? 1 / Math.sqrt(2 * Math.PI) : back && norm === 'angular' ? 1 / (2 * Math.PI) : 1, sign = back ? 1 : -1, h = (2 * T) / N
    const at = (y: number): [number, number] => { let p = 0, q = 0; S.forEach(({ x, z }, i) => { const o = sign * k * x * y, C = Math.cos(o), D = Math.sin(o), m = i % N ? 1 : 0.5; p += m * (z[0] * C - z[1] * D); q += m * (z[0] * D + z[1] * C) }); return [c * h * p, c * h * q] }
    const W = L || Math.min(20, wide(z => at(z[0]), [], 1e-3, 40)) , P = Array.from({ length: 241 }, (_, i) => { const x = -W + (2 * W * i) / 240; return { x, z: at(x) } }), z0 = at(0)
    a.ok = true; a.answer = `${left}\\text{ from numbers, with }${left.replace(/\(.*\)/, '(0)')}\\approx ${tex(z0[0], 8)}`; a.store = store(z0[0]); a.say = `No rule gives a formula here, so ${output.toLowerCase()} was calculated with numbers.`
    a.plots.push({ title: input, xLabel: back ? 'ω' : v, series: [line(name, S.filter((_, i) => i % 10 === 0).map(p => [p.x, p.z[0]]), 0)] }, { title: `${output}: real and imaginary part`, xLabel: back ? 't' : norm === 'hertz' ? 'f (Hz)' : 'ω', series: [line('real part', P.map(p => [p.x, p.z[0]]), 0), line('imaginary part', P.map(p => [p.x, p.z[1]]), 1)] })
    a.tables.push({ title: 'Values', head: [out === 'omega' ? 'ω' : out, 'Real part', 'Imaginary part', 'Size'], digits: [6, 9, 9, 9], rows: P.filter((_, i) => i % 12 === 0).map(p => [+p.x.toPrecision(12), clean(p.z[0], z0), clean(p.z[1], z0), Math.hypot(...p.z)]) })
    return a
  })
}
const clean = (v: number, z: readonly number[]) => (Math.abs(v) < 1e-13 * Math.max(1, Math.hypot(...z)) ? 0 : v)
/** How far to draw: a little further than the last place that is above a hundredth of the top. */
function view(f: CF, d: Impulse[]): number {
  const far = d.length ? 1.6 * Math.max(...d.map(q => Math.abs(valueOf(q.at)[0]))) : 0, size = (x: number) => { const m = Math.max(Math.hypot(...f([x + 1e-9, 0])), Math.hypot(...f([-x + 1e-9, 0]))); return Number.isFinite(m) && m < 1e6 ? m : 0 }
  // Next to a pole at zero the height says nothing about the rest
  if (Math.hypot(...f([1e-9, 0])) > 1e6) return Math.max(far, 8)
  const xs = Array.from({ length: 3000 }, (_, i) => 0.02 * (i + 0.5)), v = xs.map(size), top = Math.max(...v, size(0)), last = (c: number) => { const i = v.findLastIndex(q => q > c * top); return i < 0 ? 0.02 : xs[i] }
  // A signal that fades slowly or never is cut where the main part ends
  const end = last(0.01), slow = last(0.06), w = end < 30 ? end : slow < 30 ? slow : last(0.3) < 55 ? Math.max(10, last(0.3)) : 10
  return Math.max(far, 1.25 * w, d.length ? 1 : 0.5)
}
/** How far to draw, so that the part with the action fills the picture. */
function wide(f: CF, d: Impulse[], small = 1e-9, most = 60): number {
  const far = d.length ? 1.6 * Math.max(...d.map(q => Math.abs(valueOf(q.at)[0]))) : 0, limit = small < 1e-6 ? small : small
  const sizes = [0.013, 0.1, 0.25, 0.5, 1, 2, 3, 4, 6, 8, 10, 15, 20, 30, 40, 60].filter(x => x <= most), at = (x: number) => Math.max(...[1, 1.07, 1.21, 1.43].map(q => { const m = Math.max(Math.hypot(...f([x * q, 0])), Math.hypot(...f([-x * q, 0]))); return Number.isFinite(m) ? m : 0 })), v = sizes.map(at), top = Math.max(...v, 1e-300)
  const i = v.findLastIndex(q => q > Math.max(limit, small < 1e-6 ? 1e-9 : 1e-3) * top), slow = v.findLastIndex(q => q > 0.03 * top), last = small < 1e-6 && i >= sizes.length - 1 ? Math.min(sizes.length - 1, slow + 1) : Math.min(sizes.length - 1, i + 1)
  return Math.max(far, small < 1e-6 && i >= sizes.length - 1 ? Math.min(20, sizes[last]) : sizes[last] * (small < 1e-6 ? 1.45 : 1), 1)
}
export const plain = (e: Expr) => toText(e).replace(/\s{2,}/g, ' ')

// ------------------------------------------------------------ Fourier series
export const FORMS = [pick('real', 'Sines and cosines', 'a₀/2 + Σ aₙ cos nωt + bₙ sin nωt'), pick('complex', 'Complex exponentials', 'Σ cₙ e^(inωt), with n from −∞ to ∞'), pick('phase', 'Amplitude and phase', 'A₀ + Σ Aₙ cos(nωt + φₙ)')]
export function solveSeries(r: Reader): NumAnswer {
  const F = r.one('f', 'the signal'), v = F.v, p = simplify(resolve(r.expr('a', 'the start of the period'), r.scope)), q = simplify(resolve(r.expr('b', 'the end of the period'), r.scope)), lo = r.value('a', 'the start of the period'), hi = r.value('b', 'the end of the period'), N = r.whole('n', 'the number of terms', 1, 200)
  if (!(hi > lo)) throw new MathError('The end of the period must be after its start')
  const T = hi - lo, w = (2 * Math.PI) / T, wE = simplify(mul_(readInput('2pi', r.scope), readPow(q, p))), show1 = Math.max(N, 12), c = coefficients(F.e, v, p, q, Math.min(200, Math.max(N, 24)), F.f), form = r.q.method, size = Math.max(...c.a.map(Math.abs), ...c.b.map(Math.abs), Math.abs(c.mean), 1e-300), z = (x: number) => (Math.abs(x) < 1e-11 * size ? 0 : x)
  const a = blank(`${toLatex(F.raw)}\\quad\\text{for }${toLatex(p)}<${v}<${toLatex(q)},\\text{ repeated}`)
  const sum = (x: number, n: number) => { let s = c.mean; for (let k = 1; k <= n; k++) s += c.a[k - 1] * Math.cos(k * w * x) + c.b[k - 1] * Math.sin(k * w * x); return s }
  // The first terms, written out
  const wt = (k: number) => { const u = toLatex(simplify(mul_(readInput(String(k), r.scope), wE, sym(v)))); return u }, co = (x: number, first: boolean, rest: string) => { const s = z(x); if (!s) return ''; const m = tex(Math.abs(s), 5); return `${s < 0 ? '-' : first ? '' : '+'}${m === '1' && rest ? '' : m}${rest}` }
  let latex = '', shown = 0
  const put = (x: number, rest: string) => { const t = co(x, !latex, rest); if (t) { latex += t; shown++ } }
  const E = Array.from({ length: c.a.length }, (_, i) => Math.hypot(c.a[i], c.b[i]))
  if (form === 'complex') { put(c.mean, ''); for (let k = 1; k <= N && shown < 7; k++) { const A = z(c.a[k - 1]) / 2, B = z(c.b[k - 1]) / 2; if (!A && !B) continue; const one = (im: number) => (A && im ? `\\left(${tex(A, 4)}${im < 0 ? '-' : '+'}${tex(Math.abs(im), 4)}i\\right)` : A ? tex(A, 4) : `${im < 0 ? '-' : ''}${tex(Math.abs(im), 4)}i`), add = (s: string) => { latex += `${latex && !s.startsWith('-') ? '+' : ''}${s}`; shown++ }; add(`${one(-B)}e^{i${wt(k)}}`); add(`${one(B)}e^{-i${wt(k)}}`) } }
  else { put(c.mean, ''); for (let k = 1; k <= N && shown < 7; k++) { const A = c.a[k - 1], B = c.b[k - 1]; if (form === 'phase') { if (z(E[k - 1])) { const ph = Math.atan2(-z(B), z(A)); const flip = Math.abs(Math.abs(ph) - Math.PI) < 1e-9; put(flip ? -E[k - 1] : E[k - 1], `\\cos\\left(${wt(k)}${ph && !flip ? `${ph < 0 ? '-' : '+'}${tex(Math.abs(ph), 4)}` : ''}\\right)`) } } else { put(A, `\\cos\\left(${wt(k)}\\right)`); put(B, `\\sin\\left(${wt(k)}\\right)`) } } }
  a.answer = `${latex || '0'}${E.some((x, i) => z(x) && (i >= N || shown >= 7)) ? '+\\cdots' : ''}`
  const n0 = E.slice(0, N).filter(x => z(x)).length
  a.say = `The series with ${N} ${N === 1 ? 'term' : 'terms'}${n0 < N ? `, of which ${n0} ${n0 === 1 ? 'is' : 'are'} not zero` : ''}. ${c.an && c.bn ? 'The formulas for all terms are exact.' : 'The coefficients were calculated with numbers.'}`
  const T1 = (name: string, x: Expr | null) => { if (x && nodeCount(x) < 90) a.facts.push({ name, value: plain(x), tex: `${name.replace('₀', '_0').replace('ₙ', '_n')}=${toLatex(x)}` }) }
  T1('a₀', c.a0); T1('aₙ', c.an); T1('bₙ', c.bn)
  if (c.an && c.bn) for (const o of c.odd) a.notes.push(`The formula does not hold for n = ${o.n}. There a = ${plain(o.a)} and b = ${plain(o.b)}.`)
  const P = curveOf(F.f, lo, hi, 400).map(([x, y]) => [x, y] as [number, number]), long = [...P.map(([x, y]) => [x - T, y] as [number, number]), [lo, NaN] as [number, number], ...P, [hi, NaN] as [number, number], ...P.map(([x, y]) => [x + T, y] as [number, number])]
  const jump = Math.abs(F.f(lo + 1e-9 * T) - F.f(hi - 1e-9 * T)) > 1e-6 * size, power = quiet(() => quad(x => F.f(x) ** 2, lo, hi, 1e-9).value / T), got = c.mean ** 2 + E.slice(0, N).reduce((s, x) => s + (x * x) / 2, 0)
  const third = Math.max(1, Math.floor(N / 3))
  a.plots.push({ title: 'The signal and the sum of its series', xLabel: v, series: [{ name: 'signal', points: long, look: 'true' }, ...(third < N ? [line(`${third} ${third === 1 ? 'term' : 'terms'}`, curveOf(x => sum(x, third), lo - T / 2, hi + T / 2, 600), 2)] : []), line(`${N} ${N === 1 ? 'term' : 'terms'}`, curveOf(x => sum(x, N), lo - T / 2, hi + T / 2, Math.max(600, 12 * N)), 0)] })
  a.plots.push({ title: 'Amplitude of each harmonic', xLabel: 'n', whole: true, series: [{ name: 'amplitude', points: [Math.abs(c.mean), ...E.slice(0, show1)].flatMap((x, i): [number, number][] => [[i, 0], [i, x], [i, NaN]]), look: 'main', hue: 0 }] })
  a.facts.push(fact('Period', T), fact('Base frequency ω', w, 'In radians for each unit of time.'), fact('Mean value', z(c.mean), undefined, 8))
  if (power && Number.isFinite(power)) a.facts.push(fact('Share of the power', `${text((100 * got) / power, 5)}%`, 'Parseval: the squares of the coefficients add up to the mean square of the signal.'))
  if (jump || P.some((s, i) => i > 0 && Math.abs(s[1] - P[i - 1][1]) > 0.25 * (Math.max(...P.map(u => u[1] || 0)) - Math.min(...P.map(u => u[1] || 0))) && Math.abs(s[1] - P[i - 1][1]) > 1e-6)) a.notes.push('Next to a jump, the sum overshoots by about 9% of the jump, with any number of terms. This is the Gibbs effect.')
  a.tables.push({ title: 'Coefficients', head: form === 'complex' ? ['n', 'Re cₙ', 'Im cₙ', '|cₙ|'] : form === 'phase' ? ['n', 'Amplitude', 'Phase (rad)', 'Frequency'] : ['n', 'aₙ', 'bₙ', 'Amplitude'], digits: [0, 9, 9, 9], rows: [form === 'real' ? [0, 2 * z(c.mean), 0, Math.abs(z(c.mean))] : [0, z(c.mean), 0, form === 'complex' ? Math.abs(z(c.mean)) : 0], ...c.a.slice(0, show1).map((A, i) => { const B = c.b[i]; return form === 'complex' ? [i + 1, z(A) / 2, -z(B) / 2, z(E[i]) / 2] : form === 'phase' ? [i + 1, z(E[i]), z(E[i]) ? Math.atan2(-z(B), z(A)) : 0, (i + 1) / T] : [i + 1, z(A), z(B), z(E[i])] })], ...(form === 'real' && { note: 'The first row is a₀, which is twice the mean value.' }) })
  a.graph = [F.latex]
  return a
}
const readPow = (q: Expr, p: Expr): Expr => simplify({ k: 'pow', b: { k: 'add', a: [q, { k: 'neg', x: p }] }, e: readInput('-1', { vars: {}, fns: {}, settings: { angle: 'rad', digits: 12, notation: 'norm', places: 4, complexForm: 'rect' } }) })
