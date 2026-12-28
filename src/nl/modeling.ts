import { MODELS } from '../engine/model/topics'
import type { Fields } from '../engine/numerical/topics'
import type { ModelId } from '../engine/numerical/types'
import type { Intent } from './interpret'

const go = (topic: ModelId, fields: Fields, say: string): Intent => ({ op: 'numerical', topic, fields, run: true, say })
const OPEN: [RegExp, ModelId, string?][] = [[/(?:population|logistic|exponential)\s+(?:growth\s+)?models?|newton(?:'s)?\s+law\s+of\s+cooling|population\s+growth/, 'growth'], [/projectile\s+motion|projectiles?|free\s+fall/, 'motion'], [/(?:damped|driven|harmonic)\s+oscillators?|spring[\s-]mass\s+systems?|pendulums?|resonance/, 'swing'],
  [/(?:epidemic|sir|seir|sirs|sis)\s+models?|epidemics?|epidemiology/, 'spread'], [/predator[\s-]+prey(?:\s+models?)?|lotka[\s-]+volterra(?:\s+(?:models?|equations?))?|competing\s+species/, 'species'], [/mixing\s+(?:problems?|tanks?)|pharmacokinetics|(?:drug|medicine)\s+(?:doses?|dosing|levels?)/, 'flow'], [/markov\s+chains?|leslie\s+(?:matrix|matrices|models?)/, 'stages'],
  [/queu(?:e?ing|es?)(?:\s+(?:theory|models?))?|waiting\s+lines?/, 'queue'], [/economic\s+order\s+quantity|eoq|inventory\s+models?/, 'queue', 'stock'], [/(?:my\s+)?own\s+models?|build\s+a\s+model|differential\s+equation\s+models?/, 'ownmodel']]
const V = String.raw`(?:\s*(?:=|is|of|at|:)\s*|\s+)(-?\d+(?:\.\d+)?)`, N = String.raw`(-?\d+(?:\.\d+)?)`
/** Requests for a model of a real situation, or null. A number that is not given keeps the value of the page. */
export function modeling(s0: string): Intent | null {
  const s = s0.trim().replace(/[?.]+$/, '').replace(/^(?:please\s+|can you\s+)+/i, ''), low = s.toLowerCase().replace(/r₀/g, 'r0').replace(/(\d),(?=\d{3}\b)/g, '$1')
  if (/^(?:(?:open|go to|show)\s+)?(?:the\s+)?(?:mathematical\s+)?model+ing(?:\s+(?:page|calculator|tools?))?$/.test(low)) return { op: 'open', workspace: 'modeling', say: 'Open Mathematical Modeling' }
  const plain = low.replace(/^(?:(?:open|go to|show|explain|use|simulate|an?|the|me)\s+)+/, '').replace(/\s+page$/, '')
  for (const [re, topic, method] of OPEN) if (new RegExp(`^(?:${re.source})$`).test(plain)) return { op: 'numerical', topic, fields: method ? { method } : {}, run: false, say: `Open ${MODELS.find(t => t.id === topic)!.name.toLowerCase()}` }
  const t = low.replace(/^(?:(?:simulate|model|show|draw|plot|make|run|solve|what is|find|calculate)\s+)+(?:me\s+)?(?:(?:the|an?)\s+)*/, ''), get = (re: string) => new RegExp(re).exec(t)?.[1], f: Fields = {}, put = (k: string, v?: string) => { if (v !== undefined) f[k] = v }, some = () => Object.keys(f).length > 0
  let m: RegExpExecArray | null
  if ((m = /^(?:(sir|seir|sirs|sis)\s+)?(?:epidemic|model|outbreak|disease)\s+(?:model\s+)?(?:with|where|for)\b/.exec(t))) {
    put('R0', get(`\\br0${V}`) ?? get(`(?:reproduction number|infects?)${V}`)); put('D', get(`${N}\\s+days?\\s+(?:sick|ill|infectious|of (?:sickness|illness))`) ?? get(`(?:sick|ill|infectious) for ${N} days?`)); put('E', get(`${N}\\s+days?\\s+(?:before it spreads|incubation|latent|of incubation)`)); put('imm', get(`${N}\\s*(?:%|percent)\\s+(?:are\\s+)?(?:immune|vaccinated)`)); put('N', get(`${N}\\s+people`) ?? get(`population${V}`))
    if (some()) return go('spread', { method: m[1] ?? (f.E ? 'seir' : 'sir'), ...f }, 'Epidemic')
  }
  if (/^(?:projectile|ball|throw|projectile motion|stone|rock)\b/.test(t) && /\d/.test(t)) {
    put('v', get(`${N}\\s*(?:m\\/s|meters?\\s+(?:per|a)\\s+second|metres?\\s+(?:per|a)\\s+second)`) ?? get(`\\bspeed${V}`)); put('a', get(`${N}\\s*(?:°|deg(?:rees?)?\\b)`) ?? get(`\\bangle${V}`)); put('h', get(`(?:from|height)(?:\\s+(?:of|a height of))?\\s+${N}\\s*(?:m\\b|meters?|metres?)(?!\\s*\\/)`))
    if (f.v) return go('motion', { method: 'throw', ...f }, 'Path of the throw')
  }
  if ((m = /^(logistic|exponential|gompertz)\s+(?:growth|decay|model|population)\s+(?:model\s+)?(?:with|where|for|from)\b/.exec(t))) {
    put('r', get(`(?:\\br|rate|growth rate)${V}(?!\\s*%)`)); put('K', get(`(?:\\bk|limit|capacity)${V}`)); put('P0', get(`(?:\\bp0|start(?:ing)?(?:\\s+(?:at|with|from))?|initial(?:\\s+(?:population|value))?)${V}`)); put('T', get(`(?:until|\\bt)${V}`))
    const pc = get(`(?:rate(?:\\s+of)?|r\\s*=)\\s*${N}\\s*%`); if (pc) f.r = String(+(+pc / 100).toPrecision(12))
    if (some()) return go('growth', { method: m[1] === 'exponential' ? 'exp' : m[1], ...f }, `${m[1][0].toUpperCase()}${m[1].slice(1)} growth`)
  }
  if (/^(?:cooling|coffee|newton(?:'s)?\s+(?:law\s+of\s+)?cooling)\b/.test(t) && /\d/.test(t)) {
    put('T0', get(`(?:from|starts?(?:\\s+at)?)\\s+${N}`)); put('Ts', get(`(?:room(?:\\s+(?:at|of|temperature(?:\\s+of)?))?|surroundings(?:\\s+at)?)\\s+${N}`) ?? get(`in(?:\\s+an?)?\\s+${N}\\s*(?:°|degrees?|deg)?\\s*(?:c\\b)?\\s*(?:room)?`)); put('goal', get(`\\bto\\s+${N}`)); put('k', get(`\\bk${V}`))
    if (f.T0) return go('growth', { method: 'cooling', ...f }, 'Cooling')
  }
  if (/^(?:pendulum)\b/.test(t) && /\d/.test(t)) { put('L', get(`${N}\\s*(?:m\\b|meters?|metres?)`) ?? get(`length${V}`)); put('a0', get(`${N}\\s*(?:°|deg(?:rees?)?\\b)`) ?? get(`angle${V}`)); if (some()) return go('swing', { method: 'pendulum', c: '0', ...f }, 'Pendulum') }
  if (/^(?:spring|damped\s+(?:spring|oscillator)|mass[\s-]spring|spring[\s-]mass)\b/.test(t) && /\d/.test(t)) { put('m', get(`(?:mass|\\bm)${V}`)); put('k', get(`(?:stiffness|constant|\\bk)${V}`)); put('c', get(`(?:damping|\\bc)${V}`)); if (some()) return go('swing', { method: 'spring', ...f }, 'Spring with damping') }
  if (/^(?:queue|waiting line|waiting time|m\/m\/\d+)\b/.test(t) && /\d/.test(t)) {
    put('l', get(`${N}\\s+(?:arrivals?|customers?|people)`) ?? get(`(?:arrivals?|lambda|λ)${V}`)); put('m', get(`(?:serves?|served|mu|μ)${V}`) ?? get(`${N}\\s+served`)); put('c', get(`${N}\\s+(?:counters?|servers?|cashiers?|tellers?)`) ?? get('^m\\/m\\/(\\d+)'))
    if (f.l && f.m) return go('queue', { method: 'open', c: '1', ...f }, 'Waiting line')
  }
  return null
}
