import { type CSSProperties, useEffect, useState } from 'react'
import { ask, calculate, openNumerical } from '../state/actions'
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
interface Tile { id: Workspace; name?: string; about?: string; /** Opens a part of the feature instead of the whole. */ go?: () => void; try?: string }
const S = useStore.getState
/** The feature cards, in groups. A card opens a whole feature, or one part of it. */
const CARDS: { name: string; about: string; list: Tile[] }[] = [
  { name: 'Calculate and solve', about: 'Exact answers, most with their working.', list: [
    { id: 'cas', about: `${SOLVERS.length} solvers for equations, algebra, calculus and differential equations.`, try: 'factor x^4 - 1' },
    { id: 'matrix', about: 'Inverse, determinant, eigenvalues and decompositions, up to 50 × 50, with every row operation.', try: 'eigenvalues of A' },
    { id: 'numerical', about: 'Roots, interpolation, integrals, minima and differential equations by the classic methods, with the error of every step.', try: "newton's method for x^3 - 2x - 5 starting at 2" },
    { id: 'notebook', about: 'Text, formulas, data, graphs and the answers of every page on one page. Change a number, and what depends on it is worked out again. Export as LaTeX, PDF, Python or R.' },
  ] },
  { name: 'Draw', about: 'Graphs and figures that you can move, measure and export.', list: [
    { id: 'graph', about: 'Functions, inequalities, polar and parametric curves, with sliders, tracing and areas.', try: 'plot sin x and cos x from -pi to pi' },
    { id: 'graph3d', about: 'Surfaces, curves and vectors, with tangent planes, volumes and cuts.', try: 'plot z = sin(x) cos(y)' },
    { id: 'geometry', about: 'Points, lines, circles and polygons that keep their rules when you drag them.' },
  ] },
  { name: 'Data and chance', about: 'Results in plain words, from a table that you type or import.', list: [
    { id: 'stats', about: 'Averages, spread, charts, ten tests and twelve distributions.', try: 'histogram of score' },
    { id: 'stats', name: 'Curve fitting', about: 'Thirteen shapes or your own formula, robust and weighted fits, ridge and lasso, and a fair comparison of all shapes.', go: () => { S().fill({ tab: 'fit' }); S().set({ workspace: 'stats' }) }, try: 'compare linear and nonlinear regression' },
    { id: 'statmodels', about: 'Logistic and Poisson regression, mixed effects for groups, survival curves and the Cox model, and time series with forecasts.', try: 'forecast 12, 15, 14, 18, 21, 20, 24, 27, 26, 31' },
    { id: 'learn', about: 'Trees, forests, neighbors, neural networks and more, tested on rows that they have not seen. Find groups in data, and see the borders between classes.', try: 'compare classifiers' },
    { id: 'study', about: 'How many values you need, how large an effect is, rank tests, Tukey, corrections for many tests, bootstrap and permutation, and random plans.', try: 'sample size for difference 5 and standard deviation 8' },
    { id: 'bayes', about: 'What your data say about shares, averages, rates and lines, with priors and credible intervals. Write your own model and let MCMC solve it.', try: 'credible interval for 18 of 25' },
    { id: 'uncertain', about: 'Send inputs that are not known exactly through a formula or a model, see the spread, and find out which input matters most.', try: 'uncertainty of a b with a = 10 ± 0.5, b ~ uniform(2, 3)' },
    { id: 'charts', about: 'Import or type a table and draw bars, lines, areas, bubbles, shares, heat maps and more. Every chart can be saved as a picture.', try: 'bar chart of score' },
    { id: 'mathbox', about: 'Dice, coins, a number line, the unit circle and sequences.', try: 'roll 2 dice 500 times' },
  ] },
  { name: 'Engineering', about: 'Units, signals, transforms, control, electric circuits, mechanics and structures, for physics and engineering.', list: [
    { id: 'units', about: 'Convert more than 150 units with every prefix, calculate and solve with units, and check that an equation fits. Numbers keep their units on the way.', try: 'convert 32 psi to kPa' },
    { id: 'signals', about: 'Exact Fourier transforms and series, spectra with the FFT, spectrograms, convolution, digital filters and sampling, with a chart for every result.', try: 'Fourier transform of e^(-t) u(t)' },
    { id: 'transforms', about: 'Laplace and Z-transforms and their inverses with regions of convergence, differential and difference equations, transfer functions, poles and zeros.', try: 'Laplace transform of t e^(-2t)' },
    { id: 'wavelets', about: 'Split signals and pictures by scale, remove noise, compress, find jumps, and see frequencies over time. With Hilbert, Mellin, Hankel, Radon, cosine and Walsh transforms.', try: 'Hilbert transform of 1/(t^2+1)' },
    { id: 'control', about: 'Build block diagrams, test stability, and see step answers, Bode, Nyquist and root locus plots. Tune PID, lead and lag, state feedback and digital controllers, and try predictive control and Kalman filters.', try: 'Bode plot of 20/(s(s+1)(s+10))' },
    { id: 'circuits', about: 'Write a circuit as a list of parts and get its drawing, voltages, currents and simulation in time. Also Ohm’s law, phasors, power, Thevenin, resonance, three phases, transformers, transistors and amplifiers.', try: 'impedance of 30 + 100 mH + 50 uF at 50 Hz' },
    { id: 'mechanics', about: 'Forces and free bodies, friction, energy, motion, gears, vibration, stress, torsion, heat, gases, engines, steam and pipes, with drawings and steps. Values take units, such as 20 kN or 3 bar.', try: 'torque of 7.5 kW at 1450 rpm' },
    { id: 'civil', about: 'Write a beam, truss or frame as a list and get its drawing, reactions, diagrams and deflection. Also sections, columns, surveying, cut and fill, and water in channels.', try: '6 m beam with 30 kN at 2 m and 5 kN/m' },
    { id: 'chemical', about: 'Balance reactions, find yields and pH, size reactors, and follow reactions in time. Write a plant as a list of streams with recycle and purge. Also phase diagrams, distillation, drying and diffusion.', try: 'balance C3H8 + O2 -> CO2 + H2O' },
  ] },
  { name: 'Advanced mathematics and programs', about: 'Workbenches for planning, theory and your own methods.', list: [
    { id: 'modeling', about: 'Growth, motion, springs, epidemics, species, tanks, medicine and waiting lines, or your own equations. Move a slider and watch the answer change.', try: 'epidemic with R0 = 3 and 10 days sick' },
    { id: 'dynamics', about: 'Bifurcation diagrams, Lyapunov exponents, Poincaré sections, basins of attraction, fractals, and paths in space that you can turn.', try: 'bifurcation diagram of x(n+1) = r x (1 - x) for r from 2.8 to 4' },
    { id: 'pde2', about: 'Draw a shape, set its edges, and solve heat, waves, diffusion, slow flow or your own equations on it. The answer moves in time and comes with its error.', try: 'Poisson equation on an L shape with source 1' },
    { id: 'optimize', name: 'Linear programming', about: 'The best value under straight limits, with the region, every tableau and shadow prices.', go: () => openNumerical('linear'), try: 'maximize 3x + 5y subject to x <= 4, 2y <= 12, 3x + 2y <= 18' },
    { id: 'optimize', name: 'Whole-number programming', about: 'Whole numbers and yes-or-no choices, solved by branch and bound.', go: () => openNumerical('integer'), try: 'maximize 8x + 11y subject to 5x + 7y <= 17 and x, y are whole numbers' },
    { id: 'optimize', name: 'Nonlinear programming', about: 'Curved formulas and limits. It says whether the best value is proved or only the best nearby.', go: () => openNumerical('nonlinear'), try: 'minimize x^2 + y^2 subject to x + y = 1' },
    { id: 'optimize', name: 'More optimization', about: 'Global search, two goals at once, transport plans and assignment.', go: () => openNumerical('global'), try: 'globally minimize x^4 - 3x^2 + x between -3 and 3' },
    { id: 'numbers', about: 'Primes, factors, modular equations, whole-number solutions, continued fractions and ciphers. It says what is proved and what is only observed.', try: 'is 2^61 - 1 prime' },
    { id: 'networks', about: 'Draw nodes and edges, and watch shortest paths, spanning trees, flows and searches work step by step.', try: 'graph with edges A-B: 4, B-C: 2, A-C: 9, C-D: 1' },
    { id: 'discrete', about: 'Counting, recurrences, generating functions, induction, truth tables, sets, relations and Hasse diagrams.', try: 'solve a(n) = a(n-1) + a(n-2) with a(0) = 0, a(1) = 1' },
    { id: 'shapes', about: 'Triangles, conics, solids, convex hulls, Voronoi diagrams, polygons and curvature. Drag the points and the answer follows.', try: 'voronoi diagram of (0,0), (4,1), (6,5), (3,7), (1,4), (3,3)' },
    { id: 'complex', about: 'Functions of a complex number as colors, with poles, residues, Laurent series, contour integrals and Möbius maps.', try: 'residues of e^z/(z^2 + 1)' },
    { id: 'tensors', about: 'Index notation, curved coordinates, metrics with their curvature, differential forms, stress and strain, and sensitivities.', try: 'laplacian of 1/r in spherical coordinates' },
    { id: 'logic', about: 'Can all conditions be true together? With sudoku, letter sums, colorings, schedules and whole numbers, and the group of conditions that contradicts itself.', try: 'SEND + MORE = MONEY' },
    { id: 'algorithms', about: 'Watch sorting, searching, trees and dynamic programming step by step, trace your own program, and measure how work grows.', try: 'sort 5, 2, 9, 1, 7 with quicksort' },
    { id: 'abstract', about: 'Groups, permutations, rings, finite fields, Gröbner bases and topology, with every subgroup and every hole.', try: 'study the group S4' },
    { id: 'special', about: 'Best curves, optimal control, dynamic programming, heat and waves, information, codes, finance and checks of statements.', try: 'is sin(3x) = 3sin(x) - 4sin(x)^3 an identity' },
    { id: 'automata', about: 'Finite automata, pushdown automata, Turing machines, regular expressions and grammars.', try: 'dfa for (a|b)*abb' },
    { id: 'programs', about: 'Your own steps with loops, conditions, lists and functions, and a guide beside the editor.' },
  ] },
]
/** The small boxes above the cards: every feature once, in the colour of its group, with what it is in a word or two. */
const BOXES: { tone: string; list: [Workspace, string][] }[] = [
  { tone: 'var(--p0)', list: [['calculator', 'Calculator'], ['cas', 'Solver'], ['matrix', 'Linear algebra'], ['numerical', 'Step by step'], ['notebook', 'Reports that you can rerun']] },
  { tone: 'var(--p2)', list: [['graph', 'Curves'], ['graph3d', 'Surfaces'], ['geometry', 'Figures']] },
  { tone: 'var(--p5)', list: [['stats', 'Data and tests'], ['statmodels', 'Regression and forecasts'], ['learn', 'Classes and groups'], ['study', 'Plans and resampling'], ['bayes', 'What data say'], ['uncertain', 'Random inputs'], ['charts', 'Pictures of data'], ['mathbox', 'Experiments']] },
  { tone: 'var(--p3)', list: [['units', 'Convert and check'], ['signals', 'Spectra and filters'], ['transforms', 'Poles and zeros'], ['wavelets', 'Scales and pictures'], ['control', 'Loops and tuning'], ['circuits', 'Circuits and power'], ['mechanics', 'Forces, heat and flow'], ['civil', 'Beams and trusses'], ['chemical', 'Reactions and balances']] },
  { tone: 'var(--p4)', list: [['modeling', 'Real situations'], ['dynamics', 'Chaos and fractals'], ['pde2', 'Heat, waves and flow'], ['optimize', 'Best values'], ['numbers', 'Primes and more'], ['networks', 'Graph theory'], ['discrete', 'Count and prove'], ['logic', 'Conditions and puzzles'], ['algorithms', 'Step by step'], ['shapes', 'Points and solids'], ['complex', 'Residues and more'], ['tensors', 'Curvature and stress'], ['abstract', 'Groups and fields'], ['special', 'Finance, codes, control'], ['automata', 'Machines'], ['programs', 'Your own code']] },
]
const LIVE = ['integral(x*e^x, x, 0, 1)', 'solve(x^2 = 5x - 6, x)', 'sqrt(8) + sqrt(18)', 'diff(x^2*sin(x), x)']
const WORDS = ['what is 15% of 240', 'derivative of x^2 sin x', 'solve x + y = 3 and x - y = 1', 'area between x^2 and x + 2', 'convert 5 miles to km']
const Open = ({ id, main }: { id: Workspace; main?: boolean }) => <a className={`btn${main ? ' main-btn' : ''}`} href={`#${id}`}>Open {spaceOf(id).name}</a>

