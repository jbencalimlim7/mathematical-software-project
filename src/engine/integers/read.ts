import { type Expr, isInt } from '../ast'
import { MathError } from '../errors'
import { readInput, resolve } from '../evaluate'
import { type Reader, split } from '../numerical/read'
import type { Table } from '../numerical/types'
import { bgcd, modpow, Q } from '../rational'
import { simplify } from '../simplify'
import { type Factors, inverse, mod } from './core'

/** A whole number for sentences and tables. A very long one keeps its two ends. */
export const big = (n: bigint, most = 42): string => { const t = (n < 0n ? -n : n).toString(), s = n < 0n ? '−' : ''; return t.length <= most ? s + t : `${s}${t.slice(0, 14)}…${t.slice(-8)} (${t.length} digits)` }
/** The same as LaTeX. */
export const bigTex = (n: bigint, most = 60): string => { const t = (n < 0n ? -n : n).toString(), s = n < 0n ? '-' : ''; return t.length <= most ? s + t : `${s}${t.slice(0, 14)}\\ldots${t.slice(-8)}\\;\\text{(${t.length} digits)}` }
export const fracTex = (q: Q) => (q.d === 1n ? bigTex(q.n) : `${q.n < 0n ? '-' : ''}\\frac{${bigTex(q.n < 0n ? -q.n : q.n)}}{${bigTex(q.d)}}`)
export function whole(e: Expr, r: Reader, what: string): bigint {
  const v = simplify(resolve(e, r.scope))
  if (!isInt(v)) throw new MathError(`Use a whole number for ${what}`)
  return v.v.n
}
/** A whole number of any size, which can be a formula such as 2^61 - 1. */
export function wholeOf(r: Reader, k: string, what: string, min?: bigint, max?: bigint): bigint {
  const n = whole(r.expr(k, what), r, what)
  if (min !== undefined && n < min) throw new MathError(`Use a whole number from ${big(min)} up for ${what}`)
  if (max !== undefined && n > max) throw new MathError(`Use a whole number up to ${max.toString().length > 12 ? `${max.toString().length} digits` : big(max)} for ${what}`, 'limit')
  return n
}
export const wholes = (r: Reader, k: string, what: string): bigint[] => split(r.text(k)).flatMap(t => { const e = simplify(resolve(readInput(t, r.scope), r.scope)); return (e.k === 'list' ? [...e.a] : [e]).map(q => whole(q, r, what)) })
export const facTex = (f: Factors) => (f.length ? f.map(([p, k]) => (k > 1 ? `${bigTex(p)}^{${k}}` : bigTex(p))).join('\\cdot ') : '1')
export const SUP = (k: number | bigint) => [...String(k)].map(c => '⁰¹²³⁴⁵⁶⁷⁸⁹'['0123456789'.indexOf(c)] ?? '⁻').join('')
export const facText = (f: Factors) => (f.length ? f.map(([p, k]) => (k > 1 ? `${big(p)}${SUP(k)}` : big(p))).join(' · ') : '1')
export const table = (title: string, head: string[], rows: (string | number)[][], note?: string): Table => ({ title, head, digits: [], rows, ...(note && { note }) })
/** The value of a formula modulo n. Powers are reduced on the way, so exponents can be very large. */
export function valueMod(e: Expr, n: bigint, r: Reader, powers: { b: bigint; e: bigint }[] = []): bigint {
  const go = (x: Expr): bigint => {
    switch (x.k) {
      case 'num': { if (x.v.d === 1n) return mod(x.v.n, n); const i = inverse(x.v.d, n); if (i === null) throw new MathError(`${x.v.d} has no inverse modulo ${n}, so it cannot divide here`); return mod(x.v.n * i, n) }
      case 'add': return x.a.reduce((s, q) => mod(s + go(q), n), 0n)
      case 'mul': return x.a.reduce((s, q) => mod(s * go(q), n), mod(1n, n))
      case 'neg': return mod(-go(x.x), n)
      case 'div': { const d = go(x.d), i = inverse(d, n); if (i === null) throw new MathError(`${d} has no inverse modulo ${n}, because both are divisible by ${bgcd(d, n)}`); return mod(go(x.n) * i, n) }
      case 'pow': {
        const k = whole(x.e, r, 'the exponent'); let b = go(x.b)
        if (k < 0n) { const i = inverse(b, n); if (i === null) throw new MathError(`${b} has no inverse modulo ${n}, because both are divisible by ${bgcd(b, n)}`); b = i }
        const a = k < 0n ? -k : k
        powers.push({ b, e: a }); return mod(modpow(b, a, n), n)
      }
      case 'fn': if (x.name === 'factorial') { const k = whole(x.a[0], r, 'the factorial'); if (k < 0n) throw new MathError('The factorial of a negative number is undefined'); if (k >= n) return 0n; if (k > 5000000n) throw new MathError('This factorial is too large', 'limit'); let t = mod(1n, n); for (let i = 2n; i <= k && t; i++) t = (t * i) % n; return t }
    }
    return mod(whole(x, r, 'each number'), n)
  }
  return go(e)
}
