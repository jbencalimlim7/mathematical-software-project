import { useMemo } from 'react'
import { type Area, asCalculator, between, checkParams, type DistId, DISTS, quantile } from '../engine/distributions'
import { MathError } from '../engine/errors'
import { bayes, checkBayes, checkCounting, checkEvents, checkTable, COUNTING, type Counting, events, expected, type Link, LINKS } from '../engine/probability'
import { calculate } from '../state/actions'
import { useStore } from '../state/store'
import { Icon, IconBtn, Seg, Tex } from './bits'
import { DistChart, fmt, shadeOf } from './charts'
import { attempt, Bad, Facts, need, Num, useExact, useForm, useScope, useText, Value } from './form'
import { Spin, stepKey } from './Spin'

export function Distributions() {
  const form = useStore(s => s.form), scope = useScope(), [id, setId] = useForm<DistId>('dist', 'normal'), [ask, setAsk] = useForm<Area>('ask', 'left'), d = DISTS[id] ?? DISTS.normal
  const par = d.params.map((p, i) => form[`${d.id}.${i}`] ?? String(p.value)), args = attempt(() => { const v = par.map((t, i) => need(t, d.params[i].label, scope)); checkParams(d, v); return v })
  // Starting limits follow the distribution, until the person types their own
  const [m, s] = args.v ? [d.mean(args.v), Math.sqrt(d.variance(args.v))] : [0, 1], tidy = (v: number) => String(d.discrete ? Math.max(0, Math.round(v)) : Number(v.toPrecision(3))), ok = Number.isFinite(m) && Number.isFinite(s), lo0 = ok ? tidy(m - s) : '0', hi0 = ok ? tidy(m + s) : '1', lo = form[`${d.id}.lo`] ?? lo0, hi = form[`${d.id}.hi`] ?? hi0, tail = useText('area', '0.95')
  const r = args.v && attempt(() => {
    const p = args.v!
    if (ask === 'inv') { const q = need(tail, 'the area', scope); if (!(q >= 0 && q <= 1)) throw new MathError('The area must be from 0 to 1'); const x = quantile(d, q, p); return { a: -Infinity, b: x, p: d.cdf(x, p), x, q } }
    const a = ask === 'left' ? -Infinity : need(lo, 'the lower limit', scope), b = ask === 'right' ? Infinity : need(hi, 'the upper limit', scope)
    if (a > b) throw new MathError('The first limit must be smaller than the second')
    return { a, b, p: ask === 'left' ? d.cdf(b, p) : ask === 'right' ? d.sf(d.discrete ? Math.ceil(a) - 1 : a, p) : between(d, a, b, p), x: undefined, q: 0 }
  }), v = r?.v
  const says = v && (ask === 'inv' ? `x = ${fmt(v.x!, 8)}` : ask === 'left' ? `P(X ≤ ${fmt(v.b)}) = ${fmt(v.p, 8)}` : ask === 'right' ? `P(X ≥ ${fmt(v.a)}) = ${fmt(v.p, 8)}` : v.a === v.b ? `P(X = ${fmt(v.a)}) = ${fmt(v.p, 8)}` : `P(${fmt(v.a)} ≤ X ≤ ${fmt(v.b)}) = ${fmt(v.p, 8)}`)
  const calc = v && args.v && asCalculator(d, args.v, ask, ask === 'inv' ? v.q : v.a, v.b)
  return <div className="pair"><div className="stack">
    <label className="lab">Distribution<select className="field" value={d.id} onChange={e => setId(e.target.value as DistId)}><optgroup label="Counts">{Object.values(DISTS).filter(q => q.discrete).map(q => <option key={q.id} value={q.id}>{q.name}</option>)}</optgroup><optgroup label="Measurements">{Object.values(DISTS).filter(q => !q.discrete).map(q => <option key={q.id} value={q.id}>{q.name}</option>)}</optgroup></select></label>
    <p className="small dim">{d.use} X is {d.counts}.</p>
    <div className="controls">{d.params.map((p, i) => <Num key={d.id + i} label={p.label} k={`${d.id}.${i}`} or={String(p.value)} steps={Number.isInteger(p.value) ? [d.discrete || /freedom|Shape|Scale|Standard|deviation|α|β/.test(p.label) ? 0 : undefined] : undefined} />)}</div>
    <div className="lab small dim">Find the probability that X is<Seg label="Question" value={ask} onChange={setAsk} options={[['left', 'at most'], ['right', 'at least'], ['mid', 'between'], ['inv', 'find x']]} /></div>
    <div className="controls">{ask === 'inv' ? <Num label="Probability at or below x" k="area" or="0.95" /> : <>{ask !== 'left' && <Num label={ask === 'mid' ? 'From' : 'At least'} k={`${d.id}.lo`} or={lo0} steps={d.discrete ? [0] : []} />}{ask !== 'right' && <Num label={ask === 'mid' ? 'To' : 'At most'} k={`${d.id}.hi`} or={hi0} steps={d.discrete ? [0] : []} />}</>}</div>
    {ask === 'mid' && d.discrete && <p className="small dim">Both ends count. For exactly one value, type it in both fields.</p>}
    <Bad e={args.error ?? r?.error} />
    {v && <div className="verdict yes" aria-live="polite"><b className="num big">{says}</b><span className="dim num">{ask === 'inv' ? `The probability at or below this value is ${fmt(v.p, 6)}.` : `About ${fmt(v.p * 100, 4)}%${v.p > 0 && v.p < 1 ? `, or 1 time in ${fmt(1 / v.p, 3)}` : ''}`}</span></div>}
    {args.v && <Facts rows={[['Mean', fmt(m, 6)], ['Variance', fmt(s * s, 6)], ['Standard deviation', fmt(s, 6)]]} />}
    {calc && <button className="btn s" style={{ justifySelf: 'start' }} onClick={() => { void calculate(calc); useStore.getState().set({ workspace: 'calculator' }) }}>Send to the calculator: {calc}</button>}
  </div>
    {args.v && <DistChart d={d} par={args.v} shade={v ? shadeOf(ask === 'inv' ? 'left' : ask, v.a, v.b) : []} title={`${d.name} distribution`} height={340} />}</div>
}
type Sub = 'count' | 'events' | 'bayes' | 'expect'
export function Probability() {
  const [sub, setSub] = useForm<Sub>('prob', 'count')
  return <><Seg label="Topic" value={sub} onChange={setSub} options={[['count', 'Counting'], ['events', 'Two events'], ['bayes', "Bayes' theorem"], ['expect', 'Expected value']]} />{{ count: <Count />, events: <Events />, bayes: <Bayes />, expect: <Expect /> }[sub]}</>
}
function Send({ expr }: { expr: string }) { return <button className="btn s" style={{ justifySelf: 'start' }} onClick={() => { void calculate(expr); useStore.getState().set({ workspace: 'calculator' }) }}>Send to the calculator</button> }
function Count() {
  const form = useStore(s => s.form), [k, setK] = useForm<Counting>('count', 'comb'), c = COUNTING[k] ?? COUNTING.comb, v = c.fields.map(([, or], i) => form[`count.${k}.${i}`] ?? or), ok = attempt(() => { checkCounting(k, v); return c.expr(v) }), r = useExact(ok.v ? [ok.v] : [])
  return <div className="stack narrow">
    <label className="lab">What are you counting?<select className="field" value={k} onChange={e => setK(e.target.value as Counting)}>{Object.entries(COUNTING).map(([id, q]) => <option key={id} value={id}>{q.q}</option>)}</select></label>
    <p className="small dim">{c.name}. Example: {c.eg}.</p>
    <div className="controls">{c.fields.map(([label, or], i) => <Num key={k + i} label={label} k={`count.${k}.${i}`} or={or} steps={/^\d+$/.test(or) ? [0] : undefined} />)}</div>
    <Bad e={ok.error} />
    {ok.v && <><div className="result-box stack" style={{ gap: 6 }}><Tex s={c.tex} /><Value v={r?.[0]} /></div><Send expr={ok.v} /></>}
  </div>
}
function Events() {
  const scope = useScope(), [link, setLink] = useForm<Link>('link', 'both'), a = useText('pa', '1/2'), b = useText('pb', '1/3'), known = useText('pk', '1/6'), l = LINKS[link] ?? LINKS.both
  const ok = attempt(() => { const A = need(a, 'P(A)', scope), B = need(b, 'P(B)', scope), K = l.field ? need(known, l.field, scope) : 0, both = link === 'both' ? K : link === 'given' ? K * B : link === 'either' ? A + B - K : link === 'independent' ? A * B : 0; checkEvents(A, B, both); return { A, B, both, lines: events(a, b, link, known) } }), v = ok.v, lines = v?.lines.filter(q => !(q.needs === 'P(B) is 0' && !v.B) && !(q.needs === 'P(A) is 0' && !v.A)) ?? [], r = useExact(lines.map(q => q.expr))
  return <div className="pair"><div className="stack">
    <div className="controls"><Num label="P(A)" k="pa" or="1/2" /><Num label="P(B)" k="pb" or="1/3" /></div>
    <div className="controls"><label className="lab">What else do you know?<select className="field" value={link} onChange={e => setLink(e.target.value as Link)}>{Object.entries(LINKS).map(([id, q]) => <option key={id} value={id}>{q.name}</option>)}</select></label>{l.field && <Num label={l.field} k="pk" or="1/6" />}</div>
    <p className="small dim">Fractions, decimals and percentages such as 25% all work.</p><Bad e={ok.error} />
    {v && <Venn a={v.A - v.both} b={v.B - v.both} both={v.both} none={1 - v.A - v.B + v.both} />}
    {v && v.A > 0 && v.B > 0 && <p>{Math.abs(v.both - v.A * v.B) < 1e-12 ? 'A and B are independent: knowing one does not change the chance of the other.' : v.both < 1e-15 ? 'A and B cannot both happen.' : `A and B are not independent: when B happens, A becomes ${v.both / v.B > v.A ? 'more' : 'less'} likely.`}</p>}
  </div>{v && <div className="scroll-x"><table className="data"><thead><tr><th>Probability of</th><th>Rule</th><th>Value</th></tr></thead><tbody>{lines.map((q, i) => <tr key={q.label}><th>{q.label}</th><td><Tex s={q.tex} /></td><td><Value v={r?.[i]} /></td></tr>)}</tbody></table></div>}</div>
}
const Venn = ({ a, b, both, none }: { a: number; b: number; both: number; none: number }) => <svg className="venn" viewBox="0 0 320 170" role="img" aria-label={`Only A ${fmt(a, 3)}, both ${fmt(both, 3)}, only B ${fmt(b, 3)}, neither ${fmt(none, 3)}`}>
  <rect x="1" y="1" width="318" height="168" rx="10" fill="none" stroke="var(--line2)" /><circle cx="125" cy="85" r="62" fill="var(--c1)" fillOpacity={0.28} stroke="var(--c1)" strokeWidth={2} /><circle cx="195" cy="85" r="62" fill="var(--c2)" fillOpacity={0.28} stroke="var(--c2)" strokeWidth={2} />
  <text x="70" y="24">A</text><text x="243" y="24">B</text><text x="96" y="89" textAnchor="middle">{fmt(a, 3)}</text><text x="160" y="89" textAnchor="middle">{fmt(both, 3)}</text><text x="224" y="89" textAnchor="middle">{fmt(b, 3)}</text><text x="308" y="158" textAnchor="end">neither {fmt(Math.max(0, none), 3)}</text></svg>

