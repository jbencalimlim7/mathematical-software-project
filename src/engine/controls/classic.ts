import { cancel, expand, numDen, toPoly } from '../algebra'
import { type Expr, has, num, ONE, subst, sym, ZERO } from '../ast'
import { cabs, csub, type Z as P } from '../complex/plane'
import { MathError } from '../errors'
import { readInput, resolve, type Scope } from '../evaluate'
import { table } from '../integers/read'
import { rank } from '../linalg/exact'
import { solve, Z } from '../linalg/numeric'
import { fact, line, pick, say } from '../model/change'
import { asTyped, blank, quiet, Reader, split, tex, text } from '../numerical/read'
import type { Drawing, NumAnswer } from '../numerical/types'
import { toLatex } from '../print'
import { solveEquation } from '../solve'
import { signalReader } from '../signals/read'
import { broken, lettersOf, realFn, valueOf, zero } from '../signals/pieces'
import { add_, div_, mul_, neg_, pow_, simplify, sub_ } from '../simplify'
import { places } from '../transforms/fractions'
import { backExpr, unlaplace } from '../transforms/laplace'
import { fromEquation } from '../transforms/solve'
import { seqExpr, unz } from '../transforms/zeta'
import { closed, dec, eigen, flip, freq, fromStates, gainOf, horizon, lettered, loopPoles, margins, mm, order, parse, polyAdd, polyAt, polyExpr, polyMul, ratio, roots, rootsOf, shapeOf, simulate, type SS, states, type TF, tf, varOf, verdict } from './core'
import { bode, cx, dB, EXACT, fair, form, list, loopRun, map, marginFacts, matrix, nice, NUM, openRun, plain, polyTex, poleTable, shapeFacts, span, stepOf, store, texOf, textOf, trace, until, VERDICTS, why } from './view'

/** The sampling time, or 0 for a system without steps. */
export const clock = (r: Reader): number => { if (r.q.time !== 'z') return 0; const T = r.value('T', 'the sampling time'); if (!(T > 0)) throw new MathError('The sampling time must be above 0'); return T }
export const read = (r: Reader, k = 'G', what = 'the system G', T = clock(r), scope: Scope = lettered(r)) => parse(r.text(k), what, T ? 'z' : 's', scope, T)
export const head = (name: string, g: TF) => `${name}(${varOf(g)})=${texOf(g)}`
/** Rows of numbers, each entry a formula without letters. */
export function rowsOf(r: Reader, k: string, what: string, scope: Scope = r.scope): number[][] {
  const src = r.text(k).replace(/^\s*\[\s*\[/, '').replace(/\]\s*\]\s*$/, '').replace(/\]\s*,\s*\[/g, '\n'); if (!src) throw new MathError(`Enter ${what}`, 'syntax')
  const q = new Reader(r.q, scope), m = src.split(/\n|;/).map(l => split(l)).filter(l => l.length).map(l => l.map(t => q.constant(readInput(t, scope), what)))
  if (m.some(l => l.length !== m[0].length)) throw new MathError(`Give ${what} as rows of equal length`, 'dimension'); return m
}
export function readStates(r: Reader, T = clock(r), withC = true): SS {
  const s = lettered(r), A = rowsOf(r, 'A', 'the matrix A', s), n = A.length; if (A[0].length !== n) throw new MathError('A must have as many columns as rows', 'dimension'); if (n > 10) throw new MathError('Use at most 10 states', 'limit')
  let B = r.text('B') ? rowsOf(r, 'B', 'the matrix B', s) : A.map(() => [0]); if (B.length === 1 && n > 1 && B[0].length === n) B = flip(B); if (B.length !== n) throw new MathError(`B must have ${n} rows here`, 'dimension')
  let C = withC && r.text('C') ? rowsOf(r, 'C', 'the matrix C', s) : [A.map((_, i) => (i ? 0 : 1))]; if (C[0].length === 1 && n > 1 && C.length === n) C = flip(C); if (C[0].length !== n) throw new MathError(`C must have ${n} columns here`, 'dimension')
  const D = r.text('D') ? rowsOf(r, 'D', 'the matrix D', s) : C.map(() => B[0].map(() => 0)); if (D.length !== C.length || D[0].length !== B[0].length) throw new MathError(`D must have ${C.length} rows and ${B[0].length} columns here`, 'dimension')
  return { A, B, C, D, T }
}
export const statesTex = (S: SS) => (S.T ? 'x_{k+1}' : "x'") + `=${matrix(S.A)}x+${matrix(S.B)}u,\\quad y=${matrix(S.C)}x${S.D.flat().some(v => v) ? `+${matrix(S.D)}u` : ''}`
/** Controllability and observability matrices with their ranks, from the exact entries. */
export const ctrb = (A: number[][], B: number[][]) => { let W = B, all = B.map(l => [...l]); for (let k = 1; k < A.length; k++) { W = mm(A, W); all = all.map((l, i) => [...l, ...W[i]]) } return all }
export const rankOf = (m: number[][]) => { const big = m.flat().map(Math.abs).reduce((a, b) => Math.max(a, b), 0); if (!big) return 0; if (m.flat().every(v => Number.isInteger(v * 1024) || String(v).length < 9)) return rank(m.map(l => l.map(dec))); const a = m.map(l => { const s = Math.max(...l.map(Math.abs)) || 1; return l.map(v => v / s) }); let k = 0; for (let j = 0; j < a[0].length && k < a.length; j++) { let p = k; for (let i = k; i < a.length; i++) if (Math.abs(a[i][j]) > Math.abs(a[p][j])) p = i; if (Math.abs(a[p][j]) < 1e-10) continue; [a[k], a[p]] = [a[p], a[k]]; for (let i = k + 1; i < a.length; i++) { const f = a[i][j] / a[k][j]; for (let q = j; q < a[0].length; q++) a[i][q] -= f * a[k][q] } k++ } return k }

