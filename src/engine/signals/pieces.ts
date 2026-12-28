import { type Expr, contains, E, freeSyms, has, I, isFn, isNum, isSym, key, mapChildren, num, ONE, PI, subst, ZERO } from '../ast'
import { expand, isZeroExpr, toPoly } from '../algebra'
import { compileReal } from '../compile'
import { MathError } from '../errors'
import { approx } from '../evalnum'
import { add_, div_, fn_, mul_, neg_, parts, pow_, simplify, sub_ } from '../simplify'

/** c · t^n · e^((re + i·im) t) */
export interface Atom { c: Expr; n: number; re: Expr; im: Expr }
/** The formula f from one place to the next. Null stands for infinity. */
export interface Piece { from: Expr | null; to: Expr | null; f: Expr; atoms: Atom[] }

/** Letters without a value count as positive. For a decision, each one gets a number. */
const SAMPLE = [1.3, 2.17, 0.71, 3.41, 0.47, 5.23]
export const lettersOf = (e: Expr, ...but: string[]) => [...freeSyms(e)].filter(v => !but.includes(v)).sort()
let letters: string[] = []
export function withLetters<T>(l: string[], f: () => T): T { const old = letters; letters = l; try { return f() } finally { letters = old } }
/** The value of a constant, with sample numbers for the letters. */
export function valueOf(e: Expr): [number, number] {
  const m = new Map(letters.map((v, i): [string, Expr] => [v, num(Math.round(SAMPLE[i % 6] * 1000 + 97 * Math.floor(i / 6)), 1000)])), z = approx(simplify(m.size ? subst(e, m) : e), 18)
  return [z.re.toNumber(), z.im.toNumber()]
}
export const zero = (e: Expr) => { const s = simplify(e); return isNum(s) ? s.v.isZero() : isZeroExpr(s) }

const STEPS = new Set(['abs', 'sign', 'heaviside', 'rect', 'tri', 'piecewise', 'restrict', 'square', 'sawtooth'])
/** max, min and floor as steps that the rest can read. */
const plainer = (e: Expr): Expr => { const x = mapChildren(e, plainer); return x.k === 'fn' && (x.name === 'max' || x.name === 'min') && x.a.length === 2 ? mul_(num(1, 2), add_(x.a[0], x.a[1], mul_(num(x.name === 'max' ? 1 : -1), fn_('abs', sub_(x.a[0], x.a[1]))))) : x }
/** a and b of a t + b, or null. */
export function linearIn(u: Expr, t: string): [Expr, Expr] | null { const p = toPoly(expand(simplify(u)), t, 1); return p && p.length <= 2 ? [p[1] ?? ZERO, p[0] ?? ZERO] : null }

