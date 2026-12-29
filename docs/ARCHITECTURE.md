# Architecture

## Layers

```
 ui/        React components. No mathematics.
 state/     Session store: variables, functions, history, settings, plus the data table, spreadsheet and CSV logic. Saved in the browser.
 workers/   The Web Worker that runs engine jobs.
 nl/        Words -> Intent. Never produces a numeric result.
 graph/     Sampling, implicit curves, surfaces, 2D and 3D analysis, drawing (canvas, SVG, PDF).
 engine/    Expressions, exact and numeric evaluation, algebra, calculus, linear algebra, statistics, probability.
```

Dependencies point downwards only. `engine/`, `nl/` and the computational part of `graph/` do not touch the DOM, so they run in tests and in a Web Worker.

## One expression representation

Everything is an `Expr` tree ([src/engine/ast.ts](../src/engine/ast.ts)). There is one grammar ([parser.ts](../src/engine/parser.ts)). LaTeX from the textbook editor is translated into that grammar, and natural language is translated into it as well, so all three inputs reach the same tree.

```
textbook editor -> LaTeX --\
plain text ----------------+--> parser --> Expr --> resolve --> simplify --> exact Expr
words ----> Intent --------/                                        |
                                                                    +--> evalNumeric (arbitrary precision, complex)
                                                                    +--> compileReal (fast doubles, for graphs)
```

- **resolve** substitutes variables and user functions, applies the angle mode, and lowers sugar such as `%` and mixed numbers. After it, every angle is in radians.
- **simplify** produces a canonical exact form with rationals (BigInt), radicals, `pi`, `e` and `i`.
- **evalNumeric** evaluates at two precisions and raises the precision until they agree, so cancellation does not silently destroy digits.
- **compileReal** turns a tree into a JavaScript function on doubles. Only the engine's own nodes can reach the code generator.

## Exact and approximate results

Every result carries a status:

- `exact`: proven by exact arithmetic.
- `approximate`: a decimal from arbitrary-precision evaluation.
- `numerical`: from a double-precision algorithm such as quadrature or an iterative decomposition. The error is estimated, not proven.

Decimal literals are exact: `0.1` is 1/10.

## Running computations

The UI calls `compute()` in [src/state/client.ts](../src/state/client.ts), which runs the engine in a Web Worker with a time limit. A computation that runs too long is stopped and reported, and the interface stays responsive. Variables cross the boundary as text, so a saved session is readable JSON.

There are three lanes, each with its own worker: `main` for answers, `preview` for the live result (only the latest request counts) and `graph` for analysis. Drawing is different: 2D sampling and 3D meshing run on the main thread, because they follow every pan and slider step, and they use a coarser mesh while something moves. The job types are listed in [src/workers/engine.ts](../src/workers/engine.ts).

## 3D graphs

`classify3` in [model.ts](../src/graph/model.ts) decides what a line of input means in space, and lifts plane input into it. [space.ts](../src/graph/space.ts) holds the geometry and has no drawing code: the box and its mapping to the scene, triangles cut exactly at the box, cuts by a plane, and the lines where surfaces meet. [analysis3.ts](../src/graph/analysis3.ts) runs in the worker: derivatives come from the exact engine, critical points from Newton's method on the gradient, and integrals from Gauss quadrature that is refined until two grids agree. [Graph3D.tsx](../src/ui/Graph3D.tsx) only draws.

## Statistics and probability

| File | Holds |
|---|---|
| [distributions.ts](../src/engine/distributions.ts) | Twelve distributions. Lower and upper tails are computed separately, so very small p-values keep their digits. |
| [describe.ts](../src/engine/describe.ts), [fit.ts](../src/engine/fit.ts) | Descriptive statistics, histogram bins, and least squares by QR on scaled columns |
| [inference.ts](../src/engine/inference.ts) | Tests and confidence intervals. Each returns its hypotheses, steps and notes. |
| [probability.ts](../src/engine/probability.ts) | Rules written as calculator text. The exact engine evaluates them, so 1/6 stays 1/6. |
| [data.ts](../src/state/data.ts) | The data table. `scopeOf` offers its columns to every workspace as lists. |

The fields of the Statistics pages live in the store as one record of text (`form`). They are saved with the session, and a sentence in the words bar opens a page by filling in the same record.

