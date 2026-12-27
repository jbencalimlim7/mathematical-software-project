import { expand, toPoly } from '../algebra'
import { type Expr, freeSyms, isInt, isNum, num, PI, subst as substAll, sym } from '../ast'
import { compileReal } from '../compile'
import { MathError } from '../errors'
import { approx, evalC } from '../evalnum'
import { readInput, resolve } from '../evaluate'
import { blank, bothSides, type Reader, text } from '../numerical/read'
import type { NumAnswer, Plot } from '../numerical/types'
import { decToQ, withPrec } from '../numeric'
import { lettersOf, straight } from '../optimize/limits'
import { listed } from '../optimize/linear'
import { toLatex, toText } from '../print'
import { babs, bgcd, isPrime, isqrt, modpow, Q, Q0, Q1 } from '../rational'
import { mul_, pow_, simplify } from '../simplify'
import { bernoulli, cfOf, convergents, factorsOf, fromSpf, inverse, mod, muOf, omegaOf, partitions, pell, phiOf, primality, primesIn, sieve, sigmaOf, spf, surd, tauOf, wholeSystem, lcm } from './core'
import { big, bigTex, fracTex, table, wholeOf } from './read'

const observed = (text: string): NumAnswer['proof'] => ({ level: 'found', tag: 'Observed', text })
const proved = (text = 'Exact arithmetic with whole numbers.'): NumAnswer['proof'] => ({ level: 'proved', text })

