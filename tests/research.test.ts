import { describe, expect, it } from 'vitest'
import { BAYES, solveBayes } from '../src/engine/bayes/bayes'
import { LAWS } from '../src/engine/bayes/laws'
import { cholesky, ess, rhat } from '../src/engine/bayes/mcmc'
import { emptyScope } from '../src/engine/evaluate'
import { Reader } from '../src/engine/numerical/read'
import type { Topic } from '../src/engine/numerical/topics'
import { type NumAnswer, random, type TopicId } from '../src/engine/numerical/types'
import { PDE2, solvePde2 } from '../src/engine/pde2/pde2'
import { even } from '../src/engine/unsure/inputs'
import { solveUnsure, UNSURE } from '../src/engine/unsure/unsure'
import { interpret } from '../src/nl/interpret'

type Q = Record<string, string>
const ALL: [Topic[], (id: never, r: Reader) => NumAnswer][] = [[BAYES, solveBayes], [PDE2, solvePde2], [UNSURE, solveUnsure]]
const run = (id: TopicId, q: Q) => { const [list, f] = ALL.find(a => a[0].some(t => t.id === id))!, t = list.find(z => z.id === id)!; return f(id as never, new Reader({ ...Object.fromEntries(t.boxes.map(b => [b.k, b.or ?? ''])), ...q }, emptyScope(), true)) }
const value = (a: NumAnswer, name: string) => String(a.facts.find(f => f.name.startsWith(name))!.value), num = (v: string) => parseFloat(v.replace('−', '-')), cell = (a: NumAnswer, title: string, row: string, i: number) => a.tables.find(t => t.title.startsWith(title))!.rows.find(r => r[0] === row)![i]
const stored = (a: NumAnswer) => [...a.store.replace(/approx/g, '').matchAll(/[-−]?\d+(?:\.\d+)?(?:e[-+]?\d+)?/g)].map(m => Number(m[0].replace('−', '-')))

