import { antiderivative, diff } from './calculus'
import { MathError } from './errors'
import { expand, factorExpr, isZeroExpr, simplifyFull } from './algebra'
import { type Multi, type Range, regionIntegral, type Working } from './regions'
import { toLatex, toText } from './print'
import { add_, mul_, neg_, pow_, simplify, sub_ } from './simplify'
import { type Expr, has, isNum, isZero, key, num, type Of, subst, sym, ZERO } from './ast'

/** Fields in the plane and in space: gradient, divergence, curl, potentials, and integrals along curves and over surfaces. */
export const AXES = ['x', 'y', 'z']
/** Takes the lowest power of a root such as (x² + y²)^(1/2) out of a sum, so that the rest can cancel. */
function gather(e: Expr): Expr {
  const roots = (t: Expr) => (t.k === 'mul' ? t.a : [t]).filter((p): p is Of<'pow'> => p.k === 'pow' && p.b.k === 'add' && isNum(p.e) && !p.e.v.isInt())
  const x = expand(e), b = x.k === 'add' ? roots(x.a[0])[0]?.b : undefined
  if (!b || x.k !== 'add') return e
  const all = x.a.map(t => roots(t).find(p => key(p.b) === key(b)))
  if (!all.every(p => p)) return e
  const low = all.map(p => (p!.e as Of<'num'>).v).reduce((p, q) => (q.cmp(p) < 0 ? q : p)), out = pow_(b, num(low)), rest = simplifyFull(expand(add_(...x.a.map(t => mul_(t, pow_(b, num(low.neg())))))))
  return mul_(out, rest)
}
/** The shortest of the simplified, expanded and factored forms. */
export const shorter = (e: Expr) => { const s = simplifyFull(gather(simplifyFull(e))), c = [s]; for (const f of [expand, factorExpr]) try { c.push(f(s)) } catch (err) { if (!(err instanceof MathError)) throw err } return c.reduce((p, q) => (toText(q).length < toText(p).length ? q : p)) }
const d = (e: Expr, v: string) => shorter(diff(e, v))
export const gradient = (f: Expr, vars: string[]) => vars.map(v => d(f, v))
export const divergence = (F: Expr[], vars = AXES) => shorter(add_(...F.map((p, i) => diff(p, vars[i]))))
export const laplacian = (f: Expr, vars: string[]) => shorter(add_(...vars.map(v => diff(diff(f, v), v))))
/** The curl of a field in space. In the plane it is the one part that points out of the plane. */
export function curl(F: Expr[]): Expr[] {
  const at = (i: number, j: number) => shorter(sub_(diff(F[j], AXES[i]), diff(F[i], AXES[j])))
  return F.length === 2 ? [at(0, 1)] : [at(1, 2), neg(at(0, 2)), at(0, 1)]
}
const neg = (e: Expr) => shorter(neg_(e))
export const cross = (a: Expr[], b: Expr[]) => [[1, 2], [2, 0], [0, 1]].map(([i, j]) => shorter(sub_(mul_(a[i], b[j]), mul_(a[j], b[i]))))
export const dot = (a: Expr[], b: Expr[]) => add_(...a.map((x, i) => mul_(x, b[i])))
export const size = (a: Expr[]) => shorter(pow_(shorter(add_(...a.map(x => pow_(x, 2)))), num(1, 2)))
export const vec = (a: Expr[]) => `\\left(${a.map(toLatex).join(',\\;')}\\right)`

/** f with grad f = F, or null when there is none or it was not found. */
export function potential(F: Expr[], steps?: Working[]): Expr | null {
  if (!curl(F).every(isZeroExpr)) return null
  let f: Expr = ZERO
  for (let i = 0; i < F.length; i++) {
    const rest = shorter(sub_(F[i], diff(f, AXES[i])))
    if (AXES.slice(0, i).some(v => has(rest, v))) return null
    const G = isZero(rest) ? ZERO : antiderivative(rest, AXES[i])
    if (!G) return null
    steps?.push({ title: i ? `Integrate what is still missing from the part for ${AXES[i]}` : 'Integrate the first part of the field with respect to x', latex: `\\int ${rest.k === 'add' ? `\\left(${toLatex(rest)}\\right)` : toLatex(rest)}\\,\\mathrm{d}${AXES[i]}=${toLatex(G)}` })
    f = add_(f, G)
  }
  f = shorter(f)
  return F.every((p, i) => isZeroExpr(simplify(sub_(diff(f, AXES[i]), p)))) ? f : null
}
/** The parts of a list such as (x, y, z), or null for an ordinary expression. */
export function partsOf(e: Expr, what: string): Expr[] | null {
  const a = e.k === 'list' ? [...e.a] : e.k === 'mat' && (e.rows.length === 1 || e.rows[0].length === 1) ? e.rows.flat() : null
  if (a && (a.length < 2 || a.length > 3)) throw new MathError(`${what} needs two or three parts, such as (x y, y z, z x)`, 'syntax')
  if (e.k === 'mat' && !a) throw new MathError(`${what} needs one row of parts, such as (x y, y z, z x)`, 'syntax')
  return a
}
const onto = (e: Expr, r: Expr[]) => shorter(subst(e, new Map(r.map((p, i) => [AXES[i], p]))))
const only = (e: Expr[], n: number, what: string) => { const bad = AXES.slice(n).find(v => e.some(x => has(x, v))); if (bad) throw new MathError(`The ${what} has no ${bad}, but the function uses it`, 'syntax') }

