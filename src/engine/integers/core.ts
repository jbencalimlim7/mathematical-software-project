import { MathError } from '../errors'
import { babs, bgcd, factorInt, isPrime, isqrt, modpow, Q, Q0, Q1 } from '../rational'

/** Whole-number algorithms on BigInt. They know nothing of the page or of expressions. */
export const mod = (a: bigint, n: bigint) => { const r = a % n; return r < 0n ? r + n : r }
export interface Division { a: bigint; b: bigint; q: bigint; r: bigint }
/** The divisions of the Euclidean algorithm. */
export function euclid(a: bigint, b: bigint): Division[] {
  const out: Division[] = []
  a = babs(a); b = babs(b)
  while (b) { out.push({ a, b, q: a / b, r: a % b }); [a, b] = [b, a % b] }
  return out
}
/** g = a x + b y, with every row of the table: r, q, x, y. */
export function bezout(a: bigint, b: bigint): { g: bigint; x: bigint; y: bigint; rows: [bigint, bigint | null, bigint, bigint][] } {
  let [r0, r1, x0, x1, y0, y1] = [a, b, 1n, 0n, 0n, 1n]
  const rows: [bigint, bigint | null, bigint, bigint][] = [[r0, null, x0, y0], [r1, null, x1, y1]]
  while (r1) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [x0, x1] = [x1, x0 - q * x1]; [y0, y1] = [y1, y0 - q * y1]; rows.push([r1, q, x1, y1]) }
  return r0 < 0n ? { g: -r0, x: -x0, y: -y0, rows } : { g: r0, x: x0, y: y0, rows }
}
export function inverse(a: bigint, n: bigint): bigint | null { const { g, x } = bezout(mod(a, n), n); return g === 1n ? mod(x, n) : null }

export type Factors = [bigint, number][]
export function factorsOf(n: bigint, budget = 200000): Factors {
  const { factors, complete } = factorInt(n, budget)
  if (!complete) throw new MathError('This number has large prime factors that could not be found in a reasonable time', 'limit')
  return [...factors]
}
export const phiOf = (f: Factors) => f.reduce((r, [p, k]) => r * (p - 1n) * p ** BigInt(k - 1), 1n)
export const tauOf = (f: Factors) => f.reduce((r, [, k]) => r * BigInt(k + 1), 1n)
export const sigmaOf = (f: Factors, s = 1) => f.reduce((r, [p, k]) => { let t = 0n; for (let i = 0; i <= k; i++) t += p ** BigInt(i * s); return r * t }, 1n)
export const muOf = (f: Factors) => (f.some(([, k]) => k > 1) ? 0 : f.length % 2 ? -1 : 1)
export const omegaOf = (f: Factors) => f.reduce((s, [, k]) => s + k, 0)
export const lcm = (a: bigint, b: bigint) => (a && b ? babs(a / bgcd(a, b) * b) : 0n)
/** The smallest e with a^e = 1 for every a that has no common divisor with n. */
export const carmichaelOf = (f: Factors) => f.reduce((r, [p, k]) => lcm(r, p === 2n && k > 2 ? 2n ** BigInt(k - 2) : (p - 1n) * p ** BigInt(k - 1)), 1n)
export function divisorsOf(f: Factors): bigint[] { let d = [1n]; for (const [p, k] of f) d = d.flatMap(x => Array.from({ length: k + 1 }, (_, i) => x * p ** BigInt(i))); return d.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)) }
/** The smallest e > 0 with a^e = 1 modulo n. Null when a and n have a common divisor. */
export function orderOf(a: bigint, n: bigint): bigint | null {
  if (n === 1n) return 1n
  if (bgcd(a, n) !== 1n) return null
  let e = carmichaelOf(factorsOf(n))
  for (const [p] of factorsOf(e)) while (e % p === 0n && modpow(mod(a, n), e / p, n) === 1n) e /= p
  return e
}
export function primitiveRoot(n: bigint): bigint | null {
  if (n === 1n || n === 2n) return 1n
  if (n === 4n) return 3n
  const f = factorsOf(n), odd = f.filter(([p]) => p !== 2n)
  if (odd.length !== 1 || (f.length > 1 && f[0][1] > 1)) return null
  const phi = phiOf(f), q = factorsOf(phi).map(([p]) => p)
  for (let g = 2n; g < n; g++) if (bgcd(g, n) === 1n && q.every(p => modpow(g, phi / p, n) !== 1n)) return g
  return null
}

