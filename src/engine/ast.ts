import type { Decimal } from 'decimal.js'
import { Q, Q0, Q1 } from './rational'

export type RelOp = '=' | '<' | '>' | '<=' | '>=' | '!='

/**
 * The one expression representation used by every module.
 * `neg` and `div` exist only in parsed input, so that it can be echoed as typed.
 * simplify() lowers them to `mul` and `pow`.
 */
export type Expr =
  | { readonly k: 'num'; readonly v: Q }
  | { readonly k: 'dec'; readonly v: Decimal }
  | { readonly k: 'sym'; readonly name: string }
  | { readonly k: 'add'; readonly a: readonly Expr[] }
  | { readonly k: 'mul'; readonly a: readonly Expr[] }
  | { readonly k: 'pow'; readonly b: Expr; readonly e: Expr }
  | { readonly k: 'neg'; readonly x: Expr }
  | { readonly k: 'div'; readonly n: Expr; readonly d: Expr }
  | { readonly k: 'fn'; readonly name: string; readonly a: readonly Expr[] }
  | { readonly k: 'mat'; readonly rows: readonly (readonly Expr[])[] }
  | { readonly k: 'list'; readonly a: readonly Expr[] }
  | { readonly k: 'rel'; readonly op: RelOp; readonly l: Expr; readonly r: Expr }
  | { readonly k: 'assign'; readonly name: string; readonly params: readonly string[] | null; readonly value: Expr; /** Written as value -> name. */ readonly arrow?: true }
export type Of<K extends Expr['k']> = Extract<Expr, { k: K }>

export const num = (v: Q | number | bigint, d: number | bigint = 1): Of<'num'> =>
  ({ k: 'num', v: v instanceof Q ? v : Q.of(v, d) })
export const dec = (v: Decimal): Of<'dec'> => ({ k: 'dec', v })
export const sym = (name: string): Of<'sym'> => ({ k: 'sym', name })
export const add = (...a: Expr[]): Expr => (a.length === 1 ? a[0] : { k: 'add', a })
export const mul = (...a: Expr[]): Expr => (a.length === 1 ? a[0] : { k: 'mul', a })
export const pow = (b: Expr, e: Expr | number): Expr => ({ k: 'pow', b, e: typeof e === 'number' ? num(e) : e })
export const neg = (x: Expr): Expr => ({ k: 'neg', x })
export const sub = (a: Expr, b: Expr): Expr => ({ k: 'add', a: [a, neg(b)] })
export const div = (n: Expr, d: Expr): Expr => ({ k: 'div', n, d })
export const fn = (name: string, ...a: Expr[]): Of<'fn'> => ({ k: 'fn', name, a })
export const mat = (rows: readonly (readonly Expr[])[]): Of<'mat'> => ({ k: 'mat', rows })
export const list = (a: readonly Expr[]): Of<'list'> => ({ k: 'list', a })
export const rel = (op: RelOp, l: Expr, r: Expr): Of<'rel'> => ({ k: 'rel', op, l, r })

export const ZERO = num(Q0), ONE = num(Q1), MINUS1 = num(-1), HALF = num(1, 2), TWO = num(2)
export const PI = sym('pi'), E = sym('e'), I = sym('i'), INF = sym('inf')

export const isNum = (e: Expr): e is Of<'num'> => e.k === 'num'
export const isInt = (e: Expr): e is Of<'num'> & { readonly __int: true } => e.k === 'num' && e.v.isInt()
export const isZero = (e: Expr) => (e.k === 'num' && e.v.isZero()) || (e.k === 'dec' && e.v.isZero())
export const isOne = (e: Expr) => e.k === 'num' && e.v.isOne()
export const isSym = (e: Expr, name?: string): e is Of<'sym'> => e.k === 'sym' && (name === undefined || e.name === name)
export const isFn = (e: Expr, name?: string): e is Of<'fn'> => e.k === 'fn' && (name === undefined || e.name === name)
/** Integer value as a JS number, or null. */
export const intOf = (e: Expr): number | null =>
  e.k === 'num' && e.v.isInt() && e.v.n < 9007199254740991n && e.v.n > -9007199254740991n ? Number(e.v.n) : null

/** Functions whose second argument is a bound variable. */
export const BINDERS = new Set(['sum', 'prod', 'integral', 'diff', 'diffat', 'solve', 'nsolve', 'limit', 'series', 'apart',
  'seq', 'filter', 'map', 'coeff', 'coeffs', 'degree', 'collect', 'completesquare', 'discriminant', 'numint', 'arclen', 'avgvalue', 'volrev', 'arearev', 'curvature', 'tangentline', 'normalline', 'fmin', 'fmax', 'gradient', 'hessian', 'laplacian', 'jacobian', 'laplace', 'invlaplace', 'fourier', 'invfourier', 'ztrans', 'invztrans'])

