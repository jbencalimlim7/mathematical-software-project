import { babs, bgcd, Q } from './rational'
import { expand, factorExpr, factorQ, type P } from './algebra'
import { MathError } from './errors'
import { mul_, pow_, rules, sAdd, simplify, sMul } from './simplify'
import { type Expr, freeSyms, intOf, isNum, key, nodeCount, num } from './ast'

/**
 * Polynomials in several letters with whole coefficients. A term is stored under its powers, such as "2,0,1".
 * Common divisors and factors are found by putting a large number in place of one letter, solving the smaller
 * problem, and reading the letter back from the digits. Every result is accepted only after exact division.
 */
type MP = Map<string, bigint>
const at = (k: string) => (k ? k.split(',').map(Number) : [])
const id = (e: number[]) => e.join(',')
const put = (p: MP, k: string, c: bigint) => { const v = (p.get(k) ?? 0n) + c; if (v) p.set(k, v); else p.delete(k) }
const ints = (p: MP): bigint => { let g = 0n; for (const c of p.values()) { g = bgcd(g, c); if (g === 1n) break } return babs(g) }
const scale = (p: MP, d: bigint): MP => new Map([...p].map(([k, c]) => [k, c / d]))
const most = (p: MP) => { let m = 0n; for (const c of p.values()) if (babs(c) > m) m = babs(c); return m }
const deg = (p: MP, i: number) => { let d = 0; for (const k of p.keys()) d = Math.max(d, at(k)[i]); return d }
const lead = (p: MP): [number[], bigint] => { let b: number[] | null = null, c = 0n; for (const [k, v] of p) { const e = at(k); if (!b || cmp(e, b) > 0) { b = e; c = v } } return [b!, c] }
const cmp = (a: number[], b: number[]) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0 }
const times = (a: MP, b: MP): MP => { const r: MP = new Map(); for (const [k, c] of a) { const e = at(k); for (const [l, d] of b) { const f = at(l); put(r, id(e.map((x, i) => x + f[i])), c * d) } } return r }
const constant = (p: MP) => p.size <= 1 && [...p.keys()].every(k => at(k).every(x => x === 0))
const positive = (p: MP): MP => (lead(p)[1] < 0n ? new Map([...p].map(([k, c]) => [k, -c])) : p)
const LIMIT = 4000

/** a / b when it divides exactly, else null. */
function quotient(a: MP, b: MP): MP | null {
  const [e, c] = lead(b), q: MP = new Map(), r: MP = new Map(a), d = [...b].map(([k, v]) => [at(k), v] as const)
  for (let n = 0; r.size; n++) {
    const [f, v] = lead(r)
    if (n > LIMIT || v % c || f.some((x, i) => x < e[i])) return null
    const t = f.map((x, i) => x - e[i]), w = v / c
    q.set(id(t), w)
    for (const [k, u] of d) put(r, id(k.map((x, i) => x + t[i])), -w * u)
  }
  return q
}
/** Puts the number n in place of the last letter. */
function fill(p: MP, n: bigint): MP { const r: MP = new Map(); for (const [k, c] of p) { const e = at(k), d = e.pop()!; put(r, id(e), c * n ** BigInt(d)) } return r }
/** The opposite of fill: the digits of each coefficient in base n, between -n/2 and n/2, are the coefficients of the last letter. */
function lift(p: MP, n: bigint): MP {
  const r: MP = new Map(), half = n / 2n
  for (const [k, c0] of p) { let c = c0; for (let d = 0; c; d++) { let m = c % n; if (m > half) m -= n; else if (m < -half) m += n; if (m) r.set(k ? `${k},${d}` : `${d}`, m); c = (c - m) / n } }
  return r
}
export function gcdMP(a: MP, b: MP, letters: number): MP | null {
  if (!a.size) return positive(b)
  if (!b.size) return positive(a)
  const ca = ints(a), cb = ints(b), c = bgcd(ca, cb)
  if (!letters) return new Map([['', c]])
  a = scale(a, ca); b = scale(b, cb)
  const i = letters - 1, [ma, mb] = [most(a), most(b)]
  let n = 2n * (ma < mb ? ma : mb) + 29n
  for (let t = 0; t < 6; t++) {
    if (n.toString(2).length * Math.max(deg(a, i), deg(b, i)) > 60000) return null
    const p = fill(a, n), q = fill(b, n)
    if (p.size && q.size) {
      const g = gcdMP(p, q, letters - 1)
      if (g) { let h = lift(g, n); h = positive(scale(h, ints(h))); if (quotient(a, h) && quotient(b, h)) return new Map([...h].map(([k, v]) => [k, v * c])) }
    }
    n = (n * 73794n) / 27011n + 1n
  }
  return null
}
/** The common divisor of the coefficients, when p is seen as a polynomial in the first letter. */
function content(p: MP, letters: number): MP | null {
  const by = new Map<number, MP>()
  for (const [k, c] of p) { const [d, ...e] = at(k); (by.get(d) ?? by.set(d, new Map()).get(d)!).set(id([0, ...e]), c) }
  let g: MP | null = new Map()
  for (const q of by.values()) { g = gcdMP(g, q, letters); if (!g) return null; if (constant(g) && ints(g) === 1n) break }
  return g
}
const top = (p: MP): MP => { const d = deg(p, 0), r: MP = new Map(); for (const [k, c] of p) { const e = at(k); if (e[0] === d) { e[0] = 0; r.set(id(e), c) } } return r }

