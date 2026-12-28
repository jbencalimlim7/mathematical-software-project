import { describe, expect, it } from 'vitest'
import { MathError } from '../src/engine/errors'
import { emptyScope } from '../src/engine/evaluate'
import { CIVIL, solveCivil } from '../src/engine/mechanics/civil'
import { MECH, solveMech } from '../src/engine/mechanics/mech'
import { azimuth, dms } from '../src/engine/mechanics/site'
import { atPressure, atTemperature } from '../src/engine/mechanics/water'
import { solveNumerical } from '../src/engine/numerical'
import { Reader } from '../src/engine/numerical/read'
import type { CivilId, MechId, NumAnswer } from '../src/engine/numerical/types'
import { interpret } from '../src/nl/interpret'

type Id = CivilId | MechId
const ask = (topic: Id, fields: Record<string, string>): NumAnswer => solveNumerical({ topic, fields }, emptyScope())
const nums = (a: NumAnswer) => (a.store ?? '').replace(/\*10\^\((-?\d+)\)/g, 'e$1').match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/g)!.map(Number)
const value = (a: NumAnswer, name: string) => a.facts.find(f => f.name === name)?.value as string ?? ''
const near = (a: number[], b: number[], rel = 1e-4) => b.forEach((v, i) => expect(Math.abs(a[i] - v)).toBeLessThanOrEqual(Math.max(Math.abs(v) * rel, 1e-9)))
const S = { E: '200 GPa', I: '8000 cm^4' }

