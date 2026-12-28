import { cancel, expand, factorExpr, fromPoly, isZeroExpr, numDen, simplifyFull, toPoly } from '../algebra'
import { contains, dec, type Expr, freeSyms, HALF, has, isConst, isFn, isNum, isSym, list, mapChildren, mat, num, ONE, PI, rel, subst, sym, TWO, ZERO } from '../ast'
import { diff, guessVar, quad } from '../calculus'
import { compileReal } from '../compile'
import { trace } from '../errors'
import { realValue } from '../evalnum'
import * as X from '../linalg/exact'
import { commonDivisor, multiple } from '../multipoly'
import { D } from '../numeric'
import { add_, div_, fn_, mul_, neg_, pow_, rules, simplify, sub_ } from '../simplify'
import { polyRoots } from '../solve'
import { recognize } from './extra'
import { curl, divergence, gradient, laplacian, shorter } from '../vector'
import { fft, wave } from '../signals/fft'
import { backward, forward, show } from '../signals/transform'
import { backExpr, laplace, unlaplace } from '../transforms/laplace'
import { seqExpr, unz, ztransform } from '../transforms/zeta'
import { define as def, fail, items, letter, value, whole } from './define'

const A = 'Algebra' as const, K = 'Calculus' as const, T = 'Transforms' as const
const near = (v: number) => dec(new D(v).toSignificantDigits(13))
const poly = (p: Expr, v: Expr | undefined, what: string): { c: Expr[]; x: string } => {
  const x = v ? letter(v, what) : guessVar(p), c = toPoly(expand(p), x) ?? toPoly(cancel(p), x)
  return c ? { c, x } : fail(`${what} needs a polynomial in ${x}`)
}
const at = (e: Expr, x: string, v: Expr) => simplify(subst(e, new Map([[x, v]])))

