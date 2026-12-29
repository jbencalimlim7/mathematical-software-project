import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { ask, copy, openNumerical, openSolver, runMatrixOp } from '../state/actions'
import { cancelAll } from '../state/client'
import { type Workspace, useStore } from '../state/store'
import { DISTS } from '../engine/distributions'
import { AUTOMATA, BOXES, PAGES, plainText, SPACES, spaceOf, TESTS } from '../state/pages'
import { SOLVERS } from '../state/cas'
import { topicOf, TOPICS } from '../engine/numerical/topics'
import { PLANS } from '../engine/optimize/topics'
import { BENCHES } from '../engine/workbenches'
import { JOBS } from '../engine/graphs/algos'
import { OPS } from '../engine/linalg/index'
import { Icon, IconBtn } from './bits'
import { MenuBar } from './Menu'
import { FigureDialog } from './FigureDialog'
import { PageTools } from './PageTools'
import { Calculator } from './Calculator'
import { TOOLS } from './tools'
const Graph = lazy(() => import('./Graph').then(m => ({ default: m.Graph })))
const Guide = lazy(() => import('./Guide').then(m => ({ default: m.Guide })))
const Space = lazy(() => import('./Space').then(m => ({ default: m.Space })))
const Stats = lazy(() => import('./Stats').then(m => ({ default: m.Stats })))
const Home = lazy(() => import('./Home').then(m => ({ default: m.Home })))
const Features = lazy(() => import('./Features').then(m => ({ default: m.Features })))
const Cas = lazy(() => import('./Cas').then(m => ({ default: m.Cas })))
const Geometry = lazy(() => import('./Geometry').then(m => ({ default: m.Geometry })))
const Programs = lazy(() => import('./Programs').then(m => ({ default: m.Programs })))
const MathBox = lazy(() => import('./MathBox').then(m => ({ default: m.MathBox })))
const Optimize = lazy(() => import('./Numerical').then(m => ({ default: m.Optimize })))
const Numerical = lazy(() => import('./Numerical').then(m => ({ default: m.Numerical })))
const Bench = lazy(() => import('./Numerical').then(m => ({ default: m.BenchPage })))
const Charts = lazy(() => import('./Dataviz'))
const Networks = lazy(() => import('./Networks').then(m => ({ default: m.Networks })))
const Automata = lazy(() => import('./Automata').then(m => ({ default: m.Automata })))
const Notebook = lazy(() => import('./Notebook').then(m => ({ default: m.Notebook })))
const Matrix = lazy(() => import('./Matrix').then(m => ({ default: m.Matrix })))

