import { MathError } from '../engine/errors'
import type { Scope } from '../engine/evaluate'
import { Reader } from '../engine/numerical/read'
import type { OptId } from '../engine/numerical/types'
import { isStraight, lettersOf, readGoal, readLimits } from '../engine/optimize/limits'
import { PLANS } from '../engine/optimize/topics'
import type { Intent } from './interpret'

const OPEN: [RegExp, OptId][] = [
  [/(?:mixed[\s-])?(?:integer|whole[\s-]number|binary)\s+(?:linear\s+)?(?:programming|program|optimi[sz]ation)|branch\s+and\s+bound|knapsack(?:\s+problem)?/, 'integer'], [/(?:linear\s+(?:programming|program|optimi[sz]ation)|(?:the\s+)?(?:dual\s+)?simplex\s+(?:method|algorithm|iterations?|steps|tableaus?)|interior[\s-]point(?:\s+method)?)/, 'linear'],
  [/non-?linear\s+(?:programming|program|optimi[sz]ation)|constrained\s+optimi[sz]ation|lagrange\s+multipliers?|kkt(?:\s+conditions)?|sequential\s+quadratic\s+programming/, 'nonlinear'], [/global\s+(?:optimi[sz]ation|search)|differential\s+evolution|simulated\s+annealing|particle\s+swarm(?:\s+optimi[sz]ation)?/, 'global'],
  [/pareto(?:\s+(?:front|frontier|optimi[sz]ation))?|multi-?\s?objective(?:\s+optimi[sz]ation)?|two\s+goals(?:\s+at\s+once)?/, 'goals'], [/transport(?:ation)?\s+(?:problem|plan|method)/, 'transport'], [/assignment\s+(?:problem|method)|hungarian\s+(?:method|algorithm)/, 'assign'],
]
const METHODS: [RegExp, OptId, string][] = [[/dual\s+simplex/, 'linear', 'dual'], [/simplex/, 'linear', 'twophase'], [/interior[\s-]point/, 'linear', 'interior'], [/sqp|sequential\s+quadratic(?:\s+programming)?/, 'nonlinear', 'sqp'], [/augmented\s+lagrangian/, 'nonlinear', 'auglag'], [/penalty/, 'nonlinear', 'penalty'], [/barrier/, 'nonlinear', 'barrier'], [/differential\s+evolution/, 'global', 'evolution'], [/simulated\s+annealing|annealing/, 'global', 'annealing'], [/particle\s+swarm|swarm/, 'global', 'swarm'], [/many\s+starts|multi-?start/, 'global', 'multistart']]
const START = String.raw`(?:maximi[sz]e|minimi[sz]e|maximum(?:\s+value)?\s+of|minimum(?:\s+value)?\s+of|(?:the\s+)?(?:highest|largest|greatest|lowest|smallest|least)\s+(?:possible\s+)?value\s+of)`
const WITH = /\s*,?\s*\b(?:subject\s+to|such\s+that|s\.\s?t\.|provided\s+that|under\s+the\s+(?:limits?|constraints?|conditions?)|with\s+the\s+(?:limits?|constraints?)|given\s+that|where|when|if|with|given|under|for)\b\s*:?\s*/i
const OPS: [RegExp, string][] = [[/\s+(?:is|are|be|must be|should be|can be)?\s*(?:at most|no more than|not more than|less than or equal to|up to)\s+/gi, ' <= '], [/\s+(?:is|are|be|must be|should be)?\s*(?:at least|no less than|not less than|greater than or equal to)\s+/gi, ' >= '], [/\s+(?:is|are|be|must be)\s+(?:less than|below)\s+/gi, ' <= '], [/\s+(?:is|are|be|must be)\s+(?:more than|greater than|above)\s+/gi, ' >= '], [/\s+(?:is equal to|equals)\s+/gi, ' = '], [/\s+(?:(?:is|are|both)\s+)*(?:non-?\s?negative|not negative|positive)\b/gi, ' >= 0']]

