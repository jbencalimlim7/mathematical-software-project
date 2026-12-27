import { type PointerEvent, useEffect, useMemo, useState } from 'react'
import { type Chance, chances, MAX_TRIES, type Measure, MEASURES, running, tally, trials } from '../engine/chance'
import { MathError } from '../engine/errors'
import { intersect, intervals, join, type LineSet, type Piece, window as rangeOf } from '../engine/numberline'
import { bgcd } from '../engine/rational'
import { calculate } from '../state/actions'
import { compute } from '../state/client'
import { MAX_COLS, MAX_ROWS } from '../state/data'
import { BOXES, type BoxId } from '../state/pages'
import { useStore } from '../state/store'
import { Field, GuideLink, Seg, Tex } from './bits'
import { Chart, fmt } from './charts'
import { attempt, Bad, Facts, need, Num, useExact, useForm, useScope, useText, Value } from './form'
import { Sequences } from './Sequences'
import './labs.css'

/** The Math Box: experiments with chance, a number line, circles and sequences. */
export function MathBox() {
  const [tab, setTab] = useForm<BoxId>('box', 'dice'), page = BOXES.find(b => b.id === tab) ?? BOXES[0]
  return <section className="card panel statistics" aria-label="Math Box">
    <div className="panel-head"><Seg label="Page" value={page.id} onChange={setTab} options={BOXES.map(b => [b.id, b.name])} /><span className="spring" /><span className="small dim wide-only">{page.hint}</span><GuideLink to="Math Box" /></div>
    <div className="panel-body stack" key={page.id}>{{ dice: <Trials key="dice" />, coins: <Trials key="coins" coins />, line: <Line />, circle: <Circle />, seq: <Sequences /> }[page.id]}</div>
  </section>
}

// ------------------------------------------------------------------ dice and coins

interface Roll { n: number; sides: number; count: number; seed: string }
const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }
const Die = ({ v, sides }: { v: number; sides: number }) => <svg className="die" viewBox="0 0 48 48" width="44" height="44" role="img" aria-label={sides === 2 ? (v ? 'heads' : 'tails') : String(v)}>
  {sides === 2 ? <circle cx="24" cy="24" r="21" className={v ? 'on' : ''} /> : <rect x="3" y="3" width="42" height="42" rx="10" />}
  {sides === 6 ? PIPS[v].map(p => <circle key={p} className="pip" cx={13 + (p % 3) * 11} cy={13 + Math.floor(p / 3) * 11} r="4" />) : <text x="24" y="30" textAnchor="middle">{sides === 2 ? (v ? 'H' : 'T') : v}</text>}
</svg>
const share = (ways: number, all: number) => { const g = Number(bgcd(BigInt(ways), BigInt(all))); return ways === all ? '1' : `${ways / g}/${all / g}` }

