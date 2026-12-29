import { describe, expect, it } from 'vitest'
import { LOGICS, solveLogic } from '../src/engine/sat/topics'
import { odd } from './odd'

describe('odd input', () => {
  it.each(LOGICS.map(t => [t.id, t] as const))('%s answers or explains', (id, t) => expect(odd(id, t, solveLogic)).toEqual([]), 300000)
})
