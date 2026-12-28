import { type Expr, num, PI } from './ast'
import { MathError } from './errors'
import { Q, Q0, Q1 } from './rational'
import { add_, div_, mul_, pow_, sub_ } from './simplify'

/**
 * Units and their dimensions. A unit is an exact factor to the SI, a power of pi, and nine exponents.
 * Angles and bits have a place of their own, so that turns are not mixed up with hertz.
 */
export const BASE = ['m', 'kg', 's', 'A', 'K', 'mol', 'cd', 'rad', 'bit'] as const
export type Dim = readonly Q[]
export interface Part { /** How it is shown. */ s: string; name: string; e: Q }
export interface Unit {
  k: Q; /** The factor also has this power of pi. */ pi: number; dim: Dim; parts: Part[]
  /** Added before the factor, for temperatures that do not start at absolute zero. */
  off?: Q
  /** It counts whole turns or events: Hz, rpm. */
  turns?: boolean
  /** Its factor was measured and is not exact. */
  measured?: boolean
}
export const NONE: Dim = BASE.map(() => Q0)
const RAD = 7
export const dimMul = (a: Dim, b: Dim, k: Q = Q1): Dim => a.map((v, i) => v.add(b[i].mul(k)))
export const dimPow = (a: Dim, k: Q): Dim => a.map(v => v.mul(k))
export const dimEq = (a: Dim, b: Dim) => a.every((v, i) => i === RAD || v.eq(b[i]))
export const isNone = (a: Dim) => dimEq(a, NONE)

export const PREFIXES: [string, string, number][] = [['Q', 'quetta', 30], ['R', 'ronna', 27], ['Y', 'yotta', 24], ['Z', 'zetta', 21], ['E', 'exa', 18], ['P', 'peta', 15], ['T', 'tera', 12], ['G', 'giga', 9], ['M', 'mega', 6], ['k', 'kilo', 3], ['h', 'hecto', 2], ['da', 'deca', 1], ['d', 'deci', -1], ['c', 'centi', -2], ['m', 'milli', -3], ['µ', 'micro', -6], ['n', 'nano', -9], ['p', 'pico', -12], ['f', 'femto', -15], ['a', 'atto', -18], ['z', 'zepto', -21], ['y', 'yocto', -24], ['r', 'ronto', -27], ['q', 'quecto', -30]]
const BINARY: [string, string, number][] = [['Ki', 'kibi', 10], ['Mi', 'mebi', 20], ['Gi', 'gibi', 30], ['Ti', 'tebi', 40]]
const ten = (k: number) => Q.of(10).pow(k), two = (k: number) => Q.of(2).pow(k)

/**
 * Symbols (the first one is shown) | names, with irregular plurals | factor | unit of the factor | flags.
 * Flags: p takes prefixes, B only the large ones, b takes binary prefixes too, t counts turns, ~ was measured, π and 1/π are powers of pi.
 */
