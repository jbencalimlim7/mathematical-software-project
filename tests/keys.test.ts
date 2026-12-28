import { expect, it } from 'vitest'
import { evaluate } from '../src/engine/evaluate'
import { FN, GRAPH_KEYS, HYP, HYP_AT, HYP_PAGE, LOGS } from '../src/ui/keys'
import { classify, classify3 } from '../src/graph/model'
import { itemLatex } from '../src/graph/text'
import { COMMON2, COMMON3 } from '../src/graph/library'
import { parseGuide, searchGuide, slug } from '../src/ui/guideText'
import { ask } from '../src/nl/run'
import { lists, SAMPLES } from '../src/state/data'
import { SOLVERS } from '../src/state/cas'
import { TESTS } from '../src/state/pages'
import guideMd from '../docs/GUIDE.md?raw'
import toolsSrc from '../src/ui/tools.tsx?raw'
import { FUNCTIONS } from '../src/engine/functions'
import { latexToText } from '../src/engine/latexInput'
import { scope } from './helpers'

/** What the textbook editor makes of a template: it wraps every function name a second time. */
const edited = (tex: string) => tex.replace(/\\operatorname\{(\w+)\}/g, '\\operatorname{\\mathrm{$1}}')

// Bare symbols only make sense inside something larger.
const INSIDE: Record<string, string> = { '#@_{#?}': '5_{km}', '\\ne': '2\\ne1', '\\operatorname{randint}\\left(#?,#?\\right)': '\\operatorname{randint}\\left(1,6\\right)', '#@^{T}': '\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}^{T}', '\\operatorname{det}\\left(#0\\right)': '\\operatorname{det}\\left(\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}\\right)', '\\operatorname{solve}\\left(#0\\right)': '\\operatorname{solve}\\left(x^2=4\\right)', '\\%': '50\\%', '=': '2=2', '<': '1<2', '>': '2>1', ',': '\\left(1,2\\right)', '(': '(2)', ')': '(2)', '\\lbrace': '\\lbrace1,2\\rbrace', '\\rbrace': '\\lbrace1,2\\rbrace', '\\ge': '2\\ge1', '\\le': '1\\le2', '\\infty': '\\int_1^{\\infty}\\frac{1}{x^2}dx', '\\coloneq': 'a\\coloneq5', 'f\\left(x\\right)\\coloneq': 'f\\left(x\\right)\\coloneq x^2' }
it.each([...FN.flat(), ...HYP].filter(k => k[1] !== HYP_PAGE).map(([, tex, name]) => [name, tex]))('the %s key makes something the engine can read', (_, tex) => {
  let k = 1
  const src = INSIDE[tex] ?? tex.replace(/#[@?0]/g, () => String(++k > 3 ? 1 : 4 - k))
  const r = evaluate(edited(src), scope())
  expect(r.main.text).toBeTruthy(); expect(r.main.text).not.toMatch(/NaN|undefined/)
})

it('fills the keypad with the 2nd and 3rd keys, and repeats no key in a layer', () => { expect(FN.length + 2).toBe(30); for (const n of [0, 1, 2]) expect(new Set(FN.map(k => k[n][2])).size).toBe(FN.length) })
it.each([['Logarithm base 2', '8', '3'], ['Cube root', '27', '3'], ['Secant', '0', '1'], ['Round up', '2.1', '3'], ['Round to a whole number', '2.5', '3'], ['Mean of a list', '2,4,9', '5'], ['Second derivative', 'x^4', '12*x^2'], ['Solve an equation', 'x^2=4', '{x = -2, x = 2}'], ['Factor an expression', 'x^2-4', '(x - 2)*(x + 2)'], ['Prime factors', '1014', '2*3*13^2']])('3rd layer: %s of %s is %s', (name, x, y) => expect(evaluate(edited(FN.map(k => k[2]).find(k => k[2] === name)![1].replace(/#[?0]/, x)), scope()).main.text).toBe(y))
it('has one key for the twelve hyperbolic functions', () => { expect(FN.flat().filter(k => k[1] === HYP_PAGE)).toHaveLength(1); expect(new Set(HYP.map(k => k[2])).size).toBe(12); expect(HYP).toHaveLength(12); expect(FN.length).toBeGreaterThanOrEqual(HYP_AT + 12) })
it('has the comparison signs without the second layer', () => expect(FN.map(k => k[0][0])).toEqual(expect.arrayContaining(['<', '>', '='])))
const graphKeys = [...new Map([false, true].flatMap(three => Object.values(GRAPH_KEYS(three)).flat()).map(k => [k[2], k[1]]))]
it('fills whole rows of seven', () => { for (const three of [false, true]) for (const p of Object.values(GRAPH_KEYS(three))) { expect(p.length % 7).toBe(0); expect(new Set(p.map(k => k[2])).size).toBe(p.length) } })
const IN: Record<string, string> = { '=': 'y=x', '<': 'y<x', '>': 'y>x', '\\le': 'y\\le x', '\\ge': 'y\\ge x', '(': '(x)', ')': '(x)', ',': '(1,2)', '.': '1.5x', '-': '1-x', '+': '1+x', '\\times': '2\\times x', '\\theta': 'r=\\theta', t: '(t,t)', r: 'r=2', '\\rho': '\\rho=2', '\\varphi': '\\rho=\\varphi', z: 'z=x', u: '(u,v,u)', v: '(u,v,u)' }
it.each(graphKeys)('graph key %s can be drawn', (_, tex) => {
  const boxes = tex.startsWith('\\begin{cases}') ? ['x', 'x<0', '1'] : /int|sum/.test(tex) ? ['1', '3', 'x'] : ['x', '2']
  let i = 0
  const p = classify(edited(IN[tex] ?? tex.replace(/#[@?0]/g, () => boxes[Math.min(i++, boxes.length - 1)])), scope(), {}, tex === 'z')
  expect(p.kind).not.toBe('empty')
})
it.each([...Object.values(COMMON2).flat().map(p => [p.name, p, false] as const), ...Object.values(COMMON3).flat().map(p => [p.name, p, true] as const)])('common function %s draws, in text and in textbook form', (_, p, three) => {
  for (const src of [p.src, itemLatex(p.src, scope())]) {
    const c = three ? classify3(src, scope(), p.s ?? {}) : classify(src, scope(), p.s ?? {})
    expect(c.missing).toEqual([]); expect(['empty', 'value']).not.toContain(c.kind); expect(c.three || !three).toBe(true)
  }
})
const guide = parseGuide(guideMd), ctx = { scope: scope({}, { vars: { A: '[2,1;1,3]', B: '[1;2]', ...lists(SAMPLES[0].columns) } }), columns: SAMPLES[0].columns.map(c => c.name), matrices: ['A', 'B'], lastMatrix: 'A' }
it.each(guide.flatMap(b => (b.k === 'ul' ? b.items : [])).flatMap(t => /^Try: `(.+)`$/.exec(t)?.[1] ?? []))('guide example works: %s', q => { const a = ask(q, ctx); expect(a.result ?? a.matrix ?? a.graph ?? (a.intent.op === 'currency' || undefined) ?? ((a.intent.op === 'stats' || a.intent.op === 'solver' || a.intent.op === 'numerical' || a.intent.op === 'open') && a.intent)).toBeTruthy() })
it.each(guide.flatMap(b => (b.k === 'table' && b.rows[0][0] === 'Kind' ? b.rows.slice(1) : [])))('guide graph example draws: %s', (_, code) => expect((code.includes('z') || /rho|\(u\)|, t\/|3\)/.test(code) && !code.includes('r = 4') ? classify3 : classify)(code.replace(/`/g, ''), scope(), {}).kind).not.toBe('empty'))
it('names every tool in the guide', () => { const names = [...toolsSrc.matchAll(/\{ id: '\w+', name: '([^']+)'/g)].map(m => m[1]); expect(names).toHaveLength(15); expect(guide.find(b => b.k === 'table' && b.rows[0][0] === 'Tool')).toMatchObject({ rows: expect.arrayContaining(names.map(n => expect.arrayContaining([n]))) }) })

it.each(Object.keys(FUNCTIONS))('%s from the function search is read by name', n => expect(latexToText(edited(`\\operatorname{${n}}\\left(2,3\\right)`)).replace(/\s/g, '')).toBe(`${n}(2,3)`))
it.each([['\\log_{10}\\left(1000\\right)', '3'], ['\\log_4\\left(8\\right)', '3/2'], ['\\log_{\\frac{1}{2}}\\left(8\\right)', '-3'], ['\\log_{10}^3\\left(100\\right)', '8'], ['\\log_{2}^{3}8', '27'], ['\\log^{3}_{2}\\left(8\\right)', '27'], ['\\log^{3}\\left(100\\right)', '8']])('a logarithm with a changed base: %s', (tex, want) => expect(evaluate(tex, scope()).main.text).toBe(want))
it.each([['log(100)', '2'], ['log2(8)', '3'], ['log10(100)', '2'], ['log5(125)', '3'], ['3log2(8)', '9'], ['log2(8)^2', '9'], ['log_2(8)', '3'], ['log(8, 2)', '3'], ['log 2(50)', '2'], ['log 100', '2'], ['log2x', 'log(2*x)'], ['ln2(8)', '4*ln(2)']])('typed logarithm: %s is %s', (src, want) => expect(evaluate(src, scope()).main.text).toBe(want))
it('typed and picked logarithms in the list agree', () => { for (const [i, [[, tex], eg]] of LOGS.entries()) { const [b, x] = [['', '100'], ['2', '8'], ['5', '125']][i]; expect(evaluate(tex.replace('#?', b).replace('#0', x), scope()).main.text).toBe(evaluate(eg, scope()).main.text) } })
it('abs(150) from the function search', () => expect(evaluate('\\operatorname{\\mathrm{abs}}\\left(150\\right)', scope()).main.text).toBe('150'))
const heads = guide.flatMap(b => (b.k === 'h2' || b.k === 'h3' ? [b.text] : []))
it('has no broken link and no repeated heading in the guide', () => { expect(new Set(heads.map(slug)).size).toBe(heads.length); for (const [, to] of guideMd.matchAll(/\]\(#([^)]+)\)/g)) expect(heads.map(slug)).toContain(to) })
it('opens the guide at a section that exists', () => { const src = Object.values(import.meta.glob(['../src/ui/*.tsx', '../src/state/pages.ts'], { query: '?raw', import: 'default', eager: true })).join('\n') as string; const to = [...src.matchAll(/GuideLink to="([^"]+)"/g), ...src.matchAll(/(?:guide|describe|fit|tests|dist|prob): '((?:Start here|UltraCalc|Numerical|Computer|2D|3D|Matrix|Statistics|Choose|Probability|Ask|Keyboard|Menu|Geometry|Programs|Math)[^']*)'/g)].map(m => m[1]); expect(to.length).toBeGreaterThan(8); for (const t of to) expect(heads.some(h => h.startsWith(t))).toBe(true) })
it('names every solver in the guide', () => { const rows = guide.flatMap(b => (b.k === 'table' && b.rows[0][1] === 'Solver' ? b.rows.slice(1).map(r => r[1]) : [])); expect(rows).toEqual(SOLVERS.map(s => s.name)) })
it('explains every test with the same question as the app', () => { const rows = guide.flatMap(b => (b.k === 'table' && b.rows[0][0] === 'Your question' ? b.rows : [])); for (const t of TESTS) expect(rows.some(r => r[0] === t.q && r[1] === t.name)).toBe(true) })
it.each([['median', 'Statistics: Describe it'], ['tangent plane', '3D Graph: Study a surface'], ['p-value', 'Choose a test: Read the result'], ['transpose', 'UltraCalc: Matrices: det and Aᵀ']])('finds %s in the guide', (q, want) => expect(searchGuide(guide, q).flatMap(b => (b.k === 'h3' ? [b.text] : []))).toContain(want))
it('finds a page under either spelling', () => { const a = searchGuide(guide, 'specialized solvers'); expect(a.length).toBeGreaterThan(0); expect(searchGuide(guide, 'specialised solvers')).toEqual(a) })
it('finds nothing for nonsense', () => expect(searchGuide(guide, 'qwertyx')).toEqual([]))
