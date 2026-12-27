import { useEffect, useMemo, useRef, useState } from 'react'
import { type Mat, matText, scopeOf, toMat, useStore } from '../state/store'
import { approx } from '../engine/evalnum'
import { prepare, type Scope } from '../engine/evaluate'
import { simplify } from '../engine/simplify'
import { Z, eig, pinv } from '../engine/linalg/numeric'
import { Icon, Seg } from './bits'

/** Real decimal values, or null when an entry is a letter or a complex number. */
export function numeric(m: Mat, s: Scope): number[][] | null {
  try { const e = simplify(prepare(matText(m), [], s)); if (e.k !== 'mat') return null; const r = e.rows.map(x => x.map(y => { const z = approx(y, 15); return z.im.isZero() ? z.re.toNumber() : NaN })); return r.flat().every(Number.isFinite) ? r : null } catch { return null }
}
const show = (x: number) => String(Number(x.toPrecision(3))).replace('-', '−')
type View = 'heat' | 'map' | 'projection' | 'basis' | 'parts'
export function Visual({ a, b }: { a: string; b: string }) {
  const s = useStore(), scope = useMemo(() => scopeOf(s), [s.mats, s.vars, s.fns, s.settings]), A = useMemo(() => numeric(s.mats[a], scope), [s.mats, a, scope]), B = useMemo(() => numeric(s.mats[b], scope), [s.mats, b, scope]), [view, setView] = useState<View>('heat'), parts = s.op?.result?.items.filter(i => i.kind === 'matrix' && i.text?.startsWith('[')) ?? []
  const n = A?.length ?? 0, sq = !!A && n === A[0].length && (n === 2 || n === 3), proj = !!A && !!B && A.length === B.length && (n === 2 || n === 3), basis = sq && !!B && B.length === n && B[0].length === n
  const options: [View, string][] = [['heat', 'Heat map'], ...(sq ? [['map', 'Transformation'] as [View, string]] : []), ...(proj ? [['projection', 'Projection'] as [View, string]] : []), ...(basis ? [['basis', 'Two bases'] as [View, string]] : []), ...(parts.length ? [['parts', 'Result parts'] as [View, string]] : [])], v = options.some(o => o[0] === view) ? view : 'heat'
  if (!A) return <p className="dim">Pictures need real numbers. {a} contains letters, complex numbers or an entry that cannot be read.</p>
  return <div className="stack"><div><Seg label="Picture" value={v} onChange={setView} options={options} /></div>
    {v === 'heat' && <Heat m={A} name={a} />}
    {v === 'map' && <Transform A={A} name={a} />}
    {v === 'projection' && <Projection A={A} B={B!} a={a} b={b} />}
    {v === 'basis' && <Bases A={A} B={B!} a={a} b={b} />}
    {v === 'parts' && <div className="outs">{parts.map(p => { let m: number[][] | null = null; try { const q = toMat(p.text!); m = q && numeric(q, scope) } catch { m = null } return <div className="out" key={p.label}>{m ? <Heat m={m} name={p.label} /> : <p className="dim">{p.label} has no real decimal values.</p>}</div> })}</div>}
    {!sq && v === 'heat' && <p className="small dim">A 2 × 2 or 3 × 3 matrix can also be drawn as a transformation.</p>}</div>
}
function Heat({ m, name }: { m: number[][]; name: string }) {
  const top = Math.max(...m.flat().map(Math.abs)) || 1, small = m[0].length > 12
  return <figure style={{ margin: 0 }} className="stack"><figcaption className="small dim">{name}: blue is positive, violet is negative, and stronger colour is larger</figcaption><div className="scroll-x"><div className="heat" style={{ gridTemplateColumns: `repeat(${m[0].length}, auto)` }}>{m.map((r, i) => r.map((x, j) => <div key={`${i},${j}`} title={`Row ${i + 1}, column ${j + 1}: ${x}`} style={{ background: `color-mix(in srgb, var(${x < 0 ? '--accent2' : '--accent'}) ${Math.round((Math.abs(x) / top) * 75)}%, var(--bg2))`, ...(small ? { width: 22, height: 20 } : {}) }}>{small ? '' : show(x)}</div>))}</div></div></figure>
}
const lerp = (A: number[][], t: number) => A.map((r, i) => r.map((x, j) => x * t + (i === j ? 1 - t : 0)))
const mul = (A: number[][], v: number[]) => A.map(r => r.reduce((s, x, j) => s + x * v[j], 0))
const det = (A: number[][]): number => (A.length === 2 ? A[0][0] * A[1][1] - A[0][1] * A[1][0] : A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0]) + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]))
const W = 560, H = 400
function useFrame(extent: number) { const k = Math.min(W, H) / 2 / (extent * 1.12); return { k, X: (x: number) => W / 2 + x * k, Y: (y: number) => H / 2 - y * k } }
function Arrow({ x0 = W / 2, y0 = H / 2, x, y, color, label, dash, width = 3 }: { x0?: number; y0?: number; x: number; y: number; color: string; label?: string; dash?: string; width?: number }) {
  const d = Math.hypot(x - x0, y - y0), a = Math.atan2(y - y0, x - x0), h = Math.min(12, d / 2)
  if (d < 1) return <circle cx={x} cy={y} r={4} fill={color} />
  return <g><line x1={x0} y1={y0} x2={x - h * 0.7 * Math.cos(a)} y2={y - h * 0.7 * Math.sin(a)} stroke={color} strokeWidth={width} strokeDasharray={dash} /><path d={`M${x} ${y}L${x - h * Math.cos(a - 0.42)} ${y - h * Math.sin(a - 0.42)}L${x - h * Math.cos(a + 0.42)} ${y - h * Math.sin(a + 0.42)}z`} fill={color} />{label && <text x={x + 12 * Math.cos(a)} y={y + 14 * Math.sin(a) + 4} fill={color} fontSize="14" fontWeight="600" textAnchor={Math.cos(a) < -0.3 ? 'end' : 'start'}>{label}</text>}</g>
}
const gridPath = (M: number[][], X: (x: number) => number, Y: (y: number) => number, n: number) => Array.from({ length: 2 * n + 1 }, (_, i) => i - n).flatMap(c => [[[c, -n], [c, n]], [[-n, c], [n, c]]]).map(([p, q]) => { const a = mul(M, p), b = mul(M, q); return `M${X(a[0]).toFixed(1)} ${Y(a[1]).toFixed(1)}L${X(b[0]).toFixed(1)} ${Y(b[1]).toFixed(1)}` }).join('')
const Pic = ({ label, children, ...p }: { label: string; children: React.ReactNode } & React.SVGProps<SVGSVGElement>) => <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} style={{ width: `min(${W}px, 100%)`, background: 'var(--bg)', borderRadius: 12, border: '1px solid var(--line)', ...p.style }} {...p}>{children}</svg>

