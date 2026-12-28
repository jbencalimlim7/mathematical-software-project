import type { Fields } from '../engine/numerical/topics'
import type { TensorId } from '../engine/numerical/types'
import { TENSORS } from '../engine/tensors/topics'
import type { Intent } from './interpret'

const go = (topic: TensorId, fields: Fields, say: string): Intent => ({ op: 'numerical', topic, fields, run: true, say })
const OPEN: [RegExp, TensorId][] = [[/(?:einstein\s+(?:summation|notation)(?:\s+convention)?|index\s+notation|summation\s+convention)/, 'tindex'], [/tensor\s+(?:operations?|contractions?|products?)/, 'tops'], [/tensor\s+decompositions?|tucker\s+decomposition|tensor\s+trains?|cp\s+decomposition/, 'tdecomp'], [/(?:curved|curvilinear|spherical|cylindrical)\s+coordinates/, 'curvi'], [/christoffel\s+symbols?|(?:riemann|ricci)\s+(?:curvature\s+)?tensor|metric\s+tensors?|scalar\s+curvature/, 'metric'], [/differential\s+forms?|exterior\s+derivatives?|wedge\s+products?|hodge\s+star/, 'forms'], [/stress(?:\s+tensors?|\s+and\s+strain)|principal\s+stress(?:es)?|mohr'?s?\s+circles?|von\s+mises(?:\s+stress)?|hooke'?s\s+law|inertia\s+tensors?/, 'stress'], [/sensitivity\s+analysis|parameter\s+estimation|error\s+propagation/, 'tsens']]
const SYS = '(polar|cylindrical|spherical|parabolic|elliptic)\\s+coordinates'
/** Rows written as [1, 2; 3, 4], or a plain list. */
const rows = (t: string) => t.trim().replace(/^\[\[|\]\]$/g, '').replace(/\]\s*,\s*\[/g, '\n').replace(/^[[(](.*)[\])]$/s, '$1').replace(/\s*;\s*/g, '\n')
/** Requests about tensors and curved coordinates, or null. */
export function tensors(s0: string, read: (t: string) => string): Intent | null {
  const s = s0.trim().replace(/[?.]+$/, '').replace(/^(?:please\s+|can you\s+)+/i, ''), low = s.toLowerCase()
  if (/^(?:(?:open|go to|show)\s+)?(?:the\s+)?tensors?(?:\s+(?:analysis|calculus|algebra|page))?$/.test(low)) return { op: 'open', workspace: 'tensors', say: 'Open Tensors' }
  const plain = low.replace(/^(?:(?:open|go to|show|explain|use|an?|the|me)\s+)+/, '').replace(/\s+page$/, '')
  for (const [re, topic] of OPEN) if (new RegExp(`^(?:${re.source})$`).test(plain)) return { op: 'numerical', topic, fields: {}, run: false, say: `Open ${TENSORS.find(t => t.id === topic)!.name.toLowerCase()}` }
  const t = s.replace(/^(?:(?:what\s+(?:is|are)|find|calculate|compute|show|give|get|work\s+out)\s+)+(?:me\s+)?(?:(?:the|an?|all)\s+)*/i, ''); let m: RegExpExecArray | null
  if ((m = new RegExp(`^(laplacian|laplace\\s+operator|gradient|divergence|curl)\\s+of\\s+(.+?)\\s+(?:in|using|with)\\s+${SYS}$`, 'i').exec(t))) { const w = m[1].toLowerCase(), k = w.startsWith('lap') ? 'laplace' : w === 'gradient' ? 'grad' : w === 'curl' ? 'curl' : 'div', sys = m[3].toLowerCase(); return go('curvi', k === 'laplace' || k === 'grad' ? { method: k, sys, f: read(m[2]) } : { method: k, sys, F: rows(m[2]) }, `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} in ${sys} coordinates`) }
  if ((m = new RegExp(`^(?:convert|rewrite|write|express)\\s+(.+?)\\s+(?:in|to|into|with)\\s+${SYS}$`, 'i').exec(t))) { const sys = m[2].toLowerCase(), p = /^(?:the\s+(?:point|place)\s+)?\((.+)\)$/.exec(m[1]); return p && p[1].includes(',') ? go('curvi', { method: 'place', sys, p: p[1] }, `Place in ${sys} coordinates`) : go('curvi', { method: 'rewrite', sys, f: read(m[1]) }, `Formula in ${sys} coordinates`) }
  if ((m = /^(?:principal\s+stress(?:es)?|von\s+mises\s+stress|mohr'?s?\s+circles?)\s+(?:of|for)\s+(?:the\s+)?(?:stress\s+)?(?:tensor\s+)?(.+)$/i.exec(t)) && /[,;]/.test(m[1])) return go('stress', { method: 'stress', s: rows(m[1]) }, 'Principal stresses')
  if ((m = /^(?:christoffel\s+symbols?|(?:scalar\s+|gaussian\s+|ricci\s+|riemann\s+)?curvature(?:\s+tensor)?|(?:ricci|riemann)\s+tensor|geodesics?(?:\s+equations?)?)\s+(?:of|for)\s+(?:the\s+)?metric\s+(.+?)\s+(?:in|with|for)\s+(?:the\s+)?(?:coordinates\s+)?\(?([A-Za-z]+(?:\s*,\s*[A-Za-z]+)+)\)?$/i.exec(t))) return go('metric', { method: 'metric', g: rows(m[1]), q: m[2] }, 'Metric and curvature')
  if ((m = /^exterior\s+derivative\s+of\s+(.+)$/i.exec(t)) && /(?<![a-z])d[a-z]/i.test(m[1])) { const q = ['x', 'y', 'z'].filter((l, i) => i < 2 || new RegExp(`(?<![a-z])d?${l}(?![a-z])`, 'i').test(m![1])); return go('forms', { method: 'd', w: m[1], q: q.join(', ') }, 'Exterior derivative') }
  return null
}
