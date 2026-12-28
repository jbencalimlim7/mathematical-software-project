import { contains, type Expr, E, has, I, isNum, isSym, key, mapChildren, nodeCount, num, ONE, PI, subst, sym, TWO, ZERO } from '../ast'
import { expand, factorQ, numDen, qPoly, toPoly } from '../algebra'
import { diff } from '../calculus'
import { MathError } from '../errors'
import { Q } from '../rational'
import { add_, div_, fn_, mul_, neg_, parts, pow_, simplify, sub_ } from '../simplify'
import { atomsOf, linearIn, type Piece, pieces, valueOf, zero } from './pieces'

/** An impulse c · δ^(n)(ω − at). */
export interface Impulse { c: Expr; n: number; at: Expr }
export interface Spectrum { e: Expr; d: Impulse[]; /** The rules that were used, in order. */ how: { part: Expr; rule: string; e: Expr }[] }
export const W = 'omega'
const w = sym(W), iw = mul_(I, w), S = 'zs_', s = sym(S)

// ------------------------------------------------------------ powers times exponentials
/** c / (s − (re + i·im))^k */
export interface Term { c: Expr; re: Expr; im: Expr; k: number }
const pole = (t: Term) => simplify(add_(t.re, mul_(I, t.im))), near = (a: Expr, b: Expr) => zero(sub_(a, b))
/** A sum of such terms as one quotient. Poles that belong together make one real factor. */
export function together(list: Term[], put: Expr): { n: Expr; d: Expr } | null {
  const m = new Map<string, Term>()
  for (const t of list) { const k = `${t.k}|${key(pole(t))}`, o = m.get(k); m.set(k, o ? { ...o, c: add_(o.c, t.c) } : t) }
  const all = [...m.values()].filter(t => !zero(expand(t.c)))
  if (!all.length) return null
  const poles: { t: Term; k: number }[] = []
  for (const t of all) { const o = poles.find(p => near(p.t.re, t.re) && near(p.t.im, t.im)); if (o) o.k = Math.max(o.k, t.k); else poles.push({ t, k: t.k }) }
  const factor = (p: { t: Term }) => sub_(s, pole(p.t))
  let n: Expr = ZERO
  for (const t of all) n = add_(n, expand(mul_(t.c, ...poles.map(p => pow_(factor(p), p.k - (near(p.t.re, t.re) && near(p.t.im, t.im) ? t.k : 0))))))
  const left = [...poles], d: Expr[] = []
  while (left.length) {
    const p = left.shift()!, i = left.findIndex(q => q.k === p.k && !zero(p.t.im) && near(q.t.re, p.t.re) && zero(add_(q.t.im, p.t.im))), j = i < 0 ? left.findIndex(q => q.k === p.k && zero(p.t.im) && zero(q.t.im) && !zero(p.t.re) && zero(add_(q.t.re, p.t.re))) : -1
    if (i >= 0) { left.splice(i, 1); d.push(pow_(add_(pow_(simplify(subst(sub_(s, p.t.re), new Map([[S, put]]))), 2), pow_(p.t.im, 2)), p.k)) }
    else if (j >= 0) { left.splice(j, 1); d.push(pow_(simplify(sub_(pow_(put, 2), pow_(p.t.re, 2))), p.k)) }
    else d.push(pow_(simplify(subst(factor(p), new Map([[S, put]]))), p.k))
  }
  const c = toPoly(expand(n), S)
  const top = c ? add_(...c.map((q, i) => mul_(simplify(expand(q)), pow_(put, i))), ZERO) : subst(n, new Map([[S, put]]))
  return { n: simplify(expand(top)), d: simplify(mul_(...d)) }
}
/** Puts −(ω² + a²) and the like on top, so that a denominator starts with a plus. */
function tidy(n: Expr, d: Expr): [Expr, Expr] {
  const f = d.k === 'mul' ? [...d.a] : [d]
  let sign = 1
  const g = f.map(x => { const b = x.k === 'pow' && isNum(x.e) ? x.b : x, k = x.k === 'pow' && isNum(x.e) ? Number(x.e.v.n) : 1; const p = toPoly(b, W, 4), top = p?.[p.length - 1]; if (top && isNum(top) && top.v.sign() < 0 && p!.every(q => isNum(q) || !has(q, 'i')) && p!.every(q => zero(q) || valueOf(q)[0] < 0)) { if (k % 2) sign = -sign; return pow_(expand(neg_(b)), k) } return x })
  return sign < 0 ? [simplify(expand(neg_(n))), mul_(...g)] : [n, mul_(...g)]
}
/** The terms that one end of a piece gives, for each power of the shift e^(−s·at). `side` is 1 for the lower end. */
export function endTerms(p: Piece, at: Expr, side: 1 | -1): Term[] {
  const out: Term[] = []
  for (const a of p.atoms) {
    const f = mul_(num(side), a.c, pow_(E, mul_(add_(a.re, mul_(I, a.im)), at)))
    let c = 1
    for (let k = 0; k <= a.n; k++) { const z = mul_(f, num(c), a.n - k ? pow_(at, a.n - k) : ONE); if (!zero(z)) out.push({ c: simplify(expand(z)), re: a.re, im: a.im, k: k + 1 }); c *= a.n - k }
  }
  return out
}
export interface Shifted { at: Expr; v: number; terms: Term[] }
/** All ends of all pieces, collected by their place. */
export function ends(all: Piece[]): Shifted[] {
  const out: Shifted[] = []
  for (const p of all) for (const [at, side] of [[p.from, 1], [p.to, -1]] as const) {
    if (!at) continue
    const v = valueOf(at)[0], o = out.find(q => Math.abs(q.v - v) < 1e-9 * (1 + Math.abs(v))), t = endTerms(p, at, side)
    if (o) o.terms.push(...t); else out.push({ at, v, terms: t })
  }
  return out.sort((a, b) => a.v - b.v)
}
function byPieces(f: Expr, t: string): { e: Expr; d: Impulse[] } | null {
  const all = pieces(f, t)
  if (!all) return null
  const d: Impulse[] = []
  for (const p of all) for (const a of p.atoms) {
    const grow = zero(a.re) ? 0 : valueOf(a.re)[0]
    for (const [end, sign] of [[p.from, -1], [p.to, 1]] as const) {
      if (end) continue
      if (grow * sign > 0) throw new MathError('This signal grows without limit, so it has no Fourier transform. A Laplace transform can still exist.')
      if (!grow) d.push({ c: mul_(PI, a.c, pow_(I, a.n)), n: a.n, at: a.im })
    }
  }
  const list = ends(all), parts2: { n: Expr; d: Expr }[] = [], push = (terms: Term[], by: Expr) => { const q = together(terms, iw); if (q) { const [n, den] = tidy(q.n, q.d); parts2.push({ n: mul_(n, by), d: den }) } }
  while (list.length) {
    const p = list.shift()!, i = Math.abs(p.v) < 1e-12 ? -1 : list.findIndex(q => Math.abs(q.v + p.v) < 1e-9 * (1 + Math.abs(p.v)))
    if (i < 0) { push(p.terms, pow_(E, simplify(neg_(mul_(iw, p.at))))); continue }
    // p lies left of zero: A e^(iωb) + B e^(−iωb) = (A + B) cos ωb + i(A − B) sin ωb
    const q = list.splice(i, 1)[0], arg = simplify(mul_(w, q.at)), by = (l: Term[], c: Expr) => l.map(x => ({ ...x, c: simplify(expand(mul_(c, x.c))) }))
    push([...p.terms, ...q.terms], fn_('cos', arg)); push([...by(p.terms, I), ...by(q.terms, neg_(I))], fn_('sin', arg))
  }
  const same = new Map<string, { n: Expr; d: Expr }>()
  for (const p of parts2) { const k = key(p.d), o = same.get(k); same.set(k, o ? { d: p.d, n: add_(o.n, p.n) } : p) }
  return { e: add_(...[...same.values()].map(p => div_(p.n, p.d)), ZERO), d: join(d) }
}
const join = (d: Impulse[]): Impulse[] => { const out: Impulse[] = []; for (const q of d) { const o = out.find(p => p.n === q.n && near(p.at, q.at)); if (o) o.c = add_(o.c, q.c); else out.push({ ...q }) } return out.map(q => ({ ...q, c: simplify(expand(q.c)) })).filter(q => !zero(q.c)) }

