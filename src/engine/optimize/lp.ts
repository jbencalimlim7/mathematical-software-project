import { MathError } from '../errors'
import { Q, Q0, Q1 } from '../rational'
import { finite, linear } from '../numerical/types'

/**
 * Linear programming with exact fractions, so that no tolerance is needed. The highest value is searched inside,
 * and a lowest one by turning the signs over.
 */
export type Op = '<=' | '>=' | '='
export interface Row { a: Q[]; op: Op; b: Q }
export interface Lp { max: boolean; c: Q[]; rows: Row[]; /** Letters that can be below zero. */ free: boolean[] }
export type Col = { kind: 'var'; j: number; sign: 1 | -1 } | { kind: 'slack'; i: number; sign: 1 | -1 } | { kind: 'art'; i: number }
export interface Tableau { basis: number[]; rows: Q[][]; z: Q[]; phase: 1 | 2; enter?: number; leave?: number }
export interface LpRun { status: 'optimal' | 'infeasible' | 'unbounded'; x: Q[]; value: Q; cols: Col[]; basis: number[]; tableaus: Tableau[]; pivots: number; /** The corners that were visited. */ path: Q[][]; ray?: Q[]; /** Rows that say nothing new. */ dropped: number[]; last: { rows: Q[][]; z: Q[] } }
export const dotQ = (a: Q[], b: Q[]) => a.reduce((s, v, i) => (v.isZero() || b[i].isZero() ? s : s.add(v.mul(b[i]))), Q0)
const KEEP = 40, MOST = 5000

const pivot = (rows: Q[][], z: Q[], r: number, c: number) => {
  const p = rows[r][c].inv(), line = rows[r] = rows[r].map(v => (v.isZero() ? v : v.mul(p))), clear = (row: Q[]) => { const k = row[c]; if (!k.isZero()) for (let j = 0; j < row.length; j++) if (!line[j].isZero()) row[j] = row[j].sub(k.mul(line[j])) }
  rows.forEach((row, i) => { if (i !== r) clear(row) }); clear(z)
}
/** The primal simplex method from a tableau whose right sides are not negative. The column that gains most enters, and after a run of idle steps Bland's rule prevents a circle. */
function climb(rows: Q[][], z: Q[], basis: number[], ok: (c: number) => boolean, seen: (enter?: number, leave?: number) => void, count: { n: number }): { ray?: number } {
  const end = z.length - 1
  let idle = 0
  for (;;) {
    let c = -1
    for (let j = 0; j < end; j++) if (z[j].sign() < 0 && ok(j) && (c < 0 || (idle < 12 && z[j].cmp(z[c]) < 0))) c = j
    if (c < 0) { seen(); return {} }
    let r = -1, best = Q0
    rows.forEach((row, i) => { if (row[c].sign() > 0) { const q = row[end].div(row[c]), d = r < 0 ? -1 : q.cmp(best); if (d < 0 || (d === 0 && basis[i] < basis[r])) { r = i; best = q } } })
    seen(c, r < 0 ? undefined : r)
    if (r < 0) return { ray: c }
    idle = best.isZero() ? idle + 1 : 0
    pivot(rows, z, r, c); basis[r] = c
    if (++count.n > MOST) throw new MathError('The simplex method needs too many steps here', 'limit')
  }
}
function columns(p: Lp): Col[] {
  const cols: Col[] = p.c.flatMap((_, j): Col[] => (p.free[j] ? [{ kind: 'var', j, sign: 1 }, { kind: 'var', j, sign: -1 }] : [{ kind: 'var', j, sign: 1 }]))
  p.rows.forEach((r, i) => { if (r.op !== '=') cols.push({ kind: 'slack', i, sign: r.op === '<=' ? 1 : -1 }) })
  return cols
}
/** An entry of the problem with its extra columns, before any step. */
const entry = (p: Lp, i: number, q: Col) => (q.kind === 'var' ? (q.sign > 0 ? p.rows[i].a[q.j] : p.rows[i].a[q.j].neg()) : q.i === i ? (q.kind === 'art' ? Q1 : Q.of(q.sign)) : Q0)
const costOf = (p: Lp, q: Col) => { if (q.kind !== 'var') return Q0; const c = p.max ? p.c[q.j] : p.c[q.j].neg(); return q.sign > 0 ? c : c.neg() }
const pointOf = (p: Lp, cols: Col[], basis: number[], rows: Q[][]) => { const x = p.c.map(() => Q0); basis.forEach((b, i) => { const q = cols[b]; if (q.kind === 'var') { const v = rows[i][rows[i].length - 1]; x[q.j] = q.sign > 0 ? x[q.j].add(v) : x[q.j].sub(v) } }); return x }
const objective = (p: Lp, cols: Col[], basis: number[], rows: Q[][]) => {
  const z = [...cols.map(q => costOf(p, q).neg()), Q0]
  basis.forEach((b, i) => { const k = z[b]; if (!k.isZero()) for (let j = 0; j < z.length; j++) z[j] = z[j].sub(k.mul(rows[i][j])) })
  return z
}

