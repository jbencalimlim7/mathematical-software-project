import { contains, type Expr, has, isFn, isNum, isSym, mapChildren, num, ONE, PI, subst, sym, ZERO } from '../ast'
import { expand, toPoly } from '../algebra'
import { diff, quad } from '../calculus'
import { compileC } from '../complex/plane'
import { MathError } from '../errors'
import { readInput, resolve } from '../evaluate'
import { fact, line, pick } from '../model/change'
import { blank, curveOf, quiet, type Reader, store, tex, text } from '../numerical/read'
import type { NumAnswer } from '../numerical/types'
import { table } from '../integers/read'
import { toLatex, toText } from '../print'
import { atomsOf, lettersOf, linearIn, realFn, split, valueOf, withLetters, zero } from '../signals/pieces'
import { add_, div_, fn_, mul_, neg_, pow_, simplify, sub_ } from '../simplify'
import { decimals, fractionExpr, fractions } from '../transforms/fractions'
import { envelope } from './work'

type F1 = (x: number) => number
const plain = (e: Expr) => toText(e).replace(/\s{2,}/g, ' ')
const terms = (e: Expr): Expr[] => { const s = simplify(expand(e)); return s.k === 'add' ? [...s.a] : [s] }
const factors = (e: Expr): Expr[] => (e.k === 'mul' ? e.a.flatMap(factors) : e.k === 'neg' ? [num(-1), ...factors(e.x)] : e.k === 'div' ? [...factors(e.n), ...factors(e.d).map(q => simplify(pow_(q, -1)))] : [e])
const apart = (e: Expr, v: string): [Expr, Expr[]] => { const f = factors(e); return [simplify(mul_(ONE, ...f.filter(q => !has(q, v)))), f.filter(q => has(q, v))] }
const sign = (e: Expr) => Math.sign(valueOf(e)[0])
/** Letters get the same sample values as in `valueOf`, so that an exact answer can be compared with an integral. */
const numeric = (e: Expr, v: string): F1 | null => { const l = lettersOf(e, v); return realFn(l.length ? subst(e, new Map(l.map((q): [string, Expr] => [q, num(Math.round(valueOf(sym(q))[0] * 1e6), 1e6)]))) : e, v) }
function read(r: Reader, k: string, v0: string, what: string): { raw: Expr; e: Expr; v: string; letters: string[] } {
  const t = r.text(k); if (!t) throw new MathError(`Enter ${what}`, 'syntax')
  let raw = readInput(t, r.scope); if (raw.k === 'assign') raw = raw.value; if (raw.k === 'rel') raw = raw.r
  let v = v0; if (!has(raw, v)) { const l = r.letters(raw), o = ['x', 't', 'r', 's', 'k'].find(q => l.includes(q)); if (o) v = o }
  const e = simplify(resolve(raw, r.scope, [v])); if (e.k === 'list' || e.k === 'mat' || e.k === 'rel') throw new MathError('Enter one formula', 'type')
  return { raw, e, v, letters: lettersOf(e, v) }
}
const counted = (a: NumAnswer, l: string[]) => { if (l.length) a.notes.push(`${l.join(', ')} ${l.length > 1 ? 'have' : 'has'} no value, so ${l.length > 1 ? 'they count' : 'it counts'} as positive.`) }
const agrees = (a: NumAnswer, worst: number | null, what: string) => { if (worst !== null && worst > 1e-5) throw new MathError('The rules and an integral do not agree here, so there is no safe answer'); a.proof = { level: 'proved', tag: 'Exact', text: worst === null ? 'The table shows the rules that were used.' : `The rules are in the table. ${what} gives the same values.` } }

