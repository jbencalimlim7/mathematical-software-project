import { add, type Expr, freeSyms, num, sym, ZERO } from '../ast'
import { cabs, cadd, cdiv, cmul, csub, polar, type Z } from '../complex/plane'
import { MathError } from '../errors'
import { readInput, resolve } from '../evaluate'
import { amount, parted } from '../measure/amount'
import type { Reader } from '../numerical/read'
import { realFn, valueOf } from '../signals/pieces'
import { signalReader } from '../signals/read'
import { div_, simplify } from '../simplify'
import { parseUnit } from '../units'

/** Circuits as lists of parts, and the equations of their node voltages and branch currents. */
export type Kind = 'R' | 'L' | 'C' | 'V' | 'I' | 'E' | 'G' | 'F' | 'H' | 'O' | 'T' | 'S' | 'D' | 'Q' | 'M'
export interface Part {
  k: Kind; name: string; n: string[]; line: number; /** What is written behind the nodes. */ text: string
  v: number; /** The value with its letters, for formulas. */ e: Expr
  /** A source as a function of time. */ wave?: (t: number) => number; waveTex?: Expr; /** Amplitude and angle for alternating current. */ ac: Z; hasAc: boolean
  /** The source whose current controls this part. */ ctl?: string
  /** Start value of a capacitor or an inductor. */ ic?: number
  /** Numbers of a device. */ p: Record<string, number>; down?: boolean; /** When a switch changes, and to what. */ at?: number; on?: boolean
}
export interface Net { parts: Part[]; nodes: string[]; ground: string; lines: string[]; notes: string[]; letters: string[] }
export const NAMES: Record<Kind, string> = { R: 'resistor', L: 'inductor', C: 'capacitor', V: 'voltage source', I: 'current source', E: 'voltage controlled voltage source', G: 'voltage controlled current source', F: 'current controlled current source', H: 'current controlled voltage source', O: 'operational amplifier', T: 'transformer', S: 'switch', D: 'diode', Q: 'transistor', M: 'MOSFET' }
export const UNIT: Partial<Record<Kind, string>> = { R: 'Ω', L: 'H', C: 'F', V: 'V', I: 'A', G: 'S', H: 'Ω' }
const COUNT: Record<Kind, number> = { R: 2, L: 2, C: 2, V: 2, I: 2, E: 4, G: 4, F: 2, H: 2, O: 3, T: 4, S: 2, D: 2, Q: 3, M: 3 }
const SHOW: Record<Kind, string> = { R: 'R1 a b 100', L: 'L1 a b 10 mH', C: 'C1 a b 10 uF', V: 'V1 a 0 12', I: 'I1 0 a 2 mA', E: 'E1 out 0 a b 10', G: 'G1 out 0 a b 2 mS', F: 'F1 out 0 V1 50', H: 'H1 out 0 V1 100', O: 'O1 plus minus out', T: 'T1 a 0 b 0 10', S: 'S1 a b closes 1 ms', D: 'D1 a b', Q: 'Q1 collector base emitter 100', M: 'M1 drain gate source K=2m Vt=1' }
const GROUND = /^(?:0|gnd|ground)$/i
/** 10∠30°, 10 at 30 deg, or 3 + 4i. */
export function phasor(t: string, unit: string, what: string, r: Reader): Z | null {
  t = t.trim().replace(/^(.*[∠<].*?[\d.)])\s*(°|deg(?:rees?)?|rad)?\s*([mkMµμu]?[VAΩ])$/, (_, a: string, d: string | undefined, q: string) => a.replace(/\s*([∠<])/, ` ${q} $1`) + (d ?? ''))
  const m = /^(.+?)\s*(?:∠|<|\bat\b|\bangle\b)\s*([-+−]?[^°]+?)\s*(°|deg(?:rees?)?|rad)?$/i.exec(t.trim())
  if (m) { const u = /^(.*?[\d.)])\s*([A-Za-zµμΩ]+)$/.exec(m[2]), size = amount(`${m[1]}${u && !m[3] ? ` ${u[2]}` : ''}`, unit, what, r, true), a = r.constant(readInput((u && !m[3] ? u[1] : m[2]).replace('−', '-'), r.scope), 'the angle'); return polar(size, m[3] === 'rad' ? a : (a * Math.PI) / 180) }
  if (/(?<![A-Za-z])[ij](?![A-Za-z])/.test(t)) { const p = parted(t, parseUnit(unit), true), e = simplify(resolve(readInput(p.n.replace(/(?<![A-Za-z])j(?![A-Za-z])/g, 'i'), r.scope), r.scope)); if (freeSyms(e).size) return null; const z = valueOf(e), k = p.k ?? 1; return [z[0] * k, z[1] * k] }
  return null
}
export function readNet(src: string, r: Reader, letters = false): Net {
  const lines = src.split('\n').map(l => l.trim()).filter(l => l && !/^[#*%]/.test(l)), parts: Part[] = [], notes: string[] = [], free = new Set<string>(); if (!lines.length) throw new MathError('Enter the parts of the circuit, one on each line, such as R1 a b 100', 'syntax')
  if (lines.length > 40) throw new MathError('Use at most 40 parts')
  lines.forEach((raw, line) => {
    const w = raw.replace(/^([A-Za-z]\w*)\s*[:=]\s*/, '$1 ').split(/[\s,]+/), name = w[0], k = name[0].toUpperCase() as Kind, count = COUNT[k]
    if (!count || !/^[A-Za-z]\w*$/.test(name)) throw new MathError(`Line ${line + 1}, "${raw}", does not start with a part such as R1, C1, L1, V1 or I1`, 'syntax')
    if (parts.some(p => p.name.toLowerCase() === name.toLowerCase())) throw new MathError(`${name} appears twice. Give each part its own name.`)
    const n = w.slice(1, 1 + count).map(q => (GROUND.test(q) ? '0' : q)); let rest = w.slice(1 + count).join(' ').replace(/^=\s*/, '').trim()
    if (n.length < count || n.some(q => !/^\w[\w']*$/.test(q))) throw new MathError(`Line ${line + 1} needs ${count} nodes, as in ${SHOW[k]}`, 'syntax')
    const p: Part = { k, name, n, line, text: rest, v: 0, e: ZERO, ac: [0, 0], hasAc: false, p: {} }, what = `the value of ${name}`
    rest = rest.replace(/(?:^|\s)([A-Za-z]\w*)\s*=\s*([-+−]?[\d.]+(?:e[-+]?\d+)?)\s*([A-Za-zµμΩ/°²]*)(?![\w²/]*\s*=)/g, (all, key: string, v: string, u: string) => { const q = key.toLowerCase(); if (q === 'ic') { p.ic = amount(`${v} ${u}`, k === 'L' ? 'A' : 'V', `the start value of ${name}`, r, true); return ' ' } if (/^[DQM]$/.test(k)) { p.p[q] = amount(`${v}${u.replace(/(?:A|V|\/V²?|A\/V²?)$/, '')}`, '1', what, r, true); return ' ' } return all }).trim()
    const value = (t: string, unit: string): void => {
      if (!t && letters) t = name
      if (!t) throw new MathError(`${name} has no value. Write a line such as ${SHOW[k]}.`, 'syntax')
      if (letters && /^[A-Za-z]\w*$/.test(t) && !Object.hasOwn(r.scope.vars, t)) { free.add(t); p.e = sym(t.replace(/^([A-Za-z]+)_?(\w+)$/, (all, a: string, b: string) => (a.length === 1 ? `${a}_${b}` : all))); p.v = NaN; p.text = t; return }
      const q = parted(t, parseUnit(unit), true), e = simplify(resolve(readInput(q.n, r.scope), r.scope)), left = [...freeSyms(e)]
      if (left.length) { if (!letters) throw new MathError(`${left[0]} has no value, so ${what} is not a number`); left.forEach(l => free.add(l)); p.e = e; p.v = NaN; return }
      p.v = amount(t, unit, what, r, true); p.e = q.k === undefined && !q.u ? e : exact(p.v)
    }
    if (k === 'V' || k === 'I') {
      const u = UNIT[k]!, ac = /(?:^|\s)ac\s+(.+?)(?=\s+dc\s|$)/i.exec(rest); if (ac) { const z = phasor(ac[1], u, what, r); p.ac = z ?? [amount(ac[1], u, what, r, true), 0]; p.hasAc = true; rest = rest.replace(ac[0], ' ').trim() }
      rest = rest.replace(/^dc\s+/i, ''); if (!rest && p.hasAc) rest = '0'
      const z = rest && !(letters && /^[A-Za-z]\w*$/.test(rest)) ? phasor(rest, u, what, r) : null
      if (z) { p.ac = z; p.hasAc = true; p.v = 0; p.wave = undefined; p.text = rest } else if (!letters && /(?<![A-Za-z])t(?![A-Za-z])/.test(rest.replace(/^([\d.]+)\s*t$/, '$1*t'))) {
        const q = signalReader(new (r.constructor as typeof Reader)({ u: rest }, r.scope)), e = simplify(resolve(q.expr('u', what), q.scope, ['t'])); const left = [...freeSyms(e)].filter(l => l !== 't'); if (left.length) throw new MathError(`${left[0]} has no value, so ${what} is not known`); const f = realFn(e, 't'); if (!f) throw new MathError(`${name} could not be read as a function of the time t`); p.wave = f; p.waveTex = e; p.v = f(0)
        const s = sine(f); if (s && !p.hasAc) { p.ac = s.z; p.hasAc = true; p.p.w = s.w }
      } else { value(rest, u); if (!p.hasAc) p.ac = [p.v, 0] }
    } else if (k === 'S') { const m = /^(closes?|opens?)?\s*(?:at\s+)?(.*)$/i.exec(rest)!; p.on = !/^open/i.test(m[1] ?? 'close'); p.at = m[2] ? amount(m[2], 's', `the time of ${name}`, r, true) : 0 }
    else if (k === 'F' || k === 'H') { const m = /^(\w+)\s+(.+)$/.exec(rest); if (!m) throw new MathError(`${name} needs the name of a voltage source and a factor, as in ${SHOW[k]}`, 'syntax'); p.ctl = m[1]; value(m[2], k === 'H' ? 'Ω' : '1') }
    else if (k === 'O') { /* ideal */ }
    else if (k === 'D') { p.p = { is: 1e-14, n: 1, ...p.p }; if (/^\d+[A-Za-z]+\d{3,}/.test(rest) || /^[A-Za-z]/.test(rest)) notes.push(`The type ${rest} of ${name} is not used. Set its values such as Is=2.5n n=1.75.`); else if (/^\d/.test(rest)) p.p.is = amount(rest, 'A', what, r, true) }
    else if (k === 'Q') { p.down = /\bpnp\b/i.test(rest); const b = rest.replace(/\b[np]p?n?p?\b/gi, '').trim(); p.p = { beta: b ? amount(b, '1', `β of ${name}`, r) : 100, is: 1e-14, br: 1, ...p.p } }
    else if (k === 'M') { p.down = /\bpmos\b/i.test(rest); p.p = { k: 2e-3, vt: 1, lambda: 0, ...p.p }; p.p.vt = Math.abs(p.p.vt) }
    else value(rest, UNIT[k] ?? '1')
    if ((k === 'R' || k === 'L' || k === 'C') && !(Number.isNaN(p.v) || p.v > 0)) throw new MathError(`${name} must be above 0${k === 'R' ? '. Join two nodes by giving them the same name.' : ''}`)
    if (k === 'T' && p.v === 0) throw new MathError(`The turns ratio of ${name} must not be 0`)
    parts.push(p)
  })
  const nodes: string[] = []; for (const p of parts) for (const q of p.n) if (!nodes.includes(q)) nodes.push(q)
  let ground = '0'; if (!nodes.includes('0')) { const s = parts.find(p => p.k === 'V' || p.k === 'I') ?? parts[0]; ground = s.n[1]; notes.push(`No node is called 0, so all voltages are measured against ${ground}.`) }
  for (const p of parts) if (p.ctl && !parts.some(q => q.name === p.ctl && q.k === 'V')) throw new MathError(`${p.name} is controlled by the current through ${p.ctl}, but there is no voltage source ${p.ctl}`)
  return { parts, nodes: nodes.filter(q => q !== ground), ground, lines, notes, letters: [...free] }
}
/** A decimal value as a fraction. */
export function exact(v: number): Expr { if (Number.isInteger(v) && Math.abs(v) < 1e15) return num(v); const m = /^(-?)(\d)(?:\.(\d+))?e([-+]\d+)$/.exec((+v.toPrecision(13)).toExponential())!, d = m[3] ?? '', p = Number(m[4]) - d.length, n = BigInt(m[1] + m[2] + d); return p >= 0 ? num(n * 10n ** BigInt(p)) : simplify(div_(num(n), num(10n ** BigInt(-p)))) }
/** Finds amplitude and angle when a function of time is one sine wave. The angle counts from the cosine. */
function sine(f: (t: number) => number): { z: Z; w: number } | null {
  // f'' = −w² f for a pure wave, tested with differences at several places
  for (const h of [1e-7, 1e-6, 1e-5, 1e-4, 1e-3, 1e-2, 0.1]) {
    const q = [0.31, 1.37, 2.83, 5.21, 9.77].map(k => { const t = k * h * 3, a = f(t - h), b = f(t), c = f(t + h); return { b, r: (a + c) / 2 } }), big = Math.max(...q.map(o => Math.abs(o.b))); if (!(big > 0)) return null
    const top = q.reduce((a, b) => (Math.abs(b.b) > Math.abs(a.b) ? b : a)), cos = top.r / top.b; if (!(Math.abs(cos) < 0.999)) continue; if (Math.abs(cos) > 0.98 && h < 0.1) continue
    if (q.some(o => Math.abs(o.r - cos * o.b) > 1e-6 * big)) return null
    const w = Math.acos(cos) / h, a = f(0), b = (f(h) - a * Math.cos(w * h)) / Math.sin(w * h); if ([13.1, 77.7].some(k => Math.abs(f(k * h) - a * Math.cos(w * k * h) - b * Math.sin(w * k * h)) > 1e-5 * big)) return null
    return { z: [a, -b], w }
  }
  return null
}

// ------------------------------------------------------------ equations
/** The unknowns are the node voltages, then the currents of these parts. */
export const branch = (p: Part) => 'VEHOTL'.includes(p.k)
export interface Sys { A: Z[][]; b: Z[]; nodes: number; cur: Map<string, number> }
export interface Look { /** The complex frequency. 0 is a steady current. */ s: Z; /** Value of a source. */ src: (p: Part) => Z; /** Conductance and current of a device, from its last voltages. */ bent?: (p: Part, put: Stamp) => void; closed?: (p: Part) => boolean; /** Steps in time replace C and L by these. */ store?: (p: Part) => { g: number; i: number } }
export interface Stamp { g: (a: string, b: string, v: Z) => void; vccs: (a: string, b: string, c: string, d: string, v: Z) => void; i: (a: string, b: string, v: Z) => void }
export function equations(N: Net, L: Look): Sys {
  const k = N.nodes.length, cur = new Map<string, number>(); N.parts.filter(branch).forEach(p => cur.set(p.name, k + cur.size)); const n = k + cur.size, A: Z[][] = Array.from({ length: n }, () => Array.from({ length: n }, () => [0, 0] as Z)), b: Z[] = Array.from({ length: n }, () => [0, 0] as Z), at = new Map(N.nodes.map((q, i) => [q, i])), put = (i: number | undefined, j: number | undefined, v: Z) => { if (i !== undefined && j !== undefined) A[i][j] = cadd(A[i][j], v) }, neg = (z: Z): Z => [-z[0], -z[1]]
  const st: Stamp = { g: (a, c, v) => { const i = at.get(a), j = at.get(c); put(i, i, v); put(j, j, v); put(i, j, neg(v)); put(j, i, neg(v)) }, vccs: (a, c, d, e, v) => { const [i, j, x, y] = [a, c, d, e].map(q => at.get(q)); put(i, x, v); put(i, y, neg(v)); put(j, x, neg(v)); put(j, y, v) }, i: (a, c, v) => { const i = at.get(a), j = at.get(c); if (i !== undefined) b[i] = csub(b[i], v); if (j !== undefined) b[j] = cadd(b[j], v) } }
  for (const p of N.parts) {
    const [a, c] = p.n, i = at.get(a), j = at.get(c), q = cur.get(p.name)
    if (p.k === 'R') st.g(a, c, [1 / p.v, 0]); else if (p.k === 'S') st.g(a, c, [L.closed?.(p) ? 1e6 : 1e-12, 0])
    else if (p.k === 'C') { if (L.store) { const o = L.store(p); st.g(a, c, [o.g, 0]); st.i(a, c, [o.i, 0]) } else st.g(a, c, [L.s[0] * p.v, L.s[1] * p.v]) }
    else if (p.k === 'I') st.i(a, c, L.src(p)); else if (p.k === 'G') st.vccs(a, c, p.n[2], p.n[3], [p.v, 0])
    else if (p.k === 'F') { const m = cur.get(p.ctl!); put(i, m, [p.v, 0]); put(j, m, [-p.v, 0]) }
    else if (q !== undefined) {
      if (p.k === 'O') { put(at.get(p.n[2]), q, [1, 0]); put(q, i, [1, 0]); put(q, j, [-1, 0]); continue }
      put(i, q, [1, 0]); put(j, q, [-1, 0]); put(q, i, [1, 0]); put(q, j, [-1, 0])
      if (p.k === 'V') b[q] = L.src(p); if (p.k === 'L') { if (L.store) { const o = L.store(p); put(q, q, [-o.g, 0]); b[q] = [o.i, 0] } else put(q, q, [-L.s[0] * p.v, -L.s[1] * p.v]) }
      if (p.k === 'E') { put(q, at.get(p.n[2]), [-p.v, 0]); put(q, at.get(p.n[3]), [p.v, 0]) } if (p.k === 'H') put(q, cur.get(p.ctl!), [-p.v, 0])
      if (p.k === 'T') { const x = at.get(p.n[2]), y = at.get(p.n[3]); put(q, x, [-p.v, 0]); put(q, y, [p.v, 0]); put(x, q, [-p.v, 0]); put(y, q, [p.v, 0]) }
    } else L.bent?.(p, st)
  }
  return { A, b, nodes: k, cur }
}
/** Solves by elimination with scaled rows. Null when the equations do not fix the unknowns. */
export function eliminate(A0: Z[][], B: Z[][]): Z[][] | null {
  const n = A0.length, m = A0.map((l, i) => { const k = Math.max(...l.map(cabs)) || 1; return [...l, ...B[i]].map((z): Z => [z[0] / k, z[1] / k]) })
  for (let c = 0; c < n; c++) { let p = c; for (let i = c + 1; i < n; i++) if (cabs(m[i][c]) > cabs(m[p][c])) p = i; if (cabs(m[p][c]) < 1e-13) return null; [m[p], m[c]] = [m[c], m[p]]; const d = m[c][c]; for (let i = c + 1; i < n; i++) { if (!m[i][c][0] && !m[i][c][1]) continue; const f = cdiv(m[i][c], d); for (let j = c; j < m[i].length; j++) m[i][j] = csub(m[i][j], cmul(f, m[c][j])) } }
  const w = B[0]?.length ?? 0, x: Z[][] = Array.from({ length: n }, () => []); for (let i = n - 1; i >= 0; i--) for (let k = 0; k < w; k++) { let v = m[i][n + k]; for (let j = i + 1; j < n; j++) v = csub(v, cmul(m[i][j], x[j][k])); x[i][k] = cdiv(v, m[i][i]) } return x
}
/** Why a circuit has no single solution. */
export function trouble(N: Net, steady: boolean): string {
  const near = new Map<string, string[]>(), join = (a: string, b: string) => { near.set(a, [...(near.get(a) ?? []), b]); near.set(b, [...(near.get(b) ?? []), a]) }
  for (const p of N.parts) { if (p.k === 'I' || p.k === 'G' || p.k === 'F' || p.k === 'C' && steady) continue; if (p.k === 'T') { join(p.n[0], p.n[1]); join(p.n[2], p.n[3]) } else if (p.k === 'O') join(p.n[2], N.ground); else if (p.k === 'E') join(p.n[0], p.n[1]); else if (p.k === 'M') join(p.n[0], p.n[2]); else for (let i = 1; i < p.n.length; i++) join(p.n[0], p.n[i]) }
  const seen = new Set([N.ground]), go = [N.ground]; while (go.length) for (const q of near.get(go.pop()!) ?? []) if (!seen.has(q)) { seen.add(q); go.push(q) }
  const lost = N.nodes.find(q => !seen.has(q)); if (lost) return `Node ${lost} has no path to ${N.ground}${steady ? ' for a steady current' : ''}, so its voltage is not fixed. Add a part, such as a large resistor.`
  return 'These parts contradict each other, or do not fix all values. Two voltage sources side by side, or an ideal amplifier without feedback, can be the reason.'
}
export interface Sol { v: (n: string) => Z; i: (p: Part) => Z; /** From the first node of a part to its second. */ across: (p: Part) => Z }
/** Voltages and currents of a linear circuit at one frequency. The current of a part flows from its first node through it. */
export function solveAt(N: Net, s: Z, src: (p: Part) => Z, bent?: Look['bent'], closed: Look['closed'] = p => !!p.on): Sol {
  const S = equations(N, { s, src, bent, closed }), x = eliminate(S.A, S.b.map(z => [z])); if (!x) throw new MathError(trouble(N, !s[0] && !s[1])); return reader(N, S, x.map(l => l[0]), s, src, closed)
}
export function reader(N: Net, S: Sys, x: Z[], s: Z, src: (p: Part) => Z, closed: Look['closed']): Sol {
  const at = new Map(N.nodes.map((q, i) => [q, i])), v = (n: string): Z => { const i = at.get(n); return i === undefined ? [0, 0] : x[i] }, across = (p: Part) => csub(v(p.n[0]), v(p.n[1]))
  const i = (p: Part): Z => { const q = S.cur.get(p.name), u = across(p); if (q !== undefined) return x[q]; switch (p.k) { case 'R': return [u[0] / p.v, u[1] / p.v]; case 'C': return cmul(u, [s[0] * p.v, s[1] * p.v]); case 'I': return src(p); case 'S': { const g = closed?.(p) ? 1e6 : 1e-12; return [u[0] * g, u[1] * g] } case 'G': { const w = csub(v(p.n[2]), v(p.n[3])); return [w[0] * p.v, w[1] * p.v] } case 'F': { const w = x[S.cur.get(p.ctl!)!]; return [w[0] * p.v, w[1] * p.v] } default: return [NaN, NaN] } }
  return { v, i, across }
}
export const bentParts = (N: Net) => N.parts.filter(p => 'DQM'.includes(p.k))