// ------------------------------------------------------------ quotients of polynomials
export interface Root { re: Expr; im: Expr; m: number; v: [number, number] }
/** The roots of a polynomial that is given by its factors, each one of degree one or two. */
export function rootsOf(d: Expr, t: string): { roots: Root[]; lead: Expr } | null {
  const roots: Root[] = []
  let lead: Expr = ONE
  // A formula in iω has real numbers after the change to s = iω. A root r there stands for the root −ir.
  const turned = has(d, 'i') && !!toPoly(expand(subst(d, new Map([[t, mul_(neg_(I), sym(t))]]))), t, 24)?.every(q => !has(q, 'i'))
  if (turned) { const q = rootsOf(simplify(subst(d, new Map([[t, mul_(neg_(I), sym(t))]]))), t); if (!q) return null; const n = q.roots.reduce((c, r) => c + r.m, 0); return { roots: q.roots.map(r => ({ re: r.im, im: simplify(neg_(r.re)), m: r.m, v: [r.v[1], -r.v[0]] })), lead: mul_(q.lead, pow_(I, n)) } }
  const add = (re: Expr, im: Expr, m: number) => { const o = roots.find(r => near(r.re, re) && near(r.im, im)); if (o) o.m += m; else roots.push({ re, im, m, v: [valueOf(re)[0], valueOf(im)[0]] }) }
  const one = (p: Expr[], m: number): boolean => {
    lead = mul_(lead, pow_(p[p.length - 1], m))
    if (p.length === 2) { const q = parts(simplify(expand(div_(neg_(p[0]), p[1])))); if (!q) return false; add(q[0], q[1], m); return true }
    if (p.length !== 3 || p.some(q => has(q, 'i'))) return false
    const [c, b, a] = p, disc = simplify(expand(sub_(pow_(b, 2), mul_(num(4), a, c)))), v = zero(disc) ? 0 : valueOf(disc)[0], mid = div_(neg_(b), mul_(TWO, a))
    if (!v) { add(mid, ZERO, 2 * m); return true }
    const r = div_(pow_(v < 0 ? neg_(disc) : disc, num(1, 2)), mul_(TWO, a))
    for (const k of [1, -1]) if (v < 0) add(mid, mul_(num(k), r), m); else add(simplify(add_(mid, mul_(num(k), r))), ZERO, m)
    return true
  }
  for (const x of d.k === 'mul' ? d.a : [d]) {
    const [b, m] = x.k === 'pow' && isNum(x.e) && x.e.v.isInt() ? [x.b, Number(x.e.v.n)] : [x, 1]
    if (!has(b, t)) { lead = mul_(lead, pow_(b, m)); continue }
    const p = toPoly(expand(b), t, 12)
    if (!p || m < 1 || m > 6) return null
    if (p.length <= 3) { if (!one(p, m)) return null; continue }
    const q = qPoly(p)
    if (!q) return null
    const f = factorQ(q)
    lead = mul_(lead, pow_(num(f.c), m))
    for (const g of f.factors) if (g.f.length > 3 || !one(g.f.map(v => num(v)), g.k * m)) return null
  }
  return { roots, lead }
}
function byResidues(f: Expr, t: string): { e: Expr; d: Impulse[] } | null {
  const [n, d] = numDen(f), N = toPoly(expand(n), t, 12), D = toPoly(expand(d), t, 24)
  if (!N || !D || D.length < 2 || N.length >= D.length) return null
  const R = rootsOf(d, t)
  if (!R) return null
  const x = sym(t), real = ![...N, ...D].some(q => has(q, 'i')), abs = fn_('abs', w), out: Expr[] = []
  // A real signal has poles in pairs on both sides of the imaginary axis, and each pair makes one swing
  const turn1 = new Map([[t, mul_(neg_(I), x)]]), pairs = !real && [n, d].every(q => { const p = toPoly(expand(simplify(subst(q, turn1))), t, 24); return !!p && !p.some(c => has(c, 'i')) })
  for (const p of R.roots) {
    if ((real && p.v[1] < -1e-12) || (pairs && p.v[0] < -1e-12)) continue
    // The function without its pole: the residue of f e^(−iωt) needs its derivatives there
    const at = add_(p.re, mul_(I, p.im)), g = div_(n, mul_(R.lead, ...R.roots.filter(q => q !== p).map(q => pow_(sub_(x, add_(q.re, mul_(I, q.im))), q.m))))
    const c: [Expr, Expr][] = []
    let h: Expr = g, fact = 1
    for (let j = 0; j < p.m; j++) {
      const v = simplify(expand(subst(h, new Map([[t, at]])))), q = parts(v) ?? parts(simplify(expand(div_(mul_(numDen(v)[0], flip(numDen(v)[1])), expand(mul_(numDen(v)[1], flip(numDen(v)[1])))))))
      if (!q) return null
      c.push([div_(q[0], num(fact)), div_(q[1], num(fact))])
      fact *= j + 1
      if (j + 1 < p.m) h = diff(h, t)
    }
    // Σ_j c[m−1−j] (−iω)^j / j!
    const poly = (v: Expr): Expr => { let k = 1; return add_(...Array.from({ length: p.m }, (_, j) => { if (j) k *= j; const q = c[p.m - 1 - j]; return div_(mul_(add_(q[0], mul_(I, q[1])), pow_(mul_(neg_(I), v), j)), num(k)) })) }
    const wave = pow_(E, simplify(neg_(mul_(iw, p.re)))), turn = mul_(TWO, PI, I)
    if (Math.abs(p.v[1]) < 1e-12) out.push(mul_(neg_(I), PI, fn_('sign', w), wave, simplify(expand(poly(w)))))
    else if (real) {
      const v = simplify(expand(mul_(turn, poly(neg_(abs))))), q = parts(v)
      if (!q) return null
      out.push(mul_(pow_(E, simplify(neg_(mul_(p.im, abs)))), wave, sub_(q[0], mul_(I, q[1], fn_('sign', w)))))
    } else { const up = p.v[1] > 0, v = simplify(expand(mul_(turn, poly(w)))), q = pairs && p.v[0] > 1e-12 ? parts(v) : null, th = simplify(mul_(w, p.re)); if (q) out.push(mul_(num(up ? 2 : -2), pow_(E, simplify(mul_(p.im, w))), add_(mul_(q[0], fn_('cos', th)), mul_(q[1], fn_('sin', th))), fn_('heaviside', up ? neg_(w) : w))); else if (pairs && p.v[0] > 1e-12) return null; else out.push(mul_(num(up ? 1 : -1), pow_(E, simplify(mul_(p.im, w))), wave, v, fn_('heaviside', up ? neg_(w) : w))) }
  }
  return { e: add_(...out, ZERO), d: [] }
}
/** The same expression with −i in place of i. */
const flip = (e: Expr) => simplify(subst(e, new Map([['i', neg_(I)]])))

