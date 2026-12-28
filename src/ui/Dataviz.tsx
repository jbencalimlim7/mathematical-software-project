import { type ReactNode, useMemo } from 'react'
import { copy } from '../state/actions'
import { MathError } from '../engine/errors'
import { toCsv } from '../state/csv'
import { bars, type Bars, boxes, curves, dateText, dateTicks, dots, flow, type How, HOWS, type Kind, KINDS, MOST, type Order, pareto, relations, shares, spread, stacked, suggest, trend, typeOf } from '../state/charts'
import type { Column } from '../state/data'
import { useStore } from '../state/store'
import { GuideLink, Seg, Split } from './bits'
import { BoxPlot, Chart, fmt, type G, Histogram } from './charts'
import { DataTable } from './DataTable'
import { attempt, Bad, Choose, Many, Num, usable, useForm, useText } from './form'
import { between } from './Plot'

/** The Data Visualization page: the data table at the side, and one chart of it. */
export default function Dataviz() {
  return <div className="with-data"><Split main={<section className="card panel statistics" aria-label="Chart"><Board /></section>} side={<DataTable guide="Data visualization" />} /></div>
}
type View = { chart: ReactNode; /** One sentence about what the chart shows. */ say?: string; notes?: string[]; head: string[]; rows: (string | number | null)[][] }
const color = (i: number) => `var(--s${(i % MOST) + 1})`, short = (t: string, n = 18) => (t.length > n ? `${t.slice(0, n - 1)}…` : t), pct = (v: number, d = 3) => `${fmt(v, d)}%`, times = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const HELP: Partial<Record<Kind, string>> = { heat: 'Blue: both rise together. Orange: one falls while the other rises. Close to 0: no straight connection.', pie: 'Shares are easiest to read with few parts. The smallest ones go together as "Other".', pareto: 'The line adds the bars up from left to right.' }

