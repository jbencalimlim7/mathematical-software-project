import { MathError } from './errors'
import { FUNCTIONS } from './functions'
import { simplify } from './simplify'
import { contains, type Expr, isConst } from './ast'

const LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]
function gamma(x: number): number {
  if (Number.isInteger(x)) { if (x <= 0) return NaN; if (x < 171) { let r = 1; for (let i = 2; i < x; i++) r *= i; return r } }
  if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x))
  x -= 1
  let a = LG[0]
  const t = x + 7.5
  for (let i = 1; i < 9; i++) a += LG[i] / (x + i)
  return Math.sqrt(2 * Math.PI) * t ** ((x + 0.5) / 2) * Math.exp(-t) * t ** ((x + 0.5) / 2) * a
}
function erf(x: number): number {
  const a = Math.abs(x)
  if (a > 6) return Math.sign(x)
  if (a < 2.5) { let t = a, s = a; for (let n = 1; n < 80; n++) { t *= (2 * a * a) / (2 * n + 1); s += t; if (t < s * 1e-17) break } return (Math.sign(x) * s * 2 * Math.exp(-a * a)) / Math.sqrt(Math.PI) }
  let f = a
  for (let k = 60; k > 0; k--) f = a + k / 2 / f
  return Math.sign(x) * (1 - Math.exp(-a * a) / (f * Math.sqrt(Math.PI)))
}
const gcd = (...a: number[]) => a.reduce((x, y) => { x = Math.abs(x); y = Math.abs(y); if (!Number.isInteger(x) || !Number.isInteger(y)) return NaN; while (y) [x, y] = [y, x % y]; return x })
/** Runtime for generated code. */
const M = {
  gamma, erf, gcd,
  step: (x: number) => (x > 0 ? 1 : x < 0 ? 0 : 0.5),
  rect: (x: number) => { const a = Math.abs(x); return a < 0.5 ? 1 : a > 0.5 ? 0 : 0.5 },
  sinc: (x: number) => (x ? Math.sin(Math.PI * x) / (Math.PI * x) : 1),
  square: (x: number) => { const s = Math.sin(x); return Math.abs(s) < 1e-14 ? 0 : Math.sign(s) },
  saw: (x: number) => { const q = x / (2 * Math.PI); return 2 * (q - Math.floor(q)) - 1 },
  lcm: (...a: number[]) => a.reduce((x, y) => (x && y ? Math.abs(x * y) / gcd(x, y) : 0)),
  beta: (a: number, b: number) => (gamma(a) * gamma(b)) / gamma(a + b),
  mod: (a: number, b: number) => a - b * Math.floor(a / b),
  root: (x: number, n: number) => (x < 0 && Math.abs(n % 2) === 1 ? -((-x) ** (1 / n)) : x ** (1 / n)),
  /** x^(p/q) with q odd is real for negative x. */
  rpow: (x: number, p: number, q: number) => (x < 0 ? (p % 2 ? -1 : 1) * (-x) ** (p / q) : x ** (p / q)),
  round: (x: number, n: number) => { const k = 10 ** n; return (Math.sign(x) * Math.round(Math.abs(x) * k)) / k },
  trunc: (x: number, n: number) => { const k = 10 ** n; return Math.trunc(x * k) / k },
  roundsig: (x: number, n: number) => (x ? Number(x.toPrecision(Math.max(1, Math.min(100, n)))) : 0),
  dfact: (n: number) => { let r = 1; for (; n > 1; n -= 2) r *= n; return r },
  nPr: (n: number, r: number) => { let t = 1; for (let i = 0; i < r; i++) t *= n - i; return t },
  nCr: (n: number, r: number) => { let t = 1; for (let i = 0; i < r; i++) t = (t * (n - i)) / (i + 1); return t },
  loop: (f: (k: number) => number, a: number, b: number, product: boolean) => { if (!Number.isInteger(a) || !Number.isInteger(b) || b - a > 5000) return NaN; let r = product ? 1 : 0; for (let k = a; k <= b; k++) r = product ? r * f(k) : r + f(k); return r },
  /** Gauss-Legendre with 5 points on 24 panels. Enough for a picture. */
  area: (f: (t: number) => number, a: number, b: number) => { const h = (b - a) / 48; let s = 0; for (let i = 0; i < 24; i++) { const m = a + h * (2 * i + 1); s += 0.5688888888888889 * f(m) + 0.47862867049936647 * (f(m - 0.5384693101056831 * h) + f(m + 0.5384693101056831 * h)) + 0.23692688505618908 * (f(m - 0.906179845938664 * h) + f(m + 0.906179845938664 * h)) } return s * h },
  near: (a: number, b: number) => Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b)),
}
const CONST: Record<string, string> = { pi: 'Math.PI', e: 'Math.E', phi: '1.618033988749895', eulergamma: '0.5772156649015329', catalan: '0.915965594177219', apery: '1.2020569031595942', inf: 'Infinity' }

