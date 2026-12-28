import { describe, expect, it } from 'vitest'
import { allKinds, type M2 } from '../src/engine/circuits/power'
import { readNet, solveAt } from '../src/engine/circuits/net'
import { before, follow, steady, working } from '../src/engine/circuits/sim'
import { emptyScope } from '../src/engine/evaluate'
import { solveNumerical } from '../src/engine/numerical'
import { Reader } from '../src/engine/numerical/read'
import type { CircuitId, NumAnswer } from '../src/engine/numerical/types'
import { interpret } from '../src/nl/interpret'

const r = new Reader({}, emptyScope(), true), net = (s: string) => readNet(s, r), dc = (s: string) => { const N = net(s), q = steady(N, p => p.v).sol; return (n: string) => q.v(n)[0] }
const ask = (topic: CircuitId, fields: Record<string, string>): NumAnswer => solveNumerical({ topic, fields }, emptyScope())
const value = (a: NumAnswer, name: string) => a.facts.find(f => f.name === name)?.value ?? a.facts.find(f => f.name === name)?.tex ?? ''
const nums = (a: NumAnswer) => (a.store ?? '').match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/g)!.map(Number)
const curve = (N: ReturnType<typeof net>, n: string, T: number, steps: number, start = new Map<string, number>()) => { const q = follow(N, T, steps, start); return q.t.map((t, i) => [t, q.v.get(n)![i]]) }

