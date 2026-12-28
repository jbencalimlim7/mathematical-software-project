import { describe, expect, it } from 'vitest'
import { phOf } from '../src/engine/chemistry/basics'
import { CHEM, solveChem } from '../src/engine/chemistry/chem'
import { cpOf, T0, THERMO } from '../src/engine/chemistry/data'
import { formula, RG } from '../src/engine/chemistry/elements'
import { rosen } from '../src/engine/chemistry/kinetics'
import { cubic, departs, saturation, zeds } from '../src/engine/chemistry/states'
import { MathError } from '../src/engine/errors'
import { emptyScope } from '../src/engine/evaluate'
import { solveNumerical } from '../src/engine/numerical'
import { Reader } from '../src/engine/numerical/read'
import type { ChemId, NumAnswer } from '../src/engine/numerical/types'
import { interpret } from '../src/nl/interpret'

type Q = Record<string, string>
const ask = (topic: ChemId, fields: Q): NumAnswer => solveNumerical({ topic, fields }, emptyScope())
const nums = (a: NumAnswer) => (a.store ?? '').replace(/\*10\^\((-?\d+)\)/g, 'e$1').match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/g)!.map(Number)
const value = (a: NumAnswer, name: string) => a.facts.find(f => f.name === name)?.value as string ?? ''
const near = (a: number[], b: number[], rel = 1e-4) => b.forEach((v, i) => expect(Math.abs(a[i] - v), `${a[i]} and ${v}`).toBeLessThanOrEqual(Math.max(Math.abs(v) * rel, 1e-9)))

