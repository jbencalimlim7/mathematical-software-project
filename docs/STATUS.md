# Status

What exists after phase 1 (the base), phase 2 (3D graphing, statistics and probability), phase 3 (algebra, calculus, geometry and programs) and phase 4 (numerical methods), how it was checked, and what it does not do yet. See the [phase plan](PHASES.md) for what comes next.

## What works

**Home and navigation.** Home gives an overview of the features, and live examples that the engine works out when the page opens. A menu bar holds every feature, editing, view, settings and help. The All features page lists each feature with its tools and solvers, finds them by name, and has a switch for each one that puts it in the side bar. Home to Geometry are there by default.

**UltraCalc (the calculator).** Textbook editor, plain keyboard input and a three-layer keypad (2nd and 3rd keys) on one input. Exact answers (fractions, radicals, pi, e, complex) with decimals beside them, up to 200 digits. History with replay, Ans, M+ / M- / MR / MC, stored variables and user functions, DEG / RAD / GRAD, Norm / Fix / Sci / Eng, rectangular and polar complex numbers. Long calculations can be stopped.

**Computer Algebra System.** Twenty-five solvers in five groups. Equations: one equation, systems, inequalities, and solving near a guess. Algebra: simplify, expand, factor, substitute, divide polynomials, common divisor, partial fractions. Factoring, cancelling and common divisors work with several letters. Calculus: derivative, indefinite integral, definite integral, limit, continuity, series, sum, product. Infinite sums are tested for convergence first, then given exactly where a formula is known. Several variables: double and triple integrals in four kinds of coordinates, gradient, Laplacian, divergence, curl, potential, line and surface integrals. Differential equations: linear, separable, Bernoulli, homogeneous, exact, constant coefficients of any order and Cauchy-Euler, with starting values, a slope field, and a numerical solution when no formula is found. Systems of first-order equations: formulas for constant coefficients, equilibrium points with their type, phase portraits for two letters, and a numerical solution from starting values. Answers come with working where the engine can give it, and with a check where one exists. Results go to the 2D graph or to UltraCalc. The page can run in its own window, and windows of the same browser share variables, graphs and data.

**Numerical methods.** Seven topics with 49 methods: roots, interpolation, derivatives, integrals, minimum and maximum, ordinary differential equations and systems, and the heat, wave, Laplace and Poisson equations with boundary value problems. Answers come with a known or estimated error, a convergence chart, the steps in a table and a comparison with a second method. Interpolation through points of your own has no convergence chart, and a run that became unstable shows a warning in place of an error. Warnings name instability, stiffness, rounding and other traps, and say what to change.

**fx-991 style tools.** CALC and SOLVE, equations (polynomials to degree 4, linear systems to 4 unknowns, inequalities), table, quick statistics, regression and distributions, Base-N with logic, vectors, unit conversion, currency conversion with daily reference rates, CODATA 2022 constants, spreadsheet, ratio. Loans and savings: any of payment, amount, time, rate and end amount from the others, with a schedule in cents. Verify works by typing an equation or an inequality.

**Graphs, 2D.** y = f(x), x = f(y), implicit, inequality, piecewise, polar, parametric, points that can be dragged, vector fields and contour maps. Sliders with animation, trace, logarithmic axes, polar grid. Analysis gives domain, range, intercepts, extrema, inflections, intervals, asymptotes, derivative, tangent, area and intersections. Export to PNG, SVG and PDF. An on-screen keyboard and a list of common functions help to enter expressions. Derivatives, integrals and sums can be drawn too.

**3D Graph.** Cartesian, parametric, implicit, spherical and cylindrical surfaces, space curves, points and vector fields. A 2D equation such as y = x² stands up as a wall. Separate limits for each axis, automatic height, true proportions, contour lines, and highlighted lines where surfaces meet, also between two implicit surfaces. A click reads a point. Study gives partial derivatives, gradient, directional derivative, tangent plane, normal line, critical points with their type, highest and lowest points, volume, average height, surface area, and for curves length, velocity, acceleration and curvature. Cuts with a plane open in the 2D graph. Export to PNG.

