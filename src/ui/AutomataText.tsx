import { type ReactNode, useMemo, useState } from 'react'
import { difference, type Made, toDFA, toMinimal } from '../engine/automata/convert'
import { chomsky, derivation, grammarText, grammarWords, parseGrammar, parseTree, shapeOf, toFA, toPDA, type Tree } from '../engine/automata/grammar'
import { arrange } from '../engine/automata/layout'
import { EPS } from '../engine/automata/machine'
import { parseRegex, reText, thompson } from '../engine/automata/regex'
import { run, showWord, wordOf } from '../engine/automata/run'
import { GRAMMARS, REGEXES } from '../engine/automata/samples'
import { useStore } from '../state/store'
import { Language, Mark, Notes, useMachines } from './Automata'
import { Preview } from './AutomataDraw'
import { Field, Seg } from './bits'
import { attempt, Bad, useForm, useText } from './form'

type Shown = 'nfa' | 'dfa' | 'min'
const Examples = ({ children }: { children: ReactNode }) => <div><div className="lab small dim">Examples</div><div className="row wrap">{children}</div></div>

export function RegexPage() {
  const fill = useStore(s => s.fill), src = useText('auto.regex', REGEXES[0]), word = useText('auto.rword', 'aabb'), other = useText('auto.other', ''), [view, setView] = useForm<Shown>('auto.show', 'min'), { add } = useMachines()
  const r = useMemo(() => attempt(() => { const { re, plusIsOr } = parseRegex(src); return { text: reText(re), plusIsOr, nfa: { ...thompson(re), name: `NFA of ${src.trim().slice(0, 30)}` } } }), [src]), nfa = r.v?.nfa
  const made = useMemo(() => (nfa ? attempt((): Made => (view === 'nfa' ? { machine: arrange(nfa), notes: [{ title: 'How it was made', lines: ['Every symbol gets a small automaton, and ε-moves join them (Thompson’s construction).'] }] } : view === 'dfa' ? toDFA(nfa) : toMinimal(nfa))) : null), [nfa, view])
  const test = nfa ? attempt(() => run(nfa, word)) : null, same = useMemo(() => (nfa && other.trim() ? attempt(() => { const b = thompson(parseRegex(other).re), d = difference(nfa, b); return { d, mine: d !== null && run(nfa, d || EPS).verdict === 'accept' } }) : null), [nfa, other])
  const title = { nfa: 'NFA', dfa: 'DFA', min: 'minimized DFA' }[view]
  return <div className="auto-pair">
    <section className="card panel" aria-label="Regular expression"><div className="panel-body stack">
      <Field label="Regular expression" value={src} placeholder="(a|b)*abb" onChange={v => fill({ 'auto.regex': v })} />
      <Bad e={r.error} />
      {r.v?.plusIsOr && <p className="small dim">+ between two parts was read as “or”: <b>{r.v.text}</b></p>}
      <p className="small dim"><b>|</b> or · <b>*</b> any number of times · <b>?</b> once or not at all · <b>+</b> behind a part: once or more · <b>( )</b> group · <button className="link" onClick={() => fill({ 'auto.regex': src + EPS })}>{EPS}</button> empty word</p>
      <Examples>{REGEXES.map(e => <button key={e} className="btn s" onClick={() => fill({ 'auto.regex': e })}>{e}</button>)}</Examples>
      <Field label="Check a word" value={word} placeholder={`empty word, ${EPS}`} onChange={v => fill({ 'auto.rword': v })} />
      {test?.v ? <div role="status"><Mark v={test.v.verdict} /></div> : <Bad e={test?.error} />}
      <Field label="Compare with another expression" value={other} placeholder="(b|a)*abb" onChange={v => fill({ 'auto.other': v })} />
      {same?.v ? <p role="status">{same.v.d === null ? <span className="good">Both describe the same words.</span> : <>Not the same: only the {same.v.mine ? 'first' : 'second'} one matches <b>{showWord(same.v.d)}</b>.</>}</p> : <Bad e={same?.error} />}
      {nfa && <Language m={nfa} />}
    </div></section>
    <section className="card panel" aria-label="Automaton"><div className="panel-head"><Seg label="Automaton" value={view} onChange={setView} options={[['nfa', 'NFA'], ['dfa', 'DFA'], ['min', 'Minimized DFA']]} /><span className="grow" /><button className="btn main-btn s" disabled={!made?.v} onClick={() => add({ ...made!.v!.machine, name: `${title} of ${src.trim().slice(0, 30)}` }, word)}>Open in Machines</button></div>
      <div className="panel-body stack">{made?.v ? <><Preview m={made.v.machine} label={`The ${title}, with ${made.v.machine.states.length} states`} /><p className="small dim">{made.v.machine.states.length} states, {made.v.machine.rules.length} arrows</p><Notes notes={made.v.notes} /></> : <Bad e={made?.error} />}</div></section>
  </div>
}

