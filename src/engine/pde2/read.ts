import { type Expr, freeSyms } from '../ast'
import { MathError } from '../errors'
import { readInput, resolve, type Scope } from '../evaluate'
import { say } from '../model/change'
import { readValues } from '../model/own'
import type { Reader } from '../numerical/read'
import type { NumAnswer, Sheet } from '../numerical/types'
import { simplify } from '../simplify'
import { fn, type Fn, form, type Rule } from './fem'
import { checked, type Loop, type Mesh, outline, type P, spot } from './mesh'

/** Reads shapes, edges and formulas, and makes the pictures. */
export type Read = (src: string, vars: string[]) => Expr
export function reader(r: Reader): Read {
  const par = r.text('par') ? readValues(r.text('par'), r, 'the letters') : [], bad = par.find(q => /^(?:x|y|t|e|i|pi)$/.test(q[0])); if (bad) throw new MathError(`${bad[0]} already has a meaning here, so give this letter another name`)
  return (src, vars) => { const own: Scope = { ...r.scope, vars: { ...r.scope.vars, ...Object.fromEntries(par.map(q => [q[0], String(q[1]).replace(/e(.*)/, '*10^($1)')])), ...Object.fromEntries(vars.map(v => [v, '1'])) }, settings: { ...r.scope.settings, angle: 'rad' } }, raw = readInput(src, own), e = simplify(resolve(raw.k === 'assign' ? raw.value : raw, own, vars)), left = [...freeSyms(e)].filter(v => !vars.includes(v)); if (left.length) throw new MathError(`${left.join(', ')} ${left.length > 1 ? 'have' : 'has'} no value in "${src}". ${vars.includes('u') ? 'Formulas can use x, y and u' : `Formulas can use ${vars.filter(v => !v.includes('_')).join(', ')}`}.`); if (['rel', 'list', 'mat'].includes(e.k)) throw new MathError(`"${src}" must be one formula`, 'type'); return e }
}
/** Splits at commas that do not stand in brackets. */
export const pieces = (s: string): string[] => { const out: string[] = ['']; let deep = 0; for (const c of s) { if ('([{'.includes(c)) deep++; if (')]}'.includes(c)) deep--; if (c === ',' && !deep) out.push(''); else out[out.length - 1] += c } return out.map(t => t.trim()).filter(Boolean) }
/** Points such as (0, 0), (2, 0), (1, 1). */
export function points(src: string, r: Reader, what: string): P[] {
  const s = src.trim(); if (!s) return []; const list = [...s.matchAll(/\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g)].map(m => pieces(m[1])); if (!list.length || list.some(q => q.length !== 2)) throw new MathError(`Write ${what} as points, such as (0, 0), (2, 0), (1, 1)`, 'syntax')
  return list.map(q => { const v = q.map(t => r.constant(readInput(t, r.scope), what)); if (!v.every(x => Number.isFinite(x) && Math.abs(x) < 1e9)) throw new MathError(`The points for ${what} must have finite numbers`); return v as P })
}
const RECT = (x0: number, y0: number, x1: number, y1: number, tags: string[]): Loop => ({ kind: 'poly', p: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], tags })
/** The shape from the boxes of the page. */
export function shapeOf(r: Reader): Loop[] {
  const up = (k: string, what: string) => { const v = r.value(k, what); if (!(v > 0 && v < 1e9)) throw new MathError(`${what[0].toUpperCase()}${what.slice(1)} must be above 0`); return v }, kind = r.q.shape; let first: Loop
  if (kind === 'disk') { const a = up('rad', 'the radius'); first = { kind: 'oval', c: [0, 0], a, b: a, tag: 'edge' } } else if (kind === 'oval') first = { kind: 'oval', c: [0, 0], a: up('rx', 'the half width'), b: up('ry', 'the half height'), tag: 'edge' }; else if (kind === 'corners') { const p = points(r.text('corners'), r, 'the corners'); first = { kind: 'poly', p, tags: p.map((_, i) => `side ${i + 1}`) } } else first = RECT(0, 0, up('w', 'the width'), up('h', 'the height'), ['bottom', 'right', 'top', 'left'])
  const holes = r.text('holes').split(/[\n;]/).map(l => l.trim()).filter(Boolean); if (holes.length > 12) throw new MathError('Use at most 12 holes', 'limit')
  return checked([first, ...holes.map((l, i): Loop => { const tag = `hole ${i + 1}`, m = /^(disk|circle|ellipse|rectangle|polygon|corners)?\s*:?\s*(.*)$/i.exec(l)!, k = m[1]?.toLowerCase() ?? (/\).*\(/.test(m[2]) ? 'polygon' : 'disk'); if (k === 'polygon' || k === 'corners') { const p = points(m[2], r, `hole ${i + 1}`); return { kind: 'poly', p, tags: p.map(() => tag) } } const v = pieces(m[2].replace(/\bat\b|\bradius\b/g, ' ').replace(/[()]/g, ' ').trim().replace(/([\d.])\s+(?=[-\d.])/g, '$1, ')).map(t => r.constant(readInput(t, r.scope), `hole ${i + 1}`)), need = k === 'disk' || k === 'circle' ? 3 : 4; if (v.length !== need || !v.every(Number.isFinite)) throw new MathError(`Write hole ${i + 1} as disk 0.5, 0.5, 0.2 (center and radius), rectangle 0.2, 0.2, 0.4, 0.6 (two corners), or polygon (0.2, 0.2), (0.4, 0.2), (0.3, 0.4)`, 'syntax'); if (k === 'rectangle') return RECT(Math.min(v[0], v[2]), Math.min(v[1], v[3]), Math.max(v[0], v[2]), Math.max(v[1], v[3]), [tag, tag, tag, tag]); if (!(v[2] > 0 && v[need - 1] > 0)) throw new MathError(`The size of hole ${i + 1} must be above 0`); return { kind: 'oval', c: [v[0], v[1]], a: v[2], b: v[need - 1], tag } })])
}
export const sidesOf = (s: Loop[]) => [...new Set(s.flatMap(l => (l.kind === 'oval' ? [l.tag] : l.tags)))]
/** Which sides a line such as "left, 3 and hole 1" means. */
function which(t: string, all: string[]): string[] {
  if (/^(?:all|everywhere|edges?|sides?|all\s+(?:sides|edges)|walls?)$/i.test(t)) return all.length === 1 || !/^(?:edge)$/i.test(t) ? all : all.includes('edge') ? ['edge'] : all; if (/^(?:holes?|inside|all holes)$/i.test(t)) { const h = all.filter(q => q.startsWith('hole')); if (!h.length) throw new MathError('This shape has no hole'); return h } if (/^outside$/i.test(t)) return all.filter(q => !q.startsWith('hole'))
  let word = ''; return t.split(/\s*(?:,|\band\b)\s*/).filter(Boolean).map(q0 => { const q = q0.toLowerCase().replace(/^(side|hole)s\b/, '$1').replace(/^(side|hole)\s*(\d+)$/, '$1 $2'), w = /^(side|hole)\b/.exec(q); if (w) word = w[1]; const name = /^\d+$/.test(q) ? `${word || 'side'} ${q}` : q; if (!all.includes(name)) throw new MathError(`There is no edge "${q0}". The edges of this shape are ${all.join(', ')}. You can also write all.`); return name })
}
export function lines(src: string, all: string[]): { sides: string[]; rule: string }[] { return src.split('\n').map(l => l.trim()).filter(Boolean).flatMap(l => { const m = /^([^:=]+?)\s*:\s*(.+)$/.exec(l); if (!m) throw new MathError(`"${l}" could not be read. Write an edge, a colon and its rule, such as ${all[0]}: u = 0`, 'syntax'); return m[2].split(';').map(q => ({ sides: which(m[1], all), rule: q.trim() })).filter(q => q.rule) }) }
/** The rules of the edges for each unknown. An edge without a rule lets nothing through. */
export function rulesOf(src: string, loops: Loop[], names: string[], read: Read): (tag: string) => (Rule | null)[] {
  const all = sidesOf(loops), map = new Map<string, (Rule | null)[]>(all.map(s => [s, names.map(() => null)])), F = (t: string): Fn => fn(read(t, ['x', 'y', 't']), ['x', 'y', 't'])
  for (const { sides, rule } of lines(src, all)) {
    const set = (which: string | undefined, q: Rule | null) => { const at = which ? [names.indexOf(which)] : names.map((_, i) => i); for (const s of sides) for (const i of at) map.get(s)![i] = q }, N = names.join('|'); let m: RegExpExecArray | null
    if (/^(?:free|insulated|closed|open|no\s+flux|nothing)$/i.test(rule)) set(undefined, null); else if ((m = new RegExp(`^(${N})\\s*=\\s*(.+)$`).exec(rule))) set(m[1], { kind: 'value', g: F(m[2]) }); else if ((m = new RegExp(`^flux\\s*(?:(?:of\\s+)?\\b(${N})\\b(?!\\s*[*^/+]))?\\s*=?\\s*(.+)$`, 'i').exec(rule))) set(m[1], { kind: 'flux', g: F(m[2]) }); else if ((m = new RegExp(`^mixed\\s*(?:(?:for\\s+)?\\b(${N})\\b)?\\s*[:=]?\\s*(.+)$`, 'i').exec(rule))) { const v = pieces(m[2]); if (v.length !== 2) throw new MathError('A mixed rule needs two values, such as mixed 10, 20. Then 10 (20 − u) flows in.', 'syntax'); set(m[1], { kind: 'mixed', h: F(v[0]), g: F(v[1]) }) } else throw new MathError(`The rule "${rule}" could not be read. Use ${names[0]} = 0, flux = 5, mixed 10, 20, or insulated.`, 'syntax')
  }
  return tag => map.get(tag)!
}

