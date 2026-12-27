import type { SolverId } from '../engine/cas'
import { type Expr, freeSyms, intOf, isFn, isSym, type Of } from '../engine/ast'
import { odeTypeset } from '../engine/ode'
import { emptyScope, names, readInput, type Scope } from '../engine/evaluate'
import { parse } from '../engine/parser'
import { toLatex, toText } from '../engine/print'

export type CasField = 'f' | 'g' | 'v' | 'a' | 'b' | 'n' | 'c'
export type CasFields = Partial<Record<CasField, string>>
export const GROUPS = ['Equations', 'Algebra', 'Calculus', 'Several variables', 'Differential equations'] as const
export interface Solver {
  id: SolverId; name: string; group: (typeof GROUPS)[number]; hint: string
  /** The fields in their order, each with its label. `f`, `g`, `a` and `b` take textbook input; `v`, `n` and `c` take plain text. */
  fields: [CasField, string][]
  button: string
  /** The smallest and the largest number of lines, where a letter, its start and its end are filled in on each line of `v`, `a` and `b`. */
  rows?: [number, number]
  /** Fields filled in with calculator text. The first one is shown when the page is new. */
  examples: CasFields[]
}
export const SOLVERS: Solver[] = [
  { id: 'equation', name: 'Equation', group: 'Equations', hint: 'Every solution of one equation, real and complex, with the working', fields: [['f', 'Equation'], ['v', 'Solve for']], button: 'Solve', examples: [{ f: 'x^2 = 5x - 6' }, { f: 'x^2 + x - 1 = 0' }, { f: '1/x + 1/(x+1) = 3/2' }, { f: 'e^(2x) - 3e^x + 2 = 0' }, { f: 'a x^2 + b x + c = 0', v: 'x' }] },
  { id: 'system', name: 'System of equations', group: 'Equations', hint: 'Several equations at once, straight or curved', fields: [['f', 'Equations'], ['v', 'Unknowns']], button: 'Solve', examples: [{ f: 'x + y = 3\nx - y = 1' }, { f: 'x^2 + y^2 = 25\ny = x + 1' }, { f: 'x + y + z = 6\n2y + 5z = -4\n2x + 5y - z = 27' }] },
  { id: 'inequality', name: 'Inequality', group: 'Equations', hint: 'All values that make <, >, ≤ or ≥ true', fields: [['f', 'Inequality'], ['v', 'Solve for']], button: 'Solve', examples: [{ f: 'x^2 - 4 > 0' }, { f: '(x-1)/(x+2) >= 0' }, { f: 'abs(x - 3) < 5' }] },
  { id: 'numeric', name: 'Solve near a guess', group: 'Equations', hint: "Newton's method, for equations without an exact solution", fields: [['f', 'Equation'], ['v', 'Solve for'], ['a', 'Start near']], button: 'Solve', examples: [{ f: 'cos(x) = x', a: '1' }, { f: 'x e^x = 5', a: '1' }] },
  { id: 'simplify', name: 'Simplify', group: 'Algebra', hint: 'The shortest equal form', fields: [['f', 'Expression']], button: 'Simplify', examples: [{ f: '(x^2 - 1)/(x - 1)' }, { f: 'sin(x)^2 + cos(x)^2' }] },
  { id: 'expand', name: 'Expand', group: 'Algebra', hint: 'Multiply out products and powers', fields: [['f', 'Expression']], button: 'Expand', examples: [{ f: '(x + 1)^3' }, { f: '(a + b)(a - b)' }] },
  { id: 'factor', name: 'Factor', group: 'Algebra', hint: 'Write a polynomial as a product', fields: [['f', 'Expression']], button: 'Factor', examples: [{ f: 'x^4 - 1' }, { f: '6x^2 + x - 2' }, { f: 'x^3 - y^3' }] },
  { id: 'substitute', name: 'Substitute', group: 'Algebra', hint: 'Put a number or an expression in place of a letter', fields: [['f', 'Expression'], ['v', 'Replace'], ['a', 'With']], button: 'Substitute', examples: [{ f: 'x^2 + 2x', v: 'x', a: 't - 1' }, { f: '(x + 1)/(x - 1)', v: 'x', a: '3' }] },
  { id: 'divide', name: 'Divide polynomials', group: 'Algebra', hint: 'Quotient and remainder by long division', fields: [['f', 'Divide'], ['g', 'By']], button: 'Divide', examples: [{ f: 'x^3 - 2x^2 - 4', g: 'x - 3' }, { f: 'x^4 - 1', g: 'x^2 + 1' }] },
  { id: 'gcd', name: 'Common divisor', group: 'Algebra', hint: 'The greatest common divisor and the least common multiple of two polynomials, with any letters', fields: [['f', 'First polynomial'], ['g', 'Second polynomial']], button: 'Find both', examples: [{ f: 'x^2 - y^2', g: 'x^2 + 2x y + y^2' }, { f: 'x^3 - 1', g: 'x^2 + x - 2' }] },
  { id: 'apart', name: 'Partial fractions', group: 'Algebra', hint: 'Split a quotient of polynomials into simple fractions', fields: [['f', 'Quotient'], ['v', 'Variable']], button: 'Split', examples: [{ f: '1/(x^2 - 1)' }, { f: '(x + 1)/(x^2 (x - 1))' }, { f: '(x^3 + 2)/(x^2 + x)' }] },
  { id: 'derivative', name: 'Derivative', group: 'Calculus', hint: 'With each rule that is used, of any order, also at a point', fields: [['f', 'Function'], ['v', 'With respect to'], ['n', 'Order'], ['a', 'At the point (optional)']], button: 'Differentiate', examples: [{ f: 'x^2 sin(x)' }, { f: 'ln(x^2 + 1)' }, { f: 'x^4', n: '2', a: '2' }] },
  { id: 'indefinite', name: 'Indefinite integral', group: 'Calculus', hint: 'The antiderivative F(x) + C, with each method that is used', fields: [['f', 'Function'], ['v', 'With respect to']], button: 'Integrate', examples: [{ f: 'x e^x' }, { f: '1/(x^2 - 1)' }, { f: 'sin(x)^3' }, { f: 'sqrt(1 - x^2)' }, { f: '1/(1 + e^x)' }] },
  { id: 'integral', name: 'Definite integral', group: 'Calculus', hint: 'The value between two limits, which can be infinite', fields: [['f', 'Function'], ['v', 'With respect to'], ['a', 'From'], ['b', 'To']], button: 'Integrate', examples: [{ f: 'x^2', a: '0', b: '3' }, { f: 'e^(-x^2)', a: '-inf', b: 'inf' }, { f: '1/x^2', a: '1', b: 'inf' }] },
  { id: 'limit', name: 'Limit', group: 'Calculus', hint: 'What a function approaches, from both sides or from one', fields: [['f', 'Function'], ['v', 'Variable'], ['a', 'Approaches'], ['n', 'From']], button: 'Find the limit', examples: [{ f: 'sin(x)/x', a: '0' }, { f: '(1 + 1/x)^x', a: 'inf' }, { f: '(1 - cos(x))/x^2', a: '0' }, { f: '1/x', a: '0' }, { f: '1/x', a: '0', n: 'right' }] },
  { id: 'continuity', name: 'Continuity', group: 'Calculus', hint: 'Where a function is continuous, and the holes, jumps and gaps where it is not', fields: [['f', 'Function'], ['v', 'Variable'], ['a', 'At the point (optional)']], button: 'Test', examples: [{ f: '(x^2 - 1)/(x - 1)' }, { f: 'piecewise(x < 1, x^2, 3 - x)' }, { f: 'sqrt(4 - x^2)' }, { f: 'tan(x)' }, { f: 'sin(x)/x', a: '0' }] },
  { id: 'series', name: 'Series', group: 'Calculus', hint: 'A Taylor series: the function as a sum of powers around a centre', fields: [['f', 'Function'], ['v', 'Variable'], ['a', 'Around'], ['n', 'Highest power']], button: 'Expand as a series', examples: [{ f: 'sin(x)', a: '0', n: '7' }, { f: 'ln(x)', a: '1', n: '4' }, { f: '1/(1 - x)', a: '0', n: '5' }, { f: 'e^(sin(x))', a: '0', n: '4' }] },
  { id: 'sum', name: 'Sum', group: 'Calculus', hint: 'Add the terms of a sequence. The end can be infinite, and then the sum is tested for convergence.', fields: [['f', 'Term'], ['v', 'Counter'], ['a', 'From'], ['b', 'To']], button: 'Add up', examples: [{ f: 'k^2', v: 'k', a: '1', b: '10' }, { f: '1/2^k', v: 'k', a: '0', b: 'inf' }, { f: '1/k^2', v: 'k', a: '1', b: 'inf' }, { f: 'x^k/k!', v: 'k', a: '0', b: 'inf' }, { f: '1/k', v: 'k', a: '1', b: 'inf' }] },
  { id: 'product', name: 'Product', group: 'Calculus', hint: 'Multiply the terms of a sequence', fields: [['f', 'Factor'], ['v', 'Counter'], ['a', 'From'], ['b', 'To']], button: 'Multiply', examples: [{ f: 'k', v: 'k', a: '1', b: '5' }, { f: '1 - 1/k^2', v: 'k', a: '2', b: '10' }] },
  { id: 'multi', name: 'Multiple integral', group: 'Several variables', hint: 'A double or triple integral over a region. List the innermost letter first: its limits can use the letters below it.', rows: [2, 3], fields: [['f', 'Function'], ['n', 'Coordinates'], ['v', 'Letter'], ['a', 'From'], ['b', 'To']], button: 'Integrate', examples: [{ f: 'x y', v: 'y\nx', a: '0\n0', b: 'x\n1' }, { f: 'x^2 + y^2', n: 'polar', v: 'r\ntheta', a: '0\n0', b: '2\n2pi' }, { f: 'x + y z', v: 'z\ny\nx', a: '0\n0\n0', b: 'x\n2\n1' }, { f: '1', n: 'spherical', v: 'rho\nphi\ntheta', a: '0\n0\n0', b: 'R\npi\n2pi' }] },
  { id: 'field', name: 'Gradient, divergence, curl', group: 'Several variables', hint: 'Enter a function for its gradient, or a field of two or three parts for its divergence, curl and potential', fields: [['f', 'Function or field'], ['a', 'At the point (optional)']], button: 'Work out', examples: [{ f: 'x^2 y + z' }, { f: '(x y, y z, z x)' }, { f: '(2x y, x^2)' }, { f: 'x^2 + y^2', a: '(1, 2)' }] },
  { id: 'line', name: 'Line integral', group: 'Several variables', hint: 'Along a path: the work of a field, or a function times the length', fields: [['f', 'Function or field of x, y, z'], ['g', 'Path'], ['v', 'Letter of the path'], ['a', 'From'], ['b', 'To']], button: 'Integrate', examples: [{ f: '(-y, x)', g: '(cos(t), sin(t))', a: '0', b: '2pi' }, { f: '(2x y, x^2)', g: '(t, t^2)', a: '0', b: '1' }, { f: 'z', g: '(cos(t), sin(t), t)', a: '0', b: '2pi' }] },
  { id: 'surface', name: 'Surface integral', group: 'Several variables', hint: 'Over a surface: the flow of a field through it, or a function times the area', rows: [2, 2], fields: [['f', 'Function or field of x, y, z'], ['g', 'Surface'], ['v', 'Letter'], ['a', 'From'], ['b', 'To']], button: 'Integrate', examples: [{ f: '(x, y, z)', g: '(sin(u)cos(v), sin(u)sin(v), cos(u))', v: 'u\nv', a: '0\n0', b: 'pi\n2pi' }, { f: 'z', g: '(u, v, 1 - u - v)', v: 'v\nu', a: '0\n0', b: '1 - u\n1' }] },
  { id: 'ode', name: 'Differential equation', group: 'Differential equations', hint: "Equations with y', y'' or dy/dx, with or without starting values", fields: [['f', 'Equation'], ['v', 'y depends on'], ['c', 'Starting values (optional)']], button: 'Solve', examples: [{ f: "y' = x y" }, { f: "y' + 2y = x", c: 'y(0) = 1' }, { f: "y'' + y = 0", c: "y(0) = 1, y'(0) = 0" }, { f: "y'' - 3y' + 2y = e^x" }, { f: "y' = x^2 + y^2", c: 'y(0) = 0' }] },
  { id: 'odes', name: 'System of differential equations', group: 'Differential equations', hint: "Equations such as x' = 2x + y, with equilibrium points and a phase portrait", fields: [['f', 'Equations'], ['v', 'They depend on'], ['c', 'Starting values (optional)']], button: 'Solve', examples: [{ f: "x' = x + y\ny' = 4x + y" }, { f: "x' = -x + 2y\ny' = -2x - y", c: 'x(0) = 3, y(0) = 0' }, { f: "x' = x(3 - x - 2y)\ny' = y(2 - x - y)" }, { f: "x' = y\ny' = -sin(x)", c: 'x(0) = 1, y(0) = 0' }, { f: "x' = x - x y\ny' = x y - y", c: 'x(0) = 2, y(0) = 1' }] },
]
export const solverOf = (id: string | undefined) => SOLVERS.find(s => s.id === id) ?? SOLVERS[0]

