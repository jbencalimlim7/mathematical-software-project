import { MathError } from './errors'
import { reduceFraction } from './multipoly'
import { D, withPrec } from './numeric'
import { evalC } from './evalnum'
import { Q, Q0, Q1, babs, bgcd, factorInt, isqrt } from './rational'
import { add_, div_, mul_, pow_, rules, sAdd, sFn, sMul, sPow, simplify, sub_ } from './simplify'
import {
  type Expr, HALF, I, MINUS1, type Of, ONE, ZERO, contains, freeSyms, has, intOf, isConst, isFn, isNum, isOne, isZero, key, mapChildren, nodeCount, num, pow,
} from './ast'

/** Multiplies out products and whole-number powers of sums. */
export function expand(e: Expr): Expr {
  e = simplify(e)
  const go = (x: Expr): Expr => {
    if (x.k === 'add') return sAdd(x.a.map(go))
    if (x.k === 'mul') {
      let terms: Expr[] = [ONE]
      for (const f of x.a.map(go)) {
        const fs = f.k === 'add' ? f.a : [f]
        if (terms.length * fs.length > 20000) throw new MathError('This expansion has too many terms', 'limit')
        const s = sAdd(terms.flatMap(t => fs.map(y => sMul([t, y]))))
        terms = s.k === 'add' ? [...s.a] : [s]
      }
      return sAdd(terms)
    }
    if (x.k === 'pow') {
      const b = go(x.b), n = intOf(x.e)
      if (b.k === 'add' && n !== null && n > 1 && n <= 200) {
        let r: Expr = ONE, y: Expr = b, k = n
        const times = (p: Expr, q: Expr) => go2(p, q)
        while (k) { if (k & 1) r = times(r, y); k >>= 1; if (k) y = times(y, y) }
        return r
      }
      return sPow(b, x.e)
    }
    return simplify(mapChildren(x, go))
  }
  const go2 = (p: Expr, q: Expr): Expr => {
    const a = p.k === 'add' ? p.a : [p], b = q.k === 'add' ? q.a : [q]
    if (a.length * b.length > 40000) throw new MathError('This expansion has too many terms', 'limit')
    return sAdd(a.flatMap(x => b.map(y => sMul([x, y]))))
  }
  return go(e)
}

/** Coefficients [c0, c1, ...] of a polynomial in x, or null. Coefficients may hold other symbols. */
export function toPoly(e: Expr, x: string, maxDeg = 400): Expr[] | null {
  e = expand(e)
  const out: Expr[] = []
  for (const t of e.k === 'add' ? e.a : [e]) {
    let deg = 0
    const rest: Expr[] = []
    for (const f of t.k === 'mul' ? t.a : [t]) {
      if (f.k === 'sym' && f.name === x) deg++
      else if (f.k === 'pow' && f.b.k === 'sym' && f.b.name === x) { const n = intOf(f.e); if (n === null || n < 0) return null; deg += n }
      else if (has(f, x)) return null
      else rest.push(f)
    }
    if (deg > maxDeg) return null
    const c = sMul(rest.length ? rest : [ONE])
    out[deg] = out[deg] ? sAdd([out[deg], c]) : c
  }
  for (let i = 0; i < out.length; i++) out[i] ??= ZERO
  while (out.length > 1 && isZero(out[out.length - 1])) out.pop()
  return out
}
export const fromPoly = (c: readonly Expr[], x: Expr): Expr => add_(...c.map((a, i) => mul_(a, pow_(x, i))), ZERO)

