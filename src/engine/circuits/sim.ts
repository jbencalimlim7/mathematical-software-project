import { ZERO } from '../ast'
import type { Z } from '../complex/plane'
import { MathError } from '../errors'
import { bentParts, eliminate, equations, type Look, type Net, type Part, reader, type Sol, type Stamp, solveAt, type Sys, trouble } from './net'

/** Circuits with diodes and transistors, and circuits in time. */
export const VT = 0.025852 // kT/q at 300 K
const GMIN = 1e-12
/** Slows a step of a junction voltage down, so that the exponential does not explode. */
function calm(v: number, old: number, nvt: number, is: number): number {
  const crit = nvt * Math.log(nvt / (Math.SQRT2 * is)); if (v <= crit || Math.abs(v - old) <= 2 * nvt) return v
  if (old > 0) { const a = 1 + (v - old) / nvt; return a > 0 ? old + nvt * Math.log(a) : crit } return nvt * Math.log(Math.max(v / nvt, 1e-10))
}
const e80 = (x: number) => (x > 80 ? Math.exp(80) * (1 + x - 80) : Math.exp(x)), d80 = (x: number) => Math.exp(Math.min(x, 80))
export const junction = (v: number, is: number, nvt: number) => ({ i: is * (e80(v / nvt) - 1) + GMIN * v, g: (is / nvt) * d80(v / nvt) + GMIN })
/** Drain current of a MOSFET with vds ≥ 0, and its slopes. */
export function fet(vgs: number, vds: number, k: number, vt: number, la: number): { i: number; gm: number; gd: number; zone: 'off' | 'linear' | 'saturation' } {
  const o = vgs - vt; if (o <= 0) return { i: 0, gm: 0, gd: 0, zone: 'off' }; const c = 1 + la * vds
  return vds < o ? { i: k * (o * vds - vds * vds / 2) * c, gm: k * vds * c, gd: k * (o - vds) * c + k * (o * vds - vds * vds / 2) * la, zone: 'linear' } : { i: (k / 2) * o * o * c, gm: k * o * c, gd: (k / 2) * o * o * la, zone: 'saturation' }
}
const still = (v: number) => (Math.abs(v) < 1e-11 ? 0 : v)
export type State = Map<string, number[]>
/** What a device does at the given voltages: currents into its nodes, and slopes. */
export interface Bent { i: number[]; zone: string; v: number[]; g: Record<string, number> }
export function device(p: Part, u: number[]): Bent {
  const s = p.down ? -1 : 1
  if (p.k === 'D') { const j = junction(u[0], p.p.is, p.p.n * VT); return { i: [j.i, -j.i], zone: u[0] > 0.4 ? 'on' : u[0] > 0 ? 'nearly off' : 'off', v: u, g: { g: j.g } } }
  if (p.k === 'Q') { const f = junction(u[0], p.p.is, VT), r = junction(u[1], p.p.is, VT), ic = f.i - r.i * (1 + 1 / p.p.br), ib = f.i / p.p.beta + r.i / p.p.br, on = u[0] > 0.4, sat = u[1] > 0.4; return { i: [s * ic, s * ib, -s * (ic + ib)], zone: on ? (sat ? 'saturation' : 'active') : sat ? 'reversed' : 'off', v: u, g: { gm: f.g, gmr: r.g * (1 + 1 / p.p.br), gb: f.g / p.p.beta, gbr: r.g / p.p.br } } }
  const m = fet(u[0], u[1], p.p.k, p.p.vt, p.p.lambda); return { i: [s * m.i, 0, -s * m.i], zone: m.zone, v: u, g: { gm: m.gm, gd: m.gd } }
}
/** Voltages that decide about a device, from the voltages of its nodes. */
function inner(p: Part, v: (n: string) => number): { u: number[]; swap: boolean } { const s = p.down ? -1 : 1, [a, b, c] = p.n.map(v); if (p.k === 'D') return { u: [a - b], swap: false }; if (p.k === 'Q') return { u: [s * (b - c), s * (b - a)], swap: false }; const ds = s * (a - c); return ds >= 0 ? { u: [s * (b - c), ds], swap: false } : { u: [s * (b - a), -ds], swap: true } }
/** Puts the straight line that touches the curve of a device into the equations. */
function stamp(p: Part, u: number[], swap: boolean, st: Stamp, small = false): void {
  const s = p.down ? -1 : 1, d = device(p, u), r = (v: number): Z => [v, 0], [a, b, c] = p.n
  if (p.k === 'D') { st.g(a, b, r(d.g.g)); if (!small) st.i(a, b, r(d.i[0] - d.g.g * u[0])); return }
  if (p.k === 'Q') {
    // Collector: gm·vbe − gmr·vbc. Base: gb·vbe + gbr·vbc. The rest leaves at the emitter.
    st.vccs(a, c, b, c, r(d.g.gm)); st.vccs(a, c, b, a, r(-d.g.gmr)); st.vccs(b, c, b, c, r(d.g.gb)); st.vccs(b, c, b, a, r(d.g.gbr))
    if (!small) { st.i(a, c, r(d.i[0] - s * (d.g.gm * u[0] - d.g.gmr * u[1]))); st.i(b, c, r(d.i[1] - s * (d.g.gb * u[0] + d.g.gbr * u[1]))) } return
  }
  const [x, y] = swap ? [c, a] : [a, c]; st.vccs(x, y, b, y, r(d.g.gm)); st.g(x, y, r(d.g.gd + GMIN)); if (!small) st.i(x, y, r(s * (device({ ...p, down: false }, u).i[0] - d.g.gm * u[0] - d.g.gd * u[1])))
}
/** Newton's method on the voltages of the devices. */
export function settle(N: Net, look: Omit<Look, 'bent' | 's'>, guess: State, most = 150): { sol: Sol; x: Z[]; S: Sys; rounds: number } | null {
  const bent = bentParts(N), last: State = new Map(bent.map(p => [p.name, guess.get(p.name) ?? (p.k === 'D' ? [0.6] : p.k === 'Q' ? [0.6, -1] : [p.p.vt + 0.5, 1])])), flip = new Map<string, boolean>(); let old: number[] | null = null
  for (let k = 1; k <= most; k++) {
    const S = equations(N, { ...look, s: [0, 0], bent: (p, st) => stamp(p, last.get(p.name)!, !!flip.get(p.name), st) }), x0 = eliminate(S.A, S.b.map(z => [z])); if (!x0) return null
    const x = x0.map(l => l[0]), sol = reader(N, S, x, [0, 0], look.src, look.closed); if (!bent.length) return { sol, x, S, rounds: 1 }
    let still = !!old && x.every((z, i) => Math.abs(z[0] - old![i]) <= 1e-9 + 1e-9 * Math.abs(z[0])); if (x.some(z => !Number.isFinite(z[0]))) return null
    for (const p of bent) {
      const q = inner(p, n => sol.v(n)[0]), l = last.get(p.name)!, turned = !!flip.get(p.name) !== q.swap, u = p.k === 'D' ? [calm(q.u[0], l[0], p.p.n * VT, p.p.is)] : p.k === 'Q' ? [calm(q.u[0], l[0], VT, p.p.is), calm(q.u[1], l[1], VT, p.p.is)] : turned ? q.u : [l[0] + Math.max(-2, Math.min(2, q.u[0] - l[0])), q.u[1]]
      if (turned || u.some((v, i) => Math.abs(v - q.u[i]) > 1e-9 || Math.abs(v - l[i]) > 1e-7 * (1 + Math.abs(v)))) still = false; last.set(p.name, u); flip.set(p.name, q.swap)
    }
    if (still) { last.forEach((v, n) => guess.set(n, v)); return { sol, x, S, rounds: k } } old = x.map(z => z[0])
  }
  return null
}
/** The state that a circuit keeps when nothing changes any more. */
export function steady(N: Net, value: (p: Part) => number, closed: (p: Part) => boolean = p => !!p.on, guess: State = new Map()): { sol: Sol; guess: State } {
  const look = (k: number) => ({ src: (p: Part): Z => [value(p) * k, 0], closed }); if (!bentParts(N).length) return { sol: solveAt(N, [0, 0], look(1).src, undefined, closed), guess }
  const full = settle(N, look(1), guess); if (full) return { sol: full.sol, guess }
  // Raises the sources in small steps, which leads Newton's method to the answer
  const g: State = new Map(); let k = 0, h = 0.1; while (k < 1 && h > 1e-5) { const t = new Map(g), q = settle(N, look(Math.min(1, k + h)), t); if (q) { t.forEach((v, n) => g.set(n, v)); k = Math.min(1, k + h); h *= 1.5; if (k >= 1) return { sol: q.sol, guess: g } } else h /= 2 }
  const S = equations(N, { s: [0, 0], src: look(1).src, closed, bent: (p, st) => stamp(p, p.k === 'M' ? [p.p.vt + 1, 1] : [0.6, -1], false, st) }); if (!eliminate(S.A, S.b.map(z => [z]))) throw new MathError(trouble(N, true)); throw new MathError('The working point of the devices was not found. Check the direction and the values of the parts.')
}
/** The straight lines at a working point, for small signals. */
export const smallSignal = (N: Net, sol: Sol): Look['bent'] => { const at = new Map(bentParts(N).map(p => [p.name, inner(p, n => sol.v(n)[0])])); return (p, st) => { const q = at.get(p.name)!; stamp(p, q.u, q.swap, st, true) } }
export const working = (p: Part, sol: Sol): Bent => { const q = inner(p, n => sol.v(n)[0]), d = device(p, q.u); return q.swap ? { ...d, i: [d.i[2], d.i[1], d.i[0]] } : d }