export const EXPLORE = [
  { id: 'list', name: 'Primes in a range', about: 'Lists the primes between two numbers with the sieve of Eratosthenes. The time grows a little faster than the length of the range.' },
  { id: 'count', name: 'How many primes', about: 'Counts primes up to a number, and compares the count with x / ln x and with the logarithmic integral.' },
  { id: 'gaps', name: 'Prime gaps', about: 'Shows the distance from each prime to the next.' },
  { id: 'twins', name: 'Twin primes', about: 'Lists pairs of primes that differ by 2. Nobody knows if there are infinitely many.' },
  { id: 'goldbach', name: 'Sums of two primes', about: 'Counts the ways to write even numbers as a sum of two primes (Goldbach’s conjecture).' },
  { id: 'mersenne', name: 'Mersenne and Fermat numbers', about: 'Tests 2^p − 1 for each prime p up to the end, and 2^(2^k) + 1.' },
  { id: 'spiral', name: 'Ulam’s spiral', about: 'Writes the numbers in a spiral and marks the primes. Many of them fall on diagonal lines.' },
]
export function solveExplore(r: Reader): NumAnswer {
  const id = r.q.method, a = wholeOf(r, 'a', 'the start', 0n), b = wholeOf(r, 'b', 'the end', 2n), A = id === 'list' || id === 'gaps' || id === 'twins' ? a : 0n
  if (A > b) throw new MathError('The start must not be above the end')
  const cap = (n: bigint, what: string) => { if (b > n) throw new MathError(`Use an end of at most ${what}`, 'limit') }
  if (id === 'mersenne') {
    cap(1300n, '1,300 here: it is the largest exponent p')
    const rows: string[][] = [], yes: number[] = []
    for (const p of sieve(Number(b))) { const v = primality(2n ** BigInt(p) - 1n); if (v.prime) yes.push(p); if (v.prime || rows.length < 40) rows.push([String(p), big(2n ** BigInt(p) - 1n), v.prime ? 'prime' : 'not prime', v.prime ? `${big(2n ** BigInt(p - 1) * (2n ** BigInt(p) - 1n), 24)}` : v.factor ? `divisible by ${v.factor}` : '·']) }
    const out = blank(`2^p-1\\text{ for primes }p\\le ${b}`)
    out.answer = `p=${yes.join(',\\,')}`; out.store = `{${yes.join(', ')}}`; out.say = `2^p − 1 is prime for ${yes.length} exponents up to ${b}. Each one gives an even perfect number, 2^(p − 1) · (2^p − 1).`; out.proof = proved('The test of Lucas and Lehmer decides each of these numbers.')
    out.notes.push('It is not known if there are infinitely many Mersenne primes. No odd perfect number is known either.')
    out.tables.push(table('Fermat numbers', ['k', '2^(2^k) + 1', 'Result'], [0, 1, 2, 3, 4, 5, 6, 7, 8].map(k => { const F = 2n ** (2n ** BigInt(k)) + 1n, p = k ? modpow(3n, (F - 1n) / 2n, F) === F - 1n : true; return [String(k), big(F), p ? 'prime' : 'not prime (Pépin)'] }), 'Only the first five are known to be prime. It is a conjecture that there are no more.'))
    out.tables.push(table('Mersenne numbers', ['p', '2^p − 1', 'Result', 'Perfect number or factor'], rows, rows.length >= 40 ? 'After the first 40 rows, only primes are listed.' : undefined))
    return out
  }
  if (id === 'spiral') {
    cap(40000n, '40,000 for the spiral'); const w = Math.max(3, Math.ceil(Math.sqrt(Number(b)))), size = w % 2 ? w : w + 1, cells = Array.from({ length: size }, () => Array<number>(size).fill(-1)), set = new Set(sieve(size * size)), out = blank(`1,2,3,\\ldots,${b}`)
    let [x, y, dx, dy, run, left, turns] = [(size - 1) / 2, (size - 1) / 2, 1, 0, 1, 1, 0]
    for (let n = 1; n <= Number(b); n++) { cells[y][x] = set.has(n) ? 1 : 0; x += dx; y += dy; if (!--left) { ;[dx, dy] = [dy, -dx]; if (++turns % 2 === 0) run++; left = run } if (x < 0 || y < 0 || x >= size || y >= size) break }
    const count = sieve(Number(b)).length
    out.answer = `\\pi(${b})=${count}`; out.store = `${count}`; out.say = `${count} of the numbers up to ${b} are prime. 1 is in the middle, and the numbers turn to the left.`; out.proof = observed('The diagonal lines come from formulas such as 4n² + 2n + 41 that give many primes. Why some formulas give so many is only a conjecture (Hardy and Littlewood).')
    out.pattern = { title: 'Ulam’s spiral', cells, colors: 2, legend: ['Not prime', 'Prime'] }
    return out
  }
  if (id === 'count' || id === 'goldbach') {
    cap(id === 'count' ? 20000000n : 20000n, id === 'count' ? '20,000,000' : '20,000'); const n = Number(b), p = sieve(n)
    if (id === 'count') {
      const out = blank(`\\pi(${b})`), marks = [...new Set([...Array.from({ length: 60 }, (_, i) => Math.max(2, Math.round((n * (i + 1)) / 60))), n])], count: [number, number][] = [], li: [number, number][] = [], easy: [number, number][] = []
      const Li = (x: number) => { let s = 0; const k = 2000, h = (Math.log(x) - Math.log(2)) / k, g = (u: number) => Math.exp(u) / u; for (let i = 0; i <= k; i++) s += g(Math.log(2) + i * h) * (i === 0 || i === k ? 1 : i % 2 ? 4 : 2); return (s * h) / 3 }
      let j = 0; for (const x of marks) { while (j < p.length && p[j] <= x) j++; count.push([x, j]); li.push([x, Li(x)]); if (x > 3) easy.push([x, x / Math.log(x)]) }
      out.answer = `\\pi(${b})=${p.length}`; out.store = `${p.length}`; out.say = `There are ${p.length.toLocaleString('en')} primes up to ${Number(b).toLocaleString('en')}. The last one is ${p[p.length - 1].toLocaleString('en')}.`; out.proof = proved('Every prime was counted with a sieve.')
      out.facts.push({ name: 'x / ln x', value: n / Math.log(n), digits: 8 }, { name: 'Logarithmic integral from 2', value: Li(n), digits: 8, tip: 'A much better estimate' }, { name: 'Share of primes', value: `1 in ${text(n / p.length, 4)}` })
      out.notes.push('The prime number theorem proves that both estimates come close in relation to the count as x grows. How small the error stays is the Riemann hypothesis, which is not proved.')
      out.plots.push({ title: 'Primes up to x', xLabel: 'x', yLabel: 'count', series: [{ name: 'Primes counted', look: 'main', points: count }, { name: 'Logarithmic integral', look: 'other', points: li }, { name: 'x / ln x', look: 'true', points: easy }] })
      out.tables.push(table('Up to powers of ten', ['x', 'Primes', 'x / ln x', 'Logarithmic integral'], Array.from({ length: Math.floor(Math.log10(n) + 1e-9) }, (_, i) => 10 ** (i + 1)).map(x => { let k = 0; while (k < p.length && p[k] <= x) k++; return [x.toLocaleString('en'), k.toLocaleString('en'), Math.round(x / Math.log(x)).toLocaleString('en'), Math.round(Li(x)).toLocaleString('en')] })))
      return out
    }
    const is = new Uint8Array(n + 1); for (const q of p) is[q] = 1
    const pts: [number, number][] = [], ways = (m: number) => { let c = 0; for (const q of p) { if (2 * q > m) break; if (is[m - q]) c++ } return c }
    let least = [Infinity, 0]; for (let m = 4; m <= n; m += 2) { const c = ways(m); if (n <= 4000 || m > n - 4000) pts.push([m, c]); if (c < least[0]) least = [c, m] }
    const top = n - (n % 2), out = blank(`${top}=p+q`), pairs = p.filter(q => 2 * q <= top && is[top - q])
    if (n < 4) throw new MathError('Use an end of at least 4')
    out.answer = `${top}\\text{ is a sum of two primes in }${pairs.length}\\text{ ${pairs.length === 1 ? 'way' : 'ways'}}`; out.store = `${pairs.length}`; out.say = least[0] > 0 ? `Every even number from 4 to ${top} is a sum of two primes.` : `${least[1]} is not a sum of two primes.`; out.proof = observed(`This was checked for each number up to ${top}. Goldbach’s conjecture says that it is true for all even numbers, and nobody has proved it.`)
    out.plots.push({ title: 'Ways to write an even number as a sum of two primes', xLabel: 'even number', yLabel: 'ways', series: [{ name: 'Ways', look: 'main', dots: true, line: false, points: pts.slice(-1500) }] }); out.tables.push(table(`Ways for ${top}`, ['First prime', 'Second prime'], pairs.slice(0, 200).map(q => [String(q), String(top - q)])))
    return out
  }
  if (b - A > 5000000n) throw new MathError('Use a range of at most 5,000,000 numbers', 'limit')
  if (b.toString().length > 40) throw new MathError('Use numbers with at most 40 digits', 'limit')
  const p = primesIn(A, b), out = blank(`${bigTex(A)}\\le p\\le ${bigTex(b)}`), sure = b < 318665857834031151167461n
  out.proof = sure ? proved('Every number in the range was tested.') : { level: 'found', tag: 'Very likely', text: 'Numbers of this size are tested, but not proved, to be prime.' }
  if (id === 'list') {
    out.answer = `${p.length}\\text{ ${p.length === 1 ? 'prime' : 'primes'}}`; out.store = `${p.length}`; out.say = p.length ? `The first is ${big(p[0])}, and the last is ${big(p[p.length - 1])}.` : 'There is no prime in this range.'
    if (p.length) out.tables.push(table(p.length > 1000 ? 'The first 1,000 primes' : 'The primes', ['Primes'], [[p.slice(0, 1000).map(x => big(x)).join(', ')]]))
    return out
  }
  if (id === 'twins') {
    const t = p.slice(1).flatMap((q, i) => (q - p[i] === 2n ? [[p[i], q]] : []))
    out.answer = `${t.length}\\text{ twin ${t.length === 1 ? 'pair' : 'pairs'}}`; out.store = `${t.length}`; out.say = t.length ? `The last pair is ${big(t[t.length - 1][0])} and ${big(t[t.length - 1][1])}.` : 'There is no twin pair in this range.'; out.notes.push('It is a conjecture that twin primes never end. It is proved that infinitely many gaps between primes are 246 or less.')
    if (t.length) { out.tables.push(table(t.length > 300 ? 'The first 300 pairs' : 'The pairs', ['First', 'Second', 'Product'], t.slice(0, 300).map(([x, y]) => [big(x), big(y), big(x * y)]))); if (Number(b) < 1e15) { const step = Math.max(1, Math.floor(t.length / 400)); out.plots.push({ title: 'Twin pairs found', xLabel: 'up to', yLabel: 'pairs', series: [{ name: 'Pairs', look: 'main', points: t.flatMap(([x], i) => (i % step === 0 || i === t.length - 1 ? [[Number(x), i + 1] as [number, number]] : [])) }] }) } }
    return out
  }
  if (p.length < 2) throw new MathError('There are fewer than two primes in this range')
  const g = p.slice(1).map((q, i) => Number(q - p[i])), top = Math.max(...new Set(g)), at = g.indexOf(top), count = new Map<number, number>(); for (const x of g) count.set(x, (count.get(x) ?? 0) + 1)
  out.answer = `\\text{Largest gap: }${top}`; out.store = `${top}`; out.say = `It lies between ${big(p[at])} and ${big(p[at + 1])}. The average gap is ${text(Number(p[p.length - 1] - p[0]) / g.length, 4)}.`
  const rec: string[][] = []; let m = 0; g.forEach((x, i) => { if (x > m) { m = x; rec.push([String(x), big(p[i]), big(p[i + 1])]) } })
  if (Number(b) < 1e15) out.plots.push({ title: 'Gap after each prime', xLabel: 'prime', yLabel: 'gap to the next prime', series: [{ name: 'Gap', look: 'main', dots: true, line: false, points: g.slice(0, 1200).map((x, i) => [Number(p[i]), x]) }], ...(g.length > 1200 && { note: 'The first 1,200 gaps are drawn.' }) })
  const sizes = [...count].sort((x, y) => x[0] - y[0]); out.plots.push({ title: 'How often each gap appears', xLabel: 'gap', yLabel: 'times', series: [{ name: 'Times', look: 'other', dots: true, points: sizes }] })
  out.tables.push(table('How often each gap appears', ['Gap', 'Times'], sizes.map(([x, k]) => [String(x), String(k)])), table('Each gap that was the largest so far', ['Gap', 'From', 'To'], rec))
  return out
}