const EXAMPLES: Record<Workspace, string> = {
  home: 'Ask in words: 15% of 240, plot sin x, solve x^2 = 5x - 6',
  features: 'Ask in words: 15% of 240, plot sin x, solve x^2 = 5x - 6',
  cas: 'Ask in words: solve x + y = 3 and x - y = 1, factor x^4 - 1, integrate x e^x',
  calculator: 'Ask in words: derivative of x^2 sin x, 15% of 240, solve x^2 = 5x - 6',
  graph: 'Ask in words: plot sin x from -pi to pi, area between x^2 and x + 2',
  graph3d: 'Ask in words: plot z = sin x cos y, draw the sphere x^2 + y^2 + z^2 = 9',
  stats: 'Ask in words: histogram of score, mean of hours, P(X < 70) if normal with mean 65 and sd 8',
  geometry: 'Ask in words, or build a figure below with the tools or typed commands',
  programs: 'Ask in words, or write a program below',
  mathbox: 'Ask in words: roll 2 dice 100 times, flip a coin 50 times',
  numerical: "Ask in words: newton's method for x^3 - 2x - 5 starting at 2, simpson's rule for e^(-x^2) from 0 to 1",
  optimize: 'Ask in words: maximize 3x + 5y subject to x <= 4, 2y <= 12, 3x + 2y <= 18',
  transforms: 'Ask in words: Laplace transform of t e^(-2t), inverse Laplace transform of 1/(s^2+4), transfer function of y\'\' + 3y\' + 2y = x',
  wavelets: 'Ask in words: wavelet transform of 4, 6, 10, 12, Hilbert transform of 1/(t^2+1), Mellin transform of e^(-x), cosine transform of 1, 2, 3, 4',
  control: 'Ask in words: Bode plot of 20/(s(s+1)(s+10)), step response of 5/(s^2+2s+5), root locus of 1/(s(s+2)(s+4)), PID for 2e^(-s)/(5s+1)',
  circuits: 'Ask in words: 100 ohm parallel to 200 ohm, impedance of 30 + 100 mH + 50 uF at 50 Hz, resonance of 1 mH and 1 uF, current at 12 V and 470 ohm',
  mechanics: 'Ask in words: resultant of 40 N at 30° and 60 N at 135°, torque of 7.5 kW at 1450 rpm, natural frequency of 10 kg and 4 kN/m, boiling point of water at 0.5 bar',
  civil: 'Ask in words: 6 m beam with 30 kN at 2 m and 5 kN/m, moment of inertia of a 100 x 200 mm rectangle, distance and bearing from 1000, 2000 to 1120, 2087',
  chemical: 'Ask in words: balance C3H8 + O2 -> CO2 + H2O, molar mass of H2SO4, pH of 0.1 M acetic acid, phase diagram of ethanol and water, flame temperature of methane',
  signals: 'Ask in words: Fourier transform of e^(-t) u(t), Fourier series of x^2 from -pi to pi, FFT of 1, 2, 3, 4',
  units: 'Ask in words: convert 100 km/h to m/s, 1/2 m v^2 with m = 3 kg and v = 4 m/s, is F = m a dimensionally consistent',
  bayes: 'Ask in words: credible interval for 18 of 25, Bayesian mean of 5.1, 4.9, 5.6, 5.8, Bayesian A/B test 120 of 1000 and 150 of 1000',
  statmodels: 'Ask in words: logistic regression, Kaplan-Meier, forecast 12, 15, 14, 18, 21, 20, 24, 27, 26, 31',
  learn: 'Ask in words: decision tree, cluster the irises, neural network, principal components',
  algorithms: 'Ask in words: sort 5, 2, 9, 1 with quicksort, edit distance between kitten and sitting, trace a program',
  logic: 'Ask in words: sudoku, 8 queens, SEND + MORE = MONEY, can a or b, not a and not b all be true',
  study: 'Ask in words: sample size for difference 5 and standard deviation 8, Holm correction of 0.01, 0.02, 0.04, assign 24 people to 3 groups',
  dynamics: 'Ask in words: bifurcation diagram of x(n+1) = r x (1 - x) for r from 2.8 to 4, Julia set of -0.8 + 0.156i, Lorenz attractor',
  uncertain: 'Ask in words: uncertainty of a b with a = 10 ± 0.5 and b ~ uniform(2, 3), Sobol indices of x y^2 with x ~ normal(1, 0.1), y ~ normal(2, 0.1)',
  pde2: 'Ask in words: Poisson equation on a disk with source 1, heat equation on a square, vibrations of an L-shaped drum',
  modeling: 'Ask in words: epidemic with R0 = 3 and 10 days sick, projectile at 20 m/s and 45 degrees, logistic growth with r = 0.5, K = 100, start 5',
  charts: 'Ask in words: bar chart of sales by city, line chart of temperature by month, pie chart of votes by party',
  numbers: 'Ask in words: factor 360360, is 2^61 - 1 prime, solve 3x = 4 mod 7, inverse of 17 mod 3120',
  networks: 'Ask in words: shortest path from A to F, graph with edges A-B: 4, B-C: 2, A-C: 9',
  discrete: 'Ask in words: solve a(n) = a(n-1) + a(n-2) with a(0) = 0, a(1) = 1, truth table of p -> q, arrangements of BANANA',
  shapes: 'Ask in words: convex hull of (0,0), (4,1), (2,5), (1,2), volume of a cone with radius 3 and height 4',
  complex: 'Ask in words: residues of e^z/(z^2 + 1), integrate 1/z around |z| = 1, domain coloring of (z^2 - 1)/(z^2 + 1)',
  tensors: 'Ask in words: laplacian of 1/r in spherical coordinates, principal stresses of [50, 30, 0; 30, -20, 0; 0, 0, 0]',
  abstract: 'Ask in words: study the group S4, factor x^8 + x + 1 modulo 2, homology of the torus',
  special: 'Ask in words: entropy of mississippi, net present value of -1000, 300, 420, 680 at 10%, is sin(3x) = 3sin(x) - 4sin(x)^3 an identity',
  automata: 'Ask in words: dfa for (a|b)*abb, does a*b accept aab',
  notebook: 'Ask in words, or put together your work below',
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
        {SPACES.filter(p => s.rail.includes(p.id)).map(({ id, name, title, key }) => <a key={id} href={`#${id}`} aria-current={s.workspace === id ? 'page' : undefined} title={key === undefined ? title : `${title} (Alt+${key})`}><Icon n={id} size={22} />{name}</a>)}
      </nav>
      <header className="top">
        <h1 className="name">UltraMath <small>by JB Calimlim</small></h1>
        <MenuBar />
        <Ask />
        {s.busy && <button className="btn" onClick={cancelAll}><Icon n="stop" size={14} />Stop</button>}
        <span className="spring" />
        <IconBtn n={s.theme === 'dark' ? 'sun' : 'moon'} label={`Switch to ${s.theme === 'dark' ? 'light' : 'dark'} mode`} onClick={() => s.set({ theme: s.theme === 'dark' ? 'light' : 'dark' })} />
        <IconBtn n="undo" label="Undo a change to variables, graphs, matrices or data" onClick={s.undo} disabled={!s.past.length} />
        <IconBtn n="redo" label="Redo" onClick={s.redo} disabled={!s.future.length} />
        <button className="btn" title="Angle unit. Click to change." onClick={() => s.setting({ angle: s.settings.angle === 'deg' ? 'rad' : s.settings.angle === 'rad' ? 'grad' : 'deg' })}><span className="sr">Angle unit: </span>{s.settings.angle.toUpperCase()}</button>
      </header>
      {s.workspace !== 'home' && s.workspace !== 'features' && <div className="title"><Icon n={s.workspace} size={20} /><h2>{spaceOf(s.workspace).title}</h2><span className="spring" />{s.workspace !== 'notebook' && <PageTools />}</div>}
      <main className="main"><Suspense fallback={<p className="empty">Loading…</p>}>{s.workspace === 'home' ? <Home /> : s.workspace === 'notebook' ? <Notebook /> : s.workspace === 'optimize' ? <Optimize /> : s.workspace === 'features' ? <Features /> : s.workspace === 'cas' ? <Cas /> : s.workspace === 'calculator' ? <Calculator /> : s.workspace === 'graph' ? <Graph /> : s.workspace === 'graph3d' ? <Space /> : s.workspace === 'stats' ? <Stats /> : s.workspace === 'geometry' ? <Geometry /> : s.workspace === 'programs' ? <Programs /> : s.workspace === 'mathbox' ? <MathBox /> : s.workspace === 'numerical' ? <Numerical /> : s.workspace === 'networks' ? <Networks /> : s.workspace === 'automata' ? <Automata /> : s.workspace === 'charts' ? <Charts /> : BENCHES.some(b => b.id === s.workspace) ? <Bench id={s.workspace} /> : <Matrix />}</Suspense></main>
      <FigureDialog />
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
interface Command { name: string; hint?: string; key?: string; run: () => void }
function Palette() {
  const [q, setQ] = useState(''), [at, setAt] = useState(0), set = useStore(s => s.set), list = useRef<HTMLUListElement>(null)
  const all = useMemo<Command[]>(() => {
    const S = useStore.getState, go = (p: Parameters<typeof set>[0]) => () => S().set(p)
    return [
      ...SPACES.map(s => ({ name: `Open ${s.title}`, key: s.key === undefined ? undefined : `Alt ${s.key}`, run: go({ workspace: s.id }) })),
      ...SOLVERS.map(q => ({ name: `Solver: ${q.name}`, hint: q.hint, run: () => openSolver(q.id) })),
      ...PLANS.map(t => ({ name: `Optimization: ${t.name}`, hint: t.hint, run: () => openNumerical(t.id) })),
      ...BENCHES.flatMap(b => b.list.map(t => ({ name: `${b.name}: ${t.name}`, hint: t.hint, run: () => openNumerical(t.id) }))),
      ...JOBS.map(j => ({ name: `Graph theory: ${j.name}`, hint: j.about, run: () => { S().fill({ 'net.job': j.id, 'net.side': 'ask' }); S().set({ workspace: 'networks' }) } })),
      ...TOPICS.map(t => ({ name: `Numerical: ${t.name}`, hint: t.hint, run: () => openNumerical(t.id) })),
      ...['roots', 'interpolate', 'optimum'].map(topicOf).flatMap(t => t.methods({}).map(m => ({ name: `${m.name} (${t.name.toLowerCase()})`, hint: m.about, run: () => { useStore.getState().fill({ [`num.${t.id}.method`]: m.id }); openNumerical(t.id) } }))),
      ...TOOLS.map(t => ({ name: `Tool: ${t.name}`, hint: t.hint, run: go({ workspace: 'calculator', tool: t.id }) })),
      { name: 'Open the guide', hint: 'How to use the app', key: '?', run: go({ guide: '' }) }, { name: 'Graph keyboard on or off', run: () => S().set({ workspace: S().workspace === 'graph3d' ? 'graph3d' : 'graph', keyboard: !S().keyboard }) },
      { name: 'Ask in words', key: '/', run: () => setTimeout(() => document.getElementById('ask')?.focus()) },
      { name: 'Use degrees', run: () => S().setting({ angle: 'deg' }) }, { name: 'Use radians', run: () => S().setting({ angle: 'rad' }) }, { name: 'Use gradians', run: () => S().setting({ angle: 'grad' }) },
      { name: 'Dark theme', run: go({ theme: 'dark' }) }, { name: 'Light theme', run: go({ theme: 'light' }) },
      ...PAGES.map(p => ({ name: `Statistics: ${p.name}`, hint: p.hint, run: () => { S().fill({ tab: p.id }); S().set({ workspace: 'stats' }) } })), ...TESTS.map(t => ({ name: `Test: ${t.name}`, hint: t.q, run: () => { S().fill({ tab: 'tests', test: t.id }); S().set({ workspace: 'stats' }) } })),
      ...Object.values(DISTS).map(d => ({ name: `Distribution: ${d.name}`, hint: d.use, run: () => { S().fill({ tab: 'dist', dist: d.id }); S().set({ workspace: 'stats' }) } })),
      ...BOXES.map(b => ({ name: `Math Box: ${b.name}`, hint: b.hint, run: () => { S().fill({ box: b.id }); S().set({ workspace: 'mathbox' }) } })),
      ...AUTOMATA.map(a => ({ name: `Automata: ${a.name}`, hint: a.hint, run: () => { S().fill({ 'auto.tab': a.id }); S().set({ workspace: 'automata' }) } })),
      { name: 'Undo', key: 'Ctrl Z', run: () => S().undo() }, { name: 'Redo', key: 'Ctrl Y', run: () => S().redo() },
      { name: 'Copy last answer', run: () => copy(S().ans) }, { name: 'Clear history', run: () => { S().set({ history: [] }); S().say('History cleared') } },
      ...OPS.map(o => ({ name: `Matrix: ${o.label}`, hint: o.hint, run: () => { S().set({ workspace: 'matrix' }); if (o.needs !== 'Ak') void runMatrixOp(o.id) } })),
    ]
  }, [set])
  const words = plainText(q).split(/\s+/).filter(Boolean), hits = all.filter(c => words.every(w => plainText(`${c.name} ${c.hint ?? ''}`).includes(w))).slice(0, 60)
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
