import { useState } from 'react'
import type { Blocks } from '../engine/numerical/types'

/** A block diagram. A block opens its line for a change, and new lines add signals. */
export function BlockChart({ b, onEdit }: { b: Blocks; onEdit?: (k: string, text: string) => void }) {
  const [on, setOn] = useState<number | null>(null), [text, setText] = useState(''), fresh = on === b.lines.length
  const open = (i: number, t = b.lines[i] ?? '') => { setOn(i); setText(t) }, save = (lines: string[]) => { setOn(null); onEdit?.(b.box, lines.filter(l => l.trim()).join('\n')) }
  const put = () => { if (text.trim()) save(fresh ? [...b.lines, text] : b.lines.map((l, i) => (i === on ? text : l))) }
  return <figure className="pattern blocks"><figcaption><b>{b.title}</b></figcaption>
    <div className="scroll-x"><svg viewBox={`0 0 ${b.w} ${b.h}`} width={b.w} height={b.h} role="group" aria-label={`Block diagram: ${b.lines.join(', ')}`}>
      <defs><marker id="blk-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 .6L7.4 4 0 7.4z" fill="var(--text2)" /></marker></defs>
      {b.wires.map((w, i) => { const [x, y] = w.p[w.p.length - 1], [x0, y0] = w.p[w.p.length - 2], up = Math.abs(x - x0) < 0.5; return <g key={i}><path d={`M${w.p.map(q => q.join(' ')).join('L')}`} fill="none" stroke="var(--text2)" strokeWidth={1.4} strokeLinejoin="round" markerEnd="url(#blk-arrow)" />{w.sign && <text x={up ? x + 9 : x - 9} y={up ? (y0 > y ? y + 13 : y - 5) : y - 6} fontSize={14} fill="var(--text)" textAnchor="middle">{w.sign}</text>}{w.name && <text x={w.p[0][0] + 7} y={w.p[0][1] - 6} fontSize={13} fill="var(--c1)" fontStyle="italic">{w.name}</text>}</g> })}
      {b.nodes.map((n, i) => { const [x, y] = n.at, can = n.line !== undefined && !!onEdit, hot = can && on === n.line
        return <g key={i} {...(can && { className: 'hit', tabIndex: 0, role: 'button', 'aria-label': `Change ${b.lines[n.line!]}`, onClick: () => open(n.line!), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(n.line!) } } })}>
          {n.kind === 'sum' ? <><circle cx={x} cy={y} r={n.w / 2} fill="var(--surface)" stroke={hot ? 'var(--c2)' : 'var(--c1)'} strokeWidth={1.8} /><path d={`M${x - 5} ${y}h10M${x} ${y - 5}v10`} stroke="var(--text2)" strokeWidth={1.3} /></> : n.kind === 'block' ? <rect x={x - n.w / 2} y={y - n.h / 2} width={n.w} height={n.h} rx={5} fill="var(--surface)" stroke={hot ? 'var(--c2)' : 'var(--c1)'} strokeWidth={1.8} /> : null}
          {n.bottom ? <><text x={x} y={y - 7} fontSize={13} textAnchor="middle" fill="var(--text)">{n.top}</text><path d={`M${x - n.w / 2 + 7} ${y}H${x + n.w / 2 - 7}`} stroke="var(--text)" strokeWidth={1} /><text x={x} y={y + 16} fontSize={13} textAnchor="middle" fill="var(--text)">{n.bottom}</text></> : <text x={x} y={y + 4.5} fontSize={14} textAnchor="middle" fill="var(--text)" fontStyle={n.kind === 'in' || n.kind === 'out' ? 'italic' : undefined}>{n.top}</text>}
        </g> })}
    </svg></div>
    {onEdit && (on === null ? <div className="row wrap"><button className="btn small" onClick={() => open(b.lines.length, '')}>Add a line</button><span className="small dim">Choose a block to change it.</span></div>
      : <form className="row wrap edit" onSubmit={e => { e.preventDefault(); put() }}><input className="field num" autoFocus value={text} aria-label={fresh ? 'New line' : 'Line of this block'} placeholder="w = 1/(s+1) y" spellCheck={false} autoComplete="off" onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setOn(null) }} /><button className="btn small" type="submit">{fresh ? 'Add' : 'Save'}</button>{!fresh && b.lines.length > 1 && <button className="btn small" type="button" onClick={() => save(b.lines.filter((_, i) => i !== on))}>Remove</button>}<button className="btn small" type="button" onClick={() => setOn(null)}>Cancel</button></form>)}
  </figure>
}
