import { cancel, fromPoly, pDivMod, qPoly, toPoly } from '../algebra'
import { type Expr, freeSyms, isNum, list, num } from '../ast'
import { guessVar } from '../calculus'
import { trace } from '../errors'
import { approx, realValue } from '../evalnum'
import { bezout, crt, factorsOf, nextPrime, primesIn, sieve } from '../integers/core'
import { D } from '../numeric'
import { parseBase } from '../parser'
import { isqrt, Q } from '../rational'
import { rules } from '../simplify'
import { define as def, fail, items, letter, whole } from './define'

const I = 'Integers' as const, big = (e: Expr, what: string): bigint => (isNum(e) && e.v.isInt() ? e.v.n : fail(`${what} needs a whole number`)), n_ = (v: bigint | number) => num(new Q(BigInt(v)))
const ready = (...a: Expr[]) => a.every(e => !freeSyms(e).size)
/** Whole numbers with a remainder of 0 or more, or polynomials in one letter. */
const divide = (part: 0 | 1) => (a: Expr, b: Expr, v?: Expr): Expr => {
  if (ready(a, b)) { const p = big(a, 'A division with a remainder'), q = big(b, 'A division with a remainder'); if (!q) return fail('Division by zero'); const m = q < 0n ? -q : q, r = ((p % m) + m) % m; return n_(part ? r : (p - r) / q) }
  const x = v ? letter(v, 'A polynomial division') : guessVar({ k: 'add', a: [a, b] }), p = qPoly(toPoly(cancel(a), x)), q = qPoly(toPoly(cancel(b), x))
  if (!p || !q) return fail(`Both must be polynomials in ${x} with numbers in front`)
  return fromPoly(pDivMod(p, q)[part].map(c => num(c)), { k: 'sym', name: x })
}
def(I, 'quotient', [2, 3], 'Whole part of a division, of numbers or of polynomials', 'quotient(17, 5)', divide(0))
def(I, 'remainder', [2, 3], 'What a division leaves, of numbers or of polynomials', 'remainder(x^3 + 1, x - 2)', divide(1))
def(I, 'divisors', 1, 'All divisors of a whole number', 'divisors(12)', a => {
  const n = big(a, 'divisors'); if (!n) return fail('Every number divides 0')
  const f = factorsOf(n < 0n ? -n : n); if (f.reduce((s, [, k]) => s * (k + 1), 1) > 5000) return fail('This number has more than 5000 divisors')
  let d = [1n]; for (const [p, k] of f) d = d.flatMap(v => Array.from({ length: k + 1 }, (_, i) => v * p ** BigInt(i)))
  return list(d.sort((x, y) => (x < y ? -1 : 1)).map(n_))
})
def(I, 'prevprime', 1, 'The last prime before n', 'prevprime(100)', a => { const n = big(a, 'prevprime'); if (n.toString().length > 300) return fail('This number is too large'); const p = nextPrime(n, -1n); return p === null ? fail('There is no prime below 2') : n_(p) })
def(I, 'nthprime', 1, 'Prime number k in the list 2, 3, 5, …', 'nthprime(100)', k => { const n = whole(k, 'The place', 1, 1000000); return n_(sieve(n < 6 ? 15 : Math.ceil(n * (Math.log(n) + Math.log(Math.log(n)))) + 10)[n - 1]) })
def(I, 'primepi', 1, 'How many primes there are up to x', 'primepi(1000)', x => { const v = realValue(x) ?? fail('primepi needs a number'); if (v.gt(2e7)) return fail('primepi is available up to 20 000 000'); return n_(v.lt(2) ? 0 : sieve(v.floor().toNumber()).length) })
def(I, 'primes', 2, 'The primes from a to b', 'primes(10, 50)', (a, b) => { const p = big(a, 'primes'), q = big(b, 'primes'); if (q - p > 100000n) return fail('The range can be at most 100 000 long'); return list(primesIn(p, q).map(n_)) })
const digits = (n: Expr, b: Expr) => { const m = big(n, 'digits'), r = BigInt(whole(b, 'The base', 2)); let v = m < 0n ? -m : m; const d: bigint[] = []; do { d.push(v % r); v /= r } while (v); return d.reverse() }
def(I, 'digits', [1, 2], 'Digits of a whole number, in base 10 or another base', 'digits(255, 16)', (n, b = num(10)) => list(digits(n, b).map(n_)))
def(I, 'digitsum', [1, 2], 'Sum of the digits', 'digitsum(2024)', (n, b = num(10)) => n_(digits(n, b).reduce((s, v) => s + v, 0n)))
def(I, 'tobase', 2, 'Writes a whole number in a base from 2 to 36', 'tobase(255, 16)', (n, b) => { big(n, 'tobase'); whole(b, 'The base', 2, 36); return n })
def(I, 'frombase', 2, 'Reads the digits 0 to 9 in a base from 2 to 10. Write 0x before hexadecimal digits', 'frombase(1011, 2)', (n, b) => n_(parseBase(big(n, 'frombase').toString(), whole(b, 'The base', 2, 10))))
def(I, 'contfrac', [1, 2], 'Continued fraction of a number, with at most n terms', 'contfrac(pi, 6)', (x, n = num(20)) => {
  const most = whole(n, 'The number of terms', 1, 200), out: bigint[] = []
  if (isNum(x)) { let v = x.v; for (;;) { const a = v.floor(); out.push(a); v = v.sub(new Q(a)); if (v.isZero() || out.length >= most) break; v = v.inv() } return list(out.map(n_)) }
  const z = approx(x, 40 + 2 * most); if (!z.im.isZero()) return fail('contfrac needs a real number')
  let v = new D(z.re); while (out.length < most) { const a = v.floor(); out.push(BigInt(a.toFixed(0))); v = v.minus(a); if (v.lt('1e-30')) break; v = new D(1).div(v) }
  if (out.length === most) trace.notes.add('The continued fraction goes on')
  return list(out.map(n_))
})
def(I, 'egcd', 2, 'Extended Euclid: {g, x, y} with a·x + b·y = g', 'egcd(240, 46)', (a, b) => { const r = bezout(big(a, 'egcd'), big(b, 'egcd')); return list([n_(r.g), n_(r.x), n_(r.y)]) })
def(I, 'crt', 2, 'The number with given remainders: crt(remainders, divisors)', 'crt({2, 3, 2}, {3, 5, 7})', (r, m) => {
  const a = items(r, 'crt').map(e => big(e, 'crt')), b = items(m, 'crt').map(e => big(e, 'crt'))
  if (a.length !== b.length) return fail('crt needs as many remainders as divisors')
  if (b.some(v => v < 1n)) return fail('Every divisor must be 1 or more')
  let c: [bigint, bigint] | null = [0n, 1n]; for (let i = 0; i < a.length && c; i++) c = crt(c[0], c[1], a[i], b[i])
  if (!c) return fail('No number has these remainders')
  trace.notes.add(`Adding ${c[1]} any number of times gives the other answers`)
  return n_(c[0])
})
def(I, 'issquare', 1, '1 if n is the square of a whole number, otherwise 0', 'issquare(144)', a => { const n = big(a, 'issquare'); return n_(n >= 0n && isqrt(n) ** 2n === n ? 1 : 0) })
def('Logic', 'popcount', 1, 'How many ones a whole number has in binary', 'popcount(255)', a => { const n = big(a, 'popcount'); return n < 0n ? fail('popcount needs a number of 0 or more') : n_(n.toString(2).replace(/0/g, '').length) })
def('Logic', 'shiftleft', 2, 'Moves the binary digits k places to the left', 'shiftleft(5, 2)', (n, k) => n_(big(n, 'shiftleft') << BigInt(whole(k, 'The number of places', 0, 4096))))
def('Logic', 'shiftright', 2, 'Moves the binary digits k places to the right', 'shiftright(20, 2)', (n, k) => n_(big(n, 'shiftright') >> BigInt(whole(k, 'The number of places', 0, 4096))))
def('Logic', 'if', 3, 'One value when a condition holds, and another when it does not', 'if(2 < 3, 1, 0)', (c, a, b) => rules.piecewise(c, a, b) ?? { k: 'fn', name: 'piecewise', a: [c, a, b] }, { js: (c, a, b) => `(${c}?${a}:${b})` })
def('Rounding', 'clamp', 3, 'Keeps x between a smallest and a largest value', 'clamp(12, 0, 10)', (x, a, b) => rules.min(rules.max(x, a) ?? { k: 'fn', name: 'max', a: [x, a] }, b) ?? { k: 'fn', name: 'min', a: [{ k: 'fn', name: 'max', a: [x, a] }, b] }, { js: (x, a, b) => `Math.min(Math.max(${x},${a}),${b})` })
