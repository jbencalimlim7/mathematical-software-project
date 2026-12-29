import type { Workspace } from './store'

/** The workspaces in the order of the menu. `guide` is the guide section that explains each one, and `key` opens it with Alt. */
export const SPACES: { id: Workspace; name: string; title: string; key?: number; guide: string; about: string }[] = [
  { id: 'home', name: 'Home', title: 'Home', key: 0, guide: 'Start here', about: 'An overview, with live examples.' }, { id: 'calculator', name: 'UltraCalc', title: 'UltraCalc', key: 1, guide: 'UltraCalc', about: 'A scientific calculator with textbook input and small tools.' }, { id: 'graph', name: 'Graph', title: '2D Graph', key: 2, guide: '2D Graph', about: 'Curves and regions in the plane.' },
  { id: 'graph3d', name: '3D Graph', title: '3D Graph', key: 3, guide: '3D Graph', about: 'Surfaces and curves in space.' }, { id: 'matrix', name: 'Matrix', title: 'Matrix', key: 4, guide: 'Matrix', about: 'A workbench for matrices and linear systems.' }, { id: 'stats', name: 'Statistics', title: 'Statistics', key: 5, guide: 'Statistics', about: 'Data, tests and probability.' },
  { id: 'cas', name: 'CAS', title: 'Computer Algebra System', key: 6, guide: 'Computer Algebra System', about: 'Solvers for equations, algebra, calculus and differential equations, with the working.' },
  { id: 'geometry', name: 'Geometry', title: 'Geometry', key: 7, guide: 'Geometry', about: 'Figures that stay true while you move them.' }, { id: 'programs', name: 'Programs', title: 'Programs', key: 8, guide: 'Programs', about: 'Write your own calculations in the style of Python.' }, { id: 'mathbox', name: 'Math Box', title: 'Math Box', key: 9, guide: 'Math Box', about: 'Experiments with chance, number lines, circles and sequences.' },
  { id: 'numerical', name: 'Numerical', title: 'Numerical Methods', guide: 'Numerical methods', about: 'Methods that work step by step, with their errors and convergence charts.' },
  { id: 'signals', name: 'Signals', title: 'Fourier and Signals', guide: 'Fourier and signals', about: 'Fourier transforms and series, spectra with the FFT, spectrograms, convolution, digital filters and sampling.' },
  { id: 'transforms', name: 'Laplace and Z', title: 'Laplace and Z-Transforms', guide: 'Laplace and Z-transforms', about: 'Laplace and Z-transforms and their inverses, differential and difference equations, and transfer functions.' },
  { id: 'wavelets', name: 'Wavelets', title: 'Wavelets and Other Transforms', guide: 'Wavelets and other transforms', about: 'Wavelets for signals and pictures, noise removal and compression, and the Hilbert, Mellin, Hankel, Radon, cosine and Walsh transforms.' },
  { id: 'control', name: 'Control', title: 'Control Systems', guide: 'Control systems', about: 'Transfer functions, block diagrams, stability, step answers, Bode and Nyquist plots, root locus, PID and state feedback, digital and predictive control, and Kalman filters.' },
  { id: 'circuits', name: 'Electrical', title: 'Electrical Engineering', guide: 'Electrical engineering', about: 'Circuits with drawings, Ohm’s law, phasors, power, Thevenin, switching, resonance, three phases, two-ports, transformers, harmonics, diodes, transistors and amplifiers.' },
  { id: 'mechanics', name: 'Mechanical', title: 'Mechanical Engineering', guide: 'Mechanical engineering', about: 'Forces with free bodies, friction, energy, motion, rotation, vibration, stress, torsion, heat, gases, engines, steam, and liquids at rest and in pipes.' },
  { id: 'civil', name: 'Civil', title: 'Civil Engineering', guide: 'Civil engineering', about: 'Beams with their diagrams, trusses and frames, sections, stresses, columns, surveying, volumes of ground, and channels.' },
  { id: 'chemical', name: 'Chemical', title: 'Chemical Engineering', guide: 'Chemical engineering', about: 'Balanced reactions, solutions and pH, rates and reactors, real gases, phase and reaction equilibrium, mass and energy balances, distillation, absorption, extraction, drying and diffusion.' },
  { id: 'units', name: 'Units', title: 'Engineering Units', guide: 'Engineering units', about: 'Convert any unit, calculate and solve with units, check the dimensions of an equation, and find dimensionless groups.' },
  { id: 'modeling', name: 'Modeling', title: 'Mathematical Modeling', guide: 'Mathematical modeling', about: 'Populations, motion, springs, epidemics, species, tanks, medicine, waiting lines and your own equations, with sliders that change the answer at once.' },
  { id: 'charts', name: 'Charts', title: 'Data Visualization', guide: 'Data visualization', about: 'Bring in or type data and draw it as bars, lines, areas, points, bubbles, shares, heat maps and more.' },
  { id: 'bayes', name: 'Bayes', title: 'Bayesian Analysis', guide: 'Bayesian analysis', about: 'What data say about shares, averages, rates and lines, with priors, credible intervals and predictions. Your own models with MCMC, and comparison of models.' },
  { id: 'statmodels', name: 'Models of data', title: 'Statistical Models', guide: 'Statistical models', about: 'Yes or no, counts, groups that belong together, time until an event, and values over time. With forecasts and intervals.' },
  { id: 'study', name: 'Studies', title: 'Study Planning', guide: 'Study planning and resampling', about: 'How many values a study needs, how large an effect is, tests without a bell curve, comparisons of many groups, and fair plans by chance.' },
  { id: 'learn', name: 'Learning', title: 'Machine Learning', guide: 'Machine learning', about: 'Find groups, name classes and predict numbers from a table: trees, forests, neighbors, neural networks and more, always tested on rows that they have not seen.' },
  { id: 'algorithms', name: 'Algorithms', title: 'Algorithm Lab', guide: 'Algorithm lab', about: 'Sorting, searching, data structures and dynamic programming step by step. Trace your own program line by line, and measure how its work grows.' },
  { id: 'logic', name: 'Logic', title: 'Logic and SAT Solver', guide: 'Logic and SAT solver', about: 'Can all conditions be true together? Letters, whole numbers, puzzles, colorings and schedules, with an example or the group that contradicts itself.' },
  { id: 'dynamics', name: 'Dynamics', title: 'Dynamical Systems', guide: 'Dynamical systems', about: 'Cycles, chaos and fractals: bifurcation diagrams, Lyapunov exponents, Poincaré sections, basins, and paths in space that you can turn.' },
  { id: 'uncertain', name: 'Uncertainty', title: 'Uncertainty and Sensitivity', guide: 'Uncertainty and sensitivity', about: 'Inputs that are not known exactly, sent through a formula or a model by many runs. What matters most, bands around curves, and models with chance inside.' },
  { id: 'pde2', name: 'Shapes and PDEs', title: 'Equations on 2D Shapes', guide: 'Equations on 2D shapes', about: 'Partial differential equations on shapes that you draw: heat, diffusion with flow, reactions, waves, tones and slow flow of liquids, with moving pictures and an error.' },
  { id: 'optimize', name: 'Optimize', title: 'Optimization', guide: 'Optimization', about: 'The best value under limits: linear, whole-number and nonlinear programming, global search, transport and assignment.' },
  { id: 'numbers', name: 'Numbers', title: 'Number Theory', guide: 'Number theory', about: 'Primes, factors, congruences, Diophantine equations, continued fractions, arithmetic functions and famous sequences.' },
  { id: 'networks', name: 'Networks', title: 'Graph Theory', guide: 'Graph theory', about: 'Draw nodes and edges, then ask for shortest paths, spanning trees, flows, colorings, matchings and more, with every step.' },
  { id: 'discrete', name: 'Discrete', title: 'Discrete Mathematics', guide: 'Discrete mathematics', about: 'Counting, recurrences, generating functions, induction, logic, sets, relations and orders.' },
  { id: 'shapes', name: 'Shapes', title: 'Computational Geometry', guide: 'Computational geometry', about: 'Triangles, conics, planes, solids, sets of points, polygons, transformations and curvature, with exact answers and drawings.' },
  { id: 'complex', name: 'Complex', title: 'Complex Analysis', guide: 'Complex analysis', about: 'Functions of a complex number: domain coloring, derivatives, residues, Laurent series, contour integrals and Möbius maps.' },
  { id: 'tensors', name: 'Tensors', title: 'Tensors', guide: 'Tensors', about: 'Index notation, tensor operations and decompositions, curved coordinates, metrics and curvature, differential forms, stress and strain, and sensitivities.' },
  { id: 'abstract', name: 'Algebra', title: 'Abstract Algebra', guide: 'Abstract algebra', about: 'Groups, permutations, rings, polynomials modulo a prime, finite fields, Gröbner bases, finite topology and the holes of a shape.' },
  { id: 'special', name: 'Special', title: 'Specialized Solvers', guide: 'Specialized solvers', about: 'Best curves, optimal control, dynamic programming, heat and waves, information and codes, financial mathematics, and checks of statements.' },
  { id: 'automata', name: 'Automata', title: 'Automata', guide: 'Automata', about: 'Draw state machines, run words through them step by step, and convert between automata, regular expressions and grammars.' },
  { id: 'notebook', name: 'Notebook', title: 'Research Notebook', guide: 'Research notebook', about: 'Text, formulas, calculations, data, graphs and answers of every page together. Change an input, and what depends on it is worked out again. Save it as a file, LaTeX, PDF, Python or R.' },
  { id: 'features', name: 'Features', title: 'All features', guide: 'Menu bar and side bar', about: 'Everything in the app, and what the side bar shows.' },
]
/** Text as a search compares it, so that specialized and specialised find the same things. */
export const plainText = (t: string) => t.toLowerCase().replace(/z/g, 's')
export const spaceOf = (id: Workspace) => SPACES.find(s => s.id === id)!
/** What the side bar shows until someone changes it on the features page. Home is always there. */
export const RAIL: Workspace[] = ['home', 'calculator', 'graph', 'graph3d', 'matrix', 'stats', 'cas', 'geometry']
/** Adds a workspace to the side bar or takes it away. The order is always that of the menu. */
export const inRail = (rail: Workspace[], id: Workspace, on: boolean): Workspace[] => SPACES.map(s => s.id).filter(w => w === 'home' || (w === id ? on : rail.includes(w)))
/** Pages of the Statistics section and its tests, with the question that each one answers. */
export type Page = 'describe' | 'fit' | 'tests' | 'dist' | 'prob'
export const PAGES: { id: Page; name: string; hint: string }[] = [
  { id: 'describe', name: 'Describe', hint: 'Mean, median, spread, histogram and box plot' }, { id: 'fit', name: 'Fit', hint: 'Regression: a line or curve through the data' }, { id: 'tests', name: 'Tests', hint: 'Is the difference real? Tests and confidence intervals' },
  { id: 'dist', name: 'Distributions', hint: 'Normal, binomial, Poisson, t, F and more, with a shaded graph' }, { id: 'prob', name: 'Probability', hint: "Counting, events, Bayes' theorem and expected value" },
]
/** The parts of the Automata page. */
export const AUTOMATA: { id: string; name: string; hint: string }[] = [
  { id: 'machine', name: 'Machines', hint: 'Finite automata, pushdown automata and Turing machines: draw, run and convert' }, { id: 'regex', name: 'Regular expressions', hint: 'Regex to NFA and DFA, check words, compare two expressions' }, { id: 'grammar', name: 'Grammars', hint: 'Context-free grammars: parse trees, derivations and Chomsky normal form' },
]
/** The parts of the Math Box. */
export type BoxId = 'dice' | 'coins' | 'line' | 'circle' | 'seq'
export const BOXES: { id: BoxId; name: string; hint: string }[] = [
  { id: 'dice', name: 'Dice roll', hint: 'Roll dice many times and compare with the exact chances' }, { id: 'coins', name: 'Coin toss', hint: 'Toss coins and watch the share of heads settle' },
  { id: 'line', name: 'Number line', hint: 'Show equations and inequalities on one line' }, { id: 'circle', name: 'Circle', hint: 'Unit circle, half circle and clock' },
  { id: 'seq', name: 'Sequences', hint: 'Terms from a rule or from the terms before, with a cobweb' },
]
export type TestId = 'mean' | 'two' | 'paired' | 'prop' | 'prop2' | 'good' | 'table' | 'anova' | 'corr' | 'var'
export const TESTS: { id: TestId; q: string; name: string }[] = [
  { id: 'mean', q: 'Is the average equal to a given value?', name: 'One mean (t or z)' }, { id: 'two', q: 'Do two groups have different averages?', name: 'Two means (t)' }, { id: 'paired', q: 'Did the same people or things change?', name: 'Paired t-test' },
  { id: 'anova', q: 'Do three or more groups have different averages?', name: 'ANOVA' }, { id: 'prop', q: 'Is a share or percentage equal to a given value?', name: 'One proportion (z)' }, { id: 'prop2', q: 'Do two groups have different shares?', name: 'Two proportions (z)' },
  { id: 'good', q: 'Do counts match what I expected?', name: 'Chi-square, goodness of fit' }, { id: 'table', q: 'Are two categories related?', name: 'Chi-square, independence' }, { id: 'corr', q: 'Do two measurements rise and fall together?', name: 'Correlation' }, { id: 'var', q: 'Do two groups have different spreads?', name: 'Two variances (F)' },
]
