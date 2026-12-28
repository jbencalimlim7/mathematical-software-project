import { describe, expect, it } from 'vitest'
import { solveUnsure, UNSURE } from '../src/engine/unsure/unsure'
import { odd } from './odd'

describe('odd input', () => {
  it.each(UNSURE.map(t => [t.id, t, solveUnsure] as const))('%s answers or explains', (id, t, f) => expect(odd(id, t, f)).toEqual([]), 120000)
})
