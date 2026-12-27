import { useEffect, useState } from 'react'
import { ask, calculate } from '../state/actions'
import { compute } from '../state/client'
import { SOLVERS } from '../state/cas'
import { spaceOf } from '../state/pages'
import { useStore, type Workspace } from '../state/store'
import { emptyScope, type Result } from '../engine/evaluate'
import { FUNCTIONS } from '../engine/functions'
import { Icon, Tex } from './bits'

const ULTRACALC: [string, string][] = [
  ['Textbook input', 'Fractions, roots, powers, integrals and sums look as they do on paper. The result appears while you type.'],
  ['Exact answers', 'Fractions, roots, π and e stay exact, with the decimal beside them. Show up to 200 digits.'],
  ['Three layers of keys', '2nd and 3rd turn the function keys into inverse and hyperbolic functions, logarithms, gcd, lcm, solve and more.'],
  ['A large function library', `${Math.floor(Object.keys(FUNCTIONS).length / 10) * 10}+ functions for trigonometry, logarithms, whole numbers, complex numbers, probability, vectors and matrices.`],
  ['Algebra and calculus', 'Solve, factor, expand, differentiate, integrate, and add up sums and products on the same line.'],
  ['Complex numbers', 'Work with a + bi or r∠θ, and see the modulus, the argument and the exponential form.'],
  ['Memory and history', 'Ans, M+, M−, your own variables and functions. Bring back any earlier line and change it.'],
  ['Your number format', 'Degrees, radians or gradians. Norm, Fix, Sci or Eng.'],
]
const OTHERS: { id: Workspace; points: string[]; try?: string }[] = [
  { id: 'cas', points: [`${SOLVERS.length} solvers for equations, algebra and calculus`, 'Exact answers where possible, most with their working', 'Series, multiple integrals, vector calculus and phase portraits', 'Most answers are checked by a second method'], try: 'factor x^4 - 1' },
  { id: 'graph', points: ['Functions, equations, inequalities, polar and parametric curves', 'Sliders, animation and tracing', 'Intercepts, extrema, asymptotes, tangents and areas', 'Export to PNG, SVG and PDF'], try: 'plot sin x and cos x from -pi to pi' },
  { id: 'graph3d', points: ['Cartesian, cylindrical, spherical and parametric surfaces', 'Tangent planes, gradients and critical points', 'Volume, surface area, arc length and curvature', 'Cut a surface and study the cut in 2D'], try: 'plot z = sin(x) cos(y)' },
  { id: 'matrix', points: ['Exact, symbolic and complex entries, up to 50 × 50', 'Inverse, determinant, rank and eigenvalues', 'LU, QR, SVD, Cholesky, Jordan and other decompositions', 'Solve A X = B with every row operation shown'], try: 'eigenvalues of A' },
  { id: 'stats', points: ['Averages, spread, histograms and box plots', 'Regression with several inputs, and logistic and sine curves', 'Ten tests, each with an answer in plain words', 'Twelve distributions, counting and Bayes’ theorem'], try: 'histogram of score' },
  { id: 'numerical', points: ['Roots, interpolation, derivatives, integrals and optimisation', 'Ordinary and partial differential equations on a grid', 'Errors and convergence charts that show how good a result is', 'All methods side by side on your own question'], try: "newton's method for x^3 - 2x - 5 starting at 2" },
  { id: 'geometry', points: ['Points, lines, circles, polygons and angles', 'Midpoints, perpendiculars, parallels, bisectors and tangents', 'Reflect, rotate, translate, enlarge, and draw a locus', 'Ready-made figures, from Pythagoras to an ellipse'] },
  { id: 'programs', points: ['Loops, conditions, lists and your own functions', 'A language guide beside the editor, with code to try', 'Exact numbers, and every function of the calculator', 'Print results, draw points and send graphs to 2D Graph'] },
  { id: 'automata', points: ['Draw finite automata, pushdown automata and Turing machines', 'Run a word step by step, with every branch in view', 'Regular expressions and grammars, turned into machines', 'Minimized automata, parse trees, and files from JFLAP'], try: 'dfa for (a|b)*abb' },
  { id: 'mathbox', points: ['Roll dice and toss coins up to 100 000 times', 'Compare what happens with the exact chances', 'Show inequalities on a number line', 'Unit circle, half circle and clock', 'Sequences and recursion, with a cobweb'], try: 'roll 2 dice 500 times' },
]
const LIVE = ['integral(x*e^x, x, 0, 1)', 'solve(x^2 = 5x - 6, x)', 'sqrt(8) + sqrt(18)', 'diff(x^2*sin(x), x)']
const WORDS = ['what is 15% of 240', 'derivative of x^2 sin x', 'solve x + y = 3 and x - y = 1', 'area between x^2 and x + 2', 'convert 5 miles to km']
const Open = ({ id, main }: { id: Workspace; main?: boolean }) => <a className={`btn${main ? ' main-btn' : ''}`} href={`#${id}`}>Open {spaceOf(id).name}</a>

