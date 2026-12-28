# Phase plan

The long-term goal is one mathematical environment in which every tool shares the same expressions, variables, data and history. This file says what each phase contains, what changed from the original plan, and why. [STATUS.md](STATUS.md) says what is done, how it was checked and what is limited.

## Overview

| Phase | Content | State |
| --- | --- | --- |
| **1. Base** | Shared engine, scientific calculator, 2D graphs, matrix workbench, questions in words | Done |
| **2. 3D graphing, statistics and probability** | A 3D Graph section and a Statistics section | Done |
| **3. Algebra, calculus, geometry and programs** | Interactive geometry, programs and a Math Box, and a Computer Algebra System page for the solvers, limits, series, integration steps, multiple integrals, vector calculus, differential equations | Done |
| **4. Numerical methods** | Root finders, interpolation, differentiation, quadrature, optimisation, ODE and PDE solvers, nonlinear least squares | Done |
| **5. Engineering, transforms and specialized mathematics** | Subphases 5.1 to 5.32. Done: curve fitting, linear and nonlinear programming, the first part of advanced optimization, automata, number theory, graph theory, discrete mathematics, computational geometry, complex analysis, tensors, abstract algebra, specialized solvers, mathematical modeling, data visualization, engineering units, Fourier and signals, Laplace and Z-transforms, wavelets and other transforms, control systems, electrical engineering, mechanical and civil engineering, chemical engineering. Bayesian analysis, partial differential equations on 2D shapes, uncertainty and sensitivity, dynamical systems, statistical models, study planning and resampling. Next: the other tools for research, 5.30 to 5.32 | Started |
| **6. Tutor and richer input** | Hints, practice, answer checking, handwriting, image and voice | Planned |
| **7. Workspace, export and public launch** | Research notebook, export to LaTeX, Python and R, sessions, panels, reports, desktop packaging, search engine optimisation (SEO) | Planned |

Commit messages use these numbers: `phase 2: activity description`.

## Phases in detail

### Phase 1: Base (done)
Shared expression engine, scientific calculator, graphing calculator, matrix workbench, and natural language input over all of them.

- **UltraCalc, extended later**: units in the line, more than 330 functions (lists, algebra, calculus, transforms, matrices, geometry, money, special functions), suggestions while typing, and the functions list in groups.

### Phase 2: 3D graphing, statistics and probability (done)
- **3D Graph** is its own section with its own list of expressions. It draws surfaces of every listed kind, space curves, points and vector fields. It also studies them: slopes, tangent planes, critical points, volume, surface area, arc length, curvature, and cuts that open in the 2D graph.
- **Statistics** is a section with one data table. It covers descriptive statistics, regression with several inputs, residuals, ten tests with confidence intervals, twelve distributions, counting, events, Bayes' theorem and expected value.
- Data columns are lists in the calculator, and the words bar understands requests about both sections.

### Phase 3: Algebra, calculus, geometry and programs (done)
- **Computer Algebra System**, a page of its own that can open in its own window. It holds twenty-five solvers: equations, systems, inequalities, numerical solving, simplify, expand, factor, substitute, polynomial division, common divisor, partial fractions, derivative, indefinite and definite integral, limit, continuity, series, finite and infinite sum, product, multiple integrals, gradient with divergence and curl, line and surface integrals, differential equations, and systems of them with phase portraits. They show working and check the answer where they can.
- **Geometry**: figures from points, lines, circles and polygons that keep their properties while points move, with measurements, transformations and loci.
- **Programs**: a language in the style of Python, with a guide on the page, loops, conditions, lists and functions on the exact engine.
- **Math Box**: dice and coin experiments, number line, unit circle, half circle and clock, as on the Casio fx-991CW, and sequences with recursion and cobwebs.
- **Loans and savings** in UltraCalc, and **logistic and sine regression** in Statistics.
- **Home**, a page that presents the features. The base calculator is now called **UltraCalc**.
- **Menu bar and All features page**, with a side bar that people can change.