// ------------------------------------------------------------ models
export const MODELS = [pick('tf', 'Transfer function', 'Poles, zeros, stability, the equation, and matrices for the states.'), pick('eq', 'Differential or difference equation', 'An equation between the input u and the output y becomes a transfer function and states.'), pick('ss', 'Matrices A, B, C and D', 'The states become transfer functions, one for each input and output.')]
const equation = (g: TF) => { const T = g.T, f = fair(g), d = f.D ?? f.d.map(dec), side = (p: Expr[], q: string) => { const l = p.map((c, i) => ({ c, i })).reverse().filter(o => !zero(o.c)); return l.map((o, k) => { const neg = valueOf(o.c)[0] < 0, m = neg ? neg_(o.c) : o.c, one = zero(sub_(m, ONE)), at = T ? order(g) - o.i : 0, name = T ? `${q}_{k${at ? `-${at}` : ''}}` : `${q}${o.i > 3 ? `^{(${o.i})}` : "'".repeat(o.i)}${q === 'u' && g.delay ? `(t-${text(g.delay)})` : ''}`; return `${neg ? '-' : k ? '+' : ''}${one ? '' : nice(m) + '\\,'}${name}` }).join('') || '0' }; return `${side(d, 'y')}=${side(f.N ?? f.n.map(dec), 'u')}` }
export function solveModel(r: Reader): NumAnswer {
  const T = clock(r); if (r.q.method === 'ss') return many(r, T)
  let g: TF, a: NumAnswer, full = 0
  if (r.q.method === 'eq') { const q = fromEquation(new Reader({ ...r.q, rule: r.text('rule') }, lettered(r)), !!T), l = lettersOf(q.H, T ? 'z' : 's'); if (l.length) throw new MathError(`Give ${l.join(', ')} a value in the box for letters, such as ${l[0]} = 2`); g = parse(plain(q.H), 'the system', T ? 'z' : 's', r.scope, T).g; const e = cancel(q.H), nd = numDen(e), v = T ? 'z' : 's', N = toPoly(expand(nd[0]), v), D = toPoly(expand(nd[1]), v); if (N && D) g = { ...g, N, D, n: N.map(c => valueOf(c)[0]), d: D.map(c => valueOf(c)[0]) }; a = blank(q.asked); full = q.full }
  else { const q = read(r); g = q.g; a = blank(`G(${varOf(g)})=${toLatex(q.raw)}`); full = order(g); if (g.d.length === 1 && !g.delay && g.n.length === 1) a.notes.push('This system is only a factor. It has no states.') }
  const p = rootsOf(g), n = order(g), v = verdict(p.poles, T), at = T ? ONE : ZERO, x = varOf(g), d1 = simplify(subst(polyExpr(g.D, x), new Map([[x, at]]))), dc = zero(d1) ? null : simplify(div_(subst(polyExpr(g.N, x), new Map([[x, at]])), d1))
  a.answer = `G(${x})=${texOf(g)}`; a.store = textOf(g); a.say = p.poles.length ? `The system is ${VERDICTS[v]}, because ${why(v, T)}.` : 'The system has no poles, so nothing in it can grow.'; a.ok = v !== 'unstable'
  const free = p.poles.filter(q => cabs(T ? csub(q, [1, 0]) : q) < 1e-9).length
  a.facts.push(fact('Order', String(n)), form(T ? 'Difference equation' : 'Differential equation', equation(g)), form('Characteristic equation', `${polyTex(fair(g).D ?? fair(g).d, x)}=0`), fact('Zeros', list(p.zeros)), dc ? form(`Gain for a constant input, G(${T ? 1 : 0})`, nice(dc)) : fact('Gain for a constant input', 'without limit'), fact('Integrators', String(free), 'Poles at the place of a constant input. Their number is the type of the system.'))
  if (g.delay) a.facts.push(fact('Delay', `${say(g.delay)} s`))
  if (full > n) a.warnings.push('A factor cancels, so a part of the system does not show in the transfer function. That part can still be unstable.')
  if (g.n.length > g.d.length) a.warnings.push(T ? 'The output needs later values of the input, so the system cannot run in real time.' : 'The system takes slopes of its input. A real device needs at least as many poles as zeros.')
  else if (n) { const S = states(g), O = { A: flip(S.A), B: flip(S.C), C: flip(S.B), D: S.D, T }; a.facts.push(form('States, controllable form', statesTex(S)), form('States, observable form', statesTex(O))) }
  if (n) a.tables.push(poleTable(p.poles, T)); const d = map(p, T); if (d) a.drawings = [d]
  if (g.n.length <= g.d.length && n) stepsOf(a, g); a.proof = EXACT('The formulas come from exact steps. Poles without a simple form are decimals.'); return a
}
function stepsOf(a: NumAnswer, g: TF) { const t = span(g), y = openRun(g, t, 900, () => 1); if (y.y.every(v => Math.abs(v) < 1e12)) a.plots.push({ title: 'Answer to a step', xLabel: 't (s)', series: [trace('y', y, 0, !!g.T)] }) }
function many(r: Reader, T: number): NumAnswer {
  const S = readStates(r, T), a = blank(statesTex(S)), n = S.A.length, m = S.B[0].length, o = S.C.length, ev = eigen(S.A), v = verdict(ev, T), G = S.C.map((_, i) => S.B[0].map((_, j) => { const g = fromStates(S, i, j), q = quiet(() => parse(textOf(g), 'G', T ? 'z' : 's', r.scope, T).g); return q ?? g })), x = T ? 'z' : 's', single = m === 1 && o === 1
  a.answer = single ? `G(${x})=${texOf(G[0][0])}` : `G(${x})=\\begin{pmatrix}${G.map(l => l.map(texOf).join('&')).join('\\\\[1ex]')}\\end{pmatrix}`; a.store = single ? textOf(G[0][0]) : ''
  a.say = `${single ? 'One input and one output.' : `${m} input${m > 1 ? 's' : ''} and ${o} output${o > 1 ? 's' : ''}: row i, column j is the way from input j to output i.`} The system is ${VERDICTS[v]}, because ${why(v, T).replace(/pole/g, 'eigenvalue')}.`; a.ok = v !== 'unstable'
  const c = rankOf(ctrb(S.A, S.B)), b = rankOf(ctrb(flip(S.A), flip(S.C))), f = tf([1], G[0][0].d, T); void f
  a.facts.push(fact('Order', String(n)), fact('Eigenvalues', list(ev)), fact('Controllable', c === n ? 'yes' : `no, only ${c} of ${n} directions`), fact('Observable', b === n ? 'yes' : `no, only ${b} of ${n} directions`))
  if (single && order(G[0][0]) < n) a.warnings.push('A factor cancels, so the transfer function has a lower order than the states. The missing part cannot be reached by the input or is not seen in the output.')
  a.tables.push(poleTable(ev, T, 'Eigenvalues')); const d = map({ zeros: single ? rootsOf(G[0][0]).zeros : [], poles: ev }, T); if (d) a.drawings = [d]
  const t = Math.max(...G.flat().map(g => (order(g) ? span(g) : 0))); if (t > 0) a.plots.push(...G.slice(0, 4).map((l, i) => ({ title: o === 1 ? 'Answers to a step' : `Output ${i + 1}: answers to a step`, xLabel: 't (s)', series: l.slice(0, 5).map((g, j) => trace(m === 1 ? 'y' : `input ${j + 1}`, openRun(g, t, 700, () => 1), j, !!T)) })).filter(q => q.series.every(s => s.points.every(z => Math.abs(z[1]) < 1e12)))); a.proof = NUM; return a
}

