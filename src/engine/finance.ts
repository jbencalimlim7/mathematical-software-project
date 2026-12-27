import { MathError } from './errors'

/**
 * Loans and savings with equal payments. One equation links the start amount, the payment, the rate, the
 * number of payments and the end amount, so any one of them follows from the other four.
 */
export type Plan = 'loan' | 'save'
export type Unknown = 'start' | 'payment' | 'rate' | 'count' | 'end'
export interface Terms {
  plan: Plan
  /** The money borrowed, or the savings at the beginning. */
  start: number
  payment: number
  /** Percent for each year, before compounding. */
  rate: number
  /** Number of payments. */
  count: number
  /** What is still owed, or saved, after the last payment. */
  end: number
  /** Payments in a year. */
  per: number
  /** How many times a year interest is added. */
  comp: number
  /** Payments at the beginning of each period. */
  early: boolean
}
export interface Row { n: number; interest: number; payment: number; balance: number }
export interface Schedule { rows: Row[]; paid: number; interest: number; last: number }

/** Interest for one payment period, as a fraction. */
export const periodic = (rate: number, per: number, comp: number) => Math.expm1((comp / per) * Math.log1p(rate / 100 / comp))
/** What the yearly rate comes to with compounding, in percent. */
export const effective = (rate: number, comp: number) => 100 * Math.expm1(comp * Math.log1p(rate / 100 / comp))
/** (1 + i)^n, and the value of n payments of 1 at the end of that time. */
const growth = (i: number, n: number, early: boolean): [number, number] => { const e = Math.expm1(n * Math.log1p(i)); return [e + 1, (i ? e / i : n) * (early ? 1 + i : 1)] }
export function endOf(t: Terms, i = periodic(t.rate, t.per, t.comp)): number { const [g, s] = growth(i, t.count, t.early); return t.start * g + (t.plan === 'loan' ? -1 : 1) * t.payment * s }

function check(t: Terms, find: Unknown) {
  const bad = (k: Unknown, v: number, name: string, least = 0) => { if (find !== k && !(Number.isFinite(v) && v >= least)) throw new MathError(`${name} cannot be ${least ? `less than ${least}` : 'negative'}`) }
  bad('start', t.start, t.plan === 'loan' ? 'The loan' : 'The start amount'); bad('payment', t.payment, 'The payment'); bad('rate', t.rate, 'The interest rate'); bad('end', t.end, 'The end amount'); bad('count', t.count, 'The number of payments', 1)
  if (find !== 'rate' && t.rate > 1000) throw new MathError('The interest rate can be at most 1000% a year')
  if (find !== 'count' && t.count > 5000) throw new MathError('The limit is 5000 payments')
}
/** Finds the missing quantity. The number of payments can come out as a fraction. */
export function solveTerms(t: Terms, find: Unknown): number {
  check(t, find)
  const loan = t.plan === 'loan', sign = loan ? -1 : 1, i = find === 'rate' ? 0 : periodic(t.rate, t.per, t.comp), [g, s] = find === 'count' || find === 'rate' ? [1, 1] : growth(i, t.count, t.early)
  switch (find) {
    case 'end': { const v = endOf(t, i); if (v < -1e-9 * t.start) throw new MathError('These payments are more than the loan needs. Find the number of payments instead.'); return Math.max(0, v) }
    case 'start': { const v = (t.end - sign * t.payment * s) / g; if (v < 0) throw new MathError('The payments alone already reach more than this goal, so nothing is needed at the start'); return v }
    case 'payment': { const v = (sign * (t.end - t.start * g)) / s; if (v < 0) throw new MathError(loan ? 'The amount left at the end is more than the loan grows to' : 'The start amount alone already grows to more than this goal, so no payments are needed'); return v }
    case 'count': {
      const m = t.payment * (t.early ? 1 + i : 1)
      if (loan && t.end >= t.start) throw new MathError('The amount left at the end must be less than the loan')
      if (!loan && t.end <= t.start) throw new MathError('The goal is already reached at the start')
      if (loan && m <= t.start * i) throw new MathError(t.payment ? 'This payment does not cover the interest, so the loan would never be paid off' : 'Without payments the loan is never paid off')
      if (!i) { if (!m) throw new MathError('Without interest or payments the savings never grow'); return Math.abs(t.end - t.start) / m }
      const v = Math.log((t.end * i + sign * m) / (t.start * i + sign * m)) / Math.log1p(i)
      if (!Number.isFinite(v)) throw new MathError('With no start amount and no payments, the savings never grow')
      return v
    }
    case 'rate': {
      // The end amount, counted in money of today, only moves one way when the rate rises
      const f = (r: number) => { const q = periodic(r, t.per, t.comp), [h, k] = growth(q, t.count, t.early); return loan ? t.start - (t.payment * k + t.end) / h : t.start * h + t.payment * k - t.end }
      if (Math.abs(f(0)) <= 1e-12 * Math.max(t.start, t.end)) return 0
      if (f(0) > 0) throw new MathError(loan ? 'The payments add up to less than the loan, so there is no interest rate that fits' : 'The payments already reach the goal without interest')
      let lo = 0, hi = 1
      while (!(f(hi) > 0)) { hi *= 2; if (hi > 1e5) throw new MathError('No interest rate below 100 000% fits these amounts') }
      for (let k = 0; k < 200 && hi - lo > 1e-14 * hi; k++) { const c = (lo + hi) / 2; if (f(c) > 0) hi = c; else lo = c }
      return (lo + hi) / 2
    }
  }
}
const cents = (v: number) => Math.round((v + Number.EPSILON * Math.abs(v)) * 100) / 100
/**
 * Every payment, with interest and payments rounded to cents as a bank does. A loan that ends at zero gets
 * a last payment that clears it exactly.
 */
export function schedule(t: Terms): Schedule {
  const i = periodic(t.rate, t.per, t.comp), n = Math.ceil(t.count - 1e-9), loan = t.plan === 'loan', clears = loan && t.end < 0.005, pay = cents(t.payment), rows: Row[] = []
  let balance = cents(t.start), paid = 0, interest = 0
  for (let k = 1; k <= n && !(clears && balance <= 0); k++) {
    const before = balance
    let p = pay, r: number
    if (t.early) { if (clears && (k === n || p > balance)) p = balance; balance = cents(balance + (loan ? -p : p)); r = cents(balance * i) } else { r = cents(before * i); if (clears && (k === n || p > before + r)) p = cents(before + r); balance = cents(balance + (loan ? -p : p)) }
    balance = cents(balance + r); paid += p; interest += r
    rows.push({ n: k, interest: r, payment: p, balance })
  }
  return { rows, paid: cents(paid), interest: cents(interest), last: rows[rows.length - 1]?.payment ?? 0 }
}
