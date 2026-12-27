import type { Machine } from './machine'

/** The radius of a state in the drawing. */
export const R = 26
type P = [number, number]
export interface Arrow { from: number; to: number; /** Places of its rules in the machine. */ rules: number[]; path: string; tip: string; label: P; anchor: 'start' | 'middle' | 'end'; /** Labels grow up, down, or both ways. */ grow: -1 | 0 | 1 }

/** Puts the states in columns by their distance from the start, and orders each column to follow the one before. */
export function arrange(m: Machine): Machine {
  const next = (id: number) => m.rules.filter(r => r.from === id).map(r => r.to), depth = new Map<number, number>()
  const walk = (first: number, d0: number) => { const line = [first]; depth.set(first, d0); for (const a of line) for (const b of next(a)) if (!depth.has(b)) { depth.set(b, depth.get(a)! + 1); line.push(b) } }
  const start = m.states.find(s => s.start) ?? m.states[0]
  if (start) walk(start.id, 0)
  for (const s of m.states) if (!depth.has(s.id)) walk(s.id, 0)
  const columns: number[][] = [], at = new Map<number, P>()
  for (const s of m.states) (columns[depth.get(s.id)!] ??= []).push(s.id)
  columns.forEach((c, x) => {
    const pull = (id: number) => { const p = m.rules.filter(r => r.to === id && at.has(r.from) && depth.get(r.from)! < x).map(r => at.get(r.from)![1]); return p.length ? p.reduce((a, b) => a + b, 0) / p.length : 0 }
    const order = c.map(id => ({ id, v: x ? pull(id) : 0 })).sort((a, b) => a.v - b.v)
    order.forEach(({ id }, i) => at.set(id, [x * 140, (i - (c.length - 1) / 2) * 120]))
  })
  return { ...m, states: m.states.map(s => ({ ...s, x: at.get(s.id)![0], y: Math.round(at.get(s.id)![1]) })) }
}

const n1 = (v: number) => v.toFixed(1)
const head = (x: number, y: number, a: number) => { const p = (d: number) => `${n1(x - 11 * Math.cos(a + d))},${n1(y - 11 * Math.sin(a + d))}`; return `${n1(x)},${n1(y)} ${p(0.42)} ${p(-0.42)}` }
const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))

