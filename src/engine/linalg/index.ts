import { MathError, trace } from '../errors'
import { D } from '../numeric'
import { approx } from '../evalnum'
import { decText, symTex, toLatex, toText } from '../print'
import { factorExpr, fromPoly, isZeroExpr } from '../algebra'
import { add_, div_, fn_, identity, matMul, mul_, pow_, rules, simplify, sub_ } from '../simplify'
import { type Expr, HALF, I, MINUS1, type Of, ONE, ZERO, dec, freeSyms, intOf, isConst, isFn, isNum, isZero, list, mat, num, sym } from '../ast'
import * as X from './exact'
import * as N from './numeric'
import { Z } from './numeric'

type M = X.M
const asM = (e: Expr, what = 'This operation'): M => { if (e.k !== 'mat') throw new MathError(`${what} needs a matrix, such as [1, 2; 3, 4]`, 'type'); return e.rows.map(r => [...r]) }
const numericOnly = (a: M) => { const v = [...freeSyms(mat(a))]; if (v.length) throw new MathError(`This operation is numerical, so it needs values for ${v.join(', ')}`, 'unsupported') }
export function toZ(a: M): Z {
  numericOnly(a)
  const z = new Z(a.length, a[0].length)
  a.forEach((r, i) => r.forEach((x, j) => { const v = approx(x, 17); z.set(i, j, v.re.toNumber(), v.im.toNumber()) }))
  return z
}
const real = (x: number, scale: number) => dec(new D(Math.abs(x) < 1e-14 * scale ? 0 : x).toSignificantDigits(14))
const cx = (re: number, im: number, scale: number): Expr => {
  const a = real(re, scale), b = real(im, scale)
  return isZero(b) ? a : isZero(a) ? mul_(b, I) : add_(a, mul_(b, I))
}
/** Double-precision results, with rounding noise below 1e-14 of the largest entry removed. */
export function fromZ(z: Z): M {
  trace.numerical = true
  let s = 0
  for (let i = 0; i < z.re.length; i++) s = Math.max(s, Math.abs(z.re[i]), Math.abs(z.im[i]))
  return Array.from({ length: z.r }, (_, i) => Array.from({ length: z.c }, (_, j) => cx(z.R(i, j), z.I(i, j), s * 4)))
}
const vec = (e: Expr, what: string): Expr[] => {
  if (e.k === 'list') return [...e.a]
  const m = asM(e, what)
  if (m.length !== 1 && m[0].length !== 1) throw new MathError(`${what} needs a vector (one row or one column)`, 'dimension')
  return m.flat()
}
const like = (e: Expr, v: Expr[]): Expr => (e.k === 'list' ? list(v) : e.k === 'mat' && e.rows.length === 1 ? mat([v]) : mat(v.map(x => [x])))

function numericEigen(a: M): Expr[] {
  const { values } = N.eig(toZ(a))
  trace.numerical = true
  const s = Math.max(1e-300, ...values.map(v => Math.hypot(...v)))
  return values.sort((p, q) => q[0] - p[0] || q[1] - p[1]).map(([r, i]) => cx(r, i, s * 10))
}