export function children(e: Expr): readonly Expr[] {
  switch (e.k) {
    case 'add': case 'mul': case 'fn': case 'list': return e.a
    case 'pow': return [e.b, e.e]
    case 'neg': return [e.x]
    case 'div': return [e.n, e.d]
    case 'mat': return e.rows.flat()
    case 'rel': return [e.l, e.r]
    case 'assign': return [e.value]
    default: return []
  }
}
export function mapChildren(e: Expr, f: (x: Expr) => Expr): Expr {
  switch (e.k) {
    case 'add': case 'mul': case 'fn': case 'list': {
      const a = e.a.map(f)
      return a.every((x, i) => x === e.a[i]) ? e : { ...e, a }
    }
    case 'pow': return { ...e, b: f(e.b), e: f(e.e) }
    case 'neg': return { ...e, x: f(e.x) }
    case 'div': return { ...e, n: f(e.n), d: f(e.d) }
    case 'mat': return mat(e.rows.map(r => r.map(f)))
    case 'rel': return { ...e, l: f(e.l), r: f(e.r) }
    case 'assign': return { ...e, value: f(e.value) }
    default: return e
  }
}

const keys = new WeakMap<Expr, string>()
/** Structural identity. Two canonical expressions are equal exactly when their keys are. */
export function key(e: Expr): string {
  let s = keys.get(e)
  if (s !== undefined) return s
  switch (e.k) {
    case 'num': s = e.v.toString(); break
    case 'dec': s = `~${e.v.toString()}`; break
    case 'sym': s = e.name; break
    case 'fn': s = `${e.name}(${e.a.map(key).join(',')})`; break
    case 'mat': s = `[${e.rows.map(r => r.map(key).join(',')).join(';')}]`; break
    case 'rel': s = `(${key(e.l)}${e.op}${key(e.r)})`; break
    case 'assign': s = `${e.name}(${e.params ?? ''}):=${key(e.value)}`; break
    default: s = `(${e.k} ${children(e).map(key).join(' ')})`
  }
  keys.set(e, s)
  return s
}
export const same = (a: Expr, b: Expr) => a === b || key(a) === key(b)

export const CONSTANT_NAMES = new Set(['pi', 'e', 'i', 'phi', 'eulergamma', 'catalan', 'apery', 'inf'])

/** Free symbols, excluding mathematical constants and bound variables. */
export function freeSyms(e: Expr, out = new Set<string>(), bound: readonly string[] = []): Set<string> {
  if (e.k === 'sym') { if (!CONSTANT_NAMES.has(e.name) && !bound.includes(e.name)) out.add(e.name); return out }
  if (e.k === 'fn' && BINDERS.has(e.name) && e.a[1]?.k === 'sym') {
    const inner = [...bound, e.a[1].name]
    freeSyms(e.a[0], out, e.name === 'diff' ? bound : inner)
    e.a.slice(2).forEach(x => freeSyms(x, out, bound))
    return out
  }
  if (e.k === 'assign') { freeSyms(e.value, out, [...bound, ...(e.params ?? [])]); return out }
  children(e).forEach(x => freeSyms(x, out, bound))
  return out
}
const constCache = new WeakMap<Expr, boolean>()
export function isConst(e: Expr): boolean {
  let c = constCache.get(e)
  if (c === undefined) { c = freeSyms(e).size === 0; constCache.set(e, c) }
  return c
}
export function contains(e: Expr, pred: (x: Expr) => boolean): boolean {
  return pred(e) || children(e).some(c => contains(c, pred))
}
export const has = (e: Expr, name: string) => contains(e, x => x.k === 'sym' && x.name === name)
export const nodeCount = (e: Expr): number => 1 + children(e).reduce((s, c) => s + nodeCount(c), 0)

/** Replaces free occurrences of symbols. Bound variables are left alone. */
export function subst(e: Expr, map: ReadonlyMap<string, Expr>): Expr {
  if (!map.size) return e
  if (e.k === 'sym') return map.get(e.name) ?? e
  if (e.k === 'fn' && BINDERS.has(e.name) && e.a[1]?.k === 'sym') {
    const inner = new Map(map)
    inner.delete(e.a[1].name)
    return { ...e, a: e.a.map((x, i) => (i === 0 ? subst(x, inner) : i === 1 ? x : subst(x, map))) }
  }
  return mapChildren(e, x => subst(x, map))
}
