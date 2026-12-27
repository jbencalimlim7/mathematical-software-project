import { useEffect, useMemo, useState } from 'react'
import { DISTS } from '../engine/distributions'
import { correlation, covariance, describe, histogram, normalPoints, percentile } from '../engine/describe'
import { linearFit, polyFit } from '../engine/fit'
import { type OwnData, type OwnFit, readModel, withPredict } from '../engine/nlfit'
import { meanTest } from '../engine/inference'
import { MODELS, type Model, regression } from '../engine/stats'
import { calculate, copy, showGraph } from '../state/actions'
import { calcName, type Column, together } from '../state/data'
import { MathError } from '../engine/errors'
import { PAGES, type Page } from '../state/pages'
import { useStore } from '../state/store'
import { compute } from '../state/client'
import type { Scope } from '../engine/evaluate'
import { GuideLink, Seg, Split, Tex } from './bits'
import { PlotChart } from './Plot'
import { BoxPlot, fmt, Histogram, Scatter } from './charts'
import { DataTable } from './DataTable'
import { attempt, Bad, Choose, Facts, Many, need, Num, usable, useForm, useScope, useText } from './form'
import { Distributions, Probability } from './StatsProb'
import { Tests } from './StatsTests'

const GUIDES: Record<Page, string> = { describe: 'Statistics', fit: 'Statistics', tests: 'Choose a test', dist: 'Probability', prob: 'Probability' }
/** The Statistics section. Three pages read the data table, and two pages need no data. */
export function Stats() {
  const [tab, setTab] = useForm<Page>('tab', 'describe'), page = PAGES.find(p => p.id === tab) ?? PAGES[0]
  const main = <section className="card panel statistics" aria-label="Statistics">
    <div className="panel-head"><Seg label="Page" value={page.id} onChange={setTab} options={PAGES.map(p => [p.id, p.name])} /><span className="spring" /><span className="small dim wide-only">{page.hint}</span><GuideLink to={GUIDES[page.id]} /></div>
    <div className="panel-body stack" key={page.id}>{{ describe: <Describe />, fit: <FitPage />, tests: <Tests />, dist: <Distributions />, prob: <Probability /> }[page.id]}</div>
  </section>
  return page.id === 'dist' || page.id === 'prob' ? main : <div className="with-data"><Split main={main} side={<DataTable />} /></div>
}
export const Empty = () => <p className="empty">Type or paste numbers into the table, or load an example there. The results appear here at once.</p>
const f = fmt

