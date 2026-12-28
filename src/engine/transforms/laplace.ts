import { contains, type Expr, E, has, I, isNum, isSym, key, mapChildren, num, ONE, PI, subst, sym, TWO, ZERO } from '../ast'
import { expand, numDen, toPoly } from '../algebra'
import { diff } from '../calculus'
import { MathError } from '../errors'
import { add_, div_, fn_, mul_, neg_, parts, pow_, simplify, sub_ } from '../simplify'
import { type Atom, atomsOf, linearIn, type Piece, pieces, split, valueOf, zero } from '../signals/pieces'
import { ends, type Term, together } from '../signals/transform'
import { factorial, fractionExpr, fractions, type Split } from './fractions'

const S = 's', s = sym(S)
/** The transform F(s), the strip of Re s in which the integral has a value, and the rules that were used. */
export interface Image { e: Expr; lo: number; hi: number; low: Expr | null; high: Expr | null; how: { part: Expr; rule: string; e: Expr }[] }
const RULES = { pieces: 'Integral of each part', impulse: 'The impulse picks one value', period: 'One period, divided by 1 − e^(−sT)', shift: 'A factor e^(at) moves s to s − a', power: 'A factor t gives −d/ds', over: 'A factor 1/t gives an integral over s', root: 'Powers of t with the gamma function', ln: 'The table entry for ln t', gauss: 'The table entry for a bell curve', heat: 'The table entry for e^(−a/t)', erf: 'The table entry for erf' }
type Part = Omit<Image, 'how'>
const EVERY = { lo: -Infinity, hi: Infinity, low: null, high: null }
const meet = (a: Part, b: Part): Omit<Part, 'e'> => { const l = a.lo >= b.lo ? a : b, h = a.hi <= b.hi ? a : b; return { lo: l.lo, low: l.low, hi: h.hi, high: h.high } }

