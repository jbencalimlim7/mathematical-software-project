import { expand, factorQ, isZeroExpr, numDen, simplifyFull, type P, pDivMod, pGcd, pMul, primitive, qPoly, toPoly } from '../algebra'
import { contains, type Expr, freeSyms, has, intOf, isInt, isNum, num, ONE, subst, sym } from '../ast'
import { diff } from '../calculus'
import { compileReal } from '../compile'
import { MathError } from '../errors'
import { approx } from '../evalnum'
import { carmichaelOf, factorsOf } from '../integers/core'
import { big, bigTex, fracTex, table, valueMod, wholeOf } from '../integers/read'
import { seriesOf } from '../limits'
import { blank, quiet, type Reader, split } from '../numerical/read'
import type { Diagram, NumAnswer, Proof } from '../numerical/types'
import { toLatex, toText } from '../print'
import { Q, Q0, Q1 } from '../rational'
import { readRule } from '../sequence'
import { add_, div_, mul_, pow_, simplify, sub_ } from '../simplify'
import { readInput, resolve } from '../evaluate'
import { fact } from './count'

const n_ = sym('n'), zero = (p: P) => p.every(c => c.isZero()), line = (...v: number[]): P => v.map(x => Q.of(x))
/** A polynomial with rational coefficients as an expression. */
const poly = (p: P, x = 'x') => add_(num(0), ...p.map((c, i) => mul_(num(c), pow_(sym(x), i))))
/** The solution of a square system of fractions, or null. */
function exactSolve(A: Q[][], b: Q[]): Q[] | null {
  const n = b.length, m = A.map((r, i) => [...r, b[i]])
  for (let c = 0; c < n; c++) {
    const p = m.findIndex((r, i) => i >= c && !r[c].isZero()); if (p < 0) return null
    ;[m[c], m[p]] = [m[p], m[c]]; const d = m[c][c].inv(); m[c] = m[c].map(x => x.mul(d))
    for (let i = 0; i < n; i++) if (i !== c && !m[i][c].isZero()) { const k = m[i][c]; m[i] = m[i].map((x, j) => x.sub(k.mul(m[c][j]))) }
  }
  return m.map(r => r[n])
}
/** The shortest rule a(n) + c1 a(n-1) + ... = 0 that fits the terms (Berlekamp and Massey). The list starts with 1. */
export function shortest(s: Q[]): Q[] {
  let C: Q[] = [Q1], B: Q[] = [Q1], L = 0, m = 1, b = Q1
  for (let i = 0; i < s.length; i++) {
    let d = s[i]; for (let j = 1; j <= L; j++) if (C[j]) d = d.add(C[j].mul(s[i - j]))
    if (d.isZero()) { m++; continue }
    const T = C, k = d.div(b), N = Array.from({ length: Math.max(C.length, B.length + m) }, (_, j) => (C[j] ?? Q0).sub(j >= m ? k.mul(B[j - m] ?? Q0) : Q0))
    if (2 * L <= i) { L = i + 1 - L; B = T; b = d; m = 1 } else m++
    C = N
  }
  return Array.from({ length: L + 1 }, (_, j) => C[j] ?? Q0)
}
/** The terms that follow from a rule with constant coefficients. */
function extend(rule: Q[], start: Q[], count: number): Q[] { const s = start.slice(0, count), L = rule.length - 1; while (s.length < count) { let v = Q0; for (let j = 1; j <= L; j++) if (!rule[j].isZero()) v = v.sub(rule[j].mul(s[s.length - j])); s.push(v) } return s }