export const WHOLES = [
  { id: 'auto', name: 'Automatic', about: 'Solves straight equations and systems completely, and recognizes Pell equations, x² + y² = n and x² + y² = z². Other equations are searched.' },
  { id: 'search', name: 'Search in a range', about: 'Tries whole numbers in a range. It works for every equation, but says nothing about numbers outside the range.' },
]
const PARAM = ['t', 's', 'u', 'v', 'w', 'p', 'q', 'k']
export function solveDioph(r: Reader): NumAnswer {
  const src = r.text('f').split('\n').filter(t => t.trim())
  if (!src.length) throw new MathError('Enter an equation, such as 6x + 9y = 21', 'syntax')
  const raw = src.map(t => { const e = readInput(t, r.scope); return e.k === 'assign' ? ({ k: 'rel', op: '=', l: sym(e.name), r: e.value } as Expr) : e })
  if (raw.some(e => e.k !== 'rel' || e.op !== '=')) throw new MathError('Write each line as an equation with =', 'syntax')
  const v = lettersOf(r, raw, 8), eq = raw.map(bothSides), lin = eq.map(e => straight(e, v, r)), out = blank(raw.length > 1 ? `\\begin{cases}${raw.map(toLatex).join('\\\\')}\\end{cases}` : toLatex(raw[0]))
  if (r.q.method === 'auto' && lin.every(l => l)) {
    const rows = lin.map(l => { const d = [...l!.a, l!.k].reduce((s, q) => lcm(s, q.d), 1n); return { a: l!.a.map(q => q.n * (d / q.d)), b: -l!.k.n * (d / l!.k.d) } })
    const s = wholeSystem(rows.map(q => q.a), rows.map(q => q.b))
    if (s.bad !== undefined) { out.ok = false; out.answer = '\\text{No whole-number solution}'; out.say = s.bad; out.proof = proved('A remainder shows that no whole numbers fit.'); return out }
    const line = (i: number, x: string) => `${x}=${[s.x[i] || s.basis.every(q => !q[i]) ? bigTex(s.x[i]) : '', ...s.basis.map((q, k) => (q[i] ? `${q[i] < 0n ? '-' : '+'}${babs(q[i]) === 1n ? '' : bigTex(babs(q[i]))}${PARAM[k]}` : ''))].join('').replace(/^\+/, '')}`
    out.answer = v.map((x, i) => line(i, toLatex(sym(x)))).join(',\\quad '); out.store = `{${s.x.join(', ')}}`
    out.say = s.basis.length ? `Put any whole number in place of ${listed(PARAM.slice(0, s.basis.length))}. Every solution appears that way.` : 'This is the only solution.'
    out.proof = proved('The equations are brought to staircase form with whole-number steps, which loses no solution.')
    if (rows.length === 1 && v.length === 2) {
      const [p, q] = rows[0].a, g = bgcd(p, q); out.facts.push({ name: 'Common divisor of the factors', value: big(g), tip: 'There are solutions exactly when it divides the right side' })
      // How many solutions have both letters at least 0
      const d = s.basis[0]; let lo: Q | null = null, hi: Q | null = null; d.forEach((t, i) => { if (!t) return; const z = new Q(-s.x[i], t); if (t > 0n) { if (!lo || z.cmp(lo) > 0) lo = z } else if (!hi || z.cmp(hi) < 0) hi = z })
      const from = lo ? -(lo as Q).neg().floor() : null, to = hi ? (hi as Q).floor() : null
      if (from !== null && to !== null) { const n = to < from ? 0n : to - from + 1n; out.facts.push({ name: `Solutions with ${v[0]}, ${v[1]} ≥ 0`, value: big(n) }); if (n > 0n) out.tables.push(table(n > 200n ? 'The first 200 solutions without negative numbers' : 'Solutions without negative numbers', ['t', ...v], Array.from({ length: Number(n > 200n ? 200n : n) }, (_, i) => { const t = from + BigInt(i); return [big(t), ...s.x.map((x, j) => big(x + t * d[j]))] }))) }
      if (q) out.graph = [`${toText(raw[0])}`]
    }
    if (s.basis.length) out.tables.push(table('Some solutions', [...PARAM.slice(0, s.basis.length), ...v], [-3n, -2n, -1n, 0n, 1n, 2n, 3n].map(t => [...s.basis.map((_, k) => big(k ? 0n : t)), ...s.x.map((x, i) => big(x + t * s.basis[0][i]))])))
    return out
  }
  if (r.q.method === 'auto' && eq.length === 1) { const special = known(eq[0], v, r, out); if (special) return special }
  // A search: all letters but one are tried, and the last one is solved for or tried as well
  const n = wholeOf(r, 'n', 'the search range', 1n, 100000n), K = Number(n), low = r.q.from === 'zero' ? 0 : r.q.from === 'one' ? 1 : -K, f = eq.map(e => simplify(resolve(e, r.scope, v))), left = [...new Set(f.flatMap(e => [...freeSyms(e)]))].filter(x => !v.includes(x)), run = f.map(e => compileReal(e, v)), found: number[][] = [], end = Date.now() + 8000
  if (left.length) throw new MathError(`${left.join(', ')} has no value yet`)
  const exact = (x: number[]) => f.every(e => { const m = new Map(x.map((q, i) => [v[i], num(q)])); const z = simplify(resolve(substAll(e, m), r.scope)); return isNum(z) && z.v.isZero() }), x = Array<number>(v.length).fill(0)
  let tried = 0, stopped = false
  // Small numbers come first, so that a search that is cut short has covered a whole box
  const shell = (m: number) => { const go = (i: number, on: boolean) => { if (stopped) return; if (i === v.length) { if (!on) return; if ((++tried & 4095) === 0 && Date.now() > end) { stopped = true; return } const big = Math.max(...x.map(Math.abs), 1); if (run.every(g => { const t = g(...x); return Math.abs(t) < 1e-7 * big || !Number.isFinite(t) }) && exact(x)) found.push([...x]); return } for (let q = Math.max(low, -m); q <= m; q++) { if (i === v.length - 1 && !on && Math.abs(q) !== m) { if (q > -m && q < m) q = m - 1; continue } x[i] = q; go(i + 1, on || Math.abs(q) === m) } }; go(0, false) }
  let done = -1; for (let m = 0; m <= K && !stopped && found.length < 2000; m++) { shell(m); if (!stopped) done = m }
  found.sort((p, q) => p.reduce((s, t) => s + Math.abs(t), 0) - q.reduce((s, t) => s + Math.abs(t), 0))
  const box = low < 0 ? `from −${done} to ${done}` : `from ${low} to ${done}`
  out.answer = found.length ? `${found.slice(0, 8).map(q => `(${q.join(',\\,')})`).join(',\\;')}${found.length > 8 ? ',\\,\\ldots' : ''}` : '\\text{No solution in the range}'; out.ok = !!found.length; out.store = found.length ? `{${found[0].join(', ')}}` : ''
  out.say = `${found.length === 0 ? 'No solution' : found.length === 1 ? 'One solution' : `${found.length} solutions`} for (${v.join(', ')}) with every letter ${box}.`
  if (stopped || found.length >= 2000) out.warnings.push(`The search ended at ${done}, before the range was finished.`)
  out.proof = observed(`All ${tried.toLocaleString('en')} choices in the range were tried. Solutions outside it are possible.`)
  if (found.length) out.tables.push(table(found.length > 300 ? 'The first 300 solutions' : 'Solutions', v, found.slice(0, 300).map(q => q.map(t => big(BigInt(t))))))
  return out
}