**Statistics.** One data table with paste, CSV import and export, and example sets. Describe: mean, median, mode, sample and population deviation and variance, range, quartiles, percentiles, skewness, kurtosis, outliers, confidence interval of the mean, correlation and covariance tables, histogram, box plots and normal quantile plot. Fit: linear, multiple and polynomial regression with standard errors, intervals and predictions, seven other curve shapes, among them logistic and sine, nonlinear least squares with any formula, and residual plots. Tests: one mean (t and z), two means (Welch and pooled), paired, one and two proportions, ANOVA, chi-square for fit and independence, correlation, two variances. Each test gives a sentence, a p-value, a confidence interval where one applies, and the working. Every chart has readable values and saves as PNG.

**Probability.** Normal, t, chi-square, F, exponential, uniform, gamma, beta, binomial, Poisson, geometric and hypergeometric distributions, with density, cumulative values, inverse and a shaded picture. Counting, two events, Bayes' theorem and expected value with exact answers.

**Geometry.** Points, lines, rays, segments, vectors, circles, polygons and regular polygons; midpoints, crossings, perpendiculars, parallels, bisectors and tangents; distances and angles; reflection, rotation, translation, enlargement; loci. Objects follow when a point moves, by mouse, touch or arrow keys, and undo takes a whole movement back. Every object can also be typed. Nine ready-made figures. Export to PNG, and equations go to the 2D graph.

**Programs.** An editor with colours, line numbers and automatic indents, and a language in the style of Python: input, conditions, loops, functions, lists, dictionaries, text with formats, and matrices. A language guide beside the editor has 18 short lessons with code to try. Fractions and roots are exact, and numbers with a point are decimals. Programs saved in the earlier style still run. Programs print, draw points, make graphs and store results in the calculator. Errors name the line and say what to write. Nine examples.

**Math Box.** Up to ten dice or coins and 100 000 tries, compared with exact chances, repeatable with a class code. Number line for up to three conditions with their overlap and union. Unit circle and half circle with exact values, and a clock. Sequences by a formula or by recursion, also two that use each other, with up to 1000 terms, a cobweb with fixed points, and a graph of one against the other.

**Matrix workbench.** Editor with exact, symbolic and complex entries, paste from a spreadsheet, CSV import and export, generators. Arithmetic, properties, eigenvalues, decompositions, matrix functions, direct and iterative solvers, vector spaces. Row-operation player, heat map, transformation, projection and basis pictures. Most operations check their own result, for example A·A⁻¹ = I, and show the check.

