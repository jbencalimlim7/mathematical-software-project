import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { complement, complete, difference, draw, join, JOINS, type Made, minimise, type Note, reverse, size, subsets, toDFA, toGrammar, toMinimal, toRegex, words } from '../engine/automata/convert'
import { fromJff, toJff } from '../engine/automata/jff'
import { alphabet, BLANK, byOf, choices, EPS, type Kind, kindName, KINDS, type Machine, nameOf, ruleForm, ruleText, typeRule } from '../engine/automata/machine'
import { reText } from '../engine/automata/regex'
import { type Config, run, showWord, type Trace } from '../engine/automata/run'
import { SAMPLES } from '../engine/automata/samples'
import { useStore } from '../state/store'
import { Canvas, type Lit, type Sel } from './AutomataDraw'
import { GrammarPage, RegexPage } from './AutomataText'
import { Field, GuideLink, Icon, IconBtn, Seg } from './bits'
import { save } from './download'
import { attempt, Bad, Facts, useForm } from './form'
import './labs.css'
import './automata.css'

type Tab = 'machine' | 'regex' | 'grammar'
/** Saved machines, and the one on the page. The first visit starts with an example, which is saved only when it is changed. */
export function useMachines() {
  const list = useStore(s => s.machines), chosen = useStore(s => s.form['auto.name']), word = useStore(s => s.form['auto.in']), edit = useStore(s => s.edit), fill = useStore(s => s.fill), first = useMemo(() => SAMPLES[0].make(), [])
  const now = list.find(m => m.name === chosen) ?? list[0] ?? first
  return {
    list, now, free: (n: string) => { let t = n; for (let i = 2; list.some(p => p.name === t); i++) t = `${n} ${i}`; return t },
    put: (m: Machine, tag?: string) => { if (!list.length && word === undefined) fill({ 'auto.in': SAMPLES[0].word }); edit(d => ({ machines: d.machines.length ? d.machines.map(p => (p.name === now.name ? m : p)) : [m] }), tag && `auto ${now.name} ${tag}`) },
    /** Saves a new machine and opens it. The one on the page is kept, also when it is an example that was not saved yet. */
    add: (m: Machine, input?: string) => { const old = list.length ? list : [now]; let name = m.name; for (let i = 2; old.some(p => p.name === name); i++) name = `${m.name} ${i}`; edit(() => ({ machines: [...old, { ...m, name }] })); fill({ 'auto.name': name, 'auto.tab': 'machine', ...(input === undefined ? {} : { 'auto.in': input, 'auto.side': 'run' }) }); return name },
  }
}

export function Automata() {
  const [tab, setTab] = useForm<Tab>('auto.tab', 'machine')
  return <div className="auto">
    <div className="auto-top"><Seg label="Part of the page" value={tab} onChange={setTab} options={[['machine', 'Machines'], ['regex', 'Regular expressions'], ['grammar', 'Grammars']]} />{tab !== 'machine' && <GuideLink to="Automata" />}</div>
    {tab === 'regex' ? <RegexPage /> : tab === 'grammar' ? <GrammarPage /> : <Machines />}
  </div>
}

