import { useEffect, useRef } from 'react'
import type { CasAnswer, SolverId } from '../engine/cas'
import { calculate, copy, openSolver, showGraph, solve } from '../state/actions'
import { type CasField, fieldsIn, type Solver, solverOf, SOLVERS } from '../state/cas'
import { useStore } from '../state/store'
import { Icon, IconBtn, GuideLink, MathField, type MathHandle, Tex } from './bits'
import { Keyboard } from './GraphKeyboard'
import { Spin, stepKey } from './Spin'

const GROUPS = ['Equations', 'Algebra', 'Calculus', 'Differential equations'] as const
/** The Computer Algebra System: one page for every solver. */
export function Cas() {
  const id = useStore(s => s.form.cas), set = useStore(s => s.fill), solver = solverOf(id)
  return <div className="cas">
    <nav className="card cas-nav" aria-label="Solvers">
      {GROUPS.map(g => <section key={g}><h3>{g}</h3><div>{SOLVERS.filter(s => s.group === g).map(s => <button key={s.id} aria-current={s === solver ? 'page' : undefined} title={s.hint} onClick={() => set({ cas: s.id })}>{s.name}</button>)}</div></section>)}
    </nav>
    <Page key={solver.id} solver={solver} />
  </div>
}
const PLACEHOLDER: Partial<Record<CasField, string>> = { v: 'automatic', n: '1', c: 'y(0) = 1' }
/** Boxes that take a whole number, with their smallest and largest value. */
const WHOLE: Partial<Record<SolverId, [number, number]>> = { derivative: [1, 20], series: [0, 30] }
const SIDES = [['', 'both sides'], ['right', 'the right (+)'], ['left', 'the left (-)']] as const

function Page({ solver }: { solver: Solver }) {
  const form = useStore(s => s.form), fill = useStore(s => s.fill), last = useStore(s => s.cas), busy = useStore(s => s.busy), keyboard = useStore(s => s.keyboard), set = useStore(s => s.set)
  const id = solver.id, q = fieldsIn(form, id), active = useRef<MathHandle | null>(null), first = useRef<MathHandle | null>(null), shown = last?.id === id ? last : null
  // The answer comes into view, because the on-screen keyboard can push it off the page
  const out = useRef<HTMLDivElement>(null), seen = useRef(last)
  useEffect(() => { if (shown && !shown.busy && shown !== seen.current) out.current?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) }, [shown])
  const put = (k: CasField, v: string) => fill({ [`cas.${id}.${k}`]: v }), go = () => { if (!useStore.getState().busy) void solve(id) }
  const old = !!shown && shown.asked !== JSON.stringify(q)
  const math = (k: CasField, label: string, value: string, change: (v: string) => void, lead: boolean, key = k as string) => <MathLine key={key} label={label} value={value} onChange={change} onEnter={go} onActive={h => { active.current = h }} first={lead ? first : undefined} />
  const lines = (q.f ?? '').split('\n'), setLine = (i: number, v: string | null) => put('f', (v === null ? lines.filter((_, j) => j !== i) : lines.map((l, j) => (j === i ? v : l))).join('\n'))
  const whole = WHOLE[id], small = solver.fields.filter(([k]) => k !== 'f' && k !== 'g')
  return <section className="cas-page" aria-label="Computer Algebra System">
    <div className="card panel-body stack">
      <header className="row wrap"><div className="grow"><h2 className="cas-title">{solver.name}</h2><p className="dim">{solver.hint}</p></div>
        <a className="btn quiet s wide-only" href="#cas" target="_blank" rel="noopener" title="Open the Computer Algebra System in its own window or tab"><Icon n="window" size={15} />New window</a><GuideLink to="Computer Algebra System" /></header>
      <form className="stack" onSubmit={e => { e.preventDefault(); go() }}>
        {id === 'system' ? <div className="lab-group"><span className="small dim">Equations</span>{lines.map((l, i) => <div className="row" key={i}><div className="grow">{math('f', `Equation ${i + 1}`, l, v => setLine(i, v), i === 0, `f${i}`)}</div>{lines.length > 2 && <IconBtn small n="x" label={`Remove equation ${i + 1}`} onClick={() => setLine(i, null)} />}</div>)}
          {lines.length < 6 && <button type="button" className="btn quiet s add-line" onClick={() => put('f', [...lines, ''].join('\n'))}><Icon n="plus" size={15} />Add an equation</button>}</div>
          : solver.fields.filter(([k]) => k === 'f' || k === 'g').map(([k, label]) => <div className="lab-group" key={k}><span className="small dim" aria-hidden>{label}</span>{math(k, label, q[k] ?? '', v => put(k, v), k === 'f')}</div>)}
        {!!small.length && <div className="cas-small">{small.map(([k, label]) => k === 'a' || k === 'b' ? <div className="lab-group" key={k}><span className="small dim" aria-hidden>{label}</span>{math(k, label, q[k] ?? '', v => put(k, v), false)}</div>
          : k === 'n' && id === 'limit' ? <label className="lab" key={k}>{label}<select className="field" value={q.n ?? ''} onChange={e => put('n', e.target.value)}>{SIDES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
          : k === 'n' && whole ? <label className="lab" key={k}>{label}<Spin value={q.n ?? ''} onChange={v => put('n', v)} min={whole[0]} max={whole[1]}><input className="field" value={q.n ?? ''} placeholder={PLACEHOLDER.n} inputMode="numeric" autoComplete="off" onChange={e => put('n', e.target.value)} onKeyDown={e => stepKey(e, v => put('n', v), whole[0], whole[1])} /></Spin></label>
          : <label className={k === 'c' ? 'lab wide' : 'lab'} key={k}>{label}<input className="field" value={q[k] ?? ''} placeholder={id === 'system' ? 'automatic, or x, y' : PLACEHOLDER[k]} spellCheck={false} autoComplete="off" autoCapitalize="off" onChange={e => put(k, e.target.value)} /></label>)}</div>}
        {keyboard && <Keyboard three={false} enter={solver.button} press={f => { const h = active.current ?? first.current; if (h) f(h) }} onEnter={go} />}
        <div className="row wrap"><button className="btn main-btn" disabled={!!busy}>{solver.button}</button><button type="button" className="btn" aria-pressed={keyboard} onClick={() => set({ keyboard: !keyboard })}><Icon n="keyboard" size={17} />Keyboard</button></div>
      </form>
      <div className="row wrap cas-try"><span className="small dim">Examples</span>{solver.examples.map((x, i) => <button key={i} className="btn s" onClick={() => openSolver(id, x)}>{describe(x.f!)}{x.g && ` by ${x.g}`}{x.c && `, ${x.c}`}{id === 'limit' ? `, ${x.v ?? 'x'} → ${x.a === 'inf' ? '∞' : x.a}${x.n ? (x.n === 'right' ? '+' : '-') : ''}` : id === 'series' ? ` around ${x.a}` : x.a && x.b ? `, ${x.a} to ${x.b}` : id === 'substitute' ? `, ${x.v} = ${x.a}` : x.a && id === 'derivative' ? `, order ${x.n}, at ${x.a}` : ''}</button>)}</div>
    </div>
    <div aria-live="polite" className="cas-out" ref={out}>{shown && <Answer id={id} shown={shown} old={old} />}</div>
    {id === 'system' && <p className="small dim">To see the row operations for a linear system, enter it as matrices and solve A X = B in <a href="#matrix">Matrix</a>.</p>}
  </section>
}
const describe = (f: string) => f.split('\n').join(',  ')
function MathLine({ first, onActive, ...p }: { label: string; value: string; onChange: (v: string) => void; onEnter: () => void; onActive: (h: MathHandle | null) => void; first?: { current: MathHandle | null } }) {
  const own = useRef<MathHandle>(null)
  return <div className="math-in"><MathField {...p} handle={h => { own.current = h; if (first) first.current = h }} onFocus={() => onActive(own.current)} /></div>
}

