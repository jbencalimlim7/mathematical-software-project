import { compileReal } from '../engine/compile'
import { diff, quad } from '../engine/calculus'
import { approx } from '../engine/evalnum'
import { guessRational } from '../engine/numeric'
import { toLatex } from '../engine/print'
import { realRoots, solveEquation } from '../engine/solve'
import { numDen, toPoly } from '../engine/algebra'
import { simplify } from '../engine/simplify'
import { trace as notes } from '../engine/errors'
import { type Expr, contains, freeSyms, isConst, isFn, isNum } from '../engine/ast'
import type { F } from './model'

export interface Pt { x: number; y: number; label: string; exact?: string }
export interface Analysis {
  roots: Pt[]; yIntercept: Pt | null; maxima: Pt[]; minima: Pt[]; inflections: Pt[]; critical: Pt[]
  vertical: Pt[]; horizontal: { y: number; side: string }[]; oblique: { m: number; b: number; side: string }[]; holes: Pt[]; jumps: Pt[]
  increasing: [number, number][]; decreasing: [number, number][]; concaveUp: [number, number][]; concaveDown: [number, number][]
  domain: string; range: string; period: number | null; symmetry: 'even' | 'odd' | null
  window: [number, number]; derivative: string | null; derivativeText: string | null; notes: string[]
}
const near = (a: number, b: number, s = 1) => Math.abs(a - b) < 1e-7 * Math.max(1, Math.abs(a), s)
/** Shows 1.0471975511966 as π/3 when it matches to 11 digits. */
export function pretty(x: number): string {
  if (!Number.isFinite(x)) return x > 0 ? '∞' : '-∞'
  if (Math.abs(x) < 1e-12) return '0'
  const q = guessRational(x, 100, 1e-11)
  if (q) return q.toString()
  const p = guessRational(x / Math.PI, 24, 1e-11)
  if (p) return `${p.n === 1n ? '' : p.n === -1n ? '-' : p.n}π${p.d === 1n ? '' : `/${p.d}`}`
  return Number(x.toPrecision(7)).toString()
}
const br = (a: number, b: number, lo: boolean, hi: boolean) => `${lo ? '[' : '('}${pretty(a)}, ${pretty(b)}${hi ? ']' : ')'}`

/**
 * Studies y = f(x) on a window. Exact roots come from the solver; everything else is found
 * numerically from f, f' and f'' and is labelled as such in the interface.
 */