/** Factors that contain the first letter and cannot be split, for a polynomial without a common divisor in the other letters. */
function split(p: MP, letters: number): MP[] | null {
  if (letters === 1) { const d = deg(p, 0), c: P = Array.from({ length: d + 1 }, (_, i) => new Q(p.get(String(i)) ?? 0n)); return factorQ(c).factors.map(({ f }) => new Map(f.flatMap((x, i) => (x.isZero() ? [] : [[String(i), x.n] as [string, bigint]])))) }
  const L = top(p), i = letters - 1, d = deg(p, 0)
  if (!deg(p, i)) { const r = split(fill(p, 1n), letters - 1); return r && r.map(q => new Map([...q].map(([k, c]) => [`${k},0`, c]))) }
  let best: MP[] | null = null
  // The number must be large enough for the digits. An unlucky number splits too much, so the smallest number of factors wins.
  for (const add of [1009n, 2003n, 4001n]) {
    const n = most(p) * most(L) * 1000n + add, q = fill(p, n), Ln = fill(L, n)
    if (!Ln.size || deg(q, 0) !== d) continue
    const inner = content(q, letters - 1)
    if (!inner) continue
    const parts = split(quotient(q, inner)!, letters - 1)
    if (!parts) continue
    const got: MP[] = []
    let rest = p
    // One factor, or several together when the number has split a factor
    const pool = [...parts]
    for (let size = 1; size <= pool.length && got.length < 40;) {
      let hit = false
      for (const pick of choose(pool.length, size)) {
        const g = pick.map(j => pool[j]).reduce(times), lc = quotient(Ln, top(g))
        if (!lc) continue
        const h = lift(times(g, lc), n), c = content(h, letters), f = c && positive(quotient(h, c)!)
        if (!f || !deg(f, 0)) continue
        let r = quotient(rest, f), seen = false
        while (r) { rest = r; seen = true; r = quotient(rest, f) }
        if (!seen) continue
        got.push(f); hit = true
        for (const j of [...pick].reverse()) pool.splice(j, 1)
        break
      }
      if (!hit) size++
    }
    if (deg(rest, 0)) continue
    if (!best || got.length < best.length) best = got
    if (best.length === 1) break
  }
  return best
}
function* choose(n: number, k: number, from = 0): Generator<number[]> { if (!k) { yield []; return } for (let i = from; i <= n - k; i++) for (const r of choose(n, k - 1, i + 1)) yield [i, ...r] }

function factorMP(p: MP, letters: number): MP[] | null {
  // Letters are tried in turn, because a factor may hold only some of them
  const out: MP[] = []
  let rest = p
  for (let v = 0; v < letters; v++) {
    const turn = (q: MP): MP => new Map([...q].map(([k, c]) => { const e = at(k);[e[0], e[v]] = [e[v], e[0]]; return [id(e), c] }))
    const q = turn(rest)
    if (!deg(q, 0)) continue
    const c = content(q, letters)
    if (!c) return null
    const f = split(quotient(q, c)!, letters)
    if (!f) return null
    out.push(...f.map(x => positive(turn(x))))
    rest = turn(c)
  }
  return out
}

// ------------------------------------------------------------ expressions

