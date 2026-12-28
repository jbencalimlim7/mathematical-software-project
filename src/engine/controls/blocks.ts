import { cancel, expand, numDen, toPoly } from '../algebra'
import { contains, type Expr, freeSyms, has, isNum, num, ONE, subst, sym, ZERO } from '../ast'
import { diff } from '../calculus'
import { cabs } from '../complex/plane'
import { MathError } from '../errors'
import { readInput, resolve, type Scope } from '../evaluate'
import { FUNCTIONS } from '../functions'
import { table } from '../integers/read'
import { fact, pick, say } from '../model/change'
import { blank, quiet, Reader } from '../numerical/read'
import type { Blocks, NumAnswer } from '../numerical/types'
import { toLatex, toText } from '../print'
import { signalReader } from '../signals/read'
import { realFn, valueOf, zero } from '../signals/pieces'
import { add_, div_, mul_, neg_, pow_, simplify, sub_ } from '../simplify'
import { horizon, pade, parse, rootsOf, shapeOf, type TF, verdict } from './core'
import { EXACT, form, list, map, openRun, poleTable, polyTex, shapeFacts, trace, VERDICTS } from './view'

/** Systems from blocks: every line says how a signal comes from other signals. */
export const BLOCKS = [pick('all', 'Reduce and simulate', 'One transfer function from the input to the output, with the answers of all signals.'), pick('mason', 'Loops and paths (Mason)', 'Lists every loop and every path, and puts the transfer function together from them.')]
export interface Net { names: string[]; inputs: string[]; /** a[i][j]: how signal i takes signal j, and b[i][k]: how it takes input k. */ a: Expr[][]; b: Expr[][]; raw: { a: Expr[][]; b: Expr[][] }; defs: Map<string, Expr>; letters: string[]; delays: Map<string, number>; line: number[]; defLine: Map<string, number>; lines: string[] }
const s = sym('s')
export function readNet(r: Reader, k = 'lines'): Net {
  const lines = r.text(k).split(/\n|;/).map(l => l.trim()).filter(Boolean); if (!lines.length) throw new MathError('Enter one signal on each line, such as e = r - y', 'syntax'); if (lines.length > 24) throw new MathError('Use at most 24 lines', 'limit')
  const parts = lines.map(l => { const m = /^([A-Za-z][A-Za-z0-9_]*)\s*(?:\(\s*s\s*\))?\s*=\s*(.+)$/.exec(l); if (!m || m[1] === 's') throw new MathError(`"${l}" could not be read. Write a line such as u = 5/(s+1) e.`, 'syntax'); return { name: m[1], src: m[2] } }), left = parts.map(p => p.name), twice = left.find((n, i) => left.indexOf(n) !== i); if (twice) throw new MathError(`${twice} stands on the left side twice. Put all its parts on one line.`)
  const vars: Record<string, string> = {}, letters: string[] = []; for (const t of r.text('par').split(/[,;\n]/).map(q => q.trim()).filter(Boolean)) { const m = /^([A-Za-z]\w*)\s*(?:=\s*(.+))?$/.exec(t); if (!m) throw new MathError(`"${t}" could not be read. Write letters as K = 2.`, 'syntax'); if (left.includes(m[1])) throw new MathError(`${m[1]} is a line of the system and a letter with a value. Use it for one of them.`); if (m[2]) vars[m[1]] = `(${m[2]})`; else letters.push(m[1]) }
  // Every word becomes a token, so that names such as e and i do not mean numbers here
  const words: string[] = [], tok = (w: string) => { let i = words.indexOf(w); if (i < 0) i = words.push(w) - 1; return `q_9${100 + i}` }, back = (t: string) => words[+t.slice(3) - 100], scope: Scope = { ...r.scope, vars: {}, fns: {} }
  const E = parts.map(p => { p.src = p.src.replace(/(?<![A-Za-z0-9_.])(\d+(?:\.\d+)?)(?=[A-Za-z])(?!e[-+]?\d)/g, '$1 '); const t = p.src.replace(/(?<![A-Za-z0-9_])([A-Za-z]\w*)(\s*)(\(|\^)?/g, (all, w: string, gap: string, next: string | undefined) => { if (w === 'pi' || w === 's' && next !== '(') return all; if (w === 's') return `s${next === '(' ? '*(' : ''}`; if (w === 'e' && next === '^' && !(left.includes('e') && !/e\s*\^\s*(?:-|\([^()]*s)/.test(p.src))) return all; if (next === '(' && Object.hasOwn(FUNCTIONS, w) && !left.includes(w)) return all; if (next === '(' && /^\(\s*s\s*\)/.test(p.src.slice(p.src.indexOf(all) + w.length + gap.length)) && left.includes(w)) return ` ${tok(w)} ${next}`; if (Object.hasOwn(vars, w)) return ` (${vars[w]}) ${next === '(' ? '*(' : next ?? ''}`; if (letters.includes(w)) return ` l_9${100 + letters.indexOf(w)} ${next === '(' ? '*(' : next ?? ''}`; return ` ${tok(w)} ${next === '(' ? '*(' : next ?? ''}` }).replace(/(q_9\d+)\s*\(\s*s\s*\)/g, '$1'); return simplify(resolve(readInput(t, scope), scope, ['s', ...letters.map((_, i) => `l_9${100 + i}`), ...words.map(tok)])) })
  const defs = new Map<string, Expr>(), defLine = new Map<string, number>(), keep: number[] = []; for (let go = true; go;) { go = false; E.forEach((e, i) => { const t = tok(left[i]); if (defs.has(t) || [...freeSyms(e)].some(q => q.startsWith('q_9') && !defs.has(q))) return; defs.set(t, e); defLine.set(t, i); go = true }) } E.forEach((_, i) => { if (!defs.has(tok(left[i]))) keep.push(i) })
  if (!keep.length) throw new MathError('No line has an input. Add a line such as y = G u, where u stands on no left side.')
  const full = (e: Expr): Expr => { for (let i = 0; i < 25 && [...freeSyms(e)].some(q => defs.has(q)); i++) e = subst(e, defs); return simplify(e) }, names = keep.map(i => tok(left[i])), inputs = [...new Set(keep.flatMap(i => [...freeSyms(E[i])].filter(q => q.startsWith('q_9') && !defs.has(q) && !names.includes(q))))]
  if (!inputs.length) throw new MathError('The system has no input. Use a letter that stands on no left side, such as r in e = r - y.')
  const delays = new Map<string, number>(), slot = (e: Expr): Expr => { const p = e.k === 'pow' && e.b.k === 'sym' && e.b.name === 'e' ? e.e : e.k === 'fn' && e.name === 'exp' ? e.a[0] : null; if (p && has(p, 's')) { const c = simplify(div_(p, s)); if (has(c, 's') || freeSyms(c).size) throw new MathError('A delay is written e^(-2s), with a number'); const v = -valueOf(c)[0]; if (v < 0) throw new MathError('A block must not look into the future. A delay is written e^(-2s).'); const n = `d_9${[...delays.values()].includes(v) ? [...delays.values()].indexOf(v) : delays.size}`; delays.set(n, v); return sym(n) } switch (e.k) { case 'add': return add_(...e.a.map(slot)); case 'mul': return mul_(...e.a.map(slot)); case 'div': return div_(slot(e.n), slot(e.d)); case 'neg': return neg_(slot(e.x)); case 'pow': return pow_(slot(e.b), e.e); default: return e } }
  const all = [...names, ...inputs], none = new Map(all.map(q => [q, ZERO as Expr])), coef = (e: Expr, i: number, q: string) => { const c = simplify(diff(e, q)); if (all.some(w => has(c, w))) throw new MathError(`Line ${i + 1} multiplies two signals. Each signal may only be multiplied by a block.`); return c }
  const raw = { a: [] as Expr[][], b: [] as Expr[][] }; keep.forEach(i => { if (!zero(full(subst(E[i], none)))) throw new MathError(`Line ${i + 1} has a part without a signal. Every part must be a block times a signal.`); raw.a.push(names.map(q => coef(E[i], i, q))); raw.b.push(inputs.map(q => coef(E[i], i, q))) })
  const val = (c: Expr) => { const e = slot(full(c)); if (contains(e, x => x.k === 'fn' && has(x, 's'))) throw new MathError('Blocks must be quotients of polynomials in s, or delays'); return isNum(e) ? e : cancel(e) }
  const label = (e: Expr): Expr => { const m = new Map<string, Expr>([...freeSyms(e)].flatMap((q): [string, Expr][] => (q.startsWith('q_9') ? [[q, sym(back(q))]] : q.startsWith('l_9') ? [[q, sym(letters[+q.slice(3) - 100])]] : []))); return subst(e, m) }
  return { names: names.map(back), inputs: inputs.map(back), a: raw.a.map(l => l.map(val)), b: raw.b.map(l => l.map(val)), raw: { a: raw.a.map(l => l.map(label)), b: raw.b.map(l => l.map(label)) }, defs, letters, delays, line: keep, defLine: new Map([...defLine].map(([q, i]) => [back(q), i])), lines }
}
/** All signals from all inputs: (1 − A) x = B u by elimination. */
export function solveNet(N: Net): { x: Expr[][]; det: Expr } {
  const n = N.names.length, t = (e: Expr) => (isNum(e) ? e : cancel(e)), m = N.a.map((l, i) => [...l.map((c, j) => simplify(i === j ? sub_(ONE, c) : neg_(c))), ...N.b[i]]); let det: Expr = ONE
  for (let c = 0; c < n; c++) { let p = -1; for (let i = c; i < n; i++) if (!zero(m[i][c]) && (p < 0 || toText(m[i][c]).length < toText(m[p][c]).length)) p = i; if (p < 0) throw new MathError('A loop has the gain 1 at every frequency, so the signals are not fixed'); if (p !== c) { [m[p], m[c]] = [m[c], m[p]]; det = neg_(det) } det = t(mul_(det, m[c][c])); const v = m[c][c]; m[c] = m[c].map((q, j) => (j < c ? q : t(div_(q, v)))); for (let i = 0; i < n; i++) if (i !== c && !zero(m[i][c])) { const f = m[i][c]; m[i] = m[i].map((q, j) => (j < c ? q : t(sub_(q, mul_(f, m[c][j]))))) } }
  return { x: m.map(l => l.slice(n)), det }
}
/** Puts delays and names back. A name such as G1 gets an index. */
const undelay = (N: Net, e: Expr): Expr => simplify(subst(e, new Map<string, Expr>([...N.delays].map(([q, v]): [string, Expr] => [q, pow_(sym('e'), mul_(neg_(readNumber(v)), s))]).concat(N.letters.map((w, i): [string, Expr] => [`l_9${100 + i}`, sym(w.replace(/^([A-Za-z])(\d+)$/, '$1_$2'))])))))
const readNumber = (v: number): Expr => (Number.isInteger(v) ? num(v) : num(Math.round(v * 1e10), 1e10))
/** A signal as a system with numbers. A delay that only multiplies stays exact, and any other is replaced by a close quotient. */
function numbers(N: Net, e: Expr): { g: TF; near: boolean } | null {
  let lag = 0, c = e, near = false; for (const [q, v] of N.delays) { if (!has(c, q)) continue; const w = cancel(div_(c, sym(q))); if (!has(w, q)) { lag += v; c = w; continue } near = true; const p = pade(v, 4), P = (l: number[]) => add_(...l.map((k, i) => mul_(readFraction(k), pow_(s, i))), ZERO); c = cancel(subst(c, new Map([[q, div_(P(p.n), P(p.d))]]))) }
  const g = quiet(() => parse(toText(c), 'the system', 's', { vars: {}, fns: {}, settings: { angle: 'rad' } } as never).g); return g ? { g: { ...g, delay: lag }, near } : null
}
const readFraction = (v: number): Expr => { const k = Math.max(0, 12 - Math.ceil(Math.log10(Math.abs(v) || 1))); return num(BigInt(Math.round(v * 10 ** Math.min(k, 15))), 10n ** BigInt(Math.min(k, 15))) }

// ------------------------------------------------------------ loops and paths
interface Way { at: number[]; gain: Expr }
export function loops(N: Net): Way[] {
  const n = N.names.length, out: Way[] = [], next = (j: number) => N.names.flatMap((_, i) => (zero(N.a[i][j]) ? [] : [i])); const go = (from: number, path: number[], gain: Expr) => { if (out.length > 60) return; for (const i of next(path[path.length - 1])) { const g = simplify(mul_(gain, N.a[i][path[path.length - 1]])); if (i === from) out.push({ at: path, gain: g }); else if (i > from && !path.includes(i)) go(from, [...path, i], g) } }; for (let i = 0; i < n; i++) go(i, [i], ONE); return out
}
export function paths(N: Net, input: number, to: number): Way[] { const out: Way[] = [], go = (path: number[], gain: Expr) => { const j = path[path.length - 1]; if (j === to) { out.push({ at: path, gain }); return } if (out.length > 60) return; N.names.forEach((_, i) => { if (!zero(N.a[i][j]) && !path.includes(i)) go([...path, i], simplify(mul_(gain, N.a[i][j]))) }) }; N.names.forEach((_, i) => { if (!zero(N.b[i][input])) go([i], N.b[i][input]) }); return out }
/** 1 minus all loops, plus the products of two that do not touch, minus three, and so on. */
export function delta(l: Way[]): Expr { const terms: Expr[] = [ONE], go = (from: number, used: Set<number>, g: Expr, k: number) => { for (let i = from; i < l.length; i++) { if (l[i].at.some(q => used.has(q))) continue; const p = mul_(g, l[i].gain); terms.push(k % 2 ? p : neg_(p)); go(i + 1, new Set([...used, ...l[i].at]), p, k + 1) } }; go(0, new Set(), ONE, 0); return cancel(add_(...terms, ZERO)) }

// ------------------------------------------------------------ the page
export function solveBlocks(r: Reader): NumAnswer {
  const N = readNet(r), out = r.text('out') || N.names[N.names.length - 1], inp = r.text('inp') || N.inputs[0], o = N.names.indexOf(out), i = N.inputs.indexOf(inp); if (o < 0) throw new MathError(`${out} stands on no left side. The signals are ${N.names.join(', ')}.`); if (i < 0) throw new MathError(`${inp} is not an input. The inputs are ${N.inputs.join(', ')}.`)
  const S = solveNet(N), G = S.x[o][i], a = blank(N.lines.map(l => `\\text{${l.replace(/[\\{}^_&%$#~]/g, q => (q === '^' ? '\\textasciicircum{}' : `\\${q}`))}}`).join(',\\quad ')), show = (e: Expr) => { const q = undelay(N, e); return (has(q, 's') && quiet(() => { const [n, d] = numDen(q), P = [toPoly(expand(n), 's'), toPoly(expand(d), 's')]; if (!P[0] || !P[1] || [...P[0], ...P[1]].some(c => has(c, 's'))) return null; const w = P.map(p => polyTex(p!, 's')); return w[1] === '1' ? w[0] : `\\frac{${w[0]}}{${w[1]}}` })) || toLatex(q) }, txt = (e: Expr) => toText(undelay(N, e)).replace(/\s{2,}/g, ' ')
  a.asked = N.lines.length > 6 ? `\\text{${N.lines.length} lines}` : a.asked.replace(/\\textasciicircum\{\}/g, '\\hat{}').replace(/\\text\{([^}]*)\\hat\{\}/g, '\\text{$1}\\hat{}\\text{') ; a.asked = `\\text{${N.names.length} signals, ${N.inputs.length} input${N.inputs.length > 1 ? 's' : ''}}`
  a.answer = `\\frac{${nameTex(out)}}{${nameTex(inp)}}=${show(G)}`; a.store = txt(G); a.blocks = draw(N)
  if (r.q.method === 'mason') {
    const L = loops(N), P = paths(N, i, o), D = delta(L), D1 = P.map(p => delta(L.filter(l => !l.at.some(q => p.at.includes(q))))), way = (w: Way, round = false) => [...w.at, ...(round ? [w.at[0]] : [])].map(q => N.names[q]).join(' → '), M = cancel(div_(add_(...P.map((p, k) => mul_(p.gain, D1[k])), ZERO), D)); if (L.length > 60 || P.length > 60) throw new MathError('This system has more than 60 loops or paths', 'limit')
    a.say = zero(sub_(M, G)) ? 'The formula of Mason and the elimination of the signals give the same transfer function.' : 'The two ways do not agree, so do not use this result.'; a.ok = zero(sub_(M, G)); a.steps = [table('Paths from the input to the output', ['Path', 'Gain P', 'Δ without the loops that touch it'], P.map((p, k) => [`${inp} → ${way(p)}`, txt(p.gain), txt(D1[k])])), table('Loops', ['Loop', 'Gain'], L.map(l => [way(l, true), txt(l.gain)]))].filter(q => q.rows.length); a.facts.push(form('Δ, from the loops', show(D)), form('Formula', 'G=\\frac{\\sum P_k\\,\\Delta_k}{\\Delta}'))
  }
  if (N.inputs.length > 1 || N.names.length > 1) a.tables.push(table('From every input to every signal', ['Signal', ...N.inputs.map(q => `from ${q}`)], N.names.map((n, k) => [n, ...S.x[k].map(e => { const t = txt(e); return t.length > 70 ? `${t.slice(0, 67)}...` : t })])))
  a.proof = EXACT('The equations of the signals were solved with exact steps.')
  if (N.letters.length) { a.say ||= 'The formula holds for all values of the letters.'; a.notes.push(`${N.letters.join(', ')} ${N.letters.length > 1 ? 'have' : 'has'} no value, so there are no pictures of the signals.`); return a }
  const nums = N.names.map((_, k) => (zero(S.x[k][i]) ? null : numbers(N, S.x[k][i]))), main = nums[o]; if (!main) { a.notes.push('The input does not reach this output, or the numbers are too large for a picture.'); return a }
  const p = main.near ? { zeros: [], poles: rootsOf(main.g).poles } : rootsOf(main.g), inner = numbers(N, div_(ONE, S.det)), hid = inner ? rootsOf(inner.g).poles : [], every = [...N.a, ...N.b].flat().filter(c => has(c, 's') && !zero(c)).flatMap(c => { const q = numbers(N, c); return q ? rootsOf(q.g).poles : [] }), v = verdict(p.poles, 0); void every
  a.ok &&= v !== 'unstable'; if (r.q.method !== 'mason') a.say = `From ${inp} to ${out} the system is ${VERDICTS[v]}.`; else a.say += ` From ${inp} to ${out} the system is ${VERDICTS[v]}.`; if (v === 'stable' && hid.some(q => q[0] > 1e-7 && !p.poles.some(w => cabs([w[0] - q[0], w[1] - q[1]]) < 1e-6 * (1 + cabs(q))))) a.warnings.push('Another part of the system is unstable, although it does not show in this output.')
  a.facts.push(fact('Poles', list(p.poles))); if (!main.near) a.facts.push(fact('Zeros', list(p.zeros))); if (main.near) a.notes.push('A delay in a loop is replaced by a close quotient for the poles and the pictures.')
  const u = r.text('u') ? (() => { const w = signalReader(new Reader({ u: r.text('u') }, r.scope)), e = simplify(resolve(w.expr('u', 'the input'), w.scope, ['t'])), f = realFn(e, 't'); if (!f || [...freeSyms(e)].some(q => q !== 't' && q !== 'e' && q !== 'pi')) throw new MathError('Enter the input as a formula of t, such as sin(2t)'); return f })() : () => 1, wave = !!r.text('u')
  const poles = nums.flatMap(q => (q ? rootsOf(q.g).poles : [])), time = r.text('end') ? r.value('end', 'the time') : horizon(poles, Math.max(0, ...N.delays.values())); if (!(time > 0)) throw new MathError('The time must be above 0')
  const runs = nums.map((q, k) => (q && q.g.n.length <= q.g.d.length ? { k, run: openRun(q.g, time, 1200, t => u(t || 1e-12)) } : null)).filter((q): q is NonNullable<typeof q> => !!q && q.run.y.every(z => Math.abs(z) < 1e12)), mine = runs.find(q => q.k === o)
  if (mine) { a.plots.push({ title: `${out} for ${wave ? 'your input' : 'a step'} of ${inp}`, xLabel: 't (s)', series: [trace(out, mine.run, 0), ...(wave ? [{ name: inp, points: mine.run.t.filter((_, k) => k % 3 === 0).map(t => [t, u(t || 1e-12)] as [number, number]), look: 'true' as const }] : [])] }); const dc = main.g.n[0] / main.g.d[0]; if (!wave && v === 'stable' && Number.isFinite(dc) && Math.abs(dc) > 1e-9) a.facts.push(...shapeFacts(shapeOf(mine.run.t, mine.run.y, dc))) }
  const rest = runs.filter(q => q.k !== o).slice(0, 8); for (let k = 0; k < rest.length; k += 4) a.plots.push({ title: rest.length > 4 ? `Other signals ${k / 4 + 1}` : 'Other signals', xLabel: 't (s)', series: rest.slice(k, k + 4).map((q, j) => trace(N.names[q.k], q.run, j + 1)) }); const lost = N.names.filter((_, k) => nums[k] && nums[k]!.g.n.length > nums[k]!.g.d.length); if (lost.length) a.notes.push(`${lost.join(', ')} would need an impulse, so ${lost.length > 1 ? 'they are' : 'it is'} not drawn.`)
  if (p.poles.length) { a.tables.unshift(poleTable(p.poles, 0)); const d = map(p, 0); if (d) a.drawings = [d] } void say; return a
}
const nameTex = (n: string) => { const m = /^([A-Za-z]+?)_?(\d+)$/.exec(n), b = m ? m[1] : n; return `${b.length > 1 ? `\\text{${b.replace(/_/g, '\\_')}}` : b}${m ? `_{${m[2]}}` : ''}` }

// ------------------------------------------------------------ the picture
/** Places the blocks from left to right. Blocks that lead back go into rows below, from right to left. */
export function draw(N: Net): Blocks {
  type Node = { kind: 'in' | 'sum' | 'block' | 'out'; top: string; bottom?: string; line?: number; w: number; h: number; rank: number; row: number }
  const nodes: Node[] = [], wires: { from: number; to: number; sign?: '+' | '−'; name?: string }[] = [], src = new Map<string, number>(), wait: { sig: string; to: number; sign?: '+' | '−' }[] = [], one = (e: Expr) => isNum(e) && Math.abs(valueOf(e)[0]) === 1, minus = (e: Expr): boolean => (isNum(e) ? valueOf(e)[0] < 0 : e.k === 'neg' || (e.k === 'mul' && minus(e.a[0])) || (e.k === 'div' && minus(e.n)))
  const t = (e: Expr) => toText(e).replace(/\s{2,}/g, ' ').replace(/\*/g, '·'), cut = (q: string) => (q.length > 26 ? `${q.slice(0, 24)}…` : q), add = (n: Omit<Node, 'rank' | 'row' | 'w' | 'h'>) => { const long = Math.max(n.top.length, n.bottom?.length ?? 0); return nodes.push({ ...n, rank: 0, row: 0, w: n.kind === 'sum' ? 26 : n.kind === 'block' ? Math.max(48, long * 7.6 + 18) : long * 8 + 14, h: n.kind === 'sum' ? 26 : n.bottom ? 46 : 32 }) - 1 }
  N.inputs.forEach(q => src.set(q, add({ kind: 'in', top: q })))
  N.names.forEach((q, i) => {
    const terms = [...N.raw.b[i].map((c, k) => ({ c, sig: N.inputs[k] })), ...N.raw.a[i].map((c, k) => ({ c, sig: N.names[k] }))].filter(o => !zero(o.c)), line = N.line[i], block = (c: Expr) => { const only = c.k === 'sym' ? N.defLine.get(c.name) : undefined; return add(c.k === 'div' ? { kind: 'block', top: cut(t(c.n)), bottom: cut(t(c.d)), line } : { kind: 'block', top: cut(t(c)), line: only ?? line }) }
    if (terms.length === 1 && !(one(terms[0].c) && !minus(terms[0].c))) { const b = block(terms[0].c); wait.push({ sig: terms[0].sig, to: b }); src.set(q, b); return }
    if (terms.length === 1) { const b = add({ kind: 'block', top: '1', line }); wait.push({ sig: terms[0].sig, to: b }); src.set(q, b); return }
    const S = add({ kind: 'sum', top: '', line }); src.set(q, S); for (const o of terms) { const neg = minus(o.c), c = neg ? simplify(neg_(o.c)) : o.c, sign = neg ? '−' as const : '+' as const; if (one(c)) wait.push({ sig: o.sig, to: S, sign }); else { const b = block(neg ? c : o.c); wait.push({ sig: o.sig, to: b }); wires.push({ from: b, to: S, sign }) } }
  })
  const used = new Set(wait.map(w => w.sig)); for (const w of wait) wires.push({ from: src.get(w.sig)!, to: w.to, sign: w.sign, name: w.sig })
  const ends = N.names.filter((q, i) => !used.has(q) || i === N.names.length - 1); for (const q of ends) wires.push({ from: src.get(q)!, to: add({ kind: 'out', top: q }) })
  // Wires that close a loop go back
  const state = nodes.map(() => 0), backs = new Set<number>(), visit = (n: number) => { state[n] = 1; wires.forEach((w, k) => { if (w.from !== n) return; if (state[w.to] === 1) backs.add(k); else if (!state[w.to]) visit(w.to) }); state[n] = 2 }; nodes.forEach((_, i) => { if (nodes[i].kind === 'in') visit(i) }); nodes.forEach((_, i) => { if (!state[i]) visit(i) })
  const low = new Set<number>(); for (let go = true; go;) { go = false; nodes.forEach((n, i) => { if (low.has(i) || n.kind !== 'block') return; const outs = wires.flatMap((w, k) => (w.from === i ? [{ w, k }] : [])); if (outs.length && outs.every(({ w, k }) => backs.has(k) || low.has(w.to))) { low.add(i); go = true } }) }
  for (let k = 0; k < nodes.length; k++) wires.forEach((w, j) => { if (!backs.has(j) && !low.has(w.to) && !low.has(w.from)) nodes[w.to].rank = Math.max(nodes[w.to].rank, nodes[w.from].rank + 1) })
  nodes.forEach((n, i) => { if (n.kind === 'in') { const to = wires.filter(w => w.from === i && !low.has(w.to)).map(w => nodes[w.to].rank); if (to.length) n.rank = Math.max(0, Math.min(...to) - 1) } })
  // The longest way through keeps the middle row
  const taken = new Map<string, number>(), order = nodes.map((_, i) => i).filter(i => !low.has(i)).sort((a, b) => nodes[a].rank - nodes[b].rank || a - b), spine = new Set<number>(); { let at = order.filter(i => nodes[i].kind === 'out').sort((a, b) => nodes[b].rank - nodes[a].rank)[0]; while (at !== undefined) { spine.add(at); at = wires.flatMap((w, k) => (w.to === at && !backs.has(k) && !low.has(w.from) && nodes[w.from].rank === nodes[at].rank - 1 ? [w.from] : []))[0] } }
  for (const i of order) { const n = nodes[i]; if (spine.has(i)) { n.row = 0; continue } let row = -1; while (taken.has(`${n.rank} ${row}`)) row--; n.row = row; taken.set(`${n.rank} ${row}`, i) }
  const ranks = Math.max(...order.map(i => nodes[i].rank)) + 1, wide = Array.from({ length: ranks }, (_, k) => Math.max(20, ...order.filter(i => nodes[i].rank === k).map(i => nodes[i].w))), left: number[] = []; let x = 10; for (const w of wide) { left.push(x); x += w + 44 } const W = x - 34, up = Math.max(0, ...order.map(i => -nodes[i].row)), RH = 74, mid = 34 + up * RH, at = nodes.map((n): [number, number] => [left[n.rank] + wide[n.rank] / 2, mid + n.row * RH]); let lane = mid + 62
  const lows = [...low].map(i => { const to = wires.filter(w => w.from === i).map(w => at[w.to][0]), from = wires.filter(w => w.to === i).map(w => (low.has(w.from) ? W - 60 : at[w.from][0])); return { i, a: Math.min(...to), b: Math.max(...from, ...to) } }).sort((p, q) => p.b - p.a - (q.b - q.a)), used2: { a: number; b: number; y: number }[] = []
  const free = (a: number, b: number) => { let y = lane; while (used2.some(u => u.y === y && u.a < b + 8 && u.b > a - 8)) y += 54; used2.push({ a, b, y }); return y }
  for (const l of lows) { const y = free(l.a, l.b + 20); at[l.i] = [Math.max(l.a + nodes[l.i].w / 2 + 14, (l.a + l.b) / 2), y] }
  const done: Blocks['wires'] = [], many = new Map<number, number>(); let high = 0
  wires.forEach((w, k) => {
    const A = nodes[w.from], B = nodes[w.to], [ax, ay] = at[w.from], [bx, by] = at[w.to], fromLow = low.has(w.from), toLow = low.has(w.to), out0 = many.get(w.from) ?? 0; many.set(w.from, out0 + 1); let p: [number, number][]
    if (toLow) { const sx = fromLow ? ax - A.w / 2 : ax + A.w / 2 + 14; p = fromLow ? [[sx, ay], [sx - 10, ay], [sx - 10, by], [bx + B.w / 2, by]] : [[ax + A.w / 2, ay], [sx, ay], [sx, by], [bx + B.w / 2, by]]; if (fromLow && bx > sx) p = [[ax - A.w / 2, ay], [sx - 10, ay], [sx - 10, by + 24], [bx + B.w / 2 + 12, by + 24], [bx + B.w / 2 + 12, by], [bx + B.w / 2, by]] }
    else if (fromLow) p = [[ax - A.w / 2, ay], [bx, ay], [bx, by + B.h / 2]]
    else if (backs.has(k)) { const y = free(bx, ax + A.w / 2 + 14), sx = ax + A.w / 2 + 14; p = [[ax + A.w / 2, ay], [sx, ay], [sx, y], [bx, y], [bx, by + B.h / 2]] }
    else if (A.row === B.row && B.rank - A.rank === 1) p = [[ax + A.w / 2, ay], [bx - B.w / 2, by]]
    else if (B.kind === 'sum' && A.row < B.row && (A.kind === 'in' || A.row < 0) && !order.some(i => nodes[i].row === A.row && nodes[i].rank > A.rank && nodes[i].rank <= B.rank)) p = [[ax + A.w / 2, ay], [bx, ay], [bx, by - B.h / 2]]
    else if (B.rank - A.rank === 1) { const sx = bx - B.w / 2 - 18; p = [[ax + A.w / 2, ay], [sx, ay], [sx, by], [bx - B.w / 2, by]] }
    else { const y = mid - up * RH - 26 - 12 * high++, sx = ax + A.w / 2 + 10; p = B.kind === 'sum' ? [[ax + A.w / 2, ay], [sx, ay], [sx, y], [bx, y], [bx, by - B.h / 2]] : [[ax + A.w / 2, ay], [sx, ay], [sx, y], [bx - B.w / 2 - 14, y], [bx - B.w / 2 - 14, by], [bx - B.w / 2, by]] }
    done.push({ p, ...(w.sign && { sign: w.sign }), ...(w.name && !out0 && A.kind !== 'in' && { name: w.name }) })
  })
  const ys = [...done.flatMap(w => w.p.map(q => q[1])), ...nodes.map((n, i) => at[i][1] - n.h / 2), ...nodes.map((n, i) => at[i][1] + n.h / 2)], xs = [...done.flatMap(w => w.p.map(q => q[0])), ...nodes.map((n, i) => at[i][0] + n.w / 2)], y0 = Math.min(...ys) - 12, xl = Math.min(0, ...done.flatMap(w => w.p.map(q => q[0]))) - 4, move = (q: [number, number]): [number, number] => [q[0] - xl, q[1] - y0]
  return { title: 'The system', w: Math.max(...xs, W) - xl + 8, h: Math.max(...ys) - y0 + 14, nodes: nodes.map((n, i) => ({ kind: n.kind, at: move(at[i]), w: n.w, h: n.h, top: n.top, ...(n.bottom && { bottom: n.bottom }), ...(n.line !== undefined && { line: n.line }) })), wires: done.map(w => ({ ...w, p: w.p.map(move) })), box: 'lines', lines: N.lines }
}
