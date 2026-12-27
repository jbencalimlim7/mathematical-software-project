import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { calculate, copy } from '../state/actions'
import { Cancelled, compute } from '../state/client'
import { DEFAULT_GRAPH, OPTIONS3, scopeOf, sliderValues, useStore } from '../state/store'
import { MathError } from '../engine/errors'
import type { Scope } from '../engine/evaluate'
import { looksLikeLatex } from '../engine/latexInput'
import { classify3 } from '../graph/model'
import type { Spot } from '../graph/analysis3'
import { implicitOf, sliceText } from '../graph/space'
import type { Space as Study } from '../workers/engine'
import { Export, type Exporter, Expressions, numberOf, type Shown, useAnimation, useThemeColors } from './graphItems'
import { boxOf, gradient, Graph3D, type Pick } from './Graph3D'
import { GuideLink, IconBtn, Seg, Split, Tex } from './bits'
import { Spin, stepKey } from './Spin'

const n5 = (v: number) => { const r = Number(v.toPrecision(6)); return Object.is(r, -0) ? '0' : String(r).replace('-', '−') }
const plain = (v: number) => Number(v.toPrecision(10)).toString()
const titleOf = (x: Shown, i: number) => `${i + 1}: ${x.item.label || (looksLikeLatex(x.item.src) ? x.item.src.replace(/\\(left|right|operatorname|mathrm)|[{}]/g, '').replace(/\\/g, '') : x.item.src)}`

