import { type KeyboardEvent as Key, type ReactNode, useEffect, useRef, useState } from 'react'
import { topicOf } from '../engine/numerical/topics'
import { copy, openNumerical } from '../state/actions'
import { OPTIMA } from '../state/numerical'
import { SPACES, spaceOf } from '../state/pages'
import { useStore } from '../state/store'
import { Icon, Seg } from './bits'
import { Spin } from './Spin'

/** `on` is for choices that are on or off. A `null` in a menu is a line between groups. */
interface Item { name: string; run: () => void; key?: string; icon?: string; on?: boolean; radio?: boolean; off?: boolean }
interface Menu { name: string; items: (Item | null)[] }
const NARROW = '(max-width: 980px)'
const SETTINGS = 'Settings'

/** The menu bar. On a narrow screen all menus are behind one button. */
/** The pages of the Engineering menu. */
const ENGINEERING = ['units', 'signals', 'transforms', 'wavelets', 'control', 'circuits', 'mechanics', 'civil', 'chemical'] as const
export function MenuBar() {
  const s = useStore(), [open, setOpen] = useState<string | null>(null), box = useRef<HTMLElement>(null)
  const [narrow, setNarrow] = useState(() => matchMedia(NARROW).matches)
  useEffect(() => { const q = matchMedia(NARROW), f = () => { setNarrow(q.matches); setOpen(null) }; q.addEventListener('change', f); return () => q.removeEventListener('change', f) }, [])
  useEffect(() => {
    if (!open) return
    const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(null) }
    addEventListener('pointerdown', out); addEventListener('focusin', out)
    return () => { removeEventListener('pointerdown', out); removeEventListener('focusin', out) }
  }, [open])
  const here = spaceOf(s.workspace), graph = s.workspace === 'graph' || s.workspace === 'graph3d'
  const menus: Menu[] = [
    { name: 'Features', items: [
      { name: 'All features', icon: 'features', on: s.workspace === 'features' || undefined, run: () => s.set({ workspace: 'features' }) }, null,
      ...SPACES.filter(p => p.id !== 'features').map(p => ({ name: p.title, icon: p.id, key: p.key === undefined ? undefined : `Alt ${p.key}`, on: p.id === s.workspace || undefined, run: () => s.set({ workspace: p.id }) })),
    ] },
    { name: 'Advanced', items: [
      { name: 'Research Notebook', icon: 'notebook', on: s.workspace === 'notebook' || undefined, run: () => s.set({ workspace: 'notebook' }) },
      { name: 'Curve fitting', icon: 'stats', run: () => { s.fill({ tab: 'fit' }); s.set({ workspace: 'stats' }) } },
      ...['interpolate', 'roots'].map(topicOf).map(t => ({ name: t.name, icon: 'numerical', on: (s.workspace === 'numerical' && topicOf(s.form.num) === t) || undefined, run: () => openNumerical(t.id) })), null,
      ...OPTIMA.map(t => ({ name: t.name, icon: 'optimize', on: (s.workspace === 'optimize' && topicOf(s.form.opt ?? OPTIMA[0].id) === t) || undefined, run: () => { s.fill({ opt: t.id }); s.set({ workspace: 'optimize' }) } })), null,
      ...(['modeling', 'charts', 'statmodels', 'learn', 'study', 'bayes', 'uncertain', 'dynamics', 'pde2', 'numbers', 'networks', 'discrete', 'logic', 'algorithms', 'shapes', 'complex', 'tensors', 'abstract', 'special', 'automata'] as const).map(id => ({ name: spaceOf(id).title, icon: id, on: s.workspace === id || undefined, run: () => s.set({ workspace: id }) })),
    ] },
    { name: 'Engineering', items: ENGINEERING.map(id => ({ name: spaceOf(id).title, icon: id, on: s.workspace === id || undefined, run: () => s.set({ workspace: id }) })) },
    { name: 'Edit', items: [
      { name: 'Undo', key: 'Ctrl Z', off: !s.past.length, run: s.undo }, { name: 'Redo', key: 'Ctrl Y', off: !s.future.length, run: s.redo }, null,
      { name: 'Copy the last answer', run: () => copy(s.ans) }, { name: 'Clear the history', off: !s.history.length, run: () => { s.set({ history: [] }); s.say('History cleared') } },
    ] },
    { name: 'View', items: [
      { name: 'Dark mode', radio: true, on: s.theme === 'dark', run: () => s.set({ theme: 'dark' }) }, { name: 'Light mode', radio: true, on: s.theme === 'light', run: () => s.set({ theme: 'light' }) }, null,
      ...(graph ? [{ name: 'Graph keyboard', on: s.keyboard, run: () => s.set({ keyboard: !s.keyboard }) }] : []),
      { name: 'Open this page in a new window', run: () => { window.open(`#${s.workspace}`, '_blank', 'popup,width=1100,height=800') } },
      { name: 'Choose what the side bar shows', run: () => s.set({ workspace: 'features' }) },
    ] },
    { name: SETTINGS, items: [] },
    { name: 'Help', items: [
      { name: 'Guide for this page', key: '?', run: () => s.set({ guide: here.guide }) }, { name: 'How to ask in words', run: () => s.set({ guide: 'Ask in words' }) }, { name: 'Keyboard shortcuts', run: () => s.set({ guide: 'Keyboard shortcuts' }) }, null,
      { name: 'Search all commands', key: 'Ctrl K', run: () => s.set({ palette: true }) },
    ] },
  ]
  const buttons = () => [...(box.current?.querySelectorAll<HTMLElement>('[data-menu]') ?? [])]
  const focusItem = (at: 'first' | 'last') => requestAnimationFrame(() => { const all = box.current?.querySelectorAll<HTMLElement>('.menu [role^=menuitem]:not(:disabled)'); all?.[at === 'first' ? 0 : all.length - 1]?.focus() })
  const close = () => { const b = buttons().find(x => x.getAttribute('aria-expanded') === 'true'); setOpen(null); b?.focus() }
  const pick = (i: Item) => { setOpen(null); i.run() }
  const keys = (e: Key) => {
    if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); close(); return }
    const t = e.target as HTMLElement
    if (t.closest('.settings')) return
    const items = [...(box.current?.querySelectorAll<HTMLElement>('.menu [role^=menuitem]:not(:disabled)') ?? [])], at = items.indexOf(t)
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (step) { e.preventDefault(); if (at >= 0) items[(at + step + items.length) % items.length].focus(); else { setOpen(t.dataset.menu ?? open); focusItem(step > 0 ? 'first' : 'last') } }
    else if (at >= 0 && (e.key === 'Home' || e.key === 'End')) { e.preventDefault(); items[e.key === 'Home' ? 0 : items.length - 1].focus() }
    else if (!narrow && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault()
      const all = buttons(), i = all.findIndex(b => b === t || b.dataset.menu === open), next = all[(i + (e.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length]
      next.focus()
      if (open) { setOpen(next.dataset.menu!); if (at >= 0) focusItem('first') }
    }
  }
  const list = (m: Menu) => m.items.map((i, k) => i
    ? <button key={i.name} type="button" tabIndex={-1} role={i.radio ? 'menuitemradio' : i.on === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={i.on} disabled={i.off} onClick={() => pick(i)}><span className="mark">{i.icon ? <Icon n={i.icon} size={17} /> : i.on ? <Icon n="check" size={16} /> : null}</span><span className="grow">{i.name}</span>{i.key && <kbd>{i.key}</kbd>}</button>
    : <hr key={k} />)
  const button = (name: string, content: ReactNode, panel: boolean, first = false) => <button key={name} type="button" data-menu={name} className="menu-btn" role={narrow ? undefined : 'menuitem'} tabIndex={narrow || first ? 0 : -1} aria-haspopup={panel ? 'dialog' : 'menu'} aria-expanded={open === name || (narrow && !!open)}
    data-here={name === 'Features' && !s.rail.includes(s.workspace) ? '' : undefined}
    onClick={() => setOpen(open === name || (narrow && open) ? null : name)} onPointerEnter={e => { if (open && !narrow && e.pointerType === 'mouse' && open !== name) { setOpen(name); e.currentTarget.focus() } }}>{content}</button>
  if (narrow) return <nav ref={box} className="menus narrow" aria-label="Menu" onKeyDown={keys}>
    {button('Menu', <><Icon n="menu" size={19} />Menu</>, false, true)}
    {open === SETTINGS ? <SettingsPanel /> : open && <div className="pop menu" role="menu" aria-label="Menu">{menus.map(m => m.name === SETTINGS
      ? <div key={m.name} role="group" aria-label={m.name}><h2>{m.name}</h2><button type="button" tabIndex={-1} role="menuitem" onClick={() => setOpen(SETTINGS)}><span className="mark"><Icon n="gear" size={17} /></span><span className="grow">Angle unit and number format</span></button></div>
      : <div key={m.name} role="group" aria-label={m.name}><h2>{m.name}</h2>{list(m)}</div>)}</div>}
  </nav>
  return <nav ref={box} className="menus" aria-label="Menu bar" onKeyDown={keys}><div role="menubar" className="row">
    {menus.map((m, i) => <div key={m.name} role="none" className="menu-of">{button(m.name, m.name, m.name === SETTINGS, i === 0)}
      {open === m.name && (m.name === SETTINGS ? <SettingsPanel /> : <div className="pop menu" role="menu" aria-label={m.name}>{list(m)}</div>)}</div>)}
  </div></nav>
}

function SettingsPanel() {
  const { settings: v, setting } = useStore()
  return <div className="pop stack settings" role="dialog" aria-label="Settings">
    <div className="lab small dim">Angle unit<Seg label="Angle unit" value={v.angle} onChange={angle => setting({ angle })} options={[['deg', 'Degrees'], ['rad', 'Radians'], ['grad', 'Gradians']]} /></div>
    <div className="lab small dim">Decimal notation<Seg label="Decimal notation" value={v.notation} onChange={notation => setting({ notation })} options={[['norm', 'Norm'], ['fix', 'Fix'], ['sci', 'Sci'], ['eng', 'Eng']]} /></div>
    {(v.notation === 'fix' || v.notation === 'sci') && <label className="lab">{v.notation === 'fix' ? 'Decimal places' : 'Significant digits'}<Spin value={String(v.places)} min={v.notation === 'fix' ? 0 : 1} max={50} onChange={t => setting({ places: +t })}><input className="field" type="number" min={v.notation === 'fix' ? 0 : 1} max={50} value={v.places} onChange={e => setting({ places: Math.max(0, Math.min(50, +e.target.value || 0)) })} /></Spin></label>}
    <label className="lab">Digits shown (up to 200)<Spin value={String(v.digits)} min={3} max={200} onChange={t => setting({ digits: +t })}><input className="field" type="number" min={3} max={200} value={v.digits} onChange={e => setting({ digits: Math.max(1, Math.min(200, Math.round(+e.target.value) || 12)) })} /></Spin></label>
    <div className="lab small dim">Complex numbers<Seg label="Complex numbers" value={v.complexForm} onChange={complexForm => setting({ complexForm })} options={[['rect', 'a + bi'], ['polar', 'r∠θ']]} /></div>
  </div>
}
