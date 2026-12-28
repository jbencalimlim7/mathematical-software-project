import type { Scheme } from '../numerical/types'
import { show } from '../measure/amount'
import type { Net, Part } from './net'

/** Places a circuit on paper. Nodes stand from left to right on a rail, with ground below. Parts with three or more ends carry the names of their nodes. */
const GAP = 104, COL = 92, TOP = 50, DEEP = 128, LIFT = 52
export function scheme(N: Net, says: (node: string) => string = () => '', box = 'lines', title = 'The circuit'): Scheme {
  const two = N.parts.filter(p => !'OQMT'.includes(p.k)), many = N.parts.filter(p => 'OQMT'.includes(p.k)), G = N.ground, order: string[] = [], first = two.find(p => p.k === 'V' || p.k === 'I') ?? two[0]
  // Breadth first from the source, so that neighbors stand side by side
  const next = (q: string) => [...two.filter(p => p.n[0] === q || p.n[1] === q).flatMap(p => p.n.slice(0, 2)), ...many.filter(p => p.n.includes(q)).flatMap(p => p.n)], walk = (from: string) => { const go = [from]; while (go.length) { const q = go.shift()!; if (q === G || order.includes(q)) continue; order.push(q); go.push(...next(q)) } }
  if (first) first.n.slice(0, 2).forEach(q => { if (q !== G && !order.length) walk(q) }); N.nodes.forEach(walk)
  let long = 0; const down = (q: string) => two.filter(p => p.n[0] === q && p.n[1] === G || p.n[1] === q && p.n[0] === G), spans = two.filter(p => p.n[0] !== G && p.n[1] !== G && p.n[0] !== p.n[1]).map(p => { const a = order.indexOf(p.n[0]), b = order.indexOf(p.n[1]); return { p, a: Math.min(a, b), b: Math.max(a, b), flip: a > b, level: -1 } }).sort((x, y) => x.b - x.a - (y.b - y.a))
  for (const s of spans) { let l = s.b - s.a === 1 ? 0 : 1; while (spans.some(o => o !== s && o.level === l && o.a < s.b && s.a < o.b)) l++; s.level = l }
  const most = Math.max(0, ...spans.map(s => s.level)), y0 = TOP + most * LIFT, yG = y0 + DEEP, wires: [number, number][][] = [], dots: [number, number][] = [], tags: Scheme['tags'] = [], parts: Scheme['parts'] = [], at = new Map<string, [number, number]>(); let x = 46
  const put = (p: Part, px: number, py: number, turn: number) => parts.push({ k: p.k, at: [px, py], turn, name: p.name, value: valueText(p), line: p.line, ...(p.down && { down: true }) })
  for (const q of order) {
    const l = down(q), wide = l.map(p => Math.max(p.name.length * 7.5, valueText(p).length * 6.6) + 40), px = l.map((_, i) => x + wide.slice(0, i).reduce((u, v) => u + Math.max(COL, v), 0)), x1 = px[l.length - 1] ?? x; at.set(q, [x, x1]); if (x1 > x) wires.push([[x, y0], [x1, y0]])
    l.forEach((p, i) => { const u = px[i]; wires.push([[u, y0], [u, y0 + 38]], [[u, yG - 38], [u, yG]]); put(p, u, (y0 + yG) / 2, p.n[0] === q ? 90 : 270); if (i || spans.some(s => order[s.a] === q || order[s.b] === q)) dots.push([u, y0]) })
    const tag = `${q}${says(q) ? `: ${says(q)}` : ''}`; long = Math.max(0, tag.length * 6.4 - 76 - (x1 - x), (wide[l.length - 1] ?? 0) - GAP); tags.push({ at: [x + 6, y0 + 23], text: tag }); x = x1 + GAP + long
  }
  const shunts = parts.map(p => p.at[0]); if (shunts.length) { wires.push([[Math.min(...shunts), yG], [Math.max(...shunts), yG]]) }
  for (const s of spans) {
    const xa = at.get(order[s.a])![1], xb = at.get(order[s.b])![0], y = y0 - s.level * LIFT, l = s.level * 7, a = s.level ? xa + (s.a === s.b - 1 ? 8 : 0) + l - 7 : xa, b = s.level ? xb - (s.a === s.b - 1 ? 8 : 0) - l + 7 : xb, gaps = order.slice(s.a, s.b).map((q, i) => (at.get(q)![1] + at.get(order[s.a + i + 1])![0]) / 2), mid = gaps.length > 1 ? gaps.reduce((u, v) => (Math.abs(v - (a + b) / 2) < Math.abs(u - (a + b) / 2) - 1 ? v : u)) : (a + b) / 2 // away from the wires of other levels
    if (s.level) { wires.push([[xa, y0], [a, y0], [a, y], [mid - 28, y]], [[mid + 28, y], [b, y], [b, y0], [xb, y0]]) } else wires.push([[a, y], [mid - 28, y]], [[mid + 28, y], [b, y]])
    put(s.p, mid, y, s.flip ? 180 : 0)
  }
  const hit = shunts.length > 0, base = hit ? yG + 34 : order.length > 1 || spans.length ? y0 + 30 : 0, per = Math.max(1, Math.floor((Math.max(x - GAP + 70, 520) - 20) / 170)), w = Math.max(x - GAP + 70, 200, many.length ? Math.min(many.length, per) * 170 + 30 : 0)
  // Parts with more ends stand below, and their pins carry the names of the nodes
  many.forEach((p, i) => parts.push({ k: p.k, at: [90 + (i % per) * 170, base + 56 + Math.floor(i / per) * 128], turn: 0, name: p.name, value: valueText(p), line: p.line, pins: p.n, ...(p.down && { down: true }) }))
  const h = Math.max(base, ...parts.filter(p => p.pins).map(p => p.at[1] + 72)); return { title, w: Math.ceil(w), h, parts, wires, dots, tags, grounds: hit ? [[Math.min(...shunts), yG]] : [], box, lines: N.lines }
}
function valueText(p: Part): string { const t = p.text.replace(/\s+/g, ' ').trim(); if (p.k === 'D' || p.k === 'O') return ''; if (p.k === 'S') return `${p.on ? 'closes' : 'opens'}${p.at ? ` at ${+(p.at * 1000).toPrecision(4)} ms` : ''}`; if (p.k === 'M') return `K ${p.p.k}, Vt ${p.p.vt}`; if (p.k === 'Q') return `β ${p.p.beta}`; const u = { R: 'Ω', L: 'H', C: 'F', V: 'V', I: 'A' }[p.k as 'R']; return /^[-+]?[\d.]+(?:e[-+]?\d+)?$/.test(t) && u ? show(Number(t), u, 5) : /^[\d.]+(?:Meg|[kMmunµp])$/.test(t) && u ? `${t.replace(/([A-Za-zµ]+)$/, ' $1')}${u}` : t.length > 17 ? `${t.slice(0, 16)}…` : t }