interface Closed { e: Expr | null; /** Characteristic polynomial in factors, as LaTeX. */ chars: string; why?: string; complex?: boolean; growth?: string }
/** The formula for s(first), s(first+1), ... under a rule with constant coefficients. All steps are exact. */
export function closed(rule: Q[], s: Q[], first: number): Closed {
  const A = [...rule].reverse(), f = factorQ(A).factors, tex = (p: P) => toLatex(poly(p, 'r')), chars = f.map(q => (f.length === 1 && q.k === 1 ? tex(q.f) : `${q.f.length === 2 && q.f[0].isZero() ? tex(q.f) : `\\left(${tex(q.f)}\\right)`}${q.k > 1 ? `^{${q.k}}` : ''}`)).join('')
  if (f.some(q => q.f.length > 3)) return { e: null, chars, why: `The characteristic equation has a factor of degree ${Math.max(...f.map(q => q.f.length)) - 1}, so its roots have no short formula.` }
  if (f.some(q => q.f.length === 2 && q.f[0].isZero())) return { e: null, chars, why: 'The rule starts late, so one formula cannot give the first terms.' }
  const m = A.length - 1, basis: { at: Q[]; e: (u: Q, w: Q) => Expr | null; two?: boolean }[] = []; let complex = false
  for (const { f: p, k } of f) {
    if (p.length === 2) { const r = p[0].neg().div(p[1]); for (let j = 0; j < k; j++) basis.push({ at: Array.from({ length: m }, (_, i) => Q.of(i).pow(j).mul(r.pow(i))), e: u => (u.isZero() ? null : mul_(num(u), pow_(n_, j), pow_(num(r), n_))) }); continue }
    // A pair of roots h ± g√D gives two sequences of fractions: the sum of their powers, and their difference times √D
    const [c, b, a] = p, t = b.neg().div(a), v = c.div(a), D = t.mul(t).sub(Q.of(4).mul(v)), sums = [Q.of(2), t], diffs = [Q0, D]
    for (let i = 2; i < m; i++) { sums.push(t.mul(sums[i - 1]).sub(v.mul(sums[i - 2]))); diffs.push(t.mul(diffs[i - 1]).sub(v.mul(diffs[i - 2]))) }
    const root = pow_(num(D.abs()), num(1, 2)), half = num(1, 2), up = D.sign() > 0
    if (!up) complex = true
    const s1 = simplify(expand(mul_(half, add_(num(t), root)))), s2 = simplify(expand(mul_(half, sub_(num(t), root)))), rho = pow_(num(v), num(1, 2)), th = simplify({ k: 'fn', name: 'acos', a: [simplify(mul_(half, num(t), pow_(rho, -1)))] }), turn = (g: string): Expr => ({ k: 'fn', name: g, a: [mul_(n_, th)] })
    for (let j = 0; j < k; j++) {
      const w = (q: Q[]) => Array.from({ length: m }, (_, i) => Q.of(i).pow(j).mul(q[i]))
      basis.push({ at: w(sums), two: up, e: (u, w) => (up ? mul_(pow_(n_, j), add_(mul_(simplify(add_(num(u), mul_(num(w), root))), pow_(s1, n_)), mul_(simplify(sub_(num(u), mul_(num(w), root))), pow_(s2, n_)))) : u.isZero() ? null : mul_(num(u.mul(Q.of(2))), pow_(n_, j), pow_(rho, n_), turn('cos'))) })
      basis.push({ at: w(diffs), e: u => (up || u.isZero() ? null : mul_(num(u.mul(Q.of(-2))), root, pow_(n_, j), pow_(rho, n_), turn('sin'))) })
    }
  }
  const u = exactSolve(Array.from({ length: m }, (_, i) => basis.map(b => b.at[i])), s.slice(0, m)); if (!u) return { e: null, chars, why: 'No formula was found.' }
  const parts = basis.map((b, i) => (b.two && u[i].isZero() && u[i + 1].isZero() ? null : b.e(u[i], u[i + 1] ?? Q0))).filter(x => !!x), raw = parts.length ? { k: 'add' as const, a: [num(0), ...parts] } : num(0)
  let e = simplify(first ? subst(raw, new Map([['n', { k: 'add', a: [n_, num(-first)] } as Expr]])) : raw)
  // Polynomials read better in factors, and the rest multiplied out
  if (f.every(q => q.f.length === 2)) { const x = quiet(() => simplify(expand(e))), y = x && toPoly(x, 'n'); if (x) e = x; const q = y && qPoly(y); if (q && q.length > 2) { const g = factorQ(q); e = { k: 'mul', a: [num(g.c), ...g.factors.map(t => (t.k > 1 ? { k: 'pow', b: poly(t.f, 'n'), e: num(t.k) } as Expr : poly(t.f, 'n')))] }; if (g.c.isOne() && e.k === 'mul') e = e.a.length === 2 ? e.a[1] : { k: 'mul', a: e.a.slice(1) } } }
  // The formula has to give the terms again
  for (let i = 0; i < Math.min(s.length, m + 3); i++) { const z = quiet(() => approx(simplify(subst(e, new Map([['n', num(first + i)]]))), 30)), t = quiet(() => approx(num(s[i]), 30)); if (!z || !t || z.sub(t).abs().gt(t.abs().times(1e-15).plus(1e-15))) return { e: null, chars, why: 'No short formula was found.' } }
  return { e, chars, complex }
}
/** Top and bottom of the generating function, from the rule and the first terms. */
export function generating(rule: Q[], s: Q[]): [P, P] {
  const L = rule.length - 1, top: P = Array.from({ length: Math.max(1, L) }, (_, i) => { let v = Q0; for (let j = 0; j <= i; j++) v = v.add((rule[j] ?? Q0).mul(s[i - j] ?? Q0)); return v }); while (top.length > 1 && top[top.length - 1].isZero()) top.pop()
  const bottom: P = [...rule]; while (bottom.length > 1 && bottom[bottom.length - 1].isZero()) bottom.pop()
  if (zero(top)) return [[Q0], [Q1]]
  const g = pGcd(top, bottom), a = pDivMod(top, g)[0], b = pDivMod(bottom, g)[0], [q, c] = primitive(b), flip = q[0].sign() < 0 ? Q.of(-1) : Q1
  return [a.map(x => x.div(c).mul(flip)), q.map(x => x.mul(flip))]
}
/** A polynomial as LaTeX with the lowest power first, as generating functions are written. */
const rising = (p: P, x = 'x') => p.map((c, i) => [c, i] as const).filter(q => !q[0].isZero()).map(([c, i], k) => `${c.sign() < 0 ? '-' : k ? '+' : ''}${i && c.abs().isOne() ? '' : fracTex(c.abs())}${i ? (i > 1 ? `${x}^{${i}}` : x) : ''}`).join('') || '0'
const gfTex = ([p, q]: [P, P], shift = 0): string => { const t = shift ? `x${shift === 1 ? '' : `^{${shift}}`}\\cdot ` : ''; return q.length === 1 ? t + rising(p.map(x => x.div(q[0]))) : `${t}\\frac{${rising(p)}}{${factorQ(q).factors.length > 1 || factorQ(q).factors[0].k > 1 ? neat(q) : rising(q)}}` }
/** The factors of a bottom, each written as 1 - r x. */
function neat(q: P): string { const f = factorQ(q).factors; let c = q[0]; const out = f.map(t => { const [w] = primitive(t.f), h = w[0].sign() < 0 ? w.map(x => x.neg()) : w; c = c.div(h[0].pow(t.k)); return `\\left(${rising(h)}\\right)${t.k > 1 ? `^{${t.k}}` : ''}` }).join(''); return (c.isOne() ? '' : fracTex(c)) + out }
const ruleTex = (rule: Q[], l = 'a') => { const t = rule.slice(1).map((c, i) => [c.neg(), i + 1] as const).filter(q => !q[0].isZero()); return `${l}_n=${t.map(([c, i], k) => `${c.sign() < 0 ? '-' : k ? '+' : ''}${c.abs().isOne() ? '' : fracTex(c.abs())}${l}_{n-${i}}`).join('') || '0'}` }
const shown = (q: Q) => (q.d === 1n ? big(q.n) : `${big(q.n)}/${big(q.d)}`)
/** A chart of the terms, on a logarithmic scale when they grow fast. */
function growth(s: number[], first: number, out: NumAnswer) { const p = s.map((y, i) => [first + i, y] as [number, number]).filter(q => Number.isFinite(q[1])), a = p.map(q => Math.abs(q[1])).filter(Boolean), log = a.length > 3 && Math.max(...a) / Math.min(...a) > 1e4 && p.every(q => q[1] >= 0); if (p.length > 2) out.plots.push({ title: 'The terms', xLabel: 'n', yLabel: 'a(n)', logY: log, whole: p.length < 14, series: [{ name: 'a(n)', look: 'main', dots: p.length < 80, points: log ? p.filter(q => q[1] > 0) : p }] }) }

/** g(n) as a sum of polynomials times powers, such as 3n·2ⁿ + 1. Null when it has another form. */
export function powersIn(g: Expr): { r: Q; deg: number }[] | null {
  const e = simplify(expand(g)), out: { r: Q; deg: number }[] = []
  for (const t of e.k === 'add' ? e.a : [e]) {
    let r = Q1, deg = 0
    for (const f of t.k === 'mul' ? t.a : [t]) {
      if (isNum(f)) continue
      if (f.k === 'sym' && f.name === 'n') { deg++; continue }
      if (f.k !== 'pow') return null
      if (f.b.k === 'sym' && f.b.name === 'n' && isInt(f.e) && f.e.v.n > 0n) { deg += Number(f.e.v.n); continue }
      const x = isNum(f.b) ? qPoly(toPoly(f.e, 'n')) : null, k = x && x.length === 2 && x[1].isInt() && x[0].isInt() ? Number(x[1].n) : null
      if (k === null || !isNum(f.b) || Math.abs(k) > 50) return null
      r = r.mul(f.b.v.pow(k))
    }
    if (deg > 12) return null
    out.push({ r, deg })
  }
  return out
}