function TreeView({ t }: { t: Tree }) {
  const nodes: { x: number; y: number; s: string; up?: [number, number]; leaf: boolean }[] = []
  let next = 0, deep = 0
  const place = (q: Tree, d: number): number => { deep = Math.max(deep, d); const i = nodes.length; nodes.push({ x: 0, y: d * 54, s: q.s, leaf: !q.kids }); const at = nodes.length, kids = (q.kids ?? []).map(k => { const j = nodes.length, x = place(k, d + 1); return { j, x } }), x = kids.length ? (kids[0].x + kids[kids.length - 1].x) / 2 : next++ * 44; void at; nodes[i].x = x; for (const k of kids) nodes[k.j].up = [x, d * 54]; return x }
  place(t, 0)
  const w = Math.max(1, next) * 44 + 20, h = deep * 54 + 50
  return <div className="auto-preview"><svg viewBox={`-32 -26 ${w + 20} ${h}`} style={{ maxWidth: w + 20, minWidth: Math.min(1600, w * 0.7) }} role="img" aria-label="Parse tree">
    {nodes.map((n, i) => n.up && <line key={i} x1={n.up[0]} y1={n.up[1] + 14} x2={n.x} y2={n.y - 14} stroke="var(--line2)" strokeWidth={1.5} />)}
    {nodes.map((n, i) => <text key={i} x={n.x} y={n.y + 6} textAnchor="middle" style={{ font: `${n.leaf ? 500 : 650} 17px var(--body)`, fill: n.leaf ? (n.s === EPS ? 'var(--text2)' : 'var(--good)') : 'var(--accent)' }}>{n.s}</text>)}
  </svg></div>
}
const SHAPE = { right: 'Right-linear, so the language is regular', left: 'Left-linear, so the language is regular', free: 'Context-free' }

export function GrammarPage() {
  const fill = useStore(s => s.fill), src = useText('auto.grammar', GRAMMARS[0].text), word = useText('auto.gword', GRAMMARS[0].word), { add } = useMachines(), [part, setPart] = useForm<'tree' | 'steps' | 'cnf'>('auto.gview', 'tree'), [bad, setBad] = useState('')
  const g = useMemo(() => attempt(() => parseGrammar(src)), [src]), list = useMemo(() => (g.v ? grammarWords(g.v) : null), [g]), w = wordOf(word), tree = useMemo(() => (g.v ? attempt(() => ({ t: parseTree(g.v!, w) })) : null), [g, w]), normal = useMemo(() => (g.v && part === 'cnf' ? attempt(() => chomsky(g.v!)) : null), [g, part]), t = tree?.v?.t, shape = g.v && shapeOf(g.v)
  const open = (f: () => ReturnType<typeof toPDA>) => { const r = attempt(f); setBad(r.error ?? ''); if (r.v) add(r.v, w || EPS) }
  return <div className="auto-pair">
    <section className="card panel" aria-label="Grammar"><div className="panel-body stack">
      <label className="lab">Rules, one variable on each line<textarea className="field auto-text" rows={Math.max(5, Math.min(14, src.split('\n').length + 1))} value={src} onChange={e => { fill({ 'auto.grammar': e.target.value }); setBad('') }} spellCheck={false} autoCapitalize="off" /></label>
      <Bad e={g.error} />
      <p className="small dim">Capital letters are variables, and the first one is the start. All else is a symbol. <b>|</b> separates choices. <button className="link" onClick={() => fill({ 'auto.grammar': src + EPS })}>{EPS}</button> is the empty word.</p>
      <Examples>{GRAMMARS.map(e => <button key={e.name} className="btn s" onClick={() => fill({ 'auto.grammar': e.text, 'auto.gword': e.word })}>{e.name}</button>)}</Examples>
      <Field label="Check a word" value={word} placeholder={`empty word, ${EPS}`} onChange={v => fill({ 'auto.gword': v })} />
      {tree?.v ? <div className="auto-verdict" role="status"><Mark v={t ? 'accept' : 'reject'} /><span>{t ? 'The grammar gives this word.' : 'No sequence of rules gives this word.'}</span></div> : <Bad e={tree?.error} />}
      {shape && <p>{SHAPE[shape]}.</p>}
      {list && <div><span className="small dim">{list.words.length ? (list.more ? 'The shortest words' : 'All words') : list.more ? 'No words with up to 16 symbols were found' : 'This grammar gives no word at all'}</span><p className="auto-word">{list.words.map(showWord).join('  ')}</p></div>}
      {g.v && <div className="row wrap"><button className="btn s" onClick={() => open(() => toPDA(g.v!))}>Make a pushdown automaton</button>{shape !== 'free' && <button className="btn s" onClick={() => open(() => toFA(g.v!))}>Make a finite automaton</button>}</div>}
      <Bad e={bad} />
    </div></section>
    <section className="card panel" aria-label="Result"><div className="panel-head"><Seg label="Show" value={part} onChange={setPart} options={[['tree', 'Parse tree'], ['steps', 'Derivation'], ['cnf', 'Chomsky normal form']]} /></div>
      <div className="panel-body stack">{part === 'cnf' ? (normal?.v ? <><Notes notes={normal.v.notes} /><div><button className="btn s" onClick={() => fill({ 'auto.grammar': grammarText(normal.v!.g) })}>Use it as my grammar</button></div></> : <Bad e={normal?.error} />)
        : !t ? <p className="empty">{g.v ? 'A word that the grammar gives shows its tree and derivation here.' : 'Correct the rules first.'}</p>
          : part === 'tree' ? <TreeView t={t} /> : <><p className="small dim">The leftmost variable is always replaced first.</p><table className="data"><thead><tr><th>Step</th><th>Text</th><th>Rule</th></tr></thead><tbody>{derivation(t).map((d, i) => <tr key={i}><td>{i}</td><td>{d.text}</td><td>{d.rule}</td></tr>)}</tbody></table></>}</div></section>
  </div>
}