const RIGHT = 'var(--good)', WRONG = 'var(--bad)', NOW = 'var(--warn)'
type Side = 'run' | 'many' | 'convert' | 'facts'
function Machines() {
  const { list, now, put, add } = useMachines(), edit = useStore(s => s.edit), fill = useStore(s => s.fill), say = useStore(s => s.say), [sel, setSel] = useState<Sel>(null), [side, setSide] = useForm<Side>('auto.side', 'run'), [naming, setNaming] = useState<string | null>(null), file = useRef<HTMLInputElement>(null), [made, setMade] = useState<{ name: string; from: string; notes: Note[]; check?: string } | null>(null)
  const input = useStore(s => s.form['auto.in']) ?? (list.length ? '' : SAMPLES[0].word), [at, setAt] = useState(0), [play, setPlay] = useState(false)
  // Moving a state on the drawing does not run the machine again
  const logic = JSON.stringify([now.kind, now.by, now.rules, now.states.map(s => [s.id, s.name, s.start, s.accept])]), r = useMemo(() => attempt(() => run(now, input)), [logic, input])
  const t = r.v, last = t ? t.steps.length - 1 : 0, k = Math.min(at, last)
  useEffect(() => { setAt(0); setPlay(false) }, [now.name, input])
  useEffect(() => { setSel(null) }, [now.name])
  useEffect(() => { if (!play) return; if (k >= last) { setPlay(false); return } const id = setTimeout(() => setAt(k + 1), last > 60 ? 220 : 650); return () => clearTimeout(id) }, [play, k, last])
  const lit = useMemo<Lit | undefined>(() => {
    if (!t || side !== 'run') return undefined
    const end = k === last, colour = end && t.verdict === 'accept' ? RIGHT : end && t.verdict === 'reject' ? WRONG : NOW, step = t.steps[k]
    const best = end && t.verdict === 'accept' ? step.filter(c => c.path) : step
    return { colour, states: new Map(step.map(c => [c.state, best.includes(c) ? colour : NOW])), rules: new Set(best.flatMap(c => c.via)) }
  }, [t, k, last, side])
  const rename = () => { const name = naming?.trim(); setNaming(null); if (!name || name === now.name) return; if (list.some(p => p.name === name)) { say(`There is already a machine called ${name}`, true); return } put({ ...now, name }); fill({ 'auto.name': name }) }
  const open = async (f?: File) => { if (!f) return; if (f.size > 2e6) { say('This file is too large', true); return } const text = await f.text(), q = attempt(() => fromJff(text, f.name.replace(/\.\w+$/, '') || 'Machine')); if (q.v) { add(q.v, ''); say(`Opened ${f.name}`) } else say(q.error!, true) }
  const start = (kind: Kind) => { add({ name: `My ${kindName(kind).toLowerCase()}`, kind, states: [], rules: [] }, '') }
  const convert = (f: () => Made, same: boolean) => { const q = attempt(f); if (!q.v) return q.error; const from = now.name, d = same ? difference(now, q.v.machine) : null; const name = add(q.v.machine); setMade({ name, from, notes: q.v.notes, check: same ? (d === null ? 'Checked: both accept exactly the same words.' : `The check failed for the word ${showWord(d)}.`) : undefined }); return undefined }
  return <div className="auto-main">
    <Canvas m={now} put={put} lit={lit} sel={sel} setSel={setSel} />
    <section className="card panel" aria-label="Machine">
      <div className="panel-head">{naming !== null ? <input autoFocus className="field grow" aria-label="Name of the machine" value={naming} onChange={e => setNaming(e.target.value)} onBlur={rename} onKeyDown={e => { if (e.key === 'Enter') rename(); if (e.key === 'Escape') setNaming(null) }} /> : <select className="field grow" aria-label="Saved machines" value={now.name} onChange={e => { fill({ 'auto.name': e.target.value }) }}>{(list.length ? list : [now]).map(p => <option key={p.name}>{p.name}</option>)}</select>}
        <button className="btn quiet s" onClick={() => setNaming(now.name)}>Rename</button><IconBtn small n="copy" label="Make a copy" onClick={() => add(now)} /><IconBtn small n="trash" label="Delete this machine" disabled={!list.length} onClick={() => { edit(d => ({ machines: d.machines.filter(p => p.name !== now.name) })); say('Machine deleted. Undo brings it back.') }} /><GuideLink to="Automata" /></div>
      <div className="panel-body stack">
        <div className="auto-kind"><b>{kindName(now.kind)}</b>{now.kind !== 'tm' && now.states.length > 0 && <span className="dim"> · {choices(now).length ? 'nondeterministic' : 'deterministic'}</span>}</div>
        <details className="more" open={!now.states.length || undefined}><summary>New, examples and files</summary><div className="stack">
          <div className="jump">{KINDS.map(q => <button key={q.id} onClick={() => start(q.id)}><b>New {q.id === 'tm' ? q.name : q.name.toLowerCase()}</b><span>{q.about}</span></button>)}</div>
          <div className="lab small dim">Examples</div><div className="jump">{SAMPLES.map(s => <button key={s.name} onClick={() => { add(s.make(), s.word) }}><b>{s.name}</b><span>{s.about}</span></button>)}</div>
          <div className="row wrap"><button className="btn s" onClick={() => file.current!.click()}>Open a JFLAP file</button><button className="btn s" disabled={!now.states.length} onClick={() => save(toJff(now), `${now.name.replace(/[^\p{L}\p{N}_-]+/gu, '-')}.jff`, 'application/xml')}><Icon n="download" size={14} />Save as a JFLAP file</button><input ref={file} type="file" accept=".jff,.xml" hidden onChange={e => { void open(e.target.files?.[0]); e.target.value = '' }} /></div>
        </div></details>
        <Seg label="Work with the machine" value={side} onChange={setSide} options={[['run', 'Run'], ['many', 'Many words'], ['convert', 'Convert'], ['facts', 'Facts']]} />
        {side === 'run' && <RunPanel m={now} put={put} input={input} t={t} error={r.error} at={k} setAt={v => { setPlay(false); setAt(v) }} play={play} setPlay={v => { if (v && k >= last) setAt(0); setPlay(v) }} />}
        {side === 'many' && <Many m={now} logic={logic} onRun={w => { fill({ 'auto.in': w || EPS }); setSide('run') }} />}
        {side === 'convert' && <Convert key={now.name} m={now} list={list} convert={convert} made={made?.name === now.name ? made : null} back={made && list.some(q => q.name === made.from) ? () => fill({ 'auto.name': made.from }) : undefined} />}
        {side === 'facts' && <About key={now.name} m={now} logic={logic} put={put} />}
      </div>
    </section>
  </div>
}

