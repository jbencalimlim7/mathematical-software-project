# Architecture

## Layers

```
 ui/        React components. No mathematics.
 state/     Session store: variables, functions, history, settings, plus spreadsheet and CSV logic. Saved in the browser.
 workers/   The Web Worker that runs engine jobs.
 nl/        Words -> Intent. Never produces a numeric result.
 graph/     Sampling, implicit curves, surfaces, analysis, drawing (canvas, SVG, PDF).
 engine/    Expressions, exact and numeric evaluation, algebra, calculus, linear algebra.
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

## Conventions

- Unknown symbols are assumed real.
- `log` is base 10, `ln` is natural, and `log(x, b)` has base `b`.
- Implicit multiplication has the same precedence as `*`: `1/2x` is `(1/2)x`. The input is always echoed in textbook notation, so the reading is visible.
- `x^(1/3)` is the principal complex power; `cbrt(x)` and `root(x, n)` give the real root. Graphs use the real root.

## Adding a module

1. Add functions to the registry in [src/engine/functions.ts](../src/engine/functions.ts). They become available in the calculator, graphs, matrices and natural language.
2. Add a workspace in `src/ui/`, reading shared objects from the store.
3. Add phrases to [src/nl/interpret.ts](../src/nl/interpret.ts).
4. Add tests against known values.
