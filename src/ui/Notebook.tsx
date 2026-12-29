import { Component, memo, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BENCHES } from '../engine/workbenches'
import { exampleOf, topicOf, TOPICS } from '../engine/numerical/topics'
import { PLANS } from '../engine/optimize/topics'
import type { TopicId } from '../engine/numerical/types'
import { OPS } from '../engine/linalg/index'
import { toSvg } from '../graph/picture'
import { codeFor, LANGUAGES } from '../notes/code'
import { readFile, writeFile } from '../notes/file'
import { type Inline, markup } from '../notes/markup'
import { givenParts } from '../notes/given'
import { fieldsOf, plan, short, type Step, tableName, tablesAbove, tableText } from '../notes/plan'
import { type Block, type GraphLine, type Kind, newId, type Notebook as Note, type Of, type Part, type Runs, runs } from '../notes/types'
import { openNumerical, openSolver } from '../state/actions'
import { type CasField, fieldsIn, formOf, SOLVERS, solverOf } from '../state/cas'
import { openCopy } from '../state/collect'
import { readTable } from '../state/data'
import { homeOf, numericalFields, numericalForm } from '../state/numerical'
import { add, due, edit, fresh, put, runAgain, runStep, useOuts } from '../state/notes'
import { plainText, spaceOf } from '../state/pages'
import { useStore } from '../state/store'
import { GuideLink, Icon, IconBtn, MathField, Tex } from './bits'
import { Answer as CasView } from './Cas'
import { Scatter } from './charts'
import { save } from './download'
import { Bad, Facts } from './form'
import { drawGraph } from './graphPicture'
import { Result as MatrixView } from './Matrix'
import { Answer as TopicView, Lines, Methods } from './Numerical'
import { fileName, openFigure } from './pictures'
import { Out as Printed } from './Programs'
import { saveNotebookTex } from './report'
import './notebook.css'

