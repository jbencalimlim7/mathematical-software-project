import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { type GraphItem, type LineStyle, type Slider, useStore } from '../state/store'
import { evaluate, type Scope } from '../engine/evaluate'
import { itemLatex } from '../graph/text'
import type { Plot } from '../graph/model'
import type { Theme } from '../graph/scene'
import { Common, Keyboard } from './GraphKeyboard'
import { Icon, IconBtn, MathField, type MathHandle, Tex } from './bits'
import { Spin } from './Spin'

/** What the 2D and the 3D graph share: the list of expressions, sliders, colours and export. */
export interface Shown { item: GraphItem; plot: Plot | null; error: string }
export type Exporter = (kind: 'png' | 'svg' | 'pdf') => void
export const numberOf = (t: string, s: Scope, or: number) => { try { const r = evaluate(t, { ...s, settings: { ...s.settings, digits: 16, notation: 'norm' } }), v = Number((r.approx ?? r.main).text); return Number.isFinite(v) ? v : or } catch { return or } }
const css = () => { const s = getComputedStyle(document.documentElement); return (n: string) => s.getPropertyValue(n).trim() }
export function useThemeColors(): { theme: Theme; colors: string[]; accent2: string } {
  const mode = useStore(s => s.theme)
  return useMemo(() => { document.documentElement.dataset.theme = mode; const g = css(), dark = mode === 'dark'; return { theme: { bg: g('--bg'), text: g('--text'), text2: g('--text2'), grid: dark ? '#262a36' : '#d5d9e4', minor: dark ? '#171a22' : '#e7eaf1', axis: dark ? '#7b8194' : '#6b7183' }, colors: Array.from({ length: 8 }, (_, i) => g(`--p${i}`)), accent2: g('--accent2') } }, [mode])
}
/** The expression being edited. The on-screen keyboard writes to it. */
const field: { current: MathHandle | null } = { current: null }
const LIST = (three: boolean) => (three ? 'items3' : 'items'), SEL = (three: boolean) => (three ? 'selected3' : 'selected')
export const patch = (id: number, p: Partial<GraphItem>, three = false) => useStore.getState().edit(d => ({ [LIST(three)]: d[LIST(three)].map(i => (i.id === id ? { ...i, ...p } : i)) }), `${LIST(three)}${id}`)
/** Copies an expression to the other graph, and opens it there. */
export function move(item: GraphItem, three: boolean, keep = false) {
  const s = useStore.getState(), [id] = s.addItems([item.src], three)
  useStore.setState(d => ({ [LIST(three)]: d[LIST(three)].map(i => (i.id === id ? { ...item, id } : i)), ...(keep ? {} : { [LIST(!three)]: d[LIST(!three)].filter(i => i.id !== item.id) }), [SEL(three)]: id, workspace: three ? 'graph3d' : 'graph' }))
}
export function useAnimation() {
  const playing = useStore(s => Object.values(s.sliders).some(x => x.play))
  useEffect(() => {
    if (!playing) return
    let id = 0, last = performance.now()
    const dir: Record<string, number> = {}
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      useStore.setState(s => ({ sliders: Object.fromEntries(Object.entries(s.sliders).map(([k, v]) => { if (!v.play) return [k, v]; let x = v.value + (dir[k] ?? 1) * dt * v.speed * (v.max - v.min) / 6; if (x > v.max) { x = v.max; dir[k] = -1 } if (x < v.min) { x = v.min; dir[k] = 1 } return [k, { ...v, value: x }] })) }))
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [playing])
}

const KINDS: Partial<Record<Plot['kind'], string>> = { functionY: 'x as a function of y', implicit: 'Implicit curve', inequality: 'Inequality', polar: 'Polar curve', polarInequality: 'Polar inequality', parametric: 'Parametric curve', points: 'Points', field2: 'Vector field', surface: 'Surface', psurface: 'Parametric surface', implicit3: 'Implicit surface', curve3: 'Space curve', spherical: 'Spherical', cylindrical: 'Cylindrical', field3: 'Vector field', points3: 'Points' }
export function Export({ run, three }: { run: (k: 'png' | 'svg' | 'pdf') => void; three: boolean }) {
  const [open, setOpen] = useState(false)
  return <div style={{ position: 'relative' }} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}><IconBtn n="download" label="Export the graph" onClick={() => setOpen(!open)} aria-expanded={open} />{open && <div className="pop" style={{ right: 0, top: 40, padding: 6, display: 'grid', width: 160 }}>{(three ? ['png'] as const : ['png', 'svg', 'pdf'] as const).map(k => <button key={k} className="btn quiet" style={{ justifyContent: 'start' }} onClick={() => { run(k); setOpen(false) }}>Save as {k.toUpperCase()}</button>)}</div>}</div>
}
function Item({ x: { item, plot, error }, colors, scope, on, onEnter, three }: { x: Shown; colors: string[]; scope: Scope; on: boolean; onEnter: () => void; three: boolean }) {
  const s = useStore(), [open, setOpen] = useState(false), typed = useRef<string | null>(null), tex = useMemo(() => (item.src === typed.current ? item.src : itemLatex(item.src, scope)), [item.src]), typing = on && !item.src.trim(), list = LIST(three), sel = SEL(three)
  const put = (p: Partial<GraphItem>) => patch(item.id, p, three), swap = (k: -1 | 1) => s.edit(d => { const l = [...d[list]], i = l.findIndex(q => q.id === item.id), j = i + k; if (l[j]) [l[i], l[j]] = [l[j], l[i]]; return { [list]: l } })
  const limits = (r: [string, string], name: string, key: 'range' | 'range2', letter: string) => <div className="row small dim" style={{ marginTop: 4 }}><input className="field num" style={{ height: 28 }} aria-label={`Start of ${name}`} value={r[0]} onChange={e => put({ [key]: [e.target.value, r[1]] })} /><span style={{ whiteSpace: 'nowrap' }}>≤ {letter} ≤</span><input className="field num" style={{ height: 28 }} aria-label={`End of ${name}`} value={r[1]} onChange={e => put({ [key]: [r[0], e.target.value] })} /></div>
  const away = !three && plot?.three && plot.kind !== 'surface'
  return <div className={`gitem${on ? ' on' : ''}`} style={{ '--c': colors[item.color] } as React.CSSProperties}>
    <div className="row">
      <button className="swatch" aria-pressed={item.visible} aria-label={item.visible ? 'Hide' : 'Show'} title={item.visible ? 'Hide' : 'Show'} onClick={() => put({ visible: !item.visible })} />
      <div className="grow" style={{ overflow: 'hidden' }}><MathField label="Graph expression" value={tex} autoFocus={typing} handle={on ? field : undefined} onChange={src => { if (src !== tex) { typed.current = src; put({ src }) } }} onEnter={onEnter} onFocus={() => s.set({ [sel]: item.id })} /></div>
      <IconBtn small n="more" label="Style" onClick={() => setOpen(!open)} aria-expanded={open} /><IconBtn small n="x" label="Remove" onClick={() => { s.edit(d => ({ [list]: d[list].filter(i => i.id !== item.id) })); if (on) s.set({ [sel]: null }) }} />
    </div>
    {error && item.src && <p className="small bad" role="alert">{error}</p>}
    {plot?.value !== undefined && <p className="small dim num">= {Number(plot.value.toPrecision(10))}</p>}
    {away ? <p className="small dim">This needs three dimensions. <button className="btn quiet s" onClick={() => move(item, true)}>Move to 3D Graph</button></p>
      : plot?.kind === 'surface' && !three ? <p className="small dim">Contour map. <button className="btn quiet s" onClick={() => move(item, true, true)}>See it in 3D</button></p>
        : plot && KINDS[plot.kind] ? <p className="small dim">{KINDS[plot.kind]}</p> : null}
    {plot && ['polar', 'parametric', 'curve3', 'psurface'].includes(plot.kind) && !away && limits(item.range, plot.kind === 'psurface' ? 'u' : 'the parameter', 'range', plot.kind === 'polar' ? 'θ' : plot.kind === 'psurface' ? 'u' : 't')}
    {plot?.kind === 'psurface' && three && limits(item.range2 ?? ['0', '2pi'], 'v', 'range2', 'v')}
    {open && <div className="gopts">
      <div className="lab small dim" style={{ gridColumn: '1/-1' }}>Colour<div className="row wrap" style={{ marginTop: 4 }}>{colors.map((c, i) => <button key={i} className="swatch" aria-label={`Colour ${i + 1}`} aria-pressed={i === item.color} style={{ '--c': c } as React.CSSProperties} onClick={() => put({ color: i })} />)}</div></div>
      {!three && <label className="lab">Line<select className="field" value={item.style} onChange={e => put({ style: e.target.value as LineStyle })}><option value="solid">Solid</option><option value="dashed">Dashed</option><option value="dotted">Dotted</option></select></label>}
      {(!three || plot?.kind === 'curve3') && <label className="lab">Width<input type="range" min={1} max={8} step={0.5} value={item.width} onChange={e => put({ width: +e.target.value })} /></label>}
      <label className="lab" style={{ gridColumn: '1/-1' }}>Label<input className="field" value={item.label} onChange={e => put({ label: e.target.value })} /></label>
      {!three && <div className="row" style={{ gridColumn: '1/-1' }}><button className="btn s" onClick={() => swap(-1)}>Move back</button><button className="btn s" onClick={() => swap(1)}>Move forward</button></div>}
    </div>}
  </div>
}
/** The Expressions tab of both graphs. */
export function Expressions({ shown, scope, colors, three, onClear }: { shown: Shown[]; scope: Scope; colors: string[]; three: boolean; onClear?: () => void }) {
  const s = useStore(), list = LIST(three), key = SEL(three), at = s[key], sel = shown.some(x => x.item.id === at)
  const blank = () => s.edit(d => { const l = d[list], id = Math.max(0, ...l.map(i => i.id)) + 1, used = new Set(l.map(i => i.color)); s.set({ [key]: id }); return { [list]: [...l, { id, src: '', color: [0, 1, 2, 3, 4, 5, 6, 7].find(c => !used.has(c)) ?? id % 8, visible: true, width: 2.5, style: 'solid', label: '', range: ['0', '2pi'] }] } })
  // Without a selected expression, the first key starts a new one. The key is sent when its field exists.
  const waiting = useRef<((f: MathHandle) => void) | null>(null)
  const press = (f: (h: MathHandle) => void) => { if (sel && field.current) f(field.current); else { waiting.current = f; blank() } }
  useEffect(() => { if (waiting.current && field.current) { waiting.current(field.current); waiting.current = null } })
  const keys = s.keyboard && <Keyboard three={three} press={press} onEnter={blank} />
  const letters = [...new Set(shown.flatMap(x => x.plot?.missing ?? []))]
  // Sliders belong to both graphs. Each one shows only the letters that it uses.
  const used = (k: string) => shown.some(x => new RegExp(`(?<![A-Za-z])${k}(?![A-Za-z])`).test(x.item.src.replace(/\\[a-zA-Z]+/g, m => (m === `\\${k}` ? ` ${k} ` : ' ')))), other = s[LIST(!three)]
  return <>
    {shown.map(x => <Fragment key={x.item.id}><Item x={x} colors={colors} scope={scope} on={at === x.item.id} onEnter={blank} three={three} />{at === x.item.id && keys}</Fragment>)}
    {!shown.length && <p className="dim">{three ? 'Write a surface, a curve or a point, or pick a common one below.' : 'Write an expression the way it appears in a textbook, or pick a common function below.'}</p>}
    {!sel && keys}
    <div className="row wrap"><button className="btn main-btn" onClick={blank}><Icon n="plus" size={15} />Expression</button><button className="btn" aria-pressed={s.keyboard} onClick={() => s.set({ keyboard: !s.keyboard })}><Icon n="keyboard" size={17} />Keyboard</button>{!!shown.length && <button className="btn quiet" onClick={() => { s.edit(() => ({ [list]: [], ...(other.length ? {} : { sliders: {} }) })); s.set({ [key]: null }); onClear?.() }}>Clear all</button>}{!three && s.shade && <button className="btn quiet" onClick={() => s.set({ shade: null })}>Remove shading</button>}</div>
    {!!letters.length && <button className="btn" onClick={() => s.edit(d => ({ sliders: { ...d.sliders, ...Object.fromEntries(letters.map(l => [l, { value: 1, min: -5, max: 5, step: 0.1, play: false, speed: 1 }])) } }))}>Add {letters.length > 1 ? 'sliders' : 'a slider'} for {letters.join(', ')}</button>}
    {Object.entries(s.sliders).filter(([k]) => used(k) || !other.length).map(([k, v]) => <SliderRow key={k} k={k} v={v} />)}
    <Common three={three} scope={scope} />
  </>
}
function SliderRow({ k, v }: { k: string; v: Slider }) {
  const set = (p: Partial<Slider>) => useStore.setState(s => ({ sliders: { ...s.sliders, [k]: { ...s.sliders[k], ...p } } })), num = (label: string, key: 'min' | 'max' | 'step' | 'speed') => <label className="lab">{label}<Spin value={key === 'min' || key === 'max' ? String(v[key]) : '-'} onChange={t => set({ [key]: +t })}><input className="field num" type="number" step="any" value={v[key]} onChange={e => { const n = +e.target.value; if (Number.isFinite(n) && (key === 'min' || key === 'max' || n > 0)) set({ [key]: n }) }} /></Spin></label>, [open, setOpen] = useState(false)
  return <div className="gitem"><div className="row"><IconBtn small n={v.play ? 'pause' : 'play'} label={v.play ? `Pause ${k}` : `Animate ${k}`} onClick={() => set({ play: !v.play })} /><div className="slider grow"><Tex s={k} /><input type="range" aria-label={k} min={v.min} max={v.max} step={v.step} value={v.value} onChange={e => set({ value: +e.target.value, play: false })} /><span className="num" style={{ minWidth: 42, textAlign: 'right' }}>{Number(v.value.toFixed(3))}</span></div><IconBtn small n="more" label={`Range of ${k}`} onClick={() => setOpen(!open)} aria-expanded={open} /><IconBtn small n="x" label={`Remove ${k}`} onClick={() => useStore.getState().edit(d => ({ sliders: Object.fromEntries(Object.entries(d.sliders).filter(([n]) => n !== k)) }))} /></div>
    {open && <div className="gopts">{num('From', 'min')}{num('To', 'max')}{num('Step', 'step')}{num('Speed', 'speed')}</div>}</div>
}
export const short = (x: number) => (x === Infinity ? '∞' : x === -Infinity ? '-∞' : String(Number(x.toPrecision(6))))
