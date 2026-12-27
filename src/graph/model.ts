import { MathError } from '../engine/errors'
import { latexToText, looksLikeLatex } from '../engine/latexInput'
import { compileReal } from '../engine/compile'
import { prepare, type Scope } from '../engine/evaluate'
import { simplify, sub_ } from '../engine/simplify'
import { children, type Expr, freeSyms, has as contains, isFn, isSym, type RelOp, subst, sym } from '../engine/ast'

/** A letter used outside an integral or sum that binds it. phi is also a constant, so freeSyms leaves it out. */
const has = (e: Expr, name: string) => (name === 'phi' ? contains(e, name) : freeSyms(e).has(name))

export type Kind =
  | 'function' | 'functionY' | 'implicit' | 'inequality' | 'polar' | 'polarInequality' | 'parametric' | 'points' | 'field2'
  | 'surface' | 'psurface' | 'implicit3' | 'curve3' | 'spherical' | 'cylindrical' | 'field3' | 'points3' | 'empty' | 'value'
export type F = (...x: number[]) => number
export interface Bound { f: F; strict: boolean }

/** A graph row after parsing: what to draw, with compiled functions. */
export interface Plot {
  kind: Kind
  three: boolean
  /** Meaning depends on `kind`: one function, or one per coordinate. */
  f: F[]
  /** For inequalities: 'ok' if f(x, y) has this sign. */
  op?: RelOp
  /** The resolved expression, for analysis. */
  expr?: Expr
  /** One expression for each coordinate of a curve or a parametric surface. */
  exprs?: Expr[]
  points?: [number, number][]
  points3?: [number, number, number][]
  /** Free letters that need a slider. */
  missing: string[]
  value?: number
}
const PLOT_VARS = ['x', 'y', 'z', 't', 'u', 'v', 'r', 'theta', 'phi', 'rho']
/** r and theta written with x and y. */
const CYLINDER = new Map<string, Expr>([['r', { k: 'fn', name: 'sqrt', a: [{ k: 'add', a: [{ k: 'mul', a: [sym('x'), sym('x')] }, { k: 'mul', a: [sym('y'), sym('y')] }] }] }], ['theta', { k: 'fn', name: 'atan2', a: [sym('y'), sym('x')] }]])
const empty: Plot = { kind: 'empty', three: false, f: [], missing: [] }

/** Splits a tuple "(a, b)" or list into coordinates. */
const tuple = (e: Expr): readonly Expr[] | null => (e.k === 'list' ? e.a : e.k === 'mat' && e.rows.length === 1 ? e.rows[0] : null)

/**
 * Decides what a line of input draws. `prefer3` treats an expression in x and y as a surface.
 * Letters listed in `sliders` are passed as parameters after the plot variables.
 */
