/** What a numerical method gives back. It is plain data, because it crosses from the worker to the page. */
export type TopicId = 'roots' | 'interpolate' | 'derivative' | 'integral' | 'optimum' | 'ode' | 'pde' | OptId | NumberId | DiscreteId | ShapeId | ComplexId | TensorId | AbstractId | SpecialId | ModelId | UnitId | SignalId | LaplaceId | WaveletId | ControlId | CircuitId | MechId | CivilId | ChemId | BayesId | Pde2Id | UnsureId | DynId | StatId | StudyId | LearnId | AlgoId | SatId
/** The pages that are lists of topics, as in workbenches.ts. */
export type BenchId = 'learn' | 'algorithms' | 'logic' | 'dynamics' | 'statmodels' | 'study' | 'bayes' | 'pde2' | 'uncertain' | 'units' | 'signals' | 'transforms' | 'wavelets' | 'control' | 'circuits' | 'mechanics' | 'civil' | 'chemical' | 'modeling' | 'numbers' | 'discrete' | 'shapes' | 'complex' | 'tensors' | 'abstract' | 'special'
/** The topics of the Engineering Units page. */
export type UnitId = 'uconvert' | 'uwork' | 'ucheck' | 'usolve' | 'ugroups' | 'udigits' | 'ulist'
/** The topics of the Civil Engineering page. */
export type CivilId = 'beam' | 'truss' | 'section' | 'bending' | 'column' | 'survey' | 'ground' | 'water'
/** The topics of the Chemical Engineering page. */
export type ChemId = 'moles' | 'reaction' | 'solution' | 'rate' | 'reactor' | 'network' | 'realgas' | 'phase' | 'equil' | 'balance' | 'enthalpy' | 'distill' | 'absorb' | 'drying' | 'diffuse'
/** The topics of the Bayesian Analysis page. */
export type BayesId = 'bshare' | 'bmean' | 'brate' | 'bcount' | 'bline' | 'bown' | 'bversus'
/** The topics of the page for partial differential equations on 2D shapes. */
export type Pde2Id = 'psteady' | 'pheat' | 'pwave' | 'pmodes' | 'pflow' | 'pown'
/** The topics of the Uncertainty page. */
export type UnsureId = 'uspread' | 'usens' | 'ucurve' | 'uchance'
/** The topics of the Dynamical Systems page. */
export type DynId = 'dycycle' | 'dyspace' | 'dybif' | 'dylyap' | 'dysect' | 'dybasin' | 'dyfract'
/** The topics of the Statistical Models page. */
export type StatId = 'sglm' | 'smixed' | 'ssurv' | 'sparts' | 'sforecast'
/** The topics of the Study Planning page. */
export type StudyId = 'tpower' | 'teffect' | 'tranks' | 'tafter' | 'tmany' | 'tboot' | 'tperm' | 'tassign'
/** The topics of the Machine Learning page. */
export type LearnId = 'lparts' | 'lgroups' | 'lclass' | 'lnumber' | 'lcompare' | 'lscore'
/** The topics of the Algorithm Lab. */
export type AlgoId = 'asort' | 'asearch' | 'astruct' | 'adynamic' | 'atrace' | 'agrowth'
/** The topics of the Logic Solver page. */
export type SatId = 'zsat' | 'zwhole' | 'zpuzzle' | 'zcolor' | 'zplan'
/** The topics of the Mechanical Engineering page. */
export type MechId = 'forces' | 'friction' | 'energy' | 'moving' | 'turning' | 'vibration' | 'strain' | 'torsion' | 'heat' | 'gas' | 'engine' | 'steam' | 'pressure' | 'pipeflow'
/** The topics of the Electrical Engineering page. */
export type CircuitId = 'ohm' | 'combine' | 'circuit' | 'thevenin' | 'phasor' | 'acpower' | 'transient' | 'resonance' | 'phases' | 'twoport' | 'transformer' | 'harmonics' | 'device' | 'amplifier'
/** The topics of the Control page. */
export type ControlId = 'model' | 'blocks' | 'stable' | 'response' | 'freq' | 'locus' | 'pid' | 'lead' | 'space' | 'digital' | 'predict' | 'kalman' | 'robust'
/** The topics of the Wavelets page. */
export type WaveletId = 'dwt' | 'cwt' | 'denoise' | 'hilbert' | 'lists' | 'integrals' | 'pictures'
/** The topics of the Laplace and Z page. */
export type LaplaceId = 'laplace' | 'ztrans' | 'solvewith' | 'transfer' | 'laws'
/** The topics of the Fourier and Signals page. */
export type SignalId = 'ftrans' | 'fseries' | 'spectrum' | 'psd' | 'stft' | 'convolve' | 'filter' | 'sampling'
/** The topics of the Mathematical Modeling page. */
export type ModelId = 'growth' | 'motion' | 'swing' | 'spread' | 'species' | 'flow' | 'stages' | 'queue' | 'ownmodel'
/** The topics of the Optimization page. */
export type OptId = 'linear' | 'integer' | 'nonlinear' | 'global' | 'goals' | 'transport' | 'assign'
/** The topics of the Number Theory page. */
export type NumberId = 'divisor' | 'factor' | 'prime' | 'explore' | 'modular' | 'congruence' | 'dioph' | 'residue' | 'cfrac' | 'arith' | 'famous' | 'cipher'
/** The topics of the Discrete Mathematics page. */
export type DiscreteId = 'counting' | 'triangle' | 'theorem' | 'overlap' | 'induct' | 'recurrence' | 'genfun' | 'divide' | 'logic' | 'predicate' | 'sets' | 'relation' | 'order'
/** The topics of the Computational Geometry page. */
export type ShapeId = 'triangle2' | 'lines2' | 'conic' | 'lines3' | 'solid' | 'cloud' | 'polygon' | 'mapping' | 'bend'
/** The topics of the Tensors page. */
export type TensorId = 'tindex' | 'tops' | 'tdecomp' | 'curvi' | 'metric' | 'forms' | 'stress' | 'tsens'
/** The topics of the Abstract Algebra page. */
export type AbstractId = 'group' | 'perm' | 'zring' | 'polyring' | 'gfield' | 'ideal' | 'topo' | 'homology'
/** The topics of the Specialized Solvers page. */
export type SpecialId = 'variation' | 'lqr' | 'dynprog' | 'separate' | 'entropy' | 'coding' | 'cash' | 'options' | 'risk' | 'identity'
/** The topics of the Complex Analysis page. */
export type ComplexId = 'cderiv' | 'cpicture' | 'csingular' | 'cseries' | 'contour' | 'czeros' | 'mobius' | 'realint'
export interface NumQuery { topic: TopicId; fields: Record<string, string> }
/** `main` is the chosen method, `other` the one it is compared with, and `true` a reference. */
export interface Series { name: string; points: [number, number][]; look: 'main' | 'other' | 'true' | 'third'; dots?: boolean; line?: boolean; /** A line from zero up to each point, for a sequence. */ stem?: boolean; /** Every two points are the ends of a line of their own, such as an interval. */ twos?: boolean; /** A color of the set for many series, from 0 to 7, in place of the one of its look. */ hue?: number }
export interface Plot { title: string; xLabel: string; yLabel?: string; logX?: boolean; logY?: boolean; whole?: boolean; /** Show every height, also a single high peak. */ full?: boolean; /** Shade between the first line and zero. */ area?: boolean; series: Series[]; /** Shaded bands behind the lines, as x, low and high. */ bands?: { name: string; points: [number, number, number][]; hue?: number }[]; note?: string }
/** A cell is text, or a number with the digits that make sense for its column. */
export interface Table { title: string; head: string[]; digits: number[]; rows: (string | number)[][]; note?: string; /** The row of the chosen method. */ chosen?: number }
/** Values of a function of two letters on a grid, `z[j][i]` at `x[i]`, `y[j]`, with the path of a search. */
export interface Field { title: string; x: number[]; y: number[]; z: number[][]; path?: [number, number][]; names: [string, string]; note?: string; /** The steps of y are even on a logarithmic scale. */ logY?: boolean; /** Border lines of limits, as x1, y1, x2, y2. Places outside the limits have no height. */ edges?: [number, number, number, number][] }
/** The places that satisfy limits on two letters: the shaded area, the border of each limit, and lines of equal value. */
export interface Region { title: string; names: [string, string]; x: [number, number]; y: [number, number]; area: [number, number][]; borders: { name: string; from: [number, number]; to: [number, number] }[]; levels: [number, number][][]; corners: { at: [number, number]; value: number; best: boolean }[]; path?: [number, number][]; whole?: [number, number][]; best?: [number, number]; note?: string }
/** How sure a result is: proved by the method, the best one nearby, or only the best one that was found. */
export interface Proof { level: 'proved' | 'local' | 'found'; text: string; /** A label to show in place of the usual one. */ tag?: string }
/** Small colored squares in rows. A cell of -1 stays empty. */
export interface Pattern { title: string; cells: number[][]; colors: number; names?: [string, string]; /** Puts a frame around the cells with this value. */ mark?: number; labels?: string[][]; legend?: string[]; note?: string }
/** Circles joined by lines, such as a Hasse diagram or a recursion tree. Places are in steps of one circle, with y going down. */
export interface Diagram { title: string; nodes: { name: string; x: number; y: number; look?: 'main' | 'dim'; /** A color with this number, from 0. */ hue?: number }[]; edges: { from: number; to: number; label?: string }[]; directed?: boolean; note?: string }
export type Look = Series['look'] | 'dim'
/** Points, lines and areas in the plane, with the same scale in both directions. `stretch` gives up that rule, and `bare` leaves out the axes. */
export interface Drawing { title: string; shapes: ({ t: 'dot'; p: [number, number]; name?: string; look: Look; /** A pole is a cross, and a zero is a ring. */ mark?: 'cross' | 'ring' } | { t: 'line'; p: [number, number][]; closed?: boolean; fill?: boolean; /** Only the area, without its border. */ soft?: boolean; look: Look; name?: string; arrow?: boolean; /** The line of the box from which it comes. */ line?: number } | { t: 'text'; p: [number, number]; text: string; look: Look; anchor: 'start' | 'middle' | 'end'; /** Moves the word down by this many pixels. */ dy: number } | { t: 'sign'; p: [number, number]; kind: 'pin' | 'roller' | 'fixed' | 'hinge' | 'ccw' | 'cw' | 'spring'; /** Degrees, counterclockwise. */ turn: number; look: Look; line?: number })[]; /** The lines of a box that can be changed from the drawing. */ edit?: { box: string; lines: string[]; what: string; hint: string }; /** What to show, as left, bottom, right, top. */ box?: [number, number, number, number]; stretch?: boolean; bare?: boolean; /** The width in points for a long drawing. */ w?: number; note?: string; /** The points that can be moved, and the box they were typed in. */ move?: { k: string; at: [number, number][]; names?: string[] } }
/** A complex function as colors: the hue is the angle of the value, and rings mark its size. Row j is y[j], from below. */
export interface Hues { title: string; box: [number, number, number, number]; n: number; arg: number[]; size: number[]; marks: { at: [number, number]; name: string; kind: 'zero' | 'pole' | 'other' }[]; note?: string }
/** Blocks joined by arrows. `line` is the line of the box from which a block comes. */
export interface Blocks { title: string; w: number; h: number; nodes: { kind: 'in' | 'sum' | 'block' | 'out'; at: [number, number]; w: number; h: number; top: string; bottom?: string; line?: number }[]; wires: { p: [number, number][]; sign?: '+' | '−'; name?: string }[]; box: string; lines: string[] }
/** A drawn circuit. Each part has a symbol, and `line` is the line of the box from which it comes. */
export interface Scheme { title: string; w: number; h: number; parts: { k: string; at: [number, number]; /** Degrees, clockwise. */ turn: number; name: string; value: string; line: number; pins?: string[]; down?: boolean }[]; wires: [number, number][][]; dots: [number, number][]; tags: { at: [number, number]; text: string }[]; grounds: [number, number][]; box: string; lines: string[] }
/** Bars that lie on their side, from one value to another around a base. `more` is a pale bar behind it. */
export interface Bars { title: string; what: string; base: number; rows: { name: string; from: number; to: number; more?: number; tip: string }[]; legend: [string, string]; note?: string }
/** A picture of small cells, from the bottom row up. A cell is the number of a group, or how often it was visited. -1 is empty. */
export interface Raster { title: string; box: [number, number, number, number]; w: number; h: number; px: number[]; kind: 'groups' | 'count'; names?: string[]; xLabel: string; yLabel: string; /** `g` is the group of a point. A ring marks a point that stands out. */ dots?: { at: [number, number]; g: number; ring?: boolean; text?: string }[]; lines?: { name: string; points: [number, number][] }[]; note?: string }
/** What a place means in one step of a method. */
export type Mark = 'look' | 'move' | 'done' | 'best' | 'dim'
/** One step: what happens, the counts so far, and what is drawn. Marks belong to a place in the list, or to "row,column". */
export interface PlayStep { say: string; n?: number[]; /** Heights of bars, with the text of each one. */ bars?: number[]; text?: string[]; rows?: { name: string; cells: string[] }[]; marks?: Record<string, Mark>; nodes?: { t: string; x: number; y: number; m?: Mark; sub?: string }[]; edges?: [number, number][]; /** Line of the program that runs next, from 1. */ line?: number; vars?: { name: string; of: string; v: string; hot?: boolean }[]; out?: string[] }
/** A method that can be played step by step. */
export interface Play { title: string; steps: PlayStep[]; /** Names of the counts. */ counts: string[]; code?: string[]; /** Heads of the columns of a grid. */ head?: string[]; keys: [Mark, string][]; note?: string; /** The steps after the most that are kept were left out. */ cut?: boolean }
/** A square of cells, such as a sudoku or a chessboard. */
export interface Board { title: string; cells: { t: string; look?: 'given' | 'new' | 'bad' }[][]; /** Rows and columns between thick lines. */ thick?: [number, number]; checker?: boolean }
/** Work on several machines along the time. */
export interface Gantt { title: string; end: number; rows: { name: string; bars: { t: string; from: number; to: number; /** A delay here delays the end. */ hot?: boolean }[] }[] }
/** A file that the answer offers. */
export interface Download { name: string; label: string; text: string }
/** Paths in space that can be turned. */
export interface Orbit { title: string; names: [string, string, string]; lines: { name: string; points: [number, number, number][]; hue: number }[]; dots?: { at: [number, number, number]; name: string }[]; note?: string }
/** Values on triangles that fill a shape, in one picture or in several with a slider. */
export interface Sheet { title: string; /** x and y of every point, one after the other. */ xy: number[]; /** Three points for each triangle. */ tri: number[]; /** Two points for each piece of the border. */ rim: number[]; frames: { name: string; z: number[]; arrows?: [number, number, number, number][] }[]; /** What the slider changes. */ slider: string; /** What the values are called. */ what: string; /** Zero has the color of the page, with one color above it and one below it. */ signed?: boolean; /** Every picture has its own scale. */ own?: boolean; tags?: { at: [number, number]; text: string }[]; marks?: { at: [number, number]; text: string }[]; note?: string }
/** A solution that changes with time, one list of values for each time. */
export interface Film { title: string; x: number[]; t: number[]; u: number[][]; xLabel: string; note?: string }
export interface Fact { name: string; value: string | number; digits?: number; tip?: string; /** LaTeX to show in place of the value. */ tex?: string }
export interface NumAnswer {
  /** The question as it was read. */
  asked: string
  /** The result, as LaTeX around the numbers. */
  answer: string
  /** The result as calculator text, or an empty text. */
  store: string
  ok: boolean
  /** What happened, in a sentence. */
  say: string
  /** How far off the result is. `known` compares with an exact value, and `estimated` does not. */
  error: { value: number; relative: number | null; kind: 'known' | 'estimated' } | null
  facts: Fact[]; notes: string[]; warnings: string[]
  plots: Plot[]; tables: Table[]; field?: Field; /** More pictures, such as a signal before and after. */ fields?: Field[]; film?: Film; sheets?: Sheet[]; bars?: Bars[]; rasters?: Raster[]; orbits?: Orbit[]; plays?: Play[]; boards?: Board[]; gantt?: Gantt; files?: Download[]; region?: Region; proof?: Proof; pattern?: Pattern; diagram?: Diagram; drawings?: Drawing[]; hues?: Hues; blocks?: Blocks; scheme?: Scheme
  /** The tables of a method that works by hand, in their order. */
  steps?: Table[]
  /** The formulas of the facts are part of the way, so they are not folded away. */
  open?: boolean
  /** Expressions for the 2D graph. */
  graph: string[]
}

