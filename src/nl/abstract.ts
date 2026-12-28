import { ABSTRACT } from '../engine/abstract/topics'
import type { Fields } from '../engine/numerical/topics'
import type { AbstractId } from '../engine/numerical/types'
import type { Intent } from './interpret'

const go = (topic: AbstractId, fields: Fields, say: string): Intent => ({ op: 'numerical', topic, fields, run: true, say })
const OPEN: [RegExp, AbstractId][] = [[/group\s+theory|(?:finite\s+)?groups|cayley\s+tables?/, 'group'], [/permutation\s+groups?|cycle\s+notation/, 'perm'], [/ring\s+theory|rings/, 'zring'], [/irreducible\s+polynomials?/, 'polyring'], [/(?:finite|galois)\s+fields?/, 'gfield'], [/gr[oö]e?bner\s+bas[ie]s|polynomial\s+ideals?/, 'ideal'], [/topology|topological\s+spaces?/, 'topo'], [/homology(?:\s+groups?)?|betti\s+numbers?/, 'homology']]
const GROUP = '(?:(?:z|c|d|s|a)_?\\{?\\d+\\}?|q_?8|v_?4|u\\(\\d+\\))', NAME = new RegExp(`^${GROUP}(?:\\s*(?:x|×)\\s*${GROUP})*$`, 'i'), tidy = (t: string) => t.trim().replace(/[_{}]/g, '').replace(/×/g, 'x').replace(/\s*x\s*/gi, ' x ').replace(/[a-wyz]/g, c => c.toUpperCase())
const SHAPES: [RegExp, string][] = [[/^torus$/, 'torus'], [/^(?:2-)?sphere$/, 'sphere'], [/^klein\s+bottle$/, 'klein'], [/^(?:real\s+)?projective\s+plane$/, 'plane'], [/^m[oö]bius\s+(?:band|strip)$/, 'mobius'], [/^cylinder$/, 'cylinder'], [/^circle$/, 'circle'], [/^figure\s+eight$/, 'eight'], [/^(?:solid\s+)?ball$/, 'ball']]
/** Requests about groups, rings, fields and topology, or null. */
export function abstract(s0: string, read: (t: string) => string): Intent | null {
  const s = s0.trim().replace(/[?.]+$/, '').replace(/^(?:please\s+|can you\s+)+/i, ''), low = s.toLowerCase()
  if (/^(?:(?:open|go to|show)\s+)?(?:the\s+)?(?:abstract|modern)\s+algebra(?:\s+page)?$/.test(low)) return { op: 'open', workspace: 'abstract', say: 'Open Abstract Algebra' }
  const plain = low.replace(/^(?:(?:open|go to|show|explain|use|an?|the|me)\s+)+/, '').replace(/\s+page$/, '')
  for (const [re, topic] of OPEN) if (new RegExp(`^(?:${re.source})$`).test(plain)) return { op: 'numerical', topic, fields: {}, run: false, say: `Open ${ABSTRACT.find(t => t.id === topic)!.name.toLowerCase()}` }
  const t = s.replace(/^(?:(?:what\s+(?:is|are)|find|calculate|compute|show|give|get|study|list|describe)\s+)+(?:me\s+)?(?:(?:the|an?|all)\s+)*/i, ''); let m: RegExpExecArray | null
  if ((m = /^(?:(?:subgroups?|center|centre|conjugacy\s+classes|classes|cayley\s+table|elements|order)\s+of\s+)?(?:the\s+)?group\s+(.+)$/i.exec(t)) && NAME.test(m[1].trim())) return go('group', { method: 'study', G: tidy(m[1]) }, `The group ${tidy(m[1])}`)
  if ((m = /^(?:subgroups|center|centre|conjugacy\s+classes|cayley\s+table)\s+of\s+(.+)$/i.exec(t)) && NAME.test(m[1].trim())) return go('group', { method: 'study', G: tidy(m[1]) }, `The group ${tidy(m[1])}`)
  if ((m = /^(?:group\s+)?homomorphisms\s+from\s+(.+?)\s+to\s+(.+)$/i.exec(t)) && NAME.test(m[1].trim()) && NAME.test(m[2].trim())) return go('group', { method: 'homs', G: tidy(m[1]), K: tidy(m[2]) }, 'Maps between two groups')
  if ((m = /^(?:order|sign|parity|inverse)\s+of\s+(?:the\s+)?permutation\s+(.+)$/i.exec(t))) return go('perm', { method: 'one', a: m[1], k: '2' }, 'One permutation')
  if ((m = /^group\s+(?:generated|made)\s+by\s+(.+)$/i.exec(t)) && /\(\s*\d+\s+\d/.test(m[1])) return go('perm', { method: 'group', gens: m[1].replace(/\s+and\s+/gi, ', '), p: '' }, 'Group made by permutations')
  if ((m = /^(?:ring|units\s+of|zero\s+divisors\s+of|ideals\s+of)\s+(?:the\s+)?(?:ring\s+)?z_?\{?(\d+)\}?$/i.exec(t)) || (m = /^(?:ring|units\s+of|zero\s+divisors\s+of|ideals\s+of)\s+(?:the\s+)?(?:ring\s+)?z\s*\/\s*(\d+)\s*z?$/i.exec(t))) return go('zring', { method: 'study', n: m[1] }, `The ring Z${m[1]}`)
  if ((m = /^factor(?:i[sz]e)?\s+(.+?)\s+(?:over|in)\s+(?:gf\s*\(\s*(\d+)\s*\)|z_?(\d+)|f_?(\d+))$/i.exec(t)) || (m = /^factor(?:i[sz]e)?\s+(.*[a-z].*?)\s*,?\s*\(?(?:modulo|mod)\s+(\d+)\)?$/i.exec(t)) || (m = /^is\s+(.*[a-z].*?)\s+irreducible\s+(?:over\s+gf\s*\(\s*|over\s+z_?|modulo\s+|mod\s+)(\d+)\)?$/i.exec(s))) return go('polyring', { method: 'factor', f: read(m[1]), p: m[2] ?? m[3] ?? m[4] }, 'Factors modulo a prime')
  if ((m = /^irreducible\s+polynomials\s+of\s+degree\s+(\d+)\s+(?:over\s+gf\s*\(\s*|over\s+z_?|modulo\s+|mod\s+)(\d+)\)?$/i.exec(t))) return go('polyring', { method: 'list', n: m[1], p: m[2] }, 'Irreducible polynomials')
  if ((m = /^(?:finite\s+field|galois\s+field|field)?\s*gf\s*\(\s*(\d+)\s*(?:\^\s*(\d+))?\s*\)$/i.exec(t))) { let p = +m[1], n = +(m[2] ?? 1); if (!m[2]) for (let q = 2; q * q <= p; q++) if (p % q === 0) { let k = 0, r = p; while (r % q === 0) { r /= q; k++ } if (r === 1) { p = q; n = k } break } return go('gfield', { method: 'study', p: String(p), n: String(n) }, `The field with ${m[1]}${m[2] ? `^${m[2]}` : ''} elements`) }
  if ((m = /^gr[oö]e?bner\s+basis\s+(?:of|for)\s+(.+)$/i.exec(t))) return go('ideal', { method: 'basis', F: m[1].replace(/^[{[(](.*)[}\])]$/, '$1').split(/\s*[,;]\s*|\s+and\s+/).map(read).join('\n') }, 'Gröbner basis')
  if ((m = /^(?:homology(?:\s+groups?)?|betti\s+numbers?|euler\s+characteristic|holes)\s+(?:of|in)\s+(?:the\s+|an?\s+)?(.+)$/i.exec(t))) { const k = SHAPES.find(([re]) => re.test(m![1].toLowerCase())); if (k) return go('homology', { method: 'known', shape: k[1] }, 'Holes of a shape') }
  return null
}
