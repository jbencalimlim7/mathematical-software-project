import { freeSyms } from '../ast'
import { type Data, readRows } from '../bayes/own'
import { compileReal } from '../compile'
import { DISTS } from '../distributions'
import { MathError } from '../errors'
import { readInput, resolve, type Scope } from '../evaluate'
import { say } from '../model/change'
import { type Reader, split, tex } from '../numerical/read'

/** What the statistical models share: columns of data, terms, matrices and a search for the best numbers. */
export type P = [number, number]
export const pText = (p: number) => (!Number.isFinite(p) ? 'no value' : p < 1e-4 ? 'less than 0.0001' : say(p, 3))
export const twoTail = (z: number) => 2 * DISTS.normal.sf(Math.abs(z), [0, 1])
export interface Part { name: string; at: (row: (c: string) => number | string) => number }
export interface Design { data: Data; n: number; y: number[]; name: string; X: number[][]; parts: Part[]; /** Which columns of X belong to each term. */ groups: { term: string; at: number[] }[]; vars: string[]; words: string[]; row: (v: (c: string) => number | string) => number[] }
export const cell = (d: Data, c: string, i: number): number | string => d.cols.get(c)?.[i] ?? d.levels.get(c)!.names[d.levels.get(c)!.of[i]]
export const column = (d: Data, c: string, what: string): number[] => { const v = d.cols.get(c); if (!v) throw new MathError(d.levels.has(c) ? `The column ${c} has words, so it cannot be ${what}` : `There is no column ${c}. The columns are ${[...new Set([...d.cols.keys(), ...d.levels.keys()])].join(', ')}.`); return v }
const names = (d: Data) => [...new Set([...d.cols.keys(), ...d.levels.keys()])]
export function readTable(r: Reader): Data { const d = readRows(r.text('data')); if (!d.n) throw new MathError('Enter data with names above the columns, such as x y', 'syntax'); return d }
/** Terms such as age, dose^2, group or age*group. A column of words gives one number for each word but the first. */
export function terms(d: Data, src: string, ban: string[], r: Reader, whole = true, none = false): Pick<Design, 'X' | 'parts' | 'groups' | 'vars' | 'words' | 'row'> {
  const all = names(d), list = split(src), use = none && src === '1' ? [] : list.length ? list : all.filter(c => !ban.includes(c)); if (use.length > 15) throw new MathError('Use at most 15 terms', 'limit'); if (new Set(use).size !== use.length) throw new MathError('A term stands there twice')
  const num = [...d.cols.keys()], own: Scope = { ...r.scope, vars: { ...r.scope.vars, ...Object.fromEntries(num.map(c => [c, '1'])) }, settings: { ...r.scope.settings, angle: 'rad' } }, usedV = new Set<string>(), usedW = new Set<string>(), parts: Part[] = whole ? [{ name: '1 (constant)', at: () => 1 }] : [], groups: Design['groups'] = []
  const isWord = (t: string) => d.levels.has(t) && !d.cols.has(t)
  for (const t of use) {
    const f = t.includes('*') || isWord(t) ? t.split('*').map(q => q.trim()) : [t]; let cur: Part[] = [{ name: '', at: () => 1 }]; const cat = f.some(q => isWord(q) || /^group\((\w+)\)$/.test(q)) || /^group\((\w+)\)$/.test(t), pieces = cat ? f : [t]
    for (const p of pieces) {
      const g = /^group\((\w+)\)$/.exec(p)?.[1] ?? (isWord(p) ? p : null); let next: Part[]
      if (g) { const l = d.levels.get(g); if (!l) throw new MathError(`There is no column ${g} with groups`); if (ban.includes(g)) throw new MathError(`A term cannot use ${g} here`); if (l.names.length < 2) throw new MathError(`The column ${g} has only one group`); if (l.names.length > 30) throw new MathError(`The column ${g} has more than 30 groups`, 'limit'); usedW.add(g); next = l.names.slice(1).map(w => ({ name: `${g} = ${w}`, at: row => +(String(row(g)) === w) })) }
      else { const e = resolve(readInput(p, own), own, num), used = [...freeSyms(e)], bad = used.find(u => ban.includes(u)); if (bad) throw new MathError(`A term cannot use ${bad} here`); const odd = used.find(u => !num.includes(u)); if (odd) throw new MathError(`${odd} is not a column of the data. The columns are ${all.join(', ')}.`); if (!used.length) throw new MathError(`The term ${p} is always the same. The constant is already there.`); used.forEach(u => usedV.add(u)); const c = compileReal(e, used); next = [{ name: p, at: row => c(...used.map(u => Number(row(u)))) }] }
      cur = cur.flatMap(a => next.map((b): Part => ({ name: a.name ? `${a.name} · ${b.name}` : b.name, at: row => a.at(row) * b.at(row) })))
    }
    groups.push({ term: t, at: cur.map((_, i) => parts.length + i) }); parts.push(...cur)
  }
  if (parts.length > 60) throw new MathError('Use at most 60 columns in the model', 'limit'); const row = (v: (c: string) => number | string) => parts.map(p => p.at(v)), X = Array.from({ length: d.n }, (_, i) => row(c => cell(d, c, i))); X.forEach((q, i) => { if (!q.every(Number.isFinite)) throw new MathError(`A term is not defined in row ${i + 1}`) })
  return { X, parts, groups, vars: [...usedV], words: [...usedW], row }
}
export function design(r: Reader, ban: string[] = []): Design { const data = readTable(r), all = [...data.cols.keys()], name = r.text('y') || all[all.length - 1]; const y = column(data, name, 'the result'); return { data, n: data.n, y, name, ...terms(data, r.text('terms'), [name, ...ban], r, true, true) } }
/** Reads places such as age = 30, group = b for a prediction, one on each line. */
export function places(r: Reader, k: string, d: Data, vars: string[], words: string[]): Map<string, number | string>[] {
  return r.text(k).split('\n').map(l => l.trim()).filter(Boolean).map(l => { const m = new Map<string, number | string>(); for (const t of l.split(/[,;]/).map(q => q.trim()).filter(Boolean)) { const q = /^([A-Za-z]\w*)\s*=\s*(.+)$/.exec(t); if (!q || !(vars.includes(q[1]) || words.includes(q[1]))) throw new MathError(`Write the place as ${[...vars.map(v => `${v} = 1`), ...words.map(w => `${w} = ${d.levels.get(w)!.names[0]}`)].join(', ')}`, 'syntax'); if (words.includes(q[1]) && !vars.includes(q[1])) { if (!d.levels.get(q[1])!.names.includes(q[2])) throw new MathError(`${q[2]} is not one of the groups ${d.levels.get(q[1])!.names.join(', ')}`); m.set(q[1], q[2]) } else m.set(q[1], r.constant(readInput(q[2], r.scope), q[1])) } const none = [...vars, ...words].find(v => !m.has(v)); if (none) throw new MathError(`The place needs a value for ${none}`); return m })
}
export const TXT = (t: string) => `\\text{${t.replace(/[\\{}$%#&^~_]/g, c => (c === '^' ? '\\^{}' : `\\${c}`))}}`
export const signed = (x: number, first: boolean, d = 5) => `${x < 0 ? '-' : first ? '' : '+'}${tex(Math.abs(x), d)}`
export const sumTex = (b: number[], parts: Part[], d = 5) => b.map((x, i) => `${signed(x, !i, d)}${parts[i].name.startsWith('1 (') ? '' : `\\,${TXT(parts[i].name)}`}`).join('') || '0'
/** The inverse of a symmetric positive matrix, or null. The columns are scaled first. */
export function inverse(A: number[][]): number[][] | null {
  const n = A.length, s = A.map((q, i) => Math.sqrt(q[i])); if (s.some(v => !(v > 0) || !Number.isFinite(v))) return null; const L = Array.from({ length: n }, () => new Float64Array(n)); for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let v = A[i][j] / s[i] / s[j]; for (let k = 0; k < j; k++) v -= L[i][k] * L[j][k]; if (i === j) { if (!(v > 1e-12)) return null; L[i][i] = Math.sqrt(v) } else L[i][j] = v / L[j][j] }
  const I = Array.from({ length: n }, (_, c) => { const u = new Float64Array(n); u[c] = 1; for (let i = 0; i < n; i++) { for (let j = 0; j < i; j++) u[i] -= L[i][j] * u[j]; u[i] /= L[i][i] } for (let i = n - 1; i >= 0; i--) { for (let j = i + 1; j < n; j++) u[i] -= L[j][i] * u[j]; u[i] /= L[i][i] } return u }); return I.map((q, i) => Array.from(q, (v, j) => v / s[i] / s[j]))
}
export const times = (A: number[][], b: number[]) => A.map(q => q.reduce((s, v, i) => s + v * b[i], 0))
export const quad = (A: number[][], x: number[]) => { let s = 0; for (let i = 0; i < x.length; i++) for (let j = 0; j < x.length; j++) s += x[i] * A[i][j] * x[j]; return s }
/** Slopes and curvature by differences. */
export function curvature(f: (x: number[]) => number, x: number[], h = x.map(v => 1e-3 * Math.max(0.1, Math.abs(v)))): number[][] { const n = x.length, at = (i: number, a: number, j: number, b: number) => { const z = x.slice(); z[i] += a * h[i]; z[j] += b * h[j]; return f(z) }, f0 = f(x), H = Array.from({ length: n }, () => new Array<number>(n)); for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) H[i][j] = H[j][i] = i === j ? (at(i, 1, i, 0) - 2 * f0 + at(i, -1, i, 0)) / h[i] ** 2 : (at(i, 1, j, 1) - at(i, 1, j, -1) - at(i, -1, j, 1) + at(i, -1, j, -1)) / (4 * h[i] * h[j]); return H }
/** Finds the lowest value: Nelder-Mead steps with fresh starts, then quasi-Newton steps to finish. */
export function lowest(f0: (x: number[]) => number, x0: number[], step = 0.2, until = Infinity, quick = false): { x: number[]; f: number } {
  const n = x0.length, f = (x: number[]) => { const v = f0(x); return Number.isFinite(v) ? v : 1e300 }; let best = x0.slice(), fb = f(best); if (!n) return { x: best, f: fb }
  for (let round = 0; round < (quick ? 1 : 4); round++) {
    const S = [best.slice(), ...best.map((_, i) => best.map((v, j) => v + (i === j ? (round % 2 ? -1 : 1) * step * Math.max(0.5, Math.abs(v)) : 0)))], V = S.map(f), before = fb
    for (let k = 0; k < 220 * n; k++) { const o = V.map((_, i) => i).sort((a, b) => V[a] - V[b]), lo = o[0], hi = o[n], nx = o[n - 1]; if (Math.abs(V[hi] - V[lo]) < (quick ? 1e-6 : 1e-10) * (Math.abs(V[lo]) + 1e-10) || Date.now() > until) break; const c = best.map((_, j) => o.slice(0, n).reduce((s, i) => s + S[i][j], 0) / n), move = (t: number) => c.map((v, j) => v + t * (S[hi][j] - v)), a = move(-1), fa = f(a)
      if (fa < V[lo]) { const e = move(-2), fe = f(e); if (fe < fa) { S[hi] = e; V[hi] = fe } else { S[hi] = a; V[hi] = fa } } else if (fa < V[nx]) { S[hi] = a; V[hi] = fa } else { const q = move(fa < V[hi] ? -0.5 : 0.5), fq = f(q); if (fq < Math.min(fa, V[hi])) { S[hi] = q; V[hi] = fq } else for (const i of o.slice(1)) { S[i] = S[i].map((v, j) => S[lo][j] + 0.5 * (v - S[lo][j])); V[i] = f(S[i]) } } }
    const i = V.indexOf(Math.min(...V)); if (V[i] <= fb) { fb = V[i]; best = S[i].slice() } if (before - fb < 1e-9 * (Math.abs(fb) + 1e-9) && round) break; if (Date.now() > until) break
  }
  const grad = (x: number[]) => x.map((v, i) => { const h = 1e-5 * Math.max(0.1, Math.abs(v)), a = x.slice(), b = x.slice(); a[i] += h; b[i] -= h; return (f(a) - f(b)) / (2 * h) }); let H = best.map((_, i) => best.map((_, j) => +(i === j))), g = grad(best)
  for (let k = 0; k < 40 && Date.now() < until; k++) { let d = times(H, g).map(v => -v); if (d.reduce((s, v, i) => s + v * g[i], 0) >= 0) { H = H.map((q, i) => q.map((_, j) => +(i === j))); d = g.map(v => -v) } let t = 1, x = best, fx = Infinity; for (let j = 0; j < 30; j++) { x = best.map((v, i) => v + t * d[i]); fx = f(x); if (fx < fb) break; t /= 3 } if (!(fx < fb)) break; const gain = fb - fx, s = x.map((v, i) => v - best[i]), g2 = grad(x), y = g2.map((v, i) => v - g[i]), sy = s.reduce((q, v, i) => q + v * y[i], 0); best = x; fb = fx; g = g2; if (sy > 1e-14) { const Hy = times(H, y), yy = y.reduce((q, v, i) => q + v * Hy[i], 0); H = H.map((q, i) => q.map((v, j) => v + ((1 + yy / sy) * s[i] * s[j]) / sy - (Hy[i] * s[j] + s[i] * Hy[j]) / sy)) } if (gain < 1e-13 * (Math.abs(fb) + 1e-13)) break }
  return { x: best, f: fb }
}
