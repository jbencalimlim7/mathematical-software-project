import { type KeyboardEvent, type ReactNode, useEffect, useRef } from 'react'
import { stepText } from './step'

/** `el` is the box itself, for a box that keeps its own text until it is left. */
type Change = (v: string, el: HTMLInputElement) => void
interface Steps { value: string; onChange: Change; min?: number; max?: number }

/** Small up and down buttons on the right edge of a number box. Put them after the input, inside an element with the class `spin`.
 *  They are hidden while the box holds something that is not a number. Hold one down to keep counting. */
export function Arrows({ value, onChange, min, max }: Steps) {
  const set = useRef(onChange), timer = useRef(0), held = useRef(false), box = useRef<HTMLSpanElement>(null)
  useEffect(() => { set.current = onChange })
  const stop = () => clearTimeout(timer.current)
  useEffect(() => stop, [])
  // The text on screen counts, also when the box has not passed it on yet
  const step = (by: 1 | -1) => { const el = box.current?.parentElement?.querySelector('input'), v = el ? stepText(el.value, by, min, max) : null; if (!el || v === null || v === el.value) return false; set.current(v, el); return true }
  const repeat = (by: 1 | -1) => { held.current = true; if (step(by)) timer.current = window.setTimeout(() => repeat(by), 80) }
  if (stepText(value, 1, min, max) === null) return null
  // Hidden from screen readers and from the Tab order: the boxes can be typed in and most follow the arrow keys
  return <span className="arrows" ref={box} aria-hidden>{([1, -1] as const).map(by => <button type="button" key={by} tabIndex={-1} title={by > 0 ? 'Up by 1' : 'Down by 1'} disabled={stepText(value, by, min, max) === value.trim()}
    onMouseDown={e => e.preventDefault()} onPointerDown={e => { held.current = false; stop(); if (!e.button) timer.current = window.setTimeout(() => repeat(by), 400) }} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={e => e.preventDefault()}
    onClick={() => { stop(); if (!held.current) step(by); held.current = false }}><svg width="9" height="6" viewBox="0 0 10 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={by > 0 ? 'M1 5l4-4 4 4' : 'M1 1l4 4 4-4'} /></svg></button>)}</span>
}
/** An input with arrow buttons. `tight` shows them only while the box is pointed at or selected, for narrow boxes. */
export const Spin = ({ children, tight, className = '', ...steps }: Steps & { children: ReactNode; tight?: boolean; className?: string }) => <span className={`spin${tight ? ' tight' : ''} ${className}`}>{children}<Arrows {...steps} /></span>
/** The up and down keys do the same as the buttons. */
export function stepKey(e: KeyboardEvent<HTMLInputElement>, onChange: Change, min?: number, max?: number) {
  if ((e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || e.altKey || e.ctrlKey || e.metaKey) return
  const el = e.currentTarget, v = stepText(el.value, e.key === 'ArrowUp' ? 1 : -1, min, max)
  if (v !== null) { e.preventDefault(); if (v !== el.value) onChange(v, el) }
}
