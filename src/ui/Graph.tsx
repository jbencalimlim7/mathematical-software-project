import { useEffect, useMemo, useRef, useState } from 'react'
import { calculate } from '../state/actions'
import { Cancelled, compute } from '../state/client'
import { DEFAULT_GRAPH, type LineStyle, OPTIONS3, scopeOf, sliderValues, useStore } from '../state/store'
import { MathError } from '../engine/errors'
import type { Scope } from '../engine/evaluate'
import { looksLikeLatex } from '../engine/latexInput'
import { classify, type Plot } from '../graph/model'
import type { Analysis, Pt } from '../graph/analysis'
import { drawScene, type Layer, type Mark, nearest, type Scene, type Theme, type Traced } from '../graph/scene'
import { inv, sx, sy, ux, uy, type View } from '../graph/sample'
import { PictureSurface } from '../graph/picture'
import { CanvasSurface } from '../graph/surface'
import { openFigure } from './pictures'
import { inks, titled } from './graphPicture'
import { Export, type Exporter, Expressions, numberOf, patch, short, type Shown, useAnimation, useThemeColors } from './graphItems'
import { GuideLink, IconBtn, Seg, Split, Tex } from './bits'
import { Spin, stepKey } from './Spin'

const DASH: Record<LineStyle, number[]> = { solid: [], dashed: [10, 7], dotted: [1, 6] }
export function Graph() {
  const s = useStore(), { theme, colors } = useThemeColors(), sliders = useMemo(() => sliderValues(s.sliders), [s.sliders])
  const scope = useMemo(() => scopeOf(s), [s.vars, s.fns, s.mats, s.settings, s.ans, s.preAns])
  const shown = useMemo<Shown[]>(() => s.items.map(item => { try { return { item, plot: classify(item.src, scope, sliders), error: '' } } catch (e) { return { item, plot: null, error: e instanceof MathError ? e.message : `This cannot be drawn: ${(e as Error).message}` } } }), [s.items, scope, sliders])
  const [pin, setPin] = useState<Pin | null>(null), [an, setAn] = useState<{ id: number; r?: Analysis; error?: string } | null>(null), [marks, setMarks] = useState<Pt[]>([]), exporter = useRef<Exporter>(null)
  useAnimation()
  useEffect(() => { if (pin && !s.items.some(i => i.id === pin.id)) setPin(null) }, [pin, s.items])
  const sel = shown.find(x => x.item.id === s.selected), key = sel?.plot?.kind === 'function' ? `${sel.item.src}|${JSON.stringify(sliders)}` : ''
  // Analysis follows the selected function and the visible range
  useEffect(() => {
    setMarks([])
    if (!key || !sel) { setAn(null); return }
    let on = true
    const id = sel.item.id, w = s.view[1] - s.view[0], [a, b] = s.opts.logX ? [Math.max(1e-6, s.view[0]), s.view[1]] : [s.view[0], s.view[1]]
    const t = setTimeout(() => compute({ t: 'analyze', src: sel.item.src, scope, sliders, a: Number((a - w * 0.02).toPrecision(6)), b: Number((b + w * 0.02).toPrecision(6)) }, 'graph', 12000).then(r => on && setAn({ id, r }), e => { if (on && !(e instanceof Cancelled)) setAn({ id, error: e.message }) }), Object.values(s.sliders).some(x => x.play) ? 600 : 300)
    return () => { on = false; clearTimeout(t) }
  }, [key, s.view, scope])
  const layers = shown.filter(x => x.plot && x.item.visible)
  return <Split main={
    <section className="stage" aria-label="Graph">
      <Plane shown={layers} theme={theme} colors={colors} scope={scope} pin={pin} setPin={setPin} analysis={an?.id === s.selected ? an.r ?? null : null} extra={marks} exporter={exporter} />
    </section>
  } side={<Side shown={shown} scope={scope} colors={colors} an={an} pin={pin} setPin={setPin} setMarks={setMarks} exporter={exporter} />} />
}
interface Pin { id: number; x: number; y: number }