// ------------------------------------------------------------- polynomials and fractions
def(A, 'degree', [1, 2], 'Degree of a polynomial', 'degree(x^3 + 2x, x)', (p, v) => { const c = poly(p, v, 'degree').c; return num(c.length - 1) })
def(A, 'coeff', 3, 'The number in front of x to the power n', 'coeff(x^3 + 2x, x, 1)', (p, v, n) => poly(p, v, 'coeff').c[whole(n, 'The power')] ?? ZERO)
def(A, 'coeffs', [1, 2], 'All coefficients, highest power first', 'coeffs(x^3 + 2x - 1, x)', (p, v) => list(poly(p, v, 'coeffs').c.reverse()))
def(A, 'polyroots', [1, 2], 'All roots of a polynomial, or of a list of coefficients with the highest power first', 'polyroots({1, -3, 2})', (p, v) => {
  let c = p.k === 'list' || p.k === 'mat' ? items(p, 'polyroots').reverse() : poly(p, v, 'polyroots').c
  while (c.length && isZeroExpr(c[c.length - 1])) c = c.slice(0, -1)
  if (c.length < 2) return fail('A polynomial without x has no roots')
  return list(polyRoots(c).flatMap(r => Array<Expr>(r.k).fill(r.root)))
})
def(A, 'polyfromroots', 1, 'The polynomial in x with these roots', 'polyfromroots({1, 2, 3})', l => expand(mul_(...items(l, 'polyfromroots').map(r => sub_(sym('x'), r)), ONE)))
const resultant = (a: Expr[], b: Expr[]): Expr => {
  const m = a.length - 1, n = b.length - 1; if (!m && !n) return ONE
  const p = [...a].reverse(), q = [...b].reverse(), row = (c: Expr[], i: number) => Array.from({ length: m + n }, (_, j) => c[j - i] ?? ZERO)
  return simplifyFull(X.det([...Array.from({ length: n }, (_, i) => row(p, i)), ...Array.from({ length: m }, (_, i) => row(q, i))]))
}
def(A, 'resultant', 3, 'Resultant of two polynomials: 0 when they share a root', 'resultant(x^2 - 1, x - 2, x)', (p, q, v) => resultant(poly(p, v, 'resultant').c, poly(q, v, 'resultant').c))
def(A, 'discriminant', [1, 2], 'Discriminant of a polynomial, such as b² - 4ac', 'discriminant(a x^2 + b x + c, x)', (p, v) => {
  const { c, x } = poly(p, v, 'discriminant'), n = c.length - 1; if (n < 1) return fail(`The polynomial must contain ${x}`)
  if (n === 2) return simplifyFull(sub_(pow_(c[1], 2), mul_(num(4), c[2], c[0])))
  return simplifyFull(mul_(num((n * (n - 1)) / 2 % 2 ? -1 : 1), div_(resultant(c, c.slice(1).map((q, i) => mul_(num(i + 1), q))), c[n])))
})
def(A, 'completesquare', [1, 2], 'Writes a quadratic as a square plus a number', 'completesquare(x^2 + 6x + 1, x)', (p, v) => { const { c, x } = poly(p, v, 'completesquare'); if (c.length !== 3) return fail('Completing the square needs a polynomial of degree 2'); const h = simplifyFull(div_(c[1], mul_(TWO, c[2]))); return add_(mul_(c[2], pow_(add_(sym(x), h), 2)), simplifyFull(sub_(c[0], mul_(c[2], pow_(h, 2))))) })
def(A, 'collect', 2, 'Gathers the terms with the same power of x', 'collect(a x + b x + x^2, x)', (p, v) => { const { c, x } = poly(p, v, 'collect'); return fromPoly(c.map(q => (isConst(q) ? q : factorExpr(q))), sym(x)) })
def(A, 'numerator', 1, 'Top of a fraction', 'numerator((x + 1)/(x - 2))', e => numDen(isNum(e) ? e : cancel(e))[0])
def(A, 'denominator', 1, 'Bottom of a fraction', 'denominator(1/2 + 1/3)', e => numDen(isNum(e) ? e : cancel(e))[1])
def(A, 'together', 1, 'Puts everything over one denominator and cancels', 'together(1/x + 1/(x + 1))', cancel)
def(A, 'polygcd', 2, 'Greatest common divisor of two polynomials', 'polygcd(x^2 - 1, x^2 - 3x + 2)', (a, b) => commonDivisor(a, b) ?? fail('polygcd needs two polynomials'))
def(A, 'polylcm', 2, 'Least common multiple of two polynomials', 'polylcm(x^2 - 1, x^2 - 3x + 2)', (a, b) => multiple(a, b, commonDivisor(a, b) ?? fail('polylcm needs two polynomials')))
def(A, 'subs', [2, 99], 'Puts values in place of letters', 'subs(x^2 + y, x = 3, y = 1)', (e, ...r) => {
  const map = new Map(r.flatMap(q => (q.k === 'list' ? [...q.a] : [q])).map((q): [string, Expr] => (q.k === 'rel' && q.op === '=' && q.l.k === 'sym' ? [q.l.name, q.r] : fail('Write what to put in as x = 3'))))
  return simplify(subst(e, map))
})
def(A, 'lhs', 1, 'Left side of an equation', 'lhs(2x = 6)', e => (e.k === 'rel' ? e.l : fail('lhs needs an equation')))
def(A, 'rhs', 1, 'Right side of an equation', 'rhs(2x = 6)', e => (e.k === 'rel' ? e.r : fail('rhs needs an equation')))

