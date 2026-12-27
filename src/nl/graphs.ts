import { readEdges } from '../engine/graphs/graph'
import type { Intent } from './interpret'

const open = (set: Record<string, string>, say: string): Intent => ({ op: 'open', workspace: 'networks', set: { 'net.side': 'ask', ...set }, say })
/** The questions of the Graph Theory page, by the words people use. */
const ASK: [RegExp, string, string][] = [
  [/(?:minimum|minimal|smallest|cheapest)\s+spanning\s+tree(?:\s+(?:with|by|using)\s+kruskal(?:'s)?(?:\s+algorithm)?)?|kruskal(?:'s)?(?:\s+algorithm)?/, 'kruskal', 'Smallest spanning tree'], [/(?:minimum\s+spanning\s+tree\s+(?:with|by|using)\s+)?prim(?:'s)?(?:\s+algorithm)/, 'prim', 'Smallest spanning tree'],
  [/dijkstra(?:'s)?(?:\s+algorithm)?|shortest\s+paths?/, 'dijkstra', 'Shortest path'], [/a\*(?:\s+(?:search|algorithm))?/, 'astar', 'Shortest path with A*'], [/bellman[\s-]ford(?:\s+algorithm)?/, 'bellman', 'Bellman-Ford'], [/floyd[\s-]warshall(?:\s+algorithm)?|all\s+(?:shortest\s+)?distances/, 'floyd', 'All distances'], [/breadth[\s-]first(?:\s+search)?|bfs/, 'bfs', 'Breadth-first search'], [/depth[\s-]first(?:\s+search)?|dfs/, 'dfs', 'Depth-first search'],
  [/topological\s+(?:sort|order(?:ing)?)|task\s+order/, 'topo', 'Topological order'], [/critical\s+path(?:\s+method)?/, 'critical', 'Critical path'], [/(?:strongly\s+)?connected\s+(?:components?|parts)|bridges(?:\s+and\s+cut\s+(?:nodes|vertices))?|articulation\s+points|cut\s+(?:nodes|vertices)/, 'parts', 'Connected parts'],
  [/shortest\s+cycle|girth/, 'cycle', 'Shortest cycle'], [/(?:an?\s+)?euler(?:ian)?\s+(?:path|circuit|walk|trail|tour)/, 'euler', 'Euler walk'], [/(?:an?\s+)?hamilton(?:ian)?\s+(?:path|cycle|circuit|walk)/, 'hamilton', 'Hamilton walk'], [/travell?ing\s+sales(?:man|person)(?:\s+problem)?|shortest\s+round\s+trip/, 'trip', 'Shortest round trip'],
  [/planar(?:ity)?(?:\s+test)?/, 'planar', 'Planarity'], [/bipartite(?:\s+test)?/, 'sides', 'Two sides'], [/max(?:imum|imal)?\s+flow|min(?:imum)?\s+cut|largest\s+flow/, 'flow', 'Largest flow'], [/(?:max(?:imum)?\s+|largest\s+)?(?:bipartite\s+)?matching/, 'matching', 'Largest matching'], [/graph\s+colou?ring|chromatic\s+number|colou?r\s+the\s+graph/, 'color', 'Coloring'], [/(?:max(?:imum)?|largest)\s+clique/, 'clique', 'Largest clique'],
  [/(?:max(?:imum)?|largest)\s+independent\s+set/, 'independent', 'Largest independent set'], [/(?:min(?:imum)?|smallest)\s+dominating\s+set/, 'dominating', 'Smallest dominating set'], [/(?:graph\s+)?centrality|page\s?rank|most\s+(?:central|important)\s+nodes?/, 'central', 'Most important nodes'], [/communit(?:y|ies)(?:\s+detection)?/, 'groups', 'Communities'], [/adjacency\s+matrix|incidence\s+matrix|adjacency\s+list/, 'matrices', 'Matrices and lists'], [/graph\s+properties|properties\s+of\s+the\s+graph|describe\s+the\s+graph/, 'overview', 'Properties'],
]
const KIND: [RegExp, string][] = [[/complete/, 'complete'], [/cycle|ring/, 'cycle'], [/path/, 'path'], [/star/, 'star'], [/wheel/, 'wheel'], [/random/, 'random']]

/** Requests about graphs made of nodes and edges, or null. The rest of the app uses "graph" for a plot, so the words must be clear. */
export function graphs(s0: string): Intent | null {
  const s = s0.trim().replace(/[?.]+$/, '').replace(/^(?:please\s+|can you\s+)+/i, ''), low = s.toLowerCase(); let m: RegExpExecArray | null
  if (/^(?:(?:open|go to|show)\s+)?(?:the\s+)?(?:graph\s+theory|network\s+graphs?|networks)(?:\s+(?:page|section|workbench))?$/.test(low)) return { op: 'open', workspace: 'networks', say: 'Open Graph Theory' }
  const t = low.replace(/^(?:(?:draw|make|create|build|show|generate|plot|find|run|use|do|what is|what are|is|compute|calculate|does|has|me|an?|the|there|it|have)\s+)+/, '').replace(/\s+(?:of|in|on|for)\s+(?:the|this|my)\s+(?:graph|network)$/, '')
  if ((m = /^(?:(?:draw|make|create|build|show)\s+)?(?:an?\s+|the\s+)?(?:(?:directed|weighted|undirected)\s+)*(?:graph|network)\s+(?:with\s+|of\s+)?(?:the\s+)?edges\s*:?\s+(.+)$/i.exec(s))) { readEdges(m[1]); return open({ 'net.new': `edges ${m[1]}` }, 'Draw the graph') }
  if ((m = /^petersen\s+graph$/.exec(t))) return open({ 'net.new': 'petersen 10' }, 'Petersen graph')
  if ((m = /^k_?\{?(\d+)\}?$/.exec(t)) && /graph|draw/.test(low)) return open({ 'net.new': `complete ${m[1]}` }, `Complete graph K${m[1]}`)
  if ((m = /^k_?\{?(\d+)\s*,\s*(\d+)\}?(?:\s+graph)?$/.exec(t)) || (m = /^complete\s+bipartite\s+graph\s+(?:with\s+|on\s+|k_?\{?)?(\d+)\s*(?:and|,|\+)\s*(\d+)\}?(?:\s+nodes)?$/.exec(t))) return open({ 'net.new': `bipartite ${m[1]} ${m[2]}` }, `Complete bipartite graph K${m[1]},${m[2]}`)
  if ((m = /^(complete|cycle|path|star|wheel|random)\s+graph\s+(?:with|on|of)\s+(\d+)(?:\s+(?:nodes|vertices|points))?$/.exec(t))) { const k = KIND.find(q => q[0].test(m![1]))![1]; return open({ 'net.new': `${k} ${m[2]}` }, `${m[1][0].toUpperCase()}${m[1].slice(1)} graph with ${m[2]} nodes`) }
  if ((m = /^(random|binary)\s+tree\s+(?:with|on|of)\s+(\d+)(?:\s+(?:nodes|vertices))?$/.exec(t))) return open({ 'net.new': `${m[1] === 'random' ? 'randomtree' : 'tree'} ${m[2]}` }, `Tree with ${m[2]} nodes`)
  const N = '("[^"]+"|[\\p{L}\\p{N}_.]+)', clean = (x: string) => x.replace(/"/g, '')
  if ((m = new RegExp(`^(?:find\\s+|what\\s+is\\s+|show\\s+)?(?:the\\s+)?(shortest\\s+(?:path|route|way)|max(?:imum)?\\s+flow|largest\\s+flow|min(?:imum)?\\s+cut)\\s+(?:from|between)\\s+${N}\\s+(?:to|and)\\s+${N}$`, 'iu').exec(s))) return open({ 'net.job': /^sh/i.test(m[1]) ? 'dijkstra' : 'flow', 'net.from': clean(m[2]), 'net.to': clean(m[3]) }, `${/^sh/i.test(m[1]) ? 'Shortest path' : 'Largest flow'} from ${clean(m[2])} to ${clean(m[3])}`)
  if ((m = new RegExp(`^(?:run\\s+|do\\s+)?(breadth|depth)[\\s-]first\\s+search\\s+from\\s+${N}$`, 'iu').exec(s)) || (m = new RegExp(`^(?:run\\s+)?(bfs|dfs)\\s+from\\s+${N}$`, 'iu').exec(s))) return open({ 'net.job': /^b/i.test(m[1]) ? 'bfs' : 'dfs', 'net.from': clean(m[2]) }, `${/^b/i.test(m[1]) ? 'Breadth' : 'Depth'}-first search from ${clean(m[2])}`)
  if ((m = /^is\s+(?:the|this|my)\s+graph\s+(planar|bipartite|connected|a\s+tree|colou?rable)$/.exec(low))) return open({ 'net.job': { p: 'planar', b: 'sides', c: /^colo/.test(m[1]) ? 'color' : 'parts', a: 'overview' }[m[1][0]]! }, `Is the graph ${m[1]}?`)
  for (const [re, job, say] of ASK) if (new RegExp(`^(?:${re.source})$`).test(t)) return open({ 'net.job': job }, say)
  return null
}
