import { MathError } from '../errors'
import { divisorsOf, factorsOf } from '../integers/core'
import { big, bigTex, table } from '../integers/read'
import { blank, type Reader } from '../numerical/read'
import type { Diagram, NumAnswer, Pattern, Proof } from '../numerical/types'
import { EXACT, groupings, selections, take } from './count'
import { condition, members } from './logic'

/** An expression with sets, such as (A ∪ B) \ C. */
type S = { k: 'set'; name: string } | { k: 'none' } | { k: 'all' } | { k: 'not'; x: S } | { k: 'op'; op: '∪' | '∩' | '\\' | '△' | '×'; a: S; b: S }
const setSigns = (t: string) => t.replace(/\\cup\b/g, '∪').replace(/\\cap\b/g, '∩').replace(/\\(?:setminus|backslash)\b/g, '\\').replace(/\\times\b/g, '×').replace(/\\(?:left|right)\b/g, '').replace(/\\(?:emptyset|varnothing)\b/g, '∅').replace(/\bunion\b|\|/gi, '∪').replace(/\bintersect(?:ion|ed with)?\b|&/gi, '∩').replace(/\b(?:minus|without|except)\b|−|-/gi, '\\').replace(/\bcross\b|\*/gi, '×').replace(/\bsymdiff\b|\bxor\b|⊕|Δ|\^(?!c)/gi, '△').replace(/\bcomplement(?: of)?\b|\bnot\b|~/gi, '¬').replace(/\^c\b|ᶜ|\^\{c\}/g, "'").replace(/[’′]/g, "'")
export function readSets(src: string): S {
  const s = setSigns(src); let i = 0; const sp = () => { while (/\s/.test(s[i] ?? '')) i++ }, bad = (m: string): never => { throw new MathError(m, 'syntax') }
  const rank = (c: string) => (c === '∩' ? 3 : c === '×' ? 2 : 1), post = (x: S): S => { for (sp(); s[i] === "'"; sp()) { i++; x = { k: 'not', x } } return x }
  const unary = (): S => { sp(); const c = s[i]; if (c === undefined) return bad('Something is missing at the end'); if (c === '¬') { i++; return { k: 'not', x: unary() } } if (c === '(') { i++; const x = go(1); sp(); if (s[i] !== ')') return bad('A bracket is not closed'); i++; return post(x) } if (c === '∅') { i++; return post({ k: 'none' }) } const m = /^[A-Za-z]\w*/.exec(s.slice(i)); if (!m) return bad(`“${c}” is not expected here`); i += m[0].length; return post(m[0] === 'U' ? { k: 'all' } : { k: 'set', name: m[0] }) }
  const go = (min: number): S => { let a = unary(); for (;;) { sp(); const c = s[i] as '∪'; if (!c || !'∪∩\\△×'.includes(c) || rank(c) < min) return a; i++; a = { k: 'op', op: c, a, b: go(rank(c) + 1) } } }
  if (!s.trim()) bad('Enter an expression, such as (A ∪ B) \\ C'); const out = go(1); sp(); if (i < s.length) bad(`“${s.slice(i).trim()}” is not expected here`); return out
}
const setTex = (x: S): string => (x.k === 'set' ? (x.name.length > 1 ? `\\text{${x.name.replace(/_/g, '\\_')}}` : x.name) : x.k === 'none' ? '\\varnothing' : x.k === 'all' ? 'U' : x.k === 'not' ? `\\overline{${setTex(x.x)}}` : (() => { const put = (y: S, right: boolean) => (y.k === 'op' && (y.op !== x.op || (right && x.op === '\\')) ? `(${setTex(y)})` : setTex(y)); return `${put(x.a, false)}${{ '∪': '\\cup ', '∩': '\\cap ', '\\': '\\setminus ', '△': '\\mathbin{\\triangle}', '×': '\\times ' }[x.op]}${put(x.b, true)}` })())
const used = (x: S, out = new Set<string>()): Set<string> => { if (x.k === 'set') out.add(x.name); else if (x.k === 'not') used(x.x, out); else if (x.k === 'op') { used(x.a, out); used(x.b, out) } return out }
const inside = (x: S, at: (n: string) => boolean): boolean => { if (x.k === 'set') return at(x.name); if (x.k === 'none') return false; if (x.k === 'all') return true; if (x.k === 'not') return !inside(x.x, at); const a = inside(x.a, at), b = inside(x.b, at); if (x.op === '×') throw new MathError('A law with × cannot be tested with one element at a time'); return x.op === '∪' ? a || b : x.op === '∩' ? a && b : x.op === '\\' ? a && !b : a !== b }
const order = (l: string[]) => (l.every(x => /^-?\d+(\.\d+)?$/.test(x)) ? [...l].sort((a, b) => +a - +b) : l)
const braces = (l: string[], most = 60) => (l.length ? `{${order(l).slice(0, most).join(', ')}${l.length > most ? ', …' : ''}}` : '∅')
const word = (t: string) => (/^-?[\d.]+$|^[A-Za-z]$/.test(t) ? t : `\\text{${t.replace(/[\\{}]/g, '').replace(/[#%&$_]/g, m => `\\${m}`)}}`)
const texSet = (l: string[], most = 30) => (l.length ? `\\{${order(l).slice(0, most).map(word).join(',\\,')}${l.length > most ? ',\\ldots' : ''}\\}` : '\\varnothing')
export const SETS = [
  { id: 'all', name: 'Compare two sets', about: 'Union, intersection, differences and complements of A and B at once.' }, { id: 'expr', name: 'Work out an expression', about: 'Use ∪ or “union”, ∩ or “intersect”, \\ or “minus”, △ for the symmetric difference, × for pairs, and A\' for the complement.' },
  { id: 'power', name: 'All subsets and all partitions', about: 'The power set of A, and the ways to split A into groups.' }, { id: 'law', name: 'Prove a law of sets', about: 'Tests every way in which an element can be in or out of the sets. That is a proof for all sets.' },
]
export function solveSets(r: Reader): NumAnswer {
  const id = r.q.method
  if (id === 'law') {
    const a = readSets(r.text('l')), b = readSets(r.text('m')), vs = [...new Set([...used(a), ...used(b)])].sort(), n = vs.length; if (n > 12) throw new MathError('Use at most 12 sets', 'limit')
    let bad = -1, sub = true, sup = true; const rows: string[][] = []; for (let m = (1 << n) - 1; m >= 0; m--) { const at = (v: string) => !!((m >> (n - 1 - vs.indexOf(v))) & 1), x = inside(a, at), y = inside(b, at); if (x !== y) { bad = m; if (x) sub = false; else sup = false } if (rows.length < 256) rows.push([...vs.map(v => (at(v) ? 'in' : 'out')), x ? 'in' : 'out', y ? 'in' : 'out']) }
    const out = blank(`${setTex(a)}\\;\\overset{?}{=}\\;${setTex(b)}`); out.ok = bad < 0; out.answer = `${setTex(a)}\\;${bad < 0 ? '=' : sub ? '\\subseteq' : sup ? '\\supseteq' : '\\ne'}\\;${setTex(b)}`
    out.say = bad < 0 ? 'The two sides are equal for all sets.' : `${sub || sup ? 'Only one side always lies in the other.' : 'The two sides can differ.'} For example, take an element that is ${vs.map((v, i) => `${(bad >> (n - 1 - i)) & 1 ? 'in' : 'not in'} ${v}`).join(', ')}.`; out.proof = { level: 'proved', text: `All ${1 << n} ways to be in or out of the sets were checked.` }; out.tables.push(table('Where an element can be', [...vs, 'Left side', 'Right side'], rows)); return out
  }
  const A = members(r.text('A'), 'A')
  if (id === 'power') {
    if (A.length > 5000) throw new MathError('This set is too large', 'limit')
    const out = blank(`A=${texSet(A)}`), n = 2n ** BigInt(A.length), subsets = (function* () { for (let k = 0; k <= A.length; k++) yield* selections(A, k) })(), l = take(subsets, 512); out.answer = `|\\mathcal P(A)|=2^{${A.length}}=${bigTex(n)}`; out.store = n.toString(); out.say = `Each of the ${A.length} members is in a subset or not. The empty set and A itself count too.`; out.proof = EXACT
    out.tables.push(table(n > 512n ? 'The first 512 subsets' : 'All subsets', ['Size', 'Subset'], l.map(s => [String(s.length), braces(s)]))); if (A.length && A.length <= 7) { const g = [...groupings(A)]; out.tables.push(table('All partitions of A', ['Groups', 'Partition'], g.sort((x, y) => x.length - y.length).map(q => [String(q.length), q.map(s => braces(s)).join(' ')]))); out.facts.push({ name: 'Partitions of A', value: String(g.length), tip: 'A Bell number' }) } return out
  }
  const B = members(r.text('B'), 'B'), given = r.text('U'), U0 = given ? members(given, 'U', 2000) : null, has = (l: string[]) => { const s = new Set(l); return (x: string) => s.has(x) }
  const sets: Record<string, string[]> = { A, B, ...(id === 'expr' && { C: members(r.text('C'), 'C') }) }
  if (U0) for (const [k, l] of Object.entries(sets)) { const u = has(U0), x = l.find(q => !u(q)); if (x !== undefined && (id === 'all' || used(readSets(r.text('f'))).has(k))) throw new MathError(`${x} is in ${k} but not in U. U has to contain everything.`) }
  if (id === 'all') {
    const a = has(A), b = has(B), both = A.filter(b), onlyA = A.filter(x => !b(x)), onlyB = B.filter(x => !a(x)), any = [...A, ...onlyB], out = blank(`A=${texSet(A)},\\quad B=${texSet(B)}`), row = (n: string, l: string[]) => [n, braces(l), String(l.length)]
    out.answer = `A\\cap B=${texSet(both)},\\quad A\\cup B=${texSet(any)}`; out.say = !onlyA.length && !onlyB.length ? 'The sets are equal.' : !onlyA.length ? 'A is a subset of B.' : !onlyB.length ? 'B is a subset of A.' : !both.length ? 'The sets have no common member.' : `They share ${both.length} ${both.length === 1 ? 'member' : 'members'}. Neither one contains the other.`; out.proof = EXACT
    out.tables.push(table('Everything about A and B', ['Set', 'Members', 'Size'], [row('A ∪ B', any), row('A ∩ B', both), row('A \\ B', onlyA), row('B \\ A', onlyB), row('A △ B', [...onlyA, ...onlyB]), ...(U0 ? [row("A'", U0.filter(x => !a(x))), row("B'", U0.filter(x => !b(x))), row("(A ∪ B)'", U0.filter(x => !a(x) && !b(x)))] : [])])); out.facts.push({ name: 'Pairs in A × B', value: big(BigInt(A.length * B.length)) }, { name: 'Shared part of the union (Jaccard)', value: any.length ? both.length / any.length : 1, digits: 6 }); return out
  }
  const x = readSets(r.text('f')), work = (q: S): string[] => {
    if (q.k === 'set') { const l = sets[q.name]; if (!l) throw new MathError(`Use the letters A, B, C and U. ${q.name} is not one of them.`); return l } if (q.k === 'none') return []; if (q.k === 'all') { if (!U0) throw new MathError('Fill in U, the set of everything'); return U0 }
    if (q.k === 'not') { if (!U0) throw new MathError('A complement needs U, the set of everything'); const l = has(work(q.x)); return U0.filter(y => !l(y)) }
    const a = work(q.a), b = work(q.b), ia = has(a), ib = has(b); if (q.op === '×') { if (a.length * b.length > 20000) throw new MathError('This product has too many pairs', 'limit'); return a.flatMap(y => b.map(z => `(${y}, ${z})`)) } return q.op === '∪' ? [...a, ...b.filter(y => !ia(y))] : q.op === '∩' ? a.filter(ib) : q.op === '\\' ? a.filter(y => !ib(y)) : [...a.filter(y => !ib(y)), ...b.filter(y => !ia(y))]
  }
  const l = work(x), out = blank([...used(x)].sort().map(k => `${k}=${texSet(sets[k] ?? [], 12)}`).join(',\\;') || 'U'), rows: string[][] = [], seen = new Set<string>(), walk = (q: S): void => { if (q.k === 'not') walk(q.x); if (q.k === 'op') { walk(q.a); walk(q.b) } if (q.k === 'not' || q.k === 'op') { const t = plain(q); if (!seen.has(t)) { seen.add(t); const w = work(q); rows.push([t, braces(w), String(w.length)]) } } }; walk(x)
  out.answer = `${setTex(x)}=${texSet(l)}`; out.say = `The set has ${l.length} ${l.length === 1 ? 'member' : 'members'}.`; out.proof = EXACT; if (rows.length) out.tables.push(table('Step by step', ['Set', 'Members', 'Size'], rows)); return out
}
const plain = (x: S): string => (x.k === 'set' ? x.name : x.k === 'none' ? '∅' : x.k === 'all' ? 'U' : x.k === 'not' ? `${x.x.k === 'op' ? `(${plain(x.x)})` : plain(x.x)}'` : `${x.a.k === 'op' ? `(${plain(x.a)})` : plain(x.a)} ${x.op} ${x.b.k === 'op' ? `(${plain(x.b)})` : plain(x.b)}`)