// ------------------------------------------------------------- trigonometric forms
const bottomUp = (e: Expr, f: (x: Expr) => Expr): Expr => simplify(f(simplify(mapChildren(e, x => bottomUp(x, f)))))
const openUp = (e: Expr): Expr => {
  if (!isFn(e) || !['sin', 'cos', 'tan', 'sinh', 'cosh'].includes(e.name)) return e
  const hyper = e.name.endsWith('h'), S = (x: Expr) => openUp(fn_(hyper ? 'sinh' : 'sin', x)), C = (x: Expr) => openUp(fn_(hyper ? 'cosh' : 'cos', x)), u = expand(e.a[0])
  if (e.name === 'tan') return u.k === 'add' || u.k === 'mul' && isNum(u.a[0]) && u.a[0].v.isInt() && !u.a[0].v.abs().isOne() ? div_(S(u), C(u)) : e
  let a: Expr, b: Expr
  if (u.k === 'add') { a = u.a[0]; b = add_(...u.a.slice(1)) } else if (u.k === 'mul' && isNum(u.a[0]) && u.a[0].v.isInt() && u.a[0].v.n > 1n && u.a[0].v.n <= 40n) { a = mul_(...u.a.slice(1)); b = sub_(u, a) } else return e
  return e.name.startsWith('sin') ? add_(mul_(S(a), C(b)), mul_(C(a), S(b))) : add_(mul_(C(a), C(b)), mul_(hyper ? ONE : num(-1), S(a), S(b)))
}
def(A, 'trigexpand', 1, 'Opens sines and cosines of sums and multiples', 'trigexpand(sin(2x))', e => expand(bottomUp(e, openUp)))
/** Products and powers of sines and cosines as single sines and cosines. */
const linear = (e: Expr): Expr => {
  const x = expand(e)
  if (x.k === 'add') return add_(...x.a.map(linear))
  const all = (x.k === 'mul' ? [...x.a] : [x]).flatMap(q => (q.k === 'pow' && isNum(q.e) && q.e.v.isInt() && q.e.v.n > 1n && q.e.v.n <= 30n && isFn(q.b) && ['sin', 'cos'].includes(q.b.name) ? Array<Expr>(Number(q.e.v.n)).fill(q.b) : [q]))
  const t = all.filter(q => isFn(q) && ['sin', 'cos'].includes(q.name)) as Extract<Expr, { k: 'fn' }>[], rest = all.filter(q => !t.includes(q as never))
  if (t.length < 2) return x
  const [p, q, ...more] = t, [a, b] = [p.a[0], q.a[0]], u = simplify(expand(sub_(a, b))), w = simplify(expand(add_(a, b)))
  const pair = p.name === 'sin' && q.name === 'sin' ? sub_(fn_('cos', u), fn_('cos', w)) : p.name === 'cos' && q.name === 'cos' ? add_(fn_('cos', u), fn_('cos', w)) : p.name === 'sin' ? add_(fn_('sin', w), fn_('sin', u)) : sub_(fn_('sin', w), fn_('sin', u))
  return linear(mul_(HALF, pair, ...rest, ...more))
}
def(A, 'trigreduce', 1, 'Turns powers and products of sines and cosines into single ones', 'trigreduce(sin(x)^2)', linear)

