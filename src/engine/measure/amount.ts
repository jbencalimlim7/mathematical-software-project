import type { Expr } from '../ast'
import { MathError } from '../errors'
import { readInput } from '../evaluate'
import { type Reader, text } from '../numerical/read'
import type { Fact } from '../numerical/types'
import { describe, dimEq, parseUnit, toSI, tryUnit, type Unit } from '../units'

/** Values with a unit behind them, such as 4.7 kΩ, 20 mm or 25 °C, for the engineering pages. */
const PRE: Record<string, number> = { T: 1e12, G: 1e9, Meg: 1e6, meg: 1e6, MEG: 1e6, M: 1e6, k: 1e3, K: 1e3, m: 1e-3, u: 1e-6, µ: 1e-6, μ: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15 }
const units = new Map<string, Unit>()
const unitOf = (t: string): Unit => { let u = units.get(t); if (!u) { u = parseUnit(t); units.set(t, u) } return u }
/** A number and the unit behind it. A prefix alone, as in 4.7k, is allowed where `short` is set. */
export function parted(t0: string, want: Unit, short: boolean): { n: string; k?: number; u?: Unit } {
  const t = t0.trim().replace(/[Ωω]/g, 'Ω').replace(/−/g, '-'), code = short && /^(\d+)(Meg|[kKMmunµμpR])(\d+)$/.exec(t); if (code) return { n: `${code[1]}.${code[3]}`, k: code[2] === 'R' ? 1 : PRE[code[2]] }
  let clash: Unit | null = null
  for (let i = 1; i < t.length; i++) {
    if (!/[\d.)\s]/.test(t[i - 1]) || !/[A-Za-zµμΩ°%]/.test(t[i])) continue
    const left = t.slice(0, i).trim(), right = t.slice(i).trim(); if (!/[\d.)]$/.test(left)) continue
    if (short && Object.hasOwn(PRE, right)) return { n: left, k: PRE[right] }
    const u = tryUnit(right.replace(/^ohms?$/i, 'Ω').replace(/^([kKMmuµμG])\s?ohms?$/i, (_, p: string) => `${p === 'K' ? 'k' : p}Ω`)); if (!u) continue
    if (dimEq(u.dim, want.dim)) return { n: left, u }
    clash ??= u
  }
  if (clash) throw new MathError(`"${t0.trim()}" is ${describe(clash)}, but this needs ${describe(want)}`, 'dimension')
  return { n: t }
}
/** The value in SI units. A number without a unit counts in the given unit. */
export function amount(t: string, unit: string, what: string, r: Reader, short = false): number {
  if (!t.trim()) throw new MathError(`Enter ${what}`, 'syntax')
  const own = unitOf(unit), p = parted(t, own, short), e = exprOf(p.n, r); return p.k !== undefined ? +(r.constant(e, what) * p.k).toPrecision(15) : r.constant(toSI(e, p.u ?? own), what)
}
const exprOf = (t: string, r: Reader): Expr => readInput(t, r.scope)
/** Several values with commas between them. */
export const amounts = (t: string, unit: string, what: string, r: Reader, short = false): number[] => t.split(/[,;\n]/).map(q => q.trim()).filter(Boolean).map(q => amount(q, unit, what, r, short))

const STEPS: [number, string][] = [[1e12, 'T'], [1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']]
/** A value with a prefix that keeps the number between 1 and 1000. */
export function scaled(v: number, d = 4): [string, string] { const a = Math.abs(+v.toPrecision(d)); if (!a || !Number.isFinite(a)) return [text(v, d), '']; const [k, p] = STEPS.find(([q]) => a >= q * 0.99999999) ?? (a < 1e-15 ? [1, ''] : STEPS[STEPS.length - 1]); return a >= 1e16 ? [text(v, d), ''] : [text(v / k, d), p] }
/** Units that do not take a prefix. */
const PLAIN = /^$|^[°%]|[²³/·]|^kg$|^m$|^K$/
export const show = (v: number, unit: string, d = 4): string => { if (PLAIN.test(unit)) return `${text(v, d).replace('-', '−')}${/^[°%]/.test(unit) ? '' : ' '}${unit}`.trim(); const [n, p] = scaled(v, d); return `${n.replace('-', '−')} ${p}${unit}` }
export const showTex = (v: number, unit: string, d = 5): string => { const t = show(v, unit, d), i = t.lastIndexOf(' '), n = (i < 0 ? t.replace(/[°%]$/, '') : t.slice(0, i)).replace('−', '-').replace(/^(.*)e(.*)$/, '$1\\times 10^{$2}').replace('∞', '\\infty'), u = i < 0 ? /[°%]$/.exec(t)?.[0] ?? '' : t.slice(i + 1); return `${n}${u === '%' ? '\\%' : u === '°' ? '°' : u ? `\\,\\text{${u}}` : ''}` }
export const factU = (name: string, v: number, unit: string, tip?: string, d = 5): Fact => ({ name, value: show(v, unit, d), ...(tip && { tip }) })