/** Pell equations, sums of two squares and Pythagorean triples. */
function known(e0: Expr, v: string[], r: Reader, out: NumAnswer): NumAnswer | null {
  const e = simplify(expand(simplify(resolve(e0, r.scope, v)))), coef = (p: Expr | null | undefined) => (p && isInt(p) ? p.v.n : null)
  if (v.length === 2) {
    const [x, y] = v, px = toPoly(e, x, 2), c0 = px && toPoly(px[0], y, 2)
    if (!px || !c0 || px.length !== 3 || c0.length !== 3 || (px[1] && coef(px[1]) !== 0n) || coef(c0[1]) !== 0n) return null
    let [A, B, C] = [coef(px[2]), coef(c0[2]), coef(c0[0])]
    if (A === null || B === null || C === null) return null
    if (A < 0n) [A, B, C] = [-A, -B, -C]
    if (A === 1n && B === 1n && C < 0n && -C < 10n ** 24n) {
      const n = -C, f = factorsOf(n), bad = f.find(([p, k]) => p % 4n === 3n && k % 2 === 1)
      out.asked = `${x}^2+${y}^2=${bigTex(n)}`; out.proof = proved('Fermat: a number is a sum of two squares exactly when each prime of the form 4k + 3 appears an even number of times.')
      if (bad) { out.ok = false; out.answer = '\\text{No whole-number solution}'; out.say = `The prime ${big(bad[0])} has the form 4k + 3 and divides ${big(n)} an odd number of times.`; return out }
      if (n > 10n ** 13n) return null
      const all: [bigint, bigint][] = []; for (let a = 0n; 2n * a * a <= n; a++) { const s = isqrt(n - a * a); if (a * a + s * s === n) all.push([a, s]) }
      const total = all.reduce((s, [a, b]) => s + (a && b ? 4n : 2n) * (a === b ? 1n : 2n), 0n)
      out.answer = `${bigTex(n)}=${all.slice(0, 5).map(([a, b]) => `${a}^2+${b}^2`).join('=')}`; out.store = `{${all[0].join(', ')}}`; out.say = `${all.length === 1 ? 'One way' : `${all.length} ways`} without signs and order. With both signs and both orders there are ${n ? total : 1n} solutions.`
      out.tables.push(table('Ways', [x, y], all.map(([a, b]) => [big(a), big(b)]))); return out
    }
    if (A === 1n && B < 0n && C) {
      const D = -B, N = -C, s = isqrt(D)
      if (s * s === D) { // (x - s y)(x + s y) = N has only finitely many solutions
        if (babs(N) > 10n ** 12n) return null
        const sol = new Set<string>(); for (let d = 1n; d * d <= babs(N); d++) if (N % d === 0n) for (const p of [d, -d, N / d, -N / d]) { const q = N / p; if ((p + q) % 2n === 0n && (q - p) % (2n * s) === 0n) sol.add(`${(p + q) / 2n},${(q - p) / (2n * s)}`) }
        const all = [...sol].map(t => t.split(',').map(BigInt)).sort((a, b) => (babs(a[0]) < babs(b[0]) ? -1 : 1)); out.proof = proved(`The left side is (${x} − ${s > 1n ? s : ''}${y})(${x} + ${s > 1n ? s : ''}${y}), so every solution comes from a pair of divisors of ${N}.`)
        out.ok = !!all.length; out.answer = all.length ? all.slice(0, 8).map(q => `(${q.join(',\\,')})`).join(',\\;') + (all.length > 8 ? ',\\,\\ldots' : '') : '\\text{No whole-number solution}'; out.store = all.length ? `{${all[0].join(', ')}}` : ''; out.say = all.length ? `There are exactly ${all.length} solutions.` : 'No pair of divisors fits.'
        if (all.length) out.tables.push(table('All solutions', v, all.slice(0, 300).map(q => q.map(t => big(t))))); return out
      }
      const P = pell(D), [u, w] = P.one, next = ([a, b]: [bigint, bigint]): [bigint, bigint] => [a * u + D * b * w, a * w + b * u]
      let start: [bigint, bigint][] = []
      if (N === 1n) start = [P.one]
      else if (N === -1n) { out.facts.push({ name: 'Length of the period', value: String(P.period), tip: 'x² − D y² = −1 has solutions exactly when it is odd' }); if (!P.minus) { out.ok = false; out.answer = '\\text{No whole-number solution}'; out.say = `The continued fraction of √${D} has a period of even length ${P.period}, so −1 is never reached.`; out.proof = proved('This follows from the theory of continued fractions.'); return out } start = [P.minus] }
      else { // Every class has a member with y up to this bound
        const top = N > 0n ? isqrt((N * (u - 1n)) / (2n * D)) + 1n : isqrt((-N * (u + 1n)) / (2n * D)) + 1n
        if (top > 3000000n) return null
        for (let y0 = 0n; y0 <= top; y0++) { const t = N + D * y0 * y0; if (t < 0n) continue; const x0 = isqrt(t); if (x0 * x0 === t) { start.push([x0, y0]); if (x0 && y0) start.push([-x0, y0]) } }
        if (!start.length) { out.ok = false; out.answer = '\\text{No whole-number solution}'; out.say = `If there were a solution, one would have ${y} up to ${big(top)}, and none does.`; out.proof = proved('Every family of solutions has a member below that bound.'); return out }
      }
      const seen = new Map<string, [bigint, bigint]>(), first = start.map(q => [...q] as [bigint, bigint]); for (let k = 0; k < 8; k++) start = start.map(q => { const a = [babs(q[0]), babs(q[1])] as [bigint, bigint]; seen.set(a.join(), a); return next(q) })
      const all = [...seen.values()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1)).slice(0, Math.max(8, first.length)), least = all.find(q => q[1]) ?? all[0]
      out.answer = `(${least.map(t => bigTex(t)).join(',\\,')})${all.filter(q => q !== least).slice(0, 2).map(q => `,\\;(${q.map(t => bigTex(t)).join(',\\,')})`).join('')},\\;\\ldots`; out.store = `{${least.join(', ')}}`
      out.say = `There are infinitely many solutions. The next one comes from multiplying ${x} + ${y}√${D} by ${big(u)} + ${big(w)}√${D}.`; out.proof = proved(`The smallest solution of ${x}² − ${D}${y}² = 1 comes from the continued fraction of √${D}, and it produces all the others.`)
      out.facts.push({ name: `Smallest solution of ${x}² − ${D}${y}² = 1`, value: `${big(u)}, ${big(w)}` }); out.tables.push(table('The smallest solutions, without signs', [x, y], all.map(q => q.map(t => big(t))))); return out
    }
    return null
  }
  if (v.length === 3) {
    const squares = v.map(x => { const p = toPoly(e, x, 2); return p?.length === 3 && coef(p[1]) === 0n ? coef(p[2]) : null })
    const plain = simplify(substAll(e, new Map(v.map(x => [x, num(0)]))))
    if (squares.some(q => q === null || babs(q) !== 1n) || !isInt(plain) || plain.v.n || Math.abs(squares.reduce((s, q) => s + Number(q), 0)) !== 1) return null
    const odd = squares.findIndex(q => squares.filter(t => t === q).length === 1), [a, b] = v.filter((_, i) => i !== odd), c = v[odd], rows: string[][] = []
    const list: bigint[][] = []; for (let m = 2n; m <= 12n; m++) for (let n = 1n; n < m; n++) if ((m - n) % 2n && bgcd(m, n) === 1n) list.push([m, n, m * m - n * n, 2n * m * n, m * m + n * n])
    list.sort((p, q) => (p[4] < q[4] ? -1 : 1)).slice(0, 40).forEach(q => rows.push(q.map(t => big(t))))
    out.answer = `${a}=k(m^2-n^2),\\quad ${b}=2kmn,\\quad ${c}=k(m^2+n^2)`; out.store = '{3, 4, 5}'; out.say = `Every solution has this form, with ${a} and ${b} in either order and with any signs. When m and n have no common divisor and one of them is even, k = 1 gives a triple without a common divisor.`; out.proof = proved('This is Euclid’s formula for Pythagorean triples.')
    out.tables.push(table('Triples without a common divisor', ['m', 'n', a, b, c], rows)); return out
  }
  return null
}