/** `twophase` first looks for a corner and then climbs. `dual` starts beyond the limits and comes back. */
export function simplex(p: Lp, method: 'twophase' | 'dual' = 'twophase', keep = true): LpRun {
  const cols = columns(p), tableaus: Tableau[] = [], path: Q[][] = [], count = { n: 0 }
  let rows: Q[][] = [], basis: number[] = [], z: Q[] = [], phase: 1 | 2 = 1
  const seen = (enter?: number, leave?: number) => { if (keep) { if (tableaus.length < KEEP) tableaus.push({ basis: [...basis], rows: rows.map(r => [...r]), z: [...z], phase, enter, leave }); if (phase === 2 || method === 'dual') { const x = pointOf(p, cols, basis, rows), l = path[path.length - 1]; if (!l || l.some((v, i) => !v.eq(x[i]))) path.push(x) } } }
  const finish = (status: LpRun['status'], dropped: number[], ray?: Q[]): LpRun => { const x = pointOf(p, cols, basis, rows); return { status, x, value: dotQ(p.c, x), cols, basis, tableaus, pivots: count.n, path, ray, dropped, last: { rows, z } } }
  if (method === 'dual') {
    if (p.rows.some(r => r.op === '=')) throw new MathError('The dual simplex method needs limits with ≤ or ≥, and there is an equation here. Use the two-phase method.')
    if (cols.some(q => costOf(p, q).sign() > 0)) throw new MathError(`The dual simplex method starts where the objective cannot improve, and here it can. It suits ${p.max ? 'a highest value whose objective has no positive numbers' : 'a lowest value whose objective has no negative numbers'}. Use the two-phase method.`)
    phase = 2
    rows = p.rows.map((r, i) => { const row = [...cols.map(q => entry(p, i, q)), r.b]; return r.op === '>=' ? row.map(v => v.neg()) : row })
    basis = p.rows.map((_, i) => cols.findIndex(q => q.kind === 'slack' && q.i === i)); z = objective(p, cols, basis, rows)
    const end = cols.length
    for (;;) {
      let r = -1
      rows.forEach((row, i) => { if (row[end].sign() < 0 && (r < 0 || (count.n < 200 ? row[end].cmp(rows[r][end]) < 0 : basis[i] < basis[r]))) r = i })
      if (r < 0) { seen(); return finish('optimal', []) }
      let c = -1, best = Q0
      for (let j = 0; j < end; j++) if (rows[r][j].sign() < 0) { const q = z[j].div(rows[r][j].neg()); if (c < 0 || q.cmp(best) < 0) { c = j; best = q } }
      seen(c < 0 ? undefined : c, r)
      if (c < 0) return finish('infeasible', [])
      pivot(rows, z, r, c); basis[r] = c
      if (++count.n > MOST) throw new MathError('The simplex method needs too many steps here', 'limit')
    }
  }
  const real = cols.length
  p.rows.forEach((r, i) => { const s = cols.findIndex(q => q.kind === 'slack' && q.i === i), flip = r.b.sign() < 0 || (r.b.isZero() && r.op === '>='), up = s >= 0 && (cols[s] as { sign: number }).sign * (flip ? -1 : 1) > 0; if (up) basis[i] = s; else { basis[i] = cols.length; cols.push({ kind: 'art', i }) } })
  rows = p.rows.map((r, i) => { const flip = r.b.sign() < 0 || (r.b.isZero() && r.op === '>='), row = cols.map(q => (q.kind === 'art' ? (q.i === i ? Q1 : Q0) : flip ? entry(p, i, q).neg() : entry(p, i, q))); return [...row, flip ? r.b.neg() : r.b] })
  const dropped: number[] = []
  if (cols.length > real) {
    z = [...cols.map(q => (q.kind === 'art' ? Q1 : Q0)), Q0]
    basis.forEach((b, i) => { if (b >= real) z = z.map((v, j) => v.sub(rows[i][j])) })
    climb(rows, z, basis, c => c < real, seen, count)
    if (!z[z.length - 1].isZero()) return finish('infeasible', [])
    // Helpers that stay at zero leave, and a row where none can is a copy of the others
    for (let i = rows.length - 1; i >= 0; i--) if (basis[i] >= real) {
      const c = rows[i].findIndex((v, j) => j < real && !v.isZero())
      if (c >= 0) { pivot(rows, z, i, c); basis[i] = c } else { dropped.push((cols[basis[i]] as { i: number }).i); rows.splice(i, 1); basis.splice(i, 1) }
    }
    rows = rows.map(r => [...r.slice(0, real), r[r.length - 1]]); cols.length = real
  }
  phase = 2; z = objective(p, cols, basis, rows)
  const { ray } = climb(rows, z, basis, () => true, seen, count)
  if (ray !== undefined) {
    const d = p.c.map(() => Q0), move = (q: Col, v: Q) => { if (q.kind === 'var') d[q.j] = q.sign > 0 ? d[q.j].add(v) : d[q.j].sub(v) }
    move(cols[ray], Q1); basis.forEach((b, i) => move(cols[b], rows[i][ray].neg()))
    return finish('unbounded', dropped, d)
  }
  return finish('optimal', dropped)
}

