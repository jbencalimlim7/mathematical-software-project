import { MathError } from '../engine/errors'
import { evaluate, prepare, type Scope } from '../engine/evaluate'
import { interpret, type Intent, type NlContext } from '../nl/interpret'
import { run } from '../nl/run'
import { analyze, areaBetween, crossings, intersections } from '../graph/analysis'
import { classify } from '../graph/model'
import { sheet } from '../state/sheet'

/** Everything the interface can ask the engine to do. Each job is plain data in and plain data out. */
export type Job =
  | { t: 'ask'; text: string; ctx: NlContext }
  | { t: 'eval'; src: string; scope: Scope }
  | { t: 'intent'; intent: Intent; scope: Scope }
  | { t: 'analyze'; src: string; scope: Scope; sliders: Record<string, number>; a: number; b: number }
  | { t: 'cross'; f: string; g: string; scope: Scope; sliders: Record<string, number>; box: [number, number, number, number] }
  | { t: 'table'; fns: string[]; variable: string; xs: string[]; scope: Scope }
  | { t: 'sheet'; cells: Record<string, string>; scope: Scope }

export function work(j: Job): unknown {
  switch (j.t) {
    case 'ask': return run(interpret(j.text, j.ctx), j.ctx.scope)
    case 'eval': return evaluate(j.src, j.scope)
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
    case 'sheet': return sheet(j.cells, j.scope)
  }
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = (e: MessageEvent<{ id: number; job: Job }>) => {
  try { self.postMessage({ id: e.data.id, ok: work(e.data.job) }) } catch (err) {
    const known = err instanceof MathError
    if (!known) console.error(err)
    const deep = err instanceof RangeError && /call stack/i.test(err.message)
    self.postMessage({ id: e.data.id, error: known ? err.message : deep ? 'This input is nested too deeply' : `Something went wrong while calculating: ${err instanceof Error ? err.message : err}`, pos: known ? err.pos : undefined })
  }
}