export function Home() {
  const set = useStore(s => s.set)
  return <div className="home"><div className="home-in">
    <section className="hero" aria-labelledby="hero"><div className="stack">
      <h2 id="hero">One place for all your mathematics</h2>
      <p>A scientific calculator, a computer algebra system, 2D and 3D graphs, a matrix workbench, statistics, charts, mathematical modeling, optimization, number theory, graph theory, geometry, complex analysis, tensors, abstract algebra, programs and more. Type mathematics as in a textbook, or ask in words.</p>
      <div className="row wrap"><Open id="calculator" main /><a className="btn" href="#features">See all features</a><button className="btn quiet" onClick={() => set({ guide: 'Start here' })}><Icon n="help" size={17} />Read the guide</button></div>
    </div><Live /></section>

    <nav className="boxes" aria-label="Open a feature">{BOXES.flatMap(g => g.list.map(([id, what]) => <a key={id} className="card box" href={`#${id}`} style={{ '--tone': g.tone } as CSSProperties}><i><Icon n={id} size={24} /></i><b>{spaceOf(id).name}</b><small>{what}</small></a>))}</nav>

    <section className="card feature" aria-labelledby="f-calc">
      <header><Icon n="calculator" size={30} /><div className="grow"><h2 id="f-calc">UltraCalc</h2><p className="dim">The Ultra Calculator, your ultimate base calculator. It brings together the tools of the most advanced scientific and graphing calculators, on one line that understands algebra and calculus.</p></div><Open id="calculator" main /></header>
      <ul className="points">{ULTRACALC.map(([t, d]) => <li key={t}><h3>{t}</h3><p>{d}</p></li>)}</ul>
    </section>

    {CARDS.map(g => <section key={g.name} className="group" aria-label={g.name}><header><h2>{g.name}</h2><p className="dim">{g.about}</p></header>
      <div className="cards">{g.list.map(t => { const q = spaceOf(t.id), name = t.name ?? q.title; return <article key={name} className="card tile"><Icon n={t.id} size={24} />
        <h3>{t.go ? <button onClick={t.go}>{name}</button> : <a href={`#${t.id}`}>{name}</a>}</h3><p className="dim">{t.about}</p>
        {t.try && <button className="btn quiet s try" title={t.try} onClick={() => ask(t.try!)}>Try: {t.try}</button>}</article> })}</div></section>)}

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
