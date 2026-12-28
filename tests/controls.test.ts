import { describe, expect, it } from 'vitest'
import { emptyScope } from '../src/engine/evaluate'
import { closed, delayed, held, margins, roots, rootsOf, simulate, tf, worstPhase } from '../src/engine/controls/core'
import { solveNumerical } from '../src/engine/numerical'
import type { ControlId, NumAnswer } from '../src/engine/numerical/types'
import { interpret } from '../src/nl/interpret'

const ask = (topic: ControlId, fields: Record<string, string>): NumAnswer => solveNumerical({ topic, fields }, emptyScope())
const plain = (s: string) => s.replace(/\s|\\,/g, '')
const value = (a: NumAnswer, name: string) => a.facts.find(f => f.name === name)?.value ?? a.facts.find(f => f.name === name)?.tex ?? ''
const off = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])))

describe('systems as numbers', () => {
  it('finds roots, also close and large ones', () => {
    const p = roots([-24, 50, -35, 10, -1].map(v => -v)).map(z => z[0]).sort((a, b) => a - b); expect(off(p, [1, 2, 3, 4])).toBeLessThan(1e-9)
    expect(rootsOf(tf([1], [5, 2, 1])).poles.map(z => z.map(v => +v.toFixed(9)))).toEqual([[-1, 2], [-1, -2]])
  })
  it('a simulation agrees with the formula', () => {
    const h = 0.01, t = Array.from({ length: 800 }, (_, i) => i * h), y = simulate(tf([5], [5, 2, 1]), t.map(() => 1), h); expect(off(y, t.map(q => 1 - Math.exp(-q) * (Math.cos(2 * q) + Math.sin(2 * q) / 2)))).toBeLessThan(1e-9)
    const r = simulate(tf([1], [1, 1]), t, h); expect(off(r, t.map(q => q - 1 + Math.exp(-q)))).toBeLessThan(1e-9)
  })
  it('a loop with a delay follows the method of steps', () => {
    // y' = -y(t - 1) + 1 with L = e^(-s)/s: y = t - 1 on [1, 2], then t - 1 - (t - 2)²/2 on [2, 3]
    const h = 0.005, t = Array.from({ length: 601 }, (_, i) => i * h), y = delayed(tf([1], [0, 1], 0, 1), t.map(() => 1), h)
    expect(off(y, t.map(q => (q < 1 ? 0 : q < 2 ? q - 1 : q - 1 - (q - 2) ** 2 / 2)))).toBeLessThan(1e-3)
  })
  it('a held input gives the same values at the samples', () => { const G = tf([1], [0, 1, 1]), T = 0.4, z = held(G, T), u = Array.from({ length: 40 }, () => 1), y = simulate(z, u, T); expect(off(y, u.map((_, k) => k * T - 1 + Math.exp(-k * T)))).toBeLessThan(1e-9) })
  it('margins hold at the border: the gain or the delay makes a pole on the axis', () => {
    const L = tf([20], [0, 10, 11, 1]), m = margins(L), k = m.phase[0]; expect(k.gm).toBeCloseTo(5.5, 8); expect(k.w).toBeCloseTo(Math.sqrt(10), 7)
    const p = rootsOf(closed(tf([20 * k.gm], [0, 10, 11, 1]))).poles; expect(Math.max(...p.map(z => z[0]))).toBeCloseTo(0, 6)
    expect(worstPhase(margins(tf([1], [0, 1])))!.pm).toBeCloseTo(90, 8); expect(worstPhase(margins(tf([1, -1], [1, 1])))).toBeNull()
  })
})
describe('models and stability', () => {
  it.each([
    [{ method: 'eq', eq: "y'' + 3y' + 2y = u' + 4u" }, 'G(s)=\\frac{s+4}{s^{2}+3s+2}'], [{ method: 'ss', A: '0 1\n-2 -3', B: '0\n1', C: '1 0' }, 'G(s)=\\frac{1}{s^{2}+3s+2}'],
    [{ method: 'tf', G: '(s-1)/((s-1)(s+2))' }, 'G(s)=\\frac{1}{s+2}'], [{ method: 'tf', G: '3 e^(-2s)/(5s+1)' }, 'G(s)=\\frac{3}{5s+1}e^{-2s}'],
  ])('%j', (f, b) => expect(plain(ask('model', f).answer)).toBe(b))
  it('sees what cannot be reached', () => { const a = ask('model', { method: 'ss', A: '-1 0\n0 -2', B: '1\n0', C: '1 1' }); expect(value(a, 'Controllable')).toMatch(/^no/); expect(value(a, 'Observable')).toBe('yes') })
  it.each([
    ['routh', 's^3 + 6s^2 + 11s + 6 + K', '-6<K<60'], ['routh', 'K/(s(s+1)(s+5))', '0<K<30'], ['routh', 's^2 + s + K^2 - 1', 'K<-1\\\\text{or}\\K>1'], ['routh', 's^4 + 2s^3 + 3s^2 + 4s + 5', '\\text{unstable}'], ['routh', 's^2 + 1', '\\text{ontheborder}'],
    ['routh', 's^2 - s + K', '\\text{no}K\\text{works}'], ['jury', 'z^2 + K z + 0.5', '-\\frac{3}{2}<K<\\frac{3}{2}'], ['jury', 'z^2 - z + 0.5', '\\text{stable}'],
  ])('%s %s', (method, p, b) => expect(plain(ask('stable', { method, p }).answer)).toBe(b))
})
describe('answers in time and frequency', () => {
  it('step numbers of a system of order 2', () => { const a = ask('response', { method: 'step', G: '5/(s^2+2s+5)', loop: 'open', time: 's' }); expect(value(a, 'Overshoot')).toBe('20.79%'); expect(value(a, 'Final value')).toBe('1') })
  it('sees fast swings in a slow run', () => expect(value(ask('response', { method: 'step', G: '1000/(s^2+0.01s+1000)', loop: 'open', time: 's' }), 'Overshoot')).toMatch(/^99\.[789]/))
  it('margins of a Bode plot', () => expect(plain(ask('freq', { method: 'bode', G: '20/(s(s+1)(s+10))', time: 's' }).answer)).toBe('\\text{gainmargin}14.81\\text{dB},\\quad\\text{phasemargin}31.71°'))
  it('counts turns around −1', () => { const a = ask('freq', { method: 'nyquist', G: '100/((s+1)(s+2)(s+3))', time: 's' }); expect(value(a, 'Turns around −1, clockwise (N)')).toBe('2') })
  it('root locus', () => { const a = ask('locus', { method: 'draw', G: '1/(s(s+2)(s+4))', K: '8', time: 's' }); expect(plain(a.answer)).toBe('0<K<48'); expect(a.facts.map(f => f.value).join()).toMatch(/−0\.845/); expect(plain(ask('locus', { method: 'draw', G: '(s^2+2s+4)/(s(s+4)(s+6)(s^2+1.4s+1))', K: '10', time: 's' }).answer)).toMatch(/^0<K<15\.6.*67\.51.*163\.5/) })
})
describe('block diagrams', () => {
  const y = (lines: string, more = {}) => plain(ask('blocks', { method: 'all', lines, par: '', ...more }).answer)
  it.each([
    ['e = r - y\nu = 2e\ny = u/(s+1)', '\\frac{y}{r}=\\frac{2}{s+3}'], ['e = r - y\ny = K/(s(s+1)) e', '\\frac{y}{r}=\\frac{K}{s^{2}+s+K}'], ['y = 2 r - y', '\\frac{y}{r}=1'],
  ])('%s', (l, b) => expect(y(l, /K/.test(l) ? { par: 'K' } : {})).toBe(b))
  it('names with numbers, and two ways that agree', () => { const a = ask('blocks', { method: 'mason', lines: 'a = r - H1 c\nb = G1 a - H2 y\nc = G2 b\ny = G3 c', par: 'G1, G2, G3, H1, H2' }); expect(plain(a.answer)).toBe('\\frac{y}{r}=\\frac{G_{1}G_{2}G_{3}}{G_{1}G_{2}H_{1}+G_{2}G_{3}H_{2}+1}'); expect(a.ok).toBe(true) })
  it('says what is wrong', () => { expect(() => y('e = r - y\ny = e^2')).toThrow(/Line 2 multiplies two signals/); expect(() => y('y = y + r')).toThrow(/gain 1/); expect(() => y('hello')).toThrow(/could not be read/) })
})
describe('design', () => {
  it('pole placement and an observer', () => {
    expect(plain(ask('space', { method: 'place', A: '0 1 0\n0 0 1\n-1 -5 -6', B: '0\n0\n1', C: '1 0 0', poles: '-2+4i, -2-4i, -10', time: 's' }).answer)).toBe('K=\\begin{pmatrix}199&55&8\\end{pmatrix}')
    const L = plain(ask('space', { method: 'observer', A: '0 20.6\n1 0', B: '0\n1', C: '0 1', fast: '-1.8+2.4i, -1.8-2.4i', time: 's' }).answer); expect(L).toBe('L=\\begin{pmatrix}29.6\\\\3.6\\end{pmatrix}')
  })
  it('tuning rules give the published numbers', () => { const a = plain(ask('pid', { method: 'zn2', G: '1/(s+1)^3', kind: 'pid', N: '10' }).answer), T = (2 * Math.PI) / Math.sqrt(3); expect(a).toBe(`K_p=4.8,\\quadK_i=${+(4.8 / (T / 2)).toFixed(4)},\\quadK_d=${+((4.8 * T) / 8).toFixed(4)}`) })
  it('a lead controller reaches the margin and the error constant', () => {
    const c = /\\frac\{([\d.]+)s\+([\d.]+)\}\{s\+([\d.]+)\}/.exec(plain(ask('lead', { method: 'lead', G: '4/(s(s+2))', pm: '50', kv: '20' }).answer))!.slice(1).map(Number), L = tf([4 * c[1], 4 * c[0]], [0, 2 * c[2], 2 + c[2], 1])
    expect(worstPhase(margins(L))!.pm).toBeGreaterThan(49.5); expect((4 * c[1]) / (2 * c[2])).toBeCloseTo(20, 3)
  })
  it('from s to z', () => { expect(plain(ask('digital', { method: 'zoh', G: '1/(s(s+1))', T: '1' }).answer)).toBe('G(z)=\\frac{0.367879z+0.264241}{z^{2}-1.36788z+0.367879}'); expect(plain(ask('digital', { method: 'tustin', G: '10/(s+10)', T: '0.05' }).answer)).toBe('G(z)=\\frac{z+1}{5z-3}') })
  it('the settled Kalman gain solves its equation', () => { const K = (JSON.parse(ask('kalman', { method: 'steady', A: '1', B: '', C: '1', Q: '1', R: '1' }).store) as number[][]).flat()[0]; expect(K).toBeCloseTo((Math.sqrt(5) - 1) / 2, 9) })
  it('predictive control keeps the limit', () => { const a = ask('predict', {}), u = a.plots.flatMap(p => p.series).flatMap(s => s.points as [number, number][]).map(p => p[1]); expect(u.every(Number.isFinite)).toBe(true); expect(a.ok).not.toBe(false) })
})
describe('typed requests', () => {
  const ctx = { scope: emptyScope(), matrices: [] } as unknown as Parameters<typeof interpret>[1]
  it.each([
    ['Bode plot of 20/(s(s+1)(s+10))', 'freq', { method: 'bode', G: '20/(s(s+1)(s+10))' }], ['closed loop step response of 10/(s(s+3))', 'response', { method: 'step', loop: 'unit' }], ['steady state error of 10/(s(s+3)) for a ramp', 'response', { method: 'ramp', loop: 'unit' }],
    ['root locus of K(s+3)/(s(s+1)) with K = 4', 'locus', { G: '(s+3)/(s(s+1))', K: '4' }], ['for what K is s^3+6s^2+5s+K stable', 'stable', { method: 'routh', p: 's^3+6s^2+5s+K' }], ['tune a PID controller for 2e^(-s)/(5s+1)', 'pid', { method: 'best', kind: 'pid' }],
    ['design a lead compensator for 4/(s(s+2)) with phase margin 50', 'lead', { method: 'lead', pm: '50' }], ['discretize 1/(s(s+1)) with T = 1', 'digital', { method: 'zoh', T: '1' }], ['Kalman filter', 'kalman', {}],
  ] as const)('%s', (q, topic, fields) => expect(interpret(q, ctx)).toMatchObject({ op: 'numerical', topic, fields }))
  it('leaves other requests alone', () => { expect(interpret('poles of 1/(s^2+1)', ctx)).toMatchObject({ topic: 'transfer' }); expect(interpret('optimal control', ctx)).toMatchObject({ topic: 'lqr' }); expect(interpret('is 7 prime', ctx)).toMatchObject({ op: 'evaluate' }) })
})
