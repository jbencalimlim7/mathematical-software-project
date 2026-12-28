import { MathError } from './errors'
import {
  C, D, type Dec, cPi, cacos, cacosh, casin, casinh, catan, catanh, ccos, ccosh, cerf, cerfc, cexp, cgamma, cln, cpow, csin,
  csinh, csqrt, gammaP, decToQ, qToDec, withPrec,
} from './numeric'
import { Q, blcmAll, bgcdAll } from './intutil'
import { WHOLE } from './integers/calc'

export type Category =
  | 'Trigonometry' | 'Hyperbolic' | 'Powers and logs' | 'Rounding' | 'Integers' | 'Complex' | 'Special' | 'Probability'
  | 'Signals' | 'Statistics' | 'Algebra' | 'Calculus' | 'Matrix' | 'Vector' | 'Logic' | 'Conversion' | 'Lists' | 'Transforms' | 'Geometry' | 'Money' | 'Units'

export interface FnDef {
  /** Minimum and maximum number of arguments. */
  n: [number, number]
  cat: Category
  doc: string
  eg?: string
  /** It is a function only in front of a bracket, so that row stays r·o·w elsewhere, and a user may take the name. */
  soft?: boolean
  /** Angle handling, applied once by resolve(). */
  angle?: 'in' | 'out'
  /** Arbitrary-precision complex evaluation. */
  num?: (...a: C[]) => C
  /** JavaScript source for real doubles, used by graphs. `M` is the runtime in compile.ts. */
  js?: (...a: string[]) => string
  /** LaTeX. A string is an operator name. */
  tex?: string | ((...a: string[]) => string)
}

const c1 = () => C.of(1)
export function real(z: C, what = 'This function'): Dec {
  if (!z.im.isZero() && z.im.abs().gt(z.abs().times(new D(10).pow(-D.precision + 8)))) throw new MathError(`${what} needs a real number`)
  return z.re
}
/** Accepts values that are integers up to rounding at the working precision. */
export function integer(z: C, what: string): Dec {
  const x = real(z, what), r = x.round()
  if (x.minus(r).abs().gt(new D(10).pow(-10))) throw new MathError(`${what} needs an integer`)
  return r
}
const big = (z: C, what: string) => BigInt(integer(z, what).toFixed(0))
const R = (f: (...x: Dec[]) => Dec, what: string) => (...a: C[]) => new C(f(...a.map(z => real(z, what))))
const inv = (f: (z: C) => C) => (z: C) => c1().div(f(z))
const ofInv = (f: (z: C) => C) => (z: C) => f(c1().div(z))
const paren = (name: string) => (...a: string[]) => `${name.length === 1 ? name : `\\operatorname{${name}}`}\\left(${a.join(',\\,')}\\right)`

function normCdf(x: Dec): Dec {
  return cerfc(new C(x.neg().div(new D(2).sqrt()))).re.div(2)
}
function invNorm(p: Dec): Dec {
  if (p.lte(0) || p.gte(1)) throw new MathError('invnorm needs a probability strictly between 0 and 1')
  // A rough value first, then Newton steps at full precision
  let x = withPrec(12, () => {
    let lo = new D(-40), hi = new D(40)
    for (let i = 0; i < 16; i++) { const m = lo.plus(hi).div(2); if (normCdf(m).lt(p)) lo = m; else hi = m }
    return lo.plus(hi).div(2)
  })
  for (let i = 0; i < 8; i++) {
    const pdf = x.times(x).div(-2).exp().div(cPi().times(2).sqrt())
    const step = normCdf(x).minus(p).div(pdf)
    x = x.minus(step)
    if (step.abs().lt(new D(10).pow(-D.precision + 3))) break
  }
  return x
}
const posSigma = (s: Dec) => { if (s.lte(0)) throw new MathError('The standard deviation must be positive'); return s }