const MATH = new Set<CasField>(['f', 'g', 'a', 'b'])
/** Calculator text as LaTeX for the textbook editor. */
const typeset = (t: string, s: Scope, ode = false) => t.split('\n').map(l => { try { return ode ? odeTypeset(l, names(s)) : toLatex(parse(l, names(s))) } catch { return l } }).join('\n')
/** The saved form entries for a solver. Every field is written, so that nothing of an earlier question stays behind. */
export function formOf(id: SolverId, f: CasFields, s: Scope = emptyScope()): Record<string, string> {
  return Object.fromEntries(solverOf(id).fields.map(([k]) => [`cas.${id}.${k}`, f[k] ? (MATH.has(k) ? typeset(f[k], s, id === 'ode' || id === 'odes') : f[k]) : '']))
}
/** Calculator text for the ranges of a multiple integral, as form entries. */
export const formRows = (f: CasFields) => Object.fromEntries((['v', 'a', 'b'] as const).map(k => [`cas.multi.${k}`, k === 'v' ? f.v ?? '' : typeset(f[k] ?? '', emptyScope())]))
/** What is filled in for a solver now. A page that was never used shows its first example. */
export function fieldsIn(form: Record<string, string>, id: SolverId): CasFields {
  const first = formOf(id, solverOf(id).examples[0])
  return Object.fromEntries(solverOf(id).fields.map(([k]) => [k, form[`cas.${id}.${k}`] ?? first[`cas.${id}.${k}`]]))
}

