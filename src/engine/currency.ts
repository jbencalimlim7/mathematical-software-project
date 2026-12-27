import { MathError } from './errors'
import { Q } from './rational'

/** What one euro buys, with the day of the rate, by ISO code. */
export type Rates = Record<string, { rate: string; date: string }>
/** The two rates that a conversion needs. It travels with the request, so that the engine never uses the network. */
export interface Exchange { from: string; to: string; date: string }

/** Metals, funds, test codes and money that is no longer used. */
const NOT_MONEY = /^(?!XAF|XCD|XCG|XOF|XPF)X|^(?:BOV|CHE|CHW|CLF|COU|MXV|USN|UYI|UYW)$/
const ISO = new Set(Intl.supportedValuesOf('currency').filter(c => !NOT_MONEY.test(c)))
const NAMES = new Intl.DisplayNames('en', { type: 'currency' })
export const currencyName = (code: string) => NAMES.of(code) ?? code

/** Reads the answer of the rate service. Anything that is not a plain positive rate of a real currency is left out. Some sources date a rate by the next working day, so no day is later than today. */
export function readRates(data: unknown, today = '9999-12-31'): Rates {
  const out: Rates = {}
  if (Array.isArray(data)) for (const r of data as { base?: unknown; quote?: unknown; rate?: unknown; date?: unknown }[]) {
    if (r?.base === 'EUR' && typeof r.quote === 'string' && ISO.has(r.quote) && typeof r.rate === 'number' && Number.isFinite(r.rate) && r.rate > 0 && typeof r.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(r.date)) out[r.quote] = { rate: String(r.rate), date: r.date < today ? r.date : today }
  }
  if (Object.keys(out).length < 2) throw new MathError('The exchange rate service gave an answer that could not be read')
  out.EUR ??= { rate: '1', date: Object.values(out)[0].date }
  return out
}
/** The rates for one pair, with the older of their two days. */
export function pair(rates: Rates, from: string, to: string): Exchange {
  for (const c of [from, to]) if (!Object.hasOwn(rates, c)) throw new MathError(`There is no exchange rate for ${currencyName(c)} (${c})`)
  const a = rates[from], b = rates[to]
  return { from: a.rate, to: b.rate, date: a.date < b.date ? a.date : b.date }
}
export const exchange = (v: Q, x: Exchange): Q => v.mul(Q.parse(x.to)).div(Q.parse(x.from))
/** Money has the currency's own number of decimals. Small amounts and rates keep four figures. */
export function money(v: number, code: string, rate = false): string {
  const own = new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits ?? 2
  const small = v !== 0 && Math.abs(v) < 1 ? 3 - Math.floor(Math.log10(Math.abs(v))) : 0
  return v.toFixed(Math.min(20, rate ? Math.max(4, small) : Math.abs(v) < 0.1 ? Math.max(own, small) : own))
}

const SIGNS: Record<string, string> = { $: 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY', '₱': 'PHP', '₩': 'KRW', '₹': 'INR', '₫': 'VND', '฿': 'THB', '₦': 'NGN', '₺': 'TRY', '₴': 'UAH', '₪': 'ILS' }
/** Short names go to the currency that most people mean. The answer always shows the code that was used. */
const SHORT: Record<string, string> = { dollar: 'USD', buck: 'USD', 'american dollar': 'USD', euro: 'EUR', pound: 'GBP', quid: 'GBP', sterling: 'GBP', 'pound sterling': 'GBP', yen: 'JPY', peso: 'PHP', yuan: 'CNY', renminbi: 'CNY', rmb: 'CNY', won: 'KRW', rupee: 'INR', ringgit: 'MYR', baht: 'THB', rupiah: 'IDR', dong: 'VND', franc: 'CHF', real: 'BRL', reais: 'BRL', rand: 'ZAR', dirham: 'AED', riyal: 'SAR', lira: 'TRY', shekel: 'ILS', zloty: 'PLN', naira: 'NGN', hryvnia: 'UAH', ruble: 'RUB' }
const LONG = new Map([...ISO].map(c => [currencyName(c).toLowerCase(), c]))
export const isSign = (s: string) => Object.hasOwn(SIGNS, s)
export function findCurrency(s: string): string | null {
  const t = s.trim(), up = t.toUpperCase(), low = t.toLowerCase(), one = low.replace(/s$/, '')
  if (isSign(t)) return SIGNS[t]
  if (ISO.has(up)) return up
  for (const w of [low, one]) { if (Object.hasOwn(SHORT, w)) return SHORT[w]; const c = LONG.get(w); if (c) return c }
  return null
}