export const FUNCTIONS: Record<string, FnDef> = {
  // Trigonometry
  sin: { n: [1, 1], cat: 'Trigonometry', doc: 'Sine', angle: 'in', num: csin, js: x => `Math.sin(${x})`, tex: '\\sin' },
  cos: { n: [1, 1], cat: 'Trigonometry', doc: 'Cosine', angle: 'in', num: ccos, js: x => `Math.cos(${x})`, tex: '\\cos' },
  tan: { n: [1, 1], cat: 'Trigonometry', doc: 'Tangent', angle: 'in', num: z => csin(z).div(ccos(z)), js: x => `Math.tan(${x})`, tex: '\\tan' },
  sec: { n: [1, 1], cat: 'Trigonometry', doc: 'Secant', angle: 'in', num: inv(ccos), js: x => `(1/Math.cos(${x}))`, tex: '\\sec' },
  csc: { n: [1, 1], cat: 'Trigonometry', doc: 'Cosecant', angle: 'in', num: inv(csin), js: x => `(1/Math.sin(${x}))`, tex: '\\csc' },
  cot: { n: [1, 1], cat: 'Trigonometry', doc: 'Cotangent', angle: 'in', num: z => ccos(z).div(csin(z)), js: x => `(1/Math.tan(${x}))`, tex: '\\cot' },
  asin: { n: [1, 1], cat: 'Trigonometry', doc: 'Inverse sine', angle: 'out', num: casin, js: x => `Math.asin(${x})`, tex: '\\sin^{-1}' },
  acos: { n: [1, 1], cat: 'Trigonometry', doc: 'Inverse cosine', angle: 'out', num: cacos, js: x => `Math.acos(${x})`, tex: '\\cos^{-1}' },
  atan: { n: [1, 1], cat: 'Trigonometry', doc: 'Inverse tangent', angle: 'out', num: catan, js: x => `Math.atan(${x})`, tex: '\\tan^{-1}' },
  asec: { n: [1, 1], cat: 'Trigonometry', doc: 'Inverse secant', angle: 'out', num: ofInv(cacos), js: x => `Math.acos(1/${x})`, tex: '\\sec^{-1}' },
  acsc: { n: [1, 1], cat: 'Trigonometry', doc: 'Inverse cosecant', angle: 'out', num: ofInv(casin), js: x => `Math.asin(1/${x})`, tex: '\\csc^{-1}' },
  acot: { n: [1, 1], cat: 'Trigonometry', doc: 'Inverse cotangent, in (0, 180°)', angle: 'out', num: z => new C(cPi().div(2)).sub(catan(z)), js: x => `(Math.PI/2-Math.atan(${x}))`, tex: '\\cot^{-1}' },
  atan2: { n: [2, 2], cat: 'Trigonometry', doc: 'Angle of the point (x, y), written atan2(y, x)', angle: 'out', num: R((y, x) => D.atan2(y, x), 'atan2'), js: (y, x) => `Math.atan2(${y},${x})` },
  // Hyperbolic
  sinh: { n: [1, 1], cat: 'Hyperbolic', eg: 'sinh(1)', doc: 'Hyperbolic sine', num: csinh, js: x => `Math.sinh(${x})`, tex: '\\sinh' },
  cosh: { n: [1, 1], cat: 'Hyperbolic', eg: 'cosh(0)', doc: 'Hyperbolic cosine', num: ccosh, js: x => `Math.cosh(${x})`, tex: '\\cosh' },
  tanh: { n: [1, 1], cat: 'Hyperbolic', eg: 'tanh(1)', doc: 'Hyperbolic tangent', num: z => z.isReal() ? new C(z.re.tanh()) : csinh(z).div(ccosh(z)), js: x => `Math.tanh(${x})`, tex: '\\tanh' },
  sech: { n: [1, 1], cat: 'Hyperbolic', eg: 'sech(0)', doc: 'Hyperbolic secant', num: inv(ccosh), js: x => `(1/Math.cosh(${x}))` },
  csch: { n: [1, 1], cat: 'Hyperbolic', eg: 'csch(1)', doc: 'Hyperbolic cosecant', num: inv(csinh), js: x => `(1/Math.sinh(${x}))` },
  coth: { n: [1, 1], cat: 'Hyperbolic', eg: 'coth(1)', doc: 'Hyperbolic cotangent', num: z => ccosh(z).div(csinh(z)), js: x => `(1/Math.tanh(${x}))`, tex: '\\coth' },
  asinh: { n: [1, 1], cat: 'Hyperbolic', eg: 'asinh(1)', doc: 'Inverse hyperbolic sine', num: casinh, js: x => `Math.asinh(${x})`, tex: '\\sinh^{-1}' },
  acosh: { n: [1, 1], cat: 'Hyperbolic', eg: 'acosh(2)', doc: 'Inverse hyperbolic cosine', num: cacosh, js: x => `Math.acosh(${x})`, tex: '\\cosh^{-1}' },
  atanh: { n: [1, 1], cat: 'Hyperbolic', eg: 'atanh(1/2)', doc: 'Inverse hyperbolic tangent', num: catanh, js: x => `Math.atanh(${x})`, tex: '\\tanh^{-1}' },
  acoth: { n: [1, 1], cat: 'Hyperbolic', eg: 'acoth(2)', doc: 'Inverse hyperbolic cotangent, for x below -1 or above 1', num: ofInv(catanh), js: x => `Math.atanh(1/${x})`, tex: '\\coth^{-1}' },
  asech: { n: [1, 1], cat: 'Hyperbolic', eg: 'asech(1/2)', doc: 'Inverse hyperbolic secant, for 0 < x ≤ 1', num: ofInv(cacosh), js: x => `Math.acosh(1/${x})`, tex: '\\operatorname{sech}^{-1}' },
  acsch: { n: [1, 1], cat: 'Hyperbolic', eg: 'acsch(1)', doc: 'Inverse hyperbolic cosecant, for x not 0', num: ofInv(casinh), js: x => `Math.asinh(1/${x})`, tex: '\\operatorname{csch}^{-1}' },
  // Powers and logs
  exp: { n: [1, 1], cat: 'Powers and logs', doc: 'Exponential function', num: cexp, js: x => `Math.exp(${x})`, tex: x => `e^{${x}}` },
  ln: { n: [1, 1], cat: 'Powers and logs', doc: 'Natural logarithm', num: cln, js: x => `Math.log(${x})`, tex: '\\ln' },
  log: { n: [1, 2], cat: 'Powers and logs', doc: 'Logarithm, base 10 unless a base is given', eg: 'log(8, 2)', num: (x, b) => cln(x).div(b ? cln(b) : new C(new D(10).ln())), js: (x, b) => b ? `(Math.log(${x})/Math.log(${b}))` : `Math.log10(${x})`, tex: (x, b) => b ? `\\log_{${b}}\\left(${x}\\right)` : `\\log\\left(${x}\\right)` },
  sqrt: { n: [1, 1], cat: 'Powers and logs', doc: 'Square root', num: csqrt, js: x => `Math.sqrt(${x})`, tex: x => `\\sqrt{${x}}` },
  cbrt: { n: [1, 1], cat: 'Powers and logs', doc: 'Real cube root', num: R(x => x.cbrt(), 'cbrt'), js: x => `Math.cbrt(${x})`, tex: x => `\\sqrt[3]{${x}}` },
  root: { n: [2, 2], cat: 'Powers and logs', doc: 'Real n-th root, written root(x, n)', eg: 'root(-32, 5)', js: (x, n) => `M.root(${x},${n})`, tex: (x, n) => `\\sqrt[${n}]{${x}}`,
    num: (x, n) => x.isReal() && x.re.lt(0) && n.isReal() && n.re.isInteger() && !n.re.mod(2).isZero() ? cpow(x.neg(), c1().div(n)).neg() : cpow(x, c1().div(n)) },
  // Rounding
  abs: { n: [1, 1], cat: 'Rounding', doc: 'Absolute value or modulus', num: z => new C(z.abs()), js: x => `Math.abs(${x})`, tex: x => `\\left|${x}\\right|` },
  sign: { n: [1, 1], cat: 'Rounding', doc: 'Sign: -1, 0 or 1', num: R(x => new D(x.isZero() ? 0 : x.s), 'sign'), js: x => `Math.sign(${x})` },
  floor: { n: [1, 1], cat: 'Rounding', doc: 'Largest integer not above x', num: R(x => x.floor(), 'floor'), js: x => `Math.floor(${x})`, tex: x => `\\left\\lfloor ${x}\\right\\rfloor` },
  ceil: { n: [1, 1], cat: 'Rounding', doc: 'Smallest integer not below x', num: R(x => x.ceil(), 'ceil'), js: x => `Math.ceil(${x})`, tex: x => `\\left\\lceil ${x}\\right\\rceil` },
  trunc: { n: [1, 2], cat: 'Rounding', doc: 'Cuts off digits after n decimal places', eg: 'trunc(3.14159, 2)', num: R((x, n) => { const k = new D(10).pow(n ?? 0); return x.times(k).trunc().div(k) }, 'trunc'), js: (x, n) => n ? `M.trunc(${x},${n})` : `Math.trunc(${x})` },
  round: { n: [1, 2], cat: 'Rounding', doc: 'Rounds to n decimal places, halves away from zero', eg: 'round(2.71828, 3)', num: R((x, n) => { const k = new D(10).pow(n ?? 0); return x.times(k).toDecimalPlaces(0, 4).div(k) }, 'round'), js: (x, n) => `M.round(${x},${n ?? 0})` },
  roundsig: { n: [2, 2], cat: 'Rounding', doc: 'Rounds to n significant figures', eg: 'roundsig(123456, 3)', num: R((x, n) => x.isZero() ? x : x.toSignificantDigits(Math.max(1, n.toNumber()), 4), 'roundsig'), js: (x, n) => `M.roundsig(${x},${n})` },
  frac: { n: [1, 1], cat: 'Rounding', doc: 'Fractional part', num: R(x => x.minus(x.trunc()), 'frac'), js: x => `(${x}%1)` },
  min: { n: [1, 99], cat: 'Rounding', doc: 'Smallest value', num: R((...x) => D.min(...x), 'min'), js: (...x) => `Math.min(${x})`, tex: '\\min' },
  max: { n: [1, 99], cat: 'Rounding', doc: 'Largest value', num: R((...x) => D.max(...x), 'max'), js: (...x) => `Math.max(${x})`, tex: '\\max' },
  // Integers
  mod: { n: [2, 2], cat: 'Integers', doc: 'Modulo; the result has the sign of the divisor', eg: '-7 mod 3', num: R((a, b) => { if (b.isZero()) throw new MathError('Modulo by zero'); return a.minus(b.times(a.div(b).floor())) }, 'mod'), js: (a, b) => `M.mod(${a},${b})`, tex: (a, b) => `${a}\\bmod ${b}` },
  rem: { n: [2, 2], cat: 'Integers', doc: 'Remainder; the result has the sign of the dividend', eg: 'rem(-7, 3)', num: R((a, b) => { if (b.isZero()) throw new MathError('Remainder by zero'); return a.minus(b.times(a.div(b).trunc())) }, 'rem'), js: (a, b) => `(${a}%${b})` },
  gcd: { n: [1, 99], cat: 'Integers', doc: 'Greatest common divisor', num: (...a) => C.of(bgcdAll(a.map(z => big(z, 'gcd'))).toString()), js: (...a) => `M.gcd(${a})`, tex: '\\gcd' },
  lcm: { n: [1, 99], cat: 'Integers', doc: 'Least common multiple', num: (...a) => C.of(blcmAll(a.map(z => big(z, 'lcm'))).toString()), js: (...a) => `M.lcm(${a})` },
  factorial: { n: [1, 1], cat: 'Integers', doc: 'Factorial, written n!', num: z => { if (z.isReal() && z.re.lt(0) && z.re.isInteger()) throw new MathError('The factorial of a negative integer is undefined'); return cgamma(z.add(c1())) }, js: x => `M.gamma(${x}+1)`, tex: x => `${x}!` },
  dfactorial: { n: [1, 1], cat: 'Integers', doc: 'Double factorial, written n!!', num: z => { let n = integer(z, 'n!!').toNumber(), r = new D(1); if (n < -1) throw new MathError('The double factorial needs n ≥ -1'); if (n > 20000) throw new MathError('This double factorial is too large', 'limit'); for (; n > 1; n -= 2) r = r.times(n); return new C(r) }, js: x => `M.dfact(${x})`, tex: x => `${x}!!` },
  nPr: { n: [2, 2], cat: 'Integers', doc: 'Permutations of r items out of n', eg: 'nPr(10, 3)', num: (n, r) => cgamma(n.add(c1())).div(cgamma(n.sub(r).add(c1()))), js: (n, r) => `M.nPr(${n},${r})`, tex: (n, r) => `{}_{${n}}P_{${r}}` },
  nCr: { n: [2, 2], cat: 'Integers', doc: 'Combinations (binomial coefficient)', eg: 'nCr(10, 3)', num: (n, r) => cgamma(n.add(c1())).div(cgamma(r.add(c1())).mul(cgamma(n.sub(r).add(c1())))), js: (n, r) => `M.nCr(${n},${r})`, tex: (n, r) => `\\binom{${n}}{${r}}` },
  factorint: { n: [1, 1], cat: 'Integers', doc: 'Prime factorization of an integer', eg: 'factorint(1014)' },
  isprime: { n: [1, 1], cat: 'Integers', doc: '1 if n is prime, otherwise 0' },
  // Complex
  re: { n: [1, 1], cat: 'Complex', doc: 'Real part', num: z => new C(z.re), tex: '\\operatorname{Re}', js: x => x },
  im: { n: [1, 1], cat: 'Complex', doc: 'Imaginary part', num: z => new C(z.im), tex: '\\operatorname{Im}', js: () => '0' },
  conj: { n: [1, 1], cat: 'Complex', doc: 'Complex conjugate', num: z => z.conj(), tex: x => `\\overline{${x}}`, js: x => x },
  arg: { n: [1, 1], cat: 'Complex', doc: 'Argument (angle) of a complex number', angle: 'out', num: z => { if (z.isZero()) throw new MathError('The argument of 0 is undefined'); return new C(z.arg()) }, tex: '\\arg', js: x => `(${x}<0?Math.PI:0)` },
  polar: { n: [2, 2], cat: 'Complex', doc: 'Complex number from modulus and angle, written r∠θ', eg: '2∠60', tex: (r, t) => `${r}\\angle ${t}` },
  // Special
  gamma: { n: [1, 1], cat: 'Special', doc: 'Gamma function', num: cgamma, js: x => `M.gamma(${x})`, tex: '\\Gamma' },
  beta: { n: [2, 2], cat: 'Special', doc: 'Beta function', num: (a, b) => cgamma(a).mul(cgamma(b)).div(cgamma(a.add(b))), js: (a, b) => `M.beta(${a},${b})`, tex: '\\mathrm{B}' },
  erf: { n: [1, 1], cat: 'Special', doc: 'Error function', num: cerf, js: x => `M.erf(${x})` },
  erfc: { n: [1, 1], cat: 'Special', doc: 'Complementary error function', num: cerfc, js: x => `(1-M.erf(${x}))` },
  // Probability
  normpdf: { n: [1, 3], cat: 'Probability', doc: 'Normal density at x, with mean and standard deviation', eg: 'normpdf(0, 0, 1)', num: R((x, m = new D(0), s = new D(1)) => { const t = x.minus(m).div(posSigma(s)); return t.times(t).div(-2).exp().div(s).div(cPi().times(2).sqrt()) }, 'normpdf'), js: (x, m = '0', s = '1') => `(Math.exp(-(((${x})-(${m}))/(${s}))**2/2)/(${s})/Math.sqrt(2*Math.PI))` },
  normcdf: { n: [2, 4], cat: 'Probability', doc: 'P(a < X < b) for a normal variable', eg: 'normcdf(-1.96, 1.96, 0, 1)', num: R((a, b, m = new D(0), s = new D(1)) => normCdf(b.minus(m).div(posSigma(s))).minus(normCdf(a.minus(m).div(s))), 'normcdf'), js: (a, b, m = '0', s = '1') => `((M.erf(((${b})-(${m}))/(${s})/Math.SQRT2)-M.erf(((${a})-(${m}))/(${s})/Math.SQRT2))/2)` },
  invnorm: { n: [1, 3], cat: 'Probability', doc: 'Value with left-tail probability p', eg: 'invnorm(0.975)', num: R((p, m = new D(0), s = new D(1)) => invNorm(p).times(posSigma(s)).plus(m), 'invnorm') },
  binompdf: { n: [3, 3], cat: 'Probability', doc: 'P(X = k) for n trials with probability p', eg: 'binompdf(3, 10, 0.5)' },
  binomcdf: { n: [3, 3], cat: 'Probability', doc: 'P(X ≤ k) for n trials with probability p', eg: 'binomcdf(3, 10, 0.5)' },
  poissonpdf: { n: [2, 2], cat: 'Probability', doc: 'P(X = k) with mean λ', eg: 'poissonpdf(2, 3)' },
  poissoncdf: { n: [2, 2], cat: 'Probability', doc: 'P(X ≤ k) with mean λ', eg: 'poissoncdf(2, 3)' },
  gammainc: { n: [2, 2], cat: 'Special', doc: 'Regularized lower incomplete gamma function P(a, x)', num: R((a, x) => { if (a.lte(0)) throw new MathError('gammainc needs a > 0'); return gammaP(a, x) }, 'gammainc') },
  random: { n: [0, 0], cat: 'Probability', doc: 'Random number from 0 to 1 (Ran#)' },
  randint: { n: [2, 2], cat: 'Probability', doc: 'Random integer from a to b (RanInt#)', eg: 'randint(1, 6)' },
  // Statistics
  mean: { n: [1, 999], cat: 'Statistics', doc: 'Arithmetic mean', eg: 'mean({2, 4, 9})' },
  median: { n: [1, 999], cat: 'Statistics', doc: 'Median' },
  mode: { n: [1, 999], cat: 'Statistics', doc: 'Most frequent values' },
  variance: { n: [1, 999], cat: 'Statistics', doc: 'Population variance (σ²)' },
  svariance: { n: [1, 999], cat: 'Statistics', doc: 'Sample variance (s²)' },
  stdev: { n: [1, 999], cat: 'Statistics', doc: 'Population standard deviation (σ)' },
  sstdev: { n: [1, 999], cat: 'Statistics', doc: 'Sample standard deviation (s)' },
  total: { n: [1, 999], cat: 'Statistics', doc: 'Sum of the values' },
  // Algebra
  simplify: { n: [1, 1], cat: 'Algebra', doc: 'Shortest equivalent form found' },
  expand: { n: [1, 1], cat: 'Algebra', doc: 'Multiplies out products and powers', eg: 'expand((x+1)^3)' },
  factor: { n: [1, 1], cat: 'Algebra', doc: 'Factors a polynomial over the rationals', eg: 'factor(x^2-5x+6)' },
  solve: { n: [1, 2], cat: 'Algebra', doc: 'Solves an equation or a polynomial inequality', eg: 'solve(x^2=2, x)' },
  nsolve: { n: [2, 3], cat: 'Algebra', doc: 'Numerical solution near a starting value (SOLVE)', eg: 'nsolve(cos(x)=x, x, 1)' },
  // Calculus
  diff: { n: [1, 3], cat: 'Calculus', doc: 'Derivative, optionally of order n', eg: 'diff(x^3, x)', tex: (f, x = 'x', n) => n ? `\\frac{d^{${n}}}{d${x}^{${n}}}\\left(${f}\\right)` : `\\frac{d}{d${x}}\\left(${f}\\right)` },
  diffat: { n: [3, 3], cat: 'Calculus', doc: 'Derivative at a point', eg: 'diffat(sin(x), x, 0)', tex: (f, x, a) => `\\left.\\frac{d}{d${x}}\\left(${f}\\right)\\right|_{${x}=${a}}` },
  integral: { n: [1, 4], cat: 'Calculus', doc: 'Integral, definite when limits are given', eg: 'integral(x^2, x, 0, 3)', tex: (f, x = 'x', a, b) => a ? `\\int_{${a}}^{${b}}${f}\\,d${x}` : `\\int ${f}\\,d${x}` },
  sum: { n: [1, 4], cat: 'Calculus', doc: 'Sum over an integer range, or of a list', eg: 'sum(k^2, k, 1, 10)', tex: (f, k, a, b) => k === undefined ? `\\operatorname{sum}\\left(${f}\\right)` : `\\sum_{${k}=${a}}^{${b}}\\left(${f}\\right)` },
  prod: { n: [1, 4], cat: 'Calculus', doc: 'Product over an integer range, or of a list', eg: 'prod(k, k, 1, 5)', tex: (f, k, a, b) => k === undefined ? `\\operatorname{prod}\\left(${f}\\right)` : `\\prod_{${k}=${a}}^{${b}}\\left(${f}\\right)` },
  // Matrix
  det: { n: [1, 1], cat: 'Matrix', doc: 'Determinant', tex: '\\det' },
  inv: { n: [1, 1], cat: 'Matrix', doc: 'Inverse', tex: x => `${x}^{-1}` },
  transpose: { n: [1, 1], cat: 'Matrix', doc: "Transpose, also written A' or A^T", tex: x => `${x}^{T}` },
  ctranspose: { n: [1, 1], cat: 'Matrix', doc: 'Conjugate transpose', tex: x => `${x}^{*}` },
  trace: { n: [1, 1], cat: 'Matrix', doc: 'Sum of the diagonal', tex: '\\operatorname{tr}' },
  rank: { n: [1, 1], cat: 'Matrix', doc: 'Rank' },
  nullity: { n: [1, 1], cat: 'Matrix', doc: 'Dimension of the null space' },
  ref: { n: [1, 1], cat: 'Matrix', doc: 'Row echelon form' },
  rref: { n: [1, 1], cat: 'Matrix', doc: 'Reduced row echelon form' },
  identity: { n: [1, 1], cat: 'Matrix', doc: 'Identity matrix of size n', eg: 'identity(3)' },
  hadamard: { n: [2, 2], cat: 'Matrix', doc: 'Element-by-element product, also A .* B', tex: (a, b) => `${a}\\odot ${b}` },
  kron: { n: [2, 2], cat: 'Matrix', doc: 'Kronecker product', tex: (a, b) => `${a}\\otimes ${b}` },
  eigenvalues: { n: [1, 1], cat: 'Matrix', doc: 'Eigenvalues, with multiplicity' },
  charpoly: { n: [1, 2], cat: 'Matrix', doc: 'Characteristic polynomial' },
  pinv: { n: [1, 1], cat: 'Matrix', doc: 'Moore-Penrose pseudoinverse', tex: x => `${x}^{+}` },
  expm: { n: [1, 1], cat: 'Matrix', doc: 'Matrix exponential' },
  logm: { n: [1, 1], cat: 'Matrix', doc: 'Principal matrix logarithm' },
  sqrtm: { n: [1, 1], cat: 'Matrix', doc: 'Principal matrix square root' },
  cond: { n: [1, 1], cat: 'Matrix', doc: 'Condition number in the 2-norm' },
  linsolve: { n: [2, 2], cat: 'Matrix', doc: 'Solves A X = B' },
  // Vector
  dot: { n: [2, 2], cat: 'Vector', doc: 'Dot product', eg: 'dot([1,2,3],[4,5,6])', tex: (a, b) => `${a}\\cdot ${b}` },
  cross: { n: [2, 2], cat: 'Vector', doc: 'Cross product of 3-vectors', tex: (a, b) => `${a}\\times ${b}` },
  norm: { n: [1, 1], cat: 'Vector', doc: 'Euclidean length (Frobenius norm for a matrix)', tex: x => `\\left\\lVert ${x}\\right\\rVert` },
  unit: { n: [1, 1], cat: 'Vector', doc: 'Unit vector in the same direction' },
  angle: { n: [2, 2], cat: 'Vector', doc: 'Angle between two vectors' },
  // Logic
  and: { n: [2, 99], cat: 'Logic', doc: 'Bitwise AND of integers, or logical "and" of conditions', eg: '12 and 10', js: (...a) => `(${a.join('&&')})`, tex: (...a) => a.join('\\;\\text{and}\\;') },
  or: { n: [2, 99], cat: 'Logic', doc: 'Bitwise OR of integers, or logical "or" of conditions', js: (...a) => `(${a.join('||')})`, tex: (...a) => a.join('\\;\\text{or}\\;') },
  xor: { n: [2, 2], cat: 'Logic', doc: 'Bitwise exclusive OR', tex: (a, b) => `${a}\\;\\text{xor}\\;${b}` },
  xnor: { n: [2, 2], cat: 'Logic', doc: 'Bitwise XNOR in 32-bit two\'s complement', tex: (a, b) => `${a}\\;\\text{xnor}\\;${b}` },
  not: { n: [1, 1], cat: 'Logic', doc: 'Bitwise NOT in 32-bit two\'s complement', tex: a => `\\text{not}\\;${a}` },
  // Signals
  heaviside: { n: [1, 1], cat: 'Signals', doc: 'Unit step: 0 before 0, 1 after 0, and 1/2 at 0', eg: 'heaviside(2)', num: R(x => new D(x.isZero() ? 0.5 : x.s > 0 ? 1 : 0), 'heaviside'), js: x => `M.step(${x})`, tex: '\\operatorname{u}' },
  dirac: { n: [1, 2], cat: 'Signals', doc: 'Unit impulse: 0 away from 0, with area 1. A second number gives its derivative', eg: 'dirac(3)', num: R(x => { if (x.isZero()) throw new MathError('The impulse has no value at 0, only an area'); return new D(0) }, 'dirac'), js: x => `(${x}===0?NaN:0)`, tex: (x, n) => `\\delta${n && n !== '0' ? `^{\\left(${n}\\right)}` : ''}\\left(${x}\\right)` },
  rect: { n: [1, 1], cat: 'Signals', doc: 'Rectangular pulse: 1 from -1/2 to 1/2, and 0 outside', eg: 'rect(0.2)', num: R(x => { const a = x.abs(); return new D(a.eq(0.5) ? 0.5 : a.lt(0.5) ? 1 : 0) }, 'rect'), js: x => `M.rect(${x})`, tex: '\\operatorname{rect}' },
  tri: { n: [1, 1], cat: 'Signals', doc: 'Triangular pulse: 1 - |x| from -1 to 1, and 0 outside', eg: 'tri(0.25)', num: R(x => D.max(0, new D(1).minus(x.abs())), 'tri'), js: x => `Math.max(0,1-Math.abs(${x}))`, tex: '\\operatorname{tri}' },
  sinc: { n: [1, 1], cat: 'Signals', doc: 'sin(πx)/(πx), and 1 at 0', eg: 'sinc(0.5)', num: z => { if (z.isZero()) return C.of(1); const p = z.mul(new C(cPi())); return csin(p).div(p) }, js: x => `M.sinc(${x})`, tex: '\\operatorname{sinc}' },
  square: { n: [1, 1], cat: 'Signals', doc: 'Square wave with period 2π: 1 for the first half, -1 for the second', eg: 'square(1)', num: R(x => { const s = csin(new C(x)).re; return new D(s.abs().lt(1e-14) ? 0 : s.s) }, 'square'), js: x => `M.square(${x})`, tex: '\\operatorname{square}' },
  sawtooth: { n: [1, 1], cat: 'Signals', doc: 'Sawtooth wave with period 2π, rising from -1 to 1', eg: 'sawtooth(1)', num: R(x => { const p = cPi().times(2), q = x.div(p); return q.minus(q.floor()).times(2).minus(1) }, 'sawtooth'), js: x => `M.saw(${x})`, tex: '\\operatorname{sawtooth}' },
  // Conversion
  mixed: { n: [3, 3], cat: 'Conversion', doc: 'Mixed number: whole, numerator, denominator', eg: 'mixed(2, 1, 3)', tex: (w, a, b) => `${w}\\tfrac{${a}}{${b}}` },
  dms: { n: [1, 3], cat: 'Conversion', doc: 'Degrees, minutes, seconds as a decimal number', eg: `dms(12, 30, 15)`, tex: (d, m = '0', s = '0') => `${d}^{\\circ}${m}'${s}''` },
  percent: { n: [1, 1], cat: 'Conversion', doc: 'x / 100, written x%', tex: x => `${x}\\%`, js: x => `(${x}/100)` },
  degrees: { n: [1, 1], cat: 'Conversion', doc: 'An angle given in degrees, written x°', tex: x => `${x}^{\\circ}` },
  radians: { n: [1, 1], cat: 'Conversion', doc: 'An angle given in radians', tex: x => `${x}^{\\mathrm r}` },
  gradians: { n: [1, 1], cat: 'Conversion', doc: 'An angle given in gradians', tex: x => `${x}^{\\mathrm g}` },
  pol: { n: [2, 2], cat: 'Conversion', doc: 'Rectangular (x, y) to polar {r, θ}', eg: 'pol(1, 1)' },
  rec: { n: [2, 2], cat: 'Conversion', doc: 'Polar (r, θ) to rectangular {x, y}', eg: 'rec(2, 30)' },
  tofraction: { n: [1, 2], cat: 'Conversion', doc: 'Nearest fraction, with an optional largest denominator', eg: 'tofraction(pi, 1000)' },
  // Structural
  piecewise: { n: [2, 99], cat: 'Logic', doc: 'Piecewise value: condition, value, ..., otherwise', eg: 'piecewise(x<0, -x, x)' },
  restrict: { n: [2, 2], cat: 'Logic', doc: 'An expression limited to a condition, written f {0<x<2}' },
}

