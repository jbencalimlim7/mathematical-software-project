import { Decimal } from 'decimal.js'
import { MathError } from './errors'
import { Q, bgcd } from './rational'

/** The engine's own Decimal constructor, so its precision never leaks to or from other code. */
export const D = Decimal.clone({ precision: 40, maxE: 9e15, minE: -9e15, toExpPos: 9e15, toExpNeg: -9e15, modulo: Decimal.EUCLID })
export type Dec = Decimal
export const prec = () => D.precision
export function withPrec<T>(p: number, f: () => T): T {
  const old = D.precision
  D.set({ precision: Math.max(5, Math.ceil(p)) })
  try { return f() } finally { D.set({ precision: old }) }
}
const memo = new Map<string, Dec>()
function cached(name: string, f: () => Dec): Dec {
  const k = `${name}:${D.precision}`
  let v = memo.get(k)
  if (!v) { v = f(); memo.set(k, v) }
  return v
}

/** Complex number with arbitrary-precision parts. */
export class C {
  constructor(readonly re: Dec, readonly im: Dec = new D(0)) {}
  static of(re: Decimal.Value, im: Decimal.Value = 0) { return new C(new D(re), new D(im)) }
  isReal() { return this.im.isZero() }
  isZero() { return this.re.isZero() && this.im.isZero() }
  add(o: C) { return new C(this.re.plus(o.re), this.im.plus(o.im)) }
  sub(o: C) { return new C(this.re.minus(o.re), this.im.minus(o.im)) }
  neg() { return new C(this.re.neg(), this.im.neg()) }
  mul(o: C) {
    if (this.isReal() && o.isReal()) return new C(this.re.times(o.re))
    return new C(this.re.times(o.re).minus(this.im.times(o.im)), this.re.times(o.im).plus(this.im.times(o.re)))
  }
  div(o: C) {
    if (o.isZero()) throw new MathError('Division by zero')
    if (o.isReal()) return new C(this.re.div(o.re), this.im.div(o.re))
    const m = o.re.times(o.re).plus(o.im.times(o.im))
    return new C(this.re.times(o.re).plus(this.im.times(o.im)).div(m), this.im.times(o.re).minus(this.re.times(o.im)).div(m))
  }
  abs(): Dec { return this.isReal() ? this.re.abs() : D.hypot(this.re, this.im) }
  arg(): Dec { return D.atan2(this.im, this.re) }
  conj() { return new C(this.re, this.im.neg()) }
}
const c = C.of
export const cOne = () => c(1), cI = () => c(0, 1)
const scale = (z: C, k: Decimal.Value) => new C(z.re.times(k), z.im.times(k))

const sinD = (x: Dec) => x.sin(), cosD = (x: Dec) => x.cos()
/** Raises the working precision so that reducing a large argument mod pi keeps its digits. */
function reduced(x: Dec, f: (x: Dec) => Dec): Dec {
  if (x.e < 3) return f(x)
  if (x.e > 2000) throw new MathError('This angle is too large to evaluate', 'limit')
  return withPrec(D.precision + x.e + 5, () => f(new D(x).mod(cPi().times(2)))).plus(0)
}
export const cPi = () => cached('pi', () => D.acos(-1))
export const cE = () => cached('e', () => D.exp(1))

/** Fixed-point helpers for constants without a closed form in decimal.js. */
function fixed(name: string, f: (one: bigint, digits: number) => bigint): Dec {
  return cached(name, () => {
    const digits = D.precision + 10
    return new D(f(10n ** BigInt(digits), digits).toString()).div(new D(10).pow(digits))
  })
}
/** Brent-McMillan. */
export const cEulerGamma = () => fixed('gamma', (one, digits) => {
  const n = BigInt(Math.ceil((digits * Math.LN10) / 4) + 2)
  let a = 0n, b = one, u = 0n, v = one
  for (let k = 1n; b > 0n || a !== 0n; k++) {
    b = (b * n * n) / (k * k)
    a = ((a * n * n) / k + b) / k
    u += a; v += b
    if (b === 0n && (a === 0n || a === -1n)) break
  }
  const ln = withPrec(digits + 10, () => new D(n.toString()).ln().times(new D(10).pow(digits)).round())
  return (u * one) / v - BigInt(ln.toFixed(0))
})
export const cApery = () => fixed('apery', one => {
  let s = 0n, binom = 2n
  for (let k = 1n; ; k++) {
    const t = one / (k * k * k * binom)
    if (!t) break
    s += k % 2n ? t : -t
    binom = (binom * (2n * k + 1n) * 2n) / (k + 1n)
  }
  return (s * 5n) / 2n
})
export const cCatalan = () => fixed('catalan', (one, digits) => {
  let s = 0n, binom = 1n
  for (let k = 0n; ; k++) {
    const t = one / ((2n * k + 1n) ** 2n * binom)
    if (!t) break
    s += t
    binom = (binom * (2n * k + 1n) * 2n) / (k + 1n)
  }
  const head = withPrec(digits + 10, () => cPi().div(8).times(new D(3).sqrt().plus(2).ln()).times(new D(10).pow(digits)).round())
  return BigInt(head.toFixed(0)) + (3n * s) / 8n
})
export const cPhi = () => cached('phi', () => new D(5).sqrt().plus(1).div(2))