const RESULT = { accept: ['good', 'Accepted'], reject: ['bad', 'Rejected'], open: ['warn', 'Not decided'] } as const
export const Mark = ({ v }: { v: Trace['verdict'] }) => <b className={`auto-mark ${RESULT[v][0]}`}>{RESULT[v][1]}</b>
/** The boxes of a tape, with the head under one of them. */
function Tape({ text, at, label, read }: { text: string; at: number; label: string; read?: boolean }) {
  const from = Math.max(0, Math.min(at - 9, text.length - 19)), cells = [...text.slice(from, from + 19)]
  return <div className="auto-tape" role="img" aria-label={label}>{from > 0 && <span className="dim">…</span>}{cells.map((c, i) => <i key={i} className={from + i === at ? 'on' : read && from + i < at ? 'done' : ''}>{c}</i>)}{from + 19 < text.length && <span className="dim">…</span>}</div>
}
function RunPanel({ m, put, input, t, error, at, setAt, play, setPlay }: { m: Machine; put: (m: Machine) => void; input: string; t?: Trace; error?: string; at: number; setAt: (k: number) => void; play: boolean; setPlay: (on: boolean) => void }) {
  const fill = useStore(s => s.fill), last = t ? t.steps.length - 1 : 0, step = t?.steps[at] ?? [], main = step.find(c => c.path) ?? step[0]
  const about = (c: Config): ReactNode => <><b>{nameOf(m, c.state)}</b>{m.kind === 'pda' && <span className="num">left to read: {showWord(t!.word.slice(c.pos))}<br />stack: {c.stack || 'empty'}</span>}{m.kind === 'tm' && <span className="num">{c.tape!.slice(Math.max(0, c.head! - 12), c.head)}<u>{c.tape![c.head!]}</u>{c.tape!.slice(c.head! + 1, c.head! + 13)}</span>}<span className="spring" />{c.accept ? <span className="good small">accepts</span> : c.stuck && at < last ? <span className="dim small">stops here</span> : null}</>
  return <div className="stack">
    <Field label="Input word" value={input} placeholder={`empty word, ${EPS}`} onChange={v => fill({ 'auto.in': v })} onEnter={() => { if (last) setPlay(true) }} />
    {m.kind === 'pda' && <div className="lab small dim">Accept with<Seg label="Accept with" value={byOf(m)} onChange={by => put({ ...m, by })} options={[['final', 'an accepting state'], ['empty', 'an empty stack']]} /></div>}
    <Bad e={error} />
    {t && <>
      <div className="auto-verdict" role="status"><Mark v={t.verdict} /><span>{t.why}</span></div>
      {t.output !== undefined && <p className="small">On the tape at the end: <b className="num">{t.output || 'only blanks'}</b></p>}
      <div className="row"><IconBtn n="undo" label="Back to the start" disabled={!at} onClick={() => setAt(0)} /><IconBtn n="back" label="One step back" disabled={!at} onClick={() => setAt(at - 1)} /><button className="btn main-btn" disabled={!last} onClick={() => setPlay(!play)}><Icon n={play ? 'pause' : 'play'} size={14} />{play ? 'Pause' : 'Play'}</button><IconBtn n="next" label="One step on" disabled={at >= last} onClick={() => setAt(at + 1)} /><span className="small dim num">Step {at} of {last}</span></div>
      {last > 1 && <input type="range" aria-label="Step" min={0} max={last} value={at} onChange={e => setAt(+e.target.value)} />}
      {main && (m.kind === 'tm' ? <Tape text={main.tape!} at={main.head!} label={`Tape ${main.tape}, head on ${main.tape![main.head!]}`} /> : t.word && <Tape text={t.word} at={main.pos} read label={`Input ${t.word}, ${main.pos} symbols read`} />)}
      {main?.stack !== undefined && <div className="auto-stack"><span className="small dim">Stack, top first</span><Tape text={main.stack || ' '} at={-1} label={`Stack ${main.stack || 'empty'}`} /></div>}
      <div className="lab small dim">{step.length > 1 ? `${step.length} branches at the same time` : 'The machine is in'}</div>
      <ul className="auto-now">{step.slice(0, 40).map((c, i) => <li key={i} className={c.path && step.length > 1 ? 'path' : ''}>{about(c)}</li>)}</ul>
      {step.length > 40 && <p className="small dim">and {step.length - 40} more</p>}
      {step.length > 1 && step.some(c => c.path) && <p className="small dim">The marked branch is the one that leads to acceptance.</p>}
    </>}
  </div>
}

