import { MathError } from '../engine/errors'
import { evaluate, prepare, type Scope } from '../engine/evaluate'
import { interpret, type Intent, type NlContext } from '../nl/interpret'
import { run } from '../nl/run'
import { analyze, areaBetween, crossings, intersections } from '../graph/analysis'
import { classify, classify3 } from '../graph/model'
import { analyzeCurve, analyzeSurface, type Curve3, integral2, type Surface3 } from '../graph/analysis3'
import { sheetOf } from '../graph/space'
import { sheet } from '../state/sheet'
import { lineSet } from '../engine/numberline'
import { sequence, type Letter, type Term } from '../engine/sequence'
import { toText } from '../engine/print'
import { seeded } from '../engine/random'
import { runScript } from '../engine/script'
import { type CasQuery, solveCas } from '../engine/cas'
import { contest, fitShape, type ShapeId } from '../engine/fitmore'
import { fitOwn, type OwnWays, readBox, readGuess, readModel } from '../engine/nlfit'
import { solveNumerical } from '../engine/numerical/index'
import { analyze as askNet } from '../engine/graphs/algos'
import type { Net } from '../engine/graphs/graph'
import type { NumQuery } from '../engine/numerical/types'

/** Everything the interface can ask the engine to do. Each job is plain data in and plain data out. */
export type Job =
  | { t: 'ask'; text: string; ctx: NlContext }
  | { t: 'eval'; src: string; scope: Scope; /** The start of random numbers. */ seed?: string }
  | { t: 'intent'; intent: Intent; scope: Scope }
  | { t: 'analyze'; src: string; scope: Scope; sliders: Record<string, number>; a: number; b: number }
  | { t: 'cross'; f: string; g: string; scope: Scope; sliders: Record<string, number>; box: [number, number, number, number] }
  | { t: 'table'; fns: string[]; variable: string; xs: string[]; scope: Scope }
  | { t: 'space'; src: string; scope: Scope; sliders: Record<string, number>; box: [number, number, number, number, number, number]; u: [number, number]; v: [number, number]; point: [number, number] | null; dir: [number, number] | null; at: number }
  | { t: 'cas'; q: CasQuery; scope: Scope }
  | { t: 'numerical'; q: NumQuery; scope: Scope }
  | { t: 'net'; net: Net; id: string; from?: number; to?: number }
  | { t: 'fit'; /** A shape from the list, or a formula. */ shape?: ShapeId; f: string; start: string; limits?: string; ways?: OwnWays; x: number[]; y: number[]; level: number; scope: Scope }
  | { t: 'contest'; x: number[]; y: number[]; w?: number[] }
  | { t: 'program'; src: string; py: boolean; inputs: Record<string, string>; scope: Scope; seed?: string }
  | { t: 'sequence'; rules: Partial<Record<Letter, string>>; starts: Partial<Record<Letter, string>>; first: number; count: number; scope: Scope }
  | { t: 'lines'; src: string[]; scope: Scope }
  | { t: 'sheet'; cells: Record<string, string>; scope: Scope }

export type Space = { kind: 'surface'; r: Surface3 } | { kind: 'curve'; r: Curve3 } | { kind: 'sheet'; area: number | null } | { kind: 'other' }

/** Rules as LaTeX, and the map of a cobweb as text with angles in radians. */
export interface SequenceOut { rules: string[]; terms: Record<Letter, Term[]>; stopped?: string; map?: string }

