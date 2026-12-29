import { type F, readLogic, say as sayF, signs } from '../discrete/logic'
import { MathError } from '../errors'
import { type Clause, Maker } from './cdcl'

/** Lines of conditions with letters, also with at most, at least and exactly. */
export interface Lines { m: Maker; /** One group of clauses for each line, and the clauses that only explain new letters. */ groups: { text: string; clauses: Clause[] }[]; hard: Clause[]; letters: string[] }
type Card = { how: 'least' | 'most_' | 'exactly'; k: number; of: string[] }
const COUNT = /\b(at\s+most|at\s+least|exactly)\s+(\d+|one|two|three|none|zero)\s+(?:of|among)\s*(?:the\s+)?\(/i, NUM: Record<string, number> = { none: 0, zero: 0, one: 1, two: 2, three: 3 }
function parts(t: string): string[] { const out = ['']; let d = 0; for (const c of t) { if ('([{'.includes(c)) d++; if (')]}'.includes(c)) d--; if (c === ',' && !d) out.push(''); else out[out.length - 1] += c } return out.map(q => q.trim()).filter(Boolean) }
export class Encoder {
  m = new Maker(); private cards = new Map<string, Card>(); private memo = new Map<string, number>()
  read(src: string): F { let t = src; for (;;) { const c = COUNT.exec(t); if (!c) break; const from = c.index + c[0].length - 1; let d = 0, j = from; for (; j < t.length; j++) { if (t[j] === '(') d++; if (t[j] === ')' && !--d) break } if (j >= t.length) throw new MathError(`A bracket is not closed in “${src.trim()}”`, 'syntax'); const of = parts(t.slice(from + 1, j)), w = c[1].toLowerCase(), k = NUM[c[2].toLowerCase()] ?? Number(c[2]); if (!of.length) throw new MathError('Name the letters that are counted, such as at most 1 of (a, b, c)', 'syntax'); const name = `count_${this.cards.size}_`; this.cards.set(name, { how: /most/.test(w) ? 'most_' : /least/.test(w) ? 'least' : 'exactly', k, of }); t = `${t.slice(0, c.index)} ${name} ${t.slice(j + 1)}` } return readLogic(t) }
  /** A letter that is true exactly when the statement is. */
  lit(f: F): number {
    switch (f.k) {
      case 'const': return f.v ? this.m.yes() : -this.m.yes(); case 'not': return -this.lit(f.x)
      case 'var': { const c = this.cards.get(f.name); if (!c) return this.m.letter(f.name); const key = f.name, old = this.memo.get(key); if (old) return old; const y = this.m[c.how](c.of.map(q => this.lit(this.read(q))), c.k); this.memo.set(key, y); return y }
      case 'bin': { const flat = (g: F, op: string): F[] => (g.k === 'bin' && g.op === op ? [...flat(g.a, op), ...flat(g.b, op)] : [g]); if (f.op === 'and') return this.m.and(flat(f, 'and').map(q => this.lit(q))); if (f.op === 'or') return this.m.or(flat(f, 'or').map(q => this.lit(q))); const a = this.lit(f.a), b = this.lit(f.b); return f.op === 'imp' ? this.m.or([-a, b]) : f.op === 'iff' ? this.m.same(a, b) : f.op === 'xor' ? -this.m.same(a, b) : f.op === 'nand' ? -this.m.and([a, b]) : -this.m.or([a, b]) }
      default: throw new MathError('Statements with ∀ and ∃ are on the Discrete Mathematics page', 'syntax')
    }
  }
  /** The clauses of a line that must be true. */
  must(f: F): Clause[] { const flat = (g: F, op: string): F[] => (g.k === 'bin' && g.op === op ? [...flat(g.a, op), ...flat(g.b, op)] : g.k === 'not' && op === 'or' && g.x.k === 'bin' && g.x.op === 'and' ? flat(g.x, 'and').map((x): F => ({ k: 'not', x })) : [g]), out: Clause[] = []; for (const g of flat(f, 'and')) { if (g.k === 'const' && g.v) continue; const h: F = g.k === 'bin' && g.op === 'imp' ? { k: 'bin', op: 'or', a: { k: 'not', x: g.a }, b: g.b } : g; out.push(flat(h, 'or').map(q => this.lit(q))) } return out }
}
export const isDimacs = (t: string) => /^\s*(?:c\b.*\n\s*)*p\s+cnf\b/.test(t)
export function dimacs(t: string): { n: number; clauses: Clause[]; note: string } {
  let n = 0, want = 0, c: Clause = []; const clauses: Clause[] = []; for (const [i, l] of t.split(/\r?\n/).entries()) { const s = l.trim(); if (!s || /^c(?:\s|$)/.test(s)) continue; if (s === '%') break; const p = /^p\s+cnf\s+(\d+)\s+(\d+)$/.exec(s); if (p) { n = +p[1]; want = +p[2]; if (n > 100000) throw new MathError('Use at most 100000 letters', 'limit'); continue } for (const w of s.split(/\s+/)) { const v = Number(w); if (!Number.isInteger(v)) throw new MathError(`Line ${i + 1}: “${w.slice(0, 20)}” is not a whole number`, 'syntax'); if (Math.abs(v) > n) throw new MathError(`Line ${i + 1}: the letter ${Math.abs(v)} is above the ${n} letters of the first line`, 'syntax'); if (v) c.push(v); else { clauses.push(c); c = [] } } } if (c.length) clauses.push(c); if (clauses.length > 400000) throw new MathError('Use at most 400000 clauses', 'limit')
  return { n, clauses, note: clauses.length === want ? '' : `The first line names ${want} clauses, but the text has ${clauses.length}.` }
}
export const toDimacs = (n: number, clauses: Clause[], names: string[] = []) => `${names.map((q, i) => (i && q ? `c ${i} = ${q}\n` : '')).join('')}p cnf ${n} ${clauses.length}\n${clauses.map(c => `${c.join(' ')}${c.length ? ' ' : ''}0`).join('\n')}\n`
export function readLines(src: string): Lines {
  if (isDimacs(src)) { const d = dimacs(src), m = new Maker(); for (let i = 1; i <= d.n; i++) m.letter(`x${i}`); return { m, groups: d.clauses.map(c => ({ text: c.length ? c.map(l => (l < 0 ? `¬x${-l}` : `x${l}`)).join(' ∨ ') : 'an empty clause', clauses: [c] })), hard: [], letters: m.names.slice(1) } }
  const e = new Encoder(), L = src.split(/\n|;/).map(l => l.replace(/#.*/, '').replace(/^\s*\d+[.)]\s+/, '').trim()).filter(Boolean); if (!L.length) throw new MathError('Give conditions, one on each line, such as a or b', 'syntax'); if (L.length > 3000) throw new MathError('Use at most 3000 lines', 'limit')
  const F1 = L.map((l, i) => { try { return e.read(l) } catch (x) { throw x instanceof MathError && L.length > 1 ? new MathError(`Line ${i + 1}: ${x.message}`, x.code) : x } }), walk = (f: F) => { if (f.k === 'var' && !f.name.startsWith('count_')) e.m.letter(f.name); else if (f.k === 'not') walk(f.x); else if (f.k === 'bin') { walk(f.a); walk(f.b) } }; F1.forEach(walk); const seen = e.m.names.length
  const groups = F1.map((f, i) => ({ text: L[i], clauses: e.must(f) })), letters = e.m.names.slice(1).filter(q => q); void seen; return { m: e.m, groups, hard: e.m.clauses, letters }
}
export const tidy = (t: string) => { try { return sayF(readLogic(t)) } catch { return signs(t).replace(/\s+/g, ' ').trim() } }