export function Home() {
  const set = useStore(s => s.set)
  return <div className="home"><div className="home-in">
    <section className="hero" aria-labelledby="hero"><div className="stack">
      <h2 id="hero">One place for all your mathematics</h2>
      <p>A scientific calculator, a computer algebra system, 2D and 3D graphs, a matrix workbench, statistics, geometry, programs and automata. Type mathematics as in a textbook, or ask in words.</p>
      <div className="row wrap"><Open id="calculator" main /><a className="btn" href="#features">See all features</a><button className="btn quiet" onClick={() => set({ guide: 'Start here' })}><Icon n="help" size={17} />Read the guide</button></div>
    </div><Live /></section>

    <section className="card feature" aria-labelledby="f-calc">
      <header><Icon n="calculator" size={30} /><div className="grow"><h2 id="f-calc">UltraCalc</h2><p className="dim">The base calculator. It has the tools of a Casio fx-991, on a line that understands algebra and calculus.</p></div><Open id="calculator" main /></header>
      <ul className="points">{ULTRACALC.map(([t, d]) => <li key={t}><h3>{t}</h3><p>{d}</p></li>)}</ul>
    </section>

    <div className="others">{OTHERS.map(o => { const s = spaceOf(o.id); return <section key={o.id} className="card feature" aria-label={s.title}>
      <header><Icon n={o.id} size={26} /><div className="grow"><h2>{s.title}</h2><p className="dim">{s.about}</p></div></header>
      <ul>{o.points.map(p => <li key={p}>{p}</li>)}</ul>
      <div className="row wrap"><Open id={o.id} />{o.try && <button className="btn quiet s" onClick={() => ask(o.try!)}>Try: {o.try}</button>}</div>
    </section> })}</div>

    <section className="together" aria-label="How the parts work together">
      <div><h2>Ask in words</h2><p>Use the bar at the top of any page. The app shows how it understood you, and it says so when it does not.</p><div className="row wrap">{WORDS.map(w => <button key={w} className="btn s" onClick={() => ask(w)}>{w}</button>)}</div></div>
      <div><h2>One shared memory</h2><p>A number, function, matrix or column of data that you store in one part works in all the others.</p></div>
      <div><h2>Your work stays with you</h2><p>Everything is calculated on your device and saved in this browser. Words are read by fixed rules, not by an AI service.</p></div>
    </section>
  </div></div>
}
/** Examples that the engine works out when the page opens. */
function Live() {
  const [r, setR] = useState<(Result | null)[]>(LIVE.map(() => null))
  useEffect(() => { let on = true; LIVE.forEach((src, i) => compute({ t: 'eval', src, scope: emptyScope() }, 'graph').then(v => { if (on) setR(o => o.map((x, j) => (j === i ? v : x))) }, () => {})); return () => { on = false } }, [])
  return <div className="card live"><p className="small dim">Worked out by the engine just now. Select one to open it in UltraCalc.</p>
    {LIVE.map((src, i) => <button key={src} onClick={() => { useStore.getState().set({ workspace: 'calculator' }); void calculate(src) }}>{r[i] ? <><Tex s={r[i].input.latex.replace(/\\operatorname\{solve\}\\left\((.*),\\,x\\right\)$/, '$1')} /><span className="is"><Tex s={`${r[i].kind === 'list' ? '' : '='}${r[i].main.latex}`} /></span></> : <span className="dim">…</span>}</button>)}
  </div>
}
