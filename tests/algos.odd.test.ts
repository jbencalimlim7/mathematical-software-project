import { describe, expect, it } from 'vitest'
import { ALGOS, solveAlgo } from '../src/engine/algos/topics'
import { odd } from './odd'

describe('odd input', () => {
  it.each(ALGOS.map(t => [t.id, t] as const))('%s answers or explains', (id, t) => expect(odd(id, t, solveAlgo)).toEqual([]), 300000)
})
