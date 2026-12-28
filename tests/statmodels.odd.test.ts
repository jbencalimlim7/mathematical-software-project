import { describe, expect, it } from 'vitest'
import { STATMODELS, solveStat } from '../src/engine/statmodels/topics'
import { odd } from './odd'

describe('odd input', () => {
  it.each(STATMODELS.map(t => [t.id, t] as const))('%s answers or explains', (id, t) => expect(odd(id, t, solveStat)).toEqual([]), 300000)
})