const S = useStore.getState
const nothing = () => {}
/** The research notebook: one page of blocks, in any order, that can be worked out again. */
export function Notebook() {
  const { ready, kept } = useOuts(), notes = useStore(s => s.notes), id = useStore(s => s.form.note), nb = notes.find(n => n.id === id) ?? notes[0]
  if (!ready) return <p className="empty">Loading your notebooks…</p>
  return <div className="nb-page"><div className="nb">
    {!kept && <p className="card panel-body warn" role="alert">This browser does not keep notebooks here, for example in a private window. Save the notebook as a file before you close the page.</p>}
    {nb ? <Sheet key={nb.id} nb={nb} notes={notes} /> : <Welcome />}
  </div></div>
}
async function openFile(f: File) {
  try { const { notebook, was, left } = readFile(await f.text()); add(notebook); useOuts.setState(o => ({ was: { ...o.was, ...was } })); S().say(left ? `Opened. ${left} ${left === 1 ? 'block was' : 'blocks were'} left out, because this version of the app does not know them.` : `${notebook.title} is open`, left > 0) } catch (e) { S().say(e instanceof Error ? e.message : String(e), true) }
}
function OpenButton({ quiet }: { quiet?: boolean }) {
  const file = useRef<HTMLInputElement>(null)
  return <><button type="button" className={quiet ? 'btn quiet' : 'btn'} onClick={() => file.current?.click()}><Icon n="window" size={16} />Open a file</button><input ref={file} type="file" accept=".umnb,.json,application/json" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void openFile(f) }} /></>
}
function example(): Note {
  const n = fresh('A cooling cup of coffee'), b = (x: Omit<Block, 'id'>) => ({ ...x, id: newId() } as Block)
  return { ...n, settings: { ...n.settings, angle: 'rad' }, blocks: [
    b({ k: 'text', src: 'Newton\'s law of cooling says that a hot drink loses heat in proportion to how much warmer it is than the room:' } as never),
    b({ k: 'formula', src: 'T(t) = R + (S - R) e^{-kt}' } as never),
    b({ k: 'text', src: 'Here $R$ is the room, $S$ is the start, both in °C, and $k$ says how fast the cup cools. **Change a number below** and everything after it is worked out again.' } as never),
    b({ k: 'calc', src: 'R = 21', seed: '1' } as never), b({ k: 'calc', src: 'S = 92', seed: '1' } as never), b({ k: 'calc', src: 'k = 0.045', seed: '1' } as never), b({ k: 'calc', src: 'T(t) = R + (S - R) e^{-kt}', seed: '1' } as never),
    b({ k: 'graph', title: 'Temperature in °C over the minutes', lines: [{ src: 'y = T(x)', color: 0, width: 2.5, style: 'solid', label: '', range: ['0', '1'] }, { src: 'y = R', color: 3, width: 1.5, style: 'dashed', label: 'room', range: ['0', '1'] }], view: ['0', '90', '0', '100'], square: false, names: ['minutes', '°C'] } as never),
    b({ k: 'text', src: 'When is it cool enough to drink, at 55 °C?' } as never), b({ k: 'cas', solver: 'equation', fields: { f: 'T(t) = 55', v: 't' } } as never),
  ] }
}
function Welcome() {
  return <section className="card panel-body stack nb-welcome">
    <h2>Keep your work together</h2>
    <p>A notebook holds text, formulas, calculations, tables, graphs and the answers of every page, in any order. Change a number, and what depends on it is worked out again. Every answer keeps its inputs, its settings and the start of its random numbers, so anyone can repeat it.</p>
    <p className="dim">On any other page, select <b>Add to notebook</b> at the top to bring its answer here.</p>
    <div className="row wrap"><button className="btn main-btn" onClick={() => add(fresh())}><Icon n="plus" size={16} />New notebook</button><button className="btn" onClick={() => add(example())}>See an example</button><OpenButton /><GuideLink to="Research notebook" /></div>
  </section>
}
function Sheet({ nb, notes }: { nb: Note; notes: Note[] }) {
  const o = useOuts(), busy = useStore(s => s.busy), say = useStore(s => s.say), steps = useMemo(() => plan(nb, o.outs), [nb, o.outs]), next = due(steps, nb, o), box = useRef<HTMLDivElement>(null), [menu, setMenu] = useState(false)
  // One block at a time. The short wait lets a line be typed to its end first.
  useEffect(() => { if (!next || o.now || busy) return; const t = setTimeout(() => void runStep(nb, next), o.outs[next.block.id] || o.wanted.length ? 250 : 60); return () => clearTimeout(t) }, [nb, next?.block.id, next?.key, o.now, busy])
  const change = useCallback((f: (n: Note) => Note, tag?: string) => edit(nb.id, f, tag), [nb.id])
  const store = () => save(writeFile(nb, o.outs, o.was), `${fileName(nb.title)}.umnb`, 'application/json')
  const old = steps.filter(s => s.state === 'old' || s.state === 'missing')
  const code = (l: 'python' | 'r') => { const q = codeFor(steps.map(s => ({ block: s.block.k === 'result' ? { ...s.block, fields: fieldsOf(s.block, tablesAbove(nb, s.block.id)) } : s.block, scope: s.scope ?? { ...s.given, settings: nb.settings }, answer: o.outs[s.block.id]?.answer })), l, nb.title); save(q.code, `${fileName(nb.title)}.${LANGUAGES[l].end}`, 'text/plain'); say(q.left.length ? `Saved. ${q.left.length === 1 ? q.left[0] : `${q.left.length} blocks have no counterpart. The file says which.`}` : `Saved as ${LANGUAGES[l].name} code`) }
  const print = () => {
    // The light colors stay until the browser has the pages. Some browsers go on while the print window is open.
    const root = document.documentElement, was = root.dataset.theme, name = document.title
    root.dataset.theme = 'light'; document.title = nb.title || 'Notebook'
    addEventListener('afterprint', () => { root.dataset.theme = was; document.title = name }, { once: true }); setTimeout(() => window.print(), 250)
  }
  const item = (icon: string, name: string, about: string, run: () => void) => <button type="button" className="btn quiet" onClick={() => { setMenu(false); try { run() } catch (e) { say(e instanceof Error ? e.message : String(e), true) } }}><Icon n={icon} size={16} /><span>{name}<small>{about}</small></span></button>
  return <>
    <header className="card nb-head" data-skip>
      <div className="row wrap">
        <select className="field nb-pick" aria-label="Notebooks" value={nb.id} onChange={e => S().fill({ note: e.target.value })}>{notes.map(n => <option key={n.id} value={n.id}>{n.title || 'Notebook'}</option>)}</select>
        <IconBtn n="plus" label="New notebook" onClick={() => add(fresh(`Notebook ${notes.length + 1}`))} /><OpenButton quiet /><button className="btn quiet" onClick={store}><Icon n="download" size={16} />Save as a file</button>
        <div className="nb-export" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false) }}><button className="btn quiet" aria-haspopup="true" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon n="share" size={16} />Export</button>
          {menu && <div className="pop page-menu">
            {item('download', 'PDF or print', 'Choose “Save as PDF” in the window that opens', print)}
            {item('download', 'LaTeX', 'With every chart as a PDF file', () => { void saveNotebookTex(nb, steps, o.outs, i => box.current?.querySelector(`[data-block="${i}"]`) ?? null).catch(e => say(String(e?.message ?? e), true)) })}
            {item('programs', 'Python', 'Code that repeats the calculations', () => code('python'))}{item('programs', 'R', 'Code that repeats the calculations', () => code('r'))}
          </div>}</div>
        <span className="spring" /><button className="btn" disabled={!steps.some(s => runs(s.block))} onClick={() => runAgain(steps.filter(s => runs(s.block)).map(s => s.block.id))}><Icon n="again" size={16} />Run all</button><GuideLink to="Research notebook" />
      </div>
      <details className="num-more"><summary>Settings of this notebook</summary><div className="row wrap">
        <label className="lab">Angle unit<select className="field" value={nb.settings.angle} onChange={e => change(n => ({ ...n, settings: { ...n.settings, angle: e.target.value as 'rad' } }))}><option value="rad">Radians</option><option value="deg">Degrees</option><option value="grad">Gradians</option></select></label>
        <label className="lab">Digits<input className="field num" type="number" min={3} max={200} value={nb.settings.digits} onChange={e => change(n => ({ ...n, settings: { ...n.settings, digits: Math.max(3, Math.min(200, Math.round(+e.target.value) || 12)) } }), 'digits')} /></label>
        <label className="check"><input type="checkbox" checked={nb.auto} onChange={e => change(n => ({ ...n, auto: e.target.checked }))} />Work out quick answers again when an input changes</label>
        <button className="btn quiet" onClick={() => add({ ...nb, id: newId(), title: `${nb.title} (copy)`, blocks: nb.blocks.map(b => ({ ...b, id: newId() })) })}>Duplicate</button><button className="btn quiet" onClick={() => { S().edit(d => ({ notes: d.notes.filter(n => n.id !== nb.id) })); say('Notebook deleted. Undo brings it back.') }}><Icon n="trash" size={16} />Delete</button>
      </div></details>
    </header>
    <div className="nb-paper" ref={box}>
      <input className="nb-title" aria-label="Title of the notebook" value={nb.title} placeholder="Title" onChange={e => change(n => ({ ...n, title: e.target.value }), 'title')} /><input className={`nb-by${nb.by ? '' : ' none'}`} aria-label="Author" value={nb.by} placeholder="Author" onChange={e => change(n => ({ ...n, by: e.target.value }), 'by')} />
      {old.length > 0 && !o.now && !next && <p className="nb-note" role="status">{old.length === 1 ? 'One answer is' : `${old.length} answers are`} not up to date. <button className="btn s" onClick={() => runAgain(old.map(s => s.block.id))}>Work {old.length === 1 ? 'it' : 'them'} out</button></p>}
      <Insert after="" open={!nb.blocks.length} />
      {steps.map((s, i) => <BlockView key={s.block.id} s={s} nb={nb} first={!i} last={i === steps.length - 1} change={change} />)}
    </div>
  </>
}
/** A mistake in one block does not take the page away. */
class Guard extends Component<{ children: ReactNode; again: unknown }, { error: string }> {
  state = { error: '' }
  static getDerivedStateFromError = (e: Error) => ({ error: e.message || 'This block could not be shown' })
  componentDidUpdate(p: { again: unknown }) { if (p.again !== this.props.again && this.state.error) this.setState({ error: '' }) }
  render() { return this.state.error ? <Bad e={`This block could not be shown: ${this.state.error}`} /> : this.props.children }
}
const NAMES: Record<Kind, string> = { text: 'Text', formula: 'Formula', calc: 'Calculation', data: 'Table', graph: 'Graph', result: 'Answer', cas: 'Solver', matrix: 'Matrix', program: 'Program', page: 'Saved copy' }
type Change = (f: (n: Note) => Note, tag?: string) => void
function BlockView({ s, nb, first, last, change }: { s: Step; nb: Note; first: boolean; last: boolean; change: Change }) {
  const b = s.block, o = useOuts(q => q.outs[b.id]), was = useOuts(q => q.was[b.id]), working = useOuts(q => q.now === b.id)
  const set = useCallback((p: Partial<Block>, tag?: string) => change(n => ({ ...n, blocks: n.blocks.map(q => (q.id === b.id ? { ...q, ...p } as Block : q)) }), tag && `${b.id} ${tag}`), [b.id, change])
  const move = (d: -1 | 1) => change(n => { const i = n.blocks.findIndex(q => q.id === b.id), l = [...n.blocks]; [l[i], l[i + d]] = [l[i + d], l[i]]; return { ...n, blocks: l } })
  const random = (b.k === 'calc' && /rand|shuffle|sample/i.test(b.src)) || (b.k === 'program' && /rand|shuffle|sample|choice/i.test(b.src)), given = 'given' in b && b.given ? [...Object.entries(b.given.vars).map(([k, v]) => `${k} = ${v.length > 40 ? `${v.slice(0, 38)}…` : v}`), ...Object.entries(b.given.fns).map(([k, f]) => `${k}(${f.params.join(', ')}) = ${f.body}`)].filter((_, i) => i < 12) : []
  const same = o && s.state === 'fresh' && was?.answer ? short(o).slice(0, 20000) === was.answer : null
  return <section className={`nb-block k-${b.k}${s.state === 'old' && !working ? ' stale' : ''}`} data-block={b.id} aria-label={NAMES[b.k]}>
    <div className="nb-tools" role="group" aria-label={`Change this block: ${NAMES[b.k]}`}><span className="small dim">{NAMES[b.k]}</span><IconBtn small n="up" label="Move up" disabled={first} onClick={() => move(-1)} /><IconBtn small n="down" label="Move down" disabled={last} onClick={() => move(1)} /><IconBtn small n="copy" label="Duplicate" onClick={() => put([{ ...structuredClone(b), id: newId() }], b.id)} /><IconBtn small n="trash" label="Delete this block" onClick={() => { change(n => ({ ...n, blocks: n.blocks.filter(q => q.id !== b.id) })); S().say('Block deleted. Undo brings it back.') }} /></div>
    <Guard again={b}><Body s={s} nb={nb} set={set} /></Guard>
    {runs(b) && <div className="nb-state small" data-skip>
      {working ? <span className="dim" aria-busy>Working on it…</span> : s.waits ? <span className="warn">Waits for a block above it</span> : s.state === 'old' ? <span className="warn">An input has changed since this answer</span> : s.state === 'missing' ? <span className="dim">Not worked out yet</span> : null}
      {!working && s.state !== 'fresh' && <button className="btn s" onClick={() => runAgain([b.id])}><Icon n="again" size={14} />Work it out</button>}
      {s.uses.length > 0 && <span className="dim">Uses {s.uses.join(', ')} from above</span>}
      {random && <><span className="dim num">Random start {b.k === 'calc' || b.k === 'program' ? b.seed : ''}</span><button className="btn quiet s" onClick={() => set({ seed: String(Math.floor(Math.random() * 1e6)) } as Partial<Block>)}>Another draw</button></>}
      {same !== null && <span className={same ? 'good' : 'warn'}>{same ? '✓ The same as in the saved file' : `The saved file had ${was!.answer.length > 80 ? 'another answer' : was!.answer}`}</span>}
      {given.length > 0 && <details><summary className="dim">With {given.length === 1 ? given[0] : `${given.length} values from the calculator`}</summary>{given.length > 1 && <p>{given.join('; ')}</p>}<button className="btn quiet s" onClick={() => set({ given: undefined } as Partial<Block>)}>Leave them out</button></details>}
    </div>}
    <Insert after={b.id} />
  </section>
}
type Put<B extends Block> = (p: Partial<B>, tag?: string) => void
function Body({ s, nb, set }: { s: Step; nb: Note; set: (p: Partial<Block>, tag?: string) => void }) {
  const b = s.block
  switch (b.k) {
    case 'text': return <TextBlock b={b} set={set as Put<Of<'text'>>} />
    case 'formula': return <FormulaBlock b={b} set={set as Put<Of<'formula'>>} />
    case 'data': return <DataBlock b={b} set={set as Put<Of<'data'>>} />
    case 'graph': return <GraphBlock b={b} s={s} set={set as Put<Of<'graph'>>} />
    case 'page': return <PageBlock b={b} />
    default: return <Worked b={b} nb={nb} set={set as Put<Runs>} />
  }
}
// ------------------------------------------------------------ text and data
const inside = (l: Inline[]) => l.map((q, i) => (q.t === 'tex' ? <Tex key={i} s={q.s} /> : q.t === 'bold' ? <b key={i}>{q.s}</b> : q.t === 'italic' ? <i key={i}>{q.s}</i> : q.t === 'code' ? <code key={i}>{q.s}</code> : q.t === 'link' ? <a key={i} href={q.to} target="_blank" rel="noopener noreferrer">{q.s}</a> : <span key={i}>{q.s}</span>))
const Marked = memo(({ src }: { src: string }) => <>{markup(src).map((p, i) => {
  switch (p.k) {
    case 'head': return p.level === 1 ? <h2 key={i}>{inside(p.body)}</h2> : p.level === 2 ? <h3 key={i}>{inside(p.body)}</h3> : <h4 key={i}>{inside(p.body)}</h4>
    case 'p': return <p key={i}>{inside(p.body)}</p>
    case 'quote': return <blockquote key={i}>{inside(p.body)}</blockquote>
    case 'tex': return <Tex key={i} s={p.s} block />
    case 'code': return <pre key={i}>{p.s}</pre>
    case 'list': { const l = p.items.map((q, j) => <li key={j}>{inside(q)}</li>); return p.ordered ? <ol key={i}>{l}</ol> : <ul key={i}>{l}</ul> }
  }
})}</>)
function TextBlock({ b, set }: { b: Of<'text'>; set: Put<Of<'text'>> }) {
  const [on, setOn] = useState(!b.src)
  if (on) return <div className="stack"><textarea autoFocus={!b.src && document.activeElement?.closest('.nb-insert') !== undefined} className="field nb-text" aria-label="Text" rows={Math.max(3, Math.min(24, b.src.split('\n').length + 1))} value={b.src} placeholder="Write here. # makes a heading, - a list, **bold**, *italic*, and $x^2$ a formula." onChange={e => set({ src: e.target.value }, 'text')} onKeyDown={e => { if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); setOn(false) } }} onBlur={() => { if (b.src.trim()) setOn(false) }} /></div>
  return <div className="nb-read" onDoubleClick={() => setOn(true)}><Marked src={b.src} /><button className="btn quiet s nb-edit" onClick={() => setOn(true)}>Edit</button></div>
}
function FormulaBlock({ b, set }: { b: Of<'formula'>; set: Put<Of<'formula'>> }) {
  const [on, setOn] = useState(!b.src)
  return on ? <div className="stack"><div className="math-in"><MathField label="Formula" value={b.src} onChange={src => set({ src }, 'formula')} onEnter={() => setOn(false)} /></div><div className="row wrap"><button className="btn s" onClick={() => setOn(false)}>Done</button><span className="small dim">A formula is only shown. Use a calculation to work something out.</span></div></div>
    : <div className="nb-read" onDoubleClick={() => setOn(true)}>{b.src.trim() ? <Tex s={b.src} block /> : <p className="dim">Empty formula</p>}<button className="btn quiet s nb-edit" onClick={() => setOn(true)}>Edit</button></div>
}
function DataBlock({ b, set }: { b: Of<'data'>; set: Put<Of<'data'>> }) {
  const [on, setOn] = useState<string | null>(b.columns.length ? null : ''), [all, setAll] = useState(false), n = Math.max(0, ...b.columns.map(c => c.cells.length)), most = all ? n : Math.min(n, 12)
  const done = () => { try { if (on!.trim()) set({ columns: readTable(on!) }); setOn(null) } catch (e) { S().say((e as Error).message, true) } }
  return <div className="stack">
    <div className="row wrap"><input className="field nb-name" aria-label="Name of the table" value={b.name} placeholder="Name" onChange={e => set({ name: e.target.value }, 'name')} />{on === null ? <button className="btn quiet s nb-edit" onClick={() => setOn(tableText(b))}>Edit</button> : <button className="btn s" onClick={done}>Done</button>}<button className="btn quiet s nb-edit" onClick={() => { set({ columns: S().data, name: b.name || 'data' }); setOn(null) }}>Take the table from Statistics</button><button className="btn quiet s nb-edit" onClick={() => { const data = b.columns; S().edit(() => ({ data })); S().set({ workspace: 'stats' }) }}>Open in Statistics</button></div>
    {on !== null ? <textarea className="field grid-in num" rows={8} aria-label="Table" value={on} spellCheck={false} placeholder={'time, height\n0, 2.1\n1, 3.4'} onChange={e => setOn(e.target.value)} />
      : <><div className="scroll-x"><table className="data"><thead><tr>{b.columns.map((c, i) => <th key={i}>{c.name}</th>)}</tr></thead><tbody>{Array.from({ length: most }, (_, i) => <tr key={i}>{b.columns.map((c, j) => <td key={j} className="num">{c.cells[i] ?? ''}</td>)}</tr>)}</tbody></table></div>
        {n > 12 && <button className="btn quiet s" onClick={() => setAll(!all)}>{all ? 'Show less' : `Show all ${n} rows`}</button>}<p className="small dim" data-skip>Calculations below can use each column as a list, such as mean({b.columns.map(c => c.name).find(c => /^[A-Za-z]\w*$/.test(c)) ?? 'height'}). A box that takes a table can use @{tableName(b) || 'name'}.</p></>}
  </div>
}
// ----------------------------------------------------------------- pictures
const Shown = memo(({ svg, alt }: { svg: string; alt: string }) => <img className="nb-pic" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`} alt={alt} />)
function GraphBlock({ b, s, set }: { b: Of<'graph'>; s: Step; set: Put<Of<'graph'>> }) {
  const theme = useStore(q => q.theme), [on, setOn] = useState(!b.lines.some(l => l.src.trim())), scope = s.scope!, q = useMemo(() => drawGraph(b, scope, { w: 720, light: false }), [s.key, b, theme]), svg = useMemo(() => toSvg(q.picture), [q]), light = useMemo(() => toSvg(drawGraph(b, scope, { w: 720, light: true }).picture), [q])
  const line = (i: number, p: Partial<GraphLine> | null) => set({ lines: p ? b.lines.map((l, j) => (j === i ? { ...l, ...p } : l)) : b.lines.filter((_, j) => j !== i) }, p ? `line${i}` : undefined), view = (i: number, v: string) => set({ view: b.view.map((x, j) => (j === i ? v : x)) as typeof b.view }, `view${i}`)
  return <div className="stack">
    {(b.title || on) && (on ? <input className="field" aria-label="Title of the graph" placeholder="Title" value={b.title} onChange={e => set({ title: e.target.value }, 'title')} /> : <h3>{b.title}</h3>)}
    <div className="nb-graph"><div className="on-screen"><Shown svg={svg} alt={b.title || `Graph of ${b.lines.map(l => l.src).join(', ')}`} /></div><div className="on-paper"><Shown svg={light} alt="" /></div></div>
    {Object.entries(q.bad).map(([i, e]) => <Bad key={i} e={`Line ${+i + 1}: ${e}`} />)}{s.waits && <p className="small warn">Waits for a block above it</p>}
    {on && <div className="stack">{b.lines.map((l, i) => <div className="row" key={i}><button type="button" className="swatch" style={{ '--c': `var(--p${l.color})` } as React.CSSProperties} aria-label={`Color of line ${i + 1}`} title="Next color" onClick={() => line(i, { color: (l.color + 1) % 8 })} /><div className="grow math-in"><MathField label={`Line ${i + 1}`} value={l.src} onChange={src => line(i, { src })} /></div><select className="field nb-dash" aria-label={`Style of line ${i + 1}`} value={l.style} onChange={e => line(i, { style: e.target.value as 'solid' })}><option value="solid">solid</option><option value="dashed">dashed</option><option value="dotted">dotted</option></select><IconBtn small n="x" label={`Remove line ${i + 1}`} onClick={() => line(i, null)} /></div>)}
      <div className="row wrap"><button className="btn s" onClick={() => set({ lines: [...b.lines, { src: '', color: b.lines.length % 8, width: 2.5, style: 'solid', label: '', range: ['0', '2pi'] }] })}><Icon n="plus" size={14} />Add a line</button></div>
      <div className="cas-small">{(['x from', 'x to', 'y from', 'y to'] as const).map((t, i) => <label className="lab" key={t}>{t}<input className="field num" value={b.view[i]} onChange={e => view(i, e.target.value)} /></label>)}{([0, 1] as const).map(i => <label className="lab" key={i}>{i ? 'Name of y' : 'Name of x'}<input className="field" value={b.names[i]} onChange={e => set({ names: i ? [b.names[0], e.target.value] : [e.target.value, b.names[1]] }, `name${i}`)} /></label>)}</div>
      <label className="check"><input type="checkbox" checked={b.square} onChange={e => set({ square: e.target.checked })} />The same scale for x and y</label></div>}
    <div className="row wrap nb-edit"><button className="btn quiet s" aria-expanded={on} onClick={() => setOn(!on)}>{on ? 'Done' : 'Edit'}</button><button className="btn quiet s" onClick={() => openFigure({ title: b.title || 'Graph', w: 720, h: q.picture.h, flows: true, make: x => drawGraph(b, scope, { w: x.w ?? 720, light: x.light, title: x.title }).picture })}><Icon n="download" size={14} />Save as a picture</button>{s.uses.length > 0 && <span className="small dim">Uses {s.uses.join(', ')} from above</span>}</div>
  </div>
}
const Parts = memo(({ parts }: { parts: Part[] }) => <div className="stack">{parts.map((p, i) => {
  switch (p.t) {
    case 'head': return <h4 key={i}>{p.text}</h4>
    case 'text': return <p key={i}>{p.text}</p>
    case 'mark': return <Marked key={i} src={p.src} />
    case 'code': return <pre key={i}>{p.text}</pre>
    case 'tex': return <div key={i}>{p.name && <span className="small dim">{p.name}</span>}<Tex s={p.tex} block /></div>
    case 'facts': return <Facts key={i} wide rows={p.rows.map(([k, v]) => [k, v.startsWith('$') ? <Tex s={v.slice(1)} /> : v])} />
    case 'table': return <div key={i} className="stack">{p.title && <h4>{p.title}</h4>}<div className="scroll-x num-rows"><table className="data">{p.head.length > 0 && <thead><tr>{p.head.map((h, j) => <th key={j}>{h.startsWith('$') ? <Tex s={h.slice(1)} /> : h}</th>)}</tr></thead>}<tbody>{p.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k} className={/^[-−\d.]/.test(c) ? 'num' : undefined}>{c.startsWith('$') ? <Tex s={c.slice(1)} /> : c}</td>)}</tr>)}</tbody></table></div>{p.note && <p className="small dim">{p.note}</p>}</div>
    case 'picture': return <figure key={i} className="nb-fig"><Shown svg={toSvg(p.picture)} alt={p.title} /><figcaption className="row small"><span className="grow">{p.title === 'Picture' ? '' : p.title}</span><IconBtn small n="download" label={`Save "${p.title}" as a picture`} onClick={() => openFigure({ title: p.title, w: p.picture.w, h: p.picture.h, flows: false, make: () => p.picture })} /></figcaption></figure>
  }
})}</div>)
function PageBlock({ b }: { b: Of<'page'> }) {
  const when = new Date(b.when), day = Number.isNaN(+when) ? '' : ` on ${when.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}`
  return <div className="stack">
    <div className="row wrap"><h3 className="grow">{b.title}</h3><button className="btn s nb-edit" onClick={() => openCopy(b.from, b.state)}><Icon n={b.from} size={15} />Open it there again</button></div>
    <p className="small dim">A copy of the page {spaceOf(b.from).title}{day}. It stays as it is.</p>
    {b.inputs.length > 0 && <details className="num-more"><summary>What was filled in</summary><Facts wide rows={b.inputs} /></details>}{b.inputs.length > 0 && <div className="on-paper"><Facts wide rows={b.inputs} /></div>}<Parts parts={b.parts} />
  </div>
}
// ------------------------------------------------------- what is worked out
function Worked({ b, nb, set }: { b: Runs; nb: Note; set: Put<Runs> }) {
  const o = useOuts(s => s.outs[b.id])
  return <>
    {b.k === 'calc' ? <div className="math-in"><MathField label="Calculation" value={b.src} onChange={src => set({ src }, 'src')} onEnter={() => { const i = nb.blocks.findIndex(q => q.id === b.id); if (i === nb.blocks.length - 1) put([{ id: newId(), k: 'calc', src: '', seed: '1' }]) }} /></div>
      : b.k === 'result' ? <TopicInputs b={b} nb={nb} set={set as Put<Of<'result'>>} /> : b.k === 'cas' ? <CasInputs b={b} set={set as Put<Of<'cas'>>} /> : b.k === 'matrix' ? <MatrixInputs b={b} set={set as Put<Of<'matrix'>>} /> : <ProgramInputs b={b} set={set as Put<Of<'program'>>} />}
    <Given b={b} />
    {o && <div className="nb-out">
      {o.error ? <Bad e={o.error} /> : o.result ? <CalcOut b={o.result} /> : o.answer ? <TopicView a={o.answer} old={false} move={b.k === 'result' ? (k, v) => set({ fields: { ...b.fields, [k]: v } } as Partial<Runs>) : nothing} /> : o.cas && b.k === 'cas' ? <CasView id={b.solver} shown={{ answer: o.cas }} old={false} /> : o.matrix ? <div className="stack"><h3>{o.matrix.title}</h3><MatrixView r={o.matrix} /></div> : o.run ? <RunOut o={o.run} /> : null}</div>}
  </>
}
/** On paper the inputs are a list, not boxes. */
function Given({ b }: { b: Runs }) { const p = useMemo(() => givenParts(b), [b]); return p.length ? <div className="on-paper"><Parts parts={p} /></div> : null }
function CalcOut({ b: r }: { b: import('../engine/evaluate').Result }) {
  if (r.assign && (r.assign.params || r.input.latex.replace(/\s/g, '').endsWith(`=${r.main.latex.replace(/\s/g, '')}`)) && !r.notes.length) return null
  return <><div className="nb-value"><Tex s={`${r.kind === 'definition' || r.kind === 'relation' ? '' : r.status === 'exact' ? '=' : '\\approx '}${r.main.latex}`} block />{r.approx && <span className="dim"><Tex s={`\\approx ${r.approx.latex}`} block /></span>}</div>{r.notes.map(n => <p key={n} className="small dim">{n}</p>)}</>
}
const RunOut = ({ o: r }: { o: import('../engine/program').Run }) => <div className="stack">
  {!!r.out.length && <div className="output">{r.out.map((l, i) => <div key={i}>{l.parts.map((p, j) => <Printed key={j} p={p} plain={r.out.length > 300} />)}{!l.parts.length && '\u00a0'}</div>)}</div>}
  {r.error && <Bad e={`Line ${r.error.line}: ${r.error.message}`} />}{r.stopped && <Bad e={r.stopped} />}{!!r.points.length && <Scatter title="Points" points={r.points} xLabel="x" yLabel="y" />}
</div>
function Inputs({ name, go, children, open }: { name: string; go: () => void; children: ReactNode; open: boolean }) {
  return <details className="nb-inputs" open={open || undefined}><summary><b>{name}</b> <span className="dim small">Inputs</span></summary><div className="stack">{children}<div className="row"><button className="btn quiet s" onClick={go}><Icon n="window" size={14} />Open on its page</button></div></div></details>
}
function TopicInputs({ b, nb, set }: { b: Of<'result'>; nb: Note; set: Put<Of<'result'>> }) {
  const t = topicOf(b.topic), tables = tablesAbove(nb, b.id), q = fieldsOf(b, new Map()), methods = t.methods(q), put1 = (k: string, v: string) => set({ fields: { ...b.fields, [k]: v } }, k)
  return <Inputs name={t.name} open={false} go={() => openNumerical(b.topic, fieldsOf(b, tables))}>
    {methods.length > 1 && <label className="lab">Method<select className="field" value={q.method} onChange={e => put1('method', e.target.value)}><Methods list={methods} /></select></label>}
    {t.boxes.filter(x => !x.when || x.when(q)).map(x => {
      const v = b.fields[x.k] ?? q[x.k] ?? '', long = x.kind === 'area' || x.kind === 'grid' || x.kind === 'shape'
      if (x.kind === 'lines') return <Lines key={x.k} label={x.label} each={x.each ?? 'Equation'} most={x.most ?? 6} value={v} put={y => put1(x.k, y)} go={nothing} active={nothing} first={{ current: null }} />
      if (x.kind === 'math') return <div className="lab-group" key={x.k}><span className="small dim" aria-hidden>{x.label}</span><div className="math-in"><MathField label={x.label} value={v} onChange={y => put1(x.k, y)} /></div></div>
      if (x.kind === 'choice') return <label className="lab" key={x.k}>{x.label}<select className="field" value={v} onChange={e => put1(x.k, e.target.value)}>{x.options!.map(([y, n]) => <option key={y} value={y}>{n}</option>)}</select></label>
      return <div className="lab" key={x.k}><label className="lab">{x.label}{long ? <textarea className={`field grid-in${x.mono ? ' mono' : ''}`} rows={Math.max(2, Math.min(10, v.split('\n').length + 1))} value={v} spellCheck={false} onChange={e => put1(x.k, e.target.value)} /> : <input className="field" value={v} placeholder={x.hint} spellCheck={false} autoComplete="off" onChange={e => put1(x.k, e.target.value)} />}</label>
        {long && tables.size > 0 && <span className="row wrap small dim">Use a table from above: {[...tables.keys()].map(n => <button key={n} type="button" className="btn quiet s" aria-pressed={v.trim() === `@${n}`} onClick={() => put1(x.k, `@${n}`)}>@{n}</button>)}</span>}</div>
    })}
  </Inputs>
}
function CasInputs({ b, set }: { b: Of<'cas'>; set: Put<Of<'cas'>> }) {
  const t = solverOf(b.solver), put1 = (k: CasField, v: string) => set({ fields: { ...b.fields, [k]: v } }, k), several = b.solver === 'system' || b.solver === 'odes'
  return <Inputs name={t.name} open={!b.fields.f} go={() => openSolver(b.solver, b.fields)}>{t.fields.map(([k, label]) => {
    const v = b.fields[k] ?? ''
    if (k === 'f' && several) return <Lines key={k} label={label} each="Equation" most={6} value={v} put={x => put1(k, x)} go={nothing} active={nothing} first={{ current: null }} />
    if (k === 'f' || k === 'g' || ((k === 'a' || k === 'b') && !t.rows)) return <div className="lab-group" key={k}><span className="small dim" aria-hidden>{label}</span><div className="math-in"><MathField label={label} value={v} onChange={x => put1(k, x)} /></div></div>
    return <label className="lab" key={k}>{label}{t.rows && k !== 'n' ? <textarea className="field grid-in" rows={Math.max(2, v.split('\n').length)} value={v} onChange={e => put1(k, e.target.value)} /> : <input className="field" value={v} spellCheck={false} autoComplete="off" onChange={e => put1(k, e.target.value)} />}</label>
  })}</Inputs>
}
function MatrixInputs({ b, set }: { b: Of<'matrix'>; set: Put<Of<'matrix'>> }) {
  const op = OPS.find(o => o.id === b.op)!, text = (k: 'A' | 'B') => <label className="lab">{k}<input className="field" value={b[k] ?? ''} spellCheck={false} placeholder="[1, 2; 3, 4]" onChange={e => set({ [k]: e.target.value }, k)} /></label>
  return <Inputs name={`Matrix: ${op.label}`} open={false} go={() => S().set({ workspace: 'matrix' })}><label className="lab">Operation<select className="field" value={b.op} onChange={e => set({ op: e.target.value })}>{[...new Set(OPS.map(o => o.group))].map(g => <optgroup key={g} label={g}>{OPS.filter(o => o.group === g).map(o => <option key={o.id} value={o.id}>{o.label}</option>)}</optgroup>)}</select></label>{text('A')}{op.needs === 'AB' && text('B')}{op.needs === 'Ak' && <label className="lab">k<input className="field" value={b.n ?? '2'} onChange={e => set({ n: e.target.value }, 'n')} /></label>}</Inputs>
}
function ProgramInputs({ b, set }: { b: Of<'program'>; set: Put<Of<'program'>> }) {
  return <Inputs name={b.name} open={!b.src.trim()} go={() => { const s = S(), old = s.programs.find(p => p.src === b.src); let name = old?.name ?? b.name; if (!old) { for (let i = 2; s.programs.some(p => p.name === name); i++) name = `${b.name} ${i}`; s.edit(d => ({ programs: [...d.programs, { name, src: b.src, ...(b.py && { py: true }) }] })) } s.fill({ prog: name }); s.set({ workspace: 'programs' }) }}>
    <textarea className="field grid-in mono" aria-label="Program" rows={Math.max(4, Math.min(24, b.src.split('\n').length + 1))} value={b.src} spellCheck={false} autoCapitalize="off" onChange={e => set({ src: e.target.value }, 'src')} />
    {Object.entries(b.inputs).map(([k, v]) => <label className="lab" key={k}>{k}<input className="field" value={v} onChange={e => set({ inputs: { ...b.inputs, [k]: e.target.value } }, `in${k}`)} /></label>)}
  </Inputs>
}
// ------------------------------------------------------------------ adding
const blank = (k: string): Block | null => {
  const id = newId()
  switch (k) {
    case 'text': case 'formula': return { id, k, src: '' }
    case 'calc': return { id, k, src: '', seed: '1' }
    case 'data': return { id, k, name: 'data', columns: [] }
    case 'graph': return { id, k, title: '', lines: [{ src: '', color: 0, width: 2.5, style: 'solid', label: '', range: ['0', '2pi'] }], view: ['-10', '10', '-6', '6'], square: false, names: ['x', 'y'] }
    case 'program': return { id, k, name: 'Program', src: '', py: true, inputs: {}, seed: '1' }
    case 'matrix': return { id, k, op: 'det', A: '[2, 1; 1, 3]' }
    default: return null
  }
}
const KINDS: [string, string][] = [['text', 'Text'], ['formula', 'Formula'], ['calc', 'Calculation'], ['data', 'Table'], ['graph', 'Graph'], ['matrix', 'Matrix'], ['program', 'Program']]
function Insert({ after, open: start }: { after: string; open?: boolean }) {
  const [on, setOn] = useState(false), [find, setFind] = useState<string | null>(null), box = useRef<HTMLDivElement>(null), show = on || !!start
  const go = (b: Block | null) => { if (!b) return; put([b], after); setOn(false); setFind(null); requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-block="${b.id}"] :is(textarea, math-field, input.field)`)?.focus())) }
  const hits = useMemo(() => { if (find === null) return []; const w = plainText(find).split(/\s+/).filter(Boolean), all = [...SOLVERS.map(q => ({ id: `cas ${q.id}`, name: q.name, home: 'Computer Algebra System', about: q.hint, more: '' })), ...[...TOPICS, ...PLANS, ...BENCHES.flatMap(b => b.list)].map(t => ({ id: t.id as string, name: t.name, home: spaceOf(homeOf(t.id).workspace).title, about: t.hint, more: `${t.methods({}).map(m => m.name).join(' ')} ${t.tags?.join(' ') ?? ''}` }))], rank = (q: (typeof all)[number]) => { const n = plainText(q.name), a = plainText(`${q.name} ${q.home} ${q.about}`); return w.every(x => n.includes(x)) ? 0 : w.every(x => a.includes(x)) ? 1 : w.every(x => `${a} ${plainText(q.more)}`.includes(x)) ? 2 : 3 }; return all.map(q => ({ q, r: rank(q) })).filter(h => h.r < 3).sort((a, b) => a.r - b.r).slice(0, 30).map(h => h.q) }, [find])
  const choose = (id: string) => { if (id.startsWith('cas ')) { const q = solverOf(id.slice(4)); go({ id: newId(), k: 'cas', solver: q.id, fields: fieldsIn(formOf(q.id, q.examples[0]), q.id) }) } else go({ id: newId(), k: 'result', topic: id as TopicId, fields: numericalFields(numericalForm(id as TopicId, exampleOf(topicOf(id), 0)), id as TopicId) }) }
  return <div className={`nb-insert${show ? ' on' : ''}`} ref={box} data-skip onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) { setOn(false); setFind(null) } }} onKeyDown={e => { if (e.key === 'Escape') { setOn(false); setFind(null) } }}>
    {!show ? <button className="nb-plus" aria-label="Add a block here" title="Add a block here" onClick={() => setOn(true)}><Icon n="plus" size={14} /></button>
      : find !== null ? <div className="nb-find stack"><input autoFocus className="field" aria-label="Find a solver or a topic" placeholder="Find a solver or a topic, such as integral, regression, beam or bond" value={find} onChange={e => setFind(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && hits[0]) choose(hits[0].id) }} /><div className="nb-hits">{hits.map(q => <button key={q.id} className="btn quiet" title={q.about} onClick={() => choose(q.id)}><span>{q.name}</span><small className="dim">{q.home}</small></button>)}{!hits.length && <p className="dim">Nothing matches.</p>}</div></div>
        : <div className="row wrap" role="group" aria-label="Add a block">{KINDS.map(([k, t]) => <button key={k} className="btn s" onClick={() => go(blank(k))}><Icon n="plus" size={13} />{t}</button>)}<button className="btn s" onClick={() => setFind('')}><Icon n="search" size={13} />Solver or topic</button></div>}
  </div>
}
