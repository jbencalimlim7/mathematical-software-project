import { describe, expect, it } from 'vitest'
import { STUDY, solveStudy } from '../src/engine/study/topics'
import { odd } from './odd'

describe('odd input', () => {
  it.each(STUDY.map(t => [t.id, t] as const))('%s answers or explains', (id, t) => expect(odd(id, t, solveStudy)).toEqual([]), 300000)
})
