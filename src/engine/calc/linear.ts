import { chance } from '../random'
import { dec, type Expr, HALF, isConst, list, mat, num, type Of, ONE, ZERO } from '../ast'
import { MathError, trace } from '../errors'
import { approx } from '../evalnum'
import * as X from '../linalg/exact'
import { fromZ, toZ } from '../linalg/index'
import * as N from '../linalg/numeric'
import { D } from '../numeric'
import { add_, div_, fn_, mul_, neg_, pow_, rules } from '../simplify'
import { fromPoly } from '../algebra'
import { define, fail, items, whole } from './define'

type M = X.M
const matrix = (e: Expr, what: string): M => (e.k === 'mat' ? e.rows.map(r => [...r]) : fail(`${what} needs a matrix, such as [1, 2; 3, 4]`))
const def = (name: string, n: number | [number, number], doc: string, eg: string, rule: (...a: Expr[]) => Expr, more = {}) => define('Matrix', name, n, doc, eg, rule, more)
const on = (name: string, doc: string, eg: string, f: (a: M) => Expr) => def(name, 1, doc, eg, e => f(matrix(e, name)))
const exact = (a: M) => a.length <= 6 && a[0].length <= 6 && a.every(r => r.every(e => isConst(e) && e.k !== 'dec')), say = (t: string) => { trace.notes.add(t) }
const basis = (v: Expr[][]): Expr => (v.length ? mat(X.T(v)) : (say('Only the zero vector'), list([])))
on('eigenvectors', 'Eigenvectors as columns, in the order of the eigenvalues', 'eigenvectors([2, 1; 1, 2])', a => {
  X.square(a, 'The eigenvectors'); const ev = X.eigenvalues(a)
  if (ev) { say(`Eigenvalues of the columns: ${ev.flatMap(e => X.eigenvectors(a, e.value).map(() => e.value)).map(v => shown(v)).join(', ')}`); return mat(X.T(ev.flatMap(e => X.eigenvectors(a, e.value)))) }
  const { values, V } = N.eig(toZ(a)); say(`Eigenvalues of the columns: ${values.map(([r, i]) => `${+r.toPrecision(8)}${i ? `${i < 0 ? '-' : '+'}${+Math.abs(i).toPrecision(8)}i` : ''}`).join(', ')}`); return mat(fromZ(V))
})
const shown = (e: Expr) => { const z = approx(e, 10), r = +z.re.toNumber().toPrecision(8), i = +z.im.toNumber().toPrecision(8); return i ? `${r}${i < 0 ? '-' : '+'}${Math.abs(i)}i` : `${r}` }
on('lu', 'LU decomposition {P, L, U} with P·A = L·U', 'lu([2, 1; 4, 5])', a => { const { P, L, U } = X.plu(a); return list([mat(P), mat(L), mat(U)]) })
on('qr', 'QR decomposition {Q, R}', 'qr([3, 1; 4, 2])', a => {
  if (exact(a) && a.length >= a[0].length && a[0].length <= 3 && X.rank(a) === a[0].length) { const { Q, R } = X.qr(a); return list([mat(Q), mat(R)]) }
  const { Q, R } = N.qr(toZ(a)); return list([mat(fromZ(Q)), mat(fromZ(R))])
})
on('cholesky', 'Lower triangular L with A = L·Lᵀ', 'cholesky([4, 2; 2, 5])', a => {
  if (!exact(a)) return mat(fromZ(N.cholesky(toZ(a))))
  const { L, D: d } = X.ldl(a); if (d.some((r, i) => !approx(r[i], 15).re.gt(0))) throw new MathError('This matrix is not positive definite, so it has no Cholesky decomposition')
  return mat(X.map(L, (x, _, j) => mul_(x, pow_(d[j][j], HALF))))
})
on('svd', 'Singular value decomposition {U, Σ, V} with A = U·Σ·Vᵀ', 'svd([1, 2; 3, 4])', a => { const { U, S, V } = N.svd(toZ(a)); return list([mat(fromZ(U)), diagonal(S.map(v => dec(new D(v).toSignificantDigits(14)))), mat(fromZ(V))]) })
on('singularvalues', 'Singular values, from large to small', 'singularvalues([1, 2; 3, 4])', a => { const { S } = N.svd(toZ(a)); trace.numerical = true; return list(S.map(v => dec(new D(v).toSignificantDigits(14)))) })
on('diagonalize', '{P, D} with A = P·D·P⁻¹', 'diagonalize([2, 1; 1, 2])', a => {
  const n = X.square(a, 'Diagonalization'), ev = X.eigenvalues(a); if (!ev) return fail('The eigenvalues have no short formula. Use eigenvectors for decimals.')
  const c = ev.flatMap(e => X.eigenvectors(a, e.value).map(v => ({ v, l: e.value }))); if (c.length < n) return fail('This matrix is not diagonalizable. The Jordan form always works.')
  return list([mat(X.T(c.map(q => q.v))), diagonal(c.map(q => q.l))])
})
on('jordan', 'Jordan form {P, J} with A = P·J·P⁻¹', 'jordan([3, 1; -1, 1])', a => { const { P, J } = X.jordan(a); return list([mat(P), mat(J)]) })
on('nullspace', 'Basis of the null space, as columns', 'nullspace([1, 2; 2, 4])', a => basis(X.nullspace(a)))
on('colspace', 'Basis of the column space, as columns', 'colspace([1, 2; 2, 4])', a => basis(X.colspace(a)))
on('rowspace', 'Basis of the row space, as rows', 'rowspace([1, 2; 2, 4])', a => { const r = X.rowspace(a); return r.length ? mat(r) : basis([]) })
on('adjugate', 'Adjugate, the transposed cofactors', 'adjugate([1, 2; 3, 4])', a => mat(X.adjugate(a)))
on('cofactors', 'Matrix of cofactors', 'cofactors([1, 2; 3, 4])', a => mat(X.T(X.adjugate(a))))
on('minpoly', 'Minimal polynomial', 'minpoly([2, 0; 0, 2])', a => fromPoly(X.minpolyCoefs(a), { k: 'sym', name: 'lambda' }))
on('dim', 'Number of rows and columns', 'dim([1, 2, 3; 4, 5, 6])', a => list(X.size(a).map(n => num(n))))
on('norm1', 'Largest sum of a column, without signs', 'norm1([1, -2; 3, 4])', a => rules.max(list(X.T(a).map(r => add_(...r.map(e => fn_('abs', e)), ZERO))))!)
on('norminf', 'Largest sum of a row, without signs', 'norminf([1, -2; 3, 4])', a => rules.max(list(a.map(r => add_(...r.map(e => fn_('abs', e)), ZERO))))!)
const diagonal = (v: Expr[]): Of<'mat'> => mat(v.map((e, i) => v.map((_, j) => (i === j ? e : ZERO))))
def('diag', 1, 'Matrix with a list on its diagonal, or the diagonal of a matrix', 'diag({1, 2, 3})', e => (e.k === 'mat' && e.rows.length > 1 && e.rows[0].length > 1 ? list(e.rows.slice(0, e.rows[0].length).map((r, i) => r[i])) : diagonal(items(e, 'diag'))))
const place = (e: Expr, what: string, most: number) => whole(e, what, 1, most) - 1
def('row', 2, 'Row k of a matrix', 'row([1, 2; 3, 4], 2)', (m, k) => { const a = matrix(m, 'row'); return mat([a[place(k, 'The row', a.length)]]) })
def('col', 2, 'Column k of a matrix', 'col([1, 2; 3, 4], 2)', (m, k) => { const a = matrix(m, 'col'), j = place(k, 'The column', a[0].length); return mat(a.map(r => [r[j]])) })
def('minor', 3, 'Determinant without row r and column c', 'minor([1, 2; 3, 4], 1, 2)', (m, r, c) => { const a = matrix(m, 'minor'), n = X.square(a, 'A minor'), i = place(r, 'The row', n), j = place(c, 'The column', n); return n === 1 ? ONE : X.det(a.filter((_, p) => p !== i).map(q => q.filter((_, p) => p !== j))) })
def('submatrix', 5, 'Rows r1 to r2 and columns c1 to c2', 'submatrix([1, 2, 3; 4, 5, 6], 1, 2, 2, 3)', (m, r1, r2, c1, c2) => { const a = matrix(m, 'submatrix'), [p, q] = X.size(a), i = place(r1, 'The first row', p), j = place(r2, 'The last row', p), k = place(c1, 'The first column', q), l = place(c2, 'The last column', q); return i > j || k > l ? fail('The first place must not be after the last') : mat(a.slice(i, j + 1).map(r => r.slice(k, l + 1))) })
def('augment', 2, 'Two matrices side by side', 'augment([1, 2; 3, 4], [5; 6])', (p, q) => { const a = matrix(p, 'augment'), b = matrix(q, 'augment'); return a.length === b.length ? mat(X.hstack(a, b)) : fail('Both matrices need the same number of rows') })
def('stack', 2, 'One matrix on top of another', 'stack([1, 2], [3, 4])', (p, q) => { const a = matrix(p, 'stack'), b = matrix(q, 'stack'); return a[0].length === b[0].length ? mat([...a, ...b]) : fail('Both matrices need the same number of columns') })
const sized = (name: string, doc: string, eg: string, f: (i: number, j: number) => Expr) => def(name, [1, 2], doc, eg, (r, c = r) => { const n = whole(r, 'The number of rows', 1, 200), m = whole(c, 'The number of columns', 1, 200); return mat(Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => f(i, j)))) })
sized('zeros', 'Matrix of zeros', 'zeros(2, 3)', () => ZERO); sized('ones', 'Matrix of ones', 'ones(2, 3)', () => ONE)
sized('randmat', 'Random whole numbers from -9 to 9', 'randmat(2, 3)', () => num(Math.floor(chance() * 19) - 9)); sized('hilbert', 'Hilbert matrix with entries 1/(i + j - 1)', 'hilbert(3)', (i, j) => num(1, i + j + 1))
define('Matrix', 'rotmat', 1, 'Matrix that turns the plane by an angle', 'rotmat(pi/2)', t => mat([[fn_('cos', t), neg_(fn_('sin', t))], [fn_('sin', t), fn_('cos', t)]]), { angle: 'in' })
def('leastsquares', 2, 'Closest answer to A X = B when there is no exact one', 'leastsquares([1, 1; 1, 2; 1, 3], [1; 2; 2])', (p, q) => { const a = matrix(p, 'leastsquares'), b = matrix(q, 'leastsquares'); return a.length === b.length ? mat(X.mmul(matrix(rules.pinv(mat(a))!, 'leastsquares'), b)) : fail('Both matrices need the same number of rows') })

const V = 'Vector' as const, like = (e: Expr, v: Expr[]): Expr => (e.k === 'list' ? list(v) : e.k === 'mat' && e.rows.length === 1 ? mat([v]) : mat(v.map(x => [x])))
define(V, 'project', 2, 'Projection of u onto v', 'project([3, 4], [1, 0])', (u, v) => { const b = items(v, 'project'); return like(u, b.map(x => mul_(div_(rules.dot(v, u)!, rules.dot(v, v)!), x))) })
define(V, 'triple', 3, 'Scalar triple product u · (v × w), the volume of the box', 'triple([1, 0, 0], [0, 1, 0], [0, 0, 1])', (u, v, w) => rules.dot(u, rules.cross(v, w)!))
