# UltraMath

by JB Calimlim

A mathematical software package: a scientific calculator, 2D and 3D graphs, a matrix workbench, and statistics and probability on one exact engine. Type mathematics in textbook notation, or ask in words.

## Run it

Needs Node.js 22.12 or newer (22 or 24).

```
npm install
npm run dev
```

Then open http://localhost:5178.

| Command | What it does |
|---|---|
| `npm test` | Runs all tests |
| `npm run build` | Type-checks and builds into `dist/` |
| `npm run preview` | Serves the build |

## Try

- In the words bar: `derivative of x^2 sin x`, `plot x^3 - 3x from -4 to 4`, `eigenvalues of A`, `plot z = sin(x) cos(y)`, `histogram of score`
- In the calculator: `f(x) := x^2 - 1`, then `f(1/2)`
- Ctrl+K opens all commands. Alt+1 to Alt+5 switch workspaces. `/` jumps to the words bar.

## Documents

- [User guide](docs/GUIDE.md), also inside the app under the question mark
- [Phase plan](docs/PHASES.md)
- [Status and known limits](docs/STATUS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Design system](docs/DESIGN.md)
