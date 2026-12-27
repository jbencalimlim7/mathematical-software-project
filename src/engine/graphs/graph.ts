import { MathError } from '../errors'
import { random } from '../numerical/types'

/** Graphs made of nodes and edges. They are drawn on the Graph Theory page and saved with the other work. */
export interface Node { id: number; name: string; x: number; y: number }
export interface Edge { id: number; from: number; to: number; /** 1 when the graph has no weights. */ w: number }
export interface Net { name: string; directed: boolean; weighted: boolean; nodes: Node[]; edges: Edge[] }
/** The same graph with places in a list instead of ids. `out[u]` holds [v, edge] for every edge that can be used from u. */
export interface Flat { n: number; directed: boolean; e: { u: number; v: number; w: number }[]; out: [number, number][][]; into: [number, number][][] }
export const MOST = 300, NAME = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
export function flat(g: Net): Flat {
  const at = new Map(g.nodes.map((n, i) => [n.id, i])), n = g.nodes.length, e = g.edges.map(q => ({ u: at.get(q.from)!, v: at.get(q.to)!, w: g.weighted ? q.w : 1 })), out: [number, number][][] = Array.from({ length: n }, () => []), into: [number, number][][] = Array.from({ length: n }, () => [])
  e.forEach((q, i) => { out[q.u].push([q.v, i]); into[q.v].push([q.u, i]); if (!g.directed && q.u !== q.v) { out[q.v].push([q.u, i]); into[q.u].push([q.v, i]) } })
  return { n, directed: g.directed, e, out, into }
}
/** Neighbors without repeats, loops and directions, as sets. */
export const around = (f: Flat): Set<number>[] => { const s = Array.from({ length: f.n }, () => new Set<number>()); f.e.forEach(({ u, v }) => { if (u !== v) { s[u].add(v); s[v].add(u) } }); return s }
export const nextName = (g: Net) => { const used = new Set(g.nodes.map(n => n.name)); for (let i = 0; ; i++) { const t = i < 26 ? NAME[i] : `${NAME[i % 26]}${Math.floor(i / 26)}`; if (!used.has(t)) return t } }
export const nextId = (l: { id: number }[]) => l.reduce((m, q) => Math.max(m, q.id), 0) + 1