describe('reading parts', () => {
  it.each([['4.7k', 4700], ['4k7', 4700], ['10 kΩ', 1e4], ['2.2 Mohm', 2.2e6], ['100 ohms', 100], ['5 m', 0.005], ['2e-3', 0.002], ['1/4', 0.25]])('%s', (t, v) => expect(net(`R1 a 0 ${t}`).parts[0].v).toBeCloseTo(v, 9))
  it.each([['10 uF', 1e-5], ['4n7', 4.7e-9], ['100 pF', 1e-10]])('%s', (t, v) => expect(net(`C1 a 0 ${t}`).parts[0].v / v).toBeCloseTo(1, 12))
  it('sources as phasors and formulas', () => {
    const z = (t: string) => net(`V1 a 0 ${t}`).parts[0].ac.map(v => +v.toFixed(6)); expect(z('10∠30°')).toEqual([8.660254, 5]); expect(z('5 sin(100 t)')).toEqual([0, -5]); expect(z('3+4i')).toEqual([3, 4]); expect(z('dc 5 ac 10m')).toEqual([0.01, 0])
    expect(net('M1 d g s K=0.002 Vt=1.5').parts[0].p).toMatchObject({ k: 0.002, vt: 1.5 }); expect(net('D1 a b Is=2e-9 n=1.8').parts[0].p).toEqual({ is: 2e-9, n: 1.8 })
  })
  it.each([['R1 a 0 47 V', 'is voltage, but this needs resistance'], ['X1 a 0 5', 'does not start with a part'], ['R1 a', 'needs 2 nodes'], ['R1 a 0 5\nR1 a 0 6', 'appears twice'], ['R1 a 0 0', 'above 0'], ['R1 a 0', 'has no value'], ['F1 a 0 V9 2', 'no voltage source V9']])('%s', (t, m) => expect(() => net(t)).toThrow(m))
})
describe('steady currents', () => {
  it('nodes, dependent sources, transformers and amplifiers', () => {
    expect(dc('V1 a 0 12\nR1 a b 1k\nR2 b 0 2k')('b')).toBeCloseTo(8, 10); expect(dc('V1 a 0 1\nR1 a m 1k\nR2 m o 10k\nO1 0 m o')('o')).toBeCloseTo(-10, 9)
    const v = dc('V1 a 0 5\nE1 b 0 a 0 10\nR1 b 0 1k\nR2 a 0 1k\nF1 c 0 V1 2\nR3 c 0 1\nH1 d 0 V1 5\nR4 d 0 1'); expect([v('b'), v('c'), v('d')].map(x => +x.toFixed(9))).toEqual([50, 0.01, -0.025])
    const N = net('V1 a 0 100\nT1 a 0 b 0 10\nR1 b 0 5'), s = solveAt(N, [0, 1], p => p.ac); expect(s.v('b')[0]).toBeCloseTo(10, 9); expect(s.i(N.parts[0])[0]).toBeCloseTo(-0.2, 9)
  })
  it('says why there is no answer', () => { expect(() => dc('V1 a 0 5\nC1 a b 1u\nR1 b c 5')).toThrow('no path to 0'); expect(() => dc('V1 a 0 5\nV2 a 0 6')).toThrow('contradict') })
  it('diodes and transistors obey their laws, and PNP mirrors NPN', () => {
    const N = net('V1 a 0 5\nR1 a b 1k\nD1 b 0'), q = steady(N, p => p.v).sol, u = q.v('b')[0]; expect(1e-14 * (Math.exp(u / 0.025852) - 1) * 1000).toBeCloseTo(5 - u, 6)
    const b = (k: string, s: string) => dc(`V1 c 0 ${s}12\nR1 c b 47k\nR2 b 0 10k\nRC c x 2.2k\nRE e 0 1k\nQ1 x b e ${k} 100`); expect(b('', '')('x')).toBeCloseTo(9.0935, 3); expect(b('pnp', '-')('x')).toBeCloseTo(-b('', '')('x'), 9)
    // K/2·(3 − 1)² = 2 mA at the border between both regions
    const M = net('V1 c 0 10\nR1 c g 1M\nR2 g 0 1M\nRD c d 3k\nRS s 0 1k\nM1 d g s K=1m Vt=1'), m = steady(M, p => p.v).sol; expect(working(M.parts[5], m).i[0]).toBeCloseTo(0.002, 7)
  })
  it('node, loop and source by source methods agree', () => {
    const lines = 'V1 a 0 10\nR1 a b 5\nR2 b 0 10\nI1 0 b 2\nR3 b c 5\nR4 c 0 5'; expect(nums(ask('circuit', { method: 'loops', lines }))).toEqual([1, 2, 1]); expect(nums(ask('circuit', { method: 'nodal', lines }))).toEqual([10, 10, 5])
    const e = ask('circuit', { method: 'each', lines, out: 'b' }); expect(e.ok).toBe(true); expect(nums(e)[0]).toBeCloseTo(10, 9)
  })
  it('letters', () => {
    expect(ask('circuit', { method: 'letters', lines: 'V1 a 0\nR1 a b\nR2 b 0', out: 'b' }).store).toMatch(/^R_2\*V_1\/\(R_1 \+ R_2\)$/)
    expect(ask('circuit', { method: 'letters', lines: 'V1 in 0\nR1 in m\nR2 m out\nO1 0 m out', out: 'out' }).answer).toContain('-\\frac{R_{2}V_{1}}{R_{1}}')
  })
})
describe('alternating currents and time', () => {
  it('series circuit, with balanced powers', () => { const a = ask('circuit', { method: 'ac', lines: 'V1 a 0 230∠0°\nR1 a b 30\nL1 b c 0.2 H\nC1 c 0 100 µF', f: '50 Hz', size: 'rms' }), X = 2 * Math.PI * 50 * 0.2 - 1 / (2 * Math.PI * 50 * 1e-4); expect(a.ok).toBe(true); expect(value(a, 'Real power P')).toBe('852.74 W'); expect((230 * 230 * 30) / (900 + X * X)).toBeCloseTo(852.74, 2) })
  it('finds the cutoff frequency and the transfer function', () => { const a = ask('circuit', { method: 'sweep', lines: 'V1 in 0 1\nR1 in out 1k\nC1 out 0 1u' }); expect(a.answer).toContain('159.15'); expect(a.store!.replace(/\s/g, '')).toBe('1000/(s+1000)') })
  it('follows RC and RLC circuits', () => {
    expect(Math.max(...curve(net('V1 a 0 5\nR1 a b 1k\nC1 b 0 1u'), 'b', 5e-3, 1500).map(([t, v]) => Math.abs(v - 5 * (1 - Math.exp(-t / 1e-3)))))).toBeLessThan(2e-6); const w = Math.sqrt(3) / 2
    expect(Math.max(...curve(net('V1 a 0 1\nR1 a b 1\nL1 b c 1\nC1 c 0 1'), 'c', 20, 2000).map(([t, v]) => Math.abs(v - 1 + Math.exp(-t / 2) * (Math.cos(w * t) + Math.sin(w * t) / (2 * w)))))).toBeLessThan(1e-5)
  })
  it('switches start from the steady state', () => {
    const N = net('V1 a 0 10\nS1 a b opens 1m\nR1 b 0 1k\nC1 b 0 1u'), p = curve(N, 'b', 4e-3, 1200, before(N)); expect(p[0][1]).toBeCloseTo(10, 6); expect(p[p.length - 1][1]).toBeCloseTo(10 * Math.exp(-3), 4)
    const M = net('V1 a 0 10\nS1 a b closes 1 ms\nR1 b c 1k\nC1 c 0 1u'); expect(before(M).get('C1')).toBe(0)
  })
  it('a rectifier holds its peak', () => { const p = curve(net('V1 a 0 10 sin(2pi 50 t)\nD1 a b\nR1 b 0 1k\nC1 b 0 100u'), 'b', 0.06, 2000).map(q => q[1]); expect(Math.max(...p)).toBeGreaterThan(9.1); expect(Math.max(...p)).toBeLessThan(9.4); expect(p[p.length - 1]).toBeGreaterThan(7.8) })
  it('switching formulas agree with the simulation', () => {
    const N = net('V1 a 0 10\nR1 a b 20\nL1 b c 10m\nC1 c 0 1u'), p = curve(N, 'c', 1e-3, 6000), last = p[p.length - 1][1], q = ask('transient', { method: 'series', V: '10 V', R: '20', L: '10 mH', C: '1 µF' }).store!
    const f = new Function('t', `with(Math){return ${q.replace(/\be\b/g, 'E')}}`) as (t: number) => number; expect(last).toBeCloseTo(f(1e-3), 2)
  })
})
describe('topics', () => {
  it.each<[CircuitId, Record<string, string>, number[]]>([
    ['ohm', { method: 'two', V: '12 V', R: '470 Ω', I: '', P: '' }, [0.0255319149, 0.3063829787]], ['ohm', { method: 'bands', code: 'yellow violet red gold' }, [4700]], ['ohm', { method: 'energy', P: '1.5 kW', t: '3 h', price: '', V: '' }, [4.5]],
    ['combine', { method: 'net', group: '100 + 200 || 300' }, [220]], ['combine', { method: 'caps', group: '10u + 10u' }, [5e-6]], ['combine', { method: 'star', from: 'delta', three: '30, 60, 90' }, [15, 10, 30]], ['combine', { method: 'divider', V: '5', R1: '10k', R2: '10k', RL: '10k' }, [5 / 3]],
    ['thevenin', { method: 'thevenin', lines: 'V1 a 0 32\nR1 a b 4\nR2 b 0 12\nI1 0 b 2\nR3 b c 1', ports: 'c, 0' }, [30, 4]], ['phasor', { method: 'wave', shape: 'sine', A: '325', f: '50' }, [229.8097039]], ['acpower', { method: 'correct', P: '4 kW', pf: '0.8', pf2: '0.95', V: '230 V', f: '50 Hz', net: 'one' }, [1.01405682e-4]],
    ['resonance', { method: 'series', R: '10', L: '1m', C: '1u' }, [5032.92121]], ['phases', { method: 'even', V: '400', net: 'star', Z: '8+6i' }, [23.09401077, 12800]], ['transformer', { method: 'ideal', ratio: '10:1', V1: '230', ZL: '8' }, [23, 2.875, 0.2875]], ['transformer', { method: 'tests', Vo: '230', Io: '0.45', Po: '30', Vs: '13.2', Is: '6', Ps: '20' }, [0.55555556, 2.12869867, 1763.33333, 534.037027]],
    ['harmonics', { method: 'list', list: '0: 5, 2: 3', amps: '' }, [Math.sqrt(29.5)]], ['harmonics', { method: 'wave', u: '5 sign(sin(2 pi 50 t))', f: '50', n: '15' }, [5]], ['amplifier', { method: 'opamp', kind: 'sum', vin: '1, 0.5, -0.2', Rin: '10k, 10k, 5k', Rf: '20k' }, [-2.2]],
  ])('%s %j', (t, f, b) => { const a = nums(ask(t, f)); b.forEach((v, i) => expect(a[i] / v).toBeCloseTo(1, 7)) })
  it('all matrices of a two-port lead back to the same one', () => { const z: M2 = [[20, 3], [5, 0], [5, 0], [10, -4]], o = allKinds('z', z, 50); for (const k of ['y', 'a', 'h', 's']) { const b = allKinds(k, o[k]!, 50).z!; b.forEach((q, i) => { expect(q[0]).toBeCloseTo(z[i][0], 8); expect(q[1]).toBeCloseTo(z[i][1], 8) }) } })
  it('a two-port without Z still has the others', () => { const a = ask('twoport', { method: 'net', lines: 'R1 in out 100', ports: 'in, out', f: '' }); expect(value(a, 'Z (Ω)')).toMatch(/does not exist/); expect(a.answer).toContain('0.01&-0.01') })
  it.each(['ce', 'cc', 'cs'])('the formula of %s agrees with the full circuit', method => expect(ask('amplifier', { method, V: '12', R1: '47k', R2: '20k', RC: '2.2k', RE: '1.5k', bypass: 'no', beta: '100', K: '2m', Vt: '1', RS: '600', RL: '10k' }).proof?.tag).toBe('Checked'))
  it('stops where the supply ends', () => expect(ask('amplifier', { method: 'opamp', kind: 'non', vin: '2 V', Rin: '1k', Rf: '10k', supply: '15' }).say).toMatch(/overloaded/))
  it('impossible values are refused', () => { expect(() => ask('acpower', { method: 'triangle', P: '5 kW', S: '3 kVA', pf: '', Q: '' })).toThrow('cannot be smaller'); expect(() => ask('phasor', { method: 'wave', shape: 'own', u: '1/t', f: '50' })).toThrow('without limit') })
  it('draws every part with its line', () => { const s = ask('circuit', { method: 'dc', lines: 'V1 a 0 12\nR1 a b 1k\nR2 b 0 2k\nQ1 a b 0' }).scheme!; expect(s.parts.map(p => p.line).sort()).toEqual([0, 1, 2, 3]); expect(s.lines).toHaveLength(4) })
})
describe('requests', () => {
  const read = (q: string) => interpret(q, { scope: emptyScope(), matrices: [], lastMatrix: '' } as never) as { op: string; topic?: string; fields?: Record<string, string> }
  it.each([['impedance of 30 + 100 mH + 50 uF at 50 Hz', 'phasor', { group: '30 + 100 mH + 50 uF', f: '50 Hz' }], ['100 ohm parallel to 200 ohm', 'combine', { group: '100 Ω || 200 Ω' }], ['resonance of 1 mH and 1 uF', 'resonance', { L: '1 mH', C: '1 uF' }], ['current through a 470 ohm resistor at 12 V', 'ohm', { V: '12 V', R: '470 Ω' }], ['nodal analysis of V1 a 0 12; R1 a b 1k; R2 b 0 2k', 'circuit', { method: 'nodal' }], ['yellow violet red gold', 'ohm', { method: 'bands' }], ['10 kW at power factor 0.8', 'acpower', { P: '10 kW', pf: '0.8' }], ['voltage divider with 12 V, 1k and 2k', 'combine', { R1: '1k', R2: '2k' }], ['Thevenin equivalent', 'thevenin', {}], ['discharging a capacitor of 100 uF through 10 kohm from 12 V', 'transient', { V: '0 V', x0: '12 V' }]])('%s', (q, t, f) => { const i = read(q); expect(i.topic).toBe(t); expect(i.fields).toMatchObject(f) })
  it.each(['5 V * 2 A', 'convert 5 V to mV', 'V1 = 5', 'frequency response of 1/(s+1)', 'the product of 5 and 6'])('%s stays what it was', q => { const i = read(q); expect(['circuit', 'ohm', 'combine', 'phasor']).not.toContain(i.topic) })
})
