import { MathError } from './errors'
import { FUNCTIONS } from './functions'
import { WHOLE } from './integers/calc'
import { C, D, type Dec, decToQ, qToDec, withPrec } from './numeric'
import { evalC, realValue, truth } from './evalnum'
import { Q, Q0, Q1, babs, bitLen, factorInt, isqrt } from './rational'
import {
  E, type Expr, HALF, I, MINUS1, type Of, ONE, PI, TWO, ZERO, contains, dec, fn, freeSyms, intOf, isConst, isFn, isInt, isNum, isOne, isSym,
  isZero, key, list, mat, num, rel, same, sym,
} from './ast'

/** Exact rules by function name. Other modules add theirs here. Arguments arrive simplified. */
export const rules: Record<string, (...a: Expr[]) => Expr | undefined> = {}

const done = new WeakSet<Expr>()
const mark = <T extends Expr>(e: T): T => { done.add(e); return e }
type Coef = Of<'num'> | Of<'dec'>
const isCoef = (e: Expr): e is Coef => e.k === 'num' || e.k === 'dec'
const asDec = (c: Coef): Dec => (c.k === 'num' ? qToDec(c.v) : c.v)
const cAdd = (a: Coef, b: Coef): Coef => (a.k === 'num' && b.k === 'num' ? num(a.v.add(b.v)) : dec(asDec(a).plus(asDec(b))))
const cMul = (a: Coef, b: Coef): Coef => (a.k === 'num' && b.k === 'num' ? num(a.v.mul(b.v)) : isZero(a) || isZero(b) ? ZERO : dec(asDec(a).times(asDec(b))))
/** Bits allowed in an exact integer power, about 60000 digits. */
const MAX_BITS = 200000

export function simplify(e: Expr): Expr {
  if (done.has(e)) return e
  return mark(simp(e))
}
function simp(e: Expr): Expr {
  switch (e.k) {
    case 'num': case 'dec': case 'sym': return e
    case 'neg': return sMul([MINUS1, simplify(e.x)])
    case 'div': return sMul([simplify(e.n), sPow(simplify(e.d), MINUS1)])
    case 'add': return sAdd(e.a.map(simplify))
    case 'mul': return sMul(e.a.map(simplify))
    case 'pow': return sPow(simplify(e.b), simplify(e.e))
    case 'fn': return sFn(e.name, e.a.map(simplify))
    case 'mat': return mat(e.rows.map(r => r.map(simplify)))
    case 'list': return list(e.a.map(simplify))
    case 'rel': return rel(e.op, simplify(e.l), simplify(e.r))
    case 'assign': return { ...e, value: simplify(e.value) }
  }
}
export const add_ = (...a: Expr[]) => sAdd(a.map(simplify))
export const mul_ = (...a: Expr[]) => sMul(a.map(simplify))
export const pow_ = (b: Expr, e: Expr | number) => sPow(simplify(b), typeof e === 'number' ? num(e) : simplify(e))
export const neg_ = (a: Expr) => sMul([MINUS1, simplify(a)])
export const sub_ = (a: Expr, b: Expr) => sAdd([simplify(a), neg_(b)])
export const div_ = (a: Expr, b: Expr) => sMul([simplify(a), pow_(b, -1)])
export const fn_ = (name: string, ...a: Expr[]) => sFn(name, a.map(simplify))

// ---------------------------------------------------------------- ordering

const RANK: Record<Expr['k'], number> = { num: 0, dec: 0, sym: 3, pow: 4, fn: 5, add: 6, mul: 7, neg: 8, div: 8, mat: 9, list: 9, rel: 10, assign: 11 }
function rank(e: Expr): number {
  if (e.k === 'pow' && isConst(e.b) && !isConst(e.e)) return 4.5
  if (e.k === 'pow' && e.b.k === 'num') return 1
  if (e.k === 'sym' && isConst(e)) return e.name === 'i' ? 2.9 : 2
  if (e.k === 'pow' && e.b.k === 'sym') return isConst(e.b) ? 2.5 : 3
  return RANK[e.k]
}
const cmpStr = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const byFactor = (a: Expr, b: Expr) => rank(a) - rank(b) || cmpStr(key(a), key(b))
function degree(e: Expr): number {
  if (e.k === 'sym') return isConst(e) ? 0 : 1
  if (e.k === 'pow') { const n = e.e.k === 'num' ? e.e.v.toNumber() : 0; return isConst(e.b) ? 0 : n * degree(e.b) }
  if (e.k === 'mul') return e.a.reduce((s, x) => s + degree(x), 0)
  return 0
}
/** Polynomial order: high degree first, constants last. Within constants, rationals come first and i last. */
function byTerm(a: Expr, b: Expr): number {
  const ca = isConst(a), cb = isConst(b)
  if (ca !== cb) return ca ? 1 : -1
  if (ca) {
    const w = (e: Expr) => (isCoef(e) ? 0 : contains(e, x => isSym(x, 'i')) ? 2 : 1)
    return w(a) - w(b) || cmpStr(key(splitCoef(a)[1]), key(splitCoef(b)[1]))
  }
  return degree(b) - degree(a) || cmpStr(key(splitCoef(a)[1]), key(splitCoef(b)[1]))
}

// ---------------------------------------------------------------- sums

/** Splits a canonical term into its numeric coefficient and the rest. */
export function splitCoef(t: Expr): [Coef, Expr] {
  if (isCoef(t)) return [t, ONE]
  if (t.k === 'mul' && isCoef(t.a[0])) return [t.a[0], t.a.length === 2 ? t.a[1] : mark({ k: 'mul', a: t.a.slice(1) } as Expr)]
  return [ONE, t]
}
const dims = (m: Of<'mat'>) => `${m.rows.length}×${m.rows[0].length}`

