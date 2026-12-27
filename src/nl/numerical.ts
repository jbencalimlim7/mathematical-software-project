import { MathError } from '../engine/errors'
import { topicOf } from '../engine/numerical/topics'
import type { TopicId } from '../engine/numerical/types'
import type { Intent } from './interpret'

type Fields = Record<string, string>
/** The names of the numerical methods as people write them. The first one that fits is used. */
const METHODS: [RegExp, TopicId, string, Fields?][] = [
  [/(?:the\s+)?incremental[\s-]search(?:\s+method)?/, 'roots', 'incremental'], [/m(?:u|ü|ue)ller'?s?\s+method/, 'roots', 'muller'], [/bairstow'?s?(?:\s+method)?/, 'roots', 'bairstow'],
  [/(?:newton'?s?\s+)?divided[\s-]differences?(?:\s+(?:interpolation|polynomial|method|table))*|newton'?s?\s+(?:interpolat(?:ion|ing)(?:\s+polynomial)?|polynomial)/, 'interpolate', 'divided'], [/neville'?s?(?:\s+(?:method|algorithm|interpolation|table))?/, 'interpolate', 'neville'], [/lagrang(?:e|ian)(?:'?s)?\s+(?:interpolat(?:ion|ing)(?:\s+polynomials?)?|polynomials?|method|formula)/, 'interpolate', 'lagrange'],
  [/(?:quadratic|parabolic)\s+interpolation(?:\s+(?:method|search))?/, 'interpolate', 'quadratic'], [/powell'?s?(?:\s+method)?/, 'optimum', 'powell'], [/random\s+search(?:\s+method)?/, 'optimum', 'random'], [/univariate\s+(?:search|method)|coordinate\s+(?:descent|search)/, 'optimum', 'univariate'],
  [/newton(?:'?s)?(?:[\s-]+raphson)?\s+(?:method|iterations?)|newton[\s-]raphson/, 'roots', 'newton'], [/(?:the\s+)?bisection(?:\s+method)?/, 'roots', 'bisection'], [/secant\s+method/, 'roots', 'secant'], [/fixed[\s-]point(?:\s+(?:method|iterations?))+/, 'roots', 'fixed'], [/(?:method\s+of\s+)?(?:false\s+position|regula\s+falsi)(?:\s+method)?/, 'roots', 'falsi'], [/brent'?s?\s+method/, 'roots', 'brent'],
  [/simpson'?s?\s+(?:1\/3\s+)?(?:rule|method)/, 'integral', 'simpson'], [/(?:the\s+)?trapez(?:oid(?:al)?|ium)\s+(?:rule|method)/, 'integral', 'trapezoid'], [/midpoint\s+rule/, 'integral', 'midpoint'], [/romberg(?:'?s)?(?:\s+(?:integration|method|integral))?/, 'integral', 'romberg'], [/gauss(?:ian)?(?:[\s-]legendre)?\s+quadrature|gauss-legendre(?:\s+(?:rule|method))?/, 'integral', 'gauss'], [/monte[\s-]carlo(?:\s+(?:integration|integral|method))?/, 'integral', 'monte'], [/adaptive\s+(?:quadrature|integration)|(?:^|\s)numerical\s+(?:integration|integral)|^numerically\s+integrate/, 'integral', 'adaptive'],
  [/(?:improved|modified)\s+euler(?:'?s)?(?:\s+method)?|heun'?s?\s+method/, 'ode', 'heun'], [/(?:backward|implicit)\s+euler(?:'?s)?(?:\s+method)?/, 'ode', 'beuler'], [/(?:forward\s+|explicit\s+)?euler(?:'?s)?\s+method|forward\s+euler/, 'ode', 'euler'], [/runge[\s-]kutta(?:\s+(?:4|method|of\s+order\s+4))*|rk4(?:\s+method)?/, 'ode', 'rk4'], [/adams(?:[\s-](?:bashforth|moulton))+(?:\s+method)?/, 'ode', 'abm4'], [/dormand[\s-]prince|rk45/, 'ode', 'rk45'],
  [/(?:the\s+)?(?:conjugate\s+gradients?)(?:\s+method)?/, 'optimum', 'cg'], [/(?:the\s+)?(?:gradient|steepest)\s+(?:descent|ascent)(?:\s+method)?/, 'optimum', 'descent'], [/bfgs(?:\s+method)?/, 'optimum', 'bfgs'], [/nelder[\s-]mead(?:\s+method)?/, 'optimum', 'simplex'], [/golden[\s-]section(?:\s+(?:search|method))?/, 'optimum', 'golden'],
  [/richardson(?:'?s)?\s+extrapolation/, 'derivative', 'richardson'], [/central\s+differences?/, 'derivative', 'central'], [/forward\s+differences?/, 'derivative', 'forward'], [/backward\s+differences?/, 'derivative', 'backward'], [/numerical\s+(?:derivative|differentiation)|^numerically\s+differentiate/, 'derivative', 'central'],
  [/(?:natural\s+)?cubic\s+spline(?:\s+interpolation)?/, 'interpolate', 'natural'], [/linear(?:ly)?\s+interpolat(?:e|ion)/, 'interpolate', 'linear'], [/polynomial\s+interpolation|interpolating\s+polynomials?|interpolat(?:e|ion)/, 'interpolate', 'poly'],
  [/crank[\s-]nicolson(?:\s+method)?/, 'pde', 'cn', { kind: 'heat' }], [/(?:the\s+)?heat\s+equation/, 'pde', 'cn', { kind: 'heat' }], [/(?:the\s+)?wave\s+equation/, 'pde', 'leapfrog', { kind: 'wave' }], [/(?:the\s+)?(?:laplace|poisson)(?:'?s)?\s+equation/, 'pde', 'sor', { kind: 'poisson' }], [/(?:the\s+)?finite[\s-]differences?(?:\s+method)?/, 'pde', 'fd', { kind: 'bvp' }], [/(?:the\s+)?finite[\s-]elements?(?:\s+method)?/, 'pde', 'fem', { kind: 'bvp' }],
]
/** Families of methods, which open a topic with its first method of that kind. */
const KINDS: [RegExp, TopicId, string][] = [
  [/(?:the\s+)?roots?(?:\s+of)?(?:\s+(?:the|an?))?\s+(?:equations?|finding|finders?)|root[\s-]finding|bracketing(?:\s+methods?)?/, 'roots', 'bisection'], [/multiple\s+roots?/, 'roots', 'muller'],
  [/(?:one|1|single)[\s-](?:dimension(?:al)?|d|variable)\s+(?:unconstrained\s+)?(?:optimi[sz]ation|search|minimi[sz]ation)/, 'optimum', 'golden'], [/direct\s+(?:search\s+)?methods?/, 'optimum', 'simplex'], [/gradient\s+methods?/, 'optimum', 'descent'], [/(?:(?:multi|multiple|several|two)[\s-]?(?:dimension(?:al)?|d|variable)\s+)?unconstrained\s+optimi[sz]ation|multi[\s-]?(?:dimension(?:al)?|variable)\s+optimi[sz]ation/, 'optimum', 'bfgs'],
]
const NUM = String.raw`-?[\w.+\-*/^()]+`

/** Requests that name a numerical method, or null. */
export function numerical(s0: string, read: (t: string) => string): Intent | null {
  const s = s0.trim().replace(/[?.]+$/, '').replace(/^(?:please\s+)?(?:(?:use|apply|try|run|do|open|show|solve|with|by|using)\s+)+(?:the\s+)?/i, ''), low = s.toLowerCase()
  if (/^(?:go to\s+)?(?:the\s+)?numerical(?:\s+(?:methods?|analysis|page|section))*$/.test(low)) return { op: 'open', workspace: 'numerical', say: 'Open Numerical Methods' }
  // "Open" is part of this name, and not a request to open something
  if (/\bopen\s+methods?$/i.test(s0.trim())) return { op: 'numerical', topic: 'roots', fields: { method: 'newton' }, run: false, say: 'Open roots of equations' }
  for (const [re, topic, method] of KINDS) if (new RegExp(`^(?:${re.source})(?:\\s+(?:page|methods?))?$`).test(low)) { const t = topicOf(topic); return { op: 'numerical', topic, fields: { method }, run: false, say: `Open ${t.name.toLowerCase()}` } }
  let hit: RegExpExecArray | null = null, found: (typeof METHODS)[number] | undefined
  for (const q of METHODS) { hit = q[0].exec(low); if (hit) { found = q; break } }
  if (!hit || !found) return null
  // Two names belong to more than one topic, and the rest of the sentence tells which one is meant
  const best = /\b(?:minimi|maximi|minimum|maximum|lowest|highest|optimi)/.test(low)
  if (found[2] === 'quadratic' && !/\([^()]*,[^()]*\)/.test(low) && (best || /parabolic/.test(low) || /\bfrom\b.*\bto\b/.test(low))) found = [found[0], 'optimum', 'parabola']
  if (found[2] === 'newton' && best) found = [found[0], 'optimum', /\b(?:from|between|on)\b/.test(low) ? 'newton1' : 'newtonmin']
  const [, topic, method, extra] = found, t = topicOf(topic), name = t.methods(extra ?? {}).find(m => m.id === method)!.name, make = (f: Fields, run = true): Intent => ({ op: 'numerical', topic, fields: { method, ...extra, ...f }, run, say: run ? `${name}: ${t.name.toLowerCase()}` : `Fill in the question for ${name}` })
  // The question stands after the name, or before it as in "root of f by bisection"
  const before = s.slice(0, hit.index).replace(/\s*\b(?:by|with|using|use|via|through)\s*(?:the\s+)?$/i, '').trim(), after = s.slice(hit.index + hit[0].length).trim()
  let rest = `${before} ${after}`.trim().replace(/^(?:to\s+)?(?:find|solve|integrate|differentiate|minimi[sz]e|maximi[sz]e|get|calculate|approximate|work out)\s+/i, '').replace(/^(?:for|on|of|to|with|through)\s+/i, '').replace(/^(?:to\s+)?(?:find|solve|integrate|differentiate|minimi[sz]e|maximi[sz]e)\s+/i, '')
  rest = rest.replace(/^(?:the\s+)?(?:roots?|zeros?|integral|area|derivative|minimum|maximum|lowest\s+point|highest\s+point|solution|function|equation|points?|value)\s+(?:of|for|under|through)?\s*/i, '').trim()
  const f: Fields = {}, take = (re: RegExp, ...k: string[]) => { const m = re.exec(rest); if (!m) return false; k.forEach((q, i) => { f[q] = read(m[i + 1]) }); rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`.trim(); return true }
  if (!rest) return make({}, false)
  const word = (q: string) => new RegExp(String.raw`(?:,\s*|\s+)?\b${q}`, 'i')
  if (topic === 'interpolate') {
    const pts = [...rest.matchAll(/\(\s*([^(),]+)\s*,\s*([^(),]+)\s*\)/g)]
    if (pts.length < 2) throw new MathError('Give the points, such as interpolate (1, 2), (2, 3), (4, 1) at 3', 'syntax')
    const at = /\b(?:at|for)\s+(?:[a-z]\s*=\s*)?(.+)$/i.exec(rest.slice(pts[pts.length - 1].index! + pts[pts.length - 1][0].length)), x = pts.map(p => read(p[1])), y = pts.map(p => read(p[2]))
    return make({ source: 'points', x: x.join(', '), y: y.join(', '), at: at ? read(at[1]) : `(${x[0]} + ${x[1]})/2` })
  }
  if (topic === 'pde') return make({}, false)
  const h = take(word(String.raw`(?:with|and|using)?\s*(?:a\s+)?(?:step(?:\s*size|\s*length)?(?:\s*=\s*|\s+(?:of\s+)?)(?:h\s*=\s*)?|h\s*=\s*)(${NUM})`), 'h')
  if (!h || topic === 'derivative') { if (!take(word(String.raw`(?:with|using|and)?\s*n\s*=\s*(${NUM})`), 'n')) take(word(String.raw`(?:with|using|in|and)\s+(\d+)\s+(?:random\s+)?(?:strips|steps|points|sub-?intervals|intervals|panels|slices|samples)`), 'n') }
  if (topic === 'ode') {
    take(word(String.raw`(?:from\s+${NUM}\s+)?(?:up\s+to|until|to|at)\s+(?:[a-z]\s*=\s*)?(${NUM})$`), 'b') || take(word(String.raw`(?:up\s+to|until|to|at)\s+(?:[a-z]\s*=\s*)?(${NUM})(?=\s|,|$)`), 'b')
    const parts = rest.replace(/\s+(?:with|where|when|if|given|and)\s+(?:that\s+)?/gi, ', ').split(/\s*[,;]\s*(?![^()]*\))/).filter(Boolean), start = parts.filter(p => /^[a-z]\s*'*\s*\([^()]*\)\s*=/i.test(p)), eq = parts.filter(p => !start.includes(p))
    if (!start.length) throw new MathError("Add the starting value, such as Euler's method for y' = x + y, y(0) = 1", 'syntax')
    const at = /\(([^()]*)\)/.exec(start[0])![1], b = f.b ?? `${at} + 1`, step = f.h, n = f.n ?? (step ? String(Math.max(1, Math.round((Number(b) - Number(at)) / Number(step))) || 10) : '10')
    return make({ f: eq.join('\n'), start: start.join(', '), b, n })
  }
  const from = take(word(String.raw`(?:from|between|on|over|in)\s+\[?\s*(.+?)\s*(?:\bto\b|\band\b|,)\s*([^\s\]]+|-?\s*\w+)\s*\]?(?=\s+(?:start|with|at|near)|\s*$|,)`), 'a', 'b')
  if (topic === 'roots' || topic === 'optimum') {
    const start = word(String.raw`(?:start(?:ing)?\s+(?:at|from|near|with|value)|near|from|at)\s+(?:[a-z]\s*=\s*)?\(?\s*((?:-?[\w.+*/^-]+)(?:\s*,\s*-?[\w.+*/^-]+)*)\s*\)?\s*$`).exec(rest)
    if (start) { f.start = start[1].trim(); rest = rest.slice(0, start.index).trim() }
  }
  if (topic === 'derivative') take(word(String.raw`(?:at|near)\s+(?:[a-z]\s*=\s*)?(${NUM})\s*$`), 'at')
  if (topic === 'integral' && !from) throw new MathError(`Add the limits, such as ${hit[0]} for ${rest || 'x^2'} from 0 to 1`, 'syntax')
  f.f = read(rest.replace(/\s*,\s*$/, '').replace(/\s*d[a-z]$/, m => (topic === 'integral' ? '' : m)))
  if (method === 'bairstow') return make(f)
  if (topic === 'roots') { if (f.start && !from) { f.a = `${f.start} - 1`; f.b = `${f.start} + 1` } else if (!from) { if (t.methods({}).find(m => m.id === method) && ['incremental', 'bisection', 'falsi', 'brent', 'muller'].includes(method)) throw new MathError(`Add an interval, such as ${hit[0]} for ${rest} from 0 to 2`, 'syntax'); f.a = '0'; f.b = '2' } }
  if (topic === 'optimum') { f.goal = /maxim|highest|ascent/.test(low) ? 'max' : 'min'; const inside = ['golden', 'parabola', 'newton1'].includes(method); if (inside && !from) throw new MathError(`Add an interval, such as ${hit[0]} for ${rest} from 0 to 3`, 'syntax'); if (!f.start && !inside) f.start = [...new Set(f.f.match(/(?<![a-zA-Z])[a-df-hj-z](?![a-zA-Z(])/g) ?? ['x'])].map(() => '1').join(', ') }
  if (topic === 'derivative' && !f.at) throw new MathError(`Add the point, such as ${hit[0]} of ${rest} at x = 1`, 'syntax')
  return make(f)
}
