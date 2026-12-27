import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { exchange, findCurrency, money, pair, readRates } from '../src/engine/currency'
import { Q } from '../src/engine/rational'
import { ask, run } from '../src/nl/run'
import { scope } from './helpers'

const row = (quote: string, rate: unknown, date = '2026-12-24') => ({ base: 'EUR', quote, rate, date })
const table = [row('USD', 1.0695, '2026-12-28'), row('PHP', 68.609, '2026-12-26'), row('JPY', 173.22), row('XAU', 0.0003), row('BTC', 0.00001), row('GBP', -1), row('INR', '9')]
const rates = readRates(table), ctx = { scope: scope(), matrices: [] }

describe('exchange rates', () => {
  it('keeps real currencies with usable rates only', () => expect(Object.keys(rates).sort()).toEqual(['EUR', 'JPY', 'PHP', 'USD']))
  it('refuses an answer that is not a table', () => { for (const x of [null, {}, [], 'no', [row('XAU', 1)]]) expect(() => readRates(x)).toThrow(/could not be read/) })
  it('converts through the euro, with the older day', () => { const p = pair(rates, 'USD', 'PHP'); expect(p.date).toBe('2026-12-26'); expect(exchange(Q.of(100), p).toNumber()).toBeCloseTo((100 * 68.609) / 1.0695, 9) })
  it('never shows a day that has not come', () => expect(readRates(table, '2026-12-27').USD.date).toBe('2026-12-27'))
  it('there and back gives the same amount', () => expect(exchange(exchange(Q.of(123), pair(rates, 'USD', 'JPY')), pair(rates, 'JPY', 'USD')).toString()).toBe('123'))
  it('names a currency without a rate', () => expect(() => pair(rates, 'USD', 'GBP')).toThrow(/British Pound/))
  it('rounds as the currency does', () => { expect(money(6415.0538, 'PHP')).toBe('6415.05'); expect(money(1500.6, 'JPY')).toBe('1501'); expect(money(0.0155884, 'USD')).toBe('0.01559'); expect(money(1.23456, 'KWD')).toBe('1.235'); expect(money(0, 'USD')).toBe('0.00') })
  it.each([['usd', 'USD'], ['pesos', 'PHP'], ['Philippine pesos', 'PHP'], ['mexican peso', 'MXN'], ['US dollars', 'USD'], ['canadian dollars', 'CAD'], ['₱', 'PHP'], ['euros', 'EUR'], ['swiss francs', 'CHF'], ['miles', null], ['constructor', null]])('finds %s', (a, b) => expect(findCurrency(a)).toBe(b))
})
describe('money in words', () => {
  it.each([
    ['100 USD to PHP', '100', 'USD', 'PHP'], ['convert 1,500.50 pesos to dollars', '1500.50', 'PHP', 'USD'], ['$20 in euros', '20', 'USD', 'EUR'], ['how much is 100 dollars in yen?', '100', 'USD', 'JPY'], ['₱500 to usd', '500', 'PHP', 'USD'],
    ['20 € in $', '20', 'EUR', 'USD'], ['usd to php', '1', 'USD', 'PHP'], ['exchange rate from USD to PHP', '1', 'USD', 'PHP'], ['what is the exchange rate of the euro to the peso', '1', 'EUR', 'PHP'], ['five dollars to pesos', '5', 'USD', 'PHP'], ['10 pounds to euros', '10', 'GBP', 'EUR'], ['0.5 us dollars into philippine pesos', '0.5', 'USD', 'PHP'], ['100 USD in Philippine pesos', '100', 'USD', 'PHP'],
  ])('%s', (q, value, from, to) => expect(ask(q, ctx).intent).toMatchObject({ op: 'currency', value, from, to }))
  it('leaves units and bases alone', () => { expect(ask('10 pounds to kg', ctx).intent.op).toBe('convert'); expect(ask('5 miles to km', ctx).intent.op).toBe('convert'); expect(ask('255 in hex', ctx).intent.op).toBe('base') })
  it('does not mix money and units', () => expect(() => ask('10 dollars to km', ctx)).toThrow())
  it('gives the amount, the rate and its day', () => {
    const r = run({ op: 'currency', value: '50*2', from: 'USD', to: 'PHP', rate: pair(rates, 'USD', 'PHP'), say: '' }, scope()).result!
    expect(r.main.text).toBe('6415.05 PHP'); expect(r.status).toBe('approximate'); expect(r.notes.join(' ')).toMatch(/1 USD = 64\.1505 PHP.*26 December 2026/); expect(r.store).toBe('128301/20')
  })
})
describe('loading', () => {
  const store = new Map<string, string>(), answer = (body: unknown, ok = true) => vi.fn(async () => ({ ok, status: ok ? 200 : 500, json: async () => body }))
  beforeEach(() => { store.clear(); vi.resetModules(); vi.useFakeTimers({ now: Date.UTC(2026, 11, 27), toFake: ['Date'] }); vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) }) })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
  const fresh = () => import('../src/state/rates')
  it('asks once, and again only after six hours', async () => {
    const f = answer(table); vi.stubGlobal('fetch', f)
    const { getRates } = await fresh()
    await Promise.all([getRates(), getRates()]); await getRates(); expect(f).toHaveBeenCalledTimes(1)
    vi.setSystemTime(Date.UTC(2026, 11, 27, 7)); await getRates(); expect(f).toHaveBeenCalledTimes(2)
  })
  it('sends no amount and no currency', async () => { const f = answer(table); vi.stubGlobal('fetch', f); await (await fresh()).rateFor('USD', 'PHP'); expect((f.mock.calls[0] as unknown[])[0]).toBe('https://api.frankfurter.dev/v2/rates?base=EUR') })
  it('falls back to the saved rates, and says so', async () => {
    store.set('ultramath-rates', JSON.stringify({ at: Date.UTC(2026, 11, 1), rates })); vi.stubGlobal('fetch', answer(null, false))
    const t = await (await fresh()).getRates(); expect(t.old).toBe(true); expect(t.rates.PHP.rate).toBe('68.609')
  })
  it('explains a failure without saved rates', async () => { vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') })); await expect((await fresh()).rateFor('USD', 'PHP')).rejects.toThrow(/internet/) })
})
