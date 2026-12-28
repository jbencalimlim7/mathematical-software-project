import { describe, expect, it } from 'vitest'
import { PHYSICAL } from '../src/engine/constants'
import { emptyScope } from '../src/engine/evaluate'
import { nullspace, rounded, sigFigs } from '../src/engine/measure/work'
import { solveNumerical } from '../src/engine/numerical'
import type { NumAnswer, UnitId } from '../src/engine/numerical/types'
import { num } from '../src/engine/ast'
import { approx } from '../src/engine/evalnum'
import { Q } from '../src/engine/rational'
import { convertExpr, engineering, kindOf, KINDS, pairOf, parseUnit, PREFIXES, tryUnit, UNITS, unitText } from '../src/engine/units'
import { interpret } from '../src/nl/interpret'
import { run } from '../src/nl/run'

const conv = (v: number, a: string, b: string) => approx(convertExpr(num(Q.parse(String(v))), ...pairOf(a, b)), 20).re.toNumber()
const ask = (topic: UnitId, fields: Record<string, string>): NumAnswer => solveNumerical({ topic, fields: { letters: '', ...fields } }, emptyScope())
const value = (topic: UnitId, fields: Record<string, string>) => { const m = /^approx\((.*)\)$/.exec(ask(topic, fields).store)!; return Number(m[1].replace(/\*10\^\((-?\d+)\)/, 'e$1')) }
const words = (s: string) => interpret(s, { scope: emptyScope(), matrices: [] })