export const CFS = [{ id: 'auto', name: 'Continued fraction', about: 'Takes the whole part, turns the rest upside down, and repeats. Fractions end, square roots repeat, and other numbers go on without a known end.' }]
export function solveCf(r: Reader): NumAnswer {
  const raw = r.expr('f', 'a number'), e = simplify(resolve(raw, r.scope)), most = r.whole('n', 'the number of terms', 1, 200), out = blank(toLatex(raw))
  if (freeSyms(e).size) throw new MathError('Enter a number, such as 415/93, sqrt(7) or pi')
  const x = approx(e, 30); if (!x.im.isZero()) throw new MathError('Use a real number')
  let a: bigint[] = [], from = -1, ends = false
  const quad = isNum(e) ? null : asSurd(e)
  if (isNum(e)) { a = cfOf(e.v); ends = true; out.proof = proved('A fraction always ends.') }
  else if (quad) { const s = surd(...quad); if (s.from < 0) throw new MathError('This period is longer than 20,000 terms', 'limit'); a = s.a; from = s.from; out.proof = proved('The same remainder came back, so the terms repeat forever (Lagrange).') }
  else {
    // The terms agree for the number a little lower and a little higher, so rounding cannot have changed them
    const digits = 30 + Math.ceil(most * 1.3), v = withPrec(digits + 10, () => decToQ(evalC(e).re.toSignificantDigits(digits))), eps = new Q(1n, 10n ** BigInt(digits - 6)), p = cfOf(v.sub(eps)), q = cfOf(v.add(eps)); let k = 0; while (k < p.length && k < q.length && p[k] === q[k]) k++
    a = p.slice(0, Math.max(1, Math.min(k, most))); out.proof = observed(`The first ${a.length} terms are certain. No end and no repetition can be read from them.`)
  }
  const period = from >= 0 ? a.length - from : 0, long = from >= 0 ? [...a, ...Array.from({ length: Math.max(0, most - a.length) }, (_, i) => a[from + (i % period)])] : a, shown = long.slice(0, most), c = convergents(shown), rest = a.slice(1, 31).map(t => bigTex(t))
  out.answer = from >= 0 && a.length <= 32 ? `\\left[${a[0]};\\,${from > 1 ? `${rest.slice(0, from - 1).join(',\\,')},\\,` : ''}\\overline{${from === 0 ? a.map(t => bigTex(t)).join(',\\,') : rest.slice(from - 1).join(',\\,')}}\\right]` : `\\left[${a[0]}${rest.length ? `;\\,${rest.join(',\\,')}` : ''}${ends && a.length <= 31 ? '' : ',\\,\\ldots'}\\right]`
  if (from === 0) out.answer = `\\left[\\overline{${a.slice(0, 31).map(t => bigTex(t)).join(',\\,')}}\\right]`
  out.store = `{${shown.join(', ')}}`; out.say = ends ? `The fraction ends after ${a.length} ${a.length === 1 ? 'term' : 'terms'}.` : from >= 0 ? `The terms repeat with a period of ${period}.` : `These are the first ${a.length} terms.`
  const best = c.filter(q => q.d < 10000n), pick = best[best.length - 1] ?? c[0]
  out.facts.push({ name: 'A good fraction for it', value: `${pick}`, tip: 'No fraction with a smaller denominator comes closer' }, { name: 'Value', value: x.re.toSignificantDigits(15).toString() })
  const X = isNum(e) ? e.v : withPrec(160, () => decToQ(evalC(e).re.toSignificantDigits(150))), err = c.map(q => { const d = q.sub(X).abs(); return d.isZero() ? 0 : d.toNumber() })
  const rows = c.map((q, i) => [String(i), big(shown[i]), `${big(q.n)}/${big(q.d)}`, err[i] === 0 ? '0' : err[i] < 1e-140 ? 'less than 1e−140' : err[i].toExponential(2).replace('-', '−')])
  out.tables.push(table('Fractions that come closer and closer', ['Step', 'Term', 'Fraction', 'Distance'], rows, 'They lie below and above the number by turns.'))
  const pts = c.map((q, i) => [Number(q.d), err[i]] as [number, number]).filter(q => q[1] > 1e-140 && q[0] < 1e150); if (pts.length > 2) out.plots.push({ title: 'Distance of each fraction', xLabel: 'denominator', yLabel: 'distance', logX: true, logY: true, series: [{ name: 'Distance', look: 'main', dots: true, points: pts }] })
  return out
}
/** (P + sqrt(D)) / S for numbers with one square root, or null. */
function asSurd(e: Expr): [bigint, bigint, bigint] | null {
  const terms = e.k === 'add' ? [...e.a] : [e]; let p = Q0, c = Q1, D: Q | null = null
  for (const t of terms) {
    if (isNum(t)) { p = p.add(t.v); continue }
    let k = Q1, s: Q | null = null
    for (const f of t.k === 'mul' ? t.a : [t]) { if (isNum(f)) k = k.mul(f.v); else if (f.k === 'pow' && isNum(f.b) && isNum(f.e) && f.e.v.d === 2n && f.b.v.sign() > 0) { const w = f.e.v.floor(), z = f.b.v.pow(Number(w)); k = k.mul(z); s = s ? s.mul(f.b.v) : f.b.v } else return null }
    if (!s || D) return null
    D = s; c = k
  }
  if (!D) return null
  // p + c sqrt(D) = (p m + sqrt(c² D m²)) / m, with the sign of c in m
  const m0 = lcm(p.d, lcm(c.d, D.d)), m = c.sign() < 0 ? -m0 : m0, R = c.mul(c).mul(D).mul(Q.of(m0 * m0)), P = p.mul(new Q(m))
  if (!R.isInt() || !P.isInt() || isqrt(R.n) ** 2n === R.n) return null
  return [P.n, R.n, m]
}