export function cexp(z: C): C {
  const m = z.re.exp()
  if (!m.isFinite()) throw new MathError('The result is too large', 'limit')
  return z.isReal() ? new C(m) : new C(m.times(reduced(z.im, cosD)), m.times(reduced(z.im, sinD)))
}
export function cln(z: C): C {
  if (z.isZero()) throw new MathError('The logarithm of 0 is undefined')
  return z.isReal() && z.re.gt(0) ? new C(z.re.ln()) : new C(z.abs().ln(), z.arg())
}
export function csqrt(z: C): C {
  if (z.isReal()) return z.re.gte(0) ? new C(z.re.sqrt()) : new C(new D(0), z.re.neg().sqrt())
  const m = z.abs(), a = m.plus(z.re).div(2).sqrt(), b = m.minus(z.re).div(2).sqrt()
  return new C(a, z.im.lt(0) ? b.neg() : b)
}
export function cpow(z: C, w: C): C {
  if (w.isZero()) { if (z.isZero()) throw new MathError('0^0 is undefined'); return c(1) }
  if (z.isZero()) { if (w.re.gt(0)) return c(0); throw new MathError('Division by zero') }
  if (w.isReal()) {
    if (w.re.eq(0.5)) return csqrt(z)
    if (z.isReal() && (z.re.gt(0) || w.re.isInteger())) {
      const r = z.re.pow(w.re)
      if (!r.isFinite()) throw new MathError('The result is too large', 'limit')
      return new C(r)
    }
    if (w.re.isInteger() && w.re.abs().lte(4096)) {
      let n = w.re.abs().toNumber(), r = c(1), b = z
      while (n) { if (n & 1) r = r.mul(b); b = b.mul(b); n >>= 1 }
      return w.re.lt(0) ? c(1).div(r) : r
    }
  }
  return cexp(w.mul(cln(z)))
}
export const csin = (z: C) => z.isReal() ? new C(reduced(z.re, sinD))
  : new C(reduced(z.re, sinD).times(z.im.cosh()), reduced(z.re, cosD).times(z.im.sinh()))
export const ccos = (z: C) => z.isReal() ? new C(reduced(z.re, cosD))
  : new C(reduced(z.re, cosD).times(z.im.cosh()), reduced(z.re, sinD).times(z.im.sinh()).neg())
export const csinh = (z: C) => z.isReal() ? new C(z.re.sinh())
  : new C(z.re.sinh().times(reduced(z.im, cosD)), z.re.cosh().times(reduced(z.im, sinD)))
export const ccosh = (z: C) => z.isReal() ? new C(z.re.cosh())
  : new C(z.re.cosh().times(reduced(z.im, cosD)), z.re.sinh().times(reduced(z.im, sinD)))
export function casin(z: C): C {
  if (z.isReal() && z.re.abs().lte(1)) return new C(z.re.asin())
  const w = cln(cI().mul(z).add(csqrt(c(1).sub(z.mul(z)))))
  return new C(w.im, w.re.neg())
}
export const cacos = (z: C) => z.isReal() && z.re.abs().lte(1) ? new C(z.re.acos()) : new C(cPi().div(2)).sub(casin(z))
export function catan(z: C): C {
  if (z.isReal()) return new C(z.re.atan())
  const iz = cI().mul(z)
  return scale(cI(), 0.5).mul(cln(c(1).sub(iz)).sub(cln(c(1).add(iz))))
}
export const casinh = (z: C) => z.isReal() ? new C(z.re.asinh()) : cln(z.add(csqrt(z.mul(z).add(c(1)))))
export const cacosh = (z: C) => cln(z.add(csqrt(z.add(c(1))).mul(csqrt(z.sub(c(1))))))
export const catanh = (z: C) => scale(cln(c(1).add(z)).sub(cln(c(1).sub(z))), 0.5)