function Describe() {
  const all = useStore(s => s.data), data = usable(all), [col0, setCol] = useForm('col', ''), [freq0, setFreq] = useForm('freq', ''), [bins, setBins] = useForm('bins', ''), [bell, setBell] = useForm('bell', ''), [box0, setBox] = useForm('box', ''), pct = useText('pct', '90'), conf = useText('conf', '95'), scope = useScope()
  const col = data.find(c => c.name === col0) ?? data[0], freq = data.find(c => c.name === freq0 && c !== col)
  const r = useMemo(() => attempt(() => { if (!col) return null; const { lists: [x, w], left } = together(freq ? [col, freq] : [col]); return { x, w, left, d: describe(x, w) } }), [col, freq])
  if (!col) return <Empty />
  const v = r.v, d = v?.d, names = box0.split('\n').filter(n => data.some(c => c.name === n)), others = data.filter(c => c !== col && names.includes(c.name)), key = calcName(col.name)
  const p = d && attempt(() => { const q = need(pct, 'the percentile', scope); if (q < 0 || q > 100) return 'from 0 to 100'; const s: number[] = []; v!.x.forEach((t, i) => { for (let k = 0; k < (v!.w ? Math.min(1e5, v!.w[i]) : 1); k++) s.push(t) }); return f(percentile(s.sort((a, b) => a - b), q)) })
  const ci = d && attempt(() => meanTest({ name: col.name, n: d.n, mean: d.mean, s: d.s }, 0, 'two', need(conf, 'the confidence level', scope) / 100).estimate!.ci)
  const curve = bell && d && d.s > 0 && v ? (() => { const b = histogram(v.x, v.w, +bins || undefined), w = b[0].b - b[0].a; return (t: number) => DISTS.normal.pdf(t, [d.mean, d.s]) * d.n * w })() : undefined
  return <>
    <div className="controls"><Choose label="Describe the column" value={col.name} set={setCol} columns={data} /><Choose label="How often each value occurs" value={freq?.name ?? ''} set={setFreq} none="Each value once" columns={data.filter(c => c !== col)} /></div>
    <Bad e={r.error} />
    {d && v && <>
      <p>{sentence(col.name, d)}{v.left > 0 && <span className="dim"> {v.left} incomplete {v.left === 1 ? 'row was' : 'rows were'} left out.</span>}</p>
      <h3>Centre and size</h3>
      <Facts rows={[['Mean', f(d.mean, 7)], ['Median', f(d.median, 7)], ['Mode', !d.mode.length || d.mode.length === new Set(v.x).size && d.mode.length > 1 ? 'none' : d.mode.slice(0, 4).map(q => f(q)).join(', ') + (d.mode.length > 4 ? ', …' : '')], ['Count n', f(d.n, 9)], ['Sum', f(d.sum, 9)], ['Sum of squares', f(d.sum2, 9)]]} />
      <h3>Spread</h3>
      <Facts rows={[['Standard deviation (sample)', f(d.s, 7), 'Divides by n − 1. Use it when the data are a sample.'], ['Standard deviation (population)', f(d.sigma, 7), 'Divides by n. Use it when the data are everything there is.'], ['Variance (sample)', f(d.s2, 7)], ['Variance (population)', f(d.sigma2, 7)], ['Range', f(d.range, 7)], ['Middle half (IQR)', f(d.iqr, 7), 'Q3 − Q1']]} />
      <h3>Position and shape</h3>
      <Facts rows={[['Smallest', f(d.min, 7)], ['Q1, a quarter is below', f(d.q1, 7)], ['Q3, a quarter is above', f(d.q3, 7)], ['Largest', f(d.max, 7)], ['Skewness', f(d.skew), 'Above 0: a longer tail of large values. Below 0: a longer tail of small values.'], ['Kurtosis (excess)', f(d.kurt), 'Above 0: more extreme values than a bell curve has.']]} />
      <div className="controls"><Num label="Percentile (%)" k="pct" or="90" steps={[0, 100]} /><div className="out"><span className="small dim">Value with {pct}% at or below it</span><b className="num">{p?.v ?? p?.error}</b></div><Num label="Confidence level (%)" k="conf" or="95" steps={[1, 99]} /><div className="out"><span className="small dim">Interval for the true mean</span><b className="num">{ci?.v ? `${f(ci.v[0])} to ${f(ci.v[1])}` : ci?.error}</b></div></div>
      {d.outliers.length > 0 && <p>Possible outliers: <b className="num">{d.outliers.slice(0, 12).map(q => f(q)).join(', ')}{d.outliers.length > 12 && ' and more'}</b>. <span className="dim">They lie more than 1.5 times the IQR outside the middle half.</span></p>}
      <div className="charts">
        <div><Histogram bins={histogram(v.x, v.w, +bins || undefined)} name={col.name} curve={curve} />
          <div className="row wrap small"><label className="row">Bars<input type="range" min={2} max={30} aria-label="Number of bars" value={+bins || 8} onChange={e => setBins(e.target.value)} /></label>{bins && <button className="btn quiet s" onClick={() => setBins('')}>Automatic</button>}<label className="check"><input type="checkbox" checked={!!bell} onChange={e => setBell(e.target.checked ? '1' : '')} />Bell curve</label></div></div>
        <div><BoxPlot groups={[{ name: col.name, d }, ...others.map(c => ({ name: c.name, d: describe(together([c]).lists[0]) }))]} />{data.length > 1 && <Many label="Compare with" value={names} set={setBox} columns={data.filter(c => c !== col)} />}</div>
        {!freq && v.x.length > 2 && v.x.length <= 2000 && d.s > 0 && <Scatter title="Is it bell-shaped? (normal quantile plot)" points={normalPoints(v.x)} xLabel="expected z-score" yLabel={col.name} curve={z => d.mean + d.s * z} names={['Data', 'Perfect bell shape']} note="Dots near the line mean that the data are roughly normal." />}
      </div>
      {data.length > 1 && !freq && <Correlations />}
      <div className="row wrap">{key && !freq && <button className="btn s" onClick={() => { void calculate(`mean(${key})`); useStore.getState().set({ workspace: 'calculator' }) }}>Use {key} in the calculator</button>}<button className="btn quiet s" onClick={() => copy([['n', d.n], ['mean', d.mean], ['median', d.median], ['sample SD', d.s], ['population SD', d.sigma], ['min', d.min], ['Q1', d.q1], ['Q3', d.q3], ['max', d.max], ['skewness', d.skew], ['kurtosis', d.kurt]].map(q => q.join('\t')).join('\n'))}>Copy the numbers</button></div>
    </>}
  </>
}
function sentence(name: string, d: ReturnType<typeof describe>) {
  const s = Number.isFinite(d.skew) ? (Math.abs(d.skew) < 0.5 ? 'The values are spread fairly evenly around the middle.' : `There is a longer tail of ${d.skew > 0 ? 'large' : 'small'} values, so the median describes the middle better than the mean.`) : ''
  return <><b>{name}</b> has {f(d.n, 9)} {d.n === 1 ? 'value' : 'values'} from {f(d.min)} to {f(d.max)}, with an average of <b className="num">{f(d.mean)}</b>{Number.isFinite(d.s) && <> and a typical distance from it of about <b className="num">{f(d.s, 3)}</b></>}. {s}</>
}
function Correlations() {
  const all = useStore(s => s.data), data = usable(all).slice(0, 8), [kind, setKind] = useForm<'r' | 'cov'>('pairs', 'r')
  const cell = (i: number, j: number) => attempt(() => { const { lists: [x, y] } = together([data[i], data[j]]); return kind === 'r' ? correlation(x, y) : covariance(x, y) }).v
  return <><div className="row wrap"><h3 className="grow">How the columns move together</h3><Seg label="Measure" value={kind} onChange={setKind} options={[['r', 'Correlation'], ['cov', 'Covariance']]} /></div>
    <div className="scroll-x"><table className="data"><thead><tr><th />{data.map(c => <th key={c.name}>{c.name}</th>)}</tr></thead><tbody>{data.map((c, i) => <tr key={c.name}><th>{c.name}</th>{data.map((q, j) => { const v = cell(i, j); return <td key={q.name} className="num" style={kind === 'r' && v !== undefined && i !== j ? { background: `color-mix(in srgb, var(${v > 0 ? '--c1' : '--c2'}) ${Math.round(Math.abs(v) * 32)}%, transparent)` } : undefined}>{v === undefined ? '–' : f(v, 4)}</td> })}</tr>)}</tbody></table></div>
    <p className="small dim">{kind === 'r' ? 'From −1 (one falls as the other rises) through 0 (no linear relation) to 1 (they rise together).' : 'Sample covariance, which divides by n − 1. The diagonal shows the variances.'}</p></>
}

