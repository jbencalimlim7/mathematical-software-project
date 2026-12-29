import { MathError } from '../errors'

/** Conditions on whole numbers that have a range each. */
export type Term = { k: 'num'; v: number } | { k: 'var'; i: number } | { k: 'add' | 'sub' | 'mul' | 'div' | 'mod' | 'max' | 'min'; a: Term; b: Term } | { k: 'neg' | 'abs'; a: Term }
export type Rule = { k: 'rel'; op: '=' | '≠' | '≤' | '<'; a: Term; b: Term } | { k: 'and' | 'or'; l: Rule[] } | { k: 'not'; x: Rule } | { k: 'diff'; l: Term[] } | { k: 'const'; v: boolean }
export interface Model { names: string[]; rules: { rule: Rule; text: string }[]; dom: number[][]; goal?: { max: boolean; t: Term } }
type Box = [number, number]
const floorDiv = (a: number, b: number) => Math.floor(a / b), modOf = (a: number, b: number) => ((a % b) + b) % b
export function valueOf(t: Term, x: number[]): number { switch (t.k) { case 'num': return t.v; case 'var': return x[t.i]; case 'neg': return -valueOf(t.a, x); case 'abs': return Math.abs(valueOf(t.a, x)) } const a = valueOf(t.a, x), b = valueOf(t.b, x); return t.k === 'add' ? a + b : t.k === 'sub' ? a - b : t.k === 'mul' ? a * b : t.k === 'max' ? Math.max(a, b) : t.k === 'min' ? Math.min(a, b) : b === 0 ? NaN : t.k === 'div' ? floorDiv(a, b) : modOf(a, b) }
export function holds(r: Rule, x: number[]): boolean { switch (r.k) { case 'const': return r.v; case 'not': return !holds(r.x, x); case 'and': return r.l.every(q => holds(q, x)); case 'or': return r.l.some(q => holds(q, x)); case 'diff': { const v = r.l.map(q => valueOf(q, x)); return new Set(v).size === v.length && !v.some(Number.isNaN) } case 'rel': { const a = valueOf(r.a, x), b = valueOf(r.b, x); return r.op === '=' ? a === b : r.op === '≠' ? a !== b && !Number.isNaN(a - b) : r.op === '≤' ? a <= b : a < b } } }
/** The smallest and the largest value that a term can have. */
function range(t: Term, D: Box[]): Box {
  switch (t.k) { case 'num': return [t.v, t.v]; case 'var': return D[t.i]; case 'neg': { const [a, b] = range(t.a, D); return [-b, -a] } case 'abs': { const [a, b] = range(t.a, D); return a >= 0 ? [a, b] : b <= 0 ? [-b, -a] : [0, Math.max(-a, b)] } }
  const [a, b] = range(t.a, D), [c, d] = range(t.b, D)
  switch (t.k) { case 'add': return [a + c, b + d]; case 'sub': return [a - d, b - c]; case 'max': return [Math.max(a, c), Math.max(b, d)]; case 'min': return [Math.min(a, c), Math.min(b, d)]; case 'mul': { const p = [a * c, a * d, b * c, b * d]; return [Math.min(...p), Math.max(...p)] }
    case 'div': { if (c <= 0 && d >= 0) { const m = Math.max(Math.abs(a), Math.abs(b)); return [-m - 1, m + 1] } const p = [floorDiv(a, c), floorDiv(a, d), floorDiv(b, c), floorDiv(b, d)]; return [Math.min(...p), Math.max(...p)] } case 'mod': { if (a === b && c === d && c !== 0) { const v = modOf(a, c); return [v, v] } if (c > 0) return a >= 0 && b < c ? [a, b] : [0, d - 1]; const m = Math.max(Math.abs(c), Math.abs(d)); return [-m, m] } }
}
/** Pushes a wanted range down into a term, so that the ranges of its letters shrink. False when nothing is left. */
function push(t: Term, lo: number, hi: number, D: Box[], ch: Set<number>): boolean {
  const [l, h] = range(t, D); lo = Math.max(lo, l); hi = Math.min(hi, h); if (lo > hi) return false
  switch (t.k) {
    case 'num': return true
    case 'var': { const b = D[t.i]; if (lo > b[0] || hi < b[1]) { D[t.i] = [lo, hi]; ch.add(t.i) } return true }
    case 'neg': return push(t.a, -hi, -lo, D, ch)
    case 'abs': { const [a, b] = range(t.a, D); return a >= 0 ? push(t.a, lo, hi, D, ch) : b <= 0 ? push(t.a, -hi, -lo, D, ch) : push(t.a, -hi, hi, D, ch) }
    case 'add': { const B = range(t.b, D); if (!push(t.a, lo - B[1], hi - B[0], D, ch)) return false; const A = range(t.a, D); return push(t.b, lo - A[1], hi - A[0], D, ch) }
    case 'sub': { const B = range(t.b, D); if (!push(t.a, lo + B[0], hi + B[1], D, ch)) return false; const A = range(t.a, D); return push(t.b, A[0] - hi, A[1] - lo, D, ch) }
    case 'max': return push(t.a, -Infinity, hi, D, ch) && push(t.b, -Infinity, hi, D, ch) && (range(t.b, D)[1] >= lo || push(t.a, lo, hi, D, ch)) && (range(t.a, D)[1] >= lo || push(t.b, lo, hi, D, ch))
    case 'min': return push(t.a, lo, Infinity, D, ch) && push(t.b, lo, Infinity, D, ch) && (range(t.b, D)[0] <= hi || push(t.a, lo, hi, D, ch)) && (range(t.a, D)[0] <= hi || push(t.b, lo, hi, D, ch))
    case 'mul': { const half = (x: Term, y: Term) => { const [c, d] = range(y, D); if (c <= 0 && d >= 0) return true; const p = [lo / c, lo / d, hi / c, hi / d]; return push(x, Math.ceil(Math.min(...p) - 1e-9), Math.floor(Math.max(...p) + 1e-9), D, ch) }; return half(t.a, t.b) && half(t.b, t.a) }
    case 'div': { const [c, d] = range(t.b, D); if (c <= 0) return true; const p = [lo * c, lo * d], q = [(hi + 1) * c - 1, (hi + 1) * d - 1]; return push(t.a, Math.min(...p), Math.max(...q), D, ch) }
    case 'mod': return true
  }
}
/** Marks of the letters of a rule. */
export function lettersOf(r: Rule, out = new Set<number>()): Set<number> { const go = (t: Term) => { if (t.k === 'var') out.add(t.i); else if (t.k !== 'num') { go(t.a); if ('b' in t) go(t.b) } }; if (r.k === 'rel') { go(r.a); go(r.b) } else if (r.k === 'diff') r.l.forEach(go); else if (r.k === 'and' || r.k === 'or') r.l.forEach(q => lettersOf(q, out)); else if (r.k === 'not') lettersOf(r.x, out); return out }
/** The opposite of a rule, with "not" only where nothing else is possible. */
export function opposite(r: Rule): Rule { switch (r.k) { case 'const': return { k: 'const', v: !r.v }; case 'not': return plainRule(r.x); case 'and': return { k: 'or', l: r.l.map(opposite) }; case 'or': return { k: 'and', l: r.l.map(opposite) }; case 'diff': return { k: 'or', l: r.l.flatMap((a, i) => r.l.slice(0, i).map((b): Rule => ({ k: 'rel', op: '=', a, b }))) }; case 'rel': return r.op === '=' ? { ...r, op: '≠' } : r.op === '≠' ? { ...r, op: '=' } : r.op === '≤' ? { k: 'rel', op: '<', a: r.b, b: r.a } : { k: 'rel', op: '≤', a: r.b, b: r.a } } }
export const plainRule = (r: Rule): Rule => (r.k === 'not' ? opposite(r.x) : r.k === 'and' || r.k === 'or' ? { ...r, l: r.l.map(plainRule) } : r)
/** True, false, or not known yet. */
function known(r: Rule, D: Box[]): boolean | null { switch (r.k) { case 'const': return r.v; case 'not': { const v = known(r.x, D); return v === null ? null : !v } case 'and': { let all = true; for (const q of r.l) { const v = known(q, D); if (v === false) return false; if (v === null) all = false } return all || null } case 'or': { let none = true; for (const q of r.l) { const v = known(q, D); if (v) return true; if (v === null) none = false } return none ? false : null } case 'diff': return null; case 'rel': { const [a, b] = range(r.a, D), [c, d] = range(r.b, D); if (r.op === '≤') return b <= c ? true : a > d ? false : null; if (r.op === '<') return b < c ? true : a >= d ? false : null; const eq = a === b && c === d && a === c ? true : b < c || a > d ? false : null; return eq === null ? null : r.op === '=' ? eq : !eq } } }
interface State { D: Box[]; /** Values that are left out inside the ranges. */ out: Set<number>[] }
export interface Search { ok: boolean | null; x: number[]; tries: number; more: number[][] }
/** Looks for values: ranges are narrowed until nothing changes, then a value is tried. */
export function solveInts(m: Model, only: number[] | null, until: number, want = 1): Search {
  const n = m.names.length, rules = m.rules.filter((_, i) => !only || only.includes(i)).map(r => plainRule(r.rule)), uses = rules.map(r => [...lettersOf(r)]), by: number[][] = Array.from({ length: n }, () => []); uses.forEach((u, k) => u.forEach(i => by[i].push(k))); let tries = 0, late = false; const more: number[][] = []
  const fit = (s: State, i: number): boolean => { let [a, b] = s.D[i]; while (a <= b && s.out[i].has(a)) a++; while (b >= a && s.out[i].has(b)) b--; s.D[i] = [a, b]; return a <= b }, drop = (s: State, i: number, v: number, ch: Set<number>): boolean => { const [a, b] = s.D[i]; if (v < a || v > b || s.out[i].has(v)) return true; s.out[i] = new Set(s.out[i]).add(v); if (v === a || v === b) { ch.add(i); return fit(s, i) } return true }
  const tight = (r: Rule, s: State, ch: Set<number>): boolean => {
    switch (r.k) {
      case 'const': return r.v; case 'not': return known(r, s.D) !== false; case 'and': return r.l.every(q => tight(q, s, ch))
      case 'or': { const open = r.l.filter(q => known(q, s.D) !== false); if (!open.length) return false; return open.length > 1 ? true : tight(open[0], s, ch) }
      case 'diff': { const fixed = new Set<number>(), free: Term[] = []; for (const t of r.l) { const [a, b] = range(t, s.D); if (a === b) { if (fixed.has(a)) return false; fixed.add(a) } else free.push(t) } for (const t of free) if (t.k === 'var') for (const v of fixed) if (!drop(s, t.i, v, ch)) return false
        const R = r.l.map(t => range(t, s.D)); for (const lo of new Set(R.map(q => q[0]))) for (const hi of new Set(R.map(q => q[1]))) if (hi >= lo && hi - lo < R.length) { const inside = R.filter(q => q[0] >= lo && q[1] <= hi).length; if (inside > hi - lo + 1) return false; if (inside === hi - lo + 1) for (let k = 0; k < R.length; k++) { const t = r.l[k]; if (R[k][0] >= lo && R[k][1] <= hi) continue; if (R[k][0] >= lo && R[k][0] <= hi && !push(t, hi + 1, Infinity, s.D, ch)) return false; if (R[k][1] >= lo && R[k][1] <= hi && !push(t, -Infinity, lo - 1, s.D, ch)) return false } }
        return true }
      case 'rel': { const D = s.D; if (r.op === '=') { const B = range(r.b, D); if (!push(r.a, B[0], B[1], D, ch)) return false; const A = range(r.a, D); return push(r.b, A[0], A[1], D, ch) }
        if (r.op === '≠') { const A = range(r.a, D), B = range(r.b, D); if (A[0] === A[1] && B[0] === B[1]) return A[0] !== B[0]; if (A[0] === A[1] && r.b.k === 'var') return drop(s, r.b.i, A[0], ch); if (B[0] === B[1] && r.a.k === 'var') return drop(s, r.a.i, B[0], ch); return true }
        const g = r.op === '<' ? 1 : 0, B = range(r.b, D); if (!push(r.a, -Infinity, B[1] - g, D, ch)) return false; const A = range(r.a, D); return push(r.b, A[0] + g, Infinity, D, ch) }
    }
  }
  const settle = (s: State, start: Iterable<number>): boolean => { const q = new Set(start); let work = 0; for (const k of q) { q.delete(k); if (!(++work & 1023) && Date.now() > until) { late = true; return false } const ch = new Set<number>(); if (!tight(rules[k], s, ch)) return false; for (const i of ch) { if (!fit(s, i)) return false; for (const j of by[i]) q.add(j) } } return true }
  const size = (s: State, i: number) => { const [a, b] = s.D[i]; let c = b - a + 1; for (const v of s.out[i]) if (v > a && v < b) c--; return c }
  let bound = Infinity, best: number[] = []; const g = m.goal
  const go = (s: State, q: Iterable<number>): boolean => {
    if (late) return false; if (!settle(s, q)) return false; if (g && best.length) { const r = range(g.t, s.D); if (g.max ? r[1] <= bound : r[0] >= bound) return false; const ch = new Set<number>(); if (!push(g.t, g.max ? bound + 1 : -Infinity, g.max ? Infinity : bound - 1, s.D, ch)) return false; if (ch.size) { for (const i of ch) if (!fit(s, i)) return false; if (!settle(s, [...ch].flatMap(i => by[i]))) return false } }
    let at = -1, small = Infinity; for (let i = 0; i < n; i++) { const z = size(s, i); if (z > 1 && (z < small || (z === small && by[i].length > by[at].length))) { small = z; at = i } }
    if (at < 0) { const x = s.D.map(d => d[0]); if (!rules.every(r => holds(r, x))) return false; if (g) { best = x; bound = valueOf(g.t, x); return false } best = best.length ? best : x; more.push(x); return more.length >= want }
    tries++; if (!(tries & 63) && Date.now() > until) { late = true; return false } const [a, b] = s.D[at], next = (D: Box, k: number[]) => { const t: State = { D: s.D.map((d, i) => (i === at ? D : d)), out: s.out.slice() }; return fit(t, at) && go(t, k) }
    if (small > 24) { const c = Math.floor((a + b) / 2); const halves: Box[] = [[a, c], [c + 1, b]]; if (g) { const [p, q] = halves.map(h => range(g.t, s.D.map((d, i) => (i === at ? h : d)))); if (g.max ? q[1] > p[1] : q[0] < p[0]) halves.reverse() } return halves.some(h => next(h, by[at])) }
    const vals: number[] = []; for (let v = a; v <= b; v++) if (!s.out[at].has(v)) vals.push(v); if (g) { const r = vals.map(v => range(g.t, s.D.map((d, i): Box => (i === at ? [v, v] : d)))), o = vals.map((_, i) => i).sort((p, q) => (g.max ? r[q][1] - r[p][1] : r[p][0] - r[q][0])); return o.some(i => next([vals[i], vals[i]], by[at])) } return vals.some(v => next([v, v], by[at]))
  }
  const s: State = { D: m.dom.map(d => [d[0], d[d.length - 1]]), out: m.dom.map(d => { const w = new Set<number>(); if (d.length < d[d.length - 1] - d[0] + 1) { const has = new Set(d); for (let v = d[0]; v <= d[d.length - 1]; v++) if (!has.has(v)) w.add(v) } return w }) }; const all = go(s, rules.map((_, k) => k)), found = best.length > 0 || (n === 0 && more.length > 0)
  return { ok: found ? (g && late ? null : true) : late ? null : false, x: best, tries, more: all || found ? more : [] }
}
/** Smallest group of rules that cannot hold together. */
export function clash(m: Model, until: number): { core: number[]; done: boolean } { let core = m.rules.map((_, i) => i), done = true; const each = Math.max(150, (until - Date.now()) / (m.rules.length + 1)); for (const i of core.slice()) { if (Date.now() > until) { done = false; break } const rest = core.filter(q => q !== i), o = solveInts({ ...m, goal: undefined }, rest, Date.now() + each); if (o.ok === false) core = rest; else if (o.ok === null) done = false } return { core, done } }