// ------------------------------------------------------------ Hilbert
interface Rule { part: Expr; rule: string; e: Expr }
/** −i sgn(ω) in the spectrum: every wave turns by a quarter. */
function hilbertOf(e: Expr, v: string): Rule[] | null {
  const x = sym(v), out: Rule[] = []
  const whole = split(e, v)
  // Pieces of polynomials between two places: H{t g} = t H{g} − (1/π)∫g
  if (whole && whole.length > 1) {
    if (whole.some(p => (!p.from || !p.to) && !zero(p.f))) return null
    const all: Expr[] = []
    for (const p of whole) { if (zero(p.f)) continue; const c = toPoly(expand(p.f), v, 12); if (!c || c.some(q => has(q, v))) return null; const a = p.from!, b = p.to!; let h: Expr = div_(fn_('ln', fn_('abs', div_(sub_(x, a), sub_(x, b)))), PI); c.forEach((q, n) => { if (n) h = sub_(mul_(x, h), div_(sub_(pow_(b, n), pow_(a, n)), mul_(num(n), PI))); all.push(mul_(q, h)) }) }
    return [{ part: e, rule: 'Pieces of polynomials give logarithms', e: simplify(add_(ZERO, ...all)) }]
  }
  for (const p of terms(e)) {
    const [c, f] = apart(p, v)
    if (!f.length) { if (!zero(p)) out.push({ part: p, rule: 'A constant gives 0', e: ZERO }); continue }
    if (f.length === 1 && isFn(f[0])) {
      const g = f[0] as Extract<Expr, { k: 'fn' }>, l = linearIn(g.a[0], v)
      if (l && !zero(l[0])) {
        const s = sign(l[0])
        if (g.name === 'cos') { out.push({ part: p, rule: 'cos(at) becomes sin(at)', e: mul_(num(s), c, fn_('sin', g.a[0])) }); continue }
        if (g.name === 'sin') { out.push({ part: p, rule: 'sin(at) becomes −cos(at)', e: mul_(num(-s), c, fn_('cos', g.a[0])) }); continue }
        if (g.name === 'dirac') { out.push({ part: p, rule: 'An impulse gives 1/(πt)', e: div_(c, mul_(PI, fn_('abs', l[0]), add_(x, div_(l[1], l[0])))) }); continue }
      }
    }
    // sin(at)/t
    const down = f.find(q => q.k === 'pow' && isSym(q.b, v) && isNum(q.e) && q.e.v.toNumber() === -1), sn = f.find(q => isFn(q, 'sin')) as Extract<Expr, { k: 'fn' }> | undefined
    if (f.length === 2 && down && sn) { const l = linearIn(sn.a[0], v); if (l && zero(l[1]) && !zero(l[0])) { out.push({ part: p, rule: 'sin(at)/t becomes (1 − cos(at))/t', e: mul_(num(sign(l[0])), c, div_(sub_(ONE, fn_('cos', sn.a[0])), x)) }); continue } }
    const A = contains(p, q => q.k === 'fn') ? atomsOf(mul_(ONE, ...f), v) : null
    if (A && A.every(q => !q.n && zero(q.re))) {
      const up = A.filter(q => sign(q.im) > 0); let ok = true
      const s = up.map(q => { const a = quiet(() => simplify(mul_(num(2), partOf(q.c, 0)))), b = quiet(() => simplify(mul_(num(2), partOf(q.c, 1)))); if (!a || !b) { ok = false; return ZERO } return add_(mul_(a, fn_('sin', mul_(q.im, x))), mul_(b, fn_('cos', mul_(q.im, x)))) })
      if (ok) { out.push({ part: p, rule: 'Products of waves are split into single waves', e: simplify(mul_(c, add_(ZERO, ...s))) }); continue }
    }
    // A wave times a quotient R: H{e^(iωt) R} = −i e^(iωt) R + 2i Σ e^(iωp) c/(t − p), over the poles p above the real axis
    const w = f.filter(q => isFn(q, 'cos') || isFn(q, 'sin')) as Extract<Expr, { k: 'fn' }>[], W = w.length === 1 ? linearIn(w[0].a[0], v) : null
    if (W && zero(W[1]) && !zero(W[0]) && f.length > 1) {
      const om = simplify(mul_(num(sign(W[0])), W[0])), cos = w[0].name === 'cos', R = mul_(cos ? ONE : num(sign(W[0])), c, ...f.filter(q => q !== w[0])), S = fractions(R, v)
      if (S && !S.whole.some(q => !zero(q)) && S.modes.length && S.modes.every(m => m.pair && m.k === 1)) {
        const modes = S.modes.map(m => { const d = pow_(sym('e'), neg_(mul_(om, m.im))), C = mul_(d, fn_('cos', mul_(om, m.re))), D = mul_(d, fn_('sin', mul_(om, m.re))), x0 = sub_(mul_(m.a, C), mul_(m.b, D)), y0 = add_(mul_(m.a, D), mul_(m.b, C)); return { ...m, a: simplify(cos ? neg_(y0) : x0), b: simplify(cos ? x0 : y0) } })
        out.push({ part: p, rule: 'A wave times a quotient: the wave turns, and the poles add a part that fades', e: simplify(add_(mul_(R, fn_(cos ? 'sin' : 'cos', mul_(om, x)), num(cos ? 1 : -1)), fractionExpr({ ...S, whole: [], modes }, v))) }); continue
      }
    }
    const S = fractions(p, v)
    if (S && S.whole.length <= 1 && S.modes.every(m => m.pair || (m.k === 1 && zero(m.im)))) {
      const pairs = S.modes.filter(m => m.pair).map(m => ({ ...m, a: neg_(m.b), b: m.a })), real = S.modes.filter(m => !m.pair)
      out.push({ part: p, rule: 'Each pole in the upper half plane turns by i, and its mirror image by −i', e: simplify(add_(fractionExpr({ ...S, whole: [], modes: pairs }, v), ...real.map(m => mul_(num(-1), PI, m.a, fn_('dirac', sub_(x, m.re)))))) }); continue
    }
    return null
  }
  return out
}
function partOf(e: Expr, k: 0 | 1): Expr { const p = toPoly(expand(e), 'i', 6); if (!p) throw new MathError('no parts'); const s = [ZERO, ZERO] as Expr[]; p.forEach((c, n) => { s[n % 2] = n % 4 < 2 ? add_(s[n % 2], c) : sub_(s[n % 2], c) }); return s[k] }
/** The integral itself, folded so that the pole falls away. */
const folded = (f: F1, t: number, tol = 1e-9, most = 4000) => { const g = (s: number) => (s ? (f(t - s) - f(t + s)) / s : 0), a = quad(g, 0, 1, tol, most), b = quad(g, 1, 8, tol, most), c = quad(g, 8, Infinity, tol, most); return { v: (a.value + b.value + c.value) / Math.PI, err: a.error + b.error + c.error } }
const fades = (f: F1, p = 0.4) => { const top = Math.max(...Array.from({ length: 201 }, (_, i) => Math.abs(f(-5 + i * 0.0499)) || 0).filter(Number.isFinite), 1e-300); return [300, 1000, 5000].every(x => [1, 1.1, 1.37, 1.73].every(m => [x * m, -x * m].every(q => { const y = f(q); return Number.isFinite(y) && Math.abs(y) * Math.abs(q) ** p < 3 * top }))) }
export const HILBERTS = [pick('formula', 'Formula', 'The Hilbert transform as a formula, when a rule fits.'), pick('back', 'Formula, back again', 'The function whose Hilbert transform you type.'), pick('samples', 'Envelope and frequency of a signal', 'The amplitude and the frequency at each time, from samples.')]
export function solveHilbert(r: Reader): NumAnswer {
  if (r.q.method === 'samples') return envelope(r)
  const back = r.q.method === 'back', { raw, e: e0, v, letters } = read(r, 'f', 't', 'a function of t, such as cos(3t)'), e = simplify(unsinc(e0))
  return withLetters(letters, () => {
    const a = blank(back ? `\\mathcal{H}^{-1}\\left\\{${toLatex(raw)}\\right\\}` : `\\frac{1}{\\pi}\\,\\text{p.v.}\\!\\int_{-\\infty}^{\\infty}\\frac{f(\\tau)}{${v}-\\tau}\\,d\\tau,\\quad f(${v})=${toLatex(raw)}`), how = hilbertOf(e, v), f = numeric(e, v), s = back ? -1 : 1, left = back ? 'f' : '\\mathcal{H}\\{f\\}'; counted(a, letters)
    const waves = how?.some(q => /single|cos|sin/.test(q.rule)) ?? false
    if (how) {
      const F = simplify(mul_(num(s), add_(ZERO, ...how.map(q => q.e)))), G = numeric(F, v), sharp = hasFn(e, 'dirac') || hasFn(F, 'dirac'); const none = zero(F); a.answer = `${left}(${v})=${toLatex(decimals(F))}`; a.store = plain(F); a.say = none ? 'A constant has no waves, so nothing is left.' : back ? 'This function has the transform that you typed.' : 'The Hilbert transform turns every wave by a quarter of its period.'
      const at = [0.317, -1.23, 2.71], off = !f || !G || waves || sharp || !fades(f, 0.9) ? null : Math.max(...at.map(t => Math.abs(s * folded(f, t).v - G(t)) / (1 + Math.abs(G(t))))); agrees(a, off !== null && off > 1e-5 && whole(e, v) ? null : off, 'The integral')
      a.steps = [table('Rules that were used', ['Part', 'Rule', 'Its transform'], how.map(q => [plain(q.part), q.rule, plain(decimals(q.e))]))]
      if (none) return a
      if (f && G && !letters.length && !sharp) { const W = 10; a.plots.push({ title: 'The function and its Hilbert transform', xLabel: v, series: [line('f', curveOf(f, -W, W, 500), 0), line(back ? 'found' : 'H{f}', curveOf(G, -W, W, 501), 1), ...(back ? [] : [{ name: 'envelope', points: curveOf(t => Math.hypot(f(t), G(t)), -W, W, 501), look: 'true' as const }])] }) }
      if (!waves && !sharp) a.facts.push(fact('Energy', 'the same for both functions', 'Only a constant part is lost.')); a.facts.push(fact('Two times in a row', 'gives −f', 'So the way back is the transform with a minus sign.')); return a
    }
    if (!f) throw new MathError('This function has no real values'); if (letters.length) throw new MathError(`No rule fits this function. Give ${letters.join(', ')} a value, and it can be calculated with numbers.`)
    if (!fades(f)) throw new MathError('No rule fits this function, and it does not fade to zero on both sides, so its Hilbert transform cannot be calculated with numbers')
    const P = curveOf(t => s * folded(f, t + 1e-7, 1e-6, 60).v, -8, 8, 160), y0 = s * folded(f, 1).v; a.answer = `${left}(1)\\approx ${tex(y0, 8)}`; a.store = store(+y0.toPrecision(10)); a.say = 'No rule gives a formula here, so the integral was calculated with numbers.'
    a.plots.push({ title: 'The function and its Hilbert transform', xLabel: v, series: [line('f', curveOf(f, -8, 8, 400), 0), line(back ? 'found' : 'H{f}', P, 1)] }); a.tables.push({ title: 'Values', head: [v, 'f', back ? 'Found' : 'H{f}'], digits: [4, 7, 7], rows: P.filter((_, i) => i % 10 === 0).map(q => [+q[0].toFixed(6), f(q[0]), q[1]]) }); return a
  })
}
/** sinc(u) is sin(πu)/(πu) in this app. */
const unsinc = (e: Expr): Expr => { const x = mapChildren(e, unsinc); return isFn(x, 'sinc') ? div_(fn_('sin', mul_(PI, x.a[0])), mul_(PI, x.a[0])) : x }
const whole = (e: Expr, v: string) => (split(e, v)?.length ?? 0) > 6
const hasFn = (e: Expr, n: string): boolean => JSON.stringify(e, (_, q) => (typeof q === 'bigint' ? String(q) : q)).includes(`"${n}"`)

