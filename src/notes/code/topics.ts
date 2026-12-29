import type { Expr } from '../../engine/ast'
import { prepare } from '../../engine/evaluate'
import { compileReal } from '../../engine/compile'
import { filled, topicOf } from '../../engine/numerical/topics'
import type { TopicId } from '../../engine/numerical/types'
import { cellNumber } from '../../state/data'
import { freeOf, readOdes } from './blocks'
import { type Code, NoCode, quoted } from './writer'

type Q = Record<string, string>
type Way = (c: Code, q: Q) => void
const str = (n: number) => String(+n.toPrecision(15))
/** A list of numbers in a box, with commas, spaces or lines between them. */
function nums(c: Code, t: string): number[] {
  const s = t.trim().replace(/^[[{(]|[\]})]$/g, ''), own = c.scope.vars[s]; if (own) return nums(c, own)
  const l = s.split(/[,;\s]+/).filter(Boolean).map(x => { const v = cellNumber(x); if (v !== null) return v; const e = prepare(x, [], c.scope); return compileReal(e, [])() })
  if (!l.length || l.some(v => !Number.isFinite(v))) throw new NoCode('These numbers could not be read'); return l
}
const V = (c: Code, l: number[]) => (c.py ? (c.use('np'), `np.array([${l.map(str).join(', ')}])`) : `c(${l.map(str).join(', ')})`)
const vec = (c: Code, t: string) => V(c, nums(c, t)), level = (t: string | undefined, or = 0.95) => { const v = cellNumber(t ?? '') ?? or; return str(v > 1 ? v / 100 : v) }
const one = (c: Code, t: string) => { const s = c.expr(c.read(t)); return c.py ? `float(${s})` : s }
/** Groups on lines such as "A: 1, 2, 3". */
const groups = (c: Code, t: string): [string, number[]][] => t.split('\n').map(l => l.trim()).filter(Boolean).map((l, i) => { const m = /^([^:]*):(.*)$/.exec(l); return m ? [m[1].trim(), nums(c, m[2])] : [`Group ${i + 1}`, nums(c, l)] })
const print = (c: Code, name: string, v: string) => c.put(c.py ? `print(${quoted(name)}, ${v})` : `cat(${quoted(`${name}\n`)}); print(${v})`)
const set = (c: Code, n: string, v: string) => c.put(c.py ? `${n} = ${v}` : `${n} <- ${v}`)
const clean = (n: string) => { const t = n.trim().replace(/\W+/g, '_').replace(/^_+|_+$/g, ''); return /^[A-Za-z]/.test(t) ? t : `v${t}` }
interface Frame { names: string[]; rows: string[][]; words: boolean[]; name: (n: string) => string }
/** A box with a table becomes a data frame called d. */
function frame(c: Code, t: string): Frame {
  let lines = t.split('\n').map(l => l.trim()).filter(Boolean); const cut = (l: string) => (/[,;\t]/.test(l) ? l.split(/[,;\t]/) : l.split(/\s+/)).map(s => s.trim())
  if (lines.length === 1) { const n = cut(lines[0]); if (n.every(k => c.scope.vars[k])) { const l = n.map(k => nums(c, k)); lines = [n.join(','), ...l[0].map((_, i) => l.map(v => str(v[i])).join(','))] } }
  let rows = lines.map(cut); const head = rows.length > 1 && rows[0].every(x => cellNumber(x) === null), names = head ? rows[0] : rows[0]?.map((_, i) => `x${i + 1}`) ?? []; if (head) rows = rows.slice(1); rows = rows.filter(r => r.length === names.length && r.every(x => x !== '' && !/^(?:na|nan|\?)$/i.test(x)))
  if (!rows.length) throw new NoCode('The table could not be read')
  const words = names.map((_, j) => rows.some(r => cellNumber(r[j]) === null)), csv = [names.map(clean).join(','), ...rows.map(r => r.map((x, j) => (words[j] ? x : str(cellNumber(x)!))).join(','))].join('\n')
  if (c.py) { c.use('pd', 'io'); c.put('d = pd.read_csv(io.StringIO("""' + csv.replace(/\\/g, '\\\\').replace(/"/g, "'"), '"""))') } else c.put(`d <- read.csv(text = "${csv.replace(/\\/g, '\\\\').replace(/"/g, "'")}", stringsAsFactors = TRUE)`)
  return { names, rows, words, name: n => { const k = names.find(x => x === n) ?? names.find(x => x.toLowerCase() === n.trim().toLowerCase()); if (!k) throw new NoCode(`There is no column called ${n}`); return clean(k) } }
}
/** Terms such as x, x^2, group, x*group as the right side of a model formula. */
function formula(c: Code, d: Frame, terms: string, ban: string[]): string {
  const l = terms.split(/[,\n]/).map(s => s.trim()).filter(Boolean); if (terms.trim() === '1') return '1'
  const names = d.names.map(n => [n, clean(n)] as const).sort((a, b) => b[0].length - a[0].length)
  return (l.length ? l : d.names.filter(n => !ban.includes(n))).map(t => {
    let s = t; for (const [a, b] of names) if (a !== b) s = s.split(a).join(b)
    s = s.replace(/·|×/g, '*'); if (/^\w+$/.test(s)) return s
    if (/^\w+(?:\s*\*\s*\w+)+$/.test(s)) return s.replace(/\s*\*\s*/g, ':')
    const f = c.py ? (c.use('np'), s.replace(/\bln\(/g, 'np.log(').replace(/\blog\(/g, 'np.log10(').replace(/\b(sqrt|exp|sin|cos)\(/g, 'np.$1(').replace(/\^/g, '**')) : s.replace(/\blog\(/g, 'log10(').replace(/\bln\(/g, 'log(')
    return /^(?:np\.)?\w+\(\w+\)$/.test(f) ? f : `I(${f})`
  }).join(' + ')
}
/** Places such as "x = 3, group = a", one on each line, as a data frame. */
function places(c: Code, d: Frame, t: string): string | null {
  const l = (t ?? '').split('\n').map(s => s.trim()).filter(Boolean).map(s => s.split(',').map(p => p.split('=').map(x => x.trim()))); if (!l.length || l.some(r => r.some(p => p.length !== 2))) return null
  return `${c.py ? 'pd.DataFrame({' : 'data.frame('}${l[0].map(([n], j) => { const v = l.map(r => (cellNumber(r[j][1]) === null ? quoted(r[j][1]) : str(cellNumber(r[j][1])!))).join(', '); return c.py ? `"${d.name(n)}": [${v}]` : `${d.name(n)} = c(${v})` }).join(', ')}${c.py ? '})' : ')'}`
}
const f1 = (c: Code, src: string, v = 'x') => { const e = c.read(src), n = freeOf(c, e), x = n.length === 1 ? n[0] : v; return { e, x, s: c.numeric(e.k === 'rel' && e.op === '=' ? { k: 'add', a: [e.l, { k: 'neg', x: e.r }] } : e, [x]) } }
const sizes = (q: Q, first = '1') => { const p = q.start?.split(/[,;]/).map(s => s.trim()).filter(Boolean); return p?.length ? p : [first] }
/** The numbers in front of the letters of a straight formula, and its constant. */
function straight(e: Expr, names: string[]): { a: number[]; c: number } { const f = compileReal(e, names), z = names.map(() => 0), c = f(...z); return { a: names.map((_, i) => f(...z.map((_, j) => +(i === j))) - c), c } }
function program(c: Code, q: Q, whole: boolean): void {
  const goal = q.goal === 'min' ? 'min' : 'max', obj = c.read(q.f), rows: { l: Expr; op: string; r: Expr }[] = []
  for (const s of q.limits.split('\n').map(x => x.trim()).filter(Boolean)) {
    const m = /^([A-Za-z]\w*(?:\s*,\s*[A-Za-z]\w*)+)\s*(<=|>=|=)\s*(.+)$/.exec(s); for (const t of m ? m[1].split(',').map(v => `${v} ${m[2]} ${m[3]}`) : [s]) { const go = (e: Expr) => { if (e.k !== 'rel') throw new NoCode('A limit could not be read'); if (e.l.k === 'rel') { go(e.l); rows.push({ l: e.l.r, op: e.op as string, r: e.r }) } else rows.push({ l: e.l, op: e.op as string, r: e.r }) }; go(c.read(t)) }
  }
  const names = [...new Set([obj, ...rows.flatMap(r => [r.l, r.r])].flatMap(e => freeOf(c, e)))].sort(), o = straight(obj, names), A = rows.map(r => { const l = straight(r.l, names), z = straight(r.r, names); return { a: l.a.map((v, i) => v - z.a[i]), op: r.op.replace('≤', '<=').replace('≥', '>=').replace(/^<$/, '<=').replace(/^>$/, '>='), b: z.c - l.c } })
  if (q.zero === 'no' || q.free === 'yes') throw new NoCode('Letters below zero are not written as code here')
  const yes = (q.yesno ?? '').split(/[,\s]+/).filter(Boolean), ints = !whole ? [] : q.whole?.trim() ? q.whole.split(/[,\s]+/).filter(Boolean) : yes.length ? [] : names
  c.say(`${goal === 'max' ? 'Largest' : 'Smallest'} value of ${q.f}, in the letters ${names.join(', ')}`)
  if (c.py) {
    c.use('np', 'optimize'); c.put(`c = np.array([${o.a.map(str).join(', ')}])`, `A = np.array([${A.map(r => `[${r.a.map(str).join(', ')}]`).join(', ')}])`, `low = [${A.map(r => (r.op === '<=' ? '-np.inf' : str(r.b))).join(', ')}]`, `high = [${A.map(r => (r.op === '>=' ? 'np.inf' : str(r.b))).join(', ')}]`)
    c.put(`best = optimize.milp(${goal === 'max' ? '-c' : 'c'}, constraints=optimize.LinearConstraint(A, low, high)${whole ? `, integrality=[${names.map(n => +(ints.includes(n) || yes.includes(n))).join(', ')}]` : ''}${yes.length ? `, bounds=optimize.Bounds(0, [${names.map(n => (yes.includes(n) ? '1' : 'np.inf')).join(', ')}])` : ''})`, 'print(best.message)', `print(dict(zip(${JSON.stringify(names)}, best.x)), "value", c @ best.x${o.c ? ` + ${str(o.c)}` : ''})`)
  } else {
    c.use('lpSolve'); c.put(`A <- rbind(${A.map(r => `c(${r.a.map(str).join(', ')})`).join(', ')})`, `best <- lp("${goal}", c(${o.a.map(str).join(', ')}), A, c(${A.map(r => quoted(r.op)).join(', ')}), c(${A.map(r => str(r.b)).join(', ')})${ints.length ? `, int.vec = c(${ints.map(n => names.indexOf(n) + 1).join(', ')})` : ''}${yes.length ? `, binary.vec = c(${yes.map(n => names.indexOf(n) + 1).join(', ')})` : ''})`, `print(setNames(best$solution, c(${names.map(quoted).join(', ')})))`, `print(best$objval${o.c ? ` + ${str(o.c)}` : ''})`)
  }
}
const grid = (c: Code, t: string) => t.split('\n').map(l => l.trim()).filter(Boolean).map(l => nums(c, l)), rowsText = (c: Code, m: number[][]) => (c.py ? (c.use('np'), `np.array([${m.map(r => `[${r.map(str).join(', ')}]`).join(', ')}])`) : `rbind(${m.map(r => `c(${r.map(str).join(', ')})`).join(', ')})`)
const TWO_SIDE = (q: Q, c: Code) => ({ two: c.py ? 'two-sided' : 'two.sided', more: 'less', less: 'greater' }[q.side || 'two'] ?? 'two.sided')
/** Machine learning: X holds the numbers and y the column to learn. */
function learn(c: Code, q: Q, words: boolean): { d: Frame; y: string; X: string[] } {
  const d = frame(c, q.data), t = q.target?.trim() ? d.names.findIndex(n => n.toLowerCase() === q.target.trim().toLowerCase()) : words ? d.words.lastIndexOf(true) : d.names.length - 1, i = t < 0 ? d.names.length - 1 : t, X = d.names.filter((_, j) => j !== i && !d.words[j]).map(clean)
  if (!X.length) throw new NoCode('There is no column of numbers to learn from')
  if (c.py) c.put(`X = d[[${X.map(quoted).join(', ')}]]`, `y = d[${quoted(clean(d.names[i]))}]`); return { d, y: clean(d.names[i]), X }
}
const fresh = (c: Code, q: Q, X: string[]) => { const l = (q.fresh ?? '').split('\n').map(s => s.trim()).filter(Boolean).map(s => nums(c, s)); if (!l.length || l.some(r => r.length !== X.length)) return null; return c.py ? `pd.DataFrame([${l.map(r => `[${r.map(str).join(', ')}]`).join(', ')}], columns=X.columns)` : `data.frame(${X.map((n, j) => `${n} = c(${l.map(r => str(r[j])).join(', ')})`).join(', ')})` }

export const WAYS: Partial<Record<TopicId, Way>> = {
  roots: (c, q) => {
    const { s, x, e } = f1(c, q.f)
    if (q.method === 'bairstow') { if (!c.py) throw new NoCode('Use the equation solver for all roots of a polynomial'); c.put(`print(np.roots(sp.Poly(${c.zero(e, new Map([[x, c.letter(x)]]))}, ${c.letter(x)}).all_coeffs()).astype(complex))`.replace('.all_coeffs())', '.all_coeffs())')); c.use('np', 'sp'); return }
    set(c, 'f', s); const a = one(c, q.a), b = one(c, q.b)
    c.say('The library uses its own safe method, and it reaches the same root')
    if (c.py) { c.use('np', 'optimize'); c.put(`a, b = ${a}, ${b}`, 'if f(a) * f(b) <= 0:', '    root = optimize.brentq(f, a, b, xtol=1e-14)', 'else:', `    root = optimize.newton(f, ${q.start?.trim() ? one(c, q.start) : '(a + b) / 2'}, tol=1e-12, maxiter=500)`); print(c, 'Root', 'root') } else { c.help('near'); c.put(`a <- ${a}; b <- ${b}`, `root <- if (f(a) * f(b) <= 0) uniroot(f, c(a, b), tol = 1e-14)$root else near(f, ${q.start?.trim() ? one(c, q.start) : '(a + b) / 2'})`, 'print(root, digits = 12)') }
  },
  interpolate: (c, q) => {
    if (q.source === 'function') { const { s } = f1(c, q.f), n = Number(q.n); set(c, 'f', s); set(c, 'x', c.py ? (c.use('np'), `np.linspace(${one(c, q.a)}, ${one(c, q.b)}, ${n})`) : `seq(${one(c, q.a)}, ${one(c, q.b)}, length.out = ${n})`); if (q.spread === 'chebyshev') set(c, 'x', c.py ? `(${one(c, q.a)} + ${one(c, q.b)}) / 2 - (${one(c, q.b)} - ${one(c, q.a)}) / 2 * np.cos((2 * np.arange(${n}) + 1) * np.pi / ${2 * n})` : `(${one(c, q.a)} + ${one(c, q.b)}) / 2 - (${one(c, q.b)} - ${one(c, q.a)}) / 2 * cos((2 * (1:${n}) - 1) * pi / ${2 * n})`); set(c, 'y', 'f(x)') } else { set(c, 'x', vec(c, q.x)); set(c, 'y', vec(c, q.y)) }
    const at = one(c, q.at), m = q.method
    if (/^(poly|lagrange|divided|neville)$/.test(m)) { if (c.py) { c.use('interpolate'); print(c, 'Value', `interpolate.BarycentricInterpolator(x, y)(${at})`) } else { c.put('curve_at <- function(t) sum(sapply(seq_along(x), function(i) y[i] * prod((t - x[-i]) / (x[i] - x[-i]))))', `print(curve_at(${at}), digits = 12)`) } return }
    if (m === 'linear') { if (c.py) c.put(`print(np.interp(${at}, x, y))`); else c.put(`print(approx(x, y, ${at})$y, digits = 12)`); return }
    const kind = { natural: ['natural', 'natural'], clamped: ['clamped', ''], notaknot: ['not-a-knot', 'fmm'], cubic: ['not-a-knot', ''], spline: ['natural', 'natural'] }[m]; if (!kind || (!c.py && !kind[1])) throw new NoCode('This way to interpolate has no counterpart here')
    if (c.py) { c.use('interpolate'); print(c, 'Value', `interpolate.CubicSpline(x, y, bc_type="${kind[0]}")(${at})`) } else c.put(`print(splinefun(x, y, method = "${kind[1]}")(${at}), digits = 12)`)
  },
  derivative: (c, q) => {
    const { e, x } = f1(c, q.f), a = one(c, q.at), n = q.order === '2' ? 2 : 1, l = c.letter(x)
    if (c.py) { c.use('sp'); c.show('Derivative, exact', `sp.diff(${c.expr(e, new Map([[x, l]]))}, ${l}, ${n}).subs(${l}, ${c.expr(c.read(q.at))})`); return }
    set(c, 'f', c.numeric(e, [x])); set(c, 'h', '1e-3'); c.put(`x0 <- ${a}`, n === 2 ? 'print((-f(x0 + 2 * h) + 16 * f(x0 + h) - 30 * f(x0) + 16 * f(x0 - h) - f(x0 - 2 * h)) / (12 * h^2), digits = 10)' : `print(${c.help('slope')}(f, x0), digits = 10)`)
  },
  integral: (c, q) => {
    const { s } = f1(c, q.f); set(c, 'f', s); c.say('The library chooses its own points, and it reaches the same area')
    if (c.py) { c.use('integrate'); c.put(`value, error = integrate.quad(f, ${one(c, q.a)}, ${one(c, q.b)})`); print(c, 'Integral', 'value') } else c.put(`print(integrate(f, ${one(c, q.a)}, ${one(c, q.b)}, rel.tol = 1e-10)$value, digits = 12)`)
  },
  optimum: (c, q) => {
    const e = c.read(q.f), names = freeOf(c, e).sort(), max = q.goal === 'max'
    if (names.length === 1) { set(c, 'f', c.numeric(e, names)); if (c.py) { c.use('optimize'); c.put(`best = optimize.minimize_scalar(lambda v: ${max ? '-' : ''}f(v), bounds=(${one(c, q.a)}, ${one(c, q.b)}), method="bounded", options={"xatol": 1e-10})`, 'print("At", best.x, "the value is", f(best.x))') } else c.put(`best <- optimize(f, c(${one(c, q.a)}, ${one(c, q.b)}), maximum = ${max ? 'TRUE' : 'FALSE'}, tol = 1e-10)`, 'print(unlist(best), digits = 10)'); return }
    const p = sizes(q).map(t => one(c, t)); if (p.length !== names.length) throw new NoCode('The start needs one number for each letter'); set(c, 'f', c.numeric(e, names))
    if (c.py) { c.use('optimize'); c.put(`best = optimize.minimize(lambda v: ${max ? '-' : ''}f(*v), [${p.join(', ')}], method="Nelder-Mead", options={"xatol": 1e-10, "fatol": 1e-12, "maxiter": 20000, "maxfev": 40000})`, `print("At", dict(zip(${JSON.stringify(names)}, best.x)), "the value is", f(*best.x))`) } else c.put(`g <- function(v) ${max ? '-' : ''}f(${names.map((_, i) => `v[${i + 1}]`).join(', ')})`, `best <- optim(c(${p.join(', ')}), g, method = "BFGS", control = list(reltol = 1e-15, maxit = 5000))`, `print(setNames(best$par, c(${names.map(quoted).join(', ')})), digits = 8)`, `print(${max ? '-' : ''}best$value, digits = 8)`)
  },
  ode: (c, q) => {
    const o = readOdes(c, q.f.split('\n').map(s => s.trim()).filter(Boolean), '', q.start), t = c.safe(o.t), parts = o.names.flatMap(n => Array.from({ length: o.order.get(n)! }, (_, k) => [n, k] as const)), env = new Map<string, string>([[o.t, t]]); parts.forEach(([n, k], i) => { env.set(k ? `${n}_${k}` : n, c.py ? `s[${i}]` : `s[${i + 1}]`) })
    const start = parts.map(([n, k]) => { const v = o.start.get(`${n}_${k}`); if (!v) throw new NoCode('A starting value is missing'); return c.py ? `float(${c.expr(v)})` : c.expr(v) }), right = parts.map(([n, k], i) => (k + 1 < o.order.get(n)! ? (c.py ? `s[${i + 1}]` : `s[${i + 2}]`) : c.py ? `float(${c.expr(o.right[o.names.indexOf(n)], env)})` : c.expr(o.right[o.names.indexOf(n)], env))), a = o.at ? (c.py ? `float(${c.expr(o.at)})` : c.expr(o.at)) : '0', b = one(c, q.b)
    if (c.py) { c.use('np', 'integrate', 'plt'); c.put(`def slope_of(${t}, s):`, `    return [${right.join(', ')}]`, `path = integrate.solve_ivp(slope_of, (${a}, ${b}), [${start.join(', ')}], rtol=1e-10, atol=1e-12, dense_output=True)`, `print("At the end:", path.y[:, -1])`, `ts = np.linspace(${a}, ${b}, 400)`, 'fig, ax = plt.subplots()', `for k, name in enumerate(${JSON.stringify(parts.map(([n, k]) => n + "'".repeat(k)))}):`, '    ax.plot(ts, path.sol(ts)[k], label=name)', 'ax.legend()') } else c.put('# Runge-Kutta steps of order 4. The package deSolve has more methods.', `slope_of <- function(${t}, s) c(${right.join(', ')})`, `a <- ${a}; b <- ${b}; n <- 4000; h <- (b - a) / n; s <- c(${start.join(', ')}); path <- matrix(NA, n + 1, ${parts.length}); path[1, ] <- s`, 'for (i in 1:n) { u <- a + (i - 1) * h; k1 <- slope_of(u, s); k2 <- slope_of(u + h / 2, s + h / 2 * k1); k3 <- slope_of(u + h / 2, s + h / 2 * k2); k4 <- slope_of(u + h, s + h * k3); s <- s + h / 6 * (k1 + 2 * k2 + 2 * k3 + k4); path[i + 1, ] <- s }', `print(setNames(s, c(${parts.map(([n, k]) => quoted(n + "'".repeat(k))).join(', ')})), digits = 10)`, `matplot(seq(a, b, length.out = n + 1), path, type = "l", xlab = ${quoted(o.t)}, ylab = "")`)
  },
  linear: (c, q) => program(c, q, false), integer: (c, q) => program(c, q, true),
  transport: (c, q) => { set(c, 'cost', rowsText(c, grid(c, q.cost))); const s = nums(c, q.supply), d = nums(c, q.demand), S = s.reduce((a, b) => a + b, 0), D = d.reduce((a, b) => a + b, 0); if (c.py) { c.use('np', 'optimize'); c.put(`supply, demand = np.array([${s.join(', ')}]), np.array([${d.join(', ')}])`, 'm, n = cost.shape', 'rows = np.kron(np.eye(m), np.ones(n)); cols = np.kron(np.ones(m), np.eye(n))', `best = optimize.linprog(${q.goal === 'max' ? '-' : ''}cost.ravel(), A_ub=${S >= D ? 'rows' : 'cols'}, b_ub=${S >= D ? 'supply' : 'demand'}, A_eq=${S >= D ? 'cols' : 'rows'}, b_eq=${S >= D ? 'demand' : 'supply'})`, 'plan = best.x.reshape(m, n)', 'print(plan)', 'print("Total", (plan * cost).sum())') } else { c.use('lpSolve'); c.put(`best <- lp.transport(cost, "${q.goal === 'max' ? 'max' : 'min'}", rep("${S > D ? '<=' : '='}", nrow(cost)), c(${s.join(', ')}), rep("${S < D ? '<=' : '='}", ncol(cost)), c(${d.join(', ')}))`, 'print(best$solution); print(best$objval)') } },
  assign: (c, q) => { set(c, 'cost', rowsText(c, grid(c, q.cost))); if (c.py) { c.use('optimize'); c.put(`rows, cols = optimize.linear_sum_assignment(cost, maximize=${q.goal === 'max' ? 'True' : 'False'})`, 'print([(int(i) + 1, int(j) + 1) for i, j in zip(rows, cols)], "total", cost[rows, cols].sum())') } else { c.use('lpSolve'); c.put(`best <- lp.assign(cost, "${q.goal === 'max' ? 'max' : 'min'}")`, 'print(best$solution); print(best$objval)') } },
  spectrum: (c, q) => {
    if (q.method === 'back') { const l = q.spec.split(/[,\n]/).map(s => s.trim()).filter(Boolean).map(s => c.expr(c.read(s))); if (c.py) { c.use('np'); print(c, 'Samples', `np.fft.ifft(np.array([${l.map(s => `complex(${s})`).join(', ')}]))`) } else c.put(`X <- c(${l.join(', ')}); print(fft(X, inverse = TRUE) / length(X))`); return }
    if (q.method !== 'fft') throw new NoCode('Only the fast transform is written as code')
    samples(c, q.x, q, 'x'); const w = { rect: '', hann: ['np.sin(np.pi * np.arange(n) / n)**2', 'sin(pi * (0:(n - 1)) / n)^2'] }[q.window || 'rect']; if (w === undefined) throw new NoCode('This window has no counterpart here')
    if (c.py) { c.put('n = len(x)', ...(w ? [`x = x * ${w[0]}`] : []), `X = np.fft.rfft(x${q.nfft?.trim() ? `, ${q.nfft}` : ''})`, `f = np.fft.rfftfreq(${q.nfft?.trim() || 'n'}, 1 / fs)`, 'for k in np.sort(np.argsort(-np.abs(X))[:8]):', '    print(f[k], "Hz, X =", X[k])'); c.use('plt'); c.put('fig, ax = plt.subplots()', 'ax.plot(f, np.abs(X))', 'ax.set(xlabel="Frequency (Hz)", ylabel="|X|")') } else c.put('n <- length(x)', ...(w ? [`x <- x * ${w[1]}`] : []), ...(q.nfft?.trim() ? [`x <- c(x, rep(0, max(0, ${q.nfft} - n)))`] : []), 'X <- fft(x)[1:(length(x) %/% 2 + 1)]; f <- (seq_along(X) - 1) * fs / length(x)', 'k <- sort(order(-Mod(X))[1:min(8, length(X))]); print(data.frame(f = f[k], X = X[k]))', 'plot(f, Mod(X), type = "l", xlab = "Frequency (Hz)", ylab = "|X|")')
  },
  convolve: (c, q) => { if (q.method !== 'linear' && q.method !== 'circular') throw new NoCode('Only the convolution of two lists is written as code'); set(c, 'a', vec(c, q.a)); set(c, 'b', vec(c, q.b)); if (q.method === 'linear') print(c, 'Convolution', c.py ? 'np.convolve(a, b)' : 'convolve(a, rev(b), type = "open")'); else { const n = q.len?.trim() || (c.py ? 'max(len(a), len(b))' : 'max(length(a), length(b))'); set(c, 'n', n); print(c, 'Circular convolution', c.py ? 'np.fft.ifft(np.fft.fft(a, n) * np.fft.fft(b, n)).real' : 'Re(fft(fft(c(a, rep(0, n - length(a)))) * fft(c(b, rep(0, n - length(b)))), inverse = TRUE)) / n') } },
  // -------------------------------------------------------- statistical models
  sglm: (c, q) => {
    const d = frame(c, q.data), y0 = q.y?.trim() || d.names[d.names.length - 1], y = d.name(y0), none = (t?: string) => !t?.trim() || t.trim() === 'none', tries = /logit|probit/.test(q.method) && !none(q.tries) ? q.tries.trim() : '', expo = /poisson|negbin/.test(q.method) && !none(q.expo) ? q.expo.trim() : '', right = formula(c, d, q.terms ?? '', [y0, tries, expo]), a = 1 - +level(q.level), new_ = places(c, d, q.at)
    if (c.py) {
      c.use('np', 'sm', 'smf'); const n = tries ? d.name(tries) : ''; if (n) c.put(`d["missed"] = d["${n}"] - d["${y}"]`); else if (d.words[d.names.findIndex(z => clean(z) === y)]) throw new NoCode('The result has words. Give it as 0 and 1 for the code.')
      const fam = { logit: 'Binomial()', probit: 'Binomial(link=sm.families.links.Probit())', poisson: 'Poisson()', gamma: 'Gamma(link=sm.families.links.Log())', inverse: 'Gamma()' }[q.method], off = expo ? `, offset=np.log(d["${d.name(expo)}"])` : '', left = n ? `${y} + missed` : y
      c.put(q.method === 'negbin' ? `fit = smf.negativebinomial("${left} ~ ${right}", data=d${off}).fit()` : `fit = smf.glm("${left} ~ ${right}", data=d, family=sm.families.${fam}${off}).fit()`, 'print(fit.summary())', `print(fit.conf_int(${str(a)}))`); if (new_) print(c, 'Predicted', `fit.predict(${new_})`)
    } else {
      const fam = { logit: 'binomial', probit: 'binomial(link = "probit")', poisson: 'poisson', gamma: 'Gamma(link = "log")', inverse: 'Gamma' }[q.method], off = expo ? ` + offset(log(${d.name(expo)}))` : '', left = tries ? `cbind(${y}, ${d.name(tries)} - ${y})` : y; if (q.method === 'negbin') c.use('MASS')
      c.put(q.method === 'negbin' ? `fit <- glm.nb(${left} ~ ${right}${off}, data = d)` : `fit <- glm(${left} ~ ${right}${off}, data = d, family = ${fam})`, 'print(summary(fit))', `print(confint.default(fit, level = ${level(q.level)}))`); if (new_) print(c, 'Predicted', `predict(fit, ${new_}, type = "response")`)
    }
  },
  smixed: (c, q) => {
    const d = frame(c, q.data), g = d.name(q.group), y0 = q.y?.trim() || d.names[d.names.length - 1], y = d.name(y0), right = formula(c, d, q.terms, [q.group.trim(), y0]), sl = q.slope?.trim() && q.slope.trim() !== 'none' ? d.name(q.slope) : '', reml = q.method === 'reml'
    if (c.py) { c.use('smf'); c.put(`fit = smf.mixedlm("${y} ~ ${right}", d, groups=d["${g}"]${sl ? `, re_formula="~${sl}"` : ''}).fit(reml=${reml ? 'True' : 'False'})`, 'print(fit.summary())') } else { c.use('nlme'); c.put(`fit <- lme(${y} ~ ${right}, random = ~ ${sl || '1'} | ${g}, data = d, method = "${reml ? 'REML' : 'ML'}")`, 'print(summary(fit))', 'print(VarCorr(fit))') }
  },
  ssurv: (c, q) => {
    const d = frame(c, q.data), t = d.name(q.time), e = d.name(q.event), group = q.group?.trim() && q.group.trim() !== 'none' && q.method === 'km' ? d.name(q.group) : ''
    if (q.method === 'cox') { const right = formula(c, d, q.terms ?? '', [q.time.trim(), q.event.trim()]); if (c.py) { c.use('lifelines'); c.put(`fit = lifelines.CoxPHFitter().fit(d, "${t}", "${e}", formula="${right}")`, 'fit.print_summary()') } else { c.use('survival'); c.put(`fit <- coxph(Surv(${t}, ${e}) ~ ${right}, data = d)`, 'print(summary(fit))') } return }
    if (c.py) { c.use('lifelines', 'plt'); c.put('fig, ax = plt.subplots()', `for name, part in ${group ? `d.groupby("${group}")` : '[("all", d)]'}:`, `    curve = lifelines.KaplanMeierFitter().fit(part["${t}"], part["${e}"], label=str(name), alpha=${str(1 - +level(q.level))})`, '    print(name, "median", curve.median_survival_time_)', '    curve.plot_survival_function(ax=ax)'); if (group) c.put('from lifelines.statistics import multivariate_logrank_test', `print(multivariate_logrank_test(d["${t}"], d["${group}"], d["${e}"]))`) } else { c.use('survival'); c.put(`curve <- survfit(Surv(${t}, ${e}) ~ ${group || '1'}, data = d, conf.int = ${level(q.level)})`, 'print(curve); print(summary(curve))', 'plot(curve, col = 1:8, xlab = "Time", ylab = "Share without the event")', ...(group ? [`print(survdiff(Surv(${t}, ${e}) ~ ${group}, data = d))`] : [])) }
  },
  sforecast: (c, q) => {
    const order = nums2(q.order), s = nums2(q.sorder), log = q.log === 'yes', n = Number(q.ahead), P = Number(q.season) || 1; if (q.method !== 'arima' || order.length !== 3) throw new NoCode(q.method === 'arima' ? 'Give the order p, d, q for the code. The app chose it by a search of its own.' : 'Exponential smoothing is not written as code. ARIMA with a given order is.')
    set(c, 'y', vec(c, q.data)); if (c.py) { c.use('sm'); c.put(`fit = sm.tsa.SARIMAX(${log ? 'np.log(y)' : 'y'}, order=(${order.join(', ')})${s.length === 3 ? `, seasonal_order=(${s.join(', ')}, ${P})` : ''}${order[1] || s[1] ? (q.drift === 'yes' ? ', trend="t"' : '') : ', trend="c"'}).fit(disp=False)`, 'print(fit.summary())', `ahead = fit.get_forecast(${n})`, `print(${log ? 'np.exp(ahead.predicted_mean)' : 'ahead.predicted_mean'})`, `print(${log ? 'np.exp(' : ''}ahead.conf_int(alpha=${str(1 - +level(q.level))})${log ? ')' : ''})`) } else { if (q.drift === 'yes') throw new NoCode('Steady growth in ARIMA is not written as code for R'); c.put(`fit <- arima(${log ? 'log(y)' : 'y'}, order = c(${order.join(', ')})${s.length === 3 ? `, seasonal = list(order = c(${s.join(', ')}), period = ${P})` : ''})`, 'print(fit)', `ahead <- predict(fit, n.ahead = ${n}); z <- qnorm(${str((1 + +level(q.level)) / 2)})`, `print(data.frame(value = ${log ? 'exp' : ''}(ahead$pred), low = ${log ? 'exp' : ''}(ahead$pred - z * ahead$se), high = ${log ? 'exp' : ''}(ahead$pred + z * ahead$se)))`) }
  },
  // --------------------------------------------------------- study planning
  tranks: (c, q) => {
    const two = /mann|signed|sign$/.test(q.method); if (two) { set(c, 'x', vec(c, q.x1)); set(c, 'y', vec(c, q.x2)) } const side = TWO_SIDE(q, c)
    if (c.py) { c.use('stats'); const l = two ? '' : groups(c, q.groups).map(([, v]) => V(c, v)).join(', '), code = { mann: `stats.mannwhitneyu(x, y, alternative="${side}")`, signed: `stats.wilcoxon(x, y, alternative="${side}")`, sign: `stats.binomtest(int((x > y).sum()), int((x != y).sum()), alternative="${side}")`, kruskal: `stats.kruskal(${l})`, friedman: `stats.friedmanchisquare(*np.array([${l}]).T)` }[q.method]; print(c, 'Test', code!) } else { const g = two ? [] : groups(c, q.groups), code = { mann: `wilcox.test(x, y, alternative = "${side}", conf.int = TRUE)`, signed: `wilcox.test(x, y, paired = TRUE, alternative = "${side}", conf.int = TRUE)`, sign: `binom.test(sum(x > y), sum(x != y), alternative = "${side}")`, kruskal: `kruskal.test(list(${g.map(([, v]) => V(c, v)).join(', ')}))`, friedman: `friedman.test(rbind(${g.map(([, v]) => V(c, v)).join(', ')}))` }[q.method]; c.put(`print(suppressWarnings(${code}))`) }
  },
  tafter: (c, q) => { const g = groups(c, q.groups); if (q.method !== 'tukey' && !(q.method === 'holm' && !c.py)) throw new NoCode('Only the Tukey test is written as code'); if (c.py) { c.use('stats'); print(c, 'Tukey, all pairs', `stats.tukey_hsd(${g.map(([, v]) => V(c, v)).join(', ')})`) } else { c.put(`value <- c(${g.map(([, v]) => v.map(str).join(', ')).join(', ')})`, `group <- factor(rep(c(${g.map(([n]) => quoted(n)).join(', ')}), c(${g.map(([, v]) => v.length).join(', ')})))`, q.method === 'holm' ? 'print(pairwise.t.test(value, group, p.adjust.method = "holm"))' : `print(TukeyHSD(aov(value ~ group), conf.level = ${level(q.level)}))`) } },
  tmany: (c, q) => { const l = q.ps.includes('\n') && /[A-Za-z]/.test(q.ps) ? q.ps.split('\n').map(s => nums(c, s.trim().split(/[\s,:;]+/).pop()!)[0]) : nums(c, q.ps), m = { bh: ['fdr_bh', 'BH'], by: ['fdr_by', 'BY'], holm: ['holm', 'holm'], bonf: ['bonferroni', 'bonferroni'], hoch: ['simes-hochberg', 'hochberg'] }[q.method]; if (!m) throw new NoCode('This correction has no counterpart here'); set(c, 'p', V(c, l)); if (c.py) { c.use('sm'); c.put('from statsmodels.stats.multitest import multipletests', `print(multipletests(p, alpha=${one(c, q.alpha)}, method="${m[0]}")[1])`) } else c.put(`print(p.adjust(p, method = "${m[1]}"))`) },
  tpower: (c, q) => {
    const m = q.method, find = q.find || 'n', a = one(c, q.alpha), side = q.side === 'one', v = (k: string) => String(cellNumber(q[k] ?? '') ?? one(c, q[k])), goal = level(q.goal, 0.8); if (!['mean', 'means', 'shares', 'anova'].includes(m) || (q.ratio?.trim() && Number(q.ratio) !== 1)) throw new NoCode('This plan has no counterpart here')
    if (c.py) {
      if (m === 'shares') { c.put('from statsmodels.stats.power import NormalIndPower', 'from statsmodels.stats.proportion import proportion_effectsize'); if (find === 'effect') throw new NoCode('This plan has no counterpart here'); c.say('This uses the arcsine rule, so the answer can differ by a few'); print(c, 'Answer', `NormalIndPower().solve_power(abs(proportion_effectsize(${v('p1')}, ${v('p2')})), alpha=${a}, ${find === 'n' ? `power=${goal}` : `nobs1=${v('n')}`}, alternative="${side ? 'larger' : 'two-sided'}")`); return }
      const f = { mean: 'TTestPower', means: 'TTestIndPower', anova: 'FTestAnovaPower' }[m]!; c.put(`from statsmodels.stats.power import ${f}`); const e = m === 'anova' ? v('f') : `${v('diff')} / ${v('s')}`, n = m === 'means' ? 'nobs1' : 'nobs'
      print(c, m === 'anova' ? 'Answer, with all groups together' : 'Answer', `${f}().solve_power(${[find !== 'effect' && `effect_size=${e}`, find !== 'n' && `${n}=${v('n')}${m === 'anova' ? ` * ${v('k')}` : ''}`, `alpha=${a}`, find !== 'power' && `power=${goal}`, m === 'anova' ? `k_groups=${v('k')}` : `alternative="${side ? 'larger' : 'two-sided'}"`].filter(Boolean).join(', ')})${find === 'effect' && m !== 'anova' ? ` * ${v('s')}` : ''}`); return
    }
    const alt = `alternative = "${side ? 'one.sided' : 'two.sided'}"`, rest = [find !== 'n' && `n = ${v('n')}`, `sig.level = ${a}`, find !== 'power' && `power = ${goal}`].filter(Boolean).join(', ')
    if (m === 'anova') c.put(`print(power.anova.test(groups = ${v('k')}, ${find === 'effect' ? '' : `between.var = ${v('f')}^2 * ${v('k')} / (${v('k')} - 1), `}within.var = 1, ${rest}))`); else if (m === 'shares') { c.say('R uses the plain formula without a correction for steps'); c.put(`print(power.prop.test(p1 = ${v('p1')}, ${find === 'effect' ? '' : `p2 = ${v('p2')}, `}${rest}, ${alt}))`) } else c.put(`print(power.t.test(${find === 'effect' ? '' : `delta = ${v('diff')}, `}sd = ${v('s')}, ${rest}, type = "${m === 'mean' ? 'one.sample' : 'two.sample'}", ${alt}))`)
  },
  tboot: (c, q) => {
    const m = q.method, x = vec(c, q.x1), id = m === 'one' ? q.stat : m === 'two' ? q.stat2 : q.stat3; set(c, 'x', x); if (m !== 'one') set(c, 'y', vec(c, q.x2)); const B = q.runs || '10000', py: Record<string, string> = { mean: 'np.mean(x)', median: 'np.median(x)', sd: 'np.std(x, ddof=1)', max: 'np.max(x)', cv: 'np.std(x, ddof=1) / np.mean(x)', iqr: 'np.subtract(*np.percentile(x, [75, 25]))', cut: 'stats.trim_mean(x, 0.1)', diff: 'np.mean(y) - np.mean(x)', mid: 'np.median(y) - np.median(x)', ratio: 'np.mean(y) / np.mean(x)', spread: 'np.std(y, ddof=1) / np.std(x, ddof=1)', corr: 'np.corrcoef(x, y)[0, 1]', slope: 'np.polyfit(x, y, 1)[0]' }, R: Record<string, string> = { mean: 'mean(x)', median: 'median(x)', sd: 'sd(x)', max: 'max(x)', cv: 'sd(x) / mean(x)', iqr: 'IQR(x)', cut: 'mean(x, trim = 0.1)', diff: 'mean(y) - mean(x)', mid: 'median(y) - median(x)', ratio: 'mean(y) / mean(x)', spread: 'sd(y) / sd(x)', corr: 'cor(x, y)', slope: 'unname(coef(lm(y ~ x))[2])' }
    const f = (c.py ? py : R)[id || (m === 'one' ? 'mean' : m === 'two' ? 'diff' : 'corr')]; if (!f) throw new NoCode('This measure has no counterpart here'); c.once('Random numbers differ from the ones of the app, so the last digits of an interval change'); if (/stats\./.test(f)) c.use('stats'); const a = (1 - +level(q.level)) / 2, args = m === 'one' ? 'x' : 'x, y'
    if (c.py) c.put(`def measure(${args}):`, `    return ${f}`, 'rng = np.random.default_rng(1)', 'runs = []', `for _ in range(${B}):`, ...(m === 'pairs' ? ['    i = rng.integers(0, len(x), len(x))', '    runs.append(measure(x[i], y[i]))'] : [`    runs.append(measure(rng.choice(x, len(x))${m === 'two' ? ', rng.choice(y, len(y))' : ''}))`]), `print("Value", measure(${args}), "interval", np.quantile(runs, [${str(a)}, ${str(1 - a)}]))`); else c.put(`measure <- function(${args}) ${f}`, 'set.seed(1)', m === 'pairs' ? `runs <- replicate(${B}, { i <- sample(length(x), replace = TRUE); measure(x[i], y[i]) })` : `runs <- replicate(${B}, measure(sample(x, replace = TRUE)${m === 'two' ? ', sample(y, replace = TRUE)' : ''}))`, `print(measure(${args})); print(quantile(runs, c(${str(a)}, ${str(1 - a)})))`)
    if (c.py) c.use('np')
  },
  // ------------------------------------------------------- machine learning
  lclass: (c, q) => {
    const { d, y, X } = learn(c, q, true), next = fresh(c, q, X), seed = Math.round(Number(q.seed) || 1); c.once('The library splits the rows at random in its own way, so the scores can differ a little')
    if (c.py) { c.use('sklearn'); c.put('from sklearn.pipeline import make_pipeline', 'from sklearn.preprocessing import StandardScaler', 'from sklearn.model_selection import cross_val_score'); const [from, make] = ({ knn: ['neighbors import KNeighborsClassifier', `KNeighborsClassifier(${q.k})`], tree: ['tree import DecisionTreeClassifier', `DecisionTreeClassifier(max_depth=${q.depth || 'None'}, min_samples_leaf=${q.leaf || 1}, random_state=${seed})`], forest: ['ensemble import RandomForestClassifier', `RandomForestClassifier(${q.trees || 100}, random_state=${seed})`], bayes: ['naive_bayes import GaussianNB', 'GaussianNB()'], line: ['linear_model import LogisticRegression', 'LogisticRegression(C=1e4, max_iter=10000)'], svm: ['svm import SVC', `SVC(kernel="${{ line: 'linear', linear: 'linear', poly: 'poly' }[q.kernel] ?? 'rbf'}", C=${q.C || 1})`], net: ['neural_network import MLPClassifier', `MLPClassifier((${nums(c, q.layers).join(', ')},), max_iter=${Math.max(400, Number(q.rounds) || 400)}, random_state=${seed})`] } as Record<string, [string, string]>)[q.method] ?? []; if (!from) throw new NoCode('This method has no counterpart here'); c.put(`from sklearn.${from}`, `model = make_pipeline(StandardScaler(), ${make})`, 'print("Right answers in cross-validation:", cross_val_score(model, X, y, cv=5).mean())', 'model.fit(X, y)'); if (next) print(c, 'New rows:', `model.predict(${next})`) ; return }
    const all = `${y} ~ ${X.join(' + ')}`; if (!d.words[d.names.findIndex(n => clean(n) === y)]) c.put(`d$${y} <- factor(d$${y})`)
    c.put(`set.seed(${seed}); test <- sample(nrow(d), round(0.3 * nrow(d)))`); const score = (p: string) => c.put(`cat("Right answers on the test rows:", mean(${p} == d$${y}[test]), "\\n")`), fit = (code: string, p: (n: string) => string) => { c.put(`fit <- ${code.replace('DATA', 'd[-test, ]')}`); score(p('d[test, ]')); c.put(`fit <- ${code.replace('DATA', 'd')}`); if (next) print(c, 'New rows', p(next)) }
    switch (q.method) {
      case 'knn': c.use('class'); c.put(`X <- scale(d[, c(${X.map(quoted).join(', ')})])`); score(`knn(X[-test, ], X[test, ], d$${y}[-test], k = ${q.k})`); if (next) print(c, 'New rows', `knn(X, scale(${next}, attr(X, "scaled:center"), attr(X, "scaled:scale")), d$${y}, k = ${q.k})`); return
      case 'tree': c.use('rpart'); fit(`rpart(${all}, DATA, method = "class", control = rpart.control(maxdepth = ${q.depth || 10}, minbucket = ${q.leaf || 1}, minsplit = 2, cp = 0.001))`, n => `predict(fit, ${n}, type = "class")`); c.put('print(fit)'); return
      case 'forest': c.use('randomForest'); fit(`randomForest(${all}, DATA, ntree = ${q.trees || 100})`, n => `predict(fit, ${n})`); return
      case 'bayes': c.use('e1071'); fit(`naiveBayes(${all}, DATA)`, n => `predict(fit, ${n})`); return
      case 'svm': c.use('e1071'); fit(`svm(${all}, DATA, kernel = "${{ line: 'linear', linear: 'linear', poly: 'polynomial' }[q.kernel] ?? 'radial'}", cost = ${q.C || 1})`, n => `predict(fit, ${n})`); return
      case 'line': c.use('nnet'); fit(`multinom(${all}, DATA, trace = FALSE, maxit = 1000)`, n => `predict(fit, ${n})`); c.put('print(fit)'); return
      case 'net': c.use('nnet'); c.say('The package nnet has one hidden layer'); fit(`nnet(${all}, DATA, size = ${nums(c, q.layers)[0]}, decay = 1e-3, maxit = 2000, trace = FALSE)`, n => `predict(fit, ${n}, type = "class")`); return
    }
    throw new NoCode('This method has no counterpart here')
  },
  lnumber: (c, q) => {
    const { y, X } = learn(c, q, false), next = fresh(c, q, X)
    if (c.py) { c.use('sklearn'); c.put('from sklearn.pipeline import make_pipeline', 'from sklearn.preprocessing import StandardScaler', 'from sklearn.model_selection import cross_val_score'); const [from, make] = ({ knn: ['neighbors import KNeighborsRegressor', `KNeighborsRegressor(${q.k})`], tree: ['tree import DecisionTreeRegressor', `DecisionTreeRegressor(max_depth=${q.depth || 'None'}, min_samples_leaf=${q.leaf || 1})`], forest: ['ensemble import RandomForestRegressor', `RandomForestRegressor(${q.trees || 100})`], line: ['linear_model import LinearRegression', 'LinearRegression()'], net: ['neural_network import MLPRegressor', `MLPRegressor((${nums(c, q.layers).join(', ')},), solver="lbfgs", max_iter=5000)`] } as Record<string, [string, string]>)[q.method] ?? []; if (!from) throw new NoCode('This method has no counterpart here'); c.put(`from sklearn.${from}`, `model = ${q.method === 'line' ? make : `make_pipeline(StandardScaler(), ${make})`}`, 'print("R squared in cross-validation:", cross_val_score(model, X, y, cv=5).mean())', 'model.fit(X, y)', ...(q.method === 'line' ? ['print("Constant", model.intercept_, "slopes", dict(zip(X.columns, model.coef_)))'] : [])); if (next) print(c, 'New rows:', `model.predict(${next})`); return }
    const all = `${y} ~ ${X.join(' + ')}`; if (q.method === 'line') c.put(`fit <- lm(${all}, d)`, 'print(summary(fit))'); else if (q.method === 'tree') { c.use('rpart'); c.put(`fit <- rpart(${all}, d, control = rpart.control(maxdepth = ${q.depth || 10}, minbucket = ${q.leaf || 1}, minsplit = 2, cp = 0.001))`, 'print(fit)') } else if (q.method === 'forest') { c.use('randomForest'); c.put(`fit <- randomForest(${all}, d, ntree = ${q.trees || 100})`, 'print(fit)') } else throw new NoCode('This method has no counterpart in R here'); if (next) print(c, 'New rows', `predict(fit, ${next})`)
  },
  lgroups: (c, q) => {
    const d = frame(c, q.data), X = d.names.filter((_, j) => !d.words[j]).map(clean), m = q.method, k = Number(q.groups), all = c.py ? `d[[${X.map(quoted).join(', ')}]]` : `d[, c(${X.map(quoted).join(', ')})]`; set(c, 'X', q.scale === 'no' ? all : c.py ? `(${all} - ${all}.mean()) / ${all}.std()` : `scale(${all})`)
    if (m !== 'dbscan' && !k) throw new NoCode('Give the number of groups for the code. The app chose it by comparing several.')
    if (c.py) { c.use('sklearn'); const w = m === 'kmeans' ? ['KMeans', `KMeans(${k}, n_init=20, random_state=1)`] : m === 'dbscan' ? ['DBSCAN', `DBSCAN(eps=${q.eps || 'None'}, min_samples=${q.least})`] : ['AgglomerativeClustering', `AgglomerativeClustering(${k}, linkage="${m}")`]; if (m === 'dbscan' && !q.eps?.trim()) throw new NoCode('Give the largest distance for the code'); c.put(`from sklearn.cluster import ${w[0]}`, 'from sklearn.metrics import silhouette_score', `groups = ${w[1]}.fit_predict(X)`, 'print(pd.Series(groups).value_counts())', ...(m === 'dbscan' ? [] : ['print("Silhouette", silhouette_score(X, groups))'])) } else { if (m === 'dbscan') throw new NoCode('Base R has no search for dense places'); c.use('cluster'); c.put(...(m === 'kmeans' ? [`set.seed(1); fit <- kmeans(X, ${k}, nstart = 20); groups <- fit$cluster`, 'print(fit$centers); print(fit$tot.withinss)'] : [`tree <- hclust(dist(X), "${m === 'ward' ? 'ward.D2' : m}"); groups <- cutree(tree, ${k})`, 'plot(tree, labels = FALSE)']), 'print(table(groups)); print(mean(silhouette(groups, dist(X))[, 3]))') }
  },
  lparts: (c, q) => { const d = frame(c, q.data), X = d.names.filter((_, j) => !d.words[j]).map(clean); if (c.py) { c.use('sklearn'); c.put('from sklearn.decomposition import PCA', `X = d[[${X.map(quoted).join(', ')}]]`, ...(q.method === 'corr' ? ['X = (X - X.mean()) / X.std()'] : []), 'fit = PCA().fit(X)', 'print("Spread", fit.explained_variance_)', 'print("Share", fit.explained_variance_ratio_)', 'print(pd.DataFrame(fit.components_.T, index=X.columns))') } else c.put(`fit <- prcomp(d[, c(${X.map(quoted).join(', ')})], scale. = ${q.method === 'corr' ? 'TRUE' : 'FALSE'})`, 'print(summary(fit)); print(fit$sdev^2); print(fit)') },
}
const nums2 = (t = '') => t.split(/[,\s]+/).filter(Boolean).map(Number)
function samples(c: Code, src: string, q: Q, name: string) {
  if (q.noise?.trim() && q.noise !== '0') c.once('The app adds random noise here. The code leaves it out.')
  if (/^[\s\d.,;+\-e/]+$/.test(src)) set(c, name, vec(c, src)); else { const e = prepare(src, ['t'], c.scope); set(c, 'signal', c.numeric(e, ['t'])); set(c, 't', c.py ? (c.use('np'), `np.arange(round(${one(c, q.fs)} * ${one(c, q.dur)})) / ${one(c, q.fs)}`) : `(0:(round(${one(c, q.fs)} * ${one(c, q.dur)}) - 1)) / ${one(c, q.fs)}`); set(c, name, 'signal(t)') }
  set(c, 'fs', one(c, q.fs || '1'))
}
/** Boxes that the code would leave out are filled in first, as the app does. */
export function topic(c: Code, id: TopicId, fields: Q): void { const f = WAYS[id]; if (!f) throw new NoCode(`${topicOf(id).name} has no counterpart in ${c.py ? 'Python' : 'R'} here`); f(c, filled(topicOf(id), fields)) }