function byPieces(f: Expr, t: string, two: boolean): Part | null {
  const all0 = pieces(f, t)
  if (!all0) return null
  const all = two ? all0 : all0.filter(p => !p.to || valueOf(p.to)[0] > 1e-12).map(p => (!p.from || valueOf(p.from)[0] < 0 ? { ...p, from: ZERO as Expr } : p))
  const r: Omit<Part, 'e'> = { ...EVERY }
  for (const p of all) for (const a of p.atoms) {
    const v = valueOf(a.re)[0]
    if (!p.to && v > r.lo) { r.lo = v; r.low = a.re }
    if (!p.from && v < r.hi) { r.hi = v; r.high = a.re }
  }
  if (!(r.lo < r.hi)) throw new MathError('The two sides of this signal need different values of s, so it has no two-sided Laplace transform')
  return { ...r, e: fromEnds(all) }
}
function fromEnds(all: Piece[]): Expr {
  const same = new Map<string, { n: Expr; d: Expr }>()
  for (const p of ends(all)) {
    const q = together(p.terms, s)
    if (!q) continue
    const by = Math.abs(p.v) < 1e-12 ? ONE : pow_(E, simplify(neg_(mul_(s, p.at)))), k = key(q.d), o = same.get(k)
    same.set(k, { d: q.d, n: add_(o?.n ?? ZERO, mul_(q.n, by)) })
  }
  return simplify(add_(...[...same.values()].map(q => div_(q.n, q.d)), ZERO))
}
/** The period of a formula built from waves that never end, or null. */
function period(f: Expr, t: string): Expr | null {
  let T: Expr | null = null, ok = true, bent = false
  const go = (x: Expr): void => {
    if (!has(x, t) || !ok) return
    if (x.k === 'fn' && ['square', 'sawtooth', 'sin', 'cos'].includes(x.name)) { const l = linearIn(x.a[0], t); if (!l || zero(l[0])) { ok = false; return } if (x.name === 'square' || x.name === 'sawtooth') bent = true; const p = simplify(div_(mul_(TWO, PI), fn_('abs', l[0]))), k = T ? valueOf(div_(T, p))[0] : 1; if (!T) T = p; else if (Math.abs(k - Math.round(k)) > 1e-9) { if (Math.abs(1 / k - Math.round(1 / k)) < 1e-9) T = p; else ok = false } return }
    if (isSym(x, t)) { ok = false; return }
    if (x.k === 'fn' && ['abs', 'sign', 'max', 'min', 'heaviside'].includes(x.name)) bent = true
    mapChildren(x, y => { go(y); return y })
  }
  go(f)
  return ok && bent ? T : null
}
function byPeriod(f: Expr, t: string): Part | null {
  let T = period(f, t)
  if (!T) return null
  // |sin t| repeats after half a turn
  const half = simplify(div_(T, TWO)), same = [0.137, 0.71, 1.93].every(x => { const q = (y: Expr) => valueOf(subst(f, new Map([[t, y]])))[0]; return Math.abs(q(num(Math.round(x * 1000), 1000)) - q(add_(num(Math.round(x * 1000), 1000), half))) < 1e-9 })
  if (same) T = half
  const l = split(f, t, { e: ZERO, v: 0 }, { e: T, v: valueOf(T)[0] })
  if (!l) return null
  const p: Piece[] = []
  for (const q of l) { const atoms = atomsOf(q.f, t); if (!atoms) return null; if (atoms.length) p.push({ from: q.from, to: q.to, f: q.f, atoms }) }
  return { ...EVERY, lo: 0, low: ZERO, e: div_(fromEnds(p), sub_(ONE, pow_(E, simplify(neg_(mul_(s, T)))))) }
}
const half = num(1, 2), root = (e: Expr) => pow_(e, half)
/** Entries of the table for t > 0. The exponent −b/t and the like are read from the formula. */
function table(v: Expr[], t: string): [string, Part] | null {
  const right = (e: Expr): Part => ({ ...EVERY, lo: 0, low: ZERO, e })
  const pow = v.map(q => (isSym(q, t) ? ONE : q.k === 'pow' && isSym(q.b, t) && !has(q.e, t) ? q.e : null)), a = simplify(add_(...pow.filter((q): q is Expr => !!q), ZERO)), rest = v.filter((_, i) => !pow[i]), A = valueOf(a)[0]
  if (!rest.length) { if (A <= -1) throw new MathError('This function is too large next to t = 0, so its Laplace transform does not exist'); return [RULES.root, right(div_(fn_('gamma', add_(a, ONE)), pow_(s, add_(a, ONE))))] }
  if (rest.length !== 1) return null
  const f = rest[0]
  if (f.k === 'fn' && f.name === 'ln' && zero(a)) { const l = linearIn(f.a[0], t); if (l && zero(l[1])) return [RULES.ln, right(div_(sub_(fn_('ln', l[0]), add_(sym('eulergamma'), fn_('ln', s))), s))] }
  if (f.k === 'fn' && (f.name === 'erf' || f.name === 'erfc') && zero(a)) {
    const u = f.a[0], q = simplify(expand(pow_(u, 2))), l = linearIn(q, t), i = linearIn(simplify(mul_(q, t === S ? ONE : sym(t))), t)
    const k = linearIn(u, t)
    let e: Expr | null = null
    if (k && zero(k[1]) && valueOf(k[0])[0] > 0) e = div_(mul_(pow_(E, div_(pow_(s, 2), mul_(num(4), pow_(k[0], 2)))), fn_('erfc', div_(s, mul_(TWO, k[0])))), s)
    else if (l && zero(l[1])) e = div_(root(l[0]), mul_(s, root(add_(s, l[0]))))
    else if (i && zero(i[0])) { const g = div_(pow_(E, neg_(mul_(TWO, root(i[1]), root(s)))), s); return [RULES.erf, right(f.name === 'erfc' ? g : sub_(pow_(s, -1), g))] }
    if (e) return [RULES.erf, right(f.name === 'erf' ? e : sub_(pow_(s, -1), e))]
  }
  if (f.k === 'pow' && isSym(f.b, 'e')) {
    const p = toPoly(expand(f.e), t, 2), b = simplify(neg_(mul_(f.e, sym(t))))
    if (p?.length === 3 && zero(a) && zero(p[1]) && !has(p[2], 'i') && valueOf(p[2])[0] < 0) { const k = neg_(p[2]); return [RULES.gauss, { ...EVERY, e: mul_(half, root(div_(PI, k)), pow_(E, add_(p[0], div_(pow_(s, 2), mul_(num(4), k)))), fn_('erfc', div_(s, mul_(TWO, root(k))))) }] }
    if (!has(b, t) && valueOf(b)[0] > 0) { const g = pow_(E, neg_(mul_(TWO, root(b), root(s)))); if (Math.abs(A + 0.5) < 1e-12) return [RULES.heat, right(mul_(root(PI), pow_(s, num(-1, 2)), g))]; if (Math.abs(A + 1.5) < 1e-12) return [RULES.heat, right(mul_(root(div_(PI, b)), g))] }
  }
  return null
}
/** ∫ g(t)/t e^(−st) dt for a sum of exponentials g that is zero at t = 0. */
function overT(g: Expr, t: string): Part | null {
  const l = atomsOf(g, t)
  if (!l || l.some(q => q.n) || !zero(expand(add_(...l.map(q => q.c))))) return null
  const out: Expr[] = [], used = new Set<Atom>()
  let lo = -Infinity, low: Expr | null = null
  for (const q of l) {
    const v = valueOf(q.re)[0]; if (v > lo) { lo = v; low = q.re }
    if (used.has(q)) continue
    if (zero(q.im)) { out.push(neg_(mul_(q.c, fn_('ln', sub_(s, q.re))))); continue }
    const o = l.find(y => y !== q && zero(sub_(y.re, q.re)) && zero(add_(y.im, q.im))), c = parts(simplify(expand(q.c)))
    if (!o || !c) return null
    used.add(o)
    const d = simplify(sub_(s, q.re))
    out.push(neg_(mul_(c[0], fn_('ln', add_(pow_(d, 2), pow_(q.im, 2))))), neg_(mul_(TWO, c[1], fn_('atan', div_(q.im, d)))))
  }
  return { ...EVERY, lo, low, e: simplify(add_(...out)) }
}
/** The transform of f(t), or null when no rule fits. One-sided: from t = 0 on, with an impulse at 0 included. */
export function laplace(f0: Expr, t: string, two = false): Image | null {
  const how: Image['how'] = [], note = (part: Expr, rule: string, r: Part): Part => { how.push({ part, rule, e: r.e }); return r }
  const go = (f: Expr, depth: number): Part | null => {
    if (depth > 6) return null
    if (!has(f, t) && zero(f)) return { ...EVERY, e: ZERO }
    const impulses = contains(f, x => x.k === 'fn' && x.name === 'dirac' && has(x, t))
    if (!impulses) { const p = byPieces(f, t, two); if (p) return note(f, RULES.pieces, p) }
    if (f.k === 'neg') f = mul_(num(-1), f.x)
    if (f.k === 'add') { let r: Part = { ...EVERY, e: ZERO }; for (const q of f.a) { const p = go(q, depth + 1); if (!p) return null; r = { ...meet(r, p), e: add_(r.e, p.e) } } if (!(r.lo < r.hi)) throw new MathError('The parts of this signal need different values of s, so it has no two-sided Laplace transform'); return r }
    const all = f.k === 'mul' ? [...f.a] : f.k === 'div' ? [f.n, pow_(f.d, -1)] : [f], c = all.filter(q => !has(q, t)), v = all.filter(q => has(q, t))
    if (c.length && v.length) { const r = go(v.length === 1 ? v[0] : mul_(...v), depth + 1); return r && { ...r, e: mul_(...c, r.e) } }
    const rest = (q: Expr) => { const l = v.filter(y => y !== q); return l.length ? mul_(...l) : ONE }
    for (const q of v) if (q.k === 'fn' && q.name === 'dirac') {
      const l = linearIn(q.a[0], t), n = q.a[1] && isNum(q.a[1]) ? Number(q.a[1].v.n) : 0
      if (!l || zero(l[0])) return null
      const at = simplify(div_(neg_(l[1]), l[0])), g = rest(q)
      if (!two && valueOf(at)[0] < -1e-12) return note(f, RULES.impulse, { ...EVERY, e: ZERO })
      // ∫ g(t) e^(−st) δ^(n)(at + b) dt, by parts n times
      let h: Expr = mul_(g, pow_(E, neg_(mul_(s, sym(t)))))
      for (let k = 0; k < n; k++) h = neg_(diff(h, t))
      return note(f, RULES.impulse, { ...EVERY, e: simplify(mul_(pow_(l[0], -n), pow_(fn_('abs', l[0]), -1), subst(h, new Map([[t, at]])))) })
    }
    if (two) return null
    const rep = byPeriod(f, t)
    if (rep) return note(f, RULES.period, rep)
    const base = table(v, t)
    if (base) return note(f, base[0], base[1])
    for (const q of v) if (q.k === 'pow' && isSym(q.b, 'e') && v.length > 1) {
      const l = linearIn(q.e, t)
      if (!l || has(l[0], 'i')) continue
      const r = go(rest(q), depth + 1), d = valueOf(l[0])[0]
      return r && note(f, RULES.shift, { lo: r.lo + d, hi: r.hi + d, low: r.low && simplify(add_(r.low, l[0])), high: r.high && simplify(add_(r.high, l[0])), e: mul_(pow_(E, l[1]), subst(r.e, new Map([[S, sub_(s, l[0])]]))) })
    }
    for (const q of v) {
      const k = isSym(q, t) ? 1 : q.k === 'pow' && isSym(q.b, t) && isNum(q.e) && q.e.v.isInt() ? Number(q.e.v.n) : 0
      if (k === -1) { const r = overT(rest(q), t); if (r) return note(f, RULES.over, r); continue }
      if (k < 1 || k > 8) continue
      const r = go(rest(q), depth + 1)
      if (!r) return null
      let e = r.e
      for (let i = 0; i < k; i++) e = neg_(diff(e, S))
      return note(f, RULES.power, { ...r, e: simplify(e) })
    }
    if (v.some(q => q.k === 'add')) { const x = expand(f); if (x.k === 'add') return go(x, depth + 1) }
    return null
  }
  const r = go(simplify(f0), 0)
  return r && { ...r, e: simplify(r.e), how: how.map(h => ({ ...h, e: simplify(h.e) })) }
}

