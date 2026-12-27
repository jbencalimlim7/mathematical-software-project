import { COMPLEX } from '../engine/complex/topics'
import type { Fields } from '../engine/numerical/topics'
import type { ComplexId } from '../engine/numerical/types'
import type { Intent } from './interpret'

const go = (topic: ComplexId, fields: Fields, say: string): Intent => ({ op: 'numerical', topic, fields, run: true, say })
const OPEN: [RegExp, ComplexId][] = [[/domain\s+colou?ring|conformal\s+maps?|conformal\s+mappings?/, 'cpicture'], [/cauchy[\s-]+riemann(?:\s+equations?)?|harmonic\s+(?:conjugates?|functions?)|(?:holomorphic|analytic)\s+functions?/, 'cderiv'], [/residues?|(?:poles|singularities)(?:\s+and\s+(?:residues|zeros))?/, 'csingular'], [/laurent\s+series/, 'cseries'], [/contour\s+integrals?|contour\s+integration|residue\s+theorem|cauchy(?:'s)?\s+(?:integral\s+)?(?:theorem|formula)/, 'contour'], [/argument\s+principle|rouch[eé](?:'s)?\s+theorem|maximum\s+(?:modulus\s+)?principle/, 'czeros'], [/m[oö]bius\s+(?:maps?|transformations?)/, 'mobius']]
/** A circle written as |z| = 2, |z - 1| < 2, "the circle with center i and radius 2" or "the unit circle". */
function circle(t: string): { c: string; r: string } | null {
  let m: RegExpExecArray | null; const w = t.trim().replace(/^(?:the\s+)?(?:circle|disk|disc|region)\s+(?=\|)/i, ''); if (/^(?:the\s+)?unit\s+(?:circle|disk|disc)$/i.test(w)) return { c: '0', r: '1' }
  if ((m = /^\|\s*z\s*(?:([+-])\s*(.+?))?\s*\|\s*(?:=|<=?|≤)\s*(.+)$/.exec(w))) return { c: m[2] ? (m[1] === '-' ? m[2].replace(/^\((.*)\)$/, '$1') : `-(${m[2]})`) : '0', r: m[3] }
  if ((m = /^(?:the\s+|a\s+)?(?:circle|disk|disc)\s+(?:with|of)\s+(?:cent(?:er|re)\s+(.+?)\s+and\s+)?radius\s+(.+?)(?:\s+(?:around|about|centered\s+at|centred\s+at)\s+(.+))?$/i.exec(w))) return { c: m[1] ?? m[3] ?? '0', r: m[2] }
  return null
}
/** Requests about functions of a complex number, or null. */
export function complex(s0: string, read: (t: string) => string): Intent | null {
  const s = s0.trim().replace(/[?.]+$/, '').replace(/^(?:please\s+|can you\s+)+/i, ''), low = s.toLowerCase(), z = (f: string) => /(?<![a-z])z(?![a-z])/i.test(f)
  if (/^(?:(?:open|go to|show)\s+)?(?:the\s+)?complex\s+(?:analysis|functions?)(?:\s+page)?$/.test(low)) return { op: 'open', workspace: 'complex', say: 'Open Complex Analysis' }
  const plain = low.replace(/^(?:(?:open|go to|show|explain|use|an?|the|me)\s+)+/, '').replace(/\s+page$/, '')
  for (const [re, topic] of OPEN) if (new RegExp(`^(?:${re.source})$`).test(plain)) return { op: 'numerical', topic, fields: {}, run: false, say: `Open ${COMPLEX.find(t => t.id === topic)!.name.toLowerCase()}` }
  const t = s.replace(/^(?:(?:what\s+(?:is|are)|find|calculate|compute|show|give|make|draw|plot|get)\s+)+(?:me\s+)?(?:(?:the|an?|all)\s+)*/i, ''); let m: RegExpExecArray | null
  if ((m = /^(?:domain\s+colou?ring|phase\s+(?:plot|portrait))\s+(?:of|for)\s+(.+)$/i.exec(t))) return go('cpicture', { method: 'color', f: read(m[1]) }, 'Domain coloring')
  if ((m = /^conformal\s+(?:map|mapping|grid)\s+(?:of|for|with|by)\s+(.+)$/i.exec(t))) return go('cpicture', { method: 'map', f: read(m[1]) }, 'Grid before and after')
  if ((m = /^(?:cauchy[\s-]+riemann(?:\s+equations?)?\s+(?:for|of)|(?:real\s+and\s+imaginary\s+parts?)\s+of)\s+(.+)$/i.exec(t)) && z(m[1])) return go('cderiv', { method: 'parts', f: read(m[1]) }, 'Equations of Cauchy and Riemann')
  if ((m = /^is\s+(.+?)\s+(?:complex\s+)?(?:analytic|holomorphic|entire|differentiable)$/i.exec(s)) && z(m[1])) return go('cderiv', { method: 'parts', f: read(m[1]) }, 'Does it have a complex derivative?')
  if ((m = /^harmonic\s+(?:conjugate|partner)\s+(?:of|for)\s+(?:u\s*=\s*)?(.+)$/i.exec(t))) return go('cderiv', { method: 'harmonic', u: read(m[1]) }, 'Harmonic partner')
  if ((m = /^(?:residues?|poles|singularities|singular\s+(?:points|places))(?:\s+and\s+(?:residues|poles))?\s+(?:of|for)\s+(.+?)(?:\s+at\s+(?:z\s*=\s*)?[^\s]+)?$/i.exec(t)) && z(m[1])) return go('csingular', { f: read(m[1]) }, 'Singularities and residues')
  if ((m = /^laurent\s+(?:series|expansion)\s+(?:of|for)\s+(.+?)(?:\s+(?:around|about|at|near)\s+(?:z\s*=\s*)?(.+))?$/i.exec(t))) return go('cseries', { f: read(m[1]), a: m[2] ?? '0' }, 'Laurent series')
  if ((m = /^(?:contour\s+integral\s+of\s+|integrate\s+|integral\s+of\s+)(.+?)\s+(?:dz\s+)?(?:around|along|over|on)\s+(.+)$/i.exec(t)) && z(m[1])) { const c = circle(m[2]); if (c) return go('contour', { method: 'circle', f: read(m[1]), ...c }, 'Contour integral') }
  if ((m = /^(?:number\s+of\s+)?zeros\s+of\s+(.+?)\s+(?:in|inside|within)\s+(.+)$/i.exec(t)) || (m = /^how\s+many\s+zeros\s+does\s+(.+?)\s+have\s+(?:in|inside|within|for)\s+(.+)$/i.exec(s))) { const c = circle(m[2]); if (c && z(m[1])) return go('czeros', { method: 'count', f: read(m[1]), ...c }, 'Zeros inside the circle') }
  if ((m = /^m[oö]bius\s+(?:map|transformation)\s+(?:that\s+)?(?:taking|sending|takes|sends|from|mapping|maps)\s+\(?([^()]+?)\)?\s+to\s+\(?([^()]+?)\)?$/i.exec(t))) return go('mobius', { method: 'three', p: m[1].replace(/infinity|∞/gi, 'inf'), q: m[2].replace(/infinity|∞/gi, 'inf') }, 'Möbius map from three pairs')
  return null
}