export const EPS = 2 ** -52
export const finite = (...v: number[]) => v.every(Number.isFinite)
/** The order of convergence p in e(k+1) = C e(k)^p, from the last errors that are above rounding. */
export function orderOf(e: number[], floor = 1e-14): number | null {
  const ok: number[] = []
  for (const v of e) { if (!(v > floor)) break; ok.push(v) }
  if (ok.length < 3) return null
  const [a, b, c] = ok.slice(-3), p = Math.log(c / b) / Math.log(b / a)
  return a > b && b > c && Number.isFinite(p) && p > 0.2 && p < 6 ? p : null
}
/** The power p in error = C h^p, by a straight line through the logarithms where the error still falls. */
export function powerOf(h: number[], e: number[], floor = 1e-13): number | null {
  const all = h.map((v, i) => [v, e[i]]).filter(([, v]) => v > floor && Number.isFinite(v)), good: number[][] = []
  for (const q of all) { if (good.length && q[1] >= good[good.length - 1][1]) { if (good.length > 2) break; good.length = 0 } good.push(q) }
  const p = good.slice(-4)
  if (p.length < 2) return null
  const X = p.map(q => Math.log(q[0])), Y = p.map(q => Math.log(q[1])), mx = X.reduce((a, b) => a + b, 0) / X.length, my = Y.reduce((a, b) => a + b, 0) / Y.length
  const r = X.reduce((s, x, i) => s + (x - mx) * (Y[i] - my), 0) / X.reduce((s, x) => s + (x - mx) ** 2, 0)
  return Number.isFinite(r) ? r : null
}
/** Solves a small linear system by elimination with pivoting. Null when it is singular. */
export function linear(A: number[][], b: number[]): number[] | null {
  const n = b.length, m = A.map((r, i) => [...r, b[i]])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let i = c + 1; i < n; i++) if (Math.abs(m[i][c]) > Math.abs(m[p][c])) p = i
    if (!(Math.abs(m[p][c]) > 1e-300)) return null
    ;[m[c], m[p]] = [m[p], m[c]]
    for (let i = c + 1; i < n; i++) { const k = m[i][c] / m[c][c]; if (k) for (let j = c; j <= n; j++) m[i][j] -= k * m[c][j] }
  }
  const x = Array<number>(n).fill(0)
  for (let i = n - 1; i >= 0; i--) { let s = m[i][n]; for (let j = i + 1; j < n; j++) s -= m[i][j] * x[j]; x[i] = s / m[i][i] }
  return x.every(Number.isFinite) ? x : null
}
/** Solves a system with three diagonals: a below, b on and c above the main one. Rows are not exchanged. */
export function tridiagonal(a: number[], b: number[], c: number[], d: number[]): number[] {
  const n = b.length, p = Array<number>(n), q = Array<number>(n), x = Array<number>(n)
  p[0] = c[0] / b[0]; q[0] = d[0] / b[0]
  for (let i = 1; i < n; i++) { const m = b[i] - a[i] * p[i - 1]; p[i] = c[i] / m; q[i] = (d[i] - a[i] * q[i - 1]) / m }
  x[n - 1] = q[n - 1]
  for (let i = n - 2; i >= 0; i--) x[i] = q[i] - p[i] * x[i + 1]
  return x
}
/** Chance numbers that are the same every time. */
export function random(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