### Phase 4: Numerical methods (done)
- **Numerical**, a page with seven topics and 61 methods: roots, interpolation, derivatives, integrals, minimum and maximum, ordinary differential equations, and partial differential equations with boundary value problems (finite differences and finite elements).
- Results come with a known or estimated error, a convergence chart, a table of the steps, and a second method on the same question. Interpolation through points of your own has no convergence chart, because no more points are known. Warnings cover instability, stiffness, rounding, saddles, multiple roots and the Runge phenomenon.
- Step limits, tolerances and grids can be set.
- **Nonlinear least squares** with any formula on the Fit page of Statistics.
- The page opens from the Features menu. It is not in the side bar at first, so that the side bar stays short.

### Phase 5: Engineering, transforms and specialized mathematics (started)
The project owner set out this phase as subphases 5.1 to 5.21, and added 5.22 and 5.23 later, and then 5.24 to 5.32 for research in applied mathematics, statistics and computer science. They are workbenches on the existing engine, not separate calculators: each one uses the shared expressions, variables, data table, graphs and words bar. The simpler ones come first, and what already exists is not built again. **The others start when the project owner asks for them.**

| Subphase | State | What exists | What is left |
| --- | --- | --- | --- |
| **5.1** Engineering units and dimensional analysis | Built | The Engineering Units page: more than 150 units with all prefixes, compound units, conversion tables, formulas with derivatives and integrals, dimensional checks that work out missing units, equations and systems, dimensionless groups, significant figures and engineering notation, constants with units, units of your own | Units inside matrices and lists, and in the other pages |
| **5.2** Curve fitting and regression | **Done** | See below | Fits with several inputs and a formula of your own; Bayesian regression is in 5.24 |
| **5.3** Interpolation and approximation | Partly there | Lagrange, divided difference and Neville tables, linear and quadratic interpolation, natural, not-a-knot and shape-preserving splines on the Numerical page | Clamped splines, Hermite, rational, trigonometric and scattered data; Chebyshev, Legendre, Fourier and minimax approximation |
| **5.4** Linear programming | **Done** | See below | Revised simplex, presolve and scaling for large problems, cutting planes |
| **5.5** Nonlinear programming | **Done** | See below | Whole numbers in nonlinear problems, trust regions |
| **5.6** Advanced optimization and operations research | Started | Global search, two goals, transport, assignment | Goal programming, stochastic, robust and Bayesian optimization, certified global search, network flow, scheduling, routing, inventory, facility location, portfolios |
| **5.7** Fourier and signal transforms | Built | The Fourier and Signals page: exact Fourier transforms and inverses in three forms with their rules, also with steps, impulses and letters; Fourier series with formulas for all terms; FFT, inverse, DTFT, ten windows, power spectra, spectrograms; linear, circular and continuous convolution, correlation; Butterworth, Chebyshev, FIR, moving average and own filters; aliasing, rebuilding and resampling | Elliptic and Bessel filters, adaptive filters, sound files, two-dimensional transforms |
| **5.8** Laplace and Z-transforms | Built | The Laplace and Z-Transforms page: exact one-sided and two-sided transforms and their inverses, with the region of convergence, the rules that were used, poles and zeros, and the limit theorems with their conditions; numbers when no rule fits; differential equations with Laplace and difference equations with Z, checked against the equation; transfer functions from equations, with stability and the answers to an impulse, a step and waves; tables of pairs and a check of every law | |
| **5.9** Wavelet and advanced transforms | Built | The Wavelets page: discrete wavelet transform and its inverse with Haar, Daubechies, Symlet and Coiflet wavelets and three choices for the ends, parts by scale, wavelet packets with the best split; continuous wavelets with scalograms; noise removal, compression and jumps; Hilbert, Mellin and Hankel transforms as formulas with their rules, or with numbers; envelope and frequency of a signal; cosine, sine, Hartley and Walsh–Hadamard transforms and their inverses, chirp Z-transform; Radon transform and back, wavelets of a picture, picture compression and edges | Biorthogonal wavelets, picture files |
| **5.10** Control systems | Built | The Control page: transfer functions, equations and matrices turned into each other, with one or several inputs and outputs, in continuous time and in steps; controllability and observability; block diagrams from lines that you can edit in the picture, with Mason’s formula; Routh and Jury tables with the range of a gain; answers to steps, ramps, impulses and own inputs with rise time, overshoot, settling time and steady-state error, also with delays; Bode, Nyquist and Nichols plots with margins; root locus; PID rules and search; lead, lag and both; pole placement, observers and LQR; five ways from s to z and digital loops; predictive control with limits; sensitivity, uncertain plants and adaptive control; Kalman filters |
| **5.11** Electrical engineering | Built | The Electrical page: circuits as lists of parts with a drawing that can be edited; steady currents, node and loop equations, superposition, phasors with powers, frequency sweeps with transfer functions, simulation in time with switches, diodes and transistors, and formulas with letters; Ohm’s law, wires and color code; series, parallel, dividers, star and delta; Thevenin, Norton, the best load and source changes; impedance and waves; the power triangle and its correction; RC, RL and RLC switching; resonance and simple filters; three phases and symmetrical components; Z, Y, ABCD, h and S matrices; transformers; harmonics; working points and amplifiers | Magnetic coupling, transmission lines in time, filter design by tables, electrical machines |
| **5.12** Mechanical and civil engineering | Built | The Mechanical page: forces and free bodies, friction, energy and momentum, motion, rotation, vibration with several masses, stress and strain, torsion and springs, heat transfer, ideal gases, engine cycles, water and steam at boiling, liquids at rest, and flow in pipes. The Civil page: beams with any supports, hinges and loads, trusses and plane frames, section properties, stresses in a beam, columns, surveying, areas and volumes, and channels and weirs. Drawings of loads, forces and shapes can be edited, and every answer names its assumptions | Superheated steam, pipe networks, structures in space, plastic design, checks by building codes |
| **5.13** Chemical engineering | Built | The Chemical page: formulas, moles and analysis; balanced reactions with charges, limiting reactants and yields; solutions, dilution, pH and titration; Arrhenius, rate laws and order from data; batch, stirred tank and tube reactors, tanks in a row, steady states with heat, and catalyst grains; several reactions in time or in a tank with yield and selectivity; real gases with four equations of state, fugacity and p-V diagrams; vapor pressure, phase diagrams of two liquids with azeotropes, and flash; heat, Gibbs energy and equilibrium of reactions; plants as lists of streams and units with recycle, bypass, purge and reactors, with a drawing that can be edited; tanks in time; energy balances and flame temperatures; distillation by McCabe and Thiele, by shortcut and in batches; absorption, extraction, drying, moist air, diffusion and transfer coefficients | Several reactions in equilibrium at once, mixtures of real gases, more than two liquids that are not ideal, columns stage by stage with heat, energy balances inside a flowsheet |
| **5.14** Number theory | **Done** | See below | Elliptic curves, algebraic number fields, larger factorizations (quadratic sieve) |
| **5.15** Graph theory | **Done** | See below | Isomorphism of two graphs, cheapest flow, matching with weights, several edges between the same nodes in every question |
| **5.16** Discrete mathematics and combinatorics | **Done** | See below, and Automata | Counting with symmetry (Burnside and Pólya), formal proofs step by step, block designs |
| **5.17** Geometry and computational geometry | **Done** | See below, and Geometry | Constructions with ruler and compass as steps, solids that can be turned, curves on given surfaces in general, spheres and hulls for many points in space |
| **5.18** Complex analysis | **Done** | See below | Analytic continuation along a path, Riemann surfaces, other branches than the principal one, Schwarz-Christoffel maps |
| **5.19** Tensors and multivariable systems | **Done** | See below, and the Computer Algebra System | Sparse and very large arrays, tensors with symbols in general relativity beyond a given metric, partial differential equations with sensitivities |
| **5.20** Advanced and specialized solvers | **Done** | See below | Hamilton-Jacobi equations, control with limits, dynamic programming with your own rule, theorem proving; partial differential equations on other shapes are in 5.25; notebooks and LaTeX export are phase 7 |
| **5.21** Integration, verification and final audit | Last, after 5.32 | A gate after every phase | Workflows across all modules, export of every result, performance, audit report |
| **5.22** Mathematical modeling | **Done** | See below | Units in models; models with chance (simulation of many runs) are in 5.26 |
| **5.23** Data visualization | **Done** | See below | Maps, several charts on one sheet, reading spreadsheet files |
| **5.24** Bayesian analysis | **Done** | See below | Mixtures and letters that are whole numbers in your own models |
| **5.25** Partial differential equations on 2D shapes | **Done** | See below | Fast flow with inertia (Navier-Stokes), elasticity, shapes in three dimensions, triangles that become smaller by themselves where the error is large |
| **5.26** Uncertainty and sensitivity | **Done** | See below | Uncertain inputs sent through the other pages; Sobol indices for inputs that go together |
| **5.27** Dynamical systems | **Done** | See below | Following a cycle while a letter changes, also where it repels; maps and equations with a delay; basins in three dimensions |
| **5.28** Advanced statistical models | **Done** | See below | Mixed effects for yes-or-no results and counts, several groupings at once; survival with terms that change over time; time series with other inputs, and several series together |
| **5.29** Study planning and resampling | **Done** | See below | Power for regression, survival and repeated measurements; designs for curved surfaces |
| **5.30** Machine learning workbench | Planned | Cross-validation in Curve fitting, singular values in the Matrix workbench, minimum search | Principal components; clustering (k-means, hierarchical, DBSCAN); nearest neighbors, naive Bayes, decision trees and forests, support vector machines, small neural networks; training and test sets, cross-validation, confusion matrix and ROC curve; pictures of the boundaries between classes |
| **5.31** Algorithm lab | Partly there | The master theorem for divide and conquer, steps that can be played in Graph theory and Automata, and Programs | Sorting, searching, data structures and dynamic programming played step by step, with counts of comparisons and moves; your own programs traced line by line; time and steps measured for growing inputs, with the Big-O growth that fits best, marked as an estimate and not a proof |
| **5.32** Logic and SAT solver | Partly there | Truth tables, normal forms, equivalence and arguments, with up to 14 letters | A SAT solver (DPLL with learned clauses) for many more letters, with an example when the conditions can all be true and the smallest set found that contradicts itself when they cannot; DIMACS files; limits on whole numbers; puzzles, coloring and schedules turned into conditions |

