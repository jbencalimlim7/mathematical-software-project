# Status of the base

What exists after the first development step (phases 1 to 3 and the core of phase 4), how it was checked, and what it does not do yet.

## What works

**Calculator.** Textbook editor, plain keyboard input and a three-layer keypad (2nd and 3rd keys) on one input. Exact answers (fractions, radicals, pi, e, complex) with decimals beside them, up to 200 digits. History with replay, Ans, M+ / M- / MR / MC, stored variables and user functions, DEG / RAD / GRAD, Norm / Fix / Sci / Eng, rectangular and polar complex numbers. Long calculations can be stopped.

**fx-991 style tools.** CALC and SOLVE, equations (polynomials to degree 4, linear systems to 4 unknowns, inequalities), table, one-variable statistics, regression, distributions, Base-N with logic, vectors, unit conversion, CODATA 2022 constants, spreadsheet, ratio. Verify works by typing an equation or an inequality.

**Graphs, 2D.** y = f(x), x = f(y), implicit, inequality, piecewise, polar, parametric, points that can be dragged, vector fields and contour maps. Sliders with animation, trace, logarithmic axes, polar grid. Analysis gives domain, range, intercepts, extrema, inflections, intervals, asymptotes, derivative, tangent, area and intersections. Export to PNG, SVG and PDF. An on-screen keyboard and a list of common functions help to enter expressions. Derivatives, integrals and sums can be drawn too.

**Graphs, 3D.** Cartesian, parametric, implicit, spherical and cylindrical surfaces, space curves, vector fields, contour lines and highlighted intersections. Export to PNG.

**Matrix workbench.** Editor with exact, symbolic and complex entries, paste from a spreadsheet, CSV import and export, generators. Arithmetic, properties, eigenvalues, decompositions, matrix functions, direct and iterative solvers, vector spaces. Row-operation player, heat map, transformation, projection and basis pictures. Most operations check their own result, for example A·A⁻¹ = I, and show the check.

**Words.** Phrases such as "derivative of x^2 sin x", "plot x^3 - 3x from -4 to 4" or "eigenvalues of A" are read by fixed rules. No AI service is used, and nothing leaves the computer. A phrase that is not understood is reported, not guessed.

**Guide.** The question mark at the top opens the [user guide](GUIDE.md), with examples that run when you select them.

## How it was checked

- Automated tests cover arithmetic, algebra, calculus, matrices, language, graphs, the stored session, every calculator and graph key, every common function, and the examples in the guide. Run them with `npm test`.
- By hand, in one Chromium-based browser: every tool, every matrix operation on a 3 × 3 example, the graph types, all exports, undo, stop, both themes, and widths of 375, 390 and 1440 pixels without sideways scrolling.
- The production build was opened, and it answered a question in words.

Not checked: Firefox, Safari, a real phone, a screen reader, and the exported PDF in a range of viewers.

## Known limits

| Area | Limit |
|---|---|
| Algebra and calculus | Only what the base needs. Limits, series, differential equations and a full step-by-step solver belong to phase 5. An integral without a known exact form is computed numerically and marked so. |
| Graph analysis | Exact where shown for x-intercepts and the derivative. Range, extrema and intervals are numerical and refer to the visible part. It works on y = f(x) only. |
| 3D | Meeting lines are not highlighted between two implicit surfaces. 3D exports to PNG only. |
| Speed | 2D sampling and 3D meshing run on the main thread, with a coarser mesh during movement. Many implicit surfaces at once can feel slow. |
| Matrices | Up to 50 × 50. Large exact or symbolic problems can reach the time limit and are then stopped. |
| Some decompositions | QR solving, SVD, Schur, Hessenberg, polar, exponential and logarithm use double precision and are marked numerical. |
| Statistics tool | Double precision. |
| Spreadsheet | Columns A to H, 20 rows. |
| Undo | Covers variables, graphs and matrices, not the calculation history. |
| Storage | The session is saved in this browser only. |
| Words | English, and the phrases the rules know. |