export const RECURS = [
  { id: 'rule', name: 'From a rule', about: 'Works out the terms from a rule and the first values. Finds a formula and the generating function where they exist.' },
  { id: 'terms', name: 'From the first terms', about: 'Finds the shortest rule with constant coefficients that gives all the terms, such as 2, 5, 13, 35, 97.' },
]
export function solveRecurrence(r: Reader): NumAnswer { return r.q.method === 'terms' ? fromTerms(r, r.whole('first', 'the first n', -1000, 100000)) : fromRule(r) }
export function readTerms(r: Reader, k = 'list'): Q[] {
  const t = split(r.text(k)); if (t.length < 2) throw new MathError('Enter at least two terms, such as 1, 1, 2, 3, 5, 8', 'syntax'); if (t.length > 200) throw new MathError('Use at most 200 terms', 'limit')
  return t.map(x => { const v = simplify(resolve(readInput(x, r.scope), r.scope)); if (!isNum(v)) throw new MathError('The terms must be whole numbers or fractions'); return v.v })
}
function fromTerms(r: Reader, first: number): NumAnswer {
  const s = readTerms(r), out = blank(`${s.slice(0, 12).map(fracTex).join(',\\,')}${s.length > 12 ? ',\\ldots' : ''}`), rule = shortest(s), L = rule.length - 1
  growth(s.map(q => q.toNumber()), first, out)
  // As many terms as unknowns fit any rule, so only spare terms say something
  if (2 * L >= s.length) { out.ok = false; out.answer = '\\text{No simple rule found}'; out.say = `No rule with at most ${Math.floor((s.length - 1) / 2)} earlier terms gives this list. More terms, or another kind of rule, can help.`; out.tables.push(table('Terms', ['n', 'a(n)'], s.map((q, i) => [String(first + i), shown(q)]))); return out }
  const c = closed(rule, s, first), next = extend(rule, s, s.length + 10), gf = generating(rule, s)
  out.answer = c.e ? `a_n=${toLatex(c.e)}` : L ? ruleTex(rule) : 'a_n=0'; out.store = c.e && !c.complex ? toText(c.e) : ''; out.say = `The next terms would be ${next.slice(s.length, s.length + 5).map(shown).join(', ')}.${c.why ? ` ${c.why}` : ''}`
  out.proof = { level: 'found', tag: 'Observed', text: `The rule fits all ${s.length} terms, and ${s.length - 2 * L} of them were not needed to find it. A list of terms can never prove how it goes on.` }
  if (L) out.facts.push({ name: 'Rule', value: '', tex: ruleTex(rule) }, { name: 'Characteristic equation', value: '', tex: `${c.chars}=0` }); out.facts.push({ name: 'Generating function', value: '', tex: `\\sum_{n\\ge ${first}}a_nx^n=${gfTex(gf, first)}` })
  out.tables.push(table('Terms', ['n', 'a(n)', 'Source'], next.map((q, i) => [String(first + i), shown(q), i < s.length ? 'given' : 'expected']))); return out
}
function fromRule(r: Reader): NumAnswer {
  const src = r.text('f'), first = r.whole('first', 'the first n', -1000, 100000), count = r.whole('n', 'the number of terms', 1, 1000); if (!src) throw new MathError('Enter a rule, such as a(n) = 5a(n-1) - 6a(n-2)', 'syntax')
  const rule = readRule(src, 'a', false, r.scope), d = rule.depth, e = simplify(rule.e), prev = (k: number) => `a_prev${k}`, starts = r.text('starts') ? split(r.text('starts')).map(t => { const v = simplify(resolve(readInput(t, r.scope), r.scope)); if (freeSyms(v).size) throw new MathError('The first values must be numbers, such as 1, 1'); return v }) : []
  if (starts.length < d) throw new MathError(`This rule needs the first ${d === 1 ? 'value' : `${d} values`}, from a(${first}) on, such as ${Array(d).fill(1).join(', ')}`)
  const out = blank(`${rule.tex}${starts.length ? `,\\quad ${starts.slice(0, 6).map((s, i) => `a_{${first + i}}=${toLatex(s)}`).join(',\\;')}` : ''}`)
  // Constant coefficients: a(n) - c1 a(n-1) - ... = g(n)
  const cs = Array.from({ length: d }, (_, i) => simplify(expand(diff(e, prev(i + 1))))), linear = cs.every(c => !contains(c, x => x.k === 'sym' && x.name.startsWith('a_prev'))), g = linear ? simplify(expand(subst(e, new Map(cs.map((_, i) => [prev(i + 1), num(0)]))))) : null
  const constant = linear && cs.every(isNum), extra = constant && g && !(isNum(g) && g.v.isZero()) ? powersIn(g) : []
  const s: (Q | null)[] = [], values: number[] = [], texts: string[] = []; let stop = '', size = 0
  const f = compileReal(e, ['n', ...cs.map((_, i) => prev(i + 1))]), need = constant && extra ? d + new Set(extra.map(q => String(q.r))).size * (Math.max(0, ...extra.map(q => q.deg)) + 1) + 4 : 0
  for (let i = 0; i < Math.max(count, need, 24); i++) {
    let v: Q | null = null, x: Expr | null = null
    if (i < starts.length) x = starts[i]
    else if (d === 0 || Array.from({ length: d }, (_, k) => s[i - k - 1]).every(Boolean)) x = quiet(() => simplify(subst(e, new Map<string, Expr>([['n', num(first + i)], ...cs.map((_, k): [string, Expr] => [prev(k + 1), num(s[i - k - 1]!)])]))))
    if (x && isNum(x)) v = x.v
    const y = v ? v.toNumber() : x ? quiet(() => approx(x, 18).re.toNumber()) ?? NaN : f(first + i, ...cs.map((_, k) => values[i - k - 1]))
    if (v && (size = v.n.toString(16).length) > 20000) v = null
    if (!v && !Number.isFinite(y)) { if (!i) throw new MathError(`a(${first}) is not a number. Start with another n.`); stop = v === null && size > 20000 ? `The terms get more than 20,000 digits after n = ${first + i - 1}, so the list stops there.` : `a(${first + i}) is not a number or is too large, so the list stops there.`; break }
    s.push(v); values.push(y); texts.push(v ? shown(v) : String(+y.toPrecision(12)))
  }
  const exact = s.every(Boolean), t = s as Q[]
  let done: Closed | null = null, proof: Proof | null = null, all: Q[] | null = null
  if (constant && exact && extra) {
    const forced = [...new Map(extra.map(q => [String(q.r), q.r])).values()].map(q => ({ r: q, k: Math.max(...extra.filter(w => w.r.eq(q)).map(w => w.deg)) + 1 }))
    let A: Q[] = [Q1, ...cs.map(c => (c as Extract<Expr, { k: 'num' }>).v.neg())]; for (const w of forced) for (let i = 0; i < w.k; i++) A = pMul(A, [Q1, w.r.neg()])
    while (A.length < 1 + d + forced.reduce((a, w) => a + w.k, 0)) A.push(Q0)
    // Extra first values can break the rule, so the formula starts where the rule holds
    const from = Math.max(0, starts.length - d); if (starts.length <= d || extend(A, t.slice(0, A.length - 1), t.length).every((q, i) => q.eq(t[i]))) { all = A; done = closed(A, t, first); void from
      out.facts.push({ name: 'Characteristic equation', value: '', tex: `${d ? closed([Q1, ...cs.map(c => (c as Extract<Expr, { k: 'num' }>).v.neg())], t, first).chars : '1'}=0` })
      if (forced.length) out.notes.push(`The part without a(n), ${toText(g!).replace(/\*/g, '·')}, adds the ${forced.length === 1 ? 'root' : 'roots'} ${forced.map(w => `${w.r}${w.k > 1 ? ` (${w.k} times)` : ''}`).join(', ')} to those of the characteristic equation.`)
      out.facts.push({ name: 'Generating function', value: '', tex: `\\sum_{n\\ge ${first}}a_nx^n=${gfTex(generating(A, t), first)}` }); if (done.e) proof = { level: 'proved', text: 'The formula satisfies the rule and has the same first values, so it gives every term.' } }
  } else if (exact && d === 1 && starts.length === 1 && linear && isNum(g!) && g.v.isZero()) done = product(cs[0], t[0], first)
  else if (exact && d === 1 && starts.length === 1 && !linear) done = tower(e, prev(1), t[0], first)
  if (done?.e && !proof) { const ok = t.slice(0, 12).every((q, i) => { const z = quiet(() => simplify(sub_(subst(done!.e!, new Map([['n', num(first + i)]])), num(q)))); return z && isZeroExpr(z) }); if (ok) proof = { level: 'proved', text: 'By induction: the first value fits, and each step multiplies by the same as the rule.' }; else done = null }
  if (!done?.e && !all && exact && t.length > 8) { const b = shortest(t.slice(0, 40)), L = b.length - 1, k = Math.min(40, t.length); if (2 * L + 4 <= k && L) { const c = closed(b, t, first); done = c; proof = { level: 'found', tag: 'Observed', text: `The first ${k} terms also follow the simpler rule below. This is an observation, not a proof.` }; out.facts.push({ name: 'Simpler rule', value: '', tex: ruleTex(b) }) } }
  const last = Math.min(count, s.length) - 1
  if (done?.e) { out.answer = `a_n=${toLatex(done.e)}`; out.store = done.complex ? '' : toText(done.e); if (proof) out.proof = proof } else { const v = s[last]; out.answer = `a_{${first + last}}=${v ? fracTex(v) : texts[last].replace(/e\+?(-?\d+)$/, '\\times 10^{$1}')}`; out.store = v ? v.toString() : ''; if (proof && proof.level === 'found') out.proof = proof }
  out.say = done?.e ? `The formula gives every term directly. For example, a(${first + last}) = ${texts[last]}.` : done?.why ?? (constant || linear ? 'No short formula was found, so here are the terms.' : 'The rule is not linear, and no short formula was found, so here are the terms.')
  if (stop && count > s.length) out.warnings.push(stop); if (!exact) out.notes.push('Some terms are decimals here, because they are not fractions or are too long.')
  growth(values.slice(0, count), first, out); const ratio = values.length > 12 ? values[values.length - 1] / values[values.length - 2] : NaN; if (Number.isFinite(ratio) && Math.abs(ratio) > 1.0001 && constant && !done?.complex) out.facts.push({ name: 'Each term grows by about', value: ratio, digits: 8, tip: 'The last term here divided by the one before it' })
  out.tables.push(table('Terms', ['n', 'a(n)'], texts.slice(0, count).map((x, i) => [String(first + i), x]))); return out
}
/** a(n) = p(n) a(n-1), where p has whole roots: factorials and powers. */
function product(p: Expr, s: Q, first: number): Closed | null {
  const [a, b] = numDen(p), A = qPoly(toPoly(simplify(expand(a)), 'n')), B = qPoly(toPoly(simplify(expand(b)), 'n')); if (!A || !B || zero(A)) return null
  const f = factorQ(A), g = factorQ(B), parts: Expr[] = [num(s), pow_(num(f.c.div(g.c)), sub_(n_, num(first)))], fac = (x: Expr): Expr => ({ k: 'fn', name: 'factorial', a: [x] })
  for (const [l, sign] of [[f.factors, 1], [g.factors, -1]] as const) for (const q of l) {
    if (q.f.length !== 2) return null
    const t = q.f[0].div(q.f[1]), c = q.f[1]; if (!t.isInt() || first + Number(t.n) < 0) return null
    parts.push(pow_(num(c), mul_(num(sign * q.k), sub_(n_, num(first)))), pow_(div_(fac(add_(n_, num(t))), num(fact(first + Number(t.n)))), sign * q.k))
  }
  return { e: simplify(mul_(...parts)), chars: '' }
}
/** a(n) = c a(n-1)^k. */
function tower(e: Expr, p: string, s: Q, first: number): Closed | null {
  const f = e.k === 'mul' ? [...e.a] : [e]; let c = Q1, k = 0
  for (const x of f) { if (isNum(x)) c = c.mul(x.v); else if (x.k === 'pow' && x.b.k === 'sym' && x.b.name === p && intOf(x.e) !== null) k = intOf(x.e)!; else return null }
  if (k < 2 || s.isZero()) return null
  const m = simplify(sub_(n_, num(first))), kn = pow_(num(k), m); return { e: simplify(mul_(c.isOne() ? ONE : pow_(num(c), div_(sub_(kn, ONE), num(k - 1))), pow_(num(s), kn))), chars: '' }
}

