import { MathError } from '../errors'
import { amount } from '../measure/amount'
import { type Reader, text } from '../numerical/read'
import type { Drawing, Fact, NumAnswer, Series } from '../numerical/types'

/** Values with units, formulas with numbers, and the parts of drawings, for the mechanical and civil pages. */
export const G0 = 9.80665
/** Short ways of writing that people use, such as kNm, W/mK and 25 C. */
const loose = (t: string, unit: string) => {
  let s = t.trim().replace(/−/g, '-'); if (unit === '°C') s = s.replace(/(\d)\s*(?:deg(?:rees?)?\s*)?([CF])$/, '$1 °$2')
  return s.replace(/\b([kMG]?)Nm\b/g, '$1N·m').replace(/\blb[\s·-]*ft\b/, 'lbf·ft').replace(/\bft[\s·-]*lbf?\b/, 'lbf·ft').replace(/W\/\(?m\s?[·*]?\s?K\)?$/, 'W/(m·K)').replace(/W\/\(?m(?:\^?2|²)\s?[·*]?\s?K\)?$/, 'W/(m²·K)').replace(/J\/\(?kg\s?[·*]?\s?K\)?$/, 'J/(kg·K)').replace(/^([-+\d.e]+)\s*(?:1?\/\s?(?:K|°C)|K\^?-1|K⁻¹)$/, (_, n: string) => n)
}
export type Rule = 'any' | 'above' | 'from0'
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
/** A typed value in SI units. Angles come in radians, and temperatures in kelvin. */
export function got(t: string, unit: string, what: string, r: Reader, rule: Rule = 'above'): number {
  const v = amount(loose(t, unit), unit, what, r); if (!Number.isFinite(v)) throw new MathError(`${cap(what)} must be a finite number`)
  if (rule === 'above' && !(v > 0)) throw new MathError(`${cap(what)} must be above 0`); if (rule === 'from0' && !(v >= 0)) throw new MathError(`${cap(what)} must be 0 or more`); return v
}
export const val = (r: Reader, k: string, unit: string, what: string, rule: Rule = 'above') => got(r.text(k), unit, what, r, rule)
/** A box that can stay empty. */
export const opt = (r: Reader, k: string, unit: string, what: string, or: number, rule: Rule = 'from0') => (r.text(k) ? val(r, k, unit, what, rule) : or)
export const temp = (r: Reader, k: string, what: string) => got(r.text(k), '°C', what, r)