// ------------------------------------------------------------- calculus
const vars = (e: Expr, v: Expr | undefined, what: string): string[] => (v ? (v.k === 'list' ? [...v.a] : [v]).map(q => letter(q, what)) : [...freeSyms(e)].sort())
const area = (f: Expr, x: string, a: Expr, b: Expr): Expr => { const g = compileReal(f, [x]), lo = value2(a), hi = value2(b), r = quad(g, lo, hi); if (!Number.isFinite(r.value)) return fail('This integral has no finite value here'); if (r.error > 1e-7 * Math.max(1, Math.abs(r.value))) return fail('This integral did not settle, so it may not have a value'); trace.numerical = true; return near(r.value) }
const value2 = (e: Expr) => (isSym(e, 'inf') ? Infinity : e.k === 'mul' && contains(e, q => isSym(q, 'inf')) ? -Infinity : value(e, 'A limit'))
/** The exact integral, or the number when there is no formula or it takes complex steps. */
const total = (f: Expr, x: string, a: Expr, b: Expr): Expr => { try { const r = rules.integral(f, sym(x), a, b); if (r && !contains(r, q => isFn(q, 'integral')) && !(isConst(r) && !realValue(r))) return r } catch { /* the number below is the answer then */ } return area(f, x, a, b) }
def(K, 'numint', 4, 'Integral as a decimal number, without looking for a formula', 'numint(e^(-x^2), x, 0, 1)', (f, v, a, b) => area(f, letter(v, 'numint'), a, b))
def(K, 'arclen', 4, 'Length of the curve y = f(x) from a to b', 'arclen(x^2, x, 0, 1)', (f, v, a, b) => { const x = letter(v, 'arclen'); return total(pow_(simplifyFull(add_(ONE, pow_(diff(f, x), 2))), HALF), x, a, b) })
def(K, 'avgvalue', 4, 'Average value of f from a to b', 'avgvalue(x^2, x, 0, 3)', (f, v, a, b) => div_(total(f, letter(v, 'avgvalue'), a, b), sub_(b, a)))
def(K, 'volrev', 4, 'Volume when y = f(x) turns around the x-axis', 'volrev(sqrt(x), x, 0, 4)', (f, v, a, b) => mul_(PI, total(simplifyFull(pow_(f, 2)), letter(v, 'volrev'), a, b)))
def(K, 'arearev', 4, 'Surface when y = f(x) turns around the x-axis', 'arearev(x, x, 0, 1)', (f, v, a, b) => { const x = letter(v, 'arearev'); return mul_(TWO, PI, total(mul_(fn_('abs', f), pow_(simplifyFull(add_(ONE, pow_(diff(f, x), 2))), HALF)), x, a, b)) })
def(K, 'curvature', 3, 'Curvature of y = f(x) at x = a', 'curvature(x^2, x, 0)', (f, v, a) => { const x = letter(v, 'curvature'), p = diff(f, x); return at(div_(fn_('abs', diff(p, x)), pow_(add_(ONE, pow_(p, 2)), num(3, 2))), x, a) })
def(K, 'tangentline', 3, 'Tangent to y = f(x) at x = a, as a formula in x', 'tangentline(x^2, x, 1)', (f, v, a) => { const x = letter(v, 'tangentline'); return expand(add_(at(f, x, a), mul_(rules.diffat(f, v, a)!, sub_(sym(x), a)))) })
def(K, 'normalline', 3, 'Line at right angles to y = f(x) at x = a', 'normalline(x^2, x, 1)', (f, v, a) => { const x = letter(v, 'normalline'), m = rules.diffat(f, v, a)!; if (isZeroExpr(m)) return fail(`The curve is flat here, so this line is vertical`); return expand(sub_(at(f, x, a), div_(sub_(sym(x), a), m))) })
def(K, 'implicitdiff', 3, 'Slope dy/dx of a curve given by an equation', 'implicitdiff(x^2 + y^2 = 25, x, y)', (e, x, y) => { const F = e.k === 'rel' ? sub_(e.l, e.r) : e, b = diff(F, letter(y, 'implicitdiff')); if (isZeroExpr(b)) return fail('The equation does not contain the second letter'); const [n, d] = numDen(cancel(neg_(div_(diff(F, letter(x, 'implicitdiff')), b)))); return div_(factorExpr(n), factorExpr(d)) })
/** The best of the ends, the places where the slope is 0 and a search on a grid. */
const best = (sign: 1 | -1, name: string) => (f: Expr, v: Expr, a: Expr, b: Expr): Expr => {
  const x = letter(v, name), g0 = compileReal(f, [x]), g = (t: number) => { const y = g0(t); return Number.isFinite(y) ? sign * y : Infinity }, lo = value(a, name), hi = value(b, name), N = 2000
  if (!(lo < hi)) return fail('The second limit must be larger than the first')
  let k = 0, y = Infinity; for (let i = 0; i <= N; i++) { const q = g(lo + ((hi - lo) * i) / N); if (q < y) { y = q; k = i } }
  if (y === Infinity) return fail('The function has no real values in this range')
  let p = lo + ((hi - lo) * Math.max(0, k - 1)) / N, q = lo + ((hi - lo) * Math.min(N, k + 1)) / N; const r = (Math.sqrt(5) - 1) / 2
  for (let i = 0; i < 90; i++) { const c = q - r * (q - p), d = p + r * (q - p); if (g(c) <= g(d)) q = d; else p = c }
  const t = [lo, hi, (p + q) / 2].reduce((m, c) => (g(c) < g(m) - 1e-15 * Math.abs(g(m)) ? c : m), (p + q) / 2), close = (e: Expr) => { const w = realValue(e); return !!w && Math.abs(w.toNumber() - t) < 1e-5 * Math.max(1, hi - lo) }
  let place: Expr | undefined = [a, b].find(close)
  // A short number that makes the slope exactly 0 is the place itself
  if (!place) try { const q = recognize(new D(t).toSignificantDigits(8)) ?? num(Math.round(t)); if (close(q) && isZeroExpr(simplifyFull(at(diff(f, x), x, q)))) place = q } catch { /* the equation is tried next */ }
  const said = [...trace.notes]
  if (!place) try { const s = rules.solve(rel('=', diff(f, x), ZERO), v); if (s?.k === 'list') place = s.a.map(e => (e.k === 'rel' ? e.r : e)).find(e => isConst(e) && close(e)) } catch { /* the search has the answer */ }
  trace.notes.clear(); said.forEach(n => trace.notes.add(n)); trace.notes.add('The place, then the value there')
  if (place && !contains(place, e => e.k === 'dec')) return list([place, at(f, x, place)])
  trace.numerical = true
  return list([dec(new D(Math.abs(t) < 1e-9 ? 0 : t).toSignificantDigits(8)), near(sign * g(t))])
}
def(K, 'fmin', 4, 'Lowest point of f between a and b, as {x, value}', 'fmin(x^2 - 2x, x, -5, 5)', best(1, 'fmin'))
def(K, 'fmax', 4, 'Highest point of f between a and b, as {x, value}', 'fmax(x e^(-x), x, 0, 5)', best(-1, 'fmax'))
const axes = (v: Expr | undefined, what: string) => (v ? vars(v, v, what) : ['x', 'y', 'z'])
def(K, 'gradient', [1, 2], 'Slopes in every direction', 'gradient(x^2 y, {x, y})', (f, v) => list(gradient(f, vars(f, v, 'gradient'))))
def(K, 'hessian', [1, 2], 'Matrix of second derivatives', 'hessian(x^2 y, {x, y})', (f, v) => { const l = vars(f, v, 'hessian'); if (!l.length) return fail('hessian needs a function with letters'); return mat(l.map(p => l.map(q => shorter(diff(diff(f, p), q))))) })
def(K, 'jacobian', [1, 2], 'Matrix of the slopes of several functions', 'jacobian({x y, x + y}, {x, y})', (F, v) => { const l = vars(F, v, 'jacobian'); if (!l.length) return fail('jacobian needs functions with letters'); return mat(items(F, 'jacobian').map(f => gradient(f, l))) })
def(K, 'laplacian', [1, 2], 'Sum of the second derivatives', 'laplacian(x^2 + y^2, {x, y})', (f, v) => laplacian(f, vars(f, v, 'laplacian')))
def(K, 'divergence', [1, 2], 'Divergence of a field in x, y and z', 'divergence({x^2, x y})', (F, v) => { const f = items(F, 'divergence'), l = axes(v, 'divergence'); if (f.length > l.length) return fail('The field has more parts than there are letters'); return divergence(f, l) })
def(K, 'curl', 1, 'Curl of a field in x, y and z', 'curl({-y, x, 0})', F => { const f = items(F, 'curl'); if (f.length < 2 || f.length > 3) return fail('curl needs a field with 2 or 3 parts'); const c = curl(f); return c.length === 1 ? c[0] : list(c) })