export const GENS = [
  { id: 'ogf', name: 'Ordinary: numbers from a function', about: 'The number in front of xⁿ in the power series of f. Ordinary generating functions count choices without order.' },
  { id: 'egf', name: 'Exponential: numbers from a function', about: 'The number in front of xⁿ/n!. Exponential generating functions count arrangements.' },
  { id: 'terms', name: 'Function from the first terms', about: 'Finds a fraction whose power series has these terms.' },
]
export function solveGenerating(r: Reader): NumAnswer {
  const id = r.q.method
  if (id === 'terms') {
    const out = fromTerms(r, 0), s = readTerms(r), g = out.facts.find(f => f.name === 'Generating function'), e = shortest(s.map((q, i) => q.div(new Q(fact(i))))), L = e.length - 1
    if (g?.tex) { out.facts = out.facts.filter(f => f !== g); if (out.answer.startsWith('a_n')) out.facts.unshift({ name: 'Formula', value: '', tex: out.answer }); out.answer = g.tex; out.store = (([p, q]) => toText({ k: 'div', n: poly(p), d: poly(q) }))(generating(shortest(s), s)) }
    if (2 * L + 2 <= s.length) { const w = `\\sum_{n\\ge 0}a_n\\frac{x^n}{n!}=${gfTex(generating(e, s.map((q, i) => q.div(new Q(fact(i))))))}`; if (!g) { out.ok = true; out.answer = w; out.store = ''; out.say = 'No ordinary generating function was found, but the exponential one is a simple fraction.'; out.proof = { level: 'found', tag: 'Observed', text: `It fits all ${s.length} terms. A list of terms can never prove how it goes on.` } } else out.facts.push({ name: 'Exponential generating function', value: '', tex: w }) }
    return out
  }
  const count = r.whole('n', 'the number of terms', 1, 300), f = r.one('f', 'a function of x, such as 1/(1 - x - x^2)'), v = f.v, [a, b] = numDen(f.e), P = qPoly(quiet(() => toPoly(simplify(expand(a)), v))), B = qPoly(quiet(() => toPoly(simplify(expand(b)), v))), out = blank(`${id === 'egf' ? `\\sum_{n\\ge 0}a_n\\frac{${v}^n}{n!}` : `\\sum_{n\\ge 0}a_n${v}^n`}=${f.latex}`)
  let c: Q[], more = false
  if (P && B) { if (B[0].isZero()) throw new MathError('This function has no value at 0, so it has no power series there'); c = []; for (let i = 0; i < Math.max(count, B.length + P.length + 6); i++) { let q = P[i] ?? Q0; for (let j = 1; j < B.length && j <= i; j++) q = q.sub(B[j].mul(c[i - j])); c.push(q.div(B[0])) } }
  else {
    const most = Math.min(count, 40), t = seriesOf(f.e, v, num(0), most - 1).terms; more = count > most; c = Array<Q>(most).fill(Q0)
    for (const q of t) { const k = intOf(q.e); if (k === null || k < 0) throw new MathError('This function has no power series at 0'); if (!isNum(q.c)) throw new MathError('The numbers of this series are not fractions, so it does not count anything'); if (k < most) c[k] = q.c.v }
  }
  const s = id === 'egf' ? c.map((q, i) => q.mul(new Q(fact(i)))) : c, few = s.slice(0, Math.min(count, s.length)), show = few.slice(0, 14)
  out.answer = `a_n:\\;${show.map(fracTex).join(',\\,')}${few.length > 14 || count < 14 ? ',\\,\\ldots' : ',\\,\\ldots'}`; out.store = `{${few.join(', ')}}`; out.say = few.every(q => q.isInt()) ? (id === 'egf' ? 'Each number is n! times the coefficient of the power series.' : 'Each number is a coefficient of the power series.') : 'Some coefficients are fractions, so they do not count things directly.'
  out.proof = { level: 'proved', text: P && B ? 'Exact division of power series.' : 'Exact terms of the power series.' }
  if (P && B && id === 'ogf') { const q = B.map(x => x.div(B[0])), from = Math.max(0, P.length - B.length + 1); if (q.length > 1) { const z = closed(q, s.slice(from), from); out.facts.push({ name: `Rule, from n = ${Math.max(P.length, B.length - 1)}`, value: '', tex: ruleTex(q) }); if (z.e) out.facts.push({ name: from ? `Formula, from n = ${from}` : 'Formula', value: '', tex: `a_n=${toLatex(z.e)}` }); else if (z.why) out.notes.push(z.why) } }
  else { const q = shortest(s), L = q.length - 1; if (L && 2 * L + 4 <= s.length) { const z = closed(q, s, 0); if (z.e) { out.facts.push({ name: 'Formula that fits', value: '', tex: `a_n=${toLatex(z.e)}` }); out.notes.push(`The formula fits the ${s.length} terms that were worked out. This is an observation, not a proof.`) } } }
  if (more) out.warnings.push('Only the first 40 terms are worked out for a function of this kind.')
  growth(few.map(q => q.toNumber()), 0, out); out.tables.push(table('Terms', ['n', id === 'egf' ? 'a(n)' : 'a(n), the coefficient', ...(id === 'egf' ? ['Coefficient'] : [])], few.map((q, i) => [String(i), shown(q), ...(id === 'egf' ? [shown(c[i])] : [])]))); return out
}