function Trials({ coins }: { coins?: boolean }) {
  const k = coins ? 'coins' : 'dice', scope = useScope(), fill = useStore(s => s.fill), n = useText(`${k}.n`, coins ? '1' : '2'), count = useText(`${k}.count`, '100'), code = useText(`${k}.code`, ''), last = useText(`${k}.last`, ''), go = useText(`${k}.go`, '')
  const [sides, setSides] = useForm('dice.sides', '6'), [measure0, setMeasure] = useForm<Exclude<Measure, 'heads'>>('dice.measure', 'sum'), [watch, setWatch] = useForm(`${k}.watch`, ''), [error, setError] = useState('')
  const start = () => {
    const r = attempt(() => { const q: Roll = { n: need(n, coins ? 'the number of coins' : 'the number of dice', scope), sides: coins ? 2 : need(sides, 'the number of sides', scope), count: need(count, 'the number of tries', scope), seed: code.trim() || String(crypto.getRandomValues(new Uint32Array(2)).join('-')) }; if (!Number.isInteger(q.sides) || (!coins && q.sides < 3)) throw new MathError('Dice need 3 to 100 sides. Use the coin toss for two sides.'); trials(1, q.n, q.sides, q.seed); if (!Number.isInteger(q.count) || q.count < 1 || q.count > MAX_TRIES) throw new MathError(`The number of tries must be a whole number from 1 to ${MAX_TRIES}`); return q })
    setError(r.error ?? ''); fill({ [`${k}.go`]: '', ...(r.v ? { [`${k}.last`]: JSON.stringify(r.v) } : {}) })
  }
  // A request in the ask bar fills in the page and asks it to start
  useEffect(() => { if (go) start() }, [go])
  const roll = useMemo<Roll | null>(() => { try { return last ? JSON.parse(last) as Roll : null } catch { return null } }, [last]), all = useMemo(() => (roll ? trials(roll.count, roll.n, roll.sides, roll.seed) : null), [roll])
  const measure: Measure = coins ? 'heads' : roll?.n === 1 ? 'sum' : measure0, one = roll?.n === 1
  const r = useMemo(() => { if (!roll || !all) return null; return attempt(() => { const f = measure === 'heads' ? MEASURES.sum.of : MEASURES[measure].of, values = all.map(f), c = chances(roll.n, roll.sides, measure); return { values, c, seen: tally(values, c.map(q => q.v)), total: roll.sides ** roll.n } }) }, [roll, all, measure])
  const v = r?.v, what = coins ? (one ? 'Heads' : 'Number of heads') : one ? 'Face' : MEASURES[measure as 'sum'].name, best = v && v.c.reduce((a, b) => (b.ways > a.ways ? b : a)), at = v && (v.c.find(q => String(q.v) === watch) ?? (coins && one ? v.c[1] : best!))
  const name = coins ? (one ? 'coin_heads' : `heads_of_${roll?.n}`) : one ? 'die_face' : `dice_${{ sum: 'sum', diff: 'difference', high: 'highest', low: 'lowest', heads: '' }[measure]}`
  const send = () => { const s = useStore.getState(); if (s.data.length >= MAX_COLS) { s.say(`The data table holds up to ${MAX_COLS} columns`, true); return } let col = name; for (let i = 2; s.data.some(q => q.name === col); i++) col = `${name}_${i}`; s.edit(d => ({ data: [...d.data, { name: col, cells: v!.values.slice(0, MAX_ROWS).map(String) }] })); s.fill({ tab: 'describe', col }); s.set({ workspace: 'stats' }); s.say(`Added the column ${col}${v!.values.length > MAX_ROWS ? ` with the first ${MAX_ROWS} tries` : ''}`) }
  return <>
    <form className="stack" onSubmit={e => { e.preventDefault(); start() }}><div className="controls">
      <Num label={coins ? 'Coins (1 to 10)' : 'Dice (1 to 10)'} k={`${k}.n`} or={coins ? '1' : '2'} steps={[1, 10]} />
      {!coins && <label className="lab">Sides<select className="field" value={sides} onChange={e => setSides(e.target.value)}>{[...new Set(['4', '6', '8', '10', '12', '20', sides])].map(s => <option key={s}>{s}</option>)}</select></label>}
      <Num label="Tries (1 to 100 000)" k={`${k}.count`} or="100" steps={[1, MAX_TRIES]} />
      <label className="lab" title="Everyone who types the same code gets the same results">Class code (optional)<input className="field" value={code} placeholder="random" autoComplete="off" onChange={e => fill({ [`${k}.code`]: e.target.value })} /></label>
      <button className="btn main-btn">{coins ? 'Toss' : 'Roll'}</button>
    </div></form>
    {!coins && !one && <div className="lab small dim">Look at the<Seg label="Look at" value={measure0} onChange={setMeasure} options={Object.entries(MEASURES).map(([id, m]) => [id as 'sum', m.name])} /></div>}
    <Bad e={error || r?.error} />
    {!v && !error && <p className="empty">Choose how many tries you want, then press {coins ? 'Toss' : 'Roll'}. The page compares what happens with the exact chances.</p>}
    {roll && v && all && at && <>
      <div className="row wrap" aria-label="The last try">{all[all.length - 1].map((f, i) => <Die key={i} v={f} sides={roll.sides} />)}<span className="dim">{roll.count > 1 ? 'The last try' : 'The result'}{one ? '' : `: ${what.toLowerCase()} ${v.values[v.values.length - 1]}`}</span></div>
      <div className="charts">
        <Compare title={`${what} in ${fmt(roll.count, 7)} ${roll.count === 1 ? 'try' : 'tries'}`} label={what} c={v.c} seen={v.seen} n={roll.count} total={v.total} />
        <div className="stack"><Running title={`Share of ${one && coins ? (at.v ? 'heads' : 'tails') : `${what.toLowerCase()} ${at.v}`} as the tries go on`} points={running(v.values, at.v)} p={at.ways / v.total} n={roll.count} />
          <label className="lab" style={{ maxWidth: 220 }}>Follow this result<select className="field" value={at.v} onChange={e => setWatch(e.target.value)}>{v.c.map(q => <option key={q.v} value={q.v}>{coins && one ? (q.v ? 'heads' : 'tails') : q.v}</option>)}</select></label></div>
      </div>
      <Facts rows={[['Average of the tries', fmt(v.values.reduce((a, b) => a + b, 0) / roll.count, 6)], ['Average to expect', fmt(v.c.reduce((a, q) => a + (q.v * q.ways) / v.total, 0), 6)], ['Equally likely results', fmt(v.total, 15)]]} />
      <div className="pair"><div className="sheet"><table className="data"><thead><tr><th>{what}</th><th>Times</th><th>Share</th><th>Exact chance</th></tr></thead><tbody>{v.c.map((q, i) => <tr key={q.v}><td>{coins && one ? (q.v ? 'heads' : 'tails') : q.v}</td><td>{v.seen[i]}</td><td>{fmt((100 * v.seen[i]) / roll.count, 4)}%</td><td>{share(q.ways, v.total)} <span className="dim">= {fmt((100 * q.ways) / v.total, 4)}%</span></td></tr>)}</tbody></table></div>
        <div className="sheet"><table className="data"><thead><tr><th>Try</th><th>{coins ? 'Coins' : 'Dice'}</th>{!one && <th>{what}</th>}</tr></thead><tbody>{all.slice(0, 250).map((t, i) => <tr key={i}><td>{i + 1}</td><td>{t.map(f => (coins ? (f ? 'H' : 'T') : f)).join(coins ? ' ' : ', ')}</td>{!one && <td>{v.values[i]}</td>}</tr>)}{all.length > 250 && <tr><td colSpan={3} className="dim">and {all.length - 250} more</td></tr>}</tbody></table></div></div>
      <button className="btn s" style={{ justifySelf: 'start' }} onClick={send}>Study these tries in Statistics</button>
    </>}
  </>
}
/** What happened, as bars, with the exact chance of each result as a line across. */
function Compare({ title, label, c, seen, n, total }: { title: string; label: string; c: Chance[]; seen: number[]; n: number; total: number }) {
  const lo = c[0].v, hi = c[c.length - 1].v, top = Math.max(...seen.map(s => s / n), ...c.map(q => q.ways / total)) * 1.08
  return <Chart title={title} x={[lo - 0.6, hi + 0.6]} y={[0, top]} xLabel={label} legend={[['var(--c1)', 'Share of the tries'], ['var(--c2)', 'Exact chance', 'line']]} tip={(g, px) => { const i = Math.round(g.ux(px)) - lo; return c[i] ? { px: g.X(c[i].v), lines: [`${label} ${c[i].v}`, `${seen[i]} of ${n} (${fmt((100 * seen[i]) / n, 3)}%)`, `chance ${fmt((100 * c[i].ways) / total, 3)}%`] } : null }}>
    {g => { const w = Math.max(2, Math.min(40, g.w / (hi - lo + 1.2) - 3)); return c.map((q, i) => { const x = g.X(q.v) - w / 2, y = g.Y(seen[i] / n), h = g.y0 - y, r = Math.min(4, h, w / 2), e = g.Y(q.ways / total); return <g key={q.v}>{h > 0 && <path d={`M${x},${g.y0}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${g.y0}Z`} fill="var(--c1)" />}<line x1={x - 1} x2={x + w + 1} y1={e} y2={e} stroke="var(--c2)" strokeWidth={3} /></g> }) }}
  </Chart>
}
function Running({ title, points, p, n }: { title: string; points: [number, number][]; p: number; n: number }) {
  return <Chart title={title} x={[0, Math.max(2, n)]} y={[0, Math.min(1, Math.max(p * 1.6, ...points.map(q => q[1])) * 1.05)]} height={220} xLabel="Tries" legend={[['var(--c1)', 'Share so far', 'line'], ['var(--c2)', 'Exact chance', 'line']]} tip={(g, px) => { const x = g.ux(px), q = points.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a)); return { px: g.X(q[0]), py: g.Y(q[1]), lines: [`after ${q[0]} ${q[0] === 1 ? 'try' : 'tries'}`, `share ${fmt(100 * q[1], 4)}%`, `chance ${fmt(100 * p, 4)}%`] } }}>
    {g => <><line x1={g.x0} x2={g.x0 + g.w} y1={g.Y(p)} y2={g.Y(p)} stroke="var(--c2)" strokeWidth={2} /><path d={points.map((q, i) => `${i ? 'L' : 'M'}${g.X(q[0]).toFixed(1)},${g.Y(q[1]).toFixed(1)}`).join('')} fill="none" stroke="var(--c1)" strokeWidth={2} />{points.length === 1 && <circle cx={g.X(points[0][0])} cy={g.Y(points[0][1])} r={4} fill="var(--c1)" />}</>}
  </Chart>
}