// ------------------------------------------------------- rational polynomials
export type P = Q[]
export const qPoly = (c: Expr[] | null): P | null => (c && c.every(isNum) ? trim(c.map(a => (a as Of<'num'>).v)) : null)
const trim = (p: P): P => { while (p.length > 1 && p[p.length - 1].isZero()) p.pop(); return p }
export const pMul = (a: P, b: P): P => { const r = Array<Q>(a.length + b.length - 1).fill(Q0); a.forEach((x, i) => b.forEach((y, j) => { r[i + j] = r[i + j].add(x.mul(y)) })); return trim(r) }
export function pDivMod(a: P, b: P): [P, P] {
  if (b.length === 1 && b[0].isZero()) throw new MathError('Division by the zero polynomial')
  const r = [...a], q: P = Array<Q>(Math.max(1, a.length - b.length + 1)).fill(Q0)
  for (let i = a.length - b.length; i >= 0; i--) {
    const c = r[i + b.length - 1].div(b[b.length - 1])
    q[i] = c
    if (!c.isZero()) b.forEach((y, j) => { r[i + j] = r[i + j].sub(c.mul(y)) })
  }
  return [trim(q), trim(r.slice(0, Math.max(1, b.length - 1)))]
}
const pZero = (p: P) => p.length === 1 && p[0].isZero()
const monic = (p: P): P => p.map(c => c.div(p[p.length - 1]))
export function pGcd(a: P, b: P): P { while (!pZero(b)) [a, b] = [b, pDivMod(a, b)[1]]; return monic(a) }
export const pDiff = (p: P): P => (p.length === 1 ? [Q0] : p.slice(1).map((c, i) => c.mul(Q.of(i + 1))))
export const pEval = (p: P, x: Q): Q => p.reduceRight((s, c) => s.mul(x).add(c), Q0)
/** Integer coefficients without a common factor, and the factor taken out. */
export function primitive(p: P): [P, Q] {
  const l = p.reduce((s, c) => (s / bgcd(s, c.d)) * c.d, 1n)
  const g = p.reduce((s, c) => bgcd(s, c.n * (l / c.d)), 0n)
  let c = new Q(g, l)
  if (p[p.length - 1].sign() < 0) c = c.neg()
  return [p.map(x => x.div(c)), c]
}
/** Square-free decomposition: p = c * prod(f_i ^ i). */
export function squareFree(p: P): { f: P; k: number }[] {
  const out: { f: P; k: number }[] = []
  let c = pGcd(p, pDiff(p)), w = pDivMod(monic(p), c)[0], k = 1
  while (w.length > 1) {
    const y = pGcd(w, c), f = pDivMod(w, y)[0]
    if (f.length > 1) out.push({ f, k })
    w = y; c = pDivMod(c, y)[0]; k++
  }
  return out
}
/** All complex roots by Aberth's method at high precision. */
export function numericRoots(p: P | { re: InstanceType<typeof D>; im: InstanceType<typeof D> }[], digits = 30): { re: InstanceType<typeof D>; im: InstanceType<typeof D> }[] {
  type Z = { re: InstanceType<typeof D>; im: InstanceType<typeof D> }
  const n = p.length - 1
  if (n < 1) return []
  return withPrec(digits * 2 + 20 + n, () => {
    const c: Z[] = p.map(x => (x instanceof Q ? { re: new D(x.n.toString()).div(x.d.toString()), im: new D(0) } : { re: new D(x.re), im: new D(x.im) }))
    const mul = (a: Z, b: Z): Z => ({ re: a.re.times(b.re).minus(a.im.times(b.im)), im: a.re.times(b.im).plus(a.im.times(b.re)) })
    const add = (a: Z, b: Z): Z => ({ re: a.re.plus(b.re), im: a.im.plus(b.im) })
    const sub = (a: Z, b: Z): Z => ({ re: a.re.minus(b.re), im: a.im.minus(b.im) })
    const n2 = (a: Z) => a.re.times(a.re).plus(a.im.times(a.im))
    const div = (a: Z, b: Z): Z => { const m = n2(b); return { re: a.re.times(b.re).plus(a.im.times(b.im)).div(m), im: a.im.times(b.re).minus(a.re.times(b.im)).div(m) } }
    const lead = n2(c[n]).sqrt()
    let radius = new D(0)
    for (let i = 0; i < n; i++) { const r = n2(c[i]).sqrt().div(lead); if (!r.isZero()) radius = D.max(radius, r.pow(new D(1).div(n - i))) }
    if (radius.isZero()) return c.slice(1).map(() => ({ re: new D(0), im: new D(0) }))
    let z: Z[] = Array.from({ length: n }, (_, k) => ({ re: radius.times(Math.cos((2 * Math.PI * k) / n + 0.4)), im: radius.times(Math.sin((2 * Math.PI * k) / n + 0.4)) }))
    const eps = new D(10).pow(-2 * digits - 10)
    for (let it = 0; it < 300; it++) {
      let worst = new D(0)
      for (let i = 0; i < n; i++) {
        let f = c[n], d: Z = { re: new D(0), im: new D(0) }
        for (let k = n - 1; k >= 0; k--) { d = add(mul(d, z[i]), f); f = add(mul(f, z[i]), c[k]) }
        if (n2(f).isZero()) continue
        if (n2(d).isZero()) { z[i] = add(z[i], { re: radius.times(1e-3), im: radius.times(1e-3) }); worst = new D(1); continue }
        const w = div(f, d)
        let s: Z = { re: new D(0), im: new D(0) }
        for (let j = 0; j < n; j++) if (j !== i) { const q = sub(z[i], z[j]); if (!n2(q).isZero()) s = add(s, div({ re: new D(1), im: new D(0) }, q)) }
        const step = div(w, sub({ re: new D(1), im: new D(0) }, mul(w, s)))
        z[i] = sub(z[i], step)
        worst = D.max(worst, n2(step).div(D.max(n2(z[i]), eps)))
      }
      if (worst.lt(eps)) break
    }
    const tiny = new D(10).pow(-digits)
    z = z.map(r => { const m = n2(r).sqrt(); return { re: r.re.abs().lt(tiny.times(D.max(m, tiny))) ? new D(0) : r.re, im: r.im.abs().lt(tiny.times(D.max(m, tiny))) ? new D(0) : r.im } })
    return z.sort((a, b) => a.re.minus(b.re).abs().lt(tiny) ? a.im.cmp(b.im) : a.re.cmp(b.re))
  })
}
/** Splits a square-free primitive polynomial into irreducible factors over Q. */
function splitSquareFree(p: P): P[] {
  const out: P[] = []
  p = primitive(p)[0]
  // Factors are found from numeric roots and accepted only after exact division.
  const bits = Math.max(...p.map(c => c.n.toString().length))
  let roots = p.length > 2 && p.length <= 21 ? numericRoots(p, 25 + bits * 2) : []
  if (!roots.length) return [p]
  for (let size = 1; size * 2 <= p.length - 1; size++) {
    let found = true
    while (found && size * 2 <= p.length - 1) {
      found = false
      const lead = p[p.length - 1]
      for (const pick of combos(roots.length, size, 4000)) {
        const im = pick.reduce((s, i) => s.plus(roots[i].im), new D(0))
        if (im.abs().gt(1e-9)) continue
        const f = withPrec(60 + bits * 2, () => {
          let c = [{ re: new D(lead.n.toString()), im: new D(0) }]
          for (const i of pick) {
            const r = roots[i], next = Array.from({ length: c.length + 1 }, () => ({ re: new D(0), im: new D(0) }))
            c.forEach((a, k) => {
              next[k + 1] = { re: next[k + 1].re.plus(a.re), im: next[k + 1].im.plus(a.im) }
              next[k] = { re: next[k].re.minus(a.re.times(r.re).minus(a.im.times(r.im))), im: next[k].im.minus(a.re.times(r.im).plus(a.im.times(r.re))) }
            })
            c = next
          }
          return c.every(a => a.im.abs().lt(1e-8) && a.re.minus(a.re.round()).abs().lt(1e-8)) ? c.map(a => new Q(BigInt(a.re.toFixed(0)))) : null
        })
        if (!f) continue
        const g = primitive(f)[0], [q, r] = pDivMod(p, g)
        if (!pZero(r)) continue
        out.push(g)
        p = primitive(q)[0]
        roots = roots.filter((_, i) => !pick.includes(i))
        found = true
        break
      }
    }
  }
  if (p.length > 1) out.push(p)
  return out
}
function* combos(n: number, k: number, limit: number): Generator<number[]> {
  const c = Array.from({ length: k }, (_, i) => i)
  while (limit-- > 0 && k <= n) {
    yield [...c]
    let i = k - 1
    while (i >= 0 && c[i] === n - k + i) i--
    if (i < 0) return
    c[i]++
    for (let j = i + 1; j < k; j++) c[j] = c[j - 1] + 1
  }
}
export function factorQ(p: P): { c: Q; factors: { f: P; k: number }[] } {
  if (p.length === 1) return { c: p[0], factors: [] }
  const factors = squareFree(p).flatMap(({ f, k }) => splitSquareFree(f).map(g => ({ f: g, k })))
  const lead = factors.reduce((s, { f, k }) => s.mul(f[f.length - 1].pow(k)), Q1)
  return { c: p[p.length - 1].div(lead), factors: factors.sort((a, b) => a.f.length - b.f.length || a.f.reduce((s, c, i) => s || c.cmp(b.f[i]), 0)) }
}