export function analyze(expr: Expr, x: string, params: Record<string, number>, a: number, b: number): Analysis {
  const names = Object.keys(params), vals = names.map(n => params[n]), full = simplify(expr)
  const comp = (e: Expr): F => { const g = compileReal(e, [x, ...names]); return t => g(t, ...vals) }
  const f = comp(full), out: string[] = []
  let d1: F, d2: F, derivative: string | null = null, derivativeText: string | null = null
  try { const e1 = diff(full, x), e2 = diff(e1, x); d1 = comp(e1); d2 = comp(e2); derivative = toLatex(e1); derivativeText = null }
  catch { const h = (b - a) * 1e-5; d1 = t => (f(t + h) - f(t - h)) / (2 * h); d2 = t => (f(t + h) - 2 * f(t) + f(t - h)) / (h * h); out.push('The derivative was estimated numerically') }
  const N = 4000, h = (b - a) / N, inside = (t: number) => t >= a - 1e-9 && t <= b + 1e-9
  // Breaks: poles, holes, jumps and domain edges
  const vertical: Pt[] = [], holes: Pt[] = [], jumps: Pt[] = [], edges: { x: number; open: boolean; side: -1 | 1 }[] = []
  const cands: number[] = []
  if (full.k !== 'num') {
    const [, den] = numDen(full)
    if (!isConst(den)) try { cands.push(...realRoots(comp(den), a, b)) } catch { /* the scan below still finds poles */ }
  }
  contains(full, y => { if (isFn(y, 'tan')) { try { cands.push(...realRoots(t => Math.cos(comp(y.a[0])(t)), a, b)) } catch { /* scan */ } } if (isFn(y, 'ln') || isFn(y, 'log')) { try { cands.push(...realRoots(comp(y.a[0]), a, b)) } catch { /* scan */ } } return false })
  const vs = Array.from({ length: N + 1 }, (_, i) => f(a + i * h))
  for (let i = 0; i < N; i++) {
    const p = vs[i], q = vs[i + 1], l = a + i * h
    if (Number.isFinite(p) !== Number.isFinite(q)) {
      let g = Number.isFinite(p) ? l : l + h, w = Number.isFinite(p) ? l + h : l
      for (let k = 0; k < 60; k++) { const m = (g + w) / 2; if (Number.isFinite(f(m))) g = m; else w = m }
      if (!cands.some(c => near(c, g))) { const c = snap(g); edges.push({ x: c, open: !Number.isFinite(f(c)), side: Number.isFinite(p) ? 1 : -1 }) }
    } else if (Number.isFinite(p) && Number.isFinite(q)) {
      // A gap that survives bisection is a jump or a pole
      const slope = Math.max(Math.abs((vs[i - 1] ?? p) - p), Math.abs((vs[i + 2] ?? q) - q))
      if (Math.abs(p - q) > 8 * slope + 1e-9 && Math.abs(p - q) > 1e-6) {
        let u = l, w = l + h, fu = p, fw = q
        for (let k = 0; k < 60; k++) { const m = (u + w) / 2, y = f(m); if (m === u || m === w) break; if (!Number.isFinite(y)) break; if (Math.abs(y - fu) > Math.abs(y - fw)) { w = m; fw = y } else { u = m; fu = y } }
        if (Math.abs(fu - fw) > 0.5 * Math.abs(p - q) && !cands.some(c => near(c, u))) { if (Math.max(Math.abs(fu), Math.abs(fw)) > 1e6) cands.push(snap(u)); else jumps.push({ x: snap(u), y: f(snap(u)), label: pretty(snap(u)) }) }
      }
    }
  }
  function snap(t: number) { const r = Math.round(t * 1e6) / 1e6, q = guessRational(t, 60, 1e-9); return q ? q.toNumber() : Math.abs(r - t) < 1e-10 ? r : t }
  for (const c0 of uniq(cands)) {
    const c = snap(c0), e = 1e-7 * Math.max(1, Math.abs(c)), l = f(c - e), r = f(c + e), l2 = f(c - e / 100), r2 = f(c + e / 100)
    if (Number.isFinite(l) !== Number.isFinite(r)) edges.push({ x: c, open: !Number.isFinite(f(c)), side: Number.isFinite(l) ? 1 : -1 })
    if (Math.abs(l2) > 3 * Math.abs(l) + 1 || Math.abs(r2) > 3 * Math.abs(r) + 1 || Math.max(Math.abs(l) || 0, Math.abs(r) || 0) > 1e5) vertical.push({ x: c, y: NaN, label: `x = ${pretty(c)}` })
    else if (Math.abs(l2) > Math.abs(l) + 2 || Math.abs(r2) > Math.abs(r) + 2) vertical.push({ x: c, y: NaN, label: `x = ${pretty(c)}` })
    else if (!Number.isFinite(f(c)) && Number.isFinite(l) && Number.isFinite(r)) { if (Math.abs(l - r) < 1e-4) holes.push({ x: c, y: snap((l + r) / 2), label: `(${pretty(c)}, ${pretty(snap((l + r) / 2))})` }); else jumps.push({ x: c, y: NaN, label: pretty(c) }) }
  }
  const breaks = [...vertical, ...holes, ...jumps].map(p => p.x)
  const real = (t: number) => !breaks.some(c => near(c, t))
  const pt = (t: number): Pt => { const s = Number.isFinite(f(snap(t))) && Math.abs(snap(t) - t) < 1e-8 ? snap(t) : t, y = f(s); return { x: s, y, label: `(${pretty(s)}, ${pretty(y)})` } }

  // Roots: exact where the solver can do it
  let roots = realRoots(f, a, b, N).filter(real).map(pt).map(p => ({ ...p, y: 0, label: `(${pretty(p.x)}, 0)` }))
  if (!names.length || !names.some(n => freeSyms(full).has(n))) try {
    notes.reset()
    const s = solveEquation(full, x).filter(e => !contains(e, y => y.k === 'dec')).map(e => ({ e, z: approx(e, 16) })).filter(o => o.z.im.isZero())
    roots = roots.map(p => { const m = s.find(o => Math.abs(o.z.re.toNumber() - p.x) < 1e-6); return m ? { ...p, x: m.z.re.toNumber(), exact: toLatex(m.e) } : p })
    for (const o of s) { const v = o.z.re.toNumber(); if (inside(v) && !roots.some(p => near(p.x, v)) && Math.abs(f(v)) < 1e-6) roots.push({ x: v, y: 0, label: `(${pretty(v)}, 0)`, exact: toLatex(o.e) }) }
    roots.sort((p, q) => p.x - q.x)
  } catch { /* numerical roots stay */ }
  if (roots.length > 200) roots = []

  // Corners such as |x| have no derivative, so sign changes of f' are checked directly as well
  const d1roots = realRoots(d1, a, b, N).filter(t => real(t) && inside(t) && Number.isFinite(f(t)))
  const s1 = (t: number) => Math.sign(Math.abs(d1(t)) < 1e-11 ? 0 : d1(t))
  for (let i = 1; i < N; i++) { const l = a + i * h; if (s1(l) * s1(l + h) < 0 && !d1roots.some(r => r >= l - 1e-9 && r <= l + h + 1e-9) && real((l + h / 2))) { let u = l, w = l + h; const su = s1(u); for (let k = 0; k < 60; k++) { const m = (u + w) / 2; if (s1(m) === su) u = m; else w = m } if (Number.isFinite(f(u)) && Math.abs(f(u) - f(w)) < 1e-6 * Math.max(1, Math.abs(f(u))) && real(u)) d1roots.push(snap(u)) } }
  const maxima: Pt[] = [], minima: Pt[] = [], critical: Pt[] = []
  const flat = vs.every(y => !Number.isFinite(y) || near(y, vs.find(Number.isFinite) ?? 0))
  if (!flat) for (const t of uniq(d1roots)) {
    const e = (b - a) * 1e-4, l = s1(t - e), r = s1(t + e), p = pt(t)
    critical.push(p)
    if (l > 0 && r < 0) maxima.push(p); else if (l < 0 && r > 0) minima.push(p)
  }
  const s2 = (t: number) => Math.sign(Math.abs(d2(t)) < 1e-9 ? 0 : d2(t))
  const inflections = flat ? [] : realRoots(d2, a, b, N).filter(t => { const e = (b - a) * 1e-4; return real(t) && s2(t - e) * s2(t + e) < 0 && Number.isFinite(f(t)) }).map(pt)

  const intervals = (sign: (t: number) => number, cuts: number[], want: number): [number, number][] => {
    const c = uniq([a, ...cuts.filter(t => t > a && t < b), ...breaks.filter(t => t > a && t < b), ...edges.map(e => e.x), b]), r: [number, number][] = []
    for (let i = 0; i + 1 < c.length; i++) { const ms = [0.31, 0.5, 0.77].map(k => sign(c[i] + (c[i + 1] - c[i]) * k)); if (ms.filter(m => m === want).length >= 2) { const last = r[r.length - 1]; if (last && near(last[1], c[i]) && !breaks.some(t => near(t, c[i]))) last[1] = c[i + 1]; else r.push([c[i], c[i + 1]]) } }
    return r
  }
  // Behaviour far away. A limit is accepted only when three distances agree.
  const horizontal: Analysis['horizontal'] = [], oblique: Analysis['oblique'] = []
  for (const [side, s] of [['x → ∞', 1], ['x → -∞', -1]] as const) {
    const ys = [1e4, 1e5, 1e6].map(t => f(s * t))
    if (!ys.every(Number.isFinite)) continue
    if (Math.abs(ys[2] - ys[1]) < 1e-3 && Math.abs(ys[2] - ys[1]) <= Math.abs(ys[1] - ys[0]) * 0.5 + 1e-12) { if (!flat) horizontal.push({ y: near(ys[2], Math.round(ys[2] * 1e4) / 1e4, 1e3) ? Math.round(ys[2] * 1e4) / 1e4 : ys[2], side }); continue }
    const m = (ys[2] - ys[1]) / (s * 9e5), m0 = (ys[1] - ys[0]) / (s * 9e4), c = ys[2] - m * s * 1e6
    const lin = toPolySafe(full, x)
    if (Math.abs(m) > 1e-3 && Math.abs(m - m0) < 1e-6 * Math.max(1, Math.abs(m)) && Math.abs(f(s * 1e5) - m * s * 1e5 - c) < 1e-2 && !(lin && lin <= 2)) oblique.push({ m: Number(m.toPrecision(6)), b: Math.abs(c) < 1e-3 ? 0 : Number(c.toPrecision(4)), side })
  }
  // Symmetry and period, tested on many points
  const ts = Array.from({ length: 40 }, (_, i) => 0.137 + i * 0.293), eq = (p: number, q: number) => (Number.isFinite(p) ? Math.abs(p - q) < 1e-9 * Math.max(1, Math.abs(p)) : !Number.isFinite(q))
  const symmetry = flat ? 'even' : ts.every(t => eq(f(t), f(-t))) ? 'even' : ts.every(t => eq(f(t), -f(-t))) ? 'odd' : null
  let period: number | null = null
  if (!flat && contains(full, y => isFn(y, 'sin') || isFn(y, 'cos') || isFn(y, 'tan') || isFn(y, 'mod'))) for (const k of [1 / 6, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 1, 4 / 3, 3 / 2, 2, 3, 4, 6, 8, 12]) for (const u of [Math.PI, 1]) if (!period && ts.every(t => Math.abs(f(t + k * u) - f(t)) < 1e-8 * Math.max(1, Math.abs(f(t))))) period = k * u

  // Domain and range
  const holesX = uniq([...vertical, ...holes].map(p => p.x))
  let domain: string
  if (!edges.length && !holesX.length) domain = 'all real numbers'
  else if (!edges.length) domain = `all real numbers except ${period && holesX.length > 2 ? `x = ${pretty(holesX.reduce((m, c) => (Math.abs(c) < Math.abs(m) ? c : m)))} and every ${pretty(spacing(holesX))} from there` : holesX.map(c => `x = ${pretty(c)}`).join(', ')}`
  else {
    const c = uniq([a, ...edges.map(e => e.x), b]), parts: string[] = []
    for (let i = 0; i + 1 < c.length; i++) if (Number.isFinite(f((c[i] + c[i + 1]) / 2 + 1.7e-7))) { const lo = i === 0 ? -Infinity : c[i], hi = i + 2 === c.length ? Infinity : c[i + 1]; parts.push(br(lo, hi, lo !== -Infinity && Number.isFinite(f(lo)), hi !== Infinity && Number.isFinite(f(hi)))) }
    domain = parts.join(' ∪ ') + (holesX.filter(p => !edges.some(e => near(e.x, p))).length ? ` except ${holesX.map(c => `x = ${pretty(c)}`).join(', ')}` : '')
    out.push('Domain edges outside the window are not seen')
  }
  const wide = [...vs, ...[-1, 1].flatMap(s => [1.01, 1.5, 3, 10, 50, 200, 1e3, 1e4, 1e6].map(k => f(s * k * Math.max(Math.abs(a), Math.abs(b)))))].filter(y => !Number.isNaN(y))
  const ext = [...maxima, ...minima].map(p => p.y), edgeY = edges.filter(e => !e.open).map(e => f(e.x))
  const all = [...wide, ...ext, ...edgeY], lo = Math.min(...all), hi = Math.max(...all)
  const grows = (s: number) => vertical.some(p => [1e-7, -1e-7].some(e => s * f(p.x + e) > 1e4)) || [1, -1].some(d => { const p = f(d * 1e3), q = f(d * 1e6); return s * q > s * p + 1 && s * q > 2 }) || (edges.some(e => e.open && s * f(e.x - e.side * 1e-9 * Math.max(1, Math.abs(e.x))) > 12))
  const attained = (v: number) => [...ext, ...edgeY, ...(flat ? [lo] : [])].some(y => near(y, v)) 
  const up = grows(1), down = grows(-1), lim = (v: number) => horizontal.find(p => Math.abs(p.y - v) < 1e-3)?.y ?? v
  const range = flat ? `{${pretty(lo)}}` : `${br(down ? -Infinity : lim(lo), up ? Infinity : lim(hi), !down && attained(lo), !up && attained(hi))}`
  if (!flat && vertical.length && horizontal.length) out.push('The range is an outer bound: values inside it can be missing when the graph has several branches')
  return {
    roots, yIntercept: Number.isFinite(f(0)) ? { x: 0, y: f(0), label: `(0, ${pretty(f(0))})` } : null, maxima, minima, inflections, critical, vertical, horizontal, oblique, holes, jumps,
    increasing: flat ? [] : intervals(s1, uniq(d1roots), 1), decreasing: flat ? [] : intervals(s1, uniq(d1roots), -1), concaveUp: flat ? [] : intervals(s2, inflections.map(p => p.x), 1), concaveDown: flat ? [] : intervals(s2, inflections.map(p => p.x), -1),
    domain, range, period, symmetry: flat ? null : symmetry, window: [a, b], derivative, derivativeText, notes: out,
  }
}
const spacing = (c: number[]) => { const d = c.slice(1).map((v, i) => v - c[i]); return d.every(v => near(v, d[0], 10)) ? d[0] : NaN }
const toPolySafe = (e: Expr, x: string): number | null => { try { const p = toPoly(e, x); return p && p.every(c => isNum(c) || isConst(c)) ? p.length : null } catch { return null } }
const uniq = (a: number[]) => [...a].sort((p, q) => p - q).filter((v, i, s) => i === 0 || !near(v, s[i - 1]))