/** Reads lines such as x in 1..9, x + 2y ≤ 10, all different(x, y), x = 1 or y > 3, maximize x + y. */
export function readInts(src: string, r0: Box): Model {
  const names: string[] = [], dom: (number[] | null)[] = [], rules: Model['rules'] = [], bad = (m: string): never => { throw new MathError(m, 'syntax') }; let goal: Model['goal']
  const idx = (n: string) => { let i = names.indexOf(n); if (i < 0) { i = names.push(n) - 1; dom.push(null); if (names.length > 120) throw new MathError('Use at most 120 letters', 'limit') } return i }
  const clean = src.replace(/−/g, '-').replace(/\\(?:leq?|geq?|neq?|cdot|times)\b/g, m => ({ '\\le': '<=', '\\leq': '<=', '\\ge': '>=', '\\geq': '>=', '\\ne': '!=', '\\neq': '!=', '\\cdot': '*', '\\times': '*' })[m] ?? m).replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/≠/g, '!=').replace(/[·×]/g, '*')
  const parse = (t: string) => {
    const tok = t.match(/\d+(?:\.\d+)?|[A-Za-z_]\w*|<=>|<->|<=|>=|!=|==|=>|->|\/\/|&&|\|\||[-+*/%^()=<>,|!]/g) ?? []; if (tok.join('') !== t.replace(/\s+/g, '')) bad(`“${t.trim()}” has a sign that is not known here`); let i = 0; const low = () => (tok[i] ?? '').toLowerCase(), eat = (...s: string[]) => (s.includes(low()) ? (i++, true) : false), need = (s: string) => { if (!eat(s)) bad(`A “${s}” is missing in “${t.trim()}”`) }
    const REL = ['=', '==', '!=', '<=', '>=', '<', '>'], WORDS = ['and', 'or', 'not', 'implies', 'iff', 'mod', 'div', 'xor']
    const sum = (): Term => { let a = prod(); for (;;) { if (eat('+')) a = { k: 'add', a, b: prod() }; else if (eat('-')) a = { k: 'sub', a, b: prod() }; else return a } }
    const prod = (): Term => { let a = sign(); for (;;) { if (eat('*')) a = { k: 'mul', a, b: sign() }; else if (eat('//', 'div')) a = { k: 'div', a, b: sign() }; else if (eat('%', 'mod')) a = { k: 'mod', a, b: sign() }; else if (low() === '/') bad('Use // for the whole part of a division, or multiply both sides'); else if (/^[A-Za-z_(]/.test(low()) && !WORDS.includes(low())) a = { k: 'mul', a, b: pow() }; else return a } }
    const sign = (): Term => (eat('-') ? { k: 'neg', a: sign() } : eat('+') ? sign() : pow())
    const pow = (): Term => { const a = atom(); if (!eat('^')) return a; const n = Number(tok[i++]); if (!Number.isInteger(n) || n < 1 || n > 6) bad('Use powers from 1 to 6'); let p = a; for (let q = 1; q < n; q++) p = { k: 'mul', a: p, b: a }; return p }
    const atom = (): Term => { const s = tok[i]; if (s === undefined) return bad(`Something is missing at the end of “${t.trim()}”`); if (/^\d/.test(s)) { i++; if (!Number.isInteger(Number(s)) || Number(s) > 1e9) bad('Only whole numbers up to 1000000000 are allowed'); return { k: 'num', v: Number(s) } } if (eat('(')) { const a = sum(); need(')'); return a } if (eat('|')) { const a = sum(); need('|'); return { k: 'abs', a } } if (/^[A-Za-z_]/.test(s) && !WORDS.includes(s.toLowerCase())) { i++; if (tok[i] === '(' && /^(?:abs|max|min)$/i.test(s)) { i++; const l = [sum()]; while (eat(',')) l.push(sum()); need(')'); if (s.toLowerCase() === 'abs') return { k: 'abs', a: l[0] }; return l.reduce((a, b) => ({ k: s.toLowerCase() as 'max', a, b })) } return { k: 'var', i: idx(s) } } return bad(`“${s}” is not expected in “${t.trim()}”`) }
    const comp = (): Rule => { const l = [sum()], ops: string[] = []; while (REL.includes(low())) { ops.push(low()); i++; l.push(sum()) } if (!ops.length) bad(`“${t.trim()}” is not a condition. Use =, ≠, <, ≤, > or ≥.`); const out = ops.map((o, k): Rule => { const a = l[k], b = l[k + 1]; return o === '=' || o === '==' ? { k: 'rel', op: '=', a, b } : o === '!=' ? { k: 'rel', op: '≠', a, b } : o === '<=' ? { k: 'rel', op: '≤', a, b } : o === '<' ? { k: 'rel', op: '<', a, b } : { k: 'rel', op: o === '>=' ? '≤' : '<', a: b, b: a } }); return out.length > 1 ? { k: 'and', l: out } : out[0] }
    const unit = (): Rule => { if (eat('not', '!')) return { k: 'not', x: unit() }; if (low() === 'true' || low() === 'false') return { k: 'const', v: tok[i++].toLowerCase() === 'true' }; const save = i; if (/^all_?different$|^alldiff$|^distinct$/.test(low()) || (low() === 'all' && tok[i + 1]?.toLowerCase() === 'different')) { i += low() === 'all' ? 2 : 1; const b = eat('('); const l = [sum()]; while (eat(',')) l.push(sum()); if (b) need(')'); return { k: 'diff', l } } if (low() === '(') { try { const count = names.length; i++; const x = whole(); need(')'); if (![...REL, '+', '-', '*', '//', '%', '^'].includes(low())) return x; names.length = Math.max(count, names.length); i = save } catch { i = save } } return comp() }
    const all = (): Rule => { const l = [unit()]; while (eat('and', '&&')) l.push(unit()); return l.length > 1 ? { k: 'and', l } : l[0] }, any = (): Rule => { const l = [all()]; while (eat('or', '||')) l.push(all()); return l.length > 1 ? { k: 'or', l } : l[0] }
    const whole = (): Rule => { const a = any(); if (eat('=>', '->', 'implies')) { const b = whole(); return { k: 'or', l: [{ k: 'not', x: a }, b] } } if (eat('<=>', '<->', 'iff')) { const b = whole(); return { k: 'or', l: [{ k: 'and', l: [a, b] }, { k: 'and', l: [{ k: 'not', x: a }, { k: 'not', x: b }] }] } } return a }
    return { rule: () => { const x = whole(); if (i < tok.length) bad(`“${tok[i]}” is not expected in “${t.trim()}”`); return x }, term: () => { const x = sum(); if (i < tok.length) bad(`“${tok[i]}” is not expected in “${t.trim()}”`); return x } }
  }
  const spread = (t: string): number[] => { const out: number[] = []; for (const p of t.split(',')) { const m = /^\s*(-?\d+)\s*(?:(?:\.\.+|…|to)\s*(-?\d+))?\s*$/.exec(p); if (!m) return bad(`“${t.trim()}” is not a range. Write 1..9, or 1, 3, 5.`); const a = +m[1], b = m[2] === undefined ? a : +m[2]; if (b < a) bad(`The range ${p.trim()} is empty`); if (b - a > 1e6) throw new MathError('Use ranges with at most a million values', 'limit'); for (let v = a; v <= b; v++) out.push(v) } return [...new Set(out)].sort((a, b) => a - b) }
  for (const raw of clean.split(/\n|;/)) {
    const t = raw.replace(/#.*/, '').trim(); if (!t) continue; let m = /^(maximi[sz]e|minimi[sz]e|max|min)\b\s*:?\s*([^(].*|\(.*\).+)$/i.exec(t); if (m) { if (goal) bad('Give only one goal'); goal = { max: /^max/i.test(m[1]), t: parse(m[2]).term() }; continue }
    m = /^([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s*(?:\bin\b|∈|:|from)\s*(?:\{([^}]*)\}|(.*))$/i.exec(t); if (m) { const d = spread(m[2] ?? m[3]); for (const v of m[1].split(',')) dom[idx(v.trim())] = d; continue }
    rules.push({ rule: parse(t).rule(), text: raw.replace(/#.*/, '').trim() })
  }
  if (!names.length) bad('Give conditions on whole numbers, such as x + y = 10'); const d0 = Array.from({ length: r0[1] - r0[0] + 1 }, (_, i) => r0[0] + i); return { names, rules, dom: dom.map(d => d ?? d0), ...(goal && { goal }) }
}