export interface Run { t: number[]; v: Map<string, number[]>; i: Map<string, number[]>; stored: Map<string, [number, number]> }
const G2 = 2 - Math.SQRT2
/**
 * Follows a circuit in time by the TR-BDF2 rule. Each step is half a trapezoid and half a backward formula, so jumps do not make the values ring.
 * `start` holds the voltages of the capacitors and the currents of the inductors.
 */
export function follow(N: Net, T: number, n: number, start: Map<string, number>, keep = 1500): Run {
  const stores = N.parts.filter(p => p.k === 'C' || p.k === 'L'), bent = bentParts(N).length > 0, x = new Map(stores.map(p => [p.name, start.get(p.name) ?? 0])), y = new Map(stores.map(p => [p.name, 0])), guess: State = new Map(), flips = N.parts.filter(p => p.k === 'S' && (p.at ?? 0) > 0).map(p => p.at!).filter(t => t < T), closed = (t: number) => (p: Part) => (t >= (p.at ?? 0) - 1e-15 ? !!p.on : !p.on)
  const src = (t: number) => (p: Part): Z => [p.wave ? p.wave(t) : p.v, 0], out: Run = { t: [], v: new Map(N.nodes.map(q => [q, []])), i: new Map(N.parts.map(p => [p.name, []])), stored: new Map() }
  // One implicit stage: the slope of what is stored is g·(new value) − known
  const stage = (t: number, g: (p: Part) => number, known: (p: Part) => number, sw: number): Sol => { const look = { src: src(t), closed: closed(sw), store: (p: Part) => ({ g: g(p) * p.v, i: -known(p) * p.v }) }; const q = settle(N, look, guess, bent ? 80 : 1) ?? (bent ? settle(N, look, new Map(), 300) : null); if (!q) throw new MathError(bent ? `The calculation stopped at t = ${+t.toPrecision(4)} s, because the devices did not settle. Use more steps.` : trouble(N, false)); return q.sol }
  const value = (p: Part, s: Sol) => (p.k === 'C' ? s.across(p)[0] : s.i(p)[0])
  // For a capacitor the current is C·slope, and for an inductor the voltage is L·slope
  const save = (t: number, s: Sol) => { out.t.push(t); N.nodes.forEach(q => out.v.get(q)!.push(s.v(q)[0])); N.parts.forEach(p => out.i.get(p.name)!.push(p.k === 'C' ? y.get(p.name)! * p.v : 'DQM'.includes(p.k) ? working(p, s).i[0] : s.i(p)[0])) }
  const back = (t: number, h: number, sw = t): Sol => { const s = stage(t, () => 1 / h, p => x.get(p.name)! / h, sw); stores.forEach(p => { const v = value(p, s); y.set(p.name, (v - x.get(p.name)!) / h); x.set(p.name, v) }); return s }
  const jump = (t: number): Sol => { const e = (T / n) * 1e-7; back(t, e, t); return back(t, e, t) }
  let s = jump(0), t = 0; save(0, s); const marks = [...new Set([...flips, T])].sort((a, b) => a - b), every = Math.max(1, Math.floor(n / keep)); let count = 0
  for (const end of marks) {
    const m = Math.max(4, Math.round(((end - t) / T) * n)), h = (end - t) / m, t0 = t
    for (let k = 1; k <= m; k++) {
      const a = t0 + (k - 1) * h, b = k === m ? end : t0 + k * h, x0 = new Map(x), y0 = new Map(y), sw = (a + b) / 2, eps = h * 1e-9
      const c = 2 / (G2 * h), s1 = stage(a + G2 * h, () => c, p => c * x0.get(p.name)! + y0.get(p.name)!, sw), x1 = new Map(stores.map(p => [p.name, value(p, s1)]))
      const c1 = 1 / (G2 * (1 - G2) * h), c2 = (1 - G2) / (G2 * h), known = (p: Part) => c1 * x1.get(p.name)! - c2 * x0.get(p.name)!
      s = stage(b - (k === m ? 0 : 0) - eps * 0, () => c, known, sw); stores.forEach(p => { const v = value(p, s); y.set(p.name, c * v - known(p)); x.set(p.name, v) }); t = b
      if (++count % every === 0 || k === m) save(b, s)
    }
    if (end < T) { s = jump(end); save(end, s) }
  }
  stores.forEach(p => out.stored.set(p.name, [x.get(p.name)!, y.get(p.name)!])); return out
}
/** Voltages of capacitors and currents of inductors in the steady state just before t = 0. */
export function before(N0: Net): Map<string, number> {
  // An open switch is left out, and a very small leak at every node holds the voltages that nothing else fixes
  const leak = N0.nodes.map((q, i): Part => ({ k: 'R', name: ` leak${i}`, n: [q, N0.ground], line: -1, text: '', v: 1e12, e: ZERO, ac: [0, 0], hasAc: false, p: {} })), N: Net = { ...N0, parts: [...N0.parts.filter(p => p.k !== 'S' || !p.on || (p.at ?? 0) < 0), ...leak] }, { sol } = steady(N, p => (p.wave ? p.wave(-1e-12) : p.v), p => !p.on || (p.at ?? 0) < 0); return new Map(N.parts.filter(p => p.k === 'C' || p.k === 'L').map(p => [p.name, p.ic ?? still(p.k === 'C' ? sol.across(p)[0] : sol.i(p)[0])])) }