// ------------------------------------------------------------- transforms
const none = (what: string): never => fail(`No formula was found for this ${what}`)
/** The transform code has fixed letters, so other letters are changed on the way in and out. */
const swap = (e: Expr, from: string, to: string): Expr => (from === to ? e : has(e, to) ? fail(`The letter ${to} is needed here, so use another one`) : simplify(subst(e, new Map([[from, sym(to)]]))))
def(T, 'laplace', [1, 3], 'Laplace transform of f(t)', 'laplace(sin(2t), t, s)', (f, v = sym('t'), w = sym('s')) => { const t = letter(v, 'laplace'), s = letter(w, 'laplace'), r = laplace(f, t); return r ? swap(simplifyFull(r.e), 's', s) : none('Laplace transform') })
def(T, 'invlaplace', [1, 3], 'The function of t with a given Laplace transform', 'invlaplace(1/(s^2 + 4), s, t)', (F, v = sym('s'), w = sym('t')) => { const r = unlaplace(swap(F, letter(v, 'invlaplace'), 's')); return r ? swap(backExpr(r), 't', letter(w, 'invlaplace')) : none('inverse transform') })
def(T, 'fourier', [1, 3], 'Fourier transform with e^(-iωt)', 'fourier(e^(-t^2), t, w)', (f, v = sym('t'), w = sym('omega')) => { const o = letter(w, 'fourier'), r = forward(f, letter(v, 'fourier'), 'angular', o); return r ? show(r, o) : none('Fourier transform') })
def(T, 'invfourier', [1, 3], 'The function of t with a given Fourier transform', 'invfourier(2/(1 + w^2), w, t)', (F, v = sym('omega'), w = sym('t')) => { const o = letter(w, 'invfourier'), r = backward(F, letter(v, 'invfourier'), 'angular', o); return r ? show(r, o) : none('inverse transform') })
def(T, 'ztrans', [1, 3], 'Z-transform of x(n), from n = 0 on', 'ztrans((1/2)^n, n, z)', (f, v = sym('n'), w = sym('z')) => { const r = ztransform(swap(f, letter(v, 'ztrans'), 'n')); return r ? swap(simplifyFull(r.e), 'z', letter(w, 'ztrans')) : none('Z-transform') })
def(T, 'invztrans', [1, 3], 'The sequence x(n) with a given Z-transform', 'invztrans(z/(z - 3), z, n)', (F, v = sym('z'), w = sym('n')) => { const r = unz(swap(F, letter(v, 'invztrans'), 'z')); return r ? swap(seqExpr(r), 'n', letter(w, 'invztrans')) : none('inverse transform') })
const spectrum = (back: boolean) => (l: Expr): Expr => {
  const a = items(l, 'fft'); if (a.length > 4096) return fail('The limit is 4096 values')
  const p = a.map(e => [value(rules.re(e) ?? e, 'fft'), value(rules.im(e) ?? ZERO, 'fft')]), r = fft(wave(p.map(q => q[0]), p.map(q => q[1])), back), big = Math.max(...r.re.map(Math.abs), ...r.im.map(Math.abs), 1e-300), k = (v: number) => (Math.abs(v) < 1e-13 * big ? ZERO : near(v))
  trace.numerical = true
  return list(Array.from(r.re, (v, i) => add_(k(v), mul_(k(r.im[i]), sym('i')))))
}
def(T, 'fft', 1, 'Discrete Fourier transform of a list', 'fft({1, 2, 3, 4})', spectrum(false))
def(T, 'ifft', 1, 'Inverse discrete Fourier transform', 'ifft({10, -2, 2, -2})', spectrum(true))
def(T, 'convolve', 2, 'Convolution of two lists. It also multiplies polynomials', 'convolve({1, 2}, {1, 3})', (a, b) => { const p = items(a, 'convolve'), q = items(b, 'convolve'); if (p.length * q.length > 40000) return fail('These lists are too long'); return list(Array.from({ length: p.length + q.length - 1 }, (_, k) => add_(...p.flatMap((x, i) => (q[k - i] ? [mul_(x, q[k - i])] : [])), ZERO))) })