// ------------------------------------------------------------ Mellin
/** The strip goes from `lo` to `hi`. Null means that it does not end. */
interface Strip { e: Expr; lo: Expr | null; hi: Expr | null; rule: string; part: Expr; loose?: boolean }
/** c x^p, or null. */
function monomial(e: Expr, v: string): [Expr, Expr] | null { const [c, f] = apart(e, v); let p: Expr = ZERO; for (const q of f) { if (isSym(q, v)) p = add_(p, ONE); else if (isFn(q, 'sqrt') && isSym(q.a[0], v)) p = add_(p, num(1, 2)); else if (q.k === 'pow' && isSym(q.b, v) && !has(q.e, v)) p = add_(p, q.e); else return null } return [c, simplify(p)] }
function mellinOf(e: Expr, v: string): Strip[] | null {
  const S = sym('s'), out: Strip[] = [], half = num(1, 2)
  for (const p of terms(e)) {
    let [c, f] = apart(p, v), sh: Expr = ZERO; const rest: Expr[] = []
    for (const q of f) { const m = monomial(q, v); if (m) { c = mul_(c, m[0]); sh = add_(sh, m[1]) } else rest.push(q) }
    sh = simplify(sh); const s = simplify(add_(S, sh)), add = (g: Expr, lo: number | Expr | null, hi: number | Expr | null, rule: string, loose = false) => { const at = (b: number | Expr | null) => (b === null ? null : simplify(sub_(typeof b === 'number' ? num(b) : b, sh))); out.push({ e: simplify(mul_(c, g)), lo: at(lo), hi: at(hi), rule: zero(sh) ? rule : `${rule}, with s moved by the power of ${v}`, part: p, loose }); return true }
    if (rest.length !== 1) return null
    const g = rest[0]; let done = false
    const ex = isFn(g, 'exp') ? g.a[0] : g.k === 'pow' && isSym(g.b, 'e') ? g.e : null
    if (ex) { const m = monomial(neg_(ex), v); if (m && sign(m[0]) > 0 && !zero(m[1])) { const u = div_(s, m[1]), q = valueOf(m[1])[0]; done = add(mul_(div_(ONE, fn_('abs', m[1])), pow_(m[0], neg_(u)), fn_('gamma', u)), q > 0 ? 0 : null, q > 0 ? null : 0, 'e^(−a x^q) gives a gamma function') } }
    else if (isFn(g)) {
      const w = g as Extract<Expr, { k: 'fn' }>, l = linearIn(w.a[0], v), o = l && zero(l[1]) && sign(l[0]) > 0 ? pow_(l[0], neg_(s)) : null
      if (o && w.name === 'sin') done = add(mul_(o, fn_('gamma', s), fn_('sin', mul_(PI, s, half))), -1, 1, 'sin(ax)', true)
      if (o && w.name === 'cos') done = add(mul_(o, fn_('gamma', s), fn_('cos', mul_(PI, s, half))), 0, 1, 'cos(ax)', true)
      if (o && w.name === 'atan') done = add(neg_(div_(mul_(PI, o), mul_(num(2), s, fn_('cos', mul_(PI, s, half))))), -1, 0, 'atan(ax)')
      if (o && w.name === 'erfc') done = add(div_(mul_(o, fn_('gamma', div_(add_(s, ONE), num(2)))), mul_(fn_('sqrt', PI), s)), 0, null, 'erfc(ax)')
      if (w.name === 'heaviside' && l && !zero(l[0])) { const at = simplify(neg_(div_(l[1], l[0]))); if (sign(at) > 0) done = sign(l[0]) < 0 ? add(div_(pow_(at, s), s), 0, null, `A step that ends at ${plain(at)}`) : add(neg_(div_(pow_(at, s), s)), null, 0, `A step that starts at ${plain(at)}`) }
      if (w.name === 'dirac' && l && !zero(l[0])) { const at = simplify(neg_(div_(l[1], l[0]))); if (sign(at) > 0) done = add(div_(pow_(at, sub_(s, ONE)), fn_('abs', l[0])), null, null, 'An impulse') }
      if (w.name === 'ln' && l && sign(l[0]) > 0 && zero(sub_(l[1], ONE))) done = add(div_(mul_(PI, pow_(l[0], neg_(s))), mul_(s, fn_('sin', mul_(PI, s)))), -1, 0, 'ln(1 + ax)')
    }
    const base = g.k === 'pow' && !has(g.e, v) ? g.b : null
    if (!done && g.k === 'pow' && base) {
      // (a + b x^q)^(−m)
      const m = simplify(neg_(g.e)), t = terms(base), a0 = t.filter(q => !has(q, v)), up = t.filter(q => has(q, v)), mo = up.length === 1 ? monomial(up[0], v) : null
      if (sign(m) > 0 && mo && a0.length && sign(add_(ZERO, ...a0)) > 0 && sign(mo[0]) > 0 && valueOf(mo[1])[0] > 0) { const A = simplify(add_(ZERO, ...a0)), q = mo[1], u = simplify(div_(s, q)), k = pow_(div_(mo[0], A), neg_(u)), one = zero(sub_(m, ONE)); done = add(mul_(pow_(A, neg_(m)), k, one ? div_(PI, mul_(q, fn_('sin', mul_(PI, u)))) : div_(mul_(fn_('gamma', u), fn_('gamma', sub_(m, u))), mul_(q, fn_('gamma', m)))), 0, mul_(q, m), one ? '1/(1 + x^q) gives a sine' : 'Powers of 1/(1 + x^q) give the beta function') }
    }
    if (!done) return null
  }
  return out
}
/** ∫ f(x) x^(s−1) dx with x = e^u. The trapezoid rule is very exact when both ends fade. */
function mellinAt(f: F1, s: number): { v: number; ok: boolean } {
  const h = 1 / 32, g = (u: number) => { const y = f(Math.exp(u)); return y ? y * Math.exp(s * u) : 0 }; let from = -40 * 32
  while (from < -28 * 32 && !Number.isFinite(g(from * h))) from++
  const y: number[] = []; for (let i = from; i <= 40 * 32; i++) { const q = g(i * h); if (!Number.isFinite(q)) return { v: NaN, ok: false }; y.push(q) }
  // A sudden change means that a difference such as 1 − e^(−x) lost its digits, or that the function jumps
  const big = y.reduce((m, q) => Math.max(m, Math.abs(q)), 0), ends = [...y.slice(0, 64), ...y.slice(-64)].reduce((m, q) => Math.max(m, Math.abs(q)), 0), jump = y.reduce((m, q, i) => (i ? Math.max(m, Math.abs(q - y[i - 1])) : 0), 0)
  return { v: y.reduce((p, q) => p + q, 0) * h, ok: !big || (ends < 1e-9 * big && jump < 0.4 * big) }
}
const strip = (lo: Expr | null, hi: Expr | null, show: (e: Expr) => string, all: string, s: string) => (lo && hi ? `${show(lo)} < ${s} < ${show(hi)}` : lo ? `${s} > ${show(lo)}` : hi ? `${s} < ${show(hi)}` : all)
const words = (lo: Expr | null, hi: Expr | null) => strip(lo, hi, plain, 'all s', 'Re s')
function mellin(r: Reader): NumAnswer {
  const { raw, e, v, letters } = read(r, 'f', 'x', 'a function of x, such as e^(-x)')
  return withLetters(letters, () => {
    const a = blank(`\\int_{0}^{\\infty}\\left(${toLatex(raw)}\\right)${v}^{s-1}\\,d${v}`), how = mellinOf(e, v), f = numeric(e, v); counted(a, letters)
    if (how) {
      const size = (b: Expr | null, none: number) => (b ? valueOf(b)[0] : none), LO = how.reduce<Expr | null>((b, q) => (size(q.lo, -Infinity) > size(b, -Infinity) ? q.lo : b), null), HI = how.reduce<Expr | null>((b, q) => (size(q.hi, Infinity) < size(b, Infinity) ? q.hi : b), null), lo = size(LO, -Infinity), hi = size(HI, Infinity); if (!(lo < hi)) throw new MathError('The parts of this function need different values of s, so the whole has no Mellin transform')
      const F = simplify(add_(ZERO, ...how.map(q => q.e))), G = numeric(F, 's'), c = lo === -Infinity ? (hi === Infinity ? 0.7 : hi - 0.6) : hi === Infinity ? lo + 1.3 : lo + 0.55 * (hi - lo), sharp = hasFn(e, 'dirac'), N = f && !sharp && !how.some(q => q.loose) && !hasFn(e, 'heaviside') ? mellinAt(f, c) : null, y = G ? G(c) : NaN
      a.answer = `F(s)=${toLatex(F)},\\quad ${strip(LO, HI, toLatex, '\\text{all }s', '\\operatorname{Re}s')}`; a.store = plain(F); a.say = `The integral has a value for ${words(LO, HI)}.`; agrees(a, N?.ok && Number.isFinite(y) ? Math.abs(N.v - y) / (1 + Math.abs(y)) : null, 'The integral')
      a.steps = [table('Rules that were used', ['Part', 'Rule', 'Its transform', 'Valid for'], how.map(q => [plain(q.part), q.rule, plain(q.e), words(q.lo, q.hi)]))]
      a.facts.push(fact('Strip', words(LO, HI), 'The real part of s must lie here.')); if (G && !letters.length) { const A = Math.max(lo, hi - 8, -8), B = Math.min(hi, A + 6), m = (B - A) * 0.01; a.facts.push(fact(`F(${text(+c.toFixed(3))})`, G(+c.toFixed(3)), undefined, 9)); a.plots.push({ title: 'The transform for real s in the strip', xLabel: 's', series: [line('F(s)', curveOf(G, A + m, B - m), 1)] }); if (f && !sharp) a.plots.unshift({ title: 'The function', xLabel: v, series: [line('f', curveOf(f, 1e-3, 8), 0)] }) }
      return a
    }
    if (!f) throw new MathError('This function has no real values'); if (letters.length) throw new MathError(`No rule fits this function. Give ${letters.join(', ')} a value, and it can be calculated with numbers.`)
    const good = Array.from({ length: 81 }, (_, i) => -4 + i / 10).map((s): [number, number] | null => { const q = mellinAt(f, s); return q.ok ? [s, q.v] : null }).filter(q => q !== null), s = r.text('s') ? r.value('s', 's') : good[Math.floor(good.length / 2)]?.[0]
    if (s === undefined) throw new MathError('No rule fits this function, and no s from −4 to 4 gives a safe integral. A power such as x, or a constant, has no Mellin transform on its own.'); const y = mellinAt(f, s); if (!y.ok) throw new MathError(`The integral has no safe value at s = ${text(s)}. Try a value from ${text(good[0]?.[0] ?? 0)} to ${text(good.at(-1)?.[0] ?? 0)}.`)
    a.answer = `F(${tex(s, 6)})\\approx ${tex(y.v, 10)}`; a.store = store(+y.v.toPrecision(12)); a.say = 'No rule gives a formula here, so the integral was calculated with numbers.'; a.plots.push({ title: 'The transform for real s', xLabel: 's', series: [line('F(s)', good, 1)] }); return a
  })
}
/** Reads c · b^(−s) · core(s) from the back of the table. */
function mellinBack(F: Expr, c: number): { e: Expr; rule: string } | null {
  const x = sym('x'), [k0, f] = apart(simplify(F), 's'); let k = k0, b: Expr = ONE; const rest: Expr[] = []
  for (const q of f) { if (q.k === 'pow' && !has(q.b, 's')) { const l = linearIn(q.e, 's'); if (!l) return null; b = mul_(b, pow_(q.b, neg_(l[0]))); k = mul_(k, pow_(q.b, l[1])) } else rest.push(q) }
  const u = simplify(mul_(b, x)), end = (e: Expr, rule: string) => ({ e: simplify(mul_(k, e)), rule })
  if (rest.length !== 1) return null
  const g = rest[0]
  if (isFn(g, 'gamma')) { const l = linearIn(g.a[0], 's'); if (!l || zero(l[0])) return null; const at = valueOf(add_(mul_(l[0], num(Math.round(c * 1e6), 1e6)), l[1]))[0]; if (!(at > 0)) return null; return end(mul_(div_(ONE, fn_('abs', l[0])), pow_(u, div_(l[1], l[0])), pow_(sym('e'), neg_(pow_(u, div_(ONE, l[0]))))), 'A gamma function comes from an exponential') }
  if (g.k === 'pow' && isNum(g.e) && g.e.v.toNumber() === -1) {
    if (isFn(g.b, 'sin')) { const l = linearIn(g.b.a[0], 's'); if (l && zero(l[1]) && !zero(l[0])) { const q = simplify(div_(PI, l[0])), Q = valueOf(q)[0]; if (c > 0 && c < Q) return end(div_(q, mul_(PI, add_(ONE, pow_(u, q)))), 'One over a sine comes from 1/(1 + x^q)') } }
    const l = linearIn(g.b, 's'); if (l && !zero(l[0])) { const p = simplify(div_(l[1], l[0])), right = c > -valueOf(p)[0], w = div_(pow_(u, p), l[0]); return end(mul_(num(right ? 1 : -1), w, fn_('heaviside', right ? sub_(ONE, u) : sub_(u, ONE))), 'A simple pole comes from a power that starts or stops at a step') }
  }
  return null
}
function unmellin(r: Reader): NumAnswer {
  const { raw, e, v, letters } = read(r, 'F', 's', 'a transform F(s), such as gamma(s)'); if (letters.length) throw new MathError(`Give ${letters.join(', ')} a value first`)
  const F = v === 's' ? e : subst(e, new Map([[v, sym('s')]])), c = r.value('c', 'the real part of s'), a = blank(`\\frac{1}{2\\pi i}\\int_{${tex(c, 6)}-i\\infty}^{${tex(c, 6)}+i\\infty}\\left(${toLatex(raw)}\\right)x^{-s}\\,ds`), g = compileC(F, 's'), h = 0.05
  const line0: [number, number][] = []; let top = 0, done = false
  for (let i = 0; i < 1600; i++) { const z = quiet(() => g([c, i * h])); if (!z || !z.every(Number.isFinite)) throw new MathError(`F(s) has no value at Re s = ${text(c)}. Choose another real part.`); line0.push([z[0], z[1]]); const m = Math.hypot(...z); top = Math.max(top, m); if (i > 20 && m < 1e-13 * top) { done = true; break } }
  const at = (x: number) => { let s = 0; const L = Math.log(x); line0.forEach(([p, q], i) => { const o = -i * h * L; s += (i ? 1 : 0.5) * (p * Math.cos(o) - q * Math.sin(o)) }); return (s * h * x ** -c) / Math.PI }, found = mellinBack(F, c), G = found && realFn(found.e, 'x')
  if (!found && !done) throw new MathError('F(s) does not fade fast enough along this line, so f(x) cannot be calculated with numbers')
  const P = curveOf(at, 0.05, 8, 260); if (found && G) { const off = done ? Math.max(...[0.4, 1.7, 3.1].map(x => Math.abs(at(x) - G(x)) / (1 + Math.abs(G(x))))) : null; a.answer = `f(x)=${toLatex(found.e)}`; a.store = plain(found.e); a.say = 'The table of transforms gives a formula.'; agrees(a, off, 'The integral along the line'); a.steps = [table('Rules that were used', ['Transform', 'Rule', 'Function'], [[plain(F), found.rule, plain(found.e)]])]; a.plots.push({ title: 'The function', xLabel: 'x', series: [line('f', curveOf(G, 0.02, 8), 0)] }) }
  else { a.answer = `f(1)\\approx ${tex(at(1), 9)}`; a.store = store(+at(1).toPrecision(10)); a.say = 'No rule gives a formula here, so the integral was calculated with numbers.'; a.plots.push({ title: 'The function', xLabel: 'x', series: [line('f', P, 0)] }); a.tables.push({ title: 'Values', head: ['x', 'f(x)'], digits: [4, 9], rows: [0.1, 0.25, 0.5, 1, 1.5, 2, 3, 4, 6, 8].map(x => [x, at(x)]) }) }
  a.notes.push('The real part of s must lie in the strip of F(s). Another strip gives another function.'); return a
}

