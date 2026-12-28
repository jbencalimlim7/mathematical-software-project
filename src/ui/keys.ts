/** [label, LaTeX to insert, name]. `#@` is the item before the cursor; `#?` and `#0` are empty boxes. */
export type Key = [label: string, tex: string, name: string]
export const TRANSPOSE = '#@^{T}'
const T = (s: string) => `$${s}`
/** This key puts no text in the line. It shows the keys of HYP in place of twelve others. */
export const HYP_PAGE = 'hyp'
// Each key: normal, after 2nd, after 3rd. "$" marks a label set as mathematics.
export const FN: [Key, Key, Key][] = [
  [[T('\\tfrac{□}{□}'), '\\frac{#@}{#?}', 'Fraction'], [T('□\\tfrac{□}{□}'), '#@\\frac{#?}{#?}', 'Mixed number'], ['gcd', '\\operatorname{gcd}\\left(#?,#?\\right)', 'Greatest common divisor']],
  [[T('\\sqrt{□}'), '\\sqrt{#0}', 'Square root'], [T('\\sqrt[n]{□}'), '\\sqrt[#?]{#0}', 'n-th root'], [T('\\sqrt[3]{□}'), '\\sqrt[3]{#0}', 'Cube root']],
  [[T('x^2'), '#@^2', 'Square'], [T('x^3'), '#@^3', 'Cube'], ['lcm', '\\operatorname{lcm}\\left(#?,#?\\right)', 'Least common multiple']],
  [[T('x^{□}'), '#@^{#?}', 'Power'], [T('10^{□}'), '10^{#?}', 'Power of ten'], ['hyp', HYP_PAGE, 'All hyperbolic functions and their inverses']],
  [['x', 'x', 'Variable x'], ['y', 'y', 'Variable y'], ['z', 'z', 'Variable z']],
  [['sin', '\\sin\\left(#0\\right)', 'Sine'], [T('\\sin^{-1}'), '\\arcsin\\left(#0\\right)', 'Inverse sine'], ['csc', '\\csc\\left(#0\\right)', 'Cosecant']],
  [['cos', '\\cos\\left(#0\\right)', 'Cosine'], [T('\\cos^{-1}'), '\\arccos\\left(#0\\right)', 'Inverse cosine'], ['sec', '\\sec\\left(#0\\right)', 'Secant']],
  [['tan', '\\tan\\left(#0\\right)', 'Tangent'], [T('\\tan^{-1}'), '\\arctan\\left(#0\\right)', 'Inverse tangent'], ['cot', '\\cot\\left(#0\\right)', 'Cotangent']],
  [['log', '\\log\\left(#0\\right)', 'Logarithm base 10'], [T('\\log_n'), '\\log_{#?}\\left(#0\\right)', 'Logarithm with any base'], [T('\\log_2'), '\\log_{2}\\left(#0\\right)', 'Logarithm base 2']],
  [['ln', '\\ln\\left(#0\\right)', 'Natural logarithm'], ['sinh', '\\sinh\\left(#0\\right)', 'Hyperbolic sine'], ['unit', '#@_{#?}', 'Unit behind a number, such as 5 km']],
  [[T('e^{□}'), 'e^{#?}', 'Exponential'], ['cosh', '\\cosh\\left(#0\\right)', 'Hyperbolic cosine'], [T('\\sinh^{-1}'), '\\operatorname{asinh}\\left(#0\\right)', 'Inverse hyperbolic sine']],
  [['=', '=', 'Equals sign, for equations'], ['tanh', '\\tanh\\left(#0\\right)', 'Hyperbolic tangent'], [T('\\cosh^{-1}'), '\\operatorname{acosh}\\left(#0\\right)', 'Inverse hyperbolic cosine']],
  [['<', '<', 'Less than'], ['≤', '\\le', 'Less than or equal to'], [T('\\tanh^{-1}'), '\\operatorname{atanh}\\left(#0\\right)', 'Inverse hyperbolic tangent']],
  [['>', '>', 'Greater than'], ['≥', '\\ge', 'Greater than or equal to'], ['≠', '\\ne', 'Not equal to']],
  [['(', '(', 'Open bracket'], ['{', '\\lbrace', 'Open brace, for lists'], ['min', '\\operatorname{min}\\left(#?,#?\\right)', 'Smaller of two']],
  [[')', ')', 'Close bracket'], ['}', '\\rbrace', 'Close brace, for lists'], ['max', '\\operatorname{max}\\left(#?,#?\\right)', 'Larger of two']],
  [[',', ',', 'Comma'], ['°', '#@°', 'Degree sign'], ['r∠θ', '#@\\angle #?', 'Polar form']],
  [['[ ]', '\\begin{bmatrix}#? & #?\\\\ #? & #?\\end{bmatrix}', 'Two by two matrix'], ["° ' ″", '#?°#?\'#?"', 'Degrees, minutes, seconds'], ['det', '\\operatorname{det}\\left(#0\\right)', 'Determinant']],
  [[T('|x|'), '\\left|#0\\right|', 'Absolute value'], [T('⌊x⌋'), '\\operatorname{floor}\\left(#0\\right)', 'Round down'], [T('⌈x⌉'), '\\operatorname{ceil}\\left(#0\\right)', 'Round up']],
  [['n!', '#@!', 'Factorial'], ['%', '\\%', 'Percent'], ['prime', '\\operatorname{factorint}\\left(#0\\right)', 'Prime factors']],
  [['nCr', '\\operatorname{nCr}\\left(#?,#?\\right)', 'Combinations'], ['nPr', '\\operatorname{nPr}\\left(#?,#?\\right)', 'Permutations'], ['RanInt', '\\operatorname{randint}\\left(#?,#?\\right)', 'Random whole number between two values']],
  [['π', '\\pi', 'Pi'], ['θ', '\\theta', 'Theta'], ['round', '\\operatorname{round}\\left(#0\\right)', 'Round to a whole number']],
  [[T('\\int_□^□'), '\\int_{#?}^{#?}#?\\,dx', 'Definite integral'], [T('\\int'), '\\int #?\\,dx', 'Antiderivative'], ['factor', '\\operatorname{factor}\\left(#0\\right)', 'Factor an expression']],
  [[T('\\tfrac{d}{dx}'), '\\frac{d}{dx}\\left(#0\\right)', 'Derivative'], [T('\\tfrac{d}{dx}|_a'), '\\operatorname{diffat}\\left(#?,x,#?\\right)', 'Derivative at a point'], [T('\\tfrac{d^2}{dx^2}'), '\\frac{d^2}{dx^2}\\left(#0\\right)', 'Second derivative']],
  [[T('\\sum'), '\\sum_{k=#?}^{#?}#?', 'Sum'], [T('\\prod'), '\\prod_{k=#?}^{#?}#?', 'Product'], ['mean', '\\operatorname{mean}\\left(#0\\right)', 'Mean of a list']],
  [[T('x^{-1}'), '#@^{-1}', 'Reciprocal'], ['mod', '#@\\bmod #?', 'Remainder'], [T('A^T'), TRANSPOSE, 'Transpose a matrix']],
  [['e', 'e', "Euler's number"], ['∞', '\\infty', 'Infinity'], ['i', 'i', 'Imaginary unit']],
  [['STO', '\\coloneq', 'Store: a := 5'], ['f(x)', 'f\\left(x\\right)\\coloneq', 'Define a function'], ['solve', '\\operatorname{solve}\\left(#0\\right)', 'Solve an equation']],
]
/** The twelve hyperbolic keys. They take the place of FN[HYP_AT] and the ones behind it, two full rows. */
export const HYP_AT = 4
export const HYP: Key[] = [
  from('Hyperbolic sine'), from('Hyperbolic cosine'), from('Hyperbolic tangent'), ['coth', '\\coth\\left(#0\\right)', 'Hyperbolic cotangent'], ['sech', '\\operatorname{sech}\\left(#0\\right)', 'Hyperbolic secant'], ['csch', '\\operatorname{csch}\\left(#0\\right)', 'Hyperbolic cosecant'],
  from('Inverse hyperbolic sine'), from('Inverse hyperbolic cosine'), from('Inverse hyperbolic tangent'), [T('\\coth^{-1}'), '\\operatorname{acoth}\\left(#0\\right)', 'Inverse hyperbolic cotangent'], [T('\\operatorname{sech}^{-1}'), '\\operatorname{asech}\\left(#0\\right)', 'Inverse hyperbolic secant'], [T('\\operatorname{csch}^{-1}'), '\\operatorname{acsch}\\left(#0\\right)', 'Inverse hyperbolic cosecant'],
]
const plain = (s: string): Key => [s, s, s]
function from(name: string): Key { return FN.flat().find(k => k[2] === name)! }
/** The logarithms in the list of functions: [key, how to type it, what it is]. */
export const LOGS: [Key, string, string][] = [
  [from('Logarithm base 10'), 'log(100)', 'Logarithm, base 10 by default'],
  [from('Logarithm base 2'), 'log2(8)', 'Logarithm base 2'],
  [from('Logarithm with any base'), 'log5(125)', 'Logarithm base n, with any base you fill in'],
]
/** The roots in the same list. */
export const ROOTS: Record<string, [Key, string, string]> = {
  sqrt: [from('Square root'), 'sqrt(16)', 'Square root'],
  cbrt: [from('Cube root'), 'root3(8)', 'Cube root'],
  root: [from('n-th root'), 'root4(16)', 'Root n, with any number you fill in'],
}
/** The graph keyboard. Each page is a grid seven keys wide; the digits sit where a calculator has them. */
export const GRAPH_KEYS = (three: boolean): Record<'main' | 'functions' | 'letters', Key[]> => ({
  main: [
    plain('x'), plain('y'), plain(three ? 'z' : 'r'), ['θ', '\\theta', 'Theta'], plain('t'), from('Open bracket'), from('Close bracket'),
    plain('7'), plain('8'), plain('9'), ['÷', '\\frac{#@}{#?}', 'Divide, as a fraction'], from('Square'), from('Power'), from('Square root'),
    plain('4'), plain('5'), plain('6'), ['×', '\\times', 'Multiply'], from('Absolute value'), from('Exponential'), from('Pi'),
    plain('1'), plain('2'), plain('3'), ['−', '-', 'Subtract'], ...(three ? [plain('u'), plain('v')] : [from('Less than'), from('Greater than')]), ['=', '=', 'Equals sign'],
    plain('0'), ['.', '.', 'Decimal point'], from('Comma'), ['+', '+', 'Add'], ...(three ? [['ρ', '\\rho', 'Rho, distance from the centre'] as Key, ['φ', '\\varphi', 'Phi, angle from the z-axis'] as Key] : [from('Less than or equal to'), from('Greater than or equal to')]), from("Euler's number"),
  ],
  functions: [
    from('Sine'), from('Cosine'), from('Tangent'), from('Secant'), from('Cosecant'), from('Cotangent'), from('Natural logarithm'),
    from('Inverse sine'), from('Inverse cosine'), from('Inverse tangent'), from('Hyperbolic sine'), from('Hyperbolic cosine'), from('Hyperbolic tangent'), from('Logarithm base 10'),
    from('Logarithm with any base'), from('Square root'), from('n-th root'), from('Absolute value'), from('Round down'), from('Round up'), ['sign', '\\operatorname{sign}\\left(#0\\right)', 'Sign: -1, 0 or 1'],
    from('Smaller of two'), from('Larger of two'), from('Factorial'), from('Derivative'), from('Definite integral'), from('Sum'), [T('\\{\\substack{□\\\\□}'), '\\begin{cases}#? & #?\\\\ #? & \\text{otherwise}\\end{cases}', 'Piecewise: value, condition, other value'],
  ],
  letters: [
    ...[...'abcdfgh'].map(plain), ...[...'kmnpqsw'].map(plain),
    plain('u'), plain('v'), plain('r'), plain('z'), ['ρ', '\\rho', 'Rho, distance in 3D'], ['φ', '\\varphi', 'Phi, angle in 3D'], ['field', three ? '\\operatorname{field}\\left(#?,#?,#?\\right)' : '\\operatorname{field}\\left(#?,#?\\right)', 'Vector field'],
  ],
})
