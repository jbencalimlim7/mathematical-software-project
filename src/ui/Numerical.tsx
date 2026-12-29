import { useEffect, useMemo, useRef, useState } from 'react'
import { type Box, type Choice, exampleOf, type Fields, type Topic, TOPICS } from '../engine/numerical/topics'
import type { Field, Film, NumAnswer, Proof, Region, Table } from '../engine/numerical/types'
import { calculate, copy, openNumerical, runLive, runNumerical, showGraph } from '../state/actions'
import { keyOf, homeOf, numericalFields, OPTIMA } from '../state/numerical'
import { spaceOf } from '../state/pages'
import { BENCHES } from '../engine/workbenches'
import { BlockChart } from './BlockChart'
import { CircuitChart } from './CircuitChart'
import { DiagramChart, DrawingChart, HuesChart, PatternChart } from './Figures'
import { useStore } from '../state/store'
import { GuideLink, Icon, IconBtn, MathField, type MathHandle, Tex } from './bits'
import { Chart, fmt, type G } from './charts'
import { between, decades, PlotChart } from './Plot'
import { Facts } from './form'
import { Keyboard } from './GraphKeyboard'
import { Spin, stepKey } from './Spin'
import { BoardChart, GanttChart, PlayChart } from './Plays'
import { save } from './download'
import { OrbitChart, RasterChart } from './Rasters'
import { BarsChart, ShapePad, SheetChart } from './Sheets'

