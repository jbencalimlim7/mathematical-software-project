import { useEffect, useMemo, useState } from 'react'
import { type GraphAnswer, JOBS } from '../engine/graphs/algos'
import { arrange, edgeText, flat, fromMatrix, generate, KINDS, matrixOf, type Net, NETS, readEdges, sample } from '../engine/graphs/graph'
import { drawPlanar } from '../engine/graphs/planar'
import { compute } from '../state/client'
import { type Mat, useStore } from '../state/store'
import { GuideLink, Icon, IconBtn, Seg } from './bits'
import { fmt } from './charts'
import { attempt, Bad, Facts, useForm, useScope } from './form'
import { numberOf } from './graphItems'
import { NetCanvas, type Pick, tone } from './NetDraw'
import { Rows, SURE } from './Numerical'
import { Spin } from './Spin'
import './labs.css'
import './automata.css'

/** Saved graphs, and the one on the page. The first visit starts with an example, which is saved only when it is changed. */
function useNets() {
  const list = useStore(s => s.graphs), chosen = useStore(s => s.form['net.name']), edit = useStore(s => s.edit), fill = useStore(s => s.fill), first = useMemo(() => sample('roads'), []), now = list.find(g => g.name === chosen) ?? list[0] ?? first
  return { list, now, put: (g: Net, tag?: string) => edit(d => ({ graphs: d.graphs.length ? d.graphs.map(p => (p.name === now.name ? g : p)) : [g] }), tag && `net ${now.name} ${tag}`),
    add: (g: Net) => { const old = list.length ? list : [now]; let name = g.name; for (let i = 2; old.some(p => p.name === name); i++) name = `${g.name} ${i}`; edit(() => ({ graphs: [...old, { ...g, name }] })); fill({ 'net.name': name }) } }
}
/** A graph drawn without crossings, or null when that is impossible. */
const plainly = (g: Net): Net | null => { const p = drawPlanar(flat(g)); if (!p) return null; const q: Net = { ...g, nodes: g.nodes.map(n => ({ ...n })) }; arrange(q, 'flat', p); return q }
export function Networks() {
  const { list, now, put, add } = useNets(), edit = useStore(s => s.edit), fill = useStore(s => s.fill), say = useStore(s => s.say), [sel, setSel] = useState<Pick>(null), [side, setSide] = useForm<'ask' | 'edges' | 'new'>('net.side', 'ask'), [naming, setNaming] = useState<string | null>(null)
  const [id, setId] = useForm('net.job', 'overview' as string), job = JOBS.find(j => j.id === id) ?? JOBS[0], F = useStore(s => s.form['net.from']), T = useStore(s => s.form['net.to']), byName = (t?: string) => now.nodes.find(n => n.name.toLowerCase() === t?.toLowerCase()), from = byName(F) ?? now.nodes[0], to = byName(T) ?? [...now.nodes].reverse().find(n => n !== from) ?? now.nodes[0]
  const [r, setR] = useState<{ a?: GraphAnswer; error?: string; key: string } | null>(null), [at, setAt] = useState(-1), [play, setPlay] = useState(false)
  // Moving a node does not ask again, except where the places matter
  const key = JSON.stringify([job.id, now.directed, now.weighted, now.nodes.map(n => (job.id === 'astar' ? [n.id, n.name, n.x, n.y] : [n.id, n.name])), now.edges, job.needs && from?.id, job.needs?.includes('to') && to?.id]), wait = r?.key !== key
  useEffect(() => { if (!now.nodes.length) { setR(null); return } let on = true; const t = setTimeout(() => { compute({ t: 'net', net: now, id: job.id, from: from?.id, to: to?.id }, 'main', 20000).then(a => { if (on) { setR({ a, key }); setAt(-1); setPlay(false) } }, (e: Error) => { if (on) { setR({ error: e.message, key }); setPlay(false) } }) }, 150); return () => { on = false; clearTimeout(t) } }, [key])
  // A sentence in the ask bar can ask for a new graph
  const wanted = useStore(s => s.form['net.new'])
  useEffect(() => { if (!wanted) return; fill({ 'net.new': '' }); const [kind, n, m] = wanted.split(' '), q = attempt(() => (kind === 'edges' ? readEdges(wanted.slice(6)) : generate(kind, Number(n), Number(m ?? 3), 0.3, now.nodes.length + 1))); if (q.v) add(q.v); else say(q.error!, true) }, [wanted])
  useEffect(() => { setSel(null) }, [now.name])
  const a = r?.a, frames = wait ? [] : a?.frames ?? [], frame = at >= 0 ? frames[at] : undefined, last = frames.length - 1
  useEffect(() => { if (!play) return; if (at >= last) { setPlay(false); return } const t = setTimeout(() => setAt(at + 1), last > 40 ? 350 : 900); return () => clearTimeout(t) }, [play, at, last])
  const rename = () => { const name = naming?.trim(); setNaming(null); if (!name || name === now.name) return; if (list.some(g => g.name === name)) { say(`There is already a graph called ${name}`, true); return } put({ ...now, name }); fill({ 'net.name': name }) }
  const choose = (label: string, k: string, v?: string) => <label className="lab grow">{label}<select className="field" value={v} onChange={e => fill({ [k]: e.target.value })}>{now.nodes.map(n => <option key={n.id}>{n.name}</option>)}</select></label>
  return <div className="auto net"><div className="auto-main">
    <NetCanvas g={now} put={put} paint={side === 'ask' && !wait ? frame ?? a?.paint : undefined} sel={sel} setSel={setSel} plain={() => plainly(now)} />
    <section className="card panel" aria-label="Graph">
      <div className="panel-head">{naming !== null ? <input autoFocus className="field grow" aria-label="Name of the graph" value={naming} onChange={e => setNaming(e.target.value)} onBlur={rename} onKeyDown={e => { if (e.key === 'Enter') rename(); if (e.key === 'Escape') setNaming(null) }} /> : <select className="field grow" aria-label="Saved graphs" value={now.name} onChange={e => fill({ 'net.name': e.target.value })}>{(list.length ? list : [now]).map(g => <option key={g.name}>{g.name}</option>)}</select>}
        <button className="btn quiet s" onClick={() => setNaming(now.name)}>Rename</button><IconBtn small n="copy" label="Make a copy" onClick={() => add(now)} /><IconBtn small n="trash" label="Delete this graph" disabled={!list.length} onClick={() => { edit(d => ({ graphs: d.graphs.filter(g => g.name !== now.name) })); say('Graph deleted. Undo brings it back.') }} /><GuideLink to="Graph theory" /></div>
      <div className="panel-body stack">
        <div className="row wrap"><label className="check"><input type="checkbox" checked={now.directed} onChange={e => put({ ...now, directed: e.target.checked })} />Arrows</label><label className="check"><input type="checkbox" checked={now.weighted} onChange={e => put({ ...now, weighted: e.target.checked })} />Weights</label><span className="spring" /><span className="small dim num">{now.nodes.length} nodes, {now.edges.length} edges</span></div>
        <Seg label="Work with the graph" value={side} onChange={setSide} options={[['ask', 'Questions'], ['edges', 'Edges and matrix'], ['new', 'New']]} />
        {side === 'ask' && <>
          <label className="lab">Question<select className="field" value={job.id} onChange={e => setId(e.target.value)}>{[...new Set(JOBS.map(j => j.group))].map(q => <optgroup key={q} label={q}>{JOBS.filter(j => j.group === q).map(j => <option key={j.id} value={j.id}>{j.name}</option>)}</optgroup>)}</select></label><p className="small dim">{job.about}</p>
          {job.needs && now.nodes.length > 0 && <div className="row">{choose(job.needs.length > 1 ? 'From' : 'Start', 'net.from', from?.name)}{job.needs.includes('to') && choose('To', 'net.to', to?.name)}</div>}
          {!now.nodes.length ? <p className="dim">Draw a graph first, or choose one under New.</p> : wait && !r ? <p className="dim" aria-busy>Working on it…</p> : r?.error && !wait ? <Bad e={r.error} /> : a && <Result a={a} old={wait} at={at} setAt={v => { setPlay(false); setAt(v) }} play={play} setPlay={v => { if (v && (at < 0 || at >= last)) setAt(0); setPlay(v) }} plain={() => { const p = plainly(now); if (p) put(p) }} />}
        </>}
        {side === 'edges' && <Typed key={now.name} g={now} put={put} add={add} />}
        {side === 'new' && <Fresh add={g => { add(g); setSide('ask') }} />}
      </div>
    </section>
  </div></div>
}
function Result({ a, old, at, setAt, play, setPlay, plain }: { a: GraphAnswer; old: boolean; at: number; setAt: (k: number) => void; play: boolean; setPlay: (on: boolean) => void; plain: () => void }) {
  const last = a.frames.length - 1
  return <div className={`stack net-answer${old ? ' old' : ''}`} aria-live="polite" aria-busy={old}>
    <h3>{a.answer}</h3><p>{a.say}</p>
    {a.proof && <p className="num-error small"><span className={`tag ${SURE[a.proof.level][1]}`}>{a.proof.tag ?? SURE[a.proof.level][0]}</span> {a.proof.text}</p>}{a.warnings.map(w => <p key={w} className="warn small">{w}</p>)}
    {a.planar && <button className="btn s" onClick={plain}>Draw it without crossings</button>}
    {last > 0 && <div className="stack net-steps"><div className="row wrap"><IconBtn n="back" label="One step back" disabled={at < 1} onClick={() => setAt(at - 1)} /><button className="btn main-btn" onClick={() => setPlay(!play)}><Icon n={play ? 'pause' : 'play'} size={14} />{play ? 'Pause' : 'Show the steps'}</button><IconBtn n="next" label="One step on" disabled={at >= last} onClick={() => setAt(at + 1)} />{at >= 0 && <button className="btn quiet s" onClick={() => setAt(-1)}>Show the result</button>}</div>
      {at >= 0 && <><input type="range" aria-label="Step" min={0} max={last} value={at} onChange={e => setAt(+e.target.value)} /><p className="small"><b className="num">Step {at + 1} of {last + 1}.</b> {a.frames[at].say}</p><p className="small dim row wrap"><Key c={tone('now')} t="worked on now" /><Key c={tone('seen')} t="known" /><Key c={tone('on')} t="in the result" /></p></>}</div>}
    {!!a.facts.length && <Facts rows={a.facts.map(f => [f.name, typeof f.value === 'number' ? fmt(f.value, f.digits) : f.value, f.tip])} />}
    {a.notes.map(n => <p key={n} className="small dim">{n}</p>)}
    {[...a.tables].reverse().map((t, i) => <details key={`${a.id} ${t.title}`} className="num-more" open={!i || undefined}><summary>{t.title}</summary><Rows t={t} /></details>)}
    <p className="small dim">Time for n nodes and m edges: {a.cost}</p>
  </div>
}
const Key = ({ c, t }: { c: string; t: string }) => <span className="net-key"><i style={{ background: c }} />{t}</span>
/** Edges as text, and the exchange with the Matrix page. */
function Typed({ g, put, add }: { g: Net; put: (g: Net) => void; add: (g: Net) => void }) {
  const text = useMemo(() => edgeText(g), [g]), [own, setOwn] = useState<string | null>(null), [bad, setBad] = useState(''), mats = useStore(s => s.mats), edit = useStore(s => s.edit), set = useStore(s => s.set), scope = useScope(), [pick, setPick] = useState(Object.keys(mats)[0] ?? ''), [error, setError] = useState('')
  const use = () => { if (!own?.trim()) { put({ ...g, nodes: [], edges: [] }); setOwn(null); return } const q = attempt(() => readEdges(own, g.name)); if (!q.v) { setBad(q.error!); return } const old = new Map(g.nodes.map(n => [n.name, n])), next = q.v, kept = next.nodes.every(n => old.has(n.name)); if (kept) next.nodes = next.nodes.map(n => ({ ...n, x: old.get(n.name)!.x, y: old.get(n.name)!.y })); put(next); setOwn(null); setBad('') }
  const send = () => { const { m, twice } = matrixOf(g), name = [...'MNPQRSTUVWXYZ'].find(c => !mats[c]) ?? 'M'; if (!m.length || m.length > 50) { setError(m.length ? 'The Matrix page takes up to 50 rows' : 'The graph is empty'); return } edit(d => ({ mats: { ...d.mats, [name]: m.map(r => r.map(String)) as Mat } })); set({ matrix: name, workspace: 'matrix' }); useStore.getState().say(`The adjacency matrix is ${name}${twice ? ', with the smallest weight where there are several edges' : ''}`) }
  const take = () => { const q = attempt(() => fromMatrix(mats[pick].map(r => r.map(c => numberOf(c.trim() || '0', scope, NaN))), `Graph of ${pick}`)); if (q.v) add(q.v); else setError(q.error!) }
  return <>
    <label className="lab">One edge on each line<textarea className="field auto-text" rows={9} spellCheck={false} autoCapitalize="off" value={own ?? text} onChange={e => { setOwn(e.target.value); setBad('') }} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); use() } }} /></label>
    <p className="small dim">Write A - B, or A {'->'} B for an arrow. A weight follows a colon: A - B: 4. A name alone is a node without edges. A - B - C makes two edges.</p><Bad e={bad} />
    <div className="row"><button className="btn main-btn" disabled={own === null} onClick={use}>Use these edges</button>{own !== null && <button className="btn" onClick={() => { setOwn(null); setBad('') }}>Undo typing</button>}</div>
    <div className="lab small dim">Matrix page</div><div className="row wrap"><button className="btn s" onClick={send}>Send the adjacency matrix to Matrix</button></div>
    {Object.keys(mats).length > 0 && <div className="row"><label className="row small dim">Graph from matrix<select className="field" value={pick} onChange={e => { setPick(e.target.value); setError('') }}>{Object.keys(mats).map(k => <option key={k}>{k}</option>)}</select></label><button className="btn s" onClick={take}>Make the graph</button></div>}<Bad e={error} />
    <p className="small dim">A power of the adjacency matrix counts walks: entry (i, j) of M³ is the number of walks with three edges.</p>
  </>
}
function Fresh({ add }: { add: (g: Net) => void }) {
  const [kind, setKind] = useForm('net.kind', 'complete' as string), k = KINDS.find(q => q.id === kind) ?? KINDS[0], [n, setN] = useForm('net.n', '5' as string), [m, setM] = useForm('net.m', '3' as string), [p, setP] = useForm('net.p', '0.3' as string), [bad, setBad] = useState(''), [seed, setSeed] = useState(1)
  const make = () => { const q = attempt(() => generate(k.id, Number(n), Number(m), Number(p.replace(',', '.')), seed)); setBad(q.error ?? ''); if (q.v) { add(q.v); setSeed(seed + 1) } }
  return <>
    <button className="btn" onClick={() => add({ name: 'My graph', directed: false, weighted: false, nodes: [], edges: [] })}><Icon n="plus" size={15} />Empty graph</button>
    <div className="lab small dim">Examples</div><div className="jump">{NETS.map(s => <button key={s.id} onClick={() => add(sample(s.id))}><b>{s.name}</b><span>{s.about}</span></button>)}</div>
    <div className="lab small dim">A known kind of graph</div><label className="lab">Kind<select className="field" value={k.id} onChange={e => { setKind(e.target.value); setBad('') }}>{KINDS.map(q => <option key={q.id} value={q.id}>{q.name}</option>)}</select></label><p className="small dim">{k.about}</p>
    <div className="row wrap">{k.boxes.includes('n') && <label className="lab">{k.id === 'grid' ? 'Rows' : k.id === 'bipartite' ? 'First side' : k.id === 'cube' ? 'Dimension' : 'Nodes'}<Spin value={n} onChange={setN} min={1} max={k.most}><input className="field num net-n" inputMode="numeric" value={n} onChange={e => setN(e.target.value)} /></Spin></label>}{k.boxes.includes('m') && <label className="lab">{k.id === 'grid' ? 'Columns' : 'Second side'}<Spin value={m} onChange={setM} min={1} max={k.most}><input className="field num net-n" inputMode="numeric" value={m} onChange={e => setM(e.target.value)} /></Spin></label>}{k.boxes.includes('p') && <label className="lab">Chance of an edge<input className="field num net-n" inputMode="decimal" value={p} onChange={e => setP(e.target.value)} /></label>}</div>
    <Bad e={bad} /><button className="btn main-btn" onClick={make}>Make the graph</button>
  </>
}