// ------------------------------------------------------------ stability
export const STABLES = [pick('routh', 'Routh table (s)', 'Counts the poles on the right side without solving. With a letter K it gives the range of K.'), pick('jury', 'Jury table (z)', 'Tests whether all poles lie inside the circle of the radius 1, for systems in steps.')]
export function solveStable(r: Reader): NumAnswer {
  const jury = r.q.method === 'jury', v = jury ? 'z' : 's', scope = lettered(r); let raw = r.expr('p', 'a polynomial or a loop'); const a = blank(toLatex(raw)); if (raw.k === 'rel') raw = sub_(raw.l, raw.r)
  const e = simplify(resolve(raw, scope, [v, 'K'])), left = lettersOf(e, v).filter(q => q !== 'i'); if (left.length > 1) throw new MathError(`Give all letters but one a value, such as ${left.find(q => q !== 'K') ?? left[0]} = 2`)
  if (!has(e, v)) throw new MathError(`Enter a polynomial in ${v}, or a loop such as K/(${v}(${v}+1))`)
  const K = left[0] ?? '', [n0, d0] = numDen(cancel(e)), loop = has(d0, v); let p = toPoly(expand(loop ? add_(n0, d0) : n0), v); if (!p) throw new MathError(`The expression must be a polynomial in ${v}, or a quotient of polynomials`)
  p = p.map(c => simplify(c)); while (p.length > 1 && zero(p[p.length - 1])) p.pop(); if (p.length > 13) throw new MathError('Use at most the power 12', 'limit'); const n = p.length - 1; if (n < 1) throw new MathError(`The polynomial needs the letter ${v}`)
  if (!K && valueOf(p[n])[0] < 0) p = p.map(c => simplify(neg_(c)))
  if (loop) a.notes.push(`This is a loop L with feedback, so the table is for the numerator of 1 + L.`); a.facts.push(form('Characteristic polynomial', polyTex(p, v)))
  const at = (k: number) => p.map(c => valueOf(K ? subst(c, new Map([[K, dec(k)]])) : c)[0]), out = (z: P) => (jury ? cabs(z) - 1 : z[0]), count = (q: number[]) => { const z = roots(q); return [z.filter(w => out(w) > 1e-7).length + (n - z.length), z.filter(w => Math.abs(out(w)) <= 1e-7).length] }
  const first = jury ? juryTable(a, p) : routhTable(a, p, v, K); const poles = K ? null : places({ n: [ONE], d: p })?.poles ?? roots(at(0))
  if (!K) {
    const [bad, on] = count(at(0)), ver = verdict(poles!, jury ? 1 : 0); a.ok = ver !== 'unstable'
    a.answer = `\\text{${ver === 'stable' ? 'stable' : ver === 'border' ? 'on the border' : 'unstable'}}`; a.say = ver === 'stable' ? `All ${n} poles lie ${jury ? 'inside the circle of the radius 1' : 'on the left side'}.` : `${bad} pole${bad === 1 ? ' lies' : 's lie'} ${jury ? 'outside the circle' : 'on the right side'}${on ? `, and ${on} on the ${jury ? 'circle' : 'imaginary axis'}` : ''}.`
    if (!jury && first) a.facts.push(fact('Changes of sign in the first column', String(first.changes), 'As many poles have a real part above 0.')); a.facts.push(fact('Poles', list(poles!))); const d = map({ zeros: [], poles: poles! }, jury ? 1 : 0); if (d) a.drawings = [d]
  } else {
    const parts = [...p, ...(first?.col ?? [])].flatMap(c => numDen(cancel(c))), cuts: number[] = [], exact: Expr[] = []
    for (const q of parts) { if (!has(q, K)) continue; const l = toPoly(expand(q), K); if (!l) continue; for (const z of roots(l.map(c => valueOf(c)[0]))) if (Math.abs(z[1]) < 1e-7 * (1 + cabs(z)) && !cuts.some(c => Math.abs(c - z[0]) < 1e-7 * (1 + Math.abs(c)))) { cuts.push(z[0]); const x = quiet(() => solveEquation(q, K).find(w => Math.abs(valueOf(w)[0] - z[0]) < 1e-6 * (1 + Math.abs(z[0])))); exact.push(x ?? dec(+z[0].toPrecision(8))) } }
    const o = cuts.map((_, i) => i).sort((x, y) => cuts[x] - cuts[y]), c = o.map(i => cuts[i]), ex = o.map(i => exact[i]), mid = [(c[0] ?? 0) - 1 - Math.abs(c[0] ?? 0), ...c.slice(1).map((q, i) => (q + c[i]) / 2), (c[c.length - 1] ?? 0) + 1 + Math.abs(c[c.length - 1] ?? 0)], info = mid.map(q => count(at(q))), good = info.map(q => q[0] === 0 && q[1] === 0), ranges: [number, number][] = []
    good.forEach((g, i) => { if (!g) return; const l = ranges[ranges.length - 1]; if (l && l[1] === i && count(at(c[i - 1])).every(q => q === 0)) l[1] = i + 1; else ranges.push([i, i + 1]) })
    const T = (e: Expr) => { const s = toLatex(e); return s.length > 60 ? tex(valueOf(e)[0], 6) : s }, rangeTex = ranges.map(([i, j]) => (i === 0 && j === mid.length ? `\\text{every }${K}` : i === 0 ? `${K}<${T(ex[j - 1])}` : j === mid.length ? `${K}>${T(ex[i - 1])}` : `${T(ex[i - 1])}<${K}<${T(ex[j - 1])}`))
    a.answer = ranges.length ? rangeTex.join('\\ \\text{ or }\\ ') : `\\text{no }${K}\\text{ works}`; a.ok = ranges.length > 0; a.say = ranges.length ? `The system is stable exactly for these values of ${K}.` : `At least one pole stays ${jury ? 'outside the circle' : 'on the right side or on the axis'} for every value of ${K}.`; if (ranges.length === 1 && ranges[0][1] < mid.length) a.store = plain(ex[ranges[0][1] - 1])
    a.tables.push(table(`Poles ${jury ? 'outside the circle' : 'on the right side'}`, [`Range of ${K}`, 'Number', 'Stable'], joinRows(mid.map((_, i) => [i ? say(c[i - 1], 6) : '−∞', i < c.length ? say(c[i], 6) : '∞', info[i][0], good[i] ? 'yes' : 'no']))))
    const edge = c.map((q, i) => ({ q, i })).filter(({ i }) => good[i] !== good[i + 1]).flatMap(({ q }) => { const z = roots(at(q)).filter(w => Math.abs(out(w)) < 1e-5 && w[1] >= 0); return z.length ? [[`${K} = ${say(q, 6)}`, z.map(w => cx(jury ? w : [0, w[1]])).join(', '), z.map(w => (jury ? `${say((Math.atan2(w[1], w[0]) * 180) / Math.PI)}°` : w[1] ? say((2 * Math.PI) / w[1]) : '–')).join(', ')]] : [] }); if (edge.length) a.tables.push(table('On the border', ['Value', 'Pole there', jury ? 'Angle' : 'Period of the swing (s)'], edge))
  }
  a.proof = EXACT(jury ? 'The table is exact. A system in steps is stable when every pole has a size below 1.' : 'The table is exact. The number of sign changes in the first column is the number of poles on the right side.'); return a
}
/** Ranges next to each other with the same number are one row. */
const joinRows = (l: [string, string, number, string][] | (string | number)[][]) => { const o: (string | number)[][] = []; for (const q of l) { const p = o[o.length - 1]; if (p && p[2] === q[2] && p[3] === q[3]) p[1] = q[1]; else o.push([...q]) } return o.map(q => [`${q[0]} to ${q[1]}`, q[2], q[3]]) }
function routhTable(a: NumAnswer, p: Expr[], v: string, K: string): { col: Expr[]; changes: number } {
  const n = p.length - 1, w = Math.floor(n / 2) + 1, row = (s: number) => Array.from({ length: w }, (_, j) => p[s - 2 * j] ?? ZERO), m: Expr[][] = [row(n), row(n - 1)], notes: string[] = [], eps = sym('epsilon'), tidy = (e: Expr) => { const q = quiet(() => cancel(e)); return q ?? simplify(e) }, isNil = (e: Expr) => zero(e)
  for (let i = 2; i <= n + 1; i++) {
    const u = m[i - 2], x = m[i - 1]
    if (x.every(isNil)) { const s = n - i + 2; const q = u.map((c, j) => simplify(mul_(num(Math.max(0, s - 2 * j)), c))); notes.push(`The row of ${v}^${n - i + 1} is all 0. It is replaced by the slope of the polynomial ${plain(polyExpr(aux(u, s), v))} from the row above, whose roots are also poles.`); m[i - 1] = q; i--; if (q.every(isNil)) break; continue }
    if (isNil(x[0])) { notes.push(`The first place in the row of ${v}^${n - i + 1} is 0. A small positive number ε takes its place.`); x[0] = eps }
    if (i > n) break
    m.push(Array.from({ length: w }, (_, j) => tidy(div_(sub_(mul_(x[0], u[j + 1] ?? ZERO), mul_(u[0], x[j + 1] ?? ZERO)), x[0]))))
  }
  const shown = m.map((l, i) => [`${v}^${n - i}`, ...l.map(c => plain(c).replace(/epsilon/g, 'ε'))]); a.steps = [{ ...table('Routh table', ['Power', ...Array.from({ length: w }, (_, j) => (j ? '' : 'First column'))], shown), ...(notes.length && { note: notes.join(' ') }) }]
  const col = m.map(l => l[0]), small = new Map([['epsilon', num(1, 10 ** 9)]]), sg = K ? [] : col.map(c => Math.sign(valueOf(subst(c, small))[0])).filter(Boolean); return { col: col.map(c => (has(c, 'epsilon') ? ONE : c)), changes: sg.slice(1).filter((s, i) => s !== sg[i]).length }
}
const aux = (u: Expr[], s: number) => { const q = Array<Expr>(s + 1).fill(ZERO); u.forEach((c, j) => { if (s - 2 * j >= 0) q[s - 2 * j] = c }); return q }
function juryTable(a: NumAnswer, p: Expr[]): { col: Expr[]; changes: number } {
  const n = p.length - 1, one = simplify(add_(...p, ZERO)), minus = simplify(add_(...p.map((c, i) => (i % 2 ? neg_(c) : c)), ZERO)), alt = simplify(n % 2 ? neg_(minus) : minus), rows: Expr[][] = [p], col: Expr[] = [p[n], one, alt]; let l = p
  const tidy = (e: Expr) => simplify(expand(e))
  while (l.length > 3) { const k = l.length - 1; l = Array.from({ length: k }, (_, i) => tidy(sub_(mul_(l[0], l[i]), mul_(l[k], l[k - i])))); rows.push(l) }
  a.steps = [table('Jury table', ['Row', ...p.map((_, i) => `z^${i}`)], rows.flatMap((q, i) => [[`${2 * i + 1}`, ...q.map(plain), ...Array(n + 1 - q.length).fill('')], ...(i < rows.length - 1 || rows.length === 1 ? [[`${2 * i + 2}`, ...[...q].reverse().map(plain), ...Array(n + 1 - q.length).fill('')]] : [])]))]
  const test: [string, Expr, string][] = [['P(1) > 0', one, 'above 0'], [`(−1)^${n} P(−1) > 0`, alt, 'above 0']], size: [string, Expr, Expr][] = rows.map((q, i) => [i ? `First above last in row ${2 * i + 1}` : 'First below last, by size', q[0], q[q.length - 1]])
  rows.forEach(q => col.push(simplify(sub_(q[0], q[q.length - 1])), simplify(add_(q[0], q[q.length - 1])), q[q.length - 1])); const val = (e: Expr) => (lettersOf(e).length ? null : valueOf(e)[0])
  a.steps.push(table('Conditions', ['Condition', 'Value', 'Holds'], [...test.map(([t, e]) => [t, plain(e), val(e) === null ? 'depends' : val(e)! > 0 ? 'yes' : 'no']), ...size.map(([t, x, y], i) => { const b = val(x), c = val(y); return [t, `${plain(x)} and ${plain(y)}`, b === null || c === null ? 'depends' : (i ? Math.abs(b) > Math.abs(c) : Math.abs(b) < Math.abs(c)) ? 'yes' : 'no'] })])); return { col, changes: 0 }
}