describe('formulas and reactions', () => {
  it.each<[string, number]>([['H2O', 18.015], ['H2SO4', 98.072], ['Ca(OH)2', 74.092], ['CuSO4·5H2O', 249.677], ['CuSO4.5H2O', 249.677], ['K4Fe(CN)6', 368.35], ['C6H12O6', 180.156], ['SO4^2-', 96.056]])('%s', (f, M) => near([formula(f).mass], [M], 1e-4))
  it.each(['H2SO', 'Xx2', 'Ca(OH', 'h2o4)', '2'].filter(q => q !== 'H2SO'))('refuses %s', f => expect(() => formula(f)).toThrow(MathError))
  it.each<[string, string]>([['Fe + O2 -> Fe2O3', '[4, 3, 2]'], ['C3H8 + O2 -> CO2 + H2O', '[1, 5, 3, 4]'], ['MnO4^- + Fe^2+ + H^+ -> Mn^2+ + Fe^3+ + H2O', '[1, 5, 8, 1, 5, 4]'], ['K4Fe(CN)6 + KMnO4 + H2SO4 -> KHSO4 + Fe2(SO4)3 + MnSO4 + HNO3 + CO2 + H2O', '[10, 122, 299, 162, 5, 122, 60, 60, 188]'], ['Cr2O7^2- + H^+ + e^- -> Cr^3+ + H2O', '[1, 14, 6, 2, 7]']])('balances %s', (rx, n) => expect(ask('reaction', { method: 'balance', rx }).store).toBe(n))
  it('says when it cannot balance', () => expect(() => ask('reaction', { method: 'balance', rx: 'H2 -> O2' })).toThrow(MathError))
  it('limits and yields', () => { const a = ask('reaction', { method: 'yield', rx: 'N2 + H2 -> NH3', have: 'N2 28.014 g\nH2 10 g', want: 'NH3', real: '17.031 g' }); near(nums(a), [34.062], 1e-3); expect(value(a, 'Limiting reactant')).toBe('N₂'); expect(value(a, 'Percentage yield')).toBe('50%') })
  it('finds formulas', () => { expect(ask('moles', { method: 'find', parts: 'C 40.0\nH 6.7\nO 53.3', M: '180' }).answer).toContain('C_{6}H_{12}O_{6}'); expect(ask('moles', { method: 'find', parts: 'Fe 69.94\nO 30.06', M: '' }).answer).toBe('\\mathrm{Fe_{2}O_{3}}') })
})
describe('solutions', () => {
  it('concentrated hydrochloric acid', () => { const a = ask('solution', { method: 'make', f: 'HCl', m: '', w: '37%', ms: '', V: '', rho: '1.19 g/mL', sv: 'H2O', z: '1' }); near(nums(a), [12.077], 1e-3); expect(value(a, 'Molality')).toBe('16.109 mol/kg') })
  it('pH', () => { near([phOf(0, [{ c: 0.1, ka: 10 ** -4.76, base: false }]), phOf(0, [{ c: 0.1, ka: 10 ** -9.25, base: true }]), phOf(0.1, []), phOf(-0.01, [])].map(v => v), [2.883, 11.123, 13, 2], 1e-3); near([phOf(0, [])], [7], 1e-9) })
  it('dilutes', () => near(nums(ask('solution', { method: 'dilute', c1: '12 mol/L', V1: '', c2: '0.5 mol/L', V2: '240 mL' })), [1e-5]))
})
describe('rates and reactors', () => {
  it('Arrhenius', () => near(nums(ask('rate', { method: 'arr', k1: '1', T1: '300 K', k2: '2', T2: '310 K', Ea: '', T: '' })), [(RG * Math.LN2) / (1 / 300 - 1 / 310)]))
  it('finds the order', () => near(nums(ask('rate', { method: 'order', unit: 'min', data: Array.from({ length: 8 }, (_, i) => `${i * 5} ${1 / (1 + 0.1 * i * 5)}`).join('\n') })), [2, 0.1], 1e-3))
  it('sizes', () => { const f = { method: 'size', unit: 'min', n: '1', k: '0.2', c0: '2 mol/L', Q: '10 L/min', X: '90%', tanks: '1', eps: '0' }; near(nums(ask('reactor', f)), [450, 50 * Math.log(10)]); near(nums(ask('reactor', { ...f, tanks: '3' })), [150 * (10 ** (1 / 3) - 1)]); near(nums(ask('reactor', { ...f, eps: '1' })), [50 * 9 * 1.9, 50 * (2 * Math.log(10) - 0.9)]) })
  it('what a reactor does agrees with its size', () => { const f = { unit: 'min', n: '2', k: '0.2', c0: '2 mol/L', Q: '10 L/min', tanks: '1', eps: '0.5' }, V = nums(ask('reactor', { method: 'size', ...f, X: '70%' })); near([nums(ask('reactor', { method: 'conv', ...f, V: `${V[0]} L` }))[0], nums(ask('reactor', { method: 'conv', ...f, V: `${V[1]} L` }))[1]], [0.7, 0.7], 1e-6) })
  it('one or three steady states', () => { const f = { method: 'heat', unit: 'min', n: '1', k: '0.005', T1: '25 °C', Ea: '80 kJ/mol', c0: '2 mol/L', tau: '10 min', dH: '-80 kJ/mol', cp: '1000 J/(mol K)', T0: '20 °C', ua: '0', Tc: '' }; expect(nums(ask('reactor', f))).toHaveLength(3); expect(nums(ask('reactor', { ...f, dH: '-10 kJ/mol' }))).toHaveLength(1) })
  it('a chain of reactions, and the stiff problem of Robertson', () => { near(nums(ask('network', { method: 'batch', steps: 'A -> B 0.3\nB -> C 0.1', start: 'A 1', unit: 'min', t: '20 min', want: 'B' })), [Math.exp(-6), 1.5 * (Math.exp(-2) - Math.exp(-6))], 1e-4); const y = rosen(([a, b, c]) => [-0.04 * a + 1e4 * b * c, 0.04 * a - 1e4 * b * c - 3e7 * b * b, 3e7 * b * b], [1, 0, 0], 40).y; near(y[y.length - 1], [0.7158271, 9.185535e-6, 0.2841637], 1e-5) })
  it('a stirred tank', () => near(nums(ask('network', { method: 'tank', steps: 'A -> B 0.3\nB -> C 0.1', start: 'A 1', unit: 'min', t: '30 min', want: 'B' })), [0.1, 0.225, 0.675], 1e-8))
})
describe('states of matter', () => {
  const pr = { Tc: 369.8, pc: 42.48e5, w: 0.152 }
  it('the critical point of van der Waals has Z = 3/8', () => { const z = zeds(cubic('vdw', pr), pr.Tc, pr.pc); z.forEach(v => expect(v).toBeCloseTo(0.375, 3)) })
  it('propane boils near 9.5 bar at 25 °C, with equal fugacities', () => { const c = cubic('pr', pr), p = saturation(c, pr, 298.15)!, z = zeds(c, 298.15, p); near([p], [9.52e5], 0.01); expect(departs(c, 298.15, p, z[0]).ln).toBeCloseTo(departs(c, 298.15, p, z[2]).ln, 8) })
  it.each(['pr', 'srk', 'rk', 'vdw'])('departures of %s agree with the slope of the fugacity', id => { const c = cubic(id, pr), T = 350, p = 15e5, at = (t: number) => { const z = zeds(c, t, p); return departs(c, t, p, z[z.length - 1]) }, d = at(T), h = 0.01; near([-RG * T * T * (at(T + h).ln - at(T - h).ln) / (2 * h)], [d.H], 1e-4); near([d.H / RG / T - d.S / RG], [d.ln], 1e-6) })
  it('benzene and toluene, and the azeotrope of ethanol', () => { near(nums(ask('phase', { method: 'two', a: 'benzene', b: 'toluene', p: '1 atm', x: '0.5', A12: '', A21: '' })), [92.1, 0.714], 2e-3); expect(value(ask('phase', { method: 'two', a: 'ethanol', b: 'water', p: '1 atm', x: '0.3', A12: '1.6798', A21: '0.9227' }), 'Azeotrope')).toMatch(/0\.9\d+ and 78\.\d+ °C/) })
  it('flash keeps the matter', () => { const a = ask('phase', { method: 'flash', T: '105 °C', p: '1 atm', feed: 'benzene 0.4\ntoluene 0.35\no-xylene 0.25' }), v = nums(a)[0], rows = (a.steps![0] as { rows: unknown[][] }).rows ?? []; expect(v).toBeGreaterThan(0.2); for (const r of rows) expect((1 - v) * Number(r[3]) + v * Number(r[4])).toBeCloseTo(Number(r[1]), 4) })
})
describe('energy and equilibrium', () => {
  it.each<[string, number]>([['CH4', 4.217], ['N2', 3.502], ['CO2', 4.467], ['O2', 3.535], ['NH3', 4.269], ['SO2', 4.796]])('heat capacity of %s', (f, cp) => near([cpOf(THERMO.find(q => q.f === f && q.state === 'g')!, T0) / RG], [cp], 2e-3))
  it('burning methane, and lime', () => { near(nums(ask('equil', { method: 'energy', rx: 'CH4 + 2 O2 -> CO2 + 2 H2O', T: '25 °C' })), [-890649, -818157]); expect(parseFloat(value(ask('equil', { method: 'energy', rx: 'CaCO3 -> CaO + CO2', T: '900 °C' }), 'K is 1 at'))).toBeGreaterThan(850) })
  it('water-gas shift', () => { const a = ask('equil', { method: 'mix', rx: 'CO + H2O(g) -> CO2 + H2', T: '1000 K', p: '1 bar', feed: 'CO 1, H2O(g) 1', K: '1' }); near(nums(a), [0.5], 1e-8) })
  it('flame of methane with 20% more air than needed', () => near([nums(ask('enthalpy', { method: 'flame', rx: 'CH4 + 2 O2 -> CO2 + 2 H2O(g)', how: 'batch', feed: 'CH4 1, O2 2.4, N2 9.03', X: '100%', T1: '25 °C' }))[0] + 273.15], [2066], 2e-3))
})
describe('balances', () => {
  const sheet = (t: string) => ask('balance', { method: 'sheet', sheet: t }), row = (a: NumAnswer, s: string) => (a.steps![0] as { rows: (string | number)[][] }).rows.find(r => r[0] === s)!.slice(1).map(Number)
  it('recycle of a crystallizer', () => { const a = sheet('F 100 kg/h, salt 10%, water rest\nevaporator: F + R -> W + C\nW pure water\nC salt 50%\ncrystallizer: C -> P + R\nP salt 95%\nR salt 40%'); near(nums(a), [89.4737, 10.5263]); near(row(a, 'R'), [47.3684, 18.9474]) })
  it('ammonia with a purge', () => { const a = sheet('F 100 mol/s, N2 24.75%, H2 74.25%, Ar 1%\nmixer: F + R -> M\nreact M -> Q: N2 + 3 H2 -> 2 NH3, 25% of N2\ncondenser: Q -> P + S\nP pure NH3\nP has 100% of NH3 in Q\nsplit S -> R 95% + G'); near([row(a, 'P')[0]], [2 * 24.75 * 0.25 / (1 - 0.75 * 0.95)]); near([row(a, 'G')[0] + 2 * row(a, 'P')[0]], [100]) })
  it('a bypass whose share is not known', () => { const a = sheet('F 100 kg/h, salt 5%, water rest\nsplit F -> A + B\nevaporator: A -> W + C\nW pure water\nC salt 40%\nmixer: C + B -> P\nP salt 20%'); near(nums(a), [75, 25]); near(row(a, 'A'), [600 / 7]) })
  it('explains what is missing or wrong', () => { expect(() => sheet('F 100, salt 5%, water rest\nevaporator: F -> W + P\nW pure water')).toThrow(/One more fact/); expect(() => sheet('F 100, salt 5%, water rest\nevaporator: F -> W + P\nW 80 pure water\nP salt 10%')).toThrow(/contradict/) })
  it('a tank in time', () => near(nums(ask('balance', { method: 'tank', V: '100 L', q1: '5 L/min', c1: '2', q2: '', c0: '0', k: '0', t: '30 min' })), [2 * (1 - Math.exp(-1.5))], 1e-5))
})
describe('separation and transfer', () => {
  it('Fenske, and stages', () => { const f = { by: 'alpha', alpha: '2.5', xF: '0.5', xD: '0.95', xB: '0.05', q: '1', R: '' }; expect(parseFloat(value(ask('distill', { method: 'short', ...f }), 'Fewest stages'))).toBeCloseTo(2 * Math.log(19) / Math.log(2.5), 3); const Rm = (0.95 - 2.5 / 3.5) / (2.5 / 3.5 - 0.5); for (const method of ['short', 'mccabe']) expect(parseFloat(value(ask('distill', { method, ...f }), 'Least reflux ratio'))).toBeCloseTo(Rm, 3) })
  it('Rayleigh with a constant volatility', () => { const [W] = nums(ask('distill', { method: 'batch', by: 'alpha', alpha: '2.5', xF: '0.5', xW: '0.2', F: '100 mol' })); near([Math.log(100 / W)], [Math.log((0.5 * 0.8) / (0.2 * 0.5)) / 1.5 + Math.log(0.8 / 0.5)], 1e-5) })
  it('absorption and extraction', () => { near(nums(ask('absorb', { method: 'gas', y1: '0.02', y2: '0.001', x2: '0', m: '1.2', G: '40 mol/s', L: '48 mol/s', H: '' })), [19], 1e-4); near(nums(ask('absorb', { method: 'cross', F: '100 kg', xF: '0.05', S: '150 kg', K: '1.5', n: '3', xR: '' })), [0.05 / 1.75 ** 3]); near(nums(ask('absorb', { method: 'counter', F: '100 kg', xF: '0.05', S: '100 kg', K: '1', n: '4', xR: '' })), [0.01]) })
  it('drying and air', () => { near(nums(ask('drying', { method: 'dryer', M: '1000 kg/h', w1: '40%', w2: '5%', h1: '', h2: '' })), [1000 - 600 / 0.95]); const a = ask('drying', { method: 'air', T: '30 °C', rh: '60%', p: '1 atm', T2: '' }); near(nums(a), [0.01604], 2e-3); expect(value(a, 'Dew point')).toMatch(/^21\.[34]/); expect(value(a, 'Wet bulb temperature')).toMatch(/^23\.8/) })
  it('diffusion', () => { near(nums(ask('diffuse', { method: 'film', D: '1e-9 m^2/s', L: '0.1 mm', c1: '100', c2: '20', Kp: '1', A: '' })), [8e-4]); near(nums(ask('diffuse', { method: 'deep', D: '1e-10 m^2/s', t: '10000 s', x: '2 mm', c1: '1', c2: '0' })), [0.1572992], 1e-5) })
})
describe('every example', () => {
  it.each(CHEM.flatMap(t => t.examples.map((e, i) => [t.id, t.tags![i], e, t] as const)))('%s: %s', (id, tag, e, t) => {
    expect(tag).toBeTruthy(); for (const b of t.boxes) expect(b.k in e, `${b.k} is shown`).toBe(!b.when || b.when(e as never)); const a = ask(id as ChemId, e as Q); expect(a.say).toBeTruthy(); expect(a.ok).not.toBe(false); for (const l of [a.facts.filter(f => f.tex), a.facts.filter(f => !f.tex)]) expect(new Set(l.map(f => f.name)).size, l.map(f => f.name).join()).toBe(l.length)
    expect(JSON.stringify([a.say, a.notes, a.warnings, a.facts, a.proof])).not.toMatch(/—|NaN(?!O)|undefined/)
  })
})
describe('odd input', () => {
  const words = ['', '0', '-1', 'abc', '1e9', '5 kg', '90°', '1, 2', '0.5']
  it.each(CHEM.map(t => [t.id, t] as const))('%s answers or explains', (id, t) => {
    const bad: string[] = []; for (const ex of t.examples) for (const k of Object.keys(ex)) { if (k === 'method') continue; const b = t.boxes.find(q => q.k === k)!; for (const w of b.kind === 'choice' ? b.options!.map(o => o[0]) : words) { const q = { ...Object.fromEntries(t.boxes.map(x => [x.k, x.or ?? ''])), ...ex, [k]: w }; try { const a = solveChem(id as ChemId, new Reader(q as Q, emptyScope(), true)); if (/NaN(?!O)|undefined|Infinity|no value|∞/.test(JSON.stringify(a, (_, v) => (typeof v === 'number' && !Number.isFinite(v) ? 'NaN' : v)))) bad.push(`${ex.method} ${k}=${w}: a value is missing`) } catch (e) { if (!(e instanceof MathError)) bad.push(`${ex.method} ${k}=${w}: ${String(e)}`) } } }
    expect(bad).toEqual([])
  })
})
describe('typed requests', () => {
  const read = (q: string) => interpret(q, { scope: emptyScope(), matrices: [] }) as { op: string; topic?: string; fields?: Q }
  it.each<[string, ChemId, Q]>([['balance C3H8 + O2 -> CO2 + H2O', 'reaction', { rx: 'C3H8 + O2 -> CO2 + H2O' }], ['Balance the equation Fe + O2 -> Fe2O3', 'reaction', { rx: 'Fe + O2 -> Fe2O3' }], ['molar mass of H2SO4', 'moles', { f: 'H2SO4' }], ['how many moles are in 10 g of NaCl?', 'moles', { m: '10 g', f: 'NaCl' }], ['pH of 0.1 M acetic acid', 'solution', { kind: 'wa', c: '0.1 mol/L', pk: '4.76' }], ['dilute 10 mL of 2 M to 0.5 M', 'solution', { V1: '10 mL', c2: '0.5 mol/L', V2: '' }], ['phase diagram of ethanol and water', 'phase', { a: 'ethanol', b: 'water', A12: '1.6798' }], ['boiling point of ethanol at 0.5 bar', 'phase', { a: 'ethanol', p: '0.5 bar' }], ['fugacity of carbon dioxide at 50 °C and 60 bar', 'realgas', { gas: 'co2', p: '60 bar' }], ['flame temperature of methane', 'enthalpy', { feed: 'CH4 1, O2 2, N2 7.52' }], ['dew point of air at 30 °C and 60%', 'drying', { rh: '60%' }], ['gibbs energy of N2 + 3 H2 -> 2 NH3 at 400 °C', 'equil', { T: '400 °C' }], ['mass balance: F 100, salt 5%, water rest; F -> W + P; W pure water; P salt 25%', 'balance', { method: 'sheet' }], ['McCabe-Thiele diagram', 'distill', { method: 'mccabe' }], ['CSTR', 'reactor', {}], ['chemical engineering', 'reaction', {}]])('%s', (q, topic, f) => { const i = read(q); expect(i.topic).toBe(topic); expect(i.fields).toMatchObject(f) })
  it.each(['sum of 3 and 4', 'convert 5 bar to kPa', 'boiling point of water at 0.5 bar', 'energy balance', 'heat equation', 'ideal gas', 'mass 5 kg', 'solve x + y = 3', 'mean of 2, 4 and 9'])('%s stays what it was', q => { let t: string | undefined; try { t = read(q).topic } catch { t = undefined } expect(CHEM.some(x => x.id === t)).toBe(false) })
})