const twin = (cols: Col[], k: number) => { const q = cols[k]; return q.kind === 'var' ? cols.findIndex((w, i) => i !== k && w.kind === 'var' && w.j === q.j) : -1 }
/** Another point with the same best value, or null when the best point is the only one. */
export function another(p: Lp, r: LpRun): Q[] | null {
  const { cols, last } = r, zero = cols.map((_, j) => last.z[j].isZero())
  for (let k = 0; k < cols.length; k++) {
    const other = twin(cols, k)
    if (!zero[k] || r.basis.includes(k) || (other >= 0 && r.basis.includes(other))) continue
    const rows = last.rows.map(q => [...q]), basis = [...r.basis], z = [...cols.map((_, j) => (j === k ? Q.of(-1) : Q0)), Q0], { ray } = climb(rows, z, basis, c => zero[c] && c !== other, () => {}, { n: 0 })
    if (ray === undefined && z[z.length - 1].isZero()) continue
    const x = pointOf(p, cols, basis, rows)
    if (x.some((v, i) => !v.eq(r.x[i]))) return x
    if (ray !== undefined) { const d = [...x], move = (q: Col, v: Q) => { if (q.kind === 'var') d[q.j] = q.sign > 0 ? d[q.j].add(v) : d[q.j].sub(v) }; move(cols[ray], Q1); basis.forEach((b, i) => move(cols[b], rows[i][ray].neg())); if (d.some((v, i) => !v.eq(r.x[i]))) return d }
  }
  return null
}

