import { expand } from '../algebra'
import { type Expr, freeSyms, isInt, isNum, num, pow } from '../ast'
import { MathError } from '../errors'
import { resolve } from '../evaluate'
import { factorsOf, lcm, partitions } from '../integers/core'
import { big, bigTex, facText, table, wholeOf, wholes } from '../integers/read'
import { listed } from '../optimize/linear'
import { blank, type Reader, split } from '../numerical/read'
import type { NumAnswer, Proof } from '../numerical/types'
import { toLatex, toText } from '../print'
import { bgcd } from '../rational'
import { mul_, pow_, simplify } from '../simplify'

export const EXACT: Proof = { level: 'proved', text: 'Exact arithmetic with whole numbers.' }
export const fact = (n: number) => { let r = 1n; for (let i = 2n; i <= BigInt(n); i++) r *= i; return r }
export const choose = (n: number, k: number) => { if (k < 0 || k > n) return 0n; let r = 1n; for (let i = 0; i < Math.min(k, n - k); i++) r = (r * BigInt(n - i)) / BigInt(i + 1); return r }
/** Rows 0 to n of a triangle. */
export function triangle(id: 'stirling2' | 'stirling1' | 'pascal', n: number): bigint[][] {
  const t: bigint[][] = [[1n]]
  for (let i = 1; i <= n; i++) t.push(Array.from({ length: i + 1 }, (_, k) => (t[i - 1][k - 1] ?? 0n) + (id === 'pascal' ? 1n : BigInt(id === 'stirling2' ? k : i - 1)) * (t[i - 1][k] ?? 0n)))
  return t
}
export function derangements(n: number): bigint[] { const d = [1n, 0n]; for (let i = 2; i <= n; i++) d.push(BigInt(i - 1) * (d[i - 1] + d[i - 2])); return d.slice(0, n + 1) }

// Lists. Each generator stops by itself, and the caller takes as many as it shows.
export function* arrangements<T>(a: T[], k: number): Generator<T[]> { if (!k) { yield []; return } for (let i = 0; i < a.length; i++) for (const r of arrangements([...a.slice(0, i), ...a.slice(i + 1)], k - 1)) yield [a[i], ...r] }
export function* selections<T>(a: T[], k: number, again = false, from = 0): Generator<T[]> { if (!k) { yield []; return } for (let i = from; i < a.length; i++) for (const r of selections(a, k - 1, again, again ? i : i + 1)) yield [a[i], ...r] }
export function* tuples<T>(a: T[], k: number): Generator<T[]> { if (!k) { yield []; return } for (const x of a) for (const r of tuples(a, k - 1)) yield [x, ...r] }
/** Different arrangements of letters that can repeat. */
export function* wordsOf(a: string[]): Generator<string[]> { if (!a.length) { yield []; return } const seen = new Set<string>(); for (let i = 0; i < a.length; i++) { if (seen.has(a[i])) continue; seen.add(a[i]); for (const r of wordsOf([...a.slice(0, i), ...a.slice(i + 1)])) yield [a[i], ...r] } }
export function* sums(n: number, top = n): Generator<number[]> { if (!n) { yield []; return } for (let k = Math.min(n, top); k > 0; k--) for (const r of sums(n - k, k)) yield [k, ...r] }
export function* groupings<T>(a: T[]): Generator<T[][]> { if (!a.length) { yield []; return } const [x, ...rest] = a; for (const g of groupings(rest)) { yield [[x], ...g]; for (let i = 0; i < g.length; i++) yield [...g.slice(0, i), [x, ...g[i]], ...g.slice(i + 1)] } }
export function take<T>(g: Iterable<T>, n: number): T[] { const out: T[] = []; for (const x of g) { if (out.length >= n) break; out.push(x) } return out }

