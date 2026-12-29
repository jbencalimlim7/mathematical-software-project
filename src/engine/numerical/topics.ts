import { CURVES } from './interpolate'
import { AREAS } from './quadrature'
import { LOWS } from './optimise'
import { GRIDS, PDES } from './pde'
import { ROOTS } from './roots'
import { STEPPERS } from './steppers'
import { PLANS } from '../optimize/topics'
import { BENCHES } from '../workbenches'
import type { TopicId } from './types'

/** What each topic of the Numerical page asks for. The page draws its boxes from this list, and the engine takes its defaults from it. */
export type Fields = Record<string, string>
export interface Box {
  k: string; label: string
  /** `math` takes textbook input, `lines` one equation on each line, `grid` rows of numbers, `area` plain text on several lines, `whole` a whole number with arrows, and `shape` the corners of a shape that can be drawn. */
  kind: 'math' | 'lines' | 'grid' | 'whole' | 'number' | 'text' | 'choice' | 'area' | 'shape'
  or: string; hint?: string; min?: number; max?: number
  options?: [string, string][]
  /** Text files that can be opened into the box. */
  file?: string
  /** Letters of one width, for programs and grids. */
  mono?: boolean
  /** Kept under "More settings". */
  more?: boolean
  when?: (f: Fields) => boolean
  /** For `lines`: what one line is called, and how many there can be. */
  each?: string; most?: number
  /** A text box as wide as the form. */
  full?: boolean
  /** A slider under the box, as smallest value, largest value and step. */
  slide?: [number, number, number]
  /** One text for all topics of the page. */
  shared?: boolean
  /** A slider for every letter of a text such as r = 0.5, K = 100. */
  dials?: boolean
}
export interface Choice { id: string; name: string; about: string; /** The heading in the list of methods. */ group?: string }
export interface Topic { id: TopicId; name: string; hint: string; button: string; methods: (f: Fields) => Choice[]; boxes: Box[]; examples: Fields[]; /** Short names for the examples. */ tags?: string[]; /** Signs that are hard to type, as keys under the boxes. */ keys?: string[] }

const TOL: Box = { k: 'tol', label: 'Tolerance', kind: 'number', or: '1e-10', more: true }
const steps = (or = '50', max = 1000): Box => ({ k: 'max', label: 'Most steps', kind: 'whole', or, min: 1, max, more: true })
const is = (k: string, ...v: string[]) => (f: Fields) => v.includes(f[k])
const several = (f: Fields) => !LOWS.find(m => m.id === f.method)?.one, moving = is('kind', 'heat', 'wave')
export const deriv = [
  { id: 'central', name: 'Central difference', about: 'Uses one point on each side. The error falls with h².' },
  { id: 'forward', name: 'Forward difference', about: 'Uses the point and one after it. The error falls with h.' },
  { id: 'backward', name: 'Backward difference', about: 'Uses the point and one before it. The error falls with h.' },
  { id: 'five', name: 'Five-point formula', about: 'Uses two points on each side. The error falls with h⁴.' },
  { id: 'richardson', name: 'Richardson extrapolation', about: 'Halves h again and again, and combines the results so that their errors cancel.' },
] as const
export type DerivMethod = (typeof deriv)[number]['id']

