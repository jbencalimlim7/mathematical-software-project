import type { Intent } from './interpret'

const COUNT: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }
/** Requests for Geometry, Programs and the Math Box. The text is in lower case. Dice are rolled on the page, not here. */
export function labs(low: string): Intent | null {
  let m: RegExpExecArray | null
  if ((m = /^(?:open|go to|switch to|show)\s+(?:the\s+)?(geometry|programs?|programming|math ?box|dice|coins?|number line|unit circle|clock)(?:\s+(?:page|section|workspace|toss|roll))?$/.exec(low))) {
    const w = m[1], box = w === 'dice' ? 'dice' : w.startsWith('coin') ? 'coins' : w === 'number line' ? 'line' : w === 'unit circle' || w === 'clock' ? 'circle' : undefined
    return { op: 'open', workspace: w === 'geometry' ? 'geometry' : w.startsWith('prog') ? 'programs' : 'mathbox', set: box ? { box, ...(box === 'circle' ? { circle: w === 'clock' ? 'clock' : 'unit' } : {}) } : undefined, say: `Open ${w}` }
  }
  m = /^(?:roll|throw|toss|flip|simulate)\s+(?:(\d+|[a-z]+)\s+)?(?:(\d+)[- ]sided\s+)?(dice|die|coins?|d(\d+))(?:\s+(?:rolls?|toss(?:es)?|flips?))?(?:\s+(?:for\s+)?(\d[\d ,]*|once|twice)(?:\s*(?:times|x))?)?$/.exec(low)
  if (!m) return null
  const n = m[1] === undefined ? 1 : /^\d/.test(m[1]) ? +m[1] : COUNT[m[1]], tries = m[5] === undefined ? '1' : m[5] === 'once' ? '1' : m[5] === 'twice' ? '2' : m[5].replace(/[ ,]/g, ''), coin = m[3].startsWith('coin'), k = coin ? 'coins' : 'dice'
  if (!n) return null
  return { op: 'open', workspace: 'mathbox', set: { box: k, [`${k}.n`]: String(n), [`${k}.count`]: tries, ...(coin ? {} : { 'dice.sides': m[4] ?? m[2] ?? '6' }), [`${k}.go`]: '1' }, say: coin ? 'Toss coins in the Math Box' : 'Roll dice in the Math Box' }
}