// ------------------------------------------------------------ pictures
const round = (v: number) => +v.toPrecision(6)
const SMALL = [[0, 3, 5], [3, 1, 4], [5, 4, 2], [3, 4, 5]]
export function base(m: Mesh, loops: Loop[]): Pick<Sheet, 'xy' | 'tri' | 'rim' | 'tags'> {
  const w = Math.max(...m.p.map(q => q[0])) - Math.min(...m.p.map(q => q[0])), h = Math.max(...m.p.map(q => q[1])) - Math.min(...m.p.map(q => q[1])), off = 0.045 * Math.max(w, h), tags = loops.flatMap((l, k): { at: P; text: string }[] => { if (k) { const o = outline(l, 24); return [{ at: [o.reduce((s, q) => s + q[0], 0) / o.length, o.reduce((s, q) => s + q[1], 0) / o.length], text: String(k) }] } if (l.kind === 'oval') return []; return l.p.map((a, i) => { const b = l.p[(i + 1) % l.p.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]), c = spot(l, i + 0.5); return { at: [c[0] - (off * (b[1] - a[1])) / d, c[1] + (off * (b[0] - a[0])) / d] as P, text: l.tags[i].replace('side ', '') } }) })
  return { xy: m.p.flatMap(q => [round(q[0]), round(q[1])]), tri: m.t.flatMap(t => SMALL.flatMap(s => s.map(i => t[i]))), rim: m.edges.flatMap(e => [e.n[0], e.n[2], e.n[2], e.n[1]]), tags }
}
export const rounded = (z: ArrayLike<number>, size: number) => Array.from(z, v => (Math.abs(v) < 1e-12 * size ? 0 : +v.toPrecision(7)))
/** Points on an even grid inside the shape, for arrows. */
export function grid(m: Mesh, n = 18): { e: number; r: number; s: number; at: P }[] { const xs = m.p.map(q => q[0]), ys = m.p.map(q => q[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, d = Math.max(w, h) / n, out: { e: number; r: number; s: number; at: P }[] = [], seen = new Set<string>(); m.t.forEach((t, e) => { const T = t.slice(0, 3).map(i => m.p[i]), lo = (k: 0 | 1, o: number) => Math.ceil((Math.min(...T.map(q => q[k])) - o) / d - 0.5), hi = (k: 0 | 1, o: number) => Math.floor((Math.max(...T.map(q => q[k])) - o) / d - 0.5), J = (T[1][0] - T[0][0]) * (T[2][1] - T[0][1]) - (T[2][0] - T[0][0]) * (T[1][1] - T[0][1]); for (let i = lo(0, x0); i <= hi(0, x0); i++) for (let j = lo(1, y0); j <= hi(1, y0); j++) { const x = x0 + (i + 0.5) * d, y = y0 + (j + 0.5) * d, r = ((x - T[0][0]) * (T[2][1] - T[0][1]) - (T[2][0] - T[0][0]) * (y - T[0][1])) / J, s = ((T[1][0] - T[0][0]) * (y - T[0][1]) - (x - T[0][0]) * (T[1][1] - T[0][1])) / J; if (r < 0 || s < 0 || r + s > 1 || seen.has(`${i},${j}`)) continue; seen.add(`${i},${j}`); out.push({ e, r, s, at: [x, y] }) } }); return out }
export const near = (m: Mesh, u: ArrayLike<number>, w: { e: number; r: number; s: number }) => form(w.r, w.s).reduce((t, f, i) => t + f * u[m.t[w.e][i]], 0)
export const where = (p: P) => `(${say(p[0], 3)}, ${say(p[1], 3)})`
/** A place that is only known to the size of a triangle. */
export const about = (m: Mesh, p: P) => { const w = Math.max(...m.p.map(q => q[0])) - Math.min(...m.p.map(q => q[0])), d = 10 ** (Math.floor(Math.log10(w)) - 1) / 2, f = (v: number) => say(+(Math.round(v / d) * d).toPrecision(6) || 0); return `(${f(p[0])}, ${f(p[1])})` }
/** The error of the finest of three meshes, from the two distances between them. */
export const guess = (d1: number, d2: number) => d1 / (Math.min(8, Math.max(1.6, d1 > 0 ? d2 / d1 : 8)) - 1)
export function off(a: NumAnswer, value: number, size: number) { if (value > 0.1 * size) a.warnings.push('The error is large here. Often a corner, a jump or a steep place is the reason. Use more triangles, and look at values away from it.'); a.error = { value, relative: size > 0 ? value / size : null, kind: 'estimated' } }
export { type Fn, fn }