/** The shortest words over an alphabet, to begin a list with. */
const short = (alpha: string[], n: number) => { const out = ['']; for (let i = 0; alpha.length && out.length < n; i++) for (const a of alpha) if (out.length < n) out.push(out[i] + a); return out }
function Many({ m, logic, onRun }: { m: Machine; logic: string; onRun: (w: string) => void }) {
  const key = `auto.list ${m.name}`, kept = useStore(s => s.form[key]), fill = useStore(s => s.fill), text = kept ?? short(alphabet(m), 10).map(showWord).join('\n')
  const lines = text.split('\n').filter((s, i, a) => s.trim() || (i < a.length - 1 && i > 0)).slice(0, 200), rows = useMemo(() => attempt(() => lines.map(w => run(m, w))), [logic, text]), yes = rows.v?.filter(q => q.verdict === 'accept').length
  return <div className="stack">
    <label className="lab">One word on each line. Write {EPS} for the empty word.<textarea className="field auto-text" rows={6} value={text} onChange={e => fill({ [key]: e.target.value })} spellCheck={false} autoCapitalize="off" /></label>
    <Bad e={rows.error} />
    {rows.v && <><p className="small dim">{yes} of {rows.v.length} accepted. Select a word to see its run.</p><table className="data"><thead><tr><th>Word</th><th>Result</th>{m.kind === 'tm' && <th>Tape at the end</th>}</tr></thead><tbody>{rows.v.map((q, i) => <tr key={i}><td><button className="link" onClick={() => onRun(q.word)}>{showWord(q.word)}</button></td><td><Mark v={q.verdict} /></td>{m.kind === 'tm' && <td className="num">{q.output ?? ''}</td>}</tr>)}</tbody></table></>}
  </div>
}

