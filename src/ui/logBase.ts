import type { MathfieldElement } from 'mathlive'

/** `start` to `end` is the whole logarithm sign with its base. `base` is what the base holds, or null when none is written. */
interface Log { start: number; end: number; base: [number, number] | null; power: [number, number] | null }
const isLog = (tex?: string) => !!tex && /^\\log(?![a-zA-Z])/.test(tex)
/** The box around the items from a to b, on screen. */
function area(f: MathfieldElement, a: number, b: number) {
  const r = Array.from({ length: b - a }, (_, i) => f.getElementInfo(a + 1 + i)?.bounds).filter(q => !!q && q.height > 0) as DOMRect[]
  return r.length ? { left: Math.min(...r.map(q => q.left)), right: Math.max(...r.map(q => q.right)), top: Math.min(...r.map(q => q.top)), bottom: Math.max(...r.map(q => q.bottom)) } : null
}
/** The logarithm sign that ends at `end`. Its base and its power come just before it, one level deeper. */
function logAt(f: MathfieldElement, end: number): Log {
  const info = f.getElementInfo(end)!, depth = info.depth ?? 0, parts: [number, number][] = []
  let i = end - 1, stop = end - 1
  for (; i >= 0 && (f.getElementInfo(i)?.depth ?? 0) > depth; i--) {
    const q = f.getElementInfo(i)!
    if (q.depth === depth + 1 && !q.latex) { parts.push([i, stop]); stop = i - 1 }
  }
  const low = /^\\log(?:\^(?:\{.*\}|\\?\w+))?_/.test(info.latex ?? '')
  // With a power as well, go by the text, and by the place on screen when both are the same
  const named = parts.filter(p => { const t = f.getValue(...p, 'latex'); return info.latex!.includes(`_{${t}}`) || info.latex!.includes(`_${t}`) })
  const base = low ? (named.length === 1 ? named : parts).sort((a, b) => (area(f, ...b)?.bottom ?? 0) - (area(f, ...a)?.bottom ?? 0))[0] ?? null : null
  return { start: i, end, base, power: parts.find(p => p !== base) ?? null }
}
/** The logarithm whose base is at this point of the screen. Without a base, the place where one goes counts. */
function logUnder(f: MathfieldElement, x: number, y: number): Log | null {
  const em = parseFloat(getComputedStyle(f).fontSize)
  for (let i = 1; i <= f.lastOffset; i++) {
    if (!isLog(f.getElementInfo(i)?.latex)) continue
    const log = logAt(f, i), word = area(f, i - 1, i), power = area(f, log.start, i - 1), edge = Math.min(word?.right ?? 0, log.end - log.start > 1 && power ? power.left : Infinity), b = log.base && log.base[1] > log.base[0] ? area(f, ...log.base) : null
    if (b ? x >= b.left - 0.25 * em && x <= b.right + 0.2 * em && y >= b.top - 0.1 * em && y <= b.bottom + 0.3 * em
      : !log.base && word && x >= edge - 0.25 * em && x <= edge + 0.4 * em && y >= (word.top + word.bottom) / 2 && y <= word.bottom + 0.4 * em) return log
  }
  return null
}
/** Deleting the base of a logarithm goes back to base 10 and keeps the logarithm. The 10 is marked, ready to type over.
 *  Deleting that 10 as well leaves a plain log. Gives false when the deletion is about something else. */