export interface Along extends Multi { integrand: Expr; asked: string; potential: Expr | null; ranges: Range[] }
/** The integral of a function or a field along r(t). */
export function lineIntegral(f: Expr, r: Expr[], t: string, a: Expr, b: Expr): Along {
  const F = partsOf(f, 'A field'), dr = r.map(p => d(p, t)), T = toLatex(sym(t)), steps: Working[] = [{ title: 'Differentiate the path', latex: `\\mathbf{r}'\\left(${T}\\right)=${vec(dr)}` }]
  if (F && F.length !== r.length) throw new MathError(`The field has ${F.length} parts and the path has ${r.length}. Both need the same number.`, 'type')
  only(F ?? [f], r.length, 'path')
  let g: Expr
  if (F) { const on = F.map(p => onto(p, r)); g = shorter(dot(on, dr)); steps.push({ title: 'Put the path into the field', latex: `\\mathbf{F}\\left(\\mathbf{r}\\left(${T}\\right)\\right)=${vec(on)}` }, { title: 'Multiply part by part and add up', latex: `\\mathbf{F}\\cdot\\mathbf{r}'=${toLatex(g)}` }) } else { const s = size(dr), on = onto(f, r); g = shorter(mul_(on, s)); steps.push({ title: 'The length of a small piece of the path', latex: `\\left|\\mathbf{r}'\\left(${T}\\right)\\right|=${toLatex(s)}` }, { title: 'Put the path into the function, times that length', latex: toLatex(g) }) }
  const ranges = [{ v: t, a, b }], m = regionIntegral(g, ranges), P = F && potential(F)
  return { ...m, steps: [...steps, ...m.steps], integrand: g, asked: F ? '\\int_{C}\\mathbf{F}\\cdot\\mathrm{d}\\mathbf{r}' : '\\int_{C}f\\,\\mathrm{d}s', potential: P, ranges }
}
/** The integral of a function over a surface r(u, v), or the flow of a field through it. */
export function surfaceIntegral(f: Expr, r: Expr[], ranges: Range[]): Along {
  if (r.length !== 3) throw new MathError('A surface needs three parts, x, y and z, such as (u, v, u^2 + v^2)', 'syntax')
  if (ranges.length !== 2) throw new MathError('A surface needs two letters with their ranges', 'syntax')
  const F = partsOf(f, 'A field'), [u, v] = ranges.map(x => x.v), ru = r.map(p => d(p, u)), rv = r.map(p => d(p, v)), n = cross(ru, rv), U = toLatex(sym(u)), V = toLatex(sym(v))
  if (F && F.length !== 3) throw new MathError('The field needs three parts, one for each of x, y and z', 'type')
  if (n.every(isZeroExpr)) throw new MathError('This is a curve or a point and not a surface', 'type')
  const steps: Working[] = [{ title: `Differentiate the surface with respect to ${u} and ${v}`, latex: `\\mathbf{r}_{${U}}=${vec(ru)},\\quad\\mathbf{r}_{${V}}=${vec(rv)}` }, { title: 'The cross product stands straight on the surface', latex: `\\mathbf{r}_{${U}}\\times\\mathbf{r}_{${V}}=${vec(n)}` }]
  let g: Expr
  if (F) { const on = F.map(p => onto(p, r)); g = shorter(dot(on, n)); steps.push({ title: 'Put the surface into the field, and multiply part by part', latex: `\\mathbf{F}\\cdot\\left(\\mathbf{r}_{${U}}\\times\\mathbf{r}_{${V}}\\right)=${toLatex(g)}` }) } else { const s = size(n); g = shorter(mul_(onto(f, r), s)); steps.push({ title: 'The area of a small piece of the surface', latex: `\\left|\\mathbf{r}_{${U}}\\times\\mathbf{r}_{${V}}\\right|=${toLatex(s)}` }, { title: 'Put the surface into the function, times that area', latex: toLatex(g) }) }
  const m = regionIntegral(g, ranges)
  return { ...m, steps: [...steps, ...m.steps], integrand: g, asked: F ? '\\iint_{S}\\mathbf{F}\\cdot\\mathrm{d}\\mathbf{S}' : '\\iint_{S}f\\,\\mathrm{d}S', potential: null, ranges }
}
export const same = (a: Expr, b: Expr) => key(a) === key(b) || isZeroExpr(sub_(a, b))
