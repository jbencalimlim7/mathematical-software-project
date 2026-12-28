import { describe, expect, it } from 'vitest'
import { asCalculator, between, DISTS } from '../src/engine/distributions'
import { correlationTest } from '../src/engine/inference'
import { latexToText } from '../src/engine/latexInput'
import { itemLatex } from '../src/graph/text'
import { ask } from '../src/nl/run'
import { badCells, calcName, cellNumber, isText, lists, numbers, readTable, SAMPLES, together, uniqueNames } from '../src/state/data'
import { migrate } from '../src/state/migrate'
import { ev, scope, value } from './helpers'

const data = [{ name: 'hours', cells: ['1', '2', '3', '', '5'] }, { name: 'Final score (%)', cells: ['50', '60', 'x', '80', '90'] }]
const s = scope({}, { vars: lists(data) as never }), ctx = { scope: s, matrices: [], columns: data.map(c => c.name) }

describe('data table', () => {
  it.each([['1.5', 1.5], ['−2', -2], ['3e2', 300], ['50%', 0.5], ['', null], ['abc', null], ['1 2', null]])('reads the cell "%s"', (t, v) => expect(cellNumber(t)).toBe(v))
  it('keeps rows together', () => { const t = together(data); expect(t.lists).toEqual([[1, 2, 5], [50, 60, 90]]); expect(t.left).toBe(2); expect(numbers(data[0])).toEqual([1, 2, 3, 5]); expect(badCells(data[1])).toBe(1) })
  it('names columns for the calculator', () => { expect(calcName('Final score (%)')).toBe('Final_score'); for (const n of ['x', 'mean', 'pi', '2nd', '']) expect(calcName(n)).toBeNull(); expect(uniqueNames(['a', 'a', ''])).toEqual(['a', 'a_2', 'column3']) })
  it('uses columns as lists', () => { expect(ev('mean(hours)', s)).toBe('11/4'); expect(ev('max(Final_score)', s)).toBe('90') })
  it('reads a CSV file with a header, and one without', () => {
    expect(readTable('a,b\n1,2\n3,')).toEqual([{ name: 'a', cells: ['1', '3'] }, { name: 'b', cells: ['2', ''] }]); expect(readTable('1\t2\n3\t4').map(c => c.name)).toEqual(['column1', 'column2']); expect(() => readTable('')).toThrow(/no data/)
  })
  it('has clean examples', () => { for (const t of SAMPLES) for (const c of t.columns) { expect(badCells(c)).toBe(0); if (!isText(c)) expect(calcName(c.name)).toBeTruthy(); expect(c.cells.length).toBe(t.columns[0].cells.length) } })
})
it('moves a saved session to the new sections', () => {
  const p = migrate({ workspace: 'graph', three: true, items: [{ id: 1, src: 'y = x' }, { id: 2, src: 'x^2 + y^2 + z^2 = 9' }], opts: { box: 4 }, vars: { a: '2' } } as never) as unknown as Record<string, any>
  expect(p.workspace).toBe('graph3d'); expect(p.items.map((i: any) => i.src)).toEqual(['y = x']); expect(p.items3.map((i: any) => i.src)).toEqual(['x^2 + y^2 + z^2 = 9']); expect(p.opts.range3).toEqual([-4, 4, -4, 4, -4, 4]); expect(p.vars).toEqual({ a: '2' })
})
it('writes every distribution question for the calculator', () => {
  for (const d of Object.values(DISTS)) {
    const p = d.params.map(q => q.value), m = d.mean(p), sd = Math.sqrt(d.variance(p)), a = d.discrete ? Math.max(1, Math.round(m - sd)) : m - sd / 2, b = d.discrete ? Math.round(m + sd) : m + sd / 2
    expect(value(asCalculator(d, p, 'left', -Infinity, b)!)).toBeCloseTo(d.cdf(b, p), 8); expect(value(asCalculator(d, p, 'right', a, Infinity)!)).toBeCloseTo(d.sf(d.discrete ? a - 1 : a, p), 8); expect(value(asCalculator(d, p, 'mid', a, b)!)).toBeCloseTo(between(d, a, b, p), 8)
    const inv = asCalculator(d, p, 'inv', 0.9, 0); if (inv) expect(d.cdf(value(inv), p)).toBeCloseTo(0.9, 8)
  }
})
it('tests a correlation', () => { const r = correlationTest([1, 2, 3, 4, 5], [2, 4, 5, 4, 5], ['a', 'b'], 'two'); expect(r.estimate!.value).toBeCloseTo(0.7745967, 6); expect(r.stat).toBeCloseTo(2.1213203, 6); expect(r.p).toBeCloseTo(0.1240271, 6) })

