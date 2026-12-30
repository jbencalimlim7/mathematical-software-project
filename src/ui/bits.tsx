import { type ReactNode, memo, useEffect, useImperativeHandle, useMemo, useRef, type Ref } from 'react'
import katex from 'katex'
import { MathfieldElement } from 'mathlive'
import { useStore } from '../state/store'
import { TRANSPOSE } from './keys'
import { moveVertical } from './cursor'
import { complete, type Hint, hintsAt, leaveUnit, namesInLine, typeMixed } from './lineHelp'
import { deleteLogBase, editLogBase, typeLogBase } from './logBase'
import { Spin, stepKey } from './Spin'

MathfieldElement.soundsDirectory = null
MathfieldElement.fontsDirectory = null

export const Tex = memo(function Tex({ s, block, label }: { s: string; block?: boolean; label?: string }) {
  const html = useMemo(() => katex.renderToString(/matrix\}/.test(s) ? `\\def\\arraystretch{${/\\frac/.test(s) ? 1.75 : 1.2}}${s}` : s, { macros: /matrix\}/.test(s) ? { '\\frac': '\\dfrac' } : {}, throwOnError: false, displayMode: block, strict: false, trust: false, output: 'htmlAndMathml' }), [s, block])
  return <span className={block ? 'scroll-x' : undefined} style={block ? { display: 'block' } : undefined} aria-label={label} dangerouslySetInnerHTML={{ __html: html }} />
})

/** A key label. A leading "$" marks mathematics. */
export const KeyLabel = ({ s }: { s: string }) => (s[0] === '$' ? <Tex s={s.slice(1)} /> : <>{s}</>)