**Suggested order for the research features.** The project owner can change it.
1. **Research notebook and export**, from phase 7. They make every page that exists more useful for research, so they can start before the rest of phase 7.
2. The others, 5.30 to 5.32, in the order of their numbers. 5.24 to 5.29 are done.

**What was built first** (5.2, 5.4, 5.5 and part of 5.6):
- **Curve fitting**, on the Fit page of Statistics: eleven curves beside the line and the polynomial, among them Gaussian, rational and two lines that meet; weights, two robust methods, errors in x, limits on letters; ridge, lasso and elastic net with cross-validation; confidence and prediction bands; four tests of the residuals; sliders for the letters; and a comparison of all shapes that never rests on R² alone.
- **Optimization**, a page with seven topics. Linear programming with two-phase and dual simplex in exact fractions and an interior point method, with every tableau, the dual problem, shadow prices and ranges, and the limits that contradict each other. Whole-number and yes-or-no programming by branch and bound. Nonlinear programming with four methods and a check of the optimality conditions. Global search with four methods, trade-offs between two goals, transport and assignment.
- Every answer says whether it is **proved**, the **best nearby** or the **best found**.
- **Advanced**, a menu of its own, and feature cards on Home.
- **Automata**, a page that works like JFLAP: finite automata, pushdown automata and Turing machines, regular expressions, context-free grammars, and JFLAP files. It belongs to 5.16.

