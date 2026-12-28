import { MathError } from '../engine/errors'
import type { Kind } from '../state/charts'
import type { Intent } from './interpret'

const NAMES: [RegExp, Kind, string][] = [[/(?:(?:grouped|stacked|horizontal|column)\s+)*(?:bar|column)\s+(?:charts?|graphs?|diagrams?)/, 'bar', 'Bar chart'], [/line\s+(?:charts?|diagrams?)|time\s+series(?:\s+(?:charts?|plots?))?/, 'line', 'Line chart'], [/(?:stacked\s+)?area\s+charts?/, 'area', 'Area chart'], [/scatter\s+(?:charts?|diagrams?)/, 'scatter', 'Points'], [/bubble\s+(?:charts?|plots?|diagrams?)/, 'bubble', 'Bubble chart'],
  [/(?:pie|do(?:ugh)?nut|ring)\s+(?:charts?|graphs?|diagrams?)/, 'pie', 'Shares'], [/correlation\s+(?:heat\s?maps?|matri(?:x|ces)|charts?)|heat\s?maps?\s+of\s+(?:the\s+)?correlations?/, 'heat', 'Correlations'], [/heat\s?maps?/, 'cross', 'Heat map'], [/pareto\s+(?:charts?|diagrams?)/, 'pareto', 'Pareto chart'], [/waterfall\s+(?:charts?|diagrams?)/, 'flow', 'Ups and downs'], [/histogram\s+charts?/, 'hist', 'Histogram']]
const EMPTY = { 'chart.x': '', 'chart.ys': '', 'chart.by': '', 'chart.how': '', 'chart.size': '', 'chart.title': '' }
/** Requests for a chart of the data table, such as "bar chart of sold by product", or null. */
export function charts(s0: string, columns: string[]): Intent | null {
  const low = s0.trim().toLowerCase().replace(/[?.]+$/, '').replace(/^(?:please\s+|can you\s+)+/, '')
  if (/^(?:(?:open|go to|show)\s+)?(?:the\s+)?(?:data\s+(?:visuali[sz]ation|viz|charts?)|charts?|visuali[sz]e\s+(?:the\s+|my\s+)?data)(?:\s+(?:page|tools?))?$/.test(low)) return { op: 'open', workspace: 'charts', say: 'Open Data Visualization' }
  const t = low.replace(/^(?:(?:show|draw|plot|make|create|open|build)\s+)+(?:me\s+)?/, '').replace(/^(?:(?:the|an?)\s+)+/, '')
  for (const [re, kind, name] of NAMES) {
    const m = new RegExp(`^(${re.source})(?:\\s+(?:of|for|from|with|showing)\\s+(.+))?$`).exec(t)
    if (!m) continue
    const set: Record<string, string> = { ...EMPTY, 'chart.kind': kind }, clean = (q: string) => q.trim().replace(/^(?:(?:the|my|total|average|mean|median|number of|sum of)\s+)+|\s+(?:column|values)$/g, ''), find = (q: string) => columns.find(c => c.toLowerCase() === clean(q)), must = (q: string) => { const c = find(q); if (!c) throw new MathError(columns.length ? `There is no column called "${clean(q)}". The table has ${columns.slice(0, 6).join(', ')}.` : 'The data table is empty. Open Data Visualization and add data first.'); return c }
    if (/stacked/.test(m[1])) set['chart.stack'] = 'stack'; if (/grouped/.test(m[1])) set['chart.stack'] = 'side'
    let rest = m[2]?.replace(/^(?:the\s+)?correlations?(?:\s+(?:of|between)\s+)?/, kind === 'heat' ? '' : '$&')
    if (!rest || /^(?:(?:the|my|all)\s+)*(?:data|table|columns)$/.test(rest)) return { op: 'open', workspace: 'charts', set, say: name }
    const by = /^(.+?)\s+(?:colou?red\s+by|grouped\s+by|split\s+by|for\s+each)\s+(.+)$/.exec(rest); if (by) { set['chart.by'] = must(by[2]); rest = by[1] }
    if (/^(?:the\s+)?(?:average|mean)\s/.test(rest) && !find(rest.replace(/^the\s+/, ''))) set['chart.how'] = 'mean'; if (/^(?:the\s+)?median\s/.test(rest)) set['chart.how'] = 'median'; if (/^(?:the\s+)?(?:total|sum of)\s/.test(rest)) set['chart.how'] = 'sum'
    const over = /^(.+?)\s+(?:by|over|against|versus|vs\.?|per|on)\s+(.+)$/.exec(rest), parts = (q: string) => q.split(/\s*,\s*(?:and\s+)?|\s+and\s+/).filter(Boolean).map(must)
    if (/^(?:the\s+)?number\s+of\s+rows$/.test(over?.[1] ?? '')) { set['chart.how'] = 'count'; set['chart.x'] = must(over![2]) }
    else if (kind === 'cross' && over) { const p = parts(over[2]); set['chart.ys'] = must(over[1]); set['chart.x'] = p[0]; if (p[1]) set['chart.by'] = p[1] }
    else if (over) { set['chart.ys'] = parts(over[1]).join('\n'); set['chart.x'] = must(over[2]) }
    else { const p = parts(rest); if (kind === 'scatter' && p.length > 1) { set['chart.x'] = p[0]; set['chart.ys'] = p[1] } else if (kind === 'bubble' && p.length > 1) { set['chart.x'] = p[0]; set['chart.ys'] = p[1]; if (p[2]) set['chart.size'] = p[2] } else set['chart.ys'] = p.join('\n') }
    return { op: 'open', workspace: 'charts', set, say: name }
  }
  return null
}