// ------------------------------------------------------------------ number line

const TINT = ['var(--p0)', 'var(--p1)', 'var(--p2)', 'var(--p3)']
function Line() {
  const scope = useScope(), fill = useStore(s => s.fill), a = useText('line.0', '-2 <= x < 5'), b = useText('line.1', 'x^2 > 1'), c = useText('line.2', ''), src = [a, b, c], key = JSON.stringify(src), [r, setR] = useState<{ key: string; v?: (LineSet | { error: string })[]; error?: string } | null>(null)
  useEffect(() => { const list = src.filter(t => t.trim()); if (!list.length) { setR(null); return } let on = true; const t = setTimeout(() => compute({ t: 'lines', src: list, scope }, 'graph', 8000).then(v => on && setR({ key, v }), e => on && setR({ key, error: e.message })), 250); return () => { on = false; clearTimeout(t) } }, [key, scope])
  let at = 0
  const got = src.map(t => (t.trim() && r?.v ? r.v[at++] : undefined)), sets = got.flatMap((g, i) => (g && 'pieces' in g ? [{ i, g }] : [])), many = sets.length > 1, both = many ? sets.map(s => s.g.pieces).reduce(intersect) : [], any = many ? join(sets.flatMap(s => s.g.pieces)) : []
  const rows: { t: string; p: Piece[]; c: string }[] = [...sets.map(s => ({ t: String(s.i + 1), p: s.g.pieces, c: TINT[s.i] })), ...(many ? [{ t: 'All', p: both, c: TINT[3] }] : [])], win = rangeOf(sets.map(s => s.g.pieces)), letters = new Set(sets.map(s => s.g.variable))
  return <><p className="dim">Type up to three equations or inequalities with one letter, such as x &lt; 3, 1 &lt;= x &lt; 4, x^2 &gt; 4 or a set {'{1, 2, 3}'}. Write &lt;= for ≤.</p>
    <div className="controls" style={{ alignItems: 'start' }}>{src.map((t, i) => <div key={i} className="stack" style={{ gap: 4 }}><Field label={`Line ${i + 1}`} value={t} placeholder="x < 3" onChange={v => fill({ [`line.${i}`]: v })} />{got[i] && 'error' in got[i] ? <Bad e={got[i].error} /> : got[i] ? <span className="small"><Tex s={`${got[i].variable}\\in ${got[i].tex}`} /></span> : null}</div>)}</div>
    <Bad e={r?.error} />{letters.size > 1 && <p className="small dim">The lines use different letters. They are compared as if they were the same one.</p>}
    {!!rows.length && <><Chart title="Number line" x={win} y={[0, rows.length]} height={50 + rows.length * 48} yTicks={rows.map((q, i) => ({ v: rows.length - i - 0.5, t: q.t }))} yLabel="A filled dot belongs to the solution, and an open dot does not. An arrow goes on without end.">
      {g => rows.map((q, i) => { const y = g.Y(rows.length - i - 0.5), l = g.x0, h = g.x0 + g.w; return <g key={i}><line x1={l} x2={h} y1={y} y2={y} stroke="var(--line2)" />{q.p.map((p, j) => { const x = p.a ? g.X(p.a.v) : l, z = p.b ? g.X(p.b.v) : h; return <g key={j} stroke={q.c}><line x1={x} x2={z} y1={y} y2={y} strokeWidth={5} />{!p.a && <path d={`M${l + 9},${y - 7}L${l},${y}L${l + 9},${y + 7}`} fill="none" strokeWidth={2.5} />}{!p.b && <path d={`M${h - 9},${y - 7}L${h},${y}L${h - 9},${y + 7}`} fill="none" strokeWidth={2.5} />}{[p.a, p.b].map((e, n) => e && <g key={n}><circle cx={g.X(e.v)} cy={y} r={6} fill={e.open ? 'var(--surface)' : q.c} strokeWidth={2.5} />{(!n || !p.a || g.X(p.b!.v) - g.X(p.a.v) > 1) && <text x={g.X(e.v)} y={y - 12} textAnchor="middle" stroke="none">{e.approx.replace(/-/g, '−')}</text>}</g>)}</g> })}{!q.p.length && <text x={(l + h) / 2} y={y - 8} textAnchor="middle">no solution</text>}</g> })}
    </Chart>
      {many && <dl className="cas-parts"><div><dt>True for all lines at once</dt><dd><Tex s={intervals(both)} /></dd></div><div><dt>True for at least one line</dt><dd><Tex s={intervals(any)} /></dd></div></dl>}
      {sets.some(s => s.g.numerical) && <p className="small dim">Some ends were found as decimals, so solutions outside of the searched range could be missing.</p>}</>}
  </>
}

