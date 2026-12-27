import { MathError } from '../errors'
import { modpow } from '../rational'
import { factorsOf, inverse, jacobi, mod, muOf, nextPrime, partitions, phiOf, sigmaOf, tauOf } from './core'

/** Functions of whole numbers for the calculator. They are exact, also for large numbers. */
export interface Whole { n: [number, number]; doc: string; eg: string; f: (...a: bigint[]) => bigint }
const up = (what: string, least: bigint, most: bigint, v: bigint) => { if (v < least || v > most) throw new MathError(`${what} needs a whole number from ${least} to ${most}`, 'limit'); return Number(v) }
const factored = (what: string, n: bigint) => { if (n < 1n) throw new MathError(`${what} needs a whole number of 1 or more`); return factorsOf(n) }
/** The pair F(n), F(n+1), by doubling. */
function fib(n: bigint): [bigint, bigint] { if (!n) return [0n, 1n]; const [a, b] = fib(n / 2n), c = a * (2n * b - a), d = a * a + b * b; return n % 2n ? [d, c + d] : [c, d] }
function stirling(n: bigint, k: bigint, second: boolean): bigint {
  const N = up('This function', 0n, 1000n, n); if (k < 0n || k > n) return 0n; const K = Number(k); let r = [1n]; for (let i = 1; i <= N; i++) r = Array.from({ length: Math.min(i, K) + 1 }, (_, j) => (r[j - 1] ?? 0n) + BigInt(second ? j : i - 1) * (r[j] ?? 0n)); return r[K]
}
export const WHOLE: Record<string, Whole> = {
  totient: { n: [1, 1], doc: 'Euler’s φ: how many numbers from 1 to n share no factor with n', eg: 'totient(36)', f: n => phiOf(factored('totient', n)) },
  mobius: { n: [1, 1], doc: 'Möbius function: 0 when a square divides n, otherwise 1 or −1', eg: 'mobius(30)', f: n => BigInt(muOf(factored('mobius', n))) },
  numdiv: { n: [1, 1], doc: 'How many divisors n has', eg: 'numdiv(360)', f: n => tauOf(factored('numdiv', n)) },
  sumdiv: { n: [1, 1], doc: 'Sum of all divisors of n', eg: 'sumdiv(28)', f: n => sigmaOf(factored('sumdiv', n)) },
  nextprime: { n: [1, 1], doc: 'The first prime after n', eg: 'nextprime(100)', f: n => { if (n.toString().length > 300) throw new MathError('This number is too large', 'limit'); return nextPrime(n)! } },
  modpow: { n: [3, 3], doc: 'Remainder of a^b divided by n, also for very large powers', eg: 'modpow(7, 222, 11)', f: (a, b, n) => { if (n < 1n) throw new MathError('The modulus must be 1 or more'); if (b < 0n) { const i = inverse(mod(a, n), n); if (i === null) throw new MathError(`${a} has no inverse modulo ${n}`); return mod(modpow(i, -b, n), n) } return mod(modpow(mod(a, n), b, n), n) } },
  modinv: { n: [2, 2], doc: 'Inverse of a modulo n', eg: 'modinv(17, 3120)', f: (a, n) => { if (n < 2n) throw new MathError('The modulus must be 2 or more'); const i = inverse(mod(a, n), n); if (i === null) throw new MathError(`${a} has no inverse modulo ${n}, because they share a factor`); return i } },
  jacobi: { n: [2, 2], doc: 'Jacobi symbol (a/n) for odd n. For a prime n it says whether a is a square modulo n', eg: 'jacobi(30, 53)', f: (a, n) => { if (n < 1n || n % 2n === 0n) throw new MathError('jacobi needs an odd number of 1 or more below'); return n === 1n ? 1n : BigInt(jacobi(a, n).v) } },
  fibn: { n: [1, 1], doc: 'Fibonacci number F(n), with F(1) = F(2) = 1', eg: 'fibn(100)', f: n => fib(BigInt(up('fibn', 0n, 100000n, n)))[0] },
  lucasn: { n: [1, 1], doc: 'Lucas number L(n), with L(0) = 2 and L(1) = 1', eg: 'lucasn(10)', f: n => { const [a, b] = fib(BigInt(up('lucasn', 0n, 100000n, n))); return 2n * b - a } },
  catalann: { n: [1, 1], doc: 'Catalan number C(n): balanced brackets, binary trees', eg: 'catalann(10)', f: n => { let r = 1n; for (let i = 0n, m = BigInt(up('catalann', 0n, 5000n, n)); i < m; i++) r = (r * 2n * (2n * i + 1n)) / (i + 2n); return r } },
  belln: { n: [1, 1], doc: 'Bell number B(n): ways to split n things into groups', eg: 'belln(10)', f: n => { const N = up('belln', 0n, 1000n, n); let r = [1n]; for (let i = 0; i < N; i++) { const q = [r[r.length - 1]]; for (const v of r) q.push(q[q.length - 1] + v); r = q } return r[0] } },
  stirling2: { n: [2, 2], doc: 'Ways to split n things into k groups', eg: 'stirling2(5, 2)', f: (n, k) => stirling(n, k, true) },
  stirling1: { n: [2, 2], doc: 'Arrangements of n things with k cycles', eg: 'stirling1(5, 2)', f: (n, k) => stirling(n, k, false) },
  partn: { n: [1, 1], doc: 'Partitions: ways to write n as a sum, without order', eg: 'partn(100)', f: n => { const N = up('partn', 0n, 20000n, n); return partitions(N)[N] } },
  derange: { n: [1, 1], doc: 'Arrangements of n things in which nothing keeps its place', eg: 'derange(5)', f: n => { let a = 1n; for (let i = 1n, m = BigInt(up('derange', 0n, 5000n, n)); i <= m; i++) a = i * a + (i % 2n ? -1n : 1n); return a } },
}