function Transform({ A, name }: { A: number[][]; name: string }) {
  const [t, setT] = useState(1), [play, setPlay] = useState(false), D = det(A), still = useRef(matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => { if (!play) return; if (still.current) { setT(1); setPlay(false); return } let id = 0; const from = performance.now(), f = (n: number) => { const u = Math.min(1, (n - from) / 1800); setT(u * u * (3 - 2 * u)); if (u < 1) id = requestAnimationFrame(f); else setPlay(false) }; id = requestAnimationFrame(f); return () => cancelAnimationFrame(id) }, [play])
  const lines = useMemo(() => { if (A.length !== 2) return []; try { const e = eig(Z.from(A)); return e.values.flatMap(([re, im], i) => (Math.abs(im) < 1e-9 ? [{ l: re, v: [e.V.R(0, i), e.V.R(1, i)] }] : [])) } catch { return [] } }, [A])
  const M = lerp(A, t), extent = Math.max(2.2, ...A[0].map((_, j) => Math.hypot(...A.map(r => r[j])) * 1.25), A.length === 2 ? Math.hypot(A[0][0] + A[0][1], A[1][0] + A[1][1]) * 1.1 : 0), f = useFrame(extent), reach = Math.ceil(extent * 2.2)
  return <figure className="stack" style={{ margin: 0 }}>
    {A.length === 2 ? <Pic label={`The plane transformed by ${name}`}>
      <path d={gridPath([[1, 0], [0, 1]], f.X, f.Y, Math.min(40, Math.ceil(extent * 1.6)))} stroke="var(--line)" fill="none" /><path d={gridPath(M, f.X, f.Y, Math.min(30, reach))} stroke="var(--accent)" strokeOpacity="0.32" fill="none" />
      <polygon points={[[0, 0], [1, 0], [1, 1], [0, 1]].map(p => mul(M, p)).map(p => `${f.X(p[0])},${f.Y(p[1])}`).join(' ')} fill={det(M) < 0 ? 'var(--accent2)' : 'var(--accent)'} fillOpacity="0.25" />
      {lines.map((e, i) => <g key={i}><line x1={f.X(-e.v[0] * 50)} y1={f.Y(-e.v[1] * 50)} x2={f.X(e.v[0] * 50)} y2={f.Y(e.v[1] * 50)} stroke="var(--good)" strokeWidth="1.5" strokeDasharray="6 5" /><text x={f.X(e.v[0] * extent * 0.78) + 8} y={f.Y(e.v[1] * extent * 0.78) - 6} fill="var(--good)" fontSize="13">λ = {show(e.l)}</text></g>)}
      <Arrow x={f.X(M[0][0])} y={f.Y(M[1][0])} color="var(--p1)" label="e₁" /><Arrow x={f.X(M[0][1])} y={f.Y(M[1][1])} color="var(--p3)" label="e₂" />
    </Pic> : <Space scene={[{ box: M, color: 'var(--accent)' }, { box: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], color: 'var(--text2)', dash: '4 4' }]} arrows={[0, 1, 2].map(j => ({ v: M.map(r => r[j]), color: `var(--p${[1, 3, 2][j]})`, label: ['e₁', 'e₂', 'e₃'][j] }))} extent={extent} label={`The unit cube transformed by ${name}`} />}
    <div className="row" style={{ maxWidth: W }}><button className="btn" onClick={() => { setT(0); setPlay(true) }}><Icon n="play" size={14} />Animate</button><input type="range" aria-label="From the identity to the matrix" min={0} max={1} step={0.01} value={t} onChange={e => { setPlay(false); setT(+e.target.value) }} className="grow" /></div>
    <figcaption className="dim small">The arrows show where the unit vectors go. {A.length === 2 ? 'Areas' : 'Volumes'} are multiplied by {show(Math.abs(D))}{D < 0 ? ', and orientation is reversed' : ''}{Math.abs(D) < 1e-12 ? `. The ${A.length === 2 ? 'plane' : 'space'} collapses, so there is no inverse` : ''}.{lines.length ? ' Dashed green lines keep their direction (eigenvectors).' : A.length === 2 ? ' No direction is kept, because the eigenvalues are complex.' : ' Drag to turn.'}</figcaption>
  </figure>
}
interface Box3 { box: number[][]; color: string; dash?: string }
/** A small orthographic view of three-dimensional vectors. */
function Space({ scene = [], arrows, plane, extent, label }: { scene?: Box3[]; arrows: { v: number[]; from?: number[]; color: string; label?: string; dash?: string }[]; plane?: [number[], number[]] | null; extent: number; label: string }) {
  const [r, setR] = useState({ a: -0.6, b: 0.45 }), k = Math.min(W, H) / 2 / (extent * 1.15), drag = useRef<{ x: number; y: number; a: number; b: number } | null>(null)
  const P = ([x, y, z]: number[]) => { const u = x * Math.cos(r.a) - y * Math.sin(r.a), d = x * Math.sin(r.a) + y * Math.cos(r.a); return [W / 2 + u * k, H / 2 - (z * Math.cos(r.b) + d * Math.sin(r.b)) * k] }
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(i => [i & 1, (i >> 1) & 1, (i >> 2) & 1]), edges = corners.flatMap((_, i) => [1, 2, 4].filter(b => !(i & b)).map(b => [i, i | b]))
  return <Pic label={label} tabIndex={0} style={{ cursor: 'grab', touchAction: 'none' }} onKeyDown={e => { const d = { ArrowLeft: [0.1, 0], ArrowRight: [-0.1, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key]; if (d) { e.preventDefault(); setR({ a: r.a + d[0], b: r.b + d[1] }) } }} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, ...r } }} onPointerMove={e => { const d = drag.current; if (d) setR({ a: d.a - (e.clientX - d.x) * 0.008, b: Math.max(-1.5, Math.min(1.5, d.b + (e.clientY - d.y) * 0.008)) }) }} onPointerUp={() => { drag.current = null }}>
    {[[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((v, i) => { const p = P(v.map(x => x * extent)), q = P(v.map(x => -x * extent)); return <g key={i}><line x1={q[0]} y1={q[1]} x2={p[0]} y2={p[1]} stroke="var(--line2)" /><text x={p[0] + 4} y={p[1]} fill="var(--text2)" fontSize="13">{'xyz'[i]}</text></g> })}
    {plane && <polygon points={[[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([s, t]) => P(plane[0].map((x, i) => (x * s + plane[1][i] * t) * extent * 0.8)).join(',')).join(' ')} fill="var(--accent)" fillOpacity="0.16" stroke="var(--accent)" strokeOpacity="0.4" />}
    {scene.map((s, i) => { const c = corners.map(v => P(mul(s.box, v))); return <g key={i}>{!s.dash && [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]].map((q, j) => <polygon key={j} points={q.map(n => c[n].join(',')).join(' ')} fill={s.color} fillOpacity="0.09" />)}{edges.map(([p, q], j) => <line key={j} x1={c[p][0]} y1={c[p][1]} x2={c[q][0]} y2={c[q][1]} stroke={s.color} strokeWidth="1.5" strokeDasharray={s.dash} />)}</g> })}
    {arrows.map((q, i) => { const p = P(q.v), o = P(q.from ?? [0, 0, 0]); return <Arrow key={i} x0={o[0]} y0={o[1]} x={p[0]} y={p[1]} color={q.color} label={q.label} dash={q.dash} /> })}
  </Pic>
}
function Projection({ A, B, a, b }: { A: number[][]; B: number[][]; a: string; b: string }) {
  const v = B.map(r => r[0]), z = Z.from(A), p = (() => { const r = z.mul(pinv(z)).mul(Z.from(v.map(x => [x]))); return v.map((_, i) => r.R(i, 0)) })(), cols = A[0].map((_, j) => A.map(r => r[j])), extent = Math.max(1, ...[v, p, ...cols].map(q => Math.hypot(...q))) * 1.1, f = useFrame(extent), err = Math.hypot(...v.map((x, i) => x - p[i]))
  const unit = (q: number[]) => { const l = Math.hypot(...q) || 1; return q.map(x => x / l) }, d0 = unit(cols.find(c => Math.hypot(...c) > 1e-12) ?? cols[0])
  const second = cols.map(c => { const k = c.reduce((s, x, i) => s + x * d0[i], 0); return c.map((x, i) => x - k * d0[i]) }).find(c => Math.hypot(...c) > 1e-9)
  return <figure className="stack" style={{ margin: 0 }}>{A.length === 2 ? <Pic label={`Projection of ${b} onto the columns of ${a}`}><path d={gridPath([[1, 0], [0, 1]], f.X, f.Y, Math.min(40, Math.ceil(extent * 1.6)))} stroke="var(--line)" fill="none" />
    {!second && <line x1={f.X(-d0[0] * 99)} y1={f.Y(-d0[1] * 99)} x2={f.X(d0[0] * 99)} y2={f.Y(d0[1] * 99)} stroke="var(--accent)" strokeOpacity="0.5" strokeWidth="2" />}{cols.map((c, i) => <Arrow key={i} x={f.X(c[0])} y={f.Y(c[1])} color="var(--accent)" label={cols.length > 1 ? `a${i + 1}` : 'a'} />)}<line x1={f.X(v[0])} y1={f.Y(v[1])} x2={f.X(p[0])} y2={f.Y(p[1])} stroke="var(--text2)" strokeDasharray="5 5" strokeWidth="2" /><Arrow x={f.X(p[0])} y={f.Y(p[1])} color="var(--good)" label="projection" /><Arrow x={f.X(v[0])} y={f.Y(v[1])} color="var(--p1)" label="b" /></Pic>
    : <Space label={`Projection of ${b} onto the columns of ${a}`} extent={extent} plane={second ? [d0, unit(second)] : null} arrows={[...cols.map((c, i) => ({ v: c, color: 'var(--accent)', label: `a${i + 1}` })), { v, from: p, color: 'var(--text2)', dash: '5 5' }, { v: p, color: 'var(--good)', label: 'projection' }, { v, color: 'var(--p1)', label: 'b' }]} />}
    <figcaption className="dim small">The first column of {b}, projected onto the column space of {a}. The dashed line is the error, with length {show(err)}.</figcaption></figure>
}
function Bases({ A, B, a, b }: { A: number[][]; B: number[][]; a: string; b: string }) {
  const col = (M: number[][], j: number) => M.map(r => r[j]), all = [A, B].flatMap(M => M[0].map((_, j) => Math.hypot(...col(M, j)))), extent = Math.max(1.5, ...all) * 1.4, f = useFrame(extent), n = Math.min(20, Math.ceil((extent * 3) / (Math.min(...all.filter(x => x > 0.01)) || 1)))
  const set: [number[][], string, string][] = [[A, 'var(--accent)', a.toLowerCase()], [B, 'var(--p3)', b.toLowerCase()]]
  return <figure className="stack" style={{ margin: 0 }}>{A.length === 2 ? <Pic label={`The coordinate grids of ${a} and ${b}`}>{set.map(([M, c, l]) => <g key={l}><path d={gridPath(M, f.X, f.Y, n)} stroke={c} strokeOpacity="0.28" fill="none" />{[0, 1].map(j => <Arrow key={j} x={f.X(M[0][j])} y={f.Y(M[1][j])} color={c} label={`${l}${'₁₂'[j]}`} />)}</g>)}</Pic> : <Space label={`The basis vectors of ${a} and ${b}`} extent={extent} arrows={set.flatMap(([M, c, l]) => [0, 1, 2].map(j => ({ v: col(M, j), color: c, label: `${l}${'₁₂₃'[j]}` })))} />}<figcaption className="dim small">Each grid belongs to the basis formed by the columns of a matrix. Run “Change of basis” to convert coordinates between them.</figcaption></figure>
}