// ------------------------------------------------------------ a table of other signals
const RULES = { pieces: 'Integral of each part', residues: 'Residues at the poles', gauss: 'A bell curve gives a bell curve', sinc: 'sin(at)/t gives a rectangle', sinc2: 'Its square gives a triangle', sech: 'sech gives sech', root: '1/√|t| keeps its form', shift: 'Shift in frequency', power: 'A factor t gives i·d/dω', impulse: 'The impulse picks one value' }
/** ∫ f(t) e^(−iωt) dt over the whole line, or null when no rule fits. */
export function fourier(f0: Expr, t: string): Spectrum | null {
  const how: Spectrum['how'] = []
  const note = (part: Expr, rule: string, e: Expr) => { how.push({ part, rule, e }) }
  const go = (f: Expr, depth: number): { e: Expr; d: Impulse[] } | null => {
    if (depth > 6) return null
    const impulses = has(f, t) && JSON.stringify(key(f)).includes('dirac')
    if (!impulses) { const p = byPieces(f, t); if (p) { note(f, RULES.pieces, whole(p)); return p } }
    if (f.k === 'neg') f = mul_(num(-1), f.x)
    if (f.k === 'add') { let e: Expr = ZERO; const d: Impulse[] = []; for (const q of f.a) { const r = go(q, depth + 1); if (!r) return null; e = add_(e, r.e); d.push(...r.d) } return { e, d: join(d) } }
    const all = f.k === 'mul' ? [...f.a] : f.k === 'div' ? [f.n, pow_(f.d, -1)] : [f], c = all.filter(q => !has(q, t)), v = all.filter(q => has(q, t))
    if (c.length) { const r = go(v.length === 1 ? v[0] : mul_(...v), depth + 1), k = mul_(...c); return r && { e: scaled(k, r.e), d: r.d.map(q => ({ ...q, c: mul_(k, q.c) })) } }
    const rest = (q: Expr) => { const l = v.filter(y => y !== q); return l.length ? mul_(...l) : ONE }
    for (const q of v) if (q.k === 'fn' && q.name === 'dirac' && (q.a.length === 1 || zero(q.a[1]))) {
      const l = linearIn(q.a[0], t)
      if (!l || zero(l[0])) return null
      const at = simplify(div_(neg_(l[1]), l[0])), e = mul_(pow_(fn_('abs', l[0]), -1), simplify(subst(rest(q), new Map([[t, at]]))), pow_(E, simplify(neg_(mul_(iw, at)))))
      note(f, RULES.impulse, e); return { e, d: [] }
    }
    const base = table(f, v, t)
    if (base) { note(f, base[0], base[1]); return { e: base[1], d: [] } }
    // cos, sin and e^(iβt) move the rest along the frequencies
    for (const q of v) if (q.k === 'pow' || (q.k === 'fn' && (q.name === 'cos' || q.name === 'sin'))) {
      const a = atomsOf(q, t), l = q.k === 'pow' && isSym(q.b, 'e') ? linearIn(q.e, t) : null
      if (!a || a.some(y => y.n || !zero(y.re)) || (q.k === 'pow' && !l && a.length < 2)) continue
      const r = go(rest(q), depth + 1)
      if (!r) return null
      const e = add_(...a.map(y => mul_(y.c, simplify(subst(r.e, new Map([[W, sub_(w, y.im)]])))))), d = join(a.flatMap(y => r.d.map(z => ({ c: mul_(y.c, z.c), n: z.n, at: add_(z.at, y.im) }))))
      note(f, RULES.shift, whole({ e, d })); return { e, d }
    }
    for (const q of v) {
      const k = isSym(q, t) ? 1 : q.k === 'pow' && isSym(q.b, t) && isNum(q.e) && q.e.v.isInt() ? Number(q.e.v.n) : 0
      if (k < 1 || k > 8) continue
      const r = go(rest(q), depth + 1)
      if (!r || ['sign', 'heaviside', 'rect'].some(y => JSON.stringify(key(r.e)).includes(y))) return null
      let e = r.e
      for (let i = 0; i < k; i++) e = mul_(I, diff(e, W))
      e = simplify(e)
      const d = r.d.map(z => ({ ...z, c: mul_(pow_(I, k), z.c), n: z.n + k }))
      note(f, RULES.power, whole({ e, d })); return { e, d }
    }
    if (v.some(q => q.k === 'add')) { const x = expand(f); if (x.k === 'add') return go(x, depth + 1) }
    return null
  }
  const r = go(simplify(f0), 0)
  return r && { e: steps(positive(simplify(r.e))), d: r.d.map(q => ({ ...q, c: positive(q.c) })), how: how.map(h => ({ ...h, e: positive(simplify(h.e)) })) }
}
function table(f: Expr, v: Expr[], t: string): [string, Expr] | null {
  const r = byResidues(f, t)
  if (r) return [RULES.residues, r.e]
  const [a, b] = v, arg = (x: Expr | undefined, name: string) => (x?.k === 'fn' && x.name === name ? linearIn(x.a[0], t) : null)
  const moved = (l: [Expr, Expr], e: (k: Expr) => Expr) => { const k = fn_('abs', l[0]), m = valueOf(l[0])[0] < 0 ? simplify(neg_(l[0])) : l[0]; void k; return mul_(e(m), pow_(E, simplify(mul_(iw, div_(l[1], l[0]))))) }
  if (v.length === 1 && a.k === 'pow' && isSym(a.b, 'e')) {
    const p = toPoly(expand(a.e), t, 2)
    if (p?.length === 3 && !has(p[2], 'i') && valueOf(p[2])[0] < 0) { const k = neg_(p[2]); return [RULES.gauss, mul_(pow_(div_(PI, k), num(1, 2)), pow_(E, simplify(expand(add_(p[0], div_(pow_(sub_(p[1], iw), 2), mul_(num(4), k)))))))] }
  }
  // The exponent of a product of bell curves is split by the engine
  if (v.length > 1 && v.every(q => q.k === 'pow' && isSym(q.b, 'e'))) { const e = pow_(E, add_(...v.map(q => (q as { e: Expr }).e))); return e.k === 'pow' ? table(e, [e], t) : null }
  if (v.length === 1) {
    const l = arg(a, 'sinc'), h = arg(a, 'sech')
    if (l) return [RULES.sinc, moved(l, k => div_(fn_('rect', div_(w, mul_(TWO, PI, k))), k))]
    if (h) return [RULES.sech, moved(h, k => mul_(div_(PI, k), fn_('sech', div_(mul_(PI, w), mul_(TWO, k)))))]
    if (a.k === 'pow' && isNum(a.e) && a.e.v.eq(Q.of(2))) { const m = arg(a.b, 'sinc'); if (m) return [RULES.sinc2, moved(m, k => div_(fn_('tri', div_(w, mul_(TWO, PI, k))), k))] }
    if (a.k === 'pow' && isNum(a.e) && a.e.v.eq(Q.of(-1)) && a.b.k === 'fn' && a.b.name === 'cosh') { const m = linearIn(a.b.a[0], t); if (m) return [RULES.sech, moved(m, k => mul_(div_(PI, k), fn_('sech', div_(mul_(PI, w), mul_(TWO, k)))))] }
    if (a.k === 'pow' && isNum(a.e) && a.e.v.eq(Q.of(-1, 2)) && a.b.k === 'fn' && a.b.name === 'abs') { const m = linearIn(a.b.a[0], t); if (m) return [RULES.root, moved(m, k => pow_(div_(mul_(TWO, PI), mul_(k, fn_('abs', w))), num(1, 2)))] }
  }
  if (v.length === 2) for (const [x, y] of [[a, b], [b, a]]) {
    const l = arg(x, 'sin') ?? (x.k === 'pow' && isNum(x.e) && x.e.v.eq(Q.of(2)) ? arg(x.b, 'sin') : null), k = x.k === 'pow' ? 2 : 1
    if (!l || !zero(l[1]) || y.k !== 'pow' || !isSym(y.b, t) || !isNum(y.e) || !y.e.v.eq(Q.of(-k))) continue
    const q = valueOf(l[0])[0] < 0 ? simplify(neg_(l[0])) : l[0], u = div_(w, mul_(TWO, q)), sign = k === 1 && valueOf(l[0])[0] < 0 ? num(-1) : ONE
    return k === 1 ? [RULES.sinc, mul_(sign, PI, fn_('rect', u))] : [RULES.sinc2, mul_(PI, q, fn_('tri', u))]
  }
  return null
}
export const whole = (r: { e: Expr; d: Impulse[] }): Expr => add_(r.e, ...r.d.map(q => mul_(q.c, q.n ? fn_('dirac', simplify(sub_(w, q.at)), num(q.n)) : fn_('dirac', simplify(sub_(w, q.at))))))
/** Letters without a value are positive, so |a| is a. */
const positive = (e: Expr): Expr => simplify((function go(x: Expr): Expr { return x.k === 'fn' && x.name === 'abs' && !has(x, W) ? (valueOf(x.a[0])[0] < 0 ? neg_(x.a[0]) : x.a[0]) : mapChildren(x, go) })(e))
const scaled = (c: Expr, e: Expr) => (e.k === 'add' ? add_(...e.a.map(q => mul_(c, q))) : mul_(c, e))
const valued = (q: Expr) => !contains(q, x => x.k === 'fn' || x.k === 'pow' && isSym(x.b, 'e')) && !zero(q)
/** a + a·sign(x) is a step. */
function steps(e: Expr): Expr {
  if (e.k !== 'add') return e
  // Several signs whose constants cancel are steps
  const signs = (x: Expr): Expr => (x.k === 'fn' && x.name === 'sign' ? sub_(mul_(TWO, fn_('heaviside', x.a[0])), ONE) : mapChildren(x, signs)), many = e.a.filter(q => key(q) !== key(signs(q))).length
  if (many > 1) { const x = simplify(expand(signs(e))); if (x.k !== 'add' || !x.a.some(q => valued(q))) return x }
  const a = [...e.a]
  for (let i = 0; i < a.length; i++) {
    const q = a[i], f = q.k === 'mul' ? q.a.find(y => y.k === 'fn' && y.name === 'sign') : q.k === 'fn' && q.name === 'sign' ? q : undefined
    if (!f || f.k !== 'fn') continue
    const c = q === f ? ONE : mul_(...(q.k === 'mul' ? q.a : []).filter(y => y !== f)), j = a.findIndex((y, m) => m !== i && (near(y, c) || near(y, neg_(c))))
    if (j < 0) continue
    const up = near(a[j], c)
    return steps(simplify(add_(...a.filter((_, m) => m !== i && m !== j), up ? mul_(TWO, c, fn_('heaviside', f.a[0])) : mul_(num(-2), c, fn_('heaviside', simplify(neg_(f.a[0])))), ZERO)))
  }
  return e
}
/** c e^(iθ) + c e^(−iθ) is 2c cos θ, and with a minus it is 2ic sin θ. */
export function swings(e: Expr): Expr {
  if (e.k !== 'add') return e
  const a = e.a.map(q => { const f = q.k === 'mul' ? [...q.a] : [q], i = f.findIndex(y => y.k === 'pow' && isSym(y.b, 'e') && has(y.e, 'i')), y = f[i], p = y?.k === 'pow' ? parts(simplify(expand(y.e))) : null; return p ? { q, c: mul_(...f.filter((_, j) => j !== i), ONE), re: p[0], im: p[1] } : { q, c: null, re: ZERO, im: ZERO } })
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
    const p = a[i], q = a[j]
    if (!p.c || !q.c || !near(p.re, q.re) || !zero(add_(p.im, q.im))) continue
    const plus = near(p.c, q.c)
    if (!plus && !near(p.c, neg_(q.c))) continue
    return swings(simplify(add_(...a.filter((_, k) => k !== i && k !== j).map(y => y.q), mul_(TWO, plus ? ONE : I, p.c, pow_(E, p.re), fn_(plus ? 'cos' : 'sin', p.im)))))
  }
  return e
}
/** Steps that rise with v, each one with all of its factors together. The shorter form wins. */
export function byStep(e: Expr, v: string): Expr {
  let falling = 0
  const turn = (x: Expr): Expr => { if (x.k === 'fn' && x.name === 'heaviside') { const p = toPoly(expand(x.a[0]), v, 1); if (p?.length === 2 && valueOf(p[1])[0] < 0) { falling++; return sub_(ONE, fn_('heaviside', simplify(expand(neg_(x.a[0]))))) } return x } return mapChildren(x, turn) }
  const short = (a: Expr, b: Expr) => (nodeCount(b) < nodeCount(a) ? b : a), x = simplify(expand(turn(e))), plain = short(e, simplify(expand(e)))
  if (falling < 2 && !(falling && x.k !== 'add')) return plain
  const groups = new Map<string, { f: Expr; c: Expr[] }>()
  for (const q of x.k === 'add' ? x.a : [x]) { const l = q.k === 'mul' ? [...q.a] : [q], s = l.filter(y => y.k === 'fn' && y.name === 'heaviside'), f = mul_(...s, ONE), k = key(f), o = groups.get(k) ?? { f, c: [] }; o.c.push(mul_(...l.filter(y => !s.includes(y)), ONE)); groups.set(k, o) }
  return simplify(add_(...[...groups.values()].map(g => mul_(g.f, simplify(add_(...g.c, ZERO)))), ZERO))
}
export type Norm = 'angular' | 'hertz' | 'unitary'
const scaleOf = (n: Norm) => (n === 'unitary' ? pow_(mul_(TWO, PI), num(-1, 2)) : ONE)
/** The transform in the chosen form, as a formula in `out`. */
export function forward(f: Expr, t: string, norm: Norm, out: string): Spectrum | null {
  const r = fourier(f, t)
  if (!r) return null
  const v = sym(out), k = mul_(TWO, PI)
  if (norm === 'hertz') return { ...r, e: simplify(subst(r.e, new Map([[W, mul_(k, v)]]))), d: r.d.map(q => ({ c: div_(q.c, pow_(k, q.n + 1)), n: q.n, at: simplify(div_(q.at, k)) })) }
  const c = scaleOf(norm)
  return { ...r, e: simplify(scaled(c, simplify(subst(r.e, new Map([[W, v]]))))), d: r.d.map(q => ({ ...q, c: mul_(c, q.c) })) }
}
/** The signal of a spectrum F(v), as a formula in `out`. */
export function backward(F: Expr, v: string, norm: Norm, out: string): Spectrum | null {
  const r = fourier(F, v)
  if (!r) return null
  const t = sym(out), k = norm === 'hertz' ? mul_(TWO, PI) : ONE, c = norm === 'angular' ? pow_(mul_(TWO, PI), -1) : scaleOf(norm)
  // δ^(n)(−kt − a) = (−1)^n δ^(n)(kt + a)
  return { how: r.how, e: byStep(swings(steps(simplify(scaled(c, simplify(subst(r.e, new Map([[W, neg_(mul_(k, t))]]))))))), out), d: r.d.map(q => ({ c: simplify(mul_(c, num(q.n % 2 ? -1 : 1), q.c, pow_(k, -(q.n + 1)))), n: q.n, at: simplify(neg_(div_(q.at, k))) })) }
}
export const show = (r: { e: Expr; d: Impulse[] }, v: string): Expr => simplify(subst(whole(r), new Map([[W, sym(v)]])))