/** The solver that answers a request such as solve(x^2 = 4, x), or null. */
export function casOf(src: string, s: Scope): { id: SolverId; fields: CasFields } | null {
  let e: Expr
  try { e = readInput(src, s) } catch { return null }
  if (e.k !== 'fn') return null
  const [f, v, a, b] = e.a, t = (x?: Expr) => (x ? toText(x) : ''), at = (id: SolverId, fields: CasFields) => ({ id, fields })
  switch (e.name) {
    case 'solve': {
      if (f.k === 'list') return at('system', { f: f.a.map(t).join('\n'), v: v?.k === 'list' ? v.a.map(t).join(', ') : t(v) })
      return at(f.k === 'rel' && f.op !== '=' ? 'inequality' : 'equation', { f: t(f), v: t(v) })
    }
    case 'nsolve': return at('numeric', { f: t(f), v: t(v), a: t(a) })
    case 'simplify': case 'expand': case 'factor': return at(e.name, { f: t(f) })
    case 'diff': return at('derivative', { f: t(f), v: t(v), n: t(a) })
    case 'diffat': {
      const inner = isFn(f, 'diff') && f.a[1] && isSym(f.a[1], (v as Of<'sym'>).name) ? f : null
      return at('derivative', inner ? { f: t(inner.a[0]), v: t(v), n: String((Number(t(inner.a[2])) || 1) + 1), a: t(a) } : { f: t(f), v: t(v), a: t(a) })
    }
    case 'gcd': return e.a.length === 2 && e.a.some(x => freeSyms(x).size) ? at('gcd', { f: t(f), g: t(v) }) : null
    case 'integral': {
      // Integrals inside each other are one multiple integral
      const all: Expr[][] = []
      let g: Expr = e
      while (isFn(g, 'integral') && g.a.length === 4) { all.unshift([...g.a]); g = g.a[0] }
      if (all.length === 2 || all.length === 3) return at('multi', { f: t(g), v: all.map(x => t(x[1])).join('\n'), a: all.map(x => t(x[2])).join('\n'), b: all.map(x => t(x[3])).join('\n') })
      return a ? at('integral', { f: t(f), v: t(v), a: t(a), b: t(b) }) : at('indefinite', { f: t(f), v: t(v) })
    }
    case 'limit': return at('limit', { f: t(f), v: t(v), a: t(a), n: b ? (intOf(b) === 1 ? 'right' : 'left') : '' })
    case 'series': return at('series', { f: t(f), v: t(v), a: a ? t(a) : '0', n: b ? t(b) : '5' })
    case 'apart': return at('apart', { f: t(f), v: t(v) })
    case 'sum': case 'prod': return at(e.name === 'sum' ? 'sum' : 'product', { f: t(f), v: t(v), a: t(a), b: t(b) })
  }
  return null
}