export function sAdd(args: Expr[]): Expr {
  const flat = args.flatMap(a => (a.k === 'add' ? a.a : [a]))
  if (flat.some(a => a.k === 'mat')) {
    const m = flat.filter(a => !isZero(a))
    const bad = m.find(a => a.k !== 'mat')
    if (bad) throw new MathError('A matrix and a single number cannot be added. To add a multiple of the identity, use identity(n).', 'type')
    return m.reduce((x, y) => {
      const a = x as Of<'mat'>, b = y as Of<'mat'>
      if (dims(a) !== dims(b)) throw new MathError(`Matrices of size ${dims(a)} and ${dims(b)} cannot be added. The sizes must match.`, 'dimension')
      return mark(mat(a.rows.map((r, i) => r.map((v, j) => sAdd([v, b.rows[i][j]])))))
    })
  }
  if (flat.some(a => a.k === 'list')) return zipLists(flat, xs => sAdd(xs))
  const bad = flat.find(a => a.k === 'rel' || a.k === 'assign')
  if (bad) throw new MathError('An equation cannot be added to a number', 'type')
  let c: Coef = ZERO
  const terms = new Map<string, { rest: Expr; c: Coef }>()
  for (const t of flat) {
    if (isCoef(t)) { c = cAdd(c, t); continue }
    const [q, rest] = splitCoef(t), k = key(rest), old = terms.get(k)
    if (old) old.c = cAdd(old.c, q)
    else terms.set(k, { rest, c: q })
  }
  const out: Expr[] = []
  for (const { rest, c: q } of terms.values()) if (!isZero(q)) out.push(isOne(q) ? rest : sMul([q, rest]))
  if (!isZero(c) || (c.k === 'dec' && !out.length)) out.push(c)
  if (!out.length) return ZERO
  if (out.length === 1) return out[0]
  if (out.some(a => a.k === 'add')) return sAdd(out)
  return mark({ k: 'add', a: out.sort(byTerm) } as Expr)
}
function zipLists(args: Expr[], f: (xs: Expr[]) => Expr): Expr {
  const n = (args.find(a => a.k === 'list') as Of<'list'>).a.length
  if (args.some(a => a.k === 'list' && a.a.length !== n)) throw new MathError('The lists have different lengths', 'dimension')
  return mark(list(Array.from({ length: n }, (_, i) => f(args.map(a => (a.k === 'list' ? a.a[i] : a))))))
}

// ---------------------------------------------------------------- products

export function matMul(a: Of<'mat'>, b: Of<'mat'>): Of<'mat'> {
  const n = a.rows[0].length
  if (n !== b.rows.length) throw new MathError(`A ${dims(a)} matrix cannot be multiplied by a ${dims(b)} matrix. The columns of the first (${n}) must equal the rows of the second (${b.rows.length}).`, 'dimension')
  const rational = [a, b].every(m => m.rows.every(r => r.every(isNum)))
  return mark(mat(a.rows.map(r => b.rows[0].map((_, j) => {
    if (rational) return num(r.reduce((s, x, k) => s.add((x as Of<'num'>).v.mul((b.rows[k][j] as Of<'num'>).v)), Q0))
    return sAdd(r.map((x, k) => sMul([x, b.rows[k][j]])))
  }))))
}

export function sMul(args: Expr[]): Expr {
  const flat = args.flatMap(a => (a.k === 'mul' ? a.a : [a]))
  if (flat.some(a => a.k === 'mat')) {
    const scalars = flat.filter(a => a.k !== 'mat'), ms = flat.filter(a => a.k === 'mat') as Of<'mat'>[]
    const m = ms.reduce(matMul)
    if (!scalars.length) return m
    const s = sMul(scalars)
    return mark(mat(m.rows.map(r => r.map(x => sMul([s, x])))))
  }
  if (flat.some(a => a.k === 'list')) return zipLists(flat, xs => sMul(xs))
  if (flat.some(a => a.k === 'rel' || a.k === 'assign')) throw new MathError('An equation cannot be multiplied', 'type')

  let c: Coef = ONE
  const roots = new Map<bigint, Q>()
  const groups = new Map<string, { b: Expr; e: Expr[] }>()
  for (const f of flat) {
    if (isCoef(f)) { c = cMul(c, f); continue }
    const [b, e] = f.k === 'pow' ? [f.b, f.e] : [f, ONE]
    if (isInt(b) && isNum(e) && !e.v.isInt() && b.v.sign() > 0) {
      for (const [p, k] of factorInt(b.v.n).factors) roots.set(p, (roots.get(p) ?? Q0).add(e.v.mul(Q.of(k))))
      continue
    }
    const k = key(b), g = groups.get(k)
    if (g) g.e.push(e)
    else groups.set(k, { b, e: [e] })
  }
  if (isZero(c)) return ZERO
  const factors: Expr[] = []
  let again = false
  for (const { b, e } of groups.values()) {
    if (e.length === 1) { factors.push(isOne(e[0]) ? b : mark({ k: 'pow', b, e: e[0] } as Expr)); continue }
    const p = sPow(b, sAdd(e))
    if (p.k === 'num' || p.k === 'dec' || p.k === 'mul' || (p.k === 'pow' && isNum(p.b))) again = true
    factors.push(p)
  }
  // Radicals: whole powers go to the coefficient, the rest is grouped by denominator.
  const byDen = new Map<bigint, bigint>()
  for (const [p, r] of roots) {
    const w = r.floor(), f = r.sub(new Q(w))
    if (w !== 0n) c = cMul(c, num(new Q(p).pow(Number(w))))
    if (!f.isZero()) byDen.set(f.d, (byDen.get(f.d) ?? 1n) * p ** f.n)
  }
  for (const [d, n] of byDen) factors.push(mark({ k: 'pow', b: num(n), e: num(new Q(1n, d)) } as Expr))
  if (again) return sMul([c, ...factors])
  if (!factors.length) return c
  // Constant sums are multiplied out, so that equal constants get equal forms.
  const sums = factors.filter(f => f.k === 'add')
  if (sums.length && factors.every(isConst)) {
    const size = sums.reduce((s, f) => s * (f as Of<'add'>).a.length, 1)
    if (size <= 256) {
      const others = factors.filter(f => f.k !== 'add')
      let terms: Expr[] = [sMul([c, ...others])]
      for (const s of sums) {
        const p = sAdd(terms.flatMap(t => (s as Of<'add'>).a.map(x => sMul([t, x]))))
        terms = p.k === 'add' ? [...p.a] : [p]
      }
      return sAdd(terms)
    }
  }
  if (factors.length === 1 && factors[0].k === 'add' && !isOne(c)) return sAdd(factors[0].a.map(t => sMul([c, t])))
  factors.sort(byFactor)
  if (!isOne(c)) factors.unshift(c)
  return factors.length === 1 ? factors[0] : mark({ k: 'mul', a: factors } as Expr)
}

// ---------------------------------------------------------------- powers

const isPositiveConst = (e: Expr): boolean =>
  (isCoef(e) && asDec(e).gt(0)) || (e.k === 'sym' && ['pi', 'e', 'phi', 'eulergamma', 'catalan', 'apery'].includes(e.name)) ||
  (e.k === 'pow' && isPositiveConst(e.b) && isNum(e.e)) || (e.k === 'mul' && e.a.every(isPositiveConst)) || isFn(e, 'abs')

const raw = (b: Expr, e: Expr): Expr => mark({ k: 'pow', b, e } as Expr)