/** Primes up to n, by the sieve of Eratosthenes. */
export function sieve(n: number): number[] {
  const no = new Uint8Array(n + 1), out: number[] = []
  for (let p = 2; p <= n; p++) { if (no[p]) continue; out.push(p); for (let k = p * p; k <= n; k += p) no[k] = 1 }
  return out
}
/** The smallest prime factor of every number up to n. */
export function spf(n: number): Int32Array { const s = new Int32Array(n + 1); for (let p = 2; p <= n; p++) if (!s[p]) for (let k = p; k <= n; k += p) if (!s[k]) s[k] = p; return s }
export function fromSpf(n: number, s: Int32Array): Factors { const f: Factors = []; while (n > 1) { const p = s[n]; let k = 0; while (n % p === 0) { n /= p; k++ } f.push([BigInt(p), k]) } return f }
/** Primes in [a, b], where the numbers can be large and the range is short. */
export function primesIn(a: bigint, b: bigint): bigint[] {
  if (b < 2n) return []
  const lo = a < 2n ? 2n : a, size = Number(b - lo) + 1, no = new Uint8Array(size), root = isqrt(b), top = root > 2000000n ? 2000000 : Number(root), out: bigint[] = []
  for (const q of sieve(top)) { const p = BigInt(q); let s = ((lo + p - 1n) / p) * p; if (s < p * p) s = p * p; for (let k = Number(s - lo); k < size; k += q) no[k] = 1 }
  for (let i = 0; i < size; i++) if (!no[i] && (root <= 2000000n || isPrime(lo + BigInt(i)))) out.push(lo + BigInt(i))
  return out
}
export function nextPrime(n: bigint, by: 1n | -1n = 1n): bigint | null { let k = n + by; if (by < 0n && k < 2n) return null; if (k < 2n) return 2n; while (!isPrime(k)) { k += by; if (k < 2n) return null } return k }

/** Below this number the test of Miller and Rabin with the first twelve primes is a proof (Sorenson and Webster, 2015). */
export const SURE = 318665857834031151167461n
export interface Verdict { prime: boolean; proved: boolean; how: string; factor?: bigint }
/** A decision with its reason. Large primes are proved by Pocklington's theorem when enough of n - 1 can be factored. */
export function primality(n: bigint, depth = 0): Verdict {
  if (n < 2n) return { prime: false, proved: true, how: 'Primes start at 2.' }
  for (let p = 2n; p < 2000n && p * p <= n; p++) if (n % p === 0n) return { prime: false, proved: true, how: `It is divisible by ${p}.`, factor: p }
  if (n < 4000000n) return { prime: true, proved: true, how: 'No prime up to its square root divides it.' }
  if (!isPrime(n)) return { prime: false, proved: true, how: 'It fails the test of Miller and Rabin, which no prime can fail.' }
  if (n < SURE) return { prime: true, proved: true, how: 'It passes the test of Miller and Rabin for the first twelve primes. For numbers of this size, that is a proof.' }
  const e = n + 1n
  if ((e & n) === 0n) { const p = e.toString(2).length - 1; if (p <= 5000 && isPrime(BigInt(p))) { let s = 4n; for (let i = 0; i < p - 2; i++) s = mod(s * s - 2n, n); return { prime: s === 0n, proved: true, how: `The test of Lucas and Lehmer for 2^${p} − 1 ends with ${s === 0n ? '0' : 'a number other than 0'}.` } } }
  if (depth < 6) {
    const { factors } = factorInt(n - 1n, 30000)
    let F = 1n
    const used: bigint[] = []
    for (const [p, k] of [...factors].reverse()) { if (F * F > n) break; if (!(p < SURE || (isPrime(p) && primality(p, depth + 1).proved))) continue; used.push(p); F *= p ** BigInt(k) }
    if (F * F > n && used.every(p => { for (let a = 2n; a < 200n; a++) if (modpow(a, n - 1n, n) === 1n && bgcd(modpow(a, (n - 1n) / p, n) - 1n, n) === 1n) return true; return false })) return { prime: true, proved: true, how: `Pocklington's theorem proves it: the primes ${used.map(String).map(t => (t.length > 24 ? `${t.slice(0, 10)}…` : t)).join(', ')} of n − 1 are enough.` }
  }
  return { prime: true, proved: false, how: 'It passes the test of Miller and Rabin twelve times. No composite number is known to do that by accident, but this is not a proof.' }
}

