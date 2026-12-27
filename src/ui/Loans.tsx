import { useState } from 'react'
import { MathError } from '../engine/errors'
import { effective, type Plan, schedule, solveTerms, type Terms, type Unknown } from '../engine/finance'
import { insert } from './Calculator'
import { Seg } from './bits'
import { Chart, fmt } from './charts'
import { attempt, Bad, Facts, need, Num, useForm, useScope, useText } from './form'

const money = (v: number) => (Math.abs(v) < 0.005 ? 0 : v).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace('-', '−')
const EVERY: [string, string][] = [['12', 'every month'], ['24', 'twice a month'], ['26', 'every two weeks'], ['52', 'every week'], ['4', 'every three months'], ['2', 'every half year'], ['1', 'every year']]
const ADDED: [string, string][] = [['same', 'with each payment'], ['365', 'every day'], ['12', 'every month'], ['4', 'every three months'], ['2', 'every half year'], ['1', 'every year']]
/** What each quantity is called for a loan and for savings, with a value to start from. */
const NAMES: Record<Plan, Record<Unknown, [name: string, value: string]>> = {
  loan: { payment: ['Payment', '1200'], start: ['Amount of the loan', '200000'], count: ['Years', '30'], rate: ['Interest per year (%)', '6'], end: ['Still owed at the end', '0'] },
  save: { end: ['Goal or end amount', '20000'], start: ['Amount at the start', '1000'], payment: ['Payment', '100'], count: ['Years', '10'], rate: ['Interest per year (%)', '5'] },
}
const time = (n: number, per: number) => { const m = Math.round((n / per) * 12), y = Math.floor(m / 12), r = m % 12, s = (k: number, w: string) => (k ? [`${k} ${w}${k === 1 ? '' : 's'}`] : []); return [...s(y, 'year'), ...s(r, 'month')].join(' and ') || 'less than a month' }

