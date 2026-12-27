import { describe, expect, it } from 'vitest'
import { emptyScope } from '../src/engine/evaluate'
import { Reader } from '../src/engine/numerical/read'
import { lettersOf, readGoal, readLimits } from '../src/engine/optimize/limits'
import { check, findBest, missOf, NLPS, oneValley, problemOf, quadratic, sharpen } from '../src/engine/optimize/nlp'

/** Problems with known answers: Hock and Schittkowski's collection, and small ones done by hand. */
const KNOWN: { name: string; f: string; limits: string; start: number[]; best: number; at?: number[]; valley?: boolean }[] = [
  { name: 'circle and line', f: 'x + y', limits: 'x^2 + y^2 <= 2', start: [0, 0], best: -2, at: [-1, -1], valley: true },
  { name: 'nearest point of a line', f: 'x^2 + y^2', limits: 'x + y = 1', start: [3, -1], best: 0.5, at: [0.5, 0.5], valley: true },
  { name: 'HS 6', f: '(1 - x)^2', limits: '10(y - x^2) = 0', start: [-1.2, 1], best: 0, at: [1, 1] },
  { name: 'HS 12', f: '0.5x^2 + y^2 - x y - 7x - 7y', limits: '25 - 4x^2 - y^2 >= 0', start: [0, 0], best: -30, at: [2, 3], valley: true },
  { name: 'HS 21', f: '0.01x^2 + y^2 - 100', limits: '10x - y >= 10, 2 <= x <= 50, -50 <= y <= 50', start: [-1, -1], best: -99.96, at: [2, 0], valley: true },
  { name: 'HS 22', f: '(x - 2)^2 + (y - 1)^2', limits: 'x + y <= 2\nx^2 - y <= 0', start: [2, 2], best: 1, at: [1, 1], valley: true },
  { name: 'HS 35', f: '9 - 8a - 6b - 4c + 2a^2 + 2b^2 + c^2 + 2a b + 2a c', limits: 'a + b + 2c <= 3, a, b, c >= 0', start: [0.5, 0.5, 0.5], best: 1 / 9, at: [4 / 3, 7 / 9, 4 / 9], valley: true },
  { name: 'HS 43', f: 'a^2 + b^2 + 2c^2 + d^2 - 5a - 5b - 21c + 7d', limits: '8 - a^2 - b^2 - c^2 - d^2 - a + b - c + d >= 0\n10 - a^2 - 2b^2 - c^2 - 2d^2 + a + d >= 0\n5 - 2a^2 - b^2 - c^2 - 2a + b + d >= 0', start: [0, 0, 0, 0], best: -44, at: [0, 1, 2, -1], valley: true },
  { name: 'HS 71', f: 'a d (a + b + c) + c', limits: 'a b c d >= 25\na^2 + b^2 + c^2 + d^2 = 40\n1 <= a <= 5, 1 <= b <= 5, 1 <= c <= 5, 1 <= d <= 5', start: [1, 5, 5, 1], best: 17.0140173, at: [1, 4.7429994, 3.8211503, 1.3794082] },
  { name: 'Rosenbrock in a disk', f: '(1 - x)^2 + 100(y - x^2)^2', limits: 'x^2 + y^2 <= 1.5', start: [0, 0], best: 0.0083 },
]
const make = (f: string, limits: string, max = false) => { const r = new Reader({ f, limits }, emptyScope()), g = readGoal(r).e, l = readLimits(r), v = lettersOf(r, [g, ...l.flatMap(q => [q.l, q.r])], 6); return problemOf(r, g, l, v, max) }

describe('nonlinear programming', () => {
  for (const q of KNOWN) for (const m of NLPS) it(`${m.name}: ${q.name}`, () => {
    const p = make(q.f, q.limits), r = findBest(m.id, p, q.start, 1e-8, 200)
    expect(r.why).toBe(''); expect(missOf(p, r.x)).toBeLessThan(1e-5)
    if (q.at) q.at.forEach((v, i) => expect(Math.abs(r.x[i] - v), `${r.x}`).toBeLessThan(1e-3)); else expect(p.f.f(r.x)).toBeCloseTo(q.best, 2)
    const c = check(p, r.x), s = sharpen(p, r.x, c)
    if (s) expect(p.f.f(s)).toBeCloseTo(q.best, q.at ? 6 : 2)
    if (m.id === 'sqp') { expect(s).not.toBeNull(); expect(c.kind).toBe('low'); expect(oneValley(p)).toBe(!!q.valley) }
  })
  it('knows a saddle and prices with the right sign', () => {
    const p = make('x^2 - y^2', ''), c = check(p, [0, 0]); expect(c.kind).toBe('saddle')
    const q = make('x^2 + y^2', 'x + y = 1'); expect(check(q, [0.5, 0.5]).price[0]).toBeCloseTo(-1, 8)
    expect(check(make('x', 'x >= 0\n2x >= 0'), [0]).apart).toBe(false)
  })
  it('solves small quadratic problems and sees when there is no solution', () => {
    const r = quadratic([[2, 0], [0, 2]], [-2, -5], [], [{ a: [-1, 2], b: 2 }, { a: [1, 2], b: 6 }, { a: [1, -2], b: 2 }, { a: [-1, 0], b: 0 }, { a: [0, -1], b: 0 }])!
    expect(r.d[0]).toBeCloseTo(1.4, 10); expect(r.d[1]).toBeCloseTo(1.7, 10); expect(r.price[0]).toBeCloseTo(0.8, 10)
    expect(quadratic([[1]], [0], [], [{ a: [1], b: -1 }, { a: [-1], b: -1 }])).toBeNull()
  })
})
