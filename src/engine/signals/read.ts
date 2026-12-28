import { type Expr, freeSyms } from '../ast'
import { MathError } from '../errors'
import type { Scope } from '../evaluate'
import { Reader, quiet, split, text } from '../numerical/read'
import type { Series } from '../numerical/types'
import { random } from '../numerical/types'

/** Short names of signals. A function that the person stored under the same name wins. */
const SHORT: Scope['fns'] = { u: { params: ['t'], body: 'heaviside(t)' }, step: { params: ['t'], body: 'heaviside(t)' }, delta: { params: ['t'], body: 'dirac(t)' }, saw: { params: ['t'], body: 'sawtooth(t)' } }
export const signalReader = (r: Reader): Reader => { const q = new Reader(Object.fromEntries(Object.entries(r.q).map(([k, v]) => [k, v.replace(/δ/g, 'delta')])), { ...r.scope, fns: { ...SHORT, ...r.scope.fns } }); q.notes.push(...r.notes); return q }

/** Values at even steps of time. */
export interface Sampled { v: number[]; fs: number; /** The formula it came from. */ f: ((t: number) => number) | null; tex: string; what: string }
export const MOST = 65536
/** Gaussian noise that is the same every time. */
export function noise(n: number, size: number, seed = 7): number[] { const r = random(seed); return Array.from({ length: n }, () => size * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r())) }
const above = (r: Reader, k: string, what: string) => { const v = r.value(k, what); if (!(v > 0) || !Number.isFinite(v)) throw new MathError(`${what[0].toUpperCase()}${what.slice(1)} must be above 0`); return v }
export const rate = (r: Reader) => above(r, 'fs', 'the sampling frequency')
/** The letter of a signal: t, or x, or the only one that is free. Null when the text holds only numbers. */
export function letterIn(r: Reader, k: string): string | null {
  const t = r.text(k)
  if (!t) throw new MathError('Enter a signal, such as sin(2 pi 5 t), or samples such as 1, 2, 3', 'syntax')
  if (/[\n;]/.test(t) || (split(t).length > 1 && !/[a-z]\s*\(/i.test(t) && !/(?<![a-z])t(?![a-z(])/i.test(t))) return null
  const e = quiet(() => r.expr(k, 'the signal'))
  if (!e) { r.expr(k, 'the signal'); return null }
  const all = r.letters(e)
  if (freeSyms(e).has('t')) return 't'
  return all.length === 1 ? all[0] : all.length ? 't' : null
}
/** A signal as samples: a formula of t is read at even steps, and a list or a column is taken as it is. */
export function readSignal(r: Reader, k = 'x', least = 2): Sampled {
  const fs = rate(r), v = letterIn(r, k), size = r.text('noise') ? r.value('noise', 'the noise') : 0
  let s: number[], f: Sampled['f'] = null, tex = '', what: string
  if (v) {
    const e = r.expr(k, 'the signal'), F = r.fun(e, [v], 'The signal'), T = above(r, 'dur', 'the duration'), n = Math.round(T * fs)
    if (n > MOST) throw new MathError(`This makes ${n} samples. The limit is ${MOST}, so use a shorter time or a lower sampling frequency.`, 'limit')
    s = Array.from({ length: n }, (_, i) => F.f(i / fs)); f = F.f; tex = `${v}\\mapsto ${F.latex}`; what = `${n} samples in ${text(T)} s`
    const bad = s.findIndex(q => !Number.isFinite(q))
    if (bad >= 0) throw new MathError(`The signal has no real value at t = ${text(bad / fs)}`)
  } else {
    s = r.numbers(k, 'the samples'); what = `${s.length} samples`
    if (s.length > MOST) throw new MathError(`There are ${s.length} samples. The limit is ${MOST}.`, 'limit')
    tex = s.length <= 12 ? `x=\\left[${s.map(q => text(q, 5)).join(',\\,')}\\right]` : `x\\;\\text{(${s.length} samples)}`
  }
  if (s.length < least) throw new MathError(`This needs at least ${least} samples, and there ${s.length === 1 ? 'is 1' : `are ${s.length}`}`)
  if (size) { const w = noise(s.length, size); s = s.map((q, i) => q + w[i]); r.notes.push(`Random noise with a standard deviation of ${text(size)} was added. It is the same every time.`) }
  return { v: s, fs, f, tex, what }
}
/** At most `most` points of a long line. Each group keeps its lowest and its highest value, so that no peak gets lost. */
export function thin(p: [number, number][], most = 900): [number, number][] {
  if (p.length <= most) return p
  const out: [number, number][] = [], m = Math.ceil((2 * p.length) / most)
  for (let i = 0; i < p.length; i += m) { const g = p.slice(i, i + m); let lo = g[0], hi = g[0]; for (const q of g) { if (q[1] < lo[1]) lo = q; if (q[1] > hi[1]) hi = q } out.push(...(lo[0] <= hi[0] ? [lo, hi] : [hi, lo])) }
  return out
}
/** The samples against time. Few samples are dots, and many are a line. */
export const drawn = (name: string, v: ArrayLike<number>, fs: number, hue: number, t0 = 0): Series => ({ name, points: thin(Array.from(v, (y, i): [number, number] => [t0 + i / fs, y])), look: 'main', hue, dots: v.length <= 60 })
export const db = (v: number, floor = -200) => (v > 0 ? Math.max(floor, 20 * Math.log10(v)) : floor)
export type { Expr }