describe('statistics in words', () => {
  it.each([
    ['histogram of hours', { tab: 'describe', col: 'hours' }], ['draw a box plot of hours and final score', { col: 'hours', box: 'Final score (%)' }], ['describe hours', { tab: 'describe', col: 'hours' }],
    ['line of best fit for final score from hours', { tab: 'fit', y: 'Final score (%)', xs: 'hours', model: 'line' }], ['quadratic regression of final score on hours', { model: 'poly', degree: '2' }], ['scatter plot of hours and final score', { y: 'Final score (%)', xs: 'hours' }],
    ['t-test of hours against 3', { tab: 'tests', test: 'mean', a: 'hours', mu0: '3' }], ['two sample t test of hours and final score', { test: 'two', a: 'hours', b: 'Final score (%)' }], ['paired t-test of hours and final score', { test: 'paired' }], ['anova', { test: 'anova' }], ['chi-square test of independence', { test: 'table' }], ['goodness of fit', { test: 'good' }],
    ['P(X < 70) if normal with mean 65 and sd 8', { tab: 'dist', dist: 'normal', ask: 'left', 'normal.hi': '70', 'normal.0': '65', 'normal.1': '8' }], ['normal probability between 60 and 70 with mean 65 and standard deviation 8', { ask: 'mid', 'normal.lo': '60', 'normal.hi': '70', 'normal.0': '65', 'normal.1': '8' }],
    ['probability of 3 successes in 10 tries, binomial with p = 0.2', { dist: 'binomial', ask: 'mid', 'binomial.lo': '3', 'binomial.hi': '3', 'binomial.0': '10', 'binomial.1': '0.2' }], ['poisson probability of at least 4 with mean 2.5', { ask: 'right', 'poisson.lo': '4', 'poisson.0': '2.5' }], ['P(X < 3) for a binomial with n = 10 and p = 0.5', { ask: 'left', 'binomial.hi': '2', 'binomial.0': '10', 'binomial.1': '0.5' }],
    ['95th percentile of a normal distribution with mean 100 and sd 15', { ask: 'inv', area: '95%', 'normal.0': '100', 'normal.1': '15' }], ['P(1 < X <= 4) for poisson with mean 3', { 'poisson.lo': '2', 'poisson.hi': '4' }], ["bayes' theorem", { tab: 'prob', prob: 'bayes' }],
  ])('%s', (q, want) => { const i = ask(q, ctx).intent; expect(i.op).toBe('stats'); expect((i as { set: object }).set).toMatchObject(want) })
  it('answers with numbers', () => { expect(ask('mean of hours', ctx).result!.main.text).toBe('11/4'); expect(Number(ask('correlation between hours and hours', ctx).result!.main.text)).toBe(1) })
  it('names the columns when one is missing', () => expect(() => ask('histogram of height', ctx)).toThrow(/hours, Final score/))
  it.each([['open 3d graph', 'graph3d'], ['open statistics', 'stats'], ['open the graph', 'graph'], ['go to probability', 'stats'], ['open the matrix workspace', 'matrix'], ['open calculator', 'calculator']])('%s', (q, w) => expect(ask(q, ctx).intent).toMatchObject({ op: 'open', workspace: w }))
  it.each([['plot y = x^2 in 3D', true], ['plot (cos(t), sin(t), t)', true], ['draw the sphere x^2 + y^2 + z^2 = 9', true], ['plot rho = 3', true], ['plot y = x^2', false], ['plot r = 2', false], ['plot sin x and cos x', false]])('%s: 3D is %s', (q, three) => expect(ask(q, ctx).graph!.three).toBe(three))
})
it('keeps decimals in graph expressions', () => { const t = itemLatex('y = 45.2368 - 2.5*x + x/3', s); expect(t).toContain('45.2368'); expect(t).toContain('2.5'); expect(t).toContain('frac{x}{3}'); expect(ev(latexToText(itemLatex('2.5*3*x^0.5', s)), s)).toBe(ev('7.5*sqrt(x)', s)); expect(itemLatex('{(1.5, 2), (3, 4.25)}', s)).toMatch(/1\.5.*4\.25/) })