const ARITH: Record<string, [string, string, (f: ReturnType<typeof factorsOf>) => bigint]> = {
  phi: ['Euler’s totient φ(n)', 'How many numbers up to n have no common divisor with n', phiOf], tau: ['Number of divisors τ(n)', 'How many numbers divide n', tauOf], sigma: ['Sum of divisors σ(n)', 'All divisors of n added up', f => sigmaOf(f)],
  mu: ['Möbius function μ(n)', '0 when a square divides n, otherwise 1 or −1 for an even or odd number of primes', f => BigInt(muOf(f))], liouville: ['Liouville function λ(n)', '1 or −1 for an even or odd number of prime factors', f => (omegaOf(f) % 2 ? -1n : 1n)], omega: ['Number of prime factors Ω(n)', 'Counted with repeats', f => BigInt(omegaOf(f))],
}
export const ARITHS = Object.entries(ARITH).map(([id, [name, about]]) => ({ id, name, about: `${about}.` }))
export function solveArith(r: Reader): NumAnswer {
  const id = r.q.method, a = Number(wholeOf(r, 'a', 'the start', 1n, 1000000n)), b = Number(wholeOf(r, 'b', 'the end', 1n, 1000000n)), [name, about, f] = ARITH[id]
  if (a > b) throw new MathError('The start must not be above the end')
  const s = spf(b), val: number[] = [0]; let sum = 0
  const add: [number, number][] = []; for (let n = 1; n <= b; n++) { const t = Number(f(fromSpf(n, s))); val.push(t); sum += t; add.push([n, sum]) }
  const out = blank(`${{ phi: '\\varphi', tau: '\\tau', sigma: '\\sigma', mu: '\\mu', liouville: '\\lambda', omega: '\\Omega' }[id]}(n),\\quad ${a}\\le n\\le ${b}`), row = val.slice(a), total = row.reduce((x, y) => x + y, 0)
  out.answer = row.length <= 20 ? row.join(',\\,') : `${row.slice(0, 16).join(',\\,')},\\,\\ldots`; out.store = `{${row.slice(0, 200).join(', ')}}`; out.say = `${about}.`; out.proof = proved('Each value comes from the prime factors of n.')
  out.facts.push({ name: 'Sum over the range', value: String(total).replace('-', '−') }, { name: 'Largest value', value: String(row.reduce((x, y) => Math.max(x, y), -Infinity)).replace('-', '−') })
  if (id !== 'omega') out.notes.push(id === 'liouville' ? 'This function is completely multiplicative: f(m · n) = f(m) · f(n) for all m and n.' : 'This function is multiplicative: f(m · n) = f(m) · f(n) when m and n have no common divisor.')
  if (id === 'mu' || id === 'liouville') out.notes.push('Mertens once conjectured that the running sum of μ stays below √n. The numbers here agree with that, but it was disproved in 1985. Patterns in a table are not proofs.')
  const step = Math.max(1, Math.ceil(row.length / 1500)), pts = row.flatMap((y, i) => (i % step ? [] : [[a + i, y] as [number, number]]))
  out.plots.push({ title: name, xLabel: 'n', yLabel: 'value', series: [{ name: 'Value', look: 'main', dots: true, line: false, points: pts }], ...(step > 1 && { note: `Every ${step}th value is drawn.` }) })
  if (id === 'mu' || id === 'liouville') { const sk = Math.max(1, Math.ceil(b / 1500)), m = add.filter((_, i) => i % sk === 0 || i === b - 1); out.plots.push({ title: 'Running sum from 1 to n', xLabel: 'n', yLabel: 'sum', series: [{ name: 'Sum', look: 'main', points: m }, { name: '√n', look: 'true', points: m.map(q => [q[0], Math.sqrt(q[0])]) }, { name: '−√n', look: 'true', points: m.map(q => [q[0], -Math.sqrt(q[0])]) }] }) }
  out.tables.push(table(row.length > 300 ? 'The first 300 values' : 'Values', ['n', 'Value'], row.slice(0, 300).map((y, i) => [String(a + i), String(y).replace('-', '−')])))
  return out
}

