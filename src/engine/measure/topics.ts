import type { Reader } from '../numerical/read'
import type { Box, Fields, Topic } from '../numerical/topics'
import type { NumAnswer, UnitId } from '../numerical/types'
import { UNITS } from '../units'
import { solveCheck, solveConvert, solveDigits, solveGroups, solveLists, solveUnits, solveWork } from './work'

/** The topics of the Engineering Units page. */
const is = (...v: string[]) => (f: Fields) => v.includes(f.method)
const OWN: Box = { k: 'own', label: 'Your own units, one on each line', kind: 'area', or: '', hint: '1 smoot = 1.7018 m', more: true, shared: true }
const LETTERS = (or: string, label = 'What each letter is, one on each line'): Box => ({ k: 'letters', label, kind: 'area', or, hint: 'm = 5 kg' })
const formula = (or: string, label = 'Formula'): Box => ({ k: 'f', label, kind: 'text', or, full: true })
const ONE = [{ id: 'units', name: 'With units', about: 'Works in SI units inside, and gives the answer in the unit that you choose.' }]
const KEYS = ['²', '³', '⁻¹', '·', '/', '^', '√', 'µ', 'Ω', '°', 'π']

export const MEASURES: Topic[] = [
  { id: 'uconvert', name: 'Convert units', hint: 'Any unit into another, with prefixes and compound units, and conversion tables', button: 'Convert', methods: () => [{ id: 'one', name: 'One value', about: 'Changes one value, and shows it in all other units of the same quantity.' }, { id: 'table', name: 'Conversion table', about: 'Changes many values, from a first to a last one.' }],
    boxes: [{ k: 'x', label: 'Value', kind: 'text', or: '100', when: is('one') }, { k: 'from', label: 'From', kind: 'text', or: 'km/h' }, { k: 'to', label: 'To', kind: 'text', or: 'm/s', hint: 'all units' }, ...([['a', 'First value', '0'], ['b', 'Last value', '10'], ['step', 'Step', '1']] as const).map(([k, label, or]): Box => ({ k, label, kind: 'text', or, when: is('table') })), OWN],
    tags: ['Speed', 'Temperature', 'Pressure', 'Turns per minute', 'Fuel', 'A tiny unit', 'Table of inches', 'Table of temperatures'],
    examples: [{ method: 'one', x: '100', from: 'km/h', to: 'm/s' }, { method: 'one', x: '25', from: '°C', to: '°F' }, { method: 'one', x: '32', from: 'psi', to: 'kPa' }, { method: 'one', x: '3000', from: 'rpm', to: 'rad/s' }, { method: 'one', x: '6.5', from: 'L/(100 km)', to: 'mL/km' }, { method: 'one', x: '1', from: 'qm', to: 'fm' }, { method: 'table', from: 'in', to: 'cm', a: '1', b: '12', step: '1' }, { method: 'table', from: '°C', to: '°F', a: '-20', b: '40', step: '5' }], keys: KEYS },
  { id: 'uwork', name: 'Calculate with units', hint: 'Formulas, derivatives and integrals in which every number has its unit', button: 'Calculate', methods: () => ONE,
    boxes: [formula('m a'), LETTERS('m = 1200 kg\na = 2.5 m/s^2'), { k: 'want', label: 'Answer in', kind: 'text', or: '', hint: 'automatic' }, { k: 'over', label: 'Draw against the letter', kind: 'text', or: '', hint: 'none' }, { k: 'a', label: 'Draw from', kind: 'text', or: '', hint: '0', more: true }, { k: 'b', label: 'Draw to', kind: 'text', or: '', hint: 'automatic', more: true }, OWN],
    tags: ['Force', 'Mixed units', 'Kinetic energy, drawn', 'Work of a spring', 'Speed from a path', 'Ideal gas', 'Light of a lamp', 'A sine with units'],
    examples: [{ f: 'm a', letters: 'm = 1200 kg\na = 2.5 m/s^2', want: 'kN' }, { f: '5 ft + 3 in', letters: '', want: 'm' }, { f: '1/2 m v^2', letters: 'm = 1500 kg\nv = 90 km/h', want: 'kJ', over: 'v' }, { f: 'integral(k x, x, 0 cm, 12 cm)', letters: 'k = 250 N/m', want: 'J' }, { f: 'diff(1/2 g t^2 + v t, t)', letters: 'g = 9.81 m/s^2\nv = 4 m/s\nt = 3 s', want: 'm/s' }, { f: 'n R_gas T / V', letters: 'n = 2 mol\nT = 25 °C\nV = 10 L', want: 'bar' }, { f: 'h_P c_0 / L', letters: 'L = 550 nm', want: 'eV' }, { f: 'A sin(w t)', letters: 'A = 325 V\nw = 314 rad/s\nt = 4 ms', want: 'V', over: 't', b: '40' }], keys: KEYS },
  { id: 'ucheck', name: 'Check an equation', hint: 'Whether an equation is dimensionally consistent, and the unit of a letter that is not known', button: 'Check', methods: () => ONE,
    boxes: [formula('v^2 = u^2 + 2 a s', 'Equation'), LETTERS('v: speed\nu: speed\na: acceleration\ns: length'), OWN],
    tags: ['Motion', 'A wrong formula', 'Pendulum', 'Unit of G', 'Unit of k', 'Bernoulli', 'An exponent with a unit'],
    examples: [{ f: 'v^2 = u^2 + 2 a s', letters: 'v: speed\nu: speed\na: acceleration\ns: length' }, { f: 'E = m c', letters: 'E: energy\nm: mass\nc: speed' }, { f: 'T = 2 pi sqrt(L/g)', letters: 'T: time\nL: length\ng: acceleration' }, { f: 'F = G m n / r^2', letters: 'F: force\nm: mass\nn: mass\nr: length' }, { f: 'x = A e^(-k t)', letters: 'x: length\nA: length\nt: time' }, { f: 'P + 1/2 r v^2 + r g h = C', letters: 'P: pressure\nr: density\nv: speed\ng: acceleration\nh: length' }, { f: 'N = M e^(-t)', letters: 'N: number\nM: number\nt: time' }], keys: KEYS },
  { id: 'usolve', name: 'Solve with units', hint: 'The unknown of an equation or of a system, with its unit worked out', button: 'Solve', methods: () => ONE,
    boxes: [{ k: 'f', label: 'Equations, one on each line', kind: 'area', or: 'P = U^2 / R' }, LETTERS('P = 1.5 kW\nU = 230 V'), { k: 'x', label: 'Solve for', kind: 'text', or: '', hint: 'automatic' }, { k: 'want', label: 'Answer in', kind: 'text', or: '', hint: 'automatic' }, OWN],
    tags: ['Heating wire', 'Falling time', 'Length of a pendulum', 'Two currents', 'Mixing water', 'No formula for the unknown'],
    examples: [{ f: 'P = U^2 / R', letters: 'P = 1.5 kW\nU = 230 V', x: 'R' }, { f: 'h = v t + 1/2 g t^2', letters: 'h = 20 m\nv = 3 m/s\ng = 9.81 m/s^2', x: 't' }, { f: 'T = 2 pi sqrt(L/g)', letters: 'T = 2 s\ng = 9.81 m/s^2', x: 'L', want: 'cm' }, { f: 'I + J = 3 A\n10 ohm * I = 20 ohm * J', letters: '', x: 'I, J' }, { f: 'm (T - A) = n (B - T)', letters: 'm = 2 kg\nA = 20 °C\nn = 1 kg\nB = 80 °C', x: 'T', want: '°C' }, { f: 'q = a (e^(U/n) - 1) + U/R', letters: 'q = 5 mA\na = 1 pA\nn = 25.85 mV\nR = 1 kohm', x: 'U', want: 'mV' }], keys: KEYS },
  { id: 'ugroups', name: 'Dimensionless groups', hint: 'The pure numbers that a set of quantities can form, such as the Reynolds number', button: 'Find the groups', methods: () => ONE,
    boxes: [LETTERS('F: force\nd: density\nv: speed\nL: length\nm: viscosity', 'The quantities, one on each line'), OWN],
    tags: ['Drag of a ball', 'Pendulum', 'Reynolds number of a pipe', 'Explosion'],
    examples: [{ letters: 'd: density\nv: speed\nL: length\nF: force\nm: viscosity' }, { letters: 'L: length\ng: acceleration\nT: time\nm: mass' }, { letters: 'd = 998 kg/m^3\nv = 1.5 m/s\nD = 5 cm\nm = 1 mPa*s' }, { letters: 't: time\nE: energy\nd: density\nR: length' }], keys: KEYS },
  { id: 'udigits', name: 'Digits and notation', hint: 'Significant figures, scientific and engineering notation, and prefixes', button: 'Write it', methods: () => ONE,
    boxes: [{ k: 'x', label: 'Number, with a unit if you like', kind: 'text', or: '0.0045678 A' }, { k: 'digits', label: 'Significant figures', kind: 'whole', or: '3', min: 1, max: 15 }, OWN],
    tags: ['Small current', 'Large power', 'Zeros that count', 'Without a unit'],
    examples: [{ x: '0.0045678 A', digits: '3' }, { x: '1234567 W', digits: '4' }, { x: '0.05000 m', digits: '4' }, { x: '299792458', digits: '3' }] },
  { id: 'ulist', name: 'Units and constants', hint: 'Lists of units, prefixes, quantities and physical constants', button: 'Show', methods: () => [{ id: 'units', name: 'Units of a quantity', about: 'All units that measure one quantity.' }, { id: 'prefixes', name: 'Prefixes', about: 'From quecto to quetta.' }, { id: 'quantities', name: 'Quantities', about: 'The SI unit of each quantity, and its base units.' }, { id: 'constants', name: 'Physical constants', about: 'Names and values that work in the formulas.' }],
    boxes: [{ k: 'cat', label: 'Quantity', kind: 'choice', or: 'Pressure', options: Object.keys(UNITS).map((k): [string, string] => [k, k]), when: is('units') }],
    tags: ['Pressure', 'Energy', 'Prefixes', 'Quantities', 'Constants'],
    examples: [{ method: 'units', cat: 'Pressure' }, { method: 'units', cat: 'Energy' }, { method: 'prefixes' }, { method: 'quantities' }, { method: 'constants' }] },
]
export function solveMeasure(id: UnitId, r: Reader): NumAnswer {
  switch (id) {
    case 'uconvert': return solveConvert(r)
    case 'uwork': return solveWork(r)
    case 'ucheck': return solveCheck(r)
    case 'usolve': return solveUnits(r)
    case 'ugroups': return solveGroups(r)
    case 'udigits': return solveDigits(r)
    case 'ulist': return solveLists(r)
  }
}
