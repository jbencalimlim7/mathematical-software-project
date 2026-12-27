import { MathError } from '../engine/errors'
import { pair, type Exchange, type Rates, readRates } from '../engine/currency'

/**
 * Exchange rates come from Frankfurter, a free service that blends the daily reference rates of
 * central banks. It is asked only when a currency is used, and it is sent no amount and no
 * currency: the app always loads the whole table.
 */
export const SOURCE = { name: 'Frankfurter', url: 'https://frankfurter.dev' }
const URL = 'https://api.frankfurter.dev/v2/rates?base=EUR', KEY = 'ultramath-rates', FRESH = 6 * 3600e3
export interface Table { at: number; rates: Rates; /** Why these are saved rates and not new ones. */ old?: boolean }

let now: Table | null = null, asking: Promise<Table> | null = null
function saved(): Table | null {
  if (now) return now
  try { const t = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Table | null; return t && typeof t.at === 'number' && t.rates?.EUR ? (now = { at: t.at, rates: t.rates }) : null } catch { return null }
}
/** The newest rates that can be had: loaded in the last hours, or new, or else the last saved ones. */
export function getRates(force = false): Promise<Table> {
  const t = saved()
  if (t && !force && Math.abs(Date.now() - t.at) < FRESH) return Promise.resolve(t)
  return (asking ??= load(t).finally(() => { asking = null }))
}
async function load(t: Table | null): Promise<Table> {
  try {
    const r = await fetch(URL, { signal: AbortSignal.timeout(10000), credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (!r.ok) throw new Error(String(r.status))
    now = { at: Date.now(), rates: readRates(await r.json(), new Date().toISOString().slice(0, 10)) }
    try { localStorage.setItem(KEY, JSON.stringify(now)) } catch { /* private mode */ }
    return now
  } catch {
    if (t) return { ...t, old: true }
    throw new MathError('The exchange rates could not be loaded. Connect to the internet and try again.')
  }
}
export const rateFor = async (from: string, to: string): Promise<Exchange> => pair((await getRates()).rates, from, to)