## Computer Algebra System

[engine/cas.ts](../src/engine/cas.ts) takes a `CasQuery` (a solver and its fields) and returns the answer, the working and a check. It uses the same solve, factor and calculus code as the calculator, so the two cannot disagree. [state/cas.ts](../src/state/cas.ts) lists the solvers with their fields and examples, and `casOf` maps a request such as `solve(x^2 = 4, x)` to a solver. To add a solver, add it to both files; the page, the command list and the tests read the list.

- [integrate.ts](../src/engine/integrate.ts) finds antiderivatives and records the methods. The caller differentiates every result before it is shown.
- [limits.ts](../src/engine/limits.ts) moves a limit to infinity and uses Gruntz's method. The same series code gives Taylor series.
- [apart.ts](../src/engine/apart.ts) splits quotients of polynomials, also for the integrals.
- [ode.ts](../src/engine/ode.ts) reads differential equations with its own reader, because `'` means transpose in the calculator. Each method proposes solutions, and only those that satisfy the equation at many points are used.
- [odesys.ts](../src/engine/odesys.ts) solves linear systems through eigenvalues and generalized eigenvectors, and checks each formula by putting it back. It also finds and names equilibrium points, and prepares the paths of a phase portrait, which [Phase.tsx](../src/ui/Phase.tsx) draws.
- [multipoly.ts](../src/engine/multipoly.ts) finds common divisors and factors of polynomials with several letters. It puts a large number in place of one letter, solves the smaller problem and reads the letter back from the digits. Only results that divide exactly are used.
- [continuity.ts](../src/engine/continuity.ts) lists the places where a part of a function can break, and judges each by its two limits and its value.
- [infsum.ts](../src/engine/infsum.ts) tests for convergence, then looks for an exact value. That value is used only when adding the terms with numbers agrees.
- [regions.ts](../src/engine/regions.ts) integrates from the inside out and measures the whole region again with numbers. [vector.ts](../src/engine/vector.ts) turns line and surface integrals into such integrals.

## Numerical methods

[engine/numerical/](../src/engine/numerical) holds the methods and the page's questions apart from each other.

- `roots.ts`, `interpolate.ts`, `quadrature.ts`, `optimise.ts`, `steppers.ts` and `pde.ts` are the methods. They take plain functions and numbers, record every step, and know nothing of expressions.
- `topics.ts` lists the topics with their boxes, methods and examples. The page, the menus and the command search are built from it.
- `curves.ts`, `peaks.ts`, `paths.ts` and `grids.ts` read a question through the shared parser, run the chosen method and a second one, measure or estimate the error, and return a `NumAnswer`: plain data with facts, warnings, plots and tables. [Numerical.tsx](../src/ui/Numerical.tsx) draws it without any mathematics of its own.
- The "true" value comes from the exact engine or from a sharper method where one exists. Otherwise the error is marked as estimated.
- [nlfit.ts](../src/engine/nlfit.ts) fits a formula with letters. Slopes come from the symbolic derivative. Letters that only multiply something are solved for directly, and the rest are searched from many starting points with the Levenberg-Marquardt code of curvefit.ts. It runs in the worker.

## Curve fitting and optimization

- [fitmore.ts](../src/engine/fitmore.ts) holds the list of shapes with their formulas and starting points, the tests of the residuals, shrinkage by coordinate descent, and the comparison. Shapes are fitted by `fitOwn` of nlfit.ts, so weights, robust fits, errors in x and limits on letters are written once. `solve` in fit.ts does the same for lines and polynomials.
- [engine/optimize/](../src/engine/optimize) follows the pattern of the numerical methods. `lp.ts` (exact simplex and interior point) and `nlp.ts` (nonlinear methods, optimality conditions, convexity) are methods on plain numbers. `limits.ts` reads goals and limits through the shared parser. `linear.ts`, `curved.ts` and `network.ts` answer the questions, and `topics.ts` lists them.
- Answers are the same `NumAnswer` as on the Numerical page, with a `proof`, a `region` and `steps`. [Numerical.tsx](../src/ui/Numerical.tsx) draws both pages, and `homeOf` in [state/numerical.ts](../src/state/numerical.ts) says which page a topic belongs to.
- [nl/optimize.ts](../src/nl/optimize.ts) turns sentences into questions, and picks linear, whole-number or nonlinear programming from the formulas.

