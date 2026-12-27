import { MathError } from '../errors'
import { isZeroExpr, qPoly, simplifyFull, toPoly } from '../algebra'
import { polyRoots } from '../solve'
import { add_, div_, fn_, isReal, mul_, neg_, pow_, sub_ } from '../simplify'
import { type Expr, HALF, MINUS1, ONE, ZERO, isConst, isNum, isOne, isZero, key, num, sym } from '../ast'
import { toLatex } from '../print'
import { approx } from '../evalnum'

export type M = Expr[][]
export interface RowStep { op: string; m: M; pivot?: [number, number] }

export const size = (a: M): [number, number] => [a.length, a[0]?.length ?? 0]
export const map = (a: M, f: (x: Expr, i: number, j: number) => Expr): M => a.map((r, i) => r.map((x, j) => f(x, i, j)))
export const T = (a: M): M => a[0].map((_, j) => a.map(r => r[j]))
const conj = (e: Expr) => (isReal(e) ? e : fn_('conj', e))
export const H = (a: M): M => map(T(a), conj)
export const eye = (n: number): M => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? ONE : ZERO)))
export const zeros = (r: number, c: number): M => Array.from({ length: r }, () => Array<Expr>(c).fill(ZERO))
export const mmul = (a: M, b: M): M => {
  if (a[0].length !== b.length) throw new MathError(`A ${a.length}×${a[0].length} matrix cannot be multiplied by a ${b.length}×${b[0].length} matrix`, 'dimension')
  return a.map(r => b[0].map((_, j) => tidy(add_(...r.map((x, k) => mul_(x, b[k][j]))))))
}
export const madd = (a: M, b: M, k: Expr = ONE): M => map(a, (x, i, j) => add_(x, mul_(k, b[i][j])))
export const equal = (a: M, b: M) => a.length === b.length && a.every((r, i) => r.length === b[i].length && r.every((x, j) => isZeroExpr(sub_(x, b[i][j]))))
export const hstack = (a: M, b: M): M => a.map((r, i) => [...r, ...b[i]])
/** Symbolic entries are kept short; numbers are already canonical. */
export const tidy = (e: Expr) => (isNum(e) || isConst(e) ? e : simplifyFull(e))
export function square(a: M, what: string) {
  const [r, c] = size(a)
  if (r !== c) throw new MathError(`${what} needs a square matrix. This one is ${r}×${c}.`, 'dimension')
  return r
}
const coefTex = (k: Expr) => { const s = toLatex(k); return isOne(k) ? '' : isNum(k) || k.k === 'sym' ? s : `\\left(${s}\\right)` }
const minusTex = (k: Expr) => { const n = neg_(k), flip = toLatex(k).startsWith('-'); return flip ? `+${coefTex(n)}` : `-${coefTex(k)}` }

/** Row reduction. `cols` limits the pivot columns, for augmented matrices. */
export function reduce(a: M, opts: { full: boolean; cols?: number; steps?: RowStep[] }): { m: M; pivots: number[]; swaps: number } {
  const m = a.map(r => [...r]), [rows, all] = size(a), cols = opts.cols ?? all, pivots: number[] = []
  let r = 0, swaps = 0
  const log = (op: string, p?: [number, number]) => opts.steps?.push({ op, m: m.map(x => [...x]), pivot: p })
  for (let c = 0; c < cols && r < rows; c++) {
    const cand = m.map((row, i) => ({ i, x: row[c] })).filter(o => o.i >= r && !isZeroExpr(o.x))
    if (!cand.length) { for (let i = r; i < rows; i++) m[i][c] = ZERO; continue }
    const p = (cand.find(o => isOne(o.x)) ?? cand.find(o => isNum(o.x)) ?? cand.find(o => isConst(o.x)) ?? cand[0]).i
    if (p !== r) { [m[r], m[p]] = [m[p], m[r]]; swaps++; log(`R_{${r + 1}}\\leftrightarrow R_{${p + 1}}`, [r, c]) }
    if (opts.full && !isOne(m[r][c])) {
      const k = m[r][c]
      m[r] = m[r].map(x => tidy(div_(x, k)))
      log(`R_{${r + 1}}\\leftarrow ${isNum(k) ? toLatex(div_(ONE, k)) : `\\frac{1}{${toLatex(k)}}`}R_{${r + 1}}`, [r, c])
    }
    for (let i = opts.full ? 0 : r + 1; i < rows; i++) {
      if (i === r || isZeroExpr(m[i][c])) continue
      const k = tidy(div_(m[i][c], m[r][c]))
      m[i] = m[i].map((x, j) => (j === c ? ZERO : tidy(sub_(x, mul_(k, m[r][j])))))
      log(`R_{${i + 1}}\\leftarrow R_{${i + 1}}${minusTex(k)}R_{${r + 1}}`, [r, c])
    }
    pivots.push(c); r++
  }
  return { m, pivots, swaps }
}
export const rref = (a: M, steps?: RowStep[]) => reduce(a, { full: true, steps })
export const rank = (a: M) => reduce(a, { full: false }).pivots.length

