import { describe, expect, it, vi } from 'vitest'
import { emptyScope } from '../src/engine/evaluate'
import { interpret } from '../src/nl/interpret'
import { inRail, RAIL, SPACES, spaceOf } from '../src/state/pages'

// Node has no window.localStorage, and without one the store does not save.
vi.stubGlobal('window', { localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } })
const { useStore } = await import('../src/state/store')

describe('side bar', () => {
  it('shows Home and UltraCalc to Geometry by default', () => {
    expect(RAIL.map(id => spaceOf(id).title)).toEqual(['Home', 'UltraCalc', '2D Graph', '3D Graph', 'Matrix', 'Statistics', 'Computer Algebra System', 'Geometry'])
    expect(useStore.getState().rail).toEqual(RAIL)
  })
  it('adds and removes features in the order of the menu, and keeps Home', () => {
    expect(inRail(['home', 'mathbox'], 'graph', true)).toEqual(['home', 'graph', 'mathbox'])
    expect(inRail(RAIL, 'matrix', false)).not.toContain('matrix')
    expect(inRail(RAIL, 'home', false)).toEqual(RAIL)
    expect(inRail(inRail(RAIL, 'programs', true), 'programs', false)).toEqual(RAIL)
  })
  it('is saved with the session, and an older session gets the default', () => {
    const { partialize, merge } = useStore.persist.getOptions(), now = useStore.getState()
    expect(partialize!({ ...now, rail: ['home', 'programs'] })).toMatchObject({ rail: ['home', 'programs'] })
    expect((merge!({ rail: ['home', 'programs'] }, now) as typeof now).rail).toEqual(['home', 'programs'])
    expect((merge!({ theme: 'light' }, now) as typeof now).rail).toEqual(RAIL)
  })
  it('gives each key to one feature', () => { const k = SPACES.flatMap(s => s.key ?? []); expect(new Set(k).size).toBe(k.length); expect(k).toHaveLength(10) })
})
describe('open the features page in words', () => {
  it.each(['open all features', 'show features', 'show me all the features', 'open the features page', 'show the list of features'])('%s', q => expect(interpret(q, { scope: emptyScope(), matrices: [] } as never)).toMatchObject({ op: 'open', workspace: 'features' }))
})