/** Builds a graph from names and pairs, without places. */
export function build(name: string, names: string[], pairs: [number, number, number?][], o: { directed?: boolean; weighted?: boolean } = {}): Net {
  return { name, directed: !!o.directed, weighted: !!o.weighted, nodes: names.map((t, i) => ({ id: i + 1, name: t, x: 0, y: 0 })), edges: pairs.map(([a, b, w], i) => ({ id: i + 1, from: a + 1, to: b + 1, w: w ?? 1 })) }
}
const names = (n: number) => Array.from({ length: n }, (_, i) => (n <= 26 ? NAME[i] : String(i + 1)))
const all = (n: number) => Array.from({ length: n }, (_, i) => i)
export const KINDS: { id: string; name: string; about: string; boxes: ('n' | 'm' | 'p')[]; most: number }[] = [
  { id: 'complete', name: 'Complete graph', about: 'Every two nodes are joined.', boxes: ['n'], most: 40 }, { id: 'cycle', name: 'Cycle', about: 'One closed ring.', boxes: ['n'], most: 200 }, { id: 'path', name: 'Path', about: 'One line without branches.', boxes: ['n'], most: 200 }, { id: 'star', name: 'Star', about: 'One center joined to all others.', boxes: ['n'], most: 200 },
  { id: 'wheel', name: 'Wheel', about: 'A cycle with a center joined to all of it.', boxes: ['n'], most: 200 }, { id: 'bipartite', name: 'Complete bipartite graph', about: 'Two sides, with every node joined to the whole other side.', boxes: ['n', 'm'], most: 40 }, { id: 'grid', name: 'Grid', about: 'Rows and columns, like streets.', boxes: ['n', 'm'], most: 16 }, { id: 'tree', name: 'Binary tree', about: 'Every node has two children.', boxes: ['n'], most: 200 },
  { id: 'cube', name: 'Hypercube', about: 'Words of 0 and 1, joined when they differ in one place.', boxes: ['n'], most: 7 }, { id: 'petersen', name: 'Petersen graph', about: 'A small graph that disproves many guesses.', boxes: [], most: 10 }, { id: 'random', name: 'Random graph', about: 'Each pair is joined with the same chance.', boxes: ['n', 'p'], most: 200 }, { id: 'randomtree', name: 'Random tree', about: 'Connected, without cycles.', boxes: ['n'], most: 200 },
]
export function generate(kind: string, n: number, m = 3, p = 0.3, seed = 1): Net {
  const k = KINDS.find(q => q.id === kind); if (!k) throw new MathError('This kind of graph is not known')
  if (!k.boxes.length) n = 10; const least = kind === 'cycle' ? 3 : kind === 'wheel' ? 4 : 1
  if (!Number.isInteger(n) || n < least || n > k.most) throw new MathError(`Use a whole number from ${least} to ${k.most} for n`, 'limit'); if (k.boxes.includes('m') && (!Number.isInteger(m) || m < 1 || m > k.most)) throw new MathError(`Use a whole number from 1 to ${k.most} for m`, 'limit'); if (!(p >= 0 && p <= 1)) throw new MathError('The chance must be from 0 to 1')
  const rnd = random(seed), pairs: [number, number][] = [], every = (f: (i: number, j: number) => boolean, c = n) => { for (let i = 0; i < c; i++) for (let j = i + 1; j < c; j++) if (f(i, j)) pairs.push([i, j]) }; let N = n, label = `${k.name} with ${n} nodes`
  if (kind === 'complete') { every(() => true); label = `Complete graph K${n}` } else if (kind === 'cycle') { for (let i = 0; i < n; i++) pairs.push([i, (i + 1) % n]); label = `Cycle C${n}` } else if (kind === 'path') { for (let i = 1; i < n; i++) pairs.push([i - 1, i]); label = `Path P${n}` } else if (kind === 'star') for (let i = 1; i < n; i++) pairs.push([0, i])
  else if (kind === 'wheel') { for (let i = 1; i < n; i++) pairs.push([0, i], [i, i === n - 1 ? 1 : i + 1]) } else if (kind === 'bipartite') { N = n + m; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) pairs.push([i, n + j]); label = `Complete bipartite graph K${n},${m}` } else if (kind === 'grid') { N = n * m; for (let i = 0; i < N; i++) { if ((i + 1) % m) pairs.push([i, i + 1]); if (i + m < N) pairs.push([i, i + m]) } label = `Grid ${n} × ${m}` } else if (kind === 'tree') for (let i = 1; i < n; i++) pairs.push([(i - 1) >> 1, i])
  else if (kind === 'cube') { N = 1 << n; every((i, j) => { const d = i ^ j; return !(d & (d - 1)) }, N); label = `Hypercube of dimension ${n}` } else if (kind === 'petersen') { for (let i = 0; i < 5; i++) pairs.push([i, (i + 1) % 5], [i, i + 5], [i + 5, ((i + 2) % 5) + 5]); label = 'Petersen graph' } else if (kind === 'random') every(() => rnd() < p); else for (let i = 1; i < n; i++) pairs.push([Math.floor(rnd() * i), i])
  const g = build(label, kind === 'cube' ? all(N).map(i => i.toString(2).padStart(n, '0')) : names(N), pairs), R = 60 + N * 9
  const put = (i: number, x: number, y: number) => { g.nodes[i].x = Math.round(x); g.nodes[i].y = Math.round(y) }, ring = (l: number[], r: number, turn = 0) => l.forEach((i, j) => { const a = -Math.PI / 2 + turn + (2 * Math.PI * j) / l.length; put(i, r * Math.cos(a), r * Math.sin(a)) })
  if (['complete', 'cycle'].includes(kind)) ring(all(N), R); else if (kind === 'path') all(N).forEach(i => put(i, (i % 12) * 80, Math.floor(i / 12) * 80)); else if (kind === 'star' || kind === 'wheel') { put(0, 0, 0); ring(all(N).slice(1), R) } else if (kind === 'bipartite') { all(n).forEach(i => put(i, 0, (i - (n - 1) / 2) * 75)); all(m).forEach(j => put(n + j, 260, (j - (m - 1) / 2) * 75)) } else if (kind === 'grid') all(N).forEach(i => put(i, (i % m) * 85, Math.floor(i / m) * 85)); else if (kind === 'petersen') { ring(all(5), 170); ring(all(5).map(i => i + 5), 85) } else arrange(g, kind === 'tree' || kind === 'randomtree' ? 'layers' : 'force')
  return g
}