/** Crossings of two functions of x on a window. */
export const intersections = (f: F, g: F, a: number, b: number): Pt[] => realRoots(t => f(t) - g(t), a, b).map(t => ({ x: t, y: f(t), label: `(${pretty(t)}, ${pretty(f(t))})` })).filter(p => Number.isFinite(p.y)).slice(0, 200)
/** Crossings of any two curves given as F(x, y) = 0, by Newton's method from a grid. */
export function crossings(F1: F, F2: F, x0: number, x1: number, y0: number, y1: number): Pt[] {
  const out: Pt[] = [], hx = (x1 - x0) * 1e-6, hy = (y1 - y0) * 1e-6
  for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) {
    let x = x0 + ((x1 - x0) * (i + 0.5)) / 24, y = y0 + ((y1 - y0) * (j + 0.5)) / 24, ok = false
    for (let k = 0; k < 30; k++) {
      const p = F1(x, y), q = F2(x, y), a = (F1(x + hx, y) - F1(x - hx, y)) / (2 * hx), b = (F1(x, y + hy) - F1(x, y - hy)) / (2 * hy), c = (F2(x + hx, y) - F2(x - hx, y)) / (2 * hx), d = (F2(x, y + hy) - F2(x, y - hy)) / (2 * hy), det = a * d - b * c
      const dx = (p * d - q * b) / det, dy = (a * q - c * p) / det
      if (!Number.isFinite(dx + dy)) break
      x -= dx; y -= dy
      if (Math.abs(dx) < 1e-11 * (x1 - x0) && Math.abs(dy) < 1e-11 * (y1 - y0)) { ok = Math.abs(F1(x, y)) + Math.abs(F2(x, y)) < 1e-7; break }
    }
    if (ok && x >= x0 && x <= x1 && y >= y0 && y <= y1 && !out.some(p => Math.hypot(p.x - x, p.y - y) < 1e-6 * (x1 - x0))) out.push({ x, y, label: `(${pretty(x)}, ${pretty(y)})` })
  }
  return out.sort((p, q) => p.x - q.x || p.y - q.y)
}
export const areaBetween = (f: F, g: F, a: number, b: number) => { const cuts = [a, ...realRoots(t => f(t) - g(t), a, b).filter(t => t > a && t < b), b]; return cuts.slice(1).reduce((s, c, i) => s + Math.abs(quad(t => f(t) - g(t), cuts[i], c).value), 0) }