// ------------------------------------------------------------ answers in time
export const INPUTS = [pick('step', 'Step', 'The input jumps from 0 to 1 at t = 0.'), pick('impulse', 'Impulse', 'A very short push with the area 1.'), pick('ramp', 'Ramp', 'The input grows evenly: u = t.'), pick('square', 'Parabola', 'The input is t²/2.'), pick('own', 'Your own input', 'A formula of t, such as sin(2t) or u(t) - u(t-1).'), pick('free', 'Only a start, no input', 'The system is let go from given start values.')]
export function solveResponse(r: Reader): NumAnswer {
  const m = r.q.method, { g, raw } = read(r), T = g.T, shut = r.q.loop === 'unit', x = varOf(g), a = blank(`${shut ? 'L' : 'G'}(${x})=${toLatex(raw)}`), W = shut ? (g.delay ? null : closed(g)) : g
  if (g.n.length > g.d.length) throw new MathError('This system takes slopes of its input, so it has no ordinary answer in time. Add a fast pole, such as 1/(0.01s + 1).')
  const poles = shut ? loopPoles(g) : rootsOf(g).poles, v = verdict(poles, T), time = r.text('end') ? r.value('end', 'the time') : shut ? until(g) : span(g); if (!(time > 0)) throw new MathError('The time must be above 0')
  const start = r.text('start') ? split(r.text('start')).map(t => r.constant(readInput(t, r.scope), 'the start')) : [], U = m === 'own' ? (() => { const w = signalReader(new Reader({ u: r.text('u') }, lettered(r))), e = simplify(resolve(w.expr('u', 'the input u(t)'), w.scope, ['t'])), l = lettersOf(e, 't'); if (l.length) throw new MathError(`Give ${l.join(', ')} a value`); return e })() : null, uf = U ? realFn(U, 't') : null; if (U && !uf) throw new MathError('This input could not be calculated')
  const f = (t: number) => (m === 'own' ? uf!(t === 0 ? 1e-12 : t) : m === 'step' ? 1 : m === 'ramp' ? t : m === 'square' ? (t * t) / 2 : 0), n = 1600
  let q: { t: number[]; y: number[] }, y0: number[] | undefined
  if (start.length || m === 'impulse' || m === 'free') {
    if (!W) throw new MathError('With a delay in the loop, use a step, a ramp or your own input that starts from rest'); const k = order(W); if (m === 'free' && !start.length) throw new MathError('Enter the start values y(0), y′(0) and so on'); if (start.length > k) throw new MathError(`This system has the order ${k}, so it takes at most ${k} start value${k === 1 ? '' : 's'}`)
    const S = states(W); if (k && start.length) { const O = ctrb(flip(S.A), flip(S.C)), M = Z.from(flip(O)), want = Array.from({ length: k }, (_, i) => [start[i] ?? 0]); if (T) throw new MathError('Start values are for systems without steps here'); try { y0 = Array.from({ length: k }, (_, i) => solve(M, Z.from(want)).R(i, 0)) } catch { throw new MathError('These start values do not fix the states, because the system is not observable') } }
    if (m === 'impulse' && !T) y0 = (y0 ?? Array<number>(k).fill(0)).map((z, i) => z + S.B[i][0])
    const h = T || time / n, c = T ? Math.min(4000, Math.max(8, Math.round(time / T))) : n, t = Array.from({ length: c + 1 }, (_, i) => i * h); q = { t, y: simulate(W, t.map((z, i) => (m === 'impulse' && T ? (i ? 0 : 1) : f(z))), h, y0) }
    if (m === 'impulse' && !T && S.D[0][0]) a.notes.push(`The answer also has an impulse of the size ${say(S.D[0][0])} at t = 0, which is not drawn.`)
  } else q = shut ? loopRun(g, time, n, f) : openRun(g, time, n, f)
  if (!q.y.every(Number.isFinite)) throw new MathError('The answer grows beyond every bound in this time. Choose a shorter time.')
  // The formula, when the poles are simple enough
  const E = W && !W.delay && !start.length ? ratio(W) : null, u = sym(x), im: Expr | null = m === 'impulse' ? ONE : m === 'step' ? (T ? div_(u, sub_(u, ONE)) : div_(ONE, u)) : m === 'ramp' ? (T ? null : pow_(u, -2)) : m === 'square' ? (T ? null : pow_(u, -3)) : null, back = E && im && order(W!) <= 5 ? quiet(() => { const F = simplify(mul_(E, im)); if (T) { const s = unz(F); return s ? seqExpr(s) : null } const b = unlaplace(F); return b ? backExpr(b) : null }) : null, ft = back ? nice(back) : ''
  const s = m === 'step' && !start.length ? shut ? stepOf(g, time).shape : (() => { const e = verdict(rootsOf(g).poles, T) === 'stable' ? polyAt(g.n, [T ? 1 : 0, 0])[0] / polyAt(g.d, [T ? 1 : 0, 0])[0] : NaN; return Number.isFinite(e) && Math.abs(e) > 1e-9 ? shapeOf(q.t, q.y, e) : null })() : null
  a.answer = ft && ft.length < 260 ? `y(${T ? 'n' : 't'})=${ft}` : s ? `y(\\infty)=${tex(s.end, 6)}` : `y(${tex(q.t[q.t.length - 1], 4)})\\approx${tex(q.y[q.y.length - 1], 6)}`; if (back && ft.length < 260) a.store = plain(back)
  a.say = v === 'stable' ? s ? `The output settles at ${say(s.end)}${s.settle !== null ? ` after about ${say(s.settle, 3)} s` : ''}${s.over > 5e-5 ? `, and swings ${say(s.over * 100, 3)}% beyond it first` : ' without going beyond it'}.` : 'The system is stable, so the part that comes from the start fades.' : v === 'border' ? 'The system is on the border of stability, so the output does not settle for every input.' : 'The system is unstable, so the output grows without limit.'; a.ok = v !== 'unstable'
  if (s) a.facts.push(...shapeFacts(s)); if (W) a.facts.push(form(shut ? 'With feedback' : 'System', `${shut ? 'T' : 'G'}(${x})=${texOf(W)}`)); a.facts.push(fact('Poles', list(poles.filter(p => p[0] > -1e6).slice(0, 12)), g.delay && shut ? 'The delay is replaced by a quotient for the poles only.' : undefined))
  if (shut && !T) errors(a, g, v)
  a.plots.push({ title: 'Output', xLabel: 't (s)', series: [trace('output y', q, 0, !!T), ...(m === 'impulse' || m === 'free' ? [] : [{ name: shut ? 'wanted r' : 'input u', points: q.t.filter((_, i) => i % Math.ceil(q.t.length / 600) === 0).map(t => [t, f(t)] as [number, number]), look: 'true' as const }])] })
  if (shut && m !== 'impulse' && m !== 'free') a.plots.push({ title: 'Error r − y', xLabel: 't (s)', series: [trace('error', { t: q.t, y: q.y.map((z, i) => f(q.t[i]) - z) }, 1, !!T)] }); a.proof = NUM; return a
}
/** Constants and errors that stay for a step, a ramp and a parabola, for a loop with unit feedback. */
function errors(a: NumAnswer, L: TF, v: string) {
  const i = L.d.findIndex(c => c !== 0), j = L.n.findIndex(c => c !== 0), type = i - j, c = L.n[j] / L.d[i], K = [0, 1, 2].map(k => (type > k ? Infinity : type === k ? c : 0)), e = [1 / (1 + K[0]), 1 / K[1], 1 / K[2]]
  a.tables.push({ ...table('What stays of the error', ['Input', 'Constant', 'Error that stays'], [['Step 1', `Kp = ${say(K[0])}`, v === 'stable' ? say(e[0]) : 'unstable'], ['Ramp t', `Kv = ${say(K[1])}`, v === 'stable' ? say(e[1]) : 'unstable'], ['Parabola t²/2', `Ka = ${say(K[2])}`, v === 'stable' ? say(e[2]) : 'unstable']]), note: `The loop has the type ${type}: ${type > 0 ? `${type} integrator${type > 1 ? 's' : ''}` : 'no integrator'}.` })
}

