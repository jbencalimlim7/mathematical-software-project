import { type CSSProperties, useEffect, useRef, useState } from 'react'
import type { Board, Gantt, Mark, Play, PlayStep } from '../engine/numerical/types'
import { Icon, IconBtn } from './bits'
import { fmt } from './charts'

/** Pictures of the algorithm and logic pages: methods that play step by step, boards, and plans along the time. */
const INK: Record<Mark, string> = { look: 'var(--p3)', move: 'var(--c2)', done: 'var(--p2)', best: 'var(--p4)', dim: 'var(--line2)' }

export function PlayChart({ p }: { p: Play }) {
  const n = p.steps.length, [at, setAt] = useState(0), [on, setOn] = useState(false), [fast, setFast] = useState(1), k = Math.min(at, n - 1), s = p.steps[k], box = useRef<HTMLDivElement>(null)
  useEffect(() => { setAt(0); setOn(false) }, [p])
  useEffect(() => { if (!on) return; const t = setInterval(() => setAt(i => Math.min(n - 1, i + 1)), (p.code ? 700 : 520) / fast); return () => clearInterval(t) }, [on, fast, n, p])
  useEffect(() => { if (k >= n - 1) setOn(false) }, [k, n])
  useEffect(() => { const e = box.current?.querySelector<HTMLElement>('[data-now]'); if (e && box.current) box.current.scrollTop = Math.max(0, e.offsetTop - box.current.clientHeight / 2) }, [s.line])
  const go = (i: number) => { setOn(false); setAt(Math.max(0, Math.min(n - 1, i))) }
  return <figure className="play" aria-label={p.title}>
    <figcaption><b>{p.title}</b></figcaption>
    <div className="row wrap play-bar">
      <button className="btn s main-btn" onClick={() => { if (k >= n - 1) setAt(0); setOn(!on) }}><Icon n={on ? 'pause' : 'play'} size={15} />{on ? 'Pause' : 'Play'}</button>
      <IconBtn small n="tostart" label="To the start" disabled={!k} onClick={() => go(0)} /><IconBtn small n="stepback" label="One step back" disabled={!k} onClick={() => go(k - 1)} /><IconBtn small n="stepon" label="One step on" disabled={k >= n - 1} onClick={() => go(k + 1)} /><IconBtn small n="toend" label="To the end" disabled={k >= n - 1} onClick={() => go(n - 1)} />
      <input type="range" className="grow" min={0} max={n - 1} value={k} aria-label="Step" aria-valuetext={`Step ${k + 1} of ${n}`} onChange={e => go(+e.target.value)} />
      <span className="num small dim">{k + 1} / {n}</span>
      <select className="field s" aria-label="Speed" value={fast} onChange={e => setFast(+e.target.value)}><option value={0.5}>slow</option><option value={1}>normal</option><option value={3}>fast</option><option value={10}>very fast</option></select>
    </div>
    <p className="play-say" aria-live={on ? 'off' : 'polite'}>{s.say}</p>
    {!!s.n && <ul className="keys">{p.counts.map((c, i) => <li key={c}>{c}: <b className="num">{fmt(s.n![i] ?? 0, 9)}</b></li>)}</ul>}
    {p.code ? <div className="play-code"><div className="traced" ref={box}><ol>{p.code.map((l, i) => <li key={i} data-now={s.line === i + 1 || undefined}><code>{l || ' '}</code></li>)}</ol></div>
      <div className="stack"><Vars s={s} />{!!s.out?.length && <div><p className="small dim">Output</p><pre className="play-out">{s.out.join('\n')}</pre></div>}</div></div> : <>
      {s.bars && <Bars s={s} />}{s.nodes && <Nodes s={s} />}{s.rows && <Rows s={s} head={p.head} />}</>}
    {!!p.keys.length && <ul className="keys">{p.keys.map(([m, t]) => <li key={m}><i className="box" style={{ '--c': INK[m] } as CSSProperties} />{t}</li>)}</ul>}
    {p.cut && <p className="small dim">Only the first {n - 1} steps are kept here, and then the end. The counts are complete.</p>}{p.note && <p className="small dim">{p.note}</p>}
  </figure>
}
function Vars({ s }: { s: PlayStep }) { return s.vars?.length ? <table className="data play-vars"><thead><tr><th>Name</th><th>Value</th></tr></thead><tbody>{s.vars.map((v, i) => <tr key={i} className={v.hot ? 'hot' : undefined}><th>{v.name}{v.of && <span className="small dim"> in the {v.of}</span>}</th><td className="num">{v.v}</td></tr>)}</tbody></table> : <p className="small dim">No names have a value yet.</p> }
function Bars({ s }: { s: PlayStep }) {
  const b = s.bars!, n = b.length, W = Math.max(280, Math.min(760, n * 46)), w = W / n, lo = Math.min(0, ...b), hi = Math.max(0, ...b), H = 170, Y = (v: number) => 16 + ((hi - v) / (hi - lo || 1)) * H, tilt = Math.max(...s.text!.map(t => t.length)) * 7.2 > w - 2
  return <svg viewBox={`0 0 ${W} ${H + (tilt ? 78 : 40)}`} style={{ width: '100%', maxWidth: W }} role="img" aria-label={`The list: ${s.text!.join(', ')}`}>{b.map((v, i) => { const m = s.marks?.[i], y = Math.min(Y(v), Y(0)), h = Math.max(2, Math.abs(Y(v) - Y(0))), x = i * w + w / 2; return <g key={i}><rect x={i * w + 1.5} width={Math.max(1, w - 3)} y={y} height={h} rx={Math.min(3, w / 4)} fill={m ? INK[m] : 'var(--c1)'} fillOpacity={m === 'dim' ? 0.5 : 1} /><text x={x} y={H + 32} fontSize={12.5} fill={m === 'dim' ? 'var(--text2)' : 'var(--text)'} textAnchor={tilt ? 'end' : 'middle'} transform={tilt ? `rotate(-55 ${x} ${H + 30})` : undefined}>{s.text![i]}</text></g> })}</svg>
}
function Nodes({ s }: { s: PlayStep }) {
  const N = s.nodes!; if (!N.length) return <p className="empty">Empty</p>; const long = Math.max(...N.map(q => q.t.length)), U = Math.max(34, long * 8 + 16), R = Math.max(15, long * 4 + 8), top = Math.max(...N.map(q => q.x)), deep = Math.max(...N.map(q => q.y)), X = (i: number) => N[i].x * U + U / 2 + 6, Y = (i: number) => N[i].y * 56 + 26, W = (top + 1) * U + 12, H = deep * 56 + 54
  return <div className="scroll-x"><svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`The tree: ${N.map(q => q.t).join(', ')}`}>{s.edges!.map(([a, b], i) => <line key={i} x1={X(a)} y1={Y(a)} x2={X(b)} y2={Y(b)} stroke="var(--text2)" strokeWidth={1.4} />)}{N.map((q, i) => <g key={i}><rect x={X(i) - R} y={Y(i) - 15} width={2 * R} height={30} rx={15} fill="var(--surface)" /><rect x={X(i) - R} y={Y(i) - 15} width={2 * R} height={30} rx={15} fill={q.m ? INK[q.m] : 'var(--surface)'} fillOpacity={0.28} stroke={q.m ? INK[q.m] : 'var(--c1)'} strokeWidth={q.m ? 2.6 : 1.6} /><text x={X(i)} y={Y(i) + 4.5} textAnchor="middle" fontSize={13} fill="var(--text)">{q.t}</text>{q.sub && <text x={X(i) + R - 2} y={Y(i) + 26} textAnchor="middle" fontSize={11} fill="var(--text2)">{q.sub}</text>}</g>)}</svg></div>
}
function Rows({ s, head }: { s: PlayStep; head?: string[] }) {
  return <div className="scroll-x"><table className="play-grid">{head && <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>}<tbody>{s.rows!.map((r, i) => <tr key={i}><th>{r.name}</th>{r.cells.map((c, j) => { const m = s.marks?.[`${i},${j}`]; return <td key={j} className="num" style={m ? { background: `color-mix(in srgb, ${INK[m]} 34%, transparent)`, borderColor: INK[m] } : undefined}>{c === ' ' ? '␣' : c}</td> })}</tr>)}</tbody></table></div>
}
export function BoardChart({ b }: { b: Board }) {
  const m = b.cells[0].length, C = m > 20 ? 24 : 34, [tr, tc] = b.thick ?? [0, 0], n = b.cells.length, small = Math.max(...b.cells.flat().map(c => c.t.length)) > 1
  return <figure className="board"><figcaption><b>{b.title}</b></figcaption><svg viewBox={`-2 -2 ${m * C + 4} ${n * C + 4}`} style={{ width: '100%', maxWidth: m * C + 4 }} role="img" aria-label={`${b.title}. ${b.cells.map((r, i) => `Row ${i + 1}: ${r.map(c => c.t || 'empty').join(' ')}`).join('. ')}`}>
    {b.cells.map((r, i) => r.map((c, j) => <g key={`${i},${j}`}><rect x={j * C} y={i * C} width={C} height={C} fill={c.look === 'bad' ? 'color-mix(in srgb, var(--p5) 38%, var(--surface))' : b.checker && (i + j) % 2 ? 'color-mix(in srgb, var(--text2) 26%, var(--surface))' : 'var(--surface)'} stroke={b.checker ? 'none' : 'var(--line2)'} /><text x={j * C + C / 2} y={i * C + C * 0.68} textAnchor="middle" fontSize={b.checker ? C * 0.8 : small ? 14 : 18} fontWeight={c.look === 'given' || c.look === 'bad' ? 650 : 400} fill={c.look === 'new' ? 'var(--c1)' : 'var(--text)'}>{c.t}</text></g>))}
    {b.thick && <path d={`${Array.from({ length: n / tr + 1 }, (_, i) => `M0 ${i * tr * C}h${m * C}`).join('')}${Array.from({ length: m / tc + 1 }, (_, i) => `M${i * tc * C} 0v${n * C}`).join('')}`} stroke="var(--text)" strokeWidth={2} fill="none" />}{b.checker && <rect width={m * C} height={n * C} fill="none" stroke="var(--text2)" />}
  </svg></figure>
}
export function GanttChart({ g }: { g: Gantt }) {
  const long = Math.min(18, Math.max(...g.rows.map(r => r.name.length))), L = long * 7.4 + 14, W = 640, H = 34, X = (v: number) => L + (v / (g.end || 1)) * (W - L - 14), top = g.end || 1, st = [1, 2, 2.5, 5, 10].map(q => q * 10 ** Math.floor(Math.log10(top / 8))).find(q => top / q <= 9)!, h = g.rows.length * H
  return <figure className="gantt"><figcaption><b>{g.title}</b></figcaption><div className="scroll-x"><svg viewBox={`0 0 ${W} ${h + 28}`} style={{ width: '100%', minWidth: 420, maxWidth: 820 }} role="img" aria-label={`${g.title}: ${g.rows.flatMap(r => r.bars.map(b => `${b.t} from ${fmt(b.from)} to ${fmt(b.to)}`)).join(', ')}`}>
    {Array.from({ length: Math.floor(top / st + 1e-9) + 1 }, (_, i) => i * st).map(v => <g key={v}><line x1={X(v)} x2={X(v)} y1={0} y2={h} stroke="var(--line)" /><text x={X(v)} y={h + 18} textAnchor="middle" fontSize={12} fill="var(--text2)">{fmt(v)}</text></g>)}
    {g.rows.map((r, i) => <g key={i}><text x={L - 8} y={i * H + H / 2 + 4} textAnchor="end" fontSize={12.5} fill="var(--text)">{r.name.length > 18 ? `${r.name.slice(0, 17)}…` : r.name}</text>{r.bars.map((b, j) => { const w = Math.max(2, X(b.to) - X(b.from) - 2); return <g key={j}><title>{`${b.t}: ${fmt(b.from)} to ${fmt(b.to)}`}</title><rect x={X(b.from) + 1} y={i * H + 5} width={w} height={H - 10} rx={4} fill={b.hot ? 'var(--c2)' : 'var(--c1)'} fillOpacity={0.32} stroke={b.hot ? 'var(--c2)' : 'var(--c1)'} strokeWidth={1.6} />{b.t.length * 6.8 < w - 6 && <text x={X(b.from) + 1 + w / 2} y={i * H + H / 2 + 4} textAnchor="middle" fontSize={12} fill="var(--text)">{b.t}</text>}</g> })}</g>)}
  </svg></div><ul className="keys"><li><i className="box" style={{ '--c': 'var(--c2)' } as CSSProperties} />cannot wait</li><li><i className="box" style={{ '--c': 'var(--c1)' } as CSSProperties} />can wait</li></ul></figure>
}
