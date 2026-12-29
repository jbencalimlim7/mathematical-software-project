import type { Scope } from '../../engine/evaluate'
import type { NumAnswer } from '../../engine/numerical/types'
import { topicOf } from '../../engine/numerical/topics'
import { cellNumber, type Column, isText, lists } from '../../state/data'
import { type Block, runs } from '../types'
import { answerCharts, calc, cas, graph, matrix } from './blocks'
import { HELP } from './helpers'
import { statistics } from './stats'
import { topic, WAYS } from './topics'
import { Code, type Lang, NoCode, quoted } from './writer'

export const LANGUAGES: Record<Lang, { name: string; end: string }> = { python: { name: 'Python', end: 'py' }, r: { name: 'R', end: 'R' } }
export type { Lang }
const LINES: Record<string, string> = { sp: 'import sympy as sp', np: 'import numpy as np', pd: 'import pandas as pd', io: 'import io', plt: 'import matplotlib.pyplot as plt', stats: 'from scipy import stats', linalg: 'from scipy import linalg', optimize: 'from scipy import optimize', integrate: 'from scipy import integrate', interpolate: 'from scipy import interpolate', sm: 'import statsmodels.api as sm', smf: 'import statsmodels.formula.api as smf', lifelines: 'import lifelines', sklearn: '' }
const PIP: Record<string, string> = { sp: 'sympy', np: 'numpy', pd: 'pandas', plt: 'matplotlib', stats: 'scipy', linalg: 'scipy', optimize: 'scipy', integrate: 'scipy', interpolate: 'scipy', sm: 'statsmodels', smf: 'statsmodels', lifelines: 'lifelines', sklearn: 'scikit-learn' }
/** These come with every R. The others have to be installed once. */
const WITH_R = ['MASS', 'class', 'cluster', 'nlme', 'nnet', 'rpart', 'survival']
export interface Item { block: Block; scope: Scope; answer?: NumAnswer }
const clean = (t: string) => t.replace(/\s*\n\s*/g, ' ').trim()
/** Code that repeats the blocks, with the reasons for those that it leaves out. */
export function codeFor(items: Item[], lang: Lang, title: string): { code: string; left: string[] } {
  const c = new Code(lang), left: string[] = [], name = LANGUAGES[lang].name
  let part = 0
  for (const { block: b, scope, answer } of items) {
    c.scope = scope; part++
    const before = c.lines.length, own = (f: () => void) => c.attempt(() => c.apart(items.length > 1 ? `part_${part}` : null, f)), tell = (what: string, why: string) => { left.push(`${what}: ${why}`); c.say(`No ${name} code for ${clean(what)}. ${clean(why)}`) }
    switch (b.k) {
      case 'text': if (b.src.trim()) c.say(b.src.trim()); break
      case 'formula': if (b.src.trim()) c.say(clean(b.src)); break
      case 'data': { c.say(`Table ${b.name}`); const e = c.attempt(() => table(c, b.columns)); if (e) tell(`the table ${b.name}`, e); break }
      case 'calc': { if (!b.src.trim()) break; const e = c.attempt(() => calc(c, b.src)); if (e) tell(b.src, e); break }
      case 'cas': { const e = own(() => cas(c, b)); if (e) tell(`${clean(b.fields.f ?? '')}`, e); break }
      case 'matrix': { const e = own(() => matrix(c, b)); if (e) tell('this matrix', e); break }
      case 'graph': { const e = own(() => graph(c, b)); if (e) tell(b.title || 'the graph', e); break }
      case 'program':
        if (b.py && c.py) { if (Object.keys(b.inputs).length) c.say(`Type these answers when it asks: ${Object.entries(b.inputs).map(([k, v]) => `${k} = ${v}`).join(', ')}`); c.say(`Program: ${b.name}`); c.put(...b.src.replace(/\s+$/, '').split('\n')) } else tell(`the program ${b.name}`, b.py ? 'It is written in Python. Export the notebook as Python to keep it.' : 'It is written in the language of the app.'); break
      case 'result': {
        const n = topicOf(b.topic).name; c.say(n); const e = WAYS[b.topic] ? own(() => topic(c, b.topic, b.fields)) : `The calculation itself has no counterpart in ${name} here`
        if (e) { let k = 0; const no = own(() => { k = answerCharts(c, answer) }); tell(n, `${e.replace(/\.?$/, '.')}${k && !no ? ` The code only draws ${k === 1 ? 'its chart' : 'its charts'} again, from the numbers of the app.` : ''}`) } break
      }
      case 'page': { c.say(`${b.title}`); const e = own(() => { if (b.from === 'stats') statistics(c, b.state); else throw new NoCode('A saved copy of this page has no code. Its charts can be saved as pictures.') }); if (e) tell(b.title, e); break }
    }
    if (c.lines.length > before && !runsOn(b)) c.put('')
  }
  while (c.lines[c.lines.length - 1] === '') c.lines.pop()
  return { code: whole(c, title), left }
}
const runsOn = (b: Block) => b.k === 'calc' && /^[^=]*=[^=]*$/.test(b.src) && runs(b)
function table(c: Code, cols: Column[]) {
  const known = lists(cols), n = Math.max(0, ...cols.map(q => q.cells.length))
  for (const [k, v] of Object.entries(known)) { c.assign(k, c.expr(c.read(v))); c.define(k, 'list') }
  if (!n) throw new NoCode('The table is empty')
  const val = (x: string | undefined, words: boolean) => { const t = (x ?? '').trim(); if (words) return t ? quoted(t) : c.py ? 'None' : 'NA'; const v = cellNumber(t); return v === null ? (c.py ? 'None' : 'NA') : String(v) }, body = cols.map(q => { const w = isText(q), l = Array.from({ length: n }, (_, i) => val(q.cells[i], w)).join(', '); return c.py ? `    ${quoted(q.name)}: [${l}],` : `  ${/^[A-Za-z][\w.]*$/.test(q.name) ? q.name : `\`${q.name.replace(/`/g, "'")}\``} = c(${l})` })
  if (c.py) { c.use('pd'); c.put('table = pd.DataFrame({', ...body, '})', 'print(table)') } else c.put('table_of_data <- data.frame(check.names = FALSE,', ...body.map((l, i) => (i < body.length - 1 ? `${l},` : l)), ')', 'print(table_of_data)')
}
/** Packages first, then the helpers, then the lines. */
function whole(c: Code, title: string): string {
  const out = [`# ${clean(title) || 'UltraMath'}`, `# Written by UltraMath. ${c.py ? 'Python 3.10 or later.' : 'R 4.1 or later.'}`]
  if (c.py) {
    const pip = [...new Set([...c.packages].map(p => PIP[p]).filter(Boolean))].sort(); if (pip.length) out.push(`# Needs: pip install ${pip.join(' ')}`)
    const l = Object.keys(LINES).filter(p => c.packages.has(p) && LINES[p]).map(p => LINES[p]); if (l.length) out.push('', ...l)
    for (const h of c.helpers) out.push('', '', HELP.python[h])
    if (c.helpers.size) out.push('')
    out.push('', ...c.lines); if (c.packages.has('plt')) out.push('', 'plt.show()')
  } else {
    const add = [...c.packages].filter(p => !WITH_R.includes(p)); if (add.length) out.push(`# Needs once: install.packages(c(${add.map(p => `"${p}"`).join(', ')}))`)
    if (c.packages.size) out.push('', ...[...c.packages].map(p => `library(${p})`))
    for (const h of c.helpers) out.push('', HELP.r[h])
    out.push('', ...c.lines)
  }
  return `${out.join('\n')}\n`
}