/** Rows of text fields, kept as one text with a line for each row. */
function useRows(key: string, or: string): [string[][], (r: string[][]) => void] { const v = useText(key, or), fill = useStore(s => s.fill), w = or.split('\n')[0].split('\t').length; return [v.split('\n').map(l => { const c = l.split('\t'); return Array.from({ length: w }, (_, i) => c[i] ?? '') }), r => fill({ [key]: r.map(q => q.map(t => t.replace(/[\t\n]/g, ' ')).join('\t')).join('\n') })] }
function Rows({ head, rows, set, least = 1, blank, whole }: { /** The column with up and down buttons. */ whole?: number; head: string[]; rows: string[][]; set: (r: string[][]) => void; least?: number; blank: (n: number) => string[] }) {
  return <><div className="scroll-x"><table className="data entry"><thead><tr>{head.map(h => <th key={h}>{h}</th>)}<th /></tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => { const put = (v: string) => set(rows.map((q, k) => (k === i ? q.map((t, n) => (n === j ? v : t)) : q))), input = <input className="field" aria-label={`${head[j]}, row ${i + 1}`} value={c} autoComplete="off" spellCheck={false} onChange={e => put(e.target.value)} onKeyDown={e => { if (j === whole) stepKey(e, put) }} />; return <td key={j}>{j === whole ? <Spin value={c} onChange={put}>{input}</Spin> : input}</td> })}<td>{rows.length > least && <IconBtn small n="x" label={`Remove row ${i + 1}`} onClick={() => set(rows.filter((_, k) => k !== i))} />}</td></tr>)}</tbody></table></div>{rows.length < 40 && <button className="btn s" style={{ justifySelf: 'start' }} onClick={() => set([...rows, blank(rows.length + 1)])}><Icon n="plus" size={14} />Add a row</button>}</>
}
function Bayes() {
  const scope = useScope(), [rows, set] = useRows('causes', 'Ill\t1%\t95%\nHealthy\t99%\t8%'), what = useText('evidence', 'the test is positive')
  const ok = attempt(() => { const c = rows.map((r, i) => ({ name: r[0].trim() || `Cause ${i + 1}`, prior: r[1], like: r[2] })), P = c.map(q => need(q.prior, `the starting chance of ${q.name}`, scope)), L = c.map(q => need(q.like, `the chance under ${q.name}`, scope)); checkBayes(P, L); const total = P.reduce((s, p, i) => s + p * L[i], 0); if (!total) throw new MathError('The evidence can never happen with these numbers, so there is nothing to update'); return { c, P, post: P.map((p, i) => (p * L[i]) / total), expr: bayes(c) } }), v = ok.v, r = useExact(v?.expr ?? [])
  return <div className="pair"><div className="stack">
    <Num label="What did you observe?" k="evidence" or="the test is positive" />
    <Rows head={['Possible cause', 'Chance before', 'Chance of the observation if so']} rows={rows} set={set} least={2} blank={n => [`Cause ${n}`, '0', '50%']} />
    <p className="small dim">Example: 1% of people are ill. The test finds 95% of ill people, and is wrong for 8% of healthy people. The column Chance before must add up to 100%.</p><Bad e={ok.error} />
  </div>{v && <div className="stack"><h3>Now that {what || 'you observed it'}</h3>
    {v.c.map((c, i) => <div key={i} className="stack" style={{ gap: 4 }}><div className="row"><b className="grow">{c.name}</b><Value v={r?.[i + 1]} /></div><div className="bar" role="img" aria-label={`${c.name}: before ${fmt(v.P[i] * 100, 3)}%, now ${fmt(v.post[i] * 100, 3)}%`}><i style={{ width: `${v.post[i] * 100}%` }} /></div><p className="small dim num">{fmt(v.P[i] * 100, 3)}% before, {fmt(v.post[i] * 100, 3)}% now</p></div>)}
    <Facts wide rows={[['Chance of the observation', <Value key="e" v={r?.[0]} />]]} /><Tex s={'P(H\\mid E)=\\frac{P(H)\\,P(E\\mid H)}{\\sum P(H_i)\\,P(E\\mid H_i)}'} /></div>}</div>
}
function Expect() {
  const scope = useScope(), [rows, set] = useRows('outcomes', '1\t1/6\n2\t1/6\n3\t1/6\n4\t1/6\n5\t1/6\n6\t1/6')
  const ok = attempt(() => { const x = rows.map((r, i) => need(r[0], `the value in row ${i + 1}`, scope)), p = rows.map((r, i) => need(r[1], `the probability in row ${i + 1}`, scope)); checkTable(p); return { x, p, expr: expected(rows.map(r => r[0]), rows.map(r => r[1])) } }), v = ok.v, r = useExact(v?.expr ?? []), top = v ? Math.max(...v.p) : 1
  const formula = useMemo(() => 'E(X)=\\sum x\\,p,\\qquad \\operatorname{Var}(X)=\\sum x^2p-E(X)^2', [])
  return <div className="pair"><div className="stack"><Rows whole={0} head={['Value x', 'Probability']} rows={rows} set={set} blank={() => ['0', '0']} /><Bad e={ok.error} /></div>
    {v && <div className="stack"><Facts wide rows={[['Expected value', <Value key="m" v={r?.[0]} />], ['Variance', <Value key="v" v={r?.[1]} />], ['Standard deviation', <Value key="s" v={r?.[2]} />]]} /><Tex s={formula} /><p className="small dim">The expected value is the average result over very many tries.</p>
      <div className="stack" style={{ gap: 6 }}>{v.x.map((x, i) => <div key={i} className="hbar"><span className="num">{fmt(x)}</span><div className="bar"><i style={{ width: `${(v.p[i] / top) * 100}%` }} /></div><span className="num small dim">{fmt(v.p[i], 4)}</span></div>)}</div></div>}</div>
}