/** Solutions of p(x) = 0 modulo m, with integer coefficients from the constant term up. Uses prime powers and puts them together. */
export function polyRootsMod(c: bigint[], m: bigint, most = 5000): bigint[] {
  const at = (x: bigint, n: bigint) => c.reduceRight((s, a) => mod(s * x + a, n), 0n)
  let all: bigint[] = [0n], M = 1n
  for (const [p, k] of m === 1n ? [] : factorsOf(m)) {
    let roots: bigint[] = []
    const d = c.map(a => mod(a, p))
    while (d.length > 1 && !d[d.length - 1]) d.pop()
    if (d.length === 1 && d[0]) return []
    if (d.length === 2) roots = [mod(-d[0] * inverse(d[1], p)!, p)]
    else if (d.length === 3 && p > 2n) { const D = mod(d[1] * d[1] - 4n * d[0] * d[2], p), s = sqrtMod(D, p); if (s === null) return []; const h = inverse(2n * d[2], p)!; roots = [...new Set([mod((-d[1] + s) * h, p), mod((-d[1] - s) * h, p)])] }
    else { if (p > 2000000n) throw new MathError('This congruence needs a smaller prime modulus. Powers above 2 are searched one number at a time.', 'limit'); for (let x = 0n; x < p; x++) if (!at(x, p)) roots.push(x) }
    let q = p
    for (let i = 1; i < k; i++) { const nq = q * p, next: bigint[] = []; if (BigInt(roots.length) * p > 4000000n) throw new MathError('This congruence has too many solutions to list', 'limit'); for (const r of roots) for (let t = 0n; t < p; t++) if (!at(r + t * q, nq)) next.push(r + t * q); roots = next; q = nq }
    if (!roots.length) return []
    if (all.length * roots.length > most) throw new MathError('This congruence has too many solutions to list', 'limit')
    const u = inverse(M, q)!
    all = all.flatMap(a => roots.map(r => a + M * mod((r - a) * u, q)))
    M *= q
  }
  return all.sort((a, b) => (a < b ? -1 : 1))
}
/** The Jacobi symbol (a/n) for an odd n > 0, with the rules that were used. */
export function jacobi(a: bigint, n: bigint): { v: number; steps: string[] } {
  const steps: string[] = []
  let s = 1
  const show = (x: bigint, y: bigint, v = s) => `${v < 0 ? '−' : ''}(${x}/${y})`
  a = mod(a, n)
  steps.push(`${show(a, n)}|Take the remainder of the top`)
  while (a) {
    let t = 0
    while (!(a & 1n)) { a >>= 1n; t++ }
    if (t) { const r = n & 7n, turn = t % 2 === 1 && (r === 3n || r === 5n); if (turn) s = -s; steps.push(`${show(a, n)}|Take out ${t > 1 ? `2^${t}` : '2'}: the bottom is ${r} modulo 8, so the sign ${turn ? 'changes' : 'stays'}`) }
    if (a === 1n) break
    const turn = (a & 3n) === 3n && (n & 3n) === 3n
    if (turn) s = -s
    ;[a, n] = [n, a]
    steps.push(`${show(a, n)}|Reciprocity: ${turn ? 'both are 3 modulo 4, so the sign changes' : 'at least one is 1 modulo 4, so the sign stays'}`)
    a = mod(a, n)
    steps.push(`${show(a, n)}|Take the remainder of the top`)
  }
  return { v: a === 1n || n === 1n ? s : 0, steps }
}
/** A square root of a modulo an odd prime p (Tonelli and Shanks), or null. */
export function sqrtMod(a: bigint, p: bigint): bigint | null {
  a = mod(a, p)
  if (p === 2n || !a) return a
  if (modpow(a, (p - 1n) / 2n, p) !== 1n) return null
  if (p % 4n === 3n) return modpow(a, (p + 1n) / 4n, p)
  let q = p - 1n, s = 0, z = 2n
  while (!(q & 1n)) { q >>= 1n; s++ }
  while (modpow(z, (p - 1n) / 2n, p) !== p - 1n) z++
  let m = s, c = modpow(z, q, p), t = modpow(a, q, p), r = modpow(a, (q + 1n) / 2n, p)
  while (t !== 1n) { let i = 0, u = t; while (u !== 1n) { u = (u * u) % p; i++ } let b = c; for (let j = 0; j < m - i - 1; j++) b = (b * b) % p; m = i; c = (b * b) % p; t = (t * c) % p; r = (r * b) % p }
  return r
}
/** Puts x = r (mod m) and x = s (mod n) together, also when m and n have a common divisor. */
export function crt(r: bigint, m: bigint, s: bigint, n: bigint): [bigint, bigint] | null {
  const { g, x } = bezout(m, n)
  if ((s - r) % g) return null
  const L = m / g * n
  return [mod(r + m * mod((s - r) / g * x, n / g), L), L]
}