// ------------------------------------------------------------ frequencies
export const FREQS = [pick('bode', 'Bode plot', 'Size and angle against the frequency, with the margins.'), pick('nyquist', 'Nyquist plot', 'The path of L(iω) around the point −1, which decides about the loop with feedback.'), pick('nichols', 'Nichols chart', 'Size against angle, with lines of equal size of the loop with feedback.'), pick('at', 'At one frequency', 'Size, angle and the answer to a wave.')]
export function solveFreq(r: Reader): NumAnswer {
  const m = r.q.method, { g, raw } = read(r), T = g.T, x = varOf(g), a = blank(`${m === 'at' ? 'G' : 'L'}(${x})=${toLatex(raw)}`), p = rootsOf(g)
  if (m === 'at') {
    const w = r.value('w', 'the frequency'); if (!(w > 0)) throw new MathError('The frequency must be above 0. For a constant input, G(0) is on the page of the system.'); const z = freq(g, w), k = cabs(z), v = verdict(p.poles, T), o = (Math.atan2(z[1], z[0]) * 180) / Math.PI; if (!Number.isFinite(k)) throw new MathError('A pole lies exactly at this frequency, so the answer grows without limit')
    a.answer = `|G|=${tex(k, 6)},\\quad \\text{angle }${tex(o, 6)}°`; a.store = `approx(${text(k, 15)})`; a.say = v === 'stable' ? `The wave sin(${say(w)}t) comes out as ${say(k) === '1' ? '' : `${say(k)} `}sin(${say(w)}t ${o < 0 ? '−' : '+'} ${say(Math.abs(o))}°) when the start has faded.` : `The system is ${VERDICTS[v]}, so its own movement does not fade behind the wave.`
    a.facts.push(fact('Value', cx(z)), fact('Size in decibels', `${say(dB(k))} dB`), fact('Frequency', `${say(w / 2 / Math.PI)} Hz`)); if (w && v === 'stable') { const t = Array.from({ length: 401 }, (_, i) => (i / 400) * ((6 * Math.PI) / w)); a.plots.push({ title: 'Input and output', xLabel: 't (s)', series: [line('input', t.map(q => [q, Math.sin(w * q)]), 0), line('output', t.map(q => [q, k * Math.sin(w * q + (o * Math.PI) / 180)]), 1)] }) } a.proof = NUM; return a
  }
  const f = margins(g), z = loopPoles(g), v = verdict(z, T), proper = g.n.length <= g.d.length, outside = p.poles.filter(q => (T ? cabs(q) - 1 : q[0]) > 1e-8).length, Zc = z.filter(q => (T ? cabs(q) - 1 : q[0]) > 1e-7).length
  a.facts.push(...marginFacts(f)); a.ok = v === 'stable'; if (!proper) a.warnings.push('The size grows with the frequency, so a real device cannot do this.')
  const gm = f.phase.reduce<number | null>((b, q) => (b === null || Math.abs(Math.log(q.gm)) < Math.abs(Math.log(b)) ? q.gm : b), null), pm = f.gain.reduce<number | null>((b, q) => (b === null || Math.abs(q.pm) < Math.abs(b) ? q.pm : b), null)
  a.answer = `\\text{gain margin }${gm === null ? '\\infty' : `${tex(dB(gm), 4)}\\text{ dB}`},\\quad \\text{phase margin }${pm === null ? '\\infty' : `${tex(pm, 4)}°`}`; a.say = `The loop with feedback is ${VERDICTS[v]}.`
  if (m === 'bode') {
    const lo = f.grid[0] * (T ? 1 : 100), hi = f.grid[f.grid.length - 1] / (T ? 1 : 100), top = f.L.reduce((b, q, i) => (cabs(q) > cabs(f.L[b]) ? i : b), 0), dc = cabs(freq(g, f.grid[0]))
    a.plots.push(...bode([{ name: 'L', m: f, hue: 0 }], lo, hi)); if (top > 0 && cabs(f.L[top]) > dc * 1.001 && Number.isFinite(cabs(f.L[top]))) a.facts.push(fact('Highest size', `${say(dB(cabs(f.L[top])))} dB at ${say(f.grid[top])} rad/s`)); const half = f.L.findIndex(q => cabs(q) < dc / Math.SQRT2); if (Number.isFinite(dc) && !p.poles.some(q => cabs(q) < 1e-9) && half > 0) a.facts.push(fact('Bandwidth of L, down 3 dB', `${say(f.grid[half])} rad/s`))
    if (v === 'stable' && proper) { const t = f.grid.map((w, i) => { const l = f.L[i]; return [w, cabs(l) / Math.hypot(1 + l[0], l[1])] }), h = t.findIndex(q => q[1] < t[0][1] / Math.SQRT2); if (h > 0) a.facts.push(fact('Bandwidth with feedback, down 3 dB', `${say(t[h][0])} rad/s`)) }
    if (!T) { let k = -20 * (p.poles.filter(q => cabs(q) < 1e-9).length - p.zeros.filter(q => cabs(q) < 1e-9).length); const l = [...p.poles.map(q => ({ w: cabs(q), s: -20, n: 'pole' })), ...p.zeros.map(q => ({ w: cabs(q), s: 20, n: 'zero' }))].filter(q => q.w > 1e-9).sort((b, c) => b.w - c.w), rows = [['lowest', '–', `${say(k)} dB per decade`], ...l.map(q => { k += q.s; return [say(q.w, 5), q.n, `${say(k)} dB per decade`] })]; a.tables.push(table('Corners of the straight lines', ['ω (rad/s)', 'Because of a', 'Slope after it'], rows)) }
    const ks = Array.from({ length: 11 }, (_, i) => lo * (hi / lo) ** (i / 10)); a.tables.push(table('Values', ['ω (rad/s)', 'Size', 'Size (dB)', 'Angle (°)'], ks.map(w => { const i = f.grid.findIndex(q => q >= w * 0.9999), k = cabs(freq(g, w)); return [say(w), say(k), say(dB(k)), say((f.angle[i < 0 ? f.grid.length - 1 : i] * 180) / Math.PI)] })))
  } else if (m === 'nyquist') {
    const near = f.L.filter(q => cabs(q) < 1e6), size = Math.max(1.6, Math.min(6, Math.max(...near.map(cabs)) * 1.15)), path = f.L.map((q): [number, number] => [q[0], q[1]]), runs: [number, number][][] = [[]]; for (const q of path) { if (Math.hypot(...q) > size * 3) { if (runs[runs.length - 1].length) runs.push([]); continue } const c = runs[runs.length - 1], e = c[c.length - 1]; if (!e || Math.hypot(e[0] - q[0], e[1] - q[1]) > size / 260) c.push(q) }
    const all = path.filter(q => Math.hypot(...q) < size * 1.4), x0 = Math.min(-1.5, ...all.map(q => q[0])), x1 = Math.max(0.6, ...all.map(q => q[0])), y1 = Math.max(1.1, ...all.map(q => Math.abs(q[1]))) * 1.06
    const d: Drawing = { title: 'Nyquist plot', shapes: [{ t: 'line', p: Array.from({ length: 121 }, (_, i): [number, number] => [Math.cos((i * Math.PI) / 60), Math.sin((i * Math.PI) / 60)]), look: 'dim' }, ...runs.filter(q => q.length > 1).flatMap((q): Drawing['shapes'] => [{ t: 'line', p: q, look: 'main', name: 'ω above 0', arrow: true }, { t: 'line', p: q.map(([b, c]) => [b, -c]), look: 'third', name: 'ω below 0' }]), { t: 'dot', p: [-1, 0], look: 'other', mark: 'cross', name: '−1' }], box: [x0 - 0.1, -y1, x1 + 0.1, y1], note: 'The dashed circle has the radius 1. The crosses mark −1.'.replace('crosses mark', 'cross marks') }
    let once = 0; d.shapes = d.shapes.map(s => (s.t === 'line' && s.name && ++once > 2 ? { ...s, name: undefined } : s)); a.drawings = [d]
    a.facts.push(fact('Unstable poles of L (P)', String(outside)), fact('Turns around −1, clockwise (N)', say(Zc - outside)), fact('Unstable poles with feedback (Z = N + P)', String(Zc)), fact('Smallest distance to −1', say(Math.min(...f.L.map(q => Math.hypot(q[0] + 1, q[1])))), 'A larger distance means a more robust loop.')); if (p.poles.some(q => Math.abs(T ? cabs(q) - 1 : q[0]) < 1e-9)) a.notes.push('L has a pole on the border, so the path leaves the picture. A large arc to the right closes it, and it is counted in N.')
  } else {
    const pts = f.L.map((q, i): [number, number] => [(f.angle[i] * 180) / Math.PI, dB(cabs(q))]).filter(q => q[1] > -45 && q[1] < 45), xs = pts.map(q => q[0]), turn = Math.round((xs.reduce((s, q) => s + q, 0) / Math.max(1, xs.length) + 180) / 360) * 360, c0 = -180 + turn, lo = Math.min(...xs, c0 - 60), hi = Math.max(...xs, c0 + 60), rings: Drawing['shapes'] = []
    for (const M of [6, 3, 1]) { const k = 10 ** (M / 20), c = -(k * k) / (k * k - 1), R = k / (k * k - 1), l = Array.from({ length: 181 }, (_, i): [number, number] => { const o = (i * Math.PI) / 90, u = c + R * Math.cos(o), w = R * Math.sin(o); let b = (Math.atan2(w, u) * 180) / Math.PI; if (b > 0) b -= 360; return [b + turn, dB(Math.hypot(u, w))] }); rings.push({ t: 'line', p: l, look: 'dim' }) }
    a.drawings = [{ title: 'Nichols chart', shapes: [...rings, { t: 'line', p: pts, look: 'main' }, { t: 'dot', p: [c0, 0], look: 'other', mark: 'cross', name: '' }], box: [lo - 8, Math.max(-46, Math.min(-12, ...pts.map(q => q[1]))), hi + 8, Math.min(46, Math.max(14, ...pts.map(q => q[1])))], stretch: true, note: 'Across: the angle in degrees. Up: the size in decibels. On the dashed lines the loop with feedback has the size 6, 3 and 1 dB, from the inside out.' }]
    const t = f.L.map(l => cabs(l) / Math.hypot(1 + l[0], l[1])), i = t.reduce((b, q, j) => (q > t[b] ? j : b), 0); if (v === 'stable') a.facts.push(fact('Highest size with feedback', `${say(dB(t[i]))} dB at ${say(f.grid[i])} rad/s`))
  }
  a.proof = NUM; return a
}