export function factorExpr(e: Expr): Expr {
  e = simplify(e)
  if (isNum(e)) return e.v.isInt() ? sFn('factorint', [e]) : e
  if (e.k === 'mul') { const f = e.a.map(x => (isConst(x) ? x : factorExpr(x))); return { k: 'mul', a: f.flatMap(x => (x.k === 'mul' ? x.a : [x])) } }
  if (e.k === 'pow') { const b = factorExpr(e.b), ex = e.e; return b.k === 'mul' ? { k: 'mul', a: b.a.map(x => pow_(x, ex)) } : e }
  const vars = [...freeSyms(e)]
  if (vars.length === 1) {
    const x: Expr = { k: 'sym', name: vars[0] }, p = qPoly(toPoly(e, vars[0]))
    if (p) {
      const { c, factors } = factorQ(p)
      const fs: Expr[] = factors.map(({ f, k }) => pow_(fromPoly(f.map(q => num(q)), x), k))
      if (!c.isOne()) fs.unshift(num(c))
      return fs.length === 1 ? fs[0] : { k: 'mul', a: fs }
    }
    const [n, d] = numDen(e)
    if (!isOne(d) && qPoly(toPoly(n, vars[0])) && qPoly(toPoly(d, vars[0]))) {
      const c = cancel(e), [a, b] = numDen(c)
      return { k: 'div', n: factorExpr(a), d: factorExpr(b) }
    }
  }
  return commonFactor(e) ?? differenceOfSquares(e) ?? quadraticForm(e, vars) ?? e
}
/** ab + ac = a(b + c), including powers. */
function commonFactor(e: Expr): Expr | null {
  const x = expand(e)
  if (x.k !== 'add') return null
  const maps = x.a.map(t => {
    const m = new Map<string, { b: Expr; n: number }>()
    let c = Q1
    for (const f of t.k === 'mul' ? t.a : [t]) {
      if (isNum(f)) { c = f.v; continue }
      const n = f.k === 'pow' ? intOf(f.e) : null
      if (f.k === 'pow' && n !== null) m.set(key(f.b), { b: f.b, n })
      else m.set(key(f), { b: f, n: 1 })
    }
    return { m, c }
  })
  const common: Expr[] = []
  for (const [k, { b, n }] of maps[0].m) {
    const low = Math.min(n, ...maps.slice(1).map(o => o.m.get(k)?.n ?? 0))
    if (low > 0) common.push(pow_(b, low))
  }
  const g = maps.every(o => o.c.isInt()) ? maps.reduce((s, o) => bgcd(s, o.c.n), 0n) : 1n
  if (g > 1n) common.push(num(new Q(g)))
  if (!common.length) return null
  const f = simplify({ k: 'mul', a: common }), inner = sAdd(x.a.map(t => div_(t, f)))
  const rest = factorExpr(inner)
  return { k: 'mul', a: [...(f.k === 'mul' ? f.a : [f]), ...(rest.k === 'mul' ? rest.a : [rest])] }
}
function rootOf(t: Expr): Expr | null {
  const r = sPow(t, HALF)
  const s = r.k === 'mul' ? sMul(r.a.map(f => (isFn(f, 'abs') ? f.a[0] : f))) : isFn(r, 'abs') ? r.a[0] : r
  return contains(s, y => y.k === 'pow' && isNum(y.e) && !y.e.v.isInt()) ? null : s
}
function differenceOfSquares(e: Expr): Expr | null {
  if (e.k !== 'add' || e.a.length !== 2) return null
  for (const [p, q] of [[e.a[0], e.a[1]], [e.a[1], e.a[0]]]) {
    const a = rootOf(p), b = rootOf(sMul([MINUS1, q]))
    if (a && b && !contains(b, y => y.k === 'sym' && y.name === 'i') && !contains(a, y => y.k === 'sym' && y.name === 'i')) return { k: 'mul', a: [sub_(a, b), add_(a, b)] }
  }
  return null
}
/** a x^2 + b x + c with symbolic coefficients and a perfect-square discriminant. */
function quadraticForm(e: Expr, vars: string[]): Expr | null {
  for (const v of vars) {
    const c = toPoly(e, v)
    if (!c || c.length !== 3) continue
    const disc = expand(sub_(pow_(c[1], 2), mul_(num(4), c[0], c[2])))
    const p = perfectSquare(disc)
    if (!p) continue
    const x: Expr = { k: 'sym', name: v }
    const f = (s: number) => sub_(x, div_(add_(mul_(MINUS1, c[1]), mul_(num(s), p)), mul_(num(2), c[2])))
    const r: Expr = { k: 'mul', a: [...(isOne(c[2]) ? [] : [c[2]]), expand(f(1)), expand(f(-1))] }
    if (isZero(expand(sub_(r, e)))) return key(r.a[r.a.length - 1]) === key(r.a[r.a.length - 2]) ? mul_(r) : r
  }
  return null
}
function perfectSquare(e: Expr): Expr | null {
  if (isZero(e)) return ZERO
  if (e.k !== 'add') return rootOf(e)
  if (e.a.length !== 3) return null
  const sq = e.a.map(rootOf)
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) for (const s of [1, -1]) {
    const a = sq[i], b = sq[j]
    if (!a || !b) continue
    const r = add_(a, mul_(num(s), b))
    if (isZero(expand(sub_(pow(r, 2), e)))) return r
  }
  return null
}