export function sPow(b: Expr, e: Expr): Expr {
  if (e.k === 'mat') throw new MathError('A matrix cannot be used as an exponent. For the matrix exponential, use expm(A).', 'type')
  if (b.k === 'mat') return matPow(b, e)
  if (b.k === 'list') return mark(list(b.a.map(x => sPow(x, e))))
  if (b.k === 'rel' || e.k === 'rel') throw new MathError('An equation cannot be raised to a power', 'type')
  if (isZero(e)) { if (isZero(b)) throw new MathError('0^0 is undefined'); return ONE }
  if (isOne(e)) return b
  if (isOne(b)) return ONE
  if (isZero(b)) {
    const v = isConst(e) ? realValue(e) : null
    if (v?.lt(0)) throw new MathError('Division by zero')
    return v ? ZERO : raw(b, e)
  }
  if (b.k === 'dec' || e.k === 'dec') {
    if (isCoef(b) && isCoef(e)) return fromC(evalC(raw(b, e)))
    return raw(b, e)
  }
  if (isSym(b, 'i') && isInt(e)) return [ONE, I, MINUS1, sMul([MINUS1, I])][Number(((e.v.n % 4n) + 4n) % 4n)]
  if (isSym(b, 'i') && isNum(e)) return sPow(E, sMul([e, HALF, PI, I]))
  if (isSym(b, 'e')) { const r = expRule(e); if (r) return r }

  if (isNum(b) && isNum(e)) {
    const n = intOf(e)
    if (n !== null) {
      if (Math.abs(n) * Math.max(bitLen(b.v.n), bitLen(b.v.d)) > MAX_BITS && !b.v.abs().isOne()) return raw(b, e)
      return b.v.abs().isOne() ? (n % 2 ? b : ONE) : num(b.v.pow(n))
    }
    if (e.v.isInt()) return raw(b, e)
    if (b.v.sign() < 0) {
      const m = sPow(num(b.v.neg()), e)
      return isOne(m) ? expRule(sMul([e, PI, I])) ?? raw(b, e) : sMul([m, sPow(MINUS1, e)])
    }
    if (b.v.d !== 1n) return sMul([sPow(num(b.v.n), e), sPow(num(b.v.d), num(e.v.neg()))])
    if (Math.abs(e.v.toNumber()) * bitLen(b.v.n) > MAX_BITS || e.v.d > 1000n) return raw(b, e)
    return sMul([mark({ k: 'pow', b, e } as Expr)])
  }
  if (b.k === 'mul') {
    if (isInt(e)) return sMul(b.a.map(x => sPow(x, e)))
    const pos = b.a.filter(isPositiveConst)
    if (pos.length) {
      const rest = b.a.filter(x => !isPositiveConst(x))
      const parts = pos.map(x => sPow(x, e))
      return rest.length ? sMul([...parts, sPow(sMul(rest), e)]) : sMul(parts)
    }
  }
  if (b.k === 'pow') {
    if (isInt(e) || isPositiveConst(b.b)) return sPow(b.b, sMul([b.e, e]))
    // sqrt(x^2) = |x|, because symbols are real
    if (isInt(b.e) && b.e.v.n % 2n === 0n && isNum(e) && !contains(b.b, x => isSym(x, 'i'))) {
      const m = b.e.v.mul(e.v)
      return sPow(m.isInt() && m.n % 2n === 0n ? b.b : sFn('abs', [b.b]), num(m))
    }
  }
  if (isFn(b, 'abs') && isInt(e) && e.v.n % 2n === 0n && !contains(b, x => isSym(x, 'i'))) return sPow(b.a[0], e)
  if (b.k === 'add' && isConst(b)) {
    const n = intOf(e)
    if (n !== null && n > 0 && n <= 64 && b.a.length <= 6) {
      let r: Expr = ONE, x: Expr = b, k = n
      while (k) { if (k & 1) r = mulSums(r, x); k >>= 1; if (k) x = mulSums(x, x) }
      return r
    }
    if (n !== null && n < 0) {
      const inv = invertSum(b)
      if (inv) return n === -1 ? inv : sPow(inv, num(-n))
    }
    if (isNum(e) && e.v.eq(HALF.v)) { const r = denest(b); if (r) return r }
  }
  return raw(b, e)
}
const mulSums = (a: Expr, b: Expr): Expr => sAdd((a.k === 'add' ? a.a : [a]).flatMap(x => (b.k === 'add' ? b.a : [b]).map(y => sMul([x, y]))))
/** e^(rational multiple of i*pi) and e^(ln x). */
function expRule(e: Expr): Expr | undefined {
  if (isFn(e, 'ln')) return e.a[0]
  if (e.k === 'mul') {
    const lnAt = e.a.findIndex(x => isFn(x, 'ln'))
    if (lnAt >= 0) return sPow((e.a[lnAt] as Of<'fn'>).a[0], sMul(e.a.filter((_, i) => i !== lnAt)))
    if (e.a.some(x => isSym(x, 'i')) && isConst(e)) {
      const t = sMul([e, sMul([MINUS1, I])])
      const c = sFn('cos', [t]), s = sFn('sin', [t])
      if (!isFn(c) && !isFn(s) && !contains(c, x => isFn(x)) && !contains(s, x => isFn(x))) return sAdd([c, sMul([I, s])])
    }
  }
  if (e.k === 'add' && isConst(e)) {
    const im = e.a.filter(x => contains(x, y => isSym(y, 'i')))
    if (im.length && im.length < e.a.length) {
      const z = expRule(sAdd(im))
      if (z) return sMul([z, sPow(E, sAdd(e.a.filter(x => !im.includes(x))))])
    }
  }
  return undefined
}
/** 1/(a + b sqrt(n) + ...) by multiplying with conjugates. Also handles complex numbers. */
function invertSum(b: Of<'add'>): Expr | undefined {
  const usesI = contains(b, x => isSym(x, 'i'))
  const simpleRoots = b.a.every(t => (t.k === 'mul' ? t.a : [t]).every(f => isNum(f) || isSym(f, 'i') || (f.k === 'pow' && isInt(f.b) && isNum(f.e) && f.e.v.eq(HALF.v))))
  let involves: (t: Expr) => boolean
  if (usesI) {
    if (b.a.some(t => contains(t, x => isSym(x, 'i')) && !(isSym(t, 'i') || (t.k === 'mul' && t.a.some(f => isSym(f, 'i')))))) return undefined
    involves = t => contains(t, x => isSym(x, 'i'))
  } else if (simpleRoots) {
    const radicand = b.a.flatMap(t => (t.k === 'mul' ? t.a : [t])).find(f => f.k === 'pow') as Of<'pow'> | undefined
    if (!radicand) return undefined
    const p = [...factorInt((radicand.b as Of<'num'>).v.n).factors.keys()][0]
    involves = t => contains(t, x => x.k === 'pow' && isNum(x.b) && x.b.v.n % p === 0n)
  } else return undefined
  const conj = sAdd(b.a.map(t => (involves(t) ? sMul([MINUS1, t]) : t)))
  const n = sMul([b, conj])
  if (isZero(n)) {
    if (isZero(conj)) throw new MathError('Division by zero')
    return undefined
  }
  return sMul([conj, sPow(n, MINUS1)])
}
/** sqrt(a + b sqrt(c)) = sqrt(x) ± sqrt(y) when that is possible over the rationals. */
function denest(b: Of<'add'>): Expr | undefined {
  if (b.a.length !== 2 || !isNum(b.a[0])) return undefined
  const [q, r] = splitCoef(b.a[1])
  if (q.k !== 'num' || r.k !== 'pow' || !isInt(r.b) || !isNum(r.e) || !r.e.v.eq(HALF.v)) return undefined
  const a = b.a[0].v, disc = a.mul(a).sub(q.v.mul(q.v).mul(r.b.v))
  if (disc.sign() < 0 || a.sign() <= 0) return undefined
  const s = new Q(isqrt(disc.n), isqrt(disc.d))
  if (!s.mul(s).eq(disc)) return undefined
  const x = sPow(num(a.add(s).div(Q.of(2))), HALF), y = sPow(num(a.sub(s).div(Q.of(2))), HALF)
  return sAdd([x, q.v.sign() < 0 ? sMul([MINUS1, y]) : y])
}
function matPow(m: Of<'mat'>, e: Expr): Expr {
  if (m.rows.length !== m.rows[0].length) throw new MathError(`Only a square matrix can be raised to a power. This one is ${dims(m)}.`, 'dimension')
  const n = intOf(e)
  if (n === null) {
    if (isNum(e) && e.v.eq(HALF.v)) return sFn('sqrtm', [m])
    throw new MathError('A matrix power needs a whole-number exponent', 'type')
  }
  if (Math.abs(n) > 10000) throw new MathError('This matrix power is too large', 'limit')
  let b = n < 0 ? (sFn('inv', [m]) as Of<'mat'>) : m, k = Math.abs(n)
  let r = identity(m.rows.length)
  while (k) { if (k & 1) r = matMul(r, b); k >>= 1; if (k) b = matMul(b, b) }
  return r
}
export const identity = (n: number): Of<'mat'> => mark(mat(Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? ONE : ZERO)))))

