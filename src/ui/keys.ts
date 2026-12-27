/** [label, LaTeX to insert, name]. `#@` is the item before the cursor; `#?` and `#0` are empty boxes. */
export type Key = [label: string, tex: string, name: string]
const T = (s: string) => `$${s}`
// Each key: normal, then shifted. "$" marks a label set as mathematics.
export const FN: [Key, Key][] = [
  [[T('\\tfrac{□}{□}'), '\\frac{#@}{#?}', 'Fraction'], [T('□\\tfrac{□}{□}'), '#?\\frac{#?}{#?}', 'Mixed number']],
  [[T('\\sqrt{□}'), '\\sqrt{#0}', 'Square root'], [T('\\sqrt[n]{□}'), '\\sqrt[#?]{#0}', 'n-th root']],
  [[T('x^2'), '#@^2', 'Square'], [T('x^3'), '#@^3', 'Cube']],
  [[T('x^{□}'), '#@^{#?}', 'Power'], [T('10^{□}'), '10^{#?}', 'Power of ten']],
  [[T('x^{-1}'), '#@^{-1}', 'Reciprocal'], ['mod', '#@\\bmod #?', 'Remainder']],
  [['x', 'x', 'Variable x'], ['y', 'y', 'Variable y']],
  [['sin', '\\sin\\left(#0\\right)', 'Sine'], [T('\\sin^{-1}'), '\\arcsin\\left(#0\\right)', 'Inverse sine']],
  [['cos', '\\cos\\left(#0\\right)', 'Cosine'], [T('\\cos^{-1}'), '\\arccos\\left(#0\\right)', 'Inverse cosine']],
  [['tan', '\\tan\\left(#0\\right)', 'Tangent'], [T('\\tan^{-1}'), '\\arctan\\left(#0\\right)', 'Inverse tangent']],
  [['log', '\\log\\left(#0\\right)', 'Logarithm base 10'], [T('\\log_n'), '\\log_{#?}\\left(#0\\right)', 'Logarithm with any base']],
  [['ln', '\\ln\\left(#0\\right)', 'Natural logarithm'], ['sinh', '\\sinh\\left(#0\\right)', 'Hyperbolic sine']],
  [[T('e^{□}'), 'e^{#?}', 'Exponential'], ['cosh', '\\cosh\\left(#0\\right)', 'Hyperbolic cosine']],
  [['=', '=', 'Equals sign, for equations'], ['tanh', '\\tanh\\left(#0\\right)', 'Hyperbolic tangent']],
  [['<', '<', 'Less than'], ['≤', '\\le', 'Less than or equal to']],
  [['>', '>', 'Greater than'], ['≥', '\\ge', 'Greater than or equal to']],
  [['(', '(', 'Open bracket'], ['{', '\\lbrace', 'Open brace, for lists']],
  [[')', ')', 'Close bracket'], ['}', '\\rbrace', 'Close brace, for lists']],
  [[',', ',', 'Comma'], ['°', '#@°', 'Degree sign']],
  [['[ ]', '\\begin{bmatrix}#? & #?\\\\ #? & #?\\end{bmatrix}', 'Two by two matrix'], ["° ' ″", '#?°#?\'#?"', 'Degrees, minutes, seconds']],
  [[T('|x|'), '\\left|#0\\right|', 'Absolute value'], [T('⌊x⌋'), '\\operatorname{floor}\\left(#0\\right)', 'Round down']],
  [['n!', '#@!', 'Factorial'], ['%', '\\%', 'Percent']],
  [['nCr', '\\operatorname{nCr}\\left(#?,#?\\right)', 'Combinations'], ['nPr', '\\operatorname{nPr}\\left(#?,#?\\right)', 'Permutations']],
  [['π', '\\pi', 'Pi'], ['θ', '\\theta', 'Theta']],
  [[T('\\int_□^□'), '\\int_{#?}^{#?}#?\\,dx', 'Definite integral'], [T('\\int'), '\\int #?\\,dx', 'Antiderivative']],
  [[T('\\tfrac{d}{dx}'), '\\frac{d}{dx}\\left(#0\\right)', 'Derivative'], [T('\\tfrac{d}{dx}|_a'), '\\operatorname{diffat}\\left(#?,x,#?\\right)', 'Derivative at a point']],
  [[T('\\sum'), '\\sum_{k=#?}^{#?}#?', 'Sum'], [T('\\prod'), '\\prod_{k=#?}^{#?}#?', 'Product']],
  [['i', 'i', 'Imaginary unit'], ['r∠θ', '#@\\angle #?', 'Polar form']],
  [['e', 'e', "Euler's number"], ['∞', '\\infty', 'Infinity']],
  [['STO', '\\coloneq', 'Store: a := 5'], ['f(x)', 'f\\left(x\\right)\\coloneq', 'Define a function']],
]
const plain = (s: string): Key => [s, s, s]
const from = (name: string) => FN.flat().find(k => k[2] === name)!
/** The graph keyboard. Each page is a grid seven keys wide; the digits sit where a calculator has them. */
export const GRAPH_KEYS = (three: boolean): Record<'main' | 'functions' | 'letters', Key[]> => ({
  main: [
    plain('x'), plain('y'), plain(three ? 'z' : 'r'), ['θ', '\\theta', 'Theta'], plain('t'), from('Open bracket'), from('Close bracket'),
    plain('7'), plain('8'), plain('9'), ['÷', '\\frac{#@}{#?}', 'Divide, as a fraction'], from('Square'), from('Power'), from('Square root'),
    plain('4'), plain('5'), plain('6'), ['×', '\\times', 'Multiply'], from('Absolute value'), from('Exponential'), from('Pi'),
    plain('1'), plain('2'), plain('3'), ['−', '-', 'Subtract'], from('Less than'), from('Greater than'), ['=', '=', 'Equals sign'],
    plain('0'), ['.', '.', 'Decimal point'], from('Comma'), ['+', '+', 'Add'], from('Less than or equal to'), from('Greater than or equal to'), from("Euler's number"),
  ],
  functions: [
    from('Sine'), from('Cosine'), from('Tangent'), ['sec', '\\sec\\left(#0\\right)', 'Secant'], ['csc', '\\csc\\left(#0\\right)', 'Cosecant'], ['cot', '\\cot\\left(#0\\right)', 'Cotangent'], from('Natural logarithm'),
    from('Inverse sine'), from('Inverse cosine'), from('Inverse tangent'), from('Hyperbolic sine'), from('Hyperbolic cosine'), from('Hyperbolic tangent'), from('Logarithm base 10'),
    from('Logarithm with any base'), from('Square root'), from('n-th root'), from('Absolute value'), from('Round down'), [T('⌈x⌉'), '\\operatorname{ceil}\\left(#0\\right)', 'Round up'], ['sign', '\\operatorname{sign}\\left(#0\\right)', 'Sign: -1, 0 or 1'],
    ['min', '\\operatorname{min}\\left(#?,#?\\right)', 'Smaller of two'], ['max', '\\operatorname{max}\\left(#?,#?\\right)', 'Larger of two'], from('Factorial'), from('Derivative'), from('Definite integral'), from('Sum'), [T('\\{\\substack{□\\\\□}'), '\\begin{cases}#? & #?\\\\ #? & \\text{otherwise}\\end{cases}', 'Piecewise: value, condition, other value'],
  ],
  letters: [
    ...[...'abcdfgh'].map(plain), ...[...'kmnpqsw'].map(plain),
    plain('u'), plain('v'), plain('r'), plain('z'), ['ρ', '\\rho', 'Rho, distance in 3D'], ['φ', '\\varphi', 'Phi, angle in 3D'], ['field', '\\operatorname{field}\\left(#?,#?\\right)', 'Vector field'],
  ],
})