/** Numerator and denominator over a common denominator. */
export function numDen(e: Expr): [Expr, Expr] {
  if (isNum(e)) return [num(new Q(e.v.n)), num(new Q(e.v.d))]
  if (e.k === 'mul') { const p = e.a.map(numDen); return [mul_(...p.map(x => x[0])), mul_(...p.map(x => x[1]))] }
  if (e.k === 'pow' && isNum(e.e) && e.e.v.isInt()) {
    const [n, d] = numDen(e.b), k = e.e.v
    return k.sign() < 0 ? [pow_(d, num(k.neg())), pow_(n, num(k.neg()))] : [pow_(n, e.e), pow_(d, e.e)]
  }
  if (e.k === 'pow' && isNum(e.e) && e.e.v.sign() < 0) return [ONE, pow_(e.b, num(e.e.v.neg()))]
  if (e.k === 'add') {
    let n: Expr = ZERO, d: Expr = ONE
    for (const t of e.a) {
      const [a, b] = numDen(t)
      if (key(b) === key(d)) { n = add_(n, a); continue }
      if (isNum(b) && isNum(d)) {
        const l = (b.v.n * d.v.n) / bgcd(b.v.n, d.v.n)
        n = add_(mul_(n, num(l / d.v.n)), mul_(a, num(l / b.v.n))); d = num(l); continue
      }
      n = add_(mul_(n, b), mul_(a, d)); d = mul_(d, b)
    }
    return [n, d]
  }
  return [e, ONE]
}
/** Puts everything over one denominator and cancels common polynomial factors. */
export function cancel(e: Expr): Expr {
  e = simplify(e)
  const [n, d] = numDen(e)
  if (isOne(d)) return expand(n)
  const N = expand(n), Den = expand(d)
  if (isZero(N)) return ZERO
  const vars = [...freeSyms(sAdd([N, Den]))]
  if (vars.length === 1) {
    const a = qPoly(toPoly(N, vars[0])), b = qPoly(toPoly(Den, vars[0]))
    if (a && b) {
      const g = pGcd(a, b), x: Expr = { k: 'sym', name: vars[0] }
      const [p, cp] = primitive(pDivMod(a, g)[0]), [q, cq] = primitive(pDivMod(b, g)[0]), c = cp.div(cq)
      const top = fromPoly(p.map(v => num(v.mul(new Q(c.n)))), x), bottom = fromPoly(q.map(v => num(v.mul(new Q(c.d)))), x)
      return mul_(top, pow_(bottom, -1))
    }
  }
  const less = reduceFraction(N, Den)
  if (less) return isConst(less[1]) ? expand(div_(less[0], less[1])) : mul_(less[0], pow_(less[1], -1))
  // Several variables: use exact division when one side divides the other.
  const q = divideMulti(N, Den)
  if (q) return q
  const r = divideMulti(Den, N)
  if (r) return pow_(r, -1)
  return mul_(N, pow_(Den, -1))
}
/** Exact multivariate polynomial division by leading terms. Null when it does not divide. */
export function divideMulti(n: Expr, d: Expr): Expr | null {
  const vars = [...freeSyms(n), ...freeSyms(d)].filter((v, i, a) => a.indexOf(v) === i).sort()
  type T = { c: Expr; e: number[] }
  const terms = (x: Expr): T[] | null => {
    const out: T[] = []
    for (const t of x.k === 'add' ? x.a : [x]) {
      const e = vars.map(() => 0), c: Expr[] = []
      for (const f of t.k === 'mul' ? t.a : [t]) {
        const [b, k] = f.k === 'pow' ? [f.b, intOf(f.e)] : [f, 1]
        const i = b.k === 'sym' ? vars.indexOf(b.name) : -1
        if (i >= 0 && k !== null && k > 0) e[i] += k
        else if (isConst(f)) c.push(f)
        else return null
      }
      out.push({ c: c.length ? sMul(c) : ONE, e })
    }
    return out.sort((a, b) => { for (let i = 0; i < vars.length; i++) if (a.e[i] !== b.e[i]) return b.e[i] - a.e[i]; return 0 })
  }
  const D0 = terms(d)
  if (!D0) return null
  const lead = D0[0], q: Expr[] = []
  let r = n
  for (let it = 0; it < 300; it++) {
    if (isZero(r)) return sAdd(q.length ? q : [ZERO])
    const R = terms(r)
    if (!R) return null
    const e = R[0].e.map((x, i) => x - lead.e[i])
    if (e.some(x => x < 0)) return null
    const t = mul_(R[0].c, pow_(lead.c, -1), ...vars.map((v, i) => pow_({ k: 'sym', name: v }, e[i])))
    q.push(t)
    r = expand(sub_(r, mul_(t, d)))
  }
  return null
}

