import { MathError } from '../errors'

/** Beams, trusses and frames in the plane, by the stiffness method. The bars follow the theory of Euler and Bernoulli, for which the method is exact. */
export interface Node { name: string; x: number; y: number }
/** A bar from node a to node b. A line load has a part along the bar and one across it, at both ends, in N/m. */
export interface Bar { a: number; b: number; E: number; A: number; I: number; /** Hinges at the ends. */ ha?: boolean; hb?: boolean; w?: [number, number, number, number]; line?: number; name?: string }
export interface Hold { node: number; kind: 'pin' | 'roller' | 'fixed' | 'spring'; /** Direction in which a roller holds, in radians. Straight up is π/2. */ dir: number; k?: number; sink?: number; line?: number }
export interface Push { node: number; fx: number; fy: number; m: number; line?: number }
export interface Frame { nodes: Node[]; bars: Bar[]; holds: Hold[]; pushes: Push[] }
export interface Solved {
  /** Movement of each node: right, up, and the turn of the stiff joint, if there is one. */
  u: [number, number, number | null][]
  /** Forces at the two ends of each bar, along the bar, across it, and the moment. */
  ends: [number, number, number, number, number, number][]
  /** Movement of the two ends in the directions of the bar. */
  moves: [number, number, number, number, number, number][]
  /** Reactions of the holds, as force to the right, force up, and moment. */
  react: [number, number, number][]
  /** Unknown forces minus equations of balance. 0 means that balance alone gives everything. */
  spare: number
}
export const lengthOf = (f: Frame, b: Bar) => Math.hypot(f.nodes[b.b].x - f.nodes[b.a].x, f.nodes[b.b].y - f.nodes[b.a].y)
/** Loads on the ends that do the same as the line load, in the directions of the bar. */
const spread = ([p1, q1, p2, q2]: [number, number, number, number], L: number): number[] => { const dp = p2 - p1, dq = q2 - q1; return [(p1 * L) / 2 + (dp * L) / 6, (q1 * L) / 2 + (3 * dq * L) / 20, (q1 * L * L) / 12 + (dq * L * L) / 30, (p1 * L) / 2 + (dp * L) / 3, (q1 * L) / 2 + (7 * dq * L) / 20, -(q1 * L * L) / 12 - (dq * L * L) / 20] }
const stiff = (b: Bar, L: number): number[][] => { const a = (b.E * b.A) / L, e = b.E * b.I, x = (12 * e) / L ** 3, y = (6 * e) / L ** 2, z = (4 * e) / L; return [[a, 0, 0, -a, 0, 0], [0, x, y, 0, -x, y], [0, y, z, 0, -y, z / 2], [-a, 0, 0, a, 0, 0], [0, -x, -y, 0, x, -y], [0, y, z / 2, 0, -y, z]] }