/** The continued fraction of (P + sqrt(D)) / S, until it repeats. */
export function surd(P: bigint, D: bigint, S: bigint, most = 20000): { a: bigint[]; from: number } {
  if (!S) throw new MathError('Division by zero')
  if ((D - P * P) % S) { const k = babs(S); P *= k; D *= k * k; S *= k }
  const root = isqrt(D), seen = new Map<string, number>(), a: bigint[] = []
  for (let i = 0; i < most; i++) {
    const k = `${P},${S}`, old = seen.get(k)
    if (old !== undefined) return { a, from: old }
    seen.set(k, i)
    const t = P + root + (S < 0n ? 1n : 0n), q = new Q(t, S).floor()
    a.push(q); P = q * S - P; S = (D - P * P) / S
  }
  return { a, from: -1 }
}
export const cfOf = (q: Q): bigint[] => { let n = q.n, d = q.d; const a: bigint[] = []; while (d) { const f = new Q(n, d).floor(); a.push(f); [n, d] = [d, n - f * d] } return a }
export function convergents(a: bigint[]): Q[] { let [p0, p1, q0, q1] = [0n, 1n, 1n, 0n]; return a.map(t => { [p0, p1] = [p1, t * p1 + p0]; [q0, q1] = [q1, t * q1 + q0]; return new Q(p1, q1) }) }
/** The smallest solution of x^2 - D y^2 = 1, and of = -1 when there is one. */
export function pell(D: bigint): { one: [bigint, bigint]; minus: [bigint, bigint] | null; period: number } {
  const { a, from } = surd(0n, D, 1n), L = a.length - from
  if (from !== 1) throw new MathError('This period is too long to follow', 'limit')
  const c = convergents(a.slice(0, L))[L - 1], v = [c.n, c.d] as [bigint, bigint]
  return L % 2 ? { minus: v, one: [v[0] * v[0] + D * v[1] * v[1], 2n * v[0] * v[1]], period: L } : { one: v, minus: null, period: L }
}

