import type { F } from './model'

export interface View { x0: number; x1: number; y0: number; y1: number; w: number; h: number; logX?: boolean; logY?: boolean }
export type Poly = [number, number][]
export const fwd = (v: number, a: number, b: number, log?: boolean) => (log ? (Math.log10(v) - Math.log10(a)) / (Math.log10(b) - Math.log10(a)) : (v - a) / (b - a))
export const inv = (u: number, a: number, b: number, log?: boolean) => (log ? 10 ** (Math.log10(a) + u * (Math.log10(b) - Math.log10(a))) : a + u * (b - a))
export const sx = (v: View, x: number) => fwd(x, v.x0, v.x1, v.logX) * v.w
export const sy = (v: View, y: number) => (1 - fwd(y, v.y0, v.y1, v.logY)) * v.h
export const ux = (v: View, px: number) => inv(px / v.w, v.x0, v.x1, v.logX)
export const uy = (v: View, py: number) => inv(1 - py / v.h, v.y0, v.y1, v.logY)

/**
 * Samples a curve adaptively in screen space and splits it at jumps and poles.
 * `at` maps a parameter to screen coordinates; `tol` is the allowed bend in pixels.
 */
export function trace(at: (t: number) => [number, number], t0: number, t1: number, v: View, n = 400, tol = 0.35): Poly[] {
  const out: Poly[] = []
  let cur: Poly = []
  const ok = (p: [number, number]) => Number.isFinite(p[0]) && Number.isFinite(p[1])
  const cut = () => { if (cur.length > 1) out.push(cur); cur = [] }
  const far = 4 * Math.max(v.w, v.h)
  const push = (p: [number, number]) => cur.push([Math.max(-far, Math.min(v.w + far, p[0])), Math.max(-far, Math.min(v.h + far, p[1]))])
  /** True when the gap between two close parameters does not shrink: a jump, not a steep curve. */
  const jump = (a: number, p: [number, number], b: number, q: [number, number]) => {
    const start = Math.hypot(p[0] - q[0], p[1] - q[1])
    for (let i = 0; i < 40; i++) {
      const m = (a + b) / 2
      if (m === a || m === b) break
      const r = at(m)
      if (!ok(r)) return true
      if (Math.hypot(p[0] - r[0], p[1] - r[1]) > Math.hypot(q[0] - r[0], q[1] - r[1])) { b = m; q = r } else { a = m; p = r }
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) < start * 0.05) return false
    }
    return true
  }
  const edge = (good: number, bad: number): [number, number] => { for (let i = 0; i < 50; i++) { const m = (good + bad) / 2; if (ok(at(m))) good = m; else bad = m } return at(good) }
  const go = (a: number, p: [number, number], b: number, q: [number, number], depth: number) => {
    const m = (a + b) / 2, r = at(m), P = ok(p), Q = ok(q), R = ok(r)
    if (P && Q && R) {
      const off = (p[1] < -far && q[1] < -far && r[1] < -far) || (p[1] > v.h + far && q[1] > v.h + far && r[1] > v.h + far)
      const bend = Math.abs((p[0] + q[0]) / 2 - r[0]) + Math.abs((p[1] + q[1]) / 2 - r[1])
      if (off || bend < tol) {
        if (depth > 0 || Math.hypot(p[0] - q[0], p[1] - q[1]) < 60) { push(r); push(q); return }
      }
      if (depth <= 0) { if (jump(a, p, b, q)) { cut(); push(q) } else { push(r); push(q) } return }
      go(a, p, m, r, depth - 1); go(m, r, b, q, depth - 1)
      return
    }
    if (!P && !Q && !R) return
    if (depth <= 0) { if (P && !Q) { push(edge(a, b)); cut() } else if (Q && !P) { cut(); push(edge(b, a)); push(q) } else if (P && Q) { cut(); push(q) } return }
    go(a, p, m, r, depth - 1); go(m, r, b, q, depth - 1)
  }
  let a = t0, p = at(a)
  if (ok(p)) push(p)
  for (let i = 1; i <= n; i++) { const b = t0 + ((t1 - t0) * i) / n, q = at(b); go(a, p, b, q, 7); a = b; p = q }
  cut()
  return out
}
export const curveY = (f: F, v: View): Poly[] => trace(u => { const x = inv(u, v.x0, v.x1, v.logX); return [u * v.w, sy(v, f(x))] }, 0, 1, v, Math.max(100, Math.round(v.w / 3)))
export const curveX = (f: F, v: View): Poly[] => trace(u => { const y = inv(u, v.y0, v.y1, v.logY); return [sx(v, f(y)), (1 - u) * v.h] }, 0, 1, v, Math.max(100, Math.round(v.h / 3)))
export const curveP = (f: F, g: F, a: number, b: number, v: View): Poly[] => trace(t => [sx(v, f(t)), sy(v, g(t))], a, b, v, 600)
export const curveR = (f: F, a: number, b: number, v: View): Poly[] => trace(t => { const r = f(t); return [sx(v, r * Math.cos(t)), sy(v, r * Math.sin(t))] }, a, b, v, Math.min(4000, Math.ceil((600 * (b - a)) / (2 * Math.PI))))

