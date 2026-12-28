import { type ReactNode, useState } from 'react'
import { openNumerical, openSolver } from '../state/actions'
import { SOLVERS } from '../state/cas'
import { type Topic, TOPICS } from '../engine/numerical/topics'
import { OPTIMA } from '../state/numerical'
import { AUTOMATA, BOXES, inRail, PAGES, plainText, RAIL, SPACES, spaceOf } from '../state/pages'
import { useStore, type Workspace } from '../state/store'
import { Icon } from './bits'
import { TOOLS } from './tools'
import { NUMBERS } from '../engine/integers/topics'
import { DISCRETE } from '../engine/discrete/topics'
import { ABSTRACT } from '../engine/abstract/topics'
import { SPECIAL } from '../engine/special/topics'
import { TENSORS } from '../engine/tensors/topics'
import { COMPLEX } from '../engine/complex/topics'
import { SHAPES } from '../engine/shapes/topics'
import { JOBS } from '../engine/graphs/algos'

const GROUPS: [string, Workspace[]][] = [['Calculate and solve', ['calculator', 'cas', 'matrix', 'numerical']], ['Draw', ['graph', 'graph3d', 'geometry']], ['Data and chance', ['stats', 'mathbox']], ['Advanced mathematics', ['optimize', 'numbers', 'networks', 'discrete', 'shapes', 'complex', 'tensors', 'abstract', 'special', 'automata']], ['Build your own', ['programs']]]
interface Part { name: string; hint: string; /** Other words that find it. */ also?: string; run: () => void }
const S = useStore.getState
/** The names of the methods of a topic, so that a search finds them. */
const called = (t: Topic) => t.methods({}).map(m => `${m.name} ${m.group ?? ''}`).join(' ')
/** The tools and pages inside a feature, each of which opens directly. */
const PARTS: Partial<Record<Workspace, { title: string; list: Part[] }>> = {
  calculator: { title: 'Tools', list: TOOLS.map(t => ({ name: t.name, hint: t.hint, run: () => S().set({ workspace: 'calculator', tool: t.id }) })) },
  cas: { title: 'Solvers', list: SOLVERS.map(q => ({ name: q.name, hint: q.hint, run: () => openSolver(q.id) })) },
  numerical: { title: 'Topics', list: TOPICS.map(t => ({ name: t.name, hint: t.hint, also: called(t), run: () => openNumerical(t.id) })) },
  optimize: { title: 'Topics', list: OPTIMA.map(t => ({ name: t.name, hint: t.hint, also: called(t), run: () => { S().fill({ opt: t.id }); S().set({ workspace: 'optimize' }) } })) },
  numbers: { title: 'Topics', list: NUMBERS.map(t => ({ name: t.name, hint: t.hint, also: called(t), run: () => openNumerical(t.id) })) },
  discrete: { title: 'Topics', list: DISCRETE.map(t => ({ name: t.name, hint: t.hint, also: called(t), run: () => openNumerical(t.id) })) },
  shapes: { title: 'Topics', list: SHAPES.map(t => ({ name: t.name, hint: t.hint, also: called(t), run: () => openNumerical(t.id) })) },
  complex: { title: 'Topics', list: COMPLEX.map(t => ({ name: t.name, hint: t.hint, also: called(t), run: () => openNumerical(t.id) })) },
  tensors: { title: 'Topics', list: TENSORS.map(t => ({ name: t.name, hint: t.hint, also: called(t), run: () => openNumerical(t.id) })) },
  abstract: { title: 'Topics', list: ABSTRACT.map(t => ({ name: t.name, hint: t.hint, also: called(t), run: () => openNumerical(t.id) })) },
  special: { title: 'Topics', list: SPECIAL.map(t => ({ name: t.name, hint: t.hint, also: called(t), run: () => openNumerical(t.id) })) },
  networks: { title: 'Questions', list: JOBS.map(j => ({ name: j.name, hint: j.about, run: () => { S().fill({ 'net.job': j.id, 'net.side': 'ask' }); S().set({ workspace: 'networks' }) } })) },
  stats: { title: 'Pages', list: PAGES.map(p => ({ name: p.name, hint: p.hint, run: () => { S().fill({ tab: p.id }); S().set({ workspace: 'stats' }) } })) },
  automata: { title: 'Parts', list: AUTOMATA.map(a => ({ name: a.name, hint: a.hint, run: () => { S().fill({ 'auto.tab': a.id }); S().set({ workspace: 'automata' }) } })) },
  mathbox: { title: 'Pages', list: BOXES.map(b => ({ name: b.name, hint: b.hint, run: () => { S().fill({ box: b.id }); S().set({ workspace: 'mathbox' }) } })) },
}

