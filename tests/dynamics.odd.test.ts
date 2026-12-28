import { describe, expect, it, vi } from 'vitest'
import { DYNAMICS, solveDynamic } from '../src/engine/dynamics/topics'
import { odd } from './odd'

/** Short times and few points, because only the reading of the boxes is tested here. */
const SHORT: Record<string, string> = { T: '8', count: '60', skip: '5' }
const quick = DYNAMICS.map(t => ({ ...t, examples: t.examples.map(e => ({ ...e, ...Object.fromEntries(Object.entries(SHORT).filter(([k]) => k in e)) })) }))
/** The clock runs ten times as fast, so that pages with a time limit stop sooner. */
const real = Date.now.bind(Date), start = real(); vi.spyOn(Date, 'now').mockImplementation(() => start + 10 * (real() - start))
describe('odd input', () => {
  it.each(quick.map(t => [t.id, t] as const))('%s answers or explains', (id, t) => expect(odd(id, t, solveDynamic)).toEqual([]), 200000)
})