## Number theory, graph theory and discrete mathematics

- [engine/integers/](../src/engine/integers) and [engine/discrete/](../src/engine/discrete) follow the same pattern of topics as the numerical methods, on `bigint` and exact fractions. `core.ts` has the methods on plain numbers, and `calc.ts` offers some of them to the calculator, with short names so that programs of the user keep theirs.
- Answers are the same `NumAnswer`, with a `pattern` (a grid of colored cells) or a `diagram` (nodes and lines) where one helps. [Figures.tsx](../src/ui/Figures.tsx) draws both.
- [engine/graphs/](../src/engine/graphs) knows nothing of the drawing except the places of the nodes. `graph.ts` has the data, typed edges, matrices, ready-made kinds and layouts. `measure.ts`, `planar.ts` and `hard.ts` hold the methods. `algos.ts` lists the questions; `analyze` answers one with colors for the drawing and the frames of its steps. It runs in the worker (job `net`).
- Searches in `hard.ts` share one budget of steps, so the page never hangs. An answer is called proved only when the search was complete.
- [Networks.tsx](../src/ui/Networks.tsx) is the page and [NetDraw.tsx](../src/ui/NetDraw.tsx) the drawing. The words are in `numbers.ts`, `graphs.ts` and `discrete.ts` of [src/nl/](../src/nl).

## Computational geometry and complex analysis

- [engine/shapes/](../src/engine/shapes) has `points.ts` (methods on plain numbers), `exact.ts` (triangles, conics, planes, maps and curvature on expressions) and `figures.ts` (solids, sets of points, polygons).
- [engine/complex/](../src/engine/complex) has `plane.ts`, which compiles an expression to a function on pairs of numbers, and `analysis.ts`. The main engine treats letters as real, so conj, re, im and abs are found before anything is simplified, and a simplified form is used only when it has the same values in the complex plane.
- Answers add `drawings` (points, lines and areas, where `move` lets points be dragged) and `hues` (a function as colors). [Figures.tsx](../src/ui/Figures.tsx) draws them. The words are in `shapes.ts` and `complex.ts` of [src/nl/](../src/nl).

## Tensors, abstract algebra and specialized solvers

- [engine/tensors/](../src/engine/tensors): `arrays.ts` (arrays, index notation, decompositions), `fields.ts` (coordinates, metrics, forms, on expressions), `bodies.ts` (stress, inertia, sensitivities) and `eigen.ts`.
- [engine/abstract/](../src/engine/abstract): `groups.ts` works on multiplication tables, and on a chain of stabilizers for large permutation groups. `rings.ts` has polynomials modulo p, finite fields and Gröbner bases. `spaces.ts` stores sets of points as bits, and finds homology with the Smith normal form on `bigint`.
- [engine/special/](../src/engine/special): `control.ts` (variations, control, dynamic programming, separation), `inform.ts` (information, codes, statements) and `money.ts`. In `solveIdentity` a proof by rewriting always wins over a trial, and a counterexample must agree at 40 and at 160 digits.
- The pages are lists of topics like the others. The words are in `tensors.ts`, `abstract.ts` and `special.ts` of [src/nl/](../src/nl).

## Geometry, programs and the Math Box

