import { type Flat } from './graph'

/** Planarity by building faces one path at a time (Demoucron, Malgrange and Pertuiset), and a drawing without crossings (Tutte). */
type Adj = Set<number>[]
const adjOf = (n: number, e: [number, number][]): Adj => { const a: Adj = Array.from({ length: n }, () => new Set()); e.forEach(([u, v]) => { a[u].add(v); a[v].add(u) }); return a }
/** The parts without cut nodes, each as a list of edges. */
export function blocks(n: number, a: Adj): [number, number][][] {
  const idx = Array<number>(n).fill(-1), low = Array<number>(n).fill(0), st: [number, number][] = [], out: [number, number][][] = [], near = a.map(s => [...s]); let c = 0
  for (let s = 0; s < n; s++) { if (idx[s] >= 0) continue; idx[s] = low[s] = c++; const call: [number, number, number][] = [[s, -1, 0]]
    while (call.length) { const t = call[call.length - 1], [u, p, i] = t; if (i < near[u].length) { t[2]++; const v = near[u][i]; if (v === p) continue; if (idx[v] < 0) { st.push([u, v]); idx[v] = low[v] = c++; call.push([v, u, 0]) } else if (idx[v] < idx[u]) { st.push([u, v]); low[u] = Math.min(low[u], idx[v]) } } else { call.pop(); if (!call.length) continue; const q = call[call.length - 1][0]; low[q] = Math.min(low[q], low[u]); if (low[u] >= idx[q]) { const b: [number, number][] = []; for (;;) { const e = st.pop()!; b.push(e); if (e[0] === q && e[1] === u) break } out.push(b) } } } }
  return out
}
/** The faces of a part without cut nodes, or null when it cannot be drawn without crossings. */
function facesOf(n: number, edges: [number, number][]): number[][] | null {
  const G = adjOf(n, edges), V = new Set(edges.flat()); if (edges.length > 3 * V.size - 6 && V.size > 2) return null; if (edges.length === 1) return [[...edges[0]]]
  // Any cycle to start with
  const from = new Map<number, number>(), root = edges[0][0]; let cyc: number[] = []; const st: [number, number][] = [[root, -1]], path: number[] = [], seen = new Set<number>()
  search: while (st.length) { const [u, p] = st.pop()!; if (seen.has(u)) continue; while (path.length && path[path.length - 1] !== p) path.pop(); path.push(u); seen.add(u); from.set(u, p); for (const v of G[u]) { if (v === p) continue; const k = path.indexOf(v); if (k >= 0) { cyc = path.slice(k); break search } st.push([v, u]) } }
  const inH = new Set(cyc), H = adjOf(n, cyc.map((u, i) => [u, cyc[(i + 1) % cyc.length]])); let faces = [[...cyc], [...cyc]], done = cyc.length
  while (done < edges.length) {
    const frags: { at: number[]; path: () => number[] }[] = [], used = new Set<number>()
    for (const [u, v] of edges) if (inH.has(u) && inH.has(v) && !H[u].has(v)) frags.push({ at: [u, v], path: () => [u, v] })
    for (const s of V) { if (inH.has(s) || used.has(s)) continue; const c = [s], at = new Set<number>(); used.add(s); for (let i = 0; i < c.length; i++) for (const v of G[c[i]]) { if (inH.has(v)) at.add(v); else if (!used.has(v)) { used.add(v); c.push(v) } } const inside = new Set(c), l = [...at]
      frags.push({ at: l, path: () => { const a = l[0], back = new Map<number, number>(), q: number[] = []; for (const v of G[a]) if (inside.has(v)) { back.set(v, a); q.push(v) } for (let i = 0; i < q.length; i++) for (const v of G[q[i]]) { if (v !== a && inH.has(v)) { const p = [v]; let x = q[i]; while (x !== a) { p.push(x); x = back.get(x)! } return [...p, a].reverse() } if (inside.has(v) && !back.has(v)) { back.set(v, q[i]); q.push(v) } } return [] } }) }
    let pick: { f: typeof frags[number]; k: number } | null = null
    for (const f of frags) { const ok = faces.flatMap((q, k) => (f.at.every(v => q.includes(v)) ? [k] : [])); if (!ok.length) return null; if (!pick || ok.length === 1) pick = { f, k: ok[0] }; if (ok.length === 1) break }
    const p = pick!.f.path(), q = faces[pick!.k], a = q.indexOf(p[0]), b = q.indexOf(p[p.length - 1]), turn = [...q.slice(a), ...q.slice(0, a)], z = (b - a + q.length) % q.length, mid = p.slice(1, -1)
    faces = [...faces.filter((_, k) => k !== pick!.k), [...turn.slice(0, z + 1), ...[...mid].reverse()], [turn[0], ...mid, ...turn.slice(z)]]
    for (let i = 1; i < p.length; i++) { H[p[i - 1]].add(p[i]); H[p[i]].add(p[i - 1]); done++ } p.forEach(v => inH.add(v))
  }
  return faces
}
const simple = (f: Flat): [number, number][] => { const s = new Set<string>(); return f.e.flatMap(({ u, v }) => { const k = `${Math.min(u, v)} ${Math.max(u, v)}`; if (u === v || s.has(k)) return []; s.add(k); return [[u, v] as [number, number]] }) }
const fits = (n: number, e: [number, number][]) => blocks(n, adjOf(n, e)).every(b => facesOf(n, b))
export interface Planar { planar: boolean; /** A subdivision of K5 or K3,3, as places of nodes. */ bad?: { edges: [number, number][]; kind: 'K5' | 'K3,3'; ends: number[] }; faces?: number }
export function planarity(f: Flat): Planar {
  let e = simple(f); if (fits(f.n, e)) { const near = adjOf(f.n, e), seen = new Set<number>(); let c = 0; for (let s = 0; s < f.n; s++) { if (seen.has(s)) continue; c++; const q = [s]; seen.add(s); while (q.length) for (const v of near[q.pop()!]) if (!seen.has(v)) { seen.add(v); q.push(v) } } return { planar: true, faces: e.length - f.n + c + 1 } }
  // Edges are taken away in blocks as long as the rest still cannot be drawn. What is left is one of the two graphs of Kuratowski.
  e = blocks(f.n, adjOf(f.n, e)).find(b => !facesOf(f.n, b))!; if (e.length > 3 * f.n) e = e.slice(0, 3 * f.n - 5)
  for (let k = Math.max(1, e.length >> 1); ; k = Math.max(1, k >> 1)) { let any = false; for (let i = 0; i < e.length;) { const t = [...e.slice(0, i), ...e.slice(i + k)]; if (!fits(f.n, t)) { e = t; any = true } else i += k } if (k === 1 && !any) break }
  const a = adjOf(f.n, e), ends = a.flatMap((s, i) => (s.size > 2 ? [i] : [])); return { planar: false, bad: { edges: e, kind: ends.length === 5 ? 'K5' : 'K3,3', ends } }
}
/** Places for a drawing with straight edges and without crossings. The graph must be planar. */
export function drawPlanar(f: Flat): [number, number][] | null {
  const n = f.n, e = simple(f); if (n < 3) return Array.from({ length: n }, (_, i) => [i * 100, 0]); if (!fits(n, e)) return null
  // Parts are joined, and then cut nodes are bridged, which never causes a crossing
  const a = adjOf(n, e), seen = new Set<number>(); let last = -1; for (let s = 0; s < n; s++) { if (seen.has(s)) continue; if (last >= 0) { a[last].add(s); a[s].add(last) } last = s; const q = [s]; seen.add(s); while (q.length) for (const v of a[q.pop()!]) if (!seen.has(v)) { seen.add(v); q.push(v) } }
  for (;;) { const b = blocks(n, a); if (b.length < 2) break; const at = new Map<number, number>(); let hit = false; b.forEach((q, i) => { if (hit) return; for (const v of new Set(q.flat())) { const o = at.get(v); if (o !== undefined) { const x = b[o].find(t => t.includes(v))!, y = q.find(t => t.includes(v))!, s = x[0] === v ? x[1] : x[0], t = y[0] === v ? y[1] : y[0]; a[s].add(t); a[t].add(s); hit = true; return } at.set(v, i) } }) }
  const all: [number, number][] = a.flatMap((s, i) => [...s].filter(v => v > i).map(v => [i, v] as [number, number])), faces = facesOf(n, all); if (!faces) return null
  const outer = faces.reduce((x, y) => (y.length > x.length ? y : x)), inner = faces.filter(q => q !== outer && q.length > 3), near = [...a.map(s => [...s]), ...inner.map(q => [...q])]; inner.forEach((q, k) => q.forEach(v => near[v].push(n + k)))
  const p: [number, number][] = near.map(() => [0, 0]), fixed = new Set(outer), R = Math.max(150, 46 * Math.sqrt(n) + 30); outer.forEach((v, i) => { const t = -Math.PI / 2 + (2 * Math.PI * i) / outer.length; p[v] = [R * Math.cos(t), R * Math.sin(t)] })
  for (let t = 0; t < 6000; t++) { let move = 0; near.forEach((l, i) => { if (fixed.has(i)) return; let x = 0, y = 0; for (const j of l) { x += p[j][0]; y += p[j][1] } x /= l.length; y /= l.length; move = Math.max(move, Math.abs(x - p[i][0]) + Math.abs(y - p[i][1])); p[i] = [x, y] }); if (move < 1e-7) break }
  return p.slice(0, n)
}
/** The number of places where two edges cross, for straight edges. */
export function crossings(f: Flat, p: [number, number][]): number {
  const e = simple(f), side = (a: number, b: number, c: number) => (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]); let k = 0
  for (let i = 0; i < e.length; i++) for (let j = 0; j < i; j++) { const [a, b] = e[i], [c, d] = e[j]; if (a === c || a === d || b === c || b === d) continue; if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) k++ } return k
}
