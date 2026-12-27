import { describe, expect, it } from 'vitest'
import { another, conflict, interior, type Lp, type Op, sense, simplex } from '../src/engine/optimize/lp'
import { Q } from '../src/engine/rational'
import { random } from '../src/engine/numerical/types'

const q = (v: number) => Q.parse(String(v))
const lp = (max: boolean, c: number[], rows: [number[], Op, number][], free: number[] = []): Lp => ({ max, c: c.map(q), rows: rows.map(([a, op, b]) => ({ a: a.map(q), op, b: q(b) })), free: c.map((_, i) => free.includes(i)) })
const s = (v: Q[]) => v.map(String).join(' ')
const WYNDOR = lp(true, [3, 5], [[[1, 0], '<=', 4], [[0, 2], '<=', 12], [[3, 2], '<=', 18]])

describe('simplex with exact fractions', () => {
  it('solves the Wyndor problem with its known shadow prices and ranges', () => {
    const r = simplex(WYNDOR), a = sense(WYNDOR, r)
    expect(r.status).toBe('optimal'); expect(s(r.x)).toBe('2 6'); expect(String(r.value)).toBe('36')
    expect(s(a.price)).toBe('0 3/2 1')
    expect(a.cost.map(c => `${c.lo} ${c.hi}`)).toEqual(['0 15/2', '2 null'])
    expect(a.right.map(c => `${c.lo} ${c.hi}`)).toEqual(['2 null', '6 18', '12 24'])
    expect(another(WYNDOR, r)).toBeNull()
  })
  it('finds lowest values, also with the dual method', () => {
    const p = lp(false, [2, 3], [[[1, 1], '>=', 10], [[1, 3], '>=', 15]])
    for (const m of ['twophase', 'dual'] as const) { const r = simplex(p, m); expect(s(r.x)).toBe('15/2 5/2'); expect(String(r.value)).toBe('45/2'); const a = sense(p, r); expect(s(a.price)).toBe('3/2 1/2'); expect(a.cost.map(c => `${c.lo} ${c.hi}`)).toEqual(['1 3', '2 6']) }
  })
  it('sees problems without a solution, without a limit, and with several solutions', () => {
    const none = lp(true, [1, 1], [[[1, 1], '<=', 2], [[1, 0], '<=', 9], [[1, 0], '>=', 3]])
    expect(simplex(none).status).toBe('infeasible'); expect(conflict(none)).toEqual([0, 2])
    const open = simplex(lp(true, [1, 1], [[[1, -1], '<=', 2]])); expect(open.status).toBe('unbounded'); expect(open.ray!.map(v => v.toNumber()).reduce((a, b) => a + b)).toBeGreaterThan(0)
    const p = lp(true, [2, 2], [[[1, 1], '<=', 4], [[1, 0], '<=', 3]]), r = simplex(p), b = another(p, r)!
    expect(String(r.value)).toBe('8'); expect(b[0].add(b[1]).toString()).toBe('4'); expect(s(b)).not.toBe(s(r.x))
  })
  it('handles letters below zero, equations and limits that repeat', () => {
    const p = lp(false, [1, 2], [[[1, 1], '=', 3], [[2, 2], '=', 6], [[1, -1], '<=', 1], [[0, 1], '<=', 8]], [0]), r = simplex(p)
    expect(s(r.x)).toBe('2 1'); expect(r.dropped.length).toBe(1)
    expect(s(simplex(lp(false, [1], [[[1], '>=', -5]], [0])).x)).toBe('-5')
  })
  it('does not go round in circles on the example of Beale', () => {
    const r = simplex(lp(true, [0.75, -150, 0.02, -6], [[[0.25, -60, -0.04, 9], '<=', 0], [[0.5, -90, -0.02, 3], '<=', 0], [[0, 0, 1, 0], '<=', 1]]))
    expect(String(r.value)).toBe('1/20')
  })
  it('agrees with the interior-point method and with its own shadow prices on 150 random problems', () => {
    const next = random(11), w = (a: number, b: number) => a + Math.floor(next() * (b - a + 1))
    let best = 0, lost = 0
    for (let k = 0; k < 150; k++) {
      const n = w(2, 5), m = w(2, 6), max = next() < 0.5, p = lp(max, Array.from({ length: n }, () => w(-3, 9)), Array.from({ length: m }, () => [Array.from({ length: n }, () => w(-2, 7)), (['<=', '<=', '>=', '='] as Op[])[w(0, 3)], w(-4, 30)]), next() < 0.3 ? [0] : []), r = simplex(p)
      if (r.status !== 'optimal') { if (r.status === 'infeasible') expect(conflict(p).length).toBeGreaterThan(0); continue }
      best++
      const inside = interior(p, 1e-9, 100), v = r.value.toNumber()
      if (!inside.ok) lost++; else expect(Math.abs(inside.steps[inside.steps.length - 1].f - v)).toBeLessThan(1e-5 * (1 + Math.abs(v)))
      const a = sense(p, r)
      p.rows.forEach((row, i) => { if (r.dropped.includes(i)) return; const { lo, hi } = a.right[i]; for (const [t, side] of [[hi, 1], [lo, -1]] as const) { const d = t ? t.sub(row.b).div(Q.of(2)) : Q.of(side); if (d.isZero()) continue; const z = simplex({ ...p, rows: p.rows.map((q, j) => (j === i ? { ...q, b: q.b.add(d) } : q)) }); expect(z.status).toBe('optimal'); expect(String(z.value)).toBe(String(r.value.add(a.price[i].mul(d)))) } })
      p.c.forEach((c, j) => { const { lo, hi } = a.cost[j]; for (const t of [lo, hi]) if (t) { const z = simplex({ ...p, c: p.c.map((v, i) => (i === j ? t : v)) }); expect(z.status, `cost ${k}`).toBe('optimal'); expect(String(z.value)).toBe(String(r.value.add(t.sub(c).mul(r.x[j])))) } })
      const o = another(p, r)
      if (o) { expect(s(o)).not.toBe(s(r.x)); expect(String(o.reduce((q, v, j) => q.add(v.mul(p.c[j])), Q.of(0)))).toBe(String(r.value)); for (const row of p.rows) { const d = o.reduce((q, v, j) => q.add(v.mul(row.a[j])), Q.of(0)).cmp(row.b); expect(row.op === '=' ? d === 0 : row.op === '<=' ? d <= 0 : d >= 0).toBe(true) } }
    }
    // The interior-point method needs a region with an inside, and a few of these have none
    expect(lost).toBeLessThan(4)
    expect(best).toBeGreaterThan(40)
  })
})
