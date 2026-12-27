import { around, type Flat } from './graph'

/** Questions for which no fast exact method is known. Each search has a budget, and says when it ran out. */
const all = (n: number) => Array.from({ length: n }, (_, i) => i)
export const BUDGET = 400000
/** A largest set of nodes that are all joined to each other. */
export function clique(near: Set<number>[], budget = BUDGET): { best: number[]; sure: boolean } {
  let best: number[] = [], left = budget, sure = true; const N = near.length, is = new Uint8Array(N * N); near.forEach((q, i) => q.forEach(j => { is[i * N + j] = 1 }))
  const go = (have: number[], p: number[]) => {
    // Coloring many nodes takes longer, so it uses up more of the budget
    if ((left -= 1 + (p.length ** 2 >> 6)) < 0) { sure = false; return }
    // Nodes of one color cannot be together, so the number of colors is a limit
    const cls: number[][] = []; for (const v of p) { const c = cls.find(q => q.every(u => !is[u * N + v])); if (c) c.push(v); else cls.push([v]) } const seq = cls.flatMap((c, i) => c.map(v => [v, i + 1] as const)); let rest = [...p]
    for (let i = seq.length - 1; i >= 0; i--) { const [v, k] = seq[i]; if (have.length + k <= best.length) return; const next = [...have, v], q = rest.filter(u => is[v * N + u]); if (next.length > best.length) best = next; if (q.length) go(next, q); rest = rest.filter(u => u !== v); if (!sure) return }
  }
  go([], all(near.length).sort((a, b) => near[b].size - near[a].size)); return { best: best.sort((a, b) => a - b), sure }
}
export const opposite = (near: Set<number>[]) => near.map((s, i) => new Set(all(near.length).filter(j => j !== i && !s.has(j))))
/** The fewest colors with different colors at both ends of every edge. */
export function coloring(near: Set<number>[], budget = BUDGET): { color: number[]; k: number; low: number; sure: boolean } {
  const n = near.length, base = clique(near, 50000).best, low = Math.max(n ? 1 : 0, base.length); let color: number[] = [], k = n + 1, left = budget, sure = true
  const c = Array<number>(n).fill(-1), used = near.map(() => new Map<number, number>()), put = (v: number, x: number) => { c[v] = x; near[v].forEach(u => used[u].set(x, (used[u].get(x) ?? 0) + 1)) }, take = (v: number) => { const x = c[v]; c[v] = -1; near[v].forEach(u => { const m = used[u].get(x)! - 1; if (m) used[u].set(x, m); else used[u].delete(x) }) }
  base.forEach((v, i) => put(v, i))
  const go = (done: number, m: number) => {
    if (m >= k || k === low) return; if (done === n) { k = m; color = [...c]; return } if ((left -= 1 + (n >> 6)) < 0) { sure = false; return }
    // The node with the most colors around it has the fewest choices (Brélaz)
    let v = -1; for (let i = 0; i < n; i++) if (c[i] < 0 && (v < 0 || used[i].size > used[v].size || (used[i].size === used[v].size && near[i].size > near[v].size))) v = i
    for (let x = 0; x <= Math.min(m, k - 2); x++) if (!used[v].has(x)) { put(v, x); go(done + 1, Math.max(m, x + 1)); take(v); if (!sure && color.length) return }
  }
  go(base.length, base.length); return { color, k: n ? k : 0, low, sure: sure || k === low }
}
/** The fewest nodes that reach every node in one step or none. */
export function dominating(near: Set<number>[], budget = BUDGET): { best: number[]; sure: boolean } {
  const n = near.length, ball = near.map((s, i) => [i, ...s]), greedy: number[] = [], miss = new Set(all(n)); while (miss.size) { const gain = (i: number) => ball[i].reduce((a, v) => a + +miss.has(v), 0), v = all(n).reduce((a, b) => (gain(b) > gain(a) ? b : a)); greedy.push(v); ball[v].forEach(u => miss.delete(u)) }
  let best = greedy, left = budget, sure = true; const hit = Array<number>(n).fill(0), big = Math.max(1, ...ball.map(b => b.length))
  const go = (have: number[], open: number) => { if (!open) { if (have.length < best.length) best = [...have]; return } if (--left < 0) { sure = false; return } if (have.length + Math.ceil(open / big) >= best.length) return
    let v = -1; for (let i = 0; i < n; i++) if (!hit[i] && (v < 0 || ball[i].length < ball[v].length)) v = i
    for (const u of [...ball[v]].sort((a, b) => ball[b].length - ball[a].length)) { let o = open; ball[u].forEach(w => { if (!hit[w]++) o-- }); go([...have, u], o); ball[u].forEach(w => { hit[w]-- }); if (!sure) return } }
  go([], n); return { best: best.sort((a, b) => a - b), sure }
}
/** A walk through every node once, closed or open. `sure` is false when the search was cut short without a result. */
export function hamilton(f: Flat, closed: boolean, budget = 3e6): { path: number[] | null; sure: boolean } {
  const n = f.n, to = f.out.map((l, u) => new Set(l.map(q => q[0]).filter(v => v !== u))); if (n === 1) return { path: closed ? null : [0], sure: true }; if (closed && !f.directed && n < 3) return { path: null, sure: true }
  if (n <= 20) {
    // Sets of visited nodes as bits: which nodes can be last?
    const N = 1 << n, end = new Int32Array(N), mask = to.map(s => [...s].reduce((m, v) => m | (1 << v), 0)), back = all(n).map(v => mask.reduce((m, s, u) => (s >> v & 1 ? m | (1 << u) : m), 0)); if (closed) end[1] = 1; else for (let i = 0; i < n; i++) end[1 << i] = 1 << i
    for (let s = 1; s < N; s++) { const e = end[s]; if (!e) continue; for (let v = 0; v < n; v++) if (!(s >> v & 1) && back[v] & e) end[s | 1 << v] |= 1 << v }
    let last = end[N - 1]; if (closed) last &= back[0]; if (!last) return { path: null, sure: true }; const p: number[] = []; let s = N - 1, v = 31 - Math.clz32(last); for (;;) { p.unshift(v); s ^= 1 << v; if (!s) break; v = 31 - Math.clz32(end[s] & back[v]) } return { path: p, sure: true }
  }
  let left = budget, sure = true; const used = Array<boolean>(n).fill(false), p: number[] = [], free = (u: number) => { let k = 0; to[u].forEach(v => { if (!used[v]) k++ }); return k }
  const go = (u: number): boolean => { if (--left < 0) { sure = false; return false } used[u] = true; p.push(u); if (p.length === n) { if (!closed || to[u].has(p[0])) return true } else for (const v of [...to[u]].filter(x => !used[x]).map(x => [free(x), x]).sort((a, b) => a[0] - b[0])) { if (go(v[1])) return true; if (!sure) return false } used[u] = false; p.pop(); return false }
  for (const s of closed ? [0] : all(n).sort((a, b) => to[a].size - to[b].size)) { if (go(s)) return { path: p, sure: true }; if (!sure) break } return { path: null, sure }
}
/** The shortest round trip through all nodes for a table of distances. Exact up to 15 nodes (Held and Karp). */
export function trip(d: number[][]): { path: number[]; total: number; sure: boolean } {
  const n = d.length, len = (p: number[]) => p.reduce((s, v, i) => s + d[v][p[(i + 1) % n]], 0); if (n < 2) return { path: all(n), total: 0, sure: true }
  if (n <= 15) { const m = n - 1, N = 1 << m, c = new Float64Array(N * m).fill(Infinity), from = new Int8Array(N * m).fill(-1); for (let i = 0; i < m; i++) c[(1 << i) * m + i] = d[0][i + 1]
    for (let s = 1; s < N; s++) for (let i = 0; i < m; i++) { const a = c[s * m + i]; if (a === Infinity || !(s >> i & 1)) continue; for (let j = 0; j < m; j++) { if (s >> j & 1) continue; const t = (s | 1 << j) * m + j, v = a + d[i + 1][j + 1]; if (v < c[t]) { c[t] = v; from[t] = i } } }
    let s = N - 1, v = 0; for (let i = 1; i < m; i++) if (c[s * m + i] + d[i + 1][0] < c[s * m + v] + d[v + 1][0]) v = i; const total = c[s * m + v] + d[v + 1][0], p: number[] = []; while (v >= 0) { p.unshift(v + 1); const q = from[s * m + v]; s ^= 1 << v; v = q } return { path: [0, ...p], total, sure: true } }
  let best: number[] = [], low = Infinity
  for (const s of all(Math.min(n, 12))) { const p = [s], rest = new Set(all(n).filter(i => i !== s)); while (rest.size) { const u = p[p.length - 1], v = [...rest].reduce((a, b) => (d[u][b] < d[u][a] ? b : a)); p.push(v); rest.delete(v) }
    for (let again = true, t = 0; again && t < 60; t++) { again = false; for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) { const q = [...p.slice(0, i), ...p.slice(i, j + 1).reverse(), ...p.slice(j + 1)]; if (len(q) < len(p) - 1e-9) { p.splice(0, n, ...q); again = true } } } if (len(p) < low) { low = len(p); best = [...p] } }
  return { path: best, total: low, sure: false }
}
/** The largest set of edges without a shared end, in any graph (Edmonds). Gives the partner of each node, or -1. */
export function matching(near: Set<number>[]): number[] {
  const n = near.length, mate = Array<number>(n).fill(-1), g = near.map(s => [...s]); for (let u = 0; u < n; u++) if (mate[u] < 0) { const v = g[u].find(x => mate[x] < 0); if (v !== undefined) { mate[u] = v; mate[v] = u } }
  const p = Array<number>(n), base = Array<number>(n)
  const lca = (a: number, b: number) => { const s = new Set<number>(); for (;;) { a = base[a]; s.add(a); if (mate[a] < 0) break; a = p[mate[a]] } for (;;) { b = base[b]; if (s.has(b)) return b; b = p[mate[b]] } }
  const find = (root: number): number => { const used = Array<boolean>(n).fill(false); p.fill(-1); for (let i = 0; i < n; i++) base[i] = i; used[root] = true; const q = [root]
    for (let h = 0; h < q.length; h++) { const v = q[h]; for (const t of g[v]) { if (base[v] === base[t] || mate[v] === t) continue
      if (t === root || (mate[t] >= 0 && p[mate[t]] >= 0)) { const b = lca(v, t), inB = new Set<number>(), mark = (x: number, c: number) => { while (base[x] !== b) { inB.add(base[x]); inB.add(base[mate[x]]); p[x] = c; c = mate[x]; x = p[mate[x]] } }; mark(v, t); mark(t, v); for (let i = 0; i < n; i++) if (inB.has(base[i])) { base[i] = b; if (!used[i]) { used[i] = true; q.push(i) } } }
      else if (p[t] < 0) { p[t] = v; if (mate[t] < 0) return t; used[mate[t]] = true; q.push(mate[t]) } } } return -1 }
  for (let u = 0; u < n; u++) { if (mate[u] >= 0) continue; let v = find(u); while (v >= 0) { const a = p[v], b = mate[a]; mate[v] = a; mate[a] = v; v = b } } return mate
}
/** Groups with many edges inside and few between them, by joining and moving nodes while the modularity grows. */
export function groups(f: Flat): { at: number[]; q: number } {
  const n = f.n, W = Array.from({ length: n }, () => new Map<number, number>()), deg = Array<number>(n).fill(0); let m2 = 0; f.e.forEach(({ u, v, w }) => { const k = Math.abs(w); W[u].set(v, (W[u].get(v) ?? 0) + k); W[v].set(u, (W[v].get(u) ?? 0) + k); deg[u] += k; deg[v] += k; m2 += 2 * k }); if (!m2) return { at: all(n), q: 0 }
  const quality = (at: number[]) => { const s = new Map<number, [number, number]>(); at.forEach((c, i) => { const t = s.get(c) ?? [0, 0]; t[1] += deg[i]; W[i].forEach((w, j) => { if (at[j] === c) t[0] += w }); s.set(c, t) }); return [...s.values()].reduce((a, [i, d]) => a + i / m2 - (d / m2) ** 2, 0) }
  const at = all(n), polish = () => { for (let t = 0, any = true; any && t < 50; t++) { any = false; const D = new Map<number, number>(); at.forEach((c, i) => D.set(c, (D.get(c) ?? 0) + deg[i])); for (let i = 0; i < n; i++) { const to = new Map<number, number>([[at[i], 0]]); W[i].forEach((w, j) => { if (j !== i) to.set(at[j], (to.get(at[j]) ?? 0) + w) }); D.set(at[i], D.get(at[i])! - deg[i]); let c = at[i], g = (to.get(c) ?? 0) - (deg[i] * D.get(c)!) / m2; to.forEach((w, k) => { const v = w - (deg[i] * (D.get(k) ?? 0)) / m2; if (v > g + 1e-12) { g = v; c = k } }); if (c !== at[i]) { at[i] = c; any = true } D.set(c, (D.get(c) ?? 0) + deg[i]) } } }
  polish(); for (;;) { const ids = [...new Set(at)], D = new Map(ids.map(c => [c, 0])), B = new Map<string, number>(); at.forEach((c, i) => { D.set(c, D.get(c)! + deg[i]); W[i].forEach((w, j) => { if (at[j] > c) B.set(`${c} ${at[j]}`, (B.get(`${c} ${at[j]}`) ?? 0) + w) }) }); let g = 1e-12, pick: number[] | null = null; B.forEach((w, k) => { const [a, b] = k.split(' ').map(Number), v = (2 * w) / m2 - (2 * D.get(a)! * D.get(b)!) / (m2 * m2); if (v > g) { g = v; pick = [a, b] } }); if (!pick) break; const [a, b] = pick as number[]; at.forEach((c, i) => { if (c === b) at[i] = a }) } polish()
  const seen = [...new Set(at)]; return { at: at.map(c => seen.indexOf(c)), q: quality(at) }
}