const bern: Q[] = []
/** B_2, B_4, ... as exact rationals. */
function bernoulli2(k: number): Q {
  // Akiyama-Tanigawa would be cubic in digits; use tangent numbers, which stay integral.
  if (bern.length < k) {
    const n = Math.max(k, 40), T: bigint[] = [0n, 1n]
    for (let i = 2; i <= n; i++) T[i] = BigInt(i - 1) * T[i - 1]
    for (let i = 2; i <= n; i++) for (let j = i; j <= n; j++) T[j] = BigInt(j - i) * T[j - 1] + BigInt(j - i + 2) * T[j]
    bern.length = 0
    for (let i = 1; i <= n; i++) {
      const p = 4n ** BigInt(i), v = new Q(BigInt(2 * i) * T[i], p * (p - 1n))
      bern.push(i % 2 ? v : v.neg())
    }
  }
  return bern[k - 1]
}
/** ln(gamma(z)) for Re z >= 1/2, by Stirling's series after an upward shift. */
export function clgamma(z: C): C {
  const p = D.precision, N = Math.ceil(p * 0.7) + 5
  let shift = c(1)
  while (z.re.lt(N)) { shift = shift.mul(z); z = z.add(c(1)) }
  let s = z.sub(c(0.5)).mul(cln(z)).sub(z).add(new C(cPi().times(2).ln().div(2)))
  const z2 = z.mul(z)
  let zp = z
  for (let k = 1; k <= Math.ceil(p * 0.6) + 5; k++) {
    const b = bernoulli2(k)
    const t = new C(new D(b.n.toString()).div(new D(b.d.toString())).div(2 * k * (2 * k - 1))).div(zp)
    s = s.add(t)
    if (t.abs().lt(new D(10).pow(-p - 3))) break
    zp = zp.mul(z2)
  }
  return s.sub(cln(shift))
}
export function cgamma(z: C): C {
  if (z.isReal() && z.re.isInteger()) {
    if (z.re.lte(0)) throw new MathError('The gamma function has poles at 0, -1, -2, ...')
    if (z.re.lte(2000)) { let r = new D(1); for (let k = 2, n = z.re.toNumber(); k < n; k++) r = r.times(k); return new C(r) }
  }
  if (z.re.lt(0.5)) {
    const pi = new C(cPi())
    return pi.div(csin(pi.mul(z)).mul(cgamma(c(1).sub(z))))
  }
  const r = cexp(clgamma(z))
  return z.isReal() ? new C(r.re) : r
}
/** Regularised lower incomplete gamma P(a, x) for real arguments. */
export function gammaP(a: Dec, x: Dec): Dec {
  if (x.lte(0)) return new D(0)
  const eps = new D(10).pow(-D.precision)
  const front = a.times(x.ln()).minus(x).minus(clgamma(new C(a)).re).exp()
  if (x.lt(a.plus(1))) {
    let t = new D(1).div(a), s = t
    for (let n = 1; n < 100000; n++) { t = t.times(x).div(a.plus(n)); s = s.plus(t); if (t.lt(s.times(eps))) break }
    return s.times(front)
  }
  // Lentz continued fraction for Q(a, x)
  const tiny = new D('1e-1000')
  let b = x.plus(1).minus(a), cc = new D(1).div(tiny), d = new D(1).div(b), h = d
  for (let i = 1; i < 100000; i++) {
    const an = a.minus(i).times(i)
    b = b.plus(2)
    d = an.times(d).plus(b); if (d.isZero()) d = tiny
    cc = b.plus(an.div(cc)); if (cc.isZero()) cc = tiny
    d = new D(1).div(d)
    const del = d.times(cc)
    h = h.times(del)
    if (del.minus(1).abs().lt(eps)) break
  }
  return new D(1).minus(front.times(h))
}
export function cerfc(z: C): C {
  if (z.isReal() && z.re.gt(6)) {
    const x = z.re, n = Math.ceil((D.precision * D.precision * 0.7) / Math.min(1e6, x.times(x).toNumber())) + 25
    let f = x
    for (let k = n; k > 0; k--) f = x.plus(new D(k).div(2).div(f))
    return new C(x.times(x).neg().exp().div(cPi().sqrt()).div(f))
  }
  return c(1).sub(cerf(z))
}
export function cerf(z: C): C {
  if (z.isZero()) return z
  if (z.isReal() && z.re.lt(0)) return cerf(z.neg()).neg()
  if (z.isReal() && z.re.gt(6)) return c(1).sub(cerfc(z))
  if (z.abs().gt(60)) throw new MathError('erf is not available for complex values this large', 'limit')
  const z2 = scale(z.mul(z), 2)
  let t = z, s = z
  for (let n = 1; n < 100000; n++) {
    t = scale(t.mul(z2), new D(1).div(2 * n + 1)); s = s.add(t)
    if (t.abs().lt(s.abs().times(new D(10).pow(-D.precision - 2)))) break
  }
  return scale(s.mul(cexp(z.mul(z).neg())), new D(2).div(cPi().sqrt()))
}

export const qToDec = (q: Q): Dec => (q.d === 1n ? new D(q.n.toString()).plus(0) : new D(q.n.toString()).div(new D(q.d.toString())))
/** The exact rational value of a finite Decimal. */
export const decToQ = (d: Dec): Q => Q.parse(d.toExponential())
/** Best rational approximation with a bounded denominator, or null if none is within tolerance. */
export function guessRational(x: number, maxDen = 10000, tol = 1e-11): Q | null {
  if (!Number.isFinite(x)) return null
  let [h0, k0, h1, k1] = [0, 1, 1, 0], y = x
  for (let i = 0; i < 30; i++) {
    const a = Math.floor(y), h2 = a * h1 + h0, k2 = a * k1 + k0
    if (k2 > maxDen) break
    ;[h0, k0, h1, k1] = [h1, k1, h2, k2]
    if (Math.abs(x - h1 / k1) <= tol * Math.max(1, Math.abs(x))) return Q.of(h1, k1)
    y = 1 / (y - a)
  }
  return null
}
export const blcm = (a: bigint, b: bigint) => (a === 0n || b === 0n ? 0n : ((a < 0n ? -a : a) / bgcd(a, b)) * (b < 0n ? -b : b))