// ---------------------------------------------------------------- functions

export function fromC(z: C): Expr {
  const re = mark(dec(z.re))
  if (z.im.isZero()) return re
  const im = sMul([dec(z.im), I])
  return z.re.isZero() ? im : sAdd([re, im])
}
/** Functions that work on every item of a list in their first place, as in sin({0, 1}) or mod({7, 8}, 3). */
const EACH = new Set(['factorial', 'dfactorial', 'isprime', 'percent', 'mod', 'rem', 'nCr', 'nPr', 'approx', 'tofraction', 'simplify', 'expand', 'factor'])
const ONE_BY_ONE = new Set(['Trigonometry', 'Hyperbolic', 'Powers and logs', 'Rounding', 'Complex', 'Special', 'Signals'])
const elementwise = (name: string) => { const f = FUNCTIONS[name]; return EACH.has(name) || name in WHOLE || !!f && ONE_BY_ONE.has(f.cat) && f.n[1] < 9 }

export function sFn(name: string, a: Expr[]): Expr {
  if (a[0]?.k === 'list' && !a.slice(1).some(x => x.k === 'list') && elementwise(name)) return mark(list(a[0].a.map(x => sFn(name, [x, ...a.slice(1)]))))
  const matrixOk = ['Matrix', 'Vector', 'Statistics', 'Logic', 'Algebra', 'Calculus', 'Lists', 'Transforms', 'Geometry', 'Units'].includes(FUNCTIONS[name]?.cat) || ['conj', 're', 'im', 'round'].includes(name)
  if (!matrixOk && a.some(x => x.k === 'mat')) {
    const hint: Record<string, string> = { exp: 'expm', sqrt: 'sqrtm', ln: 'logm', abs: 'det or norm' }
    throw new MathError(`${name} works on numbers, not on a matrix${hint[name] ? `. Did you mean ${hint[name]}?` : ''}`, 'type')
  }
  if (['conj', 're', 'im', 'round'].includes(name) && a[0].k === 'mat') return mark(mat(a[0].rows.map(r => r.map(x => sFn(name, [x, ...a.slice(1)])))))
  const r = rules[name]?.(...a)
  if (r) return r
  if (a.length && a.every(isCoef) && a.some(x => x.k === 'dec') && FUNCTIONS[name]?.num) return fromC(evalC(fn(name, ...a)))
  return mark(fn(name, ...a))
}
export const isReal = (e: Expr) => !contains(e, x => isSym(x, 'i'))
/** Real value of a constant expression, for sign decisions. */
const rv = (e: Expr) => (isConst(e) ? realValue(e) : null)
/** Moves a minus sign out of an argument. */
function negated(e: Expr): Expr | null {
  const lead = e.k === 'add' ? e.a[0] : e
  const [c] = splitCoef(lead)
  return asDec(c).lt(0) ? sMul([MINUS1, e]) : null
}