const NEXT: [SolverId, string][] = [['simplify', 'Simplify'], ['factor', 'Factor'], ['expand', 'Expand'], ['derivative', 'Differentiate'], ['indefinite', 'Integrate']]
function Answer({ id, shown, old }: { id: SolverId; shown: { answer?: CasAnswer; error?: string; busy?: boolean }; old: boolean }) {
  const flip = useStore(s => s.decimalFirst), radians = useStore(s => s.settings.angle === 'rad'), a = shown.answer
  if (shown.busy) return <p className="card panel-body dim" aria-busy>Working on it…</p>
  if (shown.error) return <p className="card panel-body bad" role="alert">{shown.error}</p>
  if (!a) return null
  const r = a.result, big = flip && r.approx ? r.approx : r.main, also = flip && r.approx ? r.main : r.approx
  // In degrees, the stored answer already has its angles converted, so it is not offered as new input.
  const goOn = r.kind === 'expression' && (radians || !/sin|cos|tan|sec|csc|cot/.test(r.store))
  return <article className={`card panel-body stack cas-answer${old ? ' old' : ''}`} aria-label="Answer">
    {old && <p className="small warn">The input has changed since this answer. Select the button again.</p>}
    <div className="cas-asked dim"><Tex s={r.input.latex} block /></div>
    <div className="cas-big"><Tex s={big.latex === '\\left\\{\\right\\}' ? '\\text{No solution}' : big.latex} block /></div>
    {also && <div className="dim"><Tex s={`${also === r.approx ? '\\approx ' : '='}${also.latex}`} block /></div>}
    {!!a.parts.length && <dl className="cas-parts">{a.parts.map(p => <div key={p.label}><dt>{p.label}</dt><dd><Tex s={p.latex} block /></dd></div>)}</dl>}
    {r.notes.map(n => <p key={n} className="small dim">{n}</p>)}
    <div className="row wrap"><span className={`tag ${r.status}`}>{r.status}</span>{a.check && <span className={`small ${a.check.ok ? 'good' : 'bad'}`}>{a.check.ok ? '✓ ' : ''}{a.check.text}</span>}</div>
    {!!a.steps.length && <section><h3>Working</h3><ol className="steps numbered">{a.steps.map((s, i) => <li key={i}><p className="small dim">{s.title}</p><Tex s={s.latex} block /></li>)}</ol></section>}
    <div className="row wrap">
      {!!a.graph.length && <button className="btn s" onClick={() => showGraph({ items: a.graph, three: false })}><Icon n="graph" size={15} />Graph</button>}
      {a.expr && <button className="btn s" onClick={() => { useStore.getState().set({ workspace: 'calculator' }); void calculate(a.expr) }}><Icon n="calculator" size={15} />Send to UltraCalc</button>}
      <button className="btn quiet s" onClick={() => copy(big.text)}>Copy</button><button className="btn quiet s" onClick={() => copy(big.latex)}>LaTeX</button>
    </div>
    {goOn && <div className="row wrap"><span className="small dim">Continue with this answer</span>{NEXT.filter(([n]) => n !== id).map(([n, t]) => <button key={n} className="btn quiet s" onClick={() => openSolver(n, { f: r.store })}>{t}</button>)}</div>}
  </article>
}
