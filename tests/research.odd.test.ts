import { describe, expect, it } from 'vitest'
import { BAYES, solveBayes } from '../src/engine/bayes/bayes'
import { PDE2, solvePde2 } from '../src/engine/pde2/pde2'
import { odd } from './odd'

describe('odd input', () => {
  it.each([...BAYES.map(t => [t.id, t, solveBayes] as const), ...PDE2.map(t => [t.id, t, solvePde2] as const)])('%s answers or explains', (id, t, f) => expect(odd(id, t, f)).toEqual([]), 120000)
})