export function solveFrame(f: Frame): Solved {
  const N = f.nodes.length; let n = 2 * N; const turn: (number | null)[] = f.nodes.map(() => null), stiffAt = f.nodes.map(() => false), ends = f.nodes.map(() => 0)
  f.bars.forEach(b => { ends[b.a]++; ends[b.b]++; if (!b.ha) stiffAt[b.a] = true; if (!b.hb) stiffAt[b.b] = true }); stiffAt.forEach((s, i) => { if (s) turn[i] = n++ })
  const own = f.bars.map(b => [b.ha ? n++ : turn[b.a]!, b.hb ? n++ : turn[b.b]!])
  const K = Array.from({ length: n }, () => new Array<number>(n).fill(0)), P = new Array<number>(n).fill(0)
  // A roller on a slope turns the two directions of its node
  const tilt = f.nodes.map(() => 0); f.holds.forEach(h => { if (h.kind === 'roller' || h.kind === 'spring') tilt[h.node] = h.dir - Math.PI / 2 })
  const maps = f.bars.map((b, i) => {
    const A = f.nodes[b.a], B = f.nodes[b.b], L = lengthOf(f, b); if (!(L > 0)) throw new MathError('A bar has the length 0')
    const c = (B.x - A.x) / L, s = (B.y - A.y) / L, dof = [2 * b.a, 2 * b.a + 1, own[i][0], 2 * b.b, 2 * b.b + 1, own[i][1]], R = Array.from({ length: 6 }, () => new Array<number>(6).fill(0))
    for (const [o, q] of [[0, b.a], [3, b.b]]) { const C = Math.cos(tilt[q]), Z = Math.sin(tilt[q]); R[o][o] = c * C + s * Z; R[o][o + 1] = -c * Z + s * C; R[o + 1][o] = -s * C + c * Z; R[o + 1][o + 1] = s * Z + c * C; R[o + 2][o + 2] = 1 }
    const k = stiff(b, L), load = b.w ? spread(b.w, L) : null
    const kR = k.map(row => R[0].map((_, j) => row.reduce((u, v, m) => u + v * R[m][j], 0)))
    for (let p = 0; p < 6; p++) { for (let q = 0; q < 6; q++) { let v = 0; for (let m = 0; m < 6; m++) v += R[m][p] * kR[m][q]; K[dof[p]][dof[q]] += v } if (load) for (let m = 0; m < 6; m++) P[dof[p]] += R[m][p] * load[m] }
    return { dof, R, k, load, L }
  })
  const put = (q: number, x: number, y: number) => { const C = Math.cos(tilt[q]), Z = Math.sin(tilt[q]); return [x * C + y * Z, -x * Z + y * C] }
  f.pushes.forEach(p => { const [x, y] = put(p.node, p.fx, p.fy); P[2 * p.node] += x; P[2 * p.node + 1] += y; if (p.m) { if (turn[p.node] === null) throw new MathError(`A moment cannot act at ${f.nodes[p.node].name || 'a joint'}, since every bar ends there with a hinge`); P[turn[p.node]!] += p.m } })
  const fixed = new Map<number, number>(), springs: [number, number][] = []
  f.holds.forEach(h => {
    const q = h.node, down = -(h.sink ?? 0), set = (d: number, v: number) => fixed.set(d, v)
    if (h.kind === 'spring') { springs.push([2 * q + 1, h.k!]); K[2 * q + 1][2 * q + 1] += h.k!; return }
    if (h.kind === 'roller') { set(2 * q + 1, down); return } const [x, y] = put(q, 0, down); set(2 * q, x); set(2 * q + 1, y); if (h.kind === 'fixed') { if (turn[q] === null) throw new MathError('A fixed end needs a bar without a hinge there'); set(turn[q]!, 0) }
  })
  const free = Array.from({ length: n }, (_, i) => i).filter(i => !fixed.has(i)), M = free.map(i => [...free.map(j => K[i][j]), P[i] - [...fixed].reduce((u, [d, v]) => u + K[i][d] * v, 0)]), size = free.map(i => Math.sqrt(Math.abs(K[i][i])) || 1), m = free.length
  // Even sizes make a loose structure visible as a pivot near 0
  for (let i = 0; i < m; i++) { for (let j = 0; j < m; j++) M[i][j] /= size[i] * size[j]; M[i][m] /= size[i] }
  for (let c = 0; c < m; c++) { let p = c; for (let i = c + 1; i < m; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i; if (Math.abs(M[p][c]) < 1e-11) throw new MathError('This structure can move, because it has too few supports or bars. Add a support, or a bar that makes a triangle.'); [M[c], M[p]] = [M[p], M[c]]; for (let i = c + 1; i < m; i++) { const k = M[i][c] / M[c][c]; if (k) for (let j = c; j <= m; j++) M[i][j] -= k * M[c][j] } }
  const x = new Array<number>(m).fill(0); for (let i = m - 1; i >= 0; i--) { let v = M[i][m]; for (let j = i + 1; j < m; j++) v -= M[i][j] * x[j]; x[i] = v / M[i][i] }
  const U = new Array<number>(n).fill(0); free.forEach((d, i) => { U[d] = x[i] / size[i] }); fixed.forEach((v, d) => { U[d] = v })
  const left = K.map((row, i) => row.reduce((u, v, j) => u + v * U[j], 0) - P[i]), back = (q: number, a: number, b: number): [number, number] => { const C = Math.cos(tilt[q]), Z = Math.sin(tilt[q]); return [a * C - b * Z, a * Z + b * C] }
  const local = maps.map(({ dof, R }) => R.map(row => row.reduce((u, v, j) => u + v * U[dof[j]], 0)) as Solved['moves'][0])
  const held = f.holds.reduce((u, h) => u + (h.kind === 'fixed' ? 3 : h.kind === 'pin' ? 2 : 1), 0), loose = f.bars.reduce((u, b) => u + (b.ha ? 1 : 0) + (b.hb ? 1 : 0), 0)
  return {
    u: f.nodes.map((_, i) => [...back(i, U[2 * i], U[2 * i + 1]), turn[i] === null ? null : U[turn[i]!]] as [number, number, number | null]), moves: local,
    ends: maps.map(({ k, load }, i) => k.map((row, p) => row.reduce((u, v, j) => u + v * local[i][j], 0) - (load?.[p] ?? 0)) as Solved['ends'][0]),
    react: f.holds.map(h => { const d = 2 * h.node, w = springs.find(s => s[0] === d + 1); if (h.kind === 'spring') return [...back(h.node, 0, -w![1] * U[d + 1]), 0] as [number, number, number]; return [...back(h.node, h.kind === 'roller' ? 0 : left[d], left[d + 1]), h.kind === 'fixed' ? left[turn[h.node]!] : 0] as [number, number, number] }),
    // Three unknown forces for each bar, less those of its hinges, and three equations for each node with a stiff joint, two for the others
    spare: 3 * f.bars.length - loose + held - f.nodes.reduce((u, _, i) => u + (ends[i] ? (stiffAt[i] ? 3 : 2) : 0), 0),
  }
}
/** Force along the bar, shear force, bending moment and sideways movement at the distance x from the start. Pulling is positive, and so is a moment that bends the bar down in the middle. */
export function inside(f: Frame, s: Solved, i: number) {
  const b = f.bars[i], L = lengthOf(f, b), [n, v, m] = s.ends[i], [p1, q1, p2, q2] = b.w ?? [0, 0, 0, 0], dp = (p2 - p1) / L, dq = (q2 - q1) / L, d = s.moves[i], ei = b.E * b.I
  return {
    L, N: (x: number) => -n - p1 * x - (dp * x * x) / 2, V: (x: number) => v + q1 * x + (dq * x * x) / 2, M: (x: number) => -m + v * x + (q1 * x * x) / 2 + (dq * x ** 3) / 6,
    y: (x: number) => d[1] + d[2] * x + (-(m * x * x) / 2 + (v * x ** 3) / 6 + (q1 * x ** 4) / 24 + (dq * x ** 5) / 120) / ei, turn: (x: number) => d[2] + (-m * x + (v * x * x) / 2 + (q1 * x ** 3) / 6 + (dq * x ** 4) / 24) / ei,
    slide: (x: number) => d[0] + ((d[3] - d[0]) * x) / L,
    /** Coefficients of the shear force and the moment, from the lowest power. */ vs: [v, q1, dq / 2], ms: [-m, v, q1 / 2, dq / 6],
    /** Places where the shear force is 0. */ tops: rootsIn(v, q1, dq / 2, L),
  }
}
function rootsIn(c: number, b: number, a: number, L: number): number[] { const big = Math.max(Math.abs(c), Math.abs(b) * L, Math.abs(a) * L * L); if (!big) return []; const o: number[] = []; if (Math.abs(a) * L * L < 1e-12 * big) { if (Math.abs(b) * L > 1e-12 * big) o.push(-c / b) } else { const D = b * b - 4 * a * c; if (D >= 0) { const q = -(b + (b < 0 ? -1 : 1) * Math.sqrt(D)) / 2; o.push(q / a); if (q) o.push(c / q) } } return o.filter(x => x > 1e-9 * L && x < L * (1 - 1e-9)) }
