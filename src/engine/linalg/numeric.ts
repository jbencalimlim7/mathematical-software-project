import { MathError } from '../errors'

/** Dense complex matrix in double precision. One code path covers real and complex input. */
export class Z {
  re: Float64Array
  im: Float64Array
  constructor(readonly r: number, readonly c: number) { this.re = new Float64Array(r * c); this.im = new Float64Array(r * c) }
  static from(re: number[][], im?: number[][]) { const m = new Z(re.length, re[0].length); re.forEach((row, i) => row.forEach((x, j) => m.set(i, j, x, im?.[i][j] ?? 0))); return m }
  static eye(n: number) { const m = new Z(n, n); for (let i = 0; i < n; i++) m.re[i * n + i] = 1; return m }
  static diag(d: ArrayLike<number>, r = d.length, c = d.length) { const m = new Z(r, c); for (let i = 0; i < Math.min(r, c, d.length); i++) m.re[i * c + i] = d[i]; return m }
  set(i: number, j: number, x: number, y = 0) { this.re[i * this.c + j] = x; this.im[i * this.c + j] = y }
  R(i: number, j: number) { return this.re[i * this.c + j] }
  I(i: number, j: number) { return this.im[i * this.c + j] }
  abs(i: number, j: number) { return Math.hypot(this.R(i, j), this.I(i, j)) }
  copy() { const m = new Z(this.r, this.c); m.re.set(this.re); m.im.set(this.im); return m }
  H() { const m = new Z(this.c, this.r); for (let i = 0; i < this.r; i++) for (let j = 0; j < this.c; j++) m.set(j, i, this.R(i, j), -this.I(i, j)); return m }
  isReal(tol = 0) { return this.im.every(x => Math.abs(x) <= tol) }
  mul(b: Z) {
    if (this.c !== b.r) throw new MathError('The matrix sizes do not fit', 'dimension')
    const m = new Z(this.r, b.c)
    for (let i = 0; i < this.r; i++) for (let k = 0; k < this.c; k++) {
      const x = this.R(i, k), y = this.I(i, k)
      if (x === 0 && y === 0) continue
      for (let j = 0; j < b.c; j++) { const p = k * b.c + j, q = i * b.c + j; m.re[q] += x * b.re[p] - y * b.im[p]; m.im[q] += x * b.im[p] + y * b.re[p] }
    }
    return m
  }
  add(b: Z, s = 1) { const m = this.copy(); for (let i = 0; i < m.re.length; i++) { m.re[i] += s * b.re[i]; m.im[i] += s * b.im[i] } return m }
  scale(x: number, y = 0) { const m = new Z(this.r, this.c); for (let i = 0; i < m.re.length; i++) { m.re[i] = this.re[i] * x - this.im[i] * y; m.im[i] = this.re[i] * y + this.im[i] * x } return m }
  fro() { let s = 0; for (let i = 0; i < this.re.length; i++) s = Math.hypot(s, this.re[i], this.im[i]); return s }
  norm1() { let m = 0; for (let j = 0; j < this.c; j++) { let s = 0; for (let i = 0; i < this.r; i++) s += this.abs(i, j); m = Math.max(m, s) } return m }
  normInf() { let m = 0; for (let i = 0; i < this.r; i++) { let s = 0; for (let j = 0; j < this.c; j++) s += this.abs(i, j); m = Math.max(m, s) } return m }
  cols(a: number, b: number) { const m = new Z(this.r, b - a); for (let i = 0; i < this.r; i++) for (let j = a; j < b; j++) m.set(i, j - a, this.R(i, j), this.I(i, j)); return m }
}
type Cx = [number, number]
export const cdiv = (a: Cx, b: Cx): Cx => { const m = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / m, (a[1] * b[0] - a[0] * b[1]) / m] }
export const cmul = (a: Cx, b: Cx): Cx => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]
export const csqrt = (a: Cx): Cx => { const m = Math.hypot(a[0], a[1]), p = Math.sqrt((m + Math.abs(a[0])) / 2); if (p === 0) return [0, 0]; const q = a[1] / (2 * p); return a[0] >= 0 ? [p, q] : [Math.abs(q), a[1] < 0 ? -p : p] }
const EPS = 2.220446049250313e-16

