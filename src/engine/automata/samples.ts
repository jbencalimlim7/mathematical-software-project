import { arrange } from './layout'
import { build, type Machine } from './machine'

export interface Sample { name: string; about: string; /** A word to begin with. */ word: string; make: () => Machine }
const at = (m: Machine, ...p: [number, number][]): Machine => ({ ...m, states: m.states.map((s, i) => (p[i] ? { ...s, x: p[i][0], y: p[i][1] } : s)) })
const zero = ['0', '1']

/** Ready-made machines. The first one is on the page at the first visit. */
export const SAMPLES: Sample[] = [
  { name: 'Ends in 01', about: 'An automaton with a choice: words of 0 and 1 that end in 01', word: '1001', make: () => arrange(build('fa', 'Ends in 01', ['q2'], ['q0, 0 -> q0', 'q0, 1 -> q0', 'q0, 0 -> q1', 'q1, 1 -> q2'])) },
  { name: 'Even number of zeros', about: 'A deterministic automaton with two states', word: '1001', make: () => arrange(build('fa', 'Even number of zeros', ['even'], ['even, 1 -> even', 'even, 0 -> odd', 'odd, 0 -> even', 'odd, 1 -> odd'])) },
  { name: 'Divisible by 3', about: 'Binary numbers that 3 divides. Each state is a remainder.', word: '1100', make: () => arrange(build('fa', 'Divisible by 3', ['r0'], [0, 1, 2].flatMap(r => zero.map(b => `r${r}, ${b} -> r${(2 * r + +b) % 3}`)))) },
  { name: 'aⁿbⁿ', about: 'A pushdown automaton: as many a as b, in this order', word: 'aaabbb', make: () => at(build('pda', 'aⁿbⁿ', ['q2'], ['q0, a, Z -> q0, AZ', 'q0, a, A -> q0, AA', 'q0, ε, ε -> q1, ε', 'q1, b, A -> q1, ε', 'q1, ε, Z -> q2, Z']), [0, 0], [200, 0], [400, 0]) },
  { name: 'Matching brackets', about: 'A pushdown automaton for ( ) and [ ] that fit together', word: '([]())', make: () => at(build('pda', 'Matching brackets', ['q1'], ['q0, (, ε -> q0, (', 'q0, [, ε -> q0, [', 'q0, ), ( -> q0, ε', 'q0, ], [ -> q0, ε', 'q0, ε, Z -> q1, Z']), [0, 0], [220, 0]) },
  { name: 'Palindromes', about: 'A pushdown automaton that guesses the middle of the word', word: 'abba', make: () => at(build('pda', 'Palindromes', ['q2'], ['q0, a, ε -> q0, a', 'q0, b, ε -> q0, b', 'q0, ε, ε -> q1, ε', 'q0, a, ε -> q1, ε', 'q0, b, ε -> q1, ε', 'q1, a, a -> q1, ε', 'q1, b, b -> q1, ε', 'q1, ε, Z -> q2, Z']), [0, 0], [220, 0], [420, 0]) },
  { name: 'Add 1 in binary', about: 'A Turing machine that adds 1 to a binary number', word: '1011', make: () => at(build('tm', 'Add 1 in binary', ['done'], ['right, 0 -> right, 0, R', 'right, 1 -> right, 1, R', 'right, _ -> carry, _, L', 'carry, 1 -> carry, 0, L', 'carry, 0 -> done, 1, S', 'carry, _ -> done, 1, S']), [0, 0], [210, 0], [420, 0]) },
  { name: 'aⁿbⁿcⁿ', about: 'A Turing machine for a language that no pushdown automaton accepts', word: 'aabbcc', make: () => at(build('tm', 'aⁿbⁿcⁿ', ['q5'], ['q0, a -> q1, X, R', 'q1, a -> q1, a, R', 'q1, Y -> q1, Y, R', 'q1, b -> q2, Y, R', 'q2, b -> q2, b, R', 'q2, W -> q2, W, R', 'q2, c -> q3, W, L', 'q3, a -> q3, a, L', 'q3, b -> q3, b, L', 'q3, Y -> q3, Y, L', 'q3, W -> q3, W, L', 'q3, X -> q0, X, R', 'q0, Y -> q4, Y, R', 'q4, Y -> q4, Y, R', 'q4, W -> q4, W, R', 'q4, _ -> q5, _, S']), [0, 0], [200, 0], [400, 0], [200, 210], [0, 210], [-200, 210]) },
  { name: 'Busy beaver', about: 'Three states that write six ones on an empty tape and then stop', word: 'ε', make: () => at(build('tm', 'Busy beaver', ['halt'], ['A, _ -> B, 1, R', 'A, 1 -> halt, 1, R', 'B, _ -> C, _, R', 'B, 1 -> B, 1, R', 'C, _ -> C, 1, L', 'C, 1 -> A, 1, L']), [0, 0], [200, 0], [0, 190], [200, 190]) },
]
export const GRAMMARS: { name: string; text: string; word: string }[] = [
  { name: 'aⁿbⁿ', text: 'S -> aSb | ε', word: 'aabb' },
  { name: 'Palindromes', text: 'S -> aSa | bSb | a | b | ε', word: 'abba' },
  { name: 'Brackets', text: 'S -> (S)S | ε', word: '(()())' },
  { name: 'Sums and products', text: 'E -> E+T | T\nT -> T*F | F\nF -> (E) | x', word: 'x+x*x' },
  { name: 'Ends in ab', text: 'S -> aS | bS | aB\nB -> b', word: 'baab' },
]
export const REGEXES = ['(a|b)*abb', '(0|1)*01(0|1)*', '1*(01*01*)*', 'a(ba)*', '(ab|c)+']
