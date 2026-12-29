import { equationIn } from '../../engine/cas'
import { type Expr, isSym, num } from '../../engine/ast'
import { prepare, type Scope } from '../../engine/evaluate'
import type { NumAnswer, Plot } from '../../engine/numerical/types'
import { toText } from '../../engine/print'
import { OPS } from '../../engine/linalg/index'
import { solverOf } from '../../state/cas'
import { classify } from '../../graph/model'
import type { Block, Of } from '../types'
import { type Code, NoCode, quoted } from './writer'

const NO_CAS = 'Base R has no computer algebra. The Python code has this step.'
const oneLine = (t: string) => t.replace(/\s*\n\s*/g, '; ')
export function calc(c: Code, src: string) {
  let e = c.read(src); const name = toText(e)
  if (e.k === 'rel' && e.op === '=' && e.l.k === 'sym' && !['e', 'i', 'pi'].includes(e.l.name) && !freeOf(c, e.r).length) e = { k: 'assign', name: e.l.name, params: null, value: e.r }
  if (e.k === 'assign') {
    if (e.params) { c.defineFn(e.name); c.fn(e.name, e.params, e.value); return }
    const v = c.expr(e.value), s = c.shape(e.value); c.assign(e.name, c.whole(e.value, v)); c.define(e.name, s); return
  }
  if (e.k === 'rel') { c.show(name, c.solve(e, undefined).s); return }
  c.show(name, c.expr(e))
}
// ------------------------------------------------------------------ solvers
export function cas(c: Code, b: Of<'cas'>) {
  const q = b.fields, t = solverOf(b.solver), f = q.f ?? '', py = c.py
  const list = (x: string) => x.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean), eqs = f.split('\n').map(s => s.trim()).filter(Boolean)
  const title = `${t.name}: ${oneLine(f)}`, read = (s: string) => equationIn(s, c.scope)
  const v = (or = 'x') => { if (q.v?.trim()) return q.v.trim(); const free = freeOf(c, read(f)); return free.length === 1 || !free.includes(or) ? free[0] ?? or : or }
  const inX = (s: string, x: string) => { const l = c.letter(x); return c.expr(read(s), new Map([[x, l]])) }
  if (b.solver === 'ode' || b.solver === 'odes') return odes(c, title, eqs, q.v?.trim() || '', q.c ?? '')
  if (py) {
    c.use('sp')
    switch (b.solver) {
      case 'equation': case 'inequality': { const x = v(); c.show(title, c.solve(read(f), { k: 'sym', name: x }).s); return }
      case 'system': { const es = eqs.map(read), names = q.v?.trim() ? list(q.v) : [...new Set(es.flatMap(e => freeOf(c, e)))], env = new Map(names.map(n => [n, c.letter(n)])); c.show(title, `sp.solve([${es.map(e => c.zero(e, env)).join(', ')}], [${[...env.values()].join(', ')}], dict=True)`); return }
      case 'numeric': { const x = v(), l = c.letter(x); c.show(title, `sp.nsolve(${c.zero(read(f), new Map([[x, l]]))}, ${l}, ${c.expr(read(q.a || '1'))})`); return }
      case 'simplify': case 'expand': case 'factor': c.show(title, `sp.${b.solver}(${c.expr(read(f))})`); return
      case 'substitute': { const x = v(), l = c.letter(x); c.show(title, `sp.simplify((${inX(f, x)}).subs(${l}, ${c.expr(read(q.a || '0'))}))`); return }
      case 'divide': c.put(`quotient, rest = sp.div(${c.expr(read(f))}, ${c.expr(read(q.g ?? '1'))})`); c.show('Quotient', 'quotient'); c.show('Remainder', 'rest'); return
      case 'gcd': { const a = c.expr(read(f)), z = c.expr(read(q.g ?? '1')); c.show('Greatest common divisor', `sp.gcd(${a}, ${z})`); c.show('Least common multiple', `sp.factor(sp.lcm(${a}, ${z}))`); return }
      case 'apart': { const x = v(); c.show(title, `sp.apart(${inX(f, x)}, ${c.letter(x)})`); return }
      case 'derivative': { const x = v(), l = c.letter(x), d = `sp.diff(${inX(f, x)}, ${l}${q.n && q.n !== '1' ? `, ${q.n}` : ''})`; c.show(title, `sp.simplify(${d})`); if (q.a?.trim()) c.show(`At ${x} = ${q.a}`, `${d}.subs(${l}, ${c.expr(read(q.a))})`); return }
      case 'indefinite': { const x = v(); c.show(title, `sp.integrate(${inX(f, x)}, ${c.letter(x)})`); return }
      case 'integral': { const x = v(), l = c.letter(x); c.show(title, `sp.integrate(${inX(f, x)}, (${l}, ${c.expr(read(q.a || '0'))}, ${c.expr(read(q.b || '1'))}))`); return }
      case 'limit': { const x = v(), l = c.letter(x), a = c.expr(read(q.a || '0')), side = /right|\+/.test(q.n ?? '') ? '+' : /left|-/.test(q.n ?? '') ? '-' : '+-'; c.show(title, `sp.limit(${inX(f, x)}, ${l}, ${a}${/oo$/.test(a) ? '' : `, "${side}"`})`); return }
      case 'series': { const x = v(), l = c.letter(x); c.show(title, `sp.series(${inX(f, x)}, ${l}, ${c.expr(read(q.a || '0'))}, ${q.n || 6} + 1)`); return }
      case 'sum': case 'product': { const x = v('k'), l = c.letter(x); c.show(title, `sp.${b.solver === 'sum' ? 'summation' : 'product'}(${inX(f, x)}, (${l}, ${c.expr(read(q.a || '1'))}, ${c.expr(read(q.b || '10'))}))`); return }
      case 'continuity': { const x = v(), l = c.letter(x); c.put('from sympy.calculus.util import continuous_domain'); c.show(title, `continuous_domain(${inX(f, x)}, ${l}, sp.S.Reals)`); return }
      case 'field': {
        const e = read(f), parts = partsOf(e), X = ['x', 'y', 'z'].map(n => c.letter(n)), env = new Map(['x', 'y', 'z'].map((n, i) => [n, X[i]]))
        if (!parts) { const s = c.expr(e, env), used = freeOf(c, e).includes('z') ? X : X.slice(0, 2); c.show(`Gradient of ${f}`, `sp.Matrix([sp.diff(${s}, q) for q in (${used.join(', ')})])`); return }
        c.put(`F = [${parts.map(p => c.expr(p, env)).join(', ')}${parts.length === 2 ? ', sp.Integer(0)' : ''}]`, `X = [${X.join(', ')}]`); c.show('Divergence', 'sum(sp.diff(F[k], X[k]) for k in range(3))'); c.show('Curl', 'sp.Matrix([sp.diff(F[2], X[1]) - sp.diff(F[1], X[2]), sp.diff(F[0], X[2]) - sp.diff(F[2], X[0]), sp.diff(F[1], X[0]) - sp.diff(F[0], X[1])])'); return
      }
      case 'line': case 'surface': {
        const e = read(f), P = partsOf(read(q.g ?? '')); if (!P) throw new NoCode('The path or surface could not be read')
        const names = (q.v?.trim() || (b.solver === 'line' ? 't' : 'u\nv')).split('\n').map(s => s.trim()), env = new Map(names.map(n => [n, c.letter(n)])), l = names.map(n => env.get(n)!), F = partsOf(e), lim = (s = '') => s.split('\n').map(x => c.expr(read(x || '0'), env)), A = lim(q.a), B = lim(q.b)
        const X = ['x', 'y', 'z'].map(n => c.letter(n)), xs = new Map(['x', 'y', 'z'].map((n, i) => [n, X[i]]))
        c.put(`path = sp.Matrix([${P.map(p => c.expr(p, env)).join(', ')}${P.length === 2 ? ', 0' : ''}])`, `there = dict(zip((${X.join(', ')}), path))`)
        const field = F ? `sp.Matrix([${F.map(p => c.expr(p, xs)).join(', ')}${F.length === 2 ? ', 0' : ''}]).subs(there)` : `sp.sympify(${c.expr(e, xs)}).subs(there)`
        if (b.solver === 'line') { c.put(`step = path.diff(${l[0]})`); c.show(title, `sp.integrate(sp.simplify(${F ? `(${field}).dot(step)` : `${field} * sp.sqrt(step.dot(step))`}), (${l[0]}, ${A[0]}, ${B[0]}))`) }
        else { c.put(`normal = path.diff(${l[0]}).cross(path.diff(${l[1]}))`); c.show(title, `sp.integrate(sp.simplify(${F ? `(${field}).dot(normal)` : `${field} * sp.sqrt(sp.simplify(normal.dot(normal)))`}), (${l[0]}, ${A[0]}, ${B[0]}), (${l[1]}, ${A[1]}, ${B[1]}))`) }
        return
      }
      case 'multi': {
        const names = (q.v ?? 'y\nx').split('\n').map(s => s.trim()).filter(Boolean), kind = q.n?.trim() ?? '', env = new Map(names.map(n => [n, c.letter(n)])), lim = (s = '') => s.split('\n').map(x => c.expr(read(x || '0'), env)), A = lim(q.a), B = lim(q.b)
        if (kind && !/^cart/.test(kind)) throw new NoCode('Only integrals over x, y and z are written as code')
        c.show(title, `sp.integrate(${c.expr(read(f), env)}, ${names.map((n, i) => `(${env.get(n)}, ${A[i]}, ${B[i]})`).join(', ')})`); return
      }
    }
    throw new NoCode('This solver has no counterpart in Python here')
  }
  switch (b.solver) {
    case 'equation': c.show(title, c.solve(read(f), { k: 'sym', name: v() }).s); return
    case 'numeric': { const x = v(), l = c.letter(x); c.show(title, `${c.help('near')}(function(${l}) ${c.zero(read(f), new Map([[x, l]]))}, ${c.expr(read(q.a || '1'))})`); return }
    case 'derivative': {
      const x = v(), l = c.letter(x), n = Number(q.n || 1), s = c.expr(prepare(f, [x], c.scope), new Map([[x, l]]))
      if (!/^(?:[\w.\s+\-*/^()]|,)*$/.test(s) || /ifelse|abs\(|floor|sign\(|function/.test(s) || !(n >= 1 && n <= 9)) throw new NoCode('The function D() of R does not know every function in this formula')
      c.put(`f <- quote(${s})`, ...Array.from({ length: n }, () => `f <- D(f, ${quoted(l)})`)); c.show(title, 'f'); if (q.a?.trim()) { c.put(`${l} <- ${c.expr(read(q.a))}`); c.define(x, 'one'); c.show(`At ${x} = ${q.a}`, 'eval(f)') } return
    }
    case 'integral': c.show(title, c.expr({ k: 'fn', name: 'integral', a: [read(f), { k: 'sym', name: v() }, read(q.a || '0'), read(q.b || '1')] })); return
    case 'sum': case 'product': c.show(title, c.expr({ k: 'fn', name: b.solver === 'sum' ? 'sum' : 'prod', a: [read(f), { k: 'sym', name: v('k') }, read(q.a || '1'), read(q.b || '10')] })); return
  }
  throw new NoCode(NO_CAS)
}
export function freeOf(c: Code, e: Expr): string[] {
  const out = new Set<string>(), go = (x: Expr) => { if (x.k === 'sym') { if (!['pi', 'e', 'i', 'inf'].includes(x.name) && !Object.hasOwn(c.scope.vars, x.name)) out.add(x.name) } else if (x.k === 'rel') { go(x.l); go(x.r) } else if (x.k === 'neg') go(x.x); else if (x.k === 'div') { go(x.n); go(x.d) } else if (x.k === 'pow') { go(x.b); go(x.e) } else if (x.k === 'mat') x.rows.flat().forEach(go); else if ('a' in x) x.a.forEach(go) }
  go(e); return [...out]
}
/** The parts of (a, b, c). */
export const partsOf = (e: Expr): readonly Expr[] | null => (e.k === 'list' ? e.a : e.k === 'mat' ? (e.rows.length === 1 ? e.rows[0] : e.rows.every(r => r.length === 1) ? e.rows.map(r => r[0]) : null) : null)
/** Differential equations: y'' becomes a symbol of its own, so the rest of the line can be read as a formula. */
interface Ode { names: string[]; order: Map<string, number>; right: Expr[]; t: string; start: Map<string, Expr>; at: Expr | null }
export function readOdes(c: Code, eqs: string[], on: string, starts: string, solve = true): Ode {
  const text = eqs.map(s => s.replace(/[′’]/g, "'").replace(/″/g, "''").replace(/d\^?(\d)?\s*([A-Za-z])\s*\/\s*d\s*([A-Za-z])(?:\^\d)?/g, (_, n, y, x) => { on ||= x; return `${y}${"'".repeat(Number(n || 1))}` })), order = new Map<string, number>()
  for (const s of text) for (const m of s.matchAll(/([A-Za-z]\w*?)('+)/g)) order.set(m[1], Math.max(order.get(m[1]) ?? 0, m[2].length))
  if (!order.size) throw new NoCode('The equation has no derivative that could be read')
  const names = [...order.keys()], mark = (s: string) => s.replace(/([A-Za-z]\w*?)('+)(?:\s*\(\s*\w+\s*\))?/g, (_, y, d) => `(${y}_${d.length})`)
  const start = new Map<string, Expr>(); let at: Expr | null = null
  for (const m of starts.matchAll(/([A-Za-z]\w*?)\s*('*)\s*\(([^()]*)\)\s*=\s*([^,;\n]+)/g)) { at = c.read(m[3]); start.set(`${m[1]}_${m[2].length}`, c.read(m[4])) }
  const vars = names.flatMap(n => [n, ...Array.from({ length: order.get(n)! }, (_, k) => `${n}_${k + 1}`)]), saved: Scope = c.scope
  const hidden = { ...saved, vars: Object.fromEntries(Object.entries(saved.vars).filter(([k]) => !names.includes(k))) }
  const read = (s: string) => prepareLoose(s, vars, hidden), sides = text.map(s => { const m = mark(s).split('='); if (m.length !== 2) throw new NoCode('An equation needs one equals sign'); return [read(m[0]), read(m[1])] as const })
  const t = on || (names.includes('x') ? 't' : [...sides.flat()].some(e => freeOf({ scope: hidden } as Code, e).includes('t')) ? 't' : 'x')
  const right = names.map(n => { const top = `${n}_${order.get(n)}`, i = sides.findIndex(([l]) => isSym(l, top)); if (i >= 0) return sides[i][1]; if (!solve) return sides[0][1]; return top0(sides, top) })
  return { names, order, right, t, start, at }
}
const prepareLoose = (s: string, vars: string[], scope: Scope) => prepare(s, vars, scope)
/** The highest derivative on its own, when it stands in a straight line in the equation: a y'' + b = 0. */
function top0(sides: (readonly [Expr, Expr])[], top: string): Expr {
  const has = (e: Expr): boolean => e.k === 'sym' ? e.name === top : e.k === 'neg' ? has(e.x) : e.k === 'div' ? has(e.n) || has(e.d) : e.k === 'pow' ? has(e.b) || has(e.e) : 'a' in e ? e.a.some(has) : false
  const put = (e: Expr, v: Expr): Expr => e.k === 'sym' ? (e.name === top ? v : e) : e.k === 'neg' ? { ...e, x: put(e.x, v) } : e.k === 'div' ? { ...e, n: put(e.n, v), d: put(e.d, v) } : e.k === 'add' || e.k === 'mul' ? { ...e, a: e.a.map(q => put(q, v)) } : e
  const s = sides.find(([l, r]) => has(l) || has(r)); if (!s) throw new NoCode('The equation could not be solved for its highest derivative')
  const straight = (e: Expr): boolean => !has(e) || e.k === 'sym' || (e.k === 'neg' ? straight(e.x) : e.k === 'add' ? e.a.every(straight) : e.k === 'mul' ? e.a.filter(has).length === 1 && e.a.every(straight) : e.k === 'div' ? !has(e.d) && straight(e.n) : false)
  if (!straight(s[0]) || !straight(s[1])) throw new NoCode('The equation could not be solved for its highest derivative')
  const F = (v: Expr): Expr => ({ k: 'add', a: [put(s[0], v), { k: 'neg', x: put(s[1], v) }] }), zero = F(num(0))
  return { k: 'div', n: { k: 'neg', x: zero }, d: { k: 'add', a: [F(num(1)), { k: 'neg', x: zero }] } }
}
function odes(c: Code, title: string, eqs: string[], on: string, starts: string) {
  if (!c.py) throw new NoCode(NO_CAS)
  const q = readOdes(c, eqs, on, starts), t = c.letter(q.t); c.use('sp')
  const env = new Map([[q.t, t]]); q.names.forEach((n, i) => { const f = `${c.safe(n)}${i >= 0 ? '_of' : ''}`; c.put(`${f} = sp.Function(${quoted(n)})`); env.set(n, `${f}(${t})`); for (let k = 1; k <= q.order.get(n)!; k++) env.set(`${n}_${k}`, `${f}(${t}).diff(${t}${k > 1 ? `, ${k}` : ''})`) })
  const eq = q.names.map((n, i) => `sp.Eq(${env.get(`${n}_${q.order.get(n)}`)}, ${c.expr(q.right[i], env)})`), at = q.at && c.expr(q.at), ics = [...q.start].map(([k, v]) => { const m = /^(.*)_(\d+)$/.exec(k)!, f = `${c.safe(m[1])}_of`; return `${m[2] === '0' ? `${f}(${at})` : `${f}(${t}).diff(${t}${+m[2] > 1 ? `, ${m[2]}` : ''}).subs(${t}, ${at})`}: ${c.expr(v)}` })
  const one = q.names.length === 1; c.put(`answer = ${one ? 'sp.dsolve' : 'sp.dsolve'}(${one ? eq[0] : `[${eq.join(', ')}]`}${ics.length ? `, ics={${ics.join(', ')}}` : ''})`); if (one) c.show(title, 'answer'); else c.put('for line in answer:', '    print(line)')
}
// ------------------------------------------------------------------ matrices
export function matrix(c: Code, b: Of<'matrix'>) {
  const op = OPS.find(o => o.id === b.op)!, mat = (s: string) => { const e = c.read(s), m = c.expr(e); return c.shape(e) === 'mat' ? m : c.py ? `sp.Matrix(${m})` : `as.matrix(${m})` }
  const set = (n: string, v: string) => c.put(c.py ? `${n} = ${v}` : `${n} <- ${v}`); set('A', mat(b.A)); if (op.needs === 'AB') set('B', mat(b.B ?? '1')); const k = b.n ?? '2'
  const show = (n: string, v: string) => c.show(n, v), py = c.py, num2 = (s: string) => { c.use('np'); return `np.array(${s}.evalf(), dtype=float)` }
  c.say(op.label); if (py) c.use('sp')
  const P: Record<string, () => void> = {
    add: () => show('A + B', 'A + B'), subtract: () => show('A - B', 'A - B'), sub: () => show('A - B', 'A - B'), multiply: () => show('A B', 'A * B'), mul: () => show('A B', 'A * B'), scale: () => show('k A', `${c.expr(c.read(k))} * A`), power: () => show(`A^${k}`, `A**${k}`),
    transpose: () => show('Transpose', 'A.T'), ctranspose: () => show('Conjugate transpose', 'A.H'), det: () => show('Determinant', 'A.det()'), inverse: () => show('Inverse', 'A.inv()'), pinv: () => show('Pseudoinverse', 'A.pinv()'),
    properties: () => { show('Rank', 'A.rank()'); show('Norm', 'A.norm()'); show('Symmetric', 'str(A.is_symmetric())'); c.put('if A.is_square:'); c.help('show'); c.put('    show("Determinant", A.det())', '    show("Trace", A.trace())') },
    rref: () => { c.put('R, pivots = A.rref()'); show('Reduced row echelon form', 'R') }, ref: () => show('Row echelon form', 'A.echelon_form()'),
    eigen: () => { c.help('show'); c.put('for value, times, vectors in A.eigenvects():', '    show("Eigenvalue", value)', '    print("    counts", times, "with vectors", [list(v) for v in vectors])') },
    charpoly: () => { const l = c.letter('lambda'); show('Characteristic polynomial', `A.charpoly(${l}).as_expr()`); show('Factored', `sp.factor(A.charpoly(${l}).as_expr())`) },
    plu: () => { c.put('L, U, swaps = A.LUdecomposition()'); show('L', 'L'); show('U', 'U'); show('Rows that change places', 'swaps') }, qr: () => { c.put('Q, R = A.QRdecomposition()'); show('Q', 'Q'); show('R', 'R') }, cholesky: () => show('L', 'A.cholesky()'), ldl: () => { c.put('L, D = A.LDLdecomposition()'); show('L', 'L'); show('D', 'D') },
    eigdecomp: () => { c.put('P, D = A.diagonalize()'); show('P', 'P'); show('D', 'D') }, jordan: () => { c.put('P, J = A.jordan_form()'); show('P', 'P'); show('J', 'J') },
    svd: () => { c.put(`U, s, Vt = np.linalg.svd(${num2('A')})`); show('U', 'U'); show('Singular values', 's'); show('V transposed', 'Vt') }, schur: () => { c.use('linalg'); c.put(`T, Q = linalg.schur(${num2('A')}, output="complex")`); show('Q', 'Q'); show('T', 'T') }, hessenberg: () => { c.use('linalg'); c.put(`H, Q = linalg.hessenberg(${num2('A')}, calc_q=True)`); show('Q', 'Q'); show('H', 'H') }, polar: () => { c.use('linalg'); c.put(`U, P = linalg.polar(${num2('A')})`); show('U', 'U'); show('P', 'P') },
    expm: () => { c.use('linalg'); show('Exponential', `linalg.expm(${num2('A')})`) }, logm: () => { c.use('linalg'); show('Logarithm', `linalg.logm(${num2('A')})`) }, sqrtm: () => { c.use('linalg'); show('Square root', `linalg.sqrtm(${num2('A')})`) },
    hadamard: () => show('Element by element', 'A.multiply_elementwise(B)'), kron: () => show('Kronecker product', 'sp.kronecker_product(A, B)'), 'gauss-jordan': () => show('Solution', 'A.LUsolve(B)'), 'solve-lu': () => show('Solution', 'A.LUsolve(B)'), cramer: () => show('Solution', 'A.LUsolve(B)'), 'solve-qr': () => show('Solution', 'A.QRsolve(B)'), 'solve-svd': () => show('Solution', 'A.pinv() * B'), 'gauss-seidel': () => { c.say('Solved directly. The steps of the iteration are not repeated.'); show('Solution', 'A.LUsolve(B)') }, 'gram-schmidt': () => show('Orthogonal vectors', '[list(v) for v in sp.GramSchmidt([A.col(k) for k in range(A.cols)])]'),
    gauss: () => { c.put('unknowns = sp.symbols(f"x1:{A.cols + 1}")'); show('Solutions', 'sp.linsolve((A, B[:, 0]), *unknowns)') }, jacobi: () => { c.say('Solved directly. The steps of the iteration are not repeated.'); show('Solution', 'A.LUsolve(B)') }, cg: () => { c.say('Solved directly. The steps of the iteration are not repeated.'); show('Solution', 'A.LUsolve(B)') }, lsq: () => show('Least squares', 'A.pinv() * B'),
    spaces: () => { for (const [n, m] of [['Row space', 'rowspace'], ['Column space', 'columnspace'], ['Null space', 'nullspace']]) show(n, `[list(v) for v in A.${m}()]`); show('Left null space', '[list(v) for v in A.T.nullspace()]') }, independence: () => show('Columns are independent', 'str(A.rank() == A.cols)'), projection: () => show('Projection', 'A * A.pinv() * B'), similar: () => show('B^-1 A B', 'B.inv() * A * B'),
  }
  const R: Record<string, () => void> = {
    add: () => show('A + B', 'A + B'), subtract: () => show('A - B', 'A - B'), sub: () => show('A - B', 'A - B'), multiply: () => show('A B', 'A %*% B'), mul: () => show('A B', 'A %*% B'), scale: () => show('k A', `${c.expr(c.read(k))} * A`), power: () => show(`A^${k}`, `${c.help('mpower')}(A, ${k})`),
    transpose: () => show('Transpose', 't(A)'), ctranspose: () => show('Conjugate transpose', 'Conj(t(A))'), det: () => show('Determinant', 'det(A)'), inverse: () => show('Inverse', 'solve(A)'), pinv: () => show('Pseudoinverse', `${c.help('pinv')}(A)`),
    properties: () => { show('Rank', 'qr(A)$rank'); show('Norm', 'sqrt(sum(A^2))'); show('Symmetric', 'isSymmetric(A)'); c.put('if (nrow(A) == ncol(A)) print(c(determinant = det(A), trace = sum(diag(A))))') }, rref: () => show('Reduced row echelon form', `${c.help('rref')}(A)`),
    eigen: () => show('Eigenvalues and eigenvectors', 'eigen(A)'), eigdecomp: () => { c.put('e <- eigen(A)'); show('P', 'e$vectors'); show('D', 'diag(e$values)') }, charpoly: () => show('Numbers in front of the powers, from the highest down', 'Re(Reduce(function(p, r) c(p, 0) - c(0, r * p), eigen(A)$values, 1))'),
    qr: () => { c.put('q <- qr(A)'); show('Q', 'qr.Q(q)'); show('R', 'qr.R(q)') }, cholesky: () => show('L', 't(chol(A))'), svd: () => show('Singular values', 'svd(A)'), expm: () => show('Exponential', `${c.help('expm')}(A)`),
    hadamard: () => show('Element by element', 'A * B'), kron: () => show('Kronecker product', 'kronecker(A, B)'), 'gauss-jordan': () => show('Solution', 'solve(A, B)'), 'solve-lu': () => show('Solution', 'solve(A, B)'), cramer: () => show('Solution', 'solve(A, B)'), 'solve-qr': () => show('Solution', 'qr.solve(A, B)'), 'solve-svd': () => show('Solution', `${c.help('pinv')}(A) %*% B`), 'gauss-seidel': () => { c.say('Solved directly. The steps of the iteration are not repeated.'); show('Solution', 'solve(A, B)') },
    gauss: () => show('Solution', 'solve(A, B)'), jacobi: () => { c.say('Solved directly. The steps of the iteration are not repeated.'); show('Solution', 'solve(A, B)') }, cg: () => { c.say('Solved directly. The steps of the iteration are not repeated.'); show('Solution', 'solve(A, B)') }, lsq: () => show('Least squares', 'qr.solve(A, B)'), independence: () => show('Columns are independent', 'qr(A)$rank == ncol(A)'), projection: () => show('Projection', `A %*% ${c.help('pinv')}(A) %*% B`), similar: () => show('B^-1 A B', 'solve(B) %*% A %*% B'),
  }
  const f = (py ? P : R)[b.op]; if (!f) throw new NoCode(`${op.label} has no counterpart in ${py ? 'Python' : 'base R'} here`)
  f()
}
// -------------------------------------------------------------------- graphs
export const COLORS = ['#1f5fd0', '#c0267e', '#0a7a53', '#a16207', '#6b4bd6', '#c2410c', '#0e7490', '#14161d']
const text = (n: number) => String(+n.toPrecision(12)), vec = (c: Code, v: number[]) => (c.py ? `[${v.map(text).join(', ')}]` : `c(${v.map(text).join(', ')})`)
export function graph(c: Code, b: Of<'graph'>) {
  const lim = b.view.map((t, i) => { try { return c.expr(c.read(t)) } catch { return ['-10', '10', '-6', '6'][i] } }), py = c.py, W = { solid: '-', dashed: '--', dotted: ':' }, R = { solid: 1, dashed: 2, dotted: 3 }
  const n = (s: string) => (py ? (/^-?[\d.]+$/.test(s) ? s : `float(${s})`) : s), [x0, x1, y0, y1] = lim.map(n), lines = b.lines.filter(l => l.src.trim())
  if (py) { c.use('np', 'plt'); c.put('fig, ax = plt.subplots()', `xs = np.linspace(${x0}, ${x1}, 2001)`) } else c.put(`plot(NA, xlim = c(${x0}, ${x1}), ylim = c(${y0}, ${y1}), xlab = ${quoted(b.names[0] || 'x')}, ylab = ${quoted(b.names[1] || 'y')}, main = ${quoted(b.title)}${b.square ? ', asp = 1' : ''}${b.logX || b.logY ? `, log = "${b.logX ? 'x' : ''}${b.logY ? 'y' : ''}"` : ''})`, 'grid(); abline(h = 0, v = 0, col = "gray40")', `xs <- seq(${x0}, ${x1}, length.out = 2001)`)
  const scope: Scope = c.scope, bad: string[] = []
  lines.forEach(l => {
    const e = c.attempt(() => {
      const p = classify(l.src, scope), col = COLORS[l.color % 8], label = l.label || oneLine(l.src), style = py ? `color="${col}", linewidth=${l.width}, linestyle="${W[l.style]}", label=${quoted(label)}` : `col = "${col}", lwd = ${l.width}, lty = ${R[l.style]}`
      const num1 = (x: Expr, v: string[]) => c.numeric(x, v), all = (f: string, v: string) => (py ? `np.broadcast_to(${f}(${v}), ${v}.shape)` : `${f}(${v})`), set = (n: string, v: string) => c.put(py ? `${n} = ${v}` : `${n} <- ${v}`)
      const ends = () => l.range.map((t, i) => { try { return n(c.expr(c.read(t))) } catch { return i ? (py ? '2 * np.pi' : '2 * pi') : '0' } }), along = () => { const [a, z] = ends(); set('ts', py ? `np.linspace(${a}, ${z}, 2001)` : `seq(${a}, ${z}, length.out = 2001)`) }, vars = 'x y t r theta'.split(' ')
      const raw = prepare(l.src, vars, scope), cut = raw.k === 'fn' && raw.name === 'restrict' ? raw : null, tuple = partsOf(cut ? cut.a[0] : raw), kept = (x: Expr): Expr => (cut ? { ...cut, a: [x, cut.a[1]] } : x)
      c.say(oneLine(l.src))
      if (p.missing.length) throw new NoCode(`${p.missing.join(' and ')} ${p.missing.length > 1 ? 'have' : 'has'} no value`)
      if (p.kind === 'function' || p.kind === 'functionY') { const v = p.kind === 'function' ? 'x' : 'y', free = raw.k === 'assign' && raw.params ? raw.params[0] : v; set('f', num1(p.expr!, [free])); if (v === 'x') c.put(py ? `ax.plot(xs, ${all('f', 'xs')}, ${style})` : `lines(xs, f(xs), ${style})`); else { set('ys', py ? `np.linspace(${y0}, ${y1}, 2001)` : `seq(${y0}, ${y1}, length.out = 2001)`); c.put(py ? `ax.plot(${all('f', 'ys')}, ys, ${style})` : `lines(f(ys), ys, ${style})`) } }
      else if (p.kind === 'points') { const q = p.points!; c.put(py ? `ax.plot(${vec(c, q.map(v => v[0]))}, ${vec(c, q.map(v => v[1]))}, "o", color="${col}", label=${quoted(label)})` : `points(${vec(c, q.map(v => v[0]))}, ${vec(c, q.map(v => v[1]))}, pch = 19, col = "${col}")`) }
      else if (p.kind === 'parametric' && tuple) { along(); set('f', num1(kept(tuple[0]), ['t'])); set('g', num1(kept(tuple[1]), ['t'])); c.put(py ? `ax.plot(${all('f', 'ts')}, ${all('g', 'ts')}, ${style})` : `lines(f(ts), g(ts), ${style})`) }
      else if (p.kind === 'polar' && p.expr) { along(); set('f', num1(p.expr, ['theta'])); c.put(...(py ? [`rs = ${all('f', 'ts')}`, `ax.plot(rs * np.cos(ts), rs * np.sin(ts), ${style})`] : ['rs <- f(ts)', `lines(rs * cos(ts), rs * sin(ts), ${style})`])) }
      else if (p.kind === 'implicit' || p.kind === 'inequality') {
        const d = p.expr ?? (raw.k === 'rel' ? { k: 'add' as const, a: [raw.l, { k: 'neg' as const, x: raw.r }] } : null); if (!d || (p.kind === 'inequality' && raw.k === 'rel' && raw.l.k === 'rel')) throw new NoCode('This line has no counterpart'); const less = raw.k === 'rel' && String(raw.op).startsWith('<')
        set('f', num1(d, ['x', 'y'])); if (py) c.put(`X, Y = np.meshgrid(np.linspace(${x0}, ${x1}, 401), np.linspace(${y0}, ${y1}, 401))`, 'Z = np.broadcast_to(f(X, Y), X.shape)', ...(p.kind === 'inequality' ? [`ax.contourf(X, Y, Z, levels=[${less ? '-np.inf, 0' : '0, np.inf'}], colors="${col}", alpha=0.25)`] : []), `ax.contour(X, Y, Z, levels=[0], colors="${col}", linewidths=${l.width})`)
        else c.put(`gx <- seq(${x0}, ${x1}, length.out = 401); gy <- seq(${y0}, ${y1}, length.out = 401); z <- outer(gx, gy, f)`, ...(p.kind === 'inequality' ? [`image(gx, gy, ifelse(z ${less ? '<' : '>'} 0, 1, NA), col = adjustcolor("${col}", 0.25), add = TRUE)`] : []), `contour(gx, gy, z, levels = 0, drawlabels = FALSE, add = TRUE, ${style})`)
      } else throw new NoCode('This kind of line has no counterpart')
    })
    if (e) { bad.push(`${oneLine(l.src)}: ${e}`); c.say(`Left out: ${oneLine(l.src)}. ${e}`) }
  })
  if (bad.length === lines.length) throw new NoCode(bad[0] ?? 'The graph is empty')
  if (py) c.put(`ax.set(xlim=(${x0}, ${x1}), ylim=(${y0}, ${y1}), xlabel=${quoted(b.names[0] || 'x')}, ylabel=${quoted(b.names[1] || 'y')}, title=${quoted(b.title)}${b.logX ? ', xscale="log"' : ''}${b.logY ? ', yscale="log"' : ''})`, ...(b.square ? ['ax.set_aspect("equal")'] : []), 'ax.grid(True, alpha=0.3)', 'if ax.get_legend_handles_labels()[0]:', '    ax.legend()')
}
// ------------------------------------------------- charts from their numbers
const MOST = 1500
export function chart(c: Code, p: Plot): boolean {
  const s = p.series.filter(q => q.points.length); if (!s.length) return false
  const py = c.py, thin = (l: [number, number][]) => { const k = Math.ceil(l.length / MOST); return k > 1 ? l.filter((_, i) => i % k === 0) : l }, bad = (v: number) => !Number.isFinite(v), v = (l: number[]) => (py ? `[${l.map(x => (bad(x) ? 'np.nan' : text(x))).join(', ')}]` : `c(${l.map(x => (bad(x) ? 'NA' : text(x))).join(', ')})`), all = s.flatMap(q => q.points), xs = all.map(q => q[0]).filter(x => !bad(x)), ys = all.map(q => q[1]).filter(x => !bad(x))
  if (!xs.length || !ys.length) return false
  const y0 = ys.reduce((a, b) => Math.min(a, b)), y1 = ys.reduce((a, b) => Math.max(a, b)), x0 = xs.reduce((a, b) => Math.min(a, b)), x1 = xs.reduce((a, b) => Math.max(a, b)); c.say(p.title)
  if (py) { c.use('np', 'plt'); c.put('fig, ax = plt.subplots()') } else c.put(`plot(NA, xlim = c(${text(x0)}, ${text(x1)}), ylim = c(${text(Math.min(y0, p.logY ? y0 : 0))}, ${text(y1)}), xlab = ${quoted(p.xLabel)}, ylab = ${quoted(p.yLabel ?? '')}, main = ${quoted(p.title)}${p.logX || p.logY ? `, log = "${p.logX ? 'x' : ''}${p.logY ? 'y' : ''}"` : ''})`)
  s.forEach((q, i) => { const l = thin(q.points), col = COLORS[i % 8], X = v(l.map(t => t[0])), Y = v(l.map(t => t[1])), dots = q.dots && !q.line; c.put(py ? (q.stem ? `ax.vlines(${X}, 0, ${Y}, color="${col}", label=${quoted(q.name)})` : `ax.plot(${X}, ${Y}, ${dots ? '"o", ' : ''}color="${col}", label=${quoted(q.name)})`) : q.stem ? `points(${X}, ${Y}, type = "h", col = "${col}")` : `${dots ? 'points' : 'lines'}(${X}, ${Y}, col = "${col}"${dots ? ', pch = 19' : ''})`) })
  if (py) c.put(`ax.set(title=${quoted(p.title)}, xlabel=${quoted(p.xLabel)}, ylabel=${quoted(p.yLabel ?? '')}${p.logX ? ', xscale="log"' : ''}${p.logY ? ', yscale="log"' : ''})`, 'ax.legend()'); else if (s.length > 1) c.put(`legend("topright", legend = c(${s.map(q => quoted(q.name)).join(', ')}), col = c(${s.map((_, i) => `"${COLORS[i % 8]}"`).join(', ')}), lty = 1, bty = "n")`)
  return true
}
export function answerCharts(c: Code, a: NumAnswer | undefined): number { return (a?.plots ?? []).slice(0, 6).filter(p => chart(c, p)).length }
export type AnyBlock = Block