**What was built second** (5.14, 5.15 and 5.16), three pages in the Advanced menu:
- **Number theory**, twelve topics with exact whole numbers: divisors, factors, prime tests with a proof where one exists, patterns of the primes, modular arithmetic, congruences and the Chinese remainder theorem, whole-number equations with Pell's equation, squares modulo n, continued fractions, functions of n, famous numbers, and RSA and Diffie-Hellman with small numbers to learn from.
- **Graph theory**, a page for drawing nodes and edges, with 27 questions from shortest paths to flows, coloring, planarity and round trips. Results are marked on the drawing, and many can be played step by step. Adjacency matrices go to the Matrix page and come back.
- **Discrete mathematics**, thirteen topics: counting with the list itself, number triangles, the binomial theorem, overlaps, recurrences, generating functions, induction, divide and conquer, logic, quantifiers, sets, relations and orders.
- Answers say whether they are **proved**, **observed** or an open **conjecture**.
- Sixteen functions for the calculator, such as `totient(36)` and `nextprime(1000)`.

**What was built third** (5.17 and 5.18), two pages in the Advanced menu:
- **Computational geometry**, nine topics: triangles, lines, conics, planes and spheres, solids, sets of points (convex hull, closest pair, smallest circle, Delaunay, Voronoi, smallest boxes, k-d tree), polygons with triangulation and overlap, affine and projective maps, and curvature with geodesics. Points can be dragged in the drawing.
- **Complex analysis**, eight topics: domain coloring and grids, derivatives with the equations of Cauchy and Riemann, singularities and residues, Taylor and Laurent series, contour integrals, real integrals by residues, counting zeros, and Möbius maps. Every answer states the branch and where it holds.

