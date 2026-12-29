import { type KeyboardEvent, type PointerEvent, useEffect, useMemo, useRef, useState } from 'react'
import { arrange, type Edge, type Layout, type Net, nextId, nextName, type Node, show } from '../engine/graphs/graph'
import type { Look, Paint } from '../engine/graphs/algos'
import { useStore } from '../state/store'
import { Icon, IconBtn } from './bits'
import { savePicture } from './pictures'
import { Bad } from './form'

export type Pick = { node: number } | { edge: number } | null
const R = 18, TONES = ['var(--p0)', 'var(--p5)', 'var(--p2)', 'var(--p1)', 'var(--p4)', 'var(--p3)', 'var(--p6)']
export const tone = (l: Look) => (typeof l === 'number' ? TONES[l] ?? `hsl(${(l * 137.5) % 360} 55% 55%)` : l === 'now' ? 'var(--warn)' : l === 'bad' ? 'var(--bad)' : l === 'on' ? 'var(--good)' : l === 'seen' ? 'var(--accent)' : 'var(--text2)')
interface Line { e: Edge; d: string; at: [number, number]; tip: string }
/** The curve of every edge. Edges between the same two nodes bend away from each other. */
function lines(g: Net): Line[] {
  const by = new Map(g.nodes.map(n => [n.id, n])), pairs = new Map<string, Edge[]>(); g.edges.forEach(e => { const k = `${Math.min(e.from, e.to)} ${Math.max(e.from, e.to)}`; pairs.set(k, [...(pairs.get(k) ?? []), e]) })
  return [...pairs.values()].flatMap(l => l.map((e, i): Line => {
    const a = by.get(e.from)!, b = by.get(e.to)!, f = (v: number) => v.toFixed(1), head = (x: number, y: number, dx: number, dy: number) => { const m = Math.hypot(dx, dy) || 1, u = dx / m, v = dy / m; return `${f(x)},${f(y)} ${f(x - 11 * u - 5 * v)},${f(y - 11 * v + 5 * u)} ${f(x - 11 * u + 5 * v)},${f(y - 11 * v - 5 * u)}` }
    if (a === b) { const s = 1 + i * 0.45, x = a.x, y = a.y - R + 2, w = 17 * s, h = 40 * s; return { e, d: `M${f(x - 9)},${f(y)}C${f(x - w - 9)},${f(y - h)} ${f(x + w + 9)},${f(y - h)} ${f(x + 9)},${f(y)}`, at: [x, y - h * 0.75 - 6], tip: head(x + 9, y, -w, h) } }
    // Measured from the node with the lower number, so that arrows in both directions bend apart
    const flip = e.from > e.to ? -1 : 1, bend = (i - (l.length - 1) / 2) * 44 * flip, dx = b.x - a.x, dy = b.y - a.y, m = Math.hypot(dx, dy) || 1, cx = (a.x + b.x) / 2 - (dy / m) * bend, cy = (a.y + b.y) / 2 + (dx / m) * bend, u = Math.hypot(cx - a.x, cy - a.y) || 1, v = Math.hypot(b.x - cx, b.y - cy) || 1, x0 = a.x + ((cx - a.x) / u) * R, y0 = a.y + ((cy - a.y) / u) * R, x1 = b.x - ((b.x - cx) / v) * R, y1 = b.y - ((b.y - cy) / v) * R
    return { e, d: bend ? `M${f(x0)},${f(y0)}Q${f(cx)},${f(cy)} ${f(x1)},${f(y1)}` : `M${f(x0)},${f(y0)}L${f(x1)},${f(y1)}`, at: [(x0 + x1) / 4 + cx / 2, (y0 + y1) / 4 + cy / 2], tip: head(x1, y1, b.x - cx, b.y - cy) }
  }))
}
/** Nodes and edges without controls. Styles are on the elements, so that a saved picture keeps them. */
function Picture({ g, paint, sel, from }: { g: Net; paint?: Paint; sel?: Pick; from?: number | null }) {
  const list = useMemo(() => lines(g), [g]), nodes = useMemo(() => new Map(paint?.nodes), [paint]), edges = useMemo(() => new Map(paint?.edges), [paint]), labels = useMemo(() => new Map(paint?.labels), [paint])
  return <>
    {list.map(({ e, d, at, tip }) => { const l = edges.get(e.id), off = l === 'off', c = l === undefined || off ? 'var(--text2)' : tone(l), hot = l !== undefined && l !== 'off' && l !== 'seen', chosen = !!sel && 'edge' in sel && sel.edge === e.id
      return <g key={e.id} data-line={e.id} opacity={off ? 0.35 : 1}><path d={d} fill="none" stroke="transparent" strokeWidth={18} />{chosen && <path d={d} fill="none" stroke="var(--accent)" strokeOpacity={0.3} strokeWidth={10} />}<path d={d} fill="none" stroke={c} strokeWidth={hot ? 3.6 : 1.8} strokeDasharray={l === 'bad' ? '8 5' : undefined} />{g.directed && <polygon points={tip} fill={c} />}
        {g.weighted && <text x={at[0]} y={at[1] + 5} textAnchor="middle" style={{ font: '600 13.5px var(--body)', fill: 'var(--text)', paintOrder: 'stroke', stroke: 'var(--bg)', strokeWidth: 5 }}>{show(e.w)}</text>}</g> })}
    {g.nodes.map(n => { const l = nodes.get(n.id), c = l === undefined ? 'var(--accent)' : tone(l), chosen = !!sel && 'node' in sel && sel.node === n.id, t = labels.get(n.id), long = n.name.length > 3, size = 14
      return <g key={n.id} data-node={n.id} opacity={l === 'off' ? 0.45 : 1}>{(chosen || from === n.id) && <circle cx={n.x} cy={n.y} r={R + 6} fill="var(--accent)" fillOpacity={0.3} />}<circle cx={n.x} cy={n.y} r={R} fill="var(--surface)" stroke={c} strokeWidth={l === undefined || l === 'seen' ? 2 : 3.4} />{l !== undefined && l !== 'off' && <circle cx={n.x} cy={n.y} r={R} fill={c} fillOpacity={l === 'seen' ? 0.16 : 0.34} />}
        <text x={n.x} y={long ? n.y + R + 14 : n.y + 5} textAnchor="middle" style={{ font: `600 ${size}px var(--body)`, fill: 'var(--text)', ...(long && { paintOrder: 'stroke', stroke: 'var(--bg)', strokeWidth: 4 }) }}>{n.name}</text>
        {t !== undefined && <text x={n.x + (long ? 0 : R + 2)} y={long ? n.y + 4.5 : n.y - R + 2} textAnchor={long ? 'middle' : 'start'} style={{ font: '600 12px var(--body)', fill: 'var(--text)', paintOrder: 'stroke', stroke: 'var(--bg)', strokeWidth: long ? 0 : 4 }}>{t}</text>}</g> })}
  </>
}
type Tool = 'move' | 'node' | 'edge' | 'erase'
const TOOLS: [Tool, string, string][] = [['move', 'Select', 'Drag a node to move it. Select a node or an edge to change it. Double-click the empty plane to add a node.'], ['node', 'Node', 'Click the empty plane to add a node.'], ['edge', 'Edge', 'Drag from one node to another, or click them one after the other. Click the same node twice for a loop.'], ['erase', 'Delete', 'Click a node or an edge to delete it.']]
const LAYOUTS: [Layout | 'plain', string][] = [['force', 'Spread out'], ['circle', 'In a circle'], ['layers', 'In layers'], ['sides', 'Two sides'], ['plain', 'Without crossings']]
const clampK = (k: number) => Math.max(0.1, Math.min(4, k)), snap = (v: number) => Math.round(v / 5) * 5