export interface Span { lo: Q | null; hi: Q | null }
export interface Sense { /** What one more unit on the right side of each limit adds to the best value. */ price: Q[]; /** What one unit of each letter would add. Zero for letters that are used. */ reduced: Q[]; /** How far each number can go before other letters are used. Null means without end. */ cost: Span[]; right: Span[]; degenerate: boolean }
/** What happens to the best value when the numbers of the problem change. */
export function sense(p: Lp, r: LpRun): Sense {
  const keep = p.rows.map((_, i) => i).filter(i => !r.dropped.includes(i)), m = keep.length, B = keep.map((i, k) => [...r.basis.map(b => entry(p, i, r.cols[b])), ...keep.map((_, j) => (j === k ? Q1 : Q0))]), dummy = Array<Q>(2 * m).fill(Q0)
  // Gauss-Jordan on (B | I). Rows are exchanged so that the unit matrix stands on the left.
  for (let c = 0; c < m; c++) { const at = B.findIndex((row, i) => i >= c && !row[c].isZero()); if (at < 0) throw new MathError('The limits depend on each other in a way that prevents this analysis'); [B[c], B[at]] = [B[at], B[c]]; pivot(B, dummy, c, c); dummy.fill(Q0) }
  const inv = B.map(row => row.slice(m)), xB = inv.map(row => dotQ(row, keep.map(i => p.rows[i].b))), cB = r.basis.map(b => costOf(p, r.cols[b])), y = keep.map((_, k) => cB.reduce((s, c, i) => s.add(c.mul(inv[i][k])), Q0)), turn = (v: Q) => (p.max ? v : v.neg())
  const price = p.rows.map((_, i) => { const k = keep.indexOf(i); return k < 0 ? Q0 : turn(y[k]) })
  const span = (lo: Q | null, hi: Q | null, base: Q): Span => ({ lo: lo && base.add(lo), hi: hi && base.add(hi) })
  const right = p.rows.map((row, i): Span => {
    const k = keep.indexOf(i); let lo: Q | null = null, hi: Q | null = null
    if (k < 0) return { lo: row.b, hi: row.b }
    xB.forEach((x, j) => { const d = inv[j][k], s = d.sign(); if (!s) return; const t = x.div(d).neg(); if (s > 0) { if (!lo || t.cmp(lo) > 0) lo = t } else if (!hi || t.cmp(hi) < 0) hi = t })
    return span(lo, hi, row.b)
  })
  const column = (c: number) => { const v = keep.map(i => entry(p, i, r.cols[c])); return inv.map(row => dotQ(row, v)) }, gap = r.cols.map((q, c) => y.reduce((s, v, k) => s.add(v.mul(entry(p, keep[k], q))), Q0).sub(costOf(p, r.cols[c])))
  const cost = p.c.map((c0, j): Span => {
    const c = r.cols.findIndex(q => q.kind === 'var' && q.j === j && q.sign > 0), o = twin(r.cols, c), at = r.basis.indexOf(c), at2 = o >= 0 ? r.basis.indexOf(o) : -1
    let lo: Q | null = null, hi: Q | null = null
    if (at < 0 && at2 < 0) { if (o >= 0) { lo = gap[o].neg() }; hi = gap[c] } else {
      const row = at >= 0 ? at : at2, side = at >= 0 ? 1 : -1
      r.cols.forEach((_, k) => { if (r.basis.includes(k) || k === c || k === o) return; const d = side > 0 ? column(k)[row] : column(k)[row].neg(), s = d.sign(); if (!s) return; const t = gap[k].div(d).neg(); if (s > 0) { if (!lo || t.cmp(lo) > 0) lo = t } else if (!hi || t.cmp(hi) < 0) hi = t })
    }
    return p.max ? span(lo, hi, c0) : span(hi && hi.neg(), lo && (lo as Q).neg(), c0)
  })
  const reduced = p.c.map((_, j) => { const c = r.cols.findIndex(q => q.kind === 'var' && q.j === j && q.sign > 0); return turn(gap[c].neg()) })
  return { price, reduced, cost, right, degenerate: xB.some(v => v.isZero()) }
}
/** A smallest set of limits that cannot all hold, for a problem without a solution. */
export function conflict(p: Lp): number[] {
  const bad = (ids: number[]) => simplex({ ...p, c: p.c.map(() => Q0), rows: ids.map(i => p.rows[i]) }, 'twophase', false).status === 'infeasible'
  let ids = p.rows.map((_, i) => i)
  for (const i of [...ids]) { const less = ids.filter(k => k !== i); if (bad(less)) ids = less }
  return ids
}