export function Space() {
  const s = useStore(), { colors } = useThemeColors(), sliders = useMemo(() => sliderValues(s.sliders), [s.sliders]), scope = useMemo(() => scopeOf(s), [s.vars, s.fns, s.mats, s.data, s.settings, s.ans, s.preAns])
  const shown = useMemo<Shown[]>(() => s.items3.map(item => { try { return { item, plot: classify3(item.src, scope, sliders), error: '' } } catch (e) { return { item, plot: null, error: e instanceof MathError ? e.message : `This cannot be drawn: ${(e as Error).message}` } } }), [s.items3, scope, sliders])
  const [pick, setPick] = useState<Pick | null>(null), exporter = useRef<Exporter>(null), [tab, setTab] = useState<'items' | 'study' | 'view'>('items')
  useAnimation()
  const visible = useMemo(() => shown.filter(x => x.plot && x.item.visible), [shown])
  // A picked point must not stay behind when its surface moves or goes
  useEffect(() => setPick(p => { const x = p && visible.find(q => q.item.id === p.id); return !p || !x ? null : x.plot!.kind === 'surface' ? { ...p, p: [p.p[0], p.p[1], x.plot!.f[0](p.p[0], p.p[1])] } : p.t !== undefined && x.plot!.kind === 'curve3' ? { ...p, p: x.plot!.f.map(f => f(p.t!)) as Pick['p'] } : null }), [visible])
  const choose = (p: Pick | null) => { setPick(p); if (p) s.set({ selected3: p.id }) }
  const labels = visible.filter(x => x.item.label.trim() && x.plot!.three)
  return <Split main={
    <section className="stage" aria-label="3D graph">
      <Graph3D shown={visible} exporter={exporter} pick={pick} setPick={choose} />
      {!!labels.length && <ul className="legend">{labels.map(x => <li key={x.item.id}><i style={{ background: colors[x.item.color] }} />{x.item.label}</li>)}</ul>}
      {pick ? <div className="readout" role="status"><span>({pick.p.map(n5).join(', ')}){pick.t !== undefined && `, t = ${n5(pick.t)}`}</span><button className="btn s" onClick={() => setTab('study')}>Study this point</button><button className="btn s" onClick={() => { void calculate(`(${pick.p.map(plain).join(', ')})`); s.say('The coordinates are in the calculator history') }}>Send to calculator</button><IconBtn small n="x" label="Close" onClick={() => setPick(null)} /></div>
        : <p className="readout dim">{visible.length ? 'Drag to turn, scroll to zoom, click a surface to read a point.' : 'Add a surface such as z = sin(x) cos(y). Drag to turn the view.'}</p>}
    </section>
  } side={<aside className="card panel" aria-label="3D graph controls">
    <div className="panel-head"><Seg label="Panel" value={tab} onChange={setTab} options={[['items', 'Expressions'], ['study', 'Study'], ['view', 'View']]} /><span className="spring" /><GuideLink to="3D Graph" /><Export run={k => exporter.current?.(k)} three /></div>
    <div className="panel-body stack">
      {tab === 'items' && <Expressions shown={shown} scope={scope} colors={colors} three onClear={() => setPick(null)} />}
      {tab === 'study' && <StudyPanel shown={shown} scope={scope} sliders={sliders} pick={pick} setPick={choose} />}
      {tab === 'view' && <View box={boxOf(visible, s.opts)} />}
    </div>
  </aside>} />
}
const Row = ({ t, children }: { t: string; children: ReactNode }) => <div><dt>{t}</dt><dd>{children}</dd></div>
function StudyPanel({ shown, scope, sliders, pick, setPick }: { shown: Shown[]; scope: Scope; sliders: Record<string, number>; pick: Pick | null; setPick: (p: Pick | null) => void }) {
  const s = useStore(), list = shown.filter(x => x.plot && x.plot.three && x.plot.kind !== 'points3' && x.plot.kind !== 'field3'), sel = list.find(x => x.item.id === s.selected3), kind = sel?.plot?.kind, visible = useMemo(() => shown.filter(x => x.plot && x.item.visible), [shown]), box = boxOf(visible, s.opts)
  const [r, setR] = useState<{ id: number; r?: Study; error?: string } | null>(null), [xy, setXy] = useState(['0', '0']), [t, setT] = useState('0'), [dir, setDir] = useState(['', '']), [all, setAll] = useState(false)
  const own = pick && pick.id === sel?.item.id ? pick : null
  useEffect(() => { if (!own) return; if (own.t !== undefined) setT(plain(own.t)); else setXy([plain(own.p[0]), plain(own.p[1])]) }, [own?.p[0], own?.p[1], own?.t])
  const num = (q: string, or: number) => (q.trim() ? numberOf(q, scope, or) : or), at: [number, number] = [num(xy[0], 0), num(xy[1], 0)], way: [number, number] | null = dir[0].trim() || dir[1].trim() ? [num(dir[0], 0), num(dir[1], 0)] : null
  const u: [number, number] = [numberOf(sel?.item.range[0] ?? '0', scope, 0), numberOf(sel?.item.range[1] ?? '2pi', scope, 2 * Math.PI)], v: [number, number] = [numberOf(sel?.item.range2?.[0] ?? '0', scope, 0), numberOf(sel?.item.range2?.[1] ?? '2pi', scope, 2 * Math.PI)]
  const job = sel && kind !== 'implicit3' ? JSON.stringify([sel.item.src, sliders, box, u, v, at, way, num(t, 0)]) : ''
  useEffect(() => {
    if (!job || !sel) { setR(null); return }
    let on = true
    const id = sel.item.id, wait = setTimeout(() => compute({ t: 'space', src: sel.item.src, scope, sliders, box, u, v, point: at, dir: way, at: num(t, 0) }, 'graph', 15000).then(q => on && setR({ id, r: q }), e => { if (on && !(e instanceof Cancelled)) setR({ id, error: e.message }) }), Object.values(s.sliders).some(q => q.play) ? 700 : 250)
    return () => { on = false; clearTimeout(wait) }
  }, [job, scope])
  const add = (src: string, more: object = {}) => { const [id] = s.addItems([src], true); useStore.setState(d => ({ items3: d.items3.map(i => (i.id === id ? { ...i, ...more } : i)) })); s.say('Added to the graph') }
  const spot = (c: Spot) => <button key={`${c.label}${c.type}`} className="chip" onClick={() => setPick({ id: sel!.item.id, p: [c.x, c.y, c.z] })}>{c.type && `${c.type[0].toUpperCase()}${c.type.slice(1)} at `}{c.label}, z = {n5(c.z)}</button>
  const now = r && r.id === sel?.item.id ? r : null, q = now?.r, zs = (box[5] - box[4]) / 4
  const normalLine = (p: number[], n: number[]) => { const k = zs / Math.max(1e-9, Math.hypot(...n)); add(`(${p.map((c, i) => `${plain(c)} + (${plain(n[i] * k)})*t`).join(', ')})`, { range: ['-1', '1'], label: 'Normal line' }) }
  // For a surface with no formula z = f(x, y), the clicked point gives the plane through the gradient
  const g = sel?.plot && kind !== 'surface' ? implicitOf(sel.plot) : null, grad = own && g ? gradient(g, own.p, box) : null, gn = grad ? Math.hypot(...grad) : 0
  return <>
    <label className="lab">Expression<select className="field" value={sel ? s.selected3! : ''} onChange={e => { s.set({ selected3: +e.target.value }); setPick(null) }}>{!sel && <option value="">Choose one</option>}{list.map((x, i) => <option key={x.item.id} value={x.item.id}>{titleOf(x, i)}</option>)}</select></label>
    {!sel && <p className="empty">{list.length ? 'Choose an expression, or click a surface in the graph.' : 'Add a surface or a curve first.'}</p>}
    {now?.error && <p className="bad" role="alert">{now.error}</p>}
    {sel && kind !== 'implicit3' && !now && <p className="dim" aria-busy>Working…</p>}
    {q?.kind === 'surface' && <>
      <h3>At one point</h3>
      <div className="row"><label className="lab">x<Spin value={xy[0]} onChange={t => setXy([t, xy[1]])}><input className="field num" value={xy[0]} onChange={e => setXy([e.target.value, xy[1]])} onKeyDown={e => stepKey(e, t => setXy([t, xy[1]]))} /></Spin></label><label className="lab">y<Spin value={xy[1]} onChange={t => setXy([xy[0], t])}><input className="field num" value={xy[1]} onChange={e => setXy([xy[0], e.target.value])} onKeyDown={e => stepKey(e, t => setXy([xy[0], t]))} /></Spin></label><button className="btn" style={{ alignSelf: 'end' }} onClick={() => { const z = sel!.plot!.f[0](...at); if (Number.isFinite(z)) setPick({ id: sel!.item.id, p: [...at, z] }) }}>Show</button></div>
      {q.r.point ? <><dl className="facts">
        <Row t="Height z">{n5(q.r.point.z)}</Row><Row t="Slope along x">{n5(q.r.point.fx)}</Row><Row t="Slope along y">{n5(q.r.point.fy)}</Row>
        <Row t="Gradient">({n5(q.r.point.fx)}, {n5(q.r.point.fy)}){q.r.point.heading !== null ? `. Steepest way up: ${n5(q.r.point.heading)}° from the x-axis, with slope ${n5(q.r.point.steepest)}` : '. The surface is level here'}</Row>
      </dl>
        <div className="row"><span className="small dim" style={{ flex: 'none' }}>Slope in the direction</span><input className="field num" aria-label="Direction, x part" placeholder="1" value={dir[0]} onChange={e => setDir([e.target.value, dir[1]])} /><input className="field num" aria-label="Direction, y part" placeholder="1" value={dir[1]} onChange={e => setDir([dir[0], e.target.value])} /><span className="num" style={{ minWidth: 70 }}>{q.r.point.along !== null ? `= ${n5(q.r.point.along)}` : ''}</span></div>
        <div className="row wrap"><button className="btn s" onClick={() => add(q.r.point!.plane, { label: 'Tangent plane' })}>Graph the tangent plane</button><button className="btn s" onClick={() => normalLine([...at, q.r.point!.z], q.r.point!.normal)}>Graph the normal line</button><button className="btn quiet s" onClick={() => copy(q.r.point!.plane)}>Copy the plane</button></div></> : <p className="dim">The surface has no tangent plane at this point.</p>}
      <h3>Over the visible square</h3>
      <p className="small dim num">x from {n5(box[0])} to {n5(box[1])}, y from {n5(box[2])} to {n5(box[3])}. Change it under View.</p>
      <dl className="facts">
        <Row t="Highest">{q.r.highest ? spot(q.r.highest) : <span className="dim">no limit</span>}</Row><Row t="Lowest">{q.r.lowest ? spot(q.r.lowest) : <span className="dim">no limit</span>}</Row>
        <Row t="Critical points">{q.r.critical.length ? <>{(all ? q.r.critical : q.r.critical.slice(0, 6)).map(spot)}{!all && q.r.critical.length > 6 ? <button className="btn quiet s" onClick={() => setAll(true)}>Show all {q.r.critical.length}</button> : q.r.many && <span className="dim">and more</span>}</> : <span className="dim">none here</span>}</Row>
        <Row t="Volume to z = 0">{q.r.volume === null ? <span className="dim">not available</span> : <>{n5(q.r.volume)} <span className="small dim">(below z = 0 counts as negative)</span></>}</Row>
        <Row t="Average height">{q.r.average === null ? <span className="dim">not available</span> : n5(q.r.average)}</Row><Row t="Surface area">{q.r.area === null ? <span className="dim">not available</span> : n5(q.r.area)}</Row>
      </dl>
      {q.r.critical.length > 0 && <button className="btn s" style={{ justifySelf: 'start' }} onClick={() => add(`{${q.r.critical.map(c => `(${plain(c.x)}, ${plain(c.y)}, ${plain(c.z)})`).join(', ')}}`, { label: 'Critical points' })}>Mark the critical points</button>}
      {!!q.r.partials.length && <><h3>Partial derivatives</h3><div className="stack" style={{ gap: 6 }}>{q.r.partials.map(p => <div className="row" key={p.name}><div className="grow"><Tex s={`${p.name}=${p.latex}`} block /></div><button className="btn quiet s" onClick={() => add(`z = ${p.text}`)}>Graph</button></div>)}</div></>}
      <p className="small dim">{q.r.notes.length ? `${q.r.notes.join('. ')}. ` : ''}The derivatives are exact. Points, volume and area are numerical.</p>
    </>}
    {q?.kind === 'curve' && <>
      <label className="lab">At t =<Spin value={t} onChange={setT}><input className="field num" value={t} onChange={e => setT(e.target.value)} onKeyDown={e => stepKey(e, setT)} /></Spin></label>
      <dl className="facts">
        <Row t="Position">({q.r.position.map(n5).join(', ')})</Row><Row t="Velocity">({q.r.v.map(n5).join(', ')})</Row><Row t="Speed">{n5(q.r.speed)}</Row><Row t="Acceleration">({q.r.a.map(n5).join(', ')})</Row><Row t="Curvature">{q.r.curvature === null ? 'not defined here' : `${n5(q.r.curvature)}${q.r.curvature > 1e-12 ? `, like a circle of radius ${n5(1 / q.r.curvature)}` : ''}`}</Row>
        <Row t="Length of the curve">{q.r.length === null ? 'not available' : `${n5(q.r.length)}, for t from ${n5(u[0])} to ${n5(u[1])}`}</Row>
      </dl>
      <button className="btn s" style={{ justifySelf: 'start' }} onClick={() => add(q.r.tangent, { range: ['-1', '1'], label: 'Tangent line' })}>Graph the tangent line</button>
      {!!q.r.velocity.length && <><h3>Velocity</h3><Tex s={`\\left(${q.r.velocity.join(',\\;')}\\right)`} block /></>}
    </>}
    {q?.kind === 'sheet' && <dl className="facts"><Row t="Surface area">{q.area === null ? 'not available' : `${n5(q.area)}${kind === 'cylindrical' ? `, for z from ${n5(box[4])} to ${n5(box[5])}` : ''}`}</Row></dl>}
    {g && <><h3>At a clicked point</h3>{own && grad && gn > 1e-9 ? <><dl className="facts"><Row t="Point">({own.p.map(n5).join(', ')})</Row><Row t="Normal direction">({grad.map(c => n5(c / gn)).join(', ')})</Row></dl><div className="row wrap"><button className="btn s" onClick={() => add(`${grad.map((c, i) => `(${plain(c / gn)})*(${'xyz'[i]} - (${plain(own.p[i])}))`).join(' + ')} = 0`, { label: 'Tangent plane' })}>Graph the tangent plane</button><button className="btn s" onClick={() => normalLine(own.p, grad)}>Graph the normal line</button></div></> : <p className="small dim">Click the surface in the graph. Its normal direction and tangent plane appear here.</p>}</>}
    <Cut sel={sel} box={box} />
  </>
}
function Cut({ sel, box }: { sel?: Shown; box: number[] }) {
  const s = useStore(), o = s.opts, i = Math.max(0, 'xyz'.indexOf(o.slice)), lo = box[2 * i], hi = box[2 * i + 1], cut = sel?.plot && o.slice !== 'off' ? sliceText(sel.plot, o.slice, Number(o.sliceAt.toPrecision(8))) : null
  const names = { x: ['y', 'z'], y: ['x', 'z'], z: ['x', 'y'] }
  return <section className="stack" style={{ gap: 8 }}><h3>Cut with a plane</h3>
    <Seg label="Plane" value={o.slice} onChange={slice => { const j = 'xyz'.indexOf(slice); s.option({ slice, ...(j >= 0 ? { sliceAt: Number(((box[2 * j] + box[2 * j + 1]) / 2).toPrecision(6)) } : {}) }) }} options={[['off', 'Off'], ['x', 'x ='], ['y', 'y ='], ['z', 'z =']]} />
    {o.slice !== 'off' && <><div className="row"><input type="range" className="grow" aria-label={`Position of the plane ${o.slice}`} min={lo} max={hi} step={(hi - lo) / 200} value={o.sliceAt} onChange={e => s.option({ sliceAt: Number((+e.target.value).toPrecision(6)) })} /><input className="field num" style={{ width: 84 }} aria-label={`${o.slice} =`} type="number" step="any" value={o.sliceAt} onChange={e => { if (e.target.value !== '') s.option({ sliceAt: +e.target.value }) }} /></div>
      {cut ? <button className="btn s" style={{ justifySelf: 'start' }} onClick={() => { const [id] = s.addItems([cut]); s.set({ workspace: 'graph', selected: id }); s.say(`The horizontal axis is ${names[o.slice as 'x'][0]}, the vertical axis is ${names[o.slice as 'x'][1]}`) }}>Open this cut in the 2D graph</button> : <p className="small dim">{sel ? 'This surface has no equation in x, y and z, so the cut is drawn here only.' : 'Choose an expression to open its cut in the 2D graph.'}</p>}</>}
  </section>
}
function View({ box: shown }: { box: number[] }) {
  const { opts: o, option } = useStore(), box = (k: keyof typeof o, t: string) => <label className="check" key={k}><input type="checkbox" checked={o[k] as boolean} onChange={e => option({ [k]: e.target.checked })} />{t}</label>
  const put = (i: number, el: HTMLInputElement) => { const v = [...o.range3] as typeof o.range3, x = +el.value; if (el.value === '' || !Number.isFinite(x) || x === v[i]) return; v[i] = x; if (v[i - (i % 2)] < v[i - (i % 2) + 1]) option({ range3: v }); else { el.value = String(o.range3[i]); useStore.getState().say('The first limit must be smaller than the second', true) } }
  const edge = (i: number, label: string) => <label className="lab">{label}<Spin value={i > 3 && o.autoZ ? '-' : String(o.range3[i])} onChange={(t, el) => { el.value = t; put(i, el) }}><input className="field num" type="number" step="any" key={`${o.range3[i]}`} disabled={i > 3 && o.autoZ} defaultValue={i > 3 && o.autoZ ? Number(shown[i].toPrecision(4)) : o.range3[i]} onBlur={e => put(i, e.target)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /></Spin></label>
  const size = Math.max(...[0, 2].map(i => (o.range3[i + 1] - o.range3[i]) / 2))
  return <div className="stack">
    <label className="lab">Size of the box: ±{Number(size.toPrecision(3))}<input type="range" min={1} max={20} step={0.5} value={Math.min(20, size)} onChange={e => { const b = +e.target.value; option({ range3: [-b, b, -b, b, -b, b] }) }} /></label>
    <div className="gopts" style={{ border: 0, margin: 0, padding: 0 }}>{edge(0, 'x from')}{edge(1, 'x to')}{edge(2, 'y from')}{edge(3, 'y to')}{edge(4, 'z from')}{edge(5, 'z to')}</div>
    {box('autoZ', 'Fit the height to the surfaces')}{box('equal3', 'True proportions: same scale on every axis')}
    <label className="lab">Opacity<input type="range" min={0.2} max={1} step={0.05} value={o.opacity} onChange={e => option({ opacity: +e.target.value })} /></label>
    <div className="lab small dim">Colour<Seg label="Colour" value={o.colorBy} onChange={colorBy => option({ colorBy })} options={[['height', 'By height'], ['solid', 'One colour']]} /></div>
    {box('wire', 'Grid lines on surfaces')}{box('contours', 'Contour lines')}{box('intersect', 'Highlight where surfaces meet')}{box('axes', 'Axes and box')}{box('numbers', 'Numbers')}
    <p className="small dim">The height is fitted only when every item is a surface z = f(x, y). The numbers on the axes always show the real values.</p>
    <button className="btn" style={{ justifySelf: 'start' }} onClick={() => option(Object.fromEntries([...OPTIONS3, 'axes' as const, 'numbers' as const].map(k => [k, DEFAULT_GRAPH[k]])))}>Reset the view options</button>
  </div>
}
