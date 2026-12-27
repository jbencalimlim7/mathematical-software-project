import { MathError } from './errors'
import { Q } from './rational'

/** Factor to the SI unit, exact by definition unless noted. */
const q = (s: string) => { const [a, b] = s.split('/'); return b ? Q.parse(a).div(Q.parse(b)) : Q.parse(a) }
const LB = '0.45359237', G0 = '9.80665'
const lbf = Q.parse(LB).mul(Q.parse(G0)), IN = Q.parse('0.0254')
export const UNITS: Record<string, Record<string, { label: string; k: Q; offset?: Q }>> = {
  Length: { m: { label: 'metre', k: q('1') }, km: { label: 'kilometre', k: q('1000') }, cm: { label: 'centimetre', k: q('0.01') }, mm: { label: 'millimetre', k: q('0.001') }, um: { label: 'micrometre', k: q('1e-6') }, nm: { label: 'nanometre', k: q('1e-9') }, in: { label: 'inch', k: IN }, ft: { label: 'foot', k: q('0.3048') }, yd: { label: 'yard', k: q('0.9144') }, mi: { label: 'mile', k: q('1609.344') }, nmi: { label: 'nautical mile', k: q('1852') }, au: { label: 'astronomical unit', k: q('149597870700') }, ly: { label: 'light-year', k: q('9460730472580800') } },
  Area: { 'm2': { label: 'square metre', k: q('1') }, 'km2': { label: 'square kilometre', k: q('1e6') }, 'cm2': { label: 'square centimetre', k: q('1e-4') }, ha: { label: 'hectare', k: q('1e4') }, acre: { label: 'acre', k: q('4046.8564224') }, 'ft2': { label: 'square foot', k: q('0.09290304') }, 'in2': { label: 'square inch', k: IN.mul(IN) } },
  Volume: { 'm3': { label: 'cubic metre', k: q('1') }, L: { label: 'litre', k: q('0.001') }, mL: { label: 'millilitre', k: q('1e-6') }, galUS: { label: 'gallon (US)', k: q('0.003785411784') }, galUK: { label: 'gallon (UK)', k: q('0.00454609') }, 'ft3': { label: 'cubic foot', k: q('0.028316846592') }, flozUS: { label: 'fluid ounce (US)', k: q('0.0000295735295625') } },
  Mass: { kg: { label: 'kilogram', k: q('1') }, g: { label: 'gram', k: q('0.001') }, mg: { label: 'milligram', k: q('1e-6') }, t: { label: 'tonne', k: q('1000') }, lb: { label: 'pound', k: q(LB) }, oz: { label: 'ounce', k: Q.parse(LB).div(Q.of(16)) }, st: { label: 'stone', k: Q.parse(LB).mul(Q.of(14)) } },
  Speed: { 'm/s': { label: 'metre per second', k: q('1') }, 'km/h': { label: 'kilometre per hour', k: q('5/18') }, mph: { label: 'mile per hour', k: q('0.44704') }, kn: { label: 'knot', k: q('1852/3600') }, 'ft/s': { label: 'foot per second', k: q('0.3048') } },
  Time: { s: { label: 'second', k: q('1') }, ms: { label: 'millisecond', k: q('0.001') }, min: { label: 'minute', k: q('60') }, h: { label: 'hour', k: q('3600') }, d: { label: 'day', k: q('86400') }, wk: { label: 'week', k: q('604800') } },
  Temperature: { K: { label: 'kelvin', k: q('1') }, C: { label: 'degree Celsius', k: q('1'), offset: q('273.15') }, F: { label: 'degree Fahrenheit', k: q('5/9'), offset: q('459.67') } },
  Pressure: { Pa: { label: 'pascal', k: q('1') }, kPa: { label: 'kilopascal', k: q('1000') }, bar: { label: 'bar', k: q('1e5') }, atm: { label: 'standard atmosphere', k: q('101325') }, mmHg: { label: 'millimetre of mercury', k: q('133.322387415') }, psi: { label: 'pound per square inch', k: lbf.div(IN.mul(IN)) }, 'kgf/cm2': { label: 'kilogram-force per cm²', k: q('98066.5') } },
  Energy: { J: { label: 'joule', k: q('1') }, kJ: { label: 'kilojoule', k: q('1000') }, cal: { label: 'calorie (thermochemical)', k: q('4.184') }, kcal: { label: 'kilocalorie', k: q('4184') }, Wh: { label: 'watt-hour', k: q('3600') }, kWh: { label: 'kilowatt-hour', k: q('3.6e6') }, eV: { label: 'electronvolt', k: q('1.602176634e-19') }, BTU: { label: 'BTU (IT)', k: q('1055.05585262') }, 'kgf·m': { label: 'kilogram-force metre', k: q(G0) } },
  Power: { W: { label: 'watt', k: q('1') }, kW: { label: 'kilowatt', k: q('1000') }, hp: { label: 'horsepower', k: lbf.mul(q('0.3048')).mul(Q.of(550)) }, PS: { label: 'metric horsepower', k: q('735.49875') } },
  Force: { N: { label: 'newton', k: q('1') }, kN: { label: 'kilonewton', k: q('1000') }, kgf: { label: 'kilogram-force', k: q(G0) }, lbf: { label: 'pound-force', k: lbf } },
}
export function findUnit(s: string): { cat: string; id: string } | null {
  const t = s.trim().replace(/^degrees?\s+/i, '').toLowerCase().replace(/²/g, '2').replace(/³/g, '3')
  const names: Record<string, string> = { feet: 'foot', inches: 'inch', celsius: 'C', fahrenheit: 'F', centigrade: 'C', meter: 'metre', kilometer: 'kilometre', centimeter: 'centimetre', millimeter: 'millimetre', liter: 'litre', milliliter: 'millilitre', gallon: 'gallon (US)', horsepower: 'horsepower', kph: 'km/h', lbs: 'lb', tonne: 'tonne', calorie: 'calorie (thermochemical)', atmosphere: 'standard atmosphere' }
  const w = names[t] ?? names[t.replace(/e?s$/, '')] ?? names[t.replace(/s$/, '')] ?? t
  for (const exact of [true, false]) for (const [cat, us] of Object.entries(UNITS)) for (const [id, u] of Object.entries(us)) {
    if (exact ? id === s.trim() || id === w : [id.toLowerCase(), u.label.toLowerCase(), `${u.label.toLowerCase()}s`].includes(w.toLowerCase().replace(/s per /, ' per ')) || u.label === w.replace(/s$/, '')) return { cat, id }
  }
  return null
}
export function convert(v: Q, from: string, to: string): Q {
  const cat = Object.values(UNITS).find(u => from in u && to in u)
  if (!cat) throw new MathError(`${from} and ${to} measure different things, so they cannot be converted`, 'dimension')
  const a = cat[from], b = cat[to]
  return v.add(a.offset ?? Q.of(0)).mul(a.k).div(b.k).sub(b.offset ?? Q.of(0))
}
