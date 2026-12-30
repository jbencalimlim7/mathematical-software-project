import { useEffect, useRef, useState } from 'react'
import { ask, calculate, copy, memory, runIntent, showGraph } from '../state/actions'
import { compute } from '../state/client'
import { ofEntry } from '../state/collect'
import { addBlock } from '../state/notes'
import { type Entry, scopeOf, useStore } from '../state/store'
import type { Result, Shown } from '../engine/evaluate'
import { fieldLatex } from '../engine/print'
import { IconBtn, KeyLabel as Label, MathField, type MathHandle, Split, Tex } from './bits'
import { FN, HYP, HYP_AT, HYP_PAGE } from './keys'
import type { Hint } from './lineHelp'
import { Tools } from './tools'

/** The input field that keypad and tools write to. */
export const field: { current: MathHandle | null } = { current: null }
export const insert = (tex: string) => field.current?.insert(tex)

export function Calculator() {
  const { history, busy, tool } = useStore(), [tex, setTex] = useState(''), [layer, setLayer] = useState<0 | 1 | 2 | 3>(0), at = useRef(-1), tape = useRef<HTMLDivElement>(null)
  useEffect(() => { tape.current?.scrollTo({ top: 1e9 }) }, [history.length])
  const enter = async () => {
    const t = field.current?.get() ?? tex
    if (!t.trim() || useStore.getState().busy) return
    at.current = -1
    // The line is empty at once, so that the next one can be typed while this one is worked out
    field.current?.set('')
    if (!await calculate(t) && !field.current?.get().trim()) field.current?.set(t)
  }
  const replay = (d: -1 | 1) => {
    const h = useStore.getState().history.filter(e => !e.words), i = at.current < 0 ? (d < 0 ? h.length - 1 : -1) : at.current + d
    if (i < 0 && d < 0) return
    at.current = i >= h.length ? -1 : i
    field.current?.set(at.current < 0 ? '' : latexOf(h[at.current]))
  }
  const press = (k: string) => { if (k === HYP_PAGE) { setLayer(3); return } insert(k); setLayer(0) }
  const num = (label: string, t = label, name = label, cls = '') => <button type="button" key={name} className={`key ${cls}`} aria-label={name} onClick={() => press(t)}>{label}</button>
  return <Split main={
    <section className="calc" aria-label="Calculator">
      <div className="tape" ref={tape} aria-label="History" role="log">
        {history.length ? history.map(e => <HistoryEntry key={e.id} e={e} />) : <Welcome />}
      </div>
      <div className="card input-card">
        <MathField label="Expression" value={tex} onChange={setTex} onEnter={enter} onArrow={replay} onTab={() => { const h = field.current?.hints() ?? []; if (h.length) field.current!.complete(h[0]); return h.length > 0 }} handle={field} autoFocus={!matchMedia('(pointer: coarse)').matches} />
        <div className="line-foot"><Hints tex={tex} /><Preview tex={tex} /></div>
      </div>
      <div className="pads">
        <CursorKeys />
        <div className="pad" role="group" aria-label="Functions">
          {([1, 2] as const).map(n => <button type="button" key={n} className={`key fnk shift alt${n}`} aria-pressed={layer === n} title={n === 1 ? 'Second functions' : 'Third functions'} onClick={() => setLayer(layer === n ? 0 : n)}>{n === 1 ? '2nd' : '3rd'}</button>)}
          {FN.map((k, i) => { const h = layer === 3 && HYP[i - HYP_AT], [l, t, n] = h || k[layer === 3 ? 0 : layer]; return <button type="button" key={k[0][2]} className={`key fnk${h ? ' alt2' : layer && layer < 3 ? ` alt${layer}` : ''}`} aria-label={n} title={n} onClick={() => press(t)}><Label s={l} /></button> })}
        </div>
        <div className="pad nums" role="group" aria-label="Numbers">
          <button type="button" className="key fnk" title="Add the answer to memory" onClick={() => memory('+')}>M+</button><button type="button" className="key fnk" title="Subtract the answer from memory" onClick={() => memory('-')}>M−</button><button type="button" className="key fnk" title="Insert memory" onClick={() => press('M')}>MR</button><button type="button" className="key fnk" title="Clear memory" onClick={() => memory('clear')}>MC</button>
          <button type="button" className="key fnk" title="Swap exact and decimal display" onClick={() => useStore.setState(s => ({ decimalFirst: !s.decimalFirst }))}>S⇔D</button>
          {num('7')}{num('8')}{num('9')}<button type="button" className="key del" aria-label="Delete" onClick={() => field.current?.command('deleteBackward')}>DEL</button><button type="button" className="key del" aria-label="Clear" onClick={() => { field.current?.set(''); field.current?.focus() }}>AC</button>
          {num('4')}{num('5')}{num('6')}{num('×', '\\times', 'Multiply', 'op')}{num('÷', '\\div', 'Divide', 'op')}
          {num('1')}{num('2')}{num('3')}{num('+', '+', 'Add', 'op')}{num('−', '-', 'Subtract', 'op')}
          {num('0')}{num('.')}{num('EXP', '\\times10^{#?}', 'Times ten to a power')}{num('Ans', '\\mathrm{Ans}', 'Last answer')}
          <button type="button" className="key eq" aria-label="Equals: calculate" disabled={!!busy} onClick={enter}>=</button>
        </div>
      </div>
    </section>
  } side={<Tools id={tool} />} />
}
const MOVES: [name: string, path: string, move: (h: MathHandle) => void][] = [
  ['Move left', 'M15 8H1M7 2L1 8l6 6', h => h.command('moveToPreviousChar')],
  ['Move up', 'M8 15V1M2 7l6-6 6 6', h => h.vertical(true)],
  ['Move down', 'M8 1v14M2 9l6 6 6-6', h => h.vertical(false)],
  ['Move right', 'M1 8h14M9 2l6 6-6 6', h => h.command('moveToNextChar')],
]
/** Arrow keys that move the cursor in the line. Hold one down to keep moving. */
function CursorKeys() {
  const timer = useRef(0), held = useRef(false), stop = () => clearTimeout(timer.current)
  useEffect(() => stop, [])
  const go = (move: (h: MathHandle) => void) => { if (field.current) move(field.current) }
  const repeat = (move: (h: MathHandle) => void) => { held.current = true; go(move); timer.current = window.setTimeout(() => repeat(move), 90) }
  return <div className="pad moves" role="group" aria-label="Cursor">{MOVES.map(([name, path, move]) => <button type="button" key={name} className="key fnk" aria-label={name} title={name}
    onMouseDown={e => e.preventDefault()} onPointerDown={e => { held.current = false; stop(); if (!e.button) timer.current = window.setTimeout(() => repeat(move), 400) }} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={e => e.preventDefault()}
    onClick={() => { stop(); if (!held.current) go(move); held.current = false }}><svg width="18" height="18" viewBox="-1 -1 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={path} /></svg></button>)}</div>
}
/** Functions that start with the letters before the cursor. Tab takes the first one. */
function Hints({ tex }: { tex: string }) {
  const [l, setL] = useState<Hint[]>([])
  useEffect(() => { setL(tex ? field.current?.hints() ?? [] : []) }, [tex])
  return l.length ? <div className="hints" role="group" aria-label="Matching functions">
    {l.map((h, i) => <button type="button" key={h.name} className="btn s" title={`${h.doc}. Example: ${h.eg}`} onClick={() => field.current?.complete(h)}>{h.name}{!i && <kbd>Tab</kbd>}</button>)}
    <span className="small dim">{l[0].doc}</span>
  </div> : null
}
/** Result while typing. Errors stay quiet here, because the input is usually unfinished. */
function Preview({ tex }: { tex: string }) {
  const [r, setR] = useState<Result | null>(null), { settings, vars, fns, mats, ans } = useStore()
  useEffect(() => {
    if (!tex.trim() || /placeholder/.test(tex)) { setR(null); return }
    let on = true
    const t = setTimeout(() => compute({ t: 'eval', src: tex, scope: scopeOf() }, 'preview', 2500).then(v => on && setR(v), () => on && setR(null)), 160)
    return () => { on = false; clearTimeout(t) }
  }, [tex, settings, vars, fns, mats, ans])
  const s = r && (r.kind === 'matrix' ? null : r.approx ?? r.main)
  return <div className="preview" aria-hidden>{s && s.latex.length < 400 && s.latex !== r.input.latex ? <Tex s={`= ${s.latex}`} /> : null}</div>
}
export const latexOf = (e: Entry) => (/\\/.test(e.src) ? e.src : e.result ? fieldLatex(e.result.input.latex) : e.src)
function HistoryEntry({ e }: { e: Entry }) {
  const [open, setOpen] = useState<'forms' | 'steps' | null>(null), flip = useStore(s => s.decimalFirst), r = e.result
  if (!r) return <article className="entry">
    <button className="entry-in" title="Edit this input" onClick={() => (e.words ? (() => { const a = document.getElementById('ask') as HTMLInputElement; a.focus() })() : field.current?.set(e.src))}>{e.words ?? (/\\|[\^_]/.test(e.src) ? <Tex s={e.src} /> : e.src)}</button>
    <p className="bad" role="alert">{e.error}</p>
  </article>
  const swap = flip && r.approx, big = swap ? r.approx! : r.main, also: Shown | null = swap ? r.main : r.approx, one = r.free.length === 1 && r.kind === 'expression', v = r.free[0]
  const act = (op: string, say: string) => runIntent({ op: 'evaluate', expr: `${op}(${r.store}${op === 'solve' ? ` = 0, ${v}` : ''})`, domain: 'algebra', say })
  return <article className="entry">
    {e.words && <p className="small dim">{e.words}{e.say && <> <span className="tag">{e.say}</span></>}</p>}
    <button className="entry-in" title="Edit this input" onClick={() => { field.current?.set(latexOf(e)); field.current?.focus() }}><Tex s={r.input.latex} block /></button>
    <div className="entry-out">
      {also && <span className="also"><Tex s={`${r.kind === 'relation' ? '' : swap ? '=' : '\\approx '}${also.latex}`} block /></span>}
      <strong className="big" style={{ fontWeight: 400 }}><Tex s={`${r.kind === 'definition' || r.kind === 'relation' ? '' : r.status === 'exact' && !swap ? '=' : '\\approx '}${big.latex}`} block /></strong>
    </div>
    {r.notes.map(n => <p key={n} className="small dim" style={{ textAlign: 'right' }}>{n}</p>)}
    <div className="entry-more">
      <span className={`tag ${r.status}`}>{r.status}</span>
      {(r.kind === 'expression' && r.free.every(x => 'xytzr'.includes(x) || x === 'theta')) || r.assign?.params || (r.kind === 'relation' && r.free.length) ? <button className="btn quiet s" onClick={() => showGraph({ items: [r.assign?.params ? r.input.text.replace(':=', '=') : r.kind === 'relation' ? r.input.text : r.store], three: r.free.length > 1 && r.kind !== 'relation' })}>Graph</button> : null}
      {one && <><button className="btn quiet s" onClick={() => act('solve', `Zeros in ${v}`)}>Find zeros</button><button className="btn quiet s" onClick={() => act('factor', 'Factor')}>Factor</button><button className="btn quiet s" onClick={() => act('expand', 'Expand')}>Expand</button><button className="btn quiet s" onClick={() => runIntent({ op: 'steps', expr: r.store, variable: v, say: 'Differentiate' })}>Differentiate</button><button className="btn quiet s" onClick={() => runIntent({ op: 'evaluate', expr: `integral(${r.store}, ${v})`, domain: 'calculus', say: 'Integrate' })}>Integrate</button></>}
      {r.kind === 'matrix' && <button className="btn quiet s" onClick={() => { const s = useStore.getState(), name = [...'CDEFGHJKL'].find(n => !(n in s.mats)) ?? 'C'; s.define({ ...r, assign: { name, params: null, text: r.store } }); s.set({ matrix: name, workspace: 'matrix', op: null }) }}>Open in workbench</button>}
      {e.graph && <button className="btn quiet s" onClick={() => showGraph(e.graph!)}>Show on graph</button>}
      {!!r.forms.length && <button className="btn quiet s" aria-expanded={open === 'forms'} onClick={() => setOpen(open === 'forms' ? null : 'forms')}>Other forms</button>}
      {!!e.steps?.length && <button className="btn quiet s" aria-expanded={open === 'steps'} onClick={() => setOpen(open === 'steps' ? null : 'steps')}>Steps</button>}
      <button className="btn quiet s" onClick={() => insert(r.kind === 'definition' ? r.assign!.name : fieldLatex(big.latex))}>Use</button>
      <IconBtn small n="notebook" label="Add to the notebook" onClick={() => void addBlock(ofEntry(e)).then(() => useStore.getState().say('Added to the notebook'))} />
      <IconBtn small n="copy" label="Copy the result as text" onClick={() => copy(swap ? r.approx!.text : r.main.text)} />
      <button className="btn quiet s" title="Copy as LaTeX" onClick={() => copy(big.latex.replace(/\\relax(?=\{)/g, ''))}>LaTeX</button>
      <IconBtn small n="x" label="Remove from history" onClick={() => useStore.setState(s => ({ history: s.history.filter(h => h.id !== e.id) }))} />
    </div>
    {open === 'forms' && <div className="forms">{r.forms.map(f => <Form key={f.label} label={f.label} f={f} />)}</div>}
    {open === 'steps' && <ol className="steps">{e.steps!.map((s, i) => <li key={i}><p className="small dim">{s.title}</p><Tex s={s.latex} block /></li>)}</ol>}
  </article>
}
const Form = ({ label, f }: { label: string; f: Shown }) => <><span className="small dim">{label}</span><Tex s={f.latex} block /><IconBtn small n="copy" label={`Copy ${label.toLowerCase()}`} onClick={() => copy(f.text)} /></>
const LINES = ['5_km + 300_m', '60_km/h -> _mi/h', 'sort({3, 1, 2})', "dsolve(y' = 2x y, y(0) = 3)"]
const TRY = ['derivative of x^2 sin x', 'integrate x e^x from 0 to 1', 'solve x^2 = 5x - 6', '360 in binary', 'convert 5 miles to km', '100 USD to PHP', 'plot sin x and cos x from -pi to pi', 'area between x^2 and x + 2', 'eigenvalues of A']
const Welcome = () => <div className="stack" style={{ padding: '8px 10px' }}>
  <h2 style={{ fontSize: 24 }}>Type it as you would write it, or say it in words.</h2>
  <p className="dim" style={{ maxWidth: '58ch' }}>Answers stay exact where they can, with the decimal beside them. Press the up arrow to bring back an earlier line.</p>
  <div className="row wrap">{TRY.map(t => <button key={t} className="btn s" onClick={() => ask(t)}>{t}</button>)}</div>
  <p className="dim">Units, lists and equations go on the same line:</p>
  <div className="row wrap">{LINES.map(t => <button key={t} className="btn s" onClick={() => calculate(t)}>{t}</button>)}</div>
  <p className="dim">New here? <button className="btn s" onClick={() => useStore.setState({ guide: 'UltraCalc' })}>Open the guide</button></p>
</div>
