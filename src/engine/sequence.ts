import { type Expr, freeSyms, isNum, num, subst } from './ast'
import { compileReal } from './compile'
import { MathError } from './errors'
import { prepare, type Scope } from './evaluate'
import { latexToText, looksLikeLatex } from './latexInput'
import { toLatex, toText } from './print'
import { simplify } from './simplify'

/** Sequences given by a rule for the n-th term, or by the terms before it. Two sequences, a and b, can use each other. */
export type Letter = 'a' | 'b'
export interface Term { n: number; v: number; text: string; tex: string; exact: boolean }
export interface Rule { letter: Letter; e: Expr; /** How far back it looks: 0 for a rule that uses only n. */ depth: number; tex: string }
export interface Sequence { rules: Rule[]; terms: Record<Letter, Term[]>; /** Set when a term could not be found, and the list ends there. */ stopped?: string; /** The rule a(n) = f(a(n-1)), for the cobweb. */ map?: Expr }
export const MAX_TERMS = 1000
const LETTERS: Letter[] = ['a', 'b'], name = (l: string, k: number) => `${l}_prev${k}`
/** a(n-1), a_n, a_(n-1) and a_{n-1}, also with b. */
const REF = /(?<![A-Za-z_])([ab])\s*(?:_\s*n(?![A-Za-z\d_])|_?\s*[({]\s*n\s*(?:([+-])\s*(\d+)\s*)?[)}])/g
const shift = (sign?: string, d?: string) => (d ? (sign === '-' ? -1 : 1) * +d : 0)

export function readRule(src: string, letter: Letter, both: boolean, s: Scope): Rule {
  let text = src.replace(/\\left|\\right/g, ''), lead = 0
  const eq = /^([^=<>!]*)=(?!=)(.*)$/s.exec(text)
  if (eq) {
    const l = [...eq[1].trim().matchAll(REF)][0]
    if (!l || l[0].length !== eq[1].trim().length) throw new MathError(`Start with ${letter}(n) =, or write only the right side`)
    if (l[1] !== letter) throw new MathError(`This line is for the sequence ${letter}, so start it with ${letter}(n) =`)
    lead = shift(l[2], l[3]); text = eq[2]
  }
  if (!text.trim()) throw new MathError(`Write a rule for ${letter}(n)`)
  let depth = 0
  const used = new Set<string>(), body = text.replace(REF, (_, l: Letter, sign?: string, d?: string) => {
    const back = lead - shift(sign, d)
    if (l === 'b' && !both) throw new MathError('This rule uses b, so write a rule for b as well')
    if (back < 0 || (back === 0 && !(letter === 'b' && l === 'a'))) throw new MathError(`${letter}(n) can only use terms before it, such as ${l}(n-1)`)
    if (back > 20) throw new MathError('A rule can look back at most 20 terms')
    depth = Math.max(depth, back); used.add(name(l, back))
    return `(${name(l, back)})`
  })
  let e = prepare(looksLikeLatex(body) ? latexToText(body) : body, ['n', ...used], s)
  if (lead) e = subst(e, new Map([['n', { k: 'add', a: [{ k: 'sym', name: 'n' }, num(-lead)] }]]))
  const free = [...freeSyms(e)].filter(v => v !== 'n' && !used.has(v))
  if (free.length) throw new MathError(LETTERS.includes(free[0] as Letter) ? `Write which term of ${free[0]} you mean, such as ${free[0]}(n-1)` : `${free[0]} has no value. A rule can use n, the terms before it, and stored variables.`)
  return { letter, e, depth, tex: `${letter}_n=${toLatex(e).replace(/([ab])_\{prev(\d+)\}/g, (_, l, k) => `${l}_{n${+k ? `-${k}` : ''}}`)}` }
}
const short = (e: Expr) => (isNum(e) ? e.v.n.toString().length + e.v.d.toString().length < 60 : toText(e).length < 40)
const term = (n: number, e: Expr | null, v: number): Term => (e ? { n, v, text: toText(e), tex: toLatex(e), exact: true } : { n, v, text: String(v), tex: '', exact: false })