describe('Bayesian analysis', () => {
  it('laws agree with their quantiles', () => { for (const [id, p] of [['normal', [1, 2]], ['gamma', [2.5, 1.5]], ['beta', [2, 5]], ['studentt', [4, 0, 1]], ['weibull', [1.5, 2]]] as [string, number[]][]) { const l = LAWS.find(q => q.id === id)!; let s = 0; const n = 4000; for (let i = 0; i < n; i++) s += l.at((i + 0.5) / n, p); expect(Math.abs(s / n - l.mean(p))).toBeLessThan(0.01) } })
  it('a share with a flat prior is a beta law', () => expect(value(run('bshare', { method: 'one', k: '18', n: '25', prior: 'flat' }), 'Mean')).toMatch(/^(?:0\.7037|70\.37%)/))
  it('a mean with a flat prior matches the t interval', () => { const a = run('bmean', { method: 'one', data: '5.1 4.9 5.6 5.8 5.3 5.0 5.5', prior: 'flat', level: '95%', limit: '' }); const [lo, hi] = stored(a); expect((lo + hi) / 2).toBeCloseTo(5.3142857, 6); expect((hi - lo) / 2).toBeCloseTo(2.446912 * 0.333809 / Math.sqrt(7), 4) })
  it('MCMC gives the same line as the formula', () => { const e = BAYES.find(t => t.id === 'bown')!.examples[0], a = run('bown', e), b = run('bline', BAYES.find(t => t.id === 'bline')!.examples[0]); expect(Math.abs(stored(a).at(-1)! - 0)).toBeLessThan(100); expect(a.tables.flatMap(t => t.rows).filter(r => r[0] === 'b').flatMap(r => r.filter(v => typeof v === 'number')).some(v => Math.abs((v as number) - stored(b)[1]) < 0.03)).toBe(true) })
  it('R-hat and the effective size see bad chains', () => { const r = random(3), good = Array.from({ length: 4 }, () => Array.from({ length: 500 }, r)), bad = good.map((c, i) => c.map(v => v + i)); expect(rhat(good)).toBeLessThan(1.02); expect(rhat(bad)).toBeGreaterThan(1.5); expect(ess(good)).toBeGreaterThan(1200) })
  it('cholesky', () => { const L = cholesky([[4, 2], [2, 5]])!; expect([L[0][0], L[1][0], L[1][1]]).toEqual([2, 1, 2]); expect(cholesky([[1, 2], [2, 1]])).toBeNull() })
})
describe('equations on 2D shapes', () => {
  const at = (a: NumAnswer) => a.tables.find(t => /places/i.test(t.title))!.rows[0].filter(v => typeof v === 'number').at(-1) as number, disk = { method: 'fem', shape: 'disk', rad: '1', holes: '' }, square = { method: 'fem', shape: 'rectangle', w: '1', h: '1', holes: '' }
  it('Poisson on a disk: u = (1 − r²)/4', () => { const a = run('psteady', { ...disk, rules: 'all: u = 0', f: '1', at: '(0, 0)' }); expect(at(a)).toBeCloseTo(0.25, 5) })
  it('a ring with fixed values follows a logarithm', () => expect(at(run('psteady', { method: 'fem', shape: 'disk', rad: '2', holes: 'disk 0, 0, 1', rules: 'hole 1: u = 1\nedge: u = 0', f: '0', at: '(1.5, 0)' }))).toBeCloseTo(1 - Math.log(1.5) / Math.log(2), 3))
  it('heat fades at the known speed', () => expect(at(run('pheat', { ...square, rules: 'all: u = 0', u0: 'sin(pi x) sin(pi y)', f: '0', k: '1', T: '0.1', steps: '50', at: '(0.5, 0.5)' }))).toBeCloseTo(Math.exp(-0.2 * Math.PI ** 2), 3))
  it('a standing wave comes back', () => expect(at(run('pwave', { ...square, rules: 'all: u = 0', u0: 'sin(pi x) sin(pi y)', v0: '0', T: String(Math.SQRT2), steps: '200', at: '(0.5, 0.5)', tri: '600' }))).toBeCloseTo(1, 2))
  it('tones of a round drum are zeros of Bessel functions', () => { const v = run('pmodes', { ...disk, rules: 'all: u = 0', c: '1', n: '4' }).tables[0].rows.flatMap(r => r.filter(q => typeof q === 'number')) as number[]; expect(v.some(q => Math.abs(q - 2.404826 ** 2) < 0.003)).toBe(true); expect(v.some(q => Math.abs(q - 3.831706 ** 2) < 0.01)).toBe(true) })
  it('names an edge that does not exist', () => expect(() => run('psteady', { ...square, rules: 'side 9: u = 0' })).toThrow(/no edge/))
  it('sends triangles, borders and moving pictures', () => { const s = run('pheat', PDE2.find(t => t.id === 'pheat')!.examples[0]).sheets![0]; expect(s.frames.length).toBeGreaterThan(10); expect(Math.max(...s.tri)).toBeLessThan(s.xy.length / 2); expect(s.frames.every(f => f.z.length === s.xy.length / 2)).toBe(true) })
})
describe('uncertainty and sensitivity', () => {
  it('runs through a sum', () => { const a = run('uspread', { method: 'lhs', inputs: 'a ~ normal(10, 3)\nb ~ normal(5, 4)', f: 'y = a + b', limit: 'y > 15', links: '', watch: '', runs: '20000' }); expect(stored(a)[0]).toBeCloseTo(15, 1); expect(num(value(a, 'Standard deviation'))).toBeCloseTo(5, 1); expect(Math.abs(num(value(a, 'Chance')) - 50)).toBeLessThan(1.5) })
  it('inputs that go together', () => expect(num(value(run('uspread', { method: 'mc', inputs: 'a ~ normal(10, 1)\nb ~ normal(10, 1)', f: 'y = a - b', limit: '', links: 'a, b: 0.9', watch: '', runs: '50000' }), 'Standard deviation'))).toBeCloseTo(Math.sqrt(0.2), 2))
  it('Sobol indices of Ishigami’s function', () => { const a = run('usens', UNSURE[1].examples[0]), T = 'Share of the spread'; for (const [x, s, t] of [['x1', 0.3139, 0.5576], ['x2', 0.4424, 0.4424], ['x3', 0, 0.2437]] as const) { expect(Math.abs((cell(a, T, x, 1) as number) - s)).toBeLessThan(0.015); expect(Math.abs((cell(a, T, x, 4) as number) - t)).toBeLessThan(0.015) } })
  it('even points fill every slice once', () => { const u = even(256, 40, () => 0); for (let j = 0; j < 40; j++) expect(new Set(u.map(q => Math.floor(q[j] * 256 + 1e-9))).size).toBe(256) })
  it('tornado and Morris agree on what matters', () => { const inputs = 'a ~ uniform(0, 1)\nb ~ uniform(0, 1)\nc ~ uniform(0, 1)', f = 'y = a + 5b + 0.001 c'; for (const method of ['tornado', 'morris']) expect(run('usens', { method, inputs, f, runs: '40', low: '10' }).say).toMatch(/^b /) })
  it('births and deaths', () => { const a = run('uchance', { ...UNSURE[3].examples[0], runs: '10000' }), e = Math.E; expect(stored(a)[0]).toBeGreaterThan(10 * e - 1.2); expect(stored(a)[0]).toBeLessThan(10 * e + 1.2); expect(Math.abs(num(value(a, 'Chance')) - 100 * ((0.9 * (e - 1)) / (e - 0.9)) ** 10)).toBeLessThan(1.5) })
  it('a price with noise', () => { const a = run('uchance', { ...UNSURE[3].examples[2], runs: '10000' }); expect(Math.abs(stored(a)[0] - 100 * Math.exp(0.05))).toBeLessThan(1); expect(Math.abs(num(value(a, 'Standard deviation')) - 21.24)).toBeLessThan(0.8) })
  it('a model over time keeps the spread of its limit', () => expect(num(value(run('ucurve', { ...UNSURE[2].examples[0], T: '40' }), 'Standard deviation'))).toBeCloseTo(10, 0))
  it('the same start gives the same runs', () => { const q = { ...UNSURE[3].examples[4], runs: '200' }; expect(run('uchance', q).answer).toBe(run('uchance', q).answer); expect(run('uchance', { ...q, seed: '2' }).answer).not.toBe(run('uchance', q).answer) })
})
describe('every example', () => {
  it.each(ALL.flatMap(([l]) => l.flatMap(t => t.examples.map((e, i) => [t.id, t.tags![i], e, t] as const))))('%s: %s', (id, tag, e, t) => {
    expect(tag).toBeTruthy(); for (const b of t.boxes) expect(b.k in e, `${b.k} is shown`).toBe(!b.when || b.when(e as never)); const a = run(id, e as Q); expect(a.say).toBeTruthy(); expect(a.ok).not.toBe(false); for (const l of [a.facts.filter(f => f.tex), a.facts.filter(f => !f.tex)]) expect(new Set(l.map(f => f.name)).size, l.map(f => f.name).join()).toBe(l.length); expect(new Set([...a.plots, ...(a.sheets ?? [])].map(p => p.title)).size).toBe(a.plots.length + (a.sheets?.length ?? 0))
    expect(JSON.stringify([a.say, a.notes, a.warnings, a.facts, a.proof, a.tables])).not.toMatch(/—|NaN|undefined|null/)
  }, 30000)
})
describe('typed requests', () => {
  const read = (q: string) => interpret(q, { scope: emptyScope(), matrices: [] }) as { op: string; topic?: string; workspace?: string; fields?: Q }
  it.each<[string, TopicId, Q]>([['credible interval for 18 of 25', 'bshare', { k: '18', n: '25' }], ['90% credible interval for 6 out of 10', 'bshare', { level: '90%' }], ['Bayesian A/B test 120 of 1000 and 150 of 1000', 'bshare', { k2: '150' }], ['Bayesian mean of 5.1, 4.9, 5.6 and 5.8', 'bmean', { data: '5.1 4.9 5.6 5.8' }], ['MCMC', 'bown', {}], ['bayes factor', 'bversus', {}], ['Bayesian regression', 'bline', {}],
    ['Poisson equation on a disk with source 1', 'psteady', { shape: 'disk', f: '1' }], ['Poisson equation on an L shape with source 1', 'psteady', { shape: 'corners' }], ['heat equation on a 2 by 1 rectangle', 'pheat', { w: '2', h: '1' }], ['wave equation on a unit square', 'pwave', { shape: 'rectangle' }], ['vibrations of an L-shaped drum', 'pmodes', { shape: 'corners' }], ['finite element method', 'psteady', {}], ['Stokes flow', 'pflow', {}],
    ['uncertainty of a b with a = 10 ± 0.5 and b ~ uniform(2, 3)', 'uspread', { inputs: 'a = 10 ± 0.5\nb ~ uniform(2, 3)', f: 'y = a b' }], ['Sobol indices of x y^2 with x ~ normal(1, 0.1), y ~ normal(2, 0.1)', 'usens', { method: 'sobol', inputs: 'x ~ normal(1, 0.1)\ny ~ normal(2, 0.1)' }], ['tornado chart', 'usens', { method: 'tornado' }], ['Monte Carlo simulation', 'uspread', {}], ['Gillespie algorithm', 'uchance', { method: 'events' }], ['stochastic differential equations', 'uchance', { method: 'noise' }]])('%s', (q, id, f) => { const a = read(q); expect(a.topic).toBe(id); expect(a.fields).toMatchObject(f); const [list] = ALL.find(l => l[0].some(t => t.id === id))!, t = list.find(z => z.id === id)!; for (const k of Object.keys(a.fields!)) expect(k === 'method' || t.boxes.some(b => b.k === k), k).toBe(true) })
  it.each([['Bayesian analysis', 'bayes'], ['uncertainty and sensitivity', 'uncertain'], ['equations on 2D shapes', 'pde2']])('%s opens its page', (q, w) => expect(read(q)).toMatchObject({ op: 'open', workspace: w }))
  it.each(["bayes' theorem", 'heat equation', 'wave equation', 'geometric mean of 2, 8', 'integrate x^2', 'sensitivity analysis', 'area of a circle with radius 2'])('%s stays what it was', q => { let t: string | undefined; try { t = read(q).topic } catch { t = undefined } expect(ALL.some(([l]) => l.some(x => x.id === t))).toBe(false) })
})