export const FAMOUS = [
  { id: 'fibonacci', name: 'Fibonacci numbers', about: 'Each number is the sum of the two before it, from 0 and 1.' }, { id: 'lucas', name: 'Lucas numbers', about: 'The same rule as for Fibonacci numbers, from 2 and 1.' },
  { id: 'partitions', name: 'Partitions p(n)', about: 'The number of ways to write n as a sum when order does not matter, by Euler’s pentagonal number theorem.' }, { id: 'bernoulli', name: 'Bernoulli numbers', about: 'Fractions that appear in sums of powers and in the zeta function.' },
  { id: 'zeta', name: 'Zeta function', about: 'ζ(s) = 1 + 1/2ˢ + 1/3ˢ + …, which is also a product over all primes.' },
]
export function solveFamous(r: Reader): NumAnswer {
  const id = r.q.method, line = (v: number[], name: string): Plot => ({ title: name, xLabel: 'n', yLabel: 'size', logY: true, whole: v.length < 13, series: [{ name: 'Size', look: 'main', dots: v.length < 60, points: v.map((y, i) => [i, Math.abs(y)] as [number, number]).filter(q => q[1] > 0 && Number.isFinite(q[1])) }] })
  if (id === 'zeta') {
    const s = r.value('s', 's'), out = blank(`\\zeta(${text(s, 8)})`), K = 200
    if (!(s > 1)) throw new MathError('This sum needs s above 1. For smaller s, the function is continued in another way that is not included.', 'unsupported')
    if (s > 60) throw new MathError('Use s up to 60', 'limit')
    // Euler and Maclaurin: the first terms, and a correction for the rest
    const B = bernoulli(16).map(q => q.toNumber()), N = 30; let v = 0; for (let n = 1; n < N; n++) v += n ** -s; v += N ** (1 - s) / (s - 1) + N ** -s / 2; let c = s * N ** (-s - 1), k = 2; for (let j = 2; j <= 16; j += 2) { v += (B[j] / k) * c; c *= (s + j - 1) * (s + j) * N ** -2; k *= (j + 1) * (j + 2) }
    const sum: [number, number][] = [], prod: [number, number][] = []; let S = 0, P = 1; const pr = new Set(sieve(K)); for (let n = 1; n <= K; n++) { S += n ** -s; sum.push([n, S]); if (pr.has(n)) P /= 1 - n ** -s; if (n > 1) prod.push([n, P]) }
    if (Number.isInteger(s) && s % 2 === 0) { const b = bernoulli(s)[s].abs(); let f = 1n; for (let i = 2n; i <= BigInt(s); i++) f *= i; const q = b.mul(new Q(2n ** BigInt(s - 1), f)), e = mul_(num(q), pow_(PI, num(s))); out.answer = `\\zeta(${s})=${toLatex(e)}`; out.store = toText(e); out.proof = proved('For even s, Euler’s formula gives the value with π and a Bernoulli number.') }
    else { out.answer = `\\zeta(${text(s, 8)})\\approx ${text(v, 14)}`; out.store = `approx(${text(v, 15)})`; out.proof = { level: 'found', tag: 'Numerical', text: `The value has about 14 correct digits. ${Number.isInteger(s) ? (s === 3 ? 'It is proved that ζ(3) is not a fraction, but no formula for it is known.' : 'No exact formula is known for odd s.') : 'No simple exact form is known for this s.'}` } }
    out.say = 'The sum over all whole numbers equals a product over all primes, which links the zeta function with the primes.'; out.facts.push({ name: 'Value', value: v, digits: 14 }, { name: 'Chance that random whole numbers share no divisor', value: 1 / v, digits: 8, tip: `For ${text(s, 6)} numbers at a time` })
    out.notes.push('The Riemann hypothesis is about where the continued function is zero. It has been checked for trillions of zeros and is not proved.')
    out.plots.push({ title: 'The sum and the product', xLabel: 'up to n', yLabel: 'value', series: [{ name: 'Sum up to n', look: 'main', points: sum }, { name: 'Product over primes up to n', look: 'other', points: prod }, { name: 'ζ(s)', look: 'true', points: [[1, v], [K, v]] }] })
    return out
  }
  const n = r.whole('n', 'the last n', 1, id === 'bernoulli' ? 200 : 2000), out = blank('')
  out.proof = proved()
  if (id === 'bernoulli') {
    const B = bernoulli(n); out.asked = `B_0,\\ldots,B_{${n}}`; const last = n % 2 && n > 1 ? n - 1 : n
    out.answer = `B_{${last}}=${fracTex(B[last])}`; out.store = B[last].toString(); out.say = `All B(n) with an odd n above 1 are 0. Here B(1) = −1/2.`; out.tables.push(table('Bernoulli numbers', ['n', 'B(n)', 'About'], B.flatMap((q, i) => (q.isZero() ? [] : [[String(i), `${big(q.n)}${q.d === 1n ? '' : `/${big(q.d)}`}`, text(q.toNumber(), 8).replace('-', '−')]])), 'The denominators are products of the primes p for which p − 1 divides n (von Staudt and Clausen).'))
    return out
  }
  const v = id === 'partitions' ? partitions(n) : (() => { const t = id === 'lucas' ? [2n, 1n] : [0n, 1n]; while (t.length <= n) t.push(t[t.length - 1] + t[t.length - 2]); return t.slice(0, n + 1) })(), letter = id === 'partitions' ? 'p' : id === 'lucas' ? 'L' : 'F', sub = (k: number | string) => (id === 'partitions' ? `p(${k})` : `${letter}_{${k}}`)
  out.asked = `${sub(0)},\\,${sub(1)},\\ldots,${sub(n)}`; out.answer = `${sub(n)}=${bigTex(v[n])}`; out.store = v[n].toString()
  if (id === 'partitions') { const est = Math.exp(Math.PI * Math.sqrt((2 * n) / 3)) / (4 * n * Math.sqrt(3)); out.say = `There are ${big(v[n])} ways to write ${n} as a sum of positive whole numbers when order does not matter.`; if (Number.isFinite(est)) out.facts.push({ name: 'Estimate of Hardy and Ramanujan', value: est, digits: 6 }); out.facts.push({ name: 'Generating function', value: '', tex: '\\sum_{n\\ge 0}p(n)x^n=\\prod_{k\\ge 1}\\frac{1}{1-x^k}' }) }
  else { out.say = `${id === 'lucas' ? 'Lucas' : 'Fibonacci'} number ${n} has ${v[n].toString().length} ${v[n] < 10n ? 'digit' : 'digits'}.`; out.facts.push({ name: 'Closed form', value: '', tex: id === 'lucas' ? 'L_n=\\left(\\frac{1+\\sqrt5}{2}\\right)^n+\\left(\\frac{1-\\sqrt5}{2}\\right)^n' : 'F_n=\\frac{1}{\\sqrt5}\\left[\\left(\\frac{1+\\sqrt5}{2}\\right)^n-\\left(\\frac{1-\\sqrt5}{2}\\right)^n\\right]' }, { name: 'Generating function', value: '', tex: id === 'lucas' ? '\\sum_{n\\ge 0}L_nx^n=\\frac{2-x}{1-x-x^2}' : '\\sum_{n\\ge 0}F_nx^n=\\frac{x}{1-x-x^2}' }); if (n > 1) out.facts.push({ name: 'Ratio to the one before', value: v[n - 1] ? new Q(v[n], v[n - 1]).toNumber() : 0, digits: 14, tip: 'It approaches the golden ratio, 1.618…' }) }
  out.plots.push(line(v.map(Number), 'How fast they grow'))
  out.tables.push(table(n > 500 ? 'The first 500 values' : 'Values', ['n', `${letter}(n)`], v.slice(0, 501).map((x, i) => [String(i), big(x)])))
  return out
}