/** Loans and savings: finds any one quantity from the others, and lists every payment. */
export function Loans() {
  const [plan, setPlan] = useForm<Plan>('money.plan', 'loan'), names = NAMES[plan], [find0, setFind] = useForm<Unknown>(`${plan}.find`, plan === 'loan' ? 'payment' : 'end'), find = find0 in names ? find0 : 'payment', scope = useScope(), [each, setEach] = useState(false)
  const [per0, setPer] = useForm(`${plan}.per`, '12'), [comp0, setComp] = useForm(`${plan}.comp`, 'same'), [when, setWhen] = useForm<'end' | 'start'>(`${plan}.when`, 'end')
  const t = Object.fromEntries((Object.keys(names) as Unknown[]).map(k => [k, useText(`${plan}.${k}`, names[k][1])])) as Record<Unknown, string>, per = +per0, every = EVERY.find(e => e[0] === per0)?.[1] ?? 'every month'
  const r = attempt(() => {
    const read = (k: Unknown) => (k === find ? 0 : need(t[k], `“${names[k][0]}”`, scope)), years = read('count'), count = Math.round(years * per)
    if (find !== 'count' && Math.abs(years * per - count) > 1e-6) throw new MathError(`With a payment ${every}, the time must be a whole number of payments. ${fmt(years)} years would be ${fmt(years * per)} payments.`)
    const q: Terms = { plan, start: read('start'), payment: read('payment'), rate: read('rate'), end: read('end'), count, per, comp: comp0 === 'same' ? per : +comp0, early: when === 'start' }, value = solveTerms(q, find), full = { ...q, [find]: value }
    if (full.count > 5000) throw new MathError('This takes more than 5000 payments')
    return { value, full, s: schedule(full) }
  }), v = r.v
  const say = v && (find === 'count' ? time(Math.ceil(v.value - 1e-9), per) : find === 'rate' ? `${fmt(v.value, 6)}%` : money(v.value)), last = v?.s.rows[v.s.rows.length - 1]
  const years = v ? Array.from({ length: Math.ceil(v.s.rows.length / per) }, (_, i) => { const p = v.s.rows.slice(i * per, (i + 1) * per); return { n: i + 1, interest: p.reduce((a, q) => a + q.interest, 0), payment: p.reduce((a, q) => a + q.payment, 0), balance: p[p.length - 1].balance } }) : []
  const line = v ? [{ n: 0, balance: v.full.start }, ...v.s.rows] : [], top = Math.max(...line.map(q => q.balance), 1), list = each ? v?.s.rows.slice(0, 600) ?? [] : years
  return <><Seg label="Loan or savings" value={plan} onChange={setPlan} options={[['loan', 'Loan'], ['save', 'Savings']]} />
    <label className="lab">Find<select className="field" value={find} onChange={e => setFind(e.target.value as Unknown)}>{(Object.keys(names) as Unknown[]).map(k => <option key={k} value={k}>{names[k][0].replace(' (%)', '')}</option>)}</select></label>
    <div className="gopts" style={{ border: 0, margin: 0, padding: 0 }}>{(Object.keys(names) as Unknown[]).filter(k => k !== find).map(k => <Num key={plan + k} label={names[k][0]} k={`${plan}.${k}`} or={names[k][1]} steps={k === 'count' ? [1] : [0]} />)}
      <label className="lab">Payments<select className="field" value={per0} onChange={e => setPer(e.target.value)}>{EVERY.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
      <label className="lab">Interest is added<select className="field" value={comp0} onChange={e => setComp(e.target.value)}>{ADDED.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
      <label className="lab">Payment is made<select className="field" value={when} onChange={e => setWhen(e.target.value as 'end')}><option value="end">at the end of each period</option><option value="start">at the beginning</option></select></label></div>
    <Bad e={r.error} />
    {v && last && <><div className="verdict yes" aria-live="polite"><b className="num big">{say}</b><span className="dim">{names[find][0].replace(' (%)', '')}{find === 'payment' ? `, ${every}` : find === 'count' ? `: ${v.s.rows.length} payments` : ''}</span></div>
      <Facts rows={[['Paid in total', money(v.s.paid)], [plan === 'loan' ? 'Interest in total' : 'Interest earned', money(v.s.interest)], [plan === 'loan' ? 'Owed at the end' : 'Saved at the end', money(last.balance)], ['Real yearly rate', `${fmt(effective(v.full.rate, v.full.comp), 6)}%`, 'The yearly rate with compounding']]} />
      <button className="btn s" style={{ justifySelf: 'start' }} onClick={() => insert(String(Number(v.value.toPrecision(12))))}>Use in the calculator</button>
      <Chart title={plan === 'loan' ? 'What is still owed' : 'What is saved'} x={[0, line.length - 1 || 1].map(q => q / per) as [number, number]} y={[0, top * 1.05]} height={210} xLabel="years" tip={(g, px) => { const q = line[Math.max(0, Math.min(line.length - 1, Math.round(g.ux(px) * per)))]; return { px: g.X(q.n / per), py: g.Y(q.balance), lines: [money(q.balance), q.n ? `after payment ${q.n}` : 'at the start'] } }}>{g => <path d={line.map((q, i) => `${i ? 'L' : 'M'}${g.X(q.n / per).toFixed(1)},${g.Y(q.balance).toFixed(1)}`).join('')} fill="none" stroke="var(--c1)" strokeWidth={2.5} />}</Chart>
      <label className="check"><input type="checkbox" checked={each} onChange={e => setEach(e.target.checked)} />List every payment</label>
      <div className="sheet"><table className="data"><thead><tr><th>{each ? 'Payment' : 'Year'}</th><th>Paid</th><th>Interest</th><th>{plan === 'loan' ? 'Owed' : 'Saved'}</th></tr></thead><tbody>{list.map(q => <tr key={q.n}><td>{q.n}</td><td className="num">{money(q.payment)}</td><td className="num">{money(q.interest)}</td><td className="num">{money(q.balance)}</td></tr>)}{each && v.s.rows.length > 600 && <tr><td colSpan={4} className="dim">and {v.s.rows.length - 600} more</td></tr>}</tbody></table></div>
      <p className="small dim">The list rounds every payment and its interest to cents.{plan === 'loan' && Math.abs(v.s.last - v.full.payment) >= 0.005 && v.full.end < 0.005 ? ` The last payment is ${money(v.s.last)}.` : ''} A bank may round differently or add fees. This is arithmetic, not financial advice.</p></>}
  </>
}