**What was built fourth** (5.19 and 5.20), three pages in the Advanced menu:
- **Tensors**, eight topics: index notation with the summation convention, operations, decompositions (CP, Tucker, tensor train), curved coordinates, metrics with Christoffel symbols and curvature, differential forms, stress, strain and inertia, and sensitivities with parameters from data.
- **Abstract algebra**, eight topics: groups with all subgroups, permutations, the rings Z_n, polynomials modulo a prime, finite fields, Gröbner bases, finite topology, and homology of shapes made of triangles.
- **Specialized solvers**, ten topics: calculus of variations, linear-quadratic control, four problems of dynamic programming, heat, waves and plates by separation of variables, information, codes, payments and bonds, options, portfolio and risk, and checks of statements.
- Checks of statements say **true** only after an exact proof by rewriting, **not always true** only with a counterexample that was confirmed with many digits or exact numbers, and **not decided** otherwise. This is help with a proof, not a theorem prover.

**What was built fifth** (5.22 and 5.23):
- **Mathematical modeling**, nine topics with sliders that change the answer while they move: growth and cooling, throwing and falling, springs and pendulums, epidemics, two species, tanks and medicine, Markov chains and age groups, waiting lines and stock, and a model of your own with a comparison of values, a table of what matters most, and a fit to data.
- **Data visualization**, twelve kinds of chart from the shared data table, which now takes names and dates as well: bars, lines, areas, points, bubbles, shares, histograms, box plots, correlations, heat maps, Pareto and waterfall. Every chart has a table of its numbers and can be saved as a picture.

**What was built sixth** (5.24, 5.25 and 5.26), three pages in the Advanced menu:
- **Bayesian Analysis**: shares, averages, rates and several kinds with exact posteriors and priors of your own; regression with bands and predictions; models that you write with 19 laws, solved by Hamiltonian (NUTS) or Metropolis sampling, with trace plots, R-hat, effective sample size and checks against new data; Bayes factors, choice of columns, and leave-one-out scores.
- **Equations on 2D Shapes**: a drawing pad, holes, and finite elements with six points on each triangle; steady states, heat and diffusion with flow and reactions, waves, tones, slow flow of liquids, and one or two equations of your own; fixed, flux and mixed edges; moving pictures; an error from two coarser meshes.
- **Uncertainty and Sensitivity**: inputs with any law through formulas by Monte Carlo or Latin hypercube, also with correlations; Sobol indices, Morris screening and tornado charts; bands around models over time; single events, equations with noise, and steps with random numbers.

**What was built seventh** (5.27, 5.28 and 5.29), three pages in the Advanced menu:
- **Dynamical Systems**: limit cycles that attract or repel, with their period and multipliers; paths in space that turn; bifurcation diagrams for maps and equations, with folds, pitchforks, doublings and the birth of cycles; Lyapunov exponents; Poincaré sections by a plane or by the period of a drive; basins of attraction, also for Newton's method; fractal dimension of copies, orbits and points, and the Mandelbrot and Julia sets.
- **Statistical Models**: logistic, probit, Poisson, negative binomial and gamma models with predictions; mixed effects with a level and a slope for each group; Kaplan-Meier curves, the log-rank test and the Cox model; parts and memory of a time series; exponential smoothing and ARIMA, also with seasons, with a model chosen for you, intervals, and a test on the last values.
- **Study Planning**: sample size, power and smallest effect for eight kinds of tests, with curves; effect sizes with intervals; five rank tests with exact p-values for small samples; Tukey, Games-Howell, Holm and Scheffé after ANOVA; five corrections for many tests; bootstrap intervals and permutation tests; random groups, blocks, Latin squares, and factorial plans in full or in part.

