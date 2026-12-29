import { describe, expect, it } from 'vitest'
import { LEARN, solveLearn } from '../src/engine/learn/topics'
import { odd } from './odd'

describe('odd input', () => {
  it.each(LEARN.map(t => [t.id, t] as const))('%s answers or explains', (id, t) => expect(odd(id, t, solveLearn)).toEqual([]), 300000)
})