/** Tries several equivalent forms and keeps the shortest. */
export function simplifyFull(e: Expr): Expr {
  e = simplify(e)
  if (e.k === 'mat' || e.k === 'list' || e.k === 'rel') return mapChildren(e, simplifyFull)
  if (isConst(e)) return e
  const inner = simplify(mapChildren(e, x => (x.k === 'num' || x.k === 'sym' ? x : simplifyFull(x))))
  const cands = [e, inner]
  const attempt = (f: () => Expr) => { try { cands.push(f()) } catch (err) { if (!(err instanceof MathError)) throw err } }
  attempt(() => expand(inner))
  attempt(() => cancel(inner))
  for (const f of [...collectTrig(inner)]) {
    attempt(() => expand(swapSquare(expand(inner), 'sin', 'cos', f, -1)))
    attempt(() => expand(swapSquare(expand(inner), 'cos', 'sin', f, -1)))
    attempt(() => expand(swapSquare(expand(inner), 'cosh', 'sinh', f, 1)))
  }
  if (nodeCount(inner) < 60) attempt(() => factorExpr(inner))
  const cost = (x: Expr) => nodeCount(x)
  return cands.reduce((a, b) => (cost(b) < cost(a) ? b : a))
}
function collectTrig(e: Expr, out = new Map<string, Expr>()): Iterable<Expr> {
  contains(e, x => { if (x.k === 'fn' && ['sin', 'cos', 'sinh', 'cosh'].includes(x.name)) out.set(key(x.a[0]), x.a[0]); return false })
  return out.values()
}
/** Rewrites f(u)^2 as 1 - g(u)^2, or 1 + g(u)^2 for the hyperbolic pair. */
function swapSquare(e: Expr, f: string, g: string, u: Expr, sign: number): Expr {
  const go = (x: Expr): Expr => {
    if (x.k === 'pow' && isFn(x.b, f) && key(x.b.a[0]) === key(u)) {
      const n = intOf(x.e)
      if (n !== null && n >= 2) return mul_(pow_(add_(ONE, mul_(num(sign), pow_(sFn(g, [u]), 2))), Math.floor(n / 2)), pow_(x.b, n % 2))
    }
    return mapChildren(x, go)
  }
  return simplify(go(e))
}
/** Proves zero by exact forms first, then tests numerically at random points. */
export function isZeroExpr(e: Expr): boolean {
  e = simplify(e)
  if (isZero(e)) return true
  if (isNum(e) || e.k === 'dec') return false
  let x: Expr
  try { x = expand(e) } catch { x = e }
  if (isZero(x)) return true
  const vars = [...freeSyms(e)]
  if (!vars.length || vars.length > 0) {
    for (let t = 0; t < 3; t++) {
      const env = new Map(vars.map((v, i) => [v, { re: 0.7391 + 0.618 * i + 0.417 * t }]))
      try {
        const z = withPrec(50, () => evalC(e, new Map([...env].map(([k, v]) => [k, new Cx(new D(v.re))]))))
        if (z.abs().gt(1e-30)) return false
      } catch { return false }
    }
    return true
  }
  return false
}
import { C as Cx } from './numeric'

export const synthDiv = (p: P, r: Q): { row: Q[]; carry: Q[] } => {
  const c = [...p].reverse(), row: Q[] = [c[0]], carry: Q[] = [Q0]
  for (let i = 1; i < c.length; i++) { carry.push(row[i - 1].mul(r)); row.push(c[i].add(carry[i])) }
  return { row, carry }
}

rules.expand = expand
rules.simplify = simplifyFull
export { I, babs, factorInt, isqrt }