describe('beams', () => {
  // Largest moments from the usual formulas: PL/4, wL²/8, wL²/12, 3PL/16, wL²/9√3
  it.each([['length 6 m\npin 0\nroller 6 m\npoint 3 m 20 kN', 30e3], ['length 8 m\npin 0\nroller 8 m\nload 0 to 8 m 5 kN/m', 40e3], ['length 6 m\nfixed 0\nfixed 6 m\nload 0 to 6 m 12 kN/m', -36e3], ['length 4 m\nfixed 0\nroller 4 m\npoint 2 m 16 kN', -12e3], ['length 6 m\npin 0\nroller 6 m\nload 0 to 6 m 0 to 9 kN/m', 9e3 * 36 / (9 * Math.sqrt(3))], ['length 3 m\nfixed 0\npoint 3 m 4 kN', -12e3]])('%s', (lines, M) => near(nums(ask('beam', { method: 'solve', lines, ...S })), [M]))
  it('deflection of a beam and of a cantilever', () => { expect(value(ask('beam', { method: 'solve', lines: 'length 6 m\npin 0\nroller 6 m\npoint 3 m 20 kN', ...S }), 'Largest deflection')).toBe('5.625 mm at 3 m'); expect(value(ask('beam', { method: 'solve', lines: 'length 3 m\nfixed 0\npoint 3 m 4 kN', E: '200 GPa', I: '1000 cm^4' }), 'Largest deflection')).toBe('18 mm at 3 m') })
  it('says when a beam is loose', () => expect(() => ask('beam', { method: 'solve', lines: 'length 6 m\nroller 0\nroller 6 m\nhinge 3 m\npoint 3 m 20 kN', ...S })).toThrow(MathError))
  it('chooses a section', () => near(nums(ask('beam', { method: 'size', lines: 'length 6 m\npin 0\nroller 6 m\nload 0 to 6 m 10 kN/m', E: '200 GPa', stress: '160 MPa', limit: 'L/300' })), [45e3 / 160e6, (5 * 10e3 * 6 ** 4) / (384 * 200e9 * 0.02)]))
})
describe('trusses and frames', () => {
  it('a triangle and a crane', () => { near(nums(ask('truss', { method: 'truss', lines: 'A 0 0\nB 4 0\nC 2 3\nAB BC CA\npin A\nroller B\nload C 0 -10 kN', E: '200 GPa', A: '20 cm^2' })), [10e3 / 3, -5e3 * Math.sqrt(13) / 3, -5e3 * Math.sqrt(13) / 3]); near(nums(ask('truss', { method: 'truss', lines: 'A 0 0\nB 0 2\nC 3 2\nAC BC AB\npin A\nroller B 90°\nload C 0 -8 kN', E: '200 GPa', A: '10 cm^2' })), [-8e3 * Math.sqrt(13) / 2, 12e3, 0]) })
  it('a loose truss is refused', () => expect(() => ask('truss', { method: 'truss', lines: 'A 0 0\nB 4 0\nC 4 3\nD 0 3\nAB BC CD DA\npin A\nroller B\nload D 10 kN 0', E: '200 GPa', A: '20 cm^2' })).toThrow(MathError))
})
describe('sections and columns', () => {
  it.each<[string, Record<string, string>, number[]]>([['rect', { b: '100', h: '200' }, [0.02, 6.66667e-5, 1.66667e-5]], ['circle', { d: '50' }, [Math.PI * 0.025 ** 2, Math.PI * 0.025 ** 4 / 4]], ['own', { lines: 'triangle 60 90' }, [0.0027, 60 * 90 ** 3 / 36 * 1e-12, 90 * 60 ** 3 / 36 * 1e-12]], ['own', { lines: 'rect 100 200 at -50 0\nhole rect 80 160 at -40 20' }, [0.0072, (100 * 200 ** 3 - 80 * 160 ** 3) / 12 * 1e-12]], ['tee', { b: '200', h: '200', tf: '20', tw: '20' }, [0.0076, 2.88007e-5]]])('%s', (method, f, v) => near(nums(ask('section', { method, ...f })), v))
  it('stresses of a rectangle', () => { near(nums(ask('bending', { method: 'rect', b: '100', h: '200', M: '5 kN m', V: '10 kN', N: '', sy: '' })), [-7.5e6, 0.75e6]); near(nums(ask('bending', { method: 'circle', d: '100', M: '', V: '10 kN', N: '', sy: '' })), [(4 / 3) * 10e3 / (Math.PI * 0.0025)], 1e-3) })
  it('Euler and Johnson', () => { const f = { method: 'buckle', ends: 'pp', shape: 'values', A: '28.5', I: '142', E: '200 GPa', sy: '235 MPa', P: '' }; near(nums(ask('column', { ...f, L: '4 m' })), [Math.PI ** 2 * 200e9 * 142e-8 / 16]); const s = 235e6, l = 1 / Math.sqrt(142 / 28.5) * 100; near(nums(ask('column', { ...f, L: '1 m' })), [28.5e-4 * s * (1 - s * l * l / (4 * Math.PI ** 2 * 200e9))]) })
})
describe('on the site', () => {
  it('directions', () => { expect(azimuth("N 45°30' E") * 180 / Math.PI).toBeCloseTo(45.5, 10); expect(azimuth('S 30 W') * 180 / Math.PI).toBeCloseTo(210, 10); expect(azimuth('125°30\'15"') * 180 / Math.PI).toBeCloseTo(125.504166667, 8); expect(dms(Math.PI / 3)).toBe('60°00\'00"'); expect(() => azimuth('N 95 E')).toThrow(MathError) })
  it.each<[string, Record<string, string>, number[]]>([['inverse', { A: '0, 0', B: '30, 40' }, [50, 36.8698976]], ['area', { corners: '0, 0\n4, 0\n4, 3' }, [6]], ['cross', { A: '0, 0', B: '100, 0', dir: '45', dir2: '315' }, [50, 50]], ['level', { reads: 'BM 100\nBS 1.5\nFS 0.5', known: '' }, [101]], ['traverse', { A: '0, 0', legs: 'N 0° E, 100\nN 90° E, 100\nS 0° E, 100\nS 90° W, 100', closed: 'yes', rule: 'compass' }, [0]], ['curve', { R: '300 m', delta: '90°', pi: '' }, [300, 150 * Math.PI]]])('%s', (method, f, v) => near(nums(ask('survey', { method, ...f })), v, 1e-6))
  it('areas and volumes', () => { near(nums(ask('ground', { method: 'offsets', dx: '1 m', w: '0, 1, 4, 9, 16' })), [64 / 3]); near(nums(ask('ground', { method: 'pit', b: '8', l: '12', h: '3', s: '1', swell: '' })), [504]); near(nums(ask('ground', { method: 'cutfill', dx: '10 m', ground: '1, -1', grade: '0, 0', b: '4', s: '0' })), [10, 10]) })
  it('Manning gives the same depth and flow', () => { const c = { shape: 'trap', b: '2 m', z: '1.5', n: '0.022', slope: '0.001' }, y = nums(ask('water', { method: 'depth', ...c, Q: '3 m^3/s' }))[0]; near(nums(ask('water', { method: 'flow', ...c, y: `${y} m` })), [3], 1e-9) })
})
describe('mechanics', () => {
  it.each<[MechId, Record<string, string>, number[]]>([
    ['forces', { method: 'sum', lines: '3 N right\n4 N up' }, [5, 53.1301]], ['forces', { method: 'body', lines: 'pin 0 0\nroller 5 0\nforce 2 0 10 kN down' }, [0, 6000, 4000]], ['forces', { method: 'moment', lines: '(2, 0) 100 N up', O: '0, 0' }, [200, 100]],
    ['friction', { method: 'incline', m: '10 kg', angle: '30°', mus: '0', muk: '', F: '' }, [-9.80665 / 2]], ['friction', { method: 'belt', mus: '0.5', wrap: '180°', F: '100 N', groove: '', d: '', n: '' }, [100 * Math.exp(Math.PI / 2)]],
    ['energy', { method: 'collide', m1: '2 kg', m2: '3 kg', v1: '5 m/s', v2: '0 m/s', e: '1' }, [-1, 4]], ['moving', { method: 'const', v0: '10 m/s', v: '0 m/s', a: '-5 m/s^2', t: '', s: '' }, [2, 10]], ['moving', { method: 'law', xt: 't^3', yt: '', t: '2' }, [12, 12]],
    ['turning', { method: 'power', P: '7.5 kW', M: '', n: '1450 rpm', d: '' }, [49.3929]], ['turning', { method: 'gears', teeth: '18, 54, 20, 80', n: '1200', M: '', eff: '', module: '' }, [12, 100]], ['turning', { method: 'inertia', kind: 'rod', m: '3 kg', L: '2 m', off: '1 m', n: '' }, [4]],
    ['vibration', { method: 'one', m: '1 kg', k: `${4 * Math.PI ** 2} N/m`, c: '', F0: '', f: '' }, [1]], ['vibration', { method: 'chain', masses: '1, 1', springs2: '1, 1, 1', F0: '', f: '', at: '' }, [1 / (2 * Math.PI), Math.sqrt(3) / (2 * Math.PI)]],
    ['strain', { method: 'constants', E: '200 GPa', nu: '0.25', G: '', K: '' }, [200e9, 80e9, 0.25, 133.333e9]], ['strain', { method: 'vessel', kind: 'cyl', p: '10 bar', d: '1000', t: '10', sy: '' }, [50e6]], ['torsion', { method: 'shaft', Tq: '500 N m', d: '40', di: '', L: '1 m', G: '80 GPa', tau: '', n: '' }, [16 * 500 / (Math.PI * 0.04 ** 3)]],
    ['heat', { method: 'mix', bodies: '1 kg 80 °C water\n1 kg 20 °C water' }, [50]], ['heat', { method: 'wall', layers: '0.2 m 0.5 brick', Ti: '20 °C', To: '0 °C', A: '10 m^2', hi: '', ho: '' }, [500]], ['heat', { method: 'exchange', h1: '90 °C', h2: '60 °C', c1: '20 °C', c2: '50 °C', U: '500', Q: '100 kW', flow: 'counter' }, [5]],
    ['engine', { method: 'otto', gas: 'own', Rs: '287', cp: '1004.5', T1: '20 °C', p1: '1 bar', ratio: '8', T3: '2000 °C', flow: '' }, [1 - 8 ** -0.4]], ['engine', { method: 'carnot', Th: '600 K', Tc: '300 K', Qh: '', W: '' }, [0.5]],
    ['pressure', { method: 'gate', fluid: 'own', rho: '1000', b: '2 m', h: '3 m', top: '', angle: '' }, [1000 * 9.80665 * 1.5 * 6]], ['pressure', { method: 'press', F: '100 N', d1: '20', d2: '200', s: '' }, [10000]], ['pipeflow', { method: 'jet', fluid: 'water', h: '5 m', d: '20', Cd: '1', Dt: '', H: '' }, [Math.sqrt(2 * 9.80665 * 5)]],
  ])('%s %o', (id, f, v) => near(nums(ask(id, f)), v))
  it('the first law holds in every process', () => { for (const [kind, end] of [['T', { p2: '5 bar' }], ['p', { T2: '100 °C' }], ['V', { T2: '100 °C' }], ['s', { V2: '0.3 m^3' }], ['n', { p2: '3 bar' }]] as const) { const a = ask('gas', { method: 'process', kind, n: '1.3', gas: 'air', p1: '1 bar', V1: '1 m^3', T1: '20 °C', p2: '', V2: '', T2: '', ...end }), [W, Q] = nums(a), u = value(a, 'Change of the inner energy').replace('−', '-').split(' '), U = Number(u[0]) * (u[1] === 'kJ' ? 1000 : 1); expect(Math.abs(Q - W - U)).toBeLessThan(20) } })
  it('friction factor: laminar flow and the Colebrook equation', () => { const p = { method: 'pipe', fluid: 'own', rho: '1000', mu: '0.001', d: '100', L: '100 m', K: '', dz: '', eff: '' }, f = Number(value(ask('pipeflow', { ...p, Q: '10 L/s', eps: '0.1' }), 'Friction factor of Darcy')), Re = 1000 * (0.04 / Math.PI / 0.01) * 0.1 / 0.001; expect(1 / Math.sqrt(f)).toBeCloseTo(-2 * Math.log10(0.001 / 3.7 + 2.51 / (Re * Math.sqrt(f))), 3) })
  it('needed pipe and flow undo the loss', () => { const p = { fluid: 'water', L: '60 m', eps: '0.045', K: '3', dz: '2 m', eff: '' }, Q = nums(ask('pipeflow', { method: 'flow', ...p, dp: '50 kPa', d: '50' }))[0], back = nums(ask('pipeflow', { method: 'pipe', ...p, Q: `${Q} m^3/s`, d: '50' }))[0]; near([back], [50e3], 1e-8); near(nums(ask('pipeflow', { method: 'size', ...p, dp: '50 kPa', Q: `${Q} m^3/s` })), [0.05], 1e-8) })
  it('water and steam follow the steam tables', () => { const a = atTemperature(373.15); near([a.p, a.rl, a.rg, a.hl, a.hg, a.sl, a.sg], [101418, 958.35, 0.5982, 419170, 2675600, 1307.2, 7354.1], 3e-4); const b = atPressure(1e6); near([b.T - 273.15, b.hl, b.hg, b.sl, b.sg], [179.88, 762520, 2777100, 2138.1, 6585], 3e-4) })
})
describe('odd input', () => {
  const words = ['', '0', '-1', 'abc', '1e9', '5 kg', '90°', '1, 2', '0.5']
  it.each([...MECH.map(t => [t.id, t, solveMech] as const), ...CIVIL.map(t => [t.id, t, solveCivil] as const)])('%s answers or explains', (id, t, solve) => {
    const bad: string[] = []; for (const ex of t.examples) for (const k of Object.keys(ex)) { if (k === 'method') continue; const b = t.boxes.find(q => q.k === k)!; for (const w of b.kind === 'choice' ? b.options!.map(o => o[0]) : words) { const q = { ...Object.fromEntries(t.boxes.map(x => [x.k, x.or ?? ''])), ...ex, [k]: w }; try { const a = solve(id as never, new Reader(q, emptyScope(), true)); if (/NaN|undefined|Infinity|no value|∞/.test(JSON.stringify(a, (_, v) => (typeof v === 'number' && !Number.isFinite(v) ? 'NaN' : v)))) bad.push(`${ex.method} ${k}=${w}: a value is missing`) } catch (e) { if (!(e instanceof MathError)) bad.push(`${ex.method} ${k}=${w}: ${(e as Error).message}`) } } }
    expect(bad).toEqual([])
  })
})
describe('typed requests', () => {
  const read = (q: string) => interpret(q, { scope: emptyScope(), matrices: [] }) as { op: string; topic?: string; fields?: Record<string, string> }
  it.each<[string, string, Record<string, string>]>([['6 m beam with 30 kN at 2 m and 5 kN/m', 'beam', { lines: 'length 6 m\npin 0 m\nroller 6 m\npoint 2 m 30 kN\nload 0 m to 6 m 5 kN/m' }], ['bending moment diagram of a 3 m cantilever with 4 kN at the end', 'beam', { lines: 'length 3 m\nfixed 0 m\npoint 3 m 4 kN' }], ['bending moment diagram of the beam', 'beam', {}], ['moment of inertia of a 100 x 200 mm rectangle', 'section', { method: 'rect', b: '100 mm', h: '200 mm' }], ['resultant of 40 N at 30° and 60 N at 135°', 'forces', { lines: '40 N at 30°\n60 N at 135°' }], ['free body diagram', 'forces', { method: 'body' }], ['torque of 7.5 kW at 1450 rpm', 'turning', { P: '7.5 kW', n: '1450 rpm' }], ['natural frequency of 10 kg and 4 kN/m', 'vibration', { m: '10 kg', k: '4 kN/m' }], ['boiling point of water at 0.5 bar', 'steam', { ps: '0.5 bar' }], ['pressure at 30 m depth in sea water', 'pressure', { fluid: 'sea', h: '30 m' }], ['carnot efficiency between 500 °C and 20 °C', 'engine', { Th: '500 °C', Tc: '20 °C' }], ['reynolds number of water at 2 m/s in a 50 mm pipe', 'pipeflow', { d: '50 mm' }], ['distance and bearing from 1000, 2000 to 1120, 2087', 'survey', { A: '1000, 2000', B: '1120, 2087' }], ['truss analysis', 'truss', { method: 'truss' }], ['stopping distance from 90 km/h at 7 m/s^2', 'moving', { a: '-7 m/s^2' }], ['heat to warm 1.5 kg of water from 15 to 100 °C', 'heat', { m: '1.5 kg' }], ['steam table', 'steam', {}]])('%s', (q, topic, f) => { const i = read(q); expect(i).toMatchObject({ op: 'numerical', topic }); expect(i.fields).toMatchObject(f) })
  it.each(['sum of 3 and 4', 'convert 5 bar to kPa', '5 kN * 2 m', 'power set of {1,2}', 'resonance', 'principal stresses', 'heat equation', 'throw a ball at 20 m/s'])('%s stays what it was', q => { const t = read(q).topic; expect([...MECH, ...CIVIL].some(x => x.id === t)).toBe(false) })
})