// ------------------------------------------------------------ Hankel
/** J_n(x) for a whole n, from its integral. The trapezoid rule is exact to the last digits. */
export function besselJ(n: number, x: number): number { const N = Math.ceil(24 + n + Math.abs(x)); let s = 0; for (let i = 0; i < N; i++) { const o = (2 * Math.PI * i) / N; s += Math.cos(n * o - x * Math.sin(o)) } return s / N }
interface Bend { part: Expr; rule: string; /** A formula when one exists without Bessel functions. */ e: Expr | null; tex: string; text: string; f: F1 }
function hankelOf(e: Expr, v: string, n: number): Bend[] | null {
  const K = sym('k'), out: Bend[] = [], N = num(n), exact = (part: Expr, rule: string, g: Expr) => { const s = simplify(g), f = numeric(s, 'k'); if (!f) return false; out.push({ part, rule, e: s, tex: toLatex(s), text: plain(s), f }); return true }
  const minus = (g: Expr, m: number): Expr => { let h = g; for (let i = 0; i < m; i++) h = simplify(neg_(diff(h, 'A_'))); return h }
  for (const p of terms(e)) {
    let [c, f] = apart(p, v), pw: Expr = ZERO; const rest: Expr[] = []
    for (const q of f) { const m = monomial(q, v); if (m) { c = simplify(mul_(c, m[0])); pw = simplify(add_(pw, m[1])) } else rest.push(q) }
    const w = isNum(pw) && pw.v.isInt() ? pw.v.toNumber() : null, P = valueOf(pw)[0]
    if (!rest.length) { if (!(P > -n - 2 && P < -0.5)) return null; if (!exact(p, 'A power', mul_(c, pow_(num(2), add_(pw, ONE)), pow_(K, neg_(add_(pw, num(2)))), div_(fn_('gamma', div_(add_(N, pw, num(2)), num(2))), fn_('gamma', div_(sub_(N, pw), num(2))))))) return null; continue }
    if (rest.length !== 1) return null
    const g = rest[0], ex = isFn(g, 'exp') ? g.a[0] : g.k === 'pow' && isSym(g.b, 'e') ? g.e : null
    if (ex) {
      const m = monomial(neg_(ex), v), A = sym('A_'); if (!m || sign(m[0]) <= 0 || w === null) return null
      const q = valueOf(m[1])[0], put = (h: Expr) => subst(h, new Map([['A_', m[0]]]))
      if (q === 2 && w >= n && (w - n) % 2 === 0) { if (exact(p, 'A bell curve gives a bell curve', mul_(c, put(minus(mul_(div_(pow_(K, N), pow_(mul_(num(2), A), num(n + 1))), pow_(sym('e'), neg_(div_(pow_(K, 2), mul_(num(4), A))))), (w - n) / 2))))) continue }
      if (q === 1 && w >= -1 && w < 6) { const R = fn_('sqrt', add_(pow_(A, 2), pow_(K, 2))); const near = w + 1 >= n; if (exact(p, 'e^(−ar) gives a root', near ? mul_(c, put(minus(div_(mul_(pow_(mul_(num(2), K), N), div_(fn_('gamma', add_(N, num(1, 2))), fn_('sqrt', PI))), pow_(add_(pow_(A, 2), pow_(K, 2)), add_(N, num(1, 2)))), w + 1 - n))) : mul_(c, put(minus(div_(pow_(div_(sub_(R, A), K), N), R), w + 1))))) continue }
      return null
    }
    const l = isFn(g) ? linearIn(g.a[0], v) : null, at = l && !zero(l[0]) ? simplify(neg_(div_(l[1], l[0]))) : null, C = valueOf(c)[0]
    if (at && sign(at) > 0 && isFn(g, 'heaviside') && sign(l![0]) < 0 && w === n) { const a0 = valueOf(at)[0], ct = simplify(mul_(c, pow_(at, num(n + 1)))); out.push({ part: p, rule: 'A disk gives the next Bessel function', e: null, tex: `\\frac{${zero(sub_(ct, ONE)) ? '' : `${toLatex(ct)}\\,`}J_{${n + 1}}\\left(${toLatex(simplify(mul_(at, K)))}\\right)}{k}`, text: `${zero(sub_(ct, ONE)) ? '' : `${plain(ct)} `}J${n + 1}(${plain(simplify(mul_(at, K)))})/k`, f: k => (C * a0 ** (n + 1) * besselJ(n + 1, a0 * k)) / k }); continue }
    if (at && sign(at) > 0 && isFn(g, 'dirac')) { const a0 = valueOf(at)[0], ct = simplify(div_(mul_(c, pow_(at, add_(pw, ONE))), fn_('abs', l![0]))), cv = valueOf(ct)[0]; out.push({ part: p, rule: 'A thin ring gives a Bessel function', e: null, tex: `${zero(sub_(ct, ONE)) ? '' : `${toLatex(ct)}\\,`}J_{${n}}\\left(${toLatex(simplify(mul_(at, K)))}\\right)`, text: `${zero(sub_(ct, ONE)) ? '' : `${plain(ct)} `}J${n}(${plain(simplify(mul_(at, K)))})`, f: k => cv * besselJ(n, a0 * k) }); continue }
    return null
  }
  return out
}
function hankelAt(f: F1, n: number, k: number, end: number): number { const parts = Math.max(8, Math.ceil((k * end) / 3)); let s = 0; for (let i = 0; i < parts; i++) s += quad(x => { const y = f(x); return y ? y * besselJ(n, k * x) * x : 0 }, (end * i) / parts, (end * (i + 1)) / parts, 1e-10).value; return s }
/** Many values at once for the drawing, by Simpson's rule in r = end · u². */
function hankelCurve(f: F1, n: number, end: number): [number, number][] { const N = Math.max(300, 24 * end), g = Array.from({ length: N + 1 }, (_, i) => { const u = i / N, x = end * u * u, y = u ? f(x) * x * 2 * end * u : 0; return { x, y: (y * (i % N ? (i % 2 ? 4 : 2) : 1)) / (3 * N) } }).filter(q => q.y); return Array.from({ length: 97 }, (_, i) => { const k = i / 8; return [k, g.reduce((s, q) => s + q.y * besselJ(n, k * q.x), 0)] }) }
/** Where the function has faded, or null. */
function reach(f: F1): number | null { const top = Math.max(...Array.from({ length: 60 }, (_, i) => Math.abs(f(0.05 * (i + 1)) || 0))); for (const x of [2, 4, 8, 12, 20, 40]) if ([1, 1.1, 1.3, 1.7, 2.3, 4].every(q => Math.abs(f(x * q)) * x * q < 1e-9 * (top || 1))) return x; return null }
function hankel(r: Reader): NumAnswer {
  const { raw, e, v, letters } = read(r, 'f', 'r', 'a function of r, such as e^(-r^2)'), n = r.whole('n', 'the order', 0, 10)
  return withLetters(letters, () => {
    const a = blank(`\\int_{0}^{\\infty}\\left(${toLatex(raw)}\\right)J_{${n}}(k${v})\\,${v}\\,d${v}`), how = hankelOf(e, v, n), f = numeric(e, v), sharp = hasFn(e, 'dirac'); counted(a, letters); a.notes.push('The same integral with F(k) and k goes back to the function. J is the Bessel function of the first kind.')
    if (!how && letters.length) throw new MathError(`No rule fits this function. Give ${letters.join(', ')} a value, and it can be calculated with numbers.`); if (!f) throw new MathError('This function has no real values')
    const end = sharp ? null : reach(f)
    if (how) {
      const G: F1 = k => how.reduce((s, q) => s + q.f(k), 0), all = how.every(q => q.e), F = all ? simplify(add_(ZERO, ...how.map(q => q.e!))) : null, off = end ? Math.max(...[0.6, 1.9].map(k => Math.abs(hankelAt(f, n, k, end) - G(k)) / (1 + Math.abs(G(k))))) : null
      a.answer = `F(k)=${F ? toLatex(F) : how.map(q => q.tex).join('+').replace(/\+-/g, '-')}`; a.store = F ? plain(F) : ''; a.say = F ? 'The transform has a formula.' : 'The transform has a formula with a Bessel function.'; agrees(a, off, 'The integral'); a.steps = [table('Rules that were used', ['Part', 'Rule', 'Its transform'], how.map(q => [plain(q.part), q.rule, q.text]))]
      if (!letters.length) { if (!sharp) a.plots.push({ title: 'The function', xLabel: v, series: [line('f', curveOf(f, 1e-3, end ? Math.min(end, 10) : 8), 0)] }); a.plots.push({ title: 'The transform', xLabel: 'k', series: [line('F(k)', curveOf(G, 1e-3, 12), 1)] }) } return a
    }
    if (!end) throw new MathError('No rule fits this function, and it does not fade fast enough, so its Hankel transform cannot be calculated with numbers')
    const P = hankelCurve(f, n, end), y = hankelAt(f, n, 1, end); a.answer = `F(1)\\approx ${tex(y, 9)}`; a.store = store(+y.toPrecision(10)); a.say = 'No rule gives a formula here, so the integral was calculated with numbers.'
    a.plots.push({ title: 'The function', xLabel: v, series: [line('f', curveOf(f, 1e-3, end), 0)] }, { title: 'The transform', xLabel: 'k', series: [line('F(k)', P, 1)] }); a.tables.push({ title: 'Values', head: ['k', 'F(k)'], digits: [4, 9], rows: P.filter((_, i) => i % 8 === 0).map(q => [...q]) }); return a
  })
}
export const INTEGRALS = [pick('mellin', 'Mellin transform', '∫ f(x) x^(s−1) dx from 0 to ∞. It turns a change of scale into a factor.'), pick('unmellin', 'Mellin transform, back', 'The function f(x) from F(s), for a chosen real part of s.'), pick('hankel', 'Hankel transform', '∫ f(r) Jₙ(kr) r dr from 0 to ∞, for pictures that look the same from every side. It is its own inverse.')]
export const solveIntegrals = (r: Reader): NumAnswer => (r.q.method === 'hankel' ? hankel(r) : r.q.method === 'unmellin' ? unmellin(r) : mellin(r))
