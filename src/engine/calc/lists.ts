import { dec, type Expr, freeSyms, HALF, key, list, mat, num, ONE, subst, ZERO } from '../ast'
import { solveLinear } from '../linalg/exact'
import { D } from '../numeric'
import { add_, decide, div_, fn_, mul_, pow_, rules, simplify, sub_ } from '../simplify'
import { fromPoly } from '../algebra'
import { gather } from '../stats'
import { define as def, fail, items, letter, value, whole } from './define'

const MOST = 10000
const put = (f: Expr, x: string, v: Expr) => simplify(subst(f, new Map([[x, v]])))
const L = 'Lists' as const
def(L, 'seq', [4, 5], 'List of the values of a formula, with an optional step', 'seq(k^2, k, 1, 5)', (f, k, a, b, s = ONE) => {
  const x = letter(k, 'seq'), step = value(s, 'seq'), n = Math.floor((value(b, 'seq') - value(a, 'seq')) / (step || fail('The step cannot be 0')) + 1e-9) + 1
  if (n > MOST) fail(`That is ${n} values. The limit is ${MOST}.`)
  return list(Array.from({ length: Math.max(0, n) }, (_, i) => put(f, x, add_(a, mul_(num(i), s)))))
})
def(L, 'range', [2, 3], 'List from a to b, with an optional step', 'range(0, 10, 2)', (a, b, s = ONE) => rules.seq({ k: 'sym', name: 'k' }, { k: 'sym', name: 'k' }, a, b, s))
def(L, 'sort', [1, 2], 'Sorts a list from small to large. Add -1 for large to small', 'sort({3, 1, 2})', (l, way = ONE) => { const s = gather.sorted(items(l, 'sort')); return list(value(way, 'sort') < 0 ? s.reverse() : s) })
def(L, 'reverse', 1, 'Turns a list around', 'reverse({1, 2, 3})', l => list(items(l, 'reverse').reverse()))
def(L, 'unique', 1, 'Leaves out repeated values', 'unique({1, 2, 2, 3})', l => { const seen = new Set<string>(); return list(items(l, 'unique').filter(e => !seen.has(key(e)) && seen.add(key(e)))) })
def(L, 'count', 1, 'How many items a list has', 'count({4, 5, 6})', l => num(items(l, 'count').length))
def(L, 'item', [2, 3], 'Item number k of a list, or the entry in row k and column c of a matrix', 'item({4, 5, 6}, 2)', (l, k, c) => {
  if (l.k === 'mat' && c) return l.rows[whole(k, 'The row', 1, l.rows.length) - 1][whole(c, 'The column', 1, l.rows[0].length) - 1]
  const a = items(l, 'item'), i = whole(k, 'The place', 1, a.length)
  return a[i - 1]
})
def(L, 'slice', 3, 'Items number a to b of a list', 'slice({4, 5, 6, 7}, 2, 3)', (l, a, b) => { const x = items(l, 'slice'); return list(x.slice(whole(a, 'The first place', 1) - 1, whole(b, 'The last place', 0))) })
def(L, 'join', [2, 99], 'Puts lists behind each other', 'join({1, 2}, {3})', (...a) => list(a.flatMap(x => (x.k === 'list' ? [...x.a] : [x]))))
def(L, 'filter', 3, 'Items for which a condition holds', 'filter(x > 2, x, {1, 2, 3, 4})', (c, v, l) => { const x = letter(v, 'filter'); return list(items(l, 'filter').filter(e => { const t = decide(put(c, x, e)); return t === null ? fail('This condition could not be decided for every item') : t })) })
def(L, 'map', 3, 'A formula applied to every item', 'map(x^2 + 1, x, {1, 2, 3})', (f, v, l) => { const x = letter(v, 'map'); return list(items(l, 'map').map(e => put(f, x, e))) })
const running = (join: (a: Expr, b: Expr) => Expr) => (l: Expr) => { let r: Expr | null = null; return list(items(l, 'A running total').map(e => (r = r ? join(r, e) : e))) }
def(L, 'cumsum', 1, 'Running totals', 'cumsum({1, 2, 3})', running((a, b) => add_(a, b)))
def(L, 'cumprod', 1, 'Running products', 'cumprod({1, 2, 3})', running((a, b) => mul_(a, b)))
def(L, 'differences', 1, 'Differences between neighbors', 'differences({1, 4, 9})', l => { const a = items(l, 'differences'); return list(a.slice(1).map((e, i) => sub_(e, a[i]))) })
def(L, 'frequencies', 1, 'Each value with how often it occurs', 'frequencies({1, 2, 2, 5})', l => { const s = gather.sorted(items(l, 'frequencies')), m = new Map<string, { e: Expr; n: number }>(); for (const e of s) { const o = m.get(key(e)); if (o) o.n++; else m.set(key(e), { e, n: 1 }) } return mat([...m.values()].map(o => [o.e, num(o.n)])) })
def(L, 'movavg', 2, 'Moving average over n neighbors', 'movavg({1, 2, 6, 3}, 2)', (l, n) => { const a = items(l, 'movavg'), k = whole(n, 'The number of neighbors', 1, a.length); return list(Array.from({ length: a.length - k + 1 }, (_, i) => div_(add_(...a.slice(i, i + k), ZERO), num(k)))) })
def(L, 'tolist', 1, 'All entries of a matrix as one list', 'tolist([1, 2; 3, 4])', m => list(m.k === 'mat' ? m.rows.flat() : items(m, 'tolist')))
def(L, 'tomatrix', 2, 'A list as a matrix with n columns', 'tomatrix({1, 2, 3, 4}, 2)', (l, n) => { const a = items(l, 'tomatrix'), c = whole(n, 'The number of columns', 1, a.length); if (a.length % c) fail(`${a.length} items do not fill rows of ${c}`); return mat(Array.from({ length: a.length / c }, (_, i) => a.slice(i * c, i * c + c))) })