export const WAYS = [
  { id: 'comb', name: 'Choose, order does not matter', about: 'Combinations. Each choice of k things is counted once, whatever the order.' }, { id: 'perm', name: 'Arrange, order matters', about: 'Permutations of k things out of n.' },
  { id: 'multi', name: 'Choose, things can repeat', about: 'Combinations with repetition, such as 3 scoops from 5 flavors.' }, { id: 'power', name: 'Arrange, things can repeat', about: 'Each of the k places can hold any of the n things, as in a PIN.' },
  { id: 'subsets', name: 'All subsets', about: 'Every thing is in or out, so the count doubles with each one.' }, { id: 'word', name: 'Arrange the letters of a word', about: 'Equal letters can change places without a difference, so their arrangements are divided out (multinomial coefficient).' },
  { id: 'circle', name: 'Around a table', about: 'Seats in a circle, where only the neighbors count.' }, { id: 'derange', name: 'Nothing stays in its place', about: 'Derangements: arrangements in which no thing keeps its own place.' },
  { id: 'onto', name: 'Fill every box', about: 'Puts n different things into k different boxes so that no box stays empty (onto functions), by inclusion and exclusion.' }, { id: 'groups', name: 'Split into groups', about: 'Set partitions: groups without names and without order. Bell and Stirling numbers count them.' },
  { id: 'sums', name: 'Write a number as a sum', about: 'Integer partitions: sums of positive whole numbers when order does not matter.' },
]
export function solveCounting(r: Reader): NumAnswer {
  const id = r.q.method
  if (id === 'sums') {
    const n = r.whole('n', 'the number', 1, 5000), p = partitions(n)[n], out = blank(`${n}=\\ldots`), few = p <= 5000n, l = take(sums(n), few ? 5000 : 300)
    out.answer = `p(${n})=${bigTex(p)}`; out.store = p.toString(); out.say = `There are ${big(p)} ways to write ${n} as a sum when order does not matter.`; out.proof = EXACT
    if (n <= 60) { const by = new Map<number, number>(); if (few) l.forEach(q => by.set(q.length, (by.get(q.length) ?? 0) + 1)); if (few) out.tables.push(table('By the number of parts', ['Parts', 'Sums'], [...by].sort((a, b) => a[0] - b[0]).map(q => q.map(String)))) }
    if (n <= 100) out.tables.push(table(BigInt(l.length) < p || l.length > 300 ? 'The first 300 sums' : 'The sums', ['Sum'], l.slice(0, 300).map(q => [q.join(' + ')]))); return out
  }
  if (id === 'word') {
    const w = [...r.text('word').replace(/\s/g, '')]; if (!w.length) throw new MathError('Type a word', 'syntax'); if (w.length > 500) throw new MathError('Use at most 500 letters', 'limit')
    const c = new Map<string, number>(); w.forEach(x => c.set(x, (c.get(x) ?? 0) + 1))
    const n = [...c.values()].reduce((s, k) => s / fact(k), fact(w.length)), out = blank(`\\text{Arrangements of }\\text{${w.join('').replace(/[\\{}$%&#_^~]/g, '')}}`), rep = [...c].filter(q => q[1] > 1)
    out.answer = `${rep.length ? `\\frac{${w.length}!}{${rep.map(q => `${q[1]}!`).join('\\,')}}` : `${w.length}!`}=${bigTex(n)}`; out.store = n.toString(); out.proof = EXACT
    out.say = rep.length ? `${w.length} letters can be arranged in ${w.length}! ways. ${listed(rep.map(q => `${q[0]} appears ${q[1]} times`))}, so ${rep.length > 1 ? 'those arrangements are' : 'its arrangements are'} divided out.` : 'All letters are different, so nothing is counted twice.'
    out.tables.push(table('Letters', ['Letter', 'Times'], [...c].map(q => [q[0], String(q[1])]))); if (w.length <= 60) { const l = take(wordsOf([...w].sort()), 300); out.tables.push(table(n > 300n ? 'The first 300 arrangements' : 'The arrangements', ['Arrangements'], [[l.map(q => q.join('')).join(', ')]])) }
    return out
  }
  const t = split(r.text('items')); if (!t.length) throw new MathError('Enter how many things there are, or their names', 'syntax')
  const named = t.length > 1 || !/^\d+$/.test(t[0]), n = named ? t.length : r.whole('items', 'the number of things', 0, 20000), items = named ? t : Array.from({ length: Math.min(n, 40) }, (_, i) => String(i + 1))
  if (named && new Set(t).size < t.length) throw new MathError('The names must be different. For equal things, choose “Arrange the letters of a word”.')
  const uses = ['comb', 'perm', 'multi', 'power', 'onto', 'groups'].includes(id) && !(id === 'groups' && !r.text('k')), k = uses ? r.whole('k', 'how many are taken', 0, id === 'power' || id === 'multi' ? 5000 : 20000) : 0, out = blank(''), small = n <= 40; let v = 0n, f = '', g: Iterable<string> = [], j = (q: string[]) => q.join(' ')
  const curly = (q: string[]) => `{${q.join(', ')}}`, map = function* <T>(a: Iterable<T>, h: (x: T) => string) { for (const x of a) yield h(x) }
  const limit = () => { if (n > 3000) throw new MathError('Use at most 3,000 things here', 'limit') }
  switch (id) {
    case 'comb': v = choose(n, k); f = `\\binom{${n}}{${k}}=\\frac{${n}!}{${k}!\\,${n >= k ? `${n - k}!` : `(${n}-${k})!`}}`; if (k > n) f = `\\binom{${n}}{${k}}`; g = map(selections(items, k), curly); out.say = k > n ? 'There are not enough things to choose from.' : `There are ${n} · ${n - 1} · … ways to pick ${k} in order. Each choice appears ${k}! times among them, so that is divided out.`; if (n < 2 || k < 2) out.say = 'Each choice is counted once.'; break
    case 'perm': v = k > n ? 0n : fact(n) / fact(n - k); f = `\\frac{${n}!}{(${n}-${k})!}`; g = map(arrangements(items, k), j); out.say = k > n ? 'There are not enough things for all places.' : `The first place has ${n} choices, the next one ${Math.max(0, n - 1)}, and so on for ${k} ${k === 1 ? 'place' : 'places'}.`; break
    case 'multi': v = n || !k ? choose(n + k - 1, k) : 0n; if (!n && !k) v = 1n; f = `\\binom{${n}+${k}-1}{${k}}`; g = map(selections(items, k, true), curly); out.say = `Think of ${k} stars and ${Math.max(0, n - 1)} bars that separate the ${n} kinds. The answer counts the places for the stars.`; break
    case 'power': v = BigInt(n) ** BigInt(k); f = `${n}^{${k}}`; g = map(tuples(items, k), j); out.say = `Each of the ${k} places has ${n} choices.`; break
    case 'subsets': v = 2n ** BigInt(n); f = `2^{${n}}`; g = (function* () { for (let q = 0; q <= n; q++) yield* map(selections(items, q), curly) })(); out.say = 'Each thing is either in the subset or not. The empty set counts too.'; break
    case 'circle': { v = n < 3 || r.q.mirror !== 'same' ? (n ? fact(n - 1) : 1n) : fact(n - 1) / 2n; f = r.q.mirror === 'same' && n > 2 ? `\\frac{(${n}-1)!}{2}` : `(${n}-1)!`; const h = items.slice(1); g = n ? map((function* () { for (const q of arrangements(h, h.length)) if (r.q.mirror !== 'same' || n < 3 || items.indexOf(q[0]) < items.indexOf(q[q.length - 1])) yield q })(), q => j([items[0], ...q])) : []; out.say = `Turning the table changes nothing, so one thing gets a fixed seat and the others are arranged around it.${r.q.mirror === 'same' && n > 2 ? ' The mirror image counts as the same, so the result is halved.' : ''}`; break }
    case 'derange': { limit(); v = derangements(n)[n]; f = `!${n}=${n}!\\sum_{i=0}^{${n}}\\frac{(-1)^i}{i!}`; g = map((function* () { for (const q of arrangements(items, items.length)) if (q.every((x, i) => x !== items[i])) yield q })(), j); out.say = 'Inclusion and exclusion takes away the arrangements in which something stays, and corrects for those counted twice.'; if (n > 1) out.facts.push({ name: 'Chance that nothing stays', value: n < 160 ? Number(v) / Number(fact(n)) : 1 / Math.E, digits: 8, tip: 'It comes close to 1/e very fast' }); break }
    case 'onto': { limit(); let s = 0n; const rows: string[][] = []; for (let i = 0; i <= k; i++) { const u = choose(k, i) * BigInt(k - i) ** BigInt(n); s += i % 2 ? -u : u; if (i < 60) rows.push([String(i), `${i % 2 ? '−' : '+'} ${big(choose(k, i))} · ${k - i}^${n}`, big(s)]) } v = s; f = `\\sum_{i=0}^{${k}}(-1)^i\\binom{${k}}{i}(${k}-i)^{${n}}`; out.say = v ? 'All ways to fill the boxes, minus those that leave one box empty, plus those that leave two empty, and so on.' : 'There are more boxes than things, so one always stays empty.'; out.steps = [table('Inclusion and exclusion', ['Empty boxes', 'Term', 'Sum so far'], rows)]; break }
    default: { limit(); if (n > 600) throw new MathError('Use at most 600 things here', 'limit'); const T = triangle('stirling2', n)[n]; v = uses ? T[k] ?? 0n : T.reduce((a, b) => a + b, 0n); f = uses ? `S(${n},${k})` : `B_{${n}}`; g = map((function* () { for (const q of groupings(items)) if (!uses || q.length === k) yield q })(), q => q.map(curly).join(' ')); out.say = uses ? `S(${n}, ${k}) is a Stirling number of the second kind. The newest thing either forms its own group or joins one of the ${k} groups.` : `B(${n}) is a Bell number, the sum over all numbers of groups. Fill in the number of groups to count only those.`; if (n <= 60) out.tables.push(table('By the number of groups', ['Groups', 'Ways'], T.map((q, i) => [String(i), big(q)]).slice(n ? 1 : 0))) }
  }
  out.asked = `\\text{${WAYS.find(w => w.id === id)!.name}: }n=${n}${uses ? `,\\;k=${k}` : ''}`; out.answer = `${f}=${bigTex(v)}`; out.store = v.toString(); out.proof = EXACT
  // Some lists skip most of what they look at, so only small ones are written out
  if (v && small && id !== 'onto' && (v <= 5000n || !['derange', 'groups', 'circle'].includes(id)) && !(id === 'derange' && n > 8) && !(id === 'groups' && n > 9)) { const l = take(g, 300); out.tables.push(table(v > 300n ? 'The first 300' : 'All of them', ['Number', 'Result'], l.map((q, i) => [String(i + 1), q || 'nothing']))) }
  return out
}

