import { useState } from 'react'
import { useStore } from '../state/store'
import type { Scope } from '../engine/evaluate'
import { COMMON2, COMMON3, type Preset } from '../graph/library'
import { itemLatex } from '../graph/text'
import { KeyLabel, type MathHandle, Seg, Tex } from './bits'
import { GRAPH_KEYS } from './keys'

/** On-screen keyboard for graph expressions. Keys do not take focus, so the cursor stays in the expression. */
export function Keyboard({ three, press, onEnter, enter = 'Next expression' }: { three: boolean; enter?: string; press: (f: (h: MathHandle) => void) => void; onEnter: () => void }) {
  const [page, setPage] = useState<'main' | 'functions' | 'letters'>('main')
  const edit = (label: string, name: string, f: (h: MathHandle) => void, cls = '') => <button type="button" className={`key ${cls}`} aria-label={name} title={name} onClick={() => press(f)}>{label}</button>
  return <div className="kb" role="group" aria-label="On-screen keyboard" onPointerDown={e => e.preventDefault()}>
    <Seg label="Keys" value={page} onChange={setPage} options={[['main', '123'], ['functions', 'Functions'], ['letters', 'Letters']]} />
    <div className="kb-keys">{GRAPH_KEYS(three)[page].map(([l, t, n]) => <button type="button" key={n} className={`key${/^[\d.]$/.test(l) ? ' num' : ''}`} aria-label={n} title={n} onClick={() => press(h => h.insert(t))}><KeyLabel s={l} /></button>)}</div>
    <div className="kb-edit">
      {edit('←', 'Move left', h => h.command('moveToPreviousChar'))}{edit('→', 'Move right', h => h.command('moveToNextChar'))}
      {edit('DEL', 'Delete', h => h.command('deleteBackward'), 'del')}{edit('AC', 'Clear this expression', h => { h.set(''); h.focus() }, 'del')}
      <button type="button" className="key eq" aria-label={enter} title={enter} onClick={onEnter}>↵</button>
    </div>
  </div>
}
/** Common functions to choose from. Constants arrive as sliders. */
export function Common({ three, scope }: { three: boolean; scope: Scope }) {
  const groups = three ? COMMON3 : COMMON2, [pick, setPick] = useState(''), group = pick in groups ? pick : Object.keys(groups)[0]
  const add = (p: Preset) => {
    const s = useStore.getState(), [id] = s.addItems([p.src], three), list = three ? 'items3' : 'items'
    // Same undo step as the new expression. A letter that already has a value keeps it.
    useStore.setState(d => ({ [three ? 'selected3' : 'selected']: id, [list]: d[list].map(i => (i.id === id ? { ...i, ...(p.range && { range: p.range }), ...(p.range2 && { range2: p.range2 }) } : i)), sliders: { ...Object.fromEntries(Object.entries(p.s ?? {}).filter(([k]) => !(k in d.vars) && !(k in d.mats)).map(([k, value]) => [k, { value, min: -5, max: 5, step: 0.1, play: false, speed: 1 }])), ...d.sliders } }))
  }
  return <section className="stack" style={{ gap: 8 }} aria-label="Common functions"><h3>{three ? 'Common surfaces and curves' : 'Common functions'}</h3>
    <label className="lab">Kind<select className="field" value={group} onChange={e => setPick(e.target.value)}>{Object.keys(groups).map(g => <option key={g}>{g}</option>)}</select></label>
    <div className="shapes">{groups[group].map(p => <button type="button" key={p.name} title={`Add ${p.src}`} onClick={() => add(p)}><b>{p.name}</b><span aria-hidden><Tex s={itemLatex(p.src, scope)} /></span></button>)}</div>
  </section>
}