// exact trigonometry ------------------------------------------------------
const surd = (n: number, q: Q = Q1) => sMul([num(q), sPow(num(n), HALF)])
let table: Map<string, Expr> | null = null
/** sin(r*pi) for r in [0, 1/2]. */
function sinTable(r: Q): Expr | undefined {
  if (!table) {
    const q = (n: number, d: number) => Q.of(n, d), nest = (a: Expr, d: number) => sMul([num(1, d), sPow(a, HALF)])
    table = new Map<string, Expr>([
      ['0', ZERO], ['1/12', sAdd([surd(6, q(1, 4)), surd(2, q(-1, 4))])], ['1/10', sAdd([num(-1, 4), surd(5, q(1, 4))])],
      ['1/8', nest(sAdd([TWO, surd(2, q(-1, 1))]), 2)], ['1/6', HALF], ['1/5', nest(sAdd([num(10), surd(5, q(-2, 1))]), 4)],
      ['1/4', surd(2, q(1, 2))], ['3/10', sAdd([num(1, 4), surd(5, q(1, 4))])], ['1/3', surd(3, q(1, 2))],
      ['3/8', nest(sAdd([TWO, surd(2)]), 2)], ['2/5', nest(sAdd([num(10), surd(5, q(2, 1))]), 4)],
      ['5/12', sAdd([surd(6, q(1, 4)), surd(2, q(1, 4))])], ['1/2', ONE],
    ])
  }
  return table.get(r.toString())
}
const TAN: Record<string, () => Expr> = {
  '0': () => ZERO, '1/12': () => sAdd([TWO, surd(3, Q.of(-1))]), '1/8': () => sAdd([MINUS1, surd(2)]), '1/6': () => surd(3, Q.of(1, 3)),
  '1/4': () => ONE, '1/3': () => surd(3), '3/8': () => sAdd([ONE, surd(2)]), '5/12': () => sAdd([TWO, surd(3)]),
}
/** r when e = r*pi. */
export function piMultiple(e: Expr): Q | null {
  if (isZero(e)) return Q0
  if (isSym(e, 'pi')) return Q1
  if (e.k === 'mul' && e.a.length === 2 && isNum(e.a[0]) && isSym(e.a[1], 'pi')) return e.a[0].v
  return null
}
const HALFQ = Q.of(1, 2), piTimes = (r: Q) => sMul([num(r), PI])
function sinPi(r: Q): Expr {
  let s = 1
  r = r.sub(new Q(r.div(Q.of(2)).floor()).mul(Q.of(2)))
  if (r.cmp(Q1) >= 0) { r = r.sub(Q1); s = -s }
  if (r.cmp(HALFQ) > 0) r = Q1.sub(r)
  const v = sinTable(r) ?? mark(fn('sin', piTimes(r)))
  return s < 0 ? sMul([MINUS1, v]) : v
}
function tanPi(r: Q): Expr {
  let s = 1
  r = r.sub(new Q(r.floor()))
  if (r.eq(HALFQ)) throw new MathError('The tangent is undefined at 90° (π/2) plus any multiple of 180°')
  if (r.cmp(HALFQ) > 0) { r = Q1.sub(r); s = -1 }
  const v = TAN[r.toString()]?.() ?? mark(fn('tan', piTimes(r)))
  return s < 0 ? sMul([MINUS1, v]) : v
}
const INVERSE: Record<string, string> = { sin: 'asin', cos: 'acos', tan: 'atan', sinh: 'asinh', cosh: 'acosh', tanh: 'atanh' }
const isInverseOf = (name: string, x: Expr) => (INVERSE[name] && isFn(x, INVERSE[name]) ? x.a[0] : null)
/** cosh of sech⁻¹ u is 1/u, and the same for the other two. */
const recipOf = (name: string, x: Expr) => (isFn(x, name) ? sPow(x.a[0], MINUS1) : undefined)
/** sinh⁻¹(sinh x) is x for real x. For cosh and sech, which are even, it is |x|. */
const undo = (name: string, x: Expr) => (isFn(x, name) && !contains(x, y => isSym(y, 'i')) ? x.a[0] : null)

rules.sin = x => { const r = piMultiple(x); if (r) return sinPi(r); const u = isInverseOf('sin', x); if (u) return u; const n = negated(x); return n ? sMul([MINUS1, sFn('sin', [n])]) : imagArg(x, 'sin') }
rules.cos = x => { const r = piMultiple(x); if (r) return sinPi(HALFQ.sub(r)); const u = isInverseOf('cos', x); if (u) return u; const n = negated(x); return n ? sFn('cos', [n]) : imagArg(x, 'cos') }
rules.tan = x => { const r = piMultiple(x); if (r) return tanPi(r); const u = isInverseOf('tan', x); if (u) return u; const n = negated(x); return n ? sMul([MINUS1, sFn('tan', [n])]) : undefined }
function imagArg(x: Expr, f: 'sin' | 'cos'): Expr | undefined {
  if (x.k === 'sym' ? x.name !== 'i' : !(x.k === 'mul' && x.a.some(y => isSym(y, 'i')))) return undefined
  const t = sMul([x, sMul([MINUS1, I])])
  return f === 'cos' ? sFn('cosh', [t]) : sMul([I, sFn('sinh', [t])])
}
const recip = (f: string) => (x: Expr): Expr | undefined => {
  const v = sFn(f, [x])
  if (isZero(v)) throw new MathError(`This function is undefined here, because ${f} is 0`)
  return contains(v, y => isFn(y, f)) ? undefined : sPow(v, MINUS1)
}
rules.sec = recip('cos'); rules.csc = recip('sin'); rules.sech = recip('cosh'); rules.csch = recip('sinh')
rules.cot = x => { const r = piMultiple(x); if (r && r.sub(new Q(r.floor())).eq(HALFQ)) return ZERO; return recip('tan')(x) }
rules.coth = recip('tanh')
/** Finds an exact inverse value by guessing r*pi numerically, then proving it with the forward table. */
function inverseTrig(name: 'sin' | 'cos' | 'tan') {
  return (v: Expr): Expr | undefined => {
    if (!isConst(v) || !isReal(v)) return undefined
    const x = realValue(v, 20)
    if (!x) return undefined
    if (name !== 'tan' && x.abs().gt(1)) return undefined
    const t = name === 'sin' ? Math.asin(+x) : name === 'cos' ? Math.acos(+x) : Math.atan(+x)
    for (const d of [120]) {
      const r = Q.of(Math.round((t / Math.PI) * d), d)
      if (Math.abs(r.toNumber() * Math.PI - t) > 1e-9 || (name === 'tan' && r.abs().eq(HALFQ))) continue
      const back = name === 'sin' ? sinPi(r) : name === 'cos' ? sinPi(HALFQ.sub(r)) : tanPi(r)
      if (same(back, v)) return piTimes(r)
    }
    const n = negated(v)
    if (n && name !== 'cos') return sMul([MINUS1, sFn(`a${name}`, [n])])
    return undefined
  }
}
rules.asin = inverseTrig('sin'); rules.acos = inverseTrig('cos'); rules.atan = inverseTrig('tan')
rules.asec = x => { if (isZero(x)) throw new MathError('sec⁻¹(0) is undefined'); return sFn('acos', [sPow(x, MINUS1)]) }
rules.acsc = x => { if (isZero(x)) throw new MathError('csc⁻¹(0) is undefined'); return sFn('asin', [sPow(x, MINUS1)]) }
rules.acot = x => sAdd([sMul([HALF, PI]), sMul([MINUS1, sFn('atan', [x])])])
rules.atan2 = (y, x) => {
  const a = rv(y), b = rv(x)
  if (!a || !b) return undefined
  if (a.isZero() && b.isZero()) throw new MathError('The angle of the point (0, 0) is undefined')
  if (b.isZero()) return sMul([num(a.s, 2), PI])
  const t = sFn('atan', [sMul([y, sPow(x, MINUS1)])])
  return b.gt(0) ? t : sAdd([t, sMul([num(a.lt(0) ? -1 : 1), PI])])
}
const odd = (name: string, at0: Expr) => (x: Expr): Expr | undefined => {
  if (isZero(x)) return at0
  const u = isInverseOf(name, x)
  if (u) return u
  const n = negated(x)
  return n ? sMul([MINUS1, sFn(name, [n])]) : undefined
}
rules.sinh = x => recipOf('acsch', x) ?? odd('sinh', ZERO)(x); rules.tanh = x => recipOf('acoth', x) ?? odd('tanh', ZERO)(x); rules.asinh = x => undo('sinh', x) ?? odd('asinh', ZERO)(x)
rules.cosh = x => { if (isZero(x)) return ONE; const u = isInverseOf('cosh', x) ?? recipOf('asech', x); if (u) return u; const n = negated(x); return n ? sFn('cosh', [n]) : undefined }
const evenBack = (name: string, x: Expr) => { const u = undo(name, x); return u ? sFn('abs', [u]) : undefined }
rules.acosh = x => (isOne(x) ? ZERO : evenBack('cosh', x))
rules.atanh = x => { if (isNum(x) && x.v.abs().isOne()) throw new MathError('tanh⁻¹ is undefined at 1 and -1'); return undo('tanh', x) ?? odd('atanh', ZERO)(x) }
rules.acoth = x => { if (isNum(x) && x.v.abs().isOne()) throw new MathError('coth⁻¹ is undefined at 1 and -1'); return undo('coth', x) ?? odd('acoth', sMul([HALF, PI, I]))(x) }
rules.asech = x => { if (isZero(x)) throw new MathError('sech⁻¹(0) is undefined'); return isOne(x) ? ZERO : evenBack('sech', x) }
rules.acsch = x => { if (isZero(x)) throw new MathError('csch⁻¹(0) is undefined'); return undo('csch', x) ?? odd('acsch', ZERO)(x) }

