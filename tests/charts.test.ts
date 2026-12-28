import { describe, expect, it } from 'vitest'
import { emptyScope } from '../src/engine/evaluate'
import { interpret } from '../src/nl/interpret'
import { bars, boxes, cellDate, curves, dateText, dateTicks, dots, flow, groupsOf, pareto, relations, shares, stacked, suggest, trend, typeOf } from '../src/state/charts'
import { badCells, type Column, isText, SAMPLES } from '../src/state/data'

const C = (name: string, ...cells: (string | number)[]): Column => ({ name, cells: cells.map(String) }), city = C('city', 'Rome', 'Oslo', 'Rome', 'Lima', 'Oslo', ''), sold = C('sold', 3, 5, 4, 10, 'x', 7), kind = C('kind', 'a', 'a', 'b', 'b', 'b', 'a')
describe('reading cells', () => {
  it('dates', () => { expect(cellDate('1970-01-02')).toBe(1); expect(cellDate('2025-02-30')).toBeNull(); expect(cellDate('1 Mar 2025')).toBe(cellDate('2025-03-01')); expect(cellDate('Mar 2025')).toBe(cellDate('2025-03')); expect(cellDate('March 1, 2025')).toBe(cellDate('2025-03-01')); for (const t of ['3/4/2025', '2025', 'may', '', '2025-13']) expect(cellDate(t)).toBeNull(); expect(dateText(cellDate('2025-03-09')!)).toBe('9 Mar 2025') })
  it('kinds of columns', () => { expect(typeOf(city)).toBe('words'); expect(typeOf(sold)).toBe('number'); expect(typeOf(C('d', '2025-01', '2025-02'))).toBe('date'); expect(typeOf(C('e', ' '))).toBe('empty'); expect(isText(city)).toBe(true); expect(badCells(city)).toBe(0); expect(badCells(sold)).toBe(1) })
  it('marks for dates', () => { const a = cellDate('2025-01-01')!, b = cellDate('2025-12-31')!; expect(dateTicks(a, b, 6).map(t => t.t)).toEqual(['Jan 2025', 'Mar 2025', 'May 2025', 'Jul 2025', 'Sep 2025', 'Nov 2025']); expect(dateTicks(a, a + 10, 12).length).toBe(11); expect(dateTicks(cellDate('1900-01-01')!, b, 8).every(t => /^\d{4}$/.test(t.t))).toBe(true) })
})
describe('putting rows together', () => {
  it('sums, averages and counts', () => {
    const s = bars(city, [sold], undefined, 'sum', 'data'); expect(s.names).toEqual(['Rome', 'Oslo', 'Lima']); expect(s.series[0].values).toEqual([7, 5, 10]); expect(s.left).toBe(2); expect(s.repeated).toBe(true)
    expect(bars(city, [sold], undefined, 'mean', 'big')).toMatchObject({ names: ['Lima', 'Oslo', 'Rome'] }); expect(bars(city, [sold], undefined, 'mean', 'data').series[0].values).toEqual([3.5, 5, 10]); expect(bars(city, [], undefined, 'count', 'name')).toMatchObject({ names: ['Lima', 'Oslo', 'Rome'], series: [{ values: [1, 2, 2] }] })
    expect(bars(city, [sold], kind, 'sum', 'data').series).toEqual([{ name: 'a', values: [3, 5, null] }, { name: 'b', values: [4, null, 10] }])
  })
  it('keeps the total when small names go together', () => { const n = C('n', ...Array.from({ length: 50 }, (_, i) => `n${i}`)), v = C('v', ...Array.from({ length: 50 }, (_, i) => i + 1)), b = bars(n, [v], undefined, 'sum', 'data'); expect(b.names.length).toBe(30); expect(b.names[29]).toBe('Other'); expect(b.series[0].values.reduce<number>((s, q) => s + q!, 0)).toBe(1275); expect(bars(n, [v], undefined, 'mean', 'data').names).not.toContain('Other') })
  it('groups', () => { const g = groupsOf(C('g', 'a', 'b', 'c', 'c', 'd', 'd'), 3); expect(g.names).toEqual(['c', 'd', 'Other']); expect([g.of('c'), g.of('a'), g.of('')]).toEqual([0, 2, -1]) })
  it('lines and areas', () => {
    const c = curves(C('t', '2025-02', '2025-01', '2025-01'), [C('v', 4, 1, 3)], undefined, 'mean'); expect(c.type).toBe('date'); expect(c.series[0].points.map(p => p[1])).toEqual([2, 4])
    const a = stacked(curves(C('t', 0, 1, 2), [C('p', 1, 2, 3), C('q', 3, '', 5)], undefined, 'sum'), false); expect(a[1].high).toEqual([4, 6, 8]); const sh = stacked(curves(C('t', 0, 1), [C('p', 1, 2), C('q', 3, 2)], undefined, 'sum'), true); expect(sh[1].high).toEqual([100, 100]); expect(sh[0].high).toEqual([25, 50]); expect(() => stacked(curves(C('t', 0, 1), [C('p', -1, 2)], undefined, 'sum'), false)).toThrow(/0 or more/)
  })
  it('shares, Pareto and ups and downs', () => {
    const b = bars(city, [sold], undefined, 'sum', 'data'); expect(shares(b).map(q => q.name)).toEqual(['Lima', 'Rome', 'Oslo']); expect(shares(b).reduce((s, q) => s + q.share, 0)).toBeCloseTo(1); expect(pareto(b).sum.at(-1)).toBeCloseTo(100); expect(pareto(b).vital).toBe(3)
    expect(flow(bars(C('n', 'a', 'b'), [C('v', 5, -2)], undefined, 'sum', 'data')).map(q => q.to)).toEqual([5, 3, 3]); expect(() => shares(bars(C('n', 'a', 'b'), [C('v', 5, -2)], undefined, 'sum', 'data'))).toThrow(/negative/)
  })
  it('points, trends and correlations', () => { const d = dots(C('x', 1, 2, 3, ''), C('y', 2, 4, 6, 8), undefined, undefined, undefined); expect(d.left).toBe(1); expect(trend(d.dots)).toMatchObject({ b: 2, r: 1 }); expect(relations([C('x', 1, 2, 3), C('y', 3, 2, 1), C('z', 5, 5, 5)])).toEqual([[1, -1, null], [-1, 1, null], [null, null, 1]]); expect(boxes([sold], kind).map(q => [q.name, q.d.n])).toEqual([['a', 3], ['b', 2]]) })
  it('suggests a chart for every example', () => { expect(SAMPLES.map(s => suggest(s.columns).kind)).toEqual(['scatter', 'scatter', 'scatter', 'scatter', 'scatter', 'hist', 'line', 'bar']) })
})
describe('words for charts', () => {
  const it2 = (t: string) => interpret(t, { scope: emptyScope(), matrices: [], columns: ['product', 'group', 'price', 'sold', 'month'] })
  it.each<[string, Record<string, string>]>([['bar chart of sold by product', { 'chart.kind': 'bar', 'chart.ys': 'sold', 'chart.x': 'product' }], ['draw a stacked bar chart of sold and price by group', { 'chart.ys': 'sold\nprice', 'chart.x': 'group', 'chart.stack': 'stack' }], ['line chart of sold over month', { 'chart.kind': 'line', 'chart.x': 'month' }], ['bar chart of average price by group', { 'chart.how': 'mean', 'chart.ys': 'price' }], ['pie chart of sold by group', { 'chart.kind': 'pie' }], ['bubble chart of price, sold and month', { 'chart.x': 'price', 'chart.ys': 'sold', 'chart.size': 'month' }], ['correlation heat map', { 'chart.kind': 'heat' }], ['heat map of sold by product and group', { 'chart.kind': 'cross', 'chart.by': 'group' }], ['scatter chart of price and sold colored by group', { 'chart.x': 'price', 'chart.ys': 'sold', 'chart.by': 'group' }], ['pareto chart', { 'chart.kind': 'pareto' }]])('%s', (t, set) => expect(it2(t)).toMatchObject({ op: 'open', workspace: 'charts', set }))
  it('names a missing column', () => expect(() => it2('bar chart of weight by product')).toThrow(/no column called "weight"/))
  it('leaves statistics alone', () => { expect(it2('histogram of price')).toMatchObject({ op: 'stats' }); expect(it2('box plot of price')).toMatchObject({ op: 'stats' }) })
})
