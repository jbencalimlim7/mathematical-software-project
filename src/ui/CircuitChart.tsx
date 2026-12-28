import type { Scheme } from '../engine/numerical/types'
import { hit, LineEdit, useLines } from './LineEdit'

/** Symbols with two ends, drawn from left to right between −28 and 28. */
const TWO: Record<string, string> = {
  R: 'M-28 0h8l3.3-7 6.7 14 6.7-14 6.7 14 6.7-14 6.6 14 3.3-7h8', L: 'M-28 0h6a5.5 5.5 0 0 1 11 0 5.5 5.5 0 0 1 11 0 5.5 5.5 0 0 1 11 0 5.5 5.5 0 0 1 11 0h6', C: 'M-28 0h24M-4-11v22M4-11v22M4 0h24',
  V: 'M-28 0h13M15 0h13M-15 0a15 15 0 1 0 30 0 15 15 0 1 0-30 0M-10 0h6M-7-3v6M5-3v6', I: 'M-28 0h13M15 0h13M-15 0a15 15 0 1 0 30 0 15 15 0 1 0-30 0M-9 0h17M3-5l6 5-6 5', E: 'M-28 0h11M17 0h11M-17 0 0-14 17 0 0 14zM-11 0h6M-8-3v6M7-3v6', G: 'M-28 0h11M17 0h11M-17 0 0-14 17 0 0 14zM-9 0h17M3-5l6 5-6 5',
  Z: 'M-28 0h8M20 0h8M-20-8h40V8h-40z', D: 'M-28 0h19M9 0h19M-9-10V10L9 0zM9-10v20', S: 'M-28 0h14M14 0h14M-12-1 13-13M-16 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M12 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
}
TWO.H = TWO.E; TWO.F = TWO.G
/** Symbols with more ends, and the places where the names of their nodes stand. */
const MORE: Record<string, { d: string; pins: [number, number, 'start' | 'middle' | 'end'][] }> = {
  O: { d: 'M-18-24V24L24 0zM-34-12h16M-34 12h16M24 0h14M-14-12h7M-10.5-15.5v7M-14 12h7', pins: [[-38, -8, 'end'], [-38, 16, 'end'], [42, 4, 'start']] },
  Q: { d: 'M-34 0h26M-8-15v30M-8-7 12-22V-38M-8 7 12 22V38M-22 0a22 22 0 1 0 44 0 22 22 0 1 0-44 0', pins: [[18, -30, 'start'], [-38, 4, 'end'], [18, 40, 'start']] },
  M: { d: 'M-34 0h22M-12-13v26M-6-16v32M-6-11h18V-38M-6 11h18V38', pins: [[18, -30, 'start'], [-38, 4, 'end'], [18, 40, 'start']] },
  T: { d: 'M-34-28h20M-34 28h20M-14-28a7 7 0 0 1 0 14 7 7 0 0 1 0 14 7 7 0 0 1 0 14 7 7 0 0 1 0 14M34-28H14M34 28H14M14-28a7 7 0 0 0 0 14 7 7 0 0 0 0 14 7 7 0 0 0 0 14 7 7 0 0 0 0 14M-2-28v56M2-28v56', pins: [[-38, -24, 'end'], [-38, 32, 'end'], [38, -24, 'start'], [38, 32, 'start']] },
}
const TIP: Record<string, string> = { Q: 'M12 22 3.5 19.5 7.5 13.5z', Qd: 'M-5-9 3.5-10.5 0-17z', M: 'M12 11 3 6.5V15.5z', Md: 'M-5-11 4-15.5V-6.5z' }

/** A drawn circuit. A part opens its line for a change. */
export function CircuitChart({ c, onEdit }: { c: Scheme; onEdit?: (k: string, text: string) => void }) {
  const e = useLines(c.lines, c.box, onEdit)
  return <figure className="pattern blocks"><figcaption><b>{c.title}</b></figcaption>
    <div className="scroll-x"><svg viewBox={`0 0 ${c.w} ${c.h}`} width={c.w} height={c.h} role="group" aria-label={`Circuit: ${c.lines.join('; ')}`} fill="none" stroke="var(--text2)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round">
      {c.wires.map((w, i) => <path key={i} d={`M${w.map(q => q.join(' ')).join('L')}`} />)}
      {c.grounds.map(([x, y], i) => <path key={i} d={`M${x} ${y}v8M${x - 11} ${y + 8}h22M${x - 7} ${y + 12}h14M${x - 3} ${y + 16}h6`} />)}
      {c.dots.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={2.8} fill="var(--text2)" stroke="none" />)}
      {c.parts.map((p, i) => {
        const [x, y] = p.at, hot = e.on === p.line, ink = hot ? 'var(--c2)' : 'var(--c1)', m = MORE[p.k], up = p.turn === 90 || p.turn === 270, tip = TIP[p.k + (p.down ? 'd' : '')]
        return <g key={i} {...hit(e, p.line)}>
          <rect x={x - (up ? 20 : 32)} y={y - (m ? 42 : up ? 32 : 18)} width={up ? 78 : m ? 78 : 64} height={m ? 84 : up ? 64 : 36} fill="transparent" stroke="none" />
          <g transform={`translate(${x} ${y})${p.turn ? ` rotate(${p.turn})` : ''}`} stroke={ink} strokeWidth={1.8}><path d={m ? m.d : TWO[p.k]} />{tip && <path d={tip} fill={ink} stroke="none" />}</g>
          <g stroke="none" fill="var(--text)" fontSize={12.5}>
            {m ? <>{p.pins!.map((q, k) => <text key={k} x={x + m.pins[k][0]} y={y + m.pins[k][1]} textAnchor={m.pins[k][2]} fill="var(--c1)">{q}</text>)}<text x={x} y={y + 58} textAnchor="middle"><tspan fontWeight={600}>{p.name}</tspan>{p.value && ` ${p.value}`}</text></>
              : up ? <><text x={x + 20} y={y - 1} fontWeight={600}>{p.name}</text><text x={x + 20} y={y + 14}>{p.value}</text></> : <>{p.value.length > 8 && <text x={x} y={y - 33} textAnchor="middle" fontWeight={600}>{p.name}</text>}<text x={x} y={y - 19} textAnchor="middle">{p.value.length > 8 ? p.value : <><tspan fontWeight={600}>{p.name}</tspan>{p.value && ` ${p.value}`}</>}</text></>}
          </g></g>
      })}
      {c.tags.map((t, i) => <text key={i} x={t.at[0]} y={t.at[1]} fontSize={12} fill="var(--c1)" stroke="none">{t.text}</text>)}
    </svg></div>
    {c.parts.some(p => p.pins) && <p className="small dim">Points with the same name are joined.</p>}
    <LineEdit e={e} what="part" hint="R2 b 0 4.7k" />
  </figure>
}
