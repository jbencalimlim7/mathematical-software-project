import type { Fields } from '../engine/numerical/topics'
import type { AlgoId, LearnId, SatId } from '../engine/numerical/types'
import type { Intent } from './interpret'

type Id = AlgoId | LearnId | SatId
const go = (topic: Id, fields: Fields, say: string, run = true): Intent => ({ op: 'numerical', topic, fields, run, say })
const SORT: [RegExp, string][] = [[/^bubble/, 'bubble'], [/^selection/, 'select'], [/^insertion/, 'insert'], [/^shell/, 'shell'], [/^merge/, 'merge'], [/^quick/, 'quick'], [/^heap/, 'heap'], [/^counting/, 'count'], [/^radix/, 'radix']], S = '((?:bubble|selection|insertion|shell|merge|quick|heap|counting|radix)[\\s-]?sort)', sortId = (t: string) => SORT.find(q => q[0].test(t))![1]
const CLASS = String.raw`(k[\s-]?nearest[\s-]neighbou?rs?|nearest[\s-]neighbou?rs?|knn|naive\s+bayes|decision\s+trees?|random\s+forests?|support\s+vector\s+machines?|svm|neural\s+networks?)`, kind = (t: string) => (/neigh|knn/.test(t) ? 'knn' : /bayes/.test(t) ? 'bayes' : /tree/.test(t) ? 'tree' : /forest/.test(t) ? 'forest' : /svm|support/.test(t) ? 'svm' : 'net')
const NAMES: [RegExp, Id, Fields, string][] = [
  [/^(?:principal\s+components?(?:\s+analysis)?|pca|dimension(?:ality)?\s+reduction)$/, 'lparts', {}, 'Principal components'], [/^(?:k[\s-]means(?:\s+clustering)?|cluster(?:ing|\s+analysis)?|cluster\s+(?:the\s+|my\s+)?(?:iris(?:es)?|data|rows)|group\s+(?:the\s+|my\s+)?(?:data|rows))$/, 'lgroups', { method: 'kmeans' }, 'Groups in data'], [/^(?:hierarchical\s+clustering|dendrograms?)$/, 'lgroups', { method: 'ward' }, 'A tree of joins'], [/^dbscan$/, 'lgroups', { method: 'dbscan' }, 'Groups by density'],
  [/^(?:compare\s+(?:the\s+)?(?:classifiers|(?:machine\s+)?learning\s+methods)|cross[\s-]validation|model\s+comparison)$/, 'lcompare', {}, 'All methods compared'], [/^(?:roc(?:\s+curves?)?|auc|confusion\s+matri(?:x|ces)|precision\s+and\s+recall)$/, 'lscore', {}, 'How good predictions are'], [/^(?:classification|classifiers?|train\s+a\s+classifier)$/, 'lclass', {}, 'Name the class'],
  [/^(?:sorting(?:\s+algorithms?)?|compare\s+sorting\s+algorithms)$/, 'asort', {}, 'Sorting step by step'], [/^(?:searching\s+algorithms?|binary\s+search)$/, 'asearch', { method: 'binary' }, 'Binary search'], [/^(?:data\s+structures?|binary\s+search\s+trees?|bst)$/, 'astruct', { method: 'bst' }, 'A search tree'], [/^avl(?:\s+trees?)?$/, 'astruct', { method: 'avl' }, 'An AVL tree'], [/^(?:priority\s+queues?|binary\s+heaps?)$/, 'astruct', { method: 'heap' }, 'A heap'], [/^hash\s+tables?$/, 'astruct', { method: 'chain' }, 'A hash table'], [/^(?:dynamic\s+programming\s+tables?|knapsack\s+table)$/, 'adynamic', { method: 'pack' }, 'A knapsack table'],
  [/^(?:trace\s+(?:a|my)\s+program|program\s+trace|step\s+through\s+(?:a|my)\s+program)$/, 'atrace', {}, 'Trace a program'], [/^(?:big[\s-]?o(?:\s+notation)?|time\s+complexity|measure\s+(?:the\s+)?(?:time\s+complexity|growth)|growth\s+of\s+(?:a|my)\s+program)$/, 'agrowth', {}, 'How the work grows'],
  [/^(?:sat(?:\s+solver)?|satisfiability|boolean\s+satisfiability|dimacs(?:\s+files?)?)$/, 'zsat', {}, 'Can all be true?'], [/^sudoku(?:\s+solver)?$|^solve\s+(?:a|the|my)\s+sudoku$/, 'zpuzzle', { method: 'sudoku' }, 'Sudoku'], [/^(?:constraint\s+(?:programming|satisfaction|solver)|integer\s+constraints)$/, 'zwhole', {}, 'Conditions on whole numbers'], [/^(?:cryptarithms?|alphametics?)$/, 'zpuzzle', { method: 'sum' }, 'Letter sum'], [/^(?:map\s+colou?ring|color\s+(?:a|the)\s+map)$/, 'zcolor', {}, 'Coloring'], [/^(?:exam\s+(?:schedul(?:e|ing)|timetable)|timetabling)$/, 'zplan', { method: 'slots' }, 'A plan without clashes'], [/^job[\s-]shop(?:\s+scheduling)?$/, 'zplan', { method: 'jobs' }, 'Tasks on machines'],
]
const FULL: Record<string, Partial<Record<string, number>>> = { lclass: { knn: 0, tree: 1, bayes: 2, svm: 3, net: 4, line: 5, forest: 6 }, lgroups: { kmeans: 1, ward: 2, dbscan: 3 }, asearch: { binary: 0 }, astruct: { bst: 0, avl: 1, heap: 2, chain: 3 }, adynamic: { pack: 2 }, zpuzzle: { sudoku: 0, sum: 3 }, zplan: { slots: 0, jobs: 2 } }
/** Requests about machine learning, algorithms and logic. An example of the topic fills in what was not said. */
export function learning(s: string, low: string, example: (id: Id, i: number) => Fields): Intent | null {
  let m: RegExpExecArray | null
  if ((m = /^(machine\s+learning|algorithm\s+lab|logic\s+(?:and\s+sat\s+)?solver)(?:\s+page)?$/.exec(low))) return m[1][0] === 'm' ? { op: 'open', workspace: 'learn', say: 'Open Machine Learning' } : m[1][0] === 'a' ? { op: 'open', workspace: 'algorithms', say: 'Open the Algorithm Lab' } : { op: 'open', workspace: 'logic', say: 'Open the Logic and SAT Solver' }
  const whole = (id: Id, f: Fields, say: string) => go(id, { ...example(id, FULL[id]?.[f.method ?? ''] ?? 0), ...f }, say)
  for (const [q, id, f, say] of NAMES) if (q.test(low)) return whole(id, f, say)
  if ((m = new RegExp(`^(?:train\\s+(?:a|an)\\s+)?${CLASS}(?:\\s+(?:classifier|classification))?$`).exec(low))) return whole('lclass', { method: kind(m[1]) }, 'Name the class')
  // Algorithms
  const L = String.raw`([^\s,]+(?:\s*,\s*[^\s,]+)+)`
  if ((m = new RegExp(`^sort\\s+${L}(?:\\s+(?:with|by|using)\\s+${S})?$`, 'i').exec(s))) return go('asort', { method: m[2] ? sortId(m[2].toLowerCase()) : 'insert', items: m[1], order: 'up' }, `Sort ${m[1]}`)
  if ((m = new RegExp(`^${S}\\s+(?:(?:of|for|on)\\s+)?${L}$`, 'i').exec(s))) return go('asort', { method: sortId(m[1].toLowerCase()), items: m[2], order: 'up' }, `Sort ${m[2]}`)
  if ((m = new RegExp(`^${S}$`).exec(low))) return go('asort', { method: sortId(m[1]), items: '29, 10, 14, 37, 13, 25, 3, 18', order: 'up' }, 'Sorting step by step')
  if ((m = new RegExp(`^(?:binary\\s+)?search\\s+(?:for\\s+)?([^\\s,]+)\\s+in\\s+${L}$`, 'i').exec(s))) return go('asearch', { method: /^binary/i.test(s) ? 'binary' : 'linear', find: m[1], items: m[2] }, `Look for ${m[1]}`)
  if ((m = /^(?:edit|levenshtein)\s+distance\s+(?:table|steps?|step\s+by\s+step)\s+(?:between|of|for|from)\s+"?(\S+?)"?\s+(?:and|to)\s+"?(\S+?)"?$/i.exec(s))) return go('adynamic', { method: 'edit', a: m[1], b: m[2] }, `From ${m[1]} to ${m[2]}`)
  if ((m = /^(?:longest\s+common\s+(?:subsequence|part)|lcs)\s+(?:of|between)\s+"?(\S+?)"?\s+and\s+"?(\S+?)"?$/i.exec(s))) return go('adynamic', { method: 'common', a: m[1], b: m[2] }, `What ${m[1]} and ${m[2]} have in common`)
  if ((m = /^(?:how\s+many\s+)?(ways\s+to\s+(?:pay|make))\s+(\d+)\s+(?:with|from|using)\s+(?:coins\s+(?:of\s+)?)?(\d+(?:\s*(?:,|and)\s*\d+)+)(?:\s+coins)?$/i.exec(s))) return go('adynamic', { method: 'ways', sum: m[2], coins: m[3].replace(/\s*(?:,|and)\s*/g, ', ') }, `Pay ${m[2]}`)
  // Logic
  if ((m = /^(?:the\s+)?(\d+|n|eight)[\s-]queens?(?:\s+(?:problem|puzzle))?$/.exec(low)) && (/\D/.test(m[1]) || (+m[1] >= 1 && +m[1] <= 40))) return go('zpuzzle', { method: 'queens', size: /\D/.test(m[1]) ? '8' : m[1] }, 'Queens on a board')
  if (/^(?:solve\s+)?[A-Z]{2,9}(?:\s*[+\-*]\s*[A-Z]{1,9})+\s*=\s*[A-Z]{2,9}$/.test(s) && new Set(s.replace(/^solve\s+/, '').replace(/[^A-Z]/g, '')).size <= 10) return go('zpuzzle', { method: 'sum', sum: s.replace(/^solve\s+/, '') }, 'Each letter is a digit')
  if ((m = /^(?:can|are)\s+(.+?)\s+(?:all\s+(?:be\s+)?true|be\s+true\s+together|satisfiable)(?:\s+together)?$/i.exec(s)) && /\b(?:and|or|not|implies|iff)\b|,|;/.test(m[1])) { const p = m[1].split(/\s*[,;]\s*(?:and\s+)?|\s+and\s+(?=not\b|[a-z]\w*\s+(?:or|implies|iff)\b)/i).filter(Boolean); return go('zsat', { method: 'solve', src: p.join('\n') }, 'Can all be true?') }
  if ((m = /^(?:is\s+(.+?)\s+satisfiable|satisfiability\s+of\s+(.+))$/i.exec(s))) return go('zsat', { method: 'solve', src: m[1] ?? m[2] }, 'Can it be true?')
  return null
}