/** Requests for the best value under limits, or null. */
export function optimize(s0: string, read: (t: string) => string, scope: Scope): Intent | null {
  const s = s0.trim().replace(/[?.]+$/, '').replace(/^(?:please\s+|can you\s+|find\s+|what is\s+|calculate\s+|solve\s+)+(?:the\s+)?/i, ''), low = s.toLowerCase()
  if (/^(?:(?:open|go to|show)\s+)?(?:the\s+)?(?:optimi[sz]ation|optimi[sz]er)(?:\s+(?:page|section|workbench))?$/.test(low)) return { op: 'open', workspace: 'optimize', say: 'Open Optimization' }
  const plain = low.replace(/^(?:(?:open|go to|show|explain|use|do|run|an?|the|with|by|using|me)\s+)+/, '').replace(/\s+(?:page|section|solver)$/, '')
  for (const [re, topic] of OPEN) if (new RegExp(`^(?:${re.source})$`).test(plain)) return { op: 'numerical', topic, fields: {}, run: false, say: `Open ${PLANS.find(t => t.id === topic)!.name.toLowerCase()}` }
  const pareto = /^(?:pareto\s+(?:front|frontier)|trade-?off)\s+(?:of|between|for)\s+(.+)$/i.exec(s)
  if (pareto) {
    const [goals, ...rest] = pareto[1].split(WITH), two = goals.split(/\s+and\s+/)
    if (two.length !== 2) throw new MathError('Give two goals, such as Pareto front of x^2 + y^2 and (x - 2)^2 + (y - 1)^2', 'syntax')
    const [a, b] = two.map(t => { const m = new RegExp(`^${START}\\s+`, 'i').exec(t); return { goal: m && /max|high|large|great/i.test(m[0]) ? 'max' : 'min', f: read(m ? t.slice(m[0].length) : t) } })
    return { op: 'numerical', topic: 'goals', fields: { method: 'epsilon', goal: a.goal, f: a.f, goal2: b.goal, g: b.f, limits: rest.length ? list(rest.join(', '), read).limits : '' }, run: true, say: 'Trade-off between two goals' }
  }
  const head = new RegExp(`^(?:(global(?:ly)?)\\s+)?(${START})\\s+(.+)$`, 'i').exec(s)
  if (!head) return null
  let rest = head[3], wide = !!head[1], method = '', topic: OptId | null = null
  const max = /max|high|large|great/i.test(head[2]), asks = /^(?:maximi|minimi)/i.test(head[2]) || wide
  const by = /\s*,?\s*\b(?:by|using|with|via)\s+(?:the\s+)?([a-z][a-z\s'-]*?)(?:\s+(?:method|algorithm|search))?$/i.exec(rest)
  if (by) { const m = METHODS.find(q => q[0].test(by[1].toLowerCase())); if (m) { [, topic, method] = m; rest = rest.slice(0, by.index) } }
  if (/\s+globally$/i.test(rest)) { wide = true; rest = rest.replace(/\s+globally$/i, '') }
  // Other methods for one letter or without limits belong to the Numerical page
  if (!topic && /\b(?:golden|bfgs|newton(?:'?s)?|nelder|conjugate|descent|ascent|brent|powell(?:'?s)?|univariate|random\s+search|(?:quadratic|parabolic)\s+interpolation)\b/i.test(rest)) return null
  let box: [string, string] | null = null
  const range = /\s+(?:for\s+[a-z]\s+)?(?:from|between|on|in)\s+\[?\s*(-?[\w.*/^]+)\s*(?:to|and|,)\s*(-?[\w.*/^]+)\s*\]?$/i.exec(rest)
  if (range) { box = [read(range[1]), read(range[2])]; rest = rest.slice(0, range.index) }
  const cut = WITH.exec(rest), goal = cut ? rest.slice(0, cut.index) : rest
  // "maximum of x^2" without limits is a question for the graph
  if (!cut && !asks) return null
  const f = read(goal), { limits, whole, bits } = cut ? list(rest.slice(cut.index + cut[0].length), read) : { limits: '', whole: '', bits: '' }, say = (t: OptId): string => `${max ? 'Highest' : 'Lowest'} value: ${PLANS.find(q => q.id === t)!.name.toLowerCase()}${t === 'linear' || t === 'integer' ? ', with letters that are 0 or more' : ''}`
  if (wide || box || topic === 'global') return { op: 'numerical', topic: 'global', fields: { method: topic === 'global' ? method : 'evolution', goal: max ? 'max' : 'min', f, limits, ...(box ? { lo: box[0], hi: box[1] } : {}) }, run: true, say: say('global') }
  // Textbooks take letters of a linear problem as 0 or more. The page shows this, and a limit such as x >= -5 changes it.
  const r = new Reader({ f, limits }, scope), g = readGoal(r).e, l = readLimits(r), v = lettersOf(r, [g, ...l.flatMap(q => [q.l, q.r])], 16), flat = l.length > 0 && isStraight(g, v, r) && l.every(q => isStraight(q.l, v, r) && isStraight(q.r, v, r))
  if (whole || bits) { if (!flat) throw new MathError('Whole numbers work with straight formulas only, such as 3x + 2y', 'unsupported'); return { op: 'numerical', topic: 'integer', fields: { method: 'branch', goal: max ? 'max' : 'min', f, limits, whole: whole === 'all' ? '' : whole, yesno: bits, zero: 'zero' }, run: true, say: say('integer') } }
  const to: OptId = flat && topic !== 'nonlinear' ? 'linear' : 'nonlinear'
  if (topic === 'linear' && !flat) throw new MathError('The simplex method needs straight formulas, such as 3x + 2y. Leave out the method for this question.')
  return { op: 'numerical', topic: to, fields: { method: topic === to ? method : to === 'linear' ? 'twophase' : 'sqp', goal: max ? 'max' : 'min', f, limits, ...(to === 'linear' ? { zero: 'zero' } : { start: '' }) }, run: true, say: say(to) }
}
/** Limits in words, with the letters that must be whole numbers or 0 and 1. */
function list(t0: string, read: (t: string) => string): { limits: string; whole: string; bits: string } {
  let t = ` ${t0} `, whole = '', bits = ''
  const kind = String.raw`((?:[a-z](?:_\w+)?(?:\s*,\s*|\s+and\s+))*[a-z](?:_\w+)?|all|everything|all\s+letters)\s+(?:(?:is|are|be|must be|both)\s+)*`
  t = t.replace(new RegExp(String.raw`(?:,|\band\b)?\s*(?:with|where)?\s+${kind}(?:0\s+or\s+1|binary|yes\s+or\s+no)\b`, 'i'), (_, v: string) => { bits = /^(?:all|every)/i.test(v) ? 'all' : v.split(/\s*,\s*|\s+and\s+/).join(', '); return ' ' })
  t = t.replace(new RegExp(String.raw`(?:,|\band\b)?\s*(?:with|where)?\s+${kind}(?:an?\s+)?(?:integers?|whole(?:\s+numbers?)?)\b`, 'i'), (_, v: string) => { whole = /^(?:all|every)/i.test(v) ? 'all' : v.split(/\s*,\s*|\s+and\s+/).join(', '); return ' ' })
  for (const [re, to] of OPS) t = t.replace(re, to)
  const parts = t.split(/\s*[,;]\s*(?![^()]*\))|\s+and\s+/).map(q => q.trim()).filter(Boolean)
  return { limits: parts.reduce<string[]>((l, q) => { const has = /[<>=≤≥]/.test(q), last = l[l.length - 1]; if (last !== undefined && !/[<>=≤≥]/.test(last)) l[l.length - 1] = `${last}, ${has ? pair(q, read) : q}`; else l.push(has ? pair(q, read) : q); return l }, []).join('\n'), whole, bits }
}
/** Checks one limit by reading it, and keeps chains such as 0 <= x <= 5. */
const pair = (q: string, read: (t: string) => string) => q.split(/\s*(<=|>=|≤|≥|<|>|=)\s*/).map((p, i) => (i % 2 ? p.replace('≤', '<=').replace('≥', '>=') : read(p))).join(' ')
