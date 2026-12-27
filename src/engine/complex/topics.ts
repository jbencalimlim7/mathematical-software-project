import type { Box, Fields, Topic } from '../numerical/topics'
import type { Reader } from '../numerical/read'
import type { ComplexId, NumAnswer } from '../numerical/types'
import { CDERIV, CONTOURS, CPICTURES, CZEROS, MOBIUS, REALS, solveContour, solveDerivative, solveMobius, solvePicture, solveRealIntegral, solveSeries, solveSingular, solveZeros } from './analysis'

/** The topics of the Complex Analysis page, in the same form as those of the Numerical page. */
const is = (...v: string[]) => (f: Fields) => v.includes(f.method), not = (...v: string[]) => (f: Fields) => !v.includes(f.method), when = (w?: Box['when']) => (w ? { when: w } : {})
const math = (k: string, label: string, or: string, w?: Box['when']): Box => ({ k, label, kind: 'math', or, ...when(w) })
const text = (k: string, label: string, or: string, w?: Box['when'], hint?: string): Box => ({ k, label, kind: 'text', or, ...(hint && { hint }), ...when(w) })
const line = (k: string, label: string, or: string, w?: Box['when'], hint?: string): Box => ({ ...text(k, label, or, w, hint), full: true })
const ONLY = [{ id: 'auto', name: 'Automatic', about: '' }]
export const COMPLEX: Topic[] = [
  { id: 'cpicture', name: 'Pictures of a function', hint: 'Domain coloring with zeros and poles, and grids before and after a map', button: 'Draw', methods: () => CPICTURES,
    boxes: [math('f', 'f(z)', '(z^2 - 1)/(z^2 + 1)'), text('c', 'Middle', '0'), text('w', 'Half width', '3')],
    examples: [{ method: 'color', f: '(z^2 - 1)/(z^2 + 1)', c: '0', w: '3' }, { method: 'color', f: 'e^(1/z)', c: '0', w: '1' }, { method: 'color', f: 'sqrt(z)', c: '0', w: '3' }, { method: 'map', f: 'z^2', c: '0', w: '1' }, { method: 'map', f: 'e^z', c: '0', w: '1.5' }, { method: 'polar', f: 'z + 1/z', c: '0', w: '2' }] },
  { id: 'cderiv', name: 'Complex derivatives', hint: 'Derivative at a place, equations of Cauchy and Riemann, harmonic partners', button: 'Work it out', methods: () => CDERIV,
    boxes: [math('f', 'f(z)', 'z^3 + 2z', not('harmonic')), text('z', 'At z', '1 + i', is('at')), math('u', 'u(x, y)', 'x^2 - y^2 + 2x', is('harmonic'))],
    examples: [{ method: 'at', f: 'z^3 + 2z', z: '1 + i' }, { method: 'at', f: 'conj(z)', z: '1 + i' }, { method: 'at', f: 'ln(z)', z: 'i' }, { method: 'parts', f: 'e^z' }, { method: 'parts', f: 'z * conj(z)' }, { method: 'harmonic', u: 'x^2 - y^2 + 2x' }, { method: 'harmonic', u: 'e^x cos(y)' }] },
  { id: 'csingular', name: 'Singularities and residues', hint: 'Finds poles, removable and essential singularities and branch points, with residues', button: 'Find them', methods: () => ONLY,
    boxes: [math('f', 'f(z)', 'e^z/(z^2 (z - 1))'), text('R', 'Look for |z| up to', '10')],
    examples: [{ f: 'e^z/(z^2 (z - 1))' }, { f: '1/(z^2 + 1)' }, { f: 'sin(z)/z' }, { f: 'e^(1/z)' }, { f: '1/sin(z)' }, { f: 'z/(e^z - 1)' }, { f: 'sqrt(z)/(z - 1)' }] },
  { id: 'cseries', name: 'Taylor and Laurent series', hint: 'Coefficients, radius of convergence and the rings where a series holds', button: 'Expand', methods: () => ONLY,
    boxes: [math('f', 'f(z)', '1/(z (z - 1))'), text('a', 'Around z =', '0'), { k: 'n', label: 'Up to power', kind: 'whole', or: '6', min: 1, max: 30 }, { k: 'ring', label: 'Ring, counted from the center', kind: 'whole', or: '1', min: 1, max: 20 }],
    examples: [{ f: '1/(z (z - 1))', a: '0', ring: '1' }, { f: '1/(z (z - 1))', a: '0', ring: '2' }, { f: 'e^z', a: '0' }, { f: '1/(1 + z^2)', a: '1' }, { f: 'e^(1/z)', a: '0' }, { f: 'tan(z)', a: '0' }] },
  { id: 'contour', name: 'Contour integrals', hint: 'Around circles, along straight pieces or any path, with the residue theorem', button: 'Integrate', methods: () => CONTOURS,
    boxes: [math('f', 'f(z)', 'e^z/(z^2 + 1)'), text('c', 'Middle of the circle', '0', is('circle')), text('r', 'Radius', '2', is('circle')), { k: 'dir', label: 'Direction', kind: 'choice', or: 'against', options: [['against', 'against the clock'], ['with', 'with the clock']], when: is('circle') }, line('p', 'Places in order', '0, 1, 1 + i', is('path')), math('w', 'Path z(t)', 'e^(i t)', is('curve')), text('from', 'From t =', '0', is('curve')), text('to', 'to t =', '2pi', is('curve'))],
    examples: [{ method: 'circle', f: 'e^z/(z^2 + 1)', c: '0', r: '2' }, { method: 'circle', f: '1/z', c: '0', r: '1' }, { method: 'circle', f: 'e^(1/z)', c: '0', r: '1' }, { method: 'path', f: 'z^2', p: '0, 1, 1 + i' }, { method: 'path', f: '1/z', p: '1, i, -1, -i, 1' }, { method: 'curve', f: 'conj(z)', w: 'e^(i t)', from: '0', to: '2pi' }] },
  { id: 'realint', name: 'Real integrals by residues', hint: 'Integrals over the whole axis or one turn, worked out in the complex plane', button: 'Integrate', methods: () => REALS,
    boxes: [math('f', 'f(x)', '1/(x^2 + 1)', is('line')), { k: 'with', label: 'Times', kind: 'choice', or: 'none', options: [['none', 'nothing'], ['cos', 'cos(kx)'], ['sin', 'sin(kx)']], when: is('line') }, text('k', 'k', '1', f => f.method === 'line' && (f.with ?? 'none') !== 'none'), math('g', 'Function of cos(t) and sin(t)', '1/(2 + cos(t))', is('turn'))],
    examples: [{ method: 'line', f: '1/(x^2 + 1)', with: 'none' }, { method: 'line', f: '1/(x^4 + 1)', with: 'none' }, { method: 'line', f: '1/(x^2 + 1)', with: 'cos', k: '1' }, { method: 'line', f: '1/x', with: 'sin', k: '1' }, { method: 'turn', g: '1/(2 + cos(t))' }, { method: 'turn', g: '1/(5 - 4cos(t))^2' }] },
  { id: 'czeros', name: 'Counting zeros', hint: 'Argument principle, Rouché’s theorem and the maximum principle', button: 'Work it out', methods: () => CZEROS,
    boxes: [math('f', 'f(z)', 'z^5 + 3z + 1'), math('g', 'Simpler g(z)', '3z', is('rouche')), text('c', 'Middle of the circle', '0'), text('r', 'Radius', '1')],
    examples: [{ method: 'count', f: 'z^5 + 3z + 1', c: '0', r: '1' }, { method: 'count', f: '(z^2 + 1)/(z - 1/2)^3', c: '0', r: '2' }, { method: 'rouche', f: 'z^5 + 3z + 1', g: '3z', c: '0', r: '1' }, { method: 'max', f: 'z^2 + z + 1', c: '0', r: '1' }] },
  { id: 'mobius', name: 'Möbius maps', hint: '(az + b)/(cz + d): fixed places, kind, reverse map and the image of a circle', button: 'Study it', methods: () => MOBIUS,
    boxes: [text('a', 'a', '1', is('given')), text('b', 'b', '-i', is('given')), text('c', 'c', '1', is('given')), text('d', 'd', 'i', is('given')), line('p', 'Three places', '0, 1, inf', is('three')), line('q', 'Where they go', '-1, -i, 1', is('three')), text('m', 'Middle of the circle to move', '0'), text('r', 'Its radius', '1')],
    examples: [{ method: 'given', a: '1', b: '-i', c: '1', d: 'i', m: '0', r: '1' }, { method: 'three', p: '0, 1, inf', q: '-1, -i, 1', m: '0', r: '1' }, { method: 'given', a: '2', b: '0', c: '0', d: '1', m: '1', r: '1' }] },
]
export function solveComplex(id: ComplexId, r: Reader): NumAnswer {
  switch (id) {
    case 'cderiv': return solveDerivative(r)
    case 'cpicture': return solvePicture(r)
    case 'csingular': return solveSingular(r)
    case 'cseries': return solveSeries(r)
    case 'contour': return solveContour(r)
    case 'czeros': return solveZeros(r)
    case 'mobius': return solveMobius(r)
    case 'realint': return solveRealIntegral(r)
  }
}