export const ALIASES: Record<string, string> = {
  arcsin: 'asin', arccos: 'acos', arctan: 'atan', arcsec: 'asec', arccsc: 'acsc', arccot: 'acot', arsinh: 'asinh', arcosh: 'acosh',
  artanh: 'atanh', arcsinh: 'asinh', arccosh: 'acosh', arctanh: 'atanh', arcoth: 'acoth', arccoth: 'acoth', arsech: 'asech', arcsech: 'asech', arcsch: 'acsch', arccsch: 'acsch', cosec: 'csc', sgn: 'sign', ceiling: 'ceil', tr: 'trace',
  comb: 'nCr', perm: 'nPr', binomial: 'nCr', choose: 'nCr', ncr: 'nCr', npr: 'nPr', Gamma: 'gamma', Pol: 'pol', Rec: 'rec', RanInt: 'randint', Abs: 'abs',
  derivative: 'diff', integrate: 'integral', int: 'integral', product: 'prod', product_: 'prod', determinant: 'det', inverse: 'inv', eig: 'eigenvalues',
  Ei: 'expint', li: 'logint', Si: 'sinint', Ci: 'cosint', length: 'count', nintegral: 'numint', interpolate: 'lagrange', convolution: 'convolve', eigenvects: 'eigenvectors',
  eigvals: 'eigenvalues', var: 'variance', std: 'stdev', average: 'mean', avg: 'mean', limit: 'limit', cis: 'cis', taylor: 'series', partfrac: 'apart',
}
for (const [name, w] of Object.entries(WHOLE)) FUNCTIONS[name] = { n: w.n, cat: 'Integers', doc: w.doc, eg: w.eg, num: (...a) => C.of(w.f(...a.map(z => big(z, name))).toString()) }
FUNCTIONS.cis = { n: [1, 1], cat: 'Complex', doc: 'cos θ + i sin θ' }
FUNCTIONS.limit = { n: [3, 4], cat: 'Calculus', doc: 'Limit of f as x goes to a. Add 1 for the right side only, or -1 for the left', eg: 'limit(sin(x)/x, x, 0)', tex: (f, x, a, s) => `\\lim_{${x}\\to ${a}${s ? `^{${s.startsWith('-') ? '-' : '+'}}` : ''}}\\left(${f}\\right)` }
FUNCTIONS.series = { n: [2, 4], cat: 'Calculus', doc: 'Taylor series of f in x around a, up to the power n', eg: 'series(e^x, x, 0, 4)' }
FUNCTIONS.apart = { n: [1, 2], cat: 'Algebra', doc: 'Splits a quotient into partial fractions', eg: 'apart(1/(x^2-1), x)' }

/** Names that nobody else can take. */
export const reserved = (name: string) => Object.hasOwn(FUNCTIONS, name) && !FUNCTIONS[name].soft

export function texOf(name: string, args: string[]): string {
  const t = FUNCTIONS[name]?.tex
  if (typeof t === 'function') return t(...args)
  if (t) return `${t}\\left(${args.join(',\\,')}\\right)`
  return paren(name)(...args)
}
export { Q, qToDec, decToQ }