export function deleteLogBase(f: MathfieldElement, back: boolean, changed: () => void): boolean {
  const [from, to] = f.selection.ranges[0] ?? [f.position, f.position], s = Math.min(from, to), e = Math.max(from, to)
  let log: Log | null = null
  for (let i = 1; i <= f.lastOffset; i++) {
    if (!isLog(f.getElementInfo(i)?.latex)) continue
    const l = logAt(f, i), size = (q: Log) => q.base![1] - q.base![0]
    if (l.base && ((s >= l.base[0] && e <= l.base[1]) || (back && s === e && s === l.end)) && (!log || size(l) < size(log))) log = l
  }
  if (!log?.base) return false
  const [a, b] = log.base, mark = (r: [number, number]) => { f.selection = { ranges: [r], direction: 'forward' } }
  const depth = f.getElementInfo(a)?.depth, level = (i: number) => f.getElementInfo(i)?.depth === depth
  let [p, q] = s === e && s === log.end ? [b, b] : [s, e]
  // Inside a fraction or a power in the base, the editor's own way is right
  if (!level(p) || !level(q)) return false
  if (p === q && b > a) {
    // At the edge of the base, mark it first: the sign is safe
    if (p === (back ? a : b)) { mark(log.base); return true }
    if (back) do p--; while (!level(p)); else do q++; while (!level(q))
  }
  if (p !== a || q !== b) {
    // The editor would remove the whole logarithm with a part of its base
    const rest = [[a, p], [q, b]].filter(r => r[1] > r[0]).map(r => f.getValue(r[0], r[1], 'latex')).join(' ')
    mark(log.base); f.insert(rest, { format: 'latex', insertionMode: 'replaceSelection', selectionMode: 'after' }); f.position = p
    changed(); return true
  }
  const before = f.lastOffset, plain = s < e && b > a && f.getValue(a, b, 'latex') === '10'
  if (plain) {
    const power = log.power && f.getValue(...log.power, 'latex')
    mark([log.start, log.end]); f.insert(`\\log${power ? `^{${power}}` : ''}`, { format: 'latex', insertionMode: 'replaceSelection', selectionMode: 'after' })
    f.position = log.end + f.lastOffset - before
  } else {
    mark(log.base); f.insert('10', { format: 'latex', insertionMode: 'replaceSelection', selectionMode: 'after' })
    const now = logAt(f, log.end + f.lastOffset - before); if (now.base) mark(now.base)
  }
  changed()
  return true
}
/** An opening bracket after log2 or log_2 starts what the logarithm is of. In log2 the 2 becomes the base, for whole numbers from 2 up.
 *  In log_2 the cursor leaves the base when that is one number, letter or symbol. */
export function typeLogBase(f: MathfieldElement, changed: () => void) {
  if (!f.selectionIsCollapsed) return
  const end = f.position
  for (let k = 1; k <= f.lastOffset; k++) {
    const b = isLog(f.getElementInfo(k)?.latex) && logAt(f, k).base
    if (b && b[1] === end && b[1] > b[0] && /^(?:\d+(?:\.\d+)?|[a-zA-Z]|\\[a-z]+)$/i.test(f.getValue(b[0], b[1], 'latex').trim())) { f.position = k; return }
  }
  let i = end
  while (i > 0 && /^\d$/.test(f.getValue(i - 1, i, 'latex'))) i--
  const n = i < end ? f.getValue(i, end, 'latex') : ''
  if (!/^[1-9]\d*$/.test(n) || n === '1' || f.getElementInfo(i)?.latex !== '\\log') return
  const before = f.lastOffset
  f.selection = { ranges: [[i - 1, end]], direction: 'forward' }
  f.insert(`\\log_{${n}}`, { format: 'latex', insertionMode: 'replaceSelection', selectionMode: 'after' })
  // The editor stays inside the base. The bracket goes after it.
  f.position = end + f.lastOffset - before
  changed()
}
/** Selecting the base of a logarithm marks all of it, so that typing replaces it. A logarithm without a base shows its 10 first.
 *  A second click puts the cursor inside the base, as usual. */
export function editLogBase(f: MathfieldElement, changed: () => void) {
  let inside = false, from = [0, 0]
  const within = (l: Log | null) => !!l?.base && f.hasFocus() && f.position >= l.base[0] && f.position <= l.base[1]
  f.addEventListener('pointerdown', e => { from = [e.clientX, e.clientY]; inside = within(logUnder(f, e.clientX, e.clientY)) }, { capture: true })
  const pick = (x: number, y: number, again: boolean) => {
    // Right after a key, the new line may not be drawn yet, and nothing has a place on screen
    if (again && f.lastOffset > 0 && !f.getElementInfo(f.lastOffset)?.bounds) { requestAnimationFrame(() => requestAnimationFrame(() => pick(x, y, false))); return }
    let log = logUnder(f, x, y)
    if (!log) return
    if (!log.base) {
      const before = f.lastOffset, tex = f.getElementInfo(log.end)!.latex!
      f.selection = { ranges: [[log.start, log.end]], direction: 'forward' }
      f.insert(tex.replace('\\log', '\\log_{10}'), { format: 'latex', insertionMode: 'replaceSelection', selectionMode: 'after' })
      log = logAt(f, log.end + f.lastOffset - before); changed()
    }
    if (log.base) f.selection = { ranges: [log.base], direction: 'forward' }
  }
  // A drag marks part of the line, and is left alone
  f.addEventListener('click', e => { if (e.detail <= 1 && !inside && !e.shiftKey && Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 5) pick(e.clientX, e.clientY, true) })
}