export const DIVIDES = [{ id: 'master', name: 'Master theorem', about: 'For algorithms that split a problem into a parts of size n/b and spend f(n) on the rest, such as merge sort.' }]
export function solveDivide(r: Reader): NumAnswer {
  const a = r.whole('a', 'the number of parts', 1, 1000000), b = r.whole('b', 'the divisor of the size', 2, 1000000), raw = r.expr('f', 'the work outside the parts, such as n or n^2 log(n)'), e = simplify(raw)
  let c = 1, k = Q0, p = Q0
  for (const x of e.k === 'mul' ? e.a : [e]) {
    if (!has(x, 'n')) { c *= r.constant(x, 'the factor'); continue }
    const [y, q] = x.k === 'pow' ? [x.b, x.e] : [x, ONE]; if (!isNum(q)) throw new MathError('Use a power of n, with or without a power of log(n), such as n^2 log(n)')
    if (y.k === 'sym') k = k.add(q.v); else if (y.k === 'fn' && (y.name === 'log' || y.name === 'ln') && y.a[0].k === 'sym') p = p.add(q.v); else throw new MathError('Use a power of n, with or without a power of log(n), such as n^2 log(n)')
  }
  if (!(c > 0)) throw new MathError('The work must be above 0'); if (k.d > 1000n || k.abs().toNumber() > 100) throw new MathError('This exponent is too large', 'limit')
  // a against b^k, compared with whole numbers only
  const lhs = BigInt(a) ** k.d * (k.n < 0n ? BigInt(b) ** -k.n : 1n), rhs = k.n > 0n ? BigInt(b) ** k.n : 1n, cmp = lhs > rhs ? 1 : lhs < rhs ? -1 : 0, exact = cmp === 0 ? k : (() => { const x = Math.log(a) / Math.log(b), f = Math.round(x * 12); return BigInt(a) ** 12n === BigInt(b) ** BigInt(f) ? new Q(BigInt(f), 12n) : null })()
  const crit = Math.log(a) / Math.log(b), pow = (q: Q | null, t = `\\log_{${b}}${a}`) => (q ? (q.isZero() ? '' : q.isOne() ? 'n' : `n^{${q}}`) : `n^{${t}}`), logs = (q: Q) => (q.isZero() ? '' : q.isOne() ? '\\log n' : `(\\log n)^{${q}}`), join = (...t: string[]) => t.filter(Boolean).join('\\,') || '1'
  const up = p.add(Q1), T = cmp > 0 ? join(pow(exact)) : cmp < 0 ? join(pow(k), logs(p)) : p.cmp(Q.of(-1)) > 0 ? join(pow(k), logs(up)) : p.eq(Q.of(-1)) ? join(pow(k), '\\log\\log n') : join(pow(k)), why = cmp > 0 ? 'The number of parts grows faster than the work in them shrinks, so the lowest level of the tree costs the most.' : cmp < 0 ? 'The first step costs the most, and the levels below add only a constant factor.' : p.cmp(Q.of(-1)) > 0 ? 'Every level of the tree costs about the same, so the number of levels, log n, is a factor.' : 'The levels get cheaper so slowly that the sum keeps only a small extra factor.'
  const out = blank(`T(n)=${a > 1 ? a : ''}T\\!\\left(\\frac{n}{${b}}\\right)+${toLatex(raw)}`); out.answer = `T(n)=\\Theta\\!\\left(${T}\\right)`; out.say = `${why}`; out.proof = { level: 'proved', text: `The master theorem, case ${cmp > 0 ? 1 : cmp ? 3 : 2}. The exponent ${k} of the work ${cmp > 0 ? 'is below' : cmp ? 'is above' : 'equals'} the logarithm of ${a} to base ${b}${exact ? cmp ? `, which is ${exact}` : '' : `, which is about ${crit.toFixed(4)}`}.` }
  out.facts.push({ name: 'Critical exponent', value: crit, digits: 8, tip: 'The logarithm of the number of parts, with the divisor as its base' }, { name: 'Exponent of the work', value: k.toString() })
  const g = (x: number) => c * x ** k.toNumber() * (p.isZero() ? 1 : Math.max(0, Math.log(x)) ** p.toNumber()), H = Math.max(2, Math.min(12, Math.floor(Math.log(1e9) / Math.log(b)))), N = b ** Math.min(H, 8), rows: string[][] = []; let sum = 0
  for (let i = 0; b ** i < N * 1.0001; i++) { const m = N / b ** i, w = a ** i * (m <= 1 ? 1 : g(m)); if (Number.isFinite(w)) sum += w; rows.push([String(i), a ** i < 1e15 ? big(BigInt(a) ** BigInt(i)) : (a ** i).toExponential(3), big(BigInt(Math.round(m))), Number.isFinite(w) ? String(+w.toPrecision(7)) : '']) }
  out.tables.push(table(`Levels of the recursion tree for n = ${big(BigInt(N))}, with T(1) = 1`, ['Level', 'Parts', 'Size of each', 'Work on the level'], rows)); out.facts.push({ name: `T(${big(BigInt(N))}) with T(1) = 1`, value: sum, digits: 8 }); out.diagram = tree(Math.min(a, 4), a, b); return out
}
/** The first levels of a recursion tree. */
function tree(w: number, a: number, b: number): Diagram {
  const depth = w === 1 ? 4 : w === 2 ? 4 : 3, nodes: Diagram['nodes'] = [], edges: Diagram['edges'] = [], last = w ** (depth - 1)
  for (let d = 0, base = 0; d < depth; d++) { const k = w ** d; for (let i = 0; i < k; i++) { nodes.push({ name: d ? `n/${b ** d}` : 'n', x: ((i + 0.5) * last) / k, y: d * 1.5, look: d ? undefined : 'main' }); if (d) edges.push({ from: base - k / w + Math.floor(i / w), to: base + i }) } base += k }
  return { title: 'Recursion tree', nodes, edges, note: a > 4 ? `Only 4 of the ${a} parts of each call are drawn.` : `Each call makes ${a} ${a === 1 ? 'call' : 'calls'} with n divided by ${b}.` }
}