// powers and logs ---------------------------------------------------------
rules.exp = x => sPow(E, x)
rules.sqrt = x => sPow(x, HALF)
rules.cbrt = x => sFn('root', [x, num(3)])
rules.root = (x, n) => {
  if (isZero(n)) throw new MathError('The 0th root is undefined')
  const k = intOf(n)
  if (k === null || k % 2 === 0) return sPow(x, sPow(n, MINUS1))
  const v = rv(x)
  if (v) return v.lt(0) ? sMul([MINUS1, sPow(sMul([MINUS1, x]), num(1, k))]) : sPow(x, num(1, k))
  return undefined
}
rules.ln = x => {
  if (isZero(x)) throw new MathError('The logarithm of 0 is undefined')
  if (isOne(x)) return ZERO
  if (isSym(x, 'e')) return ONE
  if (isSym(x, 'i')) return sMul([HALF, PI, I])
  if (x.k === 'pow' && isPositiveConst(x.b) && isConst(x.e) && isReal(x.e)) return sMul([x.e, sFn('ln', [x.b])])
  if (x.k === 'pow' && isSym(x.b, 'e') && isReal(x.e)) return x.e
  if (isNum(x)) {
    if (x.v.sign() < 0) return sAdd([sFn('ln', [num(x.v.neg())]), sMul([PI, I])])
    if (x.v.n === 1n) return sMul([MINUS1, sFn('ln', [num(x.v.d)])])
    if (x.v.isInt()) {
      const f = [...factorInt(x.v.n).factors], g = f.reduce((s, [, k]) => gcdN(s, k), 0)
      if (g > 1) return sMul([num(g), sFn('ln', [num(f.reduce((s, [p, k]) => s * p ** BigInt(k / g), 1n))])])
    }
  }
  if (x.k === 'mul' && isConst(x) && isReal(x) && rv(x)?.lt(0)) return sAdd([sFn('ln', [sMul([MINUS1, x])]), sMul([PI, I])])
  return undefined
}
const gcdN = (a: number, b: number): number => (b ? gcdN(b, a % b) : a)
rules.log = (x, b = num(10)) => {
  if (isZero(x)) throw new MathError('The logarithm of 0 is undefined')
  if (isOne(b) || isZero(b)) throw new MathError('The base of a logarithm must be positive and not 1')
  if (same(x, b)) return ONE
  if (isOne(x)) return ZERO
  if (isSym(b, 'e')) return sFn('ln', [x])
  if (x.k === 'pow' && same(x.b, b) && isReal(x.e)) return x.e
  // log_b(x) is rational when x and b are powers of the same number
  const px = powerMap(x), pb = powerMap(b)
  if (px && pb && px.size === pb.size) {
    let r: Q | null = null
    for (const [p, k] of px) { const d = pb.get(p); if (!d) { r = null; break } const q = k.div(d); if (r && !r.eq(q)) { r = null; break } r = q }
    if (r && [...px].every(([p, k]) => pb.get(p) && k.div(pb.get(p)!).eq(r!))) return num(r)
  }
  if (isNum(x) && x.v.sign() < 0) return sAdd([sFn('log', [num(x.v.neg()), b]), sMul([PI, I, sPow(sFn('ln', [b]), MINUS1)])])
  return undefined
}
function powerMap(e: Expr): Map<bigint, Q> | null {
  const m = new Map<bigint, Q>()
  for (const f of e.k === 'mul' ? e.a : [e]) {
    const [b, k] = f.k === 'pow' ? [f.b, f.e] : [f, ONE]
    if (!isNum(b) || !isNum(k) || b.v.sign() <= 0) return null
    for (const [n, s] of [[b.v.n, 1], [b.v.d, -1]] as const) {
      const f = factorInt(n)
      if (!f.complete) return null
      for (const [p, c] of f.factors) m.set(p, (m.get(p) ?? Q0).add(k.v.mul(Q.of(c * s))))
    }
  }
  return m
}