/** Reads expressions as polynomials in the same letters. A part that is not a polynomial, such as sin(x), counts as a letter. */
function read(es: Expr[]): { ps: MP[]; ds: bigint[]; gens: Expr[] } | null {
  const gens: Expr[] = [], index = new Map<string, number>()
  const gen = (e: Expr) => { let i = index.get(key(e)); if (i === undefined) { i = gens.push(e) - 1; index.set(key(e), i) } return i }
  const raw = es.map(e => (e.k === 'add' ? e.a : [e]).map(t => {
    let c = new Q(1n)
    const pw = new Map<number, number>()
    for (const f of t.k === 'mul' ? t.a : [t]) {
      if (isNum(f)) { c = c.mul(f.v); continue }
      if (f.k === 'dec' || f.k === 'mat' || f.k === 'list' || f.k === 'rel') return null
      const n = f.k === 'pow' ? intOf(f.e) : null
      if (f.k === 'pow' && n !== null) { if (n < 0) return null; const i = gen(f.b); pw.set(i, (pw.get(i) ?? 0) + n) } else { const i = gen(f); pw.set(i, (pw.get(i) ?? 0) + 1) }
    }
    return { c, pw }
  }))
  if (gens.length > 5 || raw.some(r => r.length > 300 || r.some(t => !t || [...t.pw.values()].some(n => n > 24)))) return null
  const order = gens.map((g, i) => ({ g, i })).sort((a, b) => (key(a.g) < key(b.g) ? -1 : 1)), ds: bigint[] = []
  const ps = raw.map(r => { const d = r.reduce((s, t) => (s / bgcd(s, t!.c.d)) * t!.c.d, 1n), p: MP = new Map(); ds.push(d); for (const t of r) put(p, id(order.map(o => t!.pw.get(o.i) ?? 0)), t!.c.n * (d / t!.c.d)); return p })
  return { ps, ds, gens: order.map(o => o.g) }
}
const write = (p: MP, gens: Expr[]): Expr => sAdd([...p].map(([k, c]) => sMul([num(c), ...at(k).map((n, i) => pow_(gens[i], n))])))

/** The greatest common divisor of two polynomials in any number of letters, or null when they are not polynomials. */
export function commonDivisor(a: Expr, b: Expr): Expr | null {
  const r = read([expand(a), expand(b)])
  if (!r) return null
  const g = gcdMP(r.ps[0], r.ps[1], r.gens.length)
  return g && write(g, r.gens)
}
/** Takes the common divisor out of a fraction. Null when there is none. */
export function reduceFraction(n: Expr, d: Expr): [Expr, Expr] | null {
  if (nodeCount(n) + nodeCount(d) > 400) return null
  const r = read([n, d])
  if (!r) return null
  const g = gcdMP(r.ps[0], r.ps[1], r.gens.length)
  if (!g || constant(g)) return null
  const back = (i: number) => sMul([write(quotient(r.ps[i], g)!, r.gens), num(1n, r.ds[i])])
  return [back(0), back(1)]
}
/** Factors a polynomial in any number of letters over the rational numbers. */
export function factorFull(e: Expr): Expr {
  e = simplify(e)
  const quick = factorExpr(e)
  if (freeSyms(e).size < 2) return quick
  try {
    const x = expand(e), r = x.k === 'add' ? read([x]) : null
    if (!r || r.gens.length < 2 || r.gens.length > 4 || r.gens.some((_, i) => deg(r.ps[0], i) > 12)) return quick
    const c = ints(r.ps[0]), whole = positive(scale(r.ps[0], c)), sign = lead(r.ps[0])[1] < 0n ? -1n : 1n, fs = factorMP(whole, r.gens.length)
    if (!fs?.length) return quick
    const parts: { f: MP; k: number }[] = []
    let rest = whole
    for (const f of fs) { let k = 0; for (let q = quotient(rest, f); q; q = quotient(rest, f)) { rest = q; k++ } if (k) parts.push({ f, k }) }
    if (!constant(rest) || ints(rest) !== 1n) return quick
    // The letters go first, then the shorter factors
    const out = parts.map(({ f, k }) => ({ e: pow_(write(f, r.gens), k), n: f.size })).sort((a, b) => a.n - b.n).map(p => p.e), k = num(sign * c, r.ds[0])
    if (!(k.v.isOne())) out.unshift(k)
    return out.length === 1 ? out[0] : { k: 'mul', a: out }
  } catch (err) { if (err instanceof MathError) return quick; throw err }
}
rules.factor = factorFull
/** a·b / g, written as a product of factors. */
export function multiple(a: Expr, b: Expr, g: Expr): Expr { const r = reduceFraction(expand(mul_(a, b)), g); return factorFull(r ? mul_(r[0], pow_(r[1], -1)) : mul_(a, b, pow_(g, -1))) }
