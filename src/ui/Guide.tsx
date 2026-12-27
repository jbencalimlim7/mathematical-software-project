import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import text from '../../docs/GUIDE.md?raw'
import { ask } from '../state/actions'
import { useStore } from '../state/store'
import { type Block, parseGuide, searchGuide, slug } from './guideText'
import { IconBtn } from './bits'

/** The user guide. Its text is docs/GUIDE.md, so the app and the repository show the same guide. It opens at the part for the current screen. */
export function Guide() {
  const start = useStore(s => s.guide) ?? '', box = useRef<HTMLDialogElement>(null), body = useRef<HTMLDivElement>(null), all = useMemo(() => parseGuide(text), []), [q, setQ] = useState(''), [at, setAt] = useState('')
  const blocks = useMemo(() => (q.trim() ? searchGuide(all, q) : all), [all, q]), close = () => useStore.setState({ guide: null })
  const [target, setTarget] = useState({ id: '' }), jump = (id: string) => { setQ(''); setTarget({ id }) }
  // After the whole guide is on the page again, because a search shows only a part of it
  useLayoutEffect(() => { const e = body.current!, h = target.id && e.querySelector<HTMLElement>(`[id="g-${target.id}"]`); if (h) { e.scrollTop = h.offsetTop - e.offsetTop - 6; follow() } }, [target])
  useEffect(() => { const d = box.current!; if (!d.open) d.showModal(); body.current!.focus(); const h = start && all.find(b => (b.k === 'h2' || b.k === 'h3') && b.text.startsWith(start)); if (h && 'text' in h) jump(slug(h.text)) }, [start])
  // The list of sections follows the reading position
  const follow = () => { const e = body.current!; let id = ''; for (const h of e.querySelectorAll('h2')) if (h.offsetTop - e.offsetTop <= e.scrollTop + 60) id = h.id; setAt(id) }
  useEffect(() => { const n = box.current!.querySelector('nav')!, b = n.querySelector<HTMLElement>('[aria-current]'); if (b) n.scrollLeft = b.offsetLeft - n.offsetLeft - 12 }, [at])
  const run = (t: string) => { close(); void ask(t) }
  const inline = (s: string): ReactNode[] => s.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(#[^)]+\))/).map((p, i) => { const l = /^\[(.+)\]\(#(.+)\)$/.exec(p); return l ? <button key={i} className="link" onClick={() => jump(l[2])}>{l[1]}</button> : p[0] === '`' ? <code key={i}>{p.slice(1, -1)}</code> : p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : p })
  const draw = (b: Block, i: number) => {
    switch (b.k) {
      case 'h2': return <h2 key={i} id={`g-${slug(b.text)}`}>{b.text}</h2>
      case 'h3': return <h3 key={i} id={`g-${slug(b.text)}`}>{b.text}</h3>
      case 'p': return <p key={i}>{inline(b.text)}</p>
      case 'ol': return <ol key={i}>{b.items.map((t, j) => <li key={j}>{inline(t)}</li>)}</ol>
      case 'ul': return <ul key={i}>{b.items.map((t, j) => { const e = /^Try: `(.+)`$/.exec(t); return e ? <li key={j} className="try"><button className="btn s" onClick={() => run(e[1])}>Try</button><code>{e[1]}</code></li> : <li key={j}>{inline(t)}</li> })}</ul>
      case 'table': return <div key={i} className="scroll-x"><table className="data"><thead><tr>{b.rows[0].map((c, j) => <th key={j}>{inline(c)}</th>)}</tr></thead><tbody>{b.rows.slice(1).map((r, j) => <tr key={j}>{r.map((c, n) => <td key={n}>{inline(c)}</td>)}</tr>)}</tbody></table></div>
    }
  }
  return <dialog ref={box} className="guide" aria-label="Guide" onClose={close} onPointerDown={e => { if (e.target === e.currentTarget) close() }}>
    <header><h2>UltraMath guide</h2><input className="field" type="search" aria-label="Search the guide" placeholder="Search the guide, for example: median" value={q} onChange={e => { setQ(e.target.value); if (body.current) body.current.scrollTop = 0 }} /><IconBtn n="x" label="Close the guide" onClick={close} /></header>
    <nav aria-label="Guide sections">{all.map((b, i) => b.k === 'h2' && <button key={i} aria-current={!q && at === `g-${slug(b.text)}` ? 'true' : undefined} onClick={() => jump(slug(b.text))}>{b.text}</button>)}</nav>
    <div className="guide-text" ref={body} tabIndex={0} onScroll={follow}>{q.trim() && !blocks.length ? <p className="empty">Nothing in the guide mentions "{q.trim()}". Try one short word, or ask it in the words bar at the top of the app.</p> : blocks.map(draw)}</div>
  </dialog>
}