/** Numerical methods: one page for every topic, with the error and the convergence of each method. */
export const Numerical = () => <Topics list={TOPICS} k="num" />
/** The best value under limits. It has the same page, with other topics. */
export const Optimize = () => <Topics list={OPTIMA} k="opt" />
/** Any page of the list of workbenches. */
export const BenchPage = ({ id }: { id: string }) => { const b = BENCHES.find(q => q.id === id)!; return <Topics key={id} list={b.list} k={b.k} /> }
const THEORY: string[] = BENCHES.map(b => b.id)
function Topics({ list, k }: { list: Topic[]; k: string }) {
  const id = useStore(s => s.form[k]), fill = useStore(s => s.fill), topic = list.find(t => t.id === id) ?? list[0]
  return <div className="cas num-page">
    <nav className="card cas-nav" aria-label="Topics"><div>{list.map(t => <button key={t.id} aria-current={t === topic ? 'page' : undefined} title={t.hint} onClick={() => fill({ [k]: t.id })}>{t.name}</button>)}</div></nav>
    <Page key={topic.id} topic={topic} />
  </div>
}
function Page({ topic }: { topic: Topic }) {
  const form = useStore(s => s.form), fill = useStore(s => s.fill), last = useStore(s => s.numerical), busy = useStore(s => s.busy), keyboard = useStore(s => s.keyboard), set = useStore(s => s.set)
  const id = topic.id, q = numericalFields(form, id), active = useRef<MathHandle | null>(null), first = useRef<MathHandle | null>(null), shown = last?.topic === id ? last : null, methods = topic.methods(q), method = methods.find(m => m.id === q.method)!
  const typed = useRef<[string, HTMLInputElement | HTMLTextAreaElement] | null>(null)
  const out = useRef<HTMLDivElement>(null), seen = useRef(last)
  useEffect(() => { if (shown && !shown.busy && shown !== seen.current && !shown.live) out.current?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) }, [shown])
  const go = () => { if (!useStore.getState().busy) void runNumerical(id) }, put = (k: string, v: string) => { fill({ [keyOf(id, k)]: v }); if (last?.live) set({ numerical: { ...last, live: undefined } }) }
  // A page with sliders shows its answer at once
  useEffect(() => { if (dials && !shown && !useStore.getState().busy) void runLive(id) }, [id])
  // A slider changes the answer while it moves
  const slide = (k: string, v: string) => { fill({ [keyOf(id, k)]: v }); void runLive(id) }, dials = topic.boxes.some(b => b.slide || b.dials)
  // Another method answers the same question at once, so that methods are easy to compare
  const change = (k: string, v: string) => { put(k, v); if (shown?.answer && !shown.busy && k !== 'kind') go() }
  const old = !!shown && !shown.busy && !shown.live && shown.asked !== JSON.stringify(q)
  const boxes = topic.boxes.filter(b => !b.when || b.when(q)), home = homeOf(id).workspace, plan = home !== 'numerical', now = useStore(s => s.workspace), here = spaceOf(now === 'optimize' ? now : home), theory = THEORY.includes(home), wide = (b: Box) => !!b.full || b.kind === 'lines' || b.kind === 'grid' || b.kind === 'area' || b.kind === 'shape' || (b.kind === 'math' && (b.k === 'f' || b.k === 'g' || (theory && 'tFs'.includes(b.k)))), more = boxes.filter(b => b.more), maths = boxes.some(b => b.kind === 'math' || b.kind === 'lines')
  const draw = (b: Box) => {
    const v = q[b.k]
    if (b.kind === 'lines') return <Lines key={b.k} label={b.label} each={b.each ?? 'Equation'} most={b.most ?? 6} value={v} put={x => put(b.k, x)} go={go} active={h => { active.current = h }} first={first} />
    if (b.kind === 'math') return <div className="lab-group" key={b.k}><span className="small dim" aria-hidden>{b.label}</span><MathLine label={b.label} value={v} onChange={x => put(b.k, x)} onEnter={go} onActive={h => { active.current = h }} first={b.k === 'f' ? first : undefined} /></div>
    if (b.kind === 'grid') return <label className="lab" key={b.k}>{b.label}<textarea className="field grid-in num" rows={Math.max(3, Math.min(12, v.split('\n').length + 1))} value={v} spellCheck={false} autoComplete="off" onChange={e => put(b.k, e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); go() } }} /><span className="small dim">One row on each line, with commas between the numbers. You can also paste from a spreadsheet, or type the name of a stored matrix.</span></label>
    if (b.kind === 'area') return <label className="lab" key={b.k}>{b.label}<textarea className={b.mono ? 'field grid-in mono' : 'field grid-in'} rows={Math.max(2, Math.min(10, v.split('\n').length + 1))} value={v} spellCheck={false} autoComplete="off" autoCapitalize="off" onFocus={e => { typed.current = [b.k, e.target] }} onChange={e => put(b.k, e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); go() } }} />{b.hint && <span className="small dim">{b.hint}</span>}{b.file && <OpenFile types={b.file} got={t => put(b.k, t)} />}</label>
    if (b.kind === 'choice') return <label className="lab" key={b.k}>{b.label}<select className="field" value={v} onChange={e => change(b.k, e.target.value)}>{b.options!.map(([o, t]) => <option key={o} value={o}>{t}</option>)}</select></label>
    if (b.kind === 'shape') return <div className="stack" key={b.k}><ShapePad value={v} set={x => put(b.k, x)} /><label className="lab full">{b.label}<input className="field" value={v} placeholder={b.hint} spellCheck={false} autoComplete="off" onChange={e => put(b.k, e.target.value)} /></label></div>
    const input = <input className="field" value={v} placeholder={b.hint} inputMode={b.kind === 'whole' ? 'numeric' : undefined} spellCheck={false} autoComplete="off" autoCapitalize="off" onFocus={e => { typed.current = b.kind === 'text' ? [b.k, e.target] : null }} onChange={e => put(b.k, e.target.value)} onKeyDown={e => { if (b.kind === 'whole') stepKey(e, x => put(b.k, x), b.min, b.max) }} />
    const under = b.dials ? <Dials text={v} set={x => slide(b.k, x)} /> : null
    const box = <label className={b.full || b.kind === 'text' && home !== 'units' && (b.k === 'x' || b.k === 'y' || b.k === 'supply' || b.k === 'demand' || (id === 'ode' && b.k === 'start')) ? 'lab full' : 'lab'} key={b.k}>{b.k === 'n' && id === 'integral' ? COUNT[q.method] ?? b.label : b.label}{b.kind === 'whole' ? <Spin value={v} onChange={x => put(b.k, x)} min={b.min} max={b.max}>{input}</Spin> : input}</label>
    if (b.slide) return <div className="dial" key={b.k}>{box}<Dial label={b.label} value={v} range={b.slide} set={x => slide(b.k, x)} /></div>
    return under ? <div className="lab full" key={b.k}>{box}{under}</div> : box
  }
  // Puts a sign where the cursor is, or at the end of the first text box
  const sign = (c: string) => { const f = typed.current, k = f?.[0] ?? boxes.find(b => b.kind === 'text' || b.kind === 'area')?.k; if (!k) return; const t = q[k], el = f?.[1], a = el?.selectionStart ?? t.length, z = el?.selectionEnd ?? a; put(k, t.slice(0, a) + c + t.slice(z)); if (el) requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + c.length, a + c.length) }) }
  // On most pages the boxes keep their order, with small ones side by side
  const rows = boxes.filter(b => !b.more).reduce<Box[][]>((l, b) => { const last = l[l.length - 1]; if (!wide(b) && last && !wide(last[0])) last.push(b); else l.push([b]); return l }, []), name = here.title, rivals = id === 'nonlinear' || id === 'global' || (!plan && methods.length > 1 && !(id === 'pde' && q.kind === 'bvp'))
  return <section className={dials ? 'cas-page beside' : 'cas-page'} aria-label={name}>
    <div className="card panel-body stack">
      <header className="row wrap"><div className="grow"><h2 className="cas-title">{topic.name}</h2><p className="dim">{topic.hint}</p></div>
        <a className="btn quiet s wide-only" href={`#${here.id}`} target="_blank" rel="noopener" title={`Open ${name} in its own window or tab`}><Icon n="window" size={15} />New window</a><GuideLink to={here.guide} /></header>
      <form className="stack" onSubmit={e => { e.preventDefault(); go() }}>
        {(methods.length > 1 || !theory) && <div className="num-method">{id === 'pde' && draw(topic.boxes[0])}<label className="lab">Method<select className="field" value={q.method} onChange={e => change('method', e.target.value)}><Methods list={methods} /></select></label><p className="small dim">{method.about}</p></div>}
        {plan ? rows.map(l => (wide(l[0]) ? draw(l[0]) : <div className="cas-small" key={l[0].k}>{l.map(draw)}</div>)) : <>{boxes.filter(b => wide(b) && !b.more).map(draw)}
        <div className="cas-small">{boxes.filter(b => !wide(b) && !b.more && b.k !== 'kind').map(draw)}</div></>}
        {(!plan || more.length > 0 || rivals) && <details className="num-more"><summary>More settings</summary><div className="cas-small">{more.map(draw)}{rivals && <label className="lab">Compare with<select className="field" value={q.versus} onChange={e => change('versus', e.target.value)}><option value="">automatic</option><Methods list={methods.filter(m => m.id !== q.method)} /></select></label>}</div></details>}
        {topic.keys && <div className="row wrap signs" role="group" aria-label="Signs">{topic.keys.map(c => <button key={c} type="button" className="btn s" title={SIGNS[c]} aria-label={SIGNS[c]} onPointerDown={e => e.preventDefault()} onClick={() => sign(c)}>{c}</button>)}</div>}
        {keyboard && maths && <Keyboard three={false} enter={topic.button} press={f => { const h = active.current ?? first.current; if (h) f(h) }} onEnter={go} />}
        <div className="row wrap"><button className="btn main-btn" disabled={!!busy}>{topic.button}</button>{maths && <button type="button" className="btn" aria-pressed={keyboard} onClick={() => set({ keyboard: !keyboard })}><Icon n="keyboard" size={17} />Keyboard</button>}</div>
      </form>
      <div className="row wrap cas-try"><span className="small dim">Examples</span>{topic.examples.map((x, i) => <button key={i} className="btn s" onClick={() => openNumerical(id, exampleOf(topic, i))}>{topic.tags?.[i] ?? describe(topic, x)}</button>)}</div>
    </div>
    <div aria-live="polite" className="cas-out" ref={out}>{shown && (shown.busy ? <p className="card panel-body dim" aria-busy>Working on it…</p> : shown.error ? <p className="card panel-body bad" role="alert">{shown.error}</p> : shown.answer && <Answer a={shown.answer} old={old} move={(k, v) => { put(k, v); go() }} />)}</div>
  </section>
}
/** The methods of a topic, under their headings where the topic has some. */
export function Methods({ list }: { list: Choice[] }) {
  const one = (m: Choice) => <option key={m.id} value={m.id}>{m.name}</option>, groups = [...new Set(list.map(m => m.group))]
  return groups.length < 2 ? <>{list.map(one)}</> : <>{groups.map(g => <optgroup key={g ?? ''} label={g ?? 'Other'}>{list.filter(m => m.group === g).map(one)}</optgroup>)}</>
}
const SIGNS: Record<string, string> = { '¬': 'not', '∧': 'and', '∨': 'or', '→': 'implies', '↔': 'if and only if', '⊕': 'exclusive or', '∀': 'for all', '∃': 'there exists', '≤': 'at most', '≥': 'at least', '≠': 'not equal', '∪': 'union', '∩': 'intersection', '\\': 'without', '△': 'symmetric difference', '×': 'product', "'": 'complement', '∅': 'empty set', '(': 'open bracket', ')': 'close bracket' }
const COUNT: Record<string, string> = { trapezoid: 'Strips', midpoint: 'Strips', simpson: 'Strips (even)', romberg: 'Strips (power of 2)', gauss: 'Points', monte: 'Random points' }
/** An example in a few words: its method and its question. */
export function describe(t: Topic, x: Fields): string {
  const home = homeOf(t.id).workspace
  if (THEORY.includes(home)) { const v = t.boxes.filter(b => x[b.k] && (!b.when || b.when(x)) && b.k !== 'first').slice(0, 3).map(b => b.options?.find(o => o[0] === x[b.k])?.[1] ?? x[b.k].split('\n').join('; ')).join('; '), m = t.methods(x), s = m.length > 1 ? `${m.find(q => q.id === x.method)!.name}: ${v}` : v; return s.length > 72 ? `${s.slice(0, 70)}…` : s }
  if (t.boxes.some(b => b.k === 'limits')) { const say = (g: string) => (g === 'max' ? 'highest' : 'lowest'); return t.id === 'goals' ? `${say(x.goal)[0].toUpperCase()}${say(x.goal).slice(1)} ${x.f}, ${say(x.goal2)} ${x.g}` : `${say(x.goal)[0].toUpperCase()}${say(x.goal).slice(1)} ${x.f}${x.limits ? `, ${x.limits.split('\n').slice(0, 2).join(', ')}${x.limits.split('\n').length > 2 ? ', …' : ''}` : ''}`.replace(/<=/g, '≤').replace(/>=/g, '≥') }
  if (x.cost) { const l = x.cost.split('\n'); return `${t.id === 'assign' ? (x.goal === 'max' ? 'Highest total' : 'Lowest total') : t.methods(x).find(q => q.id === x.method)!.name.replace(/, then.*/, '')}, ${l.length} × ${l[0].split(',').length}` }
  const m = t.methods({ ...x })?.find(q => q.id === x.method)?.name ?? '', what = x.f ? x.f.split('\n').join(', ') : x.x ? `points (${x.x.split(', ').map((v, i) => `${v}, ${x.y.split(', ')[i]}`).join('), (')})` : t.boxes[0].options?.find(o => o[0] === x.kind)?.[1] ?? ''
  return `${m}: ${what}`
}
/** A slider for one number. It grows when a number outside its range is typed, and hides for a formula. */
function Dial({ label, value, range: [a, b, step], set }: { label: string; value: string; range: [number, number, number]; set: (v: string) => void }) {
  const v = Number(value.replace('−', '-')), ends = useRef([a, b])
  if (!value.trim() || !Number.isFinite(v)) return null
  ends.current = [Math.min(ends.current[0], v), Math.max(ends.current[1], v)]
  const places = (String(step).split('.')[1] ?? '').length
  return <input type="range" min={ends.current[0]} max={ends.current[1]} step={step} value={v} aria-label={label} onChange={e => set(String(+(+e.target.value).toFixed(places)))} />
}
/** Sliders for the letters of a text such as r = 0.5, K = 100. Each one reaches from 0 to about twice its value. */
function Dials({ text, set }: { text: string; set: (v: string) => void }) {
  const ends = useRef<Record<string, [number, number]>>({}), found = [...text.matchAll(/([A-Za-z]\w*)\s*=\s*([-−]?(?:\d+\.?\d*|\.\d+))\s*(?=[,;\n]|$)/g)]
  if (!found.length) return null
  return <div className="dials">{found.map(m => {
    const k = m[1], v = Number(m[2].replace('−', '-')), size = 10 ** Math.floor(Math.log10(Math.abs(v) || 0.5)), top = [2, 5, 10, 20].map(q => q * size).find(q => q >= 1.6 * Math.abs(v))!, old = ends.current[k], [lo, hi] = old && v >= old[0] && v <= old[1] ? old : [v < 0 ? -top : 0, top]
    ends.current[k] = [lo, hi]
    return <label key={k} className="slider"><b className="num">{k}</b><input type="range" min={lo} max={hi} step={(hi - lo) / 200} value={v} onChange={e => set(text.slice(0, m.index) + m[0].replace(m[2], String(+(+e.target.value).toPrecision(6))) + text.slice(m.index + m[0].length))} /><span className="num small dim">{m[2]}</span></label>
  })}</div>
}
export function MathLine({ first, onActive, ...p }: { label: string; value: string; onChange: (v: string) => void; onEnter: () => void; onActive: (h: MathHandle | null) => void; first?: { current: MathHandle | null } }) {
  const own = useRef<MathHandle>(null)
  return <div className="math-in"><MathField {...p} handle={h => { own.current = h; if (first) first.current = h }} onFocus={() => onActive(own.current)} /></div>
}
/** One differential equation or limit on each line. */
export function Lines({ label, each, most, value, put, go, active, first }: { label: string; each: string; most: number; value: string; put: (v: string) => void; go: () => void; active: (h: MathHandle | null) => void; first: { current: MathHandle | null } }) {
  const lines = value.split('\n'), edit = (i: number, v: string | null) => put((v === null ? lines.filter((_, j) => j !== i) : lines.map((l, j) => (j === i ? v : l))).join('\n'))
  return <div className="lab-group"><span className="small dim">{each === 'Equation' ? (lines.length > 1 ? 'Equations' : 'Equation') : label}</span>
    {lines.map((l, i) => <div className="row" key={i}><div className="grow"><MathLine label={lines.length > 1 ? `${each} ${i + 1}` : each} value={l} onChange={v => edit(i, v)} onEnter={go} onActive={active} first={i || each !== 'Equation' ? undefined : first} /></div>{lines.length > 1 && <IconBtn small n="x" label={`Remove ${each.toLowerCase()} ${i + 1}`} onClick={() => edit(i, null)} />}</div>)}
    {lines.length < most && <button type="button" className="btn quiet s add-line" onClick={() => put([...lines, ''].join('\n'))}><Icon n="plus" size={15} />{each === 'Equation' ? 'Add an equation for a system' : `Add a ${each.toLowerCase()}`}</button>}
  </div>
}

