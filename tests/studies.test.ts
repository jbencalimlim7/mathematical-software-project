import { describe, expect, it } from 'vitest'
import { DYNAMICS, solveDynamic } from '../src/engine/dynamics/topics'
import { emptyScope } from '../src/engine/evaluate'
import { Reader } from '../src/engine/numerical/read'
import type { Topic } from '../src/engine/numerical/topics'
import type { NumAnswer, TopicId } from '../src/engine/numerical/types'
import { solveStat, STATMODELS } from '../src/engine/statmodels/topics'
import { fAbove, gapAbove, tAbove } from '../src/engine/study/chance'
import { adjust } from '../src/engine/study/data'
import { waysU, waysV } from '../src/engine/study/tests'
import { solveStudy, STUDY } from '../src/engine/study/topics'
import { interpret } from '../src/nl/interpret'

type Q = Record<string, string>
const ALL: [Topic[], (id: never, r: Reader) => NumAnswer][] = [[DYNAMICS, solveDynamic], [STATMODELS, solveStat], [STUDY, solveStudy]]
const topic = (id: TopicId) => ALL.flatMap(a => a[0]).find(t => t.id === id)!, eg = (id: TopicId, tag: string): Q => { const t = topic(id), i = t.tags!.indexOf(tag); expect(i).toBeGreaterThanOrEqual(0); return t.examples[i] as Q }
const run = (id: TopicId, q: Q) => ALL.find(a => a[0].some(t => t.id === id))![1](id as never, new Reader({ ...Object.fromEntries(topic(id).boxes.map(b => [b.k, b.or ?? ''])), ...q }, emptyScope(), true)), ex = (id: TopicId, tag: string, more: Q = {}) => run(id, { ...eg(id, tag), ...more })
const fact = (a: NumAnswer, name: string) => String(a.facts.find(f => f.name.startsWith(name))?.value), num = (v: string) => parseFloat(v.replace(/−/g, '-')), near = (a: NumAnswer, name: string, v: number, by: number) => expect(Math.abs(num(fact(a, name)) - v), `${name}: ${fact(a, name)}`).toBeLessThan(by)
const cells = (a: NumAnswer, title: string, row: string) => a.tables.find(t => t.title.startsWith(title))!.rows.find(r => r[0] === row)!, close = (v: unknown, w: number, by: number) => expect(Math.abs((typeof v === 'number' ? v : num(String(v))) - w), String(v)).toBeLessThan(by)
/** Every number that an answer shows. */
const all = (a: NumAnswer) => [...JSON.stringify([a.store, a.facts.map(f => f.value), a.tables.map(t => t.rows)]).replace(/−/g, '-').matchAll(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/g)].map(m => Number(m[0])), has = (a: NumAnswer, v: number, by: number) => expect(all(a).some(q => Math.abs(q - v) < by), `${v} in the answer`).toBe(true)