function Plane({ shown, theme, colors, scope, pin, setPin, analysis, extra, exporter }: { shown: Shown[]; theme: Theme; colors: string[]; scope: Scope; pin: Pin | null; setPin: (p: Pin | null) => void; analysis: Analysis | null; extra: Pt[]; exporter: React.RefObject<Exporter | null> }) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), [size, setSize] = useState({ w: 0, h: 0 }), { view, opts, selected, shade, set } = useStore()
  const [hover, setHover] = useState<Pin | null>(null), [moving, setMoving] = useState(false), traced = useRef<Traced[]>([]), idle = useRef(0)
  useEffect(() => { const o = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) })); o.observe(box.current!); return () => o.disconnect() }, [])
  const v = useMemo<View>(() => {
    let [x0, x1, y0, y1] = view
    if (opts.logX && !(x0 > 0)) { x0 = Math.max(x1, 10) / 1e4; x1 = Math.max(x1, 10) }
    if (opts.logY && !(y0 > 0)) { y0 = Math.max(y1, 10) / 1e4; y1 = Math.max(y1, 10) }
    if (opts.square && !opts.logX && !opts.logY && size.w) { const c = (y0 + y1) / 2, h = ((x1 - x0) * size.h) / size.w / 2; y0 = c - h; y1 = c + h }
    return { x0, x1, y0, y1, w: size.w, h: size.h, logX: opts.logX, logY: opts.logY }
  }, [view, opts.square, opts.logX, opts.logY, size])
  const scene = useMemo<Scene>(() => {
    const layers: Layer[] = shown.filter(x => !x.plot!.three || x.plot!.kind === 'surface').map(({ item, plot }) => ({ id: item.id, plot: plot!, color: colors[item.color], width: item.width, dash: DASH[item.style], label: item.label, range: [numberOf(item.range[0], scope, 0), numberOf(item.range[1], scope, 2 * Math.PI)], selected: item.id === selected }))
    const color = layers.find(l => l.id === selected)?.color ?? colors[0], marks: Mark[] = extra.map(p => ({ x: p.x, y: p.y, color: theme.text, label: p.label }))
    const guides: Scene['guides'] = []
    if (analysis && opts.points && layers.some(l => l.id === selected)) {
      for (const p of [...analysis.roots, ...analysis.maxima, ...analysis.minima, ...analysis.inflections, ...(analysis.yIntercept ? [analysis.yIntercept] : [])].slice(0, 80)) marks.push({ x: p.x, y: p.y, color })
      for (const p of analysis.holes) marks.push({ x: p.x, y: p.y, color, hollow: true })
      for (const p of analysis.vertical) guides.push({ v: p.x, color: theme.text2 })
      for (const p of analysis.horizontal) guides.push({ h: p.y, color: theme.text2 })
      for (const p of analysis.oblique) guides.push({ m: p.m, b: p.b, color: theme.text2 })
    }
    let sh: Scene['shade'] = null
    if (shade) try { const [p, q] = [shade.f, shade.g].map(t => classify(t, scope, sliderValues(useStore.getState().sliders))); if (p.kind === 'function' && q.kind === 'function') sh = { f: p.f[0], g: q.f[0], a: numberOf(shade.a, scope, 0), b: numberOf(shade.b, scope, 1), color: colors[4] } } catch { /* the rows report the error */ }
    return { view: v, layers, opts, theme, marks, guides, shade: sh, coarse: moving }
  }, [shown, colors, scope, selected, analysis, extra, opts, theme, shade, v, moving])
  useEffect(() => {
    const c = canvas.current
    if (!c || !size.w) return
    const id = requestAnimationFrame(() => {
      const d = devicePixelRatio || 1
      if (c.width !== Math.round(size.w * d) || c.height !== Math.round(size.h * d)) { c.width = Math.round(size.w * d); c.height = Math.round(size.h * d) }
      const g = c.getContext('2d')!
      g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = theme.bg; g.fillRect(0, 0, size.w, size.h)
      const s = new CanvasSurface(g), p = pin ?? hover
      traced.current = drawScene(s, scene)
      if (p) { const x = sx(v, p.x), y = sy(v, p.y); if (pin) s.lines([[[x, 0], [x, v.h]], [[0, y], [v.w, y]]], { color: theme.text2, width: 1, dash: [3, 5], alpha: 0.7 }); s.dot(x, y, 6, colors[shown.find(q => q.item.id === p.id)?.item.color ?? 0], theme.text) }
    })
    return () => cancelAnimationFrame(id)
  }, [scene, size, hover, pin, colors, theme, v, shown])
  useEffect(() => {
    exporter.current = () => {
      const { w, h } = size, k = w / Math.max(1, h)
      openFigure({ title: 'Graph', w, h, flows: true, make: o => {
        // The same part of the plane in another size, with the colors for paper
        const W = o.w ?? w, H = W / k, c = o.light ? inks(true) : { theme, colors }, own = new Map(shown.map(x => [x.item.id, c.colors[x.item.color]])), p = new PictureSurface(W, H, c.theme.bg)
        drawScene(p, { ...scene, coarse: false, theme: c.theme, view: { ...scene.view, w: W, h: H }, layers: scene.layers.map(l => ({ ...l, color: own.get(l.id) ?? l.color, selected: false })), marks: scene.marks.map(m => ({ ...m, color: o.light ? c.theme.text : m.color })) })
        return titled(p.done(), o.title, c.theme.text)
      } })
    }
  }, [scene, size, theme, exporter, shown, colors])
  const busy = () => { setMoving(true); clearTimeout(idle.current); idle.current = window.setTimeout(() => setMoving(false), 160) }
  const zoom = (k: number, px = v.w / 2, py = v.h / 2, axis: 'x' | 'y' | 'both' = 'both') => {
    const z = (c: number, p: number, size: number, a: number, b: number, log?: boolean): [number, number] => { const u = p / size, l = inv(u - u * k, a, b, log), r = inv(u + (1 - u) * k, a, b, log); void c; return [l, r] }
    const [a, b] = axis === 'y' ? [v.x0, v.x1] : z(0, px, v.w, v.x0, v.x1, v.logX), [c, d] = axis === 'x' ? [v.y0, v.y1] : z(0, v.h - py, v.h, v.y0, v.y1, v.logY)
    const w = b - a, h = d - c
    if (!(w > 1e-11 * Math.max(1, Math.abs(a))) || !(h > 1e-11 * Math.max(1, Math.abs(c))) || w > 1e13 || h > 1e13) return
    if (axis !== 'both' && opts.square) useStore.getState().option({ square: false })
    busy(); set({ view: [a, b, c, d] })
  }
  const pan = (dx: number, dy: number, from = v) => { busy(); set({ view: [inv(-dx / v.w, from.x0, from.x1, v.logX), inv(1 - dx / v.w, from.x0, from.x1, v.logX), inv(dy / v.h, from.y0, from.y1, v.logY), inv(1 + dy / v.h, from.y0, from.y1, v.logY)] }) }
  const zr = useRef(zoom)
  zr.current = zoom
  useEffect(() => { const c = canvas.current!, f = (e: WheelEvent) => { e.preventDefault(); const r = c.getBoundingClientRect(); zr.current(Math.exp(Math.max(-60, Math.min(60, e.deltaY || e.deltaX)) * 0.004), e.clientX - r.left, e.clientY - r.top, e.shiftKey ? 'x' : e.altKey ? 'y' : 'both') }; c.addEventListener('wheel', f, { passive: false }); return () => c.removeEventListener('wheel', f) }, [])
  const at = (px: number, py: number, reach: number): Pin | null => {
    const n = nearest(traced.current, px, py, reach)
    if (!n) return null
    const p = shown.find(q => q.item.id === n.id)?.plot
    let x = ux(v, n.x), y = uy(v, n.y)
    if (p?.kind === 'function') { const special = analysis && n.id === selected ? [...analysis.roots, ...analysis.maxima, ...analysis.minima, ...analysis.inflections].find(q => Math.hypot(sx(v, q.x) - n.x, sy(v, q.y) - n.y) < 8) : undefined; if (special) ({ x, y } = special); else { const st = (v.x1 - v.x0) / v.w, r = 10 ** Math.floor(Math.log10(st)); x = v.logX ? x : Math.round(x / r) * r; y = p.f[0](x) } }
    if (p?.kind === 'functionY') x = p.f[0](y)
    if (p?.kind === 'points') { const q = p.points!.reduce((a, b) => (Math.hypot(sx(v, a[0]) - px, sy(v, a[1]) - py) < Math.hypot(sx(v, b[0]) - px, sy(v, b[1]) - py) ? a : b)); [x, y] = q }
    return Number.isFinite(x + y) ? { id: n.id, x, y } : null
  }
  const ptrs = useRef(new Map<number, [number, number]>()), start = useRef<{ x: number; y: number; view: View; moved: boolean; drag?: number; gap?: number }>(null)
  const local = (e: React.PointerEvent): [number, number] => { const r = canvas.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const [x, y] = local(e)
    e.currentTarget.setPointerCapture(e.pointerId); ptrs.current.set(e.pointerId, [x, y])
    const near = at(x, y, 14), it = near && shown.find(q => q.item.id === near.id), movable = it?.plot?.kind === 'points' && it.plot.points!.length === 1 && !it.plot.missing.length ? near!.id : undefined
    start.current = { x, y, view: v, moved: false, drag: movable }
  }
  const move = (e: React.PointerEvent) => {
    const [x, y] = local(e), s = start.current
    if (!ptrs.current.has(e.pointerId) || !s) { const h = at(x, y, 24); setHover(h); return }
    const old = [...ptrs.current.values()]
    ptrs.current.set(e.pointerId, [x, y])
    if (ptrs.current.size === 2) { const now = [...ptrs.current.values()], g = (p: [number, number][]) => Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]); s.moved = true; zoom(g(old) / Math.max(1, g(now)), (now[0][0] + now[1][0]) / 2, (now[0][1] + now[1][1]) / 2); return }
    if (!s.moved && Math.hypot(x - s.x, y - s.y) < 4) return
    s.moved = true; setHover(null)
    if (s.drag !== undefined) { const st = 10 ** Math.floor(Math.log10((v.x1 - v.x0) / v.w * 4)), q = (n: number) => Number((Math.round(n / st) * st).toPrecision(8)); patch(s.drag, { src: `(${q(ux(v, x))}, ${q(uy(v, y))})` }); return }
    pan(x - s.x, y - s.y, s.view)
  }
  const up = (e: React.PointerEvent) => {
    const s = start.current, [x, y] = local(e)
    ptrs.current.delete(e.pointerId)
    if (ptrs.current.size) { start.current = { x: [...ptrs.current.values()][0][0], y: [...ptrs.current.values()][0][1], view: v, moved: true }; return }
    start.current = null
    if (s && !s.moved) { const p = at(x, y, e.pointerType === 'touch' ? 30 : 24); setPin(p); if (p) set({ selected: p.id }) }
  }
  const key = (e: React.KeyboardEvent) => {
    const d = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]
    if (d) {
      e.preventDefault()
      const p = pin && shown.find(q => q.item.id === pin.id)?.plot
      if (p?.kind === 'function' && d[0]) { const st = 10 ** Math.floor(Math.log10((v.x1 - v.x0) / v.w * 4)) * (e.shiftKey ? 10 : 1), x = Number((pin!.x - d[0] * st).toPrecision(12)); setPin({ ...pin!, x, y: p.f[0](x) }) } else pan(d[0] * 40, d[1] * 40)
    } else if (e.key === '+' || e.key === '=') zoom(0.8)
    else if (e.key === '-') zoom(1.25)
    else if (e.key === '0') home()
    else if (e.key === 'Escape') setPin(null)
  }
  const home = () => set({ view: opts.logX || opts.logY ? [opts.logX ? 0.1 : -10, opts.logX ? 1000 : 10, opts.logY ? 0.1 : -7, opts.logY ? 1000 : 7] : [-10, 10, -7, 7] })
  const p = pin ?? hover, n = (t: number, st: number) => { const d = Math.max(0, Math.min(12, 2 - Math.floor(Math.log10(st * 10)))); return Math.abs(t) >= 1e7 || (t !== 0 && Math.abs(t) < 1e-6) ? t.toExponential(5) : String(Number(t.toFixed(Math.max(d, 4)))) }
  return <div ref={box} style={{ height: '100%' }}>
    <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Graph of ${shown.length || 'no'} ${shown.length === 1 ? 'item' : 'items'}. Arrow keys move, plus and minus zoom, 0 resets. After you select a point, left and right trace the curve.`} style={{ cursor: hover ? 'crosshair' : 'grab' }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => setHover(null)} onKeyDown={key} onDoubleClick={e => { const r = e.currentTarget.getBoundingClientRect(); zoom(0.5, e.clientX - r.left, e.clientY - r.top) }} />
    <div className="stage-tools"><IconBtn n="plus" label="Zoom in" onClick={() => zoom(0.7)} /><IconBtn n="minus" label="Zoom out" onClick={() => zoom(1.43)} /><IconBtn n="home" label="Reset the view" onClick={home} /></div>
    {p && <div className="readout" role="status"><span>({n(p.x, (v.x1 - v.x0) / v.w)}, {n(p.y, (v.y1 - v.y0) / v.h)})</span>{pin && <><button className="btn s" onClick={() => { void calculate(`(${Number(pin.x.toPrecision(14))}, ${Number(pin.y.toPrecision(14))})`); useStore.getState().say('The coordinates are in the calculator history') }}>Send to calculator</button><IconBtn small n="x" label="Close" onClick={() => setPin(null)} /></>}</div>}
    {!shown.length && <p className="readout dim">Add an expression, or drag to move and scroll to zoom.</p>}
  </div>
}

function Side({ shown, scope, colors, an, pin, setPin, setMarks, exporter }: { shown: Shown[]; scope: Scope; colors: string[]; an: { id: number; r?: Analysis; error?: string } | null; pin: Pin | null; setPin: (p: Pin | null) => void; setMarks: (p: Pt[]) => void; exporter: React.RefObject<Exporter | null> }) {
  const s = useStore(), [tab, setTab] = useState<'items' | 'analysis' | 'view'>('items')
  useEffect(() => { if (s.toast?.text.startsWith('The analysis is')) setTab('analysis') }, [s.toast])
  return <aside className="card panel" aria-label="Graph controls">
    <div className="panel-head"><Seg label="Panel" value={tab} onChange={setTab} options={[['items', 'Expressions'], ['analysis', 'Analysis'], ['view', 'View']]} /><span className="spring" /><GuideLink to="2D Graph" /><Export run={() => exporter.current?.()} /></div>
    <div className="panel-body stack">
      {tab === 'items' && <Expressions shown={shown} scope={scope} colors={colors} three={false} onClear={() => { setPin(null); s.set({ shade: null }) }} />}
      {tab === 'analysis' && <Analyse shown={shown} an={an} pin={pin} setPin={setPin} setMarks={setMarks} scope={scope} />}
      {tab === 'view' && <ViewOptions />}
    </div>
  </aside>
}
function Analyse({ shown, an, pin, setPin, setMarks, scope }: { shown: Shown[]; an: { id: number; r?: Analysis; error?: string } | null; pin: Pin | null; setPin: (p: Pin | null) => void; setMarks: (p: Pt[]) => void; scope: Scope }) {
  const s = useStore(), list = shown.filter(x => x.plot && x.item.src.trim()), sel = list.find(x => x.item.id === s.selected), others = list.filter(x => x.item.id !== s.selected && x.plot && ['function', 'functionY', 'implicit'].includes(x.plot.kind)), [cross, setCross] = useState<{ text: string; pts: Pt[]; area: { value: number; a: number; b: number } | null } | null>(null), [lim, setLim] = useState(['0', '1']), [area, setArea] = useState('')
  useEffect(() => { setCross(null); setArea('') }, [s.selected])
  const go = (p: Pt) => { if (!Number.isFinite(p.y)) return; setPin({ id: s.selected!, x: p.x, y: p.y }); const [a, b, c, d] = s.view; if (p.x < a || p.x > b || p.y < c || p.y > d) s.set({ view: [p.x - (b - a) / 2, p.x + (b - a) / 2, p.y - (d - c) / 2, p.y + (d - c) / 2] }) }
  const pts = (l: Pt[]) => (l.length ? <>{l.slice(0, 24).map((p, i) => <button key={i} className="chip" onClick={() => go(p)}>{p.exact && p.exact.length < 80 ? <Tex s={`x=${p.exact}`} /> : p.label}</button>)}{l.length > 24 && <span className="dim">and {l.length - 24} more</span>}</> : <span className="dim">none in view</span>)
  const ivs = (l: [number, number][], r: Analysis) => (l.length ? l.slice(0, 12).map(([a, b], i) => <span key={i} className="chip">({Math.abs(a - r.window[0]) < 1e-9 ? '…' : short(a)}, {Math.abs(b - r.window[1]) < 1e-9 ? '…' : short(b)})</span>) : <span className="dim">nowhere in view</span>)
  const r = an && an.id === s.selected ? an.r : undefined, f = sel?.plot?.kind === 'function' ? sel.plot.f[0] : null
  const tangent = () => { const h = 1e-5 * Math.max(1, Math.abs(pin!.x)), m = (f!(pin!.x + h) - f!(pin!.x - h)) / (2 * h), n = (x: number) => Number(x.toPrecision(9)); s.addItems([`y = ${n(m)}*(x - ${n(pin!.x)}) + ${n(pin!.y)}`.replace(/- -/g, '+ ')]) }
  const integral = async () => { const src = sel!.item.src.replace(/^\s*y\s*=/, ''); try { const v = await compute({ t: 'intent', intent: { op: 'area', f: looksLikeLatex(src) ? src : src, g: '0', range: [lim[0], lim[1]], say: '' }, scope: { ...scope, vars: { ...scope.vars, ...Object.fromEntries(Object.entries(s.sliders).map(([k, q]) => [k, String(q.value)])) } } }); setArea(`Area between the curve and the x-axis: ${v.result!.main.text}${v.result!.approx ? ` ≈ ${v.result!.approx.text}` : ''}`); s.set({ shade: { f: sel!.item.src, g: '0', a: lim[0], b: lim[1] } }) } catch (e) { setArea((e as Error).message) } }
  return <>
    <label className="lab">Expression<select className="field" value={s.selected ?? ''} onChange={e => { s.set({ selected: +e.target.value }); setPin(null) }}>{!sel && <option value="">Choose one</option>}{list.map((x, i) => <option key={x.item.id} value={x.item.id}>{i + 1}: {x.item.label || (looksLikeLatex(x.item.src) ? x.item.src.replace(/\\(left|right|operatorname|mathrm)|[{}]/g, '').replace(/\\/g, '') : x.item.src)}</option>)}</select></label>
    {!sel ? <p className="empty">Choose an expression to study.</p> : !f ? <p className="empty">Automatic analysis works on graphs of the form y = f(x). Intersections below also work for implicit curves.</p> : an?.error ? <p className="bad">{an.error}</p> : !r ? <p className="dim" aria-busy>Working…</p> : <>
      <dl className="facts">
        <div><dt>Domain</dt><dd>{r.domain}</dd></div><div><dt>Range</dt><dd>{r.range}</dd></div>
        <div><dt>x-intercepts</dt><dd>{pts(r.roots)}</dd></div><div><dt>y-intercept</dt><dd>{r.yIntercept ? pts([r.yIntercept]) : <span className="dim">none</span>}</dd></div>
        <div><dt>Maxima</dt><dd>{pts(r.maxima)}</dd></div><div><dt>Minima</dt><dd>{pts(r.minima)}</dd></div><div><dt>Critical points</dt><dd>{pts(r.critical)}</dd></div><div><dt>Inflections</dt><dd>{pts(r.inflections)}</dd></div>
        <div><dt>Increasing</dt><dd>{ivs(r.increasing, r)}</dd></div><div><dt>Decreasing</dt><dd>{ivs(r.decreasing, r)}</dd></div><div><dt>Concave up</dt><dd>{ivs(r.concaveUp, r)}</dd></div><div><dt>Concave down</dt><dd>{ivs(r.concaveDown, r)}</dd></div>
        <div><dt>Asymptotes</dt><dd>{[...r.vertical.map(p => p.label), ...new Set(r.horizontal.map(p => `y = ${short(p.y)}`)), ...new Set(r.oblique.map(p => `y = ${short(p.m)}x${p.b ? ` ${p.b < 0 ? '−' : '+'} ${short(Math.abs(p.b))}` : ''}`))].map(t => <span key={t} className="chip">{t}</span>)}{!r.vertical.length && !r.horizontal.length && !r.oblique.length && <span className="dim">none found</span>}</dd></div>
        {!!(r.holes.length + r.jumps.length) && <div><dt>Breaks</dt><dd>{[...r.holes.map(p => `hole at ${p.label}`), ...r.jumps.map(p => `jump at x = ${p.label}`)].slice(0, 20).map(t => <span key={t} className="chip">{t}</span>)}</dd></div>}
        {(r.symmetry || r.period) && <div><dt>Pattern</dt><dd>{[r.symmetry && `${r.symmetry} function`, r.period && `period ${short(r.period)}`].filter(Boolean).join(', ')}</dd></div>}
        {r.derivative && <div><dt>Derivative</dt><dd><Tex s={r.derivative} block /></dd></div>}
      </dl>
      <p className="small dim">{r.notes.length ? `${r.notes.join('. ')}. ` : ''}Exact values are shown for x-intercepts that have them. The rest is numerical, for the visible part of the graph.</p>
      <div className="row wrap">{r.derivative && <button className="btn s" onClick={() => s.addItems([`y = ${r.derivative}`])}>Graph the derivative</button>}{pin?.id === s.selected && <button className="btn s" onClick={tangent}>Tangent at the traced point</button>}</div>
      <div className="row" style={{ alignItems: 'end' }}><label className="lab">Area from<Spin value={lim[0]} onChange={t => setLim([t, lim[1]])}><input className="field num" value={lim[0]} onChange={e => setLim([e.target.value, lim[1]])} onKeyDown={e => stepKey(e, t => setLim([t, lim[1]]))} /></Spin></label><label className="lab">to<Spin value={lim[1]} onChange={t => setLim([lim[0], t])}><input className="field num" value={lim[1]} onChange={e => setLim([lim[0], e.target.value])} onKeyDown={e => stepKey(e, t => setLim([lim[0], t]))} /></Spin></label><button className="btn" onClick={integral}>Shade</button></div>{area && <p className="num">{area}</p>}
    </>}
    {sel && !!others.length && ['function', 'functionY', 'implicit'].includes(sel.plot!.kind) && <section className="stack"><h3>Intersections</h3><div className="row wrap">{others.map(o => <button key={o.item.id} className="btn s" onClick={() => compute({ t: 'cross', f: sel.item.src, g: o.item.src, scope, sliders: sliderValues(s.sliders), box: s.view }).then(c => { setCross({ text: '', pts: c.points, area: c.area }); setMarks(c.points) }, e => setCross({ text: e.message, pts: [], area: null }))}>With {list.indexOf(o) + 1}</button>)}</div>{cross && (cross.text ? <p className="bad">{cross.text}</p> : <div>{pts(cross.pts)}{cross.area && <p className="num">Area enclosed between the first and last crossing: {Number(cross.area.value.toPrecision(10))}</p>}</div>)}</section>}
  </>
}
function ViewOptions() {
  const { opts: o, option, view, set } = useStore(), box = (k: keyof typeof o, t: string) => <label className="check" key={k}><input type="checkbox" checked={o[k] as boolean} onChange={e => option({ [k]: e.target.checked })} />{t}</label>
  const put = (i: number, x: number) => { const v = [...view] as typeof view; v[i] = x; if (v[0] < v[1] && v[2] < v[3]) { set({ view: v }); if (i > 1) option({ square: false }) } }
  const edge = (i: number, label: string) => <label className="lab">{label}<Spin value={String(Number(view[i].toPrecision(6)))} onChange={t => put(i, +t)}><input className="field num" type="number" step="any" key={view[i]} defaultValue={Number(view[i].toPrecision(6))} onBlur={e => put(i, +e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /></Spin></label>
  return <div className="stack">{box('grid', 'Grid')}{box('minor', 'Minor grid lines')}{box('axes', 'Axes')}{box('numbers', 'Numbers')}{box('polar', 'Polar grid')}{box('pi', 'Label the x-axis in multiples of π')}{box('square', 'Same scale on both axes')}{box('logX', 'Logarithmic x-axis')}{box('logY', 'Logarithmic y-axis')}{box('points', 'Mark key points of the selected function')}{box('heat', 'Colour contour maps')}
    <div className="row"><label className="lab">x-axis label<input className="field" value={o.xLabel} onChange={e => option({ xLabel: e.target.value })} /></label><label className="lab">y-axis label<input className="field" value={o.yLabel} onChange={e => option({ yLabel: e.target.value })} /></label></div>
    <div className="gopts" style={{ border: 0, margin: 0, padding: 0 }}>{edge(0, 'x from')}{edge(1, 'x to')}{edge(2, 'y from')}{edge(3, 'y to')}</div>
    <button className="btn" style={{ justifySelf: 'start' }} onClick={() => { option({ ...DEFAULT_GRAPH, ...Object.fromEntries(OPTIONS3.map(k => [k, o[k]])) }); set({ view: [-10, 10, -7, 7] }) }}>Reset everything</button></div>
}