const LIST = `N|newton|1|kg m/s2|p
Pa|pascal|1|N/m2|p
J|joule|1|N m|p
W|watt|1|J/s|p
C|coulomb|1|A s|p
V|volt|1|W/A|p
F|farad|1|C/V|p
Ω,ohm,Ohm|ohm|1|V/A|p
S|siemens|1|A/V|p
Wb|weber|1|V s|p
T|tesla|1|Wb/m2|p
H|henry,henries|1|Wb/A|p
Hz|hertz|1|1/s|pt
Bq|becquerel|1|1/s|pt
sr|steradian|1|rad2|p
lm|lumen|1|cd sr|p
lx|lux|1|lm/m2|p
Gy|gray|1|J/kg|p
Sv|sievert|1|J/kg|p
kat|katal|1|mol/s|p
in|inch,inches|0.0254|m|
ft|foot,feet|0.3048|m|
yd|yard|0.9144|m|
mi|mile|1609.344|m|
nmi,NM|nautical mile|1852|m|
mil,thou|mil|0.0000254|m|
fur|furlong|201.168|m|
ftm|fathom|1.8288|m|
Å,ang|angstrom,ångström|1e-10|m|
au,AU|astronomical unit|149597870700|m|
ly|light-year,light year|9460730472580800|m|
pc|parsec|96939420213600000|m|p1/π
ha|hectare|10000|m2|
ac,acre|acre|4046.8564224|m2|
barn|barn|1e-28|m2|
L,l|liter,litre|0.001|m3|p
cc|cubic centimeter,cubic centimetre|1e-6|m3|
gal,galUS|gallon,US gallon,gallon (US)|0.003785411784|m3|
galUK|imperial gallon,UK gallon,gallon (UK)|0.00454609|m3|
qt|quart|0.000946352946|m3|
pt|pint|0.000473176473|m3|
cup|cup|0.0002365882365|m3|
floz,flozUS,fl_oz|fluid ounce,fluid ounce (US)|0.0000295735295625|m3|
tbsp|tablespoon|0.00001478676478125|m3|
tsp|teaspoon|0.00000492892159375|m3|
bbl|barrel|0.158987294928|m3|
t|tonne,metric ton|1000|kg|B
lb,lbs,lbm|pound|0.45359237|kg|
oz|ounce|0.028349523125|kg|
st|stone|6.35029318|kg|
gr|grain|0.00006479891|kg|
ozt|troy ounce|0.0311034768|kg|
ct|carat|0.0002|kg|
tonUS|short ton,US ton|907.18474|kg|
tonUK|long ton,UK ton|1016.0469088|kg|
slug|slug|8896443230521/609600000000|kg|
u,amu|atomic mass unit|1.66053906892e-27|kg|~
Da|dalton|1.66053906892e-27|kg|p~
min|minute|60|s|
h,hr,hrs|hour|3600|s|
d|day|86400|s|
wk|week|604800|s|
mo|month|2629800|s|
yr|year|31557600|s|
mph|mile per hour,miles per hour|0.44704|m/s|
kph,kmh|kilometer per hour|5/18|m/s|
kn|knot|1852/3600|m/s|
g0,gn|standard gravity|9.80665|m/s2|
kgf,kp|kilogram-force|9.80665|N|
lbf|pound-force|4.4482216152605|N|
ozf|ounce-force|0.27801385095378125|N|
kip|kip|4448.2216152605|N|
dyn|dyne|0.00001|N|
bar|bar|100000|Pa|p
atm|atmosphere,standard atmosphere|101325|Pa|
mmHg|millimeter of mercury,millimetre of mercury|133.322387415|Pa|
inHg|inch of mercury|3386.388640341|Pa|
Torr,torr|torr|101325/760|Pa|p
psi|pound per square inch,pounds per square inch|8896443230521/1290320000|Pa|
ksi|kilopound per square inch|8896443230521/1290320|Pa|
psf|pound per square foot,pounds per square foot|8896443230521/185806080000|Pa|
mH2O|meter of water|9806.65|Pa|
inH2O|inch of water|249.08891|Pa|
cal|calorie,calorie (thermochemical)|4.184|J|p
Wh|watt-hour,watt hour|3600|J|p
eV|electronvolt,electron volt|1.602176634e-19|J|p
BTU,Btu,btu|British thermal unit,BTU (IT)|1055.05585262|J|
therm|therm|105505585.262|J|
erg|erg|1e-7|J|
hp|horsepower|37284993579113511/50000000000000|W|
PS|metric horsepower|735.49875|W|
VA|volt-ampere|1|W|p
var|var|1|W|p
TR|ton of refrigeration|52752792631/15000000|W|
Ah|ampere-hour,ampere hour,amp hour|3600|C|p
P,poise|poise|0.1|Pa s|p
St,stokes|stokes|0.0001|m2/s|p
G,gauss|gauss|0.0001|T|p
Mx|maxwell|1e-8|Wb|
Oe|oersted|250|A/m|1/π
fc|foot-candle|100000000/9290304|lx|
nt,nit|nit|1|cd/m2|
Ci|curie|37000000000|Bq|p
rem|rem|0.01|Sv|p
M|molar|1000|mol/m3|p
°,deg|degree|1/180|rad|π
′,arcmin|arcminute,minute of arc|1/10800|rad|π
″,arcsec|arcsecond,second of arc|1/648000|rad|pπ
gon,grad|gradian|1/200|rad|π
rev,turn|revolution,turn|2|rad|πt
rpm,RPM|revolution per minute,revolutions per minute|1/30|rad/s|πt
B,byte|byte|8|bit|Bb
%|percent|0.01||
‰|per mille|0.001||
ppm|part per million,parts per million|0.000001||
ppb|part per billion,parts per billion|0.000000001||`
interface Atom extends Omit<Unit, 'parts'> { s: string; name: string; names: string[]; syms: string[]; prefix?: boolean; /** Only kilo and above. */ large?: boolean; binary?: boolean }
const ATOMS = new Map<string, Atom>(), WORDS = new Map<string, Atom>(), LONG: [RegExp, string][] = []
const frac = (s: string) => { const [a, b] = s.split('/'); return b ? Q.parse(a).div(Q.parse(b)) : Q.parse(a) }
const enter = (a: Atom) => { for (const s of a.syms) if (!ATOMS.has(s)) ATOMS.set(s, a); for (const n of a.names) { WORDS.set(n.toLowerCase(), a) } }
const axis = (i: number, k = 1): Dim => BASE.map((_, j) => (i === j ? Q.of(k) : Q0))
const scaled = (a: Atom, p?: [string, string, number], binary = false): Atom => (p ? { ...a, s: p[0] + a.s, name: `${p[1]}${a.name}`.replace(/^(kil|meg)[oa]ohm$/, '$1ohm'), k: a.k.mul(binary ? two(p[2]) : ten(p[2])), off: undefined } : a)
/** One unit by its symbol or name, with a prefix if there is one. */
function atom(w: string, own?: ReadonlyMap<string, Unit>): Atom | null {
  const mine = own?.get(w)
  if (mine) return { ...mine, s: w, name: w, names: [w], syms: [w] }
  const t = w.replace(/^μ/, 'µ'), hit = ATOMS.get(t)
  if (hit) return hit
  for (const p of PREFIXES) for (const s of p[0] === 'µ' ? ['µ', 'u'] : [p[0]]) if (t.startsWith(s) && t.length > s.length) { const a = ATOMS.get(t.slice(s.length)); if (a?.prefix && (!a.large || p[2] > 2)) return scaled(a, p) }
  for (const p of BINARY) if (t.startsWith(p[0])) { const a = ATOMS.get(t.slice(2)); if (a?.binary) return scaled(a, p, true) }
  if (t.length < 3) return ({ Kg: 1, KG: 1 } as Record<string, number>)[t] ? atom('kg') : ({ KM: 1, Km: 1 } as Record<string, number>)[t] ? atom('km') : null
  const low = t.toLowerCase(), word = (q: string) => WORDS.get(q) ?? (q.endsWith('s') ? WORDS.get(q.slice(0, -1)) : undefined) ?? (q.endsWith('es') ? WORDS.get(q.slice(0, -2)) : undefined), plain = word(low)
  if (plain) return plain
  for (const p of [...PREFIXES, ['da', 'deka', 1] as [string, string, number]]) if (low.startsWith(p[1])) { const a = word(low.slice(p[1].length)); if (a?.prefix && (!a.large || p[2] > 2)) return scaled(a, p) }
  for (const p of BINARY) if (low.startsWith(p[1])) { const a = word(low.slice(p[1].length)); if (a?.binary) return scaled(a, p, true) }
  return ({ mins: atom('min'), secs: atom('s'), hrs: atom('h'), kwh: atom('kWh'), mw: null, psig: null } as Record<string, Atom | null>)[low] ?? null
}
const SUPS: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-' }
/** Superscripts as ^2, one sign for a product, and long names as symbols. */
export function tidyUnit(t: string): string {
  let s = t.replace(/[⁰¹²³⁴-⁹⁻]+/g, m => `^${[...m].map(c => SUPS[c]).join('')}`).replace(/[·⋅×∙]/g, '*').replace(/−/g, '-').replace(/\u2126/g, 'Ω')
  for (const [re, w] of LONG) s = s.replace(re, ` ${w} `)
  s = s.replace(/\bper\b/gi, '/').replace(/\bdegrees?\s*([CFR])\b/g, '°$1').replace(/°\s+(?=[CFR]\b)/g, '°')
  s = s.replace(/\b(?:square|sq\.?)\s+([A-Za-zµμ]+)/gi, '$1^2').replace(/\b(?:cubic|cu\.?)\s+([A-Za-zµμ]+)/gi, '$1^3').replace(/\s+squared\b/gi, '^2').replace(/\s+cubed\b/gi, '^3')
  return s.replace(/\s+/g, ' ').trim()
}
/** Reads the longest unit at the start of a text: its name without an exponent. */
function word(s: string, own?: ReadonlyMap<string, Unit>): [string, Atom] | null {
  const m = /^(?:°[CFR](?![a-z])|[°′″%‰℃℉]|[A-Za-zµμΩÅ][A-Za-zµμΩÅåö_-]*)/.exec(s)
  if (!m) return null
  for (const q of [/^(?:mH2O|inH2O|g0)(?![A-Za-z0-9])/.exec(s)?.[0], m[0].replace(/-+$/, '')]) if (q) { const a = atom(q, own); if (a) return [q, a] }
  return null
}
const exponent = (s: string): [number, Q] | null => {
  const m = /^\s*\^\s*(?:\(\s*(-?\d+)\s*(?:\/\s*(\d+))?\s*\)|(-?\d+))|^(-?\d)(?![\d.])/.exec(s)
  if (!m) return null
  const n = Number(m[1] ?? m[3] ?? m[4]), d = Number(m[2] ?? 1)
  if (Math.abs(n) > 60 || d < 1 || d > 60) throw new MathError('This exponent of a unit is too large', 'limit')
  return [m[0].length, Q.of(n, d)]
}
const ONE_UNIT: Unit = { k: Q1, pi: 0, dim: NONE, parts: [] }
export function unitPow(u: Unit, e: Q): Unit {
  if (e.isOne()) return u
  if (!e.isInt()) {
    const root = Number(e.d), take = (v: bigint) => { let r = BigInt(Math.round(Number(v) ** (1 / root))); for (const q of [r - 1n, r, r + 1n]) if (q >= 0n && q ** BigInt(root) === v) return q; return null }, n = take(u.k.n), d = take(u.k.d)
    if (n === null || d === null || u.pi % root) throw new MathError('This root of a unit has no exact factor. Write the unit with SI units.', 'unsupported')
    return { k: new Q(n, d).pow(Number(e.n)), pi: (u.pi / root) * Number(e.n), dim: dimPow(u.dim, e), parts: u.parts.map(p => ({ ...p, e: p.e.mul(e) })) }
  }
  return { k: u.k.pow(Number(e.n)), pi: u.pi * Number(e.n), dim: dimPow(u.dim, e), parts: u.parts.map(p => ({ ...p, e: p.e.mul(e) })), ...(u.turns && { turns: true }), ...(u.measured && { measured: true }) }
}
export function unitMul(a: Unit, b: Unit, sign = 1): Unit {
  const parts = a.parts.map(p => ({ ...p }))
  for (const q of b.parts) { const e = sign > 0 ? q.e : q.e.neg(), p = parts.find(x => x.s === q.s); if (p) p.e = p.e.add(e); else parts.push({ ...q, e }) }
  return { k: sign > 0 ? a.k.mul(b.k) : a.k.div(b.k), pi: a.pi + sign * b.pi, dim: dimMul(a.dim, b.dim, Q.of(sign)), parts: parts.filter(p => !p.e.isZero()), ...((a.turns || b.turns) && { turns: true }), ...((a.measured || b.measured) && { measured: true }) }
}
/**
 * Reads a unit from the start of a text and says how long it was. A letter of the formula, for which `stop` is true, ends the unit.
 * A slash takes only the next unit: J/kg*K is (J/kg)*K, and J/(kg*K) needs its brackets.
 */
