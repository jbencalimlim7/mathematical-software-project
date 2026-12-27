import type { MathfieldElement } from 'mathlive'

/** `start` to `end` is the whole logarithm sign with its base. `base` is what the base holds, or null when none is written. */
interface Log { start: number; end: number; base: [number, number] | null }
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
  return { start: i, end, base }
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
