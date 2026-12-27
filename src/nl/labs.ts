import type { Intent } from './interpret'

const COUNT: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }
/** Requests for Geometry, Programs and the Math Box. The text is in lower case. Dice are rolled on the page, not here. */
export function labs(low: string): Intent | null {
  let m: RegExpExecArray | null
  if ((m = /^(?:open|go to|switch to|show)\s+(?:the\s+)?(geometry|programs?|programming|math ?box|dice|coins?|number line|unit circle|clock|sequences?|loans?|savings|loans and savings)(?:\s+(?:page|section|workspace|toss|roll|tool|calculator))?$/.exec(low))) {
    if (/^(?:loan|saving)/.test(m[1])) return { op: 'open', workspace: 'calculator', set: { tool: 'loans', 'money.plan': m[1] === 'savings' ? 'save' : 'loan' }, say: 'Open loans and savings' }
    const w = m[1], box = w.startsWith('seq') ? 'seq' : w === 'dice' ? 'dice' : w.startsWith('coin') ? 'coins' : w === 'number line' ? 'line' : w === 'unit circle' || w === 'clock' ? 'circle' : undefined
    return { op: 'open', workspace: w === 'geometry' ? 'geometry' : w.startsWith('prog') ? 'programs' : 'mathbox', set: box ? { box, ...(box === 'circle' ? { circle: w === 'clock' ? 'clock' : 'unit' } : {}) } : undefined, say: `Open ${w}` }
  }
  const known = money(low) ?? series(low)
  if (known) return known
  m = /^(?:roll|throw|toss|flip|simulate)\s+(?:(\d+|[a-z]+)\s+)?(?:(\d+)[- ]sided\s+)?(dice|die|coins?|d(\d+))(?:\s+(?:rolls?|toss(?:es)?|flips?))?(?:\s+(?:for\s+)?(\d[\d ,]*|once|twice)(?:\s*(?:times|x))?)?$/.exec(low)
  if (!m) return null
  const n = m[1] === undefined ? 1 : /^\d/.test(m[1]) ? +m[1] : COUNT[m[1]], tries = m[5] === undefined ? '1' : m[5] === 'once' ? '1' : m[5] === 'twice' ? '2' : m[5].replace(/[ ,]/g, ''), coin = m[3].startsWith('coin'), k = coin ? 'coins' : 'dice'
  if (!n) return null
  return { op: 'open', workspace: 'mathbox', set: { box: k, [`${k}.n`]: String(n), [`${k}.count`]: tries, ...(coin ? {} : { 'dice.sides': m[4] ?? m[2] ?? '6' }), [`${k}.go`]: '1' }, say: coin ? 'Toss coins in the Math Box' : 'Roll dice in the Math Box' }
}
const plain = (t: string) => t.replace(/[^\d.]/g, '').replace(/\.$/, '')
const EVERY: Record<string, string> = { month: '12', week: '52', year: '1', quarter: '4' }
/** "monthly payment on a loan of 200000 at 6% for 30 years" and "save 100 a month at 5% for 10 years". */
function money(low: string): Intent | null {
  let m: RegExpExecArray | null
  const N = '[^\\d\\s]?\\s?(\\d[\\d,]*(?:\\.\\d+)?)', RATE = '\\s+(?:at|with)\\s+(\\d+(?:\\.\\d+)?)\\s*(?:%|percent)(?:\\s+(?:interest|a year|per year|yearly|annual interest))*', TIME = '\\s+(?:for|over)\\s+(\\d+(?:\\.\\d+)?)\\s+years?$'
  if ((m = new RegExp(`^(?:(?:what is|find|calculate)\\s+)?(?:the\\s+)?(?:(monthly|weekly|yearly)\\s+)?(?:payments?\\s+(?:on|for|of)\\s+)?(?:an?\\s+)?(?:loan|mortgage)\\s+of\\s+${N}${RATE}${TIME}`).exec(low))) return { op: 'open', workspace: 'calculator', set: { tool: 'loans', 'money.plan': 'loan', 'loan.find': 'payment', 'loan.start': plain(m[2]), 'loan.rate': m[3], 'loan.count': m[4], 'loan.end': '0', 'loan.comp': 'same', 'loan.when': 'end', 'loan.per': m[1] === 'weekly' ? '52' : m[1] === 'yearly' ? '1' : '12' }, say: 'Payment of a loan' }
  if ((m = new RegExp(`^(?:if i\\s+)?(?:save|saving|invest|investing|put away)\\s+${N}\\s+(?:a|per|every|each)\\s+(month|week|year|quarter)${RATE}${TIME}`).exec(low))) return { op: 'open', workspace: 'calculator', set: { tool: 'loans', 'money.plan': 'save', 'save.find': 'end', 'save.start': '0', 'save.payment': plain(m[1]), 'save.per': EVERY[m[2]], 'save.rate': m[3], 'save.count': m[4], 'save.comp': 'same', 'save.when': 'end' }, say: 'Savings with regular payments' }
  return null
}
/** "sequence a(n) = 2a(n-1) + 1 with a(1) = 1", "plot the sequence n^2" and "fibonacci sequence". */
function series(low: string): Intent | null {
  const go = (a: string, a0: string, first: string, count = '20'): Intent => ({ op: 'open', workspace: 'mathbox', set: { box: 'seq', 'seq.a': a, 'seq.a0': a0, 'seq.b': '', 'seq.b0': '', 'seq.first': first, 'seq.count': count, 'seq.view': 'time' }, say: 'Open the sequence' })
  if (/^(?:(?:plot|graph|show|draw|list)\s+)?(?:the\s+)?fibonacci(?:\s+(?:sequence|numbers))?$/.test(low)) return go('a(n-1) + a(n-2)', '1, 1', '1', '12')
  const m = /^(?:(?:plot|graph|show|draw|list|make)\s+)?(?:the\s+|an?\s+)?sequence\s+(.+?)(?:\s+(?:with|where|when|if|starting\s+(?:with|from|at))\s+(.+))?$/.exec(low)
  if (!m || !/(?<![a-z])n(?![a-z])/.test(m[1])) return null
  const given = [...(m[2] ?? '').matchAll(/a\s*_?\s*\(?\s*(-?\d+)\s*\)?\s*=\s*([^,;=]+?)\s*(?=,|;|\band\b|$)/g)].sort((p, q) => +p[1] - +q[1])
  return go(m[1], given.length ? given.map(g => g[2]).join(', ') : m[2] ?? '', given[0]?.[1] ?? '1')
}
