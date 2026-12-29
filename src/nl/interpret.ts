import { MathError } from '../engine/errors'
import { FUNCTIONS, reserved } from '../engine/functions'
import { latexToText, looksLikeLatex } from '../engine/latexInput'
import { GREEK, parse } from '../engine/parser'
import { findUnit } from '../engine/units'
import { type Exchange, findCurrency, isSign } from '../engine/currency'
import { names, type Scope } from '../engine/evaluate'
import type { SolverId } from '../engine/cas'
import { type Expr, contains, freeSyms } from '../engine/ast'
import { classify } from '../graph/model'
import { calcName } from '../state/data'
import { statistics } from './statistics'
import { ORDINAL, wordsToMath } from './words'
import { labs } from './labs'
import { numerical } from './numerical'
import { optimize } from './optimize'
import { automata } from './automata'
import { abstract } from './abstract'
import { complex } from './complex'
import { discrete } from './discrete'
import { shapes } from './shapes'
import { special } from './special'
import { charts } from './charts'
import { modeling } from './modeling'
import { research } from './research'
import { laplace } from './laplace'
import { signals } from './signals'
import { circuits } from './circuits'
import { chemistry } from './chemistry'
import { mechanics } from './mechanics'
import { control } from './control'
import { wavelets } from './wavelets'
import { conversion, measures } from './units'
import { tensors } from './tensors'
import { graphs } from './graphs'
import { numbers } from './numbers'
import type { BenchId, TopicId } from '../engine/numerical/types'

/**
 * What a sentence asks for. An Intent never carries a computed value, only the
 * operation and its operands. A language model added later would produce these same objects.
 */
export type Intent =
  | { op: 'evaluate'; expr: string; domain: Domain; say: string }
  | { op: 'graph'; items: string[]; range?: [string, string]; three: boolean; say: string }
  | { op: 'analyze'; expr: string; say: string }
  | { op: 'area'; f: string; g: string; range?: [string, string]; say: string }
  | { op: 'matrix'; id: string; A: string; B?: string; k?: string; say: string }
  | { op: 'steps'; expr: string; variable: string; say: string }
  | { op: 'convert'; value: string; from: string; to: string; say: string }
  /** Money. The rate is looked up outside the engine and added before the calculation. */
  | { op: 'currency'; value: string; from: string; to: string; rate?: Exchange; say: string }
  | { op: 'base'; expr: string; base: number; say: string }
  | { op: 'setting'; key: 'angle' | 'theme' | 'digits'; value: string; say: string }
  | { op: 'open'; workspace: 'home' | 'cas' | 'calculator' | 'graph' | 'graph3d' | 'matrix' | 'stats' | 'geometry' | 'programs' | 'mathbox' | 'numerical' | 'automata' | 'optimize' | 'networks' | 'charts' | 'features' | 'notebook' | BenchId; set?: Record<string, string>; say: string }
  /** Opens a solver of the Computer Algebra System, for a question that has no form in the calculator. */
  | { op: 'solver'; id: SolverId; fields: { f: string; g?: string; v?: string; a?: string; b?: string; n?: string; c?: string }; say: string }
  /** Fills in a topic of the Numerical page or the Optimization page, and runs it when the question is complete. */
  | { op: 'numerical'; topic: TopicId; fields: Record<string, string>; run: boolean; say: string }
  /** Fills in a page of the Statistics section and opens it. */
  | { op: 'stats'; set: Record<string, string>; say: string }
  | { op: 'unsupported'; phase: string; say: string }
export type Domain = 'arithmetic' | 'algebra' | 'calculus' | 'matrix' | 'statistics' | 'probability'

const MATRIX_OPS: [RegExp, string][] = [
  [/\bpseudo[\s-]?inverse\b/, 'pinv'], [/\binverse\b|\binvert\b/, 'inverse'], [/\bdeterminant\b|\bdet\b/, 'det'], [/\beigen\s?(?:values?|vectors?)\b/, 'eigen'], [/\bcharacteristic\s+polynomial\b/, 'charpoly'], [/\bminimal\s+polynomial\b/, 'minpoly'],
  [/\b(?:singular\s+values?|svd)\b/, 'svd'], [/\bcholesky\b/, 'cholesky'], [/\bldl\b/, 'ldl'], [/\bp?lu\b/, 'plu'], [/\bqr\b/, 'qr'], [/\bschur\b/, 'schur'], [/\bjordan\b(?!.*elimination)/, 'jordan'], [/\bhessenberg\b/, 'hessenberg'], [/\bpolar\s+decomposition\b/, 'polar'],
  [/\bdiagonali[sz]e|\bdiagonali[sz]ation\b/, 'eigdecomp'], [/\breduced\s+row|\brref\b|\brow\s+reduce/, 'rref'], [/\brow\s+echelon\b|\bref\b/, 'ref'], [/\bconjugate\s+transpose\b/, 'ctranspose'], [/\btranspose\b/, 'transpose'],
  [/\bgram[\s-]?schmidt\b|\borthogonali[sz]e/, 'gram-schmidt'], [/\b(?:null|column|row)\s*space\b|\bsubspaces?\b|\bkernel\b/, 'spaces'], [/\blinear(?:ly)?\s+independen/, 'independence'], [/\bproperties\b|\bcondition\s+number\b|\brank\b|\btrace\b|\bnullity\b|\bpositive\s+definite\b|\bnorms?\b/, 'properties'],
  [/\bmatrix\s+exponential\b|\bexponential\b/, 'expm'], [/\bmatrix\s+log(?:arithm)?\b/, 'logm'], [/\bmatrix\s+square\s+root\b/, 'sqrtm'],
]
const LATER: [RegExp, string][] = [
  [/^(?:give\s+me\s+)?(?:a\s+hint|hints?|practi[cs]e\s+(?:problems?|questions?|exercises?)|check\s+my\s+(?:answer|work|solution))\b/i, 'Hints, practice and checking your own answers come with a later part'],
]
const FILLER = /^(?:(?:hey|hi|ok|okay|so|now|and|then|please|also|could you|can you|would you|will you|kindly|i want to|i want|i need to|i need|i'd like to|help me|let's|let us|show me|tell me|give me|find me)\b[\s,]*)+/i
const REF = /\b(?:(?:this|that|the)\s+(?:result|answer|last (?:one|result|answer)|expression|function|equation|matrix)|it|that|this)\b/i