rules.det = a => X.det(asM(a, 'det'))
rules.inv = a => (a.k === 'mat' ? simplify(mat(X.inverse(asM(a)))) : pow_(a, -1))
rules.transpose = a => (a.k === 'mat' ? mat(X.T(asM(a))) : a)
rules.ctranspose = a => (a.k === 'mat' ? mat(X.H(asM(a))) : fn_('conj', a))
rules.trace = a => X.trace(asM(a, 'trace'))
rules.rank = a => num(X.rank(asM(a, 'rank')))
rules.nullity = a => { const m = asM(a, 'nullity'); return num(m[0].length - X.rank(m)) }
rules.ref = a => mat(X.reduce(asM(a, 'ref'), { full: false }).m)
rules.rref = a => mat(X.rref(asM(a, 'rref')).m)
rules.identity = n => { const k = intOf(n); if (k === null || k < 1 || k > 200) throw new MathError('identity needs a whole number from 1 to 200'); return identity(k) }
rules.hadamard = (a, b) => {
  if (a.k !== 'mat' || b.k !== 'mat') return mul_(a, b)
  const p = asM(a), q = asM(b)
  if (X.size(p).join() !== X.size(q).join()) throw new MathError('The element-by-element product needs matrices of the same size', 'dimension')
  return mat(X.map(p, (x, i, j) => mul_(x, q[i][j])))
}
rules.kron = (a, b) => { const p = asM(a), q = asM(b); return mat(p.flatMap(r => q.map(s => r.flatMap(x => s.map(y => mul_(x, y)))))) }
rules.eigenvalues = a => {
  const m = asM(a, 'eigenvalues')
  X.square(m, 'The eigenvalues')
  const ev = X.eigenvalues(m)
  if (ev) return list(ev.flatMap(e => Array<Expr>(e.mult).fill(e.value)))
  trace.notes.add('No closed form of degree 1 or 2 exists, so the eigenvalues are numerical')
  return list(numericEigen(m))
}
rules.charpoly = (a, v = sym('lambda')) => X.charpoly(asM(a, 'charpoly'), v.k === 'sym' ? v.name : 'lambda')
rules.pinv = a => mat(pseudo(asM(a, 'pinv')))
function pseudo(a: M): M {
  // Exact through a rank factorisation A = C F
  const { m, pivots } = X.rref(a)
  if (!pivots.length) return X.zeros(a[0].length, a.length)
  const C = X.map(a, x => x).map(r => pivots.map(j => r[j])), F = m.slice(0, pivots.length)
  return X.mmul(X.mmul(X.H(F), X.inverse(X.mmul(F, X.H(F)))), X.mmul(X.inverse(X.mmul(X.H(C), C)), X.H(C)))
}
const viaZ = (f: (z: Z) => Z, what: string) => (a: Expr) => { const m = asM(a, what); X.square(m, what); return mat(fromZ(f(toZ(m)))) }
rules.expm = viaZ(N.expm, 'expm'); rules.logm = viaZ(N.logm, 'logm'); rules.sqrtm = viaZ(N.sqrtm, 'sqrtm')
rules.cond = a => { const c = N.cond(toZ(asM(a, 'cond'))); trace.numerical = true; if (!Number.isFinite(c)) throw new MathError('The matrix is singular, so its condition number is infinite'); return real(c, 0) }
rules.linsolve = (a, b) => {
  const r = X.solveLinear(asM(a, 'linsolve'), asM(b, 'linsolve'))
  if (r.kind === 'none') throw new MathError('This system has no solution. For the closest answer, use least squares.')
  if (r.kind === 'infinite') trace.notes.add('There are infinitely many solutions. This is the one with all free variables equal to 0.')
  return mat(r.x!)
}
rules.dot = (a, b) => { const u = vec(a, 'dot'), v = vec(b, 'dot'); if (u.length !== v.length) throw new MathError('The dot product needs vectors of the same length', 'dimension'); return X.dot(u, v) }
rules.cross = (a, b) => {
  const u = vec(a, 'cross'), v = vec(b, 'cross')
  if (u.length !== 3 || v.length !== 3) throw new MathError('The cross product needs two vectors with 3 components', 'dimension')
  return like(a, [0, 1, 2].map(i => sub_(mul_(u[(i + 1) % 3], v[(i + 2) % 3]), mul_(u[(i + 2) % 3], v[(i + 1) % 3]))))
}
rules.norm = a => (a.k === 'mat' || a.k === 'list' ? pow_(add_(ZERO, ...(a.k === 'mat' ? a.rows.flat() : a.a).map(x => pow_(fn_('abs', x), 2))), HALF) : fn_('abs', a))
rules.unit = a => { const v = vec(a, 'unit'), n = X.normOf(v); if (isZero(n)) throw new MathError('The zero vector has no direction'); return like(a, v.map(x => div_(x, n))) }
rules.angle = (a, b) => { const u = vec(a, 'angle'), v = vec(b, 'angle'), d = mul_(X.normOf(u), X.normOf(v)); if (isZero(d)) throw new MathError('The angle with the zero vector is undefined'); return fn_('acos', div_(X.dot(u, v), d)) }

// ------------------------------------------------------------- workbench

export interface Item { label: string; latex: string; text?: string; kind?: 'matrix' | 'value' }
export interface OpStep { title: string; latex: string }
export interface Check { label: string; ok: boolean; detail: string }
export interface OpResult { title: string; items: Item[]; steps: OpStep[]; checks: Check[]; notes: string[]; status: 'exact' | 'numerical'; series?: { label: string; values: number[] }; frames?: { op: string; rows: string[][]; pivot?: [number, number] }[]; bar?: number }
export interface OpInput { A: Expr; B?: Expr; k?: Expr }
export interface OpDef { id: string; label: string; group: string; needs: 'A' | 'AB' | 'Ak'; hint: string; run: (i: OpInput) => OpResult }

const item = (label: string, e: Expr): Item => ({ label, latex: toLatex(e), text: toText(e), kind: e.k === 'mat' ? 'matrix' : 'value' })
const mtx = (label: string, m: M) => item(label, mat(m))
const say = (label: string, s: string): Item => ({ label, latex: `\\text{${s}}`, text: s, kind: 'value' })
const cols = (label: string, v: Expr[][]): Item => (v.length ? { label, latex: `\\left\\{${v.map(c => toLatex(mat(c.map(x => [x])))).join(',\\;')}\\right\\}`, text: toText(mat(X.T(v))), kind: 'matrix' } : say(label, 'only the zero vector'))
const res = (title: string, items: Item[], more: Partial<OpResult> = {}): OpResult => ({ title, items, steps: [], checks: [], notes: [], status: 'exact', ...more })
const exactCheck = (label: string, a: M, b: M): Check => { const ok = X.equal(a, b); return { label, ok, detail: ok ? 'Verified exactly' : 'Not equal' } }
const zCheck = (label: string, a: Z, b: Z): Check => { const e = a.add(b, -1).fro() / (b.fro() || 1); return { label, ok: e < 1e-10, detail: `Relative error ${e === 0 ? '0' : e.toExponential(1)}` } }
const frames = (start: M, steps: X.RowStep[], bar?: number): Partial<OpResult> => ({
  steps: steps.map((s, i) => ({ title: `Step ${i + 1}`, latex: `${s.op}\\qquad ${toLatex(mat(s.m))}` })), bar,
  frames: [{ op: '\\text{Start}', rows: start.map(r => r.map(toLatex)) }, ...steps.map(s => ({ op: s.op, rows: s.m.map(r => r.map(toLatex)), pivot: s.pivot }))],
})
const numerical = (title: string, items: Item[], checks: Check[], notes: string[] = []): OpResult => res(title, items, { checks, notes, status: 'numerical' })
const allConst = (a: M) => a.every(r => r.every(isConst))
const isExactSmall = (a: M) => a.length <= 6 && allConst(a)

const BINARY = (id: string, label: string, hint: string, f: (a: Expr, b: Expr) => Expr): OpDef => ({ id, label, group: 'Arithmetic', needs: 'AB', hint, run: ({ A, B }) => res(label, [item('Result', simplify(f(A, B!)))]) })