export function classify(src: string, scope: Scope, sliders: Record<string, number> = {}, prefer3 = false): Plot {
  if (looksLikeLatex(src)) src = latexToText(src)
  if (!src.trim()) return empty
  const names = Object.keys(sliders)
  const e = prepare(src.replace(/^\s*(?:vector\s*field|field)\s*/i, ''), [...PLOT_VARS, ...names], scope)
  const isField = /^\s*(?:vector\s*field|field)\b/i.test(src)
  const used = freeSyms(e)
  if (has(e, 'phi')) used.add('phi')
  const missing = [...used].filter(v => !PLOT_VARS.includes(v) && !names.includes(v))
  const vals = names.map(n => sliders[n])
  const fn = (x: Expr, vars: string[]): F => {
    // While a letter has no value yet it counts as 1, and the interface offers a slider.
    const all = [...vars, ...names, ...missing], g = compileReal(x, all), rest = [...vals, ...missing.map(() => 1)]
    return vars.length === 1 ? a => g(a, ...rest) : vars.length === 2 ? (a, b) => g(a, b, ...rest) : (a, b, c) => g(a, b, c, ...rest)
  }
  const uses = (x: Expr, ...v: string[]) => v.filter(n => has(x, n))
  const stray = (x: Expr, allowed: string[], what: string) => { const bad = PLOT_VARS.filter(v => has(x, v) && !allowed.includes(v)); if (bad.length) throw new MathError(`${what} can only use ${allowed.join(' and ')}, but this uses ${bad.join(', ')}`) }
  const out = (kind: Kind, f: F[], more: Partial<Plot> = {}): Plot => ({ kind, three: false, f, missing, ...more })

  // f(x) := ... draws the function
  if (e.k === 'assign') {
    if (!e.params) return classifyValue(e.value)
    const p = e.params
    if (p.length === 1) return out('function', [fn(e.value, [p[0]])], { expr: e.value })
    if (p.length === 2) return out('surface', [fn(e.value, p as string[])], { three: true, expr: subst(e.value, new Map(p.map((n, i) => [n, sym('xy'[i])]))) })
    throw new MathError('Only functions of one or two variables can be drawn')
  }
  function classifyValue(x: Expr): Plot { return out('value', [], { value: fn(x, ['x'])(0) }) }

  // Restrictions: y = x^2 {0 < x < 2} applies to the right side
  const unwrap = (x: Expr): [Expr, Expr | null] => (isFn(x, 'restrict') ? [x.a[0], x.a[1]] : [x, null])
  const [body, cond] = unwrap(e)
  const wrap = (x: Expr): Expr => (cond ? { k: 'fn', name: 'restrict', a: [x, cond] } : x)

  const t = tuple(body)
  if (t) {
    if (isField) {
      if (t.length === 2) return out('field2', t.map(c => fn(c, ['x', 'y'])))
      if (t.length === 3) return out('field3', t.map(c => fn(c, ['x', 'y', 'z'])), { three: true })
      throw new MathError('A vector field needs two or three components')
    }
    if (t.length && t.every(p => tuple(p)?.length === 2)) return out('points', [], { points: t.map(p => tuple(p)!.map(c => fn(c, ['x'])(0)) as [number, number]) })
    if (t.length && t.every(p => tuple(p)?.length === 3)) return out('points3', [], { three: true, points3: t.map(p => tuple(p)!.map(c => fn(c, ['x'])(0)) as [number, number, number]) })
    if (t.length === 2) {
      if (!uses(body, 't', 'u', 'v').length) { stray(body, ['t'], 'A point'); return out('points', [], { points: [t.map(c => fn(c, ['t'])(0)) as [number, number]] }) }
      stray(body, ['t'], 'A parametric curve')
      return out('parametric', t.map(c => fn(wrap(c), ['t'])))
    }
    if (t.length === 3) {
      if (uses(body, 'u', 'v').length) { stray(body, ['u', 'v'], 'A parametric surface'); return out('psurface', t.map(c => fn(wrap(c), ['u', 'v'])), { three: true, exprs: t.map(wrap) }) }
      stray(body, ['t'], 'A space curve')
      if (!has(body, 't')) return out('points3', [], { three: true, points3: [t.map(c => fn(c, ['t'])(0)) as [number, number, number]] })
      return out('curve3', t.map(c => fn(wrap(c), ['t'])), { three: true, exprs: t.map(wrap) })
    }
    throw new MathError('Points and curves need two or three coordinates')
  }
  if (body.k === 'rel') {
    const { l, r, op } = body
    if (op === '=') {
      for (const [a, b] of [[l, r], [r, l]]) {
        if (isSym(a, 'z') && !has(b, 'z')) {
          if (uses(b, 'r', 'theta').length && !uses(b, 'x', 'y').length) return out('surface', [((g: F) => (x: number, y: number) => g(Math.hypot(x, y), Math.atan2(y, x)))(fn(wrap(b), ['r', 'theta']))], { three: true, expr: subst(wrap(b), CYLINDER) })
          stray(b, ['x', 'y'], 'A surface z = f(x, y)'); return out('surface', [fn(wrap(b), ['x', 'y'])], { three: true, expr: wrap(b) })
        }
        if (isSym(a, 'rho') && !has(b, 'rho')) { stray(b, ['theta', 'phi'], 'A spherical surface'); return out('spherical', [fn(b, ['theta', 'phi'])], { three: true }) }
        if (isSym(a, 'r') && !has(b, 'r')) {
          if (has(b, 'z') || prefer3) { stray(b, ['theta', 'z'], 'A cylindrical surface'); return out('cylindrical', [fn(b, ['theta', 'z'])], { three: true }) }
          stray(b, ['theta'], 'A polar curve'); return out('polar', [fn(wrap(b), ['theta'])], { expr: b })
        }
        if (has(e, 'z')) continue
        if (isSym(a, 'y') && !has(b, 'y')) { stray(b, ['x'], 'y = f(x)'); return out('function', [fn(wrap(b), ['x'])], { expr: wrap(b) }) }
        if (isSym(a, 'x') && !has(b, 'x')) { stray(b, ['y'], 'x = f(y)'); return out('functionY', [fn(wrap(b), ['y'])], { expr: wrap(b) }) }
      }
      const d = sub_(simplify(l), simplify(r))
      if (has(d, 'z')) { stray(d, ['x', 'y', 'z'], 'An implicit surface'); return out('implicit3', [fn(d, ['x', 'y', 'z'])], { three: true, expr: d }) }
      if (uses(d, 'r', 'theta').length) return out('implicit', [((g: F) => (x: number, y: number) => g(Math.hypot(x, y), Math.atan2(y, x)))(fn(d, ['r', 'theta']))])
      stray(d, ['x', 'y'], 'An implicit curve')
      return out('implicit', [fn(wrap(d), ['x', 'y'])], { expr: d })
    }
    const d = sub_(simplify(l), simplify(r))
    if (has(d, 'z')) throw new MathError('Inequalities can be drawn in two dimensions only')
    if (uses(d, 'r', 'theta').length) {
      stray(d, ['r', 'theta'], 'A polar inequality')
      const g = fn(d, ['r', 'theta'])
      return out('polarInequality', [(x, y) => { const a = Math.atan2(y, x); return g(Math.hypot(x, y), a < 0 ? a + 2 * Math.PI : a) }], { op })
    }
    stray(d, ['x', 'y'], 'An inequality')
    return out('inequality', [fn(d, ['x', 'y'])], { op })
  }
  if (isFn(body, 'and')) {
    const rels = children(body)
    if (!rels.every(x => x.k === 'rel')) throw new MathError('This condition cannot be drawn')
    // 0 < y < x: positive inside every part
    const gs = rels.map(x => { if (x.k !== 'rel') throw new MathError('This condition cannot be drawn'); const g = fn(sub_(simplify(x.l), simplify(x.r)), ['x', 'y']); return x.op[0] === '>' ? g : (a: number, b: number) => -g(a, b) })
    return out('inequality', [(x, y) => { let m = Infinity; for (const g of gs) { const w = g(x, y); if (!(w === w)) return NaN; if (w < m) m = w } return m }], { op: rels.some(x => x.k === 'rel' && !x.op.includes('=')) ? '>' : '>=' })
  }
  if (has(e, 'z') || uses(e, 'x', 'y').length === 2) {
    if (has(e, 'z')) throw new MathError('Write an equation such as x^2 + y^2 + z^2 = 9 to draw a surface')
    return out('surface', [fn(wrap(body), ['x', 'y'])], { three: true, expr: wrap(body) })
  }
  if (has(e, 'theta') && !has(e, 'x')) return out('polar', [fn(wrap(body), ['theta'])], { expr: body })
  if (has(e, 't') && !has(e, 'x')) return out('function', [fn(wrap(body), ['t'])], { expr: wrap(body) })
  if (has(e, 'y') && !has(e, 'x')) return out('functionY', [fn(wrap(body), ['y'])], { expr: wrap(body) })
  if (!has(e, 'x') && !used.size) { const v = fn(body, ['x'])(0); return out('function', [() => v], { expr: body, value: v }) }
  stray(body, ['x'], 'y = f(x)')
  return out('function', [fn(wrap(body), ['x'])], { expr: wrap(body) })
}