export function work(j: Job): unknown {
  switch (j.t) {
    case 'ask': return run(interpret(j.text, j.ctx), j.ctx.scope)
    case 'net': return askNet(j.net, j.id, { from: j.from, to: j.to })
    case 'eval': return seeded(j.seed, () => evaluate(j.src, j.scope))
    case 'intent': return run(j.intent, j.scope)
    case 'analyze': {
      const p = classify(j.src, j.scope, j.sliders)
      if (p.kind !== 'function' || !p.expr) throw new MathError('Automatic analysis works on graphs of the form y = f(x)')
      const v = /\bt\b/.test(j.src) && !/x/.test(j.src) ? 't' : 'x'
      return analyze(p.expr, v, { ...j.sliders, ...Object.fromEntries(p.missing.map(m => [m, 1])) }, j.a, j.b)
    }
    case 'cross': {
      const p = classify(j.f, j.scope, j.sliders), q = classify(j.g, j.scope, j.sliders), [x0, x1, y0, y1] = j.box
      if (p.kind === 'function' && q.kind === 'function') {
        const pts = intersections(p.f[0], q.f[0], x0, x1), [a, b] = [pts[0]?.x, pts[pts.length - 1]?.x]
        return { points: pts, area: pts.length > 1 ? { value: areaBetween(p.f[0], q.f[0], a, b), a, b } : null }
      }
      const F = [p, q].map(c => { if (c.three) throw new MathError('Choose two curves in the plane'); const f = c.f[0]; if (c.kind === 'function') return (x: number, y: number) => y - f(x); if (c.kind === 'functionY') return (x: number, y: number) => x - f(y); if (c.kind === 'implicit') return f; throw new MathError('Intersections work for functions and implicit curves') })
      return { points: crossings(F[0], F[1], x0, x1, y0, y1), area: null }
    }
    case 'table': return j.fns.map(f => j.xs.map(x => {
      try { prepare(f, [j.variable], j.scope); const r = evaluate(f, { ...j.scope, vars: { ...j.scope.vars, [j.variable]: x } }); return { main: r.main, approx: r.approx ?? r.main } } catch (e) { return { error: e instanceof Error ? e.message : String(e) } }
    }))
    case 'space': return space(j)
    case 'cas': return solveCas(j.q, j.scope)
    case 'fit': { if (j.shape) return fitShape(j.shape, j.x, j.y, j.level, j.ways); const m = readModel(j.f); return fitOwn(m, j.x, j.y, readGuess(j.start, m.params, j.scope), j.level, { ...j.ways, box: readBox(j.limits ?? '', m.params, j.scope) }) }
    case 'contest': return contest(j.x, j.y, j.w)
    case 'numerical': return solveNumerical(j.q, j.scope)
    case 'program': return seeded(j.seed, () => runScript(j.src, j.inputs, j.scope, j.py))
    case 'sequence': { const r = sequence(j.rules, j.starts, j.first, j.count, j.scope); return { rules: r.rules.map(q => q.tex), terms: r.terms, stopped: r.stopped, map: r.map && toText(r.map) } satisfies SequenceOut }
    case 'lines': return j.src.map(t => { try { return lineSet(t, j.scope) } catch (e) { if (e instanceof MathError) return { error: e.message }; throw e } })
    case 'sheet': return sheet(j.cells, j.scope)
  }
}
function space(j: Extract<Job, { t: 'space' }>): Space {
  const p = classify3(j.src, j.scope, j.sliders), params = { ...j.sliders, ...Object.fromEntries(p.missing.map(m => [m, 1])) }, [x0, x1, y0, y1] = j.box
  if (p.kind === 'surface' && p.expr) return { kind: 'surface', r: analyzeSurface(p.expr, params, [x0, x1, y0, y1], j.point, j.dir) }
  if (p.kind === 'curve3' && p.exprs) return { kind: 'curve', r: analyzeCurve(p.exprs, params, j.u[0], j.u[1], j.at) }
  const s = sheetOf(p, j.box, j.u, j.v)
  if (!s || p.kind === 'surface') return { kind: 'other' }
  // The whole area of the sheet: the length of (dp/du x dp/dv), added up
  const h = (s.u[1] - s.u[0]) * 1e-5, k = (s.v[1] - s.v[0]) * 1e-5
  return { kind: 'sheet', area: integral2((u, v) => { const a = s.p(u + h, v), b = s.p(u - h, v), c = s.p(u, v + k), d = s.p(u, v - k), A = a.map((q, i) => (q - b[i]) / (2 * h)), B = c.map((q, i) => (q - d[i]) / (2 * k)); return Math.hypot(A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]) }, ...s.u, ...s.v) }
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = (e: MessageEvent<{ id: number; job: Job }>) => {
  try { self.postMessage({ id: e.data.id, ok: work(e.data.job) }) } catch (err) {
    const known = err instanceof MathError
    if (!known) console.error(err)
    const deep = err instanceof RangeError && /call stack/i.test(err.message)
    self.postMessage({ id: e.data.id, error: known ? err.message : deep ? 'This input is nested too deeply' : `Something went wrong while calculating: ${err instanceof Error ? err.message : err}`, pos: known ? err.pos : undefined })
  }
}