- [geometry.ts](../src/engine/geometry.ts): a figure is a list of objects, and each one names the earlier objects that it is built from. `shapes()` works all of them out in one pass, so moving a point is only a change to its coordinates. `Builder` adds objects, for the tools and for typed lines alike; the ready-made figures are typed lines.
- [pyread.ts](../src/engine/pyread.ts) and [pyrun.ts](../src/engine/pyrun.ts): programs in the style of Python. The first builds a tree from tokens and indentation. The second turns the tree into functions and runs them in the worker with a time limit. Plain arithmetic on fractions and decimals skips the engine; letters without a value, roots and the calculator's functions go through `simplify`.
- [script.ts](../src/engine/script.ts): decides which language a program is in, from a mark on the saved program and from its text.
- [lessons.ts](../src/ui/lessons.ts): the language guide on the Programs page. A test runs its code and compares the output.
- [program.ts](../src/engine/program.ts): the earlier language, kept for saved programs. It reads a program into steps, then runs them in the worker with a time limit. Expressions use the calculator's parser and `simplify`. Rationals and decimals take a short cut that skips the engine, which makes loops fast.
- [chance.ts](../src/engine/chance.ts) and [numberline.ts](../src/engine/numberline.ts): random tries with an optional seed, exact counts of the equally likely results, and solutions as pieces of a line.
- [sequence.ts](../src/engine/sequence.ts): a(n-1) becomes a variable before parsing, so rules use the normal grammar. Each term is simplified exactly until it grows long, and then computed in doubles.
- [engine/calc/](../src/engine/calc): the functions of the calculator line beyond the base. `define.ts` registers a function with its rule, group, example and text. `lists.ts`, `whole.ts`, `algebra.ts`, `linear.ts`, `everyday.ts` and `extra.ts` mostly call the engines of the other pages. `special.ts` has special functions to any number of digits, and `quick.ts` the fast versions for graphs. `units.ts` gives a line with units to the quantity engine. A function marked `soft` is a name only in front of a bracket, so its letters stay free for variables.
- [lineHelp.ts](../src/ui/lineHelp.ts): suggestions, and leaving a unit while typing.
- [finance.ts](../src/engine/finance.ts): one equation for loans and savings, solved for any of its five quantities.
- [curvefit.ts](../src/engine/curvefit.ts): logistic and sine fits. A grid of starting points with the linear part solved, then Levenberg-Marquardt. The logistic fit is tested against certified NIST values.

## Automata

[engine/automata/](../src/engine/automata) knows nothing of the drawing except the places of the states.

- `machine.ts`: a machine is a list of states and a list of rules. Rules between the same two states share one arrow only on the drawing. The same file reads typed rules.
- `run.ts`: returns every step with all branches, and each branch knows its parent, so the page can go back and forth and mark the way to acceptance. Repeated situations are dropped, which also finds Turing machines that go in circles. Branches of a pushdown automaton that need more input than is left are dropped.
- `convert.ts`: works on a complete table of a deterministic automaton. Union, intersection, difference and comparison all use one product of two tables.
- `regex.ts` and `grammar.ts`: readers, Thompson's construction, parse trees from a table of all parts of the word, and Chomsky normal form.
- `layout.ts`: places states in columns and bends arrows round states. `jff.ts` reads and writes JFLAP files.

## Addresses and windows

[state/pages.ts](../src/state/pages.ts) lists the workspaces. The menu bar, the All features page, the side bar and the command search are all built from it, and `RAIL` holds what the side bar shows by default. [state/route.ts](../src/state/route.ts) keeps the workspace in the address (`#cas`, `#graph`), so Back works and any workspace can have its own window. The workspace is not saved in the session. When one window saves, the others load the shared data through the browser's `storage` event.

## Notebook and export

[src/notes](../src/notes) has no drawing and no React.

- `plan.ts` goes through the blocks from the top, gives each the names defined above it, and makes a key from the block, the names that it uses and the settings. An answer with another key is old. So there is no graph of dependencies to keep up to date.
- `file.ts` writes and reads `.umnb` files. A file is untrusted: every field is checked, and unknown blocks are left out and counted.
- `latex.ts` has one list of parts (formulas, facts, tables, pictures) for every kind of answer, used by LaTeX and by saved copies.
- `code/` writes Python and R. `writer.ts` keeps the imports and names, `blocks.ts` the kinds of blocks, `topics.ts` and `stats.ts` the pages. Names inside a block stay inside a function, so that they cannot change the notebook's own.
- Charts of every page are read from the screen as a `Picture` ([picture.ts](../src/graph/picture.ts)) by [capture.ts](../src/ui/capture.ts), and written as SVG or by [pdf.ts](../src/graph/pdf.ts) as PDF.
- Random numbers of the engine come from [random.ts](../src/engine/random.ts), which can be given a start number.
- [state/notes.ts](../src/state/notes.ts) keeps notebooks in IndexedDB, and [state/collect.ts](../src/state/collect.ts) turns the page on the screen into a block.

## Conventions

