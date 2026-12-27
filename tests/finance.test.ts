import { describe, expect, it } from 'vitest'
import { effective, endOf, schedule, solveTerms, type Terms, type Unknown } from '../src/engine/finance'

const loan: Terms = { plan: 'loan', start: 200000, payment: 0, rate: 6, count: 360, end: 0, per: 12, comp: 12, early: false }, save: Terms = { plan: 'save', start: 1000, payment: 100, rate: 5, count: 120, end: 0, per: 12, comp: 12, early: false }
describe('loans and savings', () => {
  it('known values', () => {
    expect(solveTerms(loan, 'payment')).toBeCloseTo(1199.101050305, 8)
    expect(solveTerms(save, 'end')).toBeCloseTo(1000 * (1 + 0.05 / 12) ** 120 + (100 * ((1 + 0.05 / 12) ** 120 - 1)) / (0.05 / 12), 8)
    expect(effective(12, 12)).toBeCloseTo(12.68250301319698, 10); expect(effective(5, 1)).toBeCloseTo(5, 12)
    expect(solveTerms({ ...save, start: 1000, payment: 0, end: 2000, rate: 7, per: 1, comp: 1 }, 'count')).toBeCloseTo(Math.log(2) / Math.log(1.07), 12)
    expect(solveTerms({ ...loan, rate: 0 }, 'payment')).toBeCloseTo(200000 / 360, 10)
  })
  const cases: Terms[] = [loan, save].flatMap(t => [false, true].flatMap(early => [[12, 12], [26, 12], [12, 365], [1, 1], [12, 2]].map(([per, comp]) => { const q = { ...t, early, per, comp, count: per * 10, payment: t.plan === 'loan' ? 12000 / per : 1200 / per, rate: 4.3 }; return { ...q, end: endOf(q) } })))
  it.each(cases.map(c => [`${c.plan} ${c.per}/${c.comp}${c.early ? ' early' : ''}`, c] as const))('every quantity follows from the others: %s', (_, c) => { for (const k of ['start', 'payment', 'rate', 'count', 'end'] as Unknown[]) { const v = solveTerms({ ...c, [k]: k === 'count' ? 1 : 0 }, k); expect(Math.abs(v - c[k]) / c[k], k).toBeLessThan(1e-9) } })
  it('schedules add up to the cent and clear the loan', () => {
    for (const early of [false, true]) { const t = { ...loan, early }, p = solveTerms(t, 'payment'), s = schedule({ ...t, payment: p }); expect(s.rows.length).toBeLessThanOrEqual(360); expect(s.rows.length).toBeGreaterThan(358); expect(s.rows[s.rows.length - 1].balance).toBe(0); expect(s.paid).toBeCloseTo(200000 + s.interest, 6); expect(Math.abs(s.last - p)).toBeLessThan(10) }
    const s = schedule({ ...loan, start: 1000, payment: 300, count: solveTerms({ ...loan, start: 1000, payment: 300 }, 'count') }); expect(s.rows.map(r => r.payment)).toEqual([300, 300, 300, 111.12]); expect(s.rows[0]).toEqual({ n: 1, interest: 5, payment: 300, balance: 705 })
    const v = schedule({ ...save }); expect(v.rows).toHaveLength(120); expect(v.paid).toBe(12000); expect(Math.abs(v.rows[119].balance - solveTerms(save, 'end'))).toBeLessThan(1)
  })
  it('explains what cannot be', () => {
    expect(() => solveTerms({ ...loan, payment: 900 }, 'count')).toThrow(/does not cover the interest/); expect(() => solveTerms({ ...loan, payment: 100 }, 'rate')).toThrow(/add up to less/); expect(() => solveTerms({ ...save, end: 500 }, 'count')).toThrow(/already reached/)
    expect(() => solveTerms({ ...save, end: 500 }, 'payment')).toThrow(/no payments are needed/); expect(() => solveTerms({ ...save, start: 0, payment: 0, end: 5 }, 'count')).toThrow(/never grow/); expect(() => solveTerms({ ...loan, rate: -1 }, 'payment')).toThrow(/negative/); expect(() => solveTerms({ ...loan, payment: 5000 }, 'end')).toThrow(/more than the loan needs/)
  })
})
