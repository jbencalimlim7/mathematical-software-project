import { describe, expect, it } from 'vitest'
import { emptyScope } from '../src/engine/evaluate'
import { solveNumerical } from '../src/engine/numerical'
import { type Fields, filled, topicOf } from '../src/engine/numerical/topics'
import type { TopicId } from '../src/engine/numerical/types'
import { interpret } from '../src/nl/interpret'

const ask = (topic: TopicId, f: Fields) => solveNumerical({ topic, fields: filled(topicOf(topic), f) }, emptyScope()), num = (a: { exact?: string; answer: string }) => Number(/≈?\\approx\s*(-?[\d.]+)/.exec(a.answer)?.[1]), fact = (a: ReturnType<typeof ask>, n: RegExp) => String(a.facts.find(f => n.test(f.name))?.value)
const cell = (a: ReturnType<typeof ask>, title: string, row: number, col: number) => a.tables.find(t => t.title.startsWith(title))!.rows[row][col]
describe('models against known values', () => {
  it('growth follows its formula', () => {
    expect(num(ask('growth', { method: 'logistic', P0: '10', r: '0.5', K: '100', T: '20' }))).toBeCloseTo(100 / (1 + 9 * Math.exp(-10)), 3)
    expect(ask('growth', { method: 'harvest', P0: '50', r: '0.5', K: '100', h: '8', T: '400' }).answer).toContain('80')
    expect(ask('growth', { method: 'cooling', T0: '90', Ts: '20', k: '0.05', goal: '60', T: '60' }).say).toContain('11.19')
  })
  it('a throw without air and a fall with air', () => {
    expect(num(ask('motion', { method: 'throw', v: '20', a: '45', h: '0', g: '9.81' }))).toBeCloseTo(400 / 9.81, 2)
    expect(ask('motion', { method: 'drag', v: '20', a: '45', h: '0', m: '1', c: '0', g: '9.81' }).answer).toContain('40.77')
    expect(fact(ask('motion', { method: 'fall', h: '1000', m: '80', c: '0.25', g: '9.81' }), /Final speed/)).toContain('56.03')
  })
  it('a pendulum with a wide swing', () => expect(num(ask('swing', { method: 'pendulum', L: '1', a0: '90', c: '0', g: '9.81', T: '10' }))).toBeCloseTo(2 * Math.PI * Math.sqrt(1 / 9.81) * 1.1803406, 4))
  it('the size of an epidemic solves its own equation', () => {
    const a = ask('spread', { method: 'sir', R0: '3', D: '10', imm: '0', N: '10000', I0: '10', T: '150' }), z = parseFloat(fact(a, /Catch it/)) / 100
    expect(z).toBeCloseTo(0.999 * (1 - Math.exp(-3 * (z + 0.001))), 3); expect(ask('spread', { method: 'sir', R0: '3', D: '10', imm: '70', N: '10000', I0: '10', T: '150' }).say).toContain('dies out')
    expect(ask('spread', { method: 'sis', R0: '2', D: '7', N: '1000', I0: '5', T: '100' }).say).toContain('does not disappear')
  })
  it('hunters and prey have their resting point', () => expect(ask('species', { method: 'hunt', x0: '10', y0: '5', a: '1.1', b: '0.4', c: '0.4', d: '0.1', T: '50' }).answer).toMatch(/4,.*2\.75/))
  it('tanks', () => {
    expect(num(ask('flow', { method: 'tank', V: '100', s0: '20', in: '5', ci: '0.1', out: '5', T: '60' }))).toBeCloseTo(10 + 10 * Math.exp(-3), 3)
    const dry = ask('flow', { method: 'tank', V: '100', s0: '50', in: '2', ci: '0', out: '4', T: '80' }); expect(dry.say).toContain('empty'); expect(dry.answer).toMatch(/c\\approx 0$/)
  })
  it('chains, age groups and waiting lines', () => {
    expect(ask('stages', { method: 'markov', P: '0.9, 0.1\n0.5, 0.5', u0: '1, 0', names: 'A, B', n: '10' }).say).toContain('83.33%')
    expect(ask('queue', { method: 'open', l: '10', m: '12', c: '1' }).say).toContain('25 minutes'); expect(ask('queue', { method: 'open', l: '20', m: '12', c: '2' }).say).toContain('11.36'); expect(ask('queue', { method: 'stock', D: '1200', S: '50', H: '3', lead: '7' }).answer).toContain('200')
  })
  it('the effect of 1% in an age group agrees with the model itself', () => {
    const lam = (a: string, b: string, s: string, t: string) => num(ask('stages', { method: 'leslie', P: `0, ${a}, ${b}\n${s}, 0, 0\n0, ${t}, 0`, u0: '100, 50, 20', n: '5' })), base = ask('stages', { method: 'leslie', P: '0, 1.5, 1\n0.5, 0, 0\n0, 0.4, 0', u0: '100, 50, 20', names: 'Young, Adult, Old', n: '5' }), l = lam('1.5', '1', '0.5', '0.4')
    expect(parseFloat(String(cell(base, 'Long run', 0, 3)))).toBeCloseTo(100 * (lam('1.5', '1', '0.505', '0.4') / l - 1), 1); expect(parseFloat(String(cell(base, 'Long run', 1, 3)))).toBeCloseTo(100 * (lam('1.515', '1', '0.5', '0.404') / l - 1), 1); expect(parseFloat(String(cell(base, 'Long run', 2, 3)))).toBeCloseTo(100 * (lam('1.5', '1.01', '0.5', '0.4') / l - 1), 1)
  })
  it('an own model agrees with its formula, and finds letters from data', () => {
    expect(num(ask('ownmodel', { method: 'rates', eq: "x' = -k x", u0: 'x = 100', par: 'k = 0.1', T: '10' }))).toBeCloseTo(100 / Math.E, 3); expect(num(ask('ownmodel', { method: 'steps', eq: 'x(n+1) = 2x', u0: 'x = 3', par: '', T: '10' }))).toBe(3072)
    const data = `t, x\n${[0, 1, 2, 3, 4, 5].map(t => `${t}, ${(100 * Math.exp(-0.3 * t)).toFixed(6)}`).join('\n')}`
    expect(ask('ownmodel', { method: 'rates', eq: "x' = -k x", u0: 'x = 100', par: 'k = 0.1', T: '5', data, fit: 'k' }).asked + ask('ownmodel', { method: 'rates', eq: "x' = -k x", u0: 'x = 100', par: 'k = 0.1', T: '5', data, fit: 'k' }).answer).toMatch(/k\\approx 0\.3(?!\d)|k\\approx 0\.(?:300000|299999)/)
  })
  it.each<[TopicId, Fields]>([['growth', { method: 'logistic', K: '0' }], ['growth', { method: 'logistic', r: 'abc+' }], ['motion', { method: 'throw', v: '-3' }], ['spread', { method: 'sir', N: '10', I0: '50' }], ['stages', { method: 'markov', P: '0.9, 0.3\n0.5, 0.5', u0: '1, 0', names: '' }], ['queue', { method: 'open', m: '0' }], ['ownmodel', { method: 'rates', eq: "x' = -q x", u0: 'x = 1', par: '' }], ['ownmodel', { method: 'rates', eq: 'x + 1', u0: 'x = 1', par: '' }]])('explains wrong input for %s', (t, f) => { let m = ''; try { ask(t, f) } catch (e) { m = (e as Error).message } expect(m.length).toBeGreaterThan(8); expect(m).not.toMatch(/undefined|NaN|TypeError|—/) })
})
describe('words for models', () => {
  const it2 = (t: string) => interpret(t, { scope: emptyScope(), matrices: ['A'], columns: ['hours', 'score'] })
  it.each<[string, TopicId, Fields]>([['epidemic with R0 = 3 and 10 days sick', 'spread', { method: 'sir', R0: '3', D: '10' }], ['SEIR model with R0 = 2.5, 7 days sick, 5 days incubation and 1,000,000 people', 'spread', { method: 'seir', E: '5', N: '1000000' }], ['projectile at 20 m/s and 45 degrees', 'motion', { v: '20', a: '45' }], ['throw a ball at 14 m/s and 42 degrees from a height of 2 m', 'motion', { v: '14', a: '42', h: '2' }], ['logistic growth with r = 0.5, K = 100, start 5', 'growth', { method: 'logistic', r: '0.5', K: '100', P0: '5' }],
    ['cooling from 90 to 60 in a room at 20', 'growth', { method: 'cooling', T0: '90', Ts: '20', goal: '60' }], ['pendulum of 2 m at 60 degrees', 'swing', { method: 'pendulum', L: '2', a0: '60' }], ['spring with mass 1, stiffness 4 and damping 0.4', 'swing', { method: 'spring', m: '1', k: '4', c: '0.4' }], ['waiting line with 20 arrivals, served 12 and 2 counters', 'queue', { l: '20', m: '12', c: '2' }]])('%s', (t, topic, fields) => { const i = it2(t); expect(i).toMatchObject({ op: 'numerical', topic, run: true, fields }); if (i.op === 'numerical') expect(ask(topic, i.fields).answer.length).toBeGreaterThan(0) })
  it.each([['mathematical modeling', 'modeling'], ['open modelling', 'modeling'], ['data visualization', 'charts'], ['charts', 'charts']])('%s opens its page', (t, w) => expect(it2(t)).toMatchObject({ op: 'open', workspace: w }))
  it.each([['predator prey model', 'species'], ['markov chain', 'stages'], ['queueing theory', 'queue'], ['resonance', 'swing']])('%s opens its topic', (t, topic) => expect(it2(t)).toMatchObject({ op: 'numerical', topic, run: false }))
})