- Statistics: `stdev` and `variance` are the population versions, and `sstdev` and `svariance` divide by n − 1. Percentiles interpolate between ordered values, as spreadsheets do, and quartiles follow the fx-991.

- Unknown symbols are assumed real.
- `log` is base 10, `ln` is natural, and `log(x, b)` has base `b`. `log2(x)` has base 2, for every whole number from 2 up that stands between `log` and a bracket. `log 2(x)` with a space is log(2x).
- Implicit multiplication has the same precedence as `*`: `1/2x` is `(1/2)x`. The input is always echoed in textbook notation, so the reading is visible.
- `x^(1/3)` is the principal complex power; `cbrt(x)` and `root(x, n)` give the real root. Graphs use the real root.

## Adding a module

Units: [engine/units.ts](../src/engine/units.ts) holds the one list of units, each with an exact factor, a power of π and nine exponents, and reads and converts them. [engine/measure/quantity.ts](../src/engine/measure/quantity.ts) reads formulas with units, calculates in SI units, and follows the dimensions beside the value. A letter without a unit becomes an unknown, which the equations settle.

Signals: [engine/signals](../src/engine/signals) holds the Fourier and Signals page. `pieces.ts` splits a formula with |t|, steps and pulses into smooth pieces, `transform.ts` has the rules for exact transforms, and `series.ts` integrates each piece for the coefficients of a series. `fft.ts` has the fast transform (powers of two directly, other lengths by Bluestein), windows and convolution, and `filters.ts` designs filters from poles and zeros and runs them in sections of order two. `formula.ts` and `work.ts` turn these into answers.

Transforms: [engine/transforms](../src/engine/transforms) holds the Laplace and Z-Transforms page, on top of the pieces of the signals engine. `fractions.ts` finds exact partial fractions, or decimal ones when the roots have no formula. `laplace.ts` and `zeta.ts` have the rules for each transform and its inverse, with the region of convergence. `solve.ts` turns them into answers and checks each one in a second way: an integral, long division, or the equation itself.

Wavelets: [engine/wavelets](../src/engine/wavelets) holds the Wavelets page. `bank.ts` builds the filters of each wavelet from the roots of Daubechies' polynomial and has the discrete transform, its inverse, packets and pictures. `more.ts` has the transforms of lists, continuous wavelets, the chirp Z-transform and the Radon transform, on top of the fast transform of the signals engine. `formula.ts` has the rules for Hilbert, Mellin and Hankel transforms.

Control: [engine/controls](../src/engine/controls) holds the Control page. `core.ts` has systems as polynomials and matrices, roots, exact time steps, loops with delays, margins and Riccati equations. `view.ts` turns them into facts and plots. `classic.ts` has models, stability, responses, frequency plots and root locus, `design.ts` the controllers, `digital.ts` systems in steps, `modern.ts` predictive control, Kalman filters and robust control, and `blocks.ts` reads and draws block diagrams, which [BlockChart.tsx](../src/ui/BlockChart.tsx) shows.

Electrical: [engine/circuits](../src/engine/circuits) holds the Electrical page. `net.ts` reads parts and builds the equations of node voltages and branch currents with complex numbers. `sim.ts` has the laws of diodes and transistors with Newton’s method, and steps in time by the TR-BDF2 rule. `circuit.ts` holds the methods of the circuit topic, with `formula` for letters, `scheme.ts` places the drawing, and `basic.ts`, `power.ts` and `devices.ts` hold the other topics. [engine/measure/amount.ts](../src/engine/measure/amount.ts) reads and shows values with units and prefixes for all engineering pages. `CircuitChart.tsx` draws the symbols, and `LineEdit.tsx` changes a line from a picture, also for block diagrams.

Mechanical and Civil: [engine/mechanics](../src/engine/mechanics) holds both pages. `mech.ts` and `civil.ts` list the topics. `frame.ts` solves plane bars by the stiffness method, and `beam.ts` and `truss.ts` read the lines and use it. `section.ts` has sections, stresses and columns, `site.ts` surveying, earthworks and channels, `force.ts` free bodies and friction, `motion.ts` energy, motion and vibration, `solids.ts` stress and torsion, `heat.ts` heat, gases and engines, `water.ts` the equations of IAPWS for boiling water, and `fluid.ts` liquids at rest and in pipes. `kit.ts` has the shared parts for values, steps and drawings.

