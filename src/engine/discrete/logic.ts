import { compileReal } from '../compile'
import { type Expr, freeSyms, sym } from '../ast'
import { MathError } from '../errors'
import { readInput, resolve } from '../evaluate'
import { table } from '../integers/read'
import { blank, type Reader, split } from '../numerical/read'
import type { NumAnswer, Table } from '../numerical/types'
import { simplify } from '../simplify'

/** A statement of logic. `at` is a condition that the calculator tests, such as x + y = 5. */
export type Op = 'and' | 'or' | 'imp' | 'iff' | 'xor' | 'nand' | 'nor'
export type F = { k: 'var'; name: string } | { k: 'const'; v: boolean } | { k: 'not'; x: F } | { k: 'bin'; op: Op; a: F; b: F } | { k: 'all' | 'some'; v: string; x: F } | { k: 'at'; src: string } | { k: 'pred'; name: string; args: string[] }
const SIGN: Record<Op, string> = { and: '∧', or: '∨', imp: '→', iff: '↔', xor: '⊕', nand: '↑', nor: '↓' }, TEX: Record<string, string> = { '∧': '\\land ', '∨': '\\lor ', '→': '\\to ', '↔': '\\leftrightarrow ', '⊕': '\\oplus ', '↑': '\\uparrow ', '↓': '\\downarrow ', '¬': '\\lnot ', '∀': '\\forall ', '∃': '\\exists ' }
const RANK: Record<Op, number> = { iff: 1, imp: 2, or: 3, nor: 3, xor: 4, and: 5, nand: 5 }
const LATEX: [RegExp, string][] = [[/\\(?:land|wedge)\b/g, ' ∧ '], [/\\(?:lor|vee)\b/g, ' ∨ '], [/\\(?:lnot|neg)\b/g, ' ¬ '], [/\\(?:leftrightarrow|Leftrightarrow|iff)\b/g, ' ↔ '], [/\\(?:to|rightarrow|Rightarrow|implies)\b/g, ' → '], [/\\oplus\b/g, ' ⊕ '], [/\\forall\b/g, ' ∀ '], [/\\exists\b/g, ' ∃ '], [/\\(?:left|right)/g, ''], [/\\[,;: ]/g, ' ']]
/** Words and typed signs become one sign for each idea. */
export const signs = (t: string): string => LATEX.reduce((s, [a, b]) => s.replace(a, b), t)
  .replace(/<=>|<->|⇔|≡|\biff\b|\bif and only if\b/gi, ' ↔ ').replace(/=>|->|⇒|⟹|\bimplies\b/gi, ' → ').replace(/\/\\|&&?|\band\b/gi, ' ∧ ').replace(/\\\/|\|\|?|\bor\b/gi, ' ∨ ')
  .replace(/\bnand\b/gi, ' ↑ ').replace(/\bnor\b/gi, ' ↓ ').replace(/\bxor\b/gi, ' ⊕ ').replace(/~|\bnot\b|!(?!=)/gi, ' ¬ ').replace(/\b(?:for ?all|for every|for each)\b/gi, ' ∀ ').replace(/\b(?:there exists?|exists?)(?: an?)?\b/gi, ' ∃ ')
