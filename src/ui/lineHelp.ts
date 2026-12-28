import type { MathfieldElement } from 'mathlive'
import { ALIASES, FUNCTIONS } from '../engine/functions'
import { ROOTS } from './keys'

const depth = (f: MathfieldElement, i: number) => f.getElementInfo(i)?.depth ?? 0
/** The unit that the cursor is in: 5_km is a number with a subscript. A subscript behind a letter is an index. */
function unitAround(f: MathfieldElement): { start: number; end: number; tex: string } | null {
  let p = f.position
  while (depth(f, p) > 0) {
    let j = p + 1; while (j <= f.lastOffset && depth(f, j) >= depth(f, p)) j++
    if (j > f.lastOffset) return null
    const tex = f.getElementInfo(j)?.latex ?? ''
    if (/^_/.test(tex)) {
      let s = j - 1; while (s > 0 && depth(f, s) > depth(f, j)) s--
      const before = f.getElementInfo(s)?.latex ?? ''
      return /[a-zA-Z]$/.test(before) && !/^\\(?:times|cdot|to|rightarrow|div|operatorname\{to\})$/.test(before) ? null : { start: s, end: j, tex }
    }
    p = j
  }
  return null
}
/** A sign that cannot belong to a unit goes after it, so that 5_km+300_m can be typed without arrow keys. */
export function leaveUnit(f: MathfieldElement, key: string, changed: () => void) {
  if (!f.selectionIsCollapsed || !/^[-+*=<>,) \d]$/.test(key)) return
  const u = unitAround(f)
  if (!u) {
    // 5_km to mi: the word becomes an arrow
    const p = f.position
    if (key === ' ' && p > 2 && f.getElementInfo(p)?.latex === 'o' && f.getElementInfo(p - 1)?.latex === 't' && /^_/.test(f.getElementInfo(p - 2)?.latex ?? '')) { f.selection = { ranges: [[p - 2, p]], direction: 'forward' }; f.insert('\\to', { format: 'latex', insertionMode: 'replaceSelection', selectionMode: 'after' }); changed() }
    return
  }
  const fresh = !f.getElementInfo(f.position)?.latex
  if (/^\d$/.test(key)) {
    // 100_km/2: the 2 shows that the whole quantity is divided, and not the unit
    const m = fresh && /^_\{?\\frac\{([\s\S]+)\}\{(?:\\placeholder\{\})?\}\}?$/.exec(u.tex); if (!m) return
    let s = u.start; while (s > 0 && /^[\d.]$/.test(f.getElementInfo(s)?.latex ?? '')) s--
    const n = f.getValue(s, u.start, 'latex')
    f.selection = { ranges: [[s, u.end]], direction: 'forward' }
    f.insert(`\\frac{${n}_{${m[1]}}}{#?}`, { format: 'latex', insertionMode: 'replaceSelection', selectionMode: 'placeholder' }); changed(); return
  }
  if (key === '-' && fresh || /[(]/.test(u.tex) && /[*) ]/.test(key)) return
  f.position = u.end
}

/** 3, a space, 5 and / make the mixed number 3 5/4. Without this the space is lost, and the line shows 35/4. `gap` is where the space was. */
export function typeMixed(f: MathfieldElement, key: string, gap: number, changed: () => void): { gap: number; done: boolean } {
  const digit = (i: number) => /^\d$/.test(f.getElementInfo(i)?.latex ?? ''), p = f.position, none = { gap: -1, done: false }
  if (!f.selectionIsCollapsed || unitAround(f)) return none
  if (key === ' ') { let s = p; while (s > 0 && digit(s)) s--; return digit(p) && !/^[.\\]?[.a-zA-Z]$/.test(f.getElementInfo(s)?.latex ?? '') ? { gap: p, done: false } : none }
  if (gap < 0) return none
  if (/^\d$/.test(key)) return { gap, done: false }
  if (key !== '/' || p <= gap || !Array.from({ length: p - gap }, (_, i) => digit(gap + 1 + i)).every(Boolean)) return none
  const top = f.getValue(gap, p, 'latex')
  f.selection = { ranges: [[gap, p]], direction: 'forward' }
  f.insert(`\\frac{${top}}{#?}`, { format: 'latex', insertionMode: 'replaceSelection', selectionMode: 'placeholder' }); changed()
  return { gap: -1, done: true }
}

export interface Hint { name: string; eg?: string; doc: string; tex: string }
export const insertion = (name: string) => `\\operatorname{${name}}\\left(${Array.from({ length: Math.max(1, Math.min(FUNCTIONS[name].n[0], 5)) }, () => '#?').join(',')}\\right)`
const NAMES = Object.keys(FUNCTIONS).filter(n => FUNCTIONS[n].eg && n !== 'approx').sort((a, b) => a.length - b.length || (a < b ? -1 : 1))
const OWN: Record<string, string> = { arcsin: 'asin', arccos: 'acos', arctan: 'atan', lor: 'or', land: 'and', bmod: 'mod' }
/** The word before the cursor and the place where it starts. */
function wordAt(f: MathfieldElement): { word: string; start: number } | null {
  if (!f.selectionIsCollapsed || unitAround(f)) return null
  let i = f.position, word = ''; const d = depth(f, i)
  for (; i > 0 && depth(f, i) === d; i--) { const t = f.getElementInfo(i)?.latex ?? '', m = /^([a-zA-Z])$|^\\(?:operatorname|mathrm)\{([a-zA-Z0-9]+)\}$|^\\([a-z]{2,})$/.exec(t); if (!m || m[3] && !(m[3] in FUNCTIONS || m[3] in OWN || ['in', 'to', 'sum', 'prod', 'int'].includes(m[3]))) break; word = (m[1] ?? m[2] ?? OWN[m[3]] ?? m[3]) + word; if (word.length > 20) break }
  return word.length > 1 ? { word, start: i } : null
}
/** Functions that start with the word before the cursor. */
export function hintsAt(f: MathfieldElement): Hint[] {
  const w = wordAt(f); if (!w) return []
  for (let k = 0; k <= w.word.length - 2; k++) {
    const t = w.word.slice(k).toLowerCase(), hit = NAMES.filter(n => n.toLowerCase().startsWith(t))
    if (hit.length) return hit.slice(0, 4).map(name => ({ name, eg: FUNCTIONS[name].eg, doc: FUNCTIONS[name].doc, tex: ROOTS[name]?.[0][1] ?? insertion(name) }))
  }
  return []
}
/** Writes a function in place of the letters that were typed for it. */
export function complete(f: MathfieldElement, h: Hint, changed: () => void) {
  const w = wordAt(f); if (!w) return
  let start = w.start, rest = w.word
  while (rest.length > 2 && !h.name.toLowerCase().startsWith(rest.toLowerCase())) { rest = rest.slice(1); start++ }
  f.selection = { ranges: [[start, f.position]], direction: 'forward' }
  f.insert(h.tex, { focus: true, format: 'latex', insertionMode: 'replaceSelection', selectionMode: 'placeholder' }); changed()
}
/** Names of functions are written upright as soon as they are typed. Names that the editor knows keep their own form. */
export const namesInLine = (known: object) => Object.fromEntries([...Object.keys(FUNCTIONS), ...Object.keys(ALIASES).filter(n => /^arc?(?:sin|cos|tan|cot|sec|csc?)h?$/.test(n))].filter(n => n.length > 2 && !(n in known)).map(n => [n, `\\operatorname{${n}}`]))
