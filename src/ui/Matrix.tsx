import { useEffect, useMemo, useRef, useState } from 'react'
import { copy, runMatrixOp } from '../state/actions'
import { parseCells, toCsv } from '../state/csv'
import { type Mat, scopeOf, toMat, useStore } from '../state/store'
import { type Generator, generate, OPS, type OpResult } from '../engine/linalg/index'
import { parse } from '../engine/parser'
import { names } from '../engine/evaluate'
import { GuideLink, Icon, IconBtn, Seg, Split, Tex } from './bits'
import { Arrows, Spin, stepKey } from './Spin'
import { save } from './download'
import { Visual } from './matrixViz'

const MAX = 50
const GENERATORS: [Generator, string][] = [['identity', 'Identity'], ['zeros', 'Zeros'], ['ones', 'Ones'], ['random', 'Random integers'], ['diagonal', 'Diagonal'], ['symmetric', 'Symmetric'], ['upper', 'Upper triangular'], ['lower', 'Lower triangular'], ['sparse', 'Sparse'], ['hilbert', 'Hilbert'], ['vandermonde', 'Vandermonde'], ['rotation', 'Rotation by θ']]
const freshName = (m: Record<string, unknown>) => [...'ABCDFGHJKLMNPQRSTUVWXYZ'].find(n => !(n in m)) ?? `M${Object.keys(m).length}`

