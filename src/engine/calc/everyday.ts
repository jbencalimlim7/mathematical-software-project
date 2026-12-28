import { dec, type Expr, HALF, isNum, list, num, ONE, sym, ZERO } from '../ast'
import { realValue } from '../evalnum'
import { D, type Dec } from '../numeric'
import { add_, div_, fn_, mul_, pow_, simplify, sub_ } from '../simplify'
import { expand } from '../algebra'
import { define, fail, items, value, whole } from './define'

// ------------------------------------------------------------- points and figures
const G = 'Geometry' as const, pair = (p: Expr, q: Expr, what: string): [Expr[], Expr[]] => { const a = items(p, what), b = items(q, what); return a.length === b.length && a.length > 0 ? [a, b] : fail(`${what} needs two points with the same number of coordinates`) }
const size = (v: Expr[]) => pow_(add_(...v.map(e => pow_(e, 2)), ZERO), HALF)
define(G, 'hypot', [2, 9], 'Longest side of a right triangle: √(a² + b²)', 'hypot(3, 4)', (...a) => size(a), { js: (...a) => `Math.hypot(${a})` })
define(G, 'distance', 2, 'Distance between two points', 'distance((1, 2), (4, 6))', (p, q) => { const [a, b] = pair(p, q, 'distance'); return size(a.map((e, i) => sub_(e, b[i]))) })
define(G, 'midpoint', 2, 'Point in the middle of two points', 'midpoint((1, 2), (4, 6))', (p, q) => { const [a, b] = pair(p, q, 'midpoint'); return list(a.map((e, i) => mul_(HALF, add_(e, b[i])))) })
const slope = (p: Expr, q: Expr) => { const [a, b] = pair(p, q, 'slope'); if (a.length !== 2) return fail('A slope needs points in the plane'); const d = simplify(sub_(b[0], a[0])); return isNum(d) && d.v.isZero() ? fail('The line through these points is vertical') : div_(sub_(b[1], a[1]), d) }
define(G, 'slope', 2, 'Slope of the line through two points', 'slope((1, 2), (4, 6))', slope)
define(G, 'linethrough', 2, 'Line through two points, as a formula in x', 'linethrough((1, 2), (4, 6))', (p, q) => { const a = items(p, 'linethrough'), m = slope(p, q); return expand(add_(a[1], mul_(m, sub_(sym('x'), a[0])))) })
define(G, 'heron', 3, 'Area of a triangle from its three sides', 'heron(3, 4, 5)', (a, b, c) => { const v = [a, b, c].map(e => realValue(e)); if (v.every(Boolean) && (v.some(x => x!.lte(0)) || [0, 1, 2].some(i => v[i]!.gte(v[(i + 1) % 3]!.plus(v[(i + 2) % 3]!))))) return fail('No triangle has these sides'); const s = mul_(HALF, add_(a, b, c)); return pow_(mul_(s, sub_(s, a), sub_(s, b), sub_(s, c)), HALF) })
define(G, 'polyarea', 1, 'Area of a polygon from its corners, in order', 'polyarea({(0, 0), (4, 0), (4, 3)})', l => { const p = (l.k === 'mat' ? l.rows.map(r => [...r]) : items(l, 'polyarea').map(e => items(e, 'polyarea'))); if (p.length < 3 || p.some(q => q.length !== 2)) return fail('polyarea needs three or more points in the plane'); return fn_('abs', mul_(HALF, add_(...p.map((a, i) => { const b = p[(i + 1) % p.length]; return sub_(mul_(a[0], b[1]), mul_(b[0], a[1])) }))))})

