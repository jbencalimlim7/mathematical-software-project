import { MathError } from './errors'
import { FUNCTIONS, real } from './functions'
import { C, D, type Dec, cApery, cCatalan, cE, cEulerGamma, cI, cPhi, cPi, cpow, qToDec, withPrec } from './numeric'
import { type Expr, children, contains } from './ast'

const CONSTANTS: Record<string, () => C> = {
  pi: () => new C(cPi()), e: () => new C(cE()), i: cI, phi: () => new C(cPhi()), eulergamma: () => new C(cEulerGamma()),
  catalan: () => new C(cCatalan()), apery: () => new C(cApery()),
}

/** Truth of a condition at the current precision, or null when it cannot be decided. */
export function truth(e: Expr, env?: ReadonlyMap<string, C>): boolean | null {
  if (e.k === 'rel') {
    const l = evalC(e.l, env), r = evalC(e.r, env), d = l.sub(r)
    const size = D.max(l.abs(), r.abs(), 1), tiny = d.abs().lte(size.times(new D(10).pow(-D.precision + 6)))
    if (e.op === '=') return tiny
    if (e.op === '!=') return !tiny
    const x = real(d, 'A comparison')
    if (tiny) return e.op === '<=' || e.op === '>='
    return e.op[0] === '<' ? x.lt(0) : x.gt(0)
  }
  if (e.k === 'fn' && (e.name === 'and' || e.name === 'or')) {
    const v = e.a.map(x => truth(x, env))
    if (e.name === 'and') return v.includes(false) ? false : v.includes(null) ? null : true
    return v.includes(true) ? true : v.includes(null) ? null : false
  }
  return null
}

/** Evaluates a resolved expression (angles in radians) at the current precision. */
export function evalC(e: Expr, env?: ReadonlyMap<string, C>): C {
  switch (e.k) {
    case 'num': return new C(qToDec(e.v))
    case 'dec': return new C(new D(e.v))
    case 'sym': {
      const v = env?.get(e.name) ?? CONSTANTS[e.name]?.()
      if (v) return v
      if (e.name === 'inf') throw new MathError('Infinity is not a number that can be calculated with')
      throw new MathError(`${e.name} has no value yet. Set one with ${e.name} := value.`)
    }
    case 'neg': return evalC(e.x, env).neg()
    case 'add': return e.a.map(x => evalC(x, env)).reduce((a, b) => a.add(b))
    case 'mul': return e.a.map(x => evalC(x, env)).reduce((a, b) => a.mul(b))
    case 'div': return evalC(e.n, env).div(evalC(e.d, env))
    case 'pow': return cpow(evalC(e.b, env), evalC(e.e, env))
    case 'fn': {
      if (e.name === 'piecewise') {
        for (let i = 0; i + 1 < e.a.length; i += 2) if (truth(e.a[i], env)) return evalC(e.a[i + 1], env)
        if (e.a.length % 2) return evalC(e.a[e.a.length - 1], env)
        throw new MathError('No condition of the piecewise function holds here')
      }
      if (e.name === 'restrict') { if (truth(e.a[1], env)) return evalC(e.a[0], env); throw new MathError('This value is outside the given condition') }
      if (e.name === 'percent') return evalC(e.a[0], env).div(C.of(100))
      const f = FUNCTIONS[e.name]
      if (!f?.num) throw new MathError(f ? `${e.name} has no decimal value here` : `${e.name} is not defined`, 'unsupported')
      const r = f.num(...e.a.map(x => evalC(x, env)))
      if (r.re.isNaN() || r.im.isNaN()) throw new MathError(`${e.name} is undefined for this value`)
      return r
    }
    default: throw new MathError('This is not a single number', 'type')
  }
}

const round = (z: C, p: number) => new C(z.re.toSignificantDigits(p), z.im.toSignificantDigits(p))
/**
 * Value correct to `digits` significant digits. The precision rises until two evaluations agree,
 * so that cancellation cannot leave wrong digits in the answer.
 */
const cache = new WeakMap<Expr, { digits: number; z: C }>()
export function approx(e: Expr, digits = 30): C {
  const old = cache.get(e)
  if (old && old.digits >= digits) return old.z
  const z = settle(e, digits)
  cache.set(e, { digits, z })
  return z
}
function settle(e: Expr, digits: number): C {
  const exactInput = !contains(e, x => x.k === 'dec')
  let p = digits + 12
  let a = withPrec(p, () => evalC(e))
  for (let step = 0; step < 6; step++) {
    const q = p * 2, b = withPrec(q, () => evalC(e))
    const size = b.abs(), err = withPrec(20, () => D.max(a.re.minus(b.re).abs(), a.im.minus(b.im).abs()))
    // A value that keeps shrinking with the precision is zero.
    if (exactInput && !size.isZero() && size.lt(new D(10).pow(-p + 4))) { if (step >= 1) return C.of(0); a = b; p = q; continue }
    if (size.isZero() || err.lte(size.times(new D(10).pow(-digits - 1)))) {
      const clean = (x: Dec) => (x.abs().lt(size.times(new D(10).pow(-digits - 3))) ? new D(0) : x)
      return withPrec(digits + 5, () => round(new C(clean(b.re), clean(b.im)), digits + 5))
    }
    a = b; p = q
  }
  throw new MathError('The digits do not settle, so no reliable decimal value can be given', 'limit')
}
/** Real value of a constant expression, or null if it is complex or undefined. */
export function realValue(e: Expr, digits = 25): Dec | null {
  try { const z = approx(e, digits); return z.im.isZero() ? z.re : null } catch { return null }
}
export function hasNumericForm(e: Expr): boolean {
  if (e.k === 'mat' || e.k === 'list' || e.k === 'rel' || e.k === 'assign') return false
  if (e.k === 'fn' && !FUNCTIONS[e.name]?.num && !['piecewise', 'restrict', 'percent'].includes(e.name)) return false
  return children(e).every(c => c.k === 'rel' || (c.k === 'fn' && (c.name === 'and' || c.name === 'or')) || hasNumericForm(c))
}
