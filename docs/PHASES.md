# Phase plan

The long-term goal is one mathematical environment in which every tool shares the same expressions, variables, data and history. This file says what each phase contains, what changed from the original plan, and why. [STATUS.md](STATUS.md) says what is done, how it was checked and what is limited.

## Overview

| Phase | Content | State |
| --- | --- | --- |
| **1. Base** | Shared engine, scientific calculator, 2D graphs, matrix workbench, questions in words | Done |
| **2. 3D graphing, statistics and probability** | A 3D Graph section and a Statistics section | Done |
| **3. Algebra, calculus, geometry and programs** | Interactive geometry, programs and a Math Box, and a Computer Algebra System page for the solvers, limits, series, integration steps, multiple integrals, vector calculus, differential equations | Done |
| **4. Numerical methods** | Root finders, interpolation, differentiation, quadrature, optimisation, ODE and PDE solvers, nonlinear least squares | Done |
| **5. Engineering, transforms and specialised mathematics** | Automata (done), units in the engine, transforms, control, number theory, graph theory | Started |
| **6. Tutor and richer input** | Hints, practice, answer checking, handwriting, image and voice | Planned |
| **7. Workspace, export and public launch** | Sessions, panels, notebooks, reports, desktop packaging, search engine optimisation (SEO) | Planned |

Commit messages use these numbers: `phase 2: activity description`.

## Phases in detail

### Phase 1: Base (done)
Shared expression engine, scientific calculator, graphing calculator, matrix workbench, and natural language input over all of them.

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
- **Numerical**, a page with seven topics and 49 methods: roots, interpolation, derivatives, integrals, minimum and maximum, ordinary differential equations, and partial differential equations with boundary value problems (finite differences and finite elements).
- Results come with a known or estimated error, a convergence chart, a table of the steps, and a second method on the same question. Interpolation through points of your own has no convergence chart, because no more points are known. Warnings cover instability, stiffness, rounding, saddles, multiple roots and the Runge phenomenon.
- Step limits, tolerances and grids can be set.
- **Nonlinear least squares** with any formula on the Fit page of Statistics.
- The page opens from the Features menu. It is not in the side bar at first, so that the side bar stays short.

### Phase 5: Engineering, transforms and specialised mathematics (started)
**Automata (done)**, a page that works like JFLAP: draw finite automata, pushdown automata and Turing machines, and run words step by step with all branches. Deterministic and minimized automata, complement, reversal, union, intersection, difference and comparison. Regular expressions, context-free grammars with parse trees and Chomsky normal form, and JFLAP files. Requested by the project owner, and built first in this phase because it needs nothing from the rest.

Still to come: quantities with units as engine values, so that dimension checks happen inside the engine. Circuits, beams, stoichiometry, control systems, Fourier, Laplace and Z transforms, number theory, graph theory.

### Phase 6: Tutor and richer input
An optional language model that emits `Intent` objects, hints, practice problems, answer checking, handwriting, image and voice input.

### Phase 7: Workspace, export and public launch
Several sessions and tabs, split and floating panels, notebooks, LaTeX and PDF reports, custom shortcuts and toolbars, desktop packaging.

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
| 7: engineering, transforms, specialised mathematics | Phase 5 |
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
| SEO waits for the end of phase 7. | Requested by the project owner. The site is online, but should not appear in searches while features are still being added. |
| Algebra and calculus come before the tutor. | A tutor can only explain steps that an engine can produce. |
| The final audit is a gate at the end of **every** phase. | Errors in a shared engine spread to everything above it. |

## Gate at the end of each phase

1. Every new operation has a test against a known value or a mathematical identity.
2. Invalid input gives a clear error, never a wrong number.
3. Cross-module workflows still pass.
4. The user guide covers the new sections, and its examples run as tests.
5. The status document lists known limits honestly.
