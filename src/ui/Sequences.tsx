import { useEffect, useMemo, useState } from 'react'
import { compileReal } from '../engine/compile'
import { MathError } from '../engine/errors'
import { emptyScope, prepare } from '../engine/evaluate'
import { fixedPoints, type Letter, MAX_TERMS, pattern, type Term } from '../engine/sequence'
import { compute } from '../state/client'
import { copy, showGraph } from '../state/actions'
import { useStore } from '../state/store'
import type { SequenceOut } from '../workers/engine'
import { Seg, Tex } from './bits'
import { Chart, fmt } from './charts'
import { attempt, Bad, need, Num, useForm, useScope, useText } from './form'

const SAMPLES: { name: string; a: string; a0?: string; b?: string; b0?: string; first?: string; count?: string; view?: View }[] = [
  { name: 'Fibonacci', a: 'a(n-1) + a(n-2)', a0: '1, 1', count: '12' }, { name: 'Compound growth', a: '1.05 a(n-1)', a0: '1000', first: '0', count: '21' }, { name: 'Harmonic', a: '1/n', count: '20' }, { name: 'Newton for √2', a: '(a(n-1) + 2/a(n-1))/2', a0: '1', count: '8', view: 'web' },
  { name: 'Logistic map', a: '3.2 a(n-1) (1 - a(n-1))', a0: '0.1', first: '0', count: '60', view: 'web' }, { name: 'Chaos', a: '3.9 a(n-1) (1 - a(n-1))', a0: '0.1', first: '0', count: '100', view: 'web' },
  { name: 'Foxes and rabbits', a: '1.05 a(n-1) - 0.001 a(n-1) b(n-1)', a0: '200', b: '0.97 b(n-1) + 0.0002 a(n-1) b(n-1)', b0: '50', first: '0', count: '400', view: 'pair' },
]
type View = 'time' | 'web' | 'pair'
const span = (v: number[]): [number, number] => { const a = Math.min(...v), b = Math.max(...v), m = (b - a || Math.abs(a) || 1) * 0.08; return [a - m, b + m] }
const TINT: Record<Letter, string> = { a: 'var(--c1)', b: 'var(--c2)' }

