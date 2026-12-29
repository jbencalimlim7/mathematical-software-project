import { MathError } from '../errors'

/** Conditions as clauses. A letter is a number from 1 up, and a negative number means "not". */
export type Clause = number[]
export interface Outcome { ok: boolean | null; /** Value of every letter, from place 1. */ model: boolean[]; /** Assumptions that cannot all hold, when they are the reason. */ core: number[]; learned: Clause[]; choices: number; clashes: number; forced: number; restarts: number }
/** The solver works in steps of the size of the restarts, so that a limit of time can stop it. */
const luby = (i: number): number => { let k = 1; while ((1 << k) - 1 < i + 1) k++; return (1 << k) - 1 === i + 1 ? 1 << (k - 1) : luby(i - (1 << (k - 1)) + 1) }

/** DPLL with learned clauses: two watched letters, first point of agreement, activities, saved values and restarts. Clauses can be added between two runs. */
export class Sat {
  n = 0; private C: Clause[] = []; private W: number[][] = [[], []]; private val: Int8Array = new Int8Array(2); private lev: Int32Array = new Int32Array(1); private why: Int32Array = new Int32Array(1); private act: Float64Array = new Float64Array(1); private saved: Uint8Array = new Uint8Array(1)
  private trail: number[] = []; private lim: number[] = []; private head = 0; private bump = 1; private dead = false; private heap: number[] = []; private at: Int32Array = new Int32Array(1); private first = 0
  constructor(n: number, clauses: Clause[] = [], private readonly keep = false) { this.grow(n); for (const c of clauses) this.add(c) }
  private grow(n: number) { if (n <= this.n) return; const size = Math.max(n + 1, 2 * this.lev.length), big = <A extends Int8Array | Uint8Array | Int32Array | Float64Array>(a: A, m: number): A => { const b = new (a.constructor as new (m: number) => A)(m); b.set(a as never); return b }; if (n + 1 > this.lev.length) { this.val = big(this.val, 2 * size); this.lev = big(this.lev, size); this.why = big(this.why, size); this.act = big(this.act, size); this.saved = big(this.saved, size); this.at = big(this.at, size) } for (let v = this.n + 1; v <= n; v++) { this.W.push([], []); this.why[v] = -1; this.at[v] = -1; this.push(v) } this.n = n }
  // Places of a letter and of its opposite in the tables
  private static i(l: number) { return l > 0 ? 2 * l : -2 * l + 1 }
  // A heap of the letters without a value, the most active one on top
  private up(i: number) { const h = this.heap, v = h[i]; while (i) { const p = (i - 1) >> 1; if (this.act[h[p]] >= this.act[v]) break; h[i] = h[p]; this.at[h[i]] = i; i = p } h[i] = v; this.at[v] = i }
  private down(i: number) { const h = this.heap, v = h[i]; for (;;) { let c = 2 * i + 1; if (c >= h.length) break; if (c + 1 < h.length && this.act[h[c + 1]] > this.act[h[c]]) c++; if (this.act[h[c]] <= this.act[v]) break; h[i] = h[c]; this.at[h[i]] = i; i = c } h[i] = v; this.at[v] = i }
  private push(v: number) { if (this.at[v] >= 0) return; this.heap.push(v); this.up(this.heap.length - 1) }
  private pop(): number { const v = this.heap[0], e = this.heap.pop()!; this.at[v] = -1; if (this.heap.length) { this.heap[0] = e; this.down(0) } return v }
  private set(l: number, why: number) { const v = Math.abs(l); this.val[Sat.i(l)] = 1; this.val[Sat.i(-l)] = -1; this.lev[v] = this.lim.length; this.why[v] = why; this.trail.push(l) }
  private back(level: number) { if (this.lim.length <= level) return; const to = this.lim[level]; for (let i = this.trail.length - 1; i >= to; i--) { const l = this.trail[i], v = Math.abs(l); this.saved[v] = l > 0 ? 1 : 0; this.val[Sat.i(l)] = 0; this.val[Sat.i(-l)] = 0; this.push(v) } this.trail.length = to; this.lim.length = level; this.head = to }
  /** Adds a clause. The solver goes back to the start for it. */
  add(c0: Clause) {
    this.back(0); const c = [...new Set(c0)]; for (const l of c) this.grow(Math.abs(l)); if (c.some(l => c.includes(-l)) || c.some(l => this.val[Sat.i(l)] === 1)) { this.first = this.C.length; return } const f = c.filter(l => this.val[Sat.i(l)] === 0)
    if (!f.length) this.dead = true; else if (f.length === 1) { this.set(f[0], -1); if (this.spread() >= 0) this.dead = true } else this.hook(f); this.first = this.C.length
  }
  private hook(c: Clause): number { const k = this.C.push(c) - 1; this.W[Sat.i(-c[0])].push(k); this.W[Sat.i(-c[1])].push(k); return k }
  forced = 0
  /** Follows everything that is forced. Gives the clause that fails, or -1. */
  private spread(): number {
    const { val, C, W } = this
    while (this.head < this.trail.length) {
      const p = this.trail[this.head++], w = W[Sat.i(p)]; let j = 0
      for (let i = 0; i < w.length; i++) {
        const k = w[i], c = C[k]; if (c[0] === -p) { c[0] = c[1]; c[1] = -p } if (val[Sat.i(c[0])] === 1) { w[j++] = k; continue }
        let moved = false; for (let q = 2; q < c.length; q++) if (val[Sat.i(c[q])] !== -1) { c[1] = c[q]; c[q] = -p; W[Sat.i(-c[1])].push(k); moved = true; break } if (moved) continue
        w[j++] = k; if (val[Sat.i(c[0])] === -1) { for (i++; i < w.length; i++) w[j++] = w[i]; w.length = j; return k } this.set(c[0], k); this.forced++
      } w.length = j
    } return -1
  }
  private heat(v: number) { this.act[v] += this.bump; if (this.act[v] > 1e100) { for (let i = 1; i <= this.n; i++) this.act[i] *= 1e-100; this.bump *= 1e-100 } if (this.at[v] >= 0) this.up(this.at[v]) }
  /** Learns the reason of a clash, and says how far to go back. */
  private learn(k: number): [Clause, number] {
    const seen = new Set<number>(), out: Clause = [0]; let open = 0, i = this.trail.length - 1, p = 0, c = k; const now = this.lim.length
    for (;;) { for (const l of this.C[c]) { const v = Math.abs(l); if (l === p || seen.has(v) || !this.lev[v]) continue; seen.add(v); this.heat(v); if (this.lev[v] === now) open++; else out.push(l) } while (!seen.has(Math.abs(this.trail[i]))) i--; p = this.trail[i--]; if (!--open) break; c = this.why[Math.abs(p)] } out[0] = -p
    // A letter that follows from the others is left out
    const short = out.filter((l, q) => { if (!q) return true; const w = this.why[Math.abs(l)]; return w < 0 || this.C[w].some(m => m !== -l && !seen.has(Math.abs(m)) && this.lev[Math.abs(m)] > 0) }); let to = 0
    if (short.length > 1) { let b = 1; for (let q = 2; q < short.length; q++) if (this.lev[Math.abs(short[q])] > this.lev[Math.abs(short[b])]) b = q; [short[1], short[b]] = [short[b], short[1]]; to = this.lev[Math.abs(short[1])] } return [short, to]
  }
  /** Assumptions behind a letter that is already false. */
  private blame(l: number): number[] { const out = new Set<number>([l]), seen = new Set([Math.abs(l)]); for (let i = this.trail.length - 1; i >= (this.lim[0] ?? 0); i--) { const v = Math.abs(this.trail[i]); if (!seen.has(v)) continue; const w = this.why[v]; if (w < 0) out.add(this.trail[i]); else for (const q of this.C[w]) if (this.lev[Math.abs(q)] > 0) seen.add(Math.abs(q)) } return [...out] }
  /** Forgets long learned clauses that are not in use, when there are too many. */
  private tidy(most: number) { if (this.C.length - this.first < most) return; this.back(0); const old = this.C.slice(this.first).sort((a, b) => a.length - b.length), stay = old.filter((c, i) => c.length < 4 || i < old.length / 2); this.C.length = this.first; for (const w of this.W) w.length = 0; const base = this.C; this.C = []; for (let v = 1; v <= this.n; v++) if (this.val[2 * v]) this.why[v] = -1; for (const c of [...base, ...stay]) this.hook(c); this.first = base.length }
  run(assume: number[] = [], until = Infinity): Outcome {
    const out: Outcome = { ok: null, model: [], core: [], learned: [], choices: 0, clashes: 0, forced: 0, restarts: 0 }; this.forced = 0; const end = (ok: boolean | null) => { out.ok = ok; out.forced = this.forced; this.back(0); return out }
    this.back(0); for (const l of assume) this.grow(Math.abs(l)); if (this.dead) return end(false); if (this.spread() >= 0) { this.dead = true; return end(false) } let left = 100 * luby(0), most = 4000 + this.first / 2
    for (;;) {
      const k = this.spread()
      if (k >= 0) { out.clashes++; left--; if (!this.lim.length) { this.dead = true; if (this.keep) out.learned.push([]); return end(false) } const [c, to] = this.learn(k); if (this.keep) out.learned.push(c.slice()); this.back(to); if (c.length === 1) this.set(c[0], -1); else this.set(c[0], this.hook(c)); this.bump /= 0.95; if (!(out.clashes & 255) && Date.now() > until) return end(null); continue }
      if (left <= 0) { out.restarts++; this.back(0); if (Date.now() > until) return end(null); this.tidy(most); most *= 1.02; left = 100 * luby(out.restarts) }
      let l = 0; while (this.lim.length < assume.length) { const a = assume[this.lim.length], v = this.val[Sat.i(a)]; if (v === 1) this.lim.push(this.trail.length); else if (v === -1) { out.core = this.blame(a).map(q => q); out.core = [...new Set([a, ...out.core.filter(q => assume.includes(q))])]; return end(false) } else { l = a; break } }
      if (!l) { while (this.heap.length) { const v = this.pop(); if (!this.val[2 * v]) { l = this.saved[v] ? v : -v; break } } if (!l) { out.model = [false, ...Array.from({ length: this.n }, (_, i) => this.val[2 * i + 2] === 1)]; return end(true) } out.choices++; if (!(out.choices & 4095) && Date.now() > until) return end(null) }
      this.lim.push(this.trail.length); this.set(l, -1)
    }
  }
}
/** Tests every learned clause: with the opposite of it, forced values alone must lead to a clash. The last one is empty. */
export function verify(n: number, clauses: Clause[], learned: Clause[]): boolean {
  const C = clauses.map(c => [...new Set(c)]).filter(c => !c.some(l => c.includes(-l))), W: number[][] = Array.from({ length: 2 * n + 2 }, () => []), val = new Int8Array(2 * n + 2), ix = (l: number) => (l > 0 ? 2 * l : -2 * l + 1), base: number[] = []; let dead = false
  const spread = (q: number[]): boolean => { for (let h = 0; h < q.length; h++) { const p = q[h], w = W[ix(p)]; let j = 0; for (let i = 0; i < w.length; i++) { const c = C[w[i]]; if (c[0] === -p) { c[0] = c[1]; c[1] = -p } if (val[ix(c[0])] === 1) { w[j++] = w[i]; continue } let ok = false; for (let k = 2; k < c.length; k++) if (val[ix(c[k])] !== -1) { c[1] = c[k]; c[k] = -p; W[ix(-c[1])].push(w[i]); ok = true; break } if (ok) continue; if (val[ix(c[0])] === -1) { for (; i < w.length; i++) w[j++] = w[i]; w.length = j; return true } w[j++] = w[i]; val[ix(c[0])] = 1; val[ix(-c[0])] = -1; q.push(c[0]) } w.length = j } return false }
  const put = (c: Clause, k: number) => { const free = c.filter(l => val[ix(l)] !== -1); if (c.some(l => val[ix(l)] === 1)) return; if (!free.length) { dead = true; return } if (free.length === 1) { val[ix(free[0])] = 1; val[ix(-free[0])] = -1; const q = [free[0]]; if (spread(q)) dead = true; base.push(...q); return } const rest = c.filter(l => !free.includes(l)); C[k] = [...free, ...rest]; W[ix(-free[0])].push(k); W[ix(-free[1])].push(k) }
  C.forEach((c, k) => { if (!dead) put(c, k) })
  for (const c of learned) { if (dead) return true; const q: number[] = []; let hit = false; for (const l of c) { if (val[ix(l)] === 1) { hit = true; break } if (!val[ix(l)]) { val[ix(-l)] = 1; val[ix(l)] = -1; q.push(-l) } } if (!hit) hit = spread(q); for (const l of q) { val[ix(l)] = 0; val[ix(-l)] = 0 } if (!hit) return false; if (!c.length) return true; put(c.slice(), C.push(c.slice()) - 1) } return dead
}
/** The smallest group of conditions that cannot hold together: without any one of them, the rest can. `done` is false when time ran out. */
export function smallest(groups: Clause[][], hard: Clause[], n: number, until: number): { core: number[]; done: boolean } {
  const s = new Sat(n + groups.length, hard); groups.forEach((g, i) => g.forEach(c => s.add([...c, -(n + 1 + i)]))); const sel = (l: number[]) => l.map(i => n + 1 + i), get = (o: Outcome) => o.core.map(l => l - n - 1).filter(i => i >= 0 && i < groups.length); const o = s.run(sel(groups.map((_, i) => i)), until); if (o.ok !== false) return { core: groups.map((_, i) => i), done: false }; let core = get(o).sort((a, b) => a - b), done = true
  for (let i = 0; i < core.length;) { const rest = core.filter((_, j) => j !== i), q = s.run(sel(rest), until); if (q.ok === null) { done = false; i++ } else if (q.ok) i++; else { const keep = new Set(core.slice(0, i)), next = new Set(get(q)); core = rest.filter(x => next.has(x) || keep.has(x)) } } return { core, done }
}
/** Makes clauses. New letters stand for parts of a statement and for counts. */
export class Maker {
  clauses: Clause[] = []; names: string[] = ['']; private by = new Map<string, number>(); private T = 0
  constructor(readonly most = 400000) {}
  fresh(name = ''): number { this.names.push(name); return this.names.length - 1 }
  letter(name: string): number { let v = this.by.get(name); if (!v) this.by.set(name, (v = this.fresh(name))); return v }
  has(name: string) { return this.by.get(name) }
  add(...l: number[]) { if (this.clauses.length >= this.most) throw new MathError(`These conditions need more than ${this.most} clauses`, 'limit'); this.clauses.push(l) }
  yes(): number { if (!this.T) { this.T = this.fresh(); this.add(this.T) } return this.T }
  and(l: number[]): number { if (l.length === 1) return l[0]; if (!l.length) return this.yes(); const y = this.fresh(); for (const q of l) this.add(-y, q); this.add(y, ...l.map(q => -q)); return y }
  or(l: number[]): number { return -this.and(l.map(q => -q)) }
  same(a: number, b: number): number { const y = this.fresh(); this.add(-y, -a, b); this.add(-y, a, -b); this.add(y, a, b); this.add(y, -a, -b); return y }
  /** Letters s[j] that are true exactly when at least j + 1 of l are true, for j up to k. */
  counts(l: number[], k: number): number[] { let s: number[] = []; for (const x of l) { const t: number[] = []; for (let j = 0; j < Math.min(k, s.length + 1); j++) { const old = s[j], low = j ? s[j - 1] : this.yes(), y = this.fresh(); if (old) this.add(-old, y); this.add(-x, -low, y); this.add(-y, ...(old ? [old] : []), x); this.add(-y, ...(old ? [old] : []), low); t.push(y) } s = t } return s }
  least(l: number[], k: number): number { if (k <= 0) return this.yes(); if (k > l.length) return -this.yes(); if (k === 1) return this.or(l); if (k === l.length) return this.and(l); return this.counts(l, k)[k - 1] }
  most_(l: number[], k: number): number { return -this.least(l, k + 1) }
  exactly(l: number[], k: number): number { return this.and([this.least(l, k), this.most_(l, k)]) }
  /** Exactly one, without new letters when there are few. */
  one(l: number[], atLeast = true) { if (atLeast) this.add(...l); if (l.length <= 6) { for (let i = 0; i < l.length; i++) for (let j = 0; j < i; j++) this.add(-l[i], -l[j]) } else { const y = this.fresh(), h = 4; this.one([...l.slice(0, h), y], false); this.one([-y, ...l.slice(h)], false) } }
}