export const INDUCTS = [
  { id: 'sum', name: 'Formula for a sum', about: 'Checks f(a) + … + f(n) = F(n) for all n by induction. Leave F(n) empty to look for a formula.' }, { id: 'divides', name: 'Always divisible', about: 'Shows that f(n) is divisible by d for every n, or finds an n where it is not.' },
  { id: 'check', name: 'Test a statement', about: 'Tries an equation or an inequality with n for many whole numbers. A test finds mistakes, but it proves nothing.' },
]
/** The same expression with every power c^n and every factorial written with one letter each, so that a difference of zero is a proof. */
function rigid(e: Expr): Expr | null {
  const P = new Map<bigint, Expr>(), go = (x: Expr): Expr => {
    if (x.k === 'num' || x.k === 'sym') return x
    if (x.k === 'pow' && isInt(x.e)) return pow_(go(x.b), x.e)
    if (x.k === 'pow' && isNum(x.b) && !x.b.v.isZero()) {
      const q = qPoly(toPoly(simplify(expand(x.e)), 'n')); if (!q || q.length > 2 || !q[0].isInt() || !(q[1] ?? Q0).isInt()) throw new MathError('no')
      const k = Number((q[1] ?? Q0).n), b = x.b.v; let t: Expr = num(b.pow(Number(q[0].n))); if (!k) return t
      if (b.sign() < 0) { if (k % 2) t = mul_(t, sym('sg_')) }
      for (const [m, s] of [[b.abs().n, 1], [b.d, -1]] as const) for (const [p, c] of factorsOf(m)) { P.set(p, sym(`pw_${p}`)); t = mul_(t, pow_(P.get(p)!, k * c * s)) }
      return t
    }
    if (x.k === 'fn' && x.name === 'factorial') { const q = qPoly(toPoly(simplify(expand(x.a[0])), 'n')); if (!q || q.length !== 2 || !q[1].isOne() || !q[0].isInt()) throw new MathError('no'); const t = Number(q[0].n); if (Math.abs(t) > 50) throw new MathError('no'); let y: Expr = sym('fc_'); for (let i = 1; i <= t; i++) y = mul_(y, add_(n_, num(i))); for (let i = 0; i > t; i--) y = div_(y, add_(n_, num(i))); return y }
    if (x.k === 'add') return add_(...x.a.map(go)); if (x.k === 'mul') return mul_(...x.a.map(go)); throw new MathError('no')
  }
  return quiet(() => { const [a] = numDen(go(simplify(e))); let y = simplify(expand(a)); if (has(y, 'sg_')) { const c = toPoly(y, 'sg_'); if (!c) return y; const at = (o: number) => add_(num(0), ...c.filter((_, i) => i % 2 === o)); y = [at(0), at(1)].every(q => { const z = simplify(expand(q)); return isNum(z) && z.v.isZero() }) ? num(0) : y } return y })
}
const never = (e: Expr | null) => !!e && isNum(e) && e.v.isZero()
export function solveInduct(r: Reader): NumAnswer {
  const id = r.q.method, a = r.whole('from', 'the first n', -1000, 100000), at = (e: Expr, n: number) => simplify(subst(e, new Map([['n', num(n)]])))
  if (id === 'divides') {
    const raw = r.expr('f', 'a formula with n, such as n^3 - n'), e = resolve(raw, r.scope, ['n']), d = wholeOf(r, 'd', 'the divisor', 2n), out = blank(`${bigTex(d)}\\mid ${toLatex(raw)}\\quad\\text{for all }n\\ge ${a}`), left = [...freeSyms(simplify(e))].filter(v => v !== 'n'); if (left.length) throw new MathError(`${left.join(', ')} has no value. Use the letter n.`)
    const val = (n: number) => valueMod(subst(e, new Map([['n', num(n)]])), d, r)
    // Powers of n repeat after d steps, and powers with n above after λ(d) steps, once they have started to repeat
    let powers = false, plain = true, most = 1; const look = (x: Expr): void => { if (x.k === 'num') { if (!x.v.isInt()) plain = false } else if (x.k === 'add' || x.k === 'mul') x.a.forEach(look); else if (x.k === 'neg') look(x.x); else if (x.k === 'pow') { if (has(x.e, 'n')) { const q = qPoly(toPoly(simplify(expand(x.e)), 'n')); if (!isInt(simplify(x.b)) || !q || q.length !== 2 || !q.every(c => c.isInt()) || q[1].sign() < 0 || q[0].add(q[1].mul(Q.of(a))).sign() < 0) plain = false; powers = true } else { look(x.b); const k = simplify(x.e); if (!isInt(k) || k.v.n < 0n) plain = false; else most = Math.max(most, Number(k.v.n)) } } else if (x.k !== 'sym') plain = false }; look(e)
    const f = factorsOf(d), head = powers ? Math.max(...f.map(q => q[1])) : 0, lam = powers ? carmichaelOf(f) : 1n, whole = plain ? (() => { let x = d, y = lam; while (y) [x, y] = [y, x % y]; return (d / x) * lam })() : null, period = whole !== null && whole + BigInt(head) <= 200000n ? Number(whole) + head : null, tries = period ?? 2000
    let bad: number | null = null; const rows: string[][] = [], value = (n: number) => { const v = at(e, n); return isNum(v) ? shown(v.v) : '' }; for (let i = 0; i < tries; i++) { const v = val(a + i); if (i < 12) rows.push([String(a + i), n12(() => value(a + i)), String(v)]); if (v) { bad = a + i; break } }
    out.tables.push(table('The first cases', ['n', 'Value', `Remainder by ${big(d)}`], rows))
    if (bad !== null) { out.ok = false; out.answer = `\\text{False: }n=${bad}\\text{ leaves the remainder }${val(bad)}`; out.say = `For n = ${bad} the value is ${n12(() => value(bad!))}, which ${big(d)} does not divide.`; out.proof = { level: 'proved', text: 'One counterexample is enough.' }; return out }
    out.answer = period !== null ? `${bigTex(d)}\\mid ${toLatex(raw)}\\quad\\text{for every }n\\ge ${a}` : `\\text{True for }n=${a},\\ldots,${a + tries - 1}`; out.say = period !== null ? 'It is true for every whole number from the start on.' : 'No counterexample was found.'
    out.proof = period !== null ? { level: 'proved', text: `The remainders repeat after ${big(whole!)} steps${head ? `, from step ${head} on` : ''}, and all ${big(BigInt(tries))} cases were checked.` } : { level: 'found', tag: 'Observed', text: `${big(BigInt(tries))} cases were checked. That is not a proof.` }; return out
  }
  if (id === 'check') {
    const raw = r.expr('s', 'a statement with n, such as 2^n > n^2'); if (raw.k !== 'rel') throw new MathError('Enter an equation or an inequality with n, such as 2^n > n^2', 'syntax')
    const l = resolve(raw.l, r.scope, ['n', 'k']), q = resolve(raw.r, r.scope, ['n', 'k']), to = r.whole('to', 'the last n', a, a + 5000), out = blank(`${toLatex(raw)}\\quad\\text{for }n\\ge ${a}`), rows: string[][] = [], bad: number[] = []; let used = 0, until = Date.now() + 12000
    for (let n = a; n <= to && Date.now() < until; n++, used++) { const x = at(l, n), y = at(q, n); if (freeSyms(x).size || freeSyms(y).size) throw new MathError('Use only the letter n, and k inside a sum'); const c = isNum(x) && isNum(y) ? x.v.cmp(y.v) : (() => { const z = sub_(x, y); if (raw.op === '=' || raw.op === '!=' ? isZeroExpr(z) : false) return 0; const w = approx(z, 25); if (!w.im.isZero()) throw new MathError(`The values are not real for n = ${n}`); return w.re.isZero() ? 0 : w.re.s })(), ok = { '=': c === 0, '!=': c !== 0, '<': c < 0, '>': c > 0, '<=': c <= 0, '>=': c >= 0 }[raw.op]; if (!ok) bad.push(n); if (rows.length < 200) rows.push([String(n), clip(x), clip(y), ok ? 'yes' : 'no']) }
    const last = a + used - 1, difference = raw.op === '=' ? rigid(sub_(l, q)) : null
    out.tables.push(table(used > 200 ? 'The first 200 cases' : 'Cases', ['n', 'Left side', 'Right side', 'True'], rows))
    if (bad.length) { const tail = bad[bad.length - 1]; out.ok = false; out.answer = `\\text{Not true for }n=${bad.slice(0, 12).join(',\\,')}${bad.length > 12 ? ',\\ldots' : ''}`; out.say = tail < last ? `It fails ${bad.length === 1 ? 'once' : `${bad.length} times`}, and holds from n = ${tail + 1} to ${last}. Try the first n = ${tail + 1}.` : `It fails for ${bad.length} of the ${used} cases.`; out.proof = { level: 'proved', text: 'One counterexample is enough to disprove it for all n.' } }
    else { out.answer = `\\text{True for }n=${a},\\ldots,${last}`; out.say = never(difference) ? 'Both sides are the same formula, so it holds for every n.' : 'No counterexample was found.'; out.proof = never(difference) ? { level: 'proved', text: 'The difference of the two sides simplifies to 0.' } : { level: 'found', tag: 'Observed', text: `${big(BigInt(used))} cases were checked. That is not a proof.` } }
    if (last < to) out.warnings.push(`The numbers get long, so the test stopped at n = ${last}.`); return out
  }
  const raw = r.expr('t', 'the term, such as k^2'), v = r.letters(raw).includes('k') ? 'k' : r.letters(raw)[0] ?? 'k', t = simplify(subst(resolve(raw, r.scope, [v]), new Map([[v, n_]]))), out = blank(`\\sum_{${v}=${a}}^{n}\\left(${toLatex(raw)}\\right)`), given = r.text('F'), rows: string[][] = []; let s: Expr = num(0); const sums: Expr[] = []
  if ([...freeSyms(t)].some(x => x !== 'n')) throw new MathError('Use one letter in the term, such as k^2')
  for (let i = 0; i < 16; i++) { s = simplify(add_(s, at(t, a + i))); sums.push(s) }
  let F: Expr | null = given ? simplify(resolve(r.expr('F', 'the formula'), r.scope, ['n'])) : null, found = ''
  if (!F) {
    const p = powersIn(t), full = p && sums.every(isNum) ? (() => { let A: Q[] = [Q1, Q.of(-1)]; const by = new Map<string, { r: Q; k: number }>(); p.forEach(q => { const h = by.get(String(q.r)); if (!h || h.k < q.deg + 1) by.set(String(q.r), { r: q.r, k: q.deg + 1 }) }); by.forEach(q => { for (let i = 0; i < q.k; i++) A = pMul(A, [Q1, q.r.neg()]) }); return A })() : null
    if (full) { const need = Math.max(20, full.length + 4), l: Q[] = []; let q = Q0; for (let i = 0; i < need; i++) { const x = at(t, a + i); if (!isNum(x)) break; q = q.add(x.v); l.push(q) } F = l.length === need ? closed(full, l, a).e : null; found = 'characteristic roots' }
    if (!F) { F = quiet(() => { const x = gosper(t); if (!x) return null; const y = simplify(sub_(subst(x, new Map([['n', add_(n_, ONE)]])), at(x, a))), z = quiet(() => simplifyFull(y)); return z && toText(z).length < toText(y).length ? z : y }); found = 'telescoping' }
    if (!F) { out.ok = false; out.answer = `\\sum_{${v}=${a}}^{n}\\left(${toLatex(raw)}\\right)=\\,?`; out.say = 'No formula was found. Here are the first sums.'; out.tables.push(table('The first sums', ['n', 'Sum'], sums.map((x, i) => [String(a + i), clip(x)]))); return out }
  }
  const f0 = at(F, a), start = isZeroExpr(sub_(f0, sums[0])), step = rigid(sub_(sub_(subst(F, new Map([['n', add_(n_, ONE)]])), F), subst(t, new Map([['n', add_(n_, ONE)]]))))
  let bad = -1; sums.forEach((x, i) => { const y = at(F!, a + i), ok = isZeroExpr(sub_(x, y)); if (!ok && bad < 0) bad = a + i; rows.push([String(a + i), clip(x), clip(y), ok ? 'yes' : 'no']) })
  out.tables.push(table('The first cases', ['n', 'Sum', 'Formula', 'Same'], rows)); const eq = `\\sum_{${v}=${a}}^{n}\\left(${toLatex(raw)}\\right)=${toLatex(F)}`
  if (bad >= 0) { out.ok = false; out.answer = `\\text{False: they differ at }n=${bad}`; out.say = `For n = ${bad} the sum is ${rows[bad - a][1]}, and the formula gives ${rows[bad - a][2]}. Empty the box F(n) to find the right formula.`; out.proof = { level: 'proved', text: 'One counterexample is enough.' }; return out }
  out.answer = eq; out.store = toText(F); const sure = start && never(step)
  out.say = sure ? `${given ? 'The formula is right' : 'Here is a formula'} for every n from ${a} on.` : 'The formula fits all cases that were tried, but the step could not be proved here.'
  out.proof = sure ? { level: 'proved', text: 'By induction, with the two steps below.' } : { level: 'found', tag: 'Observed', text: 'It was tried for 16 values of n. That is not a proof.' }
  if (sure) out.facts.push({ name: `Start: n = ${a}`, value: '', tex: `${toLatex(sums[0])}=${toLatex(f0)}` }, { name: 'Step from n to n + 1', value: '', tex: `F(n+1)-F(n)=${toLatex(simplify(subst(t, new Map([["n", add_(n_, ONE)]]))))}=f(n+1)` })
  void found; return out
}
const n12 = (f: () => string) => { const v = quiet(f) ?? ''; return v.length > 60 ? `${v.slice(0, 28)}…` : v }
const clip = (e: Expr) => (isNum(e) ? shown(e.v) : (t => (t.length > 40 ? String(+approx(e, 14).re.toNumber().toPrecision(12)) : t))(toText(e).replace(/\*/g, '·')))
/** Gosper's method: S with S(n+1) - S(n) = t(n), when the ratio t(n+1)/t(n) is a fraction of polynomials. */
export function gosper(t: Expr): Expr | null {
  const up = (e: Expr, k: number) => simplify(subst(e, new Map([['n', add_(n_, num(k))]]))), ratio = rigid2(div_(up(t, 1), t)); if (!ratio) return null
  let [a, b] = ratio, c: P = [Q1]; const shift = (p: P, h: number): P => { let out: P = [Q0], w: P = [Q1]; p.forEach(x => { out = plus(out, w.map(y => y.mul(x))); w = pMul(w, line(h, 1)) }); return trim(out) }
  for (let h = 0; h <= 60; h++) for (;;) { const g = pGcd(a, shift(b, h)); if (g.length < 2) break; a = pDivMod(a, g)[0]; b = pDivMod(b, shift(g, -h))[0]; for (let i = 1; i <= h; i++) c = pMul(c, shift(g, -i)) }
  // a(n) x(n+1) - b(n-1) x(n) = c(n), for a polynomial x
  const B = shift(b, -1), la = a.length - 1, lb = B.length - 1, tops: number[] = []
  if (la !== lb || !a[la].eq(B[lb])) tops.push(c.length - 1 - Math.max(la, lb)); else { tops.push(c.length - 1 - la + 1); const k = (B[la - 1] ?? Q0).sub(a[la - 1] ?? Q0).div(a[la]); if (k.isInt() && k.n >= 0n && k.n < 40n) tops.push(Number(k.n)) }
  const D = Math.max(...tops); if (D < 0 || D > 40) return null
  const cols = Array.from({ length: D + 1 }, (_, i) => { const x = Array.from({ length: i + 1 }, (_, j) => (j === i ? Q1 : Q0)); return plus(pMul(a, shift(x, 1)), pMul(B, x).map(q => q.neg())) }), rows = Math.max(c.length, ...cols.map(q => q.length)), x = least(cols, c, rows); if (!x) return null
  return simplify(mul_(div_(mul_(poly(B, 'n'), poly(x, 'n')), poly(c, 'n')), t))
}
const trim = (p: P): P => { while (p.length > 1 && p[p.length - 1].isZero()) p.pop(); return p }
const plus = (a: P, b: P): P => trim(Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (a[i] ?? Q0).add(b[i] ?? Q0)))
/** One solution of sum x_i cols_i = c, or null. */
function least(cols: P[], c: P, rows: number): Q[] | null {
  const m = Array.from({ length: rows }, (_, i) => [...cols.map(q => q[i] ?? Q0), c[i] ?? Q0]), n = cols.length, lead: number[] = []; let r = 0
  for (let j = 0; j < n && r < rows; j++) { const p = m.findIndex((q, i) => i >= r && !q[j].isZero()); if (p < 0) continue; [m[r], m[p]] = [m[p], m[r]]; const d = m[r][j].inv(); m[r] = m[r].map(q => q.mul(d)); for (let i = 0; i < rows; i++) if (i !== r && !m[i][j].isZero()) { const k = m[i][j]; m[i] = m[i].map((q, w) => q.sub(k.mul(m[r][w]))) } lead.push(j); r++ }
  if (m.slice(r).some(q => !q[n].isZero())) return null
  const x = Array<Q>(n).fill(Q0); lead.forEach((j, i) => { x[j] = m[i][n] }); return x
}
/** A ratio of two neighboring terms as two polynomials in n, or null. */
function rigid2(e: Expr): [P, P] | null {
  return quiet(() => {
    const go = (x: Expr): Expr => { if (x.k === 'fn' && x.name === 'factorial') { const q = qPoly(toPoly(simplify(expand(x.a[0])), 'n')); if (!q || q.length !== 2 || !q[1].isInt() || !q[0].isInt()) throw new MathError('no'); const k = Number(q[1].n), t = Number(q[0].n); if (k !== 1 || Math.abs(t) > 50) throw new MathError('no'); let y: Expr = sym('fc_'); for (let i = 1; i <= t; i++) y = mul_(y, add_(n_, num(i))); for (let i = 0; i > t; i--) y = div_(y, add_(n_, num(i))); return y } if (x.k === 'add') return add_(...x.a.map(go)); if (x.k === 'mul') return mul_(...x.a.map(go)); if (x.k === 'pow') { if (isInt(x.e)) return pow_(go(x.b), x.e); if (isNum(x.b)) { const q = qPoly(toPoly(simplify(expand(x.e)), 'n')); if (!q || q.length > 2 || !q.every(c => c.isInt())) throw new MathError('no'); return mul_(num(x.b.v.pow(Number(q[0].n))), pow_(sym(`pw_${String(x.b.v).replace('/', '_').replace('-', 'm')}`), Number((q[1] ?? Q0).n))) } throw new MathError('no') } return x }
    const [a, b] = numDen(simplify(go(simplify(e)))), A = qPoly(toPoly(simplify(expand(a)), 'n')), B = qPoly(toPoly(simplify(expand(b)), 'n')); return A && B && !zero(A) ? [A, B] : null
  })
}