**Words.** Phrases such as "derivative of x^2 sin x", "eigenvalues of A", "histogram of score" or "P(X < 70) if normal with mean 65 and sd 8" are read by fixed rules. No AI service is used, and nothing you type leaves the computer. Only currency conversion uses the network: it loads a table of exchange rates from [Frankfurter](https://frankfurter.dev) and sends no amount and no currency. A phrase that is not understood is reported, not guessed.

**Guide.** The question mark at the top opens the [user guide](GUIDE.md) at the part for the current screen. It starts from what you want to do, can be searched, and has examples that run when you select them.

## How it was checked

- Automated tests cover arithmetic, algebra, calculus, matrices, language, 2D and 3D graphs, statistics, tests, distributions, probability, the data table, the stored session and its move from phase 1, every calculator and graph key, every common function, and the examples in the guide. Run them with `npm test`.
- By hand, in one Chromium-based browser: every tool, every matrix operation on a 3 × 3 example, the graph types, all exports, undo, stop, both themes, and widths of 375, 390 and 1440 pixels without sideways scrolling.
- For phase 2, in the production build: both new sections in both themes, and all five workspaces at 375 pixels without sideways scrolling.
- For phase 3 so far, in the development build: every example of every solver, the words bar, the Back button, two windows side by side, and all seven pages at 375 pixels without sideways scrolling.
- For Geometry, Programs and the Math Box, in the development build: drawing and moving a figure with the mouse, a ready-made locus, programs that work and that fail, dice, number line, circle and clock, and all three pages at 375 pixels. Touch gestures with two fingers were not tried on a real device.
- For phase 4: every method against known values or its known order of convergence, and the nonlinear fits against certified NIST values. In the production build: every example of every topic, sentences in the words bar, the way to the graphs and to UltraCalc, fits with a formula, both themes, and 375 pixels without sideways scrolling.

Not checked: Firefox, Safari, a real phone, a screen reader, and the exported PDF in a range of viewers.

## Known limits

| Area | Limit |
|---|---|
| Algebra and calculus | Working is shown for the common methods, and not every answer has it. An integral without a known exact form is computed numerically and marked so. Limits cover functions of one variable; a limit with the gamma function at one of its poles is not found. Partial fractions need numbers as coefficients. Letters in an answer are taken as positive where a sign matters, and a note says so. Factoring with several letters covers up to four letters and the power 12, over the fractions. Power series solutions of differential equations are not there. |
| Continuity | Functions of one variable. Functions that repeat are tested between -10 and 10. Where no exact zero is found, breaks are searched with numbers between -100 and 100. |
| Infinite sums | Exact values for geometric and exponential types, quotients of polynomials with suitable zeros, and their alternating forms. Other sums are added with numbers, and some cannot be decided. How fast terms shrink is judged from values where no exact limit applies. No infinite products. |
| Numerical methods | Double precision, about 16 digits. An estimated error is a judgement from two results, not a proof. A root finder gives one root at a time. Minima are local. Partial differential equations are in one space dimension with time, or on a rectangle, with fixed values on the edges. Boundary value problems must be linear and of second order. |
| Several variables | Regions are given by ranges, not by an inequality. A region integral without a formula is measured with about 5 to 9 correct digits. A potential is found only where its integrals have formulas. |
| Systems of differential equations | First-order equations. Formulas need constant coefficients and eigenvalues with a formula. Equilibrium points of other systems with two letters are searched between -10 and 10. |
| Graph analysis | Exact where shown for x-intercepts and the derivative. Range, extrema and intervals are numerical and refer to the visible part. It works on y = f(x) only. |
| 3D | Regions with < or > are drawn in 2D only. Study works on the visible square, and volume and area are numerical. Critical points are searched numerically, so a very narrow one can be missed. A cut opens in 2D only when the surface has an equation in x, y and z. Export is PNG only. |
| Speed | 2D sampling and 3D meshing run on the main thread, with a coarser mesh during movement. Many implicit surfaces at once can feel slow. |
| Matrices | Up to 50 × 50. Large exact or symbolic problems can reach the time limit and are then stopped. |
| Some decompositions | QR solving, SVD, Schur, Hessenberg, polar, exponential and logarithm use double precision and are marked numerical. |
| Geometry | Double precision, so measurements are decimals. Up to 300 objects. A locus has 360 steps, and a point cannot be placed on where a locus crosses another curve. |
| Programs | A run ends after 10 seconds, 2000 printed lines, 5000 points or 30 graphs. Input is asked before the start, not during the run. Functions can call themselves 1000 levels deep. Classes, try, sets, files, generators and modules other than math, random and fractions are not included. |
| Sequences | Terms are exact while they are short, then double precision. Patterns are read from the terms and are not proofs. No general formula is derived from a recursion. |
| Loans and savings | Equal payments and one rate. No fees, changing rates, or cash flows of different sizes. Not financial advice. |
| Logistic and sine fits | Coefficients come without standard errors. Sine finds up to 200 waves in the data, and needs at least a third of one. |
| Fits with your own formula | One input and up to 8 letters. The search starts from many places but can still miss the best values, and then start values help. Standard errors are approximate. |
| Statistics | Double precision. Up to 5000 rows and 30 columns of numbers; there are no text columns, so groups go in separate columns. No multiple comparisons after ANOVA and no tests based on ranks. |
| Spreadsheet | Columns A to H, 20 rows. |
| Two windows | The last change wins when both windows change the same thing. A change in one window clears undo in the other. |
| Undo | Covers variables, graphs, matrices, data, figures and programs, not the calculation history. |
| Storage | The session is saved in this browser only. |
| Words | English, and the phrases the rules know. |
