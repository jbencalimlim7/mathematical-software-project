import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { SHAPE_IDS } from '../src/engine/fitmore'
import { useStore } from '../src/state/store'
import { Stats } from '../src/ui/Stats'

vi.mock('mathlive', () => ({ MathfieldElement: class {} }))
const x = [1, 2, 2.5, 3, 4, 4.5, 5, 6, 7, 8], y = [52, 55, 61, 60, 68, 71, 70, 79, 83, 91], z = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3]
/** The page as text, for a set of saved choices. Fits in the worker are still running then. */
function page(form: Record<string, string>): string {
  const state = { ...useStore.getInitialState(), form: { tab: 'fit', y: 'score', xs: 'hours', ...form }, data: [['hours', x], ['rest', z], ['score', y]].map(([name, v]) => ({ name: name as string, cells: (v as number[]).map(String) })) }
  Object.assign(useStore.getInitialState(), state); useStore.setState(state)
  return renderToString(createElement(Stats))
}
describe('the Fit page draws', () => {
  it.each(['line', 'poly', 'own', 'unknown', ...SHAPE_IDS].flatMap(m => ['ls', 'huber', 'bisquare', 'across', 'ridge', 'lasso', 'net'].map(w => [m, w])))('%s with %s', (model, way) => { const t = page({ model, way, compare: '1' }); expect(t).toContain('More ways to fit'); expect(t).not.toContain('NaN') })
  it.each(['ls', 'huber', 'ridge', 'lasso'])('two inputs with %s', way => expect(page({ xs: 'hours\nrest', way, model: 'line' })).toContain('several inputs'))
  it('weights, a range of x, and wrong entries', () => {
    expect(page({ weight: 'rest', model: 'line' })).toContain('Coefficients'); expect(page({ weight: '', xfrom: '3', xto: '7' })).toContain('outside the range of x')
    expect(page({ xfrom: '30' })).toContain('No complete row is left'); expect(page({ xfrom: 'abc' })).toContain('Enter a number for the smallest x'); expect(page({ xfrom: '', xto: '', way: 'lasso', model: 'poly', lambda: '-1' })).toContain('zero or more')
  })
})
