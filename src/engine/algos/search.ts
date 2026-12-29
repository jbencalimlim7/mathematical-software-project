import { type Film, type Item, marksOf } from './play'

/** Looking for a value in a list, and for a word in a text. */
export function findIn(id: 'linear' | 'binary' | 'guess', a: Item[], x: Item, film: Film): { at: number; cmp: number } {
  let cmp = 0; const n = a.length, out = (l: number, r: number) => a.map((_, i) => i).filter(i => i < l || i > r).map(i => [i, 'dim'] as [number, 'dim']), shot = (say: string, ...m: Parameters<typeof marksOf>) => film.add(() => ({ say, n: [cmp], bars: a.map(q => q.v), text: a.map(q => q.t), marks: marksOf(...m) })), end = (at: number, m: Parameters<typeof marksOf> = []) => { film.last({ say: at < 0 ? `${x.t} is not in the list.` : `Found ${x.t} at place ${at + 1}.`, n: [cmp], bars: a.map(q => q.v), text: a.map(q => q.t), marks: marksOf(...(at < 0 ? a.map((_, i) => [i, 'dim'] as [number, 'dim']) : [...m, [at, 'done'] as [number, 'done']])) }); return { at, cmp } }
  shot(`Look for ${x.t}.`)
  if (id === 'linear') { for (let i = 0; i < n; i++) { cmp++; shot(`Place ${i + 1} holds ${a[i].t}. ${a[i].v === x.v ? 'That is it.' : 'Go on.'}`, ...out(i, n), [i, 'look']); if (a[i].v === x.v) return end(i, out(i, n)) } return end(-1) }
  let l = 0, r = n - 1
  while (l <= r) {
    if (id === 'guess' && (x.v < a[l].v || x.v > a[r].v)) break
    const m = id === 'binary' ? (l + r) >> 1 : a[r].v === a[l].v ? l : l + Math.floor(((x.v - a[l].v) * (r - l)) / (a[r].v - a[l].v)); cmp++; const hit = a[m].v === x.v
    shot(`Places ${l + 1} to ${r + 1} are left. ${id === 'binary' ? 'The middle' : 'The guess'} is place ${m + 1} with ${a[m].t}. ${hit ? 'That is it.' : a[m].v < x.v ? 'It is too small, so everything up to it is out.' : 'It is too large, so everything from it on is out.'}`, ...out(l, r), [m, 'look']); if (hit) return end(m, out(l, r)); if (a[m].v < x.v) l = m + 1; else r = m - 1
  }
  return end(-1)
}
/** For each place of the word: how long the longest beginning is that also ends there. */
export function borders(p: string): number[] { const f = [0]; for (let i = 1, k = 0; i < p.length; i++) { while (k && p[i] !== p[k]) k = f[k - 1]; if (p[i] === p[k]) k++; f.push(k) } return f }
export function findWord(id: 'naive' | 'kmp' | 'skip', t: string, p: string, film: Film): { at: number[]; cmp: number } {
  const n = t.length, m = p.length, at: number[] = []; let cmp = 0; const shot = (say: string, s: number, j: number, ok: boolean | null) => film.add(() => ({ say, n: [cmp, at.length], rows: [{ name: 'Text', cells: [...t] }, { name: 'Word', cells: Array.from({ length: n }, (_, i) => p[i - s] ?? '') }], marks: marksOf(...at.flatMap(a => [...p].map((_, i) => [`0,${a + i}`, 'done'] as [string, 'done'])), ...(j >= 0 ? [[`0,${s + j}`, ok ? 'look' : 'move'], [`1,${s + j}`, ok ? 'look' : 'move']] as [string, 'look' | 'move'][] : [])) }))
  const same = (s: number, j: number) => { cmp++; const ok = t[s + j] === p[j]; shot(ok ? `“${p[j]}” fits at place ${s + j + 1}.` : `“${t[s + j]}” is not “${p[j]}”.`, s, j, ok); return ok }, hit = (s: number) => { at.push(s); shot(`Found the word at place ${s + 1}.`, s, -1, null) }
  if (id === 'naive') for (let s = 0; s + m <= n; s++) { let j = 0; while (j < m && same(s, j)) j++; if (j === m) hit(s) }
  else if (id === 'kmp') { const f = borders(p); let i = 0, k = 0; while (i < n) { if (same(i - k, k)) { i++; k++; if (k === m) { hit(i - m); k = f[k - 1] } } else if (k) { const old = k; k = f[k - 1]; shot(`The word moves on by ${old - k}. ${k ? `Its first ${k} ${k === 1 ? 'letter is' : 'letters are'} already known to fit.` : 'It starts again.'}`, i - k, -1, null) } else i++ } }
  else { const jump = new Map([...p].slice(0, -1).map((c, i) => [c, m - 1 - i])); for (let s = 0; s + m <= n;) { let j = m - 1; while (j >= 0 && same(s, j)) j--; if (j < 0) hit(s); const g = jump.get(t[s + m - 1]) ?? m; s += g; if (s + m <= n) shot(`Jump on by ${g}, because of the letter “${t[s - g + m - 1]}” under the end of the word.`, s, -1, null) } }
  film.last({ say: at.length ? `The word is at ${at.length === 1 ? `place ${at[0] + 1}` : `the places ${at.map(a => a + 1).join(', ')}`}.` : 'The word is not in the text.', n: [cmp, at.length], rows: [{ name: 'Text', cells: [...t] }], marks: marksOf(...at.flatMap(a => [...p].map((_, i) => [`0,${a + i}`, 'done'] as [string, 'done']))) }); return { at, cmp }
}