/**
 * Decides what a line of input draws in the 3D section. Everything that makes sense in the plane has a
 * meaning in space too: y = x^2 is a wall over the parabola, and a point (a, b) lies on the floor z = 0.
 */
export function classify3(src: string, scope: Scope, sliders: Record<string, number> = {}): Plot {
  const p = classify(src, scope, sliders, true)
  if (p.three || p.kind === 'empty') return p
  const text = looksLikeLatex(src) ? latexToText(src) : src, equation = /(?<![:<>!])=/.test(text) && !/^\s*[A-Za-z]\w*\([^()]*\)\s*=/.test(text)
  const [f, g] = p.f, up = (kind: Kind, h: F[], more: Partial<Plot> = {}): Plot => ({ kind, three: true, f: h, missing: p.missing, ...more }), floor: F = () => 0
  switch (p.kind) {
    case 'function': return equation ? up('implicit3', [(x, y) => y - f(x)], { expr: p.expr && sub_(sym('y'), p.expr) }) : up('surface', [x => f(x)], { expr: p.expr, value: p.value })
    case 'functionY': return equation ? up('implicit3', [(x, y) => x - f(y)], { expr: p.expr && sub_(sym('x'), p.expr) }) : up('surface', [(_, y) => f(y)], { expr: p.expr })
    case 'implicit': return up('implicit3', [(x, y) => f(x, y)], { expr: p.expr })
    case 'polar': return up('cylindrical', [t => f(t)])
    case 'parametric': return up('curve3', [f, g, floor])
    case 'points': return up('points3', [], { points3: p.points!.map(([a, b]) => [a, b, 0]) })
    case 'field2': return up('field3', [(x, y) => f(x, y), (x, y) => g(x, y), floor])
    case 'value': return up('surface', [() => p.value!], { value: p.value })
    default: throw new MathError('Regions with < or > are drawn in the 2D graph. In 3D, write an equation with =.')
  }
}
