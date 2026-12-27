import { MathError } from './errors'
import { cancel, factorQ, fromPoly, numDen, type P, pDivMod, pGcd, pMul, qPoly, toPoly } from './algebra'
import { commonDivisor, multiple } from './multipoly'
import { guessVar } from './calculus'
import { Q, Q0, Q1 } from './rational'
import { add_, mul_, pow_, rules } from './simplify'
import { type Expr, freeSyms, num, type Of, sym } from './ast'

/** One partial fraction: top / (f^k), with the degree of top below the degree of f. */
export interface Part { top: P; f: P; k: number }
export interface Apart { whole: P; parts: Part[]; lead: Q; num: P; den: P; factors: { f: P; k: number }[] }

const pScale = (p: P, c: Q): P => p.map(x => x.mul(c))
const pPow = (p: P, k: number): P => { let r: P = [Q1]; for (let i = 0; i < k; i++) r = pMul(r, p); return r }
/** The inverse of a modulo m, for coprime polynomials. */
function pInverse(a: P, m: P): P {
  let [r0, r1] = [m, pDivMod(a, m)[1]], [s0, s1]: [P, P] = [[Q0], [Q1]]
  while (r1.length > 1) {
    const [q, r] = pDivMod(r0, r1), t = pMul(q, s1), n = Math.max(s0.length, t.length)
    ;[r0, r1] = [r1, r]
    ;[s0, s1] = [s1, pDivMod(Array.from({ length: n }, (_, i) => (s0[i] ?? Q0).sub(t[i] ?? Q0)), m)[1]]
  }
  return pScale(s1, Q1.div(r1[0]))
}
/** Splits a quotient of polynomials with rational coefficients. Null when e is not one. */
export function apartQ(e: Expr, x: string): Apart | null {
  const [n0, d0] = numDen(cancel(e)), n1 = qPoly(toPoly(n0, x)), d1 = qPoly(toPoly(d0, x))
  if (!n1 || !d1) return null
  const g = pGcd(n1, d1), n = pDivMod(n1, g)[0], d = pDivMod(d1, g)[0], [whole, rest] = pDivMod(n, d), { c, factors } = factorQ(d), parts: Part[] = []
  if (d.length === 1) return { whole, parts, lead: c, num: n, den: d, factors: [] }
  for (const { f, k } of factors) {
    // rest/d = ... + A/f^k, with A = rest * (d/f^k)^-1 modulo f^k; then A is written in powers of f
    const fk = pPow(f, k), other = pDivMod(d, fk)[0]
    let A = pDivMod(pMul(rest, pInverse(other, fk)), fk)[1]
    for (let j = k; j >= 1; j--) { const [q, r] = pDivMod(A, f); if (r.some(v => !v.isZero())) parts.push({ top: r, f, k: j }); A = q }
  }
  return { whole, parts, lead: c, num: n, den: d, factors }
}
const back = (p: P, x: string) => fromPoly(p.map(c => num(c)), sym(x))
export const partExpr = (p: Part, x: string): Expr => mul_(back(p.top, x), pow_(back(p.f, x), -p.k))
export const apartExpr = (a: Apart, x: string): Expr => add_(back(a.whole, x), ...a.parts.map(p => partExpr(p, x)))
export function apart(e: Expr, x: string): { a: Apart; result: Expr } {
  const a = apartQ(e, x)
  if (!a) throw new MathError(`Partial fractions need a quotient of polynomials in ${x} with numbers as coefficients`, 'type')
  return { a, result: apartExpr(a, x) }
}
rules.apart = (e, v) => { if (v && v.k !== 'sym') throw new MathError('Name the variable, for example apart(1/(x^2-1), x)', 'type'); return apart(e, (v as Of<'sym'>)?.name ?? guessVar(e)).result }
const whole = [rules.gcd, rules.lcm], wordy = (a: Expr[]) => a.length > 1 && a.some(x => freeSyms(x).size)
const both = (a: Expr, b: Expr): Expr => { const g = commonDivisor(a, b); if (!g) throw new MathError('A common divisor with letters needs polynomials', 'type'); return g }
rules.gcd = (...a) => (wordy(a) ? a.reduce(both) : whole[0](...a))
rules.lcm = (...a) => (wordy(a) ? a.reduce((s, x) => multiple(s, x, both(s, x))) : whole[1](...a))
export { back as polyExpr }