function properties(a: M): OpResult {
  const [r, c] = X.size(a), sq = r === c, out: Item[] = [say('Size', `${r} × ${c}`)], notes: string[] = []
  const rk = X.rank(a)
  out.push(item('Rank', num(rk)), item('Nullity', num(c - rk)))
  const yes = (label: string, v: boolean | null) => out.push(say(label, v === null ? 'could not be decided' : v ? 'yes' : 'no'))
  if (sq) {
    const d = X.det(a)
    out.push(item('Determinant', d), item('Trace', X.trace(a)))
    yes('Singular', isZeroExpr(d))
    yes('Symmetric', X.equal(a, X.T(a)))
    yes('Skew-symmetric', X.equal(a, X.map(X.T(a), x => mul_(MINUS1, x))))
    yes('Hermitian', X.equal(a, X.H(a)))
    yes('Orthogonal', X.equal(X.mmul(X.T(a), a), X.eye(r)))
    yes('Unitary', X.equal(X.mmul(X.H(a), a), X.eye(r)))
    const a2 = X.mmul(a, a)
    yes('Idempotent (A² = A)', X.equal(a2, a))
    let p = a, nil = 0
    for (let k = 1; k <= r; k++) { if (p.every(row => row.every(isZeroExpr))) { nil = k; break } p = X.mmul(p, a) }
    out.push(say('Nilpotent', nil ? `yes, A^${nil} = 0` : 'no'))
    if (allConst(a)) {
      if (X.equal(a, X.H(a))) {
        const minors = Array.from({ length: r }, (_, k) => approx(X.det(a.slice(0, k + 1).map(row => row.slice(0, k + 1))), 15).re.toNumber())
        const z = N.eig(toZ(a)).values.map(v => v[0]), s = Math.max(...z.map(Math.abs), 1e-300) * 1e-12
        out.push(say('Definiteness', minors.every(m => m > 0) ? 'positive definite' : z.every(v => v >= -s) ? 'positive semidefinite' : z.every(v => v < -s) ? 'negative definite' : z.every(v => v <= s) ? 'negative semidefinite' : 'indefinite'))
      } else out.push(say('Definiteness', 'defined here only for symmetric or Hermitian matrices'))
      const ev = X.eigenvalues(a)
      if (ev) {
        out.push(item('Eigenvalues', list(ev.flatMap(e => Array<Expr>(e.mult).fill(e.value)))))
        yes('Diagonalizable', ev.every(e => X.eigenvectors(a, e.value).length === e.mult))
      } else { out.push(item('Eigenvalues', list(numericEigen(a)))); const g = X.charpolyCoefs(a); void g; yes('Diagonalizable', distinct(numericEigen(a)) ? true : null) }
    }
  }
  if (allConst(a)) {
    const z = toZ(a), { S } = N.svd(z)
    const k = S[S.length - 1] === 0 ? Infinity : S[0] / S[S.length - 1]
    out.push(item('Frobenius norm', simplify(fn_('norm', mat(a)))), item('1-norm', real(z.norm1(), 0)), item('∞-norm', real(z.normInf(), 0)), item('2-norm', real(S[0], 0)))
    out.push(Number.isFinite(k) ? item('Condition number', real(k, 0)) : say('Condition number', 'infinite'))
    if (k > 1e10 && Number.isFinite(k)) notes.push(`This matrix is ill-conditioned (condition number about ${k.toExponential(1)}). Numerical results can lose about ${Math.round(Math.log10(k))} of 16 digits; exact operations are not affected.`)
  }
  return res('Properties', out, { notes })
}
const distinct = (e: Expr[]) => { const v = e.map(x => approx(x, 15)); const s = Math.max(...v.map(z => z.abs().toNumber()), 1e-300); return v.every((a, i) => v.every((b, j) => i === j || a.sub(b).abs().toNumber() > 1e-6 * s)) }