export const CIPHERS = [
  { id: 'rsa', name: 'RSA', about: 'Two secret primes make a public key. Anyone can lock a message with it, but only the primes unlock it. The safety rests on factoring being slow, which is not proved.' },
  { id: 'dh', name: 'Diffie and Hellman', about: 'Two people agree on a secret number in public. The safety rests on discrete logarithms being slow to find.' },
]
export function solveCipher(r: Reader): NumAnswer {
  const prime = (k: string, what: string) => { const p = wholeOf(r, k, what, 2n); if (p.toString().length > 200) throw new MathError('Use at most 200 digits', 'limit'); if (!isPrime(p)) throw new MathError(`${big(p)} is not a prime, and ${what} must be one`); return p }
  if (r.q.method === 'rsa') {
    const p = prime('p', 'the first prime'), q = prime('q', 'the second prime'), e = wholeOf(r, 'e', 'the public exponent', 2n), m = wholeOf(r, 'msg', 'the message', 0n)
    if (p === q) throw new MathError('Use two different primes')
    const n = p * q, L = lcm(p - 1n, q - 1n), d = inverse(e, L), out = blank(`n=${bigTex(p)}\\cdot ${bigTex(q)}`)
    if (d === null) throw new MathError(`The public exponent must have no common divisor with λ(n) = ${big(L)}. Here both are divisible by ${big(bgcd(e, L))}.`)
    if (m >= n) throw new MathError(`The message must be smaller than n = ${big(n)}`)
    const c = modpow(m, e, n), back = modpow(c, d, n)
    out.answer = `c=${bigTex(c)}`; out.store = c.toString(); out.say = `The message ${big(m)} is locked as ${big(c)}. The private key turns it back into ${big(back)}.`; out.proof = proved('Unlocking always works, by Euler’s theorem. That nobody else can unlock it is an assumption, not a theorem.')
    out.warnings.push('This is for learning. Real systems use primes with hundreds of digits and add random padding.')
    out.tables.push(table('The keys and the steps', ['Step', 'Formula', 'Value'], [['Public modulus', 'n = p · q', big(n)], ['Secret number', 'λ(n) = lcm(p − 1, q − 1)', big(L)], ['Public key', '(n, e)', `${big(n)}, ${big(e)}`], ['Private key', 'd with e · d = 1 modulo λ(n)', big(d)], ['Lock', 'c = mᵉ mod n', big(c)], ['Unlock', 'm = cᵈ mod n', big(back)]]))
    return out
  }
  const p = prime('p', 'the public prime'), g = wholeOf(r, 'g', 'the public base', 2n), a = wholeOf(r, 'a', 'the first secret', 1n), b = wholeOf(r, 'b', 'the second secret', 1n), A = modpow(mod(g, p), a, p), B = modpow(mod(g, p), b, p), s = modpow(B, a, p), out = blank(`p=${bigTex(p)},\\;g=${bigTex(g)}`)
  out.answer = `s=${bigTex(s)}`; out.store = s.toString(); out.say = `Both people reach the same secret, ${big(s)}. Only ${big(A)} and ${big(B)} were sent in public.`; out.proof = proved('Both ways give g^(a · b). That others cannot find it is an assumption, not a theorem.')
  out.warnings.push('This is for learning. Real systems use primes with hundreds of digits.')
  out.tables.push(table('The steps', ['Who', 'Formula', 'Value'], [['First person sends', 'gᵃ mod p', big(A)], ['Second person sends', 'gᵇ mod p', big(B)], ['First person works out', '(gᵇ)ᵃ mod p', big(s)], ['Second person works out', '(gᵃ)ᵇ mod p', big(modpow(A, b, p))]]))
  return out
}