export const SURE: Record<Proof['level'], [string, string]> = { proved: ['Proved', 'exact'], local: ['Best nearby', 'approximate'], found: ['Best found', 'approximate'] }
const tiny = (v: number) => (v < 2e-16 ? 'less than 2e−16' : fmt(v, 2))
export function Answer({ a, old, move }: { a: NumAnswer; /** The inputs have changed since. */ old: boolean; move: (k: string, text: string) => void }) {
  const e = a.error, forms = a.facts.filter(f => f.tex).map(f => <div key={f.name}><span className="small dim">{f.name}</span><Tex s={f.tex!} block /></div>)
  return <article className={`card panel-body stack cas-answer${old ? ' old' : ''}`} aria-label="Answer">
    {old && <p className="small warn">The input has changed since this answer. Select the button again.</p>}
    <div className="cas-asked dim"><Tex s={a.asked} block /></div>
    <div className="cas-big"><Tex s={a.answer} block /></div>
    <p>{a.say}</p>
    {e && <p className="num-error"><span className={`tag ${e.kind === 'known' ? 'exact' : 'approximate'}`}>{e.kind === 'known' ? 'Error' : 'Estimated error'}</span> <b className="num">{tiny(e.value)}</b>{e.relative !== null && Number.isFinite(e.relative) && e.value >= 2e-16 && <span className="dim num"> or {e.relative < 2e-16 ? 'less than 2e−14' : fmt(100 * e.relative, 2)}% of the value</span>}</p>}
    {a.proof && <p className="num-error"><span className={`tag ${SURE[a.proof.level][1]}`}>{a.proof.tag ?? SURE[a.proof.level][0]}</span> {a.proof.text}</p>}
    {a.warnings.map(w => <p key={w} className="warn">{w}</p>)}
    {a.facts.some(f => !f.tex) && <Facts wide rows={a.facts.filter(f => !f.tex).map(f => [f.name, typeof f.value === 'number' ? fmt(f.value, f.digits) : f.value, f.tip])} />}
    {(!a.steps || a.open) && forms}
    {a.blocks && <BlockChart b={a.blocks} onEdit={move} />}
    {a.scheme && <CircuitChart c={a.scheme} onEdit={a.scheme.box ? move : undefined} />}
    {a.plays?.map(p => <PlayChart key={p.title} p={p} />)}
    {a.boards?.map(b => <BoardChart key={b.title} b={b} />)}
    {a.gantt && <GanttChart g={a.gantt} />}
    {a.diagram && <DiagramChart d={a.diagram} />}
    <div className="charts">{a.orbits?.map(o => <OrbitChart key={o.title} o={o} />)}{a.rasters?.map(q => <RasterChart key={q.title} r={q} />)}{a.pattern && <PatternChart p={a.pattern} />}{a.drawings?.map(d => <DrawingChart key={d.title} d={d} onMove={move} />)}{a.hues && <HuesChart h={a.hues} />}{a.region && <RegionChart r={a.region} />}{a.sheets?.map(s => <SheetChart key={s.title} s={s} />)}{a.bars?.map(b => <BarsChart key={b.title} b={b} />)}{a.film && <FilmChart f={a.film} />}{a.field && <FieldChart f={a.field} />}{a.fields?.map(f => <FieldChart key={f.title} f={f} />)}{a.plots.map(p => <PlotChart key={p.title} p={p} />)}</div>
    {a.notes.map(n => <p key={n} className="small dim">{n}</p>)}
    {[...a.tables].reverse().map((t, i) => i ? <details key={t.title} className="num-more"><summary>{t.title}</summary><Rows t={t} /></details> : <section key={t.title} className="stack"><h3>{t.title}</h3><Rows t={t} /></section>)}
    {a.steps && !a.open && forms.length > 0 && <details className="num-more"><summary>Other ways to write the problem</summary><div className="stack">{forms}</div></details>}
    {!!a.steps?.length && <details className="num-more"><summary>Every step of the method ({a.steps.length} {a.steps.length === 1 ? 'table' : 'tables'})</summary><div className="stack">{a.steps.map(t => <section key={t.title} className="stack"><h3>{t.title}</h3><Rows t={t} /></section>)}</div></details>}
    <div className="row wrap">
      {!!a.graph.length && <button className="btn s" onClick={() => showGraph({ items: a.graph, three: a.graph[0].startsWith('z') })}><Icon n="graph" size={15} />Graph</button>}
      {a.store && <button className="btn s" onClick={() => { useStore.getState().set({ workspace: 'calculator' }); void calculate(a.store) }}><Icon n="calculator" size={15} />Send to UltraCalc</button>}
      {a.store && <button className="btn quiet s" onClick={() => copy(a.store.replace(/approx\(([^()]*(?:\([^()]*\))?)\)/g, '$1'))}>Copy</button>}
      {a.files?.map(f => <button key={f.name} className="btn quiet s" onClick={() => save(f.text, f.name, 'text/plain')}><Icon n="download" size={15} />{f.label}</button>)}
      <button className="btn quiet s" onClick={() => copy([...a.tables, ...(a.steps ?? [])].map(t => [t.title, t.head.join('\t'), ...t.rows.map(r => r.join('\t'))].join('\n')).join('\n\n'))}>Copy the tables</button>
    </div>
  </article>
}
/** Puts a text file into a box. */
function OpenFile({ types, got }: { types: string; got: (t: string) => void }) {
  return <span className="open-file"><input type="file" accept={types} aria-label="Open a file" onChange={async e => { const f = e.target.files?.[0], at = e.target; if (!f) return; if (f.size > 8e6) useStore.getState().say('This file is too large. The limit is 8 MB.'); else got((await f.text()).replace(/\r/g, '')); at.value = '' }} /></span>
}
export function Rows({ t }: { t: Table }) {
  return <><div className="scroll-x num-rows" tabIndex={0} role="region" aria-label={t.title}><table className="data"><thead><tr>{t.head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
    <tbody>{t.rows.map((r, i) => <tr key={i} aria-current={t.chosen === i || undefined}>{r.map((v, j) => typeof v === 'number' ? <td key={j} className="num">{fmt(v, t.digits[j] || 9)}</td> : j ? <td key={j} className={/^[-\d]/.test(v) ? 'num' : undefined}>{v.replace(/^-(?=\d)/, '−')}</td> : <th key={j}>{v}</th>)}</tr>)}</tbody></table></div>{t.note && <p className="small dim">{t.note}</p>}</>
}

/** A solution that changes with time, with a slider for the time. */
function FilmChart({ f }: { f: Film }) {
  const [at, setAt] = useState(f.t.length - 1), [play, setPlay] = useState(false), n = f.t.length, k = Math.min(at, n - 1)
  useEffect(() => { if (!play) return; const t = setInterval(() => setAt(i => { if (i + 1 >= n - 1) setPlay(false); return Math.min(n - 1, i + 1) }), Math.max(40, 4000 / n)); return () => clearInterval(t) }, [play, n])
  useEffect(() => { setAt(n - 1); setPlay(false) }, [f, n])
  const y = useMemo(() => between([...f.u.flat().filter(Number.isFinite), 0]), [f]), path = (u: number[], g: G) => u.map((v, i) => `${i ? 'L' : 'M'}${g.X(f.x[i]).toFixed(1)},${g.Y(v).toFixed(1)}`).join('')
  return <div><Chart title={f.title} x={[f.x[0], f.x[f.x.length - 1]]} y={y} xLabel={f.xLabel} height={270} legend={[['var(--c1)', `t = ${fmt(f.t[k], 4)}`, 'line'], ['var(--text2)', 'The start', 'line']]} tip={(g, px) => { const i = Math.round(((g.ux(px) - f.x[0]) / (f.x[f.x.length - 1] - f.x[0])) * (f.x.length - 1)); return f.x[i] === undefined ? null : { px: g.X(f.x[i]), py: g.Y(f.u[k][i]), lines: [`u = ${fmt(f.u[k][i], 6)}`, `x = ${fmt(f.x[i])}`, `t = ${fmt(f.t[k], 4)}`] } }}>
    {g => <><path d={path(f.u[0], g)} fill="none" stroke="var(--text2)" strokeWidth={1.5} strokeDasharray="5 5" /><path d={path(f.u[k], g)} fill="none" stroke="var(--c1)" strokeWidth={2.2} /></>}
  </Chart>
    <div className="row"><IconBtn small n={play ? 'stop' : 'play'} label={play ? 'Stop' : 'Play from the start'} onClick={() => { if (!play) setAt(0); setPlay(!play) }} /><input className="grow" type="range" min={0} max={n - 1} value={k} aria-label="Time" aria-valuetext={`t = ${fmt(f.t[k], 4)}`} onChange={e => { setPlay(false); setAt(+e.target.value) }} /></div></div>
}
/** The region that limits on two letters allow, with their borders, the corners and lines of equal value. */
function RegionChart({ r }: { r: Region }) {
  const [on, setOn] = useState(-1), line = (q: [number, number][], g: G) => q.map((c, i) => `${i ? 'L' : 'M'}${g.X(c[0]).toFixed(1)},${g.Y(c[1]).toFixed(1)}`).join('')
  return <div><Chart title={r.title} x={r.x} y={r.y} xLabel={r.names[0]} height={340} yLabel={`Up: ${r.names[1]}. ${r.note ?? ''}`} legend={[['var(--c1)', 'Allowed', 'box'], ['var(--text2)', 'Border of a limit', 'line'], ...(r.path && r.path.length > 1 ? [['var(--c2)', 'Path of the method', 'line'] as [string, string, 'line']] : []), ...(r.best ? [['var(--c2)', 'Best point', 'dot'] as [string, string, 'dot']] : [])]}
    tip={(g, px, py) => { const near = r.corners.map(c => ({ c, d: Math.hypot(g.X(c.at[0]) - px, g.Y(c.at[1]) - py) })).sort((a, b) => a.d - b.d)[0]; return near && near.d < 24 ? { px: g.X(near.c.at[0]), py: g.Y(near.c.at[1]), lines: [`Value ${fmt(near.c.value, 7)}`, `${r.names[0]} = ${fmt(near.c.at[0], 6)}`, `${r.names[1]} = ${fmt(near.c.at[1], 6)}`] } : null }}>
    {g => <>{r.area.length > 1 && <path d={`${line(r.area, g)}Z`} fill="var(--c1)" fillOpacity={0.2} stroke="var(--c1)" strokeWidth={r.area.length < 3 ? 4 : 1.5} />}
      {r.borders.map((b, i) => <line key={i} x1={g.X(b.from[0])} y1={g.Y(b.from[1])} x2={g.X(b.to[0])} y2={g.Y(b.to[1])} stroke={i === on ? 'var(--text)' : 'var(--text2)'} strokeWidth={i === on ? 3 : 1.3} />)}
      {r.levels.map((l, i) => <path key={i} d={line(l, g)} stroke="var(--c2)" strokeWidth={i ? 1 : 1.8} strokeDasharray="6 5" strokeOpacity={i ? 0.55 : 1} fill="none" />)}
      {r.whole?.map((c, i) => <circle key={i} cx={g.X(c[0])} cy={g.Y(c[1])} r={2.6} fill="var(--c1)" />)}
      {!r.whole && r.corners.map((c, i) => <circle key={i} cx={g.X(c.at[0])} cy={g.Y(c.at[1])} r={4} fill="var(--surface)" stroke="var(--c1)" strokeWidth={2} />)}
      {r.path && r.path.length > 1 && <path d={line(r.path, g)} fill="none" stroke="var(--c2)" strokeWidth={2.4} strokeLinejoin="round" />}
      {r.best && <circle cx={g.X(r.best[0])} cy={g.Y(r.best[1])} r={6} fill="var(--c2)" stroke="var(--surface)" strokeWidth={2} />}</>}
  </Chart>{r.borders.length > 1 && <div className="row wrap borders"><span className="small dim">Show the border of</span>{r.borders.map((b, i) => <button key={i} type="button" className="btn quiet s" aria-pressed={i === on} onClick={() => setOn(i === on ? -1 : i)}>{b.name}</button>)}</div>}</div>
}
const BANDS = 14
/** Heights over a rectangle as bands of one colour, from pale to strong, with the path of a search on top. */
function FieldChart({ f }: { f: Field }) {
  const theme = useStore(s => s.theme), [src, setSrc] = useState(''), nx = f.x.length, ny = f.y.length
  const all = useMemo(() => f.z.flat().filter(Number.isFinite).sort((a, b) => a - b), [f]), lo = all[0], hi = all[all.length - 1]
  useEffect(() => {
    // A search spends its time at the lowest places, so there every band covers an equal area. A solution keeps even steps.
    const css = getComputedStyle(document.documentElement), S = 300, c = document.createElement('canvas'), mix = (a: string, b: string, t: number) => `color-mix(in srgb, ${a} ${Math.round(100 - 100 * t)}%, ${b})`, edges = Array.from({ length: BANDS - 1 }, (_, i) => (f.path ? all[Math.floor((all.length * (i + 1)) / BANDS)] : lo + ((hi - lo) * (i + 1)) / BANDS))
    c.width = c.height = S
    const g = c.getContext('2d')!, colors = Array.from({ length: BANDS }, (_, i) => { g.fillStyle = mix(css.getPropertyValue('--surface').trim(), css.getPropertyValue('--c1').trim(), 0.06 + (0.9 * i) / (BANDS - 1)); g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data] }), img = g.createImageData(S, S)
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const u = (i / (S - 1)) * (nx - 1), v = (1 - j / (S - 1)) * (ny - 1), a = Math.min(nx - 2, Math.floor(u)), b = Math.min(ny - 2, Math.floor(v)), p = u - a, q = v - b, z = f.z[b][a] * (1 - p) * (1 - q) + f.z[b][a + 1] * p * (1 - q) + f.z[b + 1][a] * (1 - p) * q + f.z[b + 1][a + 1] * p * q, k = (j * S + i) * 4
      if (!Number.isFinite(z)) continue
      let m = 0
      while (m < BANDS - 1 && z >= edges[m]) m++
      img.data.set(colors[m], k)
    }
    g.putImageData(img, 0, 0); setSrc(c.toDataURL())
  }, [f, theme, all, lo, hi, nx, ny])
  const up = (v: number) => (f.logY ? Math.log10(v) : v), x: [number, number] = [f.x[0], f.x[nx - 1]], y: [number, number] = [up(f.y[0]), up(f.y[ny - 1])], path = f.path
  return <Chart title={f.title} x={x} y={y} xLabel={f.names[0]} height={330} yTicks={f.logY ? decades(...y, 6) : undefined} legend={path ? [['var(--c2)', 'Steps', 'line']] : undefined} yLabel={`Up: ${f.names[1]}. Faint is low (${fmt(lo, 4)}), and strong is high (${fmt(hi, 4)}). ${f.note ?? ''}`}
    tip={(g, px, py) => { const i = Math.round(((g.ux(px) - x[0]) / (x[1] - x[0])) * (nx - 1)), j = Math.round(((g.y0 - py) / g.h) * (ny - 1)); return f.z[j]?.[i] === undefined ? null : { px: g.X(f.x[i]), py: g.Y(up(f.y[j])), lines: [fmt(f.z[j][i], 6), `${f.names[0]} = ${fmt(f.x[i], 4)}`, `${f.names[1]} = ${fmt(f.y[j], 4)}`] } }}>
    {g => <>{src && <image href={src} x={g.x0} y={g.y0 - g.h} width={g.w} height={g.h} preserveAspectRatio="none" />}{f.edges && <path d={f.edges.map(q => `M${g.X(q[0]).toFixed(1)},${g.Y(q[1]).toFixed(1)}L${g.X(q[2]).toFixed(1)},${g.Y(q[3]).toFixed(1)}`).join('')} fill="none" stroke="var(--text)" strokeWidth={1.7} />}{path && <><path d={path.map((q, i) => `${i ? 'L' : 'M'}${g.X(q[0]).toFixed(1)},${g.Y(q[1]).toFixed(1)}`).join('')} fill="none" stroke="var(--c2)" strokeWidth={2} />{path.length < 80 && path.map((q, i) => <circle key={i} cx={g.X(q[0])} cy={g.Y(q[1])} r={3} fill="var(--c2)" stroke="var(--surface)" strokeWidth={1} />)}<circle cx={g.X(path[path.length - 1][0])} cy={g.Y(path[path.length - 1][1])} r={6} fill="none" stroke="var(--text)" strokeWidth={2.5} /></>}</>}
  </Chart>
}
