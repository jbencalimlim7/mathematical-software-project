import { around, type Flat } from './graph'

/** What a graph is like. Every function here takes the graph as lists of places. */
const all = (n: number) => Array.from({ length: n }, (_, i) => i)
/** Parts that hang together, without looking at directions. */
export function components(f: Flat): number[][] { const near = around(f), at = Array<number>(f.n).fill(-1), out: number[][] = []; for (const s of all(f.n)) { if (at[s] >= 0) continue; const c = [s]; at[s] = out.length; for (let i = 0; i < c.length; i++) for (const v of near[c[i]]) if (at[v] < 0) { at[v] = out.length; c.push(v) } out.push(c.sort((a, b) => a - b)) } return out }
/** Strongly connected parts (Tarjan), each one before those it can reach from. */
export function strong(f: Flat): number[][] {
  const idx = Array<number>(f.n).fill(-1), low = Array<number>(f.n).fill(0), on = Array<boolean>(f.n).fill(false), st: number[] = [], out: number[][] = []; let c = 0
  for (const s of all(f.n)) { if (idx[s] >= 0) continue; const call: [number, number][] = [[s, 0]]; idx[s] = low[s] = c++; st.push(s); on[s] = true
    while (call.length) { const top = call[call.length - 1], [u, i] = top; if (i < f.out[u].length) { top[1]++; const v = f.out[u][i][0]; if (idx[v] < 0) { idx[v] = low[v] = c++; st.push(v); on[v] = true; call.push([v, 0]) } else if (on[v]) low[u] = Math.min(low[u], idx[v]) } else { call.pop(); if (call.length) { const p = call[call.length - 1][0]; low[p] = Math.min(low[p], low[u]) } if (low[u] === idx[u]) { const g: number[] = []; let v; do { v = st.pop()!; on[v] = false; g.push(v) } while (v !== u); out.push(g.sort((a, b) => a - b)) } } } }
  return out.reverse()
}
/** Edges and nodes whose loss splits a part of the graph. */
export function weak(f: Flat): { bridges: number[]; cuts: number[] } {
  const near: [number, number][][] = all(f.n).map(() => []), idx = Array<number>(f.n).fill(-1), low = Array<number>(f.n).fill(0), bridges: number[] = [], cuts = new Set<number>(); let c = 0
  f.e.forEach(({ u, v }, i) => { if (u !== v) { near[u].push([v, i]); near[v].push([u, i]) } })
  for (const s of all(f.n)) { if (idx[s] >= 0) continue; const call: [number, number, number][] = [[s, -1, 0]]; idx[s] = low[s] = c++; let kids = 0
    while (call.length) { const top = call[call.length - 1], [u, via, i] = top; if (i < near[u].length) { top[2]++; const [v, e] = near[u][i]; if (e === via) continue; if (idx[v] < 0) { idx[v] = low[v] = c++; if (u === s) kids++; call.push([v, e, 0]) } else low[u] = Math.min(low[u], idx[v]) } else { call.pop(); if (call.length) { const p = call[call.length - 1][0]; low[p] = Math.min(low[p], low[u]); if (low[u] > idx[p]) bridges.push(via); if (p !== s && low[u] >= idx[p]) cuts.add(p) } } } if (kids > 1) cuts.add(s) }
  return { bridges: bridges.sort((a, b) => a - b), cuts: [...cuts].sort((a, b) => a - b) }
}
/** Steps from s to every node, or Infinity. */
export function steps(f: Flat, s: number): number[] { const d = Array<number>(f.n).fill(Infinity), q = [s]; d[s] = 0; for (let i = 0; i < q.length; i++) for (const [v] of f.out[q[i]]) if (d[v] === Infinity) { d[v] = d[q[i]] + 1; q.push(v) } return d }
/** Two sides with all edges between them, or a cycle of odd length that rules them out. */
export function sides(f: Flat): { side: number[]; odd?: number[] } {
  const near = around(f), side = Array<number>(f.n).fill(-1), from = Array<number>(f.n).fill(-1), loop = f.e.find(e => e.u === e.v); if (loop) return { side, odd: [loop.u] }
  for (const s of all(f.n)) { if (side[s] >= 0) continue; side[s] = 0; const q = [s]; for (let i = 0; i < q.length; i++) for (const v of near[q[i]]) { const u = q[i]; if (side[v] < 0) { side[v] = 1 - side[u]; from[v] = u; q.push(v) } else if (side[v] === side[u]) { const a = [u], b = [v]; while (from[a[a.length - 1]] >= 0) a.push(from[a[a.length - 1]]); while (from[b[b.length - 1]] >= 0) b.push(from[b[b.length - 1]]); while (a.length > 1 && b.length > 1 && a[a.length - 2] === b[b.length - 2]) { a.pop(); b.pop() } return { side, odd: [...a, ...b.slice(0, -1).reverse()] } } } }
  return { side }
}
/** A shortest cycle, as its nodes. Null when there is none. */
export function girth(f: Flat): number[] | null {
  const loop = f.e.find(e => e.u === e.v); if (loop) return [loop.u]; const seen = new Set<string>(); let best: number[] | null = null
  for (const { u, v } of f.e) { const k = f.directed ? `${u} ${v}` : `${Math.min(u, v)} ${Math.max(u, v)}`; if (f.directed ? seen.has(`${v} ${u}`) : seen.has(k)) return [u, v]; seen.add(k) }
  // The shortest way back from the end of each edge to its start, without that edge
  if (f.directed) { for (const s of all(f.n)) { const d = Array<number>(f.n).fill(-1), from = Array<number>(f.n).fill(-1), q = [s]; d[s] = 0; search: for (let i = 0; i < q.length; i++) { if (best && d[q[i]] + 1 >= best.length) break; for (const [v] of f.out[q[i]]) { if (v === s) { const p = [q[i]]; while (from[p[0]] >= 0) p.unshift(from[p[0]]); best = p; break search } if (d[v] < 0) { d[v] = d[q[i]] + 1; from[v] = q[i]; q.push(v) } } } } return best }
  for (const s of all(f.n)) { const d = Array<number>(f.n).fill(-1), from = Array<number>(f.n).fill(-1), via = Array<number>(f.n).fill(-1), q = [s]; d[s] = 0; for (let i = 0; i < q.length; i++) { const u = q[i]; if (best && 2 * d[u] >= best.length) break; for (const [v, e] of f.out[u]) { if (e === via[u]) continue; if (d[v] < 0) { d[v] = d[u] + 1; from[v] = u; via[v] = e; q.push(v) } else if (!best || d[u] + d[v] + 1 < best.length) { const a = [u], b = [v]; while (from[a[0]] >= 0) a.unshift(from[a[0]]); while (from[b[0]] >= 0) b.unshift(from[b[0]]); let k = 0; while (a[k + 1] !== undefined && a[k + 1] === b[k + 1]) k++; best = [...a.slice(k), ...b.slice(k + 1).reverse()] } } } }
  return best
}
/** The number of spanning trees (Kirchhoff), with whole numbers only (Bareiss). */
export function trees(f: Flat): bigint {
  const n = f.n - 1; if (n < 1) return BigInt(f.n); const m = Array.from({ length: n }, () => Array<bigint>(n).fill(0n)); f.e.forEach(({ u, v }) => { if (u === v) return; if (u < n) m[u][u]++; if (v < n) m[v][v]++; if (u < n && v < n) { m[u][v]--; m[v][u]-- } }); let last = 1n, sign = 1n
  for (let k = 0; k < n - 1; k++) { if (!m[k][k]) { const p = m.findIndex((r, i) => i > k && r[k]); if (p < 0) return 0n; [m[k], m[p]] = [m[p], m[k]]; sign = -sign } for (let i = k + 1; i < n; i++) for (let j = k + 1; j < n; j++) m[i][j] = (m[i][j] * m[k][k] - m[i][k] * m[k][j]) / last; last = m[k][k] }
  return sign * m[n - 1][n - 1]
}
/** What kind of graph this is, in words. */
export function kinds(f: Flat): string[] {
  const near = around(f), n = f.n, loop = f.e.some(e => e.u === e.v), seen = new Set<string>(), many = f.e.some(({ u, v }) => { const k = f.directed ? `${u} ${v}` : `${Math.min(u, v)} ${Math.max(u, v)}`; if (seen.has(k)) return true; seen.add(k); return false }), out = [f.directed ? 'directed' : 'undirected', loop ? 'pseudograph (with loops)' : many ? 'multigraph (with parallel edges)' : 'simple']; if (!n || loop || many) return out
  const c = components(f).length, m = f.e.length, deg = near.map(s => s.size); if (f.directed) { if (!loopsIn(f)) out.push('acyclic (DAG)'); return out }
  if (m === n - c) out.push(c === 1 ? 'tree' : 'forest'); if (m === (n * (n - 1)) / 2 && n > 1) out.push(`complete (K${n})`); if (n > 2 && c === 1 && deg.every(d => d === 2)) out.push(`cycle (C${n})`); if (n > 1 && m === n - 1 && c === 1 && deg.every(d => d <= 2)) out.push(`path (P${n})`)
  if (deg.every(d => d === deg[0])) out.push(`${deg[0]}-regular`); const s = sides(f); if (!s.odd) { out.push('bipartite'); const a = s.side.filter(x => !x).length; if (c === 1 && n > 1 && m === a * (n - a)) out.push(`complete bipartite (K${Math.min(a, n - a)},${Math.max(a, n - a)})`) } return out
}
const loopsIn = (f: Flat) => strong(f).some(c => c.length > 1) || f.e.some(e => e.u === e.v)
