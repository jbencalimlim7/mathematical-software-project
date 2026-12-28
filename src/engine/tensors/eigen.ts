/** Eigenvalues of a symmetric matrix from large to small, with unit eigenvectors, by Jacobi rotations. */
export function eigenSym(m: number[][]): { values: number[]; vectors: number[][] } {
  const n = m.length, a = m.map(l => [...l]), v = m.map((_, i) => m.map((_, j): number => (i === j ? 1 : 0)))
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0; const size = Math.max(...a.flat().map(Math.abs)); for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off = Math.max(off, Math.abs(a[p][q])); if (off <= 1e-17 * size) break
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (!a[p][q]) continue; const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c
      for (let k = 0; k < n; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y } for (let k = 0; k < n; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y } for (let k = 0; k < n; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = c * x - s * y; v[k][q] = s * x + c * y }
    }
  }
  const o = a.map((_, i) => i).sort((i, j) => a[j][j] - a[i][i]); return { values: o.map(i => a[i][i]), vectors: o.map(i => { const w = v.map(l => l[i]), b = w.reduce((p, q) => (Math.abs(q) > Math.abs(p) + 1e-12 ? q : p)); return b < 0 ? w.map(x => -x) : w }) }
}