/** Numbers of partitions p(0) to p(n), by Euler's pentagonal numbers. */
export function partitions(n: number): bigint[] {
  const p = [1n]
  for (let m = 1; m <= n; m++) { let s = 0n; for (let k = 1; ; k++) { const g = (k * (3 * k - 1)) / 2; if (g > m) break; const t = p[m - g] + (m - g - k >= 0 ? p[m - g - k] : 0n); s += k % 2 ? t : -t } p.push(s) }
  return p
}
/** Bernoulli numbers B(0) to B(n), with B(1) = -1/2. */
export function bernoulli(n: number): Q[] {
  const B: Q[] = []
  for (let m = 0; m <= n; m++) { if (m > 1 && m % 2) { B.push(Q0); continue } let s = Q0, c = 1n; for (let k = 0; k < m; k++) { s = s.add(new Q(c).mul(B[k])); c = (c * BigInt(m + 1 - k)) / BigInt(k + 1) } B.push(m ? s.neg().div(Q.of(m + 1)) : Q1) }
  return B
}

/** All whole-number solutions of A x = b: one solution and a basis of the solutions of A x = 0. Null when there are none. */
export function wholeSystem(A: bigint[][], b: bigint[]): { x: bigint[]; basis: bigint[][]; bad?: undefined } | { bad: string } {
  const m = A.length, n = A[0].length, M = A.map(r => [...r]), U = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1n : 0n)))
  // Column operations turn A into lower staircase form H = A U
  const op = (f: (r: bigint[]) => void) => { M.forEach(f); U.forEach(f) }
  let c = 0
  const lead: number[] = Array(m).fill(-1)
  for (let i = 0; i < m && c < n; i++) {
    for (;;) {
      let p = -1
      for (let j = c; j < n; j++) if (M[i][j] && (p < 0 || babs(M[i][j]) < babs(M[i][p]))) p = j
      if (p < 0) break
      if (p !== c) op(r => { [r[c], r[p]] = [r[p], r[c]] })
      let more = false
      for (let j = c + 1; j < n; j++) if (M[i][j]) { const q = M[i][j] / M[i][c]; op(r => { r[j] -= q * r[c] }); if (M[i][j]) more = true }
      if (!more) { if (M[i][c] < 0n) op(r => { r[c] = -r[c] }); lead[i] = c++; break }
    }
  }
  const y = Array<bigint>(n).fill(0n)
  for (let i = 0; i < m; i++) {
    let s = b[i]
    for (let j = 0; j < c; j++) if (j !== lead[i]) s -= M[i][j] * y[j]
    if (lead[i] < 0) { if (s) return { bad: 'The equations contradict each other.' }; continue }
    const g = M[i][lead[i]]
    if (s % g) return { bad: m === 1 ? `Every value of the left side is a multiple of ${g}, and ${b[i]} is not.` : `After the equations are combined, a multiple of ${g} would have to be ${s}.` }
    y[lead[i]] = s / g
  }
  const x = U.map(r => r.reduce<bigint>((s, u, j) => s + u * y[j], 0n)), basis = Array.from({ length: n - c }, (_, k) => U.map(r => r[c + k])).map(v => ((v.find(t => t) ?? 1n) < 0n ? v.map(t => -t) : v))
  // A solution close to zero is easier to read
  for (const v of basis) { const d = v.reduce((s, t) => s + t * t, 0n), k = v.reduce((s, t, i) => s + t * x[i], 0n), q = new Q(2n * k + d, 2n * d).floor(); v.forEach((t, i) => { x[i] -= q * t }) }
  return { x, basis }
}
export const choose = (n: number, k: number) => { if (k < 0 || k > n) return 0n; let r = 1n; for (let i = 0; i < Math.min(k, n - k); i++) r = (r * BigInt(n - i)) / BigInt(i + 1); return r }