/** The drawing area with its tools. `put` saves a changed graph; changes with the same tag are one step for undo. */
export function NetCanvas({ g, put, paint, sel, setSel, plain }: { g: Net; put: (g: Net, tag?: string) => void; paint?: Paint; sel: Pick; setSel: (s: Pick) => void; /** Draws it without crossings, where that is possible. */ plain: () => Net | null }) {
  const [tool, setTool] = useState<Tool>('move'), [live, setLive] = useState<Net | null>(null), [view, setView] = useState({ x: 0, y: 0, k: 1 }), [[w, h], setSize] = useState<[number, number]>([0, 0]), [from, setFrom] = useState<number | null>(null), [tip, setTip] = useState<[number, number] | null>(null), [typing, setTyping] = useState(false)
  const box = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null), shown = live ?? g, say = useStore(s => s.say)
  useEffect(() => { const o = new ResizeObserver(([e]) => setSize([e.contentRect.width, e.contentRect.height])); o.observe(box.current!); return () => o.disconnect() }, [])
  const fit = (q = g) => { if (!w || !q.nodes.length) return; const X = q.nodes.map(n => n.x), Y = q.nodes.map(n => n.y), x0 = Math.min(...X) - 45, x1 = Math.max(...X) + 45, y0 = Math.min(...Y) - 40, y1 = Math.max(...Y) + 40, k = clampK(Math.min(1.5, (w - 90) / (x1 - x0), Math.max(80, h - 140) / (y1 - y0))); setView({ k, x: (x0 + x1) / 2 + 20 / k, y: (y0 + y1) / 2 + 8 / k }) }
  useEffect(() => { fit(); setFrom(null) }, [g.name, w > 0])
  const local = (e: { clientX: number; clientY: number }): [number, number] => { const b = svg.current!.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top] }, back = ([x, y]: [number, number]): [number, number] => [view.x + (x - w / 2) / view.k, view.y + (y - h / 2) / view.k]
  const zoom = (f: number, at?: [number, number]) => setView(v => { const k = clampK(v.k * f), c = at ?? [v.x, v.y]; return { k, x: c[0] - ((c[0] - v.x) * v.k) / k, y: c[1] - ((c[1] - v.y) * v.k) / k } })
  const wheel = useRef((_: WheelEvent) => {}); wheel.current = e => { e.preventDefault(); zoom(Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0016), back(local(e))) }
  useEffect(() => { const el = svg.current; if (!el) return; const f = (e: WheelEvent) => wheel.current(e); el.addEventListener('wheel', f, { passive: false }); return () => el.removeEventListener('wheel', f) }, [w > 0])
  const nodeAt = ([x, y]: [number, number], room = 4) => [...shown.nodes].reverse().find(n => Math.hypot(n.x - x, n.y - y) <= R + room)
  const addNode = ([x, y]: [number, number]) => { const n: Node = { id: nextId(g.nodes), name: nextName(g), x: snap(x), y: snap(y) }; put({ ...g, nodes: [...g.nodes, n] }); setSel({ node: n.id }) }
  const link = (a: number, b: number) => { setFrom(null); setTip(null); const e: Edge = { id: nextId(g.edges), from: a, to: b, w: 1 }; put({ ...g, edges: [...g.edges, e] }); setSel({ edge: e.id }); setTyping(g.weighted) }
  const remove = (s: Pick) => { if (!s) return; put('node' in s ? { ...g, nodes: g.nodes.filter(n => n.id !== s.node), edges: g.edges.filter(e => e.from !== s.node && e.to !== s.node) } : { ...g, edges: g.edges.filter(e => e.id !== s.edge) }); setSel(null); setFrom(null) }
  const act = useRef<{ kind: 'pan' | 'drag' | 'link' | 'tap'; hit: Pick; at: [number, number]; view: typeof view; g: Net; far: boolean; next?: Net } | null>(null), fingers = useRef(new Map<number, [number, number]>()), pinch = useRef<{ d: number; k: number; at: [number, number] } | null>(null)
  const down = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button > 1) return; setTyping(false); const px = local(e), line = (e.target as Element).closest('[data-line]')?.getAttribute('data-line'), n = nodeAt(back(px), e.pointerType === 'touch' ? 10 : 4), hit: Pick = n ? { node: n.id } : line ? { edge: +line } : null
    e.currentTarget.setPointerCapture(e.pointerId); fingers.current.set(e.pointerId, px)
    if (fingers.current.size === 2) { const [a, b] = [...fingers.current.values()]; pinch.current = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), k: view.k, at: back([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) }; act.current = null; setLive(null); setTip(null); return }
    act.current = { kind: e.button === 1 ? 'pan' : n && tool === 'edge' ? 'link' : n && tool !== 'erase' ? 'drag' : tool === 'move' && !hit ? 'pan' : 'tap', hit, at: px, view, g, far: false }; if (tool === 'move' && e.button === 0) setSel(hit)
  }
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const px = local(e), a = act.current; if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, px)
    if (pinch.current && fingers.current.size === 2) { const [p, q] = [...fingers.current.values()], z = pinch.current, k = clampK((z.k * Math.hypot(p[0] - q[0], p[1] - q[1])) / Math.max(20, z.d)); setView({ k, x: z.at[0] - ((p[0] + q[0]) / 2 - w / 2) / k, y: z.at[1] - ((p[1] + q[1]) / 2 - h / 2) / k }); return }
    if (!a) { if (from !== null && e.pointerType === 'mouse') setTip(back(px)); return } const d = [px[0] - a.at[0], px[1] - a.at[1]]; if (!a.far && Math.hypot(d[0], d[1]) < 5) return; a.far = true
    if (a.kind === 'drag' && a.hit && 'node' in a.hit) { const id = a.hit.node; a.next = { ...a.g, nodes: a.g.nodes.map(n => (n.id === id ? { ...n, x: snap(n.x + d[0] / a.view.k), y: snap(n.y + d[1] / a.view.k) } : n)) }; setLive(a.next) } else if (a.kind === 'link' && a.hit && 'node' in a.hit) { setFrom(a.hit.node); setTip(back(px)) } else setView({ ...a.view, x: a.view.x - d[0] / a.view.k, y: a.view.y - d[1] / a.view.k })
  }
  const up = (e: PointerEvent<SVGSVGElement>, cancel?: boolean) => {
    const a = act.current, p = back(local(e)); fingers.current.delete(e.pointerId); if (fingers.current.size < 2) pinch.current = null; act.current = null; setLive(null); if (!a || cancel) { setTip(null); return }
    if (a.kind === 'drag' && a.next) { put(a.next); return }
    if (a.kind === 'link' && a.far) { const to = nodeAt(p, 10); if (to && a.hit && 'node' in a.hit) link(a.hit.node, to.id); else { setFrom(null); setTip(null); say('Let go over a node to make an edge', true) } return } if (a.far) return
    if (tool === 'node') { if (a.hit) setSel(a.hit); else addNode(p) } else if (tool === 'edge') { if (a.hit && 'node' in a.hit) { if (from === null) { setFrom(a.hit.node); setSel(null) } else link(from, a.hit.node) } else { setFrom(null); setTip(null); setSel(a.hit) } } else if (tool === 'erase') remove(a.hit)
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { if (from !== null) { setFrom(null); setTip(null) } else if (sel) setSel(null); else setTool('move'); return } if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); remove(sel); return } if (e.key === '+' || e.key === '=') { zoom(1.25); return } if (e.key === '-') { zoom(0.8); return }
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key]; if (!d || e.altKey) return; e.preventDefault()
    if (sel && 'node' in sel) put({ ...g, nodes: g.nodes.map(n => (n.id === sel.node ? { ...n, x: n.x + 10 * d[0], y: n.y + 10 * d[1] } : n)) }, `key ${sel.node}`); else setView(v => ({ ...v, x: v.x + (40 * d[0]) / v.k, y: v.y + (40 * d[1]) / v.k }))
  }
  const lay = (id: string) => { const q: Net = { ...g, nodes: g.nodes.map(n => ({ ...n })) }; if (id === 'plain') { const p = plain(); if (!p) { say('This graph cannot be drawn without crossings', true); return } put(p); fit(p) } else { arrange(q, id as Layout); put(q); fit(q) } }
  const a = from === null ? undefined : shown.nodes.find(n => n.id === from)
  return <div className="stage auto-stage" ref={box}>
    {w > 0 && <svg ref={svg} width={w} height={h} viewBox={`0 0 ${w} ${h}`} tabIndex={0} role="application" aria-label={`Drawing with ${g.nodes.length} nodes and ${g.edges.length} edges. Arrow keys move the selected node. Edges can also be typed on the Edges tab.`} style={{ cursor: tool === 'move' ? 'default' : 'crosshair', touchAction: 'none' }} onPointerDown={down} onPointerMove={move} onPointerUp={e => up(e)} onPointerCancel={e => up(e, true)} onDoubleClick={e => { const p = back(local(e)); if (tool === 'move' && !nodeAt(p) && !(e.target as Element).closest('[data-line]')) addNode(p) }} onKeyDown={key}>
      <g transform={`translate(${w / 2 - view.x * view.k} ${h / 2 - view.y * view.k}) scale(${view.k})`}>{a && tip && <path d={`M${a.x},${a.y}L${tip[0]},${tip[1]}`} stroke="var(--accent)" strokeWidth={2} strokeDasharray="5 5" />}<Picture g={shown} paint={paint} sel={sel} from={from} /></g>
    </svg>}
    {!g.nodes.length && <p className="auto-empty dim">Double-click here to add the first node, or choose an example.</p>}
    <div className="auto-tools seg" role="group" aria-label="Drawing tools">{TOOLS.map(([id, name, how]) => <button type="button" key={id} aria-pressed={tool === id} title={how} onClick={() => { setTool(id); setFrom(null); setTip(null) }}>{name}</button>)}</div>
    <div className="stage-tools"><IconBtn n="plus" label="Zoom in" onClick={() => zoom(1.3)} /><IconBtn n="minus" label="Zoom out" onClick={() => zoom(1 / 1.3)} /><IconBtn n="home" label="Show the whole graph" onClick={() => fit()} /><IconBtn n="download" label="Save the drawing as a picture" onClick={() => { if (svg.current) savePicture(svg.current, g.name) }} /></div>
    <div className="geo-bar">{sel ? <Edit key={JSON.stringify(sel)} g={g} sel={sel} put={put} typing={typing} remove={() => remove(sel)} close={() => setSel(null)} /> : <div className="geo-how" aria-live="polite"><span className="grow">{from !== null ? `Now select the node where the edge from ${a?.name} ends.` : TOOLS.find(t => t[0] === tool)![2]}</span>
      <select className="field net-lay" aria-label="Arrange the nodes" value="" onChange={e => lay(e.target.value)}><option value="" disabled>Arrange…</option>{LAYOUTS.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></div>}</div>
  </div>
}
/** Changes the selected node or edge. */
function Edit({ g, sel, put, remove, close, typing }: { g: Net; sel: Exclude<Pick, null>; put: (g: Net, tag?: string) => void; remove: () => void; close: () => void; typing: boolean }) {
  const end = <><IconBtn small n="trash" label="Delete" onClick={remove} /><IconBtn small n="check" label="Done" onClick={close} /></>, n = 'node' in sel ? g.nodes.find(q => q.id === sel.node) : undefined, e = 'edge' in sel ? g.edges.find(q => q.id === sel.edge) : undefined, [text, setText] = useState(n ? n.name : e ? String(e.w) : '')
  const enter = (k: KeyboardEvent) => { if (k.key === 'Enter') close() }, name = (id: number) => g.nodes.find(q => q.id === id)?.name
  if (n) { const t = text.trim(), taken = g.nodes.some(q => q.id !== n.id && q.name === t), bad = !t ? 'Give the node a name' : taken ? `There is already a node called ${t}` : t.includes('"') ? 'No quotation marks in a name' : ''; return <div className="geo-how auto-edit"><label className="row">Node<input className="field wide" value={text} maxLength={24} autoComplete="off" spellCheck={false} onKeyDown={enter} onChange={x => { const v = x.target.value.trim(); setText(x.target.value); if (v && !v.includes('"') && !g.nodes.some(q => q.id !== n.id && q.name === v)) put({ ...g, nodes: g.nodes.map(q => (q.id === n.id ? { ...q, name: v } : q)) }, `name ${n.id}`) }} /></label>{end}<Bad e={bad} /></div> }
  if (!e) return null; const v = Number(text.replace('−', '-').replace(',', '.')), bad = text.trim() === '' || !Number.isFinite(v)
  return <div className="geo-how auto-edit"><b>{name(e.from)} {g.directed ? '→' : '–'} {name(e.to)}</b>{g.weighted && <label className="row">Weight<input className="field" autoFocus={typing} inputMode="decimal" value={text} autoComplete="off" onFocus={x => x.target.select()} onKeyDown={enter} onChange={x => { setText(x.target.value); const q = Number(x.target.value.replace('−', '-').replace(',', '.')); if (x.target.value.trim() && Number.isFinite(q)) put({ ...g, edges: g.edges.map(o => (o.id === e.id ? { ...o, w: q } : o)) }, `weight ${e.id}`) }} /></label>}
    {g.directed && <button className="btn s" onClick={() => put({ ...g, edges: g.edges.map(o => (o.id === e.id ? { ...o, from: o.to, to: o.from } : o)) })}><Icon n="undo" size={14} />Turn around</button>}{end}<Bad e={g.weighted && bad ? 'Enter a number' : ''} /></div>
}
