import { type Item, type Film, marksOf } from './play'

/** Sorting methods that count their comparisons and their moves. */
export type SortId = 'bubble' | 'select' | 'insert' | 'shell' | 'merge' | 'quick' | 'heap' | 'count' | 'radix'
export const SORTS: { id: SortId; name: string; about: string; group: string; best: string; usual: string; worst: string; stable: boolean; space: string; whole?: boolean }[] = [
  { id: 'insert', name: 'Insertion sort', about: 'Puts each value into its place among the ones before it. Very good for short or nearly sorted lists.', group: 'Simple', best: 'n', usual: 'n²', worst: 'n²', stable: true, space: '1' },
  { id: 'select', name: 'Selection sort', about: 'Looks for the smallest value that is left and puts it next. Few moves, many comparisons.', group: 'Simple', best: 'n²', usual: 'n²', worst: 'n²', stable: false, space: '1' },
  { id: 'bubble', name: 'Bubble sort', about: 'Exchanges neighbors that are in the wrong order, until none are left.', group: 'Simple', best: 'n', usual: 'n²', worst: 'n²', stable: true, space: '1' },
  { id: 'shell', name: 'Shell sort', about: 'Insertion sort over large distances first, then over smaller ones.', group: 'Fast', best: 'n log n', usual: 'depends on the gaps', worst: 'n²', stable: false, space: '1' },
  { id: 'merge', name: 'Merge sort', about: 'Sorts both halves, then merges them.', group: 'Fast', best: 'n log n', usual: 'n log n', worst: 'n log n', stable: true, space: 'n' },
  { id: 'quick', name: 'Quicksort', about: 'Splits the list at a pivot into smaller and larger values. The pivot is the middle one of three.', group: 'Fast', best: 'n log n', usual: 'n log n', worst: 'n²', stable: false, space: 'log n' },
  { id: 'heap', name: 'Heapsort', about: 'Builds a heap with the largest value on top, and takes the top off again and again.', group: 'Fast', best: 'n log n', usual: 'n log n', worst: 'n log n', stable: false, space: '1' },
  { id: 'count', name: 'Counting sort', about: 'Counts how often each whole number appears. It never compares two values.', group: 'Without comparisons', best: 'n + range', usual: 'n + range', worst: 'n + range', stable: true, space: 'n + range', whole: true },
  { id: 'radix', name: 'Radix sort', about: 'Sorts whole numbers by the last digit, then by the one before it, and so on.', group: 'Without comparisons', best: 'n × digits', usual: 'n × digits', worst: 'n × digits', stable: true, space: 'n', whole: true },
]
export function sortWith(id: SortId, list: Item[], film: Film): { out: Item[]; cmp: number; moves: number } {
  const a = list.slice(), n = a.length, done = new Set<number>(); let cmp = 0, moves = 0
  const shot = (say: string, ...m: Parameters<typeof marksOf>) => film.add(() => ({ say, n: [cmp, moves], bars: a.map(q => q.v), text: a.map(q => q.t), marks: { ...marksOf(...[...done].map(i => [i, 'done'] as [number, 'done'])), ...marksOf(...m) } }))
  const less = (i: number, j: number) => { cmp++; const y = a[i].v < a[j].v; shot(`Is ${a[i].t} smaller than ${a[j].t}? ${y ? 'Yes.' : 'No.'}`, [i, 'look'], [j, 'look']); return y }
  const swap = (i: number, j: number) => { if (i === j) return; [a[i], a[j]] = [a[j], a[i]]; moves += 2; shot(`Exchange ${a[j].t} and ${a[i].t}.`, [i, 'move'], [j, 'move']) }
  shot('The list at the start.')
  if (id === 'bubble') { for (let end = n - 1; end > 0;) { let last = 0; for (let i = 0; i < end; i++) if (less(i + 1, i)) { swap(i, i + 1); last = i } for (let i = last + 1; i <= end; i++) done.add(i); end = last } }
  else if (id === 'select') for (let i = 0; i < n - 1; i++) { let m = i; for (let j = i + 1; j < n; j++) if (less(j, m)) m = j; swap(i, m); done.add(i) }
  else if (id === 'insert' || id === 'shell') {
    const gaps = [1]; if (id === 'shell') { while (gaps[0] * 3 + 1 < n) gaps.unshift(gaps[0] * 3 + 1) }
    for (const g of gaps) { if (id === 'shell') shot(`Now compare values that are ${g} ${g === 1 ? 'place' : 'places'} apart.`); for (let i = g; i < n; i++) for (let j = i; j >= g && less(j, j - g); j -= g) swap(j, j - g) }
  } else if (id === 'merge') {
    const go = (l: number, r: number) => { if (r - l < 2) return; const m = (l + r) >> 1; go(l, m); go(m, r); const b: Item[] = []; let i = l, j = m; while (i < m && j < r) b.push(less(j, i) ? a[j++] : a[i++]); while (i < m) b.push(a[i++]); while (j < r) b.push(a[j++]); b.forEach((q, k) => { a[l + k] = q; moves++ }); shot(`Merge places ${l + 1} to ${m} with ${m + 1} to ${r}.`, ...b.map((_, k) => [l + k, 'move'] as [number, 'move'])) }
    go(0, n)
  } else if (id === 'quick') {
    const todo: [number, number][] = [[0, n - 1]]
    while (todo.length) {
      const [l, r] = todo.pop()!; if (l > r) continue; if (l === r) { done.add(l); continue }
      const m = (l + r) >> 1; if (less(m, l)) swap(m, l); if (less(r, l)) swap(r, l); if (r - l === 1) { done.add(l); done.add(r); continue } if (less(r, m)) swap(r, m); if (r - l === 2) { done.add(l); done.add(m); done.add(r); continue }
      swap(m, r - 1); const p = r - 1; shot(`${a[p].t} is the pivot for places ${l + 1} to ${r + 1}.`, [p, 'best']); let i = l, j = p
      for (;;) { while (less(++i, p)); while (j > l + 1 && less(p, --j)); if (i >= j) break; swap(i, j) } swap(i, p); done.add(i); todo.push([i + 1, r], [l, i - 1])
    }
  } else if (id === 'heap') {
    const sink = (i: number, end: number) => { for (;;) { let m = i; const l = 2 * i + 1; if (l < end && less(m, l)) m = l; if (l + 1 < end && less(m, l + 1)) m = l + 1; if (m === i) return; swap(i, m); i = m } }
    for (let i = (n >> 1) - 1; i >= 0; i--) sink(i, n); shot('Now the list is a heap: no value is larger than the one above it.'); for (let e = n - 1; e > 0; e--) { swap(0, e); done.add(e); sink(0, e) }
  } else if (id === 'count') {
    const lo = Math.min(...a.map(q => q.v)), hi = Math.max(...a.map(q => q.v)), c = Array.from({ length: n ? hi - lo + 1 : 0 }, () => [] as Item[]); a.forEach((q, i) => { c[q.v - lo].push(q); shot(`Count ${q.t}. It was seen ${c[q.v - lo].length === 1 ? 'once' : `${c[q.v - lo].length} times`} so far.`, [i, 'look']) }); let k = 0; for (const g of c) for (const q of g) { a[k] = q; moves++; done.add(k); shot(`Write ${q.t} at place ${k + 1}.`, [k, 'move']); k++ }
  } else {
    const lo = Math.min(0, ...a.map(q => q.v)); let p = 1; const top = Math.max(...a.map(q => q.v - lo), 0); do { const b = Array.from({ length: 10 }, () => [] as Item[]); a.forEach((q, i) => { const d = Math.floor((q.v - lo) / p) % 10; b[d].push(q); shot(`${q.t}${lo < 0 ? ` (moved up to ${q.v - lo})` : ''} has the digit ${d} at place ${String(p).length} from the right.`, [i, 'look']) }); b.flat().forEach((q, i) => { a[i] = q; moves++ }); shot(`Collect the values by that digit.`, ...a.map((_, i) => [i, 'move'] as [number, 'move'])); p *= 10 } while (p <= top)
  }
  film.last({ say: 'Sorted.', n: [cmp, moves], bars: a.map(q => q.v), text: a.map(q => q.t), marks: marksOf(...a.map((_, i) => [i, 'done'] as [number, 'done'])) }); return { out: a, cmp, moves }
}