/** A relation as a square table of yes and no, from pairs or from a rule with x and y. */
function relation(r: Reader, X: string[], Y: string[]): boolean[][] {
  const t = r.text('R'), M = X.map(() => Y.map(() => false)); if (!t) return M
  if (/[(<⟨]\s*[^()<>=]+,[^()<>=]+[)>⟩]/.test(t) && !/[=≤≥≠]|\bdivides\b/.test(t)) {
    const left = t.replace(/[(<⟨]\s*([^(),<>⟨⟩]+?)\s*,\s*([^(),<>⟨⟩]+?)\s*[)>⟩]/g, (_, a: string, b: string) => { const i = X.indexOf(a.replace('−', '-')), j = Y.indexOf(b.replace('−', '-')); if (i < 0 || j < 0) throw new MathError(`${i < 0 ? a : b} is not in the set`); M[i][j] = true; return '' }).replace(/[\s,;{}]/g, '')
    if (left) throw new MathError(`Write pairs such as (1,2), (2,3). “${left.slice(0, 20)}” does not fit.`, 'syntax'); return M
  }
  const num = (l: string[]) => l.map(x => { if (!/^-?\d+(\.\d+)?$/.test(x)) throw new MathError('A rule with x and y needs numbers in the set. For names, write pairs such as (a,b).'); return +x }), a = num(X), b = num(Y), f = condition(t, ['x', 'y'], r); return M.map((q, i) => q.map((_, j) => f([a[i], b[j]])))
}
const picture = (M: boolean[][], X: string[], Y: string[]): Pattern => ({ title: 'Matrix of the relation', cells: M.map(q => q.map(v => (v ? 1 : 0))), colors: 2, legend: ['Not related', 'Related'], names: ['y', 'x'], labels: [Y, X] })
const copyOf = (M: boolean[][]) => M.map(q => [...q])
/** Adds every pair that follows from others (Warshall). */
export function transitive(M: boolean[][]): boolean[][] { const C = copyOf(M), n = C.length; for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) if (C[i][k]) for (let j = 0; j < n; j++) if (C[k][j]) C[i][j] = true; return C }
const pairsOf = (M: boolean[][], X: string[], Y = X) => M.flatMap((q, i) => q.flatMap((v, j) => (v ? [`(${X[i]}, ${Y[j]})`] : [])))
/** What a relation on one set is like, with a counterexample for each property that fails. */
export function properties(M: boolean[][], X: string[]) {
  const n = X.length, P = (i: number, j: number) => `(${X[i]}, ${X[j]})`, find = (f: (i: number, j: number) => string) => { for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const s = f(i, j); if (s) return s } return '' }
  const two = transitive(M), step = find((i, j) => { if (!two[i][j] || M[i][j]) return ''; for (let k = 0; k < n; k++) if (M[i][k] && M[k][j]) return `${P(i, k)} and ${P(k, j)} are there, but ${P(i, j)} is not`; return '' })
  return [
    { id: 'reflexive', name: 'Reflexive', bad: find((i, j) => (i === j && !M[i][i] ? `${P(i, i)} is missing` : '')) }, { id: 'irreflexive', name: 'Irreflexive', bad: find((i, j) => (i === j && M[i][i] ? `${P(i, i)} is there` : '')) }, { id: 'symmetric', name: 'Symmetric', bad: find((i, j) => (M[i][j] && !M[j][i] ? `${P(i, j)} is there, but ${P(j, i)} is not` : '')) },
    { id: 'antisymmetric', name: 'Antisymmetric', bad: find((i, j) => (i !== j && M[i][j] && M[j][i] ? `${P(i, j)} and ${P(j, i)} are both there` : '')) }, { id: 'transitive', name: 'Transitive', bad: step }, { id: 'total', name: 'Total: any two are related', bad: find((i, j) => (!M[i][j] && !M[j][i] ? `${X[i]} and ${X[j]} are not related` : '')) },
  ]
}
/** The nodes on a circle, for a relation of any kind. */
const circle = (M: boolean[][], X: string[], title: string): Diagram | undefined => { const n = X.length; if (n > 24 || !n) return; const R = Math.max(1.2, n / 4.2); return { title, directed: true, nodes: X.map((name, i) => ({ name, x: R + R * Math.sin((2 * Math.PI * i) / n), y: R - R * Math.cos((2 * Math.PI * i) / n) })), edges: M.flatMap((q, i) => q.flatMap((v, j) => (v ? [{ from: i, to: j }] : []))) } }
export const RELATIONS = [
  { id: 'props', name: 'Properties of a relation', about: 'Reflexive, symmetric, transitive and more, with a counterexample for each one that fails. Finds classes and orders.' },
  { id: 'closure', name: 'Closures', about: 'Adds the fewest pairs that make the relation reflexive, symmetric or transitive.' }, { id: 'function', name: 'Is it a function?', about: 'Tests if each x has exactly one y, and if the function is one-to-one and onto.' },
]
export function solveRelation(r: Reader): NumAnswer {
  const id = r.q.method, X = members(r.text('S'), 'the set', 200); if (!X.length) throw new MathError('Enter the members of the set', 'syntax')
  const lists = (M: boolean[][], Y = X) => { const l = pairsOf(M, X, Y); return `${l.length} ${l.length === 1 ? 'pair' : 'pairs'}` }, all: Proof = { level: 'proved', text: 'Every pair was checked.' }
  if (id === 'function') {
    const Y = members(r.text('T'), 'the goal set', 200), M = relation(r, X, Y), none = X.filter((_, i) => !M[i].some(Boolean)), many = X.filter((_, i) => M[i].filter(Boolean).length > 1), hit = Y.map((_, j) => X.filter((_, i) => M[i][j])), out = blank(`R\\subseteq ${texSet(X, 10)}\\times ${texSet(Y, 10)}`), ok = !none.length && !many.length, twice = hit.findIndex(h => h.length > 1), miss = hit.findIndex(h => !h.length); out.ok = ok; out.proof = all; out.pattern = picture(M, X, Y)
    out.answer = !ok ? '\\text{Not a function}' : twice < 0 && miss < 0 ? '\\text{A bijection}' : twice < 0 ? '\\text{A one-to-one function (injective)}' : miss < 0 ? '\\text{An onto function (surjective)}' : '\\text{A function, not one-to-one and not onto}'
    out.say = none.length ? `${none[0]} has no partner.` : many.length ? `${many[0]} has more than one partner.` : [twice < 0 ? 'Different x have different y.' : `${hit[twice][0]} and ${hit[twice][1]} both go to ${Y[twice]}.`, miss < 0 ? 'Every y is reached.' : `Nothing goes to ${Y[miss]}.`].join(' ')
    if (ok) out.tables.push(table('The function', ['x', 'f(x)'], X.map((x, i) => [x, Y[M[i].indexOf(true)]]))); if (ok && twice < 0 && miss < 0) out.tables.push(table('The inverse function', ['y', 'x'], Y.map((y, j) => [y, hit[j][0]]))); return out
  }
  const M = relation(r, X, X), n = X.length, out = blank(`R\\subseteq S\\times S,\\quad S=${texSet(X, 16)},\\quad |R|=${pairsOf(M, X).length}`); out.proof = all; out.pattern = picture(M, X, X)
  if (id === 'closure') {
    const re = M.map((q, i) => q.map((v, j) => v || i === j)), sy = M.map((q, i) => q.map((v, j) => v || M[j][i])), tr = transitive(M), eq = transitive(re.map((q, i) => q.map((v, j) => v || re[j][i]))), added = (C: boolean[][]) => pairsOf(C.map((q, i) => q.map((v, j) => v && !M[i][j])), X)
    out.answer = `|R^{+}|=${pairsOf(tr, X).length}`; out.say = `The transitive closure R⁺ has ${lists(tr)}. ${added(tr).length ? `It adds ${added(tr).slice(0, 12).join(', ')}${added(tr).length > 12 ? ' and more' : ''}.` : 'The relation is already transitive.'}`; out.pattern = { ...picture(tr, X, X), title: 'Matrix of the transitive closure', cells: tr.map((q, i) => q.map((v, j) => (M[i][j] ? 1 : v ? 2 : 0))), colors: 3, legend: ['Not related', 'Given', 'Added'] }
    out.tables.push(table('Closures', ['Closure', 'Pairs', 'Added'], ([['Reflexive', re], ['Symmetric', sy], ['Transitive', tr], ['Reflexive and transitive', transitive(re)], ['Equivalence', eq]] as const).map(([k, C]) => [k, String(pairsOf(C, X).length), added(C).slice(0, 40).join(', ') || 'nothing']))); return out
  }
  const p = properties(M, X), is = (k: string) => !p.find(q => q.id === k)!.bad, eq = is('reflexive') && is('symmetric') && is('transitive'), po = is('reflexive') && is('antisymmetric') && is('transitive'), so = is('irreflexive') && is('transitive')
  out.answer = `\\text{${eq && po ? 'Equality: an equivalence relation and an order' : eq ? 'An equivalence relation' : po ? (is('total') ? 'A total order' : 'A partial order') : so && n > 0 ? 'A strict order' : 'Neither an equivalence relation nor an order'}}`
  out.tables.push(table('Properties', ['Property', 'Holds', 'Why not'], p.map(q => [q.name, q.bad ? 'no' : 'yes', q.bad])))
  if (eq) { const seen = new Set<number>(), cls: string[][] = []; X.forEach((_, i) => { if (seen.has(i)) return; const c = X.map((_, j) => j).filter(j => M[i][j]); c.forEach(j => seen.add(j)); cls.push(c.map(j => X[j])) }); out.say = `It splits the set into ${cls.length} ${cls.length === 1 ? 'class' : 'classes'}: ${cls.slice(0, 12).map(c => braces(c, 12)).join(' ')}${cls.length > 12 ? ' …' : ''}`; out.tables.push(table('Classes', ['Class', 'Size'], cls.map(c => [braces(c), String(c.length)]))) }
  else out.say = po || so ? 'The diagram shows it without the pairs that follow from others.' : `It is ${p.filter(q => !q.bad).map(q => q.id).join(', ') || 'none of these: reflexive, symmetric, antisymmetric, transitive'}.`
  const d = po || so ? hasse(po ? M : M.map((q, i) => q.map((v, j) => v || i === j)), X, n <= 60) : circle(M, X, 'Arrows of the relation'); if (d) out.diagram = d; return out
}

