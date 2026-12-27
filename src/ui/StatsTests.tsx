import { useMemo } from 'react'
import { quantile } from '../engine/distributions'
import { anova, correlationTest, goodness, independence, meanTest, pairedTest, proportionTest, type Sample, sample, type Side, type TestResult, twoMeans, twoProportions, varianceTest, verdict } from '../engine/inference'
import { MathError } from '../engine/errors'
import type { Scope } from '../engine/evaluate'
import { type Column, numbers, together } from '../state/data'
import { type TestId, TESTS } from '../state/pages'
import { useStore } from '../state/store'
import { Seg, Tex } from './bits'
import { DistChart, fmt } from './charts'
import { attempt, Bad, Choose, Facts, Many, need, Num, usable, useForm, useScope } from './form'

const SIDED: TestId[] = ['mean', 'two', 'paired', 'prop', 'prop2', 'corr', 'var'], SUMMARY: TestId[] = ['mean', 'two', 'var']
/** The Tests page. A question chooses the test, and the answer starts with a sentence. */
export function Tests() {
  const form = useStore(s => s.form), all = useStore(s => s.data), data = usable(all), scope = useScope(), [id, setId] = useForm<TestId>('test', 'mean'), t = TESTS.find(q => q.id === id) ?? TESTS[0]
  const [src, setSrc] = useForm<'data' | 'numbers'>('from', 'data'), [side, setSide] = useForm<Side>('side', 'two'), [a0, setA] = useForm('a', ''), [b0, setB] = useForm('b', ''), [g0, setG] = useForm('groups', ''), [exp0, setExp] = useForm('share', ''), [lab0, setLab] = useForm('labels', ''), [equal, setEqual] = useForm('equal', ''), [known, setKnown] = useForm('known', '')
  const numbersIn = SUMMARY.includes(t.id) && src === 'numbers', own = data.filter(c => !(t.id === 'good' && c.name === lab0)), a = own.find(c => c.name === a0) ?? (t.id === 'good' ? own[own.length - 1] : own[0]), b = own.find(c => c.name === b0 && c !== a) ?? own.find(c => c !== a), picked = data.filter(c => g0.split('\n').includes(c.name)), groups = picked.length ? picked : data
  // Without a value from the person, the test starts at a round number near the data
  const mu0 = !numbersIn && a ? String(Number((numbers(a).reduce((s, v) => s + v, 0) / numbers(a).length).toPrecision(1))) : '50'
  const r = useMemo(() => attempt(() => run(t.id, { form: { mu0, ...form }, scope, side, a, b, groups, all, numbersIn, equal: !!equal, known: !!known, exp: exp0, labels: lab0 })), [t.id, form, scope, side, a, b, all, numbersIn])
  const alpha = attempt(() => { const v = need(form.alpha ?? '0.05', 'the significance level', scope); if (!(v > 0 && v < 1)) throw new MathError('The significance level must be between 0 and 1. Common choices are 0.05 and 0.01.'); return v })
  const two = ['two', 'paired', 'corr', 'var'].includes(t.id), names = numbersIn || !a ? ['The first', 'the second'] : [a.name, b?.name ?? 'the other'], options: [Side, string][] = t.id === 'mean' || t.id === 'prop' ? [['two', 'Different from it'], ['less', 'Less than it'], ['greater', 'Greater than it']] : t.id === 'corr' ? [['two', 'Any relation'], ['greater', 'Rise together'], ['less', 'One falls']] : [['two', 'Different'], ['less', `${names[0]} is smaller`], ['greater', `${names[0]} is larger`]]
  return <>
    <label className="lab">What do you want to know?<select className="field" value={t.id} onChange={e => setId(e.target.value as TestId)}>{TESTS.map(q => <option key={q.id} value={q.id}>{q.q}</option>)}</select></label>
    <p className="small dim">Test: {t.name}</p>
    {SUMMARY.includes(t.id) && <Seg label="Source" value={src} onChange={setSrc} options={[['data', 'Use the data table'], ['numbers', 'I have the mean and SD']]} />}
    {t.id === 'mean' && <div className="controls">{numbersIn ? <Summary i={1} mean="52" sd="6" n="20" sdLabel={known ? 'Known true SD (σ)' : undefined} /> : a && <Choose label="Column" value={a.name} set={setA} columns={own} />}<Num label="Value to compare with" k="mu0" or={mu0} /></div>}
    {t.id === 'mean' && <div className="controls"><label className="check"><input type="checkbox" checked={!!known} onChange={e => setKnown(e.target.checked ? '1' : '')} />I know the true standard deviation (z-test)</label>{known && !numbersIn && <Num label="True standard deviation σ" k="sigma" or="10" steps={[0]} />}</div>}
    {two && <div className="controls">{numbersIn ? <><Summary i={1} mean="52" sd="6" n="20" /><Summary i={2} mean="48" sd="7" n="22" /></> : a && <><Choose label={t.id === 'paired' ? 'Before' : t.id === 'corr' ? 'First measurement' : 'First group'} value={a.name} set={v => { if (v === b?.name) setB(a.name); setA(v) }} columns={own} /><Choose label={t.id === 'paired' ? 'After' : t.id === 'corr' ? 'Second measurement' : 'Second group'} value={b?.name ?? ''} set={setB} columns={own.filter(c => c !== a)} /></>}</div>}
    {t.id === 'two' && <label className="check"><input type="checkbox" checked={!!equal} onChange={e => setEqual(e.target.checked ? '1' : '')} />Assume that both groups have the same true spread (pooled test)</label>}
    {t.id === 'prop' && <div className="controls"><Num label="Successes" k="k1" or="58" steps={[0]} /><Num label="Out of" k="m1" or="100" steps={[0]} /><Num label="Share to compare with" k="p0" or="0.5" hint="0.5 or 50/100" /></div>}
    {t.id === 'prop2' && <div className="controls"><Num label="Group 1: successes" k="k1" or="58" steps={[0]} /><Num label="Group 1: out of" k="m1" or="100" steps={[0]} /><Num label="Group 2: successes" k="k2" or="45" steps={[0]} /><Num label="Group 2: out of" k="m2" or="100" steps={[0]} /></div>}
    {t.id === 'good' && a && <div className="controls"><Choose label="Counts" value={a.name} set={setA} columns={own} /><Choose label="Group names" value={lab0} set={setLab} none="Row numbers" columns={data.filter(c => c !== a)} /><Choose label="Expected counts or shares" value={exp0} set={setExp} none="All groups equal" columns={data.filter(c => c !== a)} /></div>}
    {(t.id === 'anova' || t.id === 'table') && !!data.length && <Many label={t.id === 'anova' ? 'Groups. Each column is one group.' : 'Columns of counts. Each row is one category.'} value={groups.map(c => c.name)} set={setG} columns={data} />}
    <div className="controls">{SIDED.includes(t.id) && <label className="lab">I expect<select className="field" value={side} onChange={e => setSide(e.target.value as Side)}>{options.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>}<Num label="Significance level α" k="alpha" or="0.05" /></div>
    <Bad e={alpha.error ?? r.error} />
    {r.v && alpha.v !== undefined && <Outcome r={r.v} alpha={alpha.v} />}
  </>
}
const Summary = ({ i, mean, sd, n, sdLabel }: { i: number; mean: string; sd: string; n: string; sdLabel?: string }) => <><Num label={`Mean ${i}`} k={`mean${i}`} or={mean} /><Num label={sdLabel ?? `Standard deviation ${i}`} k={`sd${i}`} or={sd} steps={[0]} /><Num label={`Count n ${i}`} k={`n${i}`} or={n} steps={[2]} /></>
interface In { form: Record<string, string>; scope: Scope; side: Side; a?: Column; b?: Column; groups: Column[]; all: Column[]; numbersIn: boolean; equal: boolean; known: boolean; exp: string; labels: string }
function run(id: TestId, q: In): TestResult {
  const n = (k: string, or: string, what: string) => need(q.form[k] ?? or, what, q.scope), conf = 1 - n('alpha', '0.05', 'the significance level')
  const given = (i: 1 | 2): Sample => ({ name: i === 1 ? 'The first group' : 'The second group', mean: n(`mean${i}`, i === 1 ? '52' : '48', 'the mean'), s: n(`sd${i}`, i === 1 ? '6' : '7', 'the standard deviation'), n: n(`n${i}`, i === 1 ? '20' : '22', 'the count') })
  const col = (c?: Column) => { if (!c) throw new MathError('This test needs another column of numbers. Add one in the table, or load an example.'); return c }, from = (i: 1 | 2) => { if (q.numbersIn) return given(i); const c = col(i === 1 ? q.a : q.b); return sample(c.name, numbers(c)) }
  const pair = () => { const x = col(q.a), y = col(q.b); return { l: together([x, y]).lists, names: [x.name, y.name] as [string, string] } }
  switch (id) {
    case 'mean': { const s = q.numbersIn ? { ...given(1), name: 'The group' } : from(1); return meanTest(s, n('mu0', '50', 'the value to compare with'), q.side, conf, q.known ? (q.numbersIn ? s.s : n('sigma', '10', 'the true standard deviation')) : undefined) }
    case 'two': return twoMeans(from(1), from(2), q.side, conf, q.equal)
    case 'var': return varianceTest(from(1), from(2), q.side, conf)
    case 'paired': { const { l, names } = pair(); return pairedTest(l[0], l[1], names, q.side, conf) }
    case 'corr': { const { l, names } = pair(); return correlationTest(l[0], l[1], names, q.side, conf) }
    case 'prop': return proportionTest(n('k1', '58', 'the successes'), n('m1', '100', 'the total'), n('p0', '0.5', 'the share'), q.side, conf)
    case 'prop2': return twoProportions(n('k1', '58', 'the successes'), n('m1', '100', 'the total'), n('k2', '45', 'the successes'), n('m2', '100', 'the total'), q.side, conf)
    case 'good': { const c = col(q.a), e = q.all.find(k => k.name === q.exp && k !== c), { lists, rows } = together(e ? [c, e] : [c]), names = q.all.find(k => k.name === q.labels); return goodness(lists[0], e && lists[1], rows.map(i => names?.cells[i]?.trim() || String(i + 1))) }
    case 'table': { if (q.groups.length < 2) throw new MathError('Choose at least two columns of counts'); const { lists } = together(q.groups); return independence(lists[0]?.map((_, i) => lists.map(l => l[i])) ?? []) }
    case 'anova': return anova(q.groups.map(c => ({ name: c.name, v: numbers(c) })))
  }
}
function Outcome({ r, alpha }: { r: TestResult; alpha: number }) {
  const yes = r.p <= alpha, crit = (p: number, up: boolean) => quantile(r.dist, p, r.par, up), shade: [number, number][] = r.side === 'two' ? [[-Infinity, crit(alpha / 2, false)], [crit(alpha / 2, true), Infinity]] : r.side === 'less' ? [[-Infinity, crit(alpha, false)]] : [[crit(alpha, true), Infinity]], sym = { '\\chi^2': 'χ²' }[r.symbol] ?? r.symbol
  return <section className="stack" aria-live="polite">
    <div className={`verdict${yes ? ' yes' : ''}`}><b>{verdict(r, alpha)}</b><span className="dim num">p-value {fmt(r.p, 4)} {yes ? '≤' : '>'} α = {fmt(alpha)}</span></div>
    <Facts rows={[['p-value', fmt(r.p, 5), 'How often a result at least this extreme would happen by chance if nothing were going on'], [`Test statistic ${sym}`, fmt(r.stat, 6)], ...(r.df.length ? [['Degrees of freedom', r.df.map(q => fmt(q)).join(' and ')] as [string, string]] : []), ...(r.estimate ? [[r.estimate.label, fmt(r.estimate.value, 6)], [`${fmt((1 - alpha) * 100, 4)}% confidence interval`, `${fmt(r.estimate.ci[0])} to ${fmt(r.estimate.ci[1])}`]] as [string, string][] : [])]} />
    <DistChart d={r.dist} par={r.par} shade={[...shade]} title={`Where ${sym} = ${fmt(r.stat, 4)} falls`} height={220} include={r.stat} mark={r.stat} note={`If nothing were going on, ${sym} would follow this curve. The shaded part is the rejection region, with area α. The line marks your result.`} />
    <details className="more"><summary>Hypotheses and working</summary><dl className="facts"><div><dt>H₀, nothing going on</dt><dd>{r.h0}</dd></div><div><dt>H₁, what you test for</dt><dd>{r.h1}</dd></div></dl><p className="small dim">{r.title}</p><ol className="steps">{r.steps.map(s => <li key={s.title}><p className="small dim">{s.title}</p><Tex s={s.latex} block /></li>)}</ol></details>
    {r.table && <div className="scroll-x"><table className="data"><thead><tr>{r.table.head.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{r.table.rows.map((row, i) => <tr key={i}>{row.map((c, j) => (j ? <td key={j} className="num">{typeof c === 'number' ? fmt(c) : c}</td> : <th key={j}>{c}</th>))}</tr>)}</tbody></table></div>}
    {r.notes.map(q => <p key={q} className="small dim">{q}</p>)}
  </section>
}