### Phase 6: Tutor and richer input
An optional language model that emits `Intent` objects, hints, practice problems, answer checking, handwriting, image and voice input.

### Phase 7: Workspace, export and public launch
Several sessions and tabs, split and floating panels, a research notebook, export, custom shortcuts and toolbars, desktop packaging.

**Research notebook** (planned, first in the suggested order above)
- Text, formulas, calculations, data, graphs and results of any page together on one page, in an order that you choose.
- Each result keeps its inputs, its settings and the starting number of its random numbers, so that it can be run again with the same outcome. When an input changes, the results that depend on it are marked or worked out again.
- Notebooks are saved as files that can be opened on another computer. Now the session is saved in one browser only.

**Export** (planned, together with the notebook)
- **There now:** LaTeX for single answers in UltraCalc and the Computer Algebra System, PNG, SVG and PDF for 2D graphs, PNG for other charts and 3D, CSV for data.
- **LaTeX** for the answers, working and tables of every page, and a whole notebook as a LaTeX or PDF report.
- **Python and R code** that repeats a calculation, a fit, a test or a chart, with a clear message where a feature has no counterpart.
- **Figures for papers:** SVG and PDF for every chart, with a chosen width, font size and resolution, and colors that also work in print.

**Public launch and SEO** come last, when the project owner says the app is ready to be found. Until then `index.html` carries a `noindex` tag, which asks search engines not to list the site. Anyone with the link can still open it.
- Remove the `noindex` tag.
- Add a page description, a canonical address, a preview image and text for shared links, and structured data.
- Add a `robots.txt` and a sitemap, and register the site with Google Search Console and Bing Webmaster Tools.
- Give the main features addresses and readable text of their own, so that searches such as "math solver" can find them.

## Where the original phases went

| Original plan | Now |
| --- | --- |
| 1 to 3: calculator, graphs, matrices | Phase 1. The 3D part became a full section in phase 2. |
| 4: natural language and tutor | Fixed rules in phases 1 and 2. The tutor is phase 6. |
| 5: algebra and calculus | Phase 3 |
| 6: statistics, probability and numerical methods | Statistics and probability in phase 2. Numerical methods in phase 4. |
| 7: engineering, transforms, specialized mathematics | Phase 5 |
| 8: workspace, export, final audit | The app shell in phase 1, the rest in phase 7. The audit is a gate after every phase. |

## Why the order changed

| Change | Reason |
| --- | --- |
| The first phases were built together as **the base**. | They share one engine. Building them together tests that the engine really is shared. |
| 3D graphing, statistics and probability came forward to phase 2. | Requested by the project owner. They need only the base, so nothing had to be built twice. |
| Interactive geometry, programs and the Math Box joined phase 3. | Requested by the project owner, to match the leading graphing calculators. They need only the base. |
| Numerical methods were split from statistics. | Statistics needed only a few numerical routines. Solvers and convergence charts are a subject of their own, and differential equations (phase 3) come first. |
| Natural language is a **deterministic grammar** first. A language model comes later and is optional. | It works offline and is testable, and it cannot invent a number. |
| Automata came first in phase 5. | Requested by the project owner. They are part of discrete mathematics and need no other part of that phase. |
| Curve fitting and optimization came next, before units and transforms. | Requested by the project owner, to begin with the simpler subphases. |
| Research features joined as 5.24 to 5.32, with the notebook and export described in phase 7. | Requested by the project owner. Each one was compared with the plan and the code first, so only the missing parts are listed. |
| SEO waits for the end of phase 7. | Requested by the project owner. The site is online, but should not appear in searches while features are still being added. |
| Algebra and calculus come before the tutor. | A tutor can only explain steps that an engine can produce. |
| The final audit is a gate at the end of **every** phase. | Errors in a shared engine spread to everything above it. |

## Gate at the end of each phase

1. Every new operation has a test against a known value or a mathematical identity.
2. Invalid input gives a clear error, never a wrong number.
3. Cross-module workflows still pass.
4. The user guide covers the new sections, and its examples run as tests.
5. The status document lists known limits honestly.