// rounding ----------------------------------------------------------------
/** Real and imaginary part of a constant built from i, when they separate cleanly. */
export function parts(z: Expr): [Expr, Expr] | null {
  if (isReal(z)) return [z, ZERO]
  const re: Expr[] = [], im: Expr[] = []
  for (const t of z.k === 'add' ? z.a : [z]) {
    if (isReal(t)) { re.push(t); continue }
    const f = t.k === 'mul' ? t.a : [t]
    const rest = f.filter(x => !isSym(x, 'i'))
    if (rest.length !== f.length - 1 || !rest.every(isReal)) return null
    im.push(sMul(rest.length ? [...rest] : [ONE]))
  }
  return [sAdd(re.length ? re : [ZERO]), sAdd(im)]
}
rules.abs = x => {
  const p = parts(x)
  if (p && !isZero(p[1])) return sPow(sAdd([sPow(p[0], TWO), sPow(p[1], TWO)]), HALF)
  if (isFn(x, 'abs')) return x
  const v = rv(x)
  if (v) return v.lt(0) ? sMul([MINUS1, x]) : x
  if (x.k === 'mul') { const c = x.a.filter(isConst); if (c.length) return sMul([sFn('abs', [sMul(c)]), sFn('abs', [sMul(x.a.filter(y => !isConst(y)))])]) }
  if (x.k === 'pow' && isInt(x.e) && isReal(x)) return x.e.v.n % 2n === 0n ? x : undefined
  const n = negated(x)
  return n ? sFn('abs', [n]) : undefined
}
rules.sign = x => { const v = rv(x); if (v) return num(v.isZero() ? 0 : v.s); const n = negated(x); return n ? sMul([MINUS1, sFn('sign', [n])]) : undefined }
// A shape that is the same on both sides, or that changes only its sign
for (const [name, odd] of [['rect', false], ['tri', false], ['sinc', false], ['square', true]] as const) rules[name] = x => { const n = negated(x); return n ? (odd ? sMul([MINUS1, sFn(name, [n])]) : sFn(name, [n])) : undefined }
rules.tri = (old => (x: Expr) => (isZero(x) ? ONE : old(x)))(rules.tri); rules.sinc = (old => (x: Expr) => (isZero(x) ? ONE : isInt(x) ? ZERO : old(x)))(rules.sinc)
rules.heaviside = x => { const v = rv(x); return v ? (v.isZero() ? HALF : v.gt(0) ? ONE : ZERO) : undefined }
rules.rect = (old => (x: Expr) => { const v = rv(x); if (v) { const a = v.abs(); return a.eq(0.5) ? HALF : a.lt(0.5) ? ONE : ZERO } return old(x) })(rules.rect)
rules.dirac = (x, k) => (k && isZero(k) ? sFn('dirac', [x]) : undefined)
/** Applies a rational function to a constant, using enough digits to decide the integer part. */
const viaRational = (x: Expr, f: (q: Q) => Q): Expr | undefined => {
  if (isNum(x)) return num(f(x.v))
  if (x.k === 'dec' || !isConst(x)) return undefined
  const v = realValue(x, 40)
  if (!v) return undefined
  const digits = Math.max(40, v.e + 20)
  return num(f(decToQ(realValue(x, digits)!)))
}
const roundHalfAway = (q: Q) => new Q(q.sign() < 0 ? -q.neg().add(HALFQ).floor() : q.add(HALFQ).floor())
const truncQ = (q: Q) => new Q(q.n / q.d)
rules.floor = x => viaRational(x, q => new Q(q.floor()))
rules.ceil = x => viaRational(x, q => new Q(-q.neg().floor()))
const places = (f: (q: Q) => Q) => (x: Expr, n: Expr = ZERO) => {
  const k = intOf(n)
  if (k === null || Math.abs(k) > 1000) throw new MathError('The number of decimal places must be a whole number')
  const s = Q.of(10).pow(k)
  return viaRational(x, q => f(q.mul(s)).div(s))
}
rules.trunc = places(truncQ); rules.round = places(roundHalfAway)
rules.roundsig = (x, n) => {
  const k = intOf(n)
  if (k === null || k < 1) throw new MathError('The number of significant figures must be 1 or more')
  if (isZero(x)) return ZERO
  const v = rv(x)
  return v ? sFn('round', [x, num(k - 1 - v.e)]) : undefined
}
rules.frac = x => { const t = rules.trunc(x); return t ? sAdd([x, sMul([MINUS1, t])]) : undefined }
const extreme = (dir: 1 | -1) => (...a: Expr[]) => {
  const xs = a.length === 1 && a[0].k === 'list' ? [...a[0].a] : a
  if (!xs.length) throw new MathError('The list is empty')
  const v = xs.map(rv)
  if (v.some(x => !x)) return undefined
  return xs[v.reduce((b, x, i) => (x!.cmp(v[b]!) * dir > 0 ? i : b), 0)]
}
rules.max = extreme(1); rules.min = extreme(-1)

// integers ----------------------------------------------------------------
const ints = (a: Expr[], what: string): bigint[] | null => {
  if (!a.every(isConst)) return null
  return a.map(x => { if (!isInt(x)) throw new MathError(`${what} needs whole numbers`); return x.v.n })
}
rules.mod = (a, b) => { if (isZero(b)) throw new MathError('Modulo by zero'); return isNum(a) && isNum(b) ? num(a.v.sub(b.v.mul(new Q(a.v.div(b.v).floor())))) : undefined }
rules.rem = (a, b) => { if (isZero(b)) throw new MathError('Remainder by zero'); return isNum(a) && isNum(b) ? num(a.v.sub(b.v.mul(truncQ(a.v.div(b.v))))) : undefined }
const flatArgs = (a: Expr[]) => (a.length === 1 && a[0].k === 'list' ? [...a[0].a] : a)
rules.gcd = (...a) => { const v = ints(flatArgs(a), 'gcd'); return v ? num(new Q(v.reduce((x, y) => gcdB(x, y), 0n))) : undefined }
rules.lcm = (...a) => { const v = ints(flatArgs(a), 'lcm'); return v ? num(new Q(v.reduce((x, y) => (x && y ? babs(x * y) / gcdB(x, y) : 0n), 1n))) : undefined }
function gcdB(a: bigint, b: bigint): bigint { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a }
const factCache: bigint[] = [1n]
function fact(n: number): bigint { for (let i = factCache.length; i <= n; i++) factCache[i] = factCache[i - 1] * BigInt(i); return factCache[n] }
rules.factorial = x => {
  if (!isInt(x)) return isNum(x) ? sFn('gamma', [sAdd([x, ONE])]) : undefined
  const n = intOf(x)
  if (x.v.sign() < 0) throw new MathError('The factorial of a negative integer is undefined')
  return n !== null && n <= 3000 ? num(fact(n)) : undefined
}
rules.dfactorial = x => {
  if (!isConst(x)) return undefined
  const n = intOf(x)
  if (n === null || n < -1) throw new MathError('The double factorial needs a whole number that is -1 or larger')
  if (n > 5000) return undefined
  let r = 1n
  for (let k = n; k > 1; k -= 2) r *= BigInt(k)
  return num(r)
}
rules.gamma = x => {
  if (!isNum(x)) return undefined
  if (x.v.isInt()) { if (x.v.sign() <= 0) throw new MathError('The gamma function has poles at 0, -1, -2, ...'); return sFn('factorial', [num(x.v.sub(Q1))]) }
  if (x.v.d === 2n && x.v.abs().toNumber() < 200) {
    let c = Q1, v = x.v
    while (v.cmp(HALFQ) > 0) { v = v.sub(Q1); c = c.mul(v) }
    while (v.cmp(HALFQ) < 0) { c = c.div(v); v = v.add(Q1) }
    return sMul([num(c), sPow(PI, HALF)])
  }
  return undefined
}
rules.beta = (a, b) => (isNum(a) && isNum(b) && (a.v.d === 1n || a.v.d === 2n) && (b.v.d === 1n || b.v.d === 2n)
  ? sMul([sFn('gamma', [a]), sFn('gamma', [b]), sPow(sFn('gamma', [sAdd([a, b])]), MINUS1)]) : undefined)