const PATHS: Record<string, string> = {
  notebook: 'M6 3h13v18H6zM6 7H3.5M6 12H3.5M6 17H3.5M10 8h5M10 12h5M10 16h3', up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6', again: 'M20 12a8 8 0 1 1-2.6-5.9M20 3v5h-5', share: 'M12 15V3M8 7l4-4 4 4M5 13v7h14v-7',
  mechanics: 'M12 8.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1',
  civil: 'M2 15h20M2 15l5-8h10l5 8M7 7l5 8 5-8M2 15l-1 4h3zM22 15l-1 4h3z',
  statmodels: 'M4 4v16h16M6 17c5 0 5-10 12-10M7 14h.01M10 16h.01M13 8h.01M17 10h.01', study: 'M6 3h9l4 4v14H6zM15 3v4h4M9 11h3M9 15h3M15 11l1 1 2-2M15 15l1 1 2-2', dynamics: 'M12 12c-2-5-9-5-9 0s7 5 9 0 9-5 9 0-7 5-9 0M12 12c-1-3-5-3-5 0s4 3 5 0 5-3 5 0-4 3-5 0',
  learn: 'M6 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 5.500l8 5.500M8 12h8M8 18.500l8-5.500', algorithms: 'M4 20v-5M9 20v-9M14 20v-7M19 20V8M4 9l4-4 4 3 7-5M16 3h3v3', logic: 'M4 5h16v14H4zM4 10h16M10 10v9M13 14.500l1.500 1.500 3-3.500M6 14.500h2',
  tostart: 'M6 5v14M19 5l-9 7 9 7z', stepback: 'M16 5l-9 7 9 7z', stepon: 'M8 5l9 7-9 7z', toend: 'M18 5v14M5 5l9 7-9 7z',
  bayes: 'M3 20h18M4 17c4 0 3.5-9 6.5-9s2.500 9 6.500 9M8 17c5 0 4.500-13 7-13s2 13 5 13', uncertain: 'M4 4v16h16M7 14c4-1 6-3 12-8M7 17c5 0 8-2 12-4M7 11.500c3-1 6-4 9-7.500', pde2: 'M4 20 3 9l8-6 9 5-1 11zM3 9l8 3 9-4M11 3v9M11 12l-7 8M11 12l8 7',
  chemical: 'M9 2.5h6M10 2.5v6.5L4.6 18.6a1.9 1.9 0 0 0 1.7 2.9h11.4a1.9 1.9 0 0 0 1.7-2.9L14 9V2.5M7 15h10',
  circuits: 'M3 6h3l1-2 2 4 2-4 2 4 1-2h7v5M21 13h-4M21 13h2M18.5 15.5h5M21 15.5V20H3v-5M1 15h4M2 12.5h2M3 12.5V6',
  control: 'M2 9h4M8 9a2 2 0 1 0-4 0 2 2 0 1 0 4 0M8 9h3M11 5.5h7v7h-7zM18 9h4M20 9v9H6v-7M4.8 12.2 6 11l1.2 1.2', wavelets: 'M2 12h4c1.5 0 1.5-3 2.5-3s1.2 9 2.2 9S11.5 4 12.5 4s1 13 2.2 13 1.3-7 2.3-7 1 2 2.5 2H22', transforms: 'M4 4v16h16M8 7.5l3 3M11 7.5l-3 3M8 14l3 3M11 14l-3 3M17 9.5a1.6 1.6 0 1 0 .01 0', signals: 'M3 12h2.5l2-7 4 14 3.5-11 2 4H21', units: 'M3 8h18v8H3zM7 8v3M11 8v4.5M15 8v3M19 8v0', modeling: 'M4 4v16h16M7 17c3 0 4-9 8-9h5M15.5 12.5v5M13.5 15.5h4M18.5 6.5 20 8l-1.5 1.5', charts: 'M4 20h16M5.5 17v-5h3v5M10.5 17V5h3v12M15.5 17V9h3v8',
  features: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', menu: 'M4 7h16M4 12h16M4 17h16', check: 'M5 12.5l4.5 4.5L19 7',
  calculator: 'M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01',
  graph: 'M4 3v17h17M7 16c4 0 4-10 7-10s3 6 6 6', matrix: 'M7 4H4v16h3M17 4h3v16h-3M9 9h.01M15 9h.01M9 15h.01M15 15h.01M12 12h.01',
  graph3d: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12 4 7.5', stats: 'M4 20h17M7 20v-6M12 20V5M17 20v-9',
  grid: 'M4 9h16M4 15h16M9 4v16M15 4v16', geometry: 'M12 4 4 19h16zM12 4v15M12 2.5v.01', programs: 'M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14', mathbox: 'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01',
  tidy: 'M4 5h5v5H4zM15 3h5v5h-5zM15 14h5v5h-5zM9 7.5h3v9h3M12 5.5h3',
  automata: 'M6 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM9 12h6M13 10l2 2-2 2M4.5 9C4 4 8 4 7.5 9',
  numbers: 'M5 5h4v4H5zM15 5h4v4h-4zM5 15h4v4H5zM12 12h.01M17 17h.01M12 7h.01M7 12h.01M17 12h.01M12 17h.01',
  networks: 'M6 4.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 6.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM8 15.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM8 7l8 1.2M6.4 8.5l1.3 7M16.7 10.1 9.4 16',
  discrete: 'M12 3v4M12 7l-6 5M12 7l6 5M6 12v0M6 12l-3 6M6 12l3 6M18 12l-3 6M18 12l3 6M2 21h2M8 21h2M14 21h2M20 21h2',
  shapes: 'M12 3.5l8.5 6.2-3.3 10H6.8l-3.3-10zM12 3.5v8M12 11.5l8.5-1.8M12 11.5l-8.5-1.8M12 11.5l5.2 8.2M12 11.5l-5.2 8.2',
  complex: 'M12 3v18M3 12h18M12 6.5a5.5 5.5 0 1 1-5.5 5.5M4.6 9.8l1.9 2.2 2.2-1.9M17 5h.01M6 18h.01',
  tensors: 'M4 8.5h11.5V20H4zM4 14.2h11.5M9.8 8.5V20M4 8.5L8.5 4H20v11.5L15.5 20M15.5 8.5L20 4',
  abstract: 'M12 3.5l7.4 4.25v8.5L12 20.5l-7.4-4.25v-8.5zM12 8.2v7.6M8.7 10.1l6.6 3.8M15.3 10.1l-6.6 3.8',
  special: 'M4 20C7 20 7 5 12 5s5 9 8 9M4 5v15h16M12 5v.01M17 17.5h.01',
  optimize: 'M4 4v16h16M7 17V9l5-3 6 5v6zM15.5 5.5h.01M12 6l3.5-.5',
  numerical: 'M4 4v16h17M7 7c1 7 4 10 13 10.5M8 13h.01M11.5 16h.01M16 17.5h.01', cas: 'M4 6h6M7 3v6M14 6h6M4.5 15.5l5 5M9.5 15.5l-5 5M14 16h6M14 20h6', window: 'M14 4h6v6M20 4l-9 9M10 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M19 5l-1.4 1.4M6.4 17.6 5 19', moon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z',
  gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.5 4.5', undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.8-2.5 2.1-2.5 3.8M12 17h.01', keyboard: 'M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM7 10h.01M11 10h.01M15 10h.01M8 14h8',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', x: 'M6 6l12 12M18 6 6 18', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', play: 'M7 4v16l13-8z', pause: 'M8 5v14M16 5v14', home: 'M4 11l8-7 8 7M6 10v10h12V10', more: 'M5 12h.01M12 12h.01M19 12h.01', go: 'M5 12h14M13 6l6 6-6 6', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', download: 'M12 4v11M7 11l5 5 5-5M4 20h16', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', stop: 'M6 6h12v12H6z',
}
export const Icon = ({ n, size = 18 }: { n: string; size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={n === 'more' || n === 'calculator' || n === 'mathbox' || n === 'matrix' ? 2 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={PATHS[n]} /></svg>
export const IconBtn = ({ n, label, onClick, small, ...rest }: { n: string; label: string; onClick: () => void; small?: boolean; disabled?: boolean; 'aria-pressed'?: boolean; 'aria-expanded'?: boolean }) => <button type="button" className={`btn icon quiet${small ? ' s' : ''}`} aria-label={label} title={label} onClick={onClick} {...rest}><Icon n={n} size={small ? 16 : 18} /></button>
/** Opens the guide at the section whose title starts with `to`. */
export const GuideLink = ({ to }: { to: string }) => <IconBtn small n="help" label={`Guide: ${to}`} onClick={() => useStore.setState({ guide: to })} />
export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return <div className="seg" role="group" aria-label={label}>{options.map(([v, t]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{t}</button>)}</div>
}
/** `steps` adds up and down buttons, with an optional smallest and largest value. */
export const Field = ({ label, value, onChange, onEnter, steps, tight, ...rest }: { label: string; value: string; onChange: (v: string) => void; onEnter?: () => void; steps?: [min?: number, max?: number]; tight?: boolean; placeholder?: string; inputMode?: 'decimal' | 'text' }) => {
  const input = <input className="field num" value={value} onChange={e => onChange(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') onEnter?.(); else if (steps) stepKey(e, onChange, ...steps) }} spellCheck={false} autoComplete="off" {...rest} />
  return <label className="lab">{label}{steps ? <Spin value={value} onChange={onChange} min={steps[0]} max={steps[1]} tight={tight}>{input}</Spin> : input}</label>
}

export interface MathHandle { insert: (tex: string) => void; command: (c: 'deleteBackward' | 'moveToPreviousChar' | 'moveToNextChar' | 'moveToPreviousPlaceholder' | 'moveToNextPlaceholder') => void; /** Up or down. In an empty line, or right after a line from the history, it goes through the history. */ vertical: (up: boolean) => void; set: (tex: string) => void; get: () => string; focus: () => void; hints: () => Hint[]; complete: (h: Hint) => void }
/** The textbook editor. Value goes in and out as LaTeX. */
/** Where the matrix that ends at the cursor starts, or -1. */
function matrixBefore(f: MathfieldElement): number {
  for (let s = f.position - 1; s >= 0; s--) if (/^\\begin\{\w*matrix\}(?:(?!\\begin)[\s\S])*\\end\{\w*matrix\}$/.test(f.getValue(s, f.position, 'latex'))) return Math.max(0, s - 1)
  return -1
}
/** The editor's own "item before the cursor" skips matrices, so select the matrix for it. Transpose also works from inside a cell. */
function takeMatrix(f: MathfieldElement, leaveCell: boolean) {
  if (!f.selectionIsCollapsed) return
  const start = f.position
  let s = matrixBefore(f)
  for (let last = -1; leaveCell && s < 0 && f.position !== last; s = matrixBefore(f)) { last = f.position; f.executeCommand('moveAfterParent') }
  if (s < 0) f.position = start
  else f.selection = { ranges: [[s, f.position]], direction: 'forward' }
}
export function MathField({ value, onChange, onEnter, onArrow, onTab, label, placeholder, autoFocus, handle, onFocus }: {
  value: string; onChange: (tex: string) => void; onEnter?: () => void; onArrow?: (d: -1 | 1) => void; /** Says whether the key was used. */ onTab?: () => boolean; label: string; placeholder?: string; autoFocus?: boolean; handle?: Ref<MathHandle>; onFocus?: () => void
}) {
  const host = useRef<HTMLDivElement>(null), field = useRef<MathfieldElement>(null), cb = useRef({ onChange, onEnter, onArrow, onTab, onFocus })
  cb.current = { onChange, onEnter, onArrow, onTab, onFocus }
  useEffect(() => {
    const f = new MathfieldElement()
    f.setAttribute('aria-label', label)
    host.current!.append(f)
    field.current = f
    f.mathVirtualKeyboardPolicy = 'manual'; f.smartFence = true; f.smartMode = false; f.smartSuperscript = true; f.removeExtraneousParentheses = false; f.menuItems = []
    f.inlineShortcuts = { ...namesInLine(f.inlineShortcuts), ...f.inlineShortcuts, mean: '\\operatorname{mean}', median: '\\operatorname{median}', fft: '\\operatorname{fft}', log: '\\log', asin: '\\arcsin', acos: '\\arccos', atan: '\\arctan', cbrt: '\\sqrt[3]{#?}', sqrt: '\\sqrt{#?}', theta: '\\theta', inf: '\\infty', dx: 'dx', dt: 'dt', dy: 'dy', '*': '\\times', '**': '^' }
    if (placeholder) f.setAttribute('placeholder', `\\text{${placeholder}}`)
    f.value = value
    const input = () => cb.current.onChange(f.getValue('latex'))
    const key = (e: KeyboardEvent) => {
      if ((e.key === 'Backspace' || e.key === 'Delete') && !e.isComposing && deleteLogBase(f, e.key === 'Backspace', input)) { e.preventDefault(); e.stopPropagation(); return }
      if (e.key === '(' && !e.isComposing) typeLogBase(f, input)
      if (!e.isComposing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key !== 'Shift') { const m = typeMixed(f, e.key, gap, input); gap = m.gap; if (m.done) { e.preventDefault(); e.stopPropagation(); return } }
        leaveUnit(f, e.key, input)
      }
      if (e.key === 'Tab' && !e.shiftKey && cb.current.onTab?.()) { e.preventDefault(); e.stopPropagation(); return }
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); cb.current.onEnter?.() }
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && cb.current.onArrow && (f.value === '' || e.altKey || f.dataset.replay === f.value)) { e.preventDefault(); e.stopPropagation(); cb.current.onArrow(e.key === 'ArrowUp' ? -1 : 1) }
    }
    let gap = -1
    // Keyboards on a phone send text without keys
    const before = (e: Event) => { const d = (e as InputEvent).data; if (d?.length === 1) leaveUnit(f, d, input) }
    const focus = () => cb.current.onFocus?.()
    f.addEventListener('input', input); f.addEventListener('keydown', key, { capture: true }); f.addEventListener('focusin', focus); f.addEventListener('beforeinput', before, { capture: true }); editLogBase(f, input)
    if (autoFocus) requestAnimationFrame(() => f.focus())
    return () => { f.remove(); field.current = null }
    // The element is created once; later values arrive through the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { const f = field.current; if (f && f.getValue('latex') !== value) f.setValue(value, { silenceNotifications: true }) }, [value])
  useImperativeHandle(handle, () => ({
    insert: t => { const f = field.current!; if (t === '(') typeLogBase(f, () => {}); if (t.includes('#@')) takeMatrix(f, t === TRANSPOSE); f.insert(t, { focus: true, format: 'latex', selectionMode: /#\?|#0|placeholder/.test(t) ? 'placeholder' : 'after' }); cb.current.onChange(f.getValue('latex')) },
    command: c => { const f = field.current!; if (c !== 'deleteBackward' || !deleteLogBase(f, true, () => {})) f.executeCommand(c); f.focus(); cb.current.onChange(f.getValue('latex')) },
    vertical: up => {
      const f = field.current!
      f.focus()
      if (cb.current.onArrow && (f.value === '' || (f.dataset.replay === f.value && f.selectionIsCollapsed && f.position === f.lastOffset))) cb.current.onArrow(up ? -1 : 1)
      else moveVertical(f, up)
    },
    set: t => { const f = field.current!; f.setValue(t, { silenceNotifications: true }); f.dataset.replay = f.value; f.executeCommand('moveToMathfieldEnd'); cb.current.onChange(f.getValue('latex')) },
    get: () => field.current!.getValue('latex'), focus: () => field.current?.focus(),
    hints: () => (field.current ? hintsAt(field.current) : []), complete: h => { const f = field.current!; complete(f, h, () => cb.current.onChange(f.getValue('latex'))) },
  }), [])
  return <div ref={host} />
}
/** Drag handle between the main area and the side panel. Arrow keys work too. */
export function Grip() {
  const side = useStore(s => s.side), set = useStore(s => s.set), to = (w: number) => set({ side: Math.round(Math.max(300, Math.min(720, w))) })
  return <div className="grip" role="separator" aria-orientation="vertical" aria-label="Resize the side panel" aria-valuenow={side} aria-valuemin={300} aria-valuemax={720} tabIndex={0}
    onKeyDown={e => { if (e.key === 'ArrowLeft') to(side + 20); if (e.key === 'ArrowRight') to(side - 20) }}
    onPointerDown={e => { const x = e.clientX, w = side, el = e.currentTarget; el.setPointerCapture(e.pointerId); const move = (m: PointerEvent) => to(w + x - m.clientX); el.addEventListener('pointermove', move); el.addEventListener('pointerup', () => el.removeEventListener('pointermove', move), { once: true }) }} />
}
export const Split = ({ main, side }: { main: ReactNode; side: ReactNode }) => { const w = useStore(s => s.side); return <div className="split" style={{ gridTemplateColumns: `minmax(0,1fr) auto min(${w}px, 46vw)` }}>{main}<Grip />{side}</div> }
