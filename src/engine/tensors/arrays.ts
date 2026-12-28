import { type Expr, freeSyms, isNum, isZero, num, ONE, ZERO } from '../ast'
import { MathError } from '../errors'
import { approx } from '../evalnum'
import { readInput, resolve } from '../evaluate'
import { table } from '../integers/read'
import { svd, Z } from '../linalg/numeric'
import { blank, type Reader, split, text } from '../numerical/read'
import { linear, type NumAnswer, type Pattern, random, type Table } from '../numerical/types'
import { toLatex, toText } from '../print'
import { Q } from '../rational'
import { add_, mul_, simplify } from '../simplify'
import { shorter } from '../vector'
import { EXACT, NUMERIC, say as sayOf } from '../shapes/exact'

/** Arrays with any number of indices, their operations, the summation convention, and decompositions into small factors. */
export interface Tensor { dims: number[]; a: Expr[] }
export const sizeOf = (d: number[]) => d.reduce((p, n) => p * n, 1)
/** The indices of place k, with the last index running fastest. */
export function indexOf(k: number, d: number[]): number[] { const o = Array<number>(d.length); for (let i = d.length - 1; i >= 0; i--) { o[i] = k % d[i]; k = Math.floor(k / d[i]) } return o }
export const placeOf = (ix: number[], d: number[]) => ix.reduce((p, i, k) => p * d[k] + i, 0)
export const build = (dims: number[], f: (ix: number[]) => Expr): Tensor => ({ dims, a: Array.from({ length: sizeOf(dims) }, (_, k) => f(indexOf(k, dims))) })
export const tidyT = (t: Tensor): Tensor => ({ dims: t.dims, a: t.a.map(e => (isNum(e) ? e : shorter(e))) })
const MOST = 4096
/** Reads an array: a number, a row, rows of a matrix, matrices with an empty line between them, nested brackets, or the name of a stored matrix. */
export function readTensor(r: Reader, k: string, what: string, most = 6): Tensor {
  const t = r.text(k); if (!t) throw new MathError(`Enter ${what}`, 'syntax')
  const cell = (s: string): Expr => { const e = simplify(resolve(readInput(s, r.scope), r.scope)); if (['rel', 'list', 'mat', 'assign'].includes(e.k)) throw new MathError(`“${s.trim().slice(0, 24)}” is not one number, in ${what}`, 'syntax'); return e }
  if (/^\s*\[\s*\[/.test(t) || /^\s*\[[^[\]]*\]\s*$/.test(t)) {
    const a: Expr[] = [], dims: number[] = []; let i = 0
    const skip = () => { while (/[\s,;]/.test(t[i] ?? '')) i++ }, go = (d: number) => {
      i++; let n = 0; skip()
      while (i < t.length && t[i] !== ']') { if (t[i] === '[') go(d + 1); else { let j = i, b = 0; for (; j < t.length; j++) { if ('([{'.includes(t[j])) b++; else if (b && ')]}'.includes(t[j])) b--; else if (!b && /[,;\]]/.test(t[j])) break } if (dims.length > d + 1) throw new MathError('Some brackets hold numbers and others hold brackets', 'syntax'); a.push(cell(t.slice(i, j))); i = j } n++; skip() }
      if (t[i] !== ']') throw new MathError('A bracket is not closed', 'syntax'); i++
      if (dims[d] === undefined) dims[d] = n; else if (dims[d] !== n) throw new MathError(`The parts have different lengths, ${dims[d]} and ${n}`, 'dimension')
    }
    go(0); if (sizeOf(dims) !== a.length || !a.length) throw new MathError('The parts of the array do not fit together', 'dimension'); if (dims.length > most) throw new MathError(`Use at most ${most} indices`, 'limit'); if (a.length > MOST) throw new MathError(`Use at most ${MOST} numbers`, 'limit'); return { dims, a }
  }
  const blocks = t.replace(/\r/g, '').split(/\n\s*\n/).map(b => b.split(/\n|;/).map(l => l.trim()).filter(Boolean)).filter(b => b.length)
  if (blocks.length === 1 && blocks[0].length === 1) { const c = split(blocks[0][0]); if (c.length === 1) { const e = simplify(resolve(readInput(c[0], r.scope), r.scope)); if (e.k === 'mat') return e.rows.length === 1 ? { dims: [e.rows[0].length], a: [...e.rows[0]] } : { dims: [e.rows.length, e.rows[0].length], a: e.rows.flat() }; if (e.k === 'list') return { dims: [e.a.length], a: [...e.a] }; return { dims: [], a: [cell(c[0])] } } return { dims: [c.length], a: c.map(cell) } }
  const m = blocks.map(b => b.map(l => split(l).map(cell))), rows = m[0].length, cols = m[0][0].length
  if (m.some(b => b.length !== rows || b.some(l => l.length !== cols))) throw new MathError('All rows need the same length, and all blocks the same number of rows', 'dimension')
  const a = m.flat(2); if (a.length > MOST) throw new MathError(`Use at most ${MOST} numbers`, 'limit'); return { dims: m.length > 1 ? [m.length, rows, cols] : [rows, cols], a }
}
export const shape = (d: number[]) => (d.length ? d.join(' × ') : 'one number')
const matTex = (a: Expr[], c: number) => { const rows: string[] = []; for (let i = 0; i < a.length; i += c) rows.push(a.slice(i, i + c).map(toLatex).join('&')); return `\\begin{pmatrix}${rows.join('\\\\')}\\end{pmatrix}` }
/** An array as LaTeX, or its size when it is too long to read. */
export function tensorTex(t: Tensor): string {
  if (!t.dims.length) return toLatex(t.a[0]); const long = t.a.length > 64 || t.a.reduce((s, e) => s + toLatex(e).length, 0) > 1500
  if (long) return `${t.dims.join('\\times ')}\\;\\text{array}`
  if (t.dims.length === 1) return `\\left(${t.a.map(toLatex).join(',\\;')}\\right)`
  const [c] = t.dims.slice(-1), n = c * t.dims[t.dims.length - 2]; if (t.dims.length === 2) return matTex(t.a, c)
  const out: string[] = []; for (let i = 0; i < t.a.length; i += n) out.push(matTex(t.a.slice(i, i + n), c)); return `\\left[${out.join(',\\;')}\\right]`
}
const nested = (t: Tensor, d = 0, from = 0): string => (d === t.dims.length ? toText(t.a[from]) : `[${Array.from({ length: t.dims[d] }, (_, i) => nested(t, d + 1, from + i * sizeOf(t.dims.slice(d + 1)))).join(', ')}]`)
/** The parts that are not zero, with their indices counted from 1. */
export function parts(t: Tensor, title = 'Parts that are not zero', most = 200): Table | null {
  if (!t.dims.length) return null; const rows = t.a.flatMap((e, k) => (isZero(e) ? [] : [[indexOf(k, t.dims).map(i => i + 1).join(', '), toText(e)]])); if (!rows.length) return null
  return table(title, ['Index', 'Value'], rows.slice(0, most), `${rows.length > most ? `The first ${most} of ${rows.length}. ` : ''}${t.a.length - rows.length} of ${t.a.length} parts are zero.`)
}
function showT(out: NumAnswer, t: Tensor, name = '') { out.answer = `${name ? `${name}=` : ''}${tensorTex(t)}`; out.store = t.dims.length < 3 && t.a.length <= 100 ? nested(t.dims.length === 1 ? { dims: [1, ...t.dims], a: t.a } : t) : ''; if (t.dims.length === 1) out.store = `[${t.a.map(toText).join(', ')}]`; out.facts.push({ name: 'Size', value: shape(t.dims) }, { name: 'Number of indices (order)', value: String(t.dims.length) }); const p = parts(t); if (p && t.dims.length > 2) out.tables.push(p) }
const nums = (t: Tensor, what: string): number[] => t.a.map(e => { const l = [...freeSyms(e)].filter(v => !['pi', 'e'].includes(v)); if (l.length) throw new MathError(`${l.join(', ')} has no value yet, in ${what}`); const z = approx(e, 18); if (!z.im.isZero()) throw new MathError('Use real numbers here'); return z.re.toNumber() })

// ------------------------------------------------------------------ index notation
interface Factor { name: string; ix: { c: string; up: boolean | null }[] }
interface Term { sign: number; k: Q; f: Factor[] }
const GREEK: Record<string, string> = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', mu: 'μ', nu: 'ν', rho: 'ρ', sigma: 'σ', lambda: 'λ', kappa: 'κ', tau: 'τ' }
/** Reads A_ij B^jk, with single letters as indices. δ and ε are the symbols of Kronecker and Levi-Civita. */
export function readIndex(src: string): { left: Factor | null; terms: Term[] } {
  let s = src.replace(/\\(?:left|right|,|;|!| )/g, ' ').replace(/−/g, '-').replace(/\\?(?:var)?epsilon|ϵ|\beps(?=[_^])/g, 'ε').replace(/\\delta|\bdelta(?=[_^])/g, 'δ').replace(/[·*]/g, ' ').replace(/\\([a-z]+)/g, (_, w) => GREEK[w] ?? w)
  const eq = s.split('='); if (eq.length > 2) throw new MathError('Use one = sign', 'syntax')
  const factors = (t: string, all: string): Factor[] => { const out: Factor[] = []; let rest = t.trim(); while (rest) { const m = /^([A-Za-zδεα-ω])((?:\s*[_^]\s*(?:\{[^}]*\}|[A-Za-zα-ω]+))*)\s*/.exec(rest); if (!m) throw new MathError(`“${rest.slice(0, 16)}” could not be read in “${all.trim()}”. Write an array and its indices as A_ij or A^i_j.`, 'syntax'); const both = m[2].includes('^'), ix = [...m[2].matchAll(/([_^])\s*(?:\{([^}]*)\}|([A-Za-zα-ω]+))/g)].flatMap(q => [...(q[2] ?? q[3]).replace(/[\s,]/g, '')].map(c => ({ c, up: q[1] === '^' ? true : both ? false : null }))); out.push({ name: m[1], ix }); rest = rest.slice(m[0].length) } return out }
  const read = (t: string): Term[] => { const out: Term[] = []; for (const m of t.matchAll(/([+-]?)\s*([^+-]+)/g)) { if (!m[2].trim()) continue; const c = /^\s*\(?\s*(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+))?\s*\)?\s*/.exec(m[2]); out.push({ sign: m[1] === '-' ? -1 : 1, k: c ? Q.parse(c[1]).div(Q.of(BigInt(c[2] ?? 1))) : Q.of(1), f: factors(c ? m[2].slice(c[0].length) : m[2], m[2]) }) } if (!out.length) throw new MathError('Enter a product such as A_ij B_jk', 'syntax'); return out }
  const terms = read(eq[eq.length - 1]), left = eq.length === 2 ? read(eq[0]) : null; if (left && (left.length > 1 || left[0].f.length !== 1)) throw new MathError('The left side must be one array, such as C_ik', 'syntax'); return { left: left?.[0].f[0] ?? null, terms }
}
const sign = (p: number[]): number => { let s = 1; for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) { if (p[i] === p[j]) return 0; if (p[i] > p[j]) s = -s } return s }
export interface Summed { t: Tensor; free: string[]; dims: Map<string, number>; sums: string[]; mixed: string[]; terms: number }
export function contractAll(q: { left: Factor | null; terms: Term[] }, A: Map<string, Tensor>): Summed {
  const dims = new Map<string, number>(), sums = new Set<string>(), mixed = new Set<string>(); let count = 0, free: string[] | null = null
  for (const t of q.terms) for (const f of t.f) { const a = A.get(f.name); if ('δε'.includes(f.name) && !a) continue; if (!a) throw new MathError(`There is no array ${f.name}. The boxes give A, B, C and v.`, 'syntax'); if (a.dims.length !== f.ix.length) throw new MathError(`${f.name} has ${a.dims.length} ${a.dims.length === 1 ? 'index' : 'indices'} (${shape(a.dims)}), but ${f.ix.length} ${f.ix.length === 1 ? 'is' : 'are'} written`, 'dimension'); f.ix.forEach(({ c }, i) => { const d = dims.get(c); if (d !== undefined && d !== a.dims[i]) throw new MathError(`The index ${c} runs to ${d} in one place and to ${a.dims[i]} in another`, 'dimension'); dims.set(c, a.dims[i]) }) }
  for (const t of q.terms) for (const f of t.f) if (f.name === 'ε' && !A.has('ε')) for (const { c } of f.ix) { const d = dims.get(c); if (d !== undefined && d !== f.ix.length) throw new MathError(`ε with ${f.ix.length} indices needs indices that run to ${f.ix.length}, but ${c} runs to ${d}`, 'dimension'); dims.set(c, f.ix.length) }
  for (let go = true; go;) { go = false; for (const t of q.terms) for (const f of t.f) if (f.name === 'δ' && !A.has('δ')) { if (f.ix.length !== 2) throw new MathError('δ needs two indices', 'syntax'); const [a, b] = f.ix.map(x => x.c), d = dims.get(a) ?? dims.get(b); if (d === undefined) continue; for (const c of [a, b]) { if (dims.get(c) === undefined) { dims.set(c, d); go = true } else if (dims.get(c) !== d) throw new MathError(`δ joins ${a} and ${b}, which run to different numbers`, 'dimension') } } }
  for (const t of q.terms) {
    const seen = new Map<string, (boolean | null)[]>(); for (const f of t.f) for (const { c, up } of f.ix) { if (!dims.has(c)) dims.set(c, 3); seen.set(c, [...(seen.get(c) ?? []), up]) }
    for (const [c, u] of seen) { if (u.length > 2) throw new MathError(`The index ${c} appears ${u.length} times in one product. An index may appear once (free) or twice (summed).`, 'syntax'); if (u.length === 2) { sums.add(c); if (u[0] !== null && u[1] !== null && u[0] === u[1]) mixed.add(c) } }
    const own = [...seen].filter(([, u]) => u.length === 1).map(([c]) => c); if (!free) free = own; else if ([...own].sort().join() !== [...free].sort().join()) throw new MathError(`Every term needs the same free indices. Found ${free.join(', ') || 'none'} and ${own.join(', ') || 'none'}.`, 'syntax')
  }
  const fr = free ?? []; if (q.left) { const l = q.left.ix.map(x => x.c); if (new Set(l).size !== l.length || [...l].sort().join() !== [...fr].sort().join()) throw new MathError(`The left side has the indices ${l.join(', ') || 'none'}, but the free indices on the right are ${fr.join(', ') || 'none'}`, 'syntax'); free = l } else free = [...fr].sort()
  const out = free!, D = out.map(c => dims.get(c)!), work = q.terms.reduce((s, t) => s + sizeOf([...new Set(t.f.flatMap(f => f.ix.map(x => x.c)))].map(c => dims.get(c)!)), 0); if (work > 300000 || sizeOf(D) > MOST) throw new MathError(`This needs ${work.toLocaleString('en')} products, which is too many. Use smaller arrays or fewer indices.`, 'limit')
  const total: Expr[][] = Array.from({ length: sizeOf(D) }, () => []), exact: Q[] = total.map(() => Q.of(0))
  for (const t of q.terms) {
    const all = [...new Set([...out, ...t.f.flatMap(f => f.ix.map(x => x.c))])], N = all.map(c => dims.get(c)!), at = new Map(all.map((c, i) => [c, i])), fs = t.f.map(f => ({ a: A.get(f.name), eps: f.name === 'ε', at: f.ix.map(x => at.get(x.c)!) })), k = t.sign < 0 ? t.k.neg() : t.k
    for (let i = 0; i < sizeOf(N); i++) { const ix = indexOf(i, N); let c = k; const e: Expr[] = []; for (const f of fs) { const p = f.at.map(j => ix[j]); if (!f.a) { const s = f.eps ? sign(p) : p[0] === p[1] ? 1 : 0; if (!s) { c = Q.of(0); break } if (s < 0) c = c.neg(); continue } const x = f.a.a[placeOf(p, f.a.dims)]; if (isNum(x)) { c = c.mul(x.v); if (c.isZero()) break } else e.push(x) } if (c.isZero()) continue; count++; const o = placeOf(ix.slice(0, out.length), D); if (e.length) total[o].push(mul_(num(c), ...e)); else exact[o] = exact[o].add(c) }
  }
  return { t: tidyT({ dims: D, a: total.map((l, i) => (l.length ? add_(num(exact[i]), ...l) : num(exact[i]))) }), free: out, dims, sums: [...sums], mixed: [...mixed], terms: count }
}
const ixTex = (f: Factor) => { let s = f.name === 'δ' ? '\\delta' : f.name === 'ε' ? '\\varepsilon' : f.name, last: boolean | null | undefined; const group: string[] = []; for (const { c, up } of f.ix) { if (up !== last || !group.length) { group.push(`{}${up ? '^' : '_'}{${c}`); last = up } else group[group.length - 1] += c } s += group.map(g => `${g}}`).join(''); return s }
const indexTex = (q: { left: Factor | null; terms: Term[] }) => (q.left ? `${ixTex(q.left)}=` : '') + q.terms.map((t, i) => `${t.sign < 0 ? '-' : i ? '+' : ''}${t.k.isOne() ? '' : toLatex(num(t.k))}${t.f.map(ixTex).join('\\,')}`).join('')
export const INDEXES = [{ id: 'sum', name: 'Summation convention', about: 'An index that appears twice in a product is summed. δ is the Kronecker delta and ε the Levi-Civita symbol.' }, { id: 'shift', name: 'Raise or lower an index', about: 'Lowers an index with the metric g, or raises it with the inverse of g.' }]
export function solveIndex(r: Reader): NumAnswer {
  const A = new Map<string, Tensor>(), out = blank('')
  if (r.q.method === 'shift') {
    const T0 = readTensor(r, 'A', 'the array A'), g0 = readTensor(r, 'g', 'the metric g'), n = g0.dims[0]; if (g0.dims.length !== 2 || g0.dims[1] !== n) throw new MathError('The metric must be a square matrix', 'dimension'); if (!T0.dims.length) throw new MathError('A single number has no index to move', 'dimension'); const k = r.whole('at', 'the index to move', 1, T0.dims.length) - 1; if (T0.dims[k] !== n) throw new MathError(`Index ${k + 1} of A runs to ${T0.dims[k]}, but the metric is ${n} × ${n}`, 'dimension')
    const rows = Array.from({ length: n }, (_, i) => g0.a.slice(i * n, i * n + n)); if (rows.some((l, i) => l.some((e, j) => toText(shorter(add_(e, mul_(num(-1), rows[j][i])))) !== '0'))) throw new MathError('A metric must be symmetric: g_ij = g_ji')
    const up = r.q.way === 'up', m = up ? inverseOf(rows) : rows, t = tidyT(build(T0.dims, ix => add_(...m[ix[k]].map((c, j) => mul_(c, T0.a[placeOf(ix.map((v, q) => (q === k ? j : v)), T0.dims)])), ZERO)))
    out.asked = `A=${tensorTex(T0)},\\quad g=${tensorTex(g0)}`; showT(out, t, 'A\''); out.say = up ? `Index ${k + 1} was raised: each new part is a sum of the inverse metric times the parts of A.` : `Index ${k + 1} was lowered: each new part is a sum of the metric times the parts of A.`; if (up) out.facts.push({ name: 'Inverse metric', value: '', tex: matTex(m.flat(), n) }); out.proof = EXACT; return out
  }
  const q = readIndex(r.text('f')), used = new Set(q.terms.flatMap(t => t.f.map(f => f.name))); for (const k of ['A', 'B', 'C', 'v']) if (used.has(k)) A.set(k, readTensor(r, k, `the array ${k}`))
  const s = contractAll(q, A); out.asked = `${indexTex(q)}${[...A].map(([k, t]) => `,\\quad ${k}=${tensorTex(t)}`).join('')}`; showT(out, s.t, q.left ? ixTex(q.left) : '')
  out.say = `${s.sums.length ? `Summed over ${s.sums.join(', ')}.` : 'No index appears twice, so nothing is summed.'} ${s.free.length ? `Free ${s.free.length === 1 ? 'index' : 'indices'}: ${s.free.join(', ')}${q.left ? '' : ', in the order of the alphabet'}.` : 'No index is left, so the result is one number.'}`
  out.facts.push({ name: 'Ranges', value: [...s.dims].map(([c, d]) => `${c} = 1 to ${d}`).join(', ') }, { name: 'Products that are not zero', value: String(s.terms) }); if (s.mixed.length) out.warnings.push(`The index ${s.mixed.join(', ')} is summed at the same height twice. That is right in Cartesian coordinates. With another metric, one of the two must be up and the other down.`)
  out.proof = EXACT; return out
}
/** The inverse of a matrix of expressions, by cofactors. */
export function inverseOf(m: Expr[][]): Expr[][] {
  const n = m.length, off = m.every((l, i) => l.every((e, j) => i === j || isZero(e))), pw = (e: Expr) => simplify({ k: 'pow', b: e, e: num(-1) }); if (off) { if (m.some((l, i) => isZero(l[i]))) throw new MathError('The metric has no inverse, because its determinant is 0'); return m.map((l, i) => l.map((e, j) => (i === j ? shorter(pw(e)) : ZERO))) }
  const d = detOf(m); if (isZero(d)) throw new MathError('The metric has no inverse, because its determinant is 0'); return m.map((_, i) => m.map((_, j) => shorter(mul_(num((i + j) % 2 ? -1 : 1), n === 1 ? ONE : detOf(m.filter((_, a) => a !== j).map(l => l.filter((_, b) => b !== i))), pw(d)))))
}
export function detOf(m: Expr[][]): Expr { if (m.length === 1) return m[0][0]; return shorter(add_(...m[0].map((e, j) => (isZero(e) ? ZERO : mul_(num(j % 2 ? -1 : 1), e, detOf(m.slice(1).map(l => l.filter((_, b) => b !== j)))))), ZERO)) }

