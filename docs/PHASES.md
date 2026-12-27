# Phase plan

The long-term goal is one mathematical environment in which every tool shares the same expressions, variables and history. This file says what each phase contains, what changed from the original plan, and why.

## What changed from the original plan

| Change | Reason |
| --- | --- |
| Phases 1 to 3 and the core of Phase 4 are built together as **the base**. | They share one engine. Building them together tests that the engine really is shared. |
| The app shell from Phase 8 (shared variables, history, command palette, themes, saved session) moves into the base. | Retrofitting shared state into finished modules is the most expensive kind of rework. |
| Casio fx-991 coverage is an explicit base requirement. | It pulls forward statistics, distributions, equation solving, tables, unit conversion and number bases at calculator depth. |
| Natural language is a **deterministic grammar** first. A language model comes later and is optional. | It works offline and is testable, and it cannot invent a number. A model added later only has to produce the same `Intent` objects. |
| Symbolic algebra and calculus (old Phase 5) come before the AI tutor (rest of old Phase 4). | A tutor can only explain steps that an engine can produce. |
| The final audit becomes a gate at the end of **every** phase. | Errors in a shared engine spread to everything above it. |

## Phase order

### Base (this build)
Shared expression engine, scientific calculator, graphing calculator, matrix workbench, and natural language input over all three. See [BASE-STATUS.md](BASE-STATUS.md) for what is done, what is tested and what is limited.

### Phase 5: Algebra and calculus workbenches
Limits, continuity, partial fractions, multivariate polynomial GCD, substitution and integration by parts with steps, multiple integrals, vector calculus, series, differential equations, slope fields and phase portraits.

### Phase 6: Statistics, probability and numerical methods
Datasets as shared objects, multiple regression, hypothesis tests, ANOVA, all listed distributions, root finders and ODE/PDE solvers with convergence charts.

### Phase 7: Engineering, transforms and specialised mathematics
Quantities with units as engine values (so dimensional checks happen inside the engine), circuits, beams, stoichiometry, control systems, Fourier/Laplace/Z transforms, number theory, graph theory.

### Phase 8: Tutor and richer input
Optional language model that emits `Intent` objects, hints, practice problems, answer checking, handwriting, image and voice input.

### Phase 9: Workspace and export
Several sessions and tabs, split and floating panels, notebooks, LaTeX and PDF reports, custom shortcuts and toolbars, desktop packaging.

## Gate at the end of each phase

1. Every new operation has a test against a known value or a mathematical identity.
2. Invalid input gives a clear error, never a wrong number.
3. Cross-module workflows still pass.
4. The status document lists known limits honestly.
