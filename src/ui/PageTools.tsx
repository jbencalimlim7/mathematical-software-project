import { useEffect, useRef, useState } from 'react'
import { codeFor, LANGUAGES } from '../notes/code'
import { partsTex } from '../notes/latex'
import type { Block, Part } from '../notes/types'
import { copy } from '../state/actions'
import { before, blocksHere, COPIED, placeOf, stateOf } from '../state/collect'
import { addBlock, addPage } from '../state/notes'
import { scopeOf, useStore } from '../state/store'
import { Icon } from './bits'
import { inputsOf, partsOfPage, titleOf } from './capture'
import { save } from './download'
import { fileName, savePicture } from './pictures'
import { partsOf, picturesIn, savePartsTex } from './report'

const page = () => document.querySelector<HTMLElement>('main.main')
const S = useStore.getState
/** What the page shows, as parts. */
function shown(): Part[] | string {
  const s = S(), w = s.workspace, id = 'here'
  if (COPIED.includes(w)) { const p = [...before(w), ...partsOfPage(page()!)]; return p.length ? p : 'There is nothing on this page to export yet.' }
  const pics = () => picturesIn(page()?.querySelector('.cas-out, [aria-label="Result"], [aria-label="Output"]'))
  if (w === 'calculator') { const all = s.history.filter(e => e.result); return all.length ? all.flatMap(e => partsOf({ key: id, ms: 0, result: e.result })) : 'The history is empty.' }
  if (w === 'graph') { const l = s.items.filter(i => i.visible && i.src.trim()); return l.length ? before(w).concat(l.map((i): Part => ({ t: 'text', text: i.src }))) : 'There is no graph on this page yet.' }
  if (w === 'cas' && s.cas?.answer) return [...partsOf({ key: id, ms: 0, cas: s.cas.answer }), ...pics()]
  if (w === 'matrix' && s.op?.result) return [...partsOf({ key: id, ms: 0, matrix: s.op.result }), ...pics()]
  if (w === 'programs') return partsOfPage(page()!)
  const b = blocksHere()
  if (Array.isArray(b) && s.numerical?.answer) return [...partsOf({ key: id, ms: 0, answer: s.numerical.answer }), ...pics()]
  return typeof b === 'string' ? b : 'There is nothing on this page to export yet.'
}
/** The charts that can be seen now. */
const charts = () => [...(page()?.querySelectorAll('svg') ?? [])].filter(s => { const r = s.getBoundingClientRect(); return r.width >= 120 && r.height >= 60 && !s.closest('button, .katex, aside, .geo-tools') })
export function PageTools() {
  const w = useStore(s => s.workspace), say = useStore(s => s.say), [open, setOpen] = useState(false), [pics, setPics] = useState<SVGSVGElement[]>([]), box = useRef<HTMLDivElement>(null)
  useEffect(() => { setOpen(false) }, [w])
  useEffect(() => { if (!open) return; const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }; addEventListener('pointerdown', out); return () => removeEventListener('pointerdown', out) }, [open])
  const guard = async (f: () => void | Promise<void>) => { setOpen(false); try { await f() } catch (e) { say(e instanceof Error ? e.message : String(e), true) } }
  const add = () => guard(async () => {
    const b = blocksHere()
    if (typeof b === 'string') { say(b, true); return }
    if (b) for (const q of b) await addBlock(q)
    else { const parts = [...before(w), ...partsOfPage(page()!)]; if (!parts.length) { say('There is nothing on this page to add yet.', true); return } await addPage(placeOf(w), parts, inputsOf(page()!), stateOf(w)) }
    say('Added to the notebook')
  })
  const latex = (go: (p: Part[]) => void | Promise<void>) => guard(() => { const p = shown(); if (typeof p === 'string') { say(p, true); return } return go(p) })
  const code = (l: 'python' | 'r') => guard(() => {
    const b = blocksHere() ?? codeBlocks()
    if (typeof b === 'string') { say(b, true); return }
    const s = S(), q = codeFor(b.map(block => ({ block, scope: 'given' in block && block.given ? { ...scopeOf(s), vars: block.given.vars, fns: block.given.fns } : { vars: {}, fns: {}, settings: s.settings }, answer: s.numerical?.answer })), l, placeOf(w))
    save(q.code, `${fileName(placeOf(w))}.${LANGUAGES[l].end}`, 'text/plain'); say(q.left.length ? `Saved. ${q.left[0]}` : `Saved as ${LANGUAGES[l].name} code`)
  })
  const item = (icon: string, name: string, run: () => void) => <button key={name} type="button" className="btn quiet" onClick={run}><Icon n={icon} size={16} /><span>{name}</span></button>
  return <div className="page-tools" ref={box} onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}>
    <button type="button" className="btn s" aria-label="Add to notebook" onClick={add} title="Add the answer of this page to the research notebook"><Icon n="notebook" size={16} /><span className="wide-only">Add to notebook</span></button>
    <button type="button" className="btn s" aria-label="Export" aria-haspopup="true" aria-expanded={open} onClick={() => { setPics(charts()); setOpen(!open) }}><Icon n="share" size={16} /><span className="wide-only">Export</span></button>
    {open && <div className="pop page-menu">
      {item('copy', 'Copy as LaTeX', () => latex(p => copy(partsTex(p.filter(q => q.t !== 'picture')))))}{item('download', 'Save as a LaTeX document', () => latex(p => savePartsTex(placeOf(w), p)))}
      {item('programs', 'Save as Python code', () => code('python'))}{item('programs', 'Save as R code', () => code('r'))}
      {pics.length > 0 && <><p className="small dim">Save a chart as PNG, SVG or PDF</p>{pics.slice(0, 12).map((s, i) => item('charts', titleOf(s) === 'Picture' ? `Picture ${i + 1}` : titleOf(s), () => guard(() => savePicture(s, titleOf(s)))))}</>}
    </div>}
  </div>
}
/** Copied pages have their code from what is filled in there. */
function codeBlocks(): Block[] | string { const w = S().workspace; return [{ id: 'here', k: 'page', from: w, title: placeOf(w), when: '', inputs: [], parts: partsOfPage(page()!), state: stateOf(w) }] }
