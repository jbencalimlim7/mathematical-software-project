import { Fragment, type ReactNode, useEffect, useMemo, useState } from 'react'
import { calcName, lists } from '../state/data'
import { calculate, copy, showGraph } from '../state/actions'
import { compute } from '../state/client'
import { scopeOf, useStore } from '../state/store'
import type { CellValue } from '../state/sheet'
import type { Result, Shown } from '../engine/evaluate'
import { FUNCTIONS } from '../engine/functions'
import { PHYSICAL } from '../engine/constants'
import { MODELS, type Model, type OneVar, type Regression, oneVar, regression } from '../engine/stats'
import { Field, IconBtn, KeyLabel, Seg, Tex } from './bits'
import { LOGS, ROOTS } from './keys'
import { insertion } from './lineHelp'
import { insert } from './Calculator'
import { Currency, Units } from './Convert'
import { Loans } from './Loans'
import { Arrows, Spin, stepKey } from './Spin'

export const TOOLS: { id: string; name: string; hint: string; view: () => ReactNode }[] = [
  { id: 'variables', name: 'Variables', hint: 'Stored values, functions and matrices', view: () => <Variables /> },
  { id: 'functions', name: 'Functions', hint: 'Everything the calculator knows', view: () => <Functions /> },
  { id: 'convert', name: 'Units', hint: 'Convert units: length, mass, temperature and more', view: () => <Units /> },
  { id: 'currency', name: 'Currency', hint: 'Convert money with recent exchange rates', view: () => <Currency /> },
  { id: 'loans', name: 'Loans and savings', hint: 'Payments, interest, time and goals', view: () => <Loans /> },
  { id: 'calc', name: 'CALC / SOLVE', hint: 'Put values in a formula, or solve it near a guess', view: () => <Calc /> },
  { id: 'equation', name: 'Equation', hint: 'Polynomials, systems and inequalities', view: () => <Equation /> },
  { id: 'table', name: 'Table', hint: 'Values of f(x) and g(x)', view: () => <Table /> },
  { id: 'statistics', name: 'Statistics', hint: 'One-variable statistics and regression', view: () => <Statistics /> },
  { id: 'distribution', name: 'Distribution', hint: 'Normal, binomial and Poisson', view: () => <Distribution /> },
  { id: 'base', name: 'Base-N', hint: 'Binary, octal, hexadecimal and logic', view: () => <Base /> },
  { id: 'vector', name: 'Vector', hint: 'Dot, cross, length and angle', view: () => <Vector /> },
  { id: 'constants', name: 'Constants', hint: 'Physical constants, CODATA 2022', view: () => <Constants /> },
  { id: 'sheet', name: 'Spreadsheet', hint: 'Cells with formulas', view: () => <Sheet /> },
  { id: 'ratio', name: 'Ratio', hint: 'a : b = c : d', view: () => <Ratio /> },
]
export function Tools({ id }: { id: string }) {
  const set = useStore(s => s.set), tool = TOOLS.find(t => t.id === id) ?? TOOLS[0]
  return <aside className="card panel" aria-label="Tools">
    <div className="tool-pick"><select className="field" aria-label="Tool" value={tool.id} onChange={e => set({ tool: e.target.value })}>{TOOLS.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select><p className="small dim">{tool.hint}</p></div>
    <div className="panel-body stack"><Fragment key={tool.id}>{tool.view()}</Fragment></div>
  </aside>
}

/** Evaluates text whenever it changes, or on request. */
type Live = { r?: Result; error?: string; busy?: boolean }
export function useEval(): [Live, (src: string) => void] {
  const [v, setV] = useState<Live>({})
  return [v, src => { setV(o => ({ ...o, busy: true })); compute({ t: 'eval', src, scope: scopeOf() }).then(r => setV({ r }), e => setV({ error: e.message })) }]
}
export function Out({ v, src, decimal }: { v: Live; src?: string; decimal?: boolean }) {
  if (v.busy && !v.r && !v.error) return <p className="dim" aria-busy>Calculating…</p>
  if (v.error) return <p className="bad" role="alert">{v.error}</p>
  if (!v.r) return null
  const r = v.r
  return <div className="result-box stack" style={{ gap: 6 }} aria-live="polite">
    <Tex s={(decimal && r.approx ? r.approx : r.main).latex} block />{r.approx && <span className="dim"><Tex s={decimal ? `= ${r.main.latex}` : `\\approx ${r.approx.latex}`} block /></span>}
    {r.notes.map(n => <p key={n} className="small dim">{n}</p>)}
    <div className="row"><span className={`tag ${r.status}`}>{r.status}</span><span className="spring" />{src && <button className="btn quiet s" onClick={() => calculate(src)}>Add to history</button>}<IconBtn small n="copy" label="Copy" onClick={() => copy(r.main.text)} /></div>
  </div>
}

function Variables() {
  const s = useStore(), [name, setName] = useState(''), [value, setValue] = useState('')
  const drop = (kind: 'vars' | 'fns' | 'mats', k: string) => s.edit(d => ({ [kind]: Object.fromEntries(Object.entries(d[kind]).filter(([n]) => n !== k)) }))
  const add = async () => { if (name.trim() && value.trim() && await calculate(`${name.trim()} := ${value}`)) { setName(''); setValue('') } }
  const none = !Object.keys(s.vars).length && !Object.keys(s.fns).length && !Object.keys(s.mats).length
  return <>
    <p className="small dim">Store with <b>a := 5</b> or <b>f(x) := x²</b>. Every workspace uses the same names.</p>
    <form className="row" onSubmit={e => { e.preventDefault(); void add() }} style={{ alignItems: 'end' }}><div style={{ width: 84 }}><Field label="Name" value={name} onChange={setName} placeholder="a" /></div><div className="grow"><Field label="Value" value={value} onChange={setValue} placeholder="sqrt(2)" /></div><button className="btn">Store</button></form>
    {none && <p className="empty">Nothing is stored yet.</p>}
    <div>
      <Var k="Ans" v={s.ans} />
      {Object.entries(s.vars).map(([k, v]) => <Var key={k} k={k} v={v} drop={() => drop('vars', k)} />)}
      {Object.entries(s.fns).map(([k, f]) => <div className="list-row" key={k}><button className="grow entry-in num" onClick={() => insert(`${k}\\left(#0\\right)`)}><b>{k}({f.params.join(', ')})</b> = {f.body}</button>{f.params.length < 3 && <button className="btn quiet s" onClick={() => showGraph({ items: [f.params[0] === 'x' && f.params.length === 1 ? `y = ${k}(x)` : `${k}(${f.params.join(', ')}) = ${f.body}`], three: f.params.length === 2 })}>Graph</button>}<IconBtn small n="x" label={`Delete ${k}`} onClick={() => drop('fns', k)} /></div>)}
      {Object.entries(lists(s.data)).filter(([k]) => !(k in s.vars) && !(k in s.fns) && !(k in s.mats)).map(([k, v]) => <div className="list-row" key={`data ${k}`}><button className="grow entry-in" onClick={() => insert(`\\mathrm{${k}}`)}><b>{k}</b> <span className="dim">data, {v.split(',').length} values</span></button><button className="btn quiet s" onClick={() => { s.fill({ tab: 'describe', col: s.data.find(c => calcName(c.name) === k)!.name }); s.set({ workspace: 'stats' }) }}>Open</button></div>)}
      {Object.entries(s.mats).map(([k, m]) => <div className="list-row" key={k}><button className="grow entry-in" onClick={() => insert(k)}><b>{k}</b> <span className="dim">{m.length} × {m[0].length} matrix</span></button><button className="btn quiet s" onClick={() => s.set({ workspace: 'matrix', matrix: k })}>Open</button><IconBtn small n="x" label={`Delete ${k}`} onClick={() => drop('mats', k)} /></div>)}
    </div>
  </>
}
const Var = ({ k, v, drop }: { k: string; v: string; drop?: () => void }) => <div className="list-row"><button className="grow entry-in num" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={`Insert ${k}`} onClick={() => insert(k.length > 1 ? `\\mathrm{${k}}` : k)}><b>{k}</b> = {v.replace(/approx\(([^()]*)\)/g, '$1')}</button>{drop && <IconBtn small n="x" label={`Delete ${k}`} onClick={drop} />}</div>

/** The groups, with what is used most on top. */
const ORDER = ['Algebra', 'Trigonometry', 'Powers and logs', 'Rounding', 'Calculus', 'Lists', 'Units', 'Statistics', 'Probability', 'Integers', 'Matrix', 'Vector', 'Geometry', 'Money', 'Complex', 'Hyperbolic', 'Transforms', 'Signals', 'Special', 'Logic', 'Conversion'] as const
function Functions() {
  const [q, setQ] = useState(''), w = q.trim().toLowerCase(), [open, setOpen] = useState<string | null>(null)
  const groups = useMemo(() => {
    const m = new Map<string, { n: string; label: string; eg?: string; doc: string; tex: string }[]>()
    for (const g of ORDER) m.set(g, [])
    for (const [n, f] of Object.entries(FUNCTIONS)) {
      if (n === 'approx' || n === 'cis') continue
      const own = n === 'log' ? LOGS : ROOTS[n] ? [ROOTS[n]] : null, rows = own ? own.map(([[label, tex, name], eg, doc]) => ({ n: name, label, eg, doc, tex })) : [{ n, label: n, eg: f.eg, doc: f.doc, tex: insertion(n) }]
      for (const r of rows) if (`${n} ${r.n} ${r.eg ?? ''} ${r.doc} ${f.cat}`.toLowerCase().includes(w)) m.set(f.cat, [...(m.get(f.cat) ?? []), r])
    }
    if ('unit km underscore quantity'.includes(w)) m.get('Units')!.unshift({ n: '5 km', label: '5_km', eg: '5_km + 300_m', doc: 'A number with a unit: write an underscore before the unit', tex: '#@_{#?}' })
    return [...m].filter(([, l]) => l.length)
  }, [w])
  return <><Field label="Search" value={q} onChange={setQ} placeholder="logarithm, prime, normal…" />
    {groups.map(([g, l]) => { const shown = !!w || open === g; return <section key={g} className="fn-group">
      <h3><button type="button" className="fn-head" aria-expanded={shown} disabled={!!w} onClick={() => setOpen(open === g ? null : g)}><span>{g}</span><span className="small dim">{l.length}</span></button></h3>
      {shown && l.map(r => <div key={r.n} className="fn-row"><button type="button" className="pick" onClick={() => insert(r.tex)}><span><b><KeyLabel s={r.label} /></b>{r.eg && <span className="dim small num">  {r.eg}</span>}</span><span className="small dim">{r.doc}</span></button>{r.eg && <button type="button" className="btn quiet s" aria-label={`Try ${r.eg}`} onClick={() => calculate(r.eg!)}>Try</button>}</div>)}
    </section> })}
    {!groups.length && <p className="empty">No function matches “{q}”.</p>}</>
}
function Calc() {
  const [f, setF] = useState('x^2 + 3x - k'), [free, setFree] = useState<string[]>([]), [vals, setVals] = useState<Record<string, string>>({}), [target, setTarget] = useState('x'), [v, run] = useEval(), [err, setErr] = useState('')
  useEffect(() => { const t = setTimeout(() => compute({ t: 'eval', src: f, scope: scopeOf() }, 'preview', 2500).then(r => { setFree(r.free); setErr('') }, e => { if (e.message) setErr(e.message) }), 250); return () => clearTimeout(t) }, [f])
  const defs = (skip?: string) => { let e = f; for (const n of free) if (n !== skip && vals[n]?.trim()) e = e.replace(new RegExp(`(?<![A-Za-z])${n}(?![A-Za-z(])`, 'g'), `(${vals[n]})`); return e }
  const solveFor = free.includes(target) ? target : free[0]
  return <><Field label="Formula or equation" value={f} onChange={setF} />{err && <p className="bad small">{err}</p>}
    <div className="gopts" style={{ border: 0, margin: 0, padding: 0 }}>{free.map(n => <Field key={n} label={n} value={vals[n] ?? ''} onChange={x => setVals({ ...vals, [n]: x })} placeholder="value" />)}</div>
    <div className="row wrap"><button className="btn main-btn" onClick={() => run(defs())}>CALC</button>{!!free.length && <><button className="btn" onClick={() => { const e = defs(solveFor); run(`nsolve(${/[=]/.test(e) ? e : `${e} = 0`}, ${solveFor}, ${vals[solveFor]?.trim() || '1'})`) }}>SOLVE for</button><select className="field" style={{ width: 70 }} aria-label="Solve for" value={solveFor} onChange={e => setTarget(e.target.value)}>{free.map(n => <option key={n}>{n}</option>)}</select></>}</div>
    <p className="small dim">SOLVE uses Newton's method and starts from the value you gave for that letter.</p><Out v={v} /></>
}
function Equation() {
  const [mode, setMode] = useState<'poly' | 'system' | 'ineq'>('poly'), [n, setN] = useState(2), [c, setC] = useState<Record<string, string>>({}), [op, setOp] = useState('>'), [v, run] = useEval()
  const g = (k: string) => c[k]?.trim() || '0', cell = (k: string, label: string) => { const put = (v: string) => setC({ ...c, [k]: v }); return <Spin value={c[k] ?? ''} onChange={put} tight={n > 2}><input className="field num" aria-label={label} value={c[k] ?? ''} placeholder="0" onChange={e => put(e.target.value)} onKeyDown={e => stepKey(e, put)} /></Spin> }, names = ['x', 'y', 'z', 't'].slice(0, n)
  const poly = Array.from({ length: n + 1 }, (_, i) => `(${g(`p${n - i}`)})*x^${n - i}`).join(' + ')
  const go = () => run(mode === 'system' ? `solve({${names.map((_, i) => `${names.map((x, j) => `(${g(`${i},${j}`)})*${x}`).join(' + ')} = ${g(`${i},b`)}`).join(', ')}}, {${names.join(', ')}})` : `solve(${poly} ${mode === 'poly' ? '=' : op} 0, x)`)
  return <><Seg label="Kind" value={mode} onChange={m => { setMode(m); setN(2) }} options={[['poly', 'Polynomial'], ['system', 'System'], ['ineq', 'Inequality']]} />
    <label className="lab">{mode === 'system' ? 'Unknowns' : 'Degree'}<select className="field" value={n} onChange={e => setN(+e.target.value)}>{[2, 3, 4].map(k => <option key={k}>{k}</option>)}</select></label>
    {mode === 'system' ? <div className="stack" style={{ gap: 6 }}>{names.map((_, i) => <div key={i} style={{ display: 'grid', gridTemplateColumns: `repeat(${n}, 1fr auto) 1fr`, gap: 5, alignItems: 'center' }}>{names.map((x, j) => <Fragment key={x}>{cell(`${i},${j}`, `Equation ${i + 1}, coefficient of ${x}`)}<span className="small">{x} {j < n - 1 ? '+' : '='}</span></Fragment>)}{cell(`${i},b`, `Equation ${i + 1}, right side`)}</div>)}</div>
      : <div style={{ display: 'grid', gridTemplateColumns: `repeat(${n + 1}, 1fr)`, gap: 6 }}>{Array.from({ length: n + 1 }, (_, i) => <label className="lab" key={i}><Tex s={n - i > 1 ? `x^${n - i}` : n - i ? 'x' : '1'} />{cell(`p${n - i}`, `Coefficient of x to the ${n - i}`)}</label>)}</div>}
    <div className="row">{mode === 'ineq' && <select className="field" aria-label="Relation" style={{ width: 90 }} value={op} onChange={e => setOp(e.target.value)}><option value=">">&gt; 0</option><option value=">=">≥ 0</option><option value="<">&lt; 0</option><option value="<=">≤ 0</option></select>}<button className="btn main-btn" onClick={go}>Solve</button>{mode === 'poly' && <button className="btn" onClick={() => showGraph({ items: [`y = ${poly}`], three: false })}>Graph</button>}</div>
    <p className="small dim">For any other equation, with the working shown, use the <a href="#cas">Computer Algebra System</a>.</p><Out v={v} /></>
}
type Row = ({ main: Shown; approx: Shown; error?: undefined } | { error: string })[]
function Table() {
  const [f, setF] = useState('x^2'), [g, setG] = useState(''), [a, setA] = useState('-3'), [b, setB] = useState('3'), [h, setH] = useState('1'), [rows, setRows] = useState<{ xs: string[]; cols: Row[]; names: string[] } | null>(null), [err, setErr] = useState(''), exact = !useStore(s => s.decimalFirst)
  const go = async () => {
    try {
      setErr('')
      const s = scopeOf(), [p, q, r] = await Promise.all([a, b, h].map(async t => { const v = await compute({ t: 'eval', src: t, scope: { ...s, settings: { ...s.settings, notation: 'norm', digits: 15 } } }); return Number((v.approx ?? v.main).text) }))
      const n = Math.floor((q - p) / r + 1e-9) + 1
      if (!(r > 0) || !(n > 0)) throw new Error('The step must be positive, and the end must be after the start')
      if (n > 500) throw new Error(`That is ${n} rows. The limit is 500.`)
      const xs = Array.from({ length: n }, (_, i) => `(${a}) + ${i}*(${h})`), names = [f, g].filter(t => t.trim()), cols = await compute({ t: 'table', fns: ['x', ...names], variable: 'x', xs, scope: s })
      setRows({ xs, cols, names })
    } catch (e) { setErr((e as Error).message); setRows(null) }
  }
  return <><Field label="f(x)" value={f} onChange={setF} onEnter={go} /><Field label="g(x), optional" value={g} onChange={setG} onEnter={go} />
    <div className="row"><Field label="Start" value={a} onChange={setA} onEnter={go} steps={[]} /><Field label="End" value={b} onChange={setB} onEnter={go} steps={[]} /><Field label="Step" value={h} onChange={setH} onEnter={go} steps={[]} /></div>
    <div className="row"><button className="btn main-btn" onClick={go}>Make table</button><button className="btn" onClick={() => showGraph({ items: [f, g].filter(t => t.trim()).map(t => `y = ${t}`), three: false })}>Graph</button>{rows && <button className="btn quiet" onClick={() => copy([['x', ...rows.names].join('\t'), ...rows.xs.map((_, i) => rows.cols.map(c => c[i].error ?? (c[i] as { approx: Shown }).approx.text).join('\t'))].join('\n'))}>Copy</button>}</div>
    {err && <p className="bad" role="alert">{err}</p>}
    {rows && <div className="scroll-x"><table className="data"><thead><tr><th>x</th>{rows.names.map((n, i) => <th key={i}>{'fg'[i]}(x)</th>)}</tr></thead><tbody>{rows.xs.map((_, i) => <tr key={i}>{rows.cols.map((c, j) => { const v = c[i]; return <td key={j}>{v.error !== undefined ? <span className="bad small" title={v.error}>undefined</span> : <Tex s={(exact ? v.main : v.approx).latex} />}</td> })}</tr>)}</tbody></table></div>}</>
}
const g12 = (x: number) => (Number.isFinite(x) ? Number(x.toPrecision(10)).toString() : 'not defined')
const parseNums = (t: string) => t.split(/[\s,;]+/).filter(Boolean).map(x => { const v = Number(x); if (!Number.isFinite(v)) throw new Error(`"${x}" is not a number`); return v })
function Statistics() {
  const [xs, setX] = useState('1 2 3 4 5'), [ys, setY] = useState('2.1 3.9 6.2 7.8 10.1'), [mode, setMode] = useState<'one' | 'two'>('one'), [fr, setFr] = useState(''), [model, setModel] = useState<Model>('linear'), [at, setAt] = useState('6')
  let err = '', one: OneVar | null = null, two: OneVar | null = null, reg: Regression | null = null, X: number[] = [], Y: number[] = []
  try {
    X = parseNums(xs)
    if (mode === 'one') { const w = parseNums(fr); if (w.length && w.length !== X.length) throw new Error(`There are ${X.length} values but ${w.length} frequencies`); one = oneVar(X, w.length ? w : undefined) }
    else { Y = parseNums(ys); if (X.length !== Y.length) throw new Error(`There are ${X.length} x values but ${Y.length} y values`); one = oneVar(X); two = oneVar(Y); reg = regression(model, X, Y) }
  } catch (e) { err = (e as Error).message }
  const show = (o: OneVar, v: string): [string, string][] => [['n', g12(o.n)], [`\\bar ${v}`, g12(o.mean)], [`\\textstyle\\sum ${v}`, g12(o.sum)], [`\\textstyle\\sum ${v}^2`, g12(o.sum2)], [`\\sigma_${v}`, g12(o.sigma)], [`s_${v}`, g12(o.s)], [`\\sigma_${v}^2`, g12(o.sigma2)], [`s_${v}^2`, g12(o.s2)], ['\\min', g12(o.min)], ['Q_1', g12(o.q1)], ['\\text{median}', g12(o.median)], ['Q_3', g12(o.q3)], ['\\max', g12(o.max)], ['\\text{mode}', o.mode.length > 5 ? 'none' : o.mode.map(g12).join(', ')]]
  const cells = (l: [string, string][]) => <div className="stats num">{l.map(([k, v]) => <div key={k}><span><Tex s={k} /></span>{v}</div>)}</div>
  const area = (label: string, v: string, f: (t: string) => void) => <label className="lab">{label}<textarea className="field num" rows={2} value={v} onChange={e => f(e.target.value)} spellCheck={false} /></label>
  return <><Seg label="Kind of statistics" value={mode} onChange={setMode} options={[['one', 'One variable'], ['two', 'Regression']]} />
    {area('x values, separated by spaces or commas', xs, setX)}{mode === 'one' ? area('Frequencies, optional', fr, setFr) : area('y values', ys, setY)}
    {mode === 'two' && <label className="lab">Model<select className="field" value={model} onChange={e => setModel(e.target.value as Model)}>{Object.entries(MODELS).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}</select></label>}
    {err && <p className="bad" role="alert">{err}</p>}
    {reg && <div className="result-box stack"><Tex s={MODELS[model].tex} />{cells([['a', g12(reg.a)], ['b', g12(reg.b)], ...(reg.c !== undefined ? [['c', g12(reg.c)] as [string, string]] : []), ...(reg.d !== undefined ? [['d', g12(reg.d)] as [string, string]] : []), ...(reg.r !== null ? [['r', g12(reg.r)] as [string, string]] : []), ['R^2', g12(reg.r2)]])}
      <div className="row"><div style={{ width: 100 }}><Field label="Predict at x" value={at} onChange={setAt} steps={[]} /></div><span style={{ alignSelf: 'end', paddingBottom: 6 }} className="num">ŷ = {at.trim() && Number.isFinite(+at) ? g12(reg.predict(+at)) : '—'}</span></div>
      <button className="btn" onClick={() => showGraph({ items: [`{${X.map((x, i) => `(${x}, ${Y[i]})`).join(', ')}}`, `y = ${reg!.text}`], three: false }, frame(X, Y))}>Graph data and curve</button></div>}
    {one && cells(show(one, 'x'))}{mode === 'two' && two && cells(show(two, 'y'))}
    <p className="small dim">Quartiles are medians of the two halves, as on the fx-991. Results are double precision.</p></>
}
const frame = (X: number[], Y: number[]) => { const p = (v: number[]) => { const a = Math.min(...v, 0), b = Math.max(...v), m = (b - a || 2) * 0.12; return [a - m, b + m] }; return { view: [...p(X), ...p(Y)] as [number, number, number, number], opts: { ...useStore.getState().opts, square: false } } }
const DISTS: Record<string, { name: string; args: [string, string][]; f: (a: string[]) => string; tex: string }> = {
  npd: { name: 'Normal density', args: [['x', '0'], ['Mean μ', '0'], ['Std. dev. σ', '1']], f: a => `normpdf(${a})`, tex: 'f(x)' }, ncd: { name: 'Normal, between two values', args: [['Lower', '-1.96'], ['Upper', '1.96'], ['Mean μ', '0'], ['Std. dev. σ', '1']], f: a => `normcdf(${a})`, tex: 'P(a<X<b)' },
  inv: { name: 'Inverse normal', args: [['Left area', '0.975'], ['Mean μ', '0'], ['Std. dev. σ', '1']], f: a => `invnorm(${a})`, tex: 'x' }, bpd: { name: 'Binomial, exactly k', args: [['k', '3'], ['Trials n', '10'], ['Probability p', '0.5']], f: a => `binompdf(${a})`, tex: 'P(X=k)' },
  bcd: { name: 'Binomial, at most k', args: [['k', '3'], ['Trials n', '10'], ['Probability p', '0.5']], f: a => `binomcdf(${a})`, tex: 'P(X\\le k)' }, ppd: { name: 'Poisson, exactly k', args: [['k', '2'], ['Mean λ', '3']], f: a => `poissonpdf(${a})`, tex: 'P(X=k)' }, pcd: { name: 'Poisson, at most k', args: [['k', '2'], ['Mean λ', '3']], f: a => `poissoncdf(${a})`, tex: 'P(X\\le k)' },
}
function Distribution() {
  const [k, setK] = useState('ncd'), d = DISTS[k], [a, setA] = useState<Record<string, string>>({}), [v, run] = useEval(), vals = d.args.map(([n, z]) => a[k + n] ?? z), src = d.f(vals)
  const go = () => run(src)
  return <><label className="lab">Distribution<select className="field" value={k} onChange={e => setK(e.target.value)}>{Object.entries(DISTS).map(([i, x]) => <option key={i} value={i}>{x.name}</option>)}</select></label>
    <div className="gopts" style={{ border: 0, margin: 0, padding: 0 }}>{d.args.map(([n, z], i) => <Field key={n} label={n} steps={/^(k|Trials)/.test(n) ? [0] : /^-?\d+$/.test(z) ? [] : undefined} value={vals[i]} onChange={x => setA({ ...a, [k + n]: x })} onEnter={go} />)}</div>
    <div className="row"><button className="btn main-btn" onClick={go}>Calculate</button><Tex s={d.tex} /></div><Out v={v} src={src} decimal /></>
}
function Base() {
  const [n, setN] = useState(181), [b, setB] = useState('0x0F'), [op, setOp] = useState('and'), [v, run] = useEval(), u = n >>> 0
  const read = (t: string, base: number) => { const c = t.replace(/\s/g, '').toLowerCase(), neg = c[0] === '-'; if (!c || c === '-') return setN(0); let x = 0; for (const ch of neg ? c.slice(1) : c) { const d = parseInt(ch, 36); if (!(d < base)) return; x = x * base + d } if (x <= 0xffffffff) setN((neg ? -x : x) | 0) }
  return <><p className="small dim">32-bit two's complement, from −2147483648 to 2147483647.</p>
    <Field label="Decimal" value={String(n)} onChange={t => read(t, 10)} steps={[-2147483648, 2147483647]} /><Field label="Hexadecimal" value={u.toString(16).toUpperCase()} onChange={t => read(t, 16)} /><Field label="Octal" value={u.toString(8)} onChange={t => read(t, 8)} /><Field label="Binary" value={u.toString(2)} onChange={t => read(t, 2)} />
    <div className="lab small dim">Bits, highest first<div className="bits">{Array.from({ length: 32 }, (_, i) => 31 - i).map(i => <button key={i} aria-label={`Bit ${i}`} aria-pressed={!!((u >>> i) & 1)} onClick={() => setN(n ^ (1 << i))}>{(u >>> i) & 1}</button>)}</div></div>
    <div className="row" style={{ alignItems: 'end' }}><label className="lab" style={{ width: 92 }}>Operation<select className="field" value={op} onChange={e => setOp(e.target.value)}>{['and', 'or', 'xor', 'xnor', '+', '-', '*'].map(o => <option key={o}>{o}</option>)}</select></label><div className="grow"><Field label="With (0x, 0o, 0b or decimal)" value={b} onChange={setB} /></div><button className="btn main-btn" onClick={() => run(`(${n}) ${op} (${b})`)}>=</button></div>
    <div className="row"><button className="btn s" onClick={() => setN(~n)}>NOT</button><button className="btn s" onClick={() => setN(-n | 0)}>NEG</button></div><Out v={v} />
    {v.r && <div className="row wrap">{v.r.forms.filter(f => /Hex|Bin|Oct/.test(f.label)).map(f => <Tex key={f.label} s={f.latex} />)}</div>}</>
}
function Vector() {
  const [a, setA] = useState('3, 4, 0'), [b, setB] = useState('1, 2, 2'), [k, setK] = useState(''), [v, run] = useEval()
  const ops: [string, string][] = [['A · B', 'dot(A, B)'], ['A × B', 'cross(A, B)'], ['|A|', 'norm(A)'], ['|B|', 'norm(B)'], ['Angle', 'angle(A, B)'], ['Unit A', 'unit(A)'], ['A + B', 'A + B'], ['A − B', 'A - B'], ['Projection of A on B', 'dot(A, B)/dot(B, B)*B']]
  const src = k.replace(/\b([AB])\b/g, (_, n) => `[${n === 'A' ? a : b}]`)
  return <><Field label="Vector A" value={a} onChange={setA} /><Field label="Vector B" value={b} onChange={setB} /><div className="row wrap">{ops.map(([l, s]) => <button key={l} className="btn s" aria-pressed={k === s} onClick={() => { setK(s); run(s.replace(/\b([AB])\b/g, (_, n) => `[${n === 'A' ? a : b}]`)) }}>{l}</button>)}</div><Out v={v} src={src} /></>
}
function Constants() {
  const [q, setQ] = useState(''), hit = PHYSICAL.filter(c => `${c.label} ${c.id} ${c.group}`.toLowerCase().includes(q.toLowerCase()))
  return <><Field label="Search" value={q} onChange={setQ} placeholder="electron, Planck…" /><p className="small dim">CODATA 2022 values. Select one to insert it. Its name also works anywhere, such as <b>c_0</b>. Digits in brackets are the uncertainty.</p>
    {[...new Set(hit.map(c => c.group))].map(g => <section key={g}><h3>{g}</h3>{hit.filter(c => c.group === g).map(c => <button key={c.id} className="pick" onClick={() => insert(`\\mathrm{${c.id}}`)}><span><Tex s={c.tex} /> <span className="dim">{c.label}</span></span><span className="small num">{c.value.replace(/e(.*)/, '')}{c.u && `(${c.u})`}{/e/.test(c.value) && <> × 10<sup>{c.value.split('e')[1]}</sup></>} {c.unit}<span className="dim">  {c.id}</span></span></button>)}</section>)}{!hit.length && <p className="empty">No constant matches.</p>}</>
}
function Sheet() {
  const [cells, setCells] = useState<Record<string, string>>(() => { try { return JSON.parse(localStorage.getItem('masapp-sheet') ?? '') } catch { return { A1: '1', A2: '2', A3: '3', B1: '=A1^2', B2: '=A2^2', B3: '=A3^2', B4: '=sum(B1:B3)' } } }), [vals, setVals] = useState<Record<string, CellValue>>({}), [on, setOn] = useState(''), settings = useStore(s => s.settings)
  useEffect(() => { try { localStorage.setItem('masapp-sheet', JSON.stringify(cells)) } catch { /* private mode */ } compute({ t: 'sheet', cells, scope: scopeOf() }).then(setVals, () => {}) }, [cells, settings])
  const cols = [...'ABCDEFGH'], fill = (id: string) => { const m = /([A-H])(\d+)/.exec(id)!, src = cells[id] ?? ''; setCells(c => { const o = { ...c }; for (let r = +m[2] + 1; r <= 20; r++) { if (!Object.keys(c).some(k => k !== id && k.endsWith(String(r)) && k.length === String(r).length + 1 && c[k] && k[0] < m[1])) break; o[m[1] + r] = src.replace(/(\$?)([A-H])(\$?)(\d+)/g, (_, a, l, d, n) => `${a}${l}${d}${d ? n : +n + r - +m[2]}`); } return o }) }
  return <><p className="small dim">Formulas start with =, such as =A1^2 or =mean(A1:A5). Calculator variables and functions work too.</p>
    <div className="row"><b className="num" style={{ minWidth: 28 }}>{on || '–'}</b><input className="field num" aria-label="Contents of the selected cell" value={cells[on] ?? ''} disabled={!on} onChange={e => setCells({ ...cells, [on]: e.target.value })} /><button className="btn s" disabled={!on || !cells[on]} title="Copy this formula down beside the filled rows on its left" onClick={() => fill(on)}>Fill down</button></div>
    {vals[on]?.error && <p className="bad small" role="alert">{vals[on].error}</p>}
    <div className="sheet"><table><thead><tr><th />{cols.map(c => <th key={c} scope="col">{c}</th>)}</tr></thead><tbody>{Array.from({ length: 20 }, (_, r) => <tr key={r}><th scope="row">{r + 1}</th>{cols.map(c => { const id = c + (r + 1), v = vals[id]; return <td key={c} className="spin"><input aria-label={id} id={`cell-${id}`} className={v?.error ? 'bad' : ''} value={on === id ? cells[id] ?? '' : v?.error ? 'Error' : v?.text ?? cells[id] ?? ''} onFocus={() => setOn(id)} onChange={e => setCells({ ...cells, [id]: e.target.value })} onKeyDown={e => { const d = e.key === 'Enter' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (d) { e.preventDefault(); document.getElementById(`cell-${c}${r + 1 + d}`)?.focus() } }} />{on === id && <Arrows value={cells[id] ?? ''} onChange={t => setCells({ ...cells, [id]: t })} />}</td> })}</tr>)}</tbody></table></div>
    <button className="btn quiet s" style={{ justifySelf: 'start' }} onClick={() => setCells({})}>Clear sheet</button></>
}
function Ratio() {
  const [p, setP] = useState<Record<string, string>>({ a: '2', b: '3', c: '8', d: '' }), [v, run] = useEval(), empty = ['a', 'b', 'c', 'd'].filter(k => !p[k].trim()), k = empty[0]
  const f: Record<string, string> = { a: `(${p.b})*(${p.c})/(${p.d})`, b: `(${p.a})*(${p.d})/(${p.c})`, c: `(${p.a})*(${p.d})/(${p.b})`, d: `(${p.b})*(${p.c})/(${p.a})` }
  const box = (n: string) => <Field label={n} value={p[n]} onChange={x => setP({ ...p, [n]: x })} placeholder="?" steps={[]} tight />
  return <><p className="small dim">Fill in three values of a : b = c : d and leave the unknown one empty.</p><div className="row" style={{ alignItems: 'end' }}>{box('a')}<b style={{ paddingBottom: 6 }}>:</b>{box('b')}<b style={{ paddingBottom: 6 }}>=</b>{box('c')}<b style={{ paddingBottom: 6 }}>:</b>{box('d')}</div>
    <button className="btn main-btn" style={{ justifySelf: 'start' }} disabled={empty.length !== 1} onClick={() => run(f[k])}>{empty.length === 1 ? `Find ${k}` : 'Leave one value empty'}</button><Out v={v} /></>
}
