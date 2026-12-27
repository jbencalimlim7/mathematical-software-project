import type { Job, SequenceOut, Space } from '../workers/engine'
import type { CasAnswer } from '../engine/cas'
import type { Contest } from '../engine/fitmore'
import type { OwnData } from '../engine/nlfit'
import type { GraphAnswer } from '../engine/graphs/algos'
import type { NumAnswer } from '../engine/numerical/types'
import type { Result } from '../engine/evaluate'
import type { Answer } from '../nl/run'
import type { LineSet } from '../engine/numberline'
import type { Run } from '../engine/program'
import type { Analysis, Pt } from '../graph/analysis'
import type { CellValue } from './sheet'
import type { Shown } from '../engine/evaluate'

export class ComputeError extends Error { constructor(message: string, readonly pos?: number) { super(message) } }
export class Cancelled extends Error {}
interface Out {
  ask: Answer; eval: Result; intent: Answer; analyze: Analysis; cross: { points: Pt[]; area: { value: number; a: number; b: number } | null }
  table: ({ main: Shown; approx: Shown; error?: undefined } | { error: string })[][]; sheet: Record<string, CellValue>; space: Space; cas: CasAnswer; numerical: NumAnswer; net: GraphAnswer; fit: OwnData; contest: Contest; program: Run; sequence: SequenceOut; lines: (LineSet | { error: string })[]
}
interface Task { id: number; job: Job; limit: number; done: (v: unknown) => void; fail: (e: Error) => void }

/**
 * A lane owns one worker and runs one job at a time. A job over its time limit is stopped by ending
 * the worker, which is the only way to interrupt a synchronous computation.
 */
class Lane {
  private worker: Worker | null = null
  private now: Task | null = null
  private queue: Task[] = []
  private timer = 0
  private id = 0
  constructor(private readonly latestOnly: boolean) {}
  add<T>(job: Job, limit: number): Promise<T> {
    return new Promise<T>((done, fail) => {
      if (this.latestOnly) { this.queue.forEach(t => t.fail(new Cancelled())); this.queue = [] }
      this.queue.push({ id: ++this.id, job, limit, done: done as (v: unknown) => void, fail })
      this.next()
    })
  }
  cancel() { const t = this.now; this.queue.forEach(q => q.fail(new Cancelled())); this.queue = []; if (t) { this.stop(); t.fail(new Cancelled('Stopped')) } }
  private stop() { this.worker?.terminate(); this.worker = null; this.now = null; clearTimeout(this.timer) }
  private next() {
    if (this.now || !this.queue.length) return
    const t = (this.now = this.queue.shift()!)
    if (!this.worker) {
      this.worker = new Worker(new URL('../workers/engine.ts', import.meta.url), { type: 'module' })
      this.worker.onmessage = (e: MessageEvent<{ id: number; ok?: unknown; error?: string; pos?: number }>) => {
        const c = this.now
        if (!c || c.id !== e.data.id) return
        clearTimeout(this.timer); this.now = null
        if (e.data.error !== undefined) c.fail(new ComputeError(e.data.error, e.data.pos)); else c.done(e.data.ok)
        this.next()
      }
      this.worker.onerror = e => { const c = this.now; this.stop(); c?.fail(new ComputeError(`The calculation engine could not start: ${e.message}`)); this.next() }
    }
    this.timer = window.setTimeout(() => { this.stop(); t.fail(new ComputeError(`This took longer than ${t.limit / 1000} seconds, so it was stopped. Try a decimal value or a smaller problem.`)); this.next() }, t.limit)
    this.worker.postMessage({ id: t.id, job: t.job })
  }
}
const lanes = { main: new Lane(false), preview: new Lane(true), graph: new Lane(false) }
/** Runs a job in the background. The preview lane keeps only the latest job. */
export const compute = <K extends Job['t']>(job: Extract<Job, { t: K }>, lane: keyof typeof lanes = 'main', limit = 15000): Promise<Out[K]> => lanes[lane].add<Out[K]>(job, limit)
export const cancelAll = () => lanes.main.cancel()
