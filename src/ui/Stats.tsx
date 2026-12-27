import { useEffect, useMemo, useState } from 'react'
import { DISTS } from '../engine/distributions'
import { correlation, covariance, describe, histogram, normalPoints, percentile } from '../engine/describe'
import { linearFit, polyFit, type Soft } from '../engine/fit'
import { checks, type Contest, curveAt, powers, scores, type ShapeId, SHAPES, type Shrink, shrink } from '../engine/fitmore'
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

/** Runs a fit in the background, because the search can take seconds. Null while it is running. */
function useJob<T>(key: string, job: () => Promise<T>): { d?: T; error?: string } | null {
  const [r, setR] = useState<{ key: string; d?: T; error?: string } | null>(null)
  useEffect(() => {
    if (!key) return
    let live = true
    const t = setTimeout(() => { job().then(d => live && setR({ key, d }), e => live && setR({ key, error: e.message || 'Stopped' })) }, 300)
    return () => { live = false; clearTimeout(t) }
  }, [key])
  return key && r?.key === key ? r : null
}
/** A box for text, such as a formula. */
function Words({ label, k, or, hint }: { label: string; k: string; or: string; hint?: string }) {
  const v = useText(k, or), fill = useStore(s => s.fill)
  return <label className="lab full">{label}<input className="field" value={v} placeholder={hint} spellCheck={false} autoComplete="off" autoCapitalize="off" onChange={e => fill({ [k]: e.target.value })} /></label>
}
type Choice = 'line' | 'poly' | 'own' | 'sigmoid' | 'gauss' | 'rational' | 'bend' | Exclude<Model, 'linear' | 'quadratic'>
type Way = 'ls' | Soft | 'across' | Shrink
const WAYS: Record<Way, [string, string]> = {
  ls: ['Least squares', 'The usual way. It makes the squared distances as small as it can.'], huber: ['Robust (Huber)', 'Rows far from the curve count less, so a few wild values cannot pull it away.'], bisquare: ['Robust (bisquare)', 'Rows very far from the curve do not count at all.'],
  across: ['Errors in x too', 'Measures the distance to the nearest place of the curve (orthogonal distance), for x values that were measured with errors.'],
  ridge: ['Ridge', 'Pulls all coefficients towards zero together. It suits inputs that say nearly the same.'], lasso: ['Lasso', 'Pulls coefficients towards zero, and drops the inputs that help least.'], net: ['Elastic net', 'A mix of ridge and lasso.'],
}
/** Shapes with a quick fit through logarithms, as on the fx-991. The others are always found by a search. */
const QUICK = ['exp', 'abexp', 'power', 'log', 'inverse', 'logistic', 'sine']
function FitPage() {
  const all = useStore(s => s.data), data = usable(all), [y0, setY] = useForm('y', ''), [xs0, setXs] = useForm('xs', ''), [model, setModel] = useForm<Choice>('model', 'line'), [degree, setDegree] = useForm<string>('degree', '2'), conf = useText('conf', '95'), formula = useText('own', 'a*e^(b*x) + c'), begin = useText('ownstart', ''), limits = useText('ownbox', ''), at = useStore(s => s.form), scope = useScope()
  const [way0, setWay] = useForm<Way>('way', 'ls'), [wn, setW] = useForm('weight', ''), from = useText('xfrom', ''), to = useText('xto', ''), force = useText('lambda', ''), mix = useText('mix', '0.5'), ratio = useText('across', '1'), [versus, setVersus] = useForm('compare', ''), [open, setOpen] = useState<string>(''), [own2, setOwn2] = useState<{ key: string; p: number[] } | null>(null)
  const y = data.find(c => c.name === y0) ?? data[data.length - 1], chosen = xs0.split('\n').filter(n => n !== y?.name), xs = data.filter(c => c !== y && chosen.includes(c.name)), use = xs.length ? xs : data.filter(c => c !== y && c.name !== wn).slice(0, 1), many = use.length > 1, kind: Choice = many || !(model in SHAPES || model === 'poly' || model === 'own') ? 'line' : model
  const weight = data.find(c => c.name === wn && c !== y && !use.includes(c)), straight = kind === 'line' || kind === 'poly', shrinks = (w: Way): w is Shrink => w === 'ridge' || w === 'lasso' || w === 'net', can = (w: Way) => (shrinks(w) ? many || kind === 'poly' : w === 'across' ? !many && kind !== 'poly' : true), way: Way = can(way0) ? way0 : 'ls'
  // Everything that the fit needs from the table, once
  const rows = useMemo(() => attempt(() => {
    if (!y || !use.length) return null
    const { lists, left } = together([...use, y, ...(weight ? [weight] : [])]), lim = (t: string, what: string, or: number) => (t.trim() ? need(t, what, scope) : or), a = lim(from, 'the smallest x', -Infinity), b = lim(to, 'the largest x', Infinity), keep = lists[0].map((_, i) => i).filter(i => lists[0][i] >= a && lists[0][i] <= b), L = lists.map(l => keep.map(i => l[i])), w = weight ? L.pop() : undefined, Y = L.pop()!
    if (!Y.length) throw new MathError('No complete row is left. Check the columns and the range of x.')
    if (w?.some(v => !(v > 0))) throw new MathError('Every weight must be above zero. Leave a cell empty to leave out a row.')
    return { x: L, y: Y, w, left, out: lists[0].length - keep.length }
  }), [all, y?.name, use.map(c => c.name).join('\n'), weight?.name, from, to, scope])
  const d0 = rows.v, level = Number(attempt(() => need(conf, 'the confidence level', scope)).v) / 100, across = Number(attempt(() => need(ratio, 'the ratio of the errors', scope)).v), sure = level > 0 && level < 1
  // A quick fit is enough for plain rows. Every other way needs the search.
  const quick = QUICK.includes(kind) && way === 'ls' && !weight && at.direct !== '1', search = !straight && !quick || way === 'across', ways = { ...(d0?.w && { w: d0.w }), ...((way === 'huber' || way === 'bisquare') && { soft: way }), ...(way === 'across' && { across }) }
  const f0 = kind === 'line' ? 'a + b*x' : kind === 'own' ? formula : SHAPES[kind as ShapeId]?.f ?? '', shape = straight || kind === 'own' ? undefined : kind as ShapeId
  const wait = useJob<OwnData>(search && d0 && sure ? JSON.stringify([kind, f0, kind === 'own' ? [begin, limits] : 0, d0.x[0], d0.y, ways, level]) : '', () => compute({ t: 'fit', shape, f: f0, start: kind === 'own' ? begin : '', limits: kind === 'own' ? limits : '', ways, x: d0!.x[0], y: d0!.y, level, scope }, 'graph'))
  const race = useJob<Contest>(versus && !many && d0 ? JSON.stringify([d0.x[0], d0.y, d0.w]) : '', () => compute({ t: 'contest', x: d0!.x[0], y: d0!.y, w: d0!.w }, 'graph'))
  const r = useMemo(() => attempt(() => {
    if (rows.error) throw new MathError(rows.error)
    if (!d0 || !sure) return null
    const { x, y: Y, w, left, out } = d0, base = { x, y: Y, left, out }, names = use.map(c => c.name)
    if (way === 'across' && !(across > 0)) throw new MathError('The ratio of the errors must be above zero')
    if (shrinks(way)) { if (w) throw new MathError('Ridge, lasso and elastic net do not use weights here. Choose no weights, or another way to fit.'); const l = force.trim() ? need(force, 'the strength λ', scope) : null, m = need(mix, 'the share of lasso', scope), q = many ? null : powers(x[0], +degree); return { ...base, soft: shrink(q?.cols ?? x, Y, q?.names ?? names, q?.names ?? names, way, l, m, q?.row) } }
    if (search) { if (wait?.error) throw new MathError(wait.error); return wait?.d && wait.d.n === Y.length ? { ...base, fit: withPredict(readModel(f0), wait.d) } : null }
    if (kind === 'line') return { ...base, fit: linearFit(x, Y, names, level, ways) }
    if (kind === 'poly') return { ...base, fit: polyFit(x[0], Y, +degree, level, ways) }
    return { ...base, curve: regression(kind as Model, x[0], Y) }
  }), [rows, use.map(c => c.name).join('\n'), kind, degree, level, wait, way, across, force, mix, f0])
  if (data.length < 2 || !y) return <Empty />
  const v = r.v, fit = v && 'fit' in v ? v.fit : undefined, soft = v && 'soft' in v ? v.soft : undefined, own = search && fit ? fit as OwnFit : null, curve = v && 'curve' in v ? v.curve : undefined, text = fit?.text ?? curve?.text ?? soft?.text, pred = (t: number[]) => (fit ? fit.predict(t).y : soft ? soft.predict(t) : curve!.predict(t[0])), fitted = fit?.fitted ?? soft?.fitted ?? (curve ? v!.x[0].map(t => curve.predict(t)) : []), res = v ? v.y.map((q, i) => q - fitted[i]) : [], r2 = fit?.r2 ?? curve?.r2 ?? soft?.r2 ?? NaN
  const count = fit?.coef.length ?? (curve ? 2 + +(curve.c !== undefined) + +(curve.d !== undefined) : 0), judge = v && scores(res, count, d0?.w && d0.w.map(q => (q * d0.w!.length) / d0.w!.reduce((a, b) => a + b, 0))), tests = v && !soft && way === 'ls' && !weight ? checks(res, many ? fitted : v.x[0], fitted, count, many ? null : { x: v.x[0], y: v.y }) : null
  const rival = race?.d?.rows.find(q => q.id === open), hands = own && own2?.key === own.text ? own2.p : null, mine = (p: number[]) => attempt(() => curveAt(f0, p)).v, moved = hands && mine(hands), other = moved ? { f: moved, name: 'Your values' } : rival ? { f: curveAt(rival.f, rival.p), name: rival.label } : undefined
  const more = way !== 'ls' || !!weight || !!from.trim() || !!to.trim()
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
      <label className="lab">Shape of the curve<select className="field" value={kind} disabled={many} onChange={e => setModel(e.target.value as Choice)}><option value="line">{many ? 'Linear, several inputs' : 'Straight line'}</option><option value="poly">Polynomial</option>{(['exp', 'abexp', 'power', 'log', 'inverse', 'logistic', 'sigmoid', 'gauss', 'sine', 'rational', 'bend'] as const).map(m => <option key={m} value={m}>{SHAPES[m].label}</option>)}<option value="own">Your own formula</option></select></label>
      {kind === 'poly' && <label className="lab">Degree<select className="field" value={degree} onChange={e => setDegree(e.target.value)}>{[2, 3, 4, 5, 6].map(k => <option key={k}>{k}</option>)}</select></label>}<Num label="Confidence level (%)" k="conf" or="95" steps={[1, 99]} /></div>
    <Many label="From (x). Choose several for multiple regression." value={use.map(c => c.name)} set={setXs} columns={data.filter(c => c !== y)} />
    {kind === 'own' && <div className="controls"><Words label="Formula with x and letters to find" k="own" or="a*e^(b*x) + c" /><Words label="Start values (optional)" k="ownstart" or="" hint="a = 1, b = 0.5" /><Words label="Limits on the letters (optional)" k="ownbox" or="" hint="a > 0, 0 <= b <= 2" /></div>}
    <details className="num-more" open={more || undefined}><summary>More ways to fit</summary><div className="stack">
      <div className="controls"><label className="lab">How to fit<select className="field" value={way} onChange={e => setWay(e.target.value as Way)}>{(Object.keys(WAYS) as Way[]).map(w => <option key={w} value={w} disabled={!can(w)}>{WAYS[w][0]}</option>)}</select></label>
        {way === 'across' && <Num label="Error in x ÷ error in y" k="across" or="1" steps={[]} />}{shrinks(way) && <Num label="Strength λ (empty: automatic)" k="lambda" or="" hint="automatic" />}{way === 'net' && <Num label="Share of lasso, 0 to 1" k="mix" or="0.5" />}
        <Choose label="Weights" value={weight?.name ?? ''} set={setW} none="Every row counts the same" columns={data.filter(c => c !== y && !use.includes(c))} /><Num label={`Use rows with ${use[0]?.name ?? 'x'} from`} k="xfrom" or="" hint="smallest" /><Num label="to" k="xto" or="" hint="largest" /></div>
      <p className="small dim">{WAYS[way][1]}{weight && ' A row with weight 2 counts as two equal rows.'}{!many && kind !== 'poly' && ' Ridge and lasso need several inputs or a polynomial.'}</p>
      {QUICK.includes(kind) && way === 'ls' && !weight && <label className="check"><input type="checkbox" checked={at.direct === '1'} onChange={e => useStore.getState().fill({ direct: e.target.checked ? '1' : '' })} />Fit the curve directly, with standard errors and intervals</label>}</div></details>
    <Bad e={r.error} />{search && !wait && !r.error && <p className="dim" aria-busy>Working on it…</p>}
    {v && text && <>
      <div className="result-box stack" style={{ gap: 6 }}><p className="equation"><b>{y.name}</b> = {eq!.replace(/\*/g, ' · ').replace(/exp\(/g, 'e^(')}{!many && <span className="dim">, where x is {use[0].name}</span>}</p>
        <div className="row wrap"><button className="btn s" onClick={draw} hidden={use.length > 2}>Open in the {many ? '3D' : '2D'} graph</button><button className="btn quiet s" onClick={() => copy(text)}>Copy the equation</button></div></div>
      <p>{strength(r2, y.name, use.map(c => c.name).join(' and '))}{v.left > 0 && <span className="dim"> {v.left} incomplete {v.left === 1 ? 'row was' : 'rows were'} left out.</span>}{v.out > 0 && <span className="dim"> {v.out} {v.out === 1 ? 'row lies' : 'rows lie'} outside the range of x.</span>}</p>
      <Facts rows={[['R²', f(r2, 6), 'The share of the variation in y that the curve explains'], ...(fit && !many && kind === 'line' ? [['Correlation r', f(correlation(v.x[0], v.y), 6)] as [string, string]] : curve?.r != null ? [['r, after taking logarithms or 1/x', f(curve.r, 6)] as [string, string]] : []), ...(fit ? [['Adjusted R²', f(fit.adj, 6), 'R² with a penalty for each extra term'], ['Typical error s', f(fit.s), 'The usual distance between a point and the curve'], ...(own || way !== 'ls' ? [['Sum of squares', f(fit.sse, 7), 'The squared distances from the points to the curve, added up']] : [['p-value of the fit', f(fit.p), 'Small: the inputs do help to predict y']]), ['Rows used', String(fit.n)]] as [string, string, string?][] : [['Rows used', String(v.y.length)] as [string, string]]), ...(judge ? [['RMSE', f(judge.rmse), 'The root of the average squared error'], ['MAE', f(judge.mae), 'The average distance from the curve, which wild values change less'], ...(!soft && way === 'ls' && Number.isFinite(judge.aicc) ? [['AICc', f(judge.aicc), 'For comparing shapes on the same data. Lower is better.'], ['BIC', f(judge.bic), 'As AICc, but stricter about extra letters']] : [])] as [string, string, string][] : [])]} />
      <h3>Predict</h3>
      <div className="controls">{use.map((c, i) => <Num key={c.name} label={c.name} k={`at.${i}`} or={input[i]} steps={[]} />)}<div className="out"><span className="small dim">Predicted {y.name}</span><b className="num">{guess?.v ? f(guess.v.y, 7) : guess?.error}</b></div></div>
      {guess?.v?.more && <p className="small dim num">With {conf}% confidence: the average {y.name} here is {f(guess.v.more.mean[0])} to {f(guess.v.more.mean[1])}{way !== 'across' && <>, and one new value is {f(guess.v.more.single[0])} to {f(guess.v.more.single[1])}</>}.</p>}
      {guess?.v?.out && <p className="small warn">This is outside the data, where the pattern may not continue.</p>}
      <div className="charts">
        {!many ? <Scatter title={`${y.name} against ${use[0].name}`} points={v.y.map((q, i) => [v.x[0][i], q])} xLabel={use[0].name} yLabel={y.name} curve={t => pred([t])} names={['Data', 'Fitted curve']} other={other} faint={fit?.weights} single={way !== 'across'} bands={fit && fit.df > 0 && Number.isFinite(fit.s) && fit.s > 0 ? t => fit.predict([t]) : undefined} note={fit && fit.df > 0 && fit.s > 0 ? `The ${way === 'across' ? '' : 'strong '}band holds the true curve with about ${conf}% confidence at each place${way === 'across' ? '' : ', and the faint one holds a new value'}.` : undefined} /> : <Scatter title="Real against predicted" points={v.y.map((q, i) => [fitted[i], q])} xLabel={`predicted ${y.name}`} yLabel={`real ${y.name}`} curve={t => t} names={['Data', 'Perfect prediction']} />}
        <Scatter title="Residuals" zero points={res.map((q, i) => [many ? fitted[i] : v.x[0][i], Math.abs(q) < 1e-12 * Math.max(...v.y.map(Math.abs)) ? 0 : q])} xLabel={many ? `predicted ${y.name}` : use[0].name} yLabel="real − predicted" note="A good fit leaves a cloud with no pattern. A bend means that another shape fits better." />
      </div>
      {fit?.weights && <p>{(() => { const low = fit.weights.filter(q => q < 0.5).length; return low ? `${low} ${low === 1 ? 'row counts' : 'rows count'} less than half, because ${low === 1 ? 'it lies' : 'they lie'} far from the curve. Pale dots show them.` : 'Every row counts for at least half, so there are no wild values.' })()}</p>}
      {!many && <Versus race={race} on={!!versus} start={() => setVersus('1')} stop={() => { setVersus(''); setOpen('') }} open={open} setOpen={id => { setOwn2(null); setOpen(id) }} use={id => { const m = /^poly(\d)$/.exec(id); if (m) setDegree(m[1]); setModel((m ? 'poly' : id) as Choice) }} />}
      {tests && <><h3>Check the residuals</h3>{tests.list.length ? <div className="scroll-x"><table className="data"><thead><tr><th>Check</th><th>Result</th><th>p-value</th><th>What it says</th></tr></thead><tbody>{tests.list.map(t => <tr key={t.name}><th>{t.name}</th><td className="num">{t.value}</td><td className="num">{f(t.p, 3)}</td><td style={{ whiteSpace: 'normal', minWidth: 200 }} className={t.p < 0.05 ? 'warn' : undefined}>{t.p < 0.05 ? t.bad : t.good}</td></tr>)}</tbody></table></div> : <p className="small dim">There are too few rows, or no errors at all, so nothing can be tested.</p>}{Number.isFinite(tests.dw) && <p className="small dim">Durbin-Watson: {f(tests.dw, 4)}. Near 2, neighbours have nothing to do with each other. Near 0, they err to the same side.</p>}</>}
      {soft && <><h3>Strength of the pull</h3><p>λ = <b className="num">{f(soft.lambda, 4)}</b>. {soft.auto ? 'It predicts rows that were left out best, in ten rounds of cross-validation.' : 'You chose it.'}{way !== 'ridge' && (() => { const gone = soft.coef.slice(1).filter(c => !c.value).map(c => c.name); return gone.length ? ` These terms were dropped: ${gone.join(', ')}.` : ' No term was dropped.' })()}</p>
        <div className="charts"><PlotChart p={{ title: 'Error on rows that were left out', xLabel: 'log₁₀ λ', yLabel: 'Usual error', series: [{ name: 'Error', look: 'main', points: soft.cv.map(q => [Math.log10(q.lambda), q.error]) }] }} /></div>
        <div className="scroll-x"><table className="data"><thead><tr><th>Term</th><th>Value</th></tr></thead><tbody>{soft.coef.map(c => <tr key={c.name}><th>{c.name}</th><td className="num">{f(c.value, 7)}</td></tr>)}</tbody></table></div><p className="small dim">The pull makes the values a little too small on purpose, so standard errors and p-values would mislead and are left out.</p></>}
      {own && <details className="num-more"><summary>Try your own values</summary><Hands key={own.text} fit={own} p={hands} set={p => { setOpen(''); setOwn2(p && { key: own.text, p }) }} sse={p => { const g = mine(p); return g ? v.x[0].reduce((s, t, i) => s + (v.y[i] - g(t)) ** 2, 0) : NaN }} /></details>}
      {own && (path.length < 2 ? <p className="small dim">The search was at the best values from the start, so there is no convergence chart.</p> : <div className="charts"><PlotChart p={{ title: 'Convergence of the fit', xLabel: 'Step', yLabel: 'Sum of squares', logY: path[path.length - 1] > 0 && path[0] / path[path.length - 1] > 20, whole: true, series: [{ name: 'Sum of squares', look: 'main', dots: true, points: path.map((q, i) => [i, q]) }], note: own.given && kind === 'own' ? 'The search began at your start values.' : 'The search began at the best of many starting points.' }} /></div>)}
      {fit && <><h3>Coefficients</h3><div className="scroll-x"><table className="data"><thead><tr><th>Term</th><th>Value</th><th>Standard error</th><th>t</th><th>p-value</th><th>{conf}% interval</th></tr></thead><tbody>{fit.coef.map(c => <tr key={c.name}><th>{c.name}{shape && SHAPES[shape].letters?.[c.name] && <span className="dim">, {SHAPES[shape].letters![c.name]}</span>}</th><td className="num">{f(c.value, 7)}</td><td className="num">{f(c.se)}</td><td className="num">{f(c.t)}</td><td className="num">{f(c.p, 4)}</td><td className="num">{Number.isFinite(c.ci[0]) ? `${f(c.ci[0])} to ${f(c.ci[1])}` : '–'}</td></tr>)}</tbody></table></div><p className="small dim">{own ? `${way === 'across' ? 'Found by orthogonal distance regression' : way === 'ls' ? 'Found by nonlinear least squares (Levenberg-Marquardt)' : 'Found by fitting again and again with new weights'}.${own.stuck?.some(Boolean) ? ' A letter without a standard error stopped at its limit, and the others are judged as if it were known.' : ''} The standard errors and intervals are approximate, because the formula is treated as straight near the best values.${own.df ? '' : ' There are as many letters as rows, so the errors cannot be judged.'}` : way !== 'ls' ? 'The standard errors allow for the lower weight of far rows, and they are approximate.' : `A small p-value (below 0.05) means that the term helps to predict ${y.name}.`}</p></>}
      {curve && (kind === 'logistic' || kind === 'sine') && <><h3>The curve</h3><p><Tex s={MODELS[kind].tex} /></p><Facts rows={kind === 'logistic' ? [['a, the level it approaches', f(curve.a, 7)], ['b, how fast it changes', f(curve.b, 7)], ['c, where half the level is reached', f(curve.c!, 7)]] : [['a, height of the wave', f(curve.a, 7)], ['b, in radians', f(curve.b, 7)], ['c, shift in radians', f(curve.c!, 7)], ['d, the middle', f(curve.d!, 7)], ['Length of one wave', f((2 * Math.PI) / curve.b, 7)]]} />{kind === 'logistic' && (curve.c! > Math.max(...v.x[0]) || curve.c! < Math.min(...v.x[0])) && <p className="small warn">The data covers less than half of the S-curve, so the level it approaches is only a rough guess.</p>}<p className="small dim">Found by repeated improvement from many starting points, without taking logarithms.</p></>}
      {curve && ['exp', 'abexp', 'power'].includes(kind) && <p className="small dim">Fitted after taking logarithms, as the fx-991 does. <Tex s={MODELS[kind as Model].tex} /></p>}
    </>}
  </>
}
/** Every shape on the same rows, with a recommendation. */
function Versus({ race, on, start, stop, open, setOpen, use }: { race: { d?: Contest; error?: string } | null; on: boolean; start: () => void; stop: () => void; open: string; setOpen: (id: string) => void; use: (id: string) => void }) {
  if (!on) return <div className="row wrap"><button className="btn" onClick={start}>Compare all shapes</button><span className="small dim">Fits every shape and says which one suits the data.</span></div>
  const c = race?.d
  return <section className="stack"><div className="row wrap"><h3 className="grow">All shapes side by side</h3><button className="btn quiet s" onClick={stop}>Close</button></div>
    {!race && <p className="dim" aria-busy>Fitting every shape…</p>}<Bad e={race?.error} />
    {c && <><p>{c.say} <button className="btn s" onClick={() => use(c.pick)}>Use it</button></p>{c.warn.map(w => <p key={w} className="small warn">{w}</p>)}
      <div className="scroll-x"><table className="data"><thead><tr><th>Shape</th><th title="Lower is better. Differences under 2 say nothing.">AICc, above the best</th><th title="The usual error on rows that the fit did not see">Error on unseen rows</th><th>RMSE</th><th>R²</th><th>Adjusted R²</th><th>Letters</th><th /></tr></thead><tbody>{c.rows.map(r => <tr key={r.id}><th>{r.label}{r.id === c.pick && <span className="tag exact" style={{ marginLeft: 8 }}>Recommended</span>}</th><td className="num">{f(r.aicc - c.rows[0].aicc, 3)}</td><td className="num">{f(r.cv, 4)}</td><td className="num">{f(r.rmse, 4)}</td><td className="num">{f(r.r2, 5)}</td><td className="num">{f(r.adj, 5)}</td><td className="num">{r.k}</td><td><button className="btn quiet s" aria-pressed={open === r.id} onClick={() => setOpen(open === r.id ? '' : r.id)}>{open === r.id ? 'Hide' : 'Show in the chart'}</button></td></tr>)}</tbody></table></div>
      <p className="small dim">Every curve is fitted directly to y, without logarithms, so that the errors can be compared. AICc and the error on unseen rows punish needless letters, and R² does not.</p>
      {c.left.length > 0 && <details className="num-more"><summary>{c.left.length} {c.left.length === 1 ? 'shape was' : 'shapes were'} left out</summary><ul>{c.left.map(l => <li key={l.label}>{l.label}: {l.why}</li>)}</ul></details>}</>}
  </section>
}
/** A slider for every letter. The chart shows the curve with these values beside the fitted one. */
function Hands({ fit, p, set, sse }: { fit: OwnFit; p: number[] | null; set: (p: number[] | null) => void; sse: (p: number[]) => number }) {
  const best = fit.coef.map(c => c.value), now = p ?? best, reach = best.map(b => Math.abs(b) || 1)
  return <div className="stack">{fit.coef.map((c, i) => <label key={c.name} className="row"><b style={{ minWidth: 28 }}>{c.name}</b><input className="grow" type="range" min={best[i] - reach[i]} max={best[i] + reach[i]} step={reach[i] / 200} value={now[i]} onChange={e => set(now.map((q, j) => (j === i ? +e.target.value : q)))} /><span className="num" style={{ minWidth: 84, textAlign: 'right' }}>{f(now[i])}</span></label>)}
    <p className="small">Sum of squares with these values: <b className="num">{f(sse(now), 6)}</b>. The fit has {f(sse(best), 6)}.</p>{p && <button className="btn s add-line" onClick={() => set(null)}>Back to the fitted values</button>}</div>
}
const strength = (r2: number, y: string, x: string) => <>The curve explains <b className="num">{f(Math.max(0, r2) * 100, 3)}%</b> of the variation in {y}. {r2 > 0.9 ? 'The fit is very close.' : r2 > 0.6 ? 'The fit is good, with some scatter.' : r2 > 0.25 ? `The fit is weak: much of ${y} depends on other things.` : `${x} tells little about ${y} with this shape.`}</>
