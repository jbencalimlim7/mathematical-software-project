import { describe, expect, it } from 'vitest'
import { regression } from '../src/engine/stats'
import { classify } from '../src/graph/model'
import { scope } from './helpers'

const sse = (f: (x: number) => number, x: number[], y: number[]) => y.reduce((s, v, i) => s + (v - f(x[i])) ** 2, 0)
/** A fixed scatter, so that the tests give the same result every time. */
const noise = (i: number) => ((Math.sin(i * 12.9898) * 43758.5453) % 1) * 0.5
describe('logistic', () => {
  // NIST StRD, Rat42: y = b1 / (1 + exp(b2 - b3 x)), with certified values
  const x = [9, 14, 21, 28, 42, 57, 63, 70, 79], y = [8.93, 10.8, 18.59, 22.33, 39.35, 56.11, 61.73, 64.62, 67.08]
  it('gives the certified NIST values', () => { const r = regression('logistic', x, y); expect(r.a).toBeCloseTo(72.462237576, 5); expect(r.b).toBeCloseTo(0.067359200066, 8); expect(r.b * r.c!).toBeCloseTo(2.6180768402, 6); expect(sse(r.predict, x, y)).toBeCloseTo(8.0565229338, 7) })
  it('finds exact curves, rising, falling and far from zero', () => { for (const [a, b, c, u] of [[50, 0.8, 5, 0], [-3, 2, 1, -4], [12, -0.6, 4, 0], [9e6, 0.05, 1960, 1900]]) { const X = Array.from({ length: 12 }, (_, i) => u + (i * (u === 1900 ? 11 : 1))), r = regression('logistic', X, X.map(t => a / (1 + Math.exp(-b * (t - c))))); expect(r.a / a).toBeCloseTo(1, 7); expect(r.b / b).toBeCloseTo(1, 7); expect(r.c! / c).toBeCloseTo(1, 7); expect(r.r2).toBeCloseTo(1, 12) } })
  it('says when the data has no such shape', () => { const X = [0, 1, 2, 3, 4, 5]; expect(() => regression('logistic', X, X.map(t => 2 ** t))).toThrow(/levels off/); expect(() => regression('logistic', X, [0, 0, 0, 1, 1, 1])).toThrow(/jumps/); expect(() => regression('logistic', [0, 1, 2, 3, 4], [0, 0, 0.5, 1, 1])).toThrow(/jumps/); expect(() => regression('logistic', [1, 2, 3], [1, 2, 3])).toThrow(/four/) })
})
describe('sine', () => {
  it.each([[3, 2, 0.5, 1, 0.2, 40], [10, 0.52, -1.9, 55, 1, 12], [1, 7, 3, 0, 0.1, 200], [2, 0.3, 1, -4, 1, 15]])('finds a=%d b=%d c=%d d=%d', (a, b, c, d, h, n) => { const X = Array.from({ length: n }, (_, i) => i * h), r = regression('sine', X, X.map(t => a * Math.sin(b * t + c) + d)); expect(r.a).toBeCloseTo(a, 7); expect(r.b).toBeCloseTo(b, 7); expect(r.c).toBeCloseTo(c, 6); expect(r.d).toBeCloseTo(d, 7) })
  it('is the best fit for scattered data at uneven places', () => {
    const X = Array.from({ length: 60 }, (_, i) => i * 0.4 + noise(i) * 0.3), Y = X.map((t, i) => 4 * Math.sin(0.9 * t - 1) + 7 + noise(i + 99)), r = regression('sine', X, Y), at = (p: number[]) => sse(t => p[0] * Math.sin(p[1] * t + p[2]) + p[3], X, Y), p = [r.a, r.b, r.c!, r.d!], low = at(p)
    expect(r.b).toBeCloseTo(0.9, 1); expect(low).toBeLessThanOrEqual(at([4, 0.9, -1, 7]))
    for (const i of [0, 1, 2, 3]) for (const e of [1e-4, -1e-4]) expect(at(p.map((v, j) => (i === j ? v + e : v)))).toBeGreaterThan(low)
  })
  it('says when there is no wave', () => { const X = Array.from({ length: 10 }, (_, i) => i); expect(() => regression('sine', X, X.map(() => 3))).toThrow(/no wave/); expect(() => regression('sine', X, X.map(t => t))).toThrow(/third of a wave|No wave/); expect(() => regression('sine', [1, 2, 3, 4], [1, 2, 1, 2])).toThrow(/five/) })
  it('5000 rows are quick', () => { const X = Array.from({ length: 5000 }, (_, i) => i), t = performance.now(), r = regression('sine', X, X.map(q => Math.sin(0.1 * q) + noise(q))); expect(r.b).toBeCloseTo(0.1, 4); expect(performance.now() - t).toBeLessThan(4000) })
})
it('the equation draws the same curve in every angle unit', () => {
  const X = [0, 1, 2, 3, 4, 5, 6, 7], Y = X.map(t => 2 * Math.sin(1.1 * t + 0.3) + 5), Z = X.map(t => 8 / (1 + Math.exp(-(t - 3))))
  for (const angle of ['rad', 'deg', 'grad'] as const) for (const [m, V] of [['sine', Y], ['logistic', Z]] as const) { const p = classify(`y = ${regression(m, X, [...V]).text}`, scope({ angle })); expect(p.kind).toBe('function'); X.forEach((t, i) => expect(p.f[0](t)).toBeCloseTo(V[i], 6)) }
})