// ------------------------------------------------------------------ operations
export const TENSOROPS = [{ id: 'look', name: 'Look at it', about: 'Size, number of indices, symmetry, norm, and the rank of each unfolding.' }, { id: 'outer', name: 'Outer product', about: 'Every part of A times every part of B. The indices of B come after those of A.' }, { id: 'inner', name: 'Inner product', about: 'Joins the last index of A with the first index of B, as in a matrix product.' }, { id: 'dot', name: 'Product of all parts', about: 'Adds up the products of parts at the same place. A and B need the same size.' }, { id: 'contract', name: 'Contraction', about: 'Sets two indices equal and adds up, like the trace of a matrix.' }, { id: 'permute', name: 'Change the order of indices', about: 'A transpose for any number of indices.' }, { id: 'reshape', name: 'New size', about: 'The same numbers in the same order, with other lengths.' }, { id: 'slice', name: 'Slice', about: 'Fixes some indices. A colon keeps an index.' }, { id: 'unfold', name: 'Unfold to a matrix', about: 'One index gives the rows, and all others together the columns.' }, { id: 'symmetric', name: 'Symmetric and antisymmetric part', about: 'The mean over all orders of the indices, without and with their signs.' }]
const orders = (n: number): number[][] => (n ? orders(n - 1).flatMap(p => Array.from({ length: n }, (_, i) => [...p.slice(0, i), n - 1, ...p.slice(i)])) : [[]])
export const permute = (t: Tensor, p: number[]): Tensor => build(p.map(i => t.dims[i]), ix => { const o = Array<number>(p.length); p.forEach((q, i) => { o[q] = ix[i] }); return t.a[placeOf(o, t.dims)] })
export const unfold = (t: Tensor, k: number): Tensor => { const p = permute(t, [k, ...t.dims.map((_, i) => i).filter(i => i !== k)]); return { dims: [t.dims[k], sizeOf(t.dims) / t.dims[k]], a: p.a } }
const image = (a: number[], rows: number, cols: number, title: string): Pattern | null => { if (rows > 64 || cols > 64 || rows * cols < 4) return null; const m = Math.max(...a.map(Math.abs)); if (!m) return null; return { title, cells: Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => Math.round((Math.abs(a[i * cols + j]) / m) * 8))), colors: 9, names: ['row', 'column'], note: 'A stronger color stands for a larger size. The sign is not shown.' } }
export function solveOps(r: Reader): NumAnswer {
  const id = r.q.method, A = readTensor(r, 'A', 'the array A'), out = blank(`A=${tensorTex(A)}`), n = A.dims.length, two = ['outer', 'inner', 'dot'].includes(id), axis = (s: string) => { const k = Number(s); if (!Number.isInteger(k) || k < 1 || k > n) throw new MathError(`A has ${n} ${n === 1 ? 'index' : 'indices'}, so use whole numbers from 1 to ${n}`, 'syntax'); return k - 1 }
  out.proof = EXACT
  if (two) {
    const B = readTensor(r, 'B', 'the array B'); out.asked += `,\\quad B=${tensorTex(B)}`
    if (id === 'outer') { if (A.a.length * B.a.length > MOST) throw new MathError(`The result would have ${A.a.length * B.a.length} numbers. The limit is ${MOST}.`, 'limit'); showT(out, tidyT({ dims: [...A.dims, ...B.dims], a: A.a.flatMap(x => B.a.map(y => mul_(x, y))) }), 'A\\otimes B'); out.say = 'Each part is one part of A times one part of B.' }
    else if (id === 'dot') { if (A.dims.join() !== B.dims.join()) throw new MathError(`A is ${shape(A.dims)} and B is ${shape(B.dims)}. The sizes must be the same.`, 'dimension'); const v = shorter(add_(...A.a.map((x, i) => mul_(x, B.a[i])), ZERO)); out.answer = `A:B=${toLatex(v)}`; out.store = toText(v); out.say = `The sum of ${A.a.length} products.` }
    else { if (!n || !B.dims.length) throw new MathError('Both arrays need at least one index', 'dimension'); const d = A.dims[n - 1]; if (d !== B.dims[0]) throw new MathError(`The last index of A runs to ${d}, and the first index of B to ${B.dims[0]}. They must be equal.`, 'dimension'); const rest = sizeOf(B.dims) / d; if ((A.a.length / d) * rest > MOST) throw new MathError('The result would be too large', 'limit'); const dims = [...A.dims.slice(0, -1), ...B.dims.slice(1)]; showT(out, tidyT({ dims, a: Array.from({ length: (A.a.length / d) * rest }, (_, k) => { const i = Math.floor(k / rest), j = k % rest; return add_(...Array.from({ length: d }, (_, q) => mul_(A.a[i * d + q], B.a[q * rest + j])), ZERO) }) }), 'A\\cdot B'); out.say = `The last index of A and the first of B were summed from 1 to ${d}.` }
    return out
  }
  if (id === 'contract') { const p = split(r.text('axes')).map(axis); if (p.length !== 2 || p[0] === p[1]) throw new MathError('Give two different indices, such as 1, 2', 'syntax'); const [a, b] = p, d = A.dims[a]; if (d !== A.dims[b]) throw new MathError(`These indices run to ${d} and ${A.dims[b]}. Only equal ranges can be joined.`, 'dimension'); const keep = A.dims.map((_, i) => i).filter(i => i !== a && i !== b); showT(out, tidyT(build(keep.map(i => A.dims[i]), ix => add_(...Array.from({ length: d }, (_, q) => { const o = Array<number>(n).fill(q); keep.forEach((i, j) => { o[i] = ix[j] }); return A.a[placeOf(o, A.dims)] }), ZERO)))); out.say = n === 2 ? 'For a matrix this is the trace.' : `Indices ${a + 1} and ${b + 1} were set equal and summed from 1 to ${d}.` }
  else if (id === 'permute') { const p = split(r.text('order')).map(axis); if (p.length !== n || new Set(p).size !== n) throw new MathError(`Give each of the ${n} indices once, such as ${Array.from({ length: n }, (_, i) => n - i).join(', ')}`, 'syntax'); showT(out, permute(A, p)); out.say = `New index 1 is the old index ${p[0] + 1}${p.slice(1).map((q, i) => `, new index ${i + 2} the old ${q + 1}`).join('')}.` }
  else if (id === 'reshape') { const d = split(r.text('size').replace(/[x×]/g, ',')).map(Number); if (!d.length || d.some(k => !Number.isInteger(k) || k < 1) || d.length > 6) throw new MathError('Give the new lengths, such as 3, 4', 'syntax'); if (sizeOf(d) !== A.a.length) throw new MathError(`${d.join(' × ')} makes ${sizeOf(d)} places, but A has ${A.a.length} numbers`, 'dimension'); showT(out, { dims: d, a: A.a }); out.say = 'The numbers keep their order, with the last index running fastest.' }
  else if (id === 'slice') { const s = r.text('cut').split(',').map(q => q.trim()); if (s.length !== n) throw new MathError(`Give ${n} entries, one for each index, such as ${Array.from({ length: n }, (_, i) => (i ? ':' : '1')).join(', ')}`, 'syntax'); const lists = s.map((q, i) => { if (q === ':' || !q) return { keep: true, l: Array.from({ length: A.dims[i] }, (_, j) => j) }; const m = /^(\d+)\s*(?::|\.\.+)\s*(\d+)$/.exec(q), a = Number(m ? m[1] : q), b = Number(m ? m[2] : q); if (!Number.isInteger(a) || a < 1 || b > A.dims[i] || b < a) throw new MathError(`Index ${i + 1} runs from 1 to ${A.dims[i]}, so “${q}” does not fit`, 'dimension'); return { keep: !!m, l: Array.from({ length: b - a + 1 }, (_, j) => a - 1 + j) } }), kept = lists.flatMap((q, i) => (q.keep ? [i] : [])); showT(out, build(kept.map(i => lists[i].l.length), ix => { const o = lists.map(q => q.l[0]); kept.forEach((i, j) => { o[i] = lists[i].l[ix[j]] }); return A.a[placeOf(o, A.dims)] })); out.say = `${n - kept.length} of ${n} indices ${n - kept.length === 1 ? 'was' : 'were'} fixed.` }
  else if (id === 'unfold') { if (!n) throw new MathError('A single number cannot be unfolded', 'dimension'); const k = axis(r.text('axis')); showT(out, unfold(A, k), `A_{(${k + 1})}`); out.say = `Index ${k + 1} gives the rows. The other indices run through the columns, the last one fastest.` }
  else if (id === 'symmetric') {
    if (n < 2) throw new MathError('This needs at least two indices', 'dimension'); if (new Set(A.dims).size > 1) throw new MathError('All indices must run to the same number', 'dimension'); if (n > 5) throw new MathError('Use at most 5 indices here', 'limit')
    const P = orders(n), mean = (anti: boolean) => tidyT(build(A.dims, ix => mul_(num(1, P.length), add_(...P.map(p => mul_(num(anti ? sign(p) : 1), A.a[placeOf(p.map(i => ix[i]), A.dims)])), ZERO)))), S = mean(false), K = mean(true), z = (t: Tensor) => t.a.every(isZero); out.answer = `S=${tensorTex(S)},\\quad K=${tensorTex(K)}`; out.say = z(K) && z(S) ? 'Both parts are zero, so A is neither symmetric nor antisymmetric in all its indices.' : z(K) ? (n === 2 ? 'A is symmetric.' : 'The fully antisymmetric part K is zero.') : z(S) ? (n === 2 ? 'A is antisymmetric.' : 'The fully symmetric part S is zero.') : n === 2 ? 'S is the symmetric part and K the antisymmetric part, with A = S + K.' : 'S is the fully symmetric part and K the fully antisymmetric part. With more than two indices, they do not add up to A.'; for (const [t, m] of [[S, 'Symmetric part'], [K, 'Antisymmetric part']] as const) { const p = parts(t, m); if (p) out.tables.push(p) }
  } else {
    out.facts.push({ name: 'Size', value: shape(A.dims) }, { name: 'Number of indices (order)', value: String(n) }, { name: 'Numbers', value: String(A.a.length) }, { name: 'Zeros', value: String(A.a.filter(isZero).length) }); const p = parts(A); if (p) out.tables.push(p); const letters = A.a.some(e => [...freeSyms(e)].some(v => !['pi', 'e'].includes(v)))
    const s2 = shorter(add_(...A.a.map(e => mul_(e, e)), ZERO)), norm = shorter(simplify({ k: 'pow', b: s2, e: num(1, 2) })); out.answer = `\\lVert A\\rVert=${toLatex(norm)}`; out.store = toText(norm); out.say = `The norm is the root of the sum of the squares of all ${A.a.length} parts.`; if (!letters && norm.k !== 'num') out.facts.push({ name: 'Norm as a decimal', value: sayOf(norm) })
    if (n > 1 && !letters) { const v = nums(A, 'A'), pairs: string[] = []; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (A.dims[i] === A.dims[j]) { const p2 = A.dims.map((_, k) => (k === i ? j : k === j ? i : k)), b = permute(A, p2).a.map(e => approx(e, 18).re.toNumber()); if (b.every((x, k) => Math.abs(x - v[k]) < 1e-12 * (1 + Math.abs(x)))) pairs.push(`symmetric in ${i + 1} and ${j + 1}`); else if (b.every((x, k) => Math.abs(x + v[k]) < 1e-12 * (1 + Math.abs(x)))) pairs.push(`antisymmetric in ${i + 1} and ${j + 1}`) } out.facts.push({ name: 'Symmetry', value: pairs.join('; ') || 'none in any pair of indices' }, { name: 'Ranks of the unfoldings', value: A.dims.map((_, k) => rankOf(unfold(A, k))).join(', '), tip: 'One for each index. All equal to 1 means a product of vectors.' }) }
  }
  if (A.dims.length === 2 && id === 'look') { const v = A.a.some(e => freeSyms(e).size) ? null : nums(A, 'A'), im = v && image(v, A.dims[0], A.dims[1], 'Sizes of the parts'); if (im) out.pattern = im }
  return out
}
const toZ = (a: number[], r: number, c: number) => Z.from(Array.from({ length: r }, (_, i) => a.slice(i * c, i * c + c)))
const rankOf = (t: Tensor) => { const { S } = svd(toZ(t.a.map(e => approx(e, 18).re.toNumber()), t.dims[0], t.dims[1])); return S.filter(s => s > 1e-10 * Math.max(S[0], 1e-300)).length }