export function det(a: M, steps?: RowStep[]): Expr {
  const n = square(a, 'The determinant')
  if (a.every(r => r.every(isConst))) {
    const { m, pivots, swaps } = reduce(a, { full: false, steps })
    if (pivots.length < n) return ZERO
    return mul_(num(swaps % 2 ? -1 : 1), ...m.map((r, i) => r[i]))
  }
  // Division-free, so that symbolic answers are polynomials
  const c = charpolyCoefs(a)
  return simplifyFull(mul_(num(n % 2 ? -1 : 1), c[0]))
}
export function inverse(a: M, steps?: RowStep[]): M {
  const n = square(a, 'The inverse')
  const symbolic = !a.every(r => r.every(isConst))
  if (symbolic) {
    const d = det(a)
    if (isZeroExpr(d)) throw new MathError('This matrix is singular (its determinant is 0), so it has no inverse')
    return map(adjugate(a), x => simplifyFull(div_(x, d)))
  }
  const { m, pivots } = reduce(hstack(a, eye(n)), { full: true, cols: n, steps })
  if (pivots.length < n) throw new MathError('This matrix is singular (its determinant is 0), so it has no inverse. The pseudoinverse pinv(A) always exists.')
  return m.map(r => r.slice(n))
}
export function adjugate(a: M): M {
  // From Cayley-Hamilton, with the Faddeev-LeVerrier recursion
  const n = a.length
  let Mk = eye(n)
  for (let k = 1; k < n; k++) {
    const AM = mmul(a, Mk), c = mul_(num(-1, k), trace(AM))
    Mk = map(AM, (x, i, j) => (i === j ? tidy(add_(x, c)) : x))
  }
  return n % 2 ? Mk : map(Mk, x => tidy(neg_(x)))
}
export const trace = (a: M): Expr => { const n = square(a, 'The trace'); return add_(ZERO, ...Array.from({ length: n }, (_, i) => a[i][i])) }
/** Coefficients [c0, ..., cn = 1] of det(λI - A). */
export function charpolyCoefs(a: M): Expr[] {
  const n = square(a, 'The characteristic polynomial'), c: Expr[] = Array(n + 1)
  c[n] = ONE
  let Mk = eye(n)
  for (let k = 1; k <= n; k++) {
    const AM = mmul(a, Mk)
    c[n - k] = tidy(mul_(num(-1, k), trace(AM)))
    if (k < n) Mk = map(AM, (x, i, j) => (i === j ? tidy(add_(x, c[n - k])) : x))
  }
  return c
}
export const charpoly = (a: M, v = 'lambda'): Expr => add_(ZERO, ...charpolyCoefs(a).map((c, i) => (i ? mul_(c, pow_(sym(v), i)) : c)))

export function minpolyCoefs(a: M): Expr[] {
  const n = square(a, 'The minimal polynomial'), powers: M[] = [eye(n)]
  for (let k = 1; k <= n; k++) {
    powers.push(mmul(powers[k - 1], a))
    const sys = T(powers.map(p => p.flat()))
    const { m, pivots } = reduce(sys, { full: true })
    if (pivots.length <= k) return [...Array.from({ length: k }, (_, i) => neg_(m[i]?.[k] ?? ZERO)), ONE]
  }
  throw new MathError('The minimal polynomial was not found')
}
/** Basis of {x : A x = 0}, as columns. */
export function nullspace(a: M): Expr[][] {
  const { m, pivots } = rref(a), n = a[0].length
  return Array.from({ length: n }, (_, j) => j).filter(j => !pivots.includes(j)).map(f => Array.from({ length: n }, (_, j) => (j === f ? ONE : pivots.includes(j) ? tidy(neg_(m[pivots.indexOf(j)][f])) : ZERO)))
}
export const colspace = (a: M): Expr[][] => rref(a).pivots.map(j => a.map(r => r[j]))
export const rowspace = (a: M): Expr[][] => { const { m, pivots } = rref(a); return m.slice(0, pivots.length) }

