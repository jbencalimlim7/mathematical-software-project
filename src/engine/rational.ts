import { MathError } from './errors'

export const babs = (a: bigint) => (a < 0n ? -a : a)
export function bgcd(a: bigint, b: bigint): bigint {
  a = babs(a); b = babs(b)
  while (b) [a, b] = [b, a % b]
  return a
}
export const bitLen = (a: bigint) => babs(a).toString(16).length * 4

/** Exact rational number, always in lowest terms with a positive denominator. */
export class Q {
  readonly n: bigint
  readonly d: bigint
  constructor(n: bigint, d: bigint = 1n) {
    if (d === 0n) throw new MathError('Division by zero')
    if (d < 0n) { n = -n; d = -d }
    const g = d === 1n ? 1n : bgcd(n, d)
    this.n = g > 1n ? n / g : n
    this.d = g > 1n ? d / g : d
  }
  static of(n: number | bigint, d: number | bigint = 1) { return new Q(BigInt(n), BigInt(d)) }
  /** Parses "12", "-3.25" or "1.5e-3" exactly. */
  static parse(s: string): Q {
    const m = /^([+-]?)(\d*)\.?(\d*)(?:[eE]([+-]?\d+))?$/.exec(s)
    if (!m) throw new MathError(`"${s}" is not a number`, 'syntax')
    const exp = Number(m[4] ?? 0) - m[3].length
    if (Math.abs(exp) > 20000) throw new MathError('This exponent is too large to store exactly', 'limit')
    let n = BigInt((m[2] + m[3]) || '0')
    if (m[1] === '-') n = -n
    return exp >= 0 ? new Q(n * 10n ** BigInt(exp)) : new Q(n, 10n ** BigInt(-exp))
  }
  add(o: Q) { return new Q(this.n * o.d + o.n * this.d, this.d * o.d) }
  sub(o: Q) { return new Q(this.n * o.d - o.n * this.d, this.d * o.d) }
  mul(o: Q) { return new Q(this.n * o.n, this.d * o.d) }
  div(o: Q) { return new Q(this.n * o.d, this.d * o.n) }
  neg() { return new Q(-this.n, this.d) }
  inv() { return new Q(this.d, this.n) }
  abs() { return this.n < 0n ? this.neg() : this }
  pow(k: number): Q {
    if (k < 0) return this.inv().pow(-k)
    return new Q(this.n ** BigInt(k), this.d ** BigInt(k))
  }
  cmp(o: Q) { const a = this.n * o.d, b = o.n * this.d; return a < b ? -1 : a > b ? 1 : 0 }
  eq(o: Q) { return this.n === o.n && this.d === o.d }
  sign() { return this.n < 0n ? -1 : this.n > 0n ? 1 : 0 }
  isInt() { return this.d === 1n }
  isZero() { return this.n === 0n }
  isOne() { return this.n === 1n && this.d === 1n }
  floor(): bigint { const q = this.n / this.d; return this.n < 0n && this.n % this.d !== 0n ? q - 1n : q }
  toNumber(): number {
    const a = Number(this.n), b = Number(this.d)
    if (Number.isFinite(a) && Number.isFinite(b)) return a / b
    const shift = BigInt(Math.max(bitLen(this.n), bitLen(this.d)) - 1000)
    return Number(this.n >> shift) / Number(this.d >> shift)
  }
  toString() { return this.d === 1n ? `${this.n}` : `${this.n}/${this.d}` }
}
export const Q0 = Q.of(0), Q1 = Q.of(1)

/** Integer square root (floor). */
export function isqrt(n: bigint): bigint {
  if (n < 2n) return n
  let x = 1n << BigInt((bitLen(n) >> 1) + 1)
  for (;;) { const y = (x + n / x) >> 1n; if (y >= x) return x; x = y }
}

export function modpow(b: bigint, e: bigint, m: bigint) {
  let r = 1n; b %= m
  while (e > 0n) { if (e & 1n) r = (r * b) % m; b = (b * b) % m; e >>= 1n }
  return r
}
const WITNESSES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n]
/** Miller-Rabin. Proven for n < 3.3e24; a strong probable-prime test beyond that. */
export function isPrime(n: bigint): boolean {
  if (n < 2n) return false
  for (const p of WITNESSES) { if (n === p) return true; if (n % p === 0n) return false }
  let d = n - 1n, s = 0
  while (!(d & 1n)) { d >>= 1n; s++ }
  next: for (const a of WITNESSES) {
    let x = modpow(a, d, n)
    if (x === 1n || x === n - 1n) continue
    for (let i = 1; i < s; i++) { x = (x * x) % n; if (x === n - 1n) continue next }
    return false
  }
  return true
}
function rho(n: bigint, budget: number): bigint | null {
  if (n % 2n === 0n) return 2n
  for (let c = 1n; c < 6n; c++) {
    let x = 2n, y = 2n, d = 1n, steps = 0
    while (d === 1n) {
      let prod = 1n
      const xs = x, ys = y
      for (let i = 0; i < 64; i++) {
        x = (x * x + c) % n; y = (y * y + c) % n; y = (y * y + c) % n
        prod = (prod * babs(x - y)) % n
      }
      d = bgcd(prod, n)
      if (d === n) {
        x = xs; y = ys; d = 1n
        while (d === 1n) { x = (x * x + c) % n; y = (y * y + c) % n; y = (y * y + c) % n; d = bgcd(babs(x - y), n) }
      }
      if ((steps += 64) > budget) return null
    }
    if (d !== n) return d
  }
  return null
}
/** Prime factorisation of |n|. `complete` is false when a composite cofactor was left alone. */
export function factorInt(n: bigint, budget = 200000): { factors: Map<bigint, number>; complete: boolean } {
  n = babs(n)
  const factors = new Map<bigint, number>()
  let complete = true
  const put = (p: bigint, k = 1) => factors.set(p, (factors.get(p) ?? 0) + k)
  for (let p = 2n; p < 1000n && p * p <= n; p += p === 2n ? 1n : 2n) while (n % p === 0n) { put(p); n /= p }
  const stack = n > 1n ? [n] : []
  while (stack.length) {
    const m = stack.pop()!
    if (m < 1000000n || isPrime(m)) { put(m); continue }
    const r = isqrt(m)
    if (r * r === m) { stack.push(r, r); continue }
    const d = rho(m, budget)
    if (d) stack.push(d, m / d)
    else { put(m); complete = false }
  }
  return { factors: new Map([...factors].sort((a, b) => (a[0] < b[0] ? -1 : 1))), complete }
}