export const Notes = ({ notes }: { notes: Note[] }) => <>{notes.map(n => <div key={n.title} className="stack auto-note"><h3>{n.title}</h3>
  {n.rows && <div className="scroll-x"><table className="data"><thead><tr>{n.head!.map((h, i) => <th key={i}>{h}</th>)}</tr></thead><tbody>{n.rows.slice(0, 300).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>}
  {n.lines?.slice(0, 200).map((l, i) => <p key={i} className="small">{l}</p>)}</div>)}</>

function Convert({ m, list, convert, made, back }: { m: Machine; list: Machine[]; convert: (f: () => Made, same: boolean) => string | undefined; made: { from: string; notes: Note[]; check?: string } | null; back?: () => void }) {
  const fill = useStore(s => s.fill), [bad, setBad] = useState(''), [expr, setExpr] = useState<{ text: string; notes: Note[] } | null>(null), others = list.filter(q => q.kind === 'fa' && q.name !== m.name), [pick, setPick] = useState(''), other = others.find(q => q.name === pick) ?? others[0], [same, setSame] = useState<ReactNode>(null)
  if (m.kind !== 'fa') return <div className="stack"><p className="dim">{m.kind === 'pda' ? 'Pushdown automata and grammars describe the same languages. Write a grammar, and the app builds its pushdown automaton.' : 'Conversions work with finite automata, regular expressions and grammars. A Turing machine has no such form.'}</p>{m.kind === 'pda' && <><button className="btn" onClick={() => fill({ 'auto.tab': 'grammar' })}>Open Grammars</button></>}{made && <Notes notes={made.notes} />}</div>
  const go = (f: () => Made, keeps = true) => () => { setExpr(null); setBad(convert(f, keeps) ?? '') }
  const compare = () => { const q = attempt(() => { const d = difference(m, other!); if (d === null) return <span className="good">Both accept exactly the same words.</span>; const mine = run(m, d || EPS).verdict === 'accept'; return <>They are different. The shortest word that shows it is <b>{showWord(d)}</b>: only {mine ? m.name : other!.name} accepts it.</> }); setBad(q.error ?? ''); setSame(q.v ?? null) }
  return <div className="stack">
    {made && <div className="auto-made stack"><div className="row wrap"><span className="grow">Made from <b>{made.from}</b>.</span>{back && <button className="btn s" onClick={back}>Back to {made.from}</button>}</div>{made.check && <p className={made.check.startsWith('Checked') ? 'good small' : 'bad small'}>{made.check}</p>}</div>}
    <div className="lab small dim">Make a new automaton</div>
    <div className="row wrap"><button className="btn s" onClick={go(() => toDFA(m))}>Deterministic</button><button className="btn s" onClick={go(() => toMinimal(m))}>Minimized</button><button className="btn s" onClick={go(() => complete(m))}>With trap state</button><button className="btn s" onClick={go(() => complement(m), false)}>Complement</button><button className="btn s" onClick={go(() => reverse(m), false)}>Reversed</button></div>
    <div className="lab small dim">Write it in another form</div>
    <div className="row wrap"><button className="btn s" onClick={() => { const q = attempt(() => toRegex(m)); setBad(q.error ?? ''); setExpr(q.v ? { text: reText(q.v.re), notes: q.v.notes } : null) }}>Regular expression</button><button className="btn s" onClick={() => { const q = attempt(() => toGrammar(m)); setBad(q.error ?? ''); if (q.v) fill({ 'auto.tab': 'grammar', 'auto.grammar': q.v, 'auto.gword': '' }) }}>Grammar</button></div>
    <div className="lab small dim">Together with another finite automaton</div>
    {other ? <><select className="field" aria-label="The other automaton" value={other.name} onChange={e => { setPick(e.target.value); setSame(null) }}>{others.map(q => <option key={q.name}>{q.name}</option>)}</select><div className="row wrap">{JOINS.map(j => <button key={j.id} className="btn s" title={j.about} onClick={go(() => join(m, other, j.id), false)}>{j.name}</button>)}<button className="btn s" onClick={compare}>Same language?</button></div>{same && <p role="status">{same}</p>}</> : <p className="small dim">Save a second finite automaton to combine or compare them.</p>}
    <Bad e={bad} />
    {expr && <div className="stack auto-note"><h3>Regular expression</h3><p className="auto-word">{expr.text}</p>{expr.text.length <= 300 && <button className="btn s" onClick={() => fill({ 'auto.tab': 'regex', 'auto.regex': expr.text })}>Open it in Regular expressions</button>}<Notes notes={expr.notes} /></div>}
    {made && !expr && <Notes notes={made.notes} />}
  </div>
}

/** What can be said about the words of a finite automaton. */
export function Language({ m }: { m: Machine }) {
  const q = useMemo(() => attempt(() => { const t = subsets(m); return { n: size(t), w: words(t, 12), k: draw(minimise(t), '').machine.states.length } }), [m])
  if (!q.v) return <Bad e={q.error} />
  const { n, w, k } = q.v
  return <><Facts wide rows={[['Accepted words', n === Infinity ? 'infinitely many' : n > 1e15 ? 'very many' : String(n)], ['States of the minimized DFA', String(k)]]} />{n > 0 && <div><span className="small dim">{n > w.length ? 'The shortest ones' : 'All of them'}</span><p className="auto-word">{w.map(showWord).join('  ')}</p></div>}</>
}
function About({ m, logic, put }: { m: Machine; logic: string; put: (m: Machine) => void }) {
  const [line, setLine] = useState(''), [bad, setBad] = useState(''), why = choices(m), alpha = alphabet(m), tape = m.kind === 'tm', still = useMemo(() => m, [logic]), any = m.rules.some(r => !r.read), cols = [...alpha, ...(any ? [''] : [])]
  const add = () => { const r = attempt(() => typeRule(m, line)); setBad(r.error ?? ''); if (r.v) { put(r.v); setLine('') } }
  const cell = (id: number, a: string) => m.rules.filter(r => r.from === id && r.read === a).map(r => (m.kind === 'fa' ? nameOf(m, r.to) : `${nameOf(m, r.to)}: ${ruleText(m.kind, r)}`))
  return <div className="stack">
    <form className="stack" style={{ gap: 4 }} onSubmit={e => { e.preventDefault(); add() }}><div className="row" style={{ alignItems: 'end' }}><div className="grow"><Field label="Type a rule. New states are made as needed." value={line} placeholder={ruleForm(m.kind)} onChange={v => { setLine(v); setBad('') }} /></div><button className="btn">Add</button></div><Bad e={bad} /></form>
    <Facts wide rows={[['States', String(m.states.length)], ['Input symbols', alpha.join(', ') || 'none'], ['Start', m.states.find(s => s.start)?.name ?? 'not chosen'], ['Accepting', m.states.filter(s => s.accept).map(s => s.name).join(', ') || 'none']]} />
    {!!m.states.length && <><p>{why.length ? `Not deterministic: ${why.slice(0, 5).join('; ')}${why.length > 5 ? '; and more' : ''}.` : 'Deterministic: there is never more than one move.'}</p>
      {m.kind === 'fa' && m.states.some(s => s.start) && <Language m={still} />}
      <div className="scroll-x"><table className="data"><thead><tr><th>State</th>{cols.map(a => <th key={a}>{a || (tape ? BLANK : EPS)}</th>)}</tr></thead><tbody>{m.states.map(s => <tr key={s.id}><th scope="row">{s.start ? '→ ' : ''}{s.accept ? '* ' : ''}{s.name}</th>{cols.map(a => <td key={a}>{cell(s.id, a).map((c, i) => <div key={i}>{c}</div>)}</td>)}</tr>)}</tbody></table></div><p className="small dim">→ marks the start and * an accepting state.</p></>}
  </div>
}