export const TOPICS: Topic[] = [
  { id: 'roots', name: 'Roots of equations', hint: 'Where a function is zero: bracketing methods, open methods, and methods for multiple roots', button: 'Find the root', methods: () => ROOTS,
    boxes: [
      { k: 'f', label: 'Equation or function', kind: 'math', or: 'x^3 - 2x - 5' },
      { k: 'g', label: 'x = g(x)', kind: 'math', or: '', when: is('method', 'fixed') },
      { k: 'a', label: 'From', kind: 'math', or: '2', when: f => f.method !== 'bairstow' }, { k: 'b', label: 'To', kind: 'math', or: '3', when: f => f.method !== 'bairstow' },
      { k: 'parts', label: 'Pieces of the interval', kind: 'whole', or: '10', min: 2, max: 1000, when: is('method', 'incremental') },
      { k: 'rs', label: 'Start r, s', kind: 'text', or: '', hint: 'automatic', more: true, when: is('method', 'bairstow') },
      { k: 'start', label: 'Start at', kind: 'text', or: '', hint: 'the middle', when: is('method', 'newton', 'fixed') }, TOL, steps()],
    examples: [{ method: 'newton', f: 'x^3 - 2x - 5', a: '2', b: '3' }, { method: 'bisection', f: 'cos(x) = x', a: '0', b: '1' }, { method: 'fixed', f: 'x^2 - x - 1', g: 'sqrt(1 + x)', a: '1', b: '2' }, { method: 'secant', f: 'x e^x = 5', a: '1', b: '2' }, { method: 'newton', f: '(x - 1)^2', a: '0', b: '3', start: '2' }, { method: 'incremental', f: 'sin(10x) + cos(3x)', a: '3', b: '6', parts: '30' }, { method: 'muller', f: 'x^3 - 13x - 12', a: '4.5', b: '5.5' }, { method: 'bairstow', f: 'x^5 - 3.5x^4 + 2.75x^3 + 2.125x^2 - 3.875x + 1.25', rs: '-1, -1' }] },
  { id: 'interpolate', name: 'Interpolation', hint: 'A curve through points, and its value between them: Lagrange, divided differences, Neville, linear, quadratic and splines', button: 'Interpolate', methods: () => CURVES,
    boxes: [
      { k: 'source', label: 'Points', kind: 'choice', or: 'points', options: [['points', 'from two lists'], ['function', 'from a function']] },
      { k: 'x', label: 'x values', kind: 'text', or: '1, 2, 4, 5', when: is('source', 'points') }, { k: 'y', label: 'y values', kind: 'text', or: '1, 3, 2, 4', when: is('source', 'points') },
      { k: 'f', label: 'Function', kind: 'math', or: '1/(1 + 25x^2)', when: is('source', 'function') },
      { k: 'a', label: 'From', kind: 'math', or: '-1', when: is('source', 'function') }, { k: 'b', label: 'To', kind: 'math', or: '1', when: is('source', 'function') },
      { k: 'n', label: 'Number of points', kind: 'whole', or: '11', min: 1, max: 60, when: is('source', 'function') },
      { k: 'spread', label: 'Spread of the points', kind: 'choice', or: 'even', options: [['even', 'evenly spaced'], ['chebyshev', 'Chebyshev, closer near the ends']], when: is('source', 'function') },
      { k: 'at', label: 'Value at x =', kind: 'math', or: '3' }],
    examples: [{ method: 'poly', source: 'points', x: '1, 2, 4, 5', y: '1, 3, 2, 4', at: '3' }, { method: 'lagrange', source: 'points', x: '1, 4, 6', y: '0, 1.386294, 1.791759', at: '2' }, { method: 'divided', source: 'points', x: '1, 4, 5, 6', y: '0, 1.386294, 1.609438, 1.791759', at: '2' }, { method: 'neville', source: 'points', x: '1, 3, 4, 6', y: '1, 27, 64, 216', at: '2' }, { method: 'quadratic', source: 'points', x: '1, 2, 4, 5', y: '1, 3, 2, 4', at: '3' }, { method: 'natural', source: 'points', x: '0, 1, 2, 3', y: '0, 1, 0, 1', at: '1.5' }, { method: 'poly', source: 'function', f: '1/(1 + 25x^2)', a: '-1', b: '1', n: '11', at: '0.95', spread: 'even' }, { method: 'notaknot', source: 'function', f: 'sin(x)', a: '0', b: '3', n: '7', at: '1.2', spread: 'even' }] },
  { id: 'derivative', name: 'Derivative', hint: 'The slope from function values alone, and the best step size', button: 'Differentiate', methods: () => [...deriv],
    boxes: [{ k: 'f', label: 'Function', kind: 'math', or: 'e^x sin(x)' }, { k: 'at', label: 'At x =', kind: 'math', or: '1' }, { k: 'order', label: 'Derivative', kind: 'choice', or: '1', options: [['1', 'first'], ['2', 'second']] }, { k: 'h', label: 'Step h', kind: 'number', or: '0.1' }],
    examples: [{ method: 'central', f: 'e^x sin(x)', at: '1', h: '0.1' }, { method: 'forward', f: 'ln(x)', at: '2', h: '0.01' }, { method: 'richardson', f: 'sin(x)', at: '1', h: '0.5' }, { method: 'five', f: 'e^x', at: '0', order: '2', h: '0.1' }] },
  { id: 'integral', name: 'Integral', hint: 'The area under a curve, by strips, by chosen points or by chance', button: 'Integrate', methods: () => AREAS,
    boxes: [
      { k: 'f', label: 'Function', kind: 'math', or: 'e^(-x^2)' }, { k: 'a', label: 'From', kind: 'math', or: '0' }, { k: 'b', label: 'To', kind: 'math', or: '1' },
      { k: 'n', label: 'n', kind: 'whole', or: '8', min: 1, max: 1000000, when: f => !!AREAS.find(m => m.id === f.method)?.n }, { ...TOL, when: is('method', 'adaptive', 'tanhsinh') }],
    examples: [{ method: 'simpson', f: 'e^(-x^2)', a: '0', b: '1', n: '8' }, { method: 'trapezoid', f: 'sin(x)', a: '0', b: 'pi', n: '10' }, { method: 'gauss', f: '1/(1 + x^2)', a: '-1', b: '1', n: '5' }, { method: 'tanhsinh', f: '1/sqrt(x)', a: '0', b: '1' }, { method: 'monte', f: 'sqrt(1 - x^2)', a: '0', b: '1', n: '10000' }, { method: 'adaptive', f: 'e^(-x^2)', a: '-inf', b: 'inf' }] },
  { id: 'optimum', name: 'Minimum and maximum', hint: 'The lowest or highest point without limits: one-letter searches, direct methods and gradient methods', button: 'Find it', methods: () => LOWS,
    boxes: [
      { k: 'f', label: 'Function', kind: 'math', or: '(1 - x)^2 + 100(y - x^2)^2' }, { k: 'goal', label: 'Find the', kind: 'choice', or: 'min', options: [['min', 'lowest point'], ['max', 'highest point']] },
      { k: 'a', label: 'From', kind: 'math', or: '0', when: f => !several(f) }, { k: 'b', label: 'To', kind: 'math', or: '3', when: f => !several(f) },
      { k: 'start', label: 'Start at', kind: 'text', or: '-1, 1', hint: '-1, 2', when: several },
      { k: 'rate', label: 'Step size', kind: 'text', or: '', hint: 'automatic', more: true, when: is('method', 'descent') }, { ...TOL, or: '1e-8' }, steps('500', 20000)],
    examples: [{ method: 'bfgs', f: '(1 - x)^2 + 100(y - x^2)^2', start: '-1, 1' }, { method: 'golden', f: 'x^4 - 3x^3 + 2', a: '0', b: '3' }, { method: 'descent', f: 'x^2 + 4y^2 + x y', start: '3, 2' }, { method: 'newtonmin', f: 'e^x + e^(-x) + y^2', start: '1, 1' }, { method: 'brentmin', goal: 'max', f: 'x e^(-x)', a: '0', b: '5' }, { method: 'simplex', f: 'abs(x - 1) + abs(y + 2)', start: '0, 0' }, { method: 'parabola', goal: 'max', f: '2sin(x) - x^2/10', a: '0', b: '4' }, { method: 'newton1', goal: 'max', f: '2sin(x) - x^2/10', a: '1', b: '4' }, { method: 'powell', f: 'x^2 + 4y^2 + x y', start: '3, 2' }, { method: 'univariate', goal: 'max', f: 'y - x - 2x^2 - 2x y - y^2', start: '0, 0' }, { method: 'random', f: '(x - 1)^2 + (y + 2)^2', start: '0, 0' }] },
  { id: 'ode', name: 'Differential equation', hint: "Follows y' = f(x, y) from a starting value, also for higher orders and systems", button: 'Follow', methods: () => STEPPERS,
    boxes: [
      { k: 'f', label: 'Equation', kind: 'lines', or: "y' = x + y" }, { k: 'start', label: 'Starting values', kind: 'text', or: 'y(0) = 1', hint: 'y(0) = 1' }, { k: 'b', label: 'Follow until', kind: 'math', or: '2' },
      { k: 'n', label: 'Steps', kind: 'whole', or: '10', min: 1, max: 20000, when: f => f.method !== 'rk45' }, { ...TOL, or: '1e-6', when: is('method', 'rk45') },
      { k: 'exact', label: 'Exact solution, if you know it', kind: 'math', or: '', more: true, when: f => !f.f?.includes('\n') }],
    examples: [{ method: 'euler', f: "y' = x + y", start: 'y(0) = 1', b: '2', n: '10', exact: '2e^x - x - 1' }, { method: 'rk4', f: "y'' + y = 0", start: "y(0) = 1, y'(0) = 0", b: '10', n: '40' }, { method: 'euler', f: "y' = -50(y - cos(x))", start: 'y(0) = 0', b: '1', n: '20' }, { method: 'beuler', f: "y' = -50(y - cos(x))", start: 'y(0) = 0', b: '1', n: '20' }, { method: 'rk45', f: "x' = x - x y\ny' = x y - y", start: 'x(0) = 2, y(0) = 1', b: '15' }] },
  { id: 'pde', name: 'Partial differential equation', hint: 'Heat, waves, steady states and boundary value problems on a grid', button: 'Calculate', methods: f => GRIDS.filter(g => g.kind === (f.kind || 'heat')),
    boxes: [
      { k: 'kind', label: 'Problem', kind: 'choice', or: 'heat', options: PDES.map(p => [p.id, p.name]) },
      { k: 'f', label: 'Equation', kind: 'math', or: "y'' + y = x", when: is('kind', 'bvp') },
      { k: 'k', label: 'Spreading rate k', kind: 'math', or: '1', when: is('kind', 'heat') }, { k: 'k2', label: 'Wave speed c', kind: 'math', or: '1', when: is('kind', 'wave') },
      { k: 'u0', label: 'u at the start, u(x, 0)', kind: 'math', or: 'sin(pi x)', when: moving }, { k: 'v0', label: 'Speed at the start', kind: 'math', or: '0', when: is('kind', 'wave') },
      { k: 's', label: 'Source s(x, t)', kind: 'math', or: '0', when: moving }, { k: 's2', label: 'f(x, y)', kind: 'math', or: '0', when: is('kind', 'poisson') },
      { k: 'a', label: 'x from', kind: 'math', or: '0' }, { k: 'b', label: 'x to', kind: 'math', or: '1' },
      { k: 'c', label: 'y from', kind: 'math', or: '0', when: is('kind', 'poisson') }, { k: 'd', label: 'y to', kind: 'math', or: '1', when: is('kind', 'poisson') },
      { k: 'left', label: 'Value at the left', kind: 'math', or: '0' }, { k: 'right', label: 'Value at the right', kind: 'math', or: '0' },
      { k: 'low', label: 'Value at the bottom', kind: 'math', or: '0', when: is('kind', 'poisson') }, { k: 'top', label: 'Value at the top', kind: 'math', or: 'sin(pi x)', when: is('kind', 'poisson') },
      { k: 'T', label: 'Until the time', kind: 'math', or: '0.1', when: moving },
      { k: 'nx', label: 'Pieces along x', kind: 'whole', or: '20', min: 2, max: 400 }, { k: 'ny', label: 'Pieces along y', kind: 'whole', or: '20', min: 2, max: 200, when: is('kind', 'poisson') }, { k: 'nt', label: 'Time steps', kind: 'whole', or: '40', min: 1, max: 100000, when: moving },
      { k: 'exact', label: 'Exact solution, if you know it', kind: 'math', or: '', more: true }, { ...TOL, or: '1e-8', when: is('kind', 'poisson') }, { ...steps('5000', 50000), when: is('kind', 'poisson') }],
    examples: [
      { kind: 'heat', method: 'cn', k: '1', u0: 'sin(pi x)', T: '0.1', nx: '20', nt: '20', exact: 'e^(-pi^2 t) sin(pi x)' },
      { kind: 'heat', method: 'ftcs', k: '1', u0: 'x(1 - x)', T: '0.1', nx: '20', nt: '60' },
      { kind: 'wave', method: 'leapfrog', k2: '1', u0: 'e^(-100(x - 0.3)^2)', v0: '0', T: '2', nx: '100', nt: '250' },
      { kind: 'poisson', method: 'sor', s2: '0', top: 'sin(pi x)', nx: '24', ny: '24', exact: 'sin(pi x) sinh(pi y)/sinh(pi)' },
      { kind: 'bvp', method: 'fem', f: "y'' + y = x", a: '0', b: '1', left: '0', right: '0', nx: '10', exact: 'x - sin(x)/sin(1)' }] },
]
export const topicOf = (id: string | undefined): Topic => [...TOPICS, ...PLANS, ...BENCHES.flatMap(b => b.list)].find(t => t.id === id) ?? TOPICS[0]
/** All boxes with their values. Empty entries stay empty, and entries that were never made get the default. */
export function filled(t: Topic, f: Fields): Fields {
  const out: Fields = Object.fromEntries(t.boxes.map(b => [b.k, f[b.k] ?? b.or])), all = t.methods(out)
  out.method = all.some(m => m.id === f.method) ? f.method : all[0].id
  out.versus = all.some(m => m.id === f.versus) && f.versus !== out.method ? f.versus : ''
  return out
}
/** An example as the values of all boxes, so that nothing of an earlier question stays behind. */
export const exampleOf = (t: Topic, i: number): Fields => filled(t, t.examples[i])
