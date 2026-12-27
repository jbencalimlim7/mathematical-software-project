import { type ReactNode, useEffect, useMemo, useRef } from 'react'
import text from '../../docs/GUIDE.md?raw'
import { ask } from '../state/actions'
import { useStore } from '../state/store'
import { type Block, parseGuide } from './guideText'
import { IconBtn } from './bits'

const inline = (s: string): ReactNode[] => s.split(/(`[^`]+`|\*\*[^*]+\*\*)/).map((p, i) => (p[0] === '`' ? <code key={i}>{p.slice(1, -1)}</code> : p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : p))
/** The user guide. Its text is docs/GUIDE.md, so the app and the repository show the same guide. */
export function Guide() {
  const box = useRef<HTMLDialogElement>(null), body = useRef<HTMLDivElement>(null), blocks = useMemo(() => parseGuide(text), []), close = () => useStore.setState({ guide: false })
  useEffect(() => { const d = box.current!; if (!d.open) d.showModal() }, [])
  const run = (t: string) => { close(); void ask(t) }
  const draw = (b: Block, i: number) => b.k === 'h2' ? <h2 key={i} id={`g${i}`}>{b.text}</h2> : b.k === 'h3' ? <h3 key={i}>{b.text}</h3> : b.k === 'p' ? <p key={i}>{inline(b.text)}</p>
    : b.k === 'ul' ? <ul key={i}>{b.items.map((t, j) => { const q = /^Try: `(.+)`$/.exec(t); return q ? <li key={j} className="try"><button className="btn s" onClick={() => run(q[1])}>Try</button><code>{q[1]}</code></li> : <li key={j}>{inline(t)}</li> })}</ul>
      : <div key={i} className="scroll-x"><table className="data"><thead><tr>{b.rows[0].map((c, j) => <th key={j}>{inline(c)}</th>)}</tr></thead><tbody>{b.rows.slice(1).map((r, j) => <tr key={j}>{r.map((c, n) => <td key={n}>{inline(c)}</td>)}</tr>)}</tbody></table></div>
  return <dialog ref={box} className="guide" aria-label="Guide" onClose={close} onPointerDown={e => { if (e.target === e.currentTarget) close() }}>
    <header><h2>UltraMath guide</h2><IconBtn n="x" label="Close the guide" onClick={close} /></header>
    <nav aria-label="Guide sections">{blocks.map((b, i) => b.k === 'h2' && <button key={i} onClick={() => { const e = body.current!; e.scrollTop = (e.querySelector(`#g${i}`) as HTMLElement).offsetTop - e.offsetTop }}>{b.text}</button>)}</nav>
    <div className="guide-text" ref={body} tabIndex={0}>{blocks.map(draw)}</div>
  </dialog>
}