export function unitAt(s: string, own?: ReadonlyMap<string, Unit>, stop?: (rest: string) => boolean, numbers = false): { u: Unit; end: number } | null {
  const factor = (i0: number): { u: Unit; end: number } | null => {
    let i = i0; while (s[i] === ' ') i++
    if (s[i] === '(') {
      let depth = 0, j = i; for (; j < s.length; j++) { if (s[j] === '(') depth++; if (s[j] === ')' && !--depth) break }
      if (j >= s.length) return null
      const inner = s.slice(i + 1, j), r = unitAt(inner, own, stop, numbers); if (!r || inner.slice(r.end).trim()) return null
      const e = exponent(s.slice(j + 1)); return { u: e ? unitPow(r.u, e[1]) : r.u, end: j + 1 + (e?.[0] ?? 0) }
    }
    const n = numbers ? /^\d+(?:\.\d+)?(?:e[-+]?\d+)?/i.exec(s.slice(i)) : null
    if (n) { const v = Q.parse(n[0]); return { u: { k: v, pi: 0, dim: NONE, parts: v.isOne() ? [] : [{ s: n[0], name: n[0], e: Q1 }] }, end: i + n[0].length } }
    const w = word(s.slice(i), own)
    if (!w || stop?.(s.slice(i))) return null
    const j = i + w[0].length, e = exponent(s.slice(j)), a = w[1], u: Unit = { k: a.k, pi: a.pi, dim: a.dim, parts: [{ s: a.s, name: a.name, e: Q1 }], ...(a.off && !e && { off: a.off }), ...(a.turns && { turns: true }), ...(a.measured && { measured: true }) }
    return { u: e ? unitPow(u, e[1]) : u, end: j + (e?.[0] ?? 0) }
  }
  let r = factor(0)
  if (!r) return null
  for (;;) {
    const m: RegExpExecArray | null = /^\s*([*/])|^\s+(?=\S)|^(?=\()/.exec(s.slice(r.end)), next: { u: Unit; end: number } | null = m && factor(r.end + m[0].length)
    if (!m || !next) return r
    r = { u: unitMul(r.u, next.u, m[1] === '/' ? -1 : 1), end: next.end }
  }
}
const cache = new Map<string, Unit>()
/** Reads a whole text as one unit, such as km/h, kg*m/s^2 or "meters per second squared". */
export function parseUnit(t: string, own?: ReadonlyMap<string, Unit>): Unit {
  const known = own?.size ? undefined : cache.get(t)
  if (known) return known
  const s = LONG.length ? tidyUnit(t) : t
  if (!s || s === '1') return ONE_UNIT
  const r = unitAt(s, own, undefined, true)
  if (!r || s.slice(r.end).trim()) { const w = (r ? s.slice(r.end) : s).trim().replace(/^[*/]\s*/, ''); throw new MathError(/^tons?$/i.test(w) ? 'There are three tons: write tonne, short ton or long ton' : `"${w || t}" is not a unit that is known here`, 'syntax') }
  if (!own?.size) cache.set(t, r.u)
  return r.u
}
export const tryUnit = (t: string, own?: ReadonlyMap<string, Unit>): Unit | null => { try { return parseUnit(t, own) } catch (e) { if (e instanceof MathError) return null; throw e } }

// The list is entered here, because it is read with the functions above
;([['m', 'meter', 'metre'], ['g', 'gram'], ['s', 'second', 'sec'], ['A', 'ampere', 'amp'], ['K', 'kelvin'], ['mol', 'mole'], ['cd', 'candela'], ['rad', 'radian'], ['bit', 'bit']] as string[][]).forEach(([s, ...names], i) => enter({ s, name: names[0], names, syms: s === 's' ? ['s', 'sec'] : [s], k: i === 1 ? Q.of(1, 1000) : Q1, pi: 0, dim: axis(i), prefix: true, ...(s === 'bit' && { binary: true, large: true }) }))
for (const l of LIST.split('\n')) {
  const [syms, names, k, of, flags] = l.split('|', 5).concat(l.split('|').slice(5).join('|')) as string[], u = of ? parseUnit(of) : { k: Q1, pi: 0, dim: NONE }, all = names.split(',')
  enter({ s: syms.split(',')[0], syms: syms.split(','), name: all[0], names: all, k: frac(k).mul(u.k), pi: u.pi + (flags.includes('1/π') ? -1 : flags.includes('π') ? 1 : 0), dim: u.dim, prefix: /[pB]/.test(flags), large: flags.includes('B'), binary: flags.includes('b'), ...(flags.includes('t') && { turns: true }), ...(flags.includes('~') && { measured: true }) })
}
for (const [s, name, k, off, more] of [['°C', 'degree Celsius', '1', '273.15', 'celsius,degrees celsius,centigrade,degree centigrade'], ['°F', 'degree Fahrenheit', '5/9', '459.67', 'fahrenheit,degrees fahrenheit'], ['°R', 'degree Rankine', '5/9', '0', 'rankine,degrees rankine']]) enter({ s, name, names: [name, ...more.split(',')], syms: [s, `deg${s[1]}`, ...(s === '°C' ? ['℃'] : []), ...(s === '°F' ? ['℉'] : [])], k: frac(k), pi: 0, dim: axis(4), ...(off !== '0' && { off: Q.parse(off) }) })
for (const n of WORDS.keys()) if (/[ (-]/.test(n)) LONG.push([new RegExp(`(?<![a-z])${n.replace(/[()]/g, '\\$&').replace(/ /g, '\\s+').replace(/^(gallon|calorie|ounce|barrel|pound|mile)(?=\W)/, '$1s?')}(?:s|es)?(?![a-z])`, 'gi'), WORDS.get(n)!.syms.find(s => /^[A-Za-z_0-9]+$/.test(s)) ?? WORDS.get(n)!.s])
LONG.sort((a, b) => b[0].source.length - a[0].source.length)

// ------------------------------------------------------------------ how units are written
const SUP = (q: Q) => (q.isOne() ? '' : q.isInt() ? [...String(q.n)].map(c => '⁰¹²³⁴⁵⁶⁷⁸⁹'['0123456789'.indexOf(c)] ?? '⁻').join('') : `^(${q})`)
const halves = (p: Part[]) => [p.filter(x => x.e.sign() > 0), p.filter(x => x.e.sign() < 0).map(x => ({ ...x, e: x.e.neg() }))]
export function unitText(p: Part[]): string { const [a, b] = halves(p), t = (l: Part[]) => l.map(x => x.s + SUP(x.e)).join('·'); return b.length ? `${t(a) || '1'}/${b.length > 1 ? `(${t(b)})` : t(b)}` : t(a) }
const TEX: Record<string, string> = { Ω: '\\Omega{}', '%': '\\%', '°': '{}^{\\circ}', '°C': '{}^{\\circ}\\mathrm{C}', '°F': '{}^{\\circ}\\mathrm{F}', '°R': '{}^{\\circ}\\mathrm{R}', '′': '{}^{\\prime}', '″': '{}^{\\prime\\prime}', Å: '\\text{Å}' }
const partTex = (x: Part) => { const m = /^(.*)Ω$/.exec(x.s), s = TEX[x.s] ?? (m ? `\\mathrm{${m[1].replace('µ', '\\mu ')}}\\Omega{}` : `${x.s.startsWith('µ') ? '\\mu' : ''}\\mathrm{${x.s.replace(/^µ/, '').replace('_', '\\_')}}`); return x.e.isOne() ? s : `${s}^{${x.e}}` }
export function unitTex(p: Part[]): string { const [a, b] = halves(p), t = (l: Part[]) => l.map(partTex).join('\\,'); return b.length ? `\\frac{${t(a) || '1'}}{${t(b)}}` : t(a) }
/** The unit in words, such as "kilometer per hour". */
export function unitWords(p: Part[]): string { const [a, b] = halves(p), w = (x: Part) => (x.e.eq(Q.of(2)) ? (x.name === 'second' ? 'second squared' : `square ${x.name}`) : x.e.eq(Q.of(3)) ? `cubic ${x.name}` : x.e.isOne() ? x.name : `${x.name}^${x.e}`), t = (l: Part[]) => l.map(w).join(' '); return b.length ? `${t(a) || 'one'} per ${t(b)}` : t(a) }
export const baseParts = (d: Dim): Part[] => { const o = [1, 0, 2, 3, 4, 5, 6, 7, 8]; return o.filter(i => !d[i].isZero()).map(i => ({ s: BASE[i], name: ['meter', 'kilogram', 'second', 'ampere', 'kelvin', 'mole', 'candela', 'radian', 'bit'][i], e: d[i] })) }
export const coherent = (d: Dim, parts = baseParts(d)): Unit => ({ k: Q1, pi: 0, dim: d, parts })

/** Names of quantities, with the SI unit in which they are usually given. The first name for a dimension is shown. */
export const KINDS: [string, string][] = [['length', 'm'], ['mass', 'kg'], ['time', 's'], ['electric current', 'A'], ['temperature', 'K'], ['amount of substance', 'mol'], ['luminous intensity', 'cd'], ['angle', 'rad'], ['information', 'bit'], ['area', 'm2'], ['volume', 'm3'], ['speed', 'm/s'], ['acceleration', 'm/s2'], ['jerk', 'm/s3'], ['frequency', '1/s'], ['angular speed', 'rad/s'], ['angular acceleration', 'rad/s2'], ['force', 'N'], ['energy, work or torque', 'J'], ['power', 'W'], ['pressure, stress or energy density', 'Pa'], ['density', 'kg/m3'], ['specific volume', 'm3/kg'], ['momentum or impulse', 'kg m/s'], ['angular momentum', 'J s'], ['moment of inertia', 'kg m2'], ['stiffness or surface tension', 'N/m'], ['dynamic viscosity', 'Pa s'], ['kinematic viscosity or diffusivity', 'm2/s'], ['volume flow', 'm3/s'], ['mass flow', 'kg/s'], ['specific weight', 'N/m3'], ['specific energy', 'J/kg'],
  ['heat capacity or entropy', 'J/K'], ['specific heat', 'J/(kg K)'], ['molar energy', 'J/mol'], ['molar heat capacity', 'J/(mol K)'], ['thermal conductivity', 'W/(m K)'], ['heat transfer coefficient', 'W/(m2 K)'], ['heat flux or intensity', 'W/m2'], ['thermal expansion', '1/K'], ['concentration', 'mol/m3'], ['molar mass', 'kg/mol'], ['catalytic activity', 'mol/s'], ['molar volume', 'm3/mol'], ['electric charge', 'C'], ['voltage', 'V'], ['electric field', 'V/m'], ['capacitance', 'F'], ['resistance', 'Ω'], ['resistivity', 'Ω m'], ['conductance', 'S'], ['conductivity', 'S/m'], ['magnetic flux', 'Wb'], ['magnetic flux density', 'T'], ['magnetic field strength', 'A/m'], ['inductance', 'H'], ['permittivity', 'F/m'], ['permeability', 'H/m'], ['charge density', 'C/m3'], ['current density', 'A/m2'], ['illuminance', 'lx'], ['luminance', 'cd/m2'], ['wave number', '1/m'], ['data rate', 'bit/s'], ['second moment of area', 'm4']]
const OTHER: Record<string, string> = { distance: 'm', height: 'm', width: 'm', depth: 'm', radius: 'm', diameter: 'm', weight: 'N', velocity: 'm/s', energy: 'J', work: 'J', heat: 'J', torque: 'N m', pressure: 'Pa', stress: 'Pa', momentum: 'kg m/s', impulse: 'N s', stiffness: 'N/m', 'surface tension': 'N/m', viscosity: 'Pa s', current: 'A', charge: 'C', potential: 'V', 'angular velocity': 'rad/s', 'angular speed': 'rad/s', diffusivity: 'm2/s', entropy: 'J/K', 'heat capacity': 'J/K', 'flow rate': 'm3/s', number: '1', 'pure number': '1', dimensionless: '1', strain: '1', "young's modulus": 'Pa', modulus: 'Pa', intensity: 'W/m2', period: 's', duration: 's', wavelength: 'm', 'luminous flux': 'lm' }
export function kindOf(d: Dim): { name: string; u: Unit } | null {
  if (isNone(d)) return d[RAD].isZero() ? { name: 'pure number', u: ONE_UNIT } : d[RAD].isOne() ? { name: 'angle', u: parseUnit('rad') } : null
  for (const exact of [true, false]) for (const [name, t] of KINDS) { const u = parseUnit(t); if (dimEq(u.dim, d) && (!exact || u.dim[RAD].eq(d[RAD]))) return { name, u } }
  return null
}
/** A name such as "force" as its SI unit. */
export function kindNamed(t: string): Unit | null { const n = t.trim().toLowerCase(), hit = OTHER[n] ?? KINDS.find(([k]) => k === n || k.split(/, | or /).includes(n))?.[1]; return hit ? parseUnit(hit) : null }
/** The usual SI unit for a dimension: N for a force, and base units where there is no better one. */
export const siUnit = (d: Dim): Unit => { const k = kindOf(d); return k ? { ...k.u, dim: d } : coherent(d) }

// ------------------------------------------------------------------ conversion
const factor = (u: Unit): Expr => (u.pi ? mul_(num(u.k), pow_(PI, u.pi)) : num(u.k))
export const toSI = (v: Expr, u: Unit): Expr => mul_(u.off ? add_(v, num(u.off)) : v, factor(u))
export const fromSI = (v: Expr, u: Unit): Expr => { const x = div_(v, factor(u)); return u.off ? sub_(x, num(u.off)) : x }
const HEAT = /^(?:(?:°|deg|degrees?)\s*)?([CFKR])$/, warm = (t: string): string | null => { const s = t.trim(), m = HEAT.exec(s) ?? HEAT.exec(s.replace(/[cfkr]$/, c => (/deg|°/.test(s) ? c.toUpperCase() : c))); return m ? (m[1] === 'K' ? 'K' : `°${m[1]}`) : /^(?:degrees?\s+)?(?:celsius|centigrade)$/i.test(s) ? '°C' : /^(?:degrees?\s+)?fahrenheit$/i.test(s) ? '°F' : /^kelvins?$/i.test(s) ? 'K' : null }
/** Two units that belong together. C and F are temperatures only when both sides can be one; otherwise they are coulomb and farad. */
export function pairOf(from: string, to: string, own?: ReadonlyMap<string, Unit>): [Unit, Unit] { const a = warm(from), b = warm(to); return a && b ? [parseUnit(a), parseUnit(b)] : [parseUnit(from, own), parseUnit(to, own)] }
export const describe = (u: Unit) => { const k = kindOf(u.dim); return k ? k.name : unitText(baseParts(u.dim)) }
export function convertExpr(v: Expr, a: Unit, b: Unit): Expr {
  const names = `${unitText(a.parts) || '1'} (${describe(a)}) and ${unitText(b.parts) || '1'} (${describe(b)})`, gap = Number(a.dim[RAD].sub(b.dim[RAD]).toNumber())
  if (!dimEq(a.dim, b.dim) || Math.abs(gap) > 1) throw new MathError(`${names} measure different things, so they cannot be converted`, 'dimension')
  // One turn is one cycle, but 2 pi radians
  const spin = a.dim.every((v, i) => i === 2 || i === RAD || v.isZero()), cycle = !spin ? null : gap === 1 && (b.turns || a.turns) ? pow_(mul_(num(2), PI), -1) : gap === -1 && (a.turns || b.turns) ? mul_(num(2), PI) : null, si = toSI(v, a)
  return fromSI(cycle ? mul_(si, cycle) : si, b)
}

/** The units that the menus offer. */
const MENU: [string, string][] = [['Length', 'm km cm mm um nm in ft yd mi nmi au ly pc Å'], ['Area', 'm2 km2 cm2 mm2 ha acre ft2 in2 yd2 mi2'], ['Volume', 'm3 L mL cm3 galUS galUK ft3 in3 flozUS cup pt qt bbl'], ['Mass', 'kg g mg um:µg t lb oz st tonUS tonUK slug u'], ['Speed', 'm/s km/h mph kn ft/s'], ['Time', 's ms um:µs min h d wk yr'], ['Temperature', 'K C F R'], ['Acceleration', 'm/s2 g0 ft/s2 km/(h*s)'], ['Force', 'N kN MN kgf lbf kip dyn'], ['Pressure', 'Pa kPa MPa GPa bar atm mmHg psi ksi kgf/cm2 inHg'], ['Energy', 'J kJ MJ cal kcal Wh kWh eV BTU kgf·m ft*lbf erg'], ['Power', 'W kW MW hp PS BTU/h TR'], ['Torque', 'N*m kN*m lbf*ft lbf*in kgf*m'], ['Density', 'kg/m3 g/cm3 kg/L lb/ft3 lb/in3'], ['Flow', 'm3/s L/s L/min m3/h galUS/min ft3/s'], ['Viscosity', 'Pa*s mPa*s cP P'], ['Angle', 'rad deg arcmin arcsec gon rev'], ['Frequency and rotation', 'Hz kHz MHz GHz rad/s rpm deg/s'], ['Electric charge', 'C mC um:µC Ah mAh'], ['Current', 'A mA um:µA kA'], ['Voltage', 'V mV kV um:µV'], ['Resistance', 'Ω kΩ MΩ mΩ'], ['Capacitance', 'F um:µF nF pF mF'], ['Inductance', 'H mH um:µH nH'], ['Magnetic field', 'T mT um:µT G'], ['Light', 'lx fc'], ['Specific heat', 'J/(kg*K) kJ/(kg*K) cal/(g*K) BTU/(lb*°F)'], ['Heat conductivity', 'W/(m*K) BTU/(h*ft*°F)'], ['Data', 'B kB MB GB TB KiB MiB GiB bit kbit Mbit Gbit'], ['Radioactivity', 'Bq kBq MBq Ci mCi']]
const OLD: Record<string, string> = { C: '°C', F: '°F', R: '°R' }
export interface Choice { label: string; k: Q; offset?: Q; u: Unit }
export const UNITS: Record<string, Record<string, Choice>> = Object.fromEntries(MENU.map(([cat, l]) => [cat, Object.fromEntries(l.split(' ').map(t => { const id = t.replace(/^um:/, ''), u = parseUnit((cat === 'Temperature' && OLD[id]) || id); return [id, { label: unitWords(u.parts), k: u.k, ...(u.off && { offset: u.off }), u }] }))]))
/** A unit of the menus by its symbol or name. */
export function findUnit(s: string): { cat: string; id: string } | null {
  const t = s.trim(), hot = warm(t)
  for (const [cat, us] of Object.entries(UNITS)) if (t in us) return { cat, id: t }
  if (hot) return { cat: 'Temperature', id: hot.replace('°', '') }
  const u = tryUnit(t)
  if (u) for (const [cat, us] of Object.entries(UNITS)) for (const [id, c] of Object.entries(us)) if (unitText(c.u.parts) === unitText(u.parts)) return { cat, id }
  return null
}
/** Converts a plain number. Units with pi in their factor give the nearest fraction to 50 digits. */
export function convert(v: Q, from: string, to: string): Q {
  const [a, b] = pairOf(from, to), r = convertExpr(num(v), a, b)
  if (r.k === 'num') return r.v
  const n = a.pi - b.pi, pi = Q.parse('3.14159265358979323846264338327950288419716939937510582')
  return v.mul(a.k).div(b.k).mul(pi.pow(n))
}

/** The same amount with a prefix that puts the number between 1 and 1000, where the unit takes one. */
export function engineering(v: number, u: Unit): { v: number; u: Unit } | null {
  const p = u.parts[0]
  if (u.parts.length !== 1 || !p.e.isOne() || !v || !Number.isFinite(v)) return null
  const hit = atom(p.s), plain = [...ATOMS.values()].find(a => a.prefix && (a.s === p.s || p.s.endsWith(a.s)) && dimEq(a.dim, u.dim) && (a.s === p.s || PREFIXES.some(q => q[0] + a.s === p.s)))
  if (!hit || !plain || u.off) return null
  const base = v * u.k.div(plain.k).toNumber(), e = Math.floor((Math.log10(Math.abs(base)) + 1e-12) / 3) * 3
  if ((plain.large || plain.s === 's') && e > 0 === (plain.s === 's')) return null
  if (!e) return { v: base, u: { k: plain.k, pi: plain.pi, dim: plain.dim, parts: [{ s: plain.s, name: plain.name, e: Q1 }] } }
  const q = PREFIXES.find(x => x[2] === e)
  if (!q) return null
  const a = scaled(plain, q)
  return { v: base / 10 ** e, u: { k: a.k, pi: a.pi, dim: a.dim, parts: [{ s: a.s, name: a.name, e: Q1 }] } }
}
/** Every unit that measures the same thing, from the menus and the list. */
export function likeUnits(d: Dim, /** Turns and radians count as the same. */ loose = false): Unit[] {
  const out: Unit[] = [], seen = new Set<string>(), put = (u: Unit) => { const t = unitText(u.parts); if (!seen.has(t)) { seen.add(t); out.push(u) } }
  for (const c of Object.values(UNITS)) for (const x of Object.values(c)) if (dimEq(x.u.dim, d) && (loose || x.u.dim[RAD].eq(d[RAD]))) put(x.u)
  for (const a of new Set(ATOMS.values())) if (!out.some(u => u.k.eq(a.k) && u.pi === a.pi && !u.off === !a.off) && dimEq(a.dim, d) && (loose || a.dim[RAD].eq(d[RAD]))) put(parseUnit(a.s))
  return out
}