/** Reads edges, one or more on each line: A-B, B->C: 4, A B 4, (A,B,4). A name alone is a node without edges. */
export function readEdges(src: string, name = 'My graph'): Net {
  const pairs: [string, string, number | null, boolean][] = [], seen: string[] = [], add = (t: string) => { if (!seen.includes(t)) seen.push(t) }; let arrows = false, lines = false
  const W = '([\\p{L}\\p{N}_.]+|"[^"]+")', num = '(-?\\d+(?:\\.\\d+)?)', clean = (t: string) => t.replace(/^"|"$/g, ''), one = new RegExp(`^${W}\\s*(<->|->|<-|→|←|↔|--|-|–)\\s*${W}(?:\\s*(?:[:=(]|\\s)\\s*${num}\\)?)?$`, 'u'), tuple = new RegExp(`^\\(\\s*${W}\\s*[, ]\\s*${W}(?:\\s*[, ]\\s*${num})?\\s*\\)$`, 'u'), plain = new RegExp(`^${W}\\s+${W}(?:\\s+${num})?$`, 'u'), alone = new RegExp(`^${W}$`, 'u'), chain = new RegExp(`^${W}(?:\\s*(?:->|→|-|–)\\s*${W}){2,}$`, 'u')
  const text = src.replace(/−/g, '-'), parts = text.split(/[;\n]|,(?![^()]*\))/).map(t => t.trim()).filter(Boolean)
  for (const t of parts) {
    let m = one.exec(t); if (m) { const [, a, s, b, w] = m, back = s === '<-' || s === '←', both = s === '<->' || s === '↔', dir = back || both || s === '->' || s === '→'; if (dir) arrows = true; else lines = true; const A = clean(back ? b : a), B = clean(back ? a : b), v = w === undefined ? null : +w; add(clean(a)); add(clean(b)); pairs.push([A, B, v, dir]); if (both) pairs.push([B, A, v, true]); continue }
    if (chain.test(t)) { const dir = /->|→/.test(t), l = t.split(/\s*(?:->|→|-|–)\s*/).map(clean); if (dir) arrows = true; else lines = true; l.forEach(add); for (let i = 1; i < l.length; i++) pairs.push([l[i - 1], l[i], null, dir]); continue }
    m = tuple.exec(t) ?? plain.exec(t); if (m) { add(clean(m[1])); add(clean(m[2])); pairs.push([clean(m[1]), clean(m[2]), m[3] === undefined ? null : +m[3], false]); continue }
    m = alone.exec(t); if (m) { add(clean(m[1])); continue }
    throw new MathError(`“${t.slice(0, 40)}” is not an edge. Write edges such as A-B, B->C or A-C: 4.`, 'syntax')
  }
  if (!seen.length) throw new MathError('Write at least one edge, such as A-B', 'syntax'); if (seen.length > MOST) throw new MathError(`Use at most ${MOST} nodes`, 'limit'); if (arrows && lines) throw new MathError('Use either - for edges without a direction, or -> for edges with one, but not both')
  const weighted = pairs.some(p => p[2] !== null), g = build(name, seen, pairs.map(p => [seen.indexOf(p[0]), seen.indexOf(p[1]), p[2] ?? 1]), { directed: arrows, weighted }); arrange(g, arrows && !loops(flat(g)) ? 'layers' : 'force'); return g
}
export const show = (v: number) => String(+v.toPrecision(12)).replace('-', '−')
export function edgeText(g: Net): string { const by = new Map(g.nodes.map(n => [n.id, /^[\p{L}\p{N}_.]+$/u.test(n.name) ? n.name : `"${n.name}"`])), used = new Set(g.edges.flatMap(e => [e.from, e.to])); return [...g.edges.map(e => `${by.get(e.from)} ${g.directed ? '->' : '-'} ${by.get(e.to)}${g.weighted ? `: ${e.w}` : ''}`), ...g.nodes.filter(n => !used.has(n.id)).map(n => by.get(n.id)!)].join('\n') }

/** The number of edges between each two nodes, or the weight when the graph has weights. `twice` says that several edges had to be joined. */
export function matrixOf(g: Net): { m: number[][]; twice: boolean } { const f = flat(g), m = Array.from({ length: f.n }, () => Array<number>(f.n).fill(0)), has = new Set<string>(); let twice = false; f.e.forEach(({ u, v, w }) => { const add = (a: number, b: number) => { const k = `${a} ${b}`; if (g.weighted && has.has(k)) { twice = true; m[a][b] = Math.min(m[a][b], w) } else m[a][b] += g.weighted ? w : 1; has.add(k) }; add(u, v); if (!g.directed && u !== v) add(v, u) }); return { m, twice } }
/** Rows are nodes and columns are edges. With directions, −1 is the start and 1 the end. */
export const incidence = (g: Net): number[][] => { const f = flat(g); return Array.from({ length: f.n }, (_, i) => f.e.map(({ u, v }) => (g.directed ? (u === v ? 0 : v === i ? 1 : u === i ? -1 : 0) : (u === i ? 1 : 0) + (v === i ? 1 : 0)))) }
export function fromMatrix(m: number[][], name = 'From a matrix', weighted?: boolean): Net {
  const n = m.length; if (!n || m.some(r => r.length !== n)) throw new MathError('An adjacency matrix has as many rows as columns', 'dimension'); if (n > MOST) throw new MathError(`Use at most ${MOST} nodes`, 'limit'); if (m.some(r => r.some(v => !Number.isFinite(v)))) throw new MathError('The matrix must contain numbers')
  const sym = m.every((r, i) => r.every((v, j) => v === m[j][i])), w = weighted ?? m.some(r => r.some(v => v < 0 || !Number.isInteger(v) || v > 3)), pairs: [number, number, number?][] = []
  m.forEach((r, i) => r.forEach((v, j) => { if (!v || (sym && j < i)) return; if (w) pairs.push([i, j, v]); else for (let k = 0; k < v; k++) pairs.push([i, j]) })); const g = build(name, names(n), pairs, { directed: !sym, weighted: w }); arrange(g, 'force'); return g
}