/** Pairs with nothing between them. M must be an order with every x related to itself. */
export const coversOf = (M: boolean[][]) => M.flatMap((q, i) => q.flatMap((v, j) => (v && i !== j && !M.some((_, k) => k !== i && k !== j && M[i][k] && M[k][j]) ? [[i, j] as [number, number]] : [])))
/** A Hasse diagram: larger things stand higher, and lines join neighbors only. */
function hasse(M: boolean[][], X: string[], draw = true): Diagram | undefined {
  const n = X.length; if (!draw || !n || n > 130) return; const C = coversOf(M), up = X.map(() => [] as number[]), down = X.map(() => [] as number[]), h = Array<number>(n).fill(0); C.forEach(([a, b]) => { up[a].push(b); down[b].push(a) })
  const seq = X.map((_, i) => i).sort((a, b) => M.reduce((s, q) => s + +q[a], 0) - M.reduce((s, q) => s + +q[b], 0)); seq.forEach(i => { h[i] = Math.max(0, ...down[i].map(j => h[j] + 1)) })
  const H = Math.max(...h), rows = Array.from({ length: H + 1 }, (_, k) => seq.filter(i => h[i] === k)), x = Array<number>(n).fill(0), W = Math.max(...rows.map(q => q.length)), put = () => rows.forEach(q => q.forEach((i, k) => { x[i] = (W - q.length) / 2 + k }))
  put()
  // Each row is sorted by the middle of its neighbors a few times, which removes most crossings
  for (let t = 0; t < 8; t++) { for (const q of t % 2 ? [...rows].reverse() : rows) { const mid = new Map(q.map(i => { const l = t % 2 ? up[i] : down[i]; return [i, l.length ? l.reduce((s, j) => s + x[j], 0) / l.length : x[i]] })); q.sort((a, b) => mid.get(a)! - mid.get(b)!) } put() }
  return { title: 'Hasse diagram', nodes: X.map((name, i) => ({ name, x: x[i] * Math.max(1, Math.min(2, Math.max(...X.map(q => q.length)) / 6)), y: (H - h[i]) * 1.3, look: !down[i].length || !up[i].length ? 'main' : undefined })), edges: C.map(([from, to]) => ({ from, to })), note: 'A line goes up from the smaller to the larger one. Pairs that follow from others are left out.' }
}
export const ORDERS = [{ id: 'divisors', name: 'Divisors of a number', about: 'Ordered by “divides”. gcd and lcm are the meet and the join.' }, { id: 'subsets', name: 'Subsets of a set', about: 'Ordered by “is contained in”.' }, { id: 'pairs', name: 'My own order', about: 'From pairs, or from a rule with x and y.' }]
export function solveOrder(r: Reader): NumAnswer {
  const id = r.q.method; let X: string[], M: boolean[][], asked: string, added = 0
  if (id === 'divisors') { const n = BigInt(r.whole('n', 'the number', 1, 1e12)), d = divisorsOf(factorsOf(n)); if (d.length > 128) throw new MathError(`${big(n)} has ${d.length} divisors. Use a number with at most 128.`, 'limit'); X = d.map(String); M = d.map(a => d.map(b => b % a === 0n)); asked = `\\text{Divisors of }${n}` }
  else if (id === 'subsets') { const A = members(r.text('things'), 'the set', 50); if (A.length > 7) throw new MathError('Use at most 7 members, because there are 2ⁿ subsets', 'limit'); const m = Array.from({ length: 1 << A.length }, (_, i) => i); X = m.map(i => (i ? `{${A.filter((_, j) => (i >> j) & 1).join(',')}}` : '∅')); M = m.map(a => m.map(b => (a & b) === a)); asked = `\\text{Subsets of }${texSet(A)}` }
  else { X = members(r.text('S'), 'the set', 128); if (!X.length) throw new MathError('Enter the members of the set', 'syntax'); const G = relation(r, X, X), C = transitive(G.map((q, i) => q.map((v, j) => v || i === j))); for (let i = 0; i < X.length; i++) for (let j = 0; j < i; j++) if (C[i][j] && C[j][i]) throw new MathError(`This is not an order: ${X[j]} comes before ${X[i]}, and ${X[i]} comes before ${X[j]}`); added = pairsOf(C, X).length - pairsOf(G, X).length; M = C; asked = `S=${texSet(X, 20)}` }
  const n = X.length, C = coversOf(M), all = X.map((_, i) => i), min = all.filter(i => all.every(j => j === i || !M[j][i])), max = all.filter(i => all.every(j => j === i || !M[i][j])), out = blank(asked)
  const best = (l: number[], up: boolean) => l.find(i => l.every(j => (up ? M[i][j] : M[j][i]))) ?? -1, join = all.map(i => all.map(j => best(all.filter(k => M[i][k] && M[j][k]), true))), meet = all.map(i => all.map(j => best(all.filter(k => M[k][i] && M[k][j]), false)))
  const hole = (T: number[][]) => { for (const i of all) for (const j of all) if (T[i][j] < 0) return `${X[i]} and ${X[j]}`; return '' }, noJoin = hole(join), noMeet = hole(meet), lattice = !noJoin && !noMeet
  let far: string | null = null; if (lattice && n <= 128) { search: for (const a of all) for (const b of all) for (const c of all) if (meet[a][join[b][c]] !== join[meet[a][b]][meet[a][c]]) { far = `${X[a]}, ${X[b]}, ${X[c]}`; break search } }
  const bottom = min.length === 1 ? min[0] : -1, top = max.length === 1 ? max[0] : -1, lone = lattice ? all.find(i => !all.some(j => meet[i][j] === bottom && join[i][j] === top)) : undefined, bool = lattice && far === null && lone === undefined, total = all.every(i => all.every(j => M[i][j] || M[j][i]))
  // The longest chain, and the largest set without order by matching (Dilworth, Mirsky)
  const seq = [...all].sort((a, b) => M.reduce((s, q) => s + +q[a], 0) - M.reduce((s, q) => s + +q[b], 0)), len = Array<number>(n).fill(1), from = Array<number>(n).fill(-1); seq.forEach(i => C.forEach(([a, b]) => { if (b === i && len[a] + 1 > len[i]) { len[i] = len[a] + 1; from[i] = a } })); let e = all.reduce((a, b) => (len[b] > len[a] ? b : a)); const chain: string[] = []; for (; e >= 0; e = from[e]) chain.unshift(X[e])
  const mate = Array<number>(n).fill(-1), other = Array<number>(n).fill(-1), aug = (i: number, seen: Set<number>): boolean => { for (const j of all) if (i !== j && M[i][j] && !seen.has(j)) { seen.add(j); if (mate[j] < 0 || aug(mate[j], seen)) { mate[j] = i; other[i] = j; return true } } return false }; all.forEach(i => aug(i, new Set())); const L = new Set(all.filter(i => other[i] < 0)), R = new Set<number>(), todo = [...L]; while (todo.length) { const i = todo.pop()!; all.forEach(j => { if (i !== j && M[i][j] && !R.has(j)) { R.add(j); if (mate[j] >= 0 && !L.has(mate[j])) { L.add(mate[j]); todo.push(mate[j]) } } }) } const wide = all.filter(i => L.has(i) && !R.has(i)).map(i => X[i])
  out.answer = `\\text{${bool ? 'A Boolean algebra' : total ? 'A total order (a chain)' : lattice ? (far === null ? 'A distributive lattice' : 'A lattice') : 'A partial order, but not a lattice'}}`
  out.say = bool ? `Every two members have a meet and a join, both laws of distribution hold, and every member has a complement. It works like the subsets of a set with ${Math.round(Math.log2(n))} members.` : !lattice ? `${noJoin ? `${noJoin} have no smallest common upper member.` : `${noMeet} have no largest common lower member.`}` : far !== null ? `Every two members have a meet and a join. It is not distributive, as ${far} show.` : `Every two members have a meet and a join.${lone !== undefined && !total ? ` ${X[lone]} has no complement, so it is not a Boolean algebra.` : ''}`
  out.proof = { level: 'proved', text: 'All pairs, and all triples for the laws of distribution, were checked.' }; if (added) out.notes.push(`${added} pairs that every order needs were added.`)
  const some = (l: number[]) => (l.length > 12 ? `${l.slice(0, 12).map(i => X[i]).join(', ')}, …` : l.map(i => X[i]).join(', ')); out.facts.push({ name: 'Smallest', value: bottom >= 0 ? X[bottom] : `none; minimal: ${some(min)}` }, { name: 'Largest', value: top >= 0 ? X[top] : `none; maximal: ${some(max)}` }, { name: 'Longest chain', value: `${chain.length}: ${chain.length > 12 ? `${chain.slice(0, 12).join(' < ')} …` : chain.join(' < ')}` }, { name: 'Most members without order', value: `${wide.length}: ${wide.slice(0, 14).join(', ')}${wide.length > 14 ? ', …' : ''}`, tip: 'By the theorem of Dilworth, the set also splits into this many chains' }, { name: 'One order that fits', value: `${seq.slice(0, 20).map(i => X[i]).join(', ')}${n > 20 ? ', …' : ''}`, tip: 'A topological sort' })
  const d = hasse(M, X); if (d) out.diagram = d; if (lattice && n <= 16) { out.tables.push(table('Meets (largest common lower member)', ['', ...X], meet.map((q, i) => [X[i], ...q.map(j => X[j])])), table('Joins (smallest common upper member)', ['', ...X], join.map((q, i) => [X[i], ...q.map(j => X[j])]))) } return out
}