export interface NlContext {
  scope: Scope
  /** Most recent expression, for "graph it" and "differentiate that". */
  last?: string
  matrices: string[]
  lastMatrix?: string
  /** Names of the columns in the data table. */
  columns?: string[]
}

const clean = (s: string) => s.trim().replace(/^(?:the\s+)?(?:function|expression|equation|curve|graph|polynomial|value|number|matrix)s?\s+(?:of\s+)?(?=\S)/i, '').replace(/^of\s+/i, '').trim()

/** Natural language to Intent. Throws MathError with a suggestion when the request is not understood. */
export function interpret(input: string, ctx: NlContext): Intent {
  let s = input.trim().replace(/[’‘]/g, "'").replace(/\s+/g, ' ')
  if (!s) throw new MathError('Type a calculation or a request', 'syntax')
  const n = names(ctx.scope)
  const read = (t: string): string => {
    t = clean(t)
    if (!t || REF.test(t) && t.replace(REF, '').trim() === '') { if (!ctx.last) throw new MathError('There is no earlier result to refer to yet'); return ctx.last }
    if (looksLikeLatex(t)) return latexToText(t)
    const w = wordsToMath(t.replace(new RegExp(REF.source, 'gi'), () => `(${ctx.last ?? 'Ans'})`))
    checkWords(w, n)
    parse(w, n)
    return w
  }
  const study = research(s)
  if (study) return study
  const best = optimize(s, read, ctx.scope)
  if (best) return best
  const method = numerical(s, read)
  if (method) return method
  const machine = automata(s) ?? graphs(s) ?? circuits(s) ?? control(s) ?? mechanics(s) ?? chemistry(s) ?? wavelets(s) ?? laplace(s) ?? signals(s) ?? measures(s, Object.keys(ctx.scope.vars)) ?? numbers(s, read) ?? discrete(s, read) ?? shapes(s, read) ?? complex(s, read) ?? tensors(s, read) ?? abstract(s, read) ?? special(s, read) ?? modeling(s) ?? charts(s, ctx.columns ?? [])
  if (machine) return machine
  const ode = odeIntent(s)
  if (ode) return ode
  // Plain mathematics needs no interpretation.
  const direct = tryMath(s, ctx)
  if (direct) return direct
  s = s.replace(FILLER, '').replace(/[?.]+$/, '').trim()
  s = s.replace(/^(?:what(?:'s| is| are)|calculate|compute|evaluate|work out|find|determine|get|how much is)\s+(?:the\s+)?(?:value\s+of\s+)?/i, '').trim()
  const low = s.toLowerCase()
  let m: RegExpExecArray | null

  for (const [re, say] of LATER) if (re.test(low)) return { op: 'unsupported', phase: say, say }

  // settings and navigation
  if ((m = /\b(?:use|switch to|set|change to|in)\b.*\b(degrees?|radians?|gradians?|grads?)(?:\s+mode)?$/.exec(low)) && !/\d/.test(low)) { const v = m[1].startsWith('d') ? 'deg' : m[1].startsWith('r') ? 'rad' : 'grad'; return { op: 'setting', key: 'angle', value: v, say: `Angle mode: ${v.toUpperCase()}` } }
  if ((m = /\b(dark|light)\s+(?:mode|theme)\b/.exec(low))) return { op: 'setting', key: 'theme', value: m[1], say: `${m[1][0].toUpperCase()}${m[1].slice(1)} theme` }
  if ((m = /\b(\d+)\s+(?:significant\s+)?(?:digits|figures)$/.exec(low)) && /^(?:use|set|show|with)\b/.test(low)) return { op: 'setting', key: 'digits', value: m[1], say: `Show ${m[1]} significant digits` }
  const lab = labs(low)
  if (lab) return lab
  if (/^(?:(?:open|go to|show)\s+)?(?:(?:the|my|a)\s+)*(?:research\s+)?notebooks?$/.test(low)) return { op: 'open', workspace: 'notebook', say: 'Open the research notebook' }
  if (/^(?:(?:open|go to|show)\s+)?(?:(?:all|the|list of)\s+)*features(?:\s+(?:page|list))?$/.test(low)) return { op: 'open', workspace: 'features', say: 'Open all features' }
  if ((m = /^(?:open|go(?: to)?|switch to|show)\s+(?:the\s+)?(home|start|cas|computer algebra|algebra|solvers?)(?:\s+(?:page|system|section|workspace))*$/.exec(low))) return { op: 'open', workspace: /^(?:home|start)/.test(m[1]) ? 'home' : 'cas', say: `Open ${m[1]}` }
  if ((m = /^(?:open|go to|switch to|show)\s+(?:the\s+)?((?:ultra)?calc(?:ulator)?|(?:3d|three[\s-]dimensional)\s+graph(?:ing|s)?|(?:2d\s+)?graph(?:ing|s)?|matri(?:x|ces)|statistics|stats|data(?:\s+table)?|regression|distributions?|probability|tests)(?:\s+(?:workspace|workbench|calculator|section|page))?$/.exec(low))) {
    const page = { r: 'fit', t: 'tests', p: 'prob' }[m[1][0]] ?? (m[1].startsWith('dist') ? 'dist' : undefined), w = /^(?:ultra)?calc/.test(m[1]) ? 'calculator' : /^(?:3d|three)/.test(m[1]) ? 'graph3d' : /graph/.test(m[1]) ? 'graph' : m[1][0] === 'm' ? 'matrix' : 'stats'
    return { op: 'open', workspace: w, set: w === 'stats' && !m[1].startsWith('three') ? { tab: page ?? 'describe' } : undefined, say: `Open ${m[1]}` }
  }
  const st = statistics(s, ctx.columns ?? [])
  if (st) return st

  // units: convert 5 miles to km
  if ((m = /^(?:convert\s+)?(-?[\d.,/ ]+?(?:e-?\d+)?)\s*([a-z°²³/·' ]+?[²³23]?)\s+(?:to|in|into|as)\s+([a-z°²³/· ]+?[²³23]?)$/i.exec(wordsNum(s)))) {
    const a = findUnit(m[2].replace('°', '').trim()), b = findUnit(m[3].replace('°', '').trim())
    if (a && b) return { op: 'convert', value: m[1].replace(/,/g, '').trim(), from: a.id, to: b.id, say: `Convert ${m[1].trim()} ${a.id} to ${b.id}` }
  }
  const change = conversion(s) ?? conversion(wordsNum(s))
  if (change) return change
  const cash = money(s) ?? money(wordsNum(s))
  if (cash) return cash
  if ((m = /^(?:convert\s+)?(.+?)\s+(?:to|in|into|as)\s+(binary|octal|hexadecimal|hex|decimal|base\s+(\d+))$/i.exec(s))) {
    const base = m[3] ? +m[3] : { binary: 2, octal: 8, hexadecimal: 16, hex: 16, decimal: 10 }[m[2].toLowerCase()]!
    if (base < 2 || base > 36) throw new MathError('The base must be from 2 to 36')
    const e = read(m[1])
    return base === 10 ? { op: 'evaluate', expr: `approx(${e})`, domain: 'arithmetic', say: 'Decimal value' } : { op: 'base', expr: e, base, say: `Convert to base ${base}` }
  }
  if ((m = /^(?:(?:calculate|show|write|give)\s+)?(.*?)\s*(?:as a decimal|numerically|in decimals?|approximately)$/i.exec(s))) { const e = read(m[1]); return { op: 'evaluate', expr: `approx(${e})`, domain: 'arithmetic', say: 'Decimal value' } }

  const more = severalLetters(s, read)
  if (more) return more

  // area between curves
  if ((m = /^area\s+(?:between|enclosed by|bounded by)\s+(?:the\s+)?(?:curves?\s+|graphs?\s+)?(?:of\s+)?(.+?)\s+and\s+(.+?)(?:\s+(?:from|between)\s+(.+?)\s+(?:to|and)\s+(.+))?$/i.exec(s))) {
    const strip = (t: string) => read(t).replace(/^y\s*=\s*/, '')
    return { op: 'area', f: strip(m[1]), g: strip(m[2]), range: m[3] ? [bound(read, m[3]), bound(read, m[4])] : undefined, say: 'Area between two curves' }
  }

  // systems: solve x + y = 3 and x - y = 1
  if ((m = /^solve\s+(?:the\s+)?(?:system\s+(?:of\s+equations\s+)?(?:of\s+)?)?(.+?)(?:\s+for\s+([a-z](?:\s*(?:,|and)\s*[a-z])*))?$/i.exec(s)) && (m[1].match(/=|\bequals?\b/gi)?.length ?? 0) > 1) {
    const eqs = m[1].split(/\s*(?:,|;|\band\b)\s*/i).filter(Boolean).map(read)
    const vars = m[2] ? m[2].split(/\s*(?:,|and)\s*/) : [...new Set(eqs.flatMap(e => [...freeSyms(parse(e, n))]))].sort()
    return { op: 'evaluate', expr: `solve({${eqs.join(', ')}}, {${vars.join(', ')}})`, domain: 'algebra', say: `Solve ${eqs.length} equations for ${vars.join(', ')}` }
  }
  // matrix requests, when an operand really is a matrix
  const mi = matrixIntent(s, low, ctx)
  if (mi) return mi

  if ((m = /^(?:solve|roots?(?:\s+of)?|zeros?(?:\s+of)?|solutions?(?:\s+(?:of|to))?)\s+(.+?)(?:\s+for\s+([a-z]\w*))?$/i.exec(s))) {
    const e = read(m[1]), v = m[2] ?? pick(e, n)
    return { op: 'evaluate', expr: `solve(${e}, ${v})`, domain: 'algebra', say: `Solve for ${v}` }
  }

  // graphs
  if ((m = /^(?:plot|graph|draw|sketch|visuali[sz]e|show (?:the |a )?graph of)\s+(?:the\s+)?(?:graphs?\s+of\s+)?(?:the\s+)?(?:(?:functions?|surface|curves?|circle|ellipse|parabola|hyperbola|line|sphere|plane|equation|inequality|region|points?)\s+)?(.+)$/i.exec(s))) {
    let body = m[1], range: [string, string] | undefined, deep = false
    if ((m = /\s+in\s+(?:3d|three dimensions|space)$/i.exec(body))) { deep = true; body = body.slice(0, m.index) }
    const r = /\s+(?:from|between|for\s+x\s+from)\s+(?:x\s*=\s*)?(.+?)\s+(?:to|and)\s+(.+)$/i.exec(body)
    if (r) { range = [bound(read, r[1]), bound(read, r[2])]; body = body.slice(0, r.index) }
    const parts = REF.test(body) && !/\band\b/.test(body) ? [body] : splitTop(body)
    const items = parts.map(read), three = deep || items.some(e => { try { return classify(e, ctx.scope).three } catch { return freeSyms(parse(e, n)).has('z') } })
    return { op: 'graph', items, range, three, say: `Graph ${items.join(' and ')}${range ? ` from ${range[0]} to ${range[1]}` : ''}` }
  }
  if ((m = /^(?:analy[sz]e|(?:local\s+)?(?:maxim(?:a|um)|minim(?:a|um)|extrema|critical points?|inflection points?|asymptotes?|intercepts?|domain(?:\s+and\s+range)?|range)(?:\s+(?:and|or)\s+(?:maxim(?:a|um)|minim(?:a|um)|range))?\s+(?:of|for))\s+(.+)$/i.exec(s))) return { op: 'analyze', expr: read(m[1]).replace(/^y\s*=\s*/, ''), say: 'Analyze the function' }

  // calculus
  if ((m = /^(?:(left|right)[\s-]*(?:hand(?:ed)?\s+)?)?lim(?:it)?\s+(?:of\s+)?(.+?)\s+(?:as|when|for)\s+([a-z])\s*(?:→|->|approaches|goes\s+to|tends\s+to|to)\s*(.+?)(?:\s+from\s+(?:the\s+)?(left|right|above|below))?$/i.exec(s)) || (m = /^(?:(left|right)[\s-]*(?:hand(?:ed)?\s+)?)?lim(?:it)?\s+as\s+([a-z])\s*(?:→|->|approaches|goes\s+to|tends\s+to|to)\s*(.+?)\s+of\s+(.+)$/i.exec(s))) {
    const late = m.length > 5, f = read(late ? m[2] : m[4]).replace(/^y\s*=\s*/, ''), v = late ? m[3] : m[2], a = bound(read, late ? m[4] : m[3]), from = (m[1] ?? (late ? m[5] : undefined))?.toLowerCase(), side = !from ? '' : /right|above/.test(from) ? ', 1' : ', -1'
    return { op: 'evaluate', expr: `limit(${f}, ${v}, ${a}${side})`, domain: 'calculus', say: `Limit as ${v} approaches ${a.replace('inf', '∞')}${side && ` from the ${side === ', 1' ? 'right' : 'left'}`}` }
  }
  if ((m = /^(?:find\s+)?(?:the\s+)?(taylor|maclaurin|power)?\s*(?:series|polynomial)(?:\s+expansion)?\s+(?:of|for)\s+(.+?)(?:\s+(?:around|about|at|near|centered at|centred at)\s+(?:([a-z])\s*=\s*)?(.+?))?(?:\s*,?\s*(?:up\s+)?to\s+(?:the\s+)?(?:(?:order|degree|power)\s+)?(\w+?)(?:th|rd|nd|st)?(?:\s+(?:order|degree|power|terms?))?)?$/i.exec(s))) {
    const e = read(m[2]).replace(/^y\s*=\s*/, ''), v = m[3] ?? pick(e, n), a = m[4] ? read(m[4]) : '0', k = m[5] ? read(m[5]) : '5'
    return { op: 'evaluate', expr: `series(${e}, ${v}, ${a}, ${k})`, domain: 'calculus', say: `Series around ${v} = ${a}, up to the power ${k}` }
  }
  if ((m = /^(?:(?:find\s+)?(?:the\s+)?partial\s+fractions?(?:\s+(?:decomposition|expansion))?\s+(?:of|for)\s+(.+)|(?:split|decompose|write|expand)\s+(.+?)\s+(?:in|into|as|with)\s+partial\s+fractions?)$/i.exec(s))) { const e = read(m[1] ?? m[2]); return { op: 'evaluate', expr: `apart(${e}, ${pick(e, n)})`, domain: 'algebra', say: 'Partial fractions' } }
  if ((m = /^(?:(?:show|give)?\s*(?:the\s+)?steps?\s+(?:for|to|of)\s+)(?:the\s+)?(?:differentiat\w+|derivative\s+of)\s+(.+)$/i.exec(s))) { const e = read(m[1]); return { op: 'steps', expr: e, variable: pick(e, n), say: 'Differentiate, with steps' } }
  if ((m = /^(?:(\w+)\s+derivative\s+of|derivative\s+of|differentiate|d\s*\/\s*dx(?:\s+of)?)\s+(.+?)(?:\s+(twice))?(?:\s+with\s+respect\s+to\s+([a-z]\w*))?(?:\s+at\s+(?:[a-z]\s*=\s*)?(.+))?$/i.exec(s)) && (!m[1] || m[1].toLowerCase() in ORDINAL || m[1].toLowerCase() === 'partial')) {
    const e = read(m[2]).replace(/^y\s*=\s*/, ''), v = m[4] ?? pick(e, n), k = m[3] ? 2 : m[1] ? ORDINAL[m[1].toLowerCase()] ?? 1 : 1
    if (m[5]) { const f = k > 1 ? `diff(${e}, ${v}, ${k - 1})` : e; return { op: 'evaluate', expr: `diffat(${f}, ${v}, ${read(m[5])})`, domain: 'calculus', say: `Derivative with respect to ${v} at ${v} = ${read(m[5])}` } }
    return k === 1 ? { op: 'steps', expr: e, variable: v, say: `Differentiate with respect to ${v}` } : { op: 'evaluate', expr: `diff(${e}, ${v}, ${k})`, domain: 'calculus', say: `Derivative of order ${k} with respect to ${v}` }
  }
  if ((m = /^(?:(?:definite\s+|indefinite\s+)?integral\s+of|integrate|anti-?derivative\s+of|area under)\s+(.+?)(?:\s+(?:d|with\s+respect\s+to\s+)([a-z]))?(?:\s+(?:from|between)\s+(?:[a-z]\s*=\s*)?(.+?)\s+(?:to|and)\s+(.+))?$/i.exec(s))) {
    const e = read(m[1]).replace(/^y\s*=\s*/, ''), v = m[2] ?? pick(e, n)
    if (!m[3]) return { op: 'evaluate', expr: `integral(${e}, ${v})`, domain: 'calculus', say: `Integrate with respect to ${v}` }
    const [a, b] = [bound(read, m[3]), bound(read, m[4])]
    return { op: 'evaluate', expr: `integral(${e}, ${v}, ${a}, ${b})`, domain: 'calculus', say: `Integrate with respect to ${v} from ${a} to ${b}` }
  }
  if ((m = /^(sum|product)\s+of\s+(.+?)\s+(?:for\s+([a-z])\s+)?(?:from|for)\s+(?:([a-z])\s*(?:=|from)?\s*)?(-?\w+)\s+to\s+(-?\w+)$/i.exec(s))) {
    const e = read(m[2]), v = m[3] ?? m[4] ?? pick(e, n)
    return { op: 'evaluate', expr: `${m[1].toLowerCase() === 'sum' ? 'sum' : 'prod'}(${e}, ${v}, ${read(m[5])}, ${read(m[6])})`, domain: 'calculus', say: `${m[1]} over ${v}` }
  }
  // algebra and integers
  if ((m = /^(simplify|expand|multiply out|factori[sz]e|factor)\s+(.+)$/i.exec(s))) { const f = /^s/i.test(m[1]) ? 'simplify' : /^f/i.test(m[1]) ? 'factor' : 'expand'; return { op: 'evaluate', expr: `${f}(${read(m[2])})`, domain: 'algebra', say: `${f[0].toUpperCase()}${f.slice(1)}` } }
  if ((m = /^prime\s+factor(?:s|i[sz]ation)?\s+(?:of\s+)?(.+)$/i.exec(s))) return { op: 'evaluate', expr: `factorint(${read(m[1])})`, domain: 'arithmetic', say: 'Prime factorization' }
  if ((m = /^is\s+(.+?)\s+(?:a\s+)?prime(?:\s+number)?$/i.exec(s))) return { op: 'evaluate', expr: `isprime(${read(m[1])}) = 1`, domain: 'arithmetic', say: 'Prime test' }
  if ((m = /^(greatest common (?:divisor|factor)|gcd|gcf|hcf|highest common factor|least common multiple|lowest common multiple|lcm)\s+(?:of\s+)?(.+)$/i.exec(s))) { const f = /^(?:l)/i.test(m[1]) ? 'lcm' : 'gcd'; return { op: 'evaluate', expr: `${f}(${listOf(m[2], read)})`, domain: 'arithmetic', say: f === 'gcd' ? 'Greatest common divisor' : 'Least common multiple' } }
  if ((m = /^(sample\s+standard\s+deviation|standard\s+deviation|sample\s+variance|variance|mean|average|median|mode|maximum|minimum|sum|total)\s+(?:of\s+)?(.+)$/i.exec(s)) && (/,|\band\b/.test(m[2]) || column(m[2], ctx))) {
    const f: Record<string, string> = { mean: 'mean', average: 'mean', median: 'median', mode: 'mode', variance: 'variance', 'sample variance': 'svariance', 'standard deviation': 'stdev', 'sample standard deviation': 'sstdev', maximum: 'max', minimum: 'min', sum: 'total', total: 'total' }
    const k = m[1].toLowerCase().replace(/\s+/g, ' ')
    return { op: 'evaluate', expr: column(m[2], ctx) ? `${f[k]}(${column(m[2], ctx)})` : `${f[k]}({${listOf(m[2].replace(/^[({[]|[)}\]]$/g, ''), read)}})`, domain: 'statistics', say: `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()}${k === 'standard deviation' || k === 'variance' ? ' (population)' : ''}` }
  }
  if ((m = /^(?:(?:number\s+of\s+)?(combinations?|permutations?)|(?:how\s+many\s+)?ways\s+to\s+(choose|arrange))\s+(?:of\s+)?(.+?)\s+(?:taken\s+)?(?:choose|items?\s+from|from|out\s+of|taken|at a time)\s*(.+?)(?:\s+at\s+a\s+time)?$/i.exec(s))) {
    const f = /^p|^arr/i.test(m[1] ?? m[2]) ? 'nPr' : 'nCr', flip = /from|out\s+of/i.test(s), a = read(m[3]), b = read(m[4])
    return { op: 'evaluate', expr: flip ? `${f}(${b}, ${a})` : `${f}(${a}, ${b})`, domain: 'probability', say: f === 'nCr' ? 'Combinations' : 'Permutations' }
  }
  if ((m = /^round\s+(.+?)\s+to\s+(\w+)\s+(decimal|significant)/i.exec(s))) return { op: 'evaluate', expr: `${m[3].toLowerCase() === 'decimal' ? 'round' : 'roundsig'}(${read(m[1])}, ${read(m[2])})`, domain: 'arithmetic', say: 'Round' }

  // everything else: a spoken formula
  try { const e = read(s); return { op: 'evaluate', expr: e, domain: 'arithmetic', say: 'Calculate' } } catch (err) {
    const w = /[a-z]{4,}/i.exec(s.replace(new RegExp(Object.keys(FUNCTIONS).filter(reserved).join('|'), 'g'), ''))
    if (w) throw new MathError(`I didn't understand "${input.trim()}". Try something like "derivative of x^2 sin x", "plot x^2 from -3 to 3", or "determinant of A".`, 'syntax')
    throw err
  }
}
/** Continuity, convergence, and calculus with several letters. These have pages of their own. */
function severalLetters(s: string, read: (t: string) => string): Intent | null {
  let m: RegExpExecArray | null
  const to = (id: SolverId, fields: Extract<Intent, { op: 'solver' }>['fields'], say: string): Intent => ({ op: 'solver', id, fields, say }), fun = (t: string) => read(t).replace(/^y\s*=\s*/, ''), at = (t?: string) => (t ? { a: read(t.replace(/^[a-z]\s*=\s*/i, '')) } : {})
  if ((m = /^(?:is|check (?:if|whether)|test (?:if|whether))\s+(.+?)\s+(?:is\s+)?continuous(?:\s+(?:at|when|where|for)\s+(.+))?$/i.exec(s)) || (m = /^(?:where\s+is|when\s+is)\s+(.+?)\s+(?:dis)?continuous$/i.exec(s)) || (m = /^(?:continuity|discontinuit(?:y|ies)|holes?(?:\s+and\s+jumps?)?|jumps?)\s+(?:of|in|for)\s+(.+?)(?:\s+at\s+(.+))?$/i.exec(s))) return to('continuity', { f: fun(m[1]), ...at(m[2]) }, 'Test for continuity')
  if ((m = /^(?:does|do|will|test (?:if|whether))\s+(?:the\s+)?(?:infinite\s+)?(?:sum|series)\s+(?:of\s+)?(.+?)(?:\s+(?:for\s+\w+\s+)?from\s+(?:([a-z])\s*=\s*)?(-?\d+)(?:\s+to\s+(?:inf\w*|∞))?)?\s+(?:converges?|diverges?)$/i.exec(s))) { const f = read(m[1]), v = m[2] ?? ['k', 'n', 'i', 'j', 'm'].find(l => new RegExp(`(?<![a-z])${l}(?![a-z])`).test(f)) ?? 'k'; return to('sum', { f, v, a: m[3] ?? '1', b: 'inf' }, 'Test the sum for convergence') }
  const area = /^(?:(?:find|calculate)\s+)?(?:the\s+)?(?:double\s+integral\s+of|triple\s+integral\s+of|(?:double|triple|multiple)\s+integral|volume\s+under|surface\s+integral\s+of|integrate)\s+(.+?)\s+(?:for|over|with|where)\s+([a-z]+\s+from\s+.+)$/i.exec(s)
  if (area) {
    const parts = area[2].split(/\s*(?:,|\band\b)\s*(?=[a-z]+\s+from\s)/i).map(p => /^([a-z]+)\s+from\s+(.+?)\s+to\s+(.+)$/i.exec(p.trim())), rows = parts.every(p => p) ? { v: parts.map(p => p![1]).join('\n'), a: parts.map(p => bound(read, p![2])).join('\n'), b: parts.map(p => bound(read, p![3])).join('\n') } : null
    if (rows && parts.length > 1) {
      const over = /^surface/i.test(s.replace(/^the\s+/i, '')) ? /^(.+?)\s+over\s+(.+)$/i.exec(area[1]) : null
      if (over) return to('surface', { f: read(over[1]), g: read(over[2]), ...rows }, 'Surface integral')
      const vs = parts.map(p => p![1]), n = vs.includes('rho') ? 'spherical' : vs.includes('r') && vs.includes('theta') ? (vs.length > 2 ? 'cylindrical' : 'polar') : ''
      return to('multi', { f: fun(area[1].replace(/^z\s*=\s*/, '')), n, ...rows }, `${parts.length > 2 ? 'Triple' : 'Double'} integral`)
    }
  }
  if ((m = /^(?:the\s+)?(?:gradient|grad|divergence|div|curl|rotation|laplacian|potential)(?:\s+(?:and|,)\s+(?:gradient|divergence|curl|laplacian|potential))*\s+(?:function\s+)?(?:of|for)\s+(?:the\s+)?(?:(?:vector\s+)?field\s+)?(.+?)(?:\s+at\s+(\(.+\)))?$/i.exec(s))) return to('field', { f: read(m[1]), ...at(m[2]) }, 'Gradient, divergence and curl')
  if ((m = /^(?:is\s+)(?:the\s+)?(?:(?:vector\s+)?field\s+)?(\(.+\))\s+(?:a\s+)?conservative(?:\s+field)?$/i.exec(s))) return to('field', { f: read(m[1]) }, 'Test whether the field is conservative')
  if ((m = /^(?:the\s+)?(?:line|path|contour|curve)\s+integral\s+of\s+(.+?)\s+(?:along|over|on)\s+(?:the\s+(?:path|curve)\s+)?(\(.+\))\s+(?:from|for)\s+(?:([a-z])\s*(?:=|from)\s*)?(.+?)\s+to\s+(.+)$/i.exec(s))) return to('line', { f: read(m[1]), g: read(m[2]), v: m[3] ?? '', a: read(m[4]), b: read(m[5]) }, 'Line integral')
  return null
}
/** A differential equation, such as y' = x y with y(0) = 1, or several at once. */
function odeIntent(s: string): Intent | null {
  const t = s.replace(FILLER, '').replace(/[?.]+$/, '').replace(/^(?:(?:solve|find|what is)\s+)?(?:the\s+)?(?:solution\s+(?:of|to)\s+)?(?:the\s+)?(?:(?:ordinary\s+)?differential\s+equation|ode)?\s*(?:of\s+)?/i, '').trim()
  if (!/=/.test(t) || !/\b[a-zA-Z]\s*'+(?!\w)|\bd(?:\^?2)?[a-zA-Z]\s*\/\s*d[a-zA-Z]|\\frac\s*\{\s*(?:\\mathrm\{d\}|d)\s*(?:\^\{?2\}?)?\s*[a-zA-Z]\s*\}|\^\{(?:\\prime)+\}/.test(t)) return null
  // A transposed matrix such as A' is not a derivative
  if (/^[A-Z]\s*'|=\s*[A-Z]'/.test(t) || /\[/.test(t)) return null
  const unknown = new Set([...t.matchAll(/\b([a-zA-Z])\s*'|\bd([a-zA-Z])\s*\/\s*d[a-zA-Z]|\\frac\s*\{\s*(?:\\mathrm\{d\}|d)\s*([a-zA-Z])\s*\}|([a-zA-Z])\s*\^\{(?:\\prime)+\}/g)].map(x => x[1] ?? x[2] ?? x[3] ?? x[4]))
  if (unknown.size > 1) {
    const all = splitTop(t.replace(/;|\s+(?:with|where|when|if|given)\s+(?:that\s+)?/gi, ',').replace(/^(?:the\s+)?system\s+(?:of\s+(?:differential\s+)?equations\s+)?/i, '')).map(p => p.trim()), start = all.filter(p => /^[a-z]\s*\(\s*-?[\d.]+\s*\)\s*=/i.test(p)), eqs = all.filter(p => !start.includes(p))
    if (eqs.length === unknown.size) return { op: 'solver', id: 'odes', fields: { f: eqs.join('\n'), v: '', c: start.join(', ') }, say: 'Solve the system of differential equations' }
  }
  const m = /^(.+?)(?:\s*[,;]\s*|\s+(?:with|where|when|if|given|and)\s+(?:that\s+)?)([a-z]\s*'*\s*\(.+\)\s*=.+)$/i.exec(t)
  return { op: 'solver', id: 'ode', fields: { f: (m ? m[1] : t).trim(), v: '', ...(m && { c: m[2].trim() }) }, say: 'Solve the differential equation' }
}
/** Ordinary words must not be read as products of letters. */
function checkWords(t: string, n: { vars: string[]; fns: string[] }) {
  const fnsRe = new RegExp(`^(?:[a-z]?(?:${Object.keys(FUNCTIONS).filter(reserved).sort((a, b) => b.length - a.length).join('|')}))`)
  for (const w of t.match(/[A-Za-z]{4,}/g) ?? []) {
    if (n.vars.includes(w) || n.fns.includes(w) || reserved(w) || GREEK.includes(w) || Object.hasOwn(FUNCTIONS, w) && new RegExp(`\\b${w}\\s*\\(`).test(t)) continue
    if (w.replace(fnsRe, '').length <= 1) continue
    throw new MathError(`I don't know the word "${w}" here`, 'syntax')
  }
}
/** Money: 100 USD to PHP, $20 in euros, or only USD to PHP for the rate. */
function money(s: string): Intent | null {
  const m = /^(?:(?:convert|exchange|change)\s+)?(?:(?:exchange\s+)?rate\s+(?:of|from|for)\s+)?(\D?)\s*(\d[\d,]*(?:\.\d+)?|\.\d+)?\s*(.*?)\s*\b(?:to|in|into|as)\s+(.+)$/i.exec(s)
  if (!m) return null
  const sign = isSign(m[1]), from = sign ? (m[3] && findCurrency(m[3]) !== findCurrency(m[1]) ? null : findCurrency(m[1])) : findCurrency(m[1] + m[3]), to = findCurrency(m[4])
  if (!from || !to || m[1].trim() && m[2] && !sign) return null
  const value = (m[2] ?? '1').replace(/,/g, '')
  return { op: 'currency', value, from, to, say: `Convert ${value} ${from} to ${to}` }
}
const wordsNum = (s: string) => wordsToMath(s).replace(/°$/, '').replace(/ ?° ?(?=[cf]\b)/gi, ' ')
const bound = (read: (t: string) => string, t: string) => { const x = t.trim().toLowerCase(); return /^(?:-|minus |negative )\s*(?:inf\w*|∞)$/.test(x) ? '-inf' : /^(?:inf\w*|∞)$/.test(x) ? 'inf' : read(t) }
const listOf = (t: string, read: (t: string) => string) => t.split(/\s*,\s*(?:and\s+)?|\s+and\s+/).filter(Boolean).map(read).join(', ')
function pick(e: string, n: { vars: string[]; fns: string[] }): string {
  const f = [...freeSyms(parse(e, n))].filter(v => v !== 'Ans')
  return f.includes('x') ? 'x' : f.find(v => !n.vars.includes(v)) ?? f[0] ?? 'x'
}
/** Splits "sin x and cos x" or "x^2, x^3" outside of brackets. */
function splitTop(s: string): string[] {
  const out: string[] = []
  let depth = 0, cur = ''
  for (const t of s.split(/(\s+and\s+|,|[()[\]{}])/i)) {
    if (/^[([{]$/.test(t)) depth++
    if (/^[)\]}]$/.test(t)) depth--
    if (!depth && /^(?:\s+and\s+|,)$/i.test(t)) { out.push(cur); cur = '' } else cur += t
  }
  return [...out, cur].map(x => x.trim()).filter(Boolean)
}
function tryMath(s: string, ctx: NlContext): Intent | null {
  // English words that are also legal products of letters must not be read as mathematics.
  if (!looksLikeLatex(s)) {
    const known = new Set([...names(ctx.scope).vars, ...names(ctx.scope).fns])
    for (const w of s.match(/[A-Za-z]{2,}/g) ?? []) {
      if (known.has(w) || reserved(w) && !['mode', 'total', 'factor', 'solve', 'expand', 'simplify', 'round', 'sum', 'mean', 'not', 'angle', 'unit', 'norm'].includes(w)) continue
      if (w in FUNCTIONS && new RegExp(`\\b${w}\\(`).test(s)) continue
      if (/^(?:pi|Ans|PreAns|mod|theta|inf|phi|alpha|lambda|arc(?:sin|cos|tan))$/.test(w)) continue
      if (/^(?:and|or|xor|xnor)$/.test(w) && /\d/.test(s)) { if (/[=<>]|^\s*(?:0[xbo])?[\da-f]+\s+(?:and|or|xor|xnor)\s+(?:0[xbo])?[\da-f]+\s*$/i.test(s) && !/=.*\band\b.*=/.test(s)) continue; return null }
      if (w.length === 2 && !/^(?:is|it|in|of|to|by|at|as|an|be|do|me|my|we|if|on|so|up|us|no|go|or)$/.test(w)) continue
      return null
    }
  }
  try {
    const t = looksLikeLatex(s) ? latexToText(s) : s
    const e = parse(t, names(ctx.scope))
    return { op: 'evaluate', expr: t, domain: hasMatrix(e) ? 'matrix' : 'arithmetic', say: 'Calculate' }
  } catch (err) {
    if (/[a-z]{3,}\s+[a-z]{2,}/i.test(s)) return null
    throw err
  }
}
const hasMatrix = (e: Expr) => contains(e, x => x.k === 'mat')

function matrixIntent(s: string, low: string, ctx: NlContext): Intent | null {
  const lit = /\[.*\]/.exec(s)?.[0], named = [...s.matchAll(/\b([A-Z]\w*)\b/g)].map(x => x[1]).filter(x => ctx.matrices.includes(x))
  const refers = /\bmatrix\b|\bit\b|\bthis\b|\bthat\b/.test(low)
  const A = lit ?? named[0] ?? (refers ? ctx.lastMatrix : undefined)
  let m: RegExpExecArray | null
  if ((m = /^solve\s+([A-Z]\w*)\s*\*?\s*[xX]\s*=\s*([A-Z]\w*|\[.*\])(?:\s+(?:using|by|with)\s+(.+))?$/.exec(s)) && ctx.matrices.includes(m[1])) {
    const how = (m[3] ?? '').toLowerCase()
    const id = /cramer/.test(how) ? 'cramer' : /\blu\b/.test(how) ? 'solve-lu' : /\bqr\b/.test(how) ? 'solve-qr' : /svd/.test(how) ? 'solve-svd' : /least/.test(how) ? 'lsq' : /seidel/.test(how) ? 'gauss-seidel' : /jacobi/.test(how) ? 'jacobi' : /conjugate/.test(how) ? 'cg' : /^gauss(?:ian)?(?:\s+elimination)?$/.test(how) ? 'gauss' : 'gauss-jordan'
    return { op: 'matrix', id, A: m[1], B: m[2], say: `Solve ${m[1]}X = ${m[2]}` }
  }
  const found = MATRIX_OPS.find(([re]) => re.test(low))
  if (!A) {
    if (found && (/\bmatrix\b/.test(low) || /^(?:det|determinant|eigen|rref|svd|transpose)/.test(low))) throw new MathError('Which matrix? Enter one like [1, 2; 3, 4], or name one from the matrix workspace, such as "determinant of A".', 'syntax')
    return null
  }
  if (/\b(?:least\s+squares)\b/.test(low) && named.length > 1) return { op: 'matrix', id: 'lsq', A: named[0], B: named[1], say: `Least squares for ${named[0]} and ${named[1]}` }
  if ((m = /\bproject(?:ion)?\s+(?:of\s+)?([A-Z]\w*)\s+on(?:to)?\s+(?:the\s+column\s+space\s+of\s+)?([A-Z]\w*)/i.exec(s)) && named.length > 1) return { op: 'matrix', id: 'projection', A: m[2], B: m[1], say: `Project ${m[1]} onto the column space of ${m[2]}` }
  if ((m = /^(?:multiply\s+)?([A-Z]\w*)\s+(?:by|times)\s+([A-Z]\w*)$/.exec(s)) && named.length > 1) return { op: 'matrix', id: 'mul', A: m[1], B: m[2], say: `${m[1]} · ${m[2]}` }
  if (!found) return null
  return { op: 'matrix', id: found[1], A, say: `${found[1] === 'det' ? 'Determinant' : 'Matrix operation'} on ${A.length > 20 ? 'the matrix' : A}` }
}
/** The calculator name of a column of the data table, or null. */
function column(t: string, ctx: NlContext): string | null { const q = t.trim().toLowerCase().replace(/^(?:the|my)\s+/, ''), c = (ctx.columns ?? []).find(n => n.toLowerCase() === q || calcName(n)?.toLowerCase() === q), k = c ? calcName(c) : null; return k && names(ctx.scope).vars.includes(k) ? k : null }