/**
 * Implicit curve f(x, y) = 0 and the region f > 0, by marching squares on a grid with one level of
 * refinement near the curve. Sign changes across a pole are rejected.
 */
export function implicit(f: F, v: View, cell = 6): { segs: [number, number, number, number][] } {
  const nx = Math.ceil(v.w / cell), ny = Math.ceil(v.h / cell), dx = v.w / nx, dy = v.h / ny
  const g = (px: number, py: number) => f(ux(v, px), uy(v, py))
  const grid = new Float64Array((nx + 1) * (ny + 1))
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) grid[j * (nx + 1) + i] = g(i * dx, j * dy)
  const segs: [number, number, number, number][] = []
  const root = (x0: number, y0: number, a: number, x1: number, y1: number, b: number): [number, number] | null => {
    if (a === 0) return [x0, y0]
    if (b === 0) return [x1, y1]
    const big = Math.max(Math.abs(a), Math.abs(b))
    let lo = 0, hi = 1, fl = a, fh = b
    for (let k = 0; k < 14; k++) {
      let m = lo + ((hi - lo) * fl) / (fl - fh)
      if (!(m > lo && m < hi) || k % 3 === 2) m = (lo + hi) / 2
      const w = g(x0 + (x1 - x0) * m, y0 + (y1 - y0) * m)
      if (!Number.isFinite(w)) return null
      if (Math.abs(w) > 4 * big) return null
      if (w === 0) { lo = hi = m; break }
      if (w * fl > 0) { lo = m; fl = w } else { hi = m; fh = w }
      if (hi - lo < 1e-3) break
    }
    if (Math.min(Math.abs(fl), Math.abs(fh)) > 0.6 * big) return null
    const m = (lo + hi) / 2
    return [x0 + (x1 - x0) * m, y0 + (y1 - y0) * m]
  }
  const square = (x: number, y: number, w: number, h: number, a: number, b: number, c: number, d: number) => {
    // corners: a top-left, b top-right, c bottom-right, d bottom-left
    if (!Number.isFinite(a + b + c + d)) return
    const pts: [number, number][] = []
    const add = (p: [number, number] | null) => { if (p) pts.push(p) }
    if (a > 0 !== b > 0) add(root(x, y, a, x + w, y, b))
    if (b > 0 !== c > 0) add(root(x + w, y, b, x + w, y + h, c))
    if (c > 0 !== d > 0) add(root(x + w, y + h, c, x, y + h, d))
    if (d > 0 !== a > 0) add(root(x, y + h, d, x, y, a))
    if (pts.length === 2) segs.push([...pts[0], ...pts[1]])
    else if (pts.length === 4) {
      const m = g(x + w / 2, y + h / 2) > 0 === a > 0
      segs.push(m ? [...pts[0], ...pts[1]] : [...pts[0], ...pts[3]], m ? [...pts[2], ...pts[3]] : [...pts[1], ...pts[2]])
    }
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * (nx + 1) + i, a = grid[k], b = grid[k + 1], d = grid[k + nx + 1], c = grid[k + nx + 2]
    const x = i * dx, y = j * dy, pos = +(a > 0) + +(b > 0) + +(c > 0) + +(d > 0), fin = Number.isFinite(a + b + c + d)
    if (fin && (pos === 0 || pos === 4)) {
      // A tangency or small loop can hide inside the cell when values are small against the slope.
      const lo = Math.min(Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(d)), hi = Math.max(Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(d))
      if (lo > (hi - lo) * 0.75) continue
    }
    if (!fin && pos === 0) continue
    const mx = x + dx / 2, my = y + dy / 2, t = g(mx, y), r = g(x + dx, my), bt = g(mx, y + dy), l = g(x, my), m = g(mx, my)
    square(x, y, dx / 2, dy / 2, a, t, m, l); square(mx, y, dx / 2, dy / 2, t, b, r, m); square(mx, my, dx / 2, dy / 2, m, r, c, bt); square(x, my, dx / 2, dy / 2, l, m, bt, d)
  }
  return { segs }
}
/** Joins loose segments into polylines, for smooth strokes and small files. Ends within 0.25 px count as equal. */
export function join(all: [number, number, number, number][]): Poly[] {
  const segs = all.filter(s => Math.abs(s[0] - s[2]) + Math.abs(s[1] - s[3]) > 0.1)
  const S = 2, key = (x: number, y: number) => x * 100003 + y, ends = new Map<number, number[]>()
  segs.forEach((s, i) => { for (const e of [0, 2]) { const k = key(Math.floor(s[e] * S), Math.floor(s[e + 1] * S)), l = ends.get(k); if (l) l.push(2 * i + e / 2); else ends.set(k, [2 * i + e / 2]) } })
  const used = new Uint8Array(segs.length), out: Poly[] = []
  const next = (p: [number, number]): [number, number] | null => {
    const cx = Math.floor(p[0] * S), cy = Math.floor(p[1] * S)
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of ends.get(key(cx + a, cy + b)) ?? []) {
      const i = q >> 1, e = (q & 1) * 2, s = segs[i]
      if (!used[i] && Math.abs(s[e] - p[0]) + Math.abs(s[e + 1] - p[1]) < 0.25) { used[i] = 1; return [s[2 - e], s[3 - e]] }
    }
    return null
  }
  segs.forEach((s, i) => {
    if (used[i]) return
    used[i] = 1
    const line: Poly = [[s[0], s[1]], [s[2], s[3]]], back: Poly = []
    for (let p = next(line[1]); p; p = next(p)) line.push(p)
    for (let p = next(line[0]); p; p = next(p)) back.push(p)
    out.push([...back.reverse(), ...line])
  })
  return out
}
/** Horizontal runs of pixels where the condition holds, `step` pixels high. */
export function region(ok: (x: number, y: number) => boolean, v: View, step = 3): [number, number, number, number][] {
  const out: [number, number, number, number][] = []
  for (let py = 0; py < v.h; py += step) {
    const y = uy(v, py + step / 2)
    let from = -1
    for (let px = 0; px <= v.w; px += step) {
      const inside = px < v.w && ok(ux(v, px + step / 2), y)
      if (inside && from < 0) from = px
      if (!inside && from >= 0) { out.push([from, py, Math.min(px, v.w) - from, step]); from = -1 }
    }
  }
  return out
}
export const holds = (w: number, op: string) => (op === '<' ? w < 0 : op === '<=' ? w <= 0 : op === '>' ? w > 0 : op === '>=' ? w >= 0 : op === '!=' ? w !== 0 : w === 0)

/** Round tick spacing for about `n` ticks. */
export function step(a: number, b: number, n: number): number {
  const r = Math.abs(b - a) / Math.max(1, n), p = 10 ** Math.floor(Math.log10(r)), m = r / p
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p
}