const CALCULUS = new Set(['diff', 'diffat', 'integral', 'sum', 'prod'])
/** Derivatives and integrals use the exact form where there is one. Otherwise an integral is computed for every point. */
function calculus(name: string, a: readonly Expr[], params: readonly string[]): string {
  if ((name === 'sum' || name === 'prod') && a.length < 4) return code(simplify({ k: 'fn', name, a }), params)
  const v = a[1]?.k === 'sym' ? a[1].name : 'x', inner = [...params.map(p => (p === v ? '' : p)), v], p = `p${params.length}`
  if (name === 'sum' || name === 'prod') return `M.loop(${p}=>${code(a[0], inner)},${code(a[2], params)},${code(a[3], params)},${name === 'prod'})`
  let exact: Expr | null = null
  try { exact = simplify({ k: 'fn', name, a }) } catch (e) { if (name !== 'integral' || a.length < 4) throw e }
  if (exact && !contains(exact, x => x.k === 'fn' && CALCULUS.has(x.name))) return code(exact, params)
  if (name === 'integral' && a.length === 4) return `M.area(${p}=>${code(a[0], inner)},${code(a[2], params)},${code(a[3], params)})`
  throw new MathError(name === 'integral' ? 'This antiderivative has no known formula. Add limits, such as an integral from 0 to x, to draw it.' : 'This derivative cannot be drawn', 'unsupported')
}
function code(e: Expr, params: readonly string[]): string {
  const c = (x: Expr) => code(x, params)
  switch (e.k) {
    case 'num': return `(${e.v.toNumber()})`
    case 'dec': return `(${e.v.toNumber()})`
    case 'sym': {
      const i = params.indexOf(e.name)
      if (i >= 0) return `p${i}`
      if (CONST[e.name]) return CONST[e.name]
      if (e.name === 'i') return 'NaN'
      throw new MathError(`${e.name} has no value yet`, 'domain')
    }
    case 'neg': return `(-${c(e.x)})`
    case 'add': return `(${e.a.map(c).join('+')})`
    case 'mul': return `(${e.a.map(c).join('*')})`
    case 'div': return `(${c(e.n)}/${c(e.d)})`
    case 'pow': {
      const ex = e.e.k !== 'num' && isConst(e.e) && !params.some(p => p === 'e' || p === 'pi') ? simplify(e.e) : e.e
      if (ex.k === 'num') {
        const { n, d } = ex.v, b = c(e.b)
        if (d === 1n) { if (n === 2n && b.length < 40) return `(${b}*${b})`; if (n === -1n) return `(1/${b})`; return `(${b}**${n < 0n ? `(${n})` : n})` }
        if (d === 2n && n === 1n) return `Math.sqrt(${b})`
        if (d % 2n === 1n && d < 1000n) return `M.rpow(${b},${n},${d})`
      }
      if (e.b.k === 'sym' && e.b.name === 'e' && !params.includes('e')) return `Math.exp(${c(e.e)})`
      return `(${c(e.b)}**${c(e.e)})`
    }
    case 'rel': {
      if (e.op === '=') return `M.near(${c(e.l)},${c(e.r)})`
      if (e.op === '!=') return `!M.near(${c(e.l)},${c(e.r)})`
      return `(${c(e.l)}${e.op}${c(e.r)})`
    }
    case 'fn': {
      if (e.name === 'piecewise') {
        let s = e.a.length % 2 ? c(e.a[e.a.length - 1]) : 'NaN'
        for (let i = (e.a.length >> 1) * 2 - 2; i >= 0; i -= 2) s = `(${c(e.a[i])}?${c(e.a[i + 1])}:${s})`
        return s
      }
      if (e.name === 'restrict') return `(${c(e.a[1])}?${c(e.a[0])}:NaN)`
      const f = FUNCTIONS[e.name]
      if (CALCULUS.has(e.name)) return calculus(e.name, e.a, params)
      if (!f?.js) throw new MathError(f ? `${e.name} cannot be drawn or evaluated point by point` : `${e.name} is not defined`, 'unsupported')
      return f.js(...e.a.map(c))
    }
    default: throw new MathError('This is not a single real number', 'type')
  }
}
/**
 * Compiles a resolved expression to a function on doubles. Non-real values give NaN.
 * The source is assembled only from this file and the function registry: names from the input never reach it.
 */
export function compileReal(e: Expr, params: readonly string[]): (...x: number[]) => number {
  const body = code(e, params)
  return new Function('M', `return (${params.map((_, i) => `p${i}`).join(',')})=>${body}`)(M) as (...x: number[]) => number
}
export { M as runtime }