// ------------------------------------------------------------------ circle

type Round = 'unit' | 'half' | 'clock'
const R = 130
function useDrag(turn: (degrees: number) => void) {
  const f = (e: PointerEvent<SVGSVGElement>) => { const b = e.currentTarget.getBoundingClientRect(), k = 320 / b.width, x = (e.clientX - b.left) * k - 160, y = 160 - (e.clientY - b.top) * k; turn((Math.atan2(y, x) * 180) / Math.PI) }
  return { onPointerDown: (e: PointerEvent<SVGSVGElement>) => { e.currentTarget.setPointerCapture(e.pointerId); f(e) }, onPointerMove: (e: PointerEvent<SVGSVGElement>) => { if (e.buttons) f(e) } }
}
function Circle() {
  const [kind, setKind] = useForm<Round>('circle', 'unit')
  return <><Seg label="Circle" value={kind} onChange={setKind} options={[['unit', 'Unit circle'], ['half', 'Half circle'], ['clock', 'Clock']]} />{kind === 'clock' ? <Clock /> : <Angle half={kind === 'half'} />}</>
}
const dir = (d: number, r = R): [number, number] => [160 + r * Math.cos((d * Math.PI) / 180), 160 - r * Math.sin((d * Math.PI) / 180)]
const arc = (d: number, r: number) => { const n = Math.min(359.9, Math.max(-359.9, d)), [x, y] = dir(n, r); return `M${160 + r},160A${r},${r} 0 ${Math.abs(n) > 180 ? 1 : 0} ${n > 0 ? 0 : 1} ${x},${y}` }
function Angle({ half }: { half: boolean }) {
  const scope = useScope(), fill = useStore(s => s.fill), [unit, setUnit] = useForm<'deg' | 'rad'>('circle.unit', 'deg'), text = useText('circle.a', '60'), mode = scope.settings.angle
  const raw = attempt(() => need(text, 'the angle', scope)), deg = raw.v === undefined ? 0 : unit === 'deg' ? raw.v : (raw.v * 180) / Math.PI, bad = raw.error ?? (half && (deg < 0 || deg > 180.0000001) ? 'The half circle shows angles from 0° to 180°' : undefined)
  const inDeg = unit === 'deg' ? `(${text})` : `(${text})*180/pi`, w = mode === 'deg' ? inDeg : mode === 'grad' ? `(${inDeg})*10/9` : unit === 'rad' ? `(${text})` : `(${text})*pi/180`, back = mode === 'deg' ? `(180-${inDeg})` : mode === 'grad' ? `(200-${w})` : `(pi-${w})`
  const v = useExact(bad ? [] : [`cos(${w})`, `sin(${w})`, `tan(${w})`, unit === 'deg' ? `(${text})*pi/180` : inDeg, ...(half ? [unit === 'deg' ? `180-(${text})` : `pi-(${text})`, `cos(${back})`, `sin(${back})`] : [])])
  // Dragging stops at every 15°, where the values have exact forms
  const drag = useDrag(d => { const q = Math.round((half ? Math.max(0, d < -90 ? 180 : d) : (d + 360) % 360) / 15) * 15; fill({ 'circle.a': unit === 'deg' ? String(q % 360) : q % 360 ? `${q % 360}pi/180` : '0' }) })
  const [x, y] = dir(deg), mirror = dir(180 - deg), tidy = (t: string) => t.replace(/^(\d+)pi\/180$/, (_, n: string) => { const g = Number(bgcd(BigInt(n), 180n)), p = +n / g, q = 180 / g; return `${p === 1 ? '' : p}pi${q === 1 ? '' : `/${q}`}` })
  useEffect(() => { const t = tidy(text); if (t !== text) fill({ 'circle.a': t }) }, [text])
  const set = (u: 'deg' | 'rad') => { if (u === unit) return; if (raw.v !== undefined) { const q = Math.round(deg * 1e9) / 1e9; fill({ 'circle.a': u === 'deg' ? String(q) : Number.isInteger(q) && q >= 0 ? (q ? tidy(`${q}pi/180`) : '0') : String(Number(((deg * Math.PI) / 180).toPrecision(12))) }) } setUnit(u) }
  return <div className="pair"><svg className="round" viewBox={half ? '0 0 320 190' : '0 0 320 320'} role="img" aria-label={`Angle of ${fmt(deg)} degrees`} {...drag}>
    <line x1="10" x2="310" y1="160" y2="160" className="ax" />{!half && <line x1="160" x2="160" y1="10" y2="310" className="ax" />}
    {half ? <path d={`M${160 - R},160A${R},${R} 0 0 1 ${160 + R},160`} className="ring" /> : <circle cx="160" cy="160" r={R} className="ring" />}
    {!bad && <>{half && <><line x1="160" y1="160" x2={mirror[0]} y2={mirror[1]} className="faint" /><line x1={mirror[0]} y1={mirror[1]} x2={x} y2={y} className="faint" /></>}
      <path d={arc(deg % 360 || (deg ? 359.9 : 0), 28)} className="arc" /><line x1="160" x2={x} y1="160" y2="160" stroke="var(--c1)" strokeWidth="4" /><line x1={x} x2={x} y1="160" y2={y} stroke="var(--c2)" strokeWidth="4" /><line x1="160" y1="160" x2={x} y2={y} className="hand" /><circle cx={x} cy={y} r="8" className="knob" /></>}
  </svg>
    <div className="stack"><div className="row wrap" style={{ alignItems: 'end' }}><Num label="Angle" k="circle.a" or="60" steps={[]} /><Seg label="Unit of the angle" value={unit} onChange={set} options={[['deg', 'degrees'], ['rad', 'radians']]} /></div><p className="small dim">Drag the point on the circle, or type an angle. Dragging stops at every 15°.</p><Bad e={bad} />
      {!bad && <Facts wide rows={[['cos (blue, across)', <Value key="c" v={v?.[0]} />], ['sin (pink, up)', <Value key="s" v={v?.[1]} />], ['tan = sin / cos', <Value key="t" v={v?.[2]} />], [unit === 'deg' ? 'In radians' : 'In degrees', <Value key="r" v={v?.[3]} />], ...(half ? [['The other angle, to a straight line', <Value key="o" v={v?.[4]} />], ['Its cos (opposite sign)', <Value key="oc" v={v?.[5]} />], ['Its sin (the same)', <Value key="os" v={v?.[6]} />]] as [string, React.ReactNode][] : [])]} />}</div></div>
}
function Clock() {
  const scope = useScope(), h = useText('clock.h', '10'), m = useText('clock.m', '10'), fill = useStore(s => s.fill)
  const t = attempt(() => { const H = need(h, 'the hour', scope), M = need(m, 'the minutes', scope); if (!Number.isInteger(H) || H < 0 || H > 23) throw new MathError('The hour must be a whole number from 0 to 23'); if (!(M >= 0 && M < 60)) throw new MathError('The minutes must be from 0 up to 60'); return { H, M } }), H = t.v ? 30 * (t.v.H % 12) + t.v.M / 2 : 0, M = t.v ? 6 * t.v.M : 0, gap = Math.abs(H - M), a = Math.min(gap, 360 - gap)
  const drag = useDrag(d => { const q = Math.round((((90 - d) % 360) + 360) % 360 / 6) % 60, old = Math.round(M / 6), hour = +h || 0; fill({ 'clock.m': String(q), ...(old > 45 && q < 15 ? { 'clock.h': String((hour + 1) % 24) } : old < 15 && q > 45 ? { 'clock.h': String((hour + 23) % 24) } : {}) }) }), p = dir(90 - H, 75), q = dir(90 - M, 112)
  return <div className="pair"><svg className="round" viewBox="0 0 320 320" role="img" aria-label="Clock" {...drag}><circle cx="160" cy="160" r={R} className="ring" />{Array.from({ length: 60 }, (_, i) => { const [x, y] = dir(90 - i * 6, R - 3), [z, w] = dir(90 - i * 6, R - (i % 5 ? 8 : 14)); return <line key={i} x1={x} y1={y} x2={z} y2={w} className="ax" /> })}{Array.from({ length: 12 }, (_, i) => { const [x, y] = dir(60 - i * 30, R - 28); return <text key={i} x={x} y={y + 5} textAnchor="middle">{i + 1}</text> })}
    {t.v && <><line x1="160" y1="160" x2={p[0]} y2={p[1]} stroke="var(--c1)" strokeWidth="7" strokeLinecap="round" /><line x1="160" y1="160" x2={q[0]} y2={q[1]} stroke="var(--c2)" strokeWidth="4" strokeLinecap="round" /></>}<circle cx="160" cy="160" r="6" className="knob" /></svg>
    <div className="stack"><div className="controls"><Num label="Hour (0 to 23)" k="clock.h" or="10" steps={[0, 23]} /><Num label="Minutes" k="clock.m" or="10" steps={[0, 59]} /></div><p className="small dim">Drag the long hand to change the time.</p><Bad e={t.error} />
      {t.v && <><div className="verdict yes"><b className="num big">{fmt(a, 8)}° between the hands</b><span className="dim">The other way round it is {fmt(360 - a, 8)}°.</span></div><Facts wide rows={[['Hour hand, from 12', `${fmt(H, 8)}°`], ['Minute hand, from 12', `${fmt(M, 8)}°`], ['How it is found', `|30·${t.v.H % 12} + ${fmt(t.v.M)}/2 − 6·${fmt(t.v.M)}| = ${fmt(gap, 8)}°${gap > 180 ? `, and 360° − ${fmt(gap, 8)}° = ${fmt(a, 8)}°` : ''}`]]} /><button className="btn s" style={{ justifySelf: 'start' }} onClick={() => { void calculate(`abs(30*${t.v!.H % 12} + ${t.v!.M}/2 - 6*${t.v!.M})`); useStore.getState().set({ workspace: 'calculator' }) }}>Send to the calculator</button></>}</div></div>
}