export const TRIANGLES = [
  { id: 'pascal', name: 'Binomial coefficients', about: 'Pascal’s triangle: each number is the sum of the two above it.' }, { id: 'catalan', name: 'Catalan numbers', about: 'Count balanced brackets, binary trees, and ways to cut a polygon into triangles.' },
  { id: 'stirling2', name: 'Stirling numbers, second kind', about: 'S(n, k) counts the ways to split n things into k groups.' }, { id: 'stirling1', name: 'Stirling numbers, first kind', about: 'c(n, k) counts the arrangements of n things that have k cycles.' },
  { id: 'bell', name: 'Bell numbers', about: 'Count all ways to split n things into groups.' }, { id: 'derange', name: 'Derangements', about: 'Count the arrangements in which nothing keeps its place.' },
]
export function solveTriangle(r: Reader): NumAnswer {
  const id = r.q.method, n = r.whole('n', 'the last row', 1, 300), tri = id === 'pascal' || id === 'stirling2' || id === 'stirling1', T = triangle(tri ? id : 'stirling2', n), out = blank(`n\\le ${n}`)
  out.proof = EXACT
  if (tri) {
    const row = T[n], sum = row.reduce((a, b) => a + b, 0n), top = row.reduce((a, b) => (b > a ? b : a)), tex = id === 'pascal' ? (k: string) => `\\binom{${n}}{${k}}` : (k: string) => `${id === 'stirling2' ? 'S' : 'c'}(${n},${k})`
    out.asked = tex('k'); out.answer = `\\sum_{k=0}^{${n}}${tex('k')}=${bigTex(sum)}`; out.store = `{${row.join(', ')}}`; out.say = `The largest number in row ${n} is ${big(top)}. The whole row adds up to ${id === 'pascal' ? `2^${n}` : id === 'stirling2' ? 'a Bell number' : `${n}!`}.`
    out.facts.push({ name: 'Rule', value: '', tex: id === 'pascal' ? '\\binom{n}{k}=\\binom{n-1}{k-1}+\\binom{n-1}{k}' : id === 'stirling2' ? 'S(n,k)=S(n-1,k-1)+k\\,S(n-1,k)' : 'c(n,k)=c(n-1,k-1)+(n-1)\\,c(n-1,k)' })
    if (id === 'pascal') out.pattern = { title: 'Odd and even numbers in the triangle', cells: triangle('pascal', Math.max(31, Math.min(n, 127))).map((q, i, all) => Array.from({ length: all.length }, (_, k) => (k > i ? -1 : Number(q[k] & 1n)))), colors: 2, legend: ['Even', 'Odd'], note: 'The odd numbers draw the triangle of Sierpiński.' }
    const m = Math.min(n, 16); out.tables.push(table(`Row ${n}`, ['k', 'Value'], row.map((x, k) => [String(k), big(x)])), table(m < n ? `The first ${m} rows` : 'The triangle', ['n', ...Array.from({ length: m + 1 }, (_, k) => `k = ${k}`)], T.slice(0, m + 1).map((q, i) => [String(i), ...Array.from({ length: m + 1 }, (_, k) => (k > i ? '' : big(q[k])))])))
    return out
  }
  const v = id === 'bell' ? T.map(q => q.reduce((a, b) => a + b, 0n)) : id === 'derange' ? derangements(n) : Array.from({ length: n + 1 }, (_, i) => choose(2 * i, i) / BigInt(i + 1)), L = id === 'bell' ? 'B' : id === 'derange' ? 'D' : 'C'
  out.asked = `${L}_0,\\ldots,${L}_{${n}}`; out.answer = `${L}_{${n}}=${bigTex(v[n])}`; out.store = v[n].toString(); out.say = TRIANGLES.find(t => t.id === id)!.about
  out.facts.push({ name: 'Formula', value: '', tex: id === 'bell' ? 'B_{n+1}=\\sum_{k=0}^{n}\\binom{n}{k}B_k' : id === 'derange' ? 'D_n=(n-1)(D_{n-1}+D_{n-2})' : 'C_n=\\frac{1}{n+1}\\binom{2n}{n}' }, { name: 'Generating function', value: '', tex: id === 'bell' ? '\\sum_{n\\ge 0}B_n\\frac{x^n}{n!}=e^{e^x-1}' : id === 'derange' ? '\\sum_{n\\ge 0}D_n\\frac{x^n}{n!}=\\frac{e^{-x}}{1-x}' : '\\sum_{n\\ge 0}C_nx^n=\\frac{1-\\sqrt{1-4x}}{2x}' })
  const p = v.map((x, i) => [i, Number(x)] as [number, number]).filter(q => q[1] > 0 && Number.isFinite(q[1])); out.plots.push({ title: 'How fast they grow', xLabel: 'n', yLabel: 'size', logY: true, whole: n < 13, series: [{ name: 'Size', look: 'main', dots: n < 60, points: p }] })
  out.tables.push(table('Values', ['n', `${L}(n)`], v.map((x, i) => [String(i), big(x)])))
  return out
}