/** The places where the formula can change. Null when one of them is not a zero of a linear expression. */
function breaks(e: Expr, t: string, lo = -Infinity, hi = Infinity): Expr[] | null {
  const out: Expr[] = []
  let ok = true
  /** All places in the range where p t + q is a whole number of steps after `first`. */
  const every = (l: [Expr, Expr], first: Expr, step: Expr) => {
    if (!Number.isFinite(hi - lo)) { ok = false; return }
    const [a, b, f, d] = [l[0], l[1], first, step].map(q => valueOf(q)[0]), k1 = (a * lo + b - f) / d, k2 = (a * hi + b - f) / d
    if (Math.abs(k2 - k1) > 400) { ok = false; return }
    for (let k = Math.ceil(Math.min(k1, k2) - 1e-9); k <= Math.max(k1, k2) + 1e-9; k++) out.push(div_(sub_(add_(first, mul_(num(k), step)), l[1]), l[0]))
  }
  const swing = (u: Expr): Extract<Expr, { k: 'fn' }> | null => { const v = u.k === 'mul' ? u.a.filter(q => has(q, t)) : [u], f = v[0]; return v.length === 1 && f.k === 'fn' && (f.name === 'sin' || f.name === 'cos') ? f : null }
  const zeroOf = (u: Expr, at: Expr[]) => { const f = at.length === 1 ? swing(simplify(u)) : null, h = f && linearIn(f.a[0], t); if (f && h) { every(h, f.name === 'sin' ? ZERO : div_(PI, num(2)), PI); return } const l = linearIn(u, t); if (!l && broken(u, t)) {
      // |1 − |t|| bends where the inside bends, and where one of its branches is zero
      const inner = breaks(u, t, lo, hi)
      if (!inner) { ok = false; return }
      out.push(...inner)
      const p = inner.map(q => valueOf(q)[0]).sort((x, y) => x - y)
      for (let i = 0; i <= p.length; i++) { const t0 = !p.length ? 0 : i === 0 ? p[0] - 0.813 : i === p.length ? p[i - 1] + 0.813 : p[i - 1] + (p[i] - p[i - 1]) * 0.4837; if (i && i < p.length && p[i] - p[i - 1] < 1e-9) continue; zeroOf(branch(u, t, t0), at) }
      return
    }
    if (!l || zero(l[0])) { ok = ok && !has(u, t); return } for (const v of at) out.push(div_(sub_(v, l[1]), l[0])) }
  const cond = (c: Expr) => { if (c.k === 'rel') zeroOf(sub_(c.l, c.r), [ZERO]); else if (c.k === 'fn' && (c.name === 'and' || c.name === 'or')) c.a.forEach(cond); else ok = false }
  const go = (x: Expr): void => {
    if (!has(x, t)) return
    if (x.k === 'fn' && STEPS.has(x.name)) {
      if (x.name === 'square' || x.name === 'sawtooth') { const l = linearIn(x.a[0], t); if (l) every(l, ZERO, x.name === 'square' ? PI : mul_(num(2), PI)); else ok = false }
      else if (x.name === 'piecewise') x.a.forEach((v, i) => { if (i % 2 === 0 && i < x.a.length - 1) cond(v); else go(v) })
      else if (x.name === 'restrict') { go(x.a[0]); cond(x.a[1]) }
      else { zeroOf(x.a[0], x.name === 'rect' ? [num(-1, 2), num(1, 2)] : x.name === 'tri' ? [num(-1), ZERO, ONE] : [ZERO]); go(x.a[0]) }
      return
    }
    mapChildren(x, y => { go(y); return y })
  }
  go(e)
  return ok ? out : null
}
/** The formula that holds around the place t0. */
function branch(e: Expr, t: string, t0: number): Expr {
  const at = (u: Expr) => valueOf(subst(u, new Map([[t, num(Math.round(t0 * 1e9), 1e9)]])))[0]
  const holds = (c: Expr): boolean => { if (c.k === 'rel') { const d = at(sub_(c.l, c.r)); return c.op === '=' ? false : c.op === '!=' ? true : c.op[0] === '<' ? d < 0 : d > 0 } if (c.k === 'fn' && c.name === 'and') return c.a.every(holds); if (c.k === 'fn' && c.name === 'or') return c.a.some(holds); throw new MathError('This condition cannot be read here') }
  const go = (x: Expr): Expr => {
    if (!has(x, t)) return x
    if (x.k === 'fn' && STEPS.has(x.name)) {
      if (x.name === 'piecewise') { for (let i = 0; i + 1 < x.a.length; i += 2) if (holds(x.a[i])) return go(x.a[i + 1]); return x.a.length % 2 ? go(x.a[x.a.length - 1]) : ZERO }
      // Outside its condition a signal is zero
      if (x.name === 'restrict') return holds(x.a[1]) ? go(x.a[0]) : ZERO
      const u = go(x.a[0]), v = at(u)
      if (x.name === 'square') return num(Math.sin(v) < 0 ? -1 : 1)
      if (x.name === 'sawtooth') return sub_(div_(u, PI), num(2 * Math.floor(v / (2 * Math.PI)) + 1))
      if (x.name === 'abs') return v < 0 ? neg_(u) : u
      if (x.name === 'sign') return num(v < 0 ? -1 : 1)
      if (x.name === 'heaviside') return v < 0 ? ZERO : ONE
      if (x.name === 'rect') return Math.abs(v) < 0.5 ? ONE : ZERO
      return Math.abs(v) >= 1 ? ZERO : v < 0 ? add_(ONE, u) : sub_(ONE, u)
    }
    return mapChildren(x, go)
  }
  return simplify(go(e))
}
const merge = (l: Atom[]): Atom[] => {
  const m = new Map<string, Atom>()
  for (const a of l) { const k = `${a.n}|${key(a.re)}|${key(a.im)}`, o = m.get(k); m.set(k, o ? { ...o, c: add_(o.c, a.c) } : a) }
  return [...m.values()].map(a => ({ ...a, c: simplify(expand(a.c)) })).filter(a => !zero(a.c))
}
const times = (x: Atom[], y: Atom[]): Atom[] => merge(x.flatMap(a => y.map(b => ({ c: mul_(a.c, b.c), n: a.n + b.n, re: add_(a.re, b.re), im: add_(a.im, b.im) }))))
/** A formula as a sum of powers times exponentials, or null. */
export function atomsOf(e: Expr, t: string): Atom[] | null {
  const plain = (c: Expr): Atom[] => [{ c, n: 0, re: ZERO, im: ZERO }]
  const expo = (c: Expr, u: Expr): Atom[] | null => { const l = linearIn(u, t), p = l && parts(simplify(expand(l[0]))); return l && p ? [{ c: mul_(c, pow_(E, l[1])), n: 0, re: p[0], im: p[1] }] : null }
  const both = (a: Atom[] | null, b: Atom[] | null): Atom[] | null => a && b && merge([...a, ...b])
  const go = (x: Expr): Atom[] | null => {
    if (!has(x, t)) return plain(x)
    switch (x.k) {
      case 'sym': return [{ c: ONE, n: 1, re: ZERO, im: ZERO }]
      case 'neg': return go(mul_(num(-1), x.x))
      case 'add': { let s: Atom[] = []; for (const q of x.a) { const v = go(q); if (!v) return null; s = [...s, ...v] } return merge(s) }
      case 'mul': { let s = plain(ONE); for (const q of x.a) { const v = go(q); if (!v || s.length * v.length > 400) return null; s = times(s, v) } return s }
      case 'div': return has(x.d, t) ? null : go(mul_(x.n, pow_(x.d, -1)))
      case 'pow': {
        if (!has(x.b, t)) return expo(ONE, isSym(x.b, 'e') ? x.e : mul_(x.e, fn_('ln', x.b)))
        const k = isNum(x.e) && x.e.v.isInt() ? Number(x.e.v.n) : -1
        if (k < 0 || k > 24) return null
        const v = go(x.b); let s: Atom[] | null = plain(ONE)
        for (let i = 0; i < k && v && s; i++) s = s.length * v.length > 400 ? null : times(s, v)
        return v && s
      }
      case 'fn': {
        const u = x.a[0], w = (c: Expr, s: Expr) => expo(c, mul_(s, u))
        if (x.name === 'exp') return expo(ONE, u)
        if (x.name === 'cos') return both(w(num(1, 2), I), w(num(1, 2), neg_(I)))
        if (x.name === 'sin') return both(w(mul_(num(-1, 2), I), I), w(mul_(num(1, 2), I), neg_(I)))
        if (x.name === 'cosh') return both(w(num(1, 2), ONE), w(num(1, 2), num(-1)))
        if (x.name === 'sinh') return both(w(num(1, 2), ONE), w(num(-1, 2), num(-1)))
        return null
      }
      default: return null
    }
  }
  return go(e)
}
/** The places where the formula changes, in order, each one once. */
export function edgesOf(e: Expr, t: string, lo?: number, hi?: number): { e: Expr; v: number }[] | null {
  const b = breaks(e, t, lo, hi)
  if (!b) return null
  const all = b.map(q => { const s = simplify(q); return { e: s, v: valueOf(s)[0] } }).sort((x, y) => x.v - y.v)
  return all.filter((q, i) => !i || Math.abs(q.v - all[i - 1].v) > 1e-9 * (1 + Math.abs(q.v)))
}
/** The formula in each part of the line, from a to b. Null when a border is not simple. */
export function split(e: Expr, t: string, a: { e: Expr; v: number } | null = null, b: { e: Expr; v: number } | null = null): { from: Expr | null; to: Expr | null; f: Expr; lo: number; hi: number }[] | null {
  e = plainer(e)
  const all = edgesOf(e, t, a?.v, b?.v)
  if (!all) return null
  const at = [a, ...all.filter(q => (!a || q.v > a.v + 1e-9) && (!b || q.v < b.v - 1e-9)), b], out: { from: Expr | null; to: Expr | null; f: Expr; lo: number; hi: number }[] = []
  for (let i = 0; i + 1 < at.length; i++) {
    const p = at[i], q = at[i + 1], lo = p?.v ?? -Infinity, hi = q?.v ?? Infinity, t0 = p && q ? p.v + (q.v - p.v) * 0.4837 : p ? p.v + 0.813 : q ? q.v - 0.813 : 0.377, f = branch(e, t, t0), last = out[out.length - 1]
    if (last && key(last.f) === key(f)) { last.to = q?.e ?? null; last.hi = hi } else out.push({ from: p?.e ?? null, to: q?.e ?? null, f, lo, hi })
  }
  return out
}
export function pieces(e: Expr, t: string): Piece[] | null {
  const s = split(e, t)
  if (!s) return null
  const out: Piece[] = []
  for (const p of s) { const atoms = atomsOf(p.f, t); if (!atoms) return null; if (atoms.some(a => !zero(a.c))) out.push({ from: p.from, to: p.to, f: p.f, atoms }) }
  return out
}
/** Whether the formula has parts that jump or bend, or an impulse. */
export const broken = (e: Expr, t: string) => contains(e, x => x.k === 'fn' && (STEPS.has(x.name) || x.name === 'dirac') && has(x, t))
export const realFn = (e: Expr, t: string): ((x: number) => number) | null => { try { return compileReal(e, [t]) } catch (err) { if (err instanceof MathError) return null; throw err } }
export { isFn }