function solveBy(method: string): OpDef['run'] {
  return ({ A, B }) => {
    const a = asM(A), b = asM(B!)
    if (a.length !== b.length) throw new MathError(`A has ${a.length} rows but B has ${b.length}. They must match.`, 'dimension')
    const start = X.hstack(a, b), n = a[0].length
    if (method === 'gauss' || method === 'gauss-jordan') {
      const steps: X.RowStep[] = [], full = method === 'gauss-jordan'
      X.reduce(start, { full, cols: n, steps })
      const r = X.solveLinear(a, b), title = full ? 'Gauss-Jordan elimination' : 'Gaussian elimination'
      if (r.kind === 'none') return res(title, [say('Solution', 'none: the system is inconsistent')], { ...frames(start, steps, n), notes: ['A row of the reduced matrix reads 0 = nonzero, so no solution exists. Least squares gives the closest answer.'] })
      const items = [say('Solutions', r.kind === 'unique' ? 'exactly one' : `infinitely many, with ${r.null.length} free parameter${r.null.length > 1 ? 's' : ''}`), mtx(r.kind === 'unique' ? 'X' : 'Particular solution', r.x!)]
      if (r.null.length) items.push(cols('Add any combination of', r.null))
      return res(title, items, { ...frames(start, steps, n), checks: [exactCheck('A·X = B', X.mmul(a, r.x!), b)] })
    }
    if (method === 'cramer') {
      const { d, di, x } = X.cramer(a, b)
      return res("Cramer's rule", [mtx('x', x.map(v => [v]))], { steps: [{ title: 'Determinant of A', latex: `\\det A=${toLatex(d)}` }, ...di.map((v, i) => ({ title: `Replace column ${i + 1} by B`, latex: `x_{${i + 1}}=\\frac{\\det A_{${i + 1}}}{\\det A}=\\frac{${toLatex(v)}}{${toLatex(d)}}=${toLatex(x[i])}` }))], checks: [exactCheck('A·x = B', X.mmul(a, x.map(v => [v])), b)] })
    }
    if (method === 'lu') {
      const { P, L, U } = X.plu(a)
      X.square(a, 'Solving by LU')
      if (X.rank(a) < n) throw new MathError('A is singular, so LU does not give a unique solution. Use Gauss-Jordan elimination instead.')
      const y = X.solveLinear(L, X.mmul(P, b)).x!, x = X.solveLinear(U, y).x!
      return res('Solve by LU', [mtx('X', x)], { steps: [{ title: 'Factor PA = LU', latex: `L=${toLatex(mat(L))},\\quad U=${toLatex(mat(U))}` }, { title: 'Forward substitution, LY = PB', latex: `Y=${toLatex(mat(y))}` }, { title: 'Back substitution, UX = Y', latex: `X=${toLatex(mat(x))}` }], checks: [exactCheck('A·X = B', X.mmul(a, x), b)] })
    }
    const za = toZ(a), zb = toZ(b)
    if (method === 'qr') {
      if (za.r < za.c) throw new MathError('The QR method needs at least as many rows as columns')
      const { Q, R } = N.qr(za, true), x = N.backSolve(R, Q.H().mul(zb)), sq = za.r === za.c
      return numerical('Solve by QR', [mtx('X', fromZ(x)), mtx('R', fromZ(R))], sq ? [zCheck('A·X = B', za.mul(x), zb)] : [], sq ? [] : ['A has more rows than columns, so this is the least-squares solution'])
    }
    if (method === 'svd') {
      const x = N.pinv(za).mul(zb), r = za.mul(x).add(zb, -1).fro()
      return numerical('Solve by SVD', [mtx('X', fromZ(x)), item('Residual ‖AX − B‖', real(r, zb.fro()))], [], [r > 1e-9 * (zb.fro() || 1) ? 'No exact solution exists. This is the least-squares solution with the smallest norm.' : 'This is the solution with the smallest norm.'])
    }
    if (zb.c !== 1 || za.r !== za.c || !za.isReal() || !zb.isReal()) throw new MathError('Iterative methods here need a real square A and a single right-hand column')
    const rows = Array.from({ length: za.r }, (_, i) => Array.from({ length: za.c }, (_, j) => za.R(i, j))), it = N.iterate(method as 'jacobi', rows, Array.from(zb.re))
    const label = { jacobi: 'Jacobi iteration', 'gauss-seidel': 'Gauss-Seidel iteration', cg: 'Conjugate gradients' }[method]!
    if (!it.converged) return numerical(label, [say('Result', 'did not converge')], [{ label: 'Converged', ok: false, detail: `Residual ${it.residuals[it.residuals.length - 1].toExponential(1)} after ${it.residuals.length - 1} steps` }], ['Jacobi and Gauss-Seidel are guaranteed to converge when A is strictly diagonally dominant'])
    const x = it.x[it.x.length - 1]
    return { ...numerical(label, [mtx('x', x.map(v => [real(v, 1)])), item('Iterations', num(it.residuals.length - 1))], [{ label: 'Converged', ok: true, detail: `Relative residual ${it.residuals[it.residuals.length - 1].toExponential(1)}` }]), series: { label: 'Relative residual', values: it.residuals } }
  }
}

