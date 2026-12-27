import { describe, expect, it } from 'vitest'
import { interpret } from '../src/nl/interpret'
import { work } from '../src/workers/engine'
import { scope } from './helpers'
import { Builder, GEO_TOOLS } from '../src/engine/geometry'
import { KEYWORDS, runProgram } from '../src/engine/program'
import { parseGuide } from '../src/ui/guideText'
import guideMd from '../docs/GUIDE.md?raw'

const ask = (t: string) => interpret(t, { scope: scope(), matrices: [] } as never)
describe('words for Geometry, Programs and the Math Box', () => {
  it.each<[string, string, Record<string, string> | undefined]>([
    ['roll 2 dice 100 times', 'mathbox', { box: 'dice', 'dice.n': '2', 'dice.count': '100', 'dice.sides': '6', 'dice.go': '1' }], ['Roll a die', 'mathbox', { box: 'dice', 'dice.n': '1', 'dice.count': '1', 'dice.sides': '6', 'dice.go': '1' }],
    ['roll three 20-sided dice 1,000 times', 'mathbox', { box: 'dice', 'dice.n': '3', 'dice.count': '1000', 'dice.sides': '20', 'dice.go': '1' }], ['flip a coin 50 times', 'mathbox', { box: 'coins', 'coins.n': '1', 'coins.count': '50', 'coins.go': '1' }], ['toss 4 coins twice', 'mathbox', { box: 'coins', 'coins.n': '4', 'coins.count': '2', 'coins.go': '1' }],
    ['open geometry', 'geometry', undefined], ['open programs', 'programs', undefined], ['open the math box', 'mathbox', undefined], ['show the unit circle', 'mathbox', { box: 'circle', circle: 'unit' }], ['open sequences', 'mathbox', { box: 'seq' }], ['open the loan calculator', 'calculator', { tool: 'loans', 'money.plan': 'loan' }], ['fibonacci sequence', 'mathbox', { 'seq.a0': '1, 1' }], ['plot the sequence n^2', 'mathbox', { 'seq.a': 'n^2', 'seq.a0': '', 'seq.first': '1' }],
    ['sequence a(n) = 2a(n-1) + 1 with a(0) = 3', 'mathbox', { 'seq.a': 'a(n) = 2a(n-1) + 1', 'seq.a0': '3', 'seq.first': '0' }], ['sequence a(n-1) + a(n-2) with a(1) = 2, a(2) = 1/2', 'mathbox', { 'seq.a0': '2, 1/2', 'seq.first': '1' }], ['sequence a(n-1)/2 starting with 8', 'mathbox', { 'seq.a0': '8' }],
    ['monthly payment on a loan of $200,000 at 6% for 30 years', 'calculator', { tool: 'loans', 'loan.start': '200000', 'loan.rate': '6', 'loan.count': '30', 'loan.per': '12', 'loan.find': 'payment' }], ['save 100 a month at 5% for 10 years', 'calculator', { tool: 'loans', 'money.plan': 'save', 'save.payment': '100', 'save.find': 'end' }],
    ['open number line', 'mathbox', { box: 'line' }],
  ])('%s', (t, workspace, set) => { expect(ask(t)).toMatchObject({ op: 'open', workspace, ...(set ? { set } : {}) }) })
  it('leaves other requests alone', () => { expect(ask('open statistics')).toMatchObject({ workspace: 'stats' }); expect(ask('15% of 240').op).not.toBe('open') })
})
describe('worker jobs', () => {
  it('number lines keep going when one line is wrong', () => { const r = work({ t: 'lines', src: ['x < 3', 'x <', '1 <= x'], scope: scope() }) as { error?: string; tex?: string }[]; expect(r[0].tex).toContain('3'); expect(r[1].error).toBeTruthy(); expect(r[2].tex).toContain('[1') })
  it('sequences come back as plain data', () => { const r = work({ t: 'sequence', rules: { a: 'cos(a(n-1))' }, starts: { a: '1' }, first: 0, count: 3, scope: scope() }); expect(structuredClone(r)).toEqual(r); expect(r).toMatchObject({ map: 'cos(x)', terms: { b: [] } }) })
  it('programs', () => { expect(work({ t: 'program', src: 'input n = 2\nn^10', inputs: { n: '3' }, scope: scope() })).toMatchObject({ out: [{ line: 2, parts: [{ text: '59049' }] }] }) })
})

describe('the guide', () => {
  const blocks = parseGuide(guideMd), table = (head: string) => blocks.flatMap(b => (b.k === 'table' && b.rows[0][0] === head ? b.rows.slice(1) : []))
  it('every line that builds a figure works, in order', () => { const rows = table('Type this'), b = new Builder([]); expect(rows.length).toBeGreaterThan(12); for (const [c] of rows) { b.type(c.replace(/`/g, ''), Number); expect(b.shapes.get(b.figure[b.figure.length - 1].id), c).toBeTruthy() } })
  it('names every geometry tool', () => { const names = blocks.flatMap(b => (b.k === 'table' && b.rows[0][1] === 'Tools' ? b.rows.slice(1).flatMap(r => r[1].split(', ')) : [])); expect(names.sort()).toEqual(GEO_TOOLS.map(t => t.name).sort()) })
  it('explains every word of the program language, with lines that can be read', () => {
    const rows = table('Write'), all = rows.flat().join(' ') + blocks.flatMap(b => (b.k === 'p' ? [b.text] : [])).join(' ')
    for (const k of KEYWORDS.filter(k => !['elseif', 'mod', 'true', 'false'].includes(k))) expect(all, k).toMatch(new RegExp(`\\b${k}\\b`))
    for (const line of ['x = 5', 'print "x is", x', 'input n = 10 "How many?"', 'if x > 3 then print "big" else print "small"', 'plot x^2', 'save x', '# text', 'decimals']) { expect(all).toContain(`\`${line}\``); expect(runProgram(`x = 7\n${line}`, {}, scope()).error?.message, line).toBeUndefined() }
  })
})