const S = 'Statistics' as const
def(S, 'wmean', 2, 'Mean with weights or frequencies', 'wmean({80, 90}, {1, 3})', (x, w) => { const a = items(x, 'wmean'), b = items(w, 'wmean'); if (a.length !== b.length) fail(`There are ${a.length} values but ${b.length} weights`); return div_(add_(...a.map((e, i) => mul_(e, b[i])), ZERO), add_(...b, ZERO)) })
def(S, 'geomean', [1, 999], 'Geometric mean, for rates of growth', 'geomean({2, 8})', (...a) => { const x = gather.data(a); if (x.some(e => value(e, 'geomean') < 0)) fail('The geometric mean needs values of 0 or more'); return pow_(mul_(...x, ONE), num(1, x.length)) })
def(S, 'harmmean', [1, 999], 'Harmonic mean, for average speeds', 'harmmean({40, 60})', (...a) => { const x = gather.data(a); return div_(num(x.length), add_(...x.map(e => pow_(e, -1)), ZERO)) })
def(S, 'rms', [1, 999], 'Root mean square', 'rms({1, 7})', (...a) => { const x = gather.data(a); return pow_(div_(add_(...x.map(e => pow_(e, 2)), ZERO), num(x.length)), HALF) })
def(S, 'zscores', 1, 'How many sample standard deviations each value is from the mean', 'zscores({1, 2, 3})', l => { const x = items(l, 'zscores'), m = gather.mean(x), s = fn_('sstdev', l); return list(x.map(e => div_(sub_(e, m), s))) })
def(S, 'polyfit', 3, 'Polynomial in x of degree n that fits points best', 'polyfit({1, 2, 3}, {2, 4, 7}, 1)', (xs, ys, n) => {
  const x = items(xs, 'polyfit'), y = items(ys, 'polyfit'), k = whole(n, 'The degree', 0, 20)
  if (x.length !== y.length) fail(`There are ${x.length} x values but ${y.length} y values`)
  if (new Set(x.map(key)).size <= k) fail(`Degree ${k} needs at least ${k + 1} different x values`)
  const sum = (f: (i: number) => Expr) => add_(...x.map((_, i) => f(i)), ZERO), p = Array.from({ length: 2 * k + 1 }, (_, j) => sum(i => (j ? pow_(x[i], j) : ONE)))
  const r = solveLinear(Array.from({ length: k + 1 }, (_, i) => Array.from({ length: k + 1 }, (_, j) => p[i + j])), Array.from({ length: k + 1 }, (_, i) => [sum(q => (i ? mul_(pow_(x[q], i), y[q]) : y[q]))]))
  return fromPoly(r.x!.map(q => q[0]), { k: 'sym', name: 'x' })
})
def(S, 'lagrange', 2, 'The polynomial in x that goes through all points', 'lagrange({0, 1, 2}, {1, 2, 5})', (xs, ys) => rules.polyfit(xs, ys, num(items(xs, 'lagrange').length - 1)))

const P = 'Probability' as const, uniform = () => { const v = new Uint32Array(2); crypto.getRandomValues(v); return ((v[0] >>> 5) * 67108864 + (v[1] >>> 6)) / 9007199254740992 }
def(P, 'randnorm', [0, 3], 'Random value of a normal variable with mean and standard deviation. A third number gives a list', 'randnorm(100, 15)', (m = ZERO, s = ONE, n) => {
  if (value(s, 'randnorm') < 0) fail('The standard deviation cannot be negative')
  const one = () => add_(m, mul_(s, dec(new D((Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform())).toPrecision(10)))))
  return n ? list(Array.from({ length: whole(n, 'The number of values', 1, 1000) }, one)) : one()
})
def(P, 'randlist', 3, 'n random whole numbers from a to b', 'randlist(5, 1, 6)', (n, a, b) => list(Array.from({ length: whole(n, 'The number of values', 1, 1000) }, () => fn_('randint', a, b))))
const mixed = (a: Expr[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(uniform() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
def(P, 'shuffle', 1, 'A list in random order', 'shuffle({1, 2, 3, 4})', l => list(mixed(items(l, 'shuffle'))))
def(P, 'sample', 2, 'k random items of a list, each one at most once', 'sample({1, 2, 3, 4, 5}, 2)', (l, k) => { const a = mixed(items(l, 'sample')); return list(a.slice(0, whole(k, 'The number of items', 0, a.length))) })

// A sum or a product with one list adds or multiplies its items
for (const [name, all] of [['sum', (x: Expr[]) => add_(...x, ZERO)], ['prod', (x: Expr[]) => mul_(...x, ONE)]] as const) {
  const range = rules[name]
  rules[name] = (...a) => (a.length === 4 ? range(...a) : a.length === 1 ? (a[0].k === 'list' || a[0].k === 'mat' ? all(gather.data([...a])) : freeSyms(a[0]).size ? undefined : a[0]) : fail(`Write ${name}(k^2, k, 1, 10) for a range, or ${name}({1, 2, 3}) for a list`))
}
