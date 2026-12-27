import { describe, expect, it } from 'vitest'
import { scope } from './helpers'
import { parseCells, toCsv } from '../src/state/csv'
import { sheet } from '../src/state/sheet'
import { work } from '../src/workers/engine'
import type { Analysis } from '../src/graph/analysis'
import type { Result } from '../src/engine/evaluate'

describe('CSV', () => {
  it('reads commas, tabs, semicolons, quotes and short rows', () => {
    expect(parseCells('1,2\n3,4\n')).toEqual([['1', '2'], ['3', '4']]); expect(parseCells('1\t2\r\n3')).toEqual([['1', '2'], ['3', '0']])
    expect(parseCells('1;2,5')).toEqual([['1', '2,5']]); expect(parseCells('"log(2,3)",x')).toEqual([['log(2,3)', 'x']]); expect(parseCells('1 2 3\n4 5 6')).toHaveLength(2)
  })
  it('round trip', () => { const m = [['log(8,2)', '1/3'], ['a', '2+3i']]; expect(parseCells(toCsv(m))).toEqual(m) })
})
describe('spreadsheet', () => {
  it('formulas, ranges and references', () => { const v = sheet({ A1: '1', A2: '2', A3: '=A1+A2', B1: '=sum(A1:A3)', B2: '=mean(A1:A3)', B3: '=$A$3*k', C1: 'note' }, scope({}, { vars: { k: '10' } })); expect([v.A3.text, v.B1.text, v.B2.text, v.B3.text, v.C1.text]).toEqual(['3', '6', '2', '30', 'note']) })
  it('reports cycles and bad references', () => { const v = sheet({ A1: '=B1', B1: '=A1', C1: '=1/0', C2: '=C1+1', D1: 'x', D2: '=D1+1' }, scope()); expect(v.A1.error).toMatch(/Circular/); expect(v.C2.error).toBeTruthy(); expect(v.D2.error).toMatch(/text/) })
})
describe('workflows across modules', () => {
  const ask = (text: string, s = scope(), last?: string) => work({ t: 'ask', text, ctx: { scope: s, last, matrices: Object.keys(s.vars).filter(k => s.vars[k].startsWith('[')) } }) as { result?: Result; matrix?: { items: { text?: string }[] }; graph?: { items: string[]; range?: number[] } }
  it('a function defined in the calculator is graphed and studied', () => {
    const d = (work({ t: 'eval', src: 'f(x) := x^2 - 2', scope: scope() }) as Result).assign!, s = scope({}, { fns: { f: { params: d.params!, body: d.text } } })
    const a = work({ t: 'analyze', src: 'f(x)', scope: s, sliders: {}, a: -5, b: 5 }) as Analysis
    expect(a.roots.map(r => r.exact)).toEqual(['-\\sqrt{2}', '\\sqrt{2}'])
  })
  it('a matrix is used by words, by the calculator and by the workbench', () => {
    const s = scope({}, { vars: { A: '[2,1;1,3]', B: '[1;2]' } })
    expect(ask('determinant of A', s).matrix!.items[0].text).toBe('5'); expect((work({ t: 'eval', src: 'A^(-1) * B', scope: s }) as Result).main.text).toBe('[1/5; 3/5]'); expect(ask('solve A X = B', s).matrix!.items.map(i => i.text)).toContain('[1/5; 3/5]')
  })
  it('words refer to the last result', () => { expect(ask('graph it', scope(), 'x^2 - 1').graph!.items).toEqual(['x^2 - 1']); expect(ask('differentiate that', scope(), 'x^3').result!.main.text).toBe('3*x^2') })
  it('table and intersections', () => { const t = work({ t: 'table', fns: ['1/x'], variable: 'x', xs: ['0', '(0) + 1*(2)'], scope: scope() }) as { main?: { text: string }; error?: string }[][]; expect(t[0][0].error).toBeTruthy(); expect(t[0][1].main!.text).toBe('1/2'); const c = work({ t: 'cross', f: 'x^2', g: 'y = x + 2', scope: scope(), sliders: {}, box: [-5, 5, -5, 5] }) as { points: unknown[]; area: { value: number } }; expect(c.points).toHaveLength(2); expect(c.area.value).toBeCloseTo(4.5, 9) })
})