function Board() {
  const data = useStore(s => s.data), nums = usable(data), full = data.filter(c => typeOf(c) !== 'empty'), first = useMemo(() => suggest(data), [data])
  const [kind0, setKind] = useForm('chart.kind', ''), kind = (KINDS.find(k => k.id === kind0)?.id ?? first.kind) as Kind, fill = useStore(s => s.fill), guess = kind === first.kind ? first : null
  const [x0, setX] = useForm('chart.x', ''), [ys0, setYs] = useForm('chart.ys', ''), [by0, setBy] = useForm('chart.by', ''), [size0, setSize] = useForm('chart.size', ''), [label0, setLabel] = useForm('chart.label', ''), [how0, setHow] = useForm('chart.how', ''), [order, setOrder] = useForm<Order>('chart.order', 'data'), [stack, setStack] = useForm<'side' | 'stack' | 'share'>('chart.stack', 'side'), [dir, setDir] = useForm<'auto' | 'up' | 'across'>('chart.dir', 'auto'), [line, setLine] = useForm<'yes' | 'no'>('chart.trend', 'yes'), bins = useText('chart.bins', ''), title0 = useText('chart.title', '')
  if (!full.length) return <><Head kind={kind} set={setKind} /><div className="panel-body stack"><p className="empty">Type, paste or import data on the side, or load an example there. The chart appears here at once.</p></div></>
  const has = (l: Column[], n: string) => l.find(c => c.name === n), names = full.filter(c => typeOf(c) !== 'number'), points = kind === 'scatter' || kind === 'bubble', named = kind === 'bar' || kind === 'pie' || kind === 'pareto' || kind === 'flow' || kind === 'cross'
  // "#" stands for the numbers of the rows, and "" for the best guess
  const x = x0 === '#' ? undefined : has(points ? full.filter(c => typeOf(c) !== 'words') : full, x0) ?? (guess?.x ? has(full, guess.x) : points ? nums[0] : named ? names[0] : names.find(c => typeOf(c) === 'date') ?? names[0])
  const picked = ys0.split('\n').map(n => has(nums, n)).filter((c): c is Column => !!c), free = nums.filter(c => c !== x), one = kind === 'pie' || kind === 'pareto' || kind === 'flow' || kind === 'cross' || points
  const ys = picked.length ? (one ? picked.slice(0, 1) : picked) : kind === 'heat' ? nums : ((guess?.ys.length ? guess.ys.map(n => has(nums, n)!).filter(c => c && c !== x) : null) ?? (one || kind === 'bar' || kind === 'hist' ? (points ? free.slice(-1) : free.slice(0, 1)) : free.slice(0, MOST)))
  const splits = full.filter(c => c !== x && !ys.includes(c)), by = by0 === '-' ? undefined : has(splits, by0) ?? (kind === 'cross' ? splits.find(c => typeOf(c) !== 'number') : guess?.by ? has(splits, guess.by) : undefined), size = has(nums, size0) ?? nums.find(c => c !== x && c !== ys[0]) ?? ys[0], label = has(full, label0) ?? names[0]
  const how = (HOWS.some(h => h[0] === how0) ? how0 : kind === 'line' ? 'mean' : 'sum') as How, title = title0.trim() || titleOf(kind, x, ys, by, size, how)
  const r = attempt((): View => {
    if (kind === 'bar' || kind === 'pie' || kind === 'pareto' || kind === 'flow' || kind === 'cross') {
      if (!ys.length && how !== 'count') throw new MathError(x ? 'There is no column with numbers. Choose "Count the rows" to count how often each name occurs.' : 'Choose a column with numbers')
      if (kind === 'cross') { if (!x || !by) throw new MathError('A heat map needs two columns with names: one for the columns of the map and one for its rows. Try the example "Products".'); return cross(bars(x, ys, by, how, order), title, x.name, by.name) }
      const b = bars(x, ys, kind === 'bar' ? by : undefined, how, order)
      return kind === 'pie' ? pie(b, title) : kind === 'pareto' ? vital(b, title) : kind === 'flow' ? falls(b, title) : barChart(b, title, stack, dir, x?.name ?? 'Row', by ? ys[0]?.name ?? 'Rows' : ys.length === 1 ? ys[0].name : '')
    }
    if (kind === 'line' || kind === 'area') return lines(curves(x, ys, by, how), title, kind === 'area', stack === 'share', x?.name ?? 'Row', by || ys.length === 1 ? ys[0]?.name ?? '' : '')
    if (points) { if (!x || !ys[0]) throw new MathError('Choose two columns with numbers'); return cloud(x, ys[0], kind === 'bubble' ? size : undefined, by, label, line === 'yes' && kind === 'scatter', title) }
    if (kind === 'hist') { if (!ys[0]) throw new MathError('Choose a column with numbers'); const b = spread(ys[0], +bins || undefined); return { chart: <div className="charts">{ys.slice(0, 6).map(c => <Histogram key={c.name} bins={spread(c, +bins || undefined)} name={c.name} />)}</div>, head: ['From', 'To', `Values of ${ys[0].name}`], rows: b.map(q => [q.a, q.b, q.n]) } }
    if (kind === 'box') { const g = boxes(ys, by); return { chart: <BoxPlot groups={g} />, head: ['Name', 'Count', 'Smallest', 'Q1', 'Median', 'Q3', 'Largest', 'Mean'], rows: g.map(({ name, d }) => [name, d.n, d.min, d.q1, d.median, d.q3, d.max, d.mean]) } }
    return heat(ys, title)
  }), v = r.v
  const sum = named || kind === 'line' || kind === 'area'
  return <><Head kind={kind} set={k => fill({ 'chart.kind': k, 'chart.title': '' })} />
    <div className="panel-body stack">
      <div className="controls">
        {kind !== 'heat' && kind !== 'hist' && kind !== 'box' && <label className="lab">{points ? 'To the right' : kind === 'line' || kind === 'area' ? 'Bottom axis' : kind === 'cross' ? 'Columns of the map' : 'Names'}<select className="field" value={x?.name ?? '#'} onChange={e => setX(e.target.value)}>{!points && kind !== 'cross' && <option value="#">Row numbers</option>}{(points ? full.filter(c => typeOf(c) !== 'words') : full).map(c => <option key={c.name}>{c.name}</option>)}</select></label>}
        {(kind === 'cross' || kind === 'bar' || kind === 'line' || kind === 'area' || kind === 'box' || points) && splits.length > 0 && <Choose label={kind === 'cross' ? 'Rows of the map' : 'One color for each'} value={by?.name ?? ''} none={kind === 'cross' ? undefined : 'None'} set={v => setBy(v || '-')} columns={splits} />}
        {one && nums.length > 0 && <Choose label={points ? 'Up' : 'Numbers'} value={ys[0]?.name ?? ''} set={setYs} columns={nums} />}
        {kind === 'bubble' && size && <Choose label="Size" value={size.name} set={setSize} columns={nums} />}
        {points && names.length > 0 && <Choose label="Name of a point" value={label?.name ?? ''} set={setLabel} columns={full} />}
        {sum && <label className="lab">Rows with the same name<select className="field" value={how} onChange={e => setHow(e.target.value)}>{HOWS.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>}
        {named && kind !== 'pie' && kind !== 'pareto' && <label className="lab">Order<select className="field" value={order} onChange={e => setOrder(e.target.value as Order)}><option value="data">As in the table</option><option value="big">Largest first</option><option value="small">Smallest first</option><option value="name">By name</option></select></label>}
        {kind === 'hist' && <Num label="Number of bars" k="chart.bins" or="" hint="automatic" steps={[1, 60]} />}
        <label className="lab">Title<input className="field" value={title0} placeholder={title} onChange={e => fill({ 'chart.title': e.target.value })} /></label>
      </div>
      {!one && nums.length > 1 && <Many label={by ? 'Numbers (the first one is split by color)' : 'Numbers'} value={ys.map(c => c.name)} set={setYs} columns={nums.filter(c => c !== x)} />}
      <div className="row wrap" style={{ gap: 10 }}>
        {(kind === 'bar' || kind === 'area') && (by || ys.length > 1) && <Seg label="Several numbers" value={kind === 'area' && stack === 'side' ? 'stack' : stack} onChange={setStack} options={[...(kind === 'bar' ? [['side', 'Side by side']] : []), ['stack', 'On top'], ['share', 'As shares']] as ['side' | 'stack' | 'share', string][]} />}
        {kind === 'bar' && <Seg label="Direction" value={dir} onChange={setDir} options={[['auto', 'Automatic'], ['up', 'Upright'], ['across', 'Across']]} />}
        {kind === 'scatter' && <Seg label="Trend line" value={line} onChange={setLine} options={[['yes', 'With trend'], ['no', 'Points only']]} />}
      </div>
      <Bad e={r.error} />
      {v && <>
        {v.say && <p>{v.say}</p>}
        {v.chart}
        {HELP[kind] && <p className="small dim">{HELP[kind]}</p>}
        {v.notes?.map(n => <p key={n} className="small dim">{n}</p>)}
        <details className="more"><summary>The numbers in this chart</summary>
          <div className="scroll-x"><table className="data"><thead><tr>{v.head.map((h, i) => <th key={i} scope="col">{h}</th>)}</tr></thead><tbody>{v.rows.slice(0, 200).map((q, i) => <tr key={i}>{q.map((c, j) => <td key={j} className="num">{c === null ? '–' : typeof c === 'number' ? fmt(c, 7) : c}</td>)}</tr>)}</tbody></table></div>
          <div className="row"><button className="btn quiet s" onClick={() => copy(toCsv([v.head, ...v.rows.map(q => q.map(c => (c === null ? '' : String(c))))]))}>Copy these numbers</button>{v.rows.length > 200 && <span className="small dim">The first 200 of {v.rows.length} rows. Copying takes all of them.</span>}</div>
        </details>
      </>}
    </div></>
}

const Head = ({ kind, set }: { kind: Kind; set: (k: Kind) => void }) => <div className="panel-head"><label className="row" style={{ gap: 8 }}><h2>Chart</h2><select className="field" style={{ width: 'auto' }} aria-label="Kind of chart" value={kind} onChange={e => set(e.target.value as Kind)}>{[...new Set(KINDS.map(k => k.use))].map(u => <optgroup key={u} label={u}>{KINDS.filter(k => k.use === u).map(k => <option key={k.id} value={k.id}>{k.name}</option>)}</optgroup>)}</select></label><span className="small dim wide-only">{KINDS.find(k => k.id === kind)!.about}</span><span className="spring" /><GuideLink to="Data visualization" /></div>
function titleOf(kind: Kind, x: Column | undefined, ys: Column[], by: Column | undefined, size: Column | undefined, how: How): string {
  const y = how === 'count' && kind !== 'scatter' && kind !== 'bubble' ? 'Number of rows' : ys.length > 3 ? `${ys.length} columns` : ys.map(c => c.name).join(', ') || 'Rows'
  if (kind === 'heat') return 'Correlation of each pair'
  if (kind === 'scatter') return `${y} and ${x?.name ?? ''}`
  if (kind === 'bubble') return `${y}, ${x?.name ?? ''} and ${size?.name ?? ''}`
  return `${y}${x ? ` by ${x.name}` : ''}${by ? `${x ? ' and' : ' by'} ${by.name}` : ''}`
}
/** Notes on rows that are not in the chart. */
const missed = (left: number, folded = 0, other = true) => [...(left ? [`${times(left, 'cell or row', 'cells or rows')} without a usable value ${left === 1 ? 'is' : 'are'} left out.`] : []), ...(folded ? [`The ${folded} smallest ${folded === 1 ? 'name is' : 'names are'} ${other ? 'put together as "Other"' : 'left out, because there are too many for one chart'}.`] : [])]
/** A bar with round corners at its end only. `a` is the side that stands on the axis. */
function Bar({ g, across, at, thick, a, b, fill, round = true }: { g: G; across: boolean; at: number; thick: number; a: number; b: number; fill: string; round?: boolean }) {
  const p = across ? g.X(a) : g.Y(a), q = across ? g.X(b) : g.Y(b), len = Math.abs(q - p); if (len < 0.3) return null
  const s = q > p ? 1 : -1, r = round ? Math.min(4, len, thick / 2) : 0, t0 = at - thick / 2, t1 = at + thick / 2
  return <path fill={fill} d={across ? `M${p},${t0}H${q - s * r}Q${q},${t0} ${q},${t0 + r}V${t1 - r}Q${q},${t1} ${q - s * r},${t1}H${p}Z` : `M${t0},${p}V${q - s * r}Q${t0},${q} ${t0 + r},${q}H${t1 - r}Q${t1},${q} ${t1},${q - s * r}V${p}Z`} />
}
function barChart(b: Bars, title: string, stack: 'side' | 'stack' | 'share', dir: 'auto' | 'up' | 'across', what: string, unit: string): View {
  const n = b.names.length, k = b.series.length, on = k > 1 && stack !== 'side', share = on && stack === 'share', long = Math.max(...b.names.map(t => t.length)), narrow = typeof window !== 'undefined' && window.innerWidth < 700, across = dir === 'across' || (dir === 'auto' && n * Math.min(long, 18) * 7.5 > (narrow ? 260 : 620))
  const total = b.names.map((_, i) => b.series.reduce((s, q) => s + Math.abs(q.values[i] ?? 0), 0)), val = (s: number, i: number) => { const v = b.series[s].values[i]; return v === null ? null : share ? (total[i] ? (100 * v) / total[i] : 0) : v }
  // Values above 0 and below 0 pile up on their own side
  const parts = b.names.map((_, i) => { let up = 0, down = 0; return b.series.map((_, s) => { const v = val(s, i) ?? 0; if (!on) return [0, v]; if (v >= 0) { up += v; return [up - v, up] } down += v; return [down - v, down] }) })
  const all = parts.flat(2), lo = Math.min(0, ...all), hi = Math.max(0, ...all), pad = (hi - lo || 1) * 0.07, range: [number, number] = share && lo === 0 ? [0, 100] : [lo < 0 ? lo - pad : 0, hi > 0 ? hi + pad : 0], place = (i: number) => (across ? n - i - 0.5 : i + 0.5), marks = b.names.map((t, i) => ({ v: place(i), t: short(t) })).sort((p, q) => p.v - q.v)
  const cols = (g: G) => { const room = (across ? g.h : g.w) / n, w = Math.min(on || k === 1 ? 46 : 34 * k, room * 0.78); return { room, w, one: on || k === 1 ? w : w / k } }
  const thickness = on || k === 1 ? 30 : 12 + 15 * k, best = b.series[0].values.reduce<number>((m, v, i) => ((v ?? -Infinity) > (b.series[0].values[m] ?? -Infinity) ? i : m), 0), sum = b.series[0].values.reduce<number>((s, v) => s + (v ?? 0), 0), top = b.series[0].values[best]
  return { say: k === 1 && n > 1 && top !== null ? `The largest is ${b.names[best]} with ${fmt(top, 6)}${sum > 0 && !b.series[0].values.some(v => (v ?? 0) < 0) && !b.repeated ? `, which is ${pct((100 * top) / sum)} of all` : ''}.` : undefined, notes: missed(b.left, b.folded, b.names.includes('Other')), head: [what, ...b.series.map(s => s.name)], rows: b.names.map((q, i) => [q, ...b.series.map(s => s.values[i])]),
    chart: <Chart title={title} x={across ? range : [0, n]} y={across ? [0, n] : range} height={across ? 60 + n * thickness : 320} lines={!across} upright={across} yTicks={across ? marks : undefined} xTicks={across ? undefined : marks} thin={!across} xLabel={across ? (share ? 'Share in %' : unit) || undefined : what} yLabel={across ? undefined : share ? 'Up: share in %.' : unit ? `Up: ${unit}.` : undefined} legend={k > 1 ? b.series.map((s, i) => [color(i), s.name, 'box']) : undefined}
      tip={(g, px, py) => { const i = across ? n - 1 - Math.floor(((g.y0 - py) / g.h) * n) : Math.floor(((px - g.x0) / g.w) * n); return i < 0 || i >= n ? null : { px: across ? Math.max(g.x0, Math.min(g.x0 + g.w, px)) : g.X(i + 0.5), py: across ? py : undefined, plain: true, lines: [b.names[i], ...b.series.map((s, j) => `${k > 1 ? `${s.name}: ` : ''}${s.values[i] === null ? 'no value' : fmt(s.values[i]!, 7)}${share ? ` (${pct(val(j, i)!)})` : ''}`)] } }}>
      {g => { const { w, one } = cols(g), show = k === 1 && n <= 14 && (across || g.w / n > 40); return <>
        {b.names.map((_, i) => b.series.map((_, s) => { const [p, q] = parts[i][s], mid = across ? g.Y(place(i)) : g.X(place(i)), at = on || k === 1 ? mid : mid - w / 2 + (s + 0.5) * one, unitLen = Math.abs((across ? g.X(1) - g.X(0) : g.Y(1) - g.Y(0))) || 1, gap = on && p !== 0 ? (2 / unitLen) * Math.sign(q - p) : 0; return Math.abs(q - p) > Math.abs(gap) ? <Bar key={`${i},${s}`} g={g} across={across} at={at} thick={Math.max(1, one - (on || k === 1 ? 0 : 2))} a={p + gap} b={q} fill={color(s)} round={!on || b.series.every((_, j) => j <= s || !(parts[i][j][1] - parts[i][j][0]) || Math.sign(parts[i][j][1]) !== Math.sign(q))} /> : null }))}
        {show && b.series[0].values.map((v, i) => v !== null && <text key={i} x={across ? g.X(v) + (v < 0 ? -6 : 6) : g.X(place(i))} y={across ? g.Y(place(i)) + 4 : g.Y(v) + (v < 0 ? 15 : -6)} textAnchor={across ? (v < 0 ? 'end' : 'start') : 'middle'}>{fmt(v, 4)}</text>)}
        {lo < 0 && (across ? <line x1={g.X(0)} x2={g.X(0)} y1={12} y2={g.y0} stroke="var(--text2)" /> : <line x1={g.x0} x2={g.x0 + g.w} y1={g.Y(0)} y2={g.Y(0)} stroke="var(--text2)" />)}
      </> }}
    </Chart> }
}
function lines(c: ReturnType<typeof curves>, title: string, area: boolean, share: boolean, what: string, unit: string): View {
  const xs = [...new Set(c.series.flatMap(s => s.points.map(p => p[0])))].sort((a, b) => a - b), at = c.series.map(s => new Map(s.points)), layers = area ? stacked(c, share) : null, flat = layers ? layers[layers.length - 1].high : c.series.flatMap(s => s.points.map(p => p[1])), name = (v: number) => (c.type === 'date' ? dateText(v) : c.type === 'words' ? c.labels[v] : fmt(v, 8))
  const lo = Math.min(...flat), hi = Math.max(...flat), y: [number, number] = area ? [0, share ? 100 : hi * 1.06 || 1] : lo >= 0 && lo < 0.45 * hi ? [0, hi * 1.06] : between([lo, hi], 0.07), a = xs[0], b = xs[xs.length - 1], x: [number, number] = a === b ? [a - 1, b + 1] : area ? [a, b] : between([a, b], 0.02), first = c.series[0].points, from = first[0]?.[1], to = first[first.length - 1]?.[1]
  // Names at the ends of the lines, where they do not touch
  const ends = !area && c.series.length > 1 && c.series.length <= 4 ? c.series.map(s => s.points[s.points.length - 1]) : []
  return { say: c.series.length === 1 && first.length > 1 ? `${c.series[0].name} goes from ${fmt(from, 6)} to ${fmt(to, 6)}${from > 0 ? `, a change of ${pct((100 * (to - from)) / from)}` : ''}. The highest value is ${fmt(Math.max(...first.map(p => p[1])), 6)}.` : undefined, notes: [...missed(c.left), ...(y[0] > 0 ? ['The axis does not start at 0, so small changes look larger.'] : [])], head: [what, ...c.series.map(s => s.name)], rows: xs.map(u => [name(u), ...at.map(m => m.get(u) ?? null)]),
    chart: <Chart title={title} x={x} y={y} height={320} lines xLabel={what} thin yLabel={share && area ? 'Up: share in %.' : unit ? `Up: ${unit}.` : undefined} xTicks={c.type === 'date' ? w => dateTicks(x[0], x[1], w / 85) : c.type === 'words' ? c.labels.map((t, v) => ({ v, t: short(t, 14) })) : undefined} legend={c.series.length > 1 ? c.series.map((s, i) => [color(i), s.name, area ? 'box' : 'line']) : undefined}
      tip={(g, px) => { const u = g.ux(px), k = xs.reduce((m, v) => (Math.abs(v - u) < Math.abs(m - u) ? v : m), xs[0]); return { px: g.X(k), lines: [name(k), ...c.series.flatMap((s, i) => (at[i].has(k) ? [`${c.series.length > 1 ? `${s.name}: ` : ''}${fmt(at[i].get(k)!, 7)}`] : []))] } }}>
      {g => layers ? layers.map((l, i) => { const p = l.x.map((u, j) => `${g.X(u).toFixed(1)},${g.Y(l.high[j]).toFixed(1)}`), q = l.x.map((u, j) => `${g.X(u).toFixed(1)},${g.Y(l.low[j]).toFixed(1)}`).reverse(); return <path key={i} d={`M${p.join('L')}L${q.join('L')}Z`} fill={color(i)} fillOpacity={layers.length === 1 ? 0.45 : 0.9} stroke={layers.length === 1 ? color(0) : 'var(--surface)'} strokeWidth={2} strokeLinejoin="round" /> })
        : <>{y[0] < 0 && y[1] > 0 && <line x1={g.x0} x2={g.x0 + g.w} y1={g.Y(0)} y2={g.Y(0)} stroke="var(--text2)" />}{c.series.map((s, i) => <g key={i}><path d={`M${s.points.map(([u, v]) => `${g.X(u).toFixed(1)},${g.Y(v).toFixed(1)}`).join('L')}`} fill="none" stroke={color(i)} strokeWidth={2} strokeLinejoin="round" />{s.points.length <= 40 && s.points.map(([u, v], j) => <circle key={j} cx={g.X(u)} cy={g.Y(v)} r={4} fill={color(i)} stroke="var(--surface)" strokeWidth={1.5} />)}</g>)}{ends.length > 0 && ends.every((p, i) => ends.every((q, j) => i === j || Math.abs(g.Y(p[1]) - g.Y(q[1])) > 18)) && ends.map(([u, v], i) => <text key={i} x={g.X(u)} y={g.Y(v) - 8} textAnchor="end">{short(c.series[i].name, 14)}</text>)}</>}
    </Chart> }
}
function cloud(x: Column, y: Column, size: Column | undefined, by: Column | undefined, label: Column | undefined, withLine: boolean, title: string): View {
  const { dots: d, groups, left, folded } = dots(x, y, size, by, label), xr = between(d.map(q => q.x), size ? 0.12 : 0.05), yr = between(d.map(q => q.y), size ? 0.14 : 0.07), big = Math.max(...d.map(q => q.size ?? 0)) || 1, rad = (q: (typeof d)[0]) => (size ? Math.max(3, 26 * Math.sqrt((q.size ?? 0) / big)) : d.length > 400 ? 2.5 : 4.5), t = trend(d), date = typeOf(x) === 'date', at = (v: number) => (date ? dateText(v) : fmt(v, 7)), many = groups.length > 1
  const list = size ? d.map((q, i) => ({ q, i })).sort((a, b) => (b.q.size ?? 0) - (a.q.size ?? 0)) : d.map((q, i) => ({ q, i })), strength = t ? (Math.abs(t.r) >= 0.8 ? 'strong' : Math.abs(t.r) >= 0.5 ? 'clear' : Math.abs(t.r) >= 0.3 ? 'weak' : 'very weak or no') : ''
  return { say: t ? `There is a ${strength} straight connection between ${x.name} and ${y.name} (r = ${fmt(t.r, 3)}).${withLine && !date ? ` Trend: ${y.name} ≈ ${fmt(t.a, 4)} ${t.b < 0 ? '−' : '+'} ${fmt(Math.abs(t.b), 4)} · ${x.name}.` : ''}` : undefined, notes: [...missed(left), ...(folded ? ['More than three colors are hard to tell apart in a cloud of points, so the smaller groups are together as "Other".'] : []), ...(size ? [`The area of a bubble shows ${size.name}.`] : [])], head: [...(label ? [label.name] : []), x.name, y.name, ...(size ? [size.name] : []), ...(many ? [by!.name] : [])], rows: d.map(q => [...(label ? [q.name ?? ''] : []), date ? dateText(q.x) : q.x, q.y, ...(size ? [q.size ?? null] : []), ...(many ? [groups[q.group]] : [])]),
    chart: <Chart title={title} x={xr} y={yr} height={360} lines xLabel={x.name} yLabel={`Up: ${y.name}.`} xTicks={date ? w => dateTicks(xr[0], xr[1], w / 85) : undefined} legend={many ? groups.map((q, i) => [color(i), q, 'dot']) : undefined}
      tip={(g, px, py) => { let b = Infinity, k = -1; d.forEach((q, i) => { const e = Math.hypot(g.X(q.x) - px, g.Y(q.y) - py) - (size ? rad(q) : 0); if (e < b) { b = e; k = i } }); const q = d[k]; return b > 22 ? null : { px: g.X(q.x), py: g.Y(q.y), plain: !!size, lines: [...(q.name ? [q.name] : []), `${x.name}: ${at(q.x)}`, `${y.name}: ${fmt(q.y, 7)}`, ...(size ? [`${size.name}: ${fmt(q.size!, 7)}`] : []), ...(many ? [groups[q.group]] : [])] } }}>
      {g => <>{withLine && t && (() => { const cut = (u: number): [number, number] => { const v = Math.max(yr[0], Math.min(yr[1], t.a + t.b * u)); return t.b ? [(v - t.a) / t.b, v] : [u, v] }, [p, q] = [cut(xr[0]), cut(xr[1])]; return <line x1={g.X(p[0])} y1={g.Y(p[1])} x2={g.X(q[0])} y2={g.Y(q[1])} stroke="var(--text2)" strokeWidth={2} strokeDasharray="6 5" /> })()}
        {list.map(({ q, i }) => <circle key={i} cx={g.X(q.x)} cy={g.Y(q.y)} r={rad(q)} fill={color(q.group)} fillOpacity={size ? 0.72 : 1} stroke="var(--surface)" strokeWidth={d.length > 400 ? 0 : 1.5} />)}
        {size && d.length <= 14 && list.map(({ q, i }) => q.name && rad(q) >= 10 && d.every((o, j) => { if (j === i) return true; const lx = g.X(q.x), ly = g.Y(q.y) - rad(q) - 9, half = short(q.name!, 12).length * 3.4; return Math.hypot(Math.max(0, Math.abs(g.X(o.x) - lx) - half), g.Y(o.y) - ly) > rad(o) + 5 }) ? <text key={i} x={g.X(q.x)} y={g.Y(q.y) - rad(q) - 5} textAnchor="middle">{short(q.name, 12)}</text> : null)}</>}
    </Chart> }
}
function pie(b: Bars, title: string): View {
  const s = shares(b); let run = 0
  const arcs = s.map(q => { const a = run; run += q.share; return { ...q, a, b: run } })
  return { say: `${s[0].name} has the largest share, ${pct(100 * s[0].share)}.`, notes: missed(b.left), head: ['Name', 'Value', 'Share'], rows: s.map(q => [q.name, q.value, pct(100 * q.share, 4)]),
    chart: <Chart bare title={title} x={[0, 1]} y={[0, 1]} height={300} legend={s.map((q, i) => [color(i), `${short(q.name, 24)} ${pct(100 * q.share)}`, 'box'])}
      tip={(g, px, py) => { const dx = px - g.x0 - g.w / 2, dy = py - g.y0 + g.h / 2, r = Math.hypot(dx, dy), R = Math.min(g.w, g.h) / 2, t = (Math.atan2(dx, -dy) / (2 * Math.PI) + 1) % 1, q = arcs.find(e => t >= e.a && t < e.b) ?? arcs[arcs.length - 1]; return r > R || r < R * 0.55 ? null : { px, py, plain: true, lines: [q.name, fmt(q.value, 7), `${pct(100 * q.share, 4)} of all`] } }}>
      {g => { const cx = g.x0 + g.w / 2, cy = g.y0 - g.h / 2, R = Math.min(g.w, g.h) / 2, r = R * 0.6, p = (t: number, q: number) => `${(cx + q * Math.sin(2 * Math.PI * t)).toFixed(2)},${(cy - q * Math.cos(2 * Math.PI * t)).toFixed(2)}`; return <>
        {arcs.map((q, i) => q.share > 0.99999 ? <circle key={i} cx={cx} cy={cy} r={(R + r) / 2} fill="none" stroke={color(i)} strokeWidth={R - r} /> : <path key={i} d={`M${p(q.a, R)}A${R},${R} 0 ${q.share > 0.5 ? 1 : 0} 1 ${p(q.b, R)}L${p(q.b, r)}A${r},${r} 0 ${q.share > 0.5 ? 1 : 0} 0 ${p(q.a, r)}Z`} fill={color(i)} stroke="var(--surface)" strokeWidth={2} />)}
        <text x={cx} y={cy - 4} textAnchor="middle">Total</text><text x={cx} y={cy + 18} textAnchor="middle" style={{ fontSize: 18, fontWeight: 600, fill: 'var(--text)' }}>{fmt(s.reduce((t, q) => t + q.value, 0), 6)}</text></> }}
    </Chart> }
}
function vital(b: Bars, title: string): View {
  const p = pareto(b), n = p.names.length
  return { say: `${p.vital === 1 ? 'One name makes' : `${p.vital} of ${n} names make`} up ${pct(p.sum[p.vital - 1])} of the total.`, notes: missed(b.left, b.folded), head: ['Name', 'Value', 'Share in %', 'Added up in %'], rows: p.names.map((q, i) => [q, p.values[i], p.part[i], p.sum[i]]),
    chart: <Chart title={title} x={[0, n]} y={[0, 100]} height={320} lines thin xTicks={p.names.map((t, i) => ({ v: i + 0.5, t: short(t, 14) }))} yLabel="Up: share of the total in %." legend={[[color(0), 'Share of each', 'box'], ['var(--text)', 'Added up', 'line']]}
      tip={(g, px) => { const i = Math.floor(((px - g.x0) / g.w) * n); return i < 0 || i >= n ? null : { px: g.X(i + 0.5), lines: [p.names[i], fmt(p.values[i], 7), `${pct(p.part[i])} of all`, `${pct(p.sum[i])} up to here`] } }}>
      {g => { const w = Math.min(46, (g.w / n) * 0.78); return <>{p.part.map((v, i) => <Bar key={i} g={g} across={false} at={g.X(i + 0.5)} thick={w} a={0} b={v} fill={color(0)} />)}<line x1={g.x0} x2={g.x0 + g.w} y1={g.Y(80)} y2={g.Y(80)} stroke="var(--text2)" strokeDasharray="5 5" /><text x={g.x0 + g.w} y={g.Y(80) + 15} textAnchor="end">80%</text><path d={`M${p.sum.map((v, i) => `${g.X(i + 0.5)},${g.Y(v)}`).join('L')}`} fill="none" stroke="var(--text)" strokeWidth={2} />{p.sum.map((v, i) => <circle key={i} cx={g.X(i + 0.5)} cy={g.Y(v)} r={4} fill="var(--text)" stroke="var(--surface)" strokeWidth={1.5} />)}</> }}
    </Chart> }
}
function falls(b: Bars, title: string): View {
  const f = flow(b), n = f.length, all = f.flatMap(q => [q.from, q.to]), lo = Math.min(0, ...all), hi = Math.max(0, ...all), m = (hi - lo || 1) * 0.08, end = f[n - 1].to
  return { say: `Everything together gives ${fmt(end, 7)}.`, notes: missed(b.left, b.folded), head: ['Name', 'Change', 'Total so far'], rows: f.map(q => [q.name, q.total ? null : q.to - q.from, q.to]),
    chart: <Chart title={title} x={[0, n]} y={[lo < 0 ? lo - m : 0, hi + m]} height={320} lines thin xTicks={f.map((q, i) => ({ v: i + 0.5, t: short(q.name, 14) }))} legend={[[color(0), 'More', 'box'], [color(1), 'Less', 'box'], ['var(--text2)', 'Total', 'box']]}
      tip={(g, px) => { const i = Math.floor(((px - g.x0) / g.w) * n), q = f[i]; return q ? { px: g.X(i + 0.5), lines: [q.name, ...(q.total ? [] : [`${q.to >= q.from ? '+' : '−'}${fmt(Math.abs(q.to - q.from), 7)}`]), `total ${fmt(q.to, 7)}`] } : null }}>
      {g => { const w = Math.min(46, (g.w / n) * 0.72); return <>{f.map((q, i) => <g key={i}><Bar g={g} across={false} at={g.X(i + 0.5)} thick={w} a={q.from} b={q.to} fill={q.total ? 'var(--text2)' : q.to >= q.from ? color(0) : color(1)} />{i < n - 1 && <line x1={g.X(i + 0.5) + w / 2} x2={g.X(i + 1.5) - w / 2} y1={g.Y(q.to)} y2={g.Y(q.to)} stroke="var(--line2)" />}{n <= 14 && <text x={g.X(i + 0.5)} y={g.Y(Math.max(q.from, q.to)) - 6} textAnchor="middle">{q.total ? fmt(q.to, 4) : `${q.to >= q.from ? '+' : '−'}${fmt(Math.abs(q.to - q.from), 4)}`}</text>}</g>)}<line x1={g.x0} x2={g.x0 + g.w} y1={g.Y(0)} y2={g.Y(0)} stroke="var(--text2)" /></> }}
    </Chart> }
}
/** Colored cells. The first row stands at the top. */
function Cells({ title, xs, ys, at, look, tip }: { title: string; xs: string[]; ys: string[]; at: (r: number, c: number) => number | null; look: (v: number) => { fill: string; o: number }; tip: (r: number, c: number) => string[] }) {
  const R = ys.length, C = xs.length
  return <Chart title={title} x={[0, C]} y={[0, R]} height={50 + R * Math.max(26, Math.min(44, 420 / R))} yTicks={ys.map((t, i) => ({ v: R - i - 0.5, t: short(t, 16) }))} xTicks={xs.map((t, i) => ({ v: i + 0.5, t: short(t, 12) }))} thin
    tip={(g, px, py) => { const c = Math.floor(((px - g.x0) / g.w) * C), r = R - 1 - Math.floor(((g.y0 - py) / g.h) * R); return r < 0 || c < 0 || r >= R || c >= C ? null : { px, py, plain: true, lines: tip(r, c) } }}>
    {g => { const w = g.w / C, h = g.h / R; return ys.map((_, r) => xs.map((_, c) => { const v = at(r, c), k = v === null ? null : look(v), X = g.x0 + c * w + 1, Y = g.y0 - g.h + r * h + 1; return <g key={`${r},${c}`}><rect x={X} y={Y} width={Math.max(1, w - 2)} height={Math.max(1, h - 2)} rx={3} fill="var(--bg2)" />{k && <rect x={X} y={Y} width={Math.max(1, w - 2)} height={Math.max(1, h - 2)} rx={3} fill={k.fill} fillOpacity={k.o} />}{v !== null && w > 36 && h > 18 && <text x={X + w / 2 - 1} y={Y + h / 2 + 3} textAnchor="middle" style={{ fill: 'var(--text)' }}>{fmt(v, w > 56 ? 4 : 2)}</text>}</g> })) }}
  </Chart>
}
function heat(ys: Column[], title: string): View {
  if (ys.length < 2) throw new MathError('Choose at least two columns with numbers')
  const c = ys.slice(0, 16), m = relations(c), names = c.map(q => q.name), pairs = names.flatMap((a, i) => names.slice(i + 1).flatMap((b, k) => (m[i][i + 1 + k] === null ? [] : [{ a, b, r: m[i][i + 1 + k]! }]))).sort((p, q) => Math.abs(q.r) - Math.abs(p.r))
  return { say: pairs[0] ? `The strongest connection is between ${pairs[0].a} and ${pairs[0].b} (r = ${fmt(pairs[0].r, 3)}).` : undefined, notes: ys.length > 16 ? ['Only the first 16 columns are shown.'] : [], head: ['', ...names], rows: names.map((q, i) => [q, ...m[i]]),
    chart: <Cells title={title} xs={names} ys={names} at={(r, k) => m[r][k]} look={v => ({ fill: v >= 0 ? color(0) : color(1), o: 0.8 * Math.abs(v) })} tip={(r, k) => [`${names[r]} and ${names[k]}`, m[r][k] === null ? 'not enough different values' : `r = ${fmt(m[r][k]!, 4)}`]} /> }
}
function cross(b: Bars, title: string, x: string, y: string): View {
  const v = b.series.flatMap(s => s.values).filter((q): q is number => q !== null), lo = Math.min(...v), hi = Math.max(...v)
  if (!v.length) throw new MathError('No row has both names and a number')
  const two = lo < 0 && hi > 0, big = Math.max(-lo, hi) || 1
  return { say: `The values go from ${fmt(lo, 6)} to ${fmt(hi, 6)}. ${two ? 'Blue is above 0, and orange is below 0.' : 'A stronger color means a larger value.'}`, notes: missed(b.left, b.folded, b.names.includes('Other')), head: [`${y} and ${x}`, ...b.names], rows: b.series.map(s => [s.name, ...s.values]),
    chart: <Cells title={title} xs={b.names} ys={b.series.map(s => s.name)} at={(r, c) => b.series[r].values[c]} look={q => (two ? { fill: q >= 0 ? color(0) : color(1), o: (0.8 * Math.abs(q)) / big } : { fill: color(0), o: 0.1 + 0.72 * (hi > lo ? (q - lo) / (hi - lo) : 0.5) })} tip={(r, c) => [`${b.names[c]}, ${b.series[r].name}`, b.series[r].values[c] === null ? 'no value' : fmt(b.series[r].values[c]!, 7)]} /> }
}
