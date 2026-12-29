import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { type Arrow, arrange, arrows, extent, R } from '../engine/automata/layout'
import { BLANK, EPS, freeId, freeName, type Kind, type Machine, type Move, type Node, type Rule, ruleText, symbol, symbols } from '../engine/automata/machine'
import { useStore } from '../state/store'
import { Field, Icon, IconBtn } from './bits'
import { savePicture } from './pictures'
import { attempt, Bad } from './form'

export type Sel = { state: number } | { from: number; to: number } | null
/** What a run shows on the drawing: the present states with their colour, and the rules just used. */
export interface Lit { states: Map<number, string>; rules: Set<number>; colour: string }
const TEXT = '15px var(--body)', short = (t: string) => (t.length > 26 ? `${t.slice(0, 25)}…` : t)

/** States and arrows, without any controls. Styles are written on the elements, so that a saved picture keeps them. */
export function Drawing({ m, lit, sel, from }: { m: Machine; lit?: Lit; sel?: Sel; from?: number | null }) {
  const list = useMemo(() => arrows(m), [m])
  const label = (a: Arrow) => {
    const all = a.rules.map(i => ruleText(m.kind, m.rules[i])), lines = m.kind === 'fa' ? [short(all.join(', '))] : all.length > 7 ? [...all.slice(0, 6), `and ${all.length - 6} more`] : all
    const y = a.label[1] + (a.grow < 0 ? -(lines.length - 1) * 18 : a.grow > 0 ? 14 : 5 - (lines.length - 1) * 9)
    return lines.map((t, i) => <text key={i} x={a.label[0]} y={y + i * 18} textAnchor={a.anchor} style={{ font: TEXT, fontWeight: 500, fill: 'var(--text)', paintOrder: 'stroke', stroke: 'var(--bg)', strokeWidth: 4 }}>{t}</text>)
  }
  return <>
    {list.map(a => {
      const on = !!lit && a.rules.some(i => lit.rules.has(i)), chosen = !!sel && 'from' in sel && sel.from === a.from && sel.to === a.to, c = on ? lit!.colour : chosen ? 'var(--accent)' : 'var(--text2)'
      return <g key={`${a.from} ${a.to}`} data-edge={`${a.from} ${a.to}`}>
        <path d={a.path} fill="none" stroke="transparent" strokeWidth={20} />
        {chosen && <path d={a.path} fill="none" stroke="var(--accent)" strokeOpacity={0.28} strokeWidth={9} />}
        <path d={a.path} fill="none" stroke={c} strokeWidth={on ? 3 : 1.8} /><polygon points={a.tip} fill={c} />{label(a)}
      </g>
    })}
    {m.states.map(s => {
      const c = lit?.states.get(s.id), chosen = !!sel && 'state' in sel && sel.state === s.id, size = Math.min(15, 78 / Math.max(1, s.name.length))
      return <g key={s.id} data-state={s.id}>
        {(chosen || from === s.id) && <circle cx={s.x} cy={s.y} r={R + 6} fill="var(--accent)" fillOpacity={0.28} />}
        {s.start && <path d={`M${s.x - R - 34},${s.y}H${s.x - R - 8}`} stroke="var(--text)" strokeWidth={2} />}{s.start && <polygon points={`${s.x - R - 1},${s.y} ${s.x - R - 12},${s.y - 6} ${s.x - R - 12},${s.y + 6}`} fill="var(--text)" />}
        <circle cx={s.x} cy={s.y} r={R} fill="var(--surface)" stroke={c ?? 'var(--accent)'} strokeWidth={c ? 3 : 2} />{c && <circle cx={s.x} cy={s.y} r={R} fill={c} fillOpacity={0.3} />}
        {s.accept && <circle cx={s.x} cy={s.y} r={R - 5} fill="none" stroke={c ?? 'var(--accent)'} strokeWidth={1.6} />}
        <text x={s.x} y={s.y + size / 3} textAnchor="middle" style={{ font: `600 ${size}px var(--body)`, fill: 'var(--text)' }}>{s.name}</text>
      </g>
    })}
  </>
}
/** A picture of a machine that cannot be edited. */
export function Preview({ m, label }: { m: Machine; label: string }) {
  const [x0, y0, x1, y1] = extent(m)
  return <div className="auto-preview"><svg viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`} role="img" aria-label={label} style={{ maxWidth: (x1 - x0) * 1.1, minWidth: Math.min(1400, (x1 - x0) * 0.55) }}><Drawing m={m} /></svg></div>
}

type Tool = 'move' | 'state' | 'arrow' | 'erase'
const TOOLS: [Tool, string, string][] = [['move', 'Select', 'Drag a state to move it. Select a state or an arrow to change it. Double-click the empty plane to add a state.'], ['state', 'State', 'Click the empty plane to add a state. The first one is the start.'], ['arrow', 'Arrow', 'Drag from one state to another, or click them one after the other. Click the same state twice for a loop.'], ['erase', 'Delete', 'Click a state or an arrow to delete it.']]
const clampK = (k: number) => Math.max(0.15, Math.min(4, k))

/** The drawing area with its tools. `put` saves a changed machine; changes with the same tag are one step for undo. */
export function Canvas({ m, put, lit, sel, setSel }: { m: Machine; put: (m: Machine, tag?: string) => void; lit?: Lit; sel: Sel; setSel: (s: Sel) => void }) {
  const [tool, setTool] = useState<Tool>('move'), [live, setLive] = useState<Machine | null>(null), [view, setView] = useState({ x: 0, y: 0, k: 1 }), [size, setSize] = useState<[number, number]>([0, 0]), [from, setFrom] = useState<number | null>(null), [tip, setTip] = useState<[number, number] | null>(null)
  const box = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null), [w, h] = size, shown = live ?? m, say = useStore(s => s.say)
  // The editor of a new arrow is ready for typing
  const [typing, setTyping] = useState(false)
  useEffect(() => { const o = new ResizeObserver(([e]) => setSize([e.contentRect.width, e.contentRect.height])); o.observe(box.current!); return () => o.disconnect() }, [])
  // Room is kept for the tools above and the bar below
  const fit = (q = m) => { if (!w) return; const [x0, y0, x1, y1] = extent(q), k = clampK(Math.min(1.35, (w - 90) / (x1 - x0), Math.max(80, h - 150) / (y1 - y0))); setView({ k, x: (x0 + x1) / 2 + 40 / k, y: (y0 + y1) / 2 + 20 / k }) }
  useEffect(() => { fit(); setFrom(null) }, [m.name, m.kind, w > 0])
  const local = (e: { clientX: number; clientY: number }): [number, number] => { const b = svg.current!.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top] }
  const back = ([px, py]: [number, number]): [number, number] => [view.x + (px - w / 2) / view.k, view.y + (py - h / 2) / view.k]
  const zoom = (f: number, at?: [number, number]) => setView(v => { const k = clampK(v.k * f), c = at ?? [v.x, v.y]; return { k, x: c[0] - ((c[0] - v.x) * v.k) / k, y: c[1] - ((c[1] - v.y) * v.k) / k } })
  const wheel = useRef((_: WheelEvent) => {})
  wheel.current = e => { e.preventDefault(); zoom(Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0016), back(local(e))) }
  useEffect(() => { const el = svg.current; if (!el) return; const f = (e: WheelEvent) => wheel.current(e); el.addEventListener('wheel', f, { passive: false }); return () => el.removeEventListener('wheel', f) }, [w > 0])

  const stateAt = ([x, y]: [number, number], room = 4) => [...shown.states].reverse().find(s => Math.hypot(s.x - x, s.y - y) <= R + room)
  const snap = (v: number) => Math.round(v / 10) * 10
  const addState = ([x, y]: [number, number]) => { const s: Node = { id: freeId(m), name: freeName(m), x: snap(x), y: snap(y), ...(m.states.length ? {} : { start: true }) }; put({ ...m, states: [...m.states, s] }); setSel({ state: s.id }) }
  const link = (a: number, b: number) => {
    setFrom(null); setTip(null)
    if (!m.rules.some(r => r.from === a && r.to === b)) put({ ...m, rules: [...m.rules, fresh(m.kind, a, b)] })
    setSel({ from: a, to: b })
    setTyping(true)
  }
  const remove = (s: Sel) => { if (!s) return; put('state' in s ? { ...m, states: m.states.filter(q => q.id !== s.state), rules: m.rules.filter(r => r.from !== s.state && r.to !== s.state) } : { ...m, rules: m.rules.filter(r => r.from !== s.from || r.to !== s.to) }); setSel(null); setFrom(null) }

  const act = useRef<{ kind: 'pan' | 'drag' | 'link' | 'tap'; hit: Sel; at: [number, number]; view: typeof view; m: Machine; far: boolean; next?: Machine } | null>(null), fingers = useRef(new Map<number, [number, number]>()), pinch = useRef<{ d: number; k: number; at: [number, number] } | null>(null)
  const down = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button > 1) return
    setTyping(false)
    const px = local(e), p = back(px), edge = (e.target as Element).closest('[data-edge]')?.getAttribute('data-edge')?.split(' ').map(Number), s = stateAt(p, e.pointerType === 'touch' ? 10 : 4), hit: Sel = s ? { state: s.id } : edge ? { from: edge[0], to: edge[1] } : null
    e.currentTarget.setPointerCapture(e.pointerId); fingers.current.set(e.pointerId, px)
    if (fingers.current.size === 2) { const [a, b] = [...fingers.current.values()]; pinch.current = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), k: view.k, at: back([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) }; act.current = null; setLive(null); setTip(null); return }
    const kind = e.button === 1 ? 'pan' : s && tool === 'arrow' ? 'link' : s && (tool === 'move' || tool === 'state') ? 'drag' : tool === 'move' && !hit ? 'pan' : 'tap'
    act.current = { kind, hit, at: px, view, m, far: false }
    if (tool === 'move' && e.button === 0) setSel(hit)
  }
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const px = local(e), a = act.current
    if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, px)
    if (pinch.current && fingers.current.size === 2) { const [p, q] = [...fingers.current.values()], z = pinch.current, k = clampK((z.k * Math.hypot(p[0] - q[0], p[1] - q[1])) / Math.max(20, z.d)); setView({ k, x: z.at[0] - ((p[0] + q[0]) / 2 - w / 2) / k, y: z.at[1] - ((p[1] + q[1]) / 2 - h / 2) / k }); return }
    if (!a) { if (from !== null && e.pointerType === 'mouse') setTip(back(px)); return }
    const d = [px[0] - a.at[0], px[1] - a.at[1]]
    if (!a.far && Math.hypot(d[0], d[1]) < 5) return
    a.far = true
    if (a.kind === 'drag' && a.hit && 'state' in a.hit) { const id = a.hit.state; a.next = { ...a.m, states: a.m.states.map(s => (s.id === id ? { ...s, x: snap(s.x + d[0] / a.view.k), y: snap(s.y + d[1] / a.view.k) } : s)) }; setLive(a.next) }
    else if (a.kind === 'link' && a.hit && 'state' in a.hit) { setFrom(a.hit.state); setTip(back(px)) }
    else setView({ ...a.view, x: a.view.x - d[0] / a.view.k, y: a.view.y - d[1] / a.view.k })
  }
  const up = (e: PointerEvent<SVGSVGElement>, cancel?: boolean) => {
    const a = act.current, p = back(local(e)); fingers.current.delete(e.pointerId)
    if (fingers.current.size < 2) pinch.current = null
    act.current = null; setLive(null)
    if (!a || cancel) { setTip(null); return }
    if (a.kind === 'drag' && a.next) { put(a.next); return }
    if (a.kind === 'link' && a.far) { const to = stateAt(p, 10); if (to && a.hit && 'state' in a.hit) link(a.hit.state, to.id); else { setFrom(null); setTip(null); say('Let go over a state to make an arrow', true) } return }
    if (a.far) return
    if (tool === 'state') { if (a.hit) setSel(a.hit); else addState(p) }
    else if (tool === 'arrow') { if (a.hit && 'state' in a.hit) { if (from === null) { setFrom(a.hit.state); setSel(null) } else link(from, a.hit.state) } else { setFrom(null); setTip(null); setSel(a.hit) } }
    else if (tool === 'erase') remove(a.hit)
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { if (from !== null) { setFrom(null); setTip(null) } else if (sel) setSel(null); else setTool('move'); return }
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); remove(sel); return }
    if (e.key === '+' || e.key === '=') { zoom(1.25); return }
    if (e.key === '-') { zoom(0.8); return }
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key]
    if (!d || e.altKey) return
    e.preventDefault()
    if (sel && 'state' in sel) put({ ...m, states: m.states.map(s => (s.id === sel.state ? { ...s, x: s.x + 10 * d[0], y: s.y + 10 * d[1] } : s)) }, `key ${sel.state}`)
    else setView(v => ({ ...v, x: v.x + (40 * d[0]) / v.k, y: v.y + (40 * d[1]) / v.k }))
  }
  const a = from === null ? undefined : shown.states.find(s => s.id === from)
  return <div className="stage auto-stage" ref={box}>
    {w > 0 && <svg ref={svg} width={w} height={h} viewBox={`0 0 ${w} ${h}`} tabIndex={0} role="application" aria-label={`Drawing with ${m.states.length} states and ${m.rules.length} rules. Arrow keys move the selected state. Rules can also be typed on the Facts tab.`} style={{ cursor: tool === 'move' ? 'default' : 'crosshair', touchAction: 'none' }} onPointerDown={down} onPointerMove={move} onPointerUp={e => up(e)} onPointerCancel={e => up(e, true)} onDoubleClick={e => { const p = back(local(e)); if (tool === 'move' && !stateAt(p) && !(e.target as Element).closest('[data-edge]')) addState(p) }} onKeyDown={key}>
      <g transform={`translate(${w / 2 - view.x * view.k} ${h / 2 - view.y * view.k}) scale(${view.k})`}>
        {a && tip && <path d={`M${a.x},${a.y}L${tip[0]},${tip[1]}`} stroke="var(--accent)" strokeWidth={2} strokeDasharray="5 5" />}
        <Drawing m={shown} lit={lit} sel={sel} from={from} />
      </g>
    </svg>}
    {!m.states.length && <p className="auto-empty dim">Double-click here to add the first state, or choose an example.</p>}
    <div className="auto-tools seg" role="group" aria-label="Drawing tools">{TOOLS.map(([id, name, how]) => <button type="button" key={id} aria-pressed={tool === id} title={how} onClick={() => { setTool(id); setFrom(null); setTip(null) }}>{name}</button>)}</div>
    <div className="stage-tools"><IconBtn n="plus" label="Zoom in" onClick={() => zoom(1.3)} /><IconBtn n="minus" label="Zoom out" onClick={() => zoom(1 / 1.3)} /><IconBtn n="home" label="Show the whole drawing" onClick={() => fit()} /><IconBtn n="tidy" label="Tidy up: arrange the states in columns" onClick={() => { const q = arrange(m); put(q); fit(q) }} /><IconBtn n="download" label="Save the drawing as a picture" onClick={() => { if (svg.current) savePicture(svg.current, m.name) }} /></div>
    <div className="geo-bar">{sel ? <Edit key={JSON.stringify(sel)} m={m} sel={sel} put={put} remove={() => remove(sel)} close={() => setSel(null)} typing={typing} /> : <div className="geo-how" aria-live="polite"><span>{from !== null ? `Now select the state where the arrow from ${a?.name} ends.` : TOOLS.find(t => t[0] === tool)![2]}</span></div>}</div>
  </div>
}
const fresh = (kind: Kind, from: number, to: number): Rule => ({ from, to, read: '', ...(kind === 'pda' ? { pop: '', push: '' } : kind === 'tm' ? { write: '', move: 'R' as const } : {}) })

/** Changes the selected state or arrow. */
function Edit({ m, sel, put, remove, close, typing }: { m: Machine; sel: Exclude<Sel, null>; put: (m: Machine, tag?: string) => void; remove: () => void; close: () => void; typing: boolean }) {
  const end = <><IconBtn small n="trash" label="Delete" onClick={remove} /><IconBtn small n="check" label="Done" onClick={close} /></>
  if ('state' in sel) { const s = m.states.find(q => q.id === sel.state); return s ? <StateEdit m={m} s={s} put={put} end={end} /> : null }
  return <ArrowEdit m={m} from={sel.from} to={sel.to} put={put} end={end} close={close} typing={typing} />
}
function StateEdit({ m, s, put, end }: { m: Machine; s: Node; put: (m: Machine, tag?: string) => void; end: ReactNode }) {
  const [name, setName] = useState(s.name), n = name.trim(), bad = !n ? 'Give the state a name' : n.length > 12 ? 'At most 12 characters' : /,|->|→/.test(n) ? 'No commas or arrows in a name' : m.states.some(q => q.id !== s.id && q.name === n) ? `There is already a state called ${n}` : ''
  const change = (p: Partial<Node>, tag?: string) => put({ ...m, states: m.states.map(q => (q.id === s.id ? { ...q, ...p } : p.start ? { ...q, start: false } : q)) }, tag)
  return <div className="geo-how auto-edit"><label className="row">State<input className="field" value={name} onChange={e => { const t = e.target.value, v = t.trim(); setName(t); if (v && v.length <= 12 && !/,|->|→/.test(v) && !m.states.some(q => q.id !== s.id && q.name === v)) change({ name: v }, `name ${s.id}`) }} autoComplete="off" spellCheck={false} /></label>
    <label className="check"><input type="checkbox" checked={!!s.start} onChange={e => change({ start: e.target.checked })} />Start</label><label className="check"><input type="checkbox" checked={!!s.accept} onChange={e => change({ accept: e.target.checked })} />Accepting</label>{end}<Bad e={bad} /></div>
}
function ArrowEdit({ m, from, to, put, end, close, typing }: { typing: boolean; m: Machine; from: number; to: number; put: (m: Machine, tag?: string) => void; end: ReactNode; close: () => void }) {
  const on = (r: Rule) => r.from === from && r.to === to, mine = m.rules.filter(on), name = (id: number) => m.states.find(s => s.id === id)?.name, tape = m.kind === 'tm', none = tape ? BLANK : EPS
  const [text, setText] = useState(() => (mine.every(r => !r.read) ? '' : mine.map(r => r.read || EPS).join(', '))), [bad, setBad] = useState('')
  const save = (list: Rule[]) => { const i = m.rules.findIndex(on), rest = m.rules.filter(r => !on(r)), at = i < 0 ? rest.length : i; put({ ...m, rules: [...rest.slice(0, at), ...list, ...rest.slice(at)] }, `arrow ${from} ${to}`) }
  const type = (t: string) => { setText(t); const r = attempt(() => symbols(t)); setBad(r.error ?? ''); if (r.v) save(r.v.map(read => ({ from, to, read }))) }
  const enter = (e: KeyboardEvent) => { if (e.key === 'Enter' && !bad) close() }
  const cell = (i: number, k: 'read' | 'pop' | 'push' | 'write', label: string) => <input className="field" autoFocus={typing && !i && k === 'read'} aria-label={`${label}, rule ${i + 1}`} value={mine[i][k] ?? ''} placeholder={none} autoComplete="off" autoCapitalize="off" spellCheck={false} onKeyDown={enter}
    // The last symbol typed replaces the one before
    onChange={e => { const t = e.target.value.replace(/[\s_ελ□]/g, ''), v = k === 'push' ? t.slice(0, 20) : symbol(t.slice(-1), tape); save(mine.map((r, j) => (j === i ? { ...r, [k]: v } : r))) }} />
  if (!mine.length) return null
  if (m.kind === 'fa') return <div className="geo-how auto-edit auto-rules"><b>{name(from)} → {name(to)}</b><label className="row">Symbols<input className="field wide" autoFocus={typing} value={text} placeholder={`${EPS}, or a, b`} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={e => type(e.target.value)} onKeyDown={enter} /></label><button className="btn s" onClick={() => type(text.trim() ? `${text.replace(/[\s,]+$/, '')}, ${EPS}` : EPS)} title="A move that reads nothing">Add {EPS}</button>{end}<Bad e={bad} /></div>
  return <div className="geo-how auto-edit auto-rules"><div className="row wrap"><b className="grow">{name(from)} → {name(to)}</b><button className="btn s" onClick={() => save([...mine, fresh(m.kind, from, to)])}><Icon n="plus" size={14} />Rule</button>{end}</div>
    <div className="auto-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr)) auto' }}><span>Read</span><span>{tape ? 'Write' : 'Pop'}</span><span>{tape ? 'Move' : 'Push'}</span><span />
      {mine.map((_, i) => <div key={i} className="auto-line">{cell(i, 'read', 'Read')}{tape ? <>{cell(i, 'write', 'Write')}<select className="field" aria-label={`Move, rule ${i + 1}`} value={mine[i].move ?? 'R'} onChange={e => save(mine.map((r, j) => (j === i ? { ...r, move: e.target.value as Move } : r)))}><option value="L">Left</option><option value="R">Right</option><option value="S">Stay</option></select></> : <>{cell(i, 'pop', 'Pop')}{cell(i, 'push', 'Push')}</>}<IconBtn small n="x" label={`Remove rule ${i + 1}`} disabled={mine.length < 2} onClick={() => save(mine.filter((_q, j) => j !== i))} /></div>)}</div>
    <span className="small dim">{tape ? `An empty box is a blank, ${BLANK}.` : `An empty box is ${EPS}, nothing. The new top of the stack comes first in Push.`}</span></div>
}