Chemical: [engine/chemistry](../src/engine/chemistry) holds the page. `chem.ts` lists the topics. `elements.ts` reads formulas, `reactions.ts` balances with exact numbers, and `basics.ts` has moles, yields, solutions and pH. `kinetics.ts` has rates, reactors and the stiff solver for several reactions, `states.ts` the cubic equations and phase equilibrium, `thermo.ts` heats and equilibrium of reactions, `flows.ts` the flowsheet, `columns.ts` distillation, absorption, extraction, drying and diffusion, and `data.ts` the tables.

Bayesian analysis: [engine/bayes](../src/engine/bayes) holds the page. `laws.ts` has the laws with their slopes and quantiles, `basic.ts` the exact posteriors, `line.ts` regression and Bayes factors, `own.ts` reads and fits models that a person writes, and `mcmc.ts` has the samplers and the checks of the draws.

Equations on 2D shapes: [engine/pde2](../src/engine/pde2) holds the page. `mesh.ts` fills shapes with triangles, `fem.ts` builds and solves the equations, `read.ts` reads shapes and edges and makes the pictures, `solve.ts` has the topics in one unknown and own equations, and `flow.ts` slow liquids. The answer carries `sheets`, which [Sheets.tsx](../src/ui/Sheets.tsx) paints. The drawing pad is there too.

Uncertainty and sensitivity: [engine/unsure](../src/engine/unsure) holds the page. `inputs.ts` reads inputs and formulas and makes even points, `spread.ts` has runs through formulas and the sensitivity methods, and `curves.ts` models over time and with chance. The typed requests of these three pages are in [research.ts](../src/nl/research.ts).

Dynamical systems: [engine/dynamics](../src/engine/dynamics) holds the page. `core.ts` reads the equations and has the steps in time, resting places and exponents, `paths.ts` cycles, paths, exponents and sections, and `regions.ts` bifurcation diagrams, basins and fractals. The answer carries `rasters` and `orbits`, which [Rasters.tsx](../src/ui/Rasters.tsx) draws.

Statistical models: [engine/statmodels](../src/engine/statmodels) holds the page. `core.ts` reads tables and terms, `glm.ts` has the generalized linear models, `mixed.ts` mixed effects, `survival.ts` curves and the Cox model, and `series.ts` time series and forecasts.

Study planning: [engine/study](../src/engine/study) holds the page. `chance.ts` has the laws of tests when there is an effect, `power.ts` sizes and effects, `tests.ts` rank tests, comparisons and corrections, `again.ts` bootstrap and permutation, and `assign.ts` random plans. The typed requests of the last three pages are in [studies.ts](../src/nl/studies.ts).

Machine learning: [engine/learn](../src/engine/learn) holds the page. `data.ts` reads tables, `models.ts` has the methods, `groups.ts` clustering and principal components, and `score.ts` cross-validation and scores.

Algorithm lab: [engine/algos](../src/engine/algos) holds the page. Each method records its steps while it runs, and `play.ts` turns them into frames. `growth.ts` fits laws to counted work.

Logic: [engine/sat](../src/engine/sat) holds the page. `cdcl.ts` is the solver with learned clauses, `logic.ts` turns conditions into clauses, `ints.ts` whole numbers, and `plan.ts` schedules. The typed requests of these three pages are in [learning.ts](../src/nl/learning.ts).

A page that is a list of topics is entered once, in [engine/workbenches.ts](../src/engine/workbenches.ts). [engine/model/](../src/engine/model) is the newest example. A box with `slide` gets a slider, and `runLive` in [state/actions.ts](../src/state/actions.ts) solves again while it moves. The charts of the data table are prepared in [state/charts.ts](../src/state/charts.ts), without drawing, and drawn in [Dataviz.tsx](../src/ui/Dataviz.tsx).

1. Add functions to the registry in [src/engine/functions.ts](../src/engine/functions.ts). They become available in the calculator, graphs, matrices and natural language.
2. Add a workspace in `src/ui/`, reading shared objects from the store.
3. Add phrases to [src/nl/interpret.ts](../src/nl/interpret.ts).
4. Add tests against known values.
