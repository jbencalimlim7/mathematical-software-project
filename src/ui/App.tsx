import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { ask, copy, openSolver, runMatrixOp } from '../state/actions'
import { cancelAll } from '../state/client'
import { type Workspace, useStore } from '../state/store'
import { DISTS } from '../engine/distributions'
import { BOXES, PAGES, SPACES, TESTS } from '../state/pages'
import { SOLVERS } from '../state/cas'
import { OPS } from '../engine/linalg/index'
import { Icon, IconBtn, Seg } from './bits'
import { Spin } from './Spin'
import { Calculator } from './Calculator'
import { TOOLS } from './tools'
const Graph = lazy(() => import('./Graph').then(m => ({ default: m.Graph })))
const Guide = lazy(() => import('./Guide').then(m => ({ default: m.Guide })))
const Space = lazy(() => import('./Space').then(m => ({ default: m.Space })))
const Stats = lazy(() => import('./Stats').then(m => ({ default: m.Stats })))
const Home = lazy(() => import('./Home').then(m => ({ default: m.Home })))
const Cas = lazy(() => import('./Cas').then(m => ({ default: m.Cas })))
const Geometry = lazy(() => import('./Geometry').then(m => ({ default: m.Geometry })))
const Programs = lazy(() => import('./Programs').then(m => ({ default: m.Programs })))
const MathBox = lazy(() => import('./MathBox').then(m => ({ default: m.MathBox })))
const Matrix = lazy(() => import('./Matrix').then(m => ({ default: m.Matrix })))

