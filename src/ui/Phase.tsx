import type { Phase } from '../engine/odesys'

const SIZE = 440, PAD = 34
/** Round numbers for an axis. */
function ticks(a: number, b: number): number[] {
  const raw = (b - a) / 5, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].find(m => m * p >= raw)! * p
  return Array.from({ length: Math.floor(b / step) - Math.ceil(a / step) + 1 }, (_, i) => +((Math.ceil(a / step) + i) * step).toPrecision(8))
}
/** The paths of a system of two differential equations. Each path is one solution, followed in the direction of its arrow. */
export function PhasePortrait({ p }: { p: Phase }) {
  const [x0, x1, y0, y1] = p.box, X = (x: number) => PAD + ((x - x0) / (x1 - x0)) * (SIZE - PAD), Y = (y: number) => ((y1 - y) / (y1 - y0)) * (SIZE - PAD), line = (q: [number, number][]) => q.map(([x, y], i) => `${i ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`).join(''), L = (SIZE - PAD) / 17 * 0.32
  const inside = ([x, y]: [number, number]) => x > x0 && x < x1 && y > y0 && y < y1
  /** An arrowhead halfway along the part of a path that can be seen. */
  const head = (q: [number, number][], c: string, s: number) => {
    const at = q.map((v, i) => [v, i] as const).filter(([v]) => inside(v)).map(([, i]) => i), i = at[Math.floor(at.length * 0.55)]
    if (at.length < 8 || !i) return null
    const [a, b] = [q[i - 1], q[i]], d = Math.atan2(Y(b[1]) - Y(a[1]), X(b[0]) - X(a[0])) * 180 / Math.PI
    return <path d={`M${s} 0L${-s} ${-s * 0.8}L${-s} ${s * 0.8}z`} className={c} transform={`translate(${X(b[0]).toFixed(1)} ${Y(b[1]).toFixed(1)}) rotate(${d.toFixed(0)})`} />
  }
  const seen = p.rests.filter(r => inside([r.x, r.y])), unsure = seen.some(r => r.stable === 'unknown' || r.stable === 'edge')
  return <figure className="phase"><svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={`Phase portrait of ${p.vars.join(' and ')} with ${p.paths.length + (p.own ? 1 : 0)} paths. ${seen.map(r => `${r.kind} near (${+r.x.toPrecision(3)}, ${+r.y.toPrecision(3)})`).join('. ')}`}>
    <clipPath id="phase-box"><rect x={PAD} y="0" width={SIZE - PAD} height={SIZE - PAD} /></clipPath>
    <g className="ph-grid">{ticks(x0, x1).map(t => <g key={`x${t}`}><path className={t ? undefined : 'zero'} d={`M${X(t)} 0V${SIZE - PAD}`} /><text x={X(t)} y={SIZE - PAD + 16} textAnchor="middle">{t}</text></g>)}{ticks(y0, y1).map(t => <g key={`y${t}`}><path className={t ? undefined : 'zero'} d={`M${PAD} ${Y(t)}H${SIZE}`} /><text x={PAD - 6} y={Y(t) + 4} textAnchor="end">{t}</text></g>)}
      <text x={SIZE - 4} y={SIZE - 4} textAnchor="end" className="name">{p.vars[0]}</text><text x={PAD - 6} y={11} textAnchor="end" className="name">{p.vars[1]}</text></g>
    <g clipPath="url(#phase-box)">
      <path className="ph-arrows" d={p.arrows.map(([x, y, a, b]) => { const u = X(x), v = Y(y), dx = a * L, dy = -b * L; return `M${(u - dx).toFixed(1)} ${(v - dy).toFixed(1)}l${(2 * dx).toFixed(1)} ${(2 * dy).toFixed(1)}l${(-dx * 0.7 - dy * 0.45).toFixed(1)} ${(-dy * 0.7 + dx * 0.45).toFixed(1)}m${(dx * 0.7 + dy * 0.45).toFixed(1)} ${(dy * 0.7 - dx * 0.45).toFixed(1)}l${(-dx * 0.7 + dy * 0.45).toFixed(1)} ${(-dy * 0.7 - dx * 0.45).toFixed(1)}` }).join('')} />
      {p.paths.map((q, i) => <g key={i}><path className="ph-path" d={line(q)} />{head(q, 'ph-head', 4)}</g>)}
      {p.own && <><path className="ph-own" d={line(p.own)} />{head(p.own, 'ph-own-head', 6)}</>}
      {p.start && <rect className="ph-start" x={X(p.start[0]) - 5} y={Y(p.start[1]) - 5} width="10" height="10" />}
      {seen.map((r, i) => <circle key={i} className={`ph-rest ${r.stable}`} cx={X(r.x)} cy={Y(r.y)} r="5"><title>{r.kind}</title></circle>)}
    </g></svg>
    <figcaption className="small dim">{!!seen.length && <><span><i className="dot yes" />stable</span><span><i className="dot no" />unstable</span>{unsure && <span><i className="dot edge" />centre or not decided</span>}</>}{p.start && <span><i className="dot box" />your starting point and its path</span>}</figcaption>
  </figure>
}