export const THEOREMS = [
  { id: 'expand', name: 'Expand a power', about: 'The binomial theorem for two terms, and the multinomial theorem for more.' }, { id: 'one', name: 'One coefficient', about: 'Finds the number in front of one product of powers, without the rest.' },
]
export function solveTheorem(r: Reader): NumAnswer {
  const raw = r.expr('f', 'a power of a sum, such as (2x - 3y)^5'), p = raw.k === 'neg' ? raw.x : raw
  if (p.k !== 'pow' || simplify(p.b).k !== 'add' || !isInt(simplify(p.e))) throw new MathError('Enter a power of a sum, such as (2x - 3y)^5', 'syntax')
  const b = simplify(resolve(p.b, r.scope, r.letters(p.b))), nq = simplify(p.e), n = isNum(nq) ? Number(nq.v.n) : 0, a = b.k === 'add' ? [...b.a] : [b], out = blank(toLatex(raw))
  if (raw.k === 'neg') throw new MathError('Leave out the minus sign in front of the power')
  if (n < 0 || n > 200) throw new MathError('Use an exponent from 0 to 200', 'limit')
  // Terms in the order in which they were typed
  const typed = p.b.k === 'add' ? p.b.a.map(q => simplify(resolve(q, r.scope, r.letters(p.b)))) : a, A = typed.length === a.length ? typed : a, terms = choose(n + A.length - 1, A.length - 1)
  const every = function* (left: number, i: number): Generator<number[]> { if (i === A.length - 1) { yield [left]; return } for (let q = left; q >= 0; q--) for (const s of every(left - q, i + 1)) yield [q, ...s] }
  const multi = (e: number[]) => e.reduce((s, q) => s / fact(q), fact(n)), product = (e: number[]) => simplify(mul_(num(multi(e)), ...e.map((q, i) => pow_(A[i], q)))), sign = (t: Expr) => (/^-/.test(toLatex(t)) ? '' : '+')
  out.proof = { level: 'proved', text: A.length === 2 ? 'The binomial theorem.' : 'The multinomial theorem.' }
  out.facts.push({ name: 'Theorem', value: '', tex: A.length === 2 ? '(a+b)^n=\\sum_{k=0}^{n}\\binom{n}{k}a^{n-k}b^k' : '(a+b+\\ldots)^n=\\sum\\frac{n!}{i!\\,j!\\cdots}a^ib^j\\cdots' })
  if (r.q.method === 'one') {
    const want = simplify(r.expr('t', 'the powers, such as x^3 y^2')), vs = [...new Set(A.flatMap(q => [...freeSyms(q)]))], powers = (e: Expr) => { const m = new Map<string, number>(); for (const f of e.k === 'mul' ? e.a : [e]) { if (f.k === 'sym') m.set(f.name, 1); else if (f.k === 'pow' && f.b.k === 'sym' && isInt(f.e)) m.set(f.b.name, Number(f.e.v.n)); else if (!isNum(f)) throw new MathError('Use single terms, such as x^3 y^2') } return m }, goal = powers(want), mine = A.map(powers)
    if (terms > 200000n) throw new MathError('This power has too many terms to search', 'limit')
    const hits: number[][] = []; for (const e of every(n, 0)) if (vs.every(v => e.reduce((s, q, i) => s + q * (mine[i].get(v) ?? 0), 0) === (goal.get(v) ?? 0)) && [...goal.keys()].every(v => vs.includes(v))) hits.push(e)
    const sum = simplify({ k: 'add', a: [num(0), ...hits.map(product)] }), c = simplify(mul_(sum, pow_(want, -1)))
    out.answer = `\\text{Coefficient of }${toLatex(want)}:\\;${toLatex(c)}`; out.store = toText(c); out.say = hits.length ? `${hits.length === 1 ? 'One term' : `${hits.length} terms`} of the expansion ${hits.length === 1 ? 'has' : 'have'} these powers.` : 'These powers do not appear, so the coefficient is 0.'
    if (hits.length) out.tables.push(table('Where it comes from', ['Powers of the terms', 'Ways', 'Product'], hits.slice(0, 100).map(e => [e.join(', '), big(multi(e)), toText(product(e))])))
    return out
  }
  if (terms > 3000n) throw new MathError(`This expansion has ${big(terms)} terms. Choose “One coefficient” instead.`, 'limit')
  const all = [...every(n, 0)], shown = all.slice(0, 24).map(product), done = simplify(expand(simplify(pow(b, n))))
  out.answer = `${toLatex(raw)}=${shown.map((t, i) => (i ? sign(t) : '') + toLatex(t)).join('')}${all.length > 24 ? '+\\ldots' : ''}`; out.store = toText(done); out.say = `The expansion has ${all.length} ${all.length === 1 ? 'term' : 'terms'}${A.length > 2 ? ' before equal powers are joined' : ''}.`
  out.tables.push(table(all.length > 300 ? 'The first 300 terms' : 'Term by term', [A.length === 2 ? 'k' : 'Powers of the terms', 'Ways', 'Term'], all.slice(0, 300).map((e, k) => [A.length === 2 ? String(k) : e.join(', '), big(multi(e)), toText(product(e)).replace(/\*/g, '·').replace(/^-/, '−')])))
  return out
}