/** The arrows of a machine. Rules between the same two states share one arrow, and an arrow bends when a state is in its way. */
export function arrows(m: Machine): Arrow[] {
  const at = new Map(m.states.map(s => [s.id, [s.x, s.y] as P])), groups = new Map<string, number[]>()
  m.rules.forEach((r, i) => { if (at.has(r.from) && at.has(r.to)) groups.set(`${r.from} ${r.to}`, [...(groups.get(`${r.from} ${r.to}`) ?? []), i]) })
  return [...groups].map(([key, rules]) => {
    const [from, to] = key.split(' ').map(Number), a = at.get(from)!, b = at.get(to)!
    if (from === to) return { from, to, rules, ...loop(m, from, a, at) }
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u: P = [(b[0] - a[0]) / d, (b[1] - a[1]) / d], n: P = [u[1], -u[0]], mid: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    const others = m.states.filter(s => s.id !== from && s.id !== to).map(s => [s.x, s.y] as P), ctrl = (h: number): P => [mid[0] + 2 * h * n[0], mid[1] + 2 * h * n[1]]
    const room = (h: number) => { const c = ctrl(h); let best = Infinity; for (let k = 1; k < 12; k++) { const t = k / 12, x = (1 - t) ** 2 * a[0] + 2 * t * (1 - t) * c[0] + t * t * b[0], y = (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * c[1] + t * t * b[1]; for (const o of others) best = Math.min(best, Math.hypot(o[0] - x, o[1] - y)) } return best }
    const tries = groups.has(`${to} ${from}`) ? [18, 45, 75, 110, 150] : [0, 40, -40, 75, -75, 110, -110, 150, -150], bend = tries.find(h => room(h) > R + 10) ?? tries.reduce((p, q) => (room(q) > room(p) + 1 ? q : p)), c = ctrl(bend)
    const edge = (p: P): P => { const l = Math.hypot(c[0] - p[0], c[1] - p[1]) || 1; return [p[0] + (R * (c[0] - p[0])) / l, p[1] + (R * (c[1] - p[1])) / l] }, s = edge(a), e = edge(b), angle = Math.atan2(b[1] - c[1], b[0] - c[0]), side = bend < 0 ? -1 : 1, o: P = [n[0] * side, n[1] * side]
    // The label stands on the outer side of the bend. On a straight arrow that is above it.
    const up = bend === 0 && (o[1] > 0.01 || (Math.abs(o[1]) <= 0.01 && o[0] < 0)) ? -1 : 1, ox = o[0] * up, oy = o[1] * up
    // The middle of the drawn curve, which begins and ends at the edges of the circles
    const top: P = [(s[0] + 2 * c[0] + e[0]) / 4, (s[1] + 2 * c[1] + e[1]) / 4]
    return { from, to, rules, path: `M${n1(s[0])},${n1(s[1])}Q${n1(c[0])},${n1(c[1])} ${n1(e[0] - 6 * Math.cos(angle))},${n1(e[1] - 6 * Math.sin(angle))}`, tip: head(e[0], e[1], angle), label: [top[0] + 9 * ox, top[1] + 9 * oy], anchor: ox > 0.5 ? 'start' : ox < -0.5 ? 'end' : 'middle', grow: oy < -0.4 ? -1 : oy > 0.4 ? 1 : 0 }
  })
}
function loop(m: Machine, id: number, [x, y]: P, at: Map<number, P>): Pick<Arrow, 'path' | 'tip' | 'label' | 'anchor' | 'grow'> {
  const busy = m.rules.flatMap(r => { const o = r.from === id && r.to !== id ? r.to : r.to === id && r.from !== id ? r.from : null, p = o === null ? undefined : at.get(o); return p ? [Math.atan2(p[1] - y, p[0] - x)] : [] })
  if (m.states.find(s => s.id === id)!.start) busy.push(Math.PI)
  const free = (a: number) => Math.min(Math.PI, ...busy.map(b => turn(a, b))), all = [-Math.PI / 2, Math.PI / 2, 0, Math.PI], a = all.find(q => free(q) > 0.95) ?? all.reduce((p, q) => (free(q) > free(p) ? q : p))
  const p = (q: number, l: number): P => [x + l * Math.cos(q), y + l * Math.sin(q)], s = p(a - 0.42, R), e = p(a + 0.42, R), c = p(a - 0.62, R + 50), d = p(a + 0.62, R + 50), into = Math.atan2(e[1] - d[1], e[0] - d[0]), far = p(a, R + 40), f = ([v, w]: P) => `${n1(v)},${n1(w)}`
  return { path: `M${f(s)}C${f(c)} ${f(d)} ${f([e[0] - 6 * Math.cos(into), e[1] - 6 * Math.sin(into)])}`, tip: head(e[0], e[1], into), label: far, anchor: Math.abs(Math.cos(a)) < 0.5 ? 'middle' : Math.cos(a) > 0 ? 'start' : 'end', grow: Math.sin(a) < -0.5 ? -1 : Math.sin(a) > 0.5 ? 1 : 0 }
}
/** The space that a drawing takes, with room for loops and labels. */
export function extent(m: Machine): [number, number, number, number] {
  if (!m.states.length) return [-100, -100, 100, 100]
  const labels = arrows(m).map(a => ({ a, tall: 18 * (m.kind === 'fa' ? 1 : Math.min(7, a.rules.length)) })), x = m.states.map(s => s.x), y = m.states.map(s => s.y)
  return [Math.min(...x.map(v => v - R - 40), ...labels.map(l => l.a.label[0] - 40)), Math.min(...y.map(v => v - R - 14), ...labels.map(l => l.a.label[1] - (l.a.grow < 0 ? l.tall : l.a.grow ? 0 : l.tall / 2) - 8)), Math.max(...x.map(v => v + R + 20), ...labels.map(l => l.a.label[0] + 40)), Math.max(...y.map(v => v + R + 14), ...labels.map(l => l.a.label[1] + (l.a.grow > 0 ? l.tall : l.a.grow ? 0 : l.tall / 2) + 12))]
}
