import type { Box, Fields, Topic } from '../numerical/topics'
import type { Reader } from '../numerical/read'
import type { NumAnswer, NumberId } from '../numerical/types'
import { CONGRUENCES, GCDS, MODS, PRIMES, solveCongruence, solveDivisor, solveFactor, solveModular, solvePrime, solveSquares, SPLITS, SQUARES } from './basic'
import { ARITHS, CFS, CIPHERS, EXPLORE, FAMOUS, solveArith, solveCf, solveCipher, solveDioph, solveExplore, solveFamous, WHOLES } from './more'

/** The topics of the Number Theory page, in the same form as those of the Numerical page. */
const is = (k: string, ...v: string[]) => (f: Fields) => v.includes(f[k])
const math = (k: string, label: string, or: string, when?: Box['when']): Box => ({ k, label, kind: 'math', or, ...(when && { when }) })
const whole = (k: string, label: string, or: string, min?: number, max?: number, when?: Box['when']): Box => ({ k, label, kind: 'whole', or, ...(min !== undefined && { min }), ...(max !== undefined && { max }), ...(when && { when }) })
export const NUMBERS: Topic[] = [
  { id: 'divisor', name: 'Common divisors', hint: 'gcd and lcm of several numbers, with the Euclidean algorithm and the numbers of Bézout', button: 'Find them', methods: () => GCDS,
    boxes: [{ k: 'n', label: 'Whole numbers', kind: 'text', or: '252, 198', full: true }],
    examples: [{ method: 'extended', n: '252, 198' }, { method: 'euclid', n: '1071, 462' }, { method: 'binary', n: '48, 180' }, { method: 'primes', n: '360, 756, 1260' }] },
  { id: 'factor', name: 'Prime factors and divisors', hint: 'Splits a number into primes, with all divisors, φ, σ, μ and more', button: 'Split it', methods: () => SPLITS,
    boxes: [math('n', 'Number', '360360')],
    examples: [{ method: 'auto', n: '360360' }, { method: 'trial', n: '8128' }, { method: 'fermat', n: '5959' }, { method: 'rho', n: '10403' }, { method: 'auto', n: '2^64 + 1' }] },
  { id: 'prime', name: 'Is it prime?', hint: 'Prime tests, with a proof where one is possible', button: 'Test it', methods: () => PRIMES,
    boxes: [math('n', 'Number', '1000003')],
    examples: [{ method: 'auto', n: '1000003' }, { method: 'miller', n: '3215031751' }, { method: 'fermat', n: '561' }, { method: 'lucas', n: '2^127 - 1' }, { method: 'pepin', n: '2^32 + 1' }, { method: 'wilson', n: '101' }, { method: 'trial', n: '9409' }] },
  { id: 'explore', name: 'Explore the primes', hint: 'Lists, counts, gaps, twins, Mersenne numbers and pictures', button: 'Explore', methods: () => EXPLORE,
    boxes: [whole('a', 'From', '1', 0, undefined, is('method', 'list', 'gaps', 'twins')), whole('b', 'Up to', '1000', 2)],
    examples: [{ method: 'count', b: '100000' }, { method: 'list', a: '1', b: '1000' }, { method: 'gaps', a: '1', b: '10000' }, { method: 'twins', a: '1', b: '10000' }, { method: 'spiral', b: '10000' }, { method: 'goldbach', b: '1000' }, { method: 'mersenne', b: '130' }] },
  { id: 'modular', name: 'Modular arithmetic', hint: 'Calculate with remainders: powers, inverses, order, primitive roots and discrete logarithms', button: 'Calculate', methods: () => MODS,
    boxes: [math('f', 'Formula', '7^222', is('method', 'value')), whole('a', 'a', '3', undefined, undefined, is('method', 'inverse', 'log')), whole('b', 'b', '13', undefined, undefined, is('method', 'log')),
      { k: 'op', label: 'Table of', kind: 'choice', or: '×', options: [['×', 'products'], ['+', 'sums'], ['^', 'powers']], when: is('method', 'table') }, whole('m', 'Modulus n', '11', 1)],
    examples: [{ method: 'value', f: '7^222', m: '11' }, { method: 'value', f: '5/7 + 3*4', m: '13' }, { method: 'inverse', a: '3', m: '11' }, { method: 'roots', m: '17' }, { method: 'log', a: '3', b: '13', m: '17' }, { method: 'table', op: '×', m: '24' }] },
  { id: 'congruence', name: 'Congruences', hint: 'Equations with remainders, also several at once (Chinese remainder theorem)', button: 'Solve', methods: () => CONGRUENCES,
    boxes: [{ k: 'lines', label: 'One congruence on each line', kind: 'area', or: 'x = 2 mod 3\nx = 3 mod 5\nx = 2 mod 7', hint: 'Such as 3x = 4 mod 7, or x^2 = 2 mod 7.' }],
    examples: [{ lines: 'x = 2 mod 3\nx = 3 mod 5\nx = 2 mod 7' }, { lines: '14x = 30 mod 100' }, { lines: 'x^2 = 2 mod 343' }, { lines: 'x^3 + x = 2 mod 60' }] },
  { id: 'dioph', name: 'Whole-number equations', hint: 'Diophantine equations: straight ones, systems, Pell equations, sums of squares, and a search for others', button: 'Solve', methods: () => WHOLES,
    boxes: [{ k: 'f', label: 'Equation', kind: 'lines', or: '6x + 9y = 21' }, whole('n', 'Search up to', '50', 1, 100000), { k: 'from', label: 'Search', kind: 'choice', or: 'all', options: [['all', 'all whole numbers'], ['zero', '0 and above'], ['one', '1 and above']] }],
    examples: [{ method: 'auto', f: '6x + 9y = 21' }, { method: 'auto', f: '2x + 3y + 5z = 100\nx + y + z = 30' }, { method: 'auto', f: 'x^2 - 61y^2 = 1' }, { method: 'auto', f: 'x^2 + y^2 = 325' }, { method: 'auto', f: 'x^2 + y^2 = z^2' }, { method: 'search', f: 'y^2 = x^3 + 17', n: '500' }, { method: 'search', f: 'x^3 + y^3 + z^3 = 29', n: '10' }] },
  { id: 'residue', name: 'Squares modulo n', hint: 'Quadratic residues, Legendre and Jacobi symbols, and square roots modulo a prime', button: 'Work it out', methods: () => SQUARES,
    boxes: [whole('a', 'a', '30', undefined, undefined, is('method', 'symbol', 'root')), whole('m', 'Modulus n', '53', 2)],
    examples: [{ method: 'symbol', a: '30', m: '53' }, { method: 'symbol', a: '1001', m: '9907' }, { method: 'root', a: '10', m: '13' }, { method: 'all', m: '61' }] },
  { id: 'cfrac', name: 'Continued fractions', hint: 'Terms, periods and the best fractions for a number', button: 'Expand', methods: () => CFS,
    boxes: [math('f', 'Number', 'sqrt(23)'), whole('n', 'Terms to show', '15', 1, 200)],
    examples: [{ f: 'sqrt(23)' }, { f: '415/93' }, { f: 'pi' }, { f: '(1 + sqrt(5))/2' }, { f: 'e', n: '20' }] },
  { id: 'arith', name: 'Functions of n', hint: 'Totient, divisors, Möbius and Liouville functions over a range, with a plot', button: 'Show', methods: () => ARITHS,
    boxes: [whole('a', 'From n =', '1', 1, 1000000), whole('b', 'To n =', '200', 1, 1000000)],
    examples: [{ method: 'phi', a: '1', b: '200' }, { method: 'tau', a: '1', b: '200' }, { method: 'mu', a: '1', b: '2000' }, { method: 'sigma', a: '1', b: '100' }] },
  { id: 'famous', name: 'Famous numbers', hint: 'Fibonacci, Lucas and Bernoulli numbers, partitions, and the zeta function', button: 'Show', methods: () => FAMOUS,
    boxes: [whole('n', 'Up to n =', '30', 1, 2000, f => f.method !== 'zeta'), math('s', 's', '2', is('method', 'zeta'))],
    examples: [{ method: 'fibonacci', n: '30' }, { method: 'lucas', n: '20' }, { method: 'partitions', n: '100' }, { method: 'bernoulli', n: '20' }, { method: 'zeta', s: '4' }] },
  { id: 'cipher', name: 'Secret messages', hint: 'How RSA and the key exchange of Diffie and Hellman use number theory', button: 'Work it out', methods: () => CIPHERS,
    boxes: [math('p', 'Prime p', '61'), math('q', 'Prime q', '53', is('method', 'rsa')), whole('e', 'Public exponent e', '17', 2, undefined, is('method', 'rsa')), whole('msg', 'Message, as a number', '65', 0, undefined, is('method', 'rsa')), whole('g', 'Base g', '5', 2, undefined, is('method', 'dh')), whole('a', 'Secret of the first person', '6', 1, undefined, is('method', 'dh')), whole('b', 'Secret of the second person', '15', 1, undefined, is('method', 'dh'))],
    examples: [{ method: 'rsa', p: '61', q: '53', e: '17', msg: '65' }, { method: 'dh', p: '23', g: '5', a: '6', b: '15' }] },
]
export function solveNumber(id: NumberId, r: Reader): NumAnswer {
  const go: Record<NumberId, (r: Reader) => NumAnswer> = { divisor: solveDivisor, factor: solveFactor, prime: solvePrime, explore: solveExplore, modular: solveModular, congruence: solveCongruence, dioph: solveDioph, residue: solveSquares, cfrac: solveCf, arith: solveArith, famous: solveFamous, cipher: solveCipher }
  return go[id](r)
}