/** Every feature on one page. People open one here, and choose which ones the side bar shows. */
export function Features() {
  const [q, setQ] = useState(''), rail = useStore(s => s.rail), set = useStore(s => s.set)
  const words = plainText(q).split(/\s+/).filter(Boolean), has = (t: string) => words.every(w => plainText(t).includes(w))
  const found = GROUPS.map(([name, ids]) => ({ name, rows: ids.flatMap(id => {
    const s = spaceOf(id), whole = has(`${s.name} ${s.title} ${s.about}`), parts = (PARTS[id]?.list ?? []).filter(p => whole || has(`${p.name} ${p.hint} ${p.also ?? ''}`))
    return whole || parts.length ? [{ s, whole, parts }] : []
  }) })).filter(g => g.rows.length)
  const first = () => { const r = found[0]?.rows[0]; if (!r || !words.length) return; if (r.whole) set({ workspace: r.s.id }); else r.parts[0].run() }
  const same = rail.length === RAIL.length && RAIL.every(id => rail.includes(id))
  return <div className="home"><div className="home-in features">
    <header className="stack">
      <h2>All features</h2>
      <p className="dim">Select a feature to open it. Use the switches to choose what the side bar shows. Home always stays there.</p>
      <div className="row wrap"><label className="find"><Icon n="search" size={17} /><input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') first(); if (e.key === 'Escape') setQ('') }} placeholder="Find a feature, tool or solver" aria-label="Find a feature, tool or solver" autoComplete="off" spellCheck={false} /></label>
        {!same && <button className="btn quiet" onClick={() => set({ rail: RAIL })}>Reset the side bar</button>}</div>
    </header>
    {found.map(g => <section key={g.name} aria-label={g.name}><h3 className="dim">{g.name}</h3><div className="card">{g.rows.map(({ s, parts }) => <Row key={s.id} id={s.id} on={rail.includes(s.id)}>
      {parts.length > 0 && <details open={words.length > 0 || undefined} key={words.length ? 'found' : 'all'}><summary>{words.length ? `${PARTS[s.id]!.title} found` : `${parts.length} ${PARTS[s.id]!.title.toLowerCase()}`}</summary><div className="parts">{parts.map(p => <button key={p.name} className="btn s" title={p.hint} onClick={p.run}>{p.name}</button>)}</div></details>}
    </Row>)}</div></section>)}
    {!found.length && <p className="empty">Nothing here matches “{q}”. Ctrl+K also searches every matrix operation, test and distribution.</p>}
  </div></div>
}
function Row({ id, on, children }: { id: Workspace; on: boolean; children: ReactNode }) {
  const s = SPACES.find(x => x.id === id)!
  return <article className="f-row"><Icon n={id} size={26} />
    <div className="grow"><h4><a href={`#${id}`}>{s.title}</a></h4><p className="dim">{s.about}</p>{children}</div>
    <label className="switch"><input type="checkbox" role="switch" checked={on} aria-label={`Show ${s.title} in the side bar`} onChange={() => useStore.setState(st => ({ rail: inRail(st.rail, id, !on) }))} /><i aria-hidden /><span aria-hidden>Side bar</span></label>
  </article>
}