rules.nCr = (n, r) => {
  const k = intOf(r)
  if (isConst(r) && k === null) throw new MathError('nCr needs whole numbers')
  if (k === null) return undefined
  if (k < 0) return ZERO
  const N = intOf(n)
  if (N !== null && N >= 0 && k > N) return ZERO
  const m = N !== null && N >= 0 ? Math.min(k, N - k) : k
  if (m > 20000 || (!isNum(n) && m > 20)) return undefined
  if (isNum(n)) { let t = Q1; for (let i = 0; i < m; i++) t = t.mul(n.v.sub(Q.of(i))).div(Q.of(i + 1)); return num(t) }
  return sMul([...Array.from({ length: m }, (_, i) => sAdd([n, num(-i)])), num(new Q(1n, fact(m)))])
}
rules.nPr = (n, r) => {
  const N = intOf(n), k = intOf(r)
  if ((isConst(n) && N === null) || (isConst(r) && k === null)) throw new MathError('nPr needs whole numbers')
  if (N === null || k === null) return undefined
  if (N < 0 || k < 0) throw new MathError('nPr needs non-negative whole numbers')
  if (k > N) return ZERO
  if (k > 20000) return undefined
  let t = 1n
  for (let i = 0; i < k; i++) t *= BigInt(N - i)
  return num(t)
}
for (const [name, w] of Object.entries(WHOLE)) rules[name] = (...a) => { const v = ints(a, name); return v ? num(new Q(w.f(...v))) : undefined }
rules.isprime = x => { const v = ints([x], 'isprime'); return v ? num(factorInt(v[0]).factors.size === 1 && [...factorInt(v[0]).factors.values()][0] === 1 && v[0] > 1n ? 1 : 0) : undefined }
rules.factorint = x => {
  const v = ints([x], 'factorint')
  if (!v) return undefined
  if (v[0] === 0n) return ZERO
  const { factors } = factorInt(v[0])
  const f = [...factors].map(([p, k]) => (k === 1 ? num(new Q(p)) : ({ k: 'pow', b: num(new Q(p)), e: num(k) } as Expr)))
  if (v[0] < 0n) f.unshift(MINUS1)
  // Marked as canonical so that it is not multiplied back together.
  return f.length === 0 ? ONE : f.length === 1 ? mark(f[0]) : mark({ k: 'mul', a: f } as Expr)
}

// complex -----------------------------------------------------------------
rules.re = z => parts(z)?.[0]
rules.im = z => parts(z)?.[1]
rules.conj = z => { const p = parts(z); return p ? sAdd([p[0], sMul([MINUS1, I, p[1]])]) : undefined }
rules.arg = z => {
  if (isZero(z)) throw new MathError('The argument of 0 is undefined')
  const p = parts(z)
  return p && isConst(z) ? sFn('atan2', [p[1], p[0]]) : undefined
}
rules.cis = t => sAdd([sFn('cos', [t]), sMul([I, sFn('sin', [t])])])
rules.polar = (r, t) => sMul([r, sFn('cis', [t])])

// logic -------------------------------------------------------------------
const isCond = (e: Expr) => e.k === 'rel' || isFn(e, 'and') || isFn(e, 'or')
const bitwise = (f: (a: bigint, b: bigint) => bigint, what: string) => (...a: Expr[]) => {
  if (a.some(isCond)) return undefined
  const v = ints(a, what)
  return v ? num(new Q(v.reduce(f))) : undefined
}
rules.and = bitwise((a, b) => a & b, 'and'); rules.or = bitwise((a, b) => a | b, 'or'); rules.xor = bitwise((a, b) => a ^ b, 'xor')
rules.xnor = bitwise((a, b) => BigInt.asIntN(32, ~(a ^ b)), 'xnor')
rules.not = x => { const v = ints([x], 'not'); return v ? num(new Q(BigInt.asIntN(32, ~v[0]))) : undefined }
export function decide(c: Expr): boolean | null {
  if (!isConst(c)) return null
  try { return withPrec(40, () => truth(c)) } catch { return null }
}
rules.piecewise = (...a) => {
  const out: Expr[] = []
  for (let i = 0; i + 1 < a.length; i += 2) {
    const t = decide(a[i])
    if (t === true) { if (!out.length) return a[i + 1]; out.push(a[i + 1]); return mark(fn('piecewise', ...out)) }
    if (t === null) out.push(a[i], a[i + 1])
  }
  if (a.length % 2) { if (!out.length) return a[a.length - 1]; out.push(a[a.length - 1]) }
  if (!out.length) throw new MathError('No condition of the piecewise function holds here')
  return mark(fn('piecewise', ...out))
}
rules.restrict = (x, c) => { const t = decide(c); if (t === false) throw new MathError('This value is outside the given condition'); return t ? x : undefined }

// conversions -------------------------------------------------------------
rules.percent = x => sMul([x, num(1, 100)])
rules.mixed = (w, a, b) => {
  if (isZero(b)) throw new MathError('Division by zero')
  const f = sMul([a, sPow(b, MINUS1)])
  return sAdd([w, rv(w)?.lt(0) ? sMul([MINUS1, f]) : f])
}
rules.dms = (d, m = ZERO, s = ZERO) => { const f = sAdd([sMul([m, num(1, 60)]), sMul([s, num(1, 3600)])]); return sAdd([d, rv(d)?.lt(0) ? sMul([MINUS1, f]) : f]) }

export { list, freeSyms, sym }
export type { Coef }
