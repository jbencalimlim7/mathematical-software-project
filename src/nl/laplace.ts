import type { Fields } from '../engine/numerical/topics'
import type { LaplaceId } from '../engine/numerical/types'
import type { Intent } from './interpret'

const go = (topic: LaplaceId, fields: Fields, say: string, run = true): Intent => ({ op: 'numerical', topic, fields, run, say })
/** Splits "equation, y(0) = 1, y'(0) = 0" or "equation with y(0) = 1". */
const start = (q: string): [string, string] => { const m = /^(.+?=.+?)(?:\s*[,;]\s*|\s+)(?:(?:with|where|given|if|for|and|when)\s+)*(?:(?:starting|initial)\s+(?:values?|conditions?)\s+)?([a-z]'*\s*[([]\s*-?\d+\s*[)\]]\s*=.+)$/i.exec(q); return m ? [m[1].trim(), m[2].trim()] : [q.trim(), ''] }
const steps = (q: string) => /[a-z]\s*[[(]\s*n\s*(?:[+\-−]\s*\d+\s*)?[\])]/i.test(q)
/** Requests about Laplace and Z-transforms and transfer functions. */
export function laplace(s0: string): Intent | null {
  const s = s0.trim().replace(/[.?!]+$/, '').replace(/^(?:(?:please|find|calculate|compute|determine|show|make|give\s+me|what\s+is|what's|take|get)\s+)*(?:(?:the|an?)\s+)?/i, '')
  let m: RegExpExecArray | null
  if (/^(?:(?:table|list|pairs)\s+of\s+(?:the\s+)?)(?:common\s+)?(laplace|z)[\s-]transforms?$/i.test(s) || /^(?:laplace|z)[\s-]transforms?\s+(?:table|pairs|list)$/i.test(s)) return go('laws', { method: /laplace/i.test(s) ? 'pairs' : 'zpairs' }, 'The table of transforms')
  if (/^(?:laws|properties|rules)\s+of\s+(?:the\s+)?(?:laplace|z)[\s-]transforms?$/i.test(s) || /^(?:laplace|z)[\s-]transforms?\s+(?:laws|properties|rules|identities)$/i.test(s)) return go('laws', { method: /laplace/i.test(s) ? 'laws' : 'zlaws' }, 'The laws of the transform')
  // Equations come before the transforms, because they name the transform too
  if ((m = /^solve\s+(?:this|the)\s+(?:differential\s+|difference\s+)?equation\s+(?:using|with|by)\s+(?:the\s+)?((?:laplace|z)[\s-]transforms?)\s*[:,]\s*(.+=.+)$/i.exec(s))) return laplace(`solve ${m[2]} using ${m[1]}`)
  if ((m = /^(?:solve\s+)(.+?)\s*,?\s+(?:using|with|by|through|via)\s+(?:the\s+)?(laplace|z)(?:[\s-]transforms?)?(?:\s*,?\s*(?:with|where|given|if|for)?\s*(.+))?$/i.exec(s) ?? /^(?:use\s+)?(?:the\s+)?()(laplace|z)[\s-]transforms?\s+to\s+solve\s+(.+)$/i.exec(s))) {
    const body = (m[1] || m[3]).replace(/^(?:the\s+|this\s+)?(?:(?:differential|difference)\s+)?(?:equation\s+)?/i, '')
    if (!/=/.test(body)) return go('solvewith', { method: /laplace/i.test(m[2]) ? 'ode' : 'diff' }, 'Solve with transforms', false)
    const [eq, first] = start(body), more = first || (m[1] ? (m[3] ?? '').trim() : '')
    return steps(eq) && !/laplace/i.test(m[2]) ? go('solvewith', { method: 'diff', rule: eq, first: more }, 'The difference equation, with the Z-transform') : go('solvewith', { method: 'ode', eq, start: more }, 'The differential equation, with the Laplace transform')
  }
  if ((m = /^(?:solve\s+)(?:the\s+)?(?:difference\s+equation|recurrence)\s+(.+=.+)$/i.exec(s)) && steps(m[1])) { const [rule, first] = start(m[1]); return go('solvewith', { method: 'diff', rule, first }, 'The difference equation, with the Z-transform') }
  if (/^(?:difference\s+equations?|solve\s+(?:a\s+)?difference\s+equations?)$/i.test(s)) return go('solvewith', { method: 'diff' }, 'Difference equations', false)
  if ((m = /^(two[\s-]sided\s+|bilateral\s+|one[\s-]sided\s+|unilateral\s+)?(inverse\s+)?(laplace|z)(?:[\s-]transforms?)?(?:\s+(?:of|for)\s+(.+))?$/i.exec(s) ?? (/transform/i.test(s) ? /^(inverse\s+)?()(laplace|z)[\s-]transform\s+(.+)$/i.exec(s) : null))) {
    if (!/transform/i.test(s) && !m[4]) return null
    const lap = /laplace/i.test(m[3]), back = /inverse/i.test(`${m[1] ?? ''}${m[2] ?? ''}`), two = /two|bilateral/i.test(m[1] ?? ''), topic: LaplaceId = lap ? 'laplace' : 'ztrans', method = back ? 'back' : two ? 'two' : 'one', name = `${back ? 'The inverse' : two ? 'The two-sided' : 'The'} ${lap ? 'Laplace' : 'Z'}-transform`.replace('Laplace-', 'Laplace ')
    if (!m[4]) return go(topic, { method }, name, false)
    const at = back ? /^(.+?)\s*,?\s+(?:(?:for|where|with|when|in|on)\s+)?(?:the\s+)?(?:region\s+)?(-?[\d.]+)\s*<\s*(?:re\s*\(?s\)?|\|z\|)\s*(?:<\s*(-?[\d.]+))?$/i.exec(m[4]) : null, lo = at && Number(at[2]), hi = at?.[3] !== undefined ? Number(at[3]) : null, place = at ? String(hi === null ? lo! + 1 : (lo! + hi) / 2) : '', body = (at ? at[1] : m[4]).replace(/^[fx]\s*\(\s*[tnsz]\s*\)\s*=\s*/i, '')
    return back ? go(topic, lap ? { method, F: body, region: place } : { method, X: body, size: place }, name) : go(topic, { method, [lap ? 'f' : 'x']: body }, name)
  }
  if ((m = /^(?:(?:poles?|zeros?|stability|step\s+response|impulse\s+response|poles?\s+and\s+zeros?)\s+(?:of|for)\s+)(?:the\s+)?(?:(?:system|transfer\s+function)\s+)?(?:H\s*\(\s*[sz]\s*\)\s*=\s*)?(.+)$/i.exec(s)) && /(?<![A-Za-z])[sz](?![A-Za-z(])/.test(m[1]) && !/=/.test(m[1])) return /(?<![A-Za-z])z(?![A-Za-z])/.test(m[1]) ? go('transfer', { method: 'z', Hz: m[1] }, 'The system H(z)') : go('transfer', { method: 's', H: m[1] }, 'The system H(s)')
  if ((m = /^transfer\s+functions?(?:\s+(?:of|for|from)\s+(?:the\s+)?(?:(?:system|equation|differential\s+equation|difference\s+equation|filter)\s+)?(.+))?$/i.exec(s))) {
    if (!m[1]) return go('transfer', {}, 'Transfer function', false)
    const h = m[1].replace(/^H\s*\(\s*[sz]\s*\)\s*=\s*/i, '')
    if (!/=/.test(h)) return /(?<![A-Za-z])z(?![A-Za-z])/.test(h) ? go('transfer', { method: 'z', Hz: h }, 'The system H(z)') : go('transfer', { method: 's', H: h }, 'The system H(s)')
    return steps(h) ? go('transfer', { method: 'diff', rule: h }, 'The transfer function H(z)') : go('transfer', { method: 'ode', eq: h }, 'The transfer function H(s)')
  }
  return null
}