const spaceOf = (id: Workspace) => SPACES.find(s => s.id === id)!
const EXAMPLES: Record<Workspace, string> = {
  home: 'Ask in words: 15% of 240, plot sin x, solve x^2 = 5x - 6',
  cas: 'Ask in words: solve x + y = 3 and x - y = 1, factor x^4 - 1, integrate x e^x',
  calculator: 'Ask in words: derivative of x^2 sin x, 15% of 240, solve x^2 = 5x - 6',
  graph: 'Ask in words: plot sin x from -pi to pi, area between x^2 and x + 2',
  graph3d: 'Ask in words: plot z = sin x cos y, draw the sphere x^2 + y^2 + z^2 = 9',
  stats: 'Ask in words: histogram of score, mean of hours, P(X < 70) if normal with mean 65 and sd 8',
  geometry: 'Ask in words, or build a figure below with the tools or typed commands',
  programs: 'Ask in words, or write a program below',
  mathbox: 'Ask in words: roll 2 dice 100 times, flip a coin 50 times',
  matrix: 'Ask in words: determinant of A, solve A X = B, eigenvalues of A',
}
export function App() {
  const s = useStore()
  useEffect(() => { document.documentElement.dataset.theme = s.theme }, [s.theme])
  useEffect(() => { document.title = s.workspace === 'home' ? 'UltraMath by JB Calimlim' : `${spaceOf(s.workspace).title} | UltraMath by JB Calimlim` }, [s.workspace])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement, typing = /^(INPUT|TEXTAREA|SELECT|MATH-FIELD)$/.test(t.tagName), mod = e.ctrlKey || e.metaKey, st = useStore.getState()
      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); st.set({ palette: !st.palette }) }
      else if (e.altKey && /^[0-9]$/.test(e.key)) { e.preventDefault(); st.set({ workspace: SPACES.find(s => s.key === +e.key)!.id }) }
      else if (!typing && mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) st.redo(); else st.undo() }
      else if (!typing && mod && e.key.toLowerCase() === 'y') { e.preventDefault(); st.redo() }
      else if (!typing && e.key === '/') { e.preventDefault(); document.getElementById('ask')?.focus() }
      else if (!typing && e.key === '?') { e.preventDefault(); st.set({ guide: spaceOf(st.workspace).guide }) }
      else if (e.key === 'Escape' && st.busy) cancelAll()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  useEffect(() => { document.querySelector('.rail [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [s.workspace])
  useEffect(() => { if (!s.toast) return; const t = setTimeout(() => useStore.getState().set({ toast: null }), s.toast.bad ? 7000 : 2600); return () => clearTimeout(t) }, [s.toast])
  return (
    <div className="app">
      <div className="backdrop" aria-hidden><i /><i /></div>
      <nav className="rail" aria-label="Workspaces">
        <svg className="brand" viewBox="0 0 40 40" aria-hidden><rect width="40" height="40" rx="11" fill="var(--raised)" /><path d="M7 27C14 27 14 11 20 11s6 16 13 16" fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" /><circle cx="20" cy="11" r="3" fill="var(--accent2)" /></svg>
        {SPACES.map(({ id, name, title, key }) => <a key={id} href={`#${id}`} aria-current={s.workspace === id ? 'page' : undefined} title={`${title} (Alt+${key})`}><Icon n={id} size={22} />{name}</a>)}
        <button className="end" onClick={() => s.set({ theme: s.theme === 'dark' ? 'light' : 'dark' })} aria-label={`Switch to the ${s.theme === 'dark' ? 'light' : 'dark'} theme`}><Icon n={s.theme === 'dark' ? 'sun' : 'moon'} size={20} />{s.theme === 'dark' ? 'Light' : 'Dark'}</button>
      </nav>
      <header className="top">
        <h1 className="name">UltraMath <small>by JB Calimlim</small></h1>
        <Ask />
        {s.busy && <button className="btn" onClick={cancelAll}><Icon n="stop" size={14} />Stop</button>}
        <span className="spring" />
        <IconBtn n="undo" label="Undo a change to variables, graphs, matrices or data" onClick={s.undo} disabled={!s.past.length} />
        <IconBtn n="redo" label="Redo" onClick={s.redo} disabled={!s.future.length} />
        <button className="btn" title="Angle unit. Click to change." onClick={() => s.setting({ angle: s.settings.angle === 'deg' ? 'rad' : s.settings.angle === 'rad' ? 'grad' : 'deg' })}><span className="sr">Angle unit: </span>{s.settings.angle.toUpperCase()}</button>
        <Settings />
        <IconBtn n="help" label="Guide: how to use the app (?)" onClick={() => s.set({ guide: spaceOf(s.workspace).guide })} />
        <button className="btn quiet" onClick={() => s.set({ palette: true })}><Icon n="search" size={16} /><span className="hide-s">Commands</span><kbd className="hide-s">Ctrl K</kbd></button>
      </header>
      <main className="main"><Suspense fallback={<p className="empty">Loading…</p>}>{s.workspace === 'home' ? <Home /> : s.workspace === 'cas' ? <Cas /> : s.workspace === 'calculator' ? <Calculator /> : s.workspace === 'graph' ? <Graph /> : s.workspace === 'graph3d' ? <Space /> : s.workspace === 'stats' ? <Stats /> : s.workspace === 'geometry' ? <Geometry /> : s.workspace === 'programs' ? <Programs /> : s.workspace === 'mathbox' ? <MathBox /> : <Matrix />}</Suspense></main>
      {s.palette && <Palette />}
      {s.guide !== null && <Suspense><Guide /></Suspense>}
      <div role="status" aria-live="polite">{s.toast && <div key={s.toast.key} className={`toast${s.toast.bad ? ' bad' : ''}`}>{s.toast.text}</div>}</div>
    </div>
  )
}
function Ask() {
  const [text, setText] = useState(''), space = useStore(s => s.workspace), busy = useStore(s => s.busy), past = useRef<string[]>([]), at = useRef(0)
  const go = async () => { const t = text.trim(); if (!t) return; past.current.push(t); at.current = past.current.length; if (await ask(t)) setText('') }
  return <form className="ask" role="search" aria-label="Ask in words" onSubmit={e => { e.preventDefault(); void go() }}>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent2)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 5h16v11H9l-5 4z" /><path d="M8 9h8M8 12h5" /></svg>
    <input id="ask" value={text} onChange={e => setText(e.target.value)} placeholder={EXAMPLES[space]} aria-label="Ask in words" autoComplete="off" spellCheck={false}
      onKeyDown={e => { const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (d && past.current.length) { e.preventDefault(); at.current = Math.max(0, Math.min(past.current.length, at.current + d)); setText(past.current[at.current] ?? '') } }} />
    <button className="btn main-btn icon" aria-label="Run" disabled={!!busy || !text.trim()}><Icon n="go" size={16} /></button>
  </form>
}
function Settings() {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null), { settings: v, setting, theme, set } = useStore()
  useEffect(() => { if (!open) return; const f = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false) }; addEventListener('pointerdown', f); addEventListener('keydown', f); return () => { removeEventListener('pointerdown', f); removeEventListener('keydown', f) } }, [open])
  return <div ref={box} style={{ position: 'relative' }}>
    <IconBtn n="gear" label="Settings: number format and theme" onClick={() => setOpen(!open)} aria-expanded={open} />
    {open && <div className="pop stack" style={{ right: 0, top: 42, width: 300 }} role="dialog" aria-label="Settings">
      <div className="lab small dim">Decimal notation<Seg label="Decimal notation" value={v.notation} onChange={notation => setting({ notation })} options={[['norm', 'Norm'], ['fix', 'Fix'], ['sci', 'Sci'], ['eng', 'Eng']]} /></div>
      {(v.notation === 'fix' || v.notation === 'sci') && <label className="lab">{v.notation === 'fix' ? 'Decimal places' : 'Significant digits'}<Spin value={String(v.places)} min={v.notation === 'fix' ? 0 : 1} max={50} onChange={t => setting({ places: +t })}><input className="field" type="number" min={v.notation === 'fix' ? 0 : 1} max={50} value={v.places} onChange={e => setting({ places: Math.max(0, Math.min(50, +e.target.value || 0)) })} /></Spin></label>}
      <label className="lab">Digits shown (up to 200)<Spin value={String(v.digits)} min={3} max={200} onChange={t => setting({ digits: +t })}><input className="field" type="number" min={3} max={200} value={v.digits} onChange={e => setting({ digits: Math.max(1, Math.min(200, Math.round(+e.target.value) || 12)) })} /></Spin></label>
      <div className="lab small dim">Complex numbers<Seg label="Complex numbers" value={v.complexForm} onChange={complexForm => setting({ complexForm })} options={[['rect', 'a + bi'], ['polar', 'r∠θ']]} /></div>
      <div className="lab small dim">Theme<Seg label="Theme" value={theme} onChange={theme => set({ theme })} options={[['dark', 'Dark'], ['light', 'Light']]} /></div>
    </div>}
  </div>
}
interface Command { name: string; hint?: string; key?: string; run: () => void }
function Palette() {
  const [q, setQ] = useState(''), [at, setAt] = useState(0), set = useStore(s => s.set), list = useRef<HTMLUListElement>(null)
  const all = useMemo<Command[]>(() => {
    const S = useStore.getState, go = (p: Parameters<typeof set>[0]) => () => S().set(p)
    return [
      ...SPACES.map(s => ({ name: `Open ${s.title}`, key: `Alt ${s.key}`, run: go({ workspace: s.id }) })),
      ...SOLVERS.map(q => ({ name: `Solver: ${q.name}`, hint: q.hint, run: () => openSolver(q.id) })),
      ...TOOLS.map(t => ({ name: `Tool: ${t.name}`, hint: t.hint, run: go({ workspace: 'calculator', tool: t.id }) })),
      { name: 'Open the guide', hint: 'How to use the app', key: '?', run: go({ guide: '' }) }, { name: 'Graph keyboard on or off', run: () => S().set({ workspace: S().workspace === 'graph3d' ? 'graph3d' : 'graph', keyboard: !S().keyboard }) },
      { name: 'Ask in words', key: '/', run: () => setTimeout(() => document.getElementById('ask')?.focus()) },
      { name: 'Use degrees', run: () => S().setting({ angle: 'deg' }) }, { name: 'Use radians', run: () => S().setting({ angle: 'rad' }) }, { name: 'Use gradians', run: () => S().setting({ angle: 'grad' }) },
      { name: 'Dark theme', run: go({ theme: 'dark' }) }, { name: 'Light theme', run: go({ theme: 'light' }) },
      ...PAGES.map(p => ({ name: `Statistics: ${p.name}`, hint: p.hint, run: () => { S().fill({ tab: p.id }); S().set({ workspace: 'stats' }) } })), ...TESTS.map(t => ({ name: `Test: ${t.name}`, hint: t.q, run: () => { S().fill({ tab: 'tests', test: t.id }); S().set({ workspace: 'stats' }) } })),
      ...Object.values(DISTS).map(d => ({ name: `Distribution: ${d.name}`, hint: d.use, run: () => { S().fill({ tab: 'dist', dist: d.id }); S().set({ workspace: 'stats' }) } })),
      ...BOXES.map(b => ({ name: `Math Box: ${b.name}`, hint: b.hint, run: () => { S().fill({ box: b.id }); S().set({ workspace: 'mathbox' }) } })),
      { name: 'Undo', key: 'Ctrl Z', run: () => S().undo() }, { name: 'Redo', key: 'Ctrl Y', run: () => S().redo() },
      { name: 'Copy last answer', run: () => copy(S().ans) }, { name: 'Clear history', run: () => { S().set({ history: [] }); S().say('History cleared') } },
      ...OPS.map(o => ({ name: `Matrix: ${o.label}`, hint: o.hint, run: () => { S().set({ workspace: 'matrix' }); if (o.needs !== 'Ak') void runMatrixOp(o.id) } })),
    ]
  }, [set])
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), hits = all.filter(c => words.every(w => `${c.name} ${c.hint ?? ''}`.toLowerCase().includes(w))).slice(0, 60)
  const run = (c?: Command) => { set({ palette: false }); if (c) c.run(); else if (q.trim()) void ask(q) }
  useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }) }, [at])
  return <div className="veil" onPointerDown={e => { if (e.target === e.currentTarget) set({ palette: false }) }}>
    <div className="palette" role="dialog" aria-modal aria-label="Commands">
      <input autoFocus role="combobox" aria-expanded aria-controls="cmds" aria-activedescendant={hits[at] ? `cmd${at}` : undefined} value={q} placeholder="Search commands, tools and matrix operations" aria-label="Search commands" onChange={e => { setQ(e.target.value); setAt(0) }}
        onKeyDown={e => { if (e.key === 'Escape') set({ palette: false }); if (e.key === 'Tab') e.preventDefault(); if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(hits.length - 1, at + 1)) } if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(0, at - 1)) } if (e.key === 'Enter') { e.preventDefault(); run(hits[at]) } }} />
      <ul id="cmds" role="listbox" ref={list}>
        {hits.map((c, i) => <li key={c.name} id={`cmd${i}`} role="option" aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={() => run(c)}><span>{c.name}</span><span className="dim small grow">{c.hint}</span>{c.key && <kbd>{c.key}</kbd>}</li>)}
        {!hits.length && <li onClick={() => run()}>Press Enter to ask “{q}”</li>}
      </ul>
    </div>
  </div>
}
