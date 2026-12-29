# UltraMath

by JB Calimlim

A mathematical software package: a scientific calculator (UltraCalc), a computer algebra system, numerical methods, 2D and 3D graphs, a matrix workbench, statistics, probability and curve fitting, data visualization, engineering units, Fourier transforms and signals, Laplace and Z-transforms, wavelets, control systems, electric circuits, mechanical, civil and chemical engineering, mathematical modeling, statistical models with forecasts, machine learning, study planning and resampling, Bayesian analysis, dynamical systems, partial differential equations on 2D shapes, uncertainty and sensitivity, optimization, number theory, graph theory, discrete mathematics, an algorithm lab, a logic and SAT solver, interactive and computational geometry, complex analysis, tensors, abstract algebra, specialized solvers, programs, automata, a Math Box for experiments with chance, and a research notebook with export to LaTeX, PDF, Python and R, all on one engine. Type mathematics in textbook notation, or ask in words.

## Run it

Needs Node.js 22.12 or newer (22 or 24).

```
npm install
npm run dev
```

Then open http://localhost:5178. It starts on the home page. Each workspace has its own address, such as http://localhost:5178/#cas, so it can stay open in its own window.

| Command | What it does |
|---|---|
| `npm test` | Runs all tests |
| `npm run build` | Type-checks and builds into `dist/` |
| `npm run preview` | Serves the build |

## Try

- In the words bar: `derivative of x^2 sin x`, `plot x^3 - 3x from -4 to 4`, `eigenvalues of A`, `plot z = sin(x) cos(y)`, `histogram of score`
- In UltraCalc: `f(x) := x^2 - 1`, then `f(1/2)`
- In the CAS: choose a solver and select one of its examples
- In Numerical Methods, from the Features menu: run an example, then change the method. In the words bar: `newton's method for x^3 - 2x - 5 starting at 2`
- In Optimization, from the Advanced menu: run an example and look at the region. In the words bar: `maximize 3x + 5y subject to x <= 4, 2y <= 12, 3x + 2y <= 18`
- On the Fit page of Statistics: select **Compare all shapes**
- In Geometry: open a ready-made figure and drag its points. In Programs: run an example and change it. In the words bar: `roll 2 dice 500 times`
- In Automata, from the Features menu: play an example, then draw your own. In the words bar: `dfa for (a|b)*abb`
- In the Research Notebook, from the Advanced menu: open the example and change a number
- Ctrl+K opens all commands. Alt+0 to Alt+9 switch workspaces. `/` jumps to the words bar.

## Documents

- [User guide](docs/GUIDE.md), also inside the app under the question mark
- [Phase plan](docs/PHASES.md)
- [Status and known limits](docs/STATUS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Design system](docs/DESIGN.md)
