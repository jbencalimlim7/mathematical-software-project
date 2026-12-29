import { linear } from '../numerical/types'

/** Laws of growth, from the slowest to the fastest. */
export const LAWS: { id: string; name: string; tex: string; f: (n: number) => number }[] = [
  { id: '1', name: 'constant', tex: '1', f: () => 1 }, { id: 'log', name: 'logarithmic', tex: '\\log n', f: n => Math.log2(n) }, { id: 'root', name: 'square root', tex: '\\sqrt{n}', f: n => Math.sqrt(n) }, { id: 'n', name: 'linear', tex: 'n', f: n => n }, { id: 'nlog', name: 'n log n', tex: 'n\\log n', f: n => n * Math.log2(n) }, { id: 'n15', name: 'n to the power 1.5', tex: 'n^{3/2}', f: n => n ** 1.5 }, { id: 'n2', name: 'quadratic', tex: 'n^2', f: n => n * n }, { id: 'n2log', name: 'n² log n', tex: 'n^2\\log n', f: n => n * n * Math.log2(n) }, { id: 'n3', name: 'cubic', tex: 'n^3', f: n => n ** 3 }, { id: 'n4', name: 'power 4', tex: 'n^4', f: n => n ** 4 }, { id: 'phi', name: 'exponential, base 1.618', tex: '1.618^n', f: n => ((1 + Math.sqrt(5)) / 2) ** n }, { id: 'two', name: 'exponential, base 2', tex: '2^n', f: n => 2 ** n }, { id: 'three', name: 'exponential, base 3', tex: '3^n', f: n => 3 ** n }, { id: 'fact', name: 'factorial', tex: 'n!', f: n => { let p = 1; for (let i = 2; i <= n; i++) p *= i; return p } }]
export interface Fit { law: (typeof LAWS)[number]; a: number; c: number; miss: number }
/** Fits a + c f(n) for every law, so that relative misses count. Both numbers must not be negative. */
export function fits(n: number[], y: number[]): Fit[] {
  const w = y.map(v => 1 / Math.max(1e-300, Math.abs(v))), out: Fit[] = []
  for (const law of LAWS) {
    const g = n.map(law.f); if (!g.every(v => Number.isFinite(v) && v >= 0)) continue
    const miss = (a: number, c: number) => Math.sqrt(y.reduce((s, v, i) => s + ((v - a - c * g[i]) * w[i]) ** 2, 0) / y.length), S = (p: (i: number) => number) => y.reduce((s, _, i) => s + w[i] * w[i] * p(i), 0)
    if (law.id === '1') { const a = S(i => y[i]) / S(() => 1); out.push({ law, a: 0, c: a, miss: miss(0, a) }); continue }
    let a = 0, c = Math.max(0, S(i => y[i] * g[i]) / S(i => g[i] * g[i])); const both = linear([[S(() => 1), S(i => g[i])], [S(i => g[i]), S(i => g[i] * g[i])]], [S(i => y[i]), S(i => y[i] * g[i])]); if (both && both[0] > 0 && both[1] > 0) [a, c] = both; if (c > 0) out.push({ law, a, c, miss: miss(a, c) })
  }
  return out.sort((p, q) => p.miss - q.miss)
}
/** The best law. A slower one that fits nearly as well is taken, because it says the same with less. */
export function bestFit(f: Fit[]): Fit { const near = f.filter(q => q.miss <= Math.max(0.004, 1.15 * f[0].miss)); return near.sort((p, q) => LAWS.indexOf(p.law) - LAWS.indexOf(q.law))[0] }