/** Fits a formula in the background, because the search can take seconds. Null while it is running. */
function useOwnFit(on: boolean, f: string, start: string, data: Column[], xn: string | undefined, yn: string | undefined, level: number, scope: Scope): { d?: OwnData; error?: string } | null {
  const [r, setR] = useState<{ key: string; d?: OwnData; error?: string } | null>(null), a = data.find(c => c.name === xn), b = data.find(c => c.name === yn), key = on && a && b && a !== b ? JSON.stringify([f, start, a.cells, b.cells, level]) : ''
  useEffect(() => {
    if (!key) return
    let live = true
    const t = setTimeout(() => { const { lists: [x, y] } = together([a!, b!]); compute({ t: 'fit', f, start, x, y, level: level > 0 && level < 1 ? level : 0.95, scope }, 'graph').then(d => live && setR({ key, d }), e => live && setR({ key, error: e.message || 'Stopped' })) }, 300)
    return () => { live = false; clearTimeout(t) }
  }, [key, scope])
  return key && r?.key === key ? r : null
}
/** A box for text, such as a formula. */
function Words({ label, k, or, hint }: { label: string; k: string; or: string; hint?: string }) {
  const v = useText(k, or), fill = useStore(s => s.fill)
  return <label className="lab full">{label}<input className="field" value={v} placeholder={hint} spellCheck={false} autoComplete="off" autoCapitalize="off" onChange={e => fill({ [k]: e.target.value })} /></label>
}
type Choice = 'line' | 'poly' | 'own' | Exclude<Model, 'linear' | 'quadratic'>
function FitPage() {
  const all = useStore(s => s.data), data = usable(all), [y0, setY] = useForm('y', ''), [xs0, setXs] = useForm('xs', ''), [model, setModel] = useForm<Choice>('model', 'line'), [degree, setDegree] = useForm<string>('degree', '2'), conf = useText('conf', '95'), formula = useText('own', 'a*e^(b*x) + c'), begin = useText('ownstart', ''), at = useStore(s => s.form), scope = useScope()
  const y = data.find(c => c.name === y0) ?? data[data.length - 1], chosen = xs0.split('\n').filter(n => n !== y?.name), xs = data.filter(c => c !== y && chosen.includes(c.name)), use = xs.length ? xs : data.filter(c => c !== y).slice(0, 1), many = use.length > 1, kind: Choice = many ? 'line' : model
  const wait = useOwnFit(kind === 'own', formula, begin, data, use[0]?.name, y?.name, Number(attempt(() => need(conf, 'the confidence level', scope)).v) / 100, scope)
  const r = useMemo(() => attempt(() => {
    if (!y || !use.length) return null
    const { lists, left } = together([...use, y]), Y = lists.pop()!, level = need(conf, 'the confidence level', scope) / 100
    if (!(level > 0 && level < 1)) return null
    if (kind === 'line') return { x: lists, y: Y, left, fit: linearFit(lists, Y, use.map(c => c.name), level) }
    if (kind === 'poly') return { x: lists, y: Y, left, fit: polyFit(lists[0], Y, +degree, level) }
    if (kind === 'own') { if (wait?.error) throw new MathError(wait.error); return wait?.d && wait.d.n === Y.length ? { x: lists, y: Y, left, fit: withPredict(readModel(formula), wait.d) } : null }
    return { x: lists, y: Y, left, curve: regression(kind, lists[0], Y) }
  }), [data.map(c => c.name).join('\n'), all, y?.name, use.map(c => c.name).join('\n'), kind, degree, conf, wait, scope])
  if (data.length < 2 || !y) return <Empty />
  const v = r.v, fit = v?.fit, own = kind === 'own' && fit ? fit as OwnFit : null, curve = v?.curve, text = fit?.text ?? curve?.text, pred = (t: number[]) => (fit ? fit.predict(t).y : curve!.predict(t[0])), fitted = fit?.fitted ?? (curve ? v!.x[0].map(t => curve.predict(t)) : []), res = v ? v.y.map((q, i) => q - fitted[i]) : [], r2 = fit?.r2 ?? curve?.r2 ?? NaN
  // Steps that only change the last digits would look like progress
  const path = own ? own.history.filter((q, i, h) => !i || h[i - 1] - q > 1e-9 * h[i - 1]) : []
  const input = use.map((c, i) => at[`at.${i}`] ?? (v ? String(Number((v.x[i].reduce((a, b) => a + b, 0) / v.x[i].length).toPrecision(3))) : '')), guess = v && attempt(() => { const q = use.map((c, i) => need(input[i], c.name, scope)); return { y: pred(q), more: fit && fit.df > 0 ? fit.predict(q) : null, out: q.some((t, i) => t < Math.min(...v.x[i]) || t > Math.max(...v.x[i])) } })
  const eq = text && text.replace(/radians\((.*?\))\)/, '$1').replace(/(\d+\.\d+(?:e[+-]?\d+)?|\d+e[+-]?\d+)/g, q => fmt(+q, 5).replace('−', '-'))
  const draw = () => {
    if (!v || !text) return
    const few = v.y.slice(0, 400), n = (q: number) => String(Number(q.toPrecision(12)))
    if (many) { const three = fit!.coef; showGraph({ three: true, items: [`{${few.map((q, i) => `(${n(v.x[0][i])}, ${n(v.x[1][i])}, ${n(q)})`).join(', ')}}`, `z = ${n(three[0].value)} + (${n(three[1].value)})*x + (${n(three[2].value)})*y`] }); const s = useStore.getState(), lim = (a: number[]): [number, number] => { const lo = Math.min(...a), hi = Math.max(...a), m = (hi - lo) * 0.1 || 1; return [lo - m, hi + m] }; s.option({ range3: [...lim(v.x[0]), ...lim(v.x[1]), ...lim([...v.y, ...fitted])], equal3: false, autoZ: false }); return }
    const lo = Math.min(...v.x[0]), hi = Math.max(...v.x[0]), a = Math.min(...v.y), b = Math.max(...v.y), mx = (hi - lo) * 0.12 || 1, my = (b - a) * 0.12 || 1
    showGraph({ three: false, items: [`{${few.map((q, i) => `(${n(v.x[0][i])}, ${n(q)})`).join(', ')}}`, `y = ${text}`] }, { view: [lo - mx, hi + mx, a - my, b + my], opts: { ...useStore.getState().opts, square: false } })
  }
  return <>
    <div className="controls"><Choose label="Predict (y)" value={y.name} set={setY} columns={data} />
      <label className="lab">Shape of the curve<select className="field" value={kind} disabled={many} onChange={e => setModel(e.target.value as Choice)}><option value="line">{many ? 'Linear, several inputs' : 'Straight line'}</option><option value="poly">Polynomial</option>{(['exp', 'abexp', 'power', 'log', 'inverse', 'logistic', 'sine'] as const).map(m => <option key={m} value={m}>{MODELS[m].label}</option>)}<option value="own">Your own formula</option></select></label>
      {kind === 'poly' && <label className="lab">Degree<select className="field" value={degree} onChange={e => setDegree(e.target.value)}>{[2, 3, 4, 5, 6].map(k => <option key={k}>{k}</option>)}</select></label>}<Num label="Confidence level (%)" k="conf" or="95" steps={[1, 99]} /></div>
    <Many label="From (x). Choose several for multiple regression." value={use.map(c => c.name)} set={setXs} columns={data.filter(c => c !== y)} />
    {kind === 'own' && <div className="controls"><Words label="Formula with x and letters to find" k="own" or="a*e^(b*x) + c" /><Words label="Start values (optional)" k="ownstart" or="" hint="a = 1, b = 0.5" /></div>}
    <Bad e={r.error} />{kind === 'own' && !wait && <p className="dim" aria-busy>Working on it…</p>}
    {v && text && <>
      <div className="result-box stack" style={{ gap: 6 }}><p className="equation"><b>{y.name}</b> = {eq!.replace(/\*/g, ' · ').replace(/exp\(/g, 'e^(')}{!many && <span className="dim">, where x is {use[0].name}</span>}</p>
        <div className="row wrap"><button className="btn s" onClick={draw} hidden={use.length > 2}>Open in the {many ? '3D' : '2D'} graph</button><button className="btn quiet s" onClick={() => copy(text)}>Copy the equation</button></div></div>
      <p>{strength(r2, y.name, use.map(c => c.name).join(' and '))}{v.left > 0 && <span className="dim"> {v.left} incomplete {v.left === 1 ? 'row was' : 'rows were'} left out.</span>}</p>
      <Facts rows={[['R²', f(r2, 6), 'The share of the variation in y that the curve explains'], ...(fit && !many && kind === 'line' ? [['Correlation r', f(correlation(v.x[0], v.y), 6)] as [string, string]] : curve?.r != null ? [['r, after taking logarithms or 1/x', f(curve.r, 6)] as [string, string]] : []), ...(fit ? [['Adjusted R²', f(fit.adj, 6), 'R² with a penalty for each extra term'], ['Typical error s', f(fit.s), 'The usual distance between a point and the curve'], ...(own ? [['Sum of squares', f(fit.sse, 7), 'The squared distances from the points to the curve, added up. The fit makes it as small as it can.']] : [['p-value of the fit', f(fit.p), 'Small: the inputs do help to predict y']]), ['Rows used', String(fit.n)]] as [string, string, string?][] : [['Rows used', String(v.y.length)] as [string, string]])]} />
      <h3>Predict</h3>
      <div className="controls">{use.map((c, i) => <Num key={c.name} label={c.name} k={`at.${i}`} or={input[i]} steps={[]} />)}<div className="out"><span className="small dim">Predicted {y.name}</span><b className="num">{guess?.v ? f(guess.v.y, 7) : guess?.error}</b></div></div>
      {guess?.v?.more && <p className="small dim num">With {conf}% confidence: the average {y.name} here is {f(guess.v.more.mean[0])} to {f(guess.v.more.mean[1])}, and one new value is {f(guess.v.more.single[0])} to {f(guess.v.more.single[1])}.</p>}
      {guess?.v?.out && <p className="small warn">This is outside the data, where the pattern may not continue.</p>}
      <div className="charts">
        {!many ? <Scatter title={`${y.name} against ${use[0].name}`} points={v.y.map((q, i) => [v.x[0][i], q])} xLabel={use[0].name} yLabel={y.name} curve={t => pred([t])} names={['Data', 'Fitted curve']} /> : <Scatter title="Real against predicted" points={v.y.map((q, i) => [fitted[i], q])} xLabel={`predicted ${y.name}`} yLabel={`real ${y.name}`} curve={t => t} names={['Data', 'Perfect prediction']} />}
        <Scatter title="Residuals" zero points={res.map((q, i) => [many ? fitted[i] : v.x[0][i], Math.abs(q) < 1e-12 * Math.max(...v.y.map(Math.abs)) ? 0 : q])} xLabel={many ? `predicted ${y.name}` : use[0].name} yLabel="real − predicted" note="A good fit leaves a cloud with no pattern. A bend means that another shape fits better." />
      </div>
      {own && (path.length < 2 ? <p className="small dim">The search was at the best values from the start, so there is no convergence chart.</p> : <div className="charts"><PlotChart p={{ title: 'Convergence of the fit', xLabel: 'Step', yLabel: 'Sum of squares', logY: path[path.length - 1] > 0 && path[0] / path[path.length - 1] > 20, whole: true, series: [{ name: 'Sum of squares', look: 'main', dots: true, points: path.map((q, i) => [i, q]) }], note: own.given ? 'The search began at your start values.' : 'The search began at the best of many starting points.' }} /></div>)}
      {fit && <><h3>Coefficients</h3><div className="scroll-x"><table className="data"><thead><tr><th>Term</th><th>Value</th><th>Standard error</th><th>t</th><th>p-value</th><th>{conf}% interval</th></tr></thead><tbody>{fit.coef.map(c => <tr key={c.name}><th>{c.name}</th><td className="num">{f(c.value, 7)}</td><td className="num">{f(c.se)}</td><td className="num">{f(c.t)}</td><td className="num">{f(c.p, 4)}</td><td className="num">{Number.isFinite(c.ci[0]) ? `${f(c.ci[0])} to ${f(c.ci[1])}` : '–'}</td></tr>)}</tbody></table></div><p className="small dim">{own ? `Found by nonlinear least squares (Levenberg-Marquardt). The standard errors and intervals are approximate, because the formula is treated as straight near the best values.${own.df ? '' : ' There are as many letters as rows, so the errors cannot be judged.'}` : `A small p-value (below 0.05) means that the term helps to predict ${y.name}.`}</p></>}
      {curve && (kind === 'logistic' || kind === 'sine') && <><h3>The curve</h3><p><Tex s={MODELS[kind].tex} /></p><Facts rows={kind === 'logistic' ? [['a, the level it approaches', f(curve.a, 7)], ['b, how fast it changes', f(curve.b, 7)], ['c, where half the level is reached', f(curve.c!, 7)]] : [['a, height of the wave', f(curve.a, 7)], ['b, in radians', f(curve.b, 7)], ['c, shift in radians', f(curve.c!, 7)], ['d, the middle', f(curve.d!, 7)], ['Length of one wave', f((2 * Math.PI) / curve.b, 7)]]} />{kind === 'logistic' && (curve.c! > Math.max(...v.x[0]) || curve.c! < Math.min(...v.x[0])) && <p className="small warn">The data covers less than half of the S-curve, so the level it approaches is only a rough guess.</p>}<p className="small dim">Found by repeated improvement from many starting points, without taking logarithms.</p></>}
      {curve && ['exp', 'abexp', 'power'].includes(kind) && <p className="small dim">Fitted after taking logarithms, as the fx-991 does. <Tex s={MODELS[kind as Model].tex} /></p>}
    </>}
  </>
}
const strength = (r2: number, y: string, x: string) => <>The curve explains <b className="num">{f(Math.max(0, r2) * 100, 3)}%</b> of the variation in {y}. {r2 > 0.9 ? 'The fit is very close.' : r2 > 0.6 ? 'The fit is good, with some scatter.' : r2 > 0.25 ? `The fit is weak: much of ${y} depends on other things.` : `${x} tells little about ${y} with this shape.`}</>