export const OVERLAPS = [
  { id: 'divisible', name: 'Divisible by some numbers', about: 'Counts the numbers up to N that are divisible by at least one number of a list, by inclusion and exclusion.' },
  { id: 'sets', name: 'Sizes of overlapping sets', about: 'Finds how many things are in at least one of three groups, from the sizes of the groups and their overlaps.' },
  { id: 'pigeon', name: 'Pigeonhole principle', about: 'With more things than boxes, some box holds at least two.' },
]
export function solveOverlap(r: Reader): NumAnswer {
  const id = r.q.method
  if (id === 'pigeon') {
    const n = wholeOf(r, 'n', 'the number of things', 0n), k = wholeOf(r, 'k', 'the number of boxes', 1n), m = (n + k - 1n) / k, w = wholeOf(r, 'want', 'the number wanted in one box', 1n), out = blank(`${bigTex(n)}\\text{ things in }${bigTex(k)}\\text{ boxes}`)
    out.answer = `\\left\\lceil\\frac{${bigTex(n)}}{${bigTex(k)}}\\right\\rceil=${bigTex(m)}`; out.store = m.toString(); out.say = `Some box holds at least ${big(m)}. If every box held ${big(m > 0n ? m - 1n : 0n)} at most, there would be only ${big(m > 0n ? (m - 1n) * k : 0n)} things.`; out.proof = { level: 'proved', text: 'By contradiction, as in the sentence above.' }
    out.facts.push({ name: `Things needed so that some box has ${big(w)}`, value: big((w - 1n) * k + 1n) }); return out
  }
  if (id === 'sets') {
    const g = (k: string, what: string) => wholeOf(r, k, what, 0n), a = g('A', 'A'), b = g('B', 'B'), c = g('C', 'C'), ab = g('AB', 'A and B'), ac = g('AC', 'A and C'), bc = g('BC', 'B and C'), abc = g('ABC', 'all three'), all = r.text('all') ? g('all', 'the whole group') : null, v = a + b + c - ab - ac - bc + abc, out = blank('|A\\cup B\\cup C|')
    const parts: [string, bigint][] = [['Only A', a - ab - ac + abc], ['Only B', b - ab - bc + abc], ['Only C', c - ac - bc + abc], ['A and B, not C', ab - abc], ['A and C, not B', ac - abc], ['B and C, not A', bc - abc], ['All three', abc]], bad = parts.find(p => p[1] < 0n)
    if (bad) throw new MathError(`These sizes do not fit together: “${bad[0]}” would have ${big(bad[1])} members`)
    if (all !== null && all < v) throw new MathError(`At least ${big(v)} are in one of the groups, so the whole group cannot have ${big(all)}`)
    out.answer = `|A\\cup B\\cup C|=${a}+${b}+${c}-${ab}-${ac}-${bc}+${abc}=${v}`; out.store = v.toString(); out.say = 'The overlaps are counted twice at first, so they are taken away once. The middle is then missing, so it is added again.'; out.proof = EXACT
    if (all !== null) out.facts.push({ name: 'In none of them', value: big(all - v) }); out.facts.push({ name: 'In exactly one', value: big(parts[0][1] + parts[1][1] + parts[2][1]) }, { name: 'In exactly two', value: big(parts[3][1] + parts[4][1] + parts[5][1]) }); out.tables.push(table('Each part of the picture', ['Part', 'Members'], parts.map(p => [p[0], big(p[1])]))); return out
  }
  const N = wholeOf(r, 'N', 'the last number', 1n), d = [...new Set(wholes(r, 'd', 'each divisor'))]
  if (!d.length || d.some(x => x < 1n)) throw new MathError('Enter whole numbers from 1 up, such as 2, 3, 5'); if (d.length > 14) throw new MathError('Use at most 14 divisors', 'limit')
  let v = 0n; const rows: { k: number; t: string[] }[] = []
  for (let m = 1; m < 1 << d.length; m++) { const s = d.filter((_, i) => m >> i & 1), L = s.reduce(lcm), c = N / L; v += s.length % 2 ? c : -c; if (rows.length < 5000) rows.push({ k: s.length, t: [s.map(String).join(', '), big(L), `${s.length % 2 ? '+' : '−'} ${big(c)}`] }) }
  const out = blank(`n\\le ${bigTex(N)},\\quad ${d.map(x => `${x}\\mid n`).join('\\text{ or }')}`); out.answer = `${bigTex(v)}`; out.store = v.toString(); out.say = `${big(v)} of the numbers from 1 to ${big(N)} are divisible by at least one of ${listed(d.map(String))}. The other ${big(N - v)} are divisible by none.`; out.proof = EXACT
  out.facts.push({ name: 'Divisible by none', value: big(N - v) }); if (d.length > 1 && d.every((x, i) => d.every((y, j) => i === j || bgcd(x, y) === 1n))) out.notes.push('The divisors have no common factors, so the smallest common multiples are just products.'); if (d.length === 1) out.facts.push({ name: 'Prime factors', value: facText(factorsOf(d[0])) })
  out.tables.push(table('Inclusion and exclusion', ['Divisors', 'Common multiple', 'Count'], rows.sort((a, b) => a.k - b.k).slice(0, 300).map(q => q.t), 'Odd groups are added, and even groups are taken away.'))
  return out
}