/** Exact eigenvalues with algebraic multiplicity, or null when no closed form of degree ≤ 2 factors exists. */
export function eigenvalues(a: M): { value: Expr; mult: number }[] | null {
  const c = charpolyCoefs(a), n = c.length - 1
  // A triangular matrix shows its eigenvalues on the diagonal.
  const lower = a.every((r, i) => r.every((x, j) => j <= i || isZero(x))), upper = a.every((r, i) => r.every((x, j) => j >= i || isZero(x)))
  if (lower || upper) {
    const g = new Map<string, { value: Expr; mult: number }>()
    a.forEach((r, i) => { const o = g.get(key(r[i])); if (o) o.mult++; else g.set(key(r[i]), { value: r[i], mult: 1 }) })
    return [...g.values()]
  }
  if (!qPoly([...c]) && n > 2) return null
  const roots = polyRoots(c)
  if (roots.some(r => hasDec(r.root))) return null
  const g = new Map<string, { value: Expr; mult: number }>()
  const at = (e: Expr) => approx(e, 15)
  const order = roots.every(r => isConst(r.root)) ? [...roots].sort((p, q) => at(p.root).re.cmp(at(q.root).re) || at(p.root).im.cmp(at(q.root).im)) : roots
  for (const { root, k } of order) { const o = g.get(key(root)); if (o) o.mult += k; else g.set(key(root), { value: root, mult: k }) }
  return [...g.values()]
}
const hasDec = (e: Expr): boolean => e.k === 'dec' || ('a' in e && e.a.some(hasDec))
export function eigenvectors(a: M, l: Expr): Expr[][] {
  return nullspace(map(a, (x, i, j) => (i === j ? sub_(x, l) : x))).map(clearDenominators)
}
export function clearDenominators(v: Expr[]): Expr[] {
  if (!v.every(isNum)) return v
  const q = v.map(x => (x as { v: import('../rational').Q }).v), l = q.reduce((s, x) => (s * x.d) / gcd(s, x.d), 1n)
  return v.map(x => mul_(x, num(l)))
}
const gcd = (a: bigint, b: bigint): bigint => { while (b) [a, b] = [b, a % b]; return a < 0n ? -a : a }

/** Jordan form A = P J P⁻¹ when all eigenvalues are exact. */
export function jordan(a: M): { P: M; J: M } {
  const n = square(a, 'The Jordan form'), ev = eigenvalues(a)
  if (!ev) throw new MathError('The Jordan form needs exact eigenvalues, and this matrix has none in closed form. It cannot be found reliably with decimals, because rounding changes the block structure.', 'unsupported')
  const cols: Expr[][] = [], blocks: { l: Expr; k: number }[] = []
  for (const { value: l, mult } of ev) {
    const N = map(a, (x, i, j) => (i === j ? sub_(x, l) : x))
    const pw: M[] = [eye(n)], ker: Expr[][][] = [[]]
    for (let k = 1; ker[k - 1].length < mult; k++) { pw.push(mmul(pw[k - 1], N)); ker.push(nullspace(pw[k])) }
    // Chains from the top generalised eigenvectors down
    const apply = (v: Expr[]) => mmul(N, v.map(x => [x])).map(r => tidy(r[0]))
    let tops: { v: Expr[]; k: number }[] = []
    for (let k = ker.length - 1; k >= 1; k--) {
      const level = tops.map(t => { let v = t.v; for (let i = t.k; i > k; i--) v = apply(v); return v })
      const span = [...ker[k - 1], ...level]
      for (const v of ker[k]) {
        if (rank([...span, v]) > (span.length ? rank(span) : 0)) { span.push(v); tops = [...tops, { v, k }] }
      }
    }
    for (const t of tops) {
      const chain = [t.v]
      for (let i = 1; i < t.k; i++) chain.unshift(apply(chain[0]))
      cols.push(...chain); blocks.push({ l, k: t.k })
    }
  }
  const J = zeros(n, n)
  let at = 0
  for (const { l, k } of blocks) { for (let i = 0; i < k; i++) { J[at + i][at + i] = l; if (i + 1 < k) J[at + i][at + i + 1] = ONE } at += k }
  return { P: T(cols), J }
}