/** Sequences by a formula in n or by the terms before, with a graph over n, a cobweb and one sequence against the other. */
export function Sequences() {
  const scope = useScope(), fill = useStore(s => s.fill), text = { a: useText('seq.a', 'a(n-1) + a(n-2)'), a0: useText('seq.a0', '1, 1'), b: useText('seq.b', ''), b0: useText('seq.b0', '') }, first = useText('seq.first', '1'), count = useText('seq.count', '12'), [view0, setView] = useForm<View>('seq.view', 'time')
  const [r, setR] = useState<{ v?: SequenceOut; error?: string }>({}), size = attempt(() => [need(first, 'the first n', scope), need(count, 'the number of terms', scope)])
  useEffect(() => {
    if (!size.v) return
    let on = true
    const t = setTimeout(() => compute({ t: 'sequence', rules: { a: text.a, b: text.b }, starts: { a: text.a0, b: text.b0 }, first: size.v![0], count: size.v![1], scope }, 'graph', 10000).then(v => on && setR({ v }), e => on && setR({ error: e.message || 'Stopped' })), 250)
    return () => { on = false; clearTimeout(t) }
  }, [text.a, text.a0, text.b, text.b0, first, count, scope])
  const error = size.error ?? r.error, v = error ? undefined : r.v, both = !!v?.terms.b.length, views: [View, string][] = [['time', 'Terms over n'], ...(v?.map ? [['web', 'Cobweb'] as [View, string]] : []), ...(both ? [['pair', 'b against a'] as [View, string]] : [])], view = views.some(q => q[0] === view0) ? view0 : 'time'
  const box = (label: string, k: string, value: string, hint: string) => <label className="lab">{label}<input className="field num" value={value} placeholder={hint} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={e => fill({ [`seq.${k}`]: e.target.value })} /></label>
  const letters = v ? (both ? ['a', 'b'] as const : ['a'] as const) : [], says = v ? letters.map(l => [l, pattern(v.terms[l])] as const).filter(q => q[1]) : []
  const draw = () => {
    if (!v) return
    const n = (x: number) => String(Number(x.toPrecision(12))).replace('e+', 'e'), lists = letters.map(l => v.terms[l].slice(0, 400)), all = lists.flat()
    showGraph({ three: false, items: lists.map(t => `{${t.map(q => `(${q.n}, ${n(q.v)})`).join(', ')}}`) }, { view: [...span(all.map(q => q.n)), ...span([0, ...all.map(q => q.v)])], opts: { ...useStore.getState().opts, square: false } })
  }
  const sums = useMemo(() => { const f = (t: Term[]) => { let s = 0; return t.map(q => (s += q.v)) }; return v ? { a: f(v.terms.a), b: f(v.terms.b) } : null }, [v])
  return <><p className="dim">Write a rule with n, such as n^2 or 1/n, or with the terms before, such as 2a(n-1) + 1. A second sequence b is optional, and both can use each other.</p>
    <div className="row wrap" role="group" aria-label="Examples">{SAMPLES.map(s => <button key={s.name} className="btn quiet s" onClick={() => fill({ 'seq.a': s.a, 'seq.a0': s.a0 ?? '', 'seq.b': s.b ?? '', 'seq.b0': s.b0 ?? '', 'seq.first': s.first ?? '1', 'seq.count': s.count ?? '20', 'seq.view': s.view ?? 'time' })}>{s.name}</button>)}</div>
    <div className="seq-in">{box('a(n) =', 'a', text.a, 'n^2')}{box('First values of a', 'a0', text.a0, 'only for a rule with a(n-1)')}{box('b(n) =, optional', 'b', text.b, '')}{box('First values of b', 'b0', text.b0, '')}</div>
    <div className="controls"><Num label="First n" k="seq.first" or="1" steps={[]} /><Num label={`Terms (1 to ${MAX_TERMS})`} k="seq.count" or="12" steps={[1, MAX_TERMS]} /></div>
    <Bad e={error} />
    {v && sums && <><div className="result-box stack" style={{ gap: 6 }}>{v.rules.map(t => <Tex key={t} s={t} />)}{says.map(([l, t]) => <p key={l}>{both && <b>{l}: </b>}{t} <span className="small dim">Seen in the {v.terms[l].length} terms below.</span></p>)}{v.stopped && <p className="small warn">{v.stopped}</p>}</div>
      <div className="row wrap">{views.length > 1 && <Seg label="Graph" value={view} onChange={setView} options={views} />}<button className="btn s" onClick={draw}>Open in the 2D graph</button><button className="btn quiet s" onClick={() => copy([['n', ...letters.map(l => `${l}(n)`)].join('\t'), ...v.terms.a.map((q, i) => [q.n, ...letters.map(l => v.terms[l][i].text)].join('\t'))].join('\n'))}>Copy the terms</button></div>
      {view === 'time' ? <Time t={letters.map(l => [l, v.terms[l]])} /> : view === 'web' ? <Web f={v.map!} t={v.terms.a} /> : <Pair a={v.terms.a} b={v.terms.b} />}
      <div className="sheet"><table className="data"><thead><tr><th>n</th>{letters.map(l => [<th key={l}>{l}(n)</th>, <th key={`${l}s`}>Sum so far</th>])}</tr></thead><tbody>{v.terms.a.slice(0, 250).map((q, i) => <tr key={q.n}><td>{q.n}</td>{letters.map(l => { const t = v.terms[l][i]; return [<td key={l}>{t.exact ? <Tex s={t.tex} /> : fmt(t.v, 10)}{t.exact && !/^-?\d+$/.test(t.text) && <span className="dim"> = {fmt(t.v, 8)}</span>}</td>, <td key={`${l}s`} className="dim">{fmt(sums[l][i], 10)}</td>] })}</tr>)}{v.terms.a.length > 250 && <tr><td colSpan={5} className="dim">and {v.terms.a.length - 250} more. Copy the terms to get all of them.</td></tr>}</tbody></table></div></>}
  </>
}
function Time({ t }: { t: [Letter, Term[]][] }) {
  const all = t.flatMap(q => q[1]), n = t[0][1].map(q => q.n), dots = n.length <= 150
  return <Chart title="Terms over n" x={span(n)} y={span(all.map(q => q.v))} height={320} xLabel="n" legend={t.length > 1 ? t.map(([l]) => [TINT[l], `${l}(n)`, 'line']) : undefined} tip={(g, px, py) => { const i = Math.max(0, Math.min(n.length - 1, Math.round(g.ux(px)) - n[0])), [, s] = t.reduce((p, q) => (Math.abs(g.Y(q[1][i].v) - py) < Math.abs(g.Y(p[1][i].v) - py) ? q : p)), q = s[i]; return { px: g.X(q.n), py: g.Y(q.v), lines: [fmt(q.v, 8), `n = ${q.n}`] } }}>
    {g => t.map(([l, s]) => <g key={l}><path d={s.map((q, i) => `${i ? 'L' : 'M'}${g.X(q.n).toFixed(1)},${g.Y(q.v).toFixed(1)}`).join('')} fill="none" stroke={TINT[l]} strokeWidth={dots ? 1 : 1.6} opacity={dots ? 0.5 : 1} />{dots && s.map(q => <circle key={q.n} cx={g.X(q.n)} cy={g.Y(q.v)} r={n.length > 60 ? 2.5 : 4} fill={TINT[l]} />)}</g>)}
  </Chart>
}
/** Up or down to the curve, then across to the line y = x, for each step. */
function Web({ f, t }: { f: string; t: Term[] }) {
  const w = useMemo(() => attempt(() => {
    const g = compileReal(prepare(f, ['x'], emptyScope()), ['x']), v = t.map(q => q.v), [lo, hi] = span(v), xs = Array.from({ length: 401 }, (_, i) => lo + ((hi - lo) * i) / 400), ys = xs.map(q => g(q)).filter(y => Number.isFinite(y) && Math.abs(y) < 4 * Math.max(Math.abs(lo), Math.abs(hi), hi - lo))
    if (!ys.length) throw new MathError('The rule has no values near these terms')
    const y: [number, number] = [Math.max(lo - (hi - lo) / 2, Math.min(lo, ...ys)), Math.min(hi + (hi - lo) / 2, Math.max(hi, ...ys))]
    return { g, v, xs, x: [lo, hi] as [number, number], y, still: fixedPoints(g, lo, hi) }
  }), [f, t])
  if (!w.v) return <Bad e={w.error} />
  const { g: F, v, xs, x, y, still } = w.v, steps = Math.min(v.length - 1, 200), inside = (q: number) => q >= y[0] && q <= y[1]
  return <><Chart title="Cobweb" x={x} y={y} height={400} xLabel="a(n−1)" legend={[['var(--c1)', 'The rule', 'line'], ['var(--text2)', 'y = x', 'line'], ['var(--c2)', 'The terms', 'line']]}>
    {g => { let d = '', on = false; for (const q of xs) { const z = F(q); if (!inside(z)) { on = false; continue } d += `${on ? 'L' : 'M'}${g.X(q).toFixed(1)},${g.Y(z).toFixed(1)}`; on = true } let p = `M${g.X(v[0])},${g.Y(Math.max(y[0], Math.min(y[1], v[0])))}`; for (let i = 0; i < steps; i++) p += `V${g.Y(v[i + 1]).toFixed(1)}H${g.X(v[i + 1]).toFixed(1)}`
      const a = Math.max(x[0], y[0]), b = Math.min(x[1], y[1]); return <><path d={`M${g.X(a)},${g.Y(a)}L${g.X(b)},${g.Y(b)}`} stroke="var(--text2)" strokeDasharray="5 5" /><path d={d} fill="none" stroke="var(--c1)" strokeWidth={2.5} /><path d={p} fill="none" stroke="var(--c2)" strokeWidth={1.4} /><circle cx={g.X(v[0])} cy={g.Y(v[0])} r={4} fill="var(--c2)" />{still.map(q => <circle key={q.x} cx={g.X(q.x)} cy={g.Y(q.x)} r={5.5} fill="var(--surface)" stroke="var(--text)" strokeWidth={2} />)}</> }}
  </Chart>
    {still.length ? <p>Terms stay still at {still.map((q, i) => <span key={q.x}>{i ? ', ' : ''}<b className="num">{fmt(q.x, 8)}</b> <span className="dim">({q.pulls === null ? 'on the edge between pulling and pushing' : q.pulls ? 'pulls nearby terms in' : 'pushes nearby terms away'})</span></span>)}.</p> : <p className="dim">The rule does not cross the line y = x at one point here, so no single value stays still.</p>}</>
}
function Pair({ a, b }: { a: Term[]; b: Term[] }) {
  return <Chart title="b against a" x={span(a.map(q => q.v))} y={span(b.map(q => q.v))} height={360} xLabel="a(n)" yLabel="Up: b(n). The dot is the start." tip={(g, px, py) => { let k = 0, d = Infinity; a.forEach((q, i) => { const e = Math.hypot(g.X(q.v) - px, g.Y(b[i].v) - py); if (e < d) { d = e; k = i } }); return d < 40 ? { px: g.X(a[k].v), py: g.Y(b[k].v), lines: [`n = ${a[k].n}`, `a = ${fmt(a[k].v, 6)}`, `b = ${fmt(b[k].v, 6)}`] } : null }}>
    {g => <><path d={a.map((q, i) => `${i ? 'L' : 'M'}${g.X(q.v).toFixed(1)},${g.Y(b[i].v).toFixed(1)}`).join('')} fill="none" stroke="var(--c1)" strokeWidth={1.6} />{a.length <= 100 && a.map((q, i) => <circle key={q.n} cx={g.X(q.v)} cy={g.Y(b[i].v)} r={3} fill="var(--c1)" />)}<circle cx={g.X(a[0].v)} cy={g.Y(b[0].v)} r={5.5} fill="var(--c2)" /></>}
  </Chart>
}