const BIG: [number, string][] = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, '']]
/** A value with its unit, in the size that engineers use: kN, MPa, mm, cm⁴. */
export function parts(v0: number, unit: string, d = 4): [string, string] {
  const v = Math.abs(v0) < 1e-300 ? 0 : v0, a = Math.abs(v), n = (x: number) => text(x, d).replace('-', '−')
  if (unit === 'm') return a && a < 0.0995 ? [n(v * 1000), 'mm'] : [n(v), 'm']
  if (unit === 'm²') return a && a < 0.02 ? [n(v * 1e4), 'cm²'] : [n(v), 'm²']
  if (unit === 'm⁴') return a < 0.01 ? [n(v * 1e8), 'cm⁴'] : [n(v), 'm⁴']
  if (unit === 'm³' || unit === 'm³/s') return a && a < 0.02 ? (unit === 'm³' ? [n(v * 1e6), 'cm³'] : [n(v * 1000), 'L/s']) : [n(v), unit]
  if (unit === '°') return [n((v * 180) / Math.PI), '°']
  if (unit === '°C') return [n(v - 273.15), '°C']
  if (/^(?:N|Pa|J|W)(?!\/\()/.test(unit)) { const [k, p] = BIG.find(([q]) => a >= q * 0.9999995) ?? [1, '']; return [n(v / k), p + unit] }
  return [n(v), unit]
}
export const S = (v: number, unit: string, d = 4) => { const [n, u] = parts(v, unit, d); return `${n}${u === '°' ? '' : u ? ' ' : ''}${u}` }
const POWER: Record<string, string> = { '²': '2', '³': '3', '⁴': '4' }
const uTex = (u: string) => u === '°' ? '^{\\circ}' : u ? `\\,${u.replace(/[A-Za-z°µ%]+/g, '\\text{$&}').replace(/[²³⁴]/g, q => `^{${POWER[q]}}`).replace(/·/g, '\\cdot ')}`.replace(/%/g, '\\%') : ''
export const T = (v: number, unit = '', d = 5) => { const [n, u] = parts(v, unit, d); return `${n.replace('−', '-').replace(/^(.*)e(.*)$/, '$1\\times 10^{$2}')}${uTex(u)}` }
export const F = (name: string, v: number, unit = '', tip?: string, d = 5): Fact => ({ name, value: S(v, unit, d), ...(tip && { tip }) })
export const st = (v: number) => `approx(${text(v, 15).replace(/^(.*)e(.*)$/, '$1*10^($2)')})`
export const sts = (v: number[]) => (v.length === 1 ? st(v[0]) : `[${v.map(q => text(q, 14).replace(/^(.*)e(.*)$/, '$1*10^($2)')).join(', ')}]`)
export const say = (v: number, d = 4) => text(v, d).replace('-', '−')

/** What stands behind a result. Every page of this kind shows one. */
export const MODEL = (text: string) => ({ level: 'proved' as const, tag: 'Formula', text })
export const NUMERIC = (text: string) => ({ level: 'local' as const, tag: 'Numeric', text })
export const CHECKED = (text: string) => ({ level: 'proved' as const, tag: 'Checked', text })
export const LEARN = 'This is a simplified calculation for learning and first estimates. It is not a certified design. Codes, safety factors and a qualified engineer decide about real structures and machines.'

/** One step of a solution: a formula, the same with numbers, and the result. */
export class Work { rows: Fact[] = []; add(name: string, tex: string, tip?: string) { this.rows.push({ name, value: '', tex, ...(tip && { tip }) }); return this } to(a: NumAnswer) { a.facts.push(...this.rows); a.open = true } }

type P = [number, number]
type Shape = Drawing['shapes'][number]
export type Look = Series['look'] | 'dim'
export const seg = (a: P, b: P, look: Look = 'dim', line?: number): Shape => ({ t: 'line', p: [a, b], look, ...(line !== undefined && { line }) })
export const arrow = (a: P, b: P, look: Look = 'main', line?: number): Shape => ({ t: 'line', p: [a, b], look, arrow: true, ...(line !== undefined && { line }) })
export const poly = (p: P[], look: Look = 'main', fill = true, line?: number): Shape => ({ t: 'line', p, closed: true, fill, look, ...(line !== undefined && { line }) })
export const path = (p: P[], look: Look = 'main', line?: number): Shape => ({ t: 'line', p, look, ...(line !== undefined && { line }) })
/** A word beyond the tip of an arrow. */
export const tip = (p: P, u: P, w: string): Shape => { const n = Math.hypot(u[0], u[1]) || 1, side = Math.abs(u[0]) / n > 0.8; return word([p[0], p[1]], side ? (u[0] > 0 ? `\u2002${w}` : `${w}\u2002`) : w, side ? (u[0] > 0 ? 'start' : 'end') : 'middle', side ? 0 : u[1] < 0 ? 12 : -9) }
export const word = (p: P, w: string, anchor: 'start' | 'middle' | 'end' = 'middle', dy = 0, look?: Look): Shape => ({ t: 'text', p, text: w, anchor, dy, look: look ?? 'main' })
export const sign = (p: P, kind: 'pin' | 'roller' | 'fixed' | 'hinge' | 'ccw' | 'cw' | 'spring', turn = 0, look: Look = 'dim', line?: number): Shape => ({ t: 'sign', p, kind, turn, look, ...(line !== undefined && { line }) })
export const disk = (c: P, R: number, look: Look = 'main', fill = true, n = 72): Shape => ({ t: 'line', p: Array.from({ length: n }, (_, i): P => [c[0] + R * Math.cos((2 * Math.PI * i) / n), c[1] + R * Math.sin((2 * Math.PI * i) / n)]), closed: true, fill, look })
/** The part of a circle that shows an angle. */
export const arc = (c: P, R: number, a: number, b: number, look: Look = 'dim'): Shape => ({ t: 'line', p: Array.from({ length: 25 }, (_, i): P => { const t = a + ((b - a) * i) / 24; return [c[0] + R * Math.cos(t), c[1] + R * Math.sin(t)] }), look })
export const points = (f: (x: number) => number, a: number, b: number, n = 160): P[] => Array.from({ length: n + 1 }, (_, i) => { const x = a + ((b - a) * i) / n; return [x, f(x)] })
/** A scale for a chart, such as 1000 and kN. */
export const scale = (top: number, unit: string): [number, string] => { const [n, u] = parts(Math.abs(top) || 1, unit, 12); return [(Math.abs(top) || 1) / Number(n.replace('−', '-')), u] }

/** Splits a line into words and values with units: "load 0 to 5 m 4 kN/m" has the values 0, 5 m and 4 kN/m. */
export function pieces(src: string): { words: string[]; values: string[] } {
  const words: string[] = [], values: string[] = []; let s = src.replace(/−/g, '-').replace(/∠/g, ' at ').replace(/[(),;=:]/g, ' ').trim()
  while (s) {
    let m = /^([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?(?:\/\d+(?:\.\d+)?)?)(?=$|[\sA-Za-zµ°%])\s*/.exec(s)
    if (m) {
      s = s.slice(m[0].length); let u = ''; const n = m[1]; m = /^(?!(?:to|at|from|up|down|left|right|and|by|x|y|sinks?)\b)([A-Za-zµ°%][^\s]*)(\s+(?:m|ft|in|mm|cm)(?:\/m)?(?=\s|$)(?!\s*-?\d))?\s*/.exec(s)
      if (m && (!m[2] || /^(?:[kMG]?N|lbf?|kip|kgf)$/.test(m[1]))) { u = m[1] + (m[2] ? `·${m[2].trim()}` : ''); s = s.slice(m[0].length) } else if (m) { u = m[1]; s = s.slice(m[1].length).trim() }
      values.push(u ? `${n} ${u}` : n); continue
    }
    m = /^\S+\s*/.exec(s)!; words.push(m[0].trim()); s = s.slice(m[0].length)
  }
  return { words, values }
}
export const linesOf = (t: string) => t.split(/[\n;]/).map(q => q.trim())