// ------------------------------------------------------------ and back
/** One part of the answer: g(t − at) for t > at, or for t < at when `left`. Impulses have their own list. */
export interface Back { parts: { at: Expr; v: number; right: Expr; left: Expr }[]; d: { c: Expr; n: number; at: Expr }[]; how: { part: Expr; rule: string; e: Expr }[]; splits: { by: Expr; s: Split }[]; near: boolean; /** The series of a repeated signal was cut off. */ more: boolean }
const T = 't', t = sym(T)
/** t^(k−1)/(k−1)! e^(pt) with its coefficient, as a real formula. */
function wave(m: Split['modes'][number]): Expr {
  const p = mul_(pow_(t, m.k - 1), num(1, factorial(m.k - 1)), pow_(E, mul_(m.re, t)))
  if (!m.pair) return mul_(add_(m.a, mul_(I, m.b)), p, zero(m.im) ? ONE : pow_(E, mul_(I, m.im, t)))
  return mul_(p, simplify(sub_(mul_(TWO, m.a, fn_('cos', mul_(m.im, t))), mul_(TWO, m.b, fn_('sin', mul_(m.im, t))))))
}
/** e^(−as) R(s) for each delay a in the formula. */
function delays(F: Expr): { a: Expr; e: Expr }[] | null {
  const isWave = (x: Expr) => x.k === 'pow' && isSym(x.b, 'e') && has(x.e, S) && !!linearIn(x.e, S)
  if (!contains(F, isWave)) return [{ a: ZERO, e: F }]
  const [n, d] = numDen(simplify(F))
  if (contains(d, isWave)) return null
  const m = new Map<string, { a: Expr; e: Expr }>(), x = simplify(expand(n))
  for (const q of x.k === 'add' ? x.a : [x]) {
    const f = q.k === 'mul' ? [...q.a] : [q], w = f.filter(isWave), l = linearIn(add_(...w.map(y => (y as { e: Expr }).e), ZERO), S)
    if (!l) return null
    const a = simplify(neg_(l[0])), k = key(a), o = m.get(k), c = mul_(...f.filter(y => !w.includes(y)), pow_(E, l[1]))
    m.set(k, { a, e: add_(o?.e ?? ZERO, c) })
  }
  return [...m.values()].map(q => ({ a: q.a, e: simplify(div_(q.e, d)) }))
}
/** 1/(1 − q e^(−Ts)) as the first terms of its series. */
function repeated(F: Expr, terms: number): Expr | null {
  const [n, d] = numDen(simplify(F)), f = d.k === 'mul' ? [...d.a] : [d]
  for (const x of f) {
    const y = simplify(expand(x))
    if (y.k !== 'add' || y.a.length !== 2) continue
    const w = y.a.find(q => contains(q, z => z.k === 'pow' && isSym(z.b, 'e') && has(z.e, S))), c = y.a.find(q => q !== w)
    if (!w || !c || has(c, S)) continue
    const l = w.k === 'mul' ? [...w.a] : [w], e = l.find(q => q.k === 'pow' && isSym(q.b, 'e') && has(q.e, S)), T0 = e?.k === 'pow' ? linearIn(e.e, S) : null
    if (!T0 || l.some(q => q !== e && has(q, S))) continue
    const q = simplify(neg_(div_(w, c))), grow = valueOf(T0[0])[0] > 0
    // e^(Ts) − 1 is e^(Ts)(1 − e^(−Ts))
    const by = grow ? simplify(div_(ONE, q)) : q, lead = grow ? neg_(w) : c, rest = mul_(...f.filter(z => z !== x), ONE)
    const sum = add_(...Array.from({ length: terms }, (_, k) => simplify(expand(pow_(by, k)))))
    return simplify(div_(expand(mul_(n, grow ? neg_(pow_(simplify(neg_(lead)), -1)) : pow_(lead, -1), grow ? num(-1) : ONE, sum)), rest))
  }
  return null
}
const RBACK = { split: 'Partial fractions', power: 'Powers of s with the gamma function', heat: 'The table entry for e^(−a√s)', slope: 'L⁻¹{F} = −L⁻¹{F′}/t', delay: 'A factor e^(−as) delays by a' }
/** The signal of F(s). `at` is a value of Re s in the region of convergence, and without it the signal starts at 0. */
export function unlaplace(F0: Expr, region: number | null = null): Back | null {
  const how: Back['how'] = [], splits: Back['splits'] = []
  let near = false, more = false
  const d: Back['d'] = []
  let list = delays(F0)
  if (!list) { const r = repeated(F0, 9); list = r && delays(r); if (!list) return null; more = true }
  const base = (e: Expr, depth: number, at: Expr): { right: Expr; left: Expr } | null => {
    if (zero(e)) return { right: ZERO, left: ZERO }
    const q = fractions(e, S)
    if (q) {
      near ||= q.near; splits.push({ by: at, s: q })
      q.whole.forEach((c, n) => { if (!zero(c)) d.push({ c, n, at }) })
      const is = (m: Split['modes'][number]) => region === null || m.p[0] < region, right = simplify(add_(...q.modes.filter(is).map(wave), ZERO)), left = simplify(neg_(add_(...q.modes.filter(m => !is(m)).map(wave), ZERO)))
      how.push({ part: e, rule: RBACK.split, e: fractionExpr(q, S) })
      return { right, left }
    }
    if (region !== null) return null
    const c = e.k === 'mul' ? e.a.filter(x => !has(x, S)) : [], v = e.k === 'mul' ? e.a.filter(x => has(x, S)) : [e]
    if (c.length) { const r = base(v.length === 1 ? v[0] : mul_(...v), depth, at); return r && { right: mul_(...c, r.right), left: ZERO } }
    if (e.k === 'add') { let r: Expr = ZERO; for (const x of e.a) { const p = base(x, depth, at); if (!p) { r = ZERO; return slope(e, depth, at) } r = add_(r, p.right) } return { right: simplify(r), left: ZERO } }
    // (s + b)^(−a)
    if (v.length === 1 && v[0].k === 'pow' && !has(v[0].e, S)) { const l = linearIn(v[0].b, S), a = simplify(neg_(v[0].e)); if (l && !zero(l[0]) && valueOf(a)[0] > 0) { const r = simplify(mul_(pow_(l[0], neg_(a)), pow_(t, sub_(a, ONE)), pow_(E, neg_(mul_(div_(l[1], l[0]), t))), pow_(fn_('gamma', a), -1))); how.push({ part: e, rule: RBACK.power, e: r }); return { right: r, left: ZERO } } }
    // e^(−a√s) with 1, 1/s or 1/√s
    const w = v.find(x => x.k === 'pow' && isSym(x.b, 'e')), o = simplify(mul_(...v.filter(x => x !== w), ONE))
    if (w?.k === 'pow') {
      const a = simplify(neg_(div_(w.e, root(s)))), p = zero(sub_(o, ONE)) ? 0 : zero(sub_(mul_(o, s), ONE)) ? 1 : zero(sub_(mul_(o, root(s)), ONE)) ? 0.5 : -1
      if (!has(a, S) && valueOf(a)[0] > 0 && p >= 0) {
        const g = pow_(E, neg_(div_(pow_(a, 2), mul_(num(4), t)))), r = p === 1 ? fn_('erfc', div_(a, mul_(TWO, root(t)))) : p ? div_(g, root(mul_(PI, t))) : div_(mul_(a, g), mul_(TWO, root(PI), pow_(t, num(3, 2))))
        how.push({ part: e, rule: RBACK.heat, e: r }); return { right: r, left: ZERO }
      }
    }
    return slope(e, depth, at)
  }
  const slope = (e: Expr, depth: number, at: Expr): { right: Expr; left: Expr } | null => {
    if (depth > 1) return null
    const g = simplify(diff(e, S)), far = valueOf(simplify(subst(e, new Map([[S, num(10 ** 4)]]))))
    if (!(Math.hypot(...far) < 1e-2) || !fractions(g, S)) return null
    const n0 = splits.length, r = base(g, depth + 1, at); splits.length = n0
    if (!r) return null
    const f = simplify(div_(simplify(expand(neg_(r.right))), t))
    how.push({ part: e, rule: RBACK.slope, e: f }); return { right: f, left: ZERO }
  }
  const out: Back['parts'] = []
  for (const q of list) {
    const r = base(q.e, 0, q.a)
    if (!r) return null
    const v = valueOf(q.a)[0]
    if (v < -1e-12 && region === null && !zero(r.right)) { /* An advance is allowed: the signal starts before 0 */ }
    if (Math.abs(v) > 1e-12) how.push({ part: pow_(E, neg_(mul_(q.a, s))), rule: RBACK.delay, e: sub_(t, q.a) })
    if (!zero(r.right) || !zero(r.left)) out.push({ at: q.a, v, ...r })
  }
  return { parts: out.sort((a, b) => a.v - b.v), d: d.filter(q => !zero(q.c)), how, splits, near, more }
}
/** The whole answer as one formula of t. Without a delay the step is left out, and the answer holds for t > 0. */
export function backExpr(b: Back, always = false): Expr {
  const at = (e: Expr, a: Expr) => (zero(a) ? e : simplify(subst(e, new Map([[T, sub_(t, a)]]))))
  return simplify(add_(...b.parts.flatMap(p => [zero(p.right) ? ZERO : p.v === 0 && !always ? p.right : mul_(at(p.right, p.at), fn_('heaviside', sub_(t, p.at))), zero(p.left) ? ZERO : mul_(at(p.left, p.at), fn_('heaviside', sub_(p.at, t)))]), ...b.d.map(q => mul_(q.c, q.n ? fn_('dirac', simplify(sub_(t, q.at)), num(q.n)) : fn_('dirac', simplify(sub_(t, q.at))))), ZERO))
}
export const lin = linearIn
export type { Term }