/** Householder vector for column k below row k0; applies I - 2vv* to m (left) and q (right). */
function house(m: Z, q: Z | null, k0: number, k: number, similarity: boolean) {
  let s = 0
  for (let i = k0; i < m.r; i++) s = Math.hypot(s, m.abs(i, k))
  let below = 0
  for (let i = k0 + 1; i < m.r; i++) below = Math.hypot(below, m.abs(i, k))
  if (below === 0) return
  const a = m.abs(k0, k), ph: Cx = a === 0 ? [1, 0] : [m.R(k0, k) / a, m.I(k0, k) / a]
  const v = new Z(m.r, 1)
  for (let i = k0; i < m.r; i++) v.set(i, 0, m.R(i, k), m.I(i, k))
  v.re[k0] += ph[0] * s; v.im[k0] += ph[1] * s
  const n = v.fro()
  for (let i = k0; i < m.r; i++) { v.re[i] /= n; v.im[i] /= n }
  const left = (x: Z) => { for (let j = 0; j < x.c; j++) { let a = 0, b = 0; for (let i = k0; i < x.r; i++) { a += v.re[i] * x.R(i, j) + v.im[i] * x.I(i, j); b += v.re[i] * x.I(i, j) - v.im[i] * x.R(i, j) } for (let i = k0; i < x.r; i++) { const p = i * x.c + j; x.re[p] -= 2 * (v.re[i] * a - v.im[i] * b); x.im[p] -= 2 * (v.re[i] * b + v.im[i] * a) } } }
  const right = (x: Z) => { for (let i = 0; i < x.r; i++) { let a = 0, b = 0; for (let j = k0; j < x.c; j++) { a += x.R(i, j) * v.re[j] - x.I(i, j) * v.im[j]; b += x.R(i, j) * v.im[j] + x.I(i, j) * v.re[j] } for (let j = k0; j < x.c; j++) { const p = i * x.c + j; x.re[p] -= 2 * (a * v.re[j] + b * v.im[j]); x.im[p] -= 2 * (b * v.re[j] - a * v.im[j]) } } }
  left(m)
  if (similarity) right(m)
  if (q) right(q)
  for (let i = k0 + 1; i < m.r; i++) m.set(i, k, 0)
}
/** A = Q R by Householder reflections, with a non-negative real diagonal in R. */
export function qr(a: Z, thin = false): { Q: Z; R: Z } {
  let R = a.copy(), Q = Z.eye(a.r)
  for (let k = 0; k < Math.min(a.r - 1, a.c); k++) house(R, Q, k, k, false)
  for (let i = 0; i < Math.min(a.r, a.c); i++) {
    const m = R.abs(i, i)
    if (m === 0) continue
    const p: Cx = [R.R(i, i) / m, R.I(i, i) / m]
    for (let j = 0; j < R.c; j++) { const z = cmul([R.R(i, j), R.I(i, j)], [p[0], -p[1]]); R.set(i, j, z[0], z[1]) }
    for (let j = 0; j < Q.r; j++) { const z = cmul([Q.R(j, i), Q.I(j, i)], p); Q.set(j, i, z[0], z[1]) }
    R.im[i * R.c + i] = 0
  }
  if (thin && a.r > a.c) { Q = Q.cols(0, a.c); const S = new Z(a.c, a.c); for (let i = 0; i < a.c; i++) for (let j = 0; j < a.c; j++) S.set(i, j, R.R(i, j), R.I(i, j)); R = S }
  return { Q, R }
}
export function hessenberg(a: Z): { Q: Z; H: Z } {
  const m = a.copy(), q = Z.eye(a.r)
  for (let k = 0; k < a.r - 2; k++) house(m, q, k + 1, k, true)
  return { Q: q, H: m }
}
/** Complex Schur form A = Q T Q*, by shifted QR on the Hessenberg form. */
export function schur(a: Z): { Q: Z; T: Z } {
  if (a.r !== a.c) throw new MathError('This needs a square matrix', 'dimension')
  const n = a.r, { Q, H: t } = hessenberg(a), scale = a.fro() || 1
  let hi = n - 1, it = 0
  while (hi > 0) {
    let l = hi
    while (l > 0) { const s = t.abs(l - 1, l - 1) + t.abs(l, l); if (t.abs(l, l - 1) <= EPS * (s || scale)) { t.set(l, l - 1, 0); break } l-- }
    if (l === hi) { hi--; it = 0; continue }
    if (++it > 300) throw new MathError('The eigenvalue iteration did not converge', 'limit')
    // Wilkinson shift, with an exceptional shift now and then
    let sh: Cx
    if (it % 11 === 10) sh = [t.R(hi, hi) + t.abs(hi, hi - 1), t.I(hi, hi)]
    else {
      const A: Cx = [t.R(hi - 1, hi - 1), t.I(hi - 1, hi - 1)], B: Cx = [t.R(hi - 1, hi), t.I(hi - 1, hi)], C: Cx = [t.R(hi, hi - 1), t.I(hi, hi - 1)], D: Cx = [t.R(hi, hi), t.I(hi, hi)]
      const d: Cx = [(A[0] - D[0]) / 2, (A[1] - D[1]) / 2], bc = cmul(B, C), dd = cmul(d, d), s = csqrt([dd[0] + bc[0], dd[1] + bc[1]])
      const p: Cx = [d[0] + s[0], d[1] + s[1]], q: Cx = [d[0] - s[0], d[1] - s[1]], w = Math.hypot(...p) > Math.hypot(...q) ? p : q
      sh = Math.hypot(...w) === 0 ? D : ((x: Cx): Cx => [D[0] - x[0], D[1] - x[1]])(cdiv(bc, w))
    }
    for (let i = l; i <= hi; i++) { t.re[i * n + i] -= sh[0]; t.im[i * n + i] -= sh[1] }
    const rot: { c: number; s: Cx }[] = []
    for (let k = l; k < hi; k++) {
      const x: Cx = [t.R(k, k), t.I(k, k)], y: Cx = [t.R(k + 1, k), t.I(k + 1, k)], ax = Math.hypot(...x), r = Math.hypot(ax, y[0], y[1])
      const c = r === 0 ? 1 : ax / r, ph: Cx = ax === 0 ? [1, 0] : [x[0] / ax, x[1] / ax]
      const s: Cx = r === 0 ? [0, 0] : ((v: Cx): Cx => [v[0] / r, v[1] / r])(cmul(ph, [y[0], -y[1]]))
      rot.push({ c, s })
      for (let j = k; j < n; j++) {
        const p: Cx = [t.R(k, j), t.I(k, j)], q: Cx = [t.R(k + 1, j), t.I(k + 1, j)], sq = cmul(s, q), sp = cmul([s[0], -s[1]], p)
        t.set(k, j, c * p[0] + sq[0], c * p[1] + sq[1]); t.set(k + 1, j, c * q[0] - sp[0], c * q[1] - sp[1])
      }
    }
    rot.forEach(({ c, s }, g) => {
      const k = l + g
      const col = (m: Z, top: number) => { for (let i = 0; i < top; i++) { const p: Cx = [m.R(i, k), m.I(i, k)], q: Cx = [m.R(i, k + 1), m.I(i, k + 1)], a1 = cmul([s[0], -s[1]], q), b1 = cmul(s, p); m.set(i, k, c * p[0] + a1[0], c * p[1] + a1[1]); m.set(i, k + 1, c * q[0] - b1[0], c * q[1] - b1[1]) } }
      col(t, Math.min(k + 2, hi) + 1); col(Q, n)
    })
    for (let i = l; i <= hi; i++) { t.re[i * n + i] += sh[0]; t.im[i * n + i] += sh[1] }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) t.set(i, j, 0)
  return { Q, T: t }
}
/** Eigenvalues and unit eigenvectors (columns of V). `defective` warns about a near-singular V. */
export function eig(a: Z): { values: Cx[]; V: Z; defective: boolean } {
  const { Q, T } = schur(a), n = a.r, X = new Z(n, n), small = EPS * (T.fro() || 1)
  for (let k = n - 1; k >= 0; k--) {
    X.set(k, k, 1)
    for (let i = k - 1; i >= 0; i--) {
      let s: Cx = [0, 0]
      for (let j = i + 1; j <= k; j++) { const p = cmul([T.R(i, j), T.I(i, j)], [X.R(j, k), X.I(j, k)]); s = [s[0] - p[0], s[1] - p[1]] }
      let d: Cx = [T.R(i, i) - T.R(k, k), T.I(i, i) - T.I(k, k)]
      if (Math.hypot(...d) < small) d = [small, 0]
      const x = cdiv(s, d)
      X.set(i, k, x[0], x[1])
    }
  }
  const V = Q.mul(X), values: Cx[] = Array.from({ length: n }, (_, i) => [T.R(i, i), T.I(i, i)])
  for (let j = 0; j < n; j++) {
    let nrm = 0, big = 0
    for (let i = 0; i < n; i++) { nrm = Math.hypot(nrm, V.abs(i, j)); if (V.abs(i, j) > V.abs(big, j) * (1 + 1e-9)) big = i }
    // Fix the phase so that the largest entry is real and positive
    const m = V.abs(big, j) || 1, ph: Cx = [V.R(big, j) / m / nrm, -V.I(big, j) / m / nrm]
    for (let i = 0; i < n; i++) { const z = cmul([V.R(i, j), V.I(i, j)], ph); V.set(i, j, z[0], z[1]) }
  }
  const s = svd(V).S
  return { values, V, defective: s[s.length - 1] < 1e-7 * s[0] }
}
/** Thin SVD A = U diag(S) V*, by one-sided Jacobi rotations. Accurate for small singular values. */
export function svd(a: Z): { U: Z; S: number[]; V: Z } {
  if (a.r < a.c) { const { U, S, V } = svd(a.H()); return { U: V, S, V: U } }
  const n = a.c, m = a.r, U = a.copy(), V = Z.eye(n)
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0
    for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
      let al = 0, be = 0, gr = 0, gi = 0
      for (let i = 0; i < m; i++) { const a1 = U.R(i, p), b1 = U.I(i, p), a2 = U.R(i, q), b2 = U.I(i, q); al += a1 * a1 + b1 * b1; be += a2 * a2 + b2 * b2; gr += a1 * a2 + b1 * b2; gi += a1 * b2 - b1 * a2 }
      const g = Math.hypot(gr, gi)
      if (g === 0 || g <= 1e-16 * Math.sqrt(al * be)) continue
      off = Math.max(off, g / Math.sqrt(al * be))
      const z = (be - al) / (2 * g), t = (z >= 0 ? 1 : -1) / (Math.abs(z) + Math.sqrt(1 + z * z)), c = 1 / Math.sqrt(1 + t * t), s = c * t, ph: Cx = [gr / g, gi / g]
      const rot = (x: Z) => { for (let i = 0; i < x.r; i++) { const p1: Cx = [x.R(i, p), x.I(i, p)], q1 = cmul([x.R(i, q), x.I(i, q)], [ph[0], -ph[1]]); x.set(i, p, c * p1[0] - s * q1[0], c * p1[1] - s * q1[1]); x.set(i, q, s * p1[0] + c * q1[0], s * p1[1] + c * q1[1]) } }
      rot(U); rot(V)
    }
    if (off < 1e-15) break
  }
  const s = Array.from({ length: n }, (_, j) => { let t = 0; for (let i = 0; i < m; i++) t = Math.hypot(t, U.abs(i, j)); return t })
  const order = s.map((_, i) => i).sort((x, y) => s[y] - s[x]), U2 = new Z(m, n), V2 = new Z(n, n), S = order.map(i => s[i])
  const tol = Math.max(m, n) * EPS * (S[0] || 0)
  order.forEach((o, j) => {
    for (let i = 0; i < n; i++) V2.set(i, j, V.R(i, o), V.I(i, o))
    if (S[j] > tol) for (let i = 0; i < m; i++) U2.set(i, j, U.R(i, o) / S[j], U.I(i, o) / S[j])
    else { S[j] = S[j] <= tol ? 0 : S[j]; complete(U2, j) }
  })
  return { U: U2, S, V: V2 }
}
/** Fills column j with a unit vector orthogonal to the columns before it. */
function complete(u: Z, j: number) {
  for (let e = 0; e < u.r; e++) {
    const v = new Z(u.r, 1)
    v.re[e] = 1
    for (let pass = 0; pass < 2; pass++) for (let k = 0; k < j; k++) {
      let a = 0, b = 0
      for (let i = 0; i < u.r; i++) { a += u.R(i, k) * v.re[i] + u.I(i, k) * v.im[i]; b += u.R(i, k) * v.im[i] - u.I(i, k) * v.re[i] }
      for (let i = 0; i < u.r; i++) { v.re[i] -= u.R(i, k) * a - u.I(i, k) * b; v.im[i] -= u.R(i, k) * b + u.I(i, k) * a }
    }
    const n = v.fro()
    if (n > 0.3 / Math.sqrt(u.r)) { for (let i = 0; i < u.r; i++) u.set(i, j, v.re[i] / n, v.im[i] / n); return }
  }
}
export const cond = (a: Z) => { const { S } = svd(a), l = S[S.length - 1]; return l === 0 ? Infinity : S[0] / l }
export function pinv(a: Z): Z {
  const { U, S, V } = svd(a), tol = Math.max(a.r, a.c) * EPS * (S[0] || 0)
  return V.mul(Z.diag(S.map(s => (s > tol ? 1 / s : 0)))).mul(U.H())
}
/** Solves A X = B by LU with partial pivoting. */
export function solve(a: Z, b: Z): Z {
  if (a.r !== a.c) throw new MathError('This method needs a square matrix', 'dimension')
  const n = a.r, m = a.copy(), x = b.copy()
  for (let c = 0; c < n; c++) {
    let p = c
    for (let i = c + 1; i < n; i++) if (m.abs(i, c) > m.abs(p, c)) p = i
    if (m.abs(p, c) === 0) throw new MathError('The matrix is singular, so this method does not apply')
    if (p !== c) for (const y of [m, x]) for (let j = 0; j < y.c; j++) { const r: Cx = [y.R(c, j), y.I(c, j)]; y.set(c, j, y.R(p, j), y.I(p, j)); y.set(p, j, r[0], r[1]) }
    for (let i = c + 1; i < n; i++) {
      const k = cdiv([m.R(i, c), m.I(i, c)], [m.R(c, c), m.I(c, c)])
      if (k[0] === 0 && k[1] === 0) continue
      for (const y of [m, x]) for (let j = 0; j < y.c; j++) { const z = cmul(k, [y.R(c, j), y.I(c, j)]); y.set(i, j, y.R(i, j) - z[0], y.I(i, j) - z[1]) }
    }
  }
  return backSolve(m, x)
}
export function backSolve(u: Z, b: Z): Z {
  const n = u.c, x = new Z(n, b.c)
  for (let j = 0; j < b.c; j++) for (let i = n - 1; i >= 0; i--) {
    let s: Cx = [b.R(i, j), b.I(i, j)]
    for (let k = i + 1; k < n; k++) { const p = cmul([u.R(i, k), u.I(i, k)], [x.R(k, j), x.I(k, j)]); s = [s[0] - p[0], s[1] - p[1]] }
    if (u.abs(i, i) === 0) throw new MathError('The matrix is singular, so this method does not apply')
    const z = cdiv(s, [u.R(i, i), u.I(i, i)])
    x.set(i, j, z[0], z[1])
  }
  return x
}
export function cholesky(a: Z): Z {
  const n = a.r, L = new Z(n, n)
  if (a.r !== a.c || a.add(a.H(), -1).fro() > 1e-12 * (a.fro() || 1)) throw new MathError('The Cholesky decomposition needs a symmetric (or Hermitian) matrix')
  for (let j = 0; j < n; j++) {
    let d = a.R(j, j)
    for (let k = 0; k < j; k++) d -= L.abs(j, k) ** 2
    if (!(d > EPS * n * Math.abs(a.R(j, j)))) throw new MathError('This matrix is not positive definite, so it has no Cholesky decomposition')
    const s = Math.sqrt(d)
    L.set(j, j, s)
    for (let i = j + 1; i < n; i++) {
      let x: Cx = [a.R(i, j), a.I(i, j)]
      for (let k = 0; k < j; k++) { const p = cmul([L.R(i, k), L.I(i, k)], [L.R(j, k), -L.I(j, k)]); x = [x[0] - p[0], x[1] - p[1]] }
      L.set(i, j, x[0] / s, x[1] / s)
    }
  }
  return L
}
/** Matrix exponential: degree-13 Padé approximant with scaling and squaring. */
export function expm(a: Z): Z {
  if (a.r !== a.c) throw new MathError('The matrix exponential needs a square matrix', 'dimension')
  const n = a.r, s = Math.max(0, Math.ceil(Math.log2((a.norm1() || 1) / 5.37)))
  if (s > 60) throw new MathError('The entries are too large for the matrix exponential', 'limit')
  const A = a.scale(2 ** -s), b = [64764752532480000, 32382376266240000, 7771770303897600, 1187353796428800, 129060195264000, 10559470521600, 670442572800, 33522128640, 1323241920, 40840800, 960960, 16380, 182, 1]
  const A2 = A.mul(A), A4 = A2.mul(A2), A6 = A4.mul(A2), I = Z.eye(n)
  const U = A.mul(A6.mul(A6.scale(b[13]).add(A4, b[11]).add(A2, b[9])).add(A6, b[7]).add(A4, b[5]).add(A2, b[3]).add(I, b[1]))
  const V = A6.mul(A6.scale(b[12]).add(A4, b[10]).add(A2, b[8])).add(A6, b[6]).add(A4, b[4]).add(A2, b[2]).add(I, b[0])
  let X = solve(V.add(U, -1), V.add(U))
  for (let i = 0; i < s; i++) X = X.mul(X)
  return X
}
function sqrtUpper(t: Z): Z {
  const n = t.r, r = new Z(n, n)
  for (let j = 0; j < n; j++) {
    const d = csqrt([t.R(j, j), t.I(j, j)])
    r.set(j, j, d[0], d[1])
    for (let i = j - 1; i >= 0; i--) {
      let s: Cx = [t.R(i, j), t.I(i, j)]
      for (let k = i + 1; k < j; k++) { const p = cmul([r.R(i, k), r.I(i, k)], [r.R(k, j), r.I(k, j)]); s = [s[0] - p[0], s[1] - p[1]] }
      const q: Cx = [r.R(i, i) + r.R(j, j), r.I(i, i) + r.I(j, j)]
      if (Math.hypot(...q) < 1e-150) { if (Math.hypot(...s) > 1e-13 * (t.fro() || 1)) throw new MathError('This matrix has no square root that this method can find, because it is singular and not diagonalisable'); r.set(i, j, 0) }
      else { const z = cdiv(s, q); r.set(i, j, z[0], z[1]) }
    }
  }
  return r
}
export function sqrtm(a: Z): Z { const { Q, T } = schur(a); return Q.mul(sqrtUpper(T)).mul(Q.H()) }
/** Principal logarithm: inverse scaling and squaring on the Schur form, then Gauss-Legendre partial fractions. */
export function logm(a: Z): Z {
  const { Q, T } = schur(a), n = a.r
  for (let i = 0; i < n; i++) if (T.abs(i, i) < 1e-14 * (T.fro() || 1)) throw new MathError('The matrix logarithm needs an invertible matrix')
  let t = T, k = 0
  const I = Z.eye(n)
  while (t.add(I, -1).norm1() > 0.25 && k < 60) { t = sqrtUpper(t); k++ }
  const E = t.add(I, -1), [x, w] = legendre(12)
  let L = new Z(n, n)
  x.forEach((p, i) => { const u = (p + 1) / 2; L = L.add(solve(I.add(E, u), E), w[i] / 2) })
  return Q.mul(L.scale(2 ** k)).mul(Q.H())
}
function legendre(n: number): [number[], number[]] {
  const x: number[] = [], w: number[] = []
  for (let i = 0; i < n; i++) {
    let z = Math.cos((Math.PI * (i + 0.75)) / (n + 0.5)), d = 0
    for (let it = 0; it < 100; it++) {
      let p = 1, q = 0
      for (let j = 0; j < n; j++) [p, q] = [((2 * j + 1) * z * p - j * q) / (j + 1), p]
      d = (n * (z * p - q)) / (z * z - 1)
      const s = p / d
      z -= s
      if (Math.abs(s) < 1e-16) break
    }
    x.push(z); w.push(2 / ((1 - z * z) * d * d))
  }
  return [x, w]
}
/** A = U P with U unitary and P positive semidefinite. */
export function polar(a: Z): { U: Z; P: Z } {
  if (a.r !== a.c) throw new MathError('The polar decomposition here needs a square matrix', 'dimension')
  const { U, S, V } = svd(a)
  return { U: U.mul(V.H()), P: V.mul(Z.diag(S)).mul(V.H()) }
}
export interface Iteration { x: number[][]; residuals: number[]; converged: boolean }
/** Jacobi, Gauss-Seidel and conjugate gradients for real systems. */
export function iterate(method: 'jacobi' | 'gauss-seidel' | 'cg', a: number[][], b: number[], tol = 1e-12, max = 1000): Iteration {
  const n = b.length, nb = Math.hypot(...b) || 1, out: number[][] = [Array<number>(n).fill(0)], residuals: number[] = []
  const Ax = (x: number[]) => a.map(r => r.reduce((s, v, j) => s + v * x[j], 0))
  const res = (x: number[]) => Math.hypot(...Ax(x).map((v, i) => b[i] - v)) / nb
  residuals.push(res(out[0]))
  if (method !== 'cg' && a.some((r, i) => r[i] === 0)) throw new MathError('This method needs nonzero diagonal entries')
  let r = b.slice(), p = b.slice(), x = out[0]
  for (let k = 0; k < max; k++) {
    if (method === 'jacobi') { const o = x; x = a.map((row, i) => (b[i] - row.reduce((s, v, j) => (j === i ? s : s + v * o[j]), 0)) / row[i]) }
    else if (method === 'gauss-seidel') { x = x.slice(); a.forEach((row, i) => { x[i] = (b[i] - row.reduce((s, v, j) => (j === i ? s : s + v * x[j]), 0)) / row[i] }) }
    else {
      const q = Ax(p), rr = r.reduce((s, v) => s + v * v, 0), pq = p.reduce((s, v, i) => s + v * q[i], 0)
      if (rr === 0) return { x: out, residuals, converged: true }
      if (pq <= 0) throw new MathError('Conjugate gradients need a symmetric positive definite matrix')
      const al = rr / pq
      x = x.map((v, i) => v + al * p[i]); r = r.map((v, i) => v - al * q[i])
      const be = r.reduce((s, v) => s + v * v, 0) / rr
      p = r.map((v, i) => v + be * p[i])
    }
    out.push(x); residuals.push(res(x))
    const e = residuals[residuals.length - 1]
    if (e < tol) return { x: out, residuals, converged: true }
    if (!Number.isFinite(e) || e > 1e12) break
  }
  return { x: out, residuals, converged: false }
}