const CON: Record<string, Op> = Object.fromEntries(Object.entries(SIGN).map(([k, v]) => [v, k as Op]))
/** Reads a statement. With `conditions`, the parts between the signs can be conditions on numbers. */
export function readLogic(src: string, conditions = false): F {
  const s = signs(src); let i = 0
  const sp = () => { while (/\s/.test(s[i] ?? '')) i++ }, bad = (m: string): never => { throw new MathError(m, 'syntax') }
  const close = (p: number) => { let d = 0; for (let j = p; j < s.length; j++) { if ('([{'.includes(s[j])) d++; if (')]}'.includes(s[j]) && !--d) return j } return bad('A bracket is not closed') }
  const LOGIC = /[∧∨→↔⊕↑↓¬∀∃]/, REL = /[=<>≤≥≠]/
  const binary = (min: number): F => {
    let a = unary()
    for (;;) { sp(); const op = CON[s[i]]; if (!op || RANK[op] < min) return a; i++; const b = binary(op === 'imp' ? RANK[op] : RANK[op] + 1); a = { k: 'bin', op, a, b } }
  }
  const unary = (): F => {
    sp(); const c = s[i]
    if (c === undefined) return bad('Something is missing at the end of the statement')
    if (c === '¬') { i++; return { k: 'not', x: unary() } }
    if (c === '∀' || c === '∃') { i++; const m = /^\s*([A-Za-z]\w*(?:\s*,\s*[A-Za-z]\w*)*)\s*[.:]?/.exec(s.slice(i)); if (!m) return bad(`Write a letter after ${c}, such as ${c}x`); if (!conditions) return bad('For statements with ∀ and ∃, use “For all and there exists”.'); i += m[0].length; const x = unary(), vs = m[1].split(',').map(v => v.trim()); return vs.reduceRight<F>((q, v) => ({ k: c === '∀' ? 'all' : 'some', v, x: q }), x) }
    if (c === '(' || c === '[') { const j = close(i), inner = s.slice(i + 1, j), next = s.slice(j + 1).trimStart()[0]; if (!conditions || LOGIC.test(inner) || (REL.test(inner) && (next === undefined || LOGIC.test(next) || next === ')')) || /^\s*[A-Z]\w*\s*\([^()]*\)\s*$/.test(inner)) { i++; const x = binary(1); sp(); if (i !== j) return bad(`“${s.slice(i, j).trim()}” is not expected here`); i = j + 1; if (c === '(' && s[i] === "'") { i++; return { k: 'not', x } } return x } }
    if (conditions) {
      const p = /^([A-Z]\w*)\s*\(([^()]*)\)/.exec(s.slice(i)); if (p) { i += p[0].length; return { k: 'pred', name: p[1], args: p[2].split(',').map(t => t.trim()) } }
      const from = i; let d = 0; for (; i < s.length; i++) { if ('([{'.includes(s[i])) d++; else if (')]}'.includes(s[i])) { if (!d) break; d-- } else if (!d && LOGIC.test(s[i])) break }
      const t = s.slice(from, i).trim(); if (!t) return bad(`“${s[i]}” is not expected here`); if (/^(?:true|T)$/.test(t)) return { k: 'const', v: true }; if (/^(?:false|F)$/.test(t)) return { k: 'const', v: false }
      if (!REL.test(t) && !/\bdivides\b/.test(t)) return bad(`“${t}” is not a condition. Use =, <, > or a name such as P(x).`); return { k: 'at', src: t }
    }
    const m = /^(?:[A-Za-z][A-Za-z0-9_]*|[01⊤⊥])/.exec(s.slice(i)); if (!m) return bad(`“${c}” is not expected here`)
    i += m[0].length; const n = m[0], x: F = /^(?:T|true|1|⊤)$/i.test(n) && n !== 't' ? { k: 'const', v: true } : /^(?:F|false|0|⊥)$/i.test(n) && n !== 'f' ? { k: 'const', v: false } : { k: 'var', name: n }
    if (s[i] === "'") { i++; return { k: 'not', x } } return x
  }
  if (!s.trim()) bad('Enter a statement, such as p → q'); const out = binary(1); sp(); if (i < s.length) bad(`“${s.slice(i).trim()}” is not expected here`); return out
}
/** A statement as text, with brackets wherever a reader could be in doubt. */
export function say(f: F): string {
  switch (f.k) {
    case 'var': return f.name; case 'const': return f.v ? 'T' : 'F'; case 'at': return f.src.replace(/\s+/g, ' ').replace(/<=/g, '≤').replace(/>=/g, '≥').replace(/!=/g, '≠'); case 'pred': return `${f.name}(${f.args.join(', ')})`
    case 'not': return `¬${f.x.k === 'bin' || f.x.k === 'at' ? `(${say(f.x)})` : say(f.x)}`
    case 'all': case 'some': return `${f.k === 'all' ? '∀' : '∃'}${f.v} ${f.x.k === 'bin' || f.x.k === 'at' ? `(${say(f.x)})` : say(f.x)}`
    case 'bin': { const join = ['and', 'or', 'xor'], put = (x: F) => ((x.k === 'bin' && !(x.op === f.op ? join.includes(f.op) : ['imp', 'iff'].includes(f.op) && join.includes(x.op))) || x.k === 'at' ? `(${say(x)})` : say(x)); return `${put(f.a)} ${SIGN[f.op]} ${put(f.b)}` }
  }
}
export const logicTex = (t: string) => t.replace(/\s*([∧∨→↔⊕↑↓=<>≤≥≠+])\s*/g, '$1').replace(/¬ /g, '¬').replace(/ /g, '\u00a0').replace(/[∧∨→↔⊕↑↓¬∀∃]/g, c => TEX[c]).replace(/([A-Za-z]{2,}\w*)(?![^\\]*\})/g, (m, w, i, all) => (all[i - 1] === '\\' ? m : `\\text{${w}}`)).replace(/≤/g, '\\le ').replace(/≥/g, '\\ge ').replace(/≠/g, '\\ne ').replace(/\u00a0/g, '\\,').replace(/\*/g, '\\cdot ').replace(/#|%|&|\$/g, m => `\\${m}`)
const apply = (op: Op, a: boolean, b: boolean) => ({ and: a && b, or: a || b, imp: !a || b, iff: a === b, xor: a !== b, nand: !(a && b), nor: !(a || b) })[op]
export function lettersIn(f: F, out = new Set<string>()): Set<string> { if (f.k === 'var') out.add(f.name); else if (f.k === 'not') lettersIn(f.x, out); else if (f.k === 'bin') { lettersIn(f.a, out); lettersIn(f.b, out) } return out }
/** The value of a statement, where the letters are bits of m with the first letter on the left. */
export const valueOf = (f: F, at: Map<string, number>, m: number): boolean => (f.k === 'var' ? !!((m >> at.get(f.name)!) & 1) : f.k === 'const' ? f.v : f.k === 'not' ? !valueOf(f.x, at, m) : f.k === 'bin' ? apply(f.op, valueOf(f.a, at, m), valueOf(f.b, at, m)) : false)
export const places = (vs: string[]) => new Map(vs.map((v, i) => [v, vs.length - 1 - i]))
const parts = (f: F, out: F[] = []): F[] => { if (f.k === 'not') parts(f.x, out); if (f.k === 'bin') { parts(f.a, out); parts(f.b, out) } if (f.k !== 'var' && f.k !== 'const' && !out.some(x => say(x) === say(f))) out.push(f); return out }

interface Term { bits: number; free: number }
/** The shortest sum of products (Quine and McCluskey). `sure` is false when the choice of terms was cut short. */
export function shortestForm(on: number[], n: number): { terms: Term[]; primes: Term[]; sure: boolean } {
  const id = (t: Term) => t.bits * 65536 + t.free, ones = (x: number) => { let c = 0; for (; x; x &= x - 1) c++; return c }
  let level = new Map(on.map(b => [id({ bits: b, free: 0 }), { bits: b, free: 0 }] as [number, Term])); const primes: Term[] = []
  while (level.size) { const next = new Map<number, Term>(), used = new Set<number>(); for (const [k, t] of level) for (let j = 0; j < n; j++) { const b = 1 << j; if (t.free & b || t.bits & b) continue; const o = id({ bits: t.bits | b, free: t.free }); if (level.has(o)) { used.add(k); used.add(o); const u = { bits: t.bits, free: t.free | b }; next.set(id(u), u) } } for (const [k, t] of level) if (!used.has(k)) primes.push(t); level = next }
  const covers = (t: Term, m: number) => (m & ~t.free) === t.bits, cost = (l: Term[]) => l.length * 100 + l.reduce((s, t) => s + n - ones(t.free), 0)
  // Terms that nothing else can replace come first, and the rest is searched
  const must = new Set<Term>(); for (const m of on) { const c = primes.filter(p => covers(p, m)); if (c.length === 1) must.add(c[0]) }
  const left0 = on.filter(m => ![...must].some(p => covers(p, m))); let best: Term[] | null = null, tries = 0, sure = true
  const greedy = () => { const out: Term[] = []; let left = left0; while (left.length) { const p = primes.map(q => [left.filter(m => covers(q, m)).length, ones(q.free), q] as const).sort((a, b) => b[0] - a[0] || b[1] - a[1])[0][2]; out.push(p); left = left.filter(m => !covers(p, m)) } return out }
  best = greedy()
  const go = (left: number[], have: Term[]) => { if (++tries > 60000) { sure = false; return } if (cost(have) >= cost(best!) && left.length) return; if (!left.length) { if (cost(have) < cost(best!)) best = have; return } let pick = left[0], few = Infinity; for (const m of left.slice(0, 40)) { const c = primes.filter(p => covers(p, m)).length; if (c < few) { few = c; pick = m } } for (const p of primes.filter(q => covers(q, pick)).sort((a, b) => ones(b.free) - ones(a.free))) go(left.filter(m => !covers(p, m)), [...have, p]) }
  go(left0, []); return { terms: [...must, ...best], primes, sure }
}
const termText = (t: Term, vs: string[], dual = false) => { const l = vs.map((v, i) => { const b = 1 << (vs.length - 1 - i); return t.free & b ? '' : (!!(t.bits & b) !== dual ? v : `¬${v}`) }).filter(Boolean); return l.length ? l.join(dual ? ' ∨ ' : ' ∧ ') : dual ? 'F' : 'T' }
const wrap = (t: string[], sign: string) => (t.length === 1 ? t[0] : t.map(x => (/[∧∨]/.test(x) ? `(${x})` : x)).join(` ${sign} `))
const bit = (b: boolean) => (b ? 'T' : 'F')
function truthTable(fs: F[], vs: string[], title: string, only?: (m: number) => boolean): Table { const at = places(vs), rows: string[][] = []; for (let m = (1 << vs.length) - 1; m >= 0 && rows.length < 256; m--) if (!only || only(m)) rows.push([...vs.map(v => bit(!!((m >> at.get(v)!) & 1))), ...fs.map(f => bit(valueOf(f, at, m)))]); return table(title, [...vs, ...fs.map(say)], rows, 1 << vs.length > 256 ? 'Only the first 256 rows are shown.' : undefined) }
export const LOGICS = [
  { id: 'table', name: 'Truth table and shortest form', about: 'All cases of a statement, its normal forms, and the shortest “or” of “and” terms.' }, { id: 'equal', name: 'Are two statements equivalent?', about: 'They are when they have the same value in every case.' },
  { id: 'argument', name: 'Is an argument valid?', about: 'It is when the conclusion is true in every case in which all premises are true.' },
]
const lettersOf = (fs: F[]) => { const vs = [...new Set(fs.flatMap(f => [...lettersIn(f)]))].sort(); if (vs.length > 14) throw new MathError('Use at most 14 letters', 'limit'); return vs }
export function solveLogic(r: Reader): NumAnswer {
  const id = r.q.method, inWords = (m: number, vs: string[], at = places(vs)) => vs.map(v => `${v} is ${(m >> at.get(v)!) & 1 ? 'true' : 'false'}`).join(', ')
  if (id === 'argument') {
    const l = r.text('prem').split('\n').map(t => t.trim()).filter(Boolean), P = l.map(t => readLogic(t)), C = readLogic(r.text('c')), vs = lettersOf([...P, C]), at = places(vs), good: number[] = []; if (!P.length) throw new MathError('Enter at least one premise', 'syntax')
    for (let m = (1 << vs.length) - 1; m >= 0; m--) if (P.every(p => valueOf(p, at, m))) good.push(m)
    const bad = good.find(m => !valueOf(C, at, m)), out = blank(`${P.map(p => logicTex(say(p))).join(',\\;')}\\;\\vdash\\;${logicTex(say(C))}`)
    out.ok = bad === undefined; out.answer = bad === undefined ? '\\text{The argument is valid}' : '\\text{The argument is not valid}'; out.say = !good.length ? 'The premises can never be true together, so any conclusion follows from them.' : bad === undefined ? `The conclusion is true in ${good.length === 1 ? 'the only case' : `all ${good.length} cases`} in which every premise is true.` : `When ${inWords(bad, vs)}, every premise is true, but the conclusion is false.`
    if (!good.length) out.warnings.push('The premises contradict each other.')
    const name = known(P, C); if (name) out.facts.push({ name: 'Known as', value: name }); out.proof = { level: 'proved', text: `All ${1 << vs.length} cases were checked.` }; out.tables.push(truthTable([...P, C], vs, 'Truth table')); if (good.length && good.length < 1 << vs.length) out.tables.push(truthTable([...P, C], vs, 'Cases in which every premise is true', m => good.includes(m))); return out
  }
  const f = readLogic(r.text('f'))
  if (id === 'equal') {
    const g = readLogic(r.text('g')), vs = lettersOf([f, g]), at = places(vs), diff: number[] = []; for (let m = (1 << vs.length) - 1; m >= 0; m--) if (valueOf(f, at, m) !== valueOf(g, at, m)) diff.push(m)
    const out = blank(`${logicTex(say(f))}\\;\\overset{?}{\\equiv}\\;${logicTex(say(g))}`); out.ok = !diff.length; out.answer = diff.length ? `${logicTex(say(f))}\\;\\not\\equiv\\;${logicTex(say(g))}` : `${logicTex(say(f))}\\;\\equiv\\;${logicTex(say(g))}`
    out.say = diff.length ? `They differ in ${diff.length} of ${1 << vs.length} cases, such as when ${inWords(diff[0], vs)}.` : 'They have the same value in every case.'; out.proof = { level: 'proved', text: `All ${1 << vs.length} cases were checked.` }; out.tables.push(truthTable([f, g], vs, 'Truth table')); return out
  }
  const vs = lettersOf([f]), at = places(vs), n = vs.length, N = 1 << n, on: number[] = [], off: number[] = []; for (let m = N - 1; m >= 0; m--) (valueOf(f, at, m) ? on : off).push(m)
  const out = blank(logicTex(say(f))), kind = !off.length ? 'always true (a tautology)' : !on.length ? 'never true (a contradiction)' : `true in ${on.length} of ${N} cases`; out.say = `The statement is ${kind}.`; out.proof = { level: 'proved', text: `All ${N} cases were checked.` }
  if (n <= 10) { const a = shortestForm(on, n), b = shortestForm(off, n), sop = on.length ? wrap(a.terms.map(t => termText(t, vs)), '∨') : 'F', pos = off.length ? wrap(b.terms.map(t => termText(t, vs, true)), '∧') : 'T'; out.answer = `\\equiv\\;${logicTex(sop)}`; out.facts.push({ name: 'Shortest “or” of “and” terms', value: sop, tip: a.sure ? 'No such form has fewer terms' : 'A short form. A shorter one is possible.' }, { name: 'Shortest “and” of “or” terms', value: pos, tip: b.sure ? 'No such form has fewer terms' : 'A short form. A shorter one is possible.' }); if (on.length && off.length && N <= 64) { out.facts.push({ name: 'Full “or” form (DNF)', value: wrap(on.map(m => termText({ bits: m, free: 0 }, vs)), '∨') }, { name: 'Full “and” form (CNF)', value: wrap(off.map(m => termText({ bits: m, free: 0 }, vs, true)), '∧') }) } }
  else out.answer = !off.length ? '\\text{Always true}' : !on.length ? '\\text{Never true}' : `\\text{True in }${on.length}\\text{ of }${N}\\text{ cases}`
  if (n > 1 && n <= 6) { const h = n >> 1, R = 1 << h, K = 1 << (n - h), gray = (i: number) => i ^ (i >> 1); out.pattern = { title: 'Karnaugh map', cells: Array.from({ length: R }, (_, i) => Array.from({ length: K }, (_, j) => (valueOf(f, at, (gray(i) << (n - h)) | gray(j)) ? 1 : 0))), colors: 2, legend: ['False', 'True'], names: [vs.slice(h).join(' '), vs.slice(0, h).join(' ')], labels: [Array.from({ length: K }, (_, j) => gray(j).toString(2).padStart(n - h, '0')), Array.from({ length: R }, (_, i) => gray(i).toString(2).padStart(h, '0'))], note: 'Neighbors differ in one letter only, so blocks of true cells give short terms.' } }
  const p = parts(f); out.tables.push(truthTable(p.length <= 9 ? p : [f], vs, 'Truth table')); return out
}
/** The name of an argument form, when it is a well-known one. */
function known(P: F[], C: F): string {
  const eq = (a: F, b: F) => say(a) === say(b), no = (a: F, b: F) => (a.k === 'not' && eq(a.x, b)) || (b.k === 'not' && eq(b.x, a)); if (P.length !== 2) return ''
  for (const [a, b] of [P, [...P].reverse()]) { if (a.k !== 'bin') continue; if (a.op === 'imp') { if (eq(a.a, b) && eq(a.b, C)) return 'modus ponens'; if (no(a.b, b) && no(a.a, C)) return 'modus tollens'; if (eq(a.b, b) && eq(a.a, C)) return 'affirming the consequent (a fallacy)'; if (no(a.a, b) && no(a.b, C)) return 'denying the antecedent (a fallacy)'; if (b.k === 'bin' && b.op === 'imp' && C.k === 'bin' && C.op === 'imp' && eq(a.b, b.a) && eq(a.a, C.a) && eq(b.b, C.b)) return 'hypothetical syllogism' } if (a.op === 'or' && ((no(a.a, b) && eq(a.b, C)) || (no(a.b, b) && eq(a.a, C)))) return 'disjunctive syllogism' }
  return ''
}

/** Reads a list of numbers or names, where 0..5 stands for all whole numbers between. */
export function members(t: string, what: string, most = 400): string[] {
  const s = t.trim().replace(/^\{(.*)\}$/s, '$1').replace(/^∅$/, ''), out = split(s).flatMap(x => { const m = /^(-?\d+)\s*(?:\.\.+|…)\s*(-?\d+)$/.exec(x.replace(/−/g, '-')); if (!m) return [x.replace(/^−/, '-')]; const a = +m[1], b = +m[2]; if (b - a >= most) throw new MathError(`Use at most ${most} members for ${what}`, 'limit'); return Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => String(a + i)) }), u = [...new Set(out)]
  if (u.length > most) throw new MathError(`Use at most ${most} members for ${what}`, 'limit'); return u
}
/** A test of a condition on numbers, such as mod(x, 3) = 0 or x divides y. */
export function condition(src: string, vs: string[], r: Reader): (v: number[]) => boolean {
  const d = /^(.*?)\bdivides\b(.*)$/s.exec(src), clean = (t: string) => t.trim(), ex = (t: string) => { const e = resolve(readInput(clean(t), r.scope), r.scope, vs), left = [...freeSyms(simplify(e))].filter(x => !vs.includes(x)); if (left.length) throw new MathError(`${left.join(', ')} has no value in “${clean(src)}”`); return e }
  if (d) { const a = compileReal(ex(d[1]), vs), b = compileReal(ex(d[2]), vs); return v => { const x = a(...v), y = b(...v); return x === 0 ? y === 0 : Math.abs(y % x) < 1e-9 } }
  // Chains such as 0 < x < 5 are split at their signs
  const t = src.replace(/!=/g, '≠').replace(/<=/g, '≤').replace(/>=/g, '≥').replace(/==/g, '=').split(/([=<>≤≥≠])/); if (t.length < 3) throw new MathError(`“${clean(src)}” is not a condition. Use =, <, > or “divides”.`, 'syntax')
  const e: Expr[] = [], ops: string[] = []; t.forEach((x, i) => (i % 2 ? ops.push(x) : e.push(ex(x)))); const f = e.map(x => compileReal(x, vs))
  // Values that differ only by rounding count as equal
  return v => ops.every((o, i) => { const a = f[i](...v), b = f[i + 1](...v); if (!Number.isFinite(a) || !Number.isFinite(b)) return false; const c = Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)); return o === '=' ? c : o === '≠' ? !c : o === '<' ? a < b && !c : o === '>' ? a > b && !c : o === '≤' ? a < b || c : a > b || c })
}
export const PREDICATES = [{ id: 'finite', name: 'Test every value', about: 'Works out the statement for all values of the set, and gives an example or a counterexample.' }]
export function solvePredicate(r: Reader): NumAnswer {
  const D = members(r.text('D'), 'the values', 1000), nums = D.map(x => r.constant(readInput(x, r.scope), 'each value')); if (!nums.length) throw new MathError('Enter the values, such as 0..5', 'syntax')
  const defs = new Map<string, { vs: string[]; f: F }>()
  for (const l of r.text('defs').split('\n').map(t => t.trim()).filter(Boolean)) { const m = /^([A-Z]\w*)\s*\(([^()]*)\)\s*(?::=|:|=|↔|means)\s*(.+)$/.exec(l); if (!m) throw new MathError(`Write each name like P(x): x > 2. “${l}” does not fit.`, 'syntax'); defs.set(m[1], { vs: m[2].split(',').map(t => t.trim()), f: readLogic(m[3], true) }) }
  const tests = new Map<F, (e: Map<string, number>) => boolean>(); let steps = 0
  const test = (f: F, e: Map<string, number>): boolean => {
    if (++steps > 4e6) throw new MathError('This has too many cases. Use fewer values.', 'limit')
    switch (f.k) {
      case 'const': return f.v; case 'not': return !test(f.x, e); case 'var': return false
      case 'bin': { const a = test(f.a, e); if (f.op === 'and' && !a) return false; if (f.op === 'or' && a) return true; if (f.op === 'imp' && !a) return true; return apply(f.op, a, test(f.b, e)) }
      case 'all': return nums.every(v => test(f.x, new Map(e).set(f.v, v))); case 'some': return nums.some(v => test(f.x, new Map(e).set(f.v, v)))
      case 'at': { let t = tests.get(f); if (!t) { const vs = [...e.keys()], c = condition(f.src, vs, r); t = m => c(vs.map(v => m.get(v)!)); tests.set(f, t) } return t(e) }
      case 'pred': { const d = defs.get(f.name); if (!d) throw new MathError(`${f.name} has no meaning yet. Write what it means below, such as ${f.name}(x): x > 2.`); if (d.vs.length !== f.args.length) throw new MathError(`${f.name} needs ${d.vs.length} ${d.vs.length === 1 ? 'value' : 'values'}`); const m = new Map<string, number>(); f.args.forEach((a, i) => { const v = e.get(a) ?? (/^[-−]?\d+(\.\d+)?$/.test(a) ? +a.replace('−', '-') : undefined); if (v === undefined) throw new MathError(`${a} has no value in ${f.name}(${f.args.join(', ')})`); m.set(d.vs[i], v) }); return test(d.f, m) }
    }
  }
  const f = readLogic(r.text('f'), true), free = new Set<string>(), look = (x: F, bound: string[]): void => { if (x.k === 'not') look(x.x, bound); else if (x.k === 'bin') { look(x.a, bound); look(x.b, bound) } else if (x.k === 'all' || x.k === 'some') look(x.x, [...bound, x.v]); else if (x.k === 'pred') x.args.forEach(a => /^[a-z]\w*$/i.test(a) && !bound.includes(a) && free.add(a)); else if (x.k === 'at') { const t = x.src.split(/[=<>≤≥≠]+|\bdivides\b/).map(s => s.trim()).filter(Boolean); t.forEach(s => [...freeSyms(readInput(s, r.scope))].forEach(v => { if (!bound.includes(v) && r.letters(sym(v)).length) free.add(v) })) } }; look(f, [])
  const out = blank(`${logicTex(say(f))}\\quad\\text{on }\\{${D.length > 14 ? `${D.slice(0, 6).join(',')},\\ldots,${D[D.length - 1]}` : D.join(',')}\\}`), vs = [...free]
  if (vs.length) {
    if (nums.length ** vs.length > 300000) throw new MathError('This has too many cases. Use fewer values.', 'limit')
    const hits: number[][] = [], go = (e: Map<string, number>, i: number): void => { if (i === vs.length) { if (test(f, e)) hits.push(vs.map(v => e.get(v)!)); return } nums.forEach(v => go(new Map(e).set(vs[i], v), i + 1)) }; go(new Map(), 0)
    const one = (h: number[]) => (vs.length === 1 ? String(h[0]) : `(${h.join(', ')})`); out.answer = `\\{${hits.slice(0, 30).map(h => one(h).replace(/, /g, ',')).join(',\\,')}${hits.length > 30 ? ',\\ldots' : ''}\\}`; if (!hits.length) out.answer = '\\varnothing'
    out.say = `The statement is true for ${hits.length} of ${nums.length ** vs.length} ${vs.length === 1 ? `values of ${vs[0]}` : `choices of ${vs.join(', ')}`}.`; out.proof = { level: 'proved', text: 'Every choice was tested.' }; out.tables.push(table(hits.length > 300 ? 'The first 300 that fit' : 'All that fit', vs, hits.slice(0, 300).map(h => h.map(String)))); return out
  }
  const v = test(f, new Map()); out.answer = v ? '\\text{True}' : '\\text{False}'; out.ok = v; out.proof = { level: 'proved', text: 'Every value of the set was tested. For other values the answer can be different.' }
  // The first quantifiers show an example or a counterexample
  const neg = push({ k: 'not', x: f }); out.facts.push({ name: 'The opposite statement', value: say(neg) }); let g: F = f; const e = new Map<string, number>(), seen: string[] = []
  while ((g.k === 'all' && !test(g, e)) || (g.k === 'some' && test(g, e))) { const q: { k: 'all' | 'some'; v: string; x: F } = g, w = nums.find(x => test(q.x, new Map(e).set(q.v, x)) === (q.k === 'some'))!; e.set(q.v, w); seen.push(`${q.v} = ${w}`); g = q.x }
  out.say = seen.length ? (v ? `An example is ${seen.join(', ')}.` : `A counterexample is ${seen.join(', ')}.`) : v ? 'It holds for every value.' : 'No value makes it true.'
  if (f.k === 'all' || f.k === 'some') { const inner = f.x, two = inner.k === 'all' || inner.k === 'some' ? inner : null; out.tables.push(table(`Value by value${nums.length > 300 ? ', the first 300' : ''}`, [f.v, say(inner), ...(two ? [two.k === 'some' ? `A ${two.v} that works` : `A ${two.v} that fails`] : [])], nums.slice(0, 300).map(x => { const m = new Map([[f.v, x]]), t = test(inner, m); return [String(x), t ? 'true' : 'false', ...(two ? [String(nums.find(y => test(two.x, new Map(m).set(two.v, y)) === (two.k === 'some')) ?? 'none')] : [])] }))); if (two && nums.length <= 60 && two.x.k !== 'all' && two.x.k !== 'some') out.pattern = { title: say(two.x), cells: nums.map(x => nums.map(y => (test(two.x, new Map([[f.v, x], [two.v, y]])) ? 1 : 0))), colors: 2, legend: ['False', 'True'], names: [two.v, f.v], labels: [D, D] } }
  return out
}
/** Moves "not" inward, so that the opposite of a statement is easy to read. */
function push(f: F): F {
  if (f.k !== 'not') return f.k === 'bin' ? { ...f, a: push(f.a), b: push(f.b) } : f.k === 'all' || f.k === 'some' ? { ...f, x: push(f.x) } : f
  const x = f.x, no = (y: F) => push({ k: 'not', x: y })
  if (x.k === 'not') return push(x.x); if (x.k === 'const') return { k: 'const', v: !x.v }; if (x.k === 'all' || x.k === 'some') return { k: x.k === 'all' ? 'some' : 'all', v: x.v, x: no(x.x) }
  if (x.k === 'bin') { if (x.op === 'and') return { k: 'bin', op: 'or', a: no(x.a), b: no(x.b) }; if (x.op === 'or') return { k: 'bin', op: 'and', a: no(x.a), b: no(x.b) }; if (x.op === 'imp') return { k: 'bin', op: 'and', a: push(x.a), b: no(x.b) } }
  if (x.k === 'at') { const s = x.src.replace(/!=/g, '≠').replace(/<=/g, '≤').replace(/>=/g, '≥'), m = s.match(/[=<>≤≥≠]/g); if (m?.length === 1) return { k: 'at', src: s.replace(m[0], { '=': '≠', '≠': '=', '<': '≥', '≥': '<', '>': '≤', '≤': '>' }[m[0]]!) } }
  return f
}