export function Matrix() {
  const s = useStore(), A = s.mats[s.matrix] ? s.matrix : Object.keys(s.mats)[0], B = s.mats[s.matrixB] ? s.matrixB : Object.keys(s.mats).find(n => n !== A) ?? A
  useEffect(() => { if (A !== s.matrix || B !== s.matrixB) s.set({ matrix: A ?? '', matrixB: B ?? '' }) })
  const create = (as: 'matrix' | 'matrixB') => { const n = freshName(s.mats); s.edit(d => ({ mats: { ...d.mats, [n]: [['0', '0'], ['0', '0']] } })); s.set({ [as]: n }) }
  if (!A) return <div className="empty stack" style={{ justifyItems: 'start', padding: 24 }}><p>There are no matrices yet.</p><button className="btn main-btn" onClick={() => create('matrix')}>New matrix</button></div>
  return <Split main={
    <div className="bench">
      <div className="bench-top"><Editor role="First matrix" name={A} pick={n => s.set({ matrix: n })} create={() => create('matrix')} /><Editor role="Second matrix" name={B} pick={n => s.set({ matrixB: n })} create={() => create('matrixB')} /></div>
      <Outcome a={A} b={B} />
    </div>
  } side={<Ops a={A} b={B} />} />
}
function Editor({ role, name, pick, create }: { role: string; name: string; pick: (n: string) => void; create: () => void }) {
  const { mats, edit, say } = useStore(), m = mats[name], [r, c] = [m.length, m[0].length], grid = useRef<HTMLDivElement>(null), file = useRef<HTMLInputElement>(null), [rename, setRename] = useState<string | null>(null)
  const put = (n: Mat, tag?: string) => edit(d => ({ mats: { ...d.mats, [name]: n } }), tag)
  const resize = (nr: number, nc: number) => { nr = Math.max(1, Math.min(MAX, Math.round(nr) || 1)); nc = Math.max(1, Math.min(MAX, Math.round(nc) || 1)); put(Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => m[i]?.[j] ?? '0'))) }
  const go = (i: number, j: number) => { const el = grid.current?.querySelectorAll('input')[i * c + j]; el?.focus(); el?.select() }
  const bad = useMemo(() => { const n = names(scopeOf()); return m.map(row => row.map(x => { try { if (x.trim()) { const e = parse(x, n); return e.k === 'mat' || e.k === 'rel' || e.k === 'list' } return false } catch { return true } })) }, [m])
  const load = (text: string, i0 = 0, j0 = 0) => {
    const p = parseCells(text)
    if (p.length + i0 > MAX || p[0].length + j0 > MAX) { say(`The limit is ${MAX} by ${MAX}. This has ${p.length} rows and ${p[0].length} columns.`, true); return }
    const nr = Math.max(i0 || j0 ? r : 0, i0 + p.length), nc = Math.max(i0 || j0 ? c : 0, j0 + p[0].length)
    put(Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => p[i - i0]?.[j - j0] ?? m[i]?.[j] ?? '0')))
  }
  const doRename = () => { const n = rename?.trim(); setRename(null); if (!n || n === name) return; if (!/^[A-Za-z]\w*$/.test(n) || n in mats || ['e', 'i', 'pi', 'x', 'y'].includes(n)) { say('Choose a new name that starts with a letter', true); return } edit(d => ({ mats: Object.fromEntries(Object.entries(d.mats).map(([k, v]) => [k === name ? n : k, v])) })); pick(n) }
  return <section className="card" aria-label={`${role}: ${name}`}>
    <div className="mhead">
      {rename === null ? <button className="mname" style={{ textAlign: 'left' }} title="Rename" onClick={() => setRename(name)}>{name}</button> : <input autoFocus className="mname" aria-label="Matrix name" value={rename} onChange={e => setRename(e.target.value)} onBlur={doRename} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />}
      <select className="field" style={{ width: 'auto' }} aria-label={role} value={name} onChange={e => (e.target.value === '+' ? create() : pick(e.target.value))}>{Object.entries(mats).map(([k, v]) => <option key={k} value={k}>{k} ({v.length}×{v[0].length})</option>)}<option value="+">New matrix…</option></select>
      <span className="spring" />
      <span className="row" style={{ gap: 6 }}><Spin className="msize" value={String(r)} min={1} max={MAX} onChange={(v, el) => { el.value = v; resize(+v, c) }}><input key={`r${r}`} className="field num" inputMode="numeric" aria-label="Rows" defaultValue={r} onBlur={e => +e.target.value !== r && resize(+e.target.value, c)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); else stepKey(e, (v, el) => { el.value = v }, 1, MAX) }} /></Spin>×<Spin className="msize" value={String(c)} min={1} max={MAX} onChange={(v, el) => { el.value = v; resize(r, +v) }}><input key={`c${c}`} className="field num" inputMode="numeric" aria-label="Columns" defaultValue={c} onBlur={e => +e.target.value !== c && resize(r, +e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); else stepKey(e, (v, el) => { el.value = v }, 1, MAX) }} /></Spin></span>
    </div>
    <div className="mwrap"><div className="mgrid" ref={grid} style={{ gridTemplateColumns: `repeat(${c}, auto)` }}>
      {m.map((row, i) => row.map((x, j) => { const type = (v: string) => put(m.map((q, a) => (a === i ? q.map((y, b) => (b === j ? v : y)) : q)), `${name}${i},${j}`); return <span className="spin" key={`${i},${j}`}><input className={`mcell${bad[i][j] ? ' bad' : ''}`} aria-label={`${name}, row ${i + 1}, column ${j + 1}`} aria-invalid={bad[i][j]} value={x} spellCheck={false} autoComplete="off" style={x.length > 7 ? { width: Math.min(240, x.length * 8.6 + 36) } : undefined}
        onChange={e => type(e.target.value)} onFocus={e => e.target.select()}
        onPaste={e => { const t = e.clipboardData.getData('text'); if (/[\t\n;]|\d\s*,\s*\S/.test(t.trim())) { e.preventDefault(); const lit = /^\s*\[/.test(t) ? (() => { try { return toMat(t) } catch { return null } })() : null; if (lit) put(lit); else load(t, i, j) } }}
        onKeyDown={e => { const t = e.currentTarget, all = t.selectionStart === 0 && t.selectionEnd === t.value.length, start = all || (t.selectionStart === 0 && t.selectionEnd === 0), end = all || t.selectionStart === t.value.length; if (e.key === 'ArrowUp' && i) { e.preventDefault(); go(i - 1, j) } else if ((e.key === 'ArrowDown' || e.key === 'Enter') && i < r - 1) { e.preventDefault(); go(i + 1, j) } else if (e.key === 'ArrowLeft' && start && j) { e.preventDefault(); go(i, j - 1) } else if (e.key === 'ArrowRight' && end && j < c - 1) { e.preventDefault(); go(i, j + 1) } }} /><Arrows value={x} onChange={type} /></span> }))}
    </div></div>
    <div className="row wrap" style={{ padding: '0 12px 12px', gap: 4 }}>
      <button className="btn quiet s" onClick={() => resize(r + 1, c)}>+ Row</button><button className="btn quiet s" onClick={() => resize(r, c + 1)}>+ Column</button><button className="btn quiet s" disabled={r < 2} onClick={() => resize(r - 1, c)}>− Row</button><button className="btn quiet s" disabled={c < 2} onClick={() => resize(r, c - 1)}>− Column</button>
      <span className="spring" />
      <select className="field" style={{ width: 'auto', height: 28, fontSize: 13 }} aria-label="Fill with" value="" onChange={e => put(generate(e.target.value as Generator, r, c))}><option value="" disabled>Fill with…</option>{GENERATORS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
      <button className="btn quiet s" onClick={() => file.current?.click()}>Import CSV</button><button className="btn quiet s" onClick={() => save(toCsv(m), `${name}.csv`, 'text/csv')}>Export</button><IconBtn small n="copy" label={`Copy ${name}`} onClick={() => copy(m.map(q => q.join('\t')).join('\n'))} />
      <IconBtn small n="trash" label={`Delete ${name}`} onClick={() => edit(d => ({ mats: Object.fromEntries(Object.entries(d.mats).filter(([k]) => k !== name)) }))} />
      <input ref={file} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; if (f.size > 1e6) { say('This file is too large', true); return } load(await f.text()) }} />
    </div>
  </section>
}
function Ops({ a, b }: { a: string; b: string }) {
  const [q, setQ] = useState(''), [k, setK] = useState('2'), op = useStore(s => s.op), groups = [...new Set(OPS.map(o => o.group))], w = q.toLowerCase(), name = (l: string) => l.replace(/\bA\b/g, a).replace(/\bB\b/g, b).replace('Aᵏ', `${a}ᵏ`)
  return <aside className="card panel" aria-label="Matrix operations"><div className="panel-head"><h2>Operations</h2><GuideLink to="Matrix" /><span className="spring" /><span className="small dim">on {a}{b !== a && ` and ${b}`}</span></div>
    <div className="panel-body ops"><div className="row"><input className="field" type="search" aria-label="Search operations" placeholder="Search operations" value={q} onChange={e => setQ(e.target.value)} /><label className="row small dim">k<Spin className="msize" value={k} onChange={setK}><input className="field num" value={k} onChange={e => setK(e.target.value)} onKeyDown={e => stepKey(e, setK)} /></Spin></label></div>
      {groups.map(g => { const l = OPS.filter(o => o.group === g && `${o.label} ${o.hint} ${o.id}`.toLowerCase().includes(w)); return l.length ? <section key={g}><h3>{g.replace('AX = B', `${a}X = ${b}`)}</h3><div className="row wrap" style={{ gap: 6 }}>{l.map(o => <button key={o.id} className="btn" title={o.hint} aria-pressed={op?.id === o.id} onClick={() => runMatrixOp(o.id, o.needs === 'Ak' ? k : undefined)}>{g === 'Arithmetic' ? name(o.label) : o.label}</button>)}</div></section> : null })}</div></aside>
}
function Outcome({ a, b }: { a: string; b: string }) {
  const { op, mats } = useStore(), [tab, setTab] = useState<'result' | 'steps' | 'picture'>('result'), r = op?.result, has = !!(r?.frames?.length || r?.steps.length)
  useEffect(() => { if (tab === 'steps' && r && !has) setTab('result') }, [r, has, tab])
  const box = useRef<HTMLElement>(null)
  useEffect(() => { if (op && !op.busy && innerWidth <= 1100) box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [op])
  const old = r && op && ((mats[op.A] && !fresh(op.A, mats[op.A], r)) || (op.B && mats[op.B] && !fresh(op.B, mats[op.B], r)))
  return <section ref={box} className="card" aria-label="Result" aria-live="polite">
    <div className="panel-head"><Seg label="View" value={tab} onChange={setTab} options={[['result', 'Result'], ['steps', 'Steps'], ['picture', 'Picture']]} />{r && tab !== 'picture' && <><h2 style={{ marginLeft: 8 }}>{r.title}</h2><span className={`tag ${r.status}`}>{r.status}</span></>}<span className="spring" />{old && <button className="btn s" onClick={() => runMatrixOp(op!.id)}>Matrix changed. Run again</button>}</div>
    <div style={{ padding: 16 }}>
      {tab === 'picture' ? <Visual a={a} b={b} /> : op?.busy ? <p className="dim" aria-busy>Working on it…</p> : op?.error ? <p className="bad" role="alert">{op.error}</p> : !r ? <p className="dim">Choose an operation. Entries can be fractions, roots, letters or complex numbers, such as 1/3, sqrt(2), a or 2+3i.</p> : tab === 'result' ? <Result r={r} /> : has ? r.frames && r.frames.length > 1 ? <Player r={r} /> : <ol className="steps" style={{ margin: 0 }}>{r.steps.map((s, i) => <li key={i}><p className="small dim">{s.title}</p><Tex s={s.latex} block /></li>)}</ol> : <p className="dim">This operation has no recorded steps. Choose a determinant, inverse, row reduction or Gauss-Jordan solution to see them.</p>}
    </div>
  </section>
}
const seen = new WeakMap<OpResult, Record<string, Mat>>()
const fresh = (n: string, m: Mat, r: OpResult) => { const o = seen.get(r) ?? {}; if (!o[n]) { o[n] = m; seen.set(r, o) } return o[n] === m }
export function Result({ r }: { r: OpResult }) {
  const s = useStore(), keep = (text: string) => { const n = freshName(s.mats), m = toMat(text); if (m) { s.edit(d => ({ mats: { ...d.mats, [n]: m } })); s.say(`Saved as ${n}. Use ${n} anywhere in the app.`) } }
  return <div className="stack">
    <div className="outs">{r.items.map((it, i) => <div className="out" key={i}><div className="row">{it.label}{it.text && <><IconBtn small n="copy" label={`Copy ${it.label}`} onClick={() => copy(it.text!)} />{it.kind === 'matrix' && it.text.startsWith('[') && <button className="btn quiet s" onClick={() => keep(it.text!)}>Save</button>}</>}</div>{it.latex.length > 9000 ? <Big text={it.text} /> : <Tex s={it.latex} block />}</div>)}</div>
    {!!r.checks.length && <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{r.checks.map((c, i) => <li key={i} className={c.ok ? 'good' : 'bad'}>{c.ok ? '✓' : '✗'} {c.label} <span className="dim small">{c.detail}</span></li>)}</ul>}
    {r.series && <Convergence {...r.series} />}
    {r.notes.map((n, i) => <p key={i} className="dim small">{n}</p>)}
  </div>
}
function Big({ text }: { text?: string }) { return <div className="scroll-x" style={{ maxHeight: 360, overflow: 'auto' }}><table className="data"><tbody>{(text ? toMat(text) ?? [] : []).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c.replace(/approx\((.*)\)/, '$1')}</td>)}</tr>)}</tbody></table></div> }
/** Plays row operations one at a time. Changed entries are tinted and the pivot is outlined. */
export function Player({ r }: { r: OpResult }) {
  const f = r.frames!, [i, setI] = useState(0), [play, setPlay] = useState(false)
  useEffect(() => { setI(0); setPlay(false) }, [r])
  useEffect(() => { if (!play) return; if (i >= f.length - 1) { setPlay(false); return } const t = setTimeout(() => setI(i + 1), 1300); return () => clearTimeout(t) }, [play, i, f.length])
  const now = f[Math.min(i, f.length - 1)], prev = f[Math.max(0, Math.min(i, f.length - 1) - 1)]
  return <div className="player"><p className="small dim">Step {i} of {f.length - 1}</p><div style={{ minHeight: 34 }}><Tex s={now.op} /></div>
    <div className="scroll-x"><table><tbody>{now.rows.map((row, a) => <tr key={a}>{row.map((x, b) => <td key={b} className={`${i && prev.rows[a][b] !== x ? 'new' : ''}${now.pivot?.[0] === a && now.pivot[1] === b ? ' pivot' : ''}${r.bar === b ? ' bar' : ''}`}><Tex s={x} /></td>)}</tr>)}</tbody></table></div>
    <div className="row"><IconBtn n="back" label="Previous step" disabled={!i} onClick={() => setI(i - 1)} /><button className="btn" onClick={() => { if (i >= f.length - 1) setI(0); setPlay(!play) }}><Icon n={play ? 'pause' : 'play'} size={14} />{play ? 'Pause' : 'Play'}</button><IconBtn n="next" label="Next step" disabled={i >= f.length - 1} onClick={() => setI(i + 1)} /></div>
    <input type="range" aria-label="Step" min={0} max={f.length - 1} value={i} onChange={e => { setPlay(false); setI(+e.target.value) }} style={{ width: 'min(420px, 100%)' }} />
  </div>
}
function Convergence({ label, values }: { label: string; values: number[] }) {
  const v = values.map(x => Math.log10(Math.max(x, 1e-17))), lo = Math.floor(Math.min(...v)), hi = Math.ceil(Math.max(...v)), W = 520, H = 190, x = (i: number) => 46 + ((W - 60) * i) / Math.max(1, v.length - 1), y = (q: number) => 12 + ((H - 44) * (hi - q)) / Math.max(1, hi - lo), marks = [...new Set([hi, Math.round((hi + lo) / 2), lo])]
  return <figure style={{ margin: 0 }}><figcaption className="small dim">{label}, on a logarithmic scale, for {values.length} iterations</figcaption><svg viewBox={`0 0 ${W} ${H}`} style={{ width: 'min(520px, 100%)' }} role="img" aria-label={`${label}: from ${values[0].toExponential(1)} to ${values[values.length - 1].toExponential(1)}`}>{marks.map(k => <g key={k}><line x1={46} x2={W - 14} y1={y(k)} y2={y(k)} stroke="var(--line2)" /><text x={40} y={y(k) + 4} textAnchor="end" fontSize="12" fill="var(--text2)">1e{k}</text></g>)}<polyline points={v.map((q, i) => `${x(i)},${y(q)}`).join(' ')} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" /><text x={46} y={H - 8} fontSize="12" fill="var(--text2)">1</text><text x={W - 14} y={H - 8} textAnchor="end" fontSize="12" fill="var(--text2)">{values.length}</text></svg></figure>
}
