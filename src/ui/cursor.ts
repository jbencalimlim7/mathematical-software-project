import type { MathfieldElement } from 'mathlive'

/** One place in the line where the cursor can stand. `first` is the place before the first item of a part. The box is null for a place that the editor does not draw. */
export interface Place { depth: number; first: boolean; box: { left: number; right: number; top: number; bottom: number } | null }

/** The place above or below the one at `at`, or null. The editor's own command knows fractions and matrices only; this one also takes
 *  exponents, bases, the index of a root, and the limits of integrals and sums. `em` is the text size. */
export function placeVertical(p: Place[], at: number, up: boolean, em: number): number | null {
  // Where the cursor is on screen. An exponent as a whole has no box: it ends at its right edge, on the line of its base.
  const spot = (i: number) => {
    if (p[i].box) return { x: p[i].box.right, y: (p[i].box.top + p[i].box.bottom) / 2 }
    let b = i - 1, x = -Infinity
    for (; b >= 0 && p[b].depth > p[i].depth; b--) x = Math.max(x, p[b].box?.right ?? -Infinity)
    const base = p[b]?.box
    return base ? { x: Math.max(x, base.right), y: (base.top + base.bottom) / 2 } : null
  }
  const from = spot(at)
  if (!from) return null
  const nearest = (list: number[], reach = Infinity) => {
    let best: number | null = null, least = Infinity
    for (const i of list) {
      const s = spot(i), dy = s && (up ? from.y - s.y : s.y - from.y), dx = s ? Math.abs(s.x - from.x) : 0
      if (dy !== null && dy > 0.12 * em && dx <= reach && dx + 2 * dy <= least) { best = i; least = dx + 2 * dy }
    }
    return best
  }
  // Out from the innermost part: first the other parts of the same item, such as the bottom of the fraction, then the line that the item stands in
  for (let i = at; p[i].depth > 0;) {
    const d = p[i].depth
    let start = i, a = i, owner = i
    while (!(p[start].first && p[start].depth === d)) start--
    while (a > 0 && p[a - 1].depth >= d) a--
    while (p[owner].depth >= d) owner++
    let end = start + 1
    while (end < owner && !(p[end].first && p[end].depth === d)) end++
    const others = Array.from({ length: owner - a }, (_, k) => a + k).filter(k => p[k].depth === d && (k < start || k >= end))
    const to = nearest(others) ?? nearest([owner])
    if (to !== null) return to
    i = owner
  }
  // Into a part beside the cursor, such as the exponent of the last letter
  return nearest(p.flatMap((q, i) => (q.depth > p[at].depth ? [i] : [])), 0.8 * em)
}
/** Moves the cursor up or down. An empty box is marked, ready to type over. */
export function moveVertical(f: MathfieldElement, up: boolean) {
  const info = Array.from({ length: f.lastOffset + 1 }, (_, i) => f.getElementInfo(i))
  const to = placeVertical(info.map(q => ({ depth: q?.depth ?? 0, first: !q?.latex, box: q?.bounds ?? null })), f.position, up, parseFloat(getComputedStyle(f).fontSize))
  if (to === null) return
  const empty = [to, to + 1].find(i => info[i]?.latex?.startsWith('\\placeholder') && (i === to || !info[to]?.latex))
  if (empty) f.selection = { ranges: [[empty - 1, empty]], direction: 'forward' }
  else f.position = to
}