export const OPS: OpDef[] = [
  BINARY('add', 'A + B', 'Sum', (a, b) => add_(a, b)), BINARY('sub', 'A − B', 'Difference', (a, b) => sub_(a, b)),
  BINARY('mul', 'A · B', 'Matrix product', (a, b) => { asM(b); return matMul(a as Of<'mat'>, b as Of<'mat'>) }),
  BINARY('hadamard', 'A ⊙ B', 'Element-by-element (Hadamard) product', (a, b) => fn_('hadamard', a, b)), BINARY('kron', 'A ⊗ B', 'Kronecker product', (a, b) => fn_('kron', a, b)),
  { id: 'scale', label: 'k · A', group: 'Arithmetic', needs: 'Ak', hint: 'Scalar multiple', run: ({ A, k }) => res('Scalar multiple', [item('Result', mul_(k!, A))]) },
  { id: 'power', label: 'Aᵏ', group: 'Arithmetic', needs: 'Ak', hint: 'Matrix power, with k a whole number', run: ({ A, k }) => res('Matrix power', [item('Result', pow_(A, k!))]) },
  { id: 'transpose', label: 'Transpose', group: 'Arithmetic', needs: 'A', hint: 'Rows become columns', run: ({ A }) => res('Transpose', [item('Aᵀ', fn_('transpose', A))]) },
  { id: 'ctranspose', label: 'Conjugate transpose', group: 'Arithmetic', needs: 'A', hint: 'Transpose with complex conjugates', run: ({ A }) => res('Conjugate transpose', [item('A*', fn_('ctranspose', A))]) },

  { id: 'det', label: 'Determinant', group: 'Properties', needs: 'A', hint: 'With row-reduction steps', run: ({ A }) => {
    const a = asM(A), steps: X.RowStep[] = [], d = X.det(a, steps)
    return res('Determinant', [item('det A', d)], { ...frames(a, steps), notes: steps.length ? ['Each row exchange changes the sign. The determinant is the product of the diagonal of the last matrix, times that sign.'] : [] })
  } },
  { id: 'inverse', label: 'Inverse', group: 'Properties', needs: 'A', hint: 'By Gauss-Jordan elimination on [A | I]', run: ({ A }) => {
    const a = asM(A), steps: X.RowStep[] = [], r = X.inverse(a, steps)
    return res('Inverse', [mtx('A⁻¹', r)], { ...(steps.length ? frames(X.hstack(a, X.eye(a.length)), steps, a.length) : {}), checks: [exactCheck('A·A⁻¹ = I', X.mmul(a, r), X.eye(a.length))] })
  } },
  { id: 'pinv', label: 'Pseudoinverse', group: 'Properties', needs: 'A', hint: 'Moore-Penrose inverse; exists for every matrix', run: ({ A }) => { const a = asM(A), p = pseudo(a); return res('Pseudoinverse', [mtx('A⁺', p)], { checks: [exactCheck('A·A⁺·A = A', X.mmul(X.mmul(a, p), a), a), exactCheck('A⁺·A·A⁺ = A⁺', X.mmul(X.mmul(p, a), p), p)] }) } },
  { id: 'properties', label: 'All properties', group: 'Properties', needs: 'A', hint: 'Rank, norms, symmetry, definiteness and more', run: ({ A }) => properties(asM(A)) },
  { id: 'rref', label: 'Reduced row echelon form', group: 'Properties', needs: 'A', hint: 'With every row operation', run: ({ A }) => { const a = asM(A), steps: X.RowStep[] = [], r = X.rref(a, steps); return res('Reduced row echelon form', [mtx('RREF', r.m), item('Rank', num(r.pivots.length))], frames(a, steps)) } },
  { id: 'ref', label: 'Row echelon form', group: 'Properties', needs: 'A', hint: 'Elimination below the pivots only', run: ({ A }) => { const a = asM(A), steps: X.RowStep[] = [], r = X.reduce(a, { full: false, steps }); return res('Row echelon form', [mtx('REF', r.m), item('Rank', num(r.pivots.length))], frames(a, steps)) } },

  { id: 'eigen', label: 'Eigenvalues and eigenvectors', group: 'Eigen', needs: 'A', hint: 'Exact when a closed form exists', run: ({ A }) => {
    const a = asM(A)
    X.square(a, 'The eigenvalues')
    const cp = X.charpoly(a), ev = X.eigenvalues(a), steps: OpStep[] = [{ title: 'Characteristic polynomial', latex: `\\det(\\lambda I-A)=${toLatex(cp)}${allConst(a) ? `=${toLatex(factorExpr(cp))}` : ''}` }]
    if (ev) {
      const items: Item[] = [], checks: Check[] = []
      ev.forEach(({ value, mult }, i) => {
        const vs = X.eigenvectors(a, value)
        items.push(item(`λ${sub(i + 1)}${mult > 1 ? ` (multiplicity ${mult})` : ''}`, value), cols(`Eigenvectors for λ${sub(i + 1)}`, vs))
        steps.push({ title: `Solve (A − λ${sub(i + 1)}I)v = 0`, latex: `${toLatex(mat(X.rref(X.map(a, (x, r, c) => (r === c ? sub_(x, value) : x))).m))}\\,v=0` })
        vs.forEach(v => checks.push(exactCheck(`A·v = λ${sub(i + 1)}·v`, X.mmul(a, v.map(x => [x])), v.map(x => [mul_(value, x)]))))
      })
      return res('Eigenvalues and eigenvectors', items, { steps, checks })
    }
    const z = toZ(a), { values, V, defective } = N.eig(z), D0 = new Z(z.r, z.r)
    values.forEach((v, i) => D0.set(i, i, v[0], v[1]))
    return { ...numerical('Eigenvalues and eigenvectors', [item('Eigenvalues', list(values.map(v => cx(v[0], v[1], z.fro())))), mtx('Eigenvectors (columns)', fromZ(V))], [zCheck('A·V = V·Λ', z.mul(V), V.mul(D0))], ['The characteristic polynomial has a factor of degree 3 or more, so these are numerical', ...(defective ? ['The eigenvectors are nearly dependent. The matrix may not be diagonalizable.'] : [])]), steps }
  } },
  { id: 'charpoly', label: 'Characteristic polynomial', group: 'Eigen', needs: 'A', hint: 'det(λI − A), also factored', run: ({ A }) => { const a = asM(A), p = X.charpoly(a); return res('Characteristic polynomial', [item('p(λ)', p), ...(allConst(a) ? [item('Factored', factorExpr(p))] : [])], { checks: a.length <= 6 ? [exactCheck('p(A) = 0 (Cayley-Hamilton)', polyAt(X.charpolyCoefs(a), a), X.zeros(a.length, a.length))] : [] }) } },
  { id: 'minpoly', label: 'Minimal polynomial', group: 'Eigen', needs: 'A', hint: 'Lowest-degree polynomial with m(A) = 0', run: ({ A }) => { const a = asM(A), c = X.minpolyCoefs(a), p = fromPoly(c, sym('lambda')); return res('Minimal polynomial', [item('m(λ)', p), ...(allConst(a) ? [item('Factored', factorExpr(p))] : [])], { checks: [exactCheck('m(A) = 0', polyAt(c, a), X.zeros(a.length, a.length))] }) } },

  { id: 'plu', label: 'LU (with pivoting)', group: 'Decompositions', needs: 'A', hint: 'PA = LU', run: ({ A }) => { const a = asM(A), steps: X.RowStep[] = [], { P, L, U, swaps } = X.plu(a, steps); return res('LU decomposition', [...(swaps ? [mtx('P', P)] : []), mtx('L', L), mtx('U', U)], { ...frames(a, steps), notes: [swaps ? 'Row exchanges were needed, so the form is PA = LU' : 'No row exchange was needed, so P is the identity and A = LU'], checks: [exactCheck(swaps ? 'P·A = L·U' : 'A = L·U', X.mmul(L, U), X.mmul(P, a))] }) } },
  { id: 'qr', label: 'QR', group: 'Decompositions', needs: 'A', hint: 'Orthonormal Q, upper triangular R', run: ({ A }) => {
    const a = asM(A)
    if (isExactSmall(a) && a.length >= a[0].length && X.rank(a) === a[0].length && a[0].length <= 3) { const { Q, R } = X.qr(a); return res('QR decomposition', [mtx('Q', Q), mtx('R', R)], { notes: ['Exact, by the Gram-Schmidt process'], checks: [exactCheck('A = Q·R', X.mmul(Q, R), a), exactCheck('Q*·Q = I', X.mmul(X.H(Q), Q), X.eye(a[0].length))] }) }
    const z = toZ(a), { Q, R } = N.qr(z)
    return numerical('QR decomposition', [mtx('Q', fromZ(Q)), mtx('R', fromZ(R))], [zCheck('A = Q·R', Q.mul(R), z), zCheck('Q*·Q = I', Q.H().mul(Q), Z.eye(z.r))], ['By Householder reflections'])
  } },
  { id: 'cholesky', label: 'Cholesky', group: 'Decompositions', needs: 'A', hint: 'A = LL* for positive definite A', run: ({ A }) => {
    const a = asM(A)
    if (isExactSmall(a)) {
      const { L, D: d } = X.ldl(a), diag = d.map((r, i) => r[i])
      if (diag.some(x => !approx(x, 15).re.gt(0))) throw new MathError('This matrix is not positive definite, so it has no Cholesky decomposition')
      const G = X.map(L, (x, _, j) => mul_(x, pow_(diag[j], HALF)))
      return res('Cholesky decomposition', [mtx('L', G)], { checks: [exactCheck('A = L·L*', X.mmul(G, X.H(G)), a)] })
    }
    const z = toZ(a), L = N.cholesky(z)
    return numerical('Cholesky decomposition', [mtx('L', fromZ(L))], [zCheck('A = L·L*', L.mul(L.H()), z)])
  } },
  { id: 'ldl', label: 'LDL', group: 'Decompositions', needs: 'A', hint: 'A = LDL* for symmetric A', run: ({ A }) => { const a = asM(A), { L, D: d } = X.ldl(a); return res('LDL decomposition', [mtx('L', L), mtx('D', d)], { checks: [exactCheck('A = L·D·L*', X.mmul(X.mmul(L, d), X.H(L)), a)] }) } },
  { id: 'eigdecomp', label: 'Diagonalization', group: 'Decompositions', needs: 'A', hint: 'A = PDP⁻¹', run: ({ A }) => {
    const a = asM(A), n = X.square(a, 'Diagonalization'), ev = X.eigenvalues(a)
    if (ev) {
      const vs = ev.map(e => ({ e, v: X.eigenvectors(a, e.value) }))
      const short = vs.find(o => o.v.length < o.e.mult)
      if (short) throw new MathError(`This matrix is not diagonalizable: the eigenvalue ${toText(short.e.value)} has multiplicity ${short.e.mult} but only ${short.v.length} independent eigenvector${short.v.length > 1 ? 's' : ''}. The Jordan form always works.`)
      const P = X.T(vs.flatMap(o => o.v)), d = vs.flatMap(o => o.v.map(() => o.e.value)), Dm = X.map(X.eye(n), (x, i, j) => (i === j ? d[i] : x))
      return res('Diagonalization', [mtx('P', P), mtx('D', Dm)], { checks: [exactCheck('A·P = P·D', X.mmul(a, P), X.mmul(P, Dm))] })
    }
    const z = toZ(a), { values, V, defective } = N.eig(z), Dm = new Z(n, n)
    values.forEach((v, i) => Dm.set(i, i, v[0], v[1]))
    if (defective) throw new MathError('The eigenvectors are numerically dependent, so a reliable diagonalization is not available')
    return numerical('Diagonalization', [mtx('P', fromZ(V)), mtx('D', fromZ(Dm))], [zCheck('A·P = P·D', z.mul(V), V.mul(Dm))])
  } },
  { id: 'jordan', label: 'Jordan form', group: 'Decompositions', needs: 'A', hint: 'A = PJP⁻¹, from exact eigenvalues', run: ({ A }) => { const a = asM(A), { P, J } = X.jordan(a); return res('Jordan form', [mtx('J', J), mtx('P', P)], { checks: [exactCheck('A·P = P·J', X.mmul(a, P), X.mmul(P, J)), { label: 'P is invertible', ok: X.rank(P) === a.length, detail: `Rank ${X.rank(P)}` }] }) } },
  { id: 'svd', label: 'Singular values (SVD)', group: 'Decompositions', needs: 'A', hint: 'A = UΣV*', run: ({ A }) => { const z = toZ(asM(A)), { U, S, V } = N.svd(z); return numerical('Singular value decomposition', [mtx('U', fromZ(U)), mtx('Σ', fromZ(Z.diag(S))), mtx('V', fromZ(V))], [zCheck('A = U·Σ·V*', U.mul(Z.diag(S)).mul(V.H()), z), zCheck('V*·V = I', V.H().mul(V), Z.eye(V.c))], ['Thin form, by one-sided Jacobi rotations']) } },
  { id: 'schur', label: 'Schur', group: 'Decompositions', needs: 'A', hint: 'A = QTQ*, T upper triangular', run: ({ A }) => { const z = toZ(asM(A)), { Q, T } = N.schur(z); return numerical('Schur decomposition', [mtx('Q', fromZ(Q)), mtx('T', fromZ(T))], [zCheck('A = Q·T·Q*', Q.mul(T).mul(Q.H()), z), zCheck('Q*·Q = I', Q.H().mul(Q), Z.eye(z.r))], ['Complex Schur form: complex eigenvalues appear on the diagonal']) } },
  { id: 'hessenberg', label: 'Hessenberg', group: 'Decompositions', needs: 'A', hint: 'A = QHQ*, zeros below the first subdiagonal', run: ({ A }) => { const a = asM(A); X.square(a, 'The Hessenberg form'); const z = toZ(a), { Q, H } = N.hessenberg(z); return numerical('Hessenberg form', [mtx('Q', fromZ(Q)), mtx('H', fromZ(H))], [zCheck('A = Q·H·Q*', Q.mul(H).mul(Q.H()), z)]) } },
  { id: 'polar', label: 'Polar', group: 'Decompositions', needs: 'A', hint: 'A = UP, a rotation and a stretch', run: ({ A }) => { const z = toZ(asM(A)), { U, P } = N.polar(z); return numerical('Polar decomposition', [mtx('U', fromZ(U)), mtx('P', fromZ(P))], [zCheck('A = U·P', U.mul(P), z), zCheck('U*·U = I', U.H().mul(U), Z.eye(z.r))]) } },

  { id: 'expm', label: 'Exponential eᴬ', group: 'Functions', needs: 'A', hint: 'Scaling and squaring', run: ({ A }) => res('Matrix exponential', [item('exp A', fn_('expm', A))], { status: 'numerical' }) },
  { id: 'logm', label: 'Logarithm', group: 'Functions', needs: 'A', hint: 'Principal logarithm', run: ({ A }) => { const z = toZ(asM(A)), L = N.logm(z); return numerical('Matrix logarithm', [mtx('log A', fromZ(L))], [zCheck('exp(log A) = A', N.expm(L), z)]) } },
  { id: 'sqrtm', label: 'Square root', group: 'Functions', needs: 'A', hint: 'Principal square root', run: ({ A }) => { const z = toZ(asM(A)), S = N.sqrtm(z); return numerical('Matrix square root', [mtx('√A', fromZ(S))], [zCheck('S·S = A', S.mul(S), z)]) } },

  { id: 'gauss-jordan', label: 'Gauss-Jordan', group: 'Solve AX = B', needs: 'AB', hint: 'Exact, with steps. Finds all solutions.', run: solveBy('gauss-jordan') },
  { id: 'gauss', label: 'Gaussian elimination', group: 'Solve AX = B', needs: 'AB', hint: 'Exact, with steps', run: solveBy('gauss') },
  { id: 'solve-lu', label: 'LU', group: 'Solve AX = B', needs: 'AB', hint: 'Factor once, then substitute', run: solveBy('lu') },
  { id: 'cramer', label: "Cramer's rule", group: 'Solve AX = B', needs: 'AB', hint: 'Ratios of determinants', run: solveBy('cramer') },
  { id: 'solve-qr', label: 'QR', group: 'Solve AX = B', needs: 'AB', hint: 'Numerical; least squares for tall A', run: solveBy('qr') },
  { id: 'solve-svd', label: 'SVD', group: 'Solve AX = B', needs: 'AB', hint: 'Numerical; works for any A', run: solveBy('svd') },
  { id: 'jacobi', label: 'Jacobi', group: 'Solve AX = B', needs: 'AB', hint: 'Iterative, with a convergence chart', run: solveBy('jacobi') },
  { id: 'gauss-seidel', label: 'Gauss-Seidel', group: 'Solve AX = B', needs: 'AB', hint: 'Iterative, with a convergence chart', run: solveBy('gauss-seidel') },
  { id: 'cg', label: 'Conjugate gradients', group: 'Solve AX = B', needs: 'AB', hint: 'Iterative, for positive definite A', run: solveBy('cg') },
  { id: 'lsq', label: 'Least squares', group: 'Solve AX = B', needs: 'AB', hint: 'Exact, by the normal equations', run: ({ A, B }) => {
    const a = asM(A), b = asM(B!)
    if (a.length !== b.length) throw new MathError('A and B need the same number of rows', 'dimension')
    const x = X.mmul(pseudo(a), b), r = X.madd(b, X.mmul(a, x), MINUS1)
    return res('Least squares', [mtx('x̂', x), mtx('Residual b − Ax̂', r), item('Residual length', simplify(fn_('norm', mat(r))))], { steps: [{ title: 'Normal equations', latex: `A^{*}A\\,\\hat x=A^{*}b:\\quad ${toLatex(mat(X.mmul(X.H(a), a)))}\\hat x=${toLatex(mat(X.mmul(X.H(a), b)))}` }], checks: [exactCheck('A*·(b − Ax̂) = 0', X.mmul(X.H(a), r), X.zeros(a[0].length, b[0].length))] })
  } },

  { id: 'spaces', label: 'Four fundamental subspaces', group: 'Vector spaces', needs: 'A', hint: 'Bases and dimensions', run: ({ A }) => { const a = asM(A), r = X.rank(a), [m, n] = X.size(a); return res('Fundamental subspaces', [cols(`Column space (dimension ${r})`, X.colspace(a)), cols(`Row space (dimension ${r})`, X.rowspace(a)), cols(`Null space (dimension ${n - r})`, X.nullspace(a)), cols(`Left null space (dimension ${m - r})`, X.nullspace(X.T(a)))], { notes: ['The row space and the null space are orthogonal complements, and so are the column space and the left null space (for real matrices)'] }) } },
  { id: 'independence', label: 'Linear independence', group: 'Vector spaces', needs: 'A', hint: 'Are the columns independent?', run: ({ A }) => { const a = asM(A), r = X.rref(a), n = a[0].length, ns = X.nullspace(a), ind = r.pivots.length === n; return res('Linear independence of the columns', [say('Columns are', ind ? 'linearly independent' : 'linearly dependent'), cols('Basis of the span', X.colspace(a)), ...(ind ? [] : [cols('Coefficients that give 0', ns)])]) } },
  { id: 'gram-schmidt', label: 'Gram-Schmidt', group: 'Vector spaces', needs: 'A', hint: 'Orthogonalize the columns', run: ({ A }) => { const a = asM(A), v = X.T(a), u = X.gramSchmidt(v, false), q = X.gramSchmidt(v, true); return res('Gram-Schmidt', [cols('Orthogonal basis', u.q), cols('Orthonormal basis', q.q)], { notes: u.dropped.length ? [`Column ${u.dropped.map(i => i + 1).join(', ')} depends on the columns before it and was left out`] : [], steps: u.q.map((w, i) => ({ title: `u${sub(i + 1)}`, latex: `u_{${i + 1}}=v_{${i + 1}}${i ? `-\\sum_{j<${i + 1}}\\frac{\\langle u_j,v_{${i + 1}}\\rangle}{\\langle u_j,u_j\\rangle}u_j` : ''}=${toLatex(mat(w.map(x => [x])))}` })), checks: [exactCheck('Q*·Q = I', X.mmul(X.H(X.T(q.q)), X.T(q.q)), X.eye(q.q.length))] }) } },
  { id: 'projection', label: 'Projection', group: 'Vector spaces', needs: 'AB', hint: 'Project B onto the column space of A', run: ({ A, B }) => { const a = asM(A), b = asM(B!), P = X.projector(a), p = X.mmul(P, b); return res('Orthogonal projection', [mtx('Projection of B', p), mtx('Part orthogonal to it', X.madd(b, p, MINUS1)), mtx('Projection matrix P', P)], { checks: [exactCheck('P² = P', X.mmul(P, P), P), exactCheck('A*·(B − PB) = 0', X.mmul(X.H(a), X.madd(b, p, MINUS1)), X.zeros(a[0].length, b[0].length))] }) } },
  { id: 'basis', label: 'Change of basis', group: 'Vector spaces', needs: 'AB', hint: 'Columns of A and B are the old and new bases', run: ({ A, B }) => { const a = asM(A), b = asM(B!), Pm = X.mmul(X.inverse(b), a); return res('Change of basis', [mtx('From basis A to basis B', Pm), mtx('From basis B to basis A', X.inverse(Pm))], { notes: ['Coordinates change by [v]_B = B⁻¹A [v]_A'], checks: [exactCheck('B·P = A', X.mmul(b, Pm), a)] }) } },
  { id: 'similar', label: 'Transformation in basis B', group: 'Vector spaces', needs: 'AB', hint: 'B⁻¹AB', run: ({ A, B }) => { const a = asM(A), b = asM(B!); return res('The map A in the basis B', [mtx('B⁻¹·A·B', X.mmul(X.mmul(X.inverse(b), a), b))]) } },
]
const sub = (n: number) => String(n).replace(/\d/g, d => '₀₁₂₃₄₅₆₇₈₉'[+d])
const polyAt = (c: Expr[], a: M): M => c.reduceRight<M>((s, k) => X.map(X.mmul(s, a), (x, i, j) => (i === j ? add_(x, k) : x)), X.zeros(a.length, a.length))