/** P A = L U with row exchanges only where they are needed. */
export function plu(a: M, steps?: RowStep[]): { P: M; L: M; U: M; swaps: number } {
  const [r, c] = size(a), U = a.map(x => [...x]), L = zeros(r, r)
  let P = eye(r), row = 0, swaps = 0
  for (let j = 0; j < c && row < r; j++) {
    const p = U.findIndex((x, i) => i >= row && !isZeroExpr(x[j]))
    if (p < 0) continue
    if (p !== row) { [U[row], U[p]] = [U[p], U[row]]; [P[row], P[p]] = [P[p], P[row]]; [L[row], L[p]] = [L[p], L[row]]; swaps++; steps?.push({ op: `R_{${row + 1}}\\leftrightarrow R_{${p + 1}}`, m: U.map(x => [...x]) }) }
    for (let i = row + 1; i < r; i++) {
      const k = tidy(div_(U[i][j], U[row][j]))
      L[i][row] = k
      if (isZero(k)) continue
      U[i] = U[i].map((x, m) => (m === j ? ZERO : tidy(sub_(x, mul_(k, U[row][m])))))
      steps?.push({ op: `R_{${i + 1}}\\leftarrow R_{${i + 1}}${minusTex(k)}R_{${row + 1}},\\quad \\ell_{${i + 1}${row + 1}}=${toLatex(k)}`, m: U.map(x => [...x]) })
    }
    row++
  }
  for (let i = 0; i < r; i++) L[i][i] = ONE
  P = P.map(x => [...x])
  return { P, L, U, swaps }
}
export const dot = (a: Expr[], b: Expr[]) => add_(ZERO, ...a.map((x, i) => mul_(conj(x), b[i])))
export const normOf = (a: Expr[]) => pow_(tidy(dot(a, a)), HALF)
/** Gram-Schmidt on a list of vectors. Dependent vectors are dropped. */
export function gramSchmidt(vs: Expr[][], normalise: boolean): { q: Expr[][]; dropped: number[] } {
  const u: Expr[][] = [], dropped: number[] = []
  vs.forEach((v, i) => {
    let w = v
    for (const q of u) { const k = div_(dot(q, v), dot(q, q)); w = w.map((x, j) => tidy(sub_(x, mul_(k, q[j])))) }
    if (w.every(isZeroExpr)) dropped.push(i)
    else u.push(w)
  })
  return { q: normalise ? u.map(w => { const n = normOf(w); return w.map(x => tidy(div_(x, n))) }) : u, dropped }
}
export function qr(a: M): { Q: M; R: M } {
  const { q, dropped } = gramSchmidt(T(a), true)
  if (dropped.length) throw new MathError('The columns are linearly dependent, so the exact QR by Gram-Schmidt does not apply. The numerical QR does.')
  const Qm = T(q)
  return { Q: Qm, R: mmul(H(Qm), a).map((r, i) => r.map((x, j) => (j < i ? ZERO : x))) }
}
export function ldl(a: M): { L: M; D: M } {
  const n = square(a, 'The LDL decomposition')
  if (!equal(a, H(a))) throw new MathError('The LDL decomposition needs a symmetric (or Hermitian) matrix')
  const L = eye(n), d: Expr[] = []
  for (let j = 0; j < n; j++) {
    d[j] = tidy(sub_(a[j][j], add_(ZERO, ...Array.from({ length: j }, (_, k) => mul_(L[j][k], conj(L[j][k]), d[k])))))
    for (let i = j + 1; i < n; i++) {
      const s = tidy(sub_(a[i][j], add_(ZERO, ...Array.from({ length: j }, (_, k) => mul_(L[i][k], conj(L[j][k]), d[k])))))
      if (isZeroExpr(d[j])) { if (!isZeroExpr(s)) throw new MathError('A zero pivot appears, so this matrix has no LDL decomposition without row exchanges'); L[i][j] = ZERO }
      else L[i][j] = tidy(div_(s, d[j]))
    }
  }
  return { L, D: map(eye(n), (x, i, j) => (i === j ? d[i] : x)) }
}
/** General solution of A X = B. */
export function solveLinear(a: M, b: M, steps?: RowStep[]): { kind: 'unique' | 'infinite' | 'none'; x?: M; null: Expr[][]; pivots: number[] } {
  if (a.length !== b.length) throw new MathError(`A has ${a.length} rows but B has ${b.length}. They must match.`, 'dimension')
  const n = a[0].length, { m, pivots } = reduce(hstack(a, b), { full: true, cols: n, steps })
  if (m.slice(pivots.length).some(r => r.slice(n).some(x => !isZeroExpr(x)))) return { kind: 'none', null: [], pivots }
  const x = zeros(n, b[0].length)
  pivots.forEach((c, i) => { x[c] = m[i].slice(n) })
  const ns = pivots.length < n ? nullspace(a) : []
  return { kind: ns.length ? 'infinite' : 'unique', x, null: ns, pivots }
}
export function cramer(a: M, b: M): { d: Expr; di: Expr[]; x: Expr[] } {
  const n = square(a, "Cramer's rule")
  if (b[0].length !== 1) throw new MathError("Cramer's rule needs a single right-hand column", 'dimension')
  const d = det(a)
  if (isZeroExpr(d)) throw new MathError("The determinant is 0, so Cramer's rule does not apply")
  const di = Array.from({ length: n }, (_, k) => det(map(a, (x, i, j) => (j === k ? b[i][0] : x))))
  return { d, di, x: di.map(v => tidy(div_(v, d))) }
}
/** Orthogonal projection matrix onto the column space. */
export function projector(a: M): M {
  const c = T(colspace(a))
  if (!c.length || !c[0]?.length) return zeros(a.length, a.length)
  return mmul(mmul(c, inverse(mmul(H(c), c))), H(c))
}
export { MINUS1, conj, toPoly }