// ------------------------------------------------------------- money
const M = 'Money' as const, n_ = (e: Expr, what: string): Dec => realValue(e, 30) ?? fail(`${what} must be a number`), out = (v: Dec) => dec(v.toSignificantDigits(20))
const per = (r: Expr) => { const i = n_(r, 'The rate').div(100); return i.lte(-1) ? fail('The rate must be above -100') : i }
/** Growth of 1, and the value of payments of 1 at the end. */
const growth = (i: Dec, n: Dec): [Dec, Dec] => { const g = i.plus(1).pow(n); return [g, i.isZero() ? n : g.minus(1).div(i)] }
const some = (n: Expr) => { const v = n_(n, 'The number of payments'); return v.gt(0) && v.lte(100000) ? v : fail('The number of payments must be above 0') }
define(M, 'payment', [3, 4], 'Payment for each period on a loan: payment(rate in % for a period, periods, loan)', 'payment(6/12, 360, 200000)', (r, n, p, end = ZERO) => { const [g, s] = growth(per(r), some(n)); return out(n_(p, 'The loan').times(g).minus(n_(end, 'The end amount')).div(s)) })
define(M, 'futurevalue', [3, 4], 'Savings after n payments: futurevalue(rate in %, periods, payment, start)', 'futurevalue(5/12, 120, 100, 1000)', (r, n, p, start = ZERO) => { const [g, s] = growth(per(r), some(n)); return out(n_(start, 'The start amount').times(g).plus(n_(p, 'The payment').times(s))) })
define(M, 'presentvalue', [3, 4], 'What n payments are worth today: presentvalue(rate in %, periods, payment, end amount)', 'presentvalue(5, 10, 1000)', (r, n, p, end = ZERO) => { const [g, s] = growth(per(r), some(n)); return out(n_(p, 'The payment').times(s).plus(n_(end, 'The end amount')).div(g)) })
define(M, 'compound', [3, 4], 'Amount with compound interest: compound(start, rate in % a year, years, times a year)', 'compound(1000, 5, 10, 12)', (p, r, t, m = ONE) => { const k = whole(m, 'Times a year', 1, 100000); return out(n_(p, 'The start amount').times(per(r).div(k).plus(1).pow(n_(t, 'The number of years').times(k)))) })
const worth = (i: Dec, f: Dec[]) => f.reduceRight((s, v) => s.div(i.plus(1)).plus(v), new D(0))
define(M, 'npv', 2, 'Net present value. The first amount is today: npv(rate in %, amounts)', 'npv(8, {-1000, 400, 400, 400})', (r, l) => out(worth(per(r), items(l, 'npv').map(e => n_(e, 'Each amount')))))
define(M, 'irr', 1, 'Internal rate of return in %, where the net present value is 0', 'irr({-1000, 400, 400, 400})', l => {
  const f = items(l, 'irr').map(e => n_(e, 'Each amount')), turns = f.filter(v => !v.isZero()).filter((v, i, a) => i && v.s !== a[i - 1].s).length
  if (!turns) return fail('This needs both money going out and money coming in')
  if (turns > 1) return fail('The amounts change sign more than once, so there can be several rates. Use npv with your own rate.')
  // The amounts change sign once, so there is one rate. The factor 1/(1 + i) is found by halving.
  let lo = new D(0), hi = new D(1); const g = (v: Dec) => f.reduceRight((s, c) => s.times(v).plus(c), new D(0)), s0 = g(lo).isZero() ? f.find(v => !v.isZero())!.s : g(lo).s
  while (g(hi).s === s0 && !g(hi).isZero()) { hi = hi.times(2); if (hi.gt(1e12)) return fail('No rate fits these amounts') }
  for (let k = 0; k < 90; k++) { const c = lo.plus(hi).div(2); if (g(c).s === s0) lo = c; else hi = c }
  return dec(new D(1).div(hi).minus(1).times(100).toSignificantDigits(18))
})
define(M, 'effrate', 2, 'Real yearly rate in % with compounding m times a year', 'effrate(12, 12)', (r, m) => { const k = whole(m, 'Times a year', 1, 100000); return out(per(r).div(k).plus(1).pow(k).minus(1).times(100)) })
define(M, 'nomrate', 2, 'Named yearly rate in % from the real one', 'nomrate(12.68, 12)', (r, m) => { const k = whole(m, 'Times a year', 1, 100000); return out(per(r).plus(1).pow(new D(1).div(k)).minus(1).times(k).times(100)) })
define(M, 'pctchange', 2, 'Change from a to b in percent', 'pctchange(50, 60)', (a, b) => (value(a, 'pctchange') ? mul_(num(100), div_(sub_(b, a), a)) : fail('A change from 0 has no percentage')))
define(M, 'markup', 2, 'Price when p percent is added', 'markup(200, 12)', (a, p) => mul_(a, add_(ONE, div_(p, num(100)))))
define(M, 'discount', 2, 'Price when p percent is taken off', 'discount(200, 15)', (a, p) => mul_(a, sub_(ONE, div_(p, num(100)))))
define(M, 'margin', 2, 'Profit as a percentage of the price: margin(cost, price)', 'margin(80, 100)', (c, p) => (value(p, 'margin') ? mul_(num(100), div_(sub_(p, c), p)) : fail('The price cannot be 0')))