export function runOp(id: string, input: OpInput): OpResult {
  const op = OPS.find(o => o.id === id)
  if (!op) throw new MathError(`Unknown matrix operation ${id}`)
  asM(input.A)
  if (op.needs === 'AB') asM(input.B ?? ZERO, op.label)
  trace.reset()
  const r = op.run(input)
  if (trace.numerical) r.status = 'numerical'
  r.notes.push(...trace.notes)
  return r
}

export type Generator = 'identity' | 'zeros' | 'ones' | 'diagonal' | 'symmetric' | 'upper' | 'lower' | 'sparse' | 'random' | 'hilbert' | 'vandermonde' | 'rotation'
export function generate(kind: Generator, r: number, c: number, rand: () => number = Math.random): string[][] {
  const int = () => Math.floor(rand() * 19) - 9
  const f = (g: (i: number, j: number) => string | number) => Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => String(g(i, j))))
  switch (kind) {
    case 'identity': return f((i, j) => +(i === j))
    case 'zeros': return f(() => 0)
    case 'ones': return f(() => 1)
    case 'diagonal': return f((i, j) => (i === j ? int() || 1 : 0))
    case 'upper': return f((i, j) => (j >= i ? int() : 0))
    case 'lower': return f((i, j) => (j <= i ? int() : 0))
    case 'random': return f(int)
    case 'sparse': return f(() => (rand() < 0.2 ? int() || 1 : 0))
    case 'hilbert': return f((i, j) => `1/${i + j + 1}`)
    case 'vandermonde': return f((i, j) => (i + 1) ** j)
    case 'rotation': return f((i, j) => (i > 1 || j > 1 ? +(i === j) : i === j ? 'cos(theta)' : i ? 'sin(theta)' : '-sin(theta)'))
    case 'symmetric': { const m = f(int); return m.map((row, i) => row.map((x, j) => (j < i && m[j]?.[i] !== undefined ? m[j][i] : x))) }
  }
}
export { decText, symTex, isFn, isNum, ONE }
