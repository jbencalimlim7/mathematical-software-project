import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react'
import { KEYWORDS, type Part, type Run } from '../engine/program'
import { PY_WORDS } from '../engine/pyread'
import { PY_NAMES } from '../engine/pyrun'
import { asksIn, isPython } from '../engine/script'
import { FUNCTIONS } from '../engine/functions'
import type { Result } from '../engine/evaluate'
import { showGraph } from '../state/actions'
import { Cancelled, compute } from '../state/client'
import { scopeOf, useStore } from '../state/store'
import { Field, GuideLink, Icon, IconBtn, Seg, Tex } from './bits'
import { Scatter } from './charts'
import { save } from './download'
import { LESSONS } from './lessons'
import { SAMPLES } from './samples'
import './labs.css'

const INSERT: [string, string][] = [['if', 'if x > 0:\n    \nelse:\n    '], ['for', 'for k in range(1, 11):\n    '], ['while', 'while x < 100:\n    '], ['def', 'def f(x):\n    return x**2'], ['input', 'n = int(input("How many?", 10))'], ['print', 'print("x is", x)'], ['list', 'L = []\nL.append(5)'], ['plot', 'plot(x**2)'], ['point', 'point(x, y)']]
const WORDS = new Set(KEYWORDS), PY = new Set(PY_WORDS), EARLIER: [string, string][] = [['if', 'if x > 0 then\n  \nelse\n  \nend'], ['for', 'for k from 1 to 10\n  \nend'], ['while', 'while x < 100\n  \nend'], ['repeat', 'repeat 10 times\n  \nend'], ['function', 'function f(x)\n  return x^2\nend'], ['input', 'input n = 10 "How many?"'], ['print', 'print "x is", x'], ['list', 'L = {}\nL = append(L, 5)'], ['plot', 'plot x^2'], ['point', 'point x, y']]
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
/** Colours for the text of a program. Each piece of the text appears exactly once, so it lines up with the editor. */
const paint = (src: string) => src.replace(/("[^"\n]*"?)|(#[^\n]*)|([A-Za-z]\w*)|(\d+(?:\.\d+)?)|([^"#A-Za-z\d]+)/g, (t, s, c, w, n) => (s ? `<i class="s">${esc(t)}</i>` : c ? `<i class="c">${esc(t)}</i>` : w ? (WORDS.has(t) ? `<i class="k">${t}</i>` : t in FUNCTIONS ? `<i class="f">${t}</i>` : t) : n ? `<i class="n">${t}</i>` : esc(t)))
const NOT_CALLED = new Set(['False', 'None', 'True'])
const paintPython = (src: string) => src.replace(/((?:\b[fFrR]{1,2})?(?:"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?))|(#[^\n]*)|([A-Za-z_]\w*)|(\d[\w.]*)|([^"'#A-Za-z_\d]+)/g, (t, s, c, w, n) => (s ? `<i class="s">${esc(t)}</i>` : c ? `<i class="c">${esc(t)}</i>` : w ? (NOT_CALLED.has(t) ? `<i class="n">${t}</i>` : PY.has(t) ? `<i class="k">${t}</i>` : PY_NAMES.has(t) || t in FUNCTIONS ? `<i class="f">${t}</i>` : t) : n ? `<i class="n">${t}</i>` : esc(t)))
const HEADER = '# My program\n'
const indentOf = (line: string) => /^ */.exec(line)![0].length

function Editor({ src, py, onChange, bad, onRun }: { src: string; py: boolean; onChange: (s: string) => void; bad?: number; onRun: () => void }) {
  const area = useRef<HTMLTextAreaElement>(null), html = useMemo(() => (py ? paintPython : paint)(src), [src, py]), leave = useRef(false), lines = src.split('\n').length
  /** Goes through the browser's own editing, so that Ctrl+Z takes it back. */
  const type = (text: string, from?: number, to?: number) => { const t = area.current!; t.focus(); if (from !== undefined) t.setSelectionRange(from, to ?? from); if (!(text ? document.execCommand('insertText', false, text) : document.execCommand('delete'))) { t.setRangeText(text, t.selectionStart, t.selectionEnd, 'end'); onChange(t.value) } }
  const key = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const t = e.currentTarget, at = t.selectionStart, start = t.value.lastIndexOf('\n', at - 1) + 1, line = t.value.slice(start, at)
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onRun(); return }
    if (py) { python(e, t, at, start, line); return }
    if (e.key !== 'Enter' || e.shiftKey || t.selectionStart !== t.selectionEnd) return
    e.preventDefault()
    // end and else move back to the line that they close
    const closes = /^\s+(end|else)\b/.test(line) && /^( *)/.exec(t.value.slice(0, Math.max(0, start - 1)).split('\n').pop()!)![1].length >= /^( *)/.exec(line)![1].length, indent = closes ? /^( *)/.exec(line)![1].slice(2) : /^( *)/.exec(line)![1], opens = /^\s*(for|while|repeat|function|else)\b/.test(line) || (/^\s*if\b/.test(line) && /(?:then\s*|^(?!.*\bthen\b).*)$/.test(line))
    if (closes) type(`${indent}${line.trimStart()}\n${indent}${opens ? '  ' : ''}`, start, at); else type(`\n${indent}${opens ? '  ' : ''}`)
  }
  /** Python has its blocks in the spaces, so the keys look after them. Esc and then Tab still leaves the editor. */
  const python = (e: KeyboardEvent, t: HTMLTextAreaElement, at: number, start: number, line: string) => {
    const to = t.selectionEnd
    if (e.key === 'Escape') { leave.current = true; return }
    const free = leave.current
    if (e.key !== 'Shift') leave.current = false
    if (e.key === 'Tab' && !free && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault()
      if (at === to && !e.shiftKey) { type(' '.repeat(4 - (line.length % 4))); return }
      const end = t.value.indexOf('\n', Math.max(at, to - 1)), stop = end < 0 ? t.value.length : end, old = t.value.slice(start, stop), text = old.split('\n').map(l => (e.shiftKey ? l.replace(/^ {1,4}/, '') : l && `    ${l}`)).join('\n')
      if (text !== old) { type(text, start, stop); if (at === to) { const p = Math.max(start, at + text.length - old.length); t.setSelectionRange(p, p) } else t.setSelectionRange(start, start + text.length) }
      return
    }
    if (at !== to) return
    if (e.key === 'Backspace' && line && !line.trim() && line.length % 4 === 0 && !e.ctrlKey && !e.metaKey) { e.preventDefault(); type('', at - 4, at); return }
    if (e.key !== 'Enter' || e.shiftKey) return
    e.preventDefault()
    const own = indentOf(line), code = line.replace(/#.*$/, '').trim(), last = t.value.slice(0, Math.max(0, start - 1)).split('\n').reverse().find(l => l.trim()) ?? ''
    // else and elif move back to the if that they belong to
    const back = own >= 4 && /^(?:else|elif\b.*):$/.test(code) && indentOf(last) === own && !/^\s*(?:if|elif|for|while)\b/.test(last), indent = back ? own - 4 : own
    const next = ' '.repeat(Math.max(0, code.endsWith(':') ? indent + 4 : /^(?:return|break|continue|pass)\b/.test(code) ? indent - 4 : indent))
    if (back) type(`${line.slice(4)}\n${next}`, start, at); else type(`\n${next}`)
  }
  const insert = (text: string) => { const t = area.current!, at = t.selectionEnd, start = t.value.lastIndexOf('\n', at - 1) + 1, end = t.value.indexOf('\n', at), stop = end < 0 ? t.value.length : end, line = t.value.slice(start, stop), pad = ' '.repeat(indentOf(line) + (py && line.replace(/#.*$/, '').trim().endsWith(':') ? 4 : 0)), body = text.replace(/\n/g, `\n${pad}`); if (line.trim()) type(`\n${pad}${body}`, stop); else type(`${pad}${body}`, start, stop) }
  return <><div className="row wrap insert" role="group" aria-label="Insert">{(py ? INSERT : EARLIER).map(([n, t]) => <button type="button" key={n} className="btn s" onClick={() => insert(t)}>{n}</button>)}</div>
    <div className="code"><div className="code-in" style={{ '--rows': Math.max(lines, 14) } as React.CSSProperties}><ol aria-hidden>{Array.from({ length: lines }, (_, i) => <li key={i} className={bad === i + 1 ? 'bad' : ''}>{i + 1}</li>)}</ol><div className="code-text"><pre aria-hidden dangerouslySetInnerHTML={{ __html: `${html}\n` }} />
      <textarea ref={area} aria-label="Program" value={src} onChange={e => onChange(e.target.value)} onKeyDown={key} spellCheck={false} autoCapitalize="off" autoComplete="off" wrap="off" /></div></div></div></>
}
export const Out = ({ p, plain }: { p: Part; plain: boolean }) => ('s' in p ? <span className={/ {2}/.test(p.s) ? 'fixed' : undefined}>{p.s}</span> : <span className="num">{p.about && '≈ '}{plain || /^-?[\d.]+$/.test(p.text) ? p.text.replace(/-/g, '−') : <Tex s={p.latex} />}</span>)

const inline = (s: string) => s.split(/(`[^`]+`|\*\*[^*]+\*\*)/).map((p, i) => (p[0] === '`' ? <code key={i}>{p.slice(1, -1)}</code> : p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : p))
/** The language guide: short lessons with code that can be put into a program. */
function Lessons({ onAdd, onNew }: { onAdd: ((code: string) => void) | null; onNew: (name: string, code: string) => void }) {
  return <div className="lessons"><p className="small dim">The language follows Python. Open a part to read it and try its code.</p>
    {LESSONS.map((l, i) => <details key={l.title} open={i === 0}><summary>{l.title}</summary><div className="stack">
      {l.text.map(t => <p key={t}>{inline(t)}</p>)}
      {l.rows && <table className="data"><tbody>{l.rows.map(([a, b]) => <tr key={a}><td><code>{a}</code></td><td>{inline(b)}</td></tr>)}</tbody></table>}
      {l.code && <><pre className="code" tabIndex={0} aria-label={`Code: ${l.title}`} dangerouslySetInnerHTML={{ __html: paintPython(l.code) }} />
        <div className="shows"><span className="small dim">{l.draws ? 'It draws' : 'It prints'}</span>{l.draws ? <p>{l.draws}</p> : <pre>{l.out!.join('\n')}</pre>}</div>
        <div className="row wrap"><button className="btn s" onClick={() => onNew(l.title, l.code!)}>Try it in a new program</button>{onAdd && <button className="btn quiet s" onClick={() => onAdd(l.code!)}>Add to this program</button>}</div></>}
    </div></details>)}</div>
}

/** The Programs page: a list of saved programs, an editor and what the program gives. */
export function Programs() {
  const list = useStore(s => s.programs), form = useStore(s => s.form), fill = useStore(s => s.fill), edit = useStore(s => s.edit), say = useStore(s => s.say), [run, setRun] = useState<{ r: Run; src: string } | null>(null), [busy, setBusy] = useState(false), [naming, setNaming] = useState<string | null>(null), [side, setSide] = useState<'out' | 'guide'>('out')
  // The first visit starts with an example, which is saved only when it is changed
  const now = list.find(p => p.name === form.prog) ?? list[0] ?? { ...SAMPLES[0], py: true }, src = now.src, marked = !!now.py, py = isPython(src, marked), asks = useMemo(() => asksIn(src, marked), [src, marked]), out = useRef<HTMLDivElement>(null)
  const free = (n: string) => { let t = n; for (let i = 2; list.some(p => p.name === t); i++) t = `${n} ${i}`; return t }
  const put = (p: { name: string; src: string }) => { const name = free(p.name); edit(d => ({ programs: [...d.programs, { name, src: p.src, py: true }] })); fill({ prog: name }); setRun(null) }
  // An earlier program that is emptied or replaced with Python code becomes a Python one
  const change = (text: string) => { const next = { name: now.name, src: text, ...(marked || isPython(text, false) ? { py: true } : {}) }; edit(d => ({ programs: d.programs.length ? d.programs.map(p => (p.name === now.name ? next : p)) : [next] }), `prog ${now.name}`) }
  const show = (to: 'out' | 'guide') => { setSide(to); if (innerWidth < 1100) requestAnimationFrame(() => out.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })) }
  const start = async () => {
    if (busy) return
    setBusy(true); setSide('out'); useStore.getState().set({ busy: 'Running' })
    try {
      const r = await compute({ t: 'program', src, py: marked, inputs: Object.fromEntries(asks.map(a => [a.name, form[`in ${now.name} ${a.name}`] ?? a.or])), scope: scopeOf() })
      setRun({ r, src })
      for (const v of r.saved) useStore.getState().define({ kind: 'definition', assign: { name: v.name, params: null, text: v.text } } as Result)
    } catch (e) { say(e instanceof Cancelled ? 'Stopped' : e instanceof Error ? e.message : String(e), !(e instanceof Cancelled)) } finally { setBusy(false); useStore.getState().set({ busy: null }); if (innerWidth < 1100) out.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }
  }
  const rename = () => { const name = naming?.trim(); setNaming(null); if (!name || name === now.name) return; if (list.some(p => p.name === name)) { say(`There is already a program called ${name}`, true); return } edit(d => ({ programs: d.programs.length ? d.programs.map(p => (p.name === now.name ? { ...p, name } : p)) : [{ ...now, name }] })); fill({ prog: name }) }
  useEffect(() => { setRun(null) }, [now.name])
  const r = run?.r, bad = r?.error && run!.src === src ? r.error.line : undefined
  return <div className="programs">
    <section className="card panel" aria-label="Program">
      <div className="panel-head">{naming !== null ? <input autoFocus className="field grow" aria-label="Name of the program" value={naming} onChange={e => setNaming(e.target.value)} onBlur={rename} onKeyDown={e => { if (e.key === 'Enter') rename(); if (e.key === 'Escape') setNaming(null) }} /> : <select className="field grow" aria-label="Saved programs" value={now.name} onChange={e => fill({ prog: e.target.value })}>{(list.length ? list : [now]).map(p => <option key={p.name}>{p.name}</option>)}</select>}
        <IconBtn small n="plus" label="New program" onClick={() => put({ name: 'My program', src: HEADER })} /><button className="btn quiet s" onClick={() => setNaming(now.name)}>Rename</button><IconBtn small n="download" label="Save the program as a text file" onClick={() => save(src, `${now.name.replace(/[^\w-]+/g, '-')}.txt`, 'text/plain')} /><IconBtn small n="trash" label="Delete this program" disabled={!list.length} onClick={() => { edit(d => ({ programs: d.programs.filter(p => p.name !== now.name) })); say('Program deleted. Undo brings it back.') }} /><GuideLink to="Programs" /></div>
      <div className="panel-body stack">
        {!py && <p className="small dim">This program uses the earlier style, which still works. New programs are written like Python.</p>}
        <Editor src={src} py={py} onChange={change} bad={bad} onRun={start} />
        <form className="stack" onSubmit={e => { e.preventDefault(); void start() }}>{!!asks.length && <div className="controls">{asks.map(a => <Field key={a.name} label={a.label} value={form[`in ${now.name} ${a.name}`] ?? a.or} onChange={v => fill({ [`in ${now.name} ${a.name}`]: v })} steps={/^-?\d+$/.test(a.or) ? [] : undefined} />)}</div>}
          <div className="row wrap"><button className="btn main-btn" disabled={busy}><Icon n="play" size={14} />{busy ? 'Running…' : 'Run'}</button><button type="button" className="btn" onClick={() => show('guide')}>Language guide</button><span className="small dim wide-only">Ctrl + Enter also runs it</span></div></form>
        <details className="more"><summary>Examples</summary><div className="jump">{SAMPLES.map(s => <button key={s.name} onClick={() => put(s)}><b>{s.name}</b><span>{s.about}</span></button>)}</div></details>
      </div>
    </section>
    <section className="card panel" aria-label={side === 'out' ? 'Output' : 'Language guide'} ref={out}>
      <div className="panel-head"><Seg label="Beside the program" value={side} onChange={setSide} options={[['out', 'Output'], ['guide', 'Language guide']]} /><span className="grow" />{side === 'out' && r && !!r.out.length && <IconBtn small n="copy" label="Copy the output" onClick={() => void navigator.clipboard.writeText(r.out.map(o => o.parts.map(p => ('s' in p ? p.s : p.text)).join(' ')).join('\n')).then(() => say('Copied'), () => say('The browser did not allow copying', true))} />}</div>
      {side === 'guide' ? <div className="panel-body"><Lessons onAdd={py ? code => { change(src.trim() ? `${src.trimEnd()}\n\n${code}` : code); say('Added at the end of the program') } : null} onNew={(name, code) => { put({ name, src: code }); say('Opened as a new program. Select Run to try it.'); if (innerWidth < 1100) out.current?.previousElementSibling?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }} /></div> : <div className="panel-body stack" aria-live="polite">
        {!r && <p className="empty">Press Run. What the program prints and draws appears here.</p>}
        {r && run!.src !== src && <p className="small dim">The program has changed since this run.</p>}
        {!!r?.out.length && <div className="output">{r.out.map((o, i) => <div key={i}>{o.parts.map((p, j) => <Out key={j} p={p} plain={r.out.length > 300} />)}{!o.parts.length && '\u00a0'}</div>)}</div>}
        {r?.error && <p className="bad" role="alert">Line {r.error.line}: {r.error.message}</p>}{r?.stopped && <p className="bad" role="alert">{r.stopped}</p>}
        {r && !r.error && !r.stopped && !r.out.length && !r.points.length && !r.plots.length && <p className="dim">The program ended without printing anything. Use print to show a value.</p>}
        {!!r?.saved.length && <p className="small dim">Saved in the calculator: {r.saved.map(v => v.name).join(', ')}</p>}
        {!!r?.points.length && <Scatter title="Points" points={r.points} xLabel="x" yLabel="y" />}
        {!!r?.plots.length && <button className="btn" style={{ justifySelf: 'start' }} onClick={() => showGraph({ items: r.plots, three: false })}><Icon n="graph" size={16} />Show {r.plots.length === 1 ? 'the graph' : `${r.plots.length} graphs`} in 2D Graph</button>}
      </div>}
    </section>
  </div>
}
