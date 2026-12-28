import { contains, type Expr } from '../ast'
import { MathError } from '../errors'
import { FUNCTIONS } from '../functions'
import { C, cE, cEulerGamma, cPi, qToDec, withPrec } from '../numeric'

/** Complex numbers as pairs of ordinary numbers, for pictures, contour integrals and searches. */
export type Z = readonly [number, number]
export type CF = (z: Z) => Z
export const cadd = (a: Z, b: Z): Z => [a[0] + b[0], a[1] + b[1]], csub = (a: Z, b: Z): Z => [a[0] - b[0], a[1] - b[1]], cmul = (a: Z, b: Z): Z => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], cabs = (a: Z) => Math.hypot(a[0], a[1]), carg = (a: Z) => Math.atan2(a[1], a[0]), times = (k: number, a: Z): Z => [k * a[0], k * a[1]]
export function cdiv(a: Z, b: Z): Z { const m = Math.max(Math.abs(b[0]), Math.abs(b[1])); if (!m) return [NaN, NaN]; const c = b[0] / m, d = b[1] / m, n = (c * c + d * d) * m; return [(a[0] * c + a[1] * d) / n, (a[1] * c - a[0] * d) / n] }
export const polar = (r: number, t: number): Z => [r * Math.cos(t), r * Math.sin(t)], exp = (z: Z): Z => polar(Math.exp(z[0]), z[1]), ln = (z: Z): Z => (z[0] || z[1] ? [Math.log(cabs(z)), carg(z)] : [NaN, NaN])
const I: Z = [0, 1], ONE: Z = [1, 0], sin = ([x, y]: Z): Z => [Math.sin(x) * Math.cosh(y), Math.cos(x) * Math.sinh(y)], cos = ([x, y]: Z): Z => [Math.cos(x) * Math.cosh(y), -Math.sin(x) * Math.sinh(y)], sinh = ([x, y]: Z): Z => [Math.sinh(x) * Math.cos(y), Math.cosh(x) * Math.sin(y)], cosh = ([x, y]: Z): Z => [Math.cosh(x) * Math.cos(y), Math.sinh(x) * Math.sin(y)]
export const sqrt = (z: Z): Z => { const r = cabs(z); if (!r) return [0, 0]; const a = Math.sqrt((r + Math.abs(z[0])) / 2), b = z[1] / (2 * a); return z[0] >= 0 ? [a, b] : [Math.abs(b), z[1] < 0 ? -a : a] }
export function power(b: Z, e: Z): Z {
  if (!e[1] && Number.isInteger(e[0]) && Math.abs(e[0]) <= 1000) { let n = Math.abs(e[0]), r: Z = ONE, q = b; while (n) { if (n & 1) r = cmul(r, q); n >>= 1; if (n) q = cmul(q, q) } return e[0] < 0 ? cdiv(ONE, r) : r }
  if (!e[1] && e[0] === 0.5) return sqrt(b); if (!b[0] && !b[1]) return e[0] > 0 ? [0, 0] : [NaN, NaN]; return exp(cmul(e, ln(b)))
}
const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]
/** The gamma function by the formula of Lanczos, good to about 14 digits. */
function gamma(z: Z): Z {
  if (z[0] < 0.5) return cdiv([Math.PI, 0], cmul(sin(times(Math.PI, z)), gamma([1 - z[0], -z[1]])))
  const w: Z = [z[0] - 1, z[1]], t: Z = [w[0] + 7.5, w[1]]; let x: Z = [LANCZOS[0], 0]; for (let i = 1; i < 9; i++) x = cadd(x, cdiv([LANCZOS[i], 0], [w[0] + i, w[1]])); return times(Math.sqrt(2 * Math.PI), cmul(x, exp(csub(cmul([w[0] + 0.5, w[1]], ln(t)), t))))
}
const asin = (z: Z): Z => { const w = ln(cadd([-z[1], z[0]], sqrt(cmul([1 - z[0], -z[1]], [1 + z[0], z[1]])))); return [w[1], -w[0]] }
const FAST: Record<string, (z: Z) => Z> = {
  exp, ln, sqrt, sin, cos, sinh, cosh, tan: z => (Math.abs(z[1]) > 20 ? [0, Math.sign(z[1])] : cdiv(sin(z), cos(z))), cot: z => (Math.abs(z[1]) > 20 ? [0, -Math.sign(z[1])] : cdiv(cos(z), sin(z))), sec: z => cdiv(ONE, cos(z)), csc: z => cdiv(ONE, sin(z)), tanh: z => (Math.abs(z[0]) > 20 ? [Math.sign(z[0]), 0] : cdiv(sinh(z), cosh(z))), coth: z => (Math.abs(z[0]) > 20 ? [Math.sign(z[0]), 0] : cdiv(cosh(z), sinh(z))), sech: z => cdiv(ONE, cosh(z)), csch: z => cdiv(ONE, sinh(z)),
  asin, acos: z => { const w = asin(z); return [Math.PI / 2 - w[0], -w[1]] }, atan: z => cmul([0, 0.5], csub(ln([1 + z[1], -z[0]]), ln([1 - z[1], z[0]]))), asinh: z => ln(cadd(z, sqrt(cadd(cmul(z, z), ONE)))), acosh: z => ln(cadd(z, cmul(sqrt([z[0] + 1, z[1]]), sqrt([z[0] - 1, z[1]])))), atanh: z => times(0.5, csub(ln([1 + z[0], z[1]]), ln([1 - z[0], -z[1]]))),
  gamma, factorial: z => gamma([z[0] + 1, z[1]]), conj: z => [z[0], -z[1]], re: z => [z[0], 0], im: z => [z[1], 0], abs: z => [cabs(z), 0], arg: z => [carg(z), 0],
}
for (const [n, f] of [['acoth', 'atanh'], ['asech', 'acosh'], ['acsch', 'asinh']]) FAST[n] = z => FAST[f](cdiv(ONE, z))
const FIXED: Record<string, () => Z> = { i: () => I, pi: () => [Math.PI, 0], e: () => [Math.E, 0], eulergamma: () => [cEulerGamma().toNumber(), 0], phi: () => [(1 + Math.sqrt(5)) / 2, 0] }; void cPi; void cE
/** Whether the formula has a function that needs many digits and more time, so that pictures use fewer dots. */
export const heavy = (e: Expr) => contains(e, x => x.k === 'fn' && !(x.name in FAST))
/** Turns an expression into a function of complex numbers. Logarithms and roots use their principal values. */
export function compileC(e: Expr, v: string): CF {
  switch (e.k) {
    case 'num': { const c: Z = [qToDec(e.v).toNumber(), 0]; return () => c }
    case 'dec': { const c: Z = [e.v.toNumber(), 0]; return () => c }
    case 'sym': { if (e.name === v) return z => z; const c = FIXED[e.name]?.(); if (!c) throw new MathError(`${e.name} has no value yet. Set one with ${e.name} := value.`); return () => c }
    case 'neg': { const f = compileC(e.x, v); return z => times(-1, f(z)) }
    case 'add': { const l = e.a.map(x => compileC(x, v)); return z => { let a = 0, b = 0; for (const f of l) { const q = f(z); a += q[0]; b += q[1] } return [a, b] } }
    case 'mul': { const l = e.a.map(x => compileC(x, v)); return z => { let r = l[0](z); for (let i = 1; i < l.length; i++) r = cmul(r, l[i](z)); return r } }
    case 'div': { const n = compileC(e.n, v), d = compileC(e.d, v); return z => cdiv(n(z), d(z)) }
    case 'pow': { if (e.b.k === 'sym' && e.b.name === 'e') { const f = compileC(e.e, v); return z => exp(f(z)) } const b = compileC(e.b, v), k = compileC(e.e, v); return z => power(b(z), k(z)) }
    case 'fn': {
      const a = e.a.map(x => compileC(x, v)), q = FAST[e.name]; if (q && a.length === 1) return z => q(a[0](z)); const slow = FUNCTIONS[e.name]?.num; if (!slow) throw new MathError(`${e.name} cannot be used with complex numbers here`)
      return z => { try { return withPrec(20, () => { const r = slow(...a.map(f => { const w = f(z); if (!Number.isFinite(w[0]) || !Number.isFinite(w[1])) throw new MathError('no value'); return C.of(w[0], w[1]) })); return [r.re.toNumber(), r.im.toNumber()] as Z }) } catch (x) { if (x instanceof MathError) return [NaN, NaN]; throw x } }
    }
    default: throw new MathError('Enter one expression, such as (z^2 + 1)/(z - 2)', 'syntax')
  }
}
const MIXED = new Set(['conj', 're', 'im', 'abs', 'arg', 'sign', 'floor', 'ceil', 'round', 'mod', 'min', 'max', 'piecewise', 'restrict'])
/** Whether the expression uses the variable in a way that has no complex derivative, such as conj(z) or |z|. */
export const mixed = (e: Expr, v: string) => contains(e, x => x.k === 'fn' && MIXED.has(x.name) && contains(x, y => y.k === 'sym' && y.name === v))
/** The coefficients c(k) of f around a, for k from -m to m, from values on a circle of radius r. */
export function laurent(f: CF, a: Z, r: number, m: number, n = 256): { c: (k: number) => Z; big: number } {
  const w = Array.from({ length: n }, (_, j) => f(cadd(a, polar(r, (2 * Math.PI * (j + 0.5)) / n)))), big = Math.max(...w.map(cabs)); if (!Number.isFinite(big)) throw new MathError('The function has no value at some place on the circle'); void m
  return { big, c: k => { let x = 0, y = 0; w.forEach((q, j) => { const t = (-2 * Math.PI * (((k * (2 * j + 1)) % (2 * n)) / 2)) / n, c = Math.cos(t), s = Math.sin(t); x += q[0] * c - q[1] * s; y += q[0] * s + q[1] * c }); const g = r ** -k / n; return [x * g, y * g] } }
}
/** The first and second derivative from places close by. The error falls with the eighth power of the step. */
export function slopes(f: CF, z: Z, h = 1e-2 * Math.max(1, cabs(z)) ** 0.5): [Z, Z] { const l = laurent(f, z, h, 2, 16); return [l.c(1), times(2, l.c(2))] }
/** Zeros of an analytic function in a box, by Newton's method from a grid of starts. The step is chosen so that zeros of any order are found fast. */
export function zeros(f: CF, [x0, y0, x1, y1]: [number, number, number, number], grid = 22): Z[] {
  const out: Z[] = [], w = Math.max(x1 - x0, y1 - y0)
  for (let i = 0; i <= grid; i++) for (let j = 0; j <= grid; j++) {
    let z: Z = [x0 + ((x1 - x0) * (i + 0.013)) / grid, y0 + ((y1 - y0) * (j + 0.017)) / grid], ok = false
    for (let k = 0; k < 40; k++) {
      let v: Z, d: Z, e: Z; try { v = f(z); if (!v[0] && !v[1]) { ok = true; break } [d, e] = slopes(f, z, 1e-3 * Math.max(1, cabs(z))) } catch { break }
      const s = cdiv(cmul(v, d), csub(cmul(d, d), cmul(v, e))); if (!Number.isFinite(s[0]) || !Number.isFinite(s[1])) break; const l = cabs(s), t = l > w / 6 ? times(w / 6 / l, s) : s; z = csub(z, t); if (z[0] < x0 - w || z[0] > x1 + w || z[1] < y0 - w || z[1] > y1 + w) break; if (l < 1e-13 * Math.max(1, cabs(z))) { ok = true; break } if (k > 30 && l < 1e-8) { ok = true; break }
    }
    // A true zero is small compared with the values around it
    if (ok && z[0] >= x0 - 1e-9 && z[0] <= x1 + 1e-9 && z[1] >= y0 - 1e-9 && z[1] <= y1 + 1e-9 && !out.some(q => cabs(csub(q, z)) < 1e-5 * Math.max(1, cabs(z)))) { try { const near = laurent(f, z, 1e-2, 0, 16).big, v = cabs(f(z)); if ((v <= 1e-7 * near || Number.isNaN(v)) && (winding(f, t => cadd(z, polar(1e-3 * Math.max(1, cabs(z)), 2 * Math.PI * t)), 24) ?? 0) > 0) out.push(z) } catch { /* the place cannot be tested */ } }
  }
  return out.sort((a, b) => cabs(a) - cabs(b) || carg(a) - carg(b))
}
/** How often the values of f go around 0 along a closed path. Steps are halved until every turn is small. Null when f is 0 or has no value on the path. */
export function winding(f: CF, path: (t: number) => Z, parts = 64): number | null {
  let turn = 0; const go = (a: number, va: Z, b: number, vb: Z, d: number): boolean => { const q = cdiv(vb, va), t = carg(q); if (!Number.isFinite(t) || !cabs(va) || !cabs(vb)) return false; if (d >= 3 && Math.abs(t) < 0.8 && cabs(q) > 0.3 && cabs(q) < 3.3) { turn += t; return true } if (d > 26) return false; const m = (a + b) / 2, vm = f(path(m)); return go(a, va, m, vm, d + 1) && go(m, vm, b, vb, d + 1) }
  for (let i = 0; i < parts; i++) if (!go(i / parts, f(path(i / parts)), (i + 1) / parts, f(path((i + 1) / parts)), 2)) return null
  return Math.round(turn / (2 * Math.PI))
}
const GX = [0.1488743389816312, 0.4333953941292472, 0.6794095682990244, 0.8650633666889845, 0.9739065285171717], GW = [0.2955242247147529, 0.2692667193099963, 0.219086362515982, 0.1494513491505806, 0.0666713443086881]
/** The integral of f(z(t)) z'(t) from a to b, with an estimate of the error. */
export function along(g: (t: number) => Z, a: number, b: number, tol = 1e-12): { v: Z; err: number } {
  const rule = (p: number, q: number): Z => { const m = (p + q) / 2, h = (q - p) / 2; let x = 0, y = 0; GX.forEach((s, i) => { for (const e of [s, -s]) { const w = g(m + h * e); x += GW[i] * w[0]; y += GW[i] * w[1] } }); return [x * h, y * h] }
  let err = 0, calls = 0; const go = (p: number, q: number, v: Z, d: number): Z => { const m = (p + q) / 2, l = rule(p, m), r = rule(m, q), s = cadd(l, r), e = cabs(csub(s, v)); if (!Number.isFinite(e)) throw new MathError('The function has no value somewhere on the path'); if (++calls > 40000) throw new MathError('The integral does not settle. The path may go through a singularity.'); if (e < tol * Math.max(1, cabs(s)) || (d > 40)) { err += e; return s } return cadd(go(p, m, l, d + 1), go(m, q, r, d + 1)) }
  const n = 8; let s: Z = [0, 0]; for (let i = 0; i < n; i++) { const p = a + ((b - a) * i) / n, q = a + ((b - a) * (i + 1)) / n; s = cadd(s, go(p, q, rule(p, q), 0)) } return { v: s, err }
}