// ------------------------------------------------------------------ decompositions
export interface Arr { d: number[]; a: number[] }
export const unfoldN = (t: Arr, k: number): number[][] => { const other = t.d.map((_, i) => i).filter(i => i !== k), od = other.map(i => t.d[i]), c = sizeOf(od), out = Array.from({ length: t.d[k] }, () => Array<number>(c)); for (let p = 0; p < t.a.length; p++) { const ix = indexOf(p, t.d); out[ix[k]][placeOf(other.map(i => ix[i]), od)] = t.a[p] } return out }
/** Multiplies index k by the matrix M: rows of M become the new index. */
export function timesMode(t: Arr, M: number[][], k: number): Arr { const d = t.d.map((n, i) => (i === k ? M.length : n)), a = Array<number>(sizeOf(d)).fill(0); for (let p = 0; p < t.a.length; p++) { const ix = indexOf(p, t.d), v = t.a[p], old = ix[k]; if (!v) continue; for (let q = 0; q < M.length; q++) { ix[k] = q; a[placeOf(ix, d)] += M[q][old] * v } } return { d, a } }
const flip = (m: number[][]) => m[0].map((_, j) => m.map(l => l[j])), normOf = (a: number[]) => Math.hypot(...a), column = (z: Z, j: number) => Array.from({ length: z.r }, (_, i) => z.R(i, j))
const left = (m: number[][], k: number) => { const { U, S } = svd(Z.from(m)), n = Math.min(k, U.c); return { U: Array.from({ length: U.r }, (_, i) => Array.from({ length: n }, (_, j) => U.R(i, j))), S } }
export interface Cp { w: number[]; F: number[][][]; err: number; rounds: number }
/** Sums of R products of vectors, by alternating least squares from several starts. */
export function cp(t: Arr, R: number, starts = 6, max = 400): Cp {
  const size = normOf(t.a), rnd = random(7), un = t.d.map((_, k) => unfoldN(t, k)); let best: Cp | null = null
  const value = (F: number[][][], w: number[]) => { let s = 0; for (let p = 0; p < t.a.length; p++) { const ix = indexOf(p, t.d); let v = 0; for (let r = 0; r < R; r++) { let q = w[r]; for (let k = 0; k < F.length; k++) q *= F[k][ix[k]][r]; v += q } s += (t.a[p] - v) ** 2 } return Math.sqrt(s) }
  for (let s = 0; s < starts; s++) {
    const F = t.d.map((n, k) => { const U = s === 0 ? left(un[k], R).U : null; return Array.from({ length: n }, (_, i) => Array.from({ length: R }, (_, r) => U?.[i][r] ?? rnd() * 2 - 1)) }), w = Array<number>(R).fill(1); let err = Infinity, n = 0
    for (; n < max; n++) {
      for (let k = 0; k < t.d.length; k++) {
        const other = t.d.map((_, i) => i).filter(i => i !== k), od = other.map(i => t.d[i]), G = Array.from({ length: R }, (_, a) => Array.from({ length: R }, (_, b) => other.reduce((q, i) => q * F[i].reduce((z, l) => z + l[a] * l[b], 0), 1))); const tr = G.reduce((q, l, i) => q + l[i], 0); G.forEach((l, i) => { l[i] += 1e-13 * tr })
        F[k] = un[k].map((row, i) => { const b = Array<number>(R).fill(0); row.forEach((v, c) => { if (!v) return; const ix = indexOf(c, od); for (let q = 0; q < R; q++) { let z = v; other.forEach((o, j) => { z *= F[o][ix[j]][q] }); b[q] += z } }); return linear(G, b) ?? F[k][i] })
        for (let q = 0; q < R; q++) { const z = Math.hypot(...F[k].map(l => l[q])) || 1; w[q] = z; F[k].forEach(l => { l[q] /= z }) } if (k < t.d.length - 1) w.fill(1)
      }
      const e = value(F, w); if (!Number.isFinite(e)) break; if (Math.abs(err - e) < 1e-13 * size && n > 5) { err = e; break } err = e
    }
    if (Number.isFinite(err) && (!best || err < best.err)) best = { w: [...w], F: F.map(m => m.map(l => [...l])), err, rounds: n + 1 }; if (best && best.err < 1e-10 * size) break
  }
  if (!best) throw new MathError('The method did not settle. Try another number of terms.'); const o = best.w.map((_, i) => i).sort((a, b) => Math.abs(best!.w[b]) - Math.abs(best!.w[a])); return { ...best, w: o.map(i => best!.w[i]), F: best.F.map(m => m.map(l => o.map(i => l[i]))) }
}
export interface Tucker { G: Arr; U: number[][][]; S: number[][]; err: number }
export function tucker(t: Arr, R: number[]): Tucker {
  let U = t.d.map((_, k) => left(unfoldN(t, k), R[k]).U); const S = t.d.map((_, k) => left(unfoldN(t, k), 1).S), core = () => U.reduce((g, u, k) => timesMode(g, flip(u), k), t)
  for (let n = 0; n < 60; n++) { const before = normOf(core().a); U = U.map((_, k) => { let g = t; U.forEach((u, i) => { if (i !== k) g = timesMode(g, flip(u), i) }); U[k] = left(unfoldN(g, k), R[k]).U; return U[k] }); if (Math.abs(normOf(core().a) - before) < 1e-14 * (before || 1)) break }
  const G = core(), back = U.reduce((g, u, k) => timesMode(g, u, k), G); return { G, U, S, err: normOf(back.a.map((v, i) => v - t.a[i])) }
}
export interface Train { cores: Arr[]; ranks: number[]; err: number }
/** The tensor train by repeated singular value decompositions. The error stays below eps times the norm. */
export function train(t: Arr, eps: number, most = Infinity): Train {
  const n = t.d.length, delta = (eps * normOf(t.a)) / Math.sqrt(Math.max(1, n - 1)), cores: Arr[] = [], ranks = [1]; let C = t.a, r = 1
  for (let k = 0; k < n - 1; k++) { const rows = r * t.d[k], cols = C.length / rows, { U, S, V } = svd(toZ(C, rows, cols)); let q = S.length, tail = 0; while (q > 1 && Math.hypot(tail, S[q - 1]) <= delta + 1e-14 * S[0]) { tail = Math.hypot(tail, S[q - 1]); q-- } q = Math.min(q, most); cores.push({ d: [r, t.d[k], q], a: Array.from({ length: rows * q }, (_, i) => U.R(Math.floor(i / q), i % q)) }); C = Array.from({ length: q * cols }, (_, i) => S[Math.floor(i / cols)] * V.R(i % cols, Math.floor(i / cols))); r = q; ranks.push(q) }
  cores.push({ d: [r, t.d[n - 1], 1], a: C }); ranks.push(1)
  let B = [1], w = 1; for (const c of cores) { const [a, m, b] = c.d, N = Array<number>((B.length / w) * m * b).fill(0); for (let i = 0; i < B.length / w; i++) for (let x = 0; x < a; x++) { const v = B[i * w + x]; if (v) for (let y = 0; y < m * b; y++) N[i * m * b + y] += v * c.a[x * m * b + y] } B = N; w = b } return { cores, ranks, err: normOf(B.map((v, i) => v - t.a[i])) }
}
export const DECOMPS = [{ id: 'cp', name: 'Sum of products (CP)', about: 'Writes the array as a sum of products of vectors. The smallest number of terms is its rank. Alternating least squares, from several starts.' }, { id: 'tucker', name: 'Tucker', about: 'A small core, and one matrix with right-angled columns for each index. It starts from the singular vectors of the unfoldings and improves them in rounds.' }, { id: 'train', name: 'Tensor train', about: 'A chain of small arrays with three indices each, made by singular value decompositions.' }]
const F = (v: number) => text(Math.abs(v) < 1e-12 ? 0 : v, 6)
export function solveDecomp(r: Reader): NumAnswer {
  const T0 = readTensor(r, 'A', 'the array A'), id = r.q.method, out = blank(`A=${tensorTex(T0)}`), t: Arr = { d: T0.dims, a: nums(T0, 'A') }, n = t.d.length, size = normOf(t.a); if (n < 2) throw new MathError('A decomposition needs at least two indices', 'dimension'); if (!size) throw new MathError('All parts are zero, so there is nothing to split'); if (t.a.length > 1000) throw new MathError('Use at most 1000 numbers here', 'limit')
  let err = 0, kept = 0; const sheet = (title: string, m: number[][], head: string[]) => out.tables.push(table(title, ['', ...head], m.map((l, i) => [String(i + 1), ...l.map(F)])))
  if (id === 'cp') {
    const R = r.whole('R', 'the number of terms', 1, 12), c = cp(t, R); err = c.err; kept = R * (1 + t.d.reduce((a, b) => a + b, 0)); out.answer = `A\\approx\\sum_{r=1}^{${R}}\\lambda_r\\,${t.d.map((_, k) => `a^{(${k + 1})}_r`).join('\\otimes ')}`; out.tables.push(table('Weights', ['Term', 'λ'], c.w.map((v, i) => [String(i + 1), F(v)]))); c.F.forEach((m, k) => sheet(`Vectors for index ${k + 1}, one in each column`, m, c.w.map((_, i) => `r = ${i + 1}`))); out.facts.push({ name: 'Rounds', value: String(c.rounds) }); if (c.rounds > 400) out.warnings.push('The error was still falling slowly after 400 rounds. This happens when the best sum is only reached in the limit, with vectors that grow and cancel each other.')
    const e: [number, number][] = []; for (let q = 1; q <= Math.min(6, Math.max(R + 1, 3)); q++) { const v = (q === R ? c : cp(t, q, 3, 150)).err / size; e.push([q, Math.max(v, 1e-16)]) } out.plots.push({ title: 'Error for each number of terms', xLabel: 'terms', yLabel: 'relative error', whole: true, logY: true, series: [{ name: 'error', look: 'main', points: e, dots: true }], note: 'The error can only shrink with more terms. A small rise means that the search stopped early.' })
    out.proof = { level: 'found', tag: 'Best that was found', text: 'The method improves a guess from several starts. A better sum with the same number of terms could exist.' }
  } else if (id === 'tucker') {
    const s = split(r.text('ranks')).map(Number); if (s.length !== n || s.some((q, k) => !Number.isInteger(q) || q < 1 || q > t.d[k])) throw new MathError(`Give ${n} whole numbers, at most ${t.d.join(', ')}, for the size of the core`, 'syntax'); const c = tucker(t, s); err = c.err; const g = c.G.d; kept = c.G.a.length + c.U.reduce((q, u) => q + u.length * u[0].length, 0); out.answer = `A\\approx G${t.d.map((_, k) => `\\times_{${k + 1}}U_{${k + 1}}`).join('')},\\quad G:\\;${g.join('\\times ')}`; out.tables.push(table('Core G', ['Index', 'Value'], c.G.a.map((v, k) => [indexOf(k, g).map(i => i + 1).join(', '), F(v)]).slice(0, 200))); c.U.forEach((u, k) => sheet(`Matrix U${k + 1}`, u, u[0].map((_, i) => `column ${i + 1}`))); out.tables.push(table('Singular values of the unfoldings', ['Index', 'Values'], c.S.map((l, k) => [String(k + 1), l.map(F).join(', ')]), 'Values near zero show how far the core can shrink without an error.')); out.proof = { level: 'local', tag: 'Best nearby', text: 'The rounds do not make the error larger, but they do not prove that it is the smallest possible.' }
  } else {
    const eps = r.value('eps', 'the largest relative error'); if (!(eps >= 0) || eps >= 1) throw new MathError('The error must be at least 0 and below 1'); const c = train(t, eps); err = c.err; kept = c.cores.reduce((q, g) => q + g.a.length, 0); out.answer = `A_{${t.d.map((_, k) => `i_${k + 1}`).join('')}}\\approx ${t.d.map((_, k) => `G_{${k + 1}}(i_${k + 1})`).join('\\,')},\\quad\\text{ranks }${c.ranks.join(',\\,')}`; c.cores.forEach((g, k) => out.tables.push(table(`Core G${k + 1} (${shape(g.d)})`, ['Index', 'Value'], g.a.map((v, q) => [indexOf(q, g.d).map(i => i + 1).join(', '), F(v)]).slice(0, 200)))); out.facts.push({ name: 'Ranks between the cores', value: c.ranks.join(', ') }); out.proof = { level: 'proved', tag: 'Error is bounded', text: 'The singular value decompositions keep the error below the limit that you set.' }
  }
  const rel = err / size; out.error = { value: err < 1e-14 * size ? 0 : err, relative: rel < 1e-14 ? 0 : rel, kind: 'known' }; out.say = rel < 1e-7 ? 'The parts give the array back, apart from rounding.' : `The parts give the array back with an error of ${text(100 * rel, 3)}% of its norm.`; out.facts.push({ name: 'Norm of A', value: text(size, 8) }, { name: 'Numbers in A', value: String(t.a.length) }, { name: 'Numbers in the parts', value: String(kept) }); if (kept > t.a.length) out.notes.push('For an array this small, the parts need more numbers than the array itself. The gain comes with larger arrays.'); return out
}
export { column, NUMERIC }