/** True when a graph with directions has a cycle. */
export function loops(f: Flat): boolean { const d = f.into.map(l => l.length), q = d.flatMap((k, i) => (k ? [] : [i])); let c = 0; while (q.length) { const u = q.pop()!; c++; f.out[u].forEach(([v]) => { if (!--d[v]) q.push(v) }) } return c < f.n }
export type Layout = 'force' | 'circle' | 'layers' | 'sides' | 'flat'
/** Gives every node a place. The result is the same each time. */
export function arrange(g: Net, how: Layout, places?: [number, number][]) {
  const f = flat(g), n = f.n; if (!n) return; const near = around(f), set = (p: [number, number][]) => { const cx = p.reduce((s, q) => s + q[0], 0) / n, cy = p.reduce((s, q) => s + q[1], 0) / n; g.nodes.forEach((q, i) => { q.x = Math.round(p[i][0] - cx); q.y = Math.round(p[i][1] - cy) }) }
  const ring = (): [number, number][] => { const R = Math.max(70, (n * 62) / (2 * Math.PI)); return all(n).map(i => { const a = -Math.PI / 2 + (2 * Math.PI * i) / n; return [R * Math.cos(a), R * Math.sin(a)] }) }
  if (places) return set(places); if (how === 'circle') return set(ring())
  if (how === 'layers' || how === 'sides') {
    const lev = Array<number>(n).fill(-1)
    if (how === 'layers' && g.directed && !loops(f)) { const d = f.into.map(l => l.length), q = d.flatMap((k, i) => (k ? [] : [i])); q.forEach(i => { lev[i] = 0 }); while (q.length) { const u = q.shift()!; f.out[u].forEach(([v]) => { lev[v] = Math.max(lev[v], lev[u] + 1); if (!--d[v]) q.push(v) }) } }
    else for (const s of g.directed ? [...all(n)].sort((a, b) => f.into[a].length - f.into[b].length) : all(n)) { if (lev[s] >= 0) continue; lev[s] = 0; const q = [s]; while (q.length) { const u = q.shift()!; for (const v of near[u]) if (lev[v] < 0) { lev[v] = how === 'sides' ? 1 - lev[u] : lev[u] + 1; q.push(v) } } }
    const rows: number[][] = []; const seen = new Set<number>(), walk = (u: number) => { const st = [u]; while (st.length) { const x = st.pop()!; if (seen.has(x)) continue; seen.add(x); (rows[lev[x]] ??= []).push(x); [...near[x]].reverse().forEach(v => { if (!seen.has(v)) st.push(v) }) } }; [...all(n)].sort((a, b) => lev[a] - lev[b]).forEach(walk)
    const x = Array<number>(n).fill(0), W = Math.max(...rows.map(r => r.length)), put = () => rows.forEach(r => r.forEach((i, k) => { x[i] = (W * (k + 0.5)) / r.length })); put()
    for (let t = 0; t < 10; t++) { for (const r of t % 2 ? [...rows].reverse() : rows) { const mid = new Map(r.map(i => { const l = [...near[i]].filter(j => (t % 2 ? lev[j] > lev[i] : lev[j] < lev[i])); return [i, l.length ? l.reduce((s, j) => s + x[j], 0) / l.length : x[i]] })); r.sort((a, b) => mid.get(a)! - mid.get(b)!) } put() }
    return set(all(n).map(i => (how === 'sides' || g.directed ? [lev[i] * (how === 'sides' ? 260 : 130), x[i] * 72] : [x[i] * 66, lev[i] * 90])))
  }
  // Nodes push each other away, and edges pull their ends together (Fruchterman and Reingold)
  const L = 92, p = ring(), rnd = random(7); p.forEach(q => { q[0] += rnd() * 9; q[1] += rnd() * 9 }); const steps = n > 150 ? 120 : 400
  for (let t = 0; t < steps; t++) {
    const d = p.map(() => [0, 0]), heat = L * 0.9 * (1 - t / steps) + 0.5
    for (let i = 0; i < n; i++) { for (let j = 0; j < i; j++) { const dx = p[i][0] - p[j][0], dy = p[i][1] - p[j][1], r2 = dx * dx + dy * dy + 0.01, k = (L * L) / r2; d[i][0] += dx * k; d[i][1] += dy * k; d[j][0] -= dx * k; d[j][1] -= dy * k } for (const j of near[i]) if (j < i) { const dx = p[i][0] - p[j][0], dy = p[i][1] - p[j][1], k = Math.hypot(dx, dy) / L; d[i][0] -= dx * k; d[i][1] -= dy * k; d[j][0] += dx * k; d[j][1] += dy * k } d[i][0] -= p[i][0] * 0.12; d[i][1] -= p[i][1] * 0.12 }
    p.forEach((q, i) => { const l = Math.hypot(d[i][0], d[i][1]) || 1, m = Math.min(l, heat) / l; q[0] += d[i][0] * m; q[1] += d[i][1] * m })
  }
  set(p)
}
/** Worked examples from daily life. */
export const NETS: { id: string; name: string; about: string; text: string; places?: [number, number][] }[] = [
  { id: 'roads', name: 'Road map', about: 'Towns with distances in km. Try the shortest path from A to F, or the cheapest network that joins all.', text: 'A-B: 4\nA-C: 2\nB-C: 1\nB-D: 5\nC-D: 8\nC-E: 10\nD-E: 2\nD-F: 6\nE-F: 3', places: [[0, 0], [130, -90], [130, 90], [280, -90], [280, 90], [410, 0]] },
  { id: 'pipes', name: 'Pipes', about: 'Each weight is what a pipe can carry. Try the largest flow from S to T.', text: 'S->A: 16\nS->C: 13\nA->B: 12\nC->A: 4\nB->C: 9\nC->D: 14\nD->B: 7\nB->T: 20\nD->T: 4', places: [[0, 0], [130, -80], [130, 80], [290, -80], [290, 80], [420, 0]] },
  { id: 'project', name: 'Project plan', about: 'An arrow says that one task must end before the next begins, and its weight is the time in days. Try an order for the tasks, and the longest path.', text: 'Start->Plan: 3\nStart->Buy: 5\nPlan->Build: 6\nBuy->Build: 2\nBuild->Test: 4\nPlan->Manual: 7\nManual->Ship: 2\nTest->Ship: 1' },
  { id: 'friends', name: 'Friends', about: 'Who knows whom. Try the most central person, the groups and the largest clique.', text: 'Ana-Ben\nAna-Cleo\nBen-Cleo\nBen-Dan\nCleo-Dan\nAna-Dan\nDan-Eve\nEve-Finn\nEve-Gia\nFinn-Gia\nGia-Hugo\nFinn-Hugo\nEve-Hugo' },
  { id: 'jobs', name: 'People and jobs', about: 'Who can do which job. Try the largest matching.', text: 'Ana-Cook\nAna-Drive\nBen-Cook\nCleo-Drive\nCleo-Paint\nDan-Paint\nDan-Repair\nEve-Cook' },
  { id: 'exams', name: 'Exams', about: 'An edge joins two exams that share a student. Try the coloring: each color is a time slot.', text: 'Math-Physics\nMath-Chemistry\nPhysics-Chemistry\nChemistry-Biology\nBiology-Art\nArt-History\nMath-History\nPhysics-History' },
  { id: 'bridges', name: 'Bridges of Königsberg', about: 'The puzzle that started graph theory: is there a walk over every bridge exactly once?', text: 'N-K\nN-K\nS-K\nS-K\nN-E\nS-E\nK-E', places: [[0, -130], [0, 0], [0, 130], [190, 0]] },
  { id: 'web', name: 'Links between pages', about: 'Pages and their links. Try the strongly connected parts and PageRank.', text: 'Home->Shop\nHome->Blog\nShop->Cart\nCart->Home\nBlog->Post\nPost->Blog\nPost->Shop\nHelp->Home' },
]
export function sample(id: string): Net { const s = NETS.find(q => q.id === id) ?? NETS[0], g = readEdges(s.text, s.name); if (id === 'jobs') arrange(g, 'sides'); if (s.places) { g.nodes.forEach((n, i) => { [n.x, n.y] = s.places![i] }) } return g }