export interface Inner { x: number[]; steps: { x: number[]; f: number; gap: number; miss: number }[]; ok: boolean }
/** Mehrotra's predictor-corrector method. It goes through the inside of the region, with ordinary decimals. */
export function interior(p: Lp, tol: number, max: number): Inner {
  const cols = columns(p), n = cols.length, big = p.rows.map((r, i) => Math.max(1e-300, ...cols.map(q => Math.abs(entry(p, i, q).toNumber())), Math.abs(r.b.toNumber()) * 1e-3)), A = p.rows.map((_, i) => cols.map(q => entry(p, i, q).toNumber() / big[i])), b = p.rows.map((r, i) => r.b.toNumber() / big[i]), c = cols.map(q => -costOf(p, q).toNumber())
  const mul = (x: number[]) => A.map(r => r.reduce((s, v, j) => s + v * x[j], 0)), back = (y: number[]) => c.map((_, j) => A.reduce((s, r, i) => s + r[j] * y[i], 0)), dot = (a: number[], q: number[]) => a.reduce((s, v, i) => s + v * q[i], 0), norm = (v: number[]) => Math.max(0, ...v.map(Math.abs))
  const normal = (d: number[], rhs: number[]) => { const M = A.map((r, i) => A.map((q, k) => r.reduce((s, v, j) => s + v * q[j] * d[j], 0) + (i === k ? 1e-14 : 0))); M.forEach((r, i) => { r[i] *= 1 + 1e-13 }); return linear(M, rhs) }
  const point = (x: number[]) => { const out = p.c.map(() => 0); cols.forEach((q, j) => { if (q.kind === 'var') out[q.j] += q.sign * x[j] }); return out }, steps: Inner['steps'] = []
  const y0 = normal(c.map(() => 1), b) ?? b.map(() => 0)
  let x = back(y0), y = normal(c.map(() => 1), mul(c)) ?? b.map(() => 0), s = c.map((v, j) => v - back(y)[j])
  const lift = (v: number[]) => { const d = Math.max(0, -1.5 * Math.min(...v)); return v.map(q => q + d) }
  x = lift(x); s = lift(s)
  const e = dot(x, s), dx = (0.5 * e) / (s.reduce((a, v) => a + v, 0) || 1), ds = (0.5 * e) / (x.reduce((a, v) => a + v, 0) || 1)
  x = x.map(v => Math.max(v + dx, 1e-3)); s = s.map(v => Math.max(v + ds, 1e-3))
  for (let k = 0; ; k++) {
    const rp = mul(x).map((v, i) => b[i] - v), at = back(y), rd = c.map((v, j) => v - at[j] - s[j]), mu = dot(x, s) / n, f = point(x), miss = norm(rp) / (1 + norm(b)), value = p.c.reduce((q, v, j) => q + v.toNumber() * f[j], 0)
    steps.push({ x: f, f: value, gap: (mu * n) / (1 + Math.abs(value)), miss })
    // Without an inside, as with limits that leave one point, the steps can go wrong. The best one so far is the answer then.
    const bad = !finite(...x, ...s, miss), top = steps.reduce((q, v) => (v.miss + v.gap < q.miss + q.gap ? v : q)), stop = () => ({ x: top.x, steps: steps.slice(0, steps.indexOf(top) + 1), ok: top.miss <= Math.max(tol, 1e-6) && top.gap <= Math.max(tol, 1e-6) })
    if (bad || miss > 1e6 * Math.max(1, steps[0].miss) || k >= max || (top.gap < 1e-3 * tol && k - steps.indexOf(top) > 3)) return stop()
    if (miss <= tol && norm(rd) / (1 + norm(c)) <= tol && (mu * n) / (1 + Math.abs(value)) <= tol) return { x: f, steps, ok: true }
    const d = x.map((v, j) => v / s[j]), go = (rc: number[]) => { const t = rc.map((v, j) => (v - x[j] * rd[j]) / s[j]), q = normal(d, rp.map((v, i) => v - A[i].reduce((w, a, j) => w + a * t[j], 0))); if (!q) return null; const aq = back(q), dS = rd.map((v, j) => v - aq[j]); return { q, dS, dX: rc.map((v, j) => (v - x[j] * dS[j]) / s[j]) } }
    const reach = (v: number[], w: number[]) => Math.min(1, ...v.map((q, j) => (w[j] < 0 ? -q / w[j] : Infinity))), a = go(x.map((v, j) => -v * s[j]))
    if (!a) return stop()
    const near = dot(x.map((v, j) => v + reach(x, a.dX) * a.dX[j]), s.map((v, j) => v + reach(s, a.dS) * a.dS[j])) / n, sigma = (near / mu) ** 3, z = go(x.map((v, j) => sigma * mu - v * s[j] - a.dX[j] * a.dS[j]))
    if (!z) return stop()
    const u = Math.min(1, 0.995 * reach(x, z.dX) || 1), w = Math.min(1, 0.995 * reach(s, z.dS) || 1)
    x = x.map((v, j) => v + u * z.dX[j]); y = y.map((v, i) => v + w * z.q[i]); s = s.map((v, j) => v + w * z.dS[j])
  }
}