// ------------------------------------------------------------ root locus
export const LOCI = [pick('draw', 'All gains K from 0 up', 'How the poles of the loop with feedback move when the gain K grows, with the rules for a drawing by hand.'), pick('zeta', 'Find K for a damping ratio', 'The gain at which the slowest swinging pair has the damping ratio ζ.')]
export function solveLocus(r: Reader): NumAnswer {
  const { g, raw } = read(r, 'G', 'the loop L'), T = g.T, x = varOf(g), a = blank(`1+K\\,L(${x})=0,\\quad L(${x})=${toLatex(raw)}`); if (g.delay) throw new MathError('A delay gives endlessly many poles. Replace it by a quotient, such as (1 - s)/(1 + s) for the delay 2.'); if (g.n.length > g.d.length) throw new MathError('L must not have more zeros than poles')
  const p = rootsOf(g), n = order(g), m = g.n.length - 1; if (!n) throw new MathError('L needs at least one pole'); const lead = g.n[m] / g.d[n], size = Math.max(...g.d.map(Math.abs)) / Math.max(...g.n.map(Math.abs)), at = (K: number, was?: P[]) => roots(polyAdd(g.d, g.n, K), was)
  const all = [...p.poles, ...p.zeros], far = Math.max(1, ...all.map(q => Math.max(Math.abs(q[0]), Math.abs(q[1])))) * 1.9, paths: [number, number][][] = [], ks: number[] = [0, ...Array.from({ length: 1400 }, (_, i) => size * 10 ** (-6 + (i / 1399) * 12))]
  let now: P[] = p.poles.map(q => q); const hist: { K: number; z: P[] }[] = [{ K: 0, z: now }]
  for (const K of ks.slice(1)) { let z = at(K, now.length === n ? now : undefined); if (z.length !== n) { now = []; continue } if (now.length === n) { const rest = [...z]; z = now.map(q => { let b = 0; rest.forEach((w, i) => { if (cabs(csub(w, q)) < cabs(csub(rest[b], q))) b = i }); return rest.splice(b, 1)[0] }) } hist.push({ K, z }); now = z }
  for (let i = 0; i < n; i++) { let c: [number, number][] = []; for (const h of hist) { const q = h.z[i], e = c[c.length - 1]; if (Math.hypot(...q) > far * 1.8) { if (c.length > 1) paths.push(c); c = []; continue } if (e && Math.hypot(e[0] - q[0], e[1] - q[1]) > far * 0.6) { if (c.length > 1) paths.push(c); c = [] } if (!e || Math.hypot(e[0] - q[0], e[1] - q[1]) > far / 500) c.push([q[0], q[1]]) } if (c.length > 1) paths.push(c) }
  // Where the border is crossed: L is real and negative there
  const cross: { K: number; w: number; z: P }[] = margins(g, T ? undefined : [far / 1e5, far * 50]).phase.map(q => ({ K: q.gm, w: q.w, z: T ? [Math.cos(q.w * T), Math.sin(q.w * T)] as P : [0, q.w] as P })), s0 = T ? 1 : 0, k0 = -polyAt(g.d, [s0, 0])[0] / polyAt(g.n, [s0, 0])[0]; if (Number.isFinite(k0) && k0 > 1e-12) cross.push({ K: k0, w: 0, z: [s0, 0] })
  cross.sort((b, c) => b.K - c.K); const uniq = cross.filter((q, i) => !i || Math.abs(q.K - cross[i - 1].K) > 1e-7 * q.K), cuts = [0, ...uniq.map(q => q.K)], good = cuts.map((c, i) => verdict(at(i + 1 < cuts.length ? (c + cuts[i + 1]) / 2 : c ? c * 2 : size), T) === 'stable'), ranges = cuts.flatMap((c, i) => (good[i] ? [[c, cuts[i + 1] ?? Infinity]] : [])), rtex = ranges.map(([b, c]) => (c === Infinity ? `K>${tex(b, 6)}` : `${tex(b, 6)}<K<${tex(c, 6)}`)).join('\\ \\text{ or }\\ ')
  const slope = (q: number[]) => q.slice(1).map((c, i) => c * (i + 1)), br = roots(polyAdd(polyMul(slope(g.d), g.n), polyMul(g.d, slope(g.n)), -1)).filter(q => Math.abs(q[1]) < 1e-6 * (1 + cabs(q))).map(q => q[0]).flatMap(q => { const K = -polyAt(g.d, [q, 0])[0] / polyAt(g.n, [q, 0])[0]; return Number.isFinite(K) && K > 1e-9 * size ? [{ q, K }] : [] })
  const zt = (q: P) => { const s: P = T ? [Math.log(cabs(q)) / T, Math.atan2(q[1], q[0]) / T] : q; return -s[0] / cabs(s) }
  let K = NaN
  if (r.q.method === 'zeta') { const zeta = r.value('zeta', 'the damping ratio'); if (!(zeta > 0 && zeta < 1)) throw new MathError('The damping ratio must lie between 0 and 1'); const least = (q: P[]) => Math.min(1, ...q.filter(w => Math.abs(w[1]) > 1e-9 * far).map(zt)); for (let i = 1; i < hist.length; i++) { const b = least(hist[i - 1].z) - zeta, c = least(hist[i].z) - zeta; if (b * c <= 0 && b !== c) { let lo = hist[i - 1].K, hi = hist[i].K; for (let k = 0; k < 60; k++) { const w = (lo + hi) / 2; if ((least(at(w)) - zeta) * b > 0) lo = w; else hi = w } K = (lo + hi) / 2; if (c < 0) break } } if (!Number.isFinite(K)) throw new MathError(`No gain K gives the damping ratio ${say(zeta)}`) }
  else if (r.text('K')) { K = r.value('K', 'the gain K'); if (!(K >= 0)) throw new MathError('K must be 0 or more') }
  const shapes: Drawing['shapes'] = paths.map((q, i) => ({ t: 'line', p: q, look: 'main', ...(i === 0 && { name: 'path of the poles' }) })), e = n - m, sum = (q: P[]) => q.reduce((s, w) => s + w[0], 0), mid = e ? (sum(p.poles) - sum(p.zeros)) / e : 0, turns = e ? Array.from({ length: e }, (_, k) => ((2 * k + (lead > 0 ? 1 : 0)) * 180) / e) : []
  if (e > 1) for (const o of turns) shapes.push({ t: 'line', p: [[mid, 0], [mid + 4 * far * Math.cos((o * Math.PI) / 180), 4 * far * Math.sin((o * Math.PI) / 180)]], look: 'dim' }); if (T) shapes.push({ t: 'line', p: Array.from({ length: 121 }, (_, i): [number, number] => [Math.cos((i * Math.PI) / 60), Math.sin((i * Math.PI) / 60)]), look: 'dim' })
  shapes.push(...p.poles.map((q): Drawing['shapes'][number] => ({ t: 'dot', p: [q[0], q[1]], look: 'main', mark: 'cross' })), ...p.zeros.map((q): Drawing['shapes'][number] => ({ t: 'dot', p: [q[0], q[1]], look: 'main', mark: 'ring' }))); const here = Number.isFinite(K) ? at(K) : null; if (here) shapes.push(...here.map((q): Drawing['shapes'][number] => ({ t: 'dot', p: [q[0], q[1]], look: 'other' })))
  const H = T ? Math.min(far, 2.2) : far; a.drawings = [{ title: 'Root locus', shapes, box: [T ? -H : Math.min(-H, mid - far * 0.2), -H, T ? H : Math.max(H * 0.45, ...all.map(q => q[0] * 1.3)), H], note: `Crosses are poles of L, rings are zeros of L${here ? `, and dots are the poles with feedback for K = ${say(K)}` : ''}. ${T ? 'The dashed circle has the radius 1.' : 'Dashed lines are the directions for large K.'}` }]
  a.answer = r.q.method === 'zeta' ? `K=${tex(K, 6)}` : ranges.length ? rtex : '\\text{never stable for }K>0'; if (r.q.method === 'zeta') a.store = `approx(${text(K, 15)})`; a.ok = ranges.length > 0
  a.say = r.q.method === 'zeta' ? `The pair with the least damping then lies at ${list(here!.filter(q => q[1] > 0 && Math.abs(zt(q) - r.value('zeta', 'ζ')) < 1e-4).slice(0, 1)).replace(/ \+ /, ' ± ')}.` : ranges.length ? 'The loop with feedback is stable for these gains.' : 'At least one pole of the loop with feedback stays on the wrong side for every gain K above 0.'
  if (r.q.method === 'zeta' && ranges.length) a.facts.push(form('Stable for', rtex)); if (here) { a.facts.push(fact(`Poles with feedback for K = ${say(K)}`, list(here))); a.tables.push(poleTable(here, T, `Poles with feedback for K = ${say(K)}`)) }
  a.facts.push(fact('Branches', `${n}, of which ${m} end${m === 1 ? 's' : ''} at a zero and ${e} go${e === 1 ? 'es' : ''} far away`)); if (e) a.facts.push(fact('Directions for large K', `${turns.map(o => `${say(o > 180 ? o - 360 : o)}°`).join(', ')}, from ${say(mid)}`))
  if (br.length) a.facts.push(fact('Where paths meet or part on the real axis', br.map(q => `${say(q.q, 5)} with K = ${say(q.K)}`).join(', '))); if (uniq.length) a.tables.push(table('Crossing the border', ['K', 'Pole there', 'ω (rad/s)'], uniq.map(q => [say(q.K, 6), cx(q.z), say(q.w)])))
  const leave = p.poles.filter(q => q[1] > 1e-9).map(q => { const ang = (l: P[]) => l.filter(w => cabs(csub(w, q)) > 1e-9).reduce((s, w) => s + Math.atan2(q[1] - w[1], q[0] - w[0]), 0); let o = (lead > 0 ? 180 : 0) + ((ang(p.zeros) - ang(p.poles)) * 180) / Math.PI; o = ((((o + 180) % 360) + 360) % 360) - 180; return `${say(o)}° at ${cx(q)}` }); if (leave.length) a.facts.push(fact('Direction in which a path leaves its pole', leave.join(', ')))
  if (here && verdict(here, T) === 'stable') { const L = gainOf(g, K), s = stepOf(L); a.plots.push({ title: `Answer to a step with K = ${say(K)}`, xLabel: 't (s)', series: [trace('y', s.run, 0, !!T)] }); if (s.shape) a.facts.push(...shapeFacts(s.shape)) }
  a.proof = NUM; return a
}
export { asTyped, broken, eigen, horizon, store, tf }