/** Works out `count` terms from a(first). `starts` holds the first values of each sequence. Terms stay exact while they are short. */
export function sequence(src: Partial<Record<Letter, string>>, starts: Partial<Record<Letter, string>>, first: number, count: number, s: Scope): Sequence {
  if (!Number.isInteger(first) || Math.abs(first) > 1e6) throw new MathError('The first number n must be a whole number')
  if (!Number.isInteger(count) || count < 1 || count > MAX_TERMS) throw new MathError(`The number of terms must be a whole number from 1 to ${MAX_TERMS}`)
  const both = !!src.b?.trim(), use = both ? LETTERS : (['a'] as Letter[]), rules = use.map(l => readRule(src[l] ?? '', l, both, s)), need = Math.max(...rules.map(r => r.depth))
  const real = (e: Expr) => { const v = compileReal(e, [])(); return Number.isFinite(v) ? v : NaN }
  const given = Object.fromEntries(use.map(l => {
    const t = (starts[l] ?? '').trim(), e = t ? prepare(`{${t.replace(/^\{(.*)\}$/s, '$1').replace(/;/g, ',')}}`, [], s) : null, v = e?.k === 'list' ? e.a.map(simplify) : []
    if (v.some(q => freeSyms(q).size || !Number.isFinite(real(q)))) throw new MathError(`The first values of ${l} must be numbers, such as 1, 1`)
    if (v.length < need) throw new MathError(`${need === 1 ? `Give the first value, ${l}(${first})` : `Give the first ${need} values of ${l}, from ${l}(${first}) to ${l}(${first + need - 1})`}`)
    return [l, v]
  })) as Record<Letter, Expr[]>
  const terms: Record<Letter, Term[]> = { a: [], b: [] }, exact: Record<Letter, (Expr | null)[]> = { a: [], b: [] }
  const params = rules.map(r => [...freeSyms(r.e)]), fast = rules.map((r, k) => compileReal(r.e, params[k])), back = (p: string): [Letter, number] => [p[0] as Letter, +p.slice(6)]
  let stopped: string | undefined
  loop: for (let k = 0; k < count; k++) for (const [j, r] of rules.entries()) {
    const l = r.letter, n = first + k
    let e: Expr | null = given[l][k] ?? null, v: number
    if (e) v = real(e)
    else {
      const map = new Map<string, Expr>()
      let ok = true
      for (const p of params[j]) { if (p === 'n') { map.set(p, num(n)); continue } const [q, d] = back(p), t = exact[q][k - d]; if (t) map.set(p, t); else ok = false }
      if (ok) try { const q = simplify(subst(r.e, map)); if (short(q) && !freeSyms(q).size) e = q } catch (x) { if (!(x instanceof MathError)) throw x }
      v = e ? real(e) : fast[j](...params[j].map(p => { if (p === 'n') return n; const [q, d] = back(p); return terms[q][k - d].v }))
      if (Number.isFinite(v) && Math.abs(v) < 1e-300 && !e) v = 0
    }
    if (!Number.isFinite(v)) { stopped = `${l}(${n}) is not a real number, or it is too large. The list stops there.`; terms.a.length = Math.min(terms.a.length, k); terms.b.length = Math.min(terms.b.length, k); break loop }
    exact[l][k] = e; terms[l].push(term(n, e, v))
  }
  if (!terms.a.length) throw new MathError(`a(${first}) is not a real number. Start with another n.`)
  const own = rules[0], map = !both && own.depth === 1 && params[0].every(p => p === name('a', 1)) ? subst(own.e, new Map([[name('a', 1), { k: 'sym', name: 'x' } as Expr]])) : undefined
  return { rules, terms, stopped, map }
}

/** What the terms do, in words. It describes the terms that were worked out, and is not a proof. */
export function pattern(t: Term[]): string | null {
  const v = t.map(q => q.v), n = v.length, big = Math.max(...v.map(Math.abs)) || 1, near = (p: number, q: number, tol = 1e-9) => Math.abs(p - q) <= tol * Math.max(Math.abs(p), Math.abs(q), 1e-300)
  if (n < 4) return null
  const say = (x: number) => String(Number(x.toPrecision(10))).replace('-', '−'), diff = v.slice(1).map((q, i) => q - v[i])
  if (v.every(q => q === v[0])) return `Every term is ${say(v[0])}.`
  if (diff.every(d => Math.abs(d - diff[0]) <= 1e-12 * big)) return `Arithmetic: each term is the one before it ${diff[0] < 0 ? 'minus' : 'plus'} ${say(Math.abs(diff[0]))}.`
  if (v.every(q => q !== 0) && v.slice(1).every((q, i) => near(q / v[i], v[1] / v[0], 1e-12))) return `Geometric: each term is the one before it times ${say(v[1] / v[0])}.`
  const tail = Math.min(12, Math.floor(n / 2)), end = v.slice(-tail), scale = Math.max(...end.map(Math.abs))
  if (tail >= 6) {
    if (end.every(q => Math.abs(q - end[tail - 1]) <= 1e-8 * Math.max(scale, 1e-6 * big))) return `The terms settle at about ${say(end[tail - 1])}.`
    if (scale < 1e-8 * big) return 'The terms approach 0.'
  }
  const last = v.slice(-Math.min(64, Math.floor(n / 2)))
  for (let p = 2; p <= 16 && last.length >= 2 * p; p++) if (last.slice(p).every((q, i) => Math.abs(q - last[i]) <= 1e-7 * big)) return `The terms end in a cycle of ${p} values: ${last.slice(-p).map(q => say(Number(q.toPrecision(6)))).join(', ')}.`
  return null
}

/** Where a map sends a number to itself, inside [lo, hi], and whether nearby terms are pulled in or pushed away. */
export function fixedPoints(f: (x: number) => number, lo: number, hi: number): { x: number; pulls: boolean | null }[] {
  const N = 2000, g = (x: number) => f(x) - x, out: { x: number; pulls: boolean | null }[] = [], tiny = 1e-9 * (hi - lo)
  const push = (x: number) => { if (out.some(p => Math.abs(p.x - x) < 1e-6 * (hi - lo)) || out.length > 20) return; const h = 1e-6 * Math.max(1, Math.abs(x)), m = Math.abs((f(x + h) - f(x - h)) / (2 * h)); out.push({ x: Math.abs(x) < 1e-13 * (hi - lo) ? 0 : x, pulls: !Number.isFinite(m) || Math.abs(m - 1) < 1e-4 ? null : m < 1 }) }
  if (Array.from({ length: 9 }, (_, i) => lo + ((hi - lo) * (i + 0.37)) / 9).every(x => Math.abs(g(x)) < tiny)) return []
  for (let i = 0; i < N; i++) {
    let a = lo + ((hi - lo) * i) / N, b = lo + ((hi - lo) * (i + 1)) / N, p = g(a)
    const q = g(b)
    if (p === 0) push(a)
    if (i === N - 1 && q === 0) push(b)
    if (!(p * q < 0)) continue
    const small = Math.min(Math.abs(p), Math.abs(q))
    for (let k = 0; k < 80; k++) { const c = (a + b) / 2, r = g(c); if (r === 0) { a = b = c; break } if (p * r < 0) b = c; else { a = c; p = r } }
    // A sign change at a pole is not a fixed point
    if (Math.abs(g((a + b) / 2)) <= 1e-3 * small + tiny) push((a + b) / 2)
  }
  return out
}