describe('dynamical systems', () => {
  it('van der Pol has the known period', () => has(ex('dycycle', 'Van der Pol'), 6.663287, 1e-3), 30000)
  it('exponents of maps: ln 2 for the logistic map', () => has(ex('dylyap', 'Logistic map'), Math.LN2, 5e-3), 30000)
  it('exponents of the Hénon map add up to ln 0.3', () => { const a = ex('dylyap', 'Hénon map'); has(a, 0.419, 6e-3); has(a, Math.log(0.3) - 0.419, 6e-3) }, 30000)
  it('the logistic map doubles at 3 and 1 + √6', () => { const a = ex('dybif', 'Logistic map'); has(a, 3, 1e-4); has(a, 1 + Math.sqrt(6), 1e-3) }, 30000)
  it('two folds and a pitchfork', () => { const f = ex('dybif', 'Two folds'); has(f, 2 / Math.sqrt(27), 1e-4); has(f, -2 / Math.sqrt(27), 1e-4) }, 30000)
  it('the triangle of Sierpiński has the dimension ln 3 / ln 2', () => has(ex('dyfract', 'Triangle of Sierpiński'), Math.log(3) / Math.LN2, 1e-4), 30000)
  it('Newton’s method finds three equal parts', () => { const a = ex('dybasin', 'Newton’s method'), r = a.rasters![0]; expect(r.px.length).toBe(r.w * r.h); expect(r.names!.length).toBeGreaterThanOrEqual(3) }, 30000)
  it('sends paths in space', () => { const o = ex('dyspace', 'Two close starts').orbits![0]; expect(o.names.length).toBe(3); expect(o.lines.length).toBe(2); expect(o.lines[0].points.flat().every(Number.isFinite)).toBe(true) }, 30000)
})
describe('statistical models agree with R', () => {
  it('logistic regression', () => { const a = ex('sglm', 'Hours of study'); has(a, -4.0777, 1e-3); has(a, 1.5046, 1e-3); has(a, 0.6287, 1e-3) })
  it('Poisson regression', () => { const a = ex('sglm', 'Counts in a trial'); has(a, 5.1291, 1e-3); has(a, 56.76, 1e-2) })
  it('gamma regression', () => { const a = ex('sglm', 'Blood clotting'); has(a, -0.01655, 1e-4); has(a, 0.01534, 1e-4) })
  it('mixed effects', () => { const a = ex('smixed', 'Batches of a dye'); has(a, 319.6543, 1e-2); has(a, 42.0, 0.05); has(a, 49.51, 0.05); has(a, 1527.5, 1e-3) })
  it('survival', () => { const a = ex('ssurv', 'Leukemia trial'); has(a, 3.396, 5e-3); has(a, 31, 1e-6); has(a, 23, 1e-6); has(ex('ssurv', 'The same as a Cox model'), 0.9155, 1e-3) })
  it('ARIMA of the passengers', () => { const a = ex('sforecast', 'Passengers, ARIMA'); has(a, -0.4018, 2e-3); has(a, -0.5569, 2e-3); has(a, 244.7, 0.1) }, 30000)
  it('smoothing of the Nile', () => has(ex('sforecast', 'Nile, level only'), 0.2457, 5e-3), 30000)
})
describe('study planning agrees with R', () => {
  it.each<[string, number]>([['Two averages', 63.76561], ['Two shares', 76.7069], ['Four groups', 44.59927], ['A table of counts', 87.20954]])('size for %s', (tag, n) => near(ex('tpower', tag), 'Before rounding up', n, 1e-3))
  it('size for a correlation', () => expect(ex('tpower', 'A correlation').store).toBe('85'))
  it('size, power and effect belong together', () => { const q = { method: 'means', s: '1', alpha: '0.05', side: 'two', ratio: '1' }; close(run('tpower', { ...q, find: 'effect', n: '23', goal: '90%' }).store.replace(/[a-z()]/g, ''), 0.977, 5e-3); near(run('tpower', { ...q, find: 'n', diff: '1', goal: '90%' }), 'Before rounding up', 22.0211, 1e-3); near(run('tpower', { ...q, find: 'power', diff: '1', n: '20' }), 'Power', 86.895, 0.02) })
  it('laws with an effect go back to the usual ones', () => { expect(tAbove(2.228139, 10, 0)).toBeCloseTo(0.025, 6); expect(fAbove(3.34013, 2, 28, 0)).toBeCloseTo(0.05, 4) })
  it('the studentized range', () => { expect(gapAbove(3.506426, 3, 27)).toBeCloseTo(0.05, 5); expect(gapAbove(3.876777, 3, 10)).toBeCloseTo(0.05, 5); expect(gapAbove(4.231, 5, 20)).toBeCloseTo(0.05, 3) })
  it('Tukey for the plants', () => { const a = ex('tafter', 'Plants, Tukey'), v = a.store.match(/[\d.]+/g)!.map(Number); [0.3908711, 0.197996, 0.0120064].forEach((p, i) => expect(v[i]).toBeCloseTo(p, 5)); const r = cells(a, 'All pairs', 'treatment 2 − treatment 1'); close(r[2], 0.1737839, 1e-4); close(r[3], 1.5562161, 1e-4) })
  it('exact rank laws', () => { const u = waysU(3, 4); expect(u.length).toBe(13); expect(u[0]).toBeCloseTo(1 / 35, 12); expect([...u].reduce((s, v) => s + v, 0)).toBeCloseTo(1, 12); expect(waysV(4)[5]).toBeCloseTo(2 / 16, 12) })
  it('rank tests', () => { expect(ex('tranks', 'Two groups').answer).toContain('0.2544'); expect(ex('tranks', 'Pairs').answer).toContain('0.03906'); near(ex('tranks', 'Three groups'), 'H', 0.7714286, 1e-4) })
  it('ties use the bell curve', () => expect(fact(run('tranks', { method: 'mann', x1: '1, 2, 2, 3', x2: '2, 3, 4, 5', side: 'two', level: '95%' }), 'p')).toMatch(/^0\.\d+/))
  it('corrections for many tests', () => { const p = [0.01, 0.02, 0.03, 0.04, 0.05]; const c = (h: Parameters<typeof adjust>[1], w: number[]) => adjust(p, h).forEach((v, i) => expect(v).toBeCloseTo(w[i], 10)); c('bonf', [0.05, 0.1, 0.15, 0.2, 0.25]); c('holm', [0.05, 0.08, 0.09, 0.09, 0.09]); c('hoch', [0.05, 0.05, 0.05, 0.05, 0.05]); c('bh', [0.05, 0.05, 0.05, 0.05, 0.05]); expect(adjust([0.001, 0.5], 'by')).toEqual([0.003, 0.75]) })
  it('effect sizes', () => { const a = ex('teffect', 'Two sleeping pills'); expect(a.store).toContain('0.83218'); has(ex('teffect', 'Three groups of plants'), 0.264148, 1e-4); has(ex('teffect', 'Two shares'), 0.15, 1e-9) })
  it('bootstrap agrees with the known error', () => { const a = ex('tboot', 'Entry tests and grades'); near(a, 'Usual error', 0.133, 0.008); expect(ex('tboot', 'Two groups').answer).toBe(ex('tboot', 'Two groups').answer) }, 30000)
  it('permutation tests count everything when they can', () => { const a = ex('tperm', 'Pairs'); expect(a.store).toContain('0.00390625'); expect(fact(a, 'All arrangements')).toBe('1024') })
  it('plans are balanced', () => {
    const g = ex('tassign', '24 people in two groups', { seed: '7' }); expect(g.answer).toContain('treatment: 12'); expect(ex('tassign', '24 people in two groups', { seed: '7' }).store).toBe(g.store); expect(ex('tassign', '24 people in two groups', { seed: '8' }).store).not.toBe(g.store)
    for (const seed of ['1', '2', '3']) { const s = JSON.parse(ex('tassign', 'Latin square', { seed }).store) as number[][]; for (let i = 0; i < 4; i++) { expect(new Set(s[i]).size).toBe(4); expect(new Set(s.map(r => r[i])).size).toBe(4) } }
    const h = ex('tassign', 'Half of 16 runs'); expect(fact(h, 'Resolution')).toBe('IV'); const r = JSON.parse(h.store) as number[][]; expect(r.length).toBe(8); for (const q of r) expect(q.reduce((p, v) => p * (v === 2 ? 1 : -1), 1)).toBe(1)
  })
})
describe('every example', () => {
  it.each(ALL.flatMap(([l]) => l.flatMap(t => t.examples.map((e, i) => [t.id, t.tags![i], e, t] as const))))('%s: %s', (id, tag, e, t) => {
    expect(tag).toBeTruthy(); for (const b of t.boxes) expect(b.k in e, `${b.k} is shown`).toBe(t.boxes.some(q => q.k === b.k && (!q.when || q.when(e as never)))); const a = run(id, e as Q); expect(a.say).toBeTruthy(); expect(a.ok).not.toBe(false); expect(new Set(a.facts.map(f => f.name)).size).toBe(a.facts.length); expect(new Set(a.plots.map(p => p.title)).size).toBe(a.plots.length)
    expect(JSON.stringify([a.say, a.notes, a.warnings, a.facts, a.proof, a.tables])).not.toMatch(/—|NaN|undefined|null/)
  }, 30000)
})
describe('typed requests', () => {
  const read = (q: string) => interpret(q, { scope: emptyScope(), matrices: [] }) as { op: string; topic?: TopicId; workspace?: string; fields?: Q; run?: boolean }
  it.each<[string, TopicId, Q]>([['bifurcation diagram of x(n+1) = r x (1 - x) for r from 2.8 to 4', 'dybif', { method: 'map', letter: 'r', span: '2.8 to 4', u0: 'x = 0.4' }], ["bifurcation diagram of x' = r x - x^3 for r from -1 to 1", 'dybif', { method: 'flow', box: 'x = -3 to 3' }], ['Lyapunov exponent of x(n+1) = r x (1 - x) with r = 4', 'dylyap', { par: 'r = 4', eq: 'x(n+1) = r x (1 - x)' }], ['Julia set of -0.8 + 0.156i', 'dyfract', { c: '-0.8 + 0.156i' }], ['Newton fractal of z^4 - 1', 'dybasin', { f: 'z^4 - 1' }], ['forecast 12, 15, 14, 18, 21, 20, 24, 27, 26, 31', 'sforecast', { ahead: '5' }],
    ['sample size for difference 5 and standard deviation 8', 'tpower', { method: 'means', diff: '5', s: '8', goal: '80%' }], ['sample size for two proportions 50% and 75% with 90% power', 'tpower', { method: 'shares', p1: '50%', p2: '75%', goal: '90%' }], ['sample size for a correlation of 0.3', 'tpower', { rho: '0.3' }], ['sample size for ANOVA with 4 groups and effect size 0.25', 'tpower', { method: 'anova', k: '4', f: '0.25' }], ['power of a t test with n = 20, difference 5 and sd 8', 'tpower', { find: 'power', n: '20' }],
    ['Holm correction of 0.01, 0.02, 0.04', 'tmany', { method: 'holm', ps: '0.01, 0.02, 0.04' }], ['adjust p-values 0.01, 0.02, 0.04 with Bonferroni', 'tmany', { method: 'bonf' }], ['Mann-Whitney test of 1, 2, 3, 5 and 4, 6, 7, 8', 'tranks', { x1: '1, 2, 3, 5', x2: '4, 6, 7, 8' }], ['permutation test of 1, 2, 3 against 4, 5, 6', 'tperm', { x2: '4, 5, 6' }], ['bootstrap interval for the median of 1, 4, 2, 8, 5, 7', 'tboot', { stat: 'median' }], ['assign 24 people to 3 groups', 'tassign', { who: '24', names: 'A, B, C' }], ['randomly assign 30 patients to drug and placebo', 'tassign', { names: 'drug, placebo' }], ['5 by 5 Latin square', 'tassign', { method: 'latin' }]])('%s', (q, id, f) => { const i = read(q); expect(i).toMatchObject({ op: 'numerical', topic: id, run: true, fields: f }); const t = topic(id); for (const b of t.boxes) expect(b.k in i.fields!, b.k).toBe(t.boxes.some(q => q.k === b.k && (!q.when || q.when(i.fields as never)))); expect(run(id, i.fields!).answer).toBeTruthy() }, 30000)
  it.each<[string, TopicId]>([['limit cycles', 'dycycle'], ['Lorenz attractor', 'dyspace'], ['Mandelbrot set', 'dyfract'], ['logistic regression', 'sglm'], ['Kaplan-Meier', 'ssurv'], ['ARIMA', 'sforecast'], ['mixed effects model', 'smixed'], ['Tukey test', 'tafter'], ['Friedman test', 'tranks'], ['fractional factorial design', 'tassign'], ['Hopf bifurcation', 'dybif']])('%s opens its topic', (q, id) => { const i = read(q); expect(i).toMatchObject({ op: 'numerical', topic: id, run: false }); const t = topic(id); expect(() => run(id, { ...(t.examples.find(e => !i.fields!.method || e.method === i.fields!.method) as Q), ...i.fields })).not.toThrow() }, 30000)
  it.each([['dynamical systems', 'dynamics'], ['statistical models', 'statmodels'], ['study planning and resampling', 'study']])('%s opens its page', (q, w) => expect(read(q)).toMatchObject({ op: 'open', workspace: w }))
})