describe('conversion', () => {
  // Reference values: NIST SP 811 and the BIPM SI brochure
  it.each([[100, 'km/h', 'm/s', 27.777777777777779], [25, '°C', '°F', 77], [-40, '°F', '°C', -40], [0, 'K', '°C', -273.15], [491.67, '°R', '°C', 0], [1, 'atm', 'psi', 14.695948775513], [1, 'BTU', 'J', 1055.05585262], [1, 'hp', 'W', 745.69987158227], [1, 'slug', 'kg', 14.593902937206], [1, 'pc', 'ly', 3.261563777167], [1, 'lbf ft', 'N m', 1.3558179483314], [1, 'gal/min', 'L/s', 0.0630901964], [3000, 'rpm', 'Hz', 50], [60, 'Hz', 'rad/s', 376.99111843077], [180, '°', 'rad', Math.PI], [1, 'arcsec', 'rad', 4.8481368110954e-6], [1, 'Oe', 'A/m', 79.577471545948], [1, 'fc', 'lx', 10.763910416709722], [1, 'Ah', 'C', 3600], [1, 'eV', 'J', 1.602176634e-19], [1, 'cal/(g K)', 'J/(kg K)', 4184], [1, 'GiB', 'MB', 1073.741824], [1, 'Ci', 'GBq', 37], [1, 'cP', 'mPa s', 1], [1, 'acre', 'ft^2', 43560], [1, 'mi^2', 'acre', 640], [1, 'lb/ft^3', 'kg/m^3', 16.018463373960], [1, 'TR', 'BTU/h', 12000], [6.5, 'L/(100 km)', 'mL/km', 65]] as [number, string, string, number][])('%s %s is %s', (v, a, b, w) => expect(conv(v, a, b)).toBeCloseTo(w, 12 - Math.max(0, Math.ceil(Math.log10(Math.abs(w) || 1)))))
  it('goes back to the same number for every pair in the menus', () => { for (const l of Object.values(UNITS)) { const ids = Object.keys(l); for (const a of ids) for (const b of [ids[0], ids[ids.length - 1]]) { const x = convertExpr(num(Q.of(37, 5)), ...pairOf(a, b)), y = approx(convertExpr(x, ...pairOf(b, a)), 20).re.toNumber(); expect(Math.abs(y - 7.4)).toBeLessThan(1e-12) } } })
  it('takes every prefix from quecto to quetta', () => { expect(PREFIXES.length).toBe(24); for (const [s, n, e] of PREFIXES) { expect(parseUnit(`${s}m`).k.eq(Q.of(10).pow(e))).toBe(true); expect(unitText(parseUnit(`${n}meters`).parts)).toBe(`${s}m`) } })
  it.each([['kilometers per hour', 'km/h'], ['meters per second squared', 'm/s²'], ['pounds per square inch', 'psi'], ['square feet', 'ft²'], ['kg m² s⁻²', 'kg·m²/s²'], ['min', 'min'], ['Pa', 'Pa'], ['mPa', 'mPa'], ['MPa', 'MPa'], ['nmi', 'nmi'], ['ft', 'ft'], ['cd', 'cd'], ['kilowatt-hours', 'kWh'], ['cubic meters per second', 'm³/s'], ['J/kg/K', 'J/(kg·K)']])('reads %s', (t, w) => expect(unitText(parseUnit(t).parts)).toBe(w))
  it('refuses what is not a unit, or measures something else', () => { for (const t of ['blorp', 'm+s', 'ton', 'at', 'sin', 'to']) expect(tryUnit(t)).toBeNull(); expect(() => conv(1, 'kg', 'm')).toThrow(/mass.*length/); expect(() => conv(1, 'N', 'J')).toThrow(/different/) })
  it('knows the units of all constants and quantities', () => { for (const c of PHYSICAL) if (c.unit) expect(tryUnit(c.unit), c.unit).not.toBeNull(); for (const [n, u] of KINDS) expect(kindOf(parseUnit(u).dim)!.name).toBe(n) })
  it('chooses a prefix', () => { const f = (v: number, u: string) => { const e = engineering(v, parseUnit(u)); return e && `${+e.v.toPrecision(6)} ${unitText(e.u.parts)}` }; expect(f(0.00045, 'A')).toBe('450 µA'); expect(f(1000, 'g')).toBe('1 kg'); expect(f(5000, 'kg')).toBe('5 Mg'); expect(f(7200, 's')).toBeNull(); expect(f(0.002, 's')).toBe('2 ms'); expect(f(5, 'ft')).toBeNull() })
})
describe('formulas with units', () => {
  it.each([[{ f: 'm a', letters: 'm = 1200 kg\na = 2.5 m/s^2' }, 3000], [{ f: '5 ft + 3 in', want: 'cm' }, 160.02], [{ f: '100 km / 2 h', want: 'm/s' }, 13.888888888889], [{ f: '1/2 m v^2', letters: 'm = 1500 kg, v = 90 km/h', want: 'kJ' }, 468.75], [{ f: 'integral(k x, x, 0 cm, 12 cm)', letters: 'k = 250 N/m', want: 'J' }, 1.8], [{ f: 'diff(1/2 g t^2, t)', letters: 'g = 9.81 m/s^2\nt = 3 s' }, 29.43], [{ f: 'n R_gas T / V', letters: 'n = 2 mol\nT = 25 °C\nV = 10 L', want: 'bar' }, 4.95791405872], [{ f: '80 °C - 20 °C', want: 'K' }, 60], [{ f: 'sqrt(2 g h)', letters: 'g = 9.81 m/s^2\nh = 20 m' }, Math.sqrt(392.4)], [{ f: 'sin(30°)' }, 0.5], [{ f: '2^3 m + 10^-2 km', want: 'm' }, 18], [{ f: '3 [kg] * 2 [m/s^2]', want: 'N' }, 6], [{ f: '2 smoot', own: '1 smoot = 1.7018 m', want: 'm' }, 3.4036], [{ f: '2 N m * 3000 rpm', want: 'W' }, 628.31853071796]] as [Record<string, string>, number][])('%j', (f, w) => expect(value('uwork', f)).toBeCloseTo(w, 9))
  it('keeps a letter apart from a unit with the same name', () => expect(value('uwork', { f: '2 m g h', letters: 'm = 3 kg\ng = 10 m/s^2\nh = 4 m' })).toBe(240))
  it('refuses to add different things', () => { expect(() => ask('uwork', { f: '5 kg + 3 m' })).toThrow(/mass.*length.*cannot be added/); expect(() => ask('uwork', { f: 'e^(3 s)' })).toThrow(/pure number/); expect(() => ask('uwork', { f: '5 kg * 2 m/s^2', want: 'J' })).toThrow(/force/); expect(() => ask('uwork', { f: 'sin(3 m)' })).toThrow(/pure number/) })
  it('draws the result against a letter', () => { const p = ask('uwork', { f: '1/2 m v^2', letters: 'm = 1500 kg\nv = 90 km/h', want: 'kJ', over: 'v' }).plots[0]; expect(p.xLabel).toBe('v in km/h'); const q = p.series[0].points; expect(q[q.length - 1][0]).toBeCloseTo(180, 9); expect(q[q.length - 1][1]).toBeCloseTo(1875, 6) })
})
describe('dimensions', () => {
  const all = 'v: speed\nu: speed\na: acceleration\ns: length\nt: time\nm: mass\nF: force\nE: energy\nP: pressure\nr: density\ng: acceleration\nh: length'
  it.each([['v^2 = u^2 + 2 a s', true], ['s = u t + 1/2 a t^2', true], ['E = m v', false], ['E = 1/2 m v^2 + m g h', true], ['F = m a + E/s', true], ['P + 1/2 r v^2 + r g h = P', true], ['s = v t + a t', false], ['v = sqrt(2 g h)', true], ['s = v sin(t)', false], ['F = diff(m v, t)', true], ['s = integral(v, t)', true], ['v = 0', true]])('%s: %s', (f, ok) => expect(ask('ucheck', { f, letters: all }).ok).toBe(ok))
  it('works out the unit of a letter', () => { const f = (e: string, n: string) => ask('ucheck', { f: e, letters: all }).tables.find(t => t.title === 'Units that were worked out')!.rows.find(r => r[0] === n)![1]; expect(f('F = G m m / s^2', 'G')).toBe('m³/(kg·s²)'); expect(f('s = A e^(-k t)', 'k')).toBe('1/s'); expect(f('F = k s^3', 'k')).toBe('kg/(m²·s²)') })
  it('says when a letter is not settled', () => expect(ask('ucheck', { f: 'A = B', letters: '' }).say).toMatch(/not settled/))
  it('finds dimensionless groups that are really dimensionless', () => { const a = ask('ugroups', { letters: 'd = 998 kg/m^3\nv = 1.5 m/s\nD = 5 cm\nm = 1 mPa*s' }); expect(a.facts.find(f => f.name === 'Value of group 1')!.value).toBe('0.000013360053'); expect(nullspace([[Q.of(1), Q.of(2), Q.of(3)], [Q.of(0), Q.of(1), Q.of(1)]], 3).map(g => g.map(String))).toEqual([['-1', '-1', '1']]) })
})
describe('solving with units', () => {
  it.each([[{ f: 'P = U^2 / R', letters: 'P = 1.5 kW\nU = 230 V', x: 'R' }, 35.266666666667], [{ f: 'T = 2 pi sqrt(L/g)', letters: 'T = 2 s\ng = 9.81 m/s^2', x: 'L', want: 'cm' }, 99.39608115], [{ f: 'm (T - A) = n (B - T)', letters: 'm = 2 kg\nA = 20 °C\nn = 1 kg\nB = 80 °C', x: 'T', want: '°C' }, 40], [{ f: 'q = a (e^(U/n) - 1) + U/R', letters: 'q = 5 mA\na = 1 pA\nn = 25.85 mV\nR = 1 kohm', x: 'U', want: 'mV' }, 574.1473392]] as [Record<string, string>, number][])('%j', (f, w) => expect(value('usolve', f)).toBeCloseTo(w, 6))
  it('solves a system', () => expect(ask('usolve', { f: 'I + J = 3 A\n10 ohm * I = 20 ohm * J', x: 'I, J' }).say).toContain('I = 2 A, J = 1 A'))
  it('refuses an equation that does not fit', () => { expect(() => ask('usolve', { f: 'x + 3 kg = 5 m', x: 'x' })).toThrow(/does not fit/); expect(() => ask('usolve', { f: 'F = m a', letters: 'F = 3 N' })).toThrow(/unknown/) })
})
describe('digits', () => {
  it('counts and rounds', () => { expect(['0.00450', '1200', '1.200e3', '100.0', '7'].map(sigFigs)).toEqual([3, 2, 4, 4, 1]); expect([[0.0045678, 3], [9.996, 3], [1234567, 4], [0.05, 4], [99.95, 3]].map(([v, n]) => rounded(v, n))).toEqual(['0.00457', '10.0', '1.235e6', '0.05000', '100']) })
  it('writes engineering notation', () => expect(ask('udigits', { x: '0.00045 A', digits: '2' }).say).toContain('450 × 10^−6 A'))
})
describe('typed requests', () => {
  it.each([['Convert 100 kilometers per hour to meters per second', '27.7777777778 m/s'], ['Convert 25 degrees Celsius to Fahrenheit', '77 °F'], ['how many feet are in 3 miles', '15840 ft'], ['convert 3000 rpm to rad/s', '314.159265359 rad/s'], ['37 C to F', '98.6 °F'], ['convert 5 C to mC', '5000 mC'], ['5 pounds in kg', '2.26796185 kg']])('%s', (s, w) => { const i = words(s); expect(i.op).toBe('convert'); expect(run(i, emptyScope()).result!.main.text).toBe(w) })
  it.each([['is F = m a dimensionally consistent', 'ucheck'], ['check whether E = m c is dimensionally consistent', 'ucheck'], ['Check whether this equation is dimensionally consistent', 'ucheck'], ['Calculate the force using this mass and acceleration', 'uwork'], ['calculate the force with mass 5 kg and acceleration 3 m/s^2', 'uwork'], ['10 kg * 9.8 m/s^2 in kN', 'uwork'], ['convert 6 ft 2 in to cm', 'uwork'], ['solve P = U^2/R for R with P = 1.5 kW and U = 230 V', 'usolve'], ['conversion table from inches to cm from 1 to 12', 'uconvert'], ['write 0.00045 A in engineering notation', 'udigits'], ['units of pressure', 'ulist'], ['dimensionless groups of d: density, v: speed, L: length, m: viscosity', 'ugroups']])('%s opens %s', (s, t) => { const i = words(s); expect(i.op === 'numerical' && i.topic).toBe(t); if (i.op === 'numerical' && i.run) expect(ask(i.topic as UnitId, i.fields).say).not.toBe('') })
  it('leaves algebra and money alone', () => { expect(words('3 x + 2 y').op).toBe('evaluate'); expect(words('5m + 3m').op).toBe('evaluate'); expect(words('500 yen to pesos').op).toBe('currency'); expect(words('convert 10 to binary').op).toBe('base'); expect(() => words('convert 1 ton to kg')).toThrow(/three tons/) })
})
