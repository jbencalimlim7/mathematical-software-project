import { describe, expect, it } from 'vitest'
import { scope } from './helpers'
import { chances, MEASURES, type Measure, randomSource, running, tally, trials } from '../src/engine/chance'
import { intersect, lineSet, window } from '../src/engine/numberline'

describe('dice and coins', () => {
  // Every measure against a full list of all results
  it.each((['sum', 'diff', 'high', 'low'] as const).flatMap(m => [[m, 1, 6], [m, 2, 6], [m, 3, 6], [m, 3, 4], [m, 4, 8]] as [Exclude<Measure, 'heads'>, number, number][]))('%s of %i dice with %i sides matches a full count', (m, n, s) => {
    let all: number[][] = [[]]
    for (let i = 0; i < n; i++) all = all.flatMap(r => Array.from({ length: s }, (_, f) => [...r, f + 1]))
    const c = chances(n, s, m), values = all.map(MEASURES[m].of)
    expect(c.map(q => q.ways)).toEqual(tally(values, c.map(q => q.v))); expect(c.reduce((a, q) => a + q.ways, 0)).toBe(s ** n)
  })
  it('coins follow Pascal\'s triangle', () => { expect(chances(4, 2, 'heads').map(c => c.ways)).toEqual([1, 4, 6, 4, 1]); expect(chances(10, 2, 'heads').reduce((a, c) => a + c.ways, 0)).toBe(1024) })
  it('the same seed repeats, another one does not', () => { const r = (s: string) => trials(50, 2, 6, s); expect(r('class 7')).toEqual(r('class 7')); expect(r('class 7')).not.toEqual(r('class 8')) })
  it('faces stay in range and are evenly spread', () => {
    for (const seed of ['a', '']) { const v = trials(60000, 1, 6, seed).flat(), t = tally(v, [1, 2, 3, 4, 5, 6]); expect(t.reduce((a, b) => a + b)).toBe(60000); const chi = t.reduce((a, n) => a + (n - 10000) ** 2 / 10000, 0); expect(chi).toBeLessThan(35) }
    expect(new Set(trials(200, 1, 2, 'x').flat())).toEqual(new Set([0, 1]))
  })
  it('numbers stay below 1', () => { const f = randomSource('q'); for (let i = 0; i < 1e4; i++) { const v = f(); expect(v >= 0 && v < 1).toBe(true) } })
  it('the running share ends at the overall share', () => { const r = running([1, 0, 1, 1], 1); expect(r).toEqual([[1, 1], [2, 0.5], [3, 2 / 3], [4, 0.75]]); expect(running(Array(1e5).fill(1), 1).length).toBeLessThan(500) })
  it('refuses impossible settings', () => { expect(() => trials(0, 1, 6)).toThrow(/tries/); expect(() => trials(5, 1.5, 6)).toThrow(/dice/) })
})
describe('number line', () => {
  const s = scope()
  it.each([
    ['x < 3', '(-\\infty,\\;3)'], ['3 > x', '(-\\infty,\\;3)'], ['x >= -1/2', '[-\\frac{1}{2},\\;\\infty)'], ['-2 <= x < 5', '[-2,\\;5)'], ['x = 4', '\\{4\\}'], ['{1, 2}', '\\{1\\}\\cup \\{2\\}'], ['x^2 - 4 > 0', '(-\\infty,\\;-2)\\cup (2,\\;\\infty)'],
    ['x^2 <= 2', '[-\\sqrt{2},\\;\\sqrt{2}]'], ['x != 1', '(-\\infty,\\;1)\\cup (1,\\;\\infty)'], ['x^2 != 1', '(-\\infty,\\;-1)\\cup (-1,\\;1)\\cup (1,\\;\\infty)'], ['x^2 = 9', '\\{-3\\}\\cup \\{3\\}'], ['x^2 < -1', '\\varnothing'], ['x^2 >= 0', '\\mathbb{R}'], ['2t + 1 > 5', '(2,\\;\\infty)'], ['x < 1 or x > 0', '\\mathbb{R}'], ['x < 0 or x >= 2', '(-\\infty,\\;0)\\cup [2,\\;\\infty)'], ['x > 3 and x < 1', '\\varnothing'], ['x <= 1 and x >= 1', '\\{1\\}'], ['1 < 2x - 1 <= 7', '(1,\\;4]'],
  ])('%s is %s', (src, want) => expect(lineSet(src, s).tex).toBe(want))
  it('overlap of two sets', () => { const p = (t: string) => lineSet(t, s).pieces; expect(intersect(p('x > -2'), p('x^2 < 9')).map(q => [q.a!.v, q.a!.open, q.b!.v, q.b!.open])).toEqual([[-2, true, 3, true]]); expect(intersect(p('x < 1'), p('x > 1'))).toEqual([]) })
  it('says what is wrong', () => { expect(() => lineSet('x + y < 2', s)).toThrow(/one letter/); expect(() => lineSet('2 < 3', s)).toThrow(/one letter/); expect(() => lineSet('x + 1', s)).toThrow(/equation or an inequality/) })
  it('the window shows every end', () => { const [a, b] = window([lineSet('100 < x < 200', s).pieces]); expect(a).toBeLessThan(0); expect(b).toBeGreaterThan(200) })
})
