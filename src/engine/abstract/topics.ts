import type { Box, Fields, Topic } from '../numerical/topics'
import type { Reader } from '../numerical/read'
import type { AbstractId, NumAnswer } from '../numerical/types'
import { GROUPS, PERMS, solveGroup, solvePerm } from './groups'
import { FIELDS, IDEALS, POLYS, RINGS, solveField, solveIdeal, solvePolyMod, solveRing } from './rings'
import { HOLES, solveHoles, solveSpace, SPACES } from './spaces'

/** The topics of the Abstract Algebra page, in the same form as those of the Numerical page. */
const is = (...v: string[]) => (f: Fields) => v.includes(f.method), when = (w?: Box['when']) => (w ? { when: w } : {})
const text = (k: string, label: string, or: string, w?: Box['when'], hint?: string): Box => ({ k, label, kind: 'text', or, ...(hint && { hint }), ...when(w) })
const line = (k: string, label: string, or: string, w?: Box['when'], hint?: string): Box => ({ ...text(k, label, or, w, hint), full: true })
const area = (k: string, label: string, or: string, w?: Box['when'], hint?: string): Box => ({ k, label, kind: 'area', or, ...(hint && { hint }), ...when(w) })
const whole = (k: string, label: string, or: string, min: number, max: number, w?: Box['when']): Box => ({ k, label, kind: 'whole', or, min, max, ...when(w) })
const pick = (k: string, label: string, options: [string, string][], w?: Box['when']): Box => ({ k, label, kind: 'choice', or: options[0][0], options, ...when(w) })
const NAMES = 'Z12, Z2 x Z4, D4, S4, A5, Q8 or U(15)'
export const ABSTRACT: Topic[] = [
  { id: 'group', name: 'Groups', hint: 'Order, center, classes, subgroups, quotients, Cayley tables and maps between groups', button: 'Study', methods: () => GROUPS,
    boxes: [text('G', 'Group G', 'S4', is('study', 'sub', 'homs'), NAMES), line('gens', 'Generators of the subgroup', '(1 2)(3 4), (1 3)(2 4)', is('sub')), text('K', 'Group K', 'Z2 x Z2', is('homs'), NAMES), area('T', 'Table', 'e a b c\na e c b\nb c e a\nc b a e', is('table'), 'The first row and column belong to the neutral element')],
    examples: [{ method: 'study', G: 'S4' }, { method: 'study', G: 'Q8' }, { method: 'study', G: 'Z2 x Z4' }, { method: 'sub', G: 'S4', gens: '(1 2)(3 4), (1 3)(2 4)' }, { method: 'sub', G: 'D4', gens: 's' }, { method: 'table', T: 'e a b c\na e c b\nb c e a\nc b a e' }, { method: 'table', T: '1 2 3 4 5\n2 1 4 5 3\n3 5 1 2 4\n4 3 5 1 2\n5 4 2 3 1' }, { method: 'homs', G: 'Z4', K: 'Z2 x Z2' }] },
  { id: 'perm', name: 'Permutations', hint: 'Cycles, order, sign, powers, products, and the size of the group they make', button: 'Work it out', methods: () => PERMS,
    boxes: [line('a', 'Permutation a', '(1 3 5)(2 4)', is('one', 'product'), 'As cycles, or as the row of images: 3 1 2 5 4'), whole('k', 'Power', '4', -1000000, 1000000, is('one')), line('b', 'Permutation b', '(3 4)', is('product'), 'The product a b does b first'), line('gens', 'Permutations', '(1 2), (1 2 3 4 5)', is('group')), text('p', 'Is this one in it?', '(1 2 3)', is('group'))],
    examples: [{ method: 'one', a: '(1 3 5)(2 4)', k: '4' }, { method: 'product', a: '(1 2 3)', b: '(3 4)' }, { method: 'group', gens: '(1 2), (1 2 3 4 5)', p: '(1 2 3)' }, { method: 'group', gens: '(1 2 3), (2 3 4)', p: '(1 2)' }] },
  { id: 'zring', name: 'Rings Z_n', hint: 'Units, zero divisors, idempotents, ideals, quotients and ring maps', button: 'Study', methods: () => RINGS,
    boxes: [whole('m', 'From Z_m with m =', '12', 2, 20000, is('maps')), whole('n', 'n', '12', 2, 20000), text('gens', 'Generators of the ideal', '8, 6', is('ideal'))],
    examples: [{ method: 'study', n: '12' }, { method: 'study', n: '7' }, { method: 'ideal', n: '12', gens: '8, 6' }, { method: 'maps', m: '12', n: '30' }] },
  { id: 'polyring', name: 'Polynomials modulo p', hint: 'Factors, irreducible polynomials, division and greatest common divisor', button: 'Work it out', methods: () => POLYS,
    boxes: [text('p', 'Prime p', '2'), line('f', 'Polynomial f', 'x^8 + x^4 + x^3 + x + 1', is('factor', 'divide', 'gcd')), line('g', 'Polynomial g', 'x^2 + 1', is('divide', 'gcd')), whole('n', 'Degree', '4', 1, 12, is('list'))],
    examples: [{ method: 'factor', p: '2', f: 'x^8 + x^4 + x^3 + x + 1' }, { method: 'factor', p: '2', f: 'x^15 - 1' }, { method: 'factor', p: '3', f: 'x^9 - x' }, { method: 'divide', p: '7', f: 'x^4 + 3x + 1', g: '2x^2 + 1' }, { method: 'gcd', p: '5', f: 'x^4 - 1', g: 'x^3 + x^2 + x + 1' }, { method: 'list', p: '2', n: '4' }] },
  { id: 'gfield', name: 'Finite fields', hint: 'Calculate in GF(p^n), orders, primitive elements and minimal polynomials', button: 'Work it out', methods: () => FIELDS,
    boxes: [text('p', 'Prime p', '2'), whole('n', 'Exponent n', '8', 1, 24), line('x', 'Calculate with a', '(a^6 + a^4 + a^2 + a + 1)(a^7 + a + 1)', is('calc', 'element'), 'The letter a is a zero of the polynomial below'), line('mod', 'Irreducible polynomial', '', undefined, 'Empty to choose one automatically')],
    examples: [{ method: 'calc', p: '2', n: '8', x: '(a^6 + a^4 + a^2 + a + 1)(a^7 + a + 1)', mod: 'x^8 + x^4 + x^3 + x + 1' }, { method: 'calc', p: '3', n: '2', x: '(a + 1)/(a^2 + 2)' }, { method: 'study', p: '2', n: '3' }, { method: 'study', p: '5', n: '1' }, { method: 'element', p: '2', n: '4', x: 'a^5' }] },
  { id: 'ideal', name: 'Ideals of polynomials', hint: 'Gröbner bases, membership, and removing letters from equations', button: 'Work it out', methods: () => IDEALS,
    boxes: [area('F', 'Polynomials or equations', 'x^2 + y^2 - 1\nx - y', undefined, 'One on each line'), line('f', 'Polynomial to test', '2y^3 - y', is('member')), text('drop', 'Letters to remove', 't', is('eliminate')), text('v', 'Order of the letters', '', is('basis'), 'Empty for the order of the alphabet'), pick('order', 'Order of the terms', [['lex', 'Lexicographic (solves step by step)'], ['grlex', 'Degree first, then lexicographic'], ['grevlex', 'Degree first, reversed (often fastest)']], is('basis'))],
    examples: [{ method: 'basis', F: 'x^2 + y^2 - 1\nx - y' }, { method: 'basis', F: 'x^2 + y + z = 1\nx + y^2 + z = 1\nx + y + z^2 = 1' }, { method: 'basis', F: 'x^3 - 2x y\nx^2 y - 2y^2 + x', order: 'grlex' }, { method: 'member', F: 'x^2 + y^2 - 1\nx - y', f: '2y^3 - y' }, { method: 'eliminate', F: 'x = t^2\ny = t^3', drop: 't' }] },
  { id: 'topo', name: 'Finite topology', hint: 'Open sets, closure, connected parts, continuous maps, and tests for a distance', button: 'Check', methods: () => SPACES,
    boxes: [text('X', 'Points X', '1, 2, 3', is('check', 'make', 'cont')), line('T', 'Open sets', '{}, {1}, {1, 2}, {1, 2, 3}', is('check', 'make', 'cont')), text('A', 'Study the set', '2', is('check', 'make')), text('Y', 'Points Y', 'a, b', is('cont')), line('S', 'Open sets of Y', '{}, {a}, {a, b}', is('cont')), line('map', 'Map', '1 -> a, 2 -> a, 3 -> b', is('cont')), area('d', 'Distance d(x, y)', '|x - y|/(1 + |x - y|)', is('metric'), 'A formula with x and y, or a table of numbers')],
    examples: [{ method: 'check', X: '1, 2, 3', T: '{}, {1}, {1, 2}, {1, 2, 3}', A: '2' }, { method: 'check', X: '1, 2, 3', T: '{}, {1}, {2}, {1, 2, 3}', A: '1' }, { method: 'make', X: '1, 2, 3, 4', T: '{1, 2}, {2, 3}', A: '2' }, { method: 'cont', X: '1, 2, 3', T: '{}, {1}, {1, 2}, {1, 2, 3}', Y: 'a, b', S: '{}, {a}, {a, b}', map: '1 -> a, 2 -> a, 3 -> b' }, { method: 'metric', d: '(x - y)^2' }, { method: 'metric', d: '|x - y|/(1 + |x - y|)' }, { method: 'metric', d: '0 1 4\n1 0 2\n4 2 0' }] },
  { id: 'homology', name: 'Holes of a shape', hint: 'Homology groups, Betti numbers and Euler characteristic of shapes made of triangles', button: 'Count holes', methods: () => HOLES,
    boxes: [pick('shape', 'Shape', [['torus', 'Torus'], ['sphere', 'Sphere'], ['klein', 'Klein bottle'], ['plane', 'Projective plane'], ['mobius', 'Möbius band'], ['cylinder', 'Cylinder'], ['circle', 'Circle'], ['eight', 'Figure eight'], ['ball', 'Solid ball'], ['three', 'Sphere in four dimensions']], is('known')), area('S', 'Pieces', 'a b c\nc d\nd e\ne c', is('list'), 'One on each line, as the names of its corners. Two corners make an edge, three a triangle.')],
    examples: [{ method: 'known', shape: 'torus' }, { method: 'known', shape: 'klein' }, { method: 'known', shape: 'plane' }, { method: 'list', S: 'a b c\nc d\nd e\ne c' }] },
]
export function solveAbstract(id: AbstractId, r: Reader): NumAnswer {
  switch (id) {
    case 'group': return solveGroup(r)
    case 'perm': return solvePerm(r)
    case 'zring': return solveRing(r)
    case 'polyring': return solvePolyMod(r)
    case 'gfield': return solveField(r)
    case 'ideal': return solveIdeal(r)
    case 'topo': return solveSpace(r)
    case 'homology': return solveHoles(r)
  }
}
