import type { Fields } from '../engine/numerical/topics'
import type { BayesId, Pde2Id, UnsureId } from '../engine/numerical/types'
import type { Intent } from './interpret'
import { exampleOf, topicOf } from '../engine/numerical/topics'
import { learning } from './learning'
import { studies } from './studies'

type Id = BayesId | Pde2Id | UnsureId
const go = (topic: Id, fields: Fields, say: string, run = true): Intent => ({ op: 'numerical', topic, fields, run, say })
const N = String.raw`(\d+(?:\.\d+)?)`, L = String.raw`[A-Za-z][A-Za-z0-9]*(?:_\w+)?`
/** Pages that open by their name. */
const NAMES: [RegExp, Id, Fields, string][] = [
  [/^bayesian(?:\s+(?:proportions?|binomial|a\/?b\s+tests?|ab\s+tests?))$|^beta[\s–-]binomial(?:\s+model)?$/, 'bshare', {}, 'Bayesian proportions'], [/^bayesian\s+(?:averages?|means?|t[\s-]?tests?|estimation(?:\s+of\s+(?:a|the)\s+mean)?)$/, 'bmean', {}, 'Bayesian averages'], [/^bayesian\s+(?:rates?|poisson)$|^gamma[\s–-]poisson(?:\s+model)?$/, 'brate', {}, 'Bayesian rates'], [/^dirichlet[\s–-]multinomial(?:\s+model)?$/, 'bcount', {}, 'Shares of several kinds'],
  [/^bayesian\s+(?:linear\s+)?regression$/, 'bline', {}, 'Bayesian regression'], [/^(?:mcmc|markov\s+chain\s+monte\s+carlo|nuts\s+sampler|hamiltonian\s+monte\s+carlo|hmc|(?:bayesian\s+)?hierarchical\s+models?|probabilistic\s+programming|bayesian\s+(?:models?|inference|sampling))$/, 'bown', { method: 'nuts' }, 'Your own Bayesian model'], [/^metropolis(?:[\s–-]+hastings)?(?:\s+(?:algorithm|sampler|sampling))?$/, 'bown', { method: 'metro' }, 'Metropolis sampling'],
  [/^(?:bayes\s+factors?|bayesian\s+model\s+(?:comparison|selection|averaging))$/, 'bversus', { method: 'means' }, 'Bayes factors'], [/^(?:waic|psis[\s-]?loo|loo[\s-]cv|leave[\s-]one[\s-]out(?:\s+cross[\s-]validation)?)$/, 'bversus', { method: 'own' }, 'Comparison of models'],
  [/^(?:finite\s+elements?(?:\s+(?:method|analysis))?|fem|(?:pdes?|partial\s+differential\s+equations?)\s+(?:on|in)\s+(?:2d|two\s+dimensions|(?:2d\s+)?shapes)|(?:poisson(?:'?s)?|laplace(?:'?s)?)\s+equation\s+(?:on\s+(?:a|any)\s+shape|in\s+(?:2d|two\s+dimensions)))$/, 'psteady', {}, 'Steady state on a shape'], [/^(?:2d\s+heat(?:\s+equation)?|heat(?:\s+equation)?\s+in\s+(?:2d|two\s+dimensions)|advection[\s–-]diffusion(?:\s+equation)?|convection[\s–-]diffusion(?:\s+equation)?|diffusion\s+with\s+flow)$/, 'pheat', {}, 'Heat and diffusion in time'], [/^(?:2d\s+wave(?:s|\s+equation)?|waves?(?:\s+equation)?\s+in\s+(?:2d|two\s+dimensions))$/, 'pwave', {}, 'Waves on a shape'],
  [/^(?:vibrations?\s+of\s+a\s+(?:drum|membrane)|(?:drum|membrane)\s+(?:modes|vibrations?|frequencies)|vibrating\s+(?:drum|membrane)|eigenvalues\s+of\s+the\s+laplacian|laplace\s+eigenvalues)$/, 'pmodes', {}, 'Vibrations and tones'], [/^(?:stokes\s+(?:flow|equations?)|creeping\s+flow|slow\s+(?:viscous\s+)?flow|flow\s+around\s+a\s+cylinder)$/, 'pflow', {}, 'Slow flow of liquids'],
  [/^(?:reaction[\s–-]diffusion(?:\s+(?:equations?|systems?))?|allen[\s–-]cahn(?:\s+equation)?|(?:own|custom)\s+pdes?)$/, 'pown', {}, 'Your own equations on a shape'],
  [/^(?:monte\s+carlo(?:\s+(?:simulations?|analysis))?|(?:propagation\s+of\s+(?:uncertainty|errors?|distributions)|(?:uncertainty|error)\s+propagation)|uncertainty(?:\s+(?:analysis|quantification))?)$/, 'uspread', { method: 'mc' }, 'Runs with random inputs'], [/^latin\s+hypercube(?:\s+sampling)?$/, 'uspread', { method: 'lhs' }, 'Latin hypercube'],
  [/^(?:global\s+sensitivity(?:\s+analysis)?|sensitivity\s+analysis\s+of\s+a\s+(?:model|formula)|sobol(?:'?s)?(?:\s+(?:indices|index|sensitivity|analysis|method))?|variance[\s-]based\s+sensitivity(?:\s+analysis)?)$/, 'usens', { method: 'sobol' }, 'Sobol indices'], [/^(?:morris(?:\s+(?:method|screening|analysis))|elementary\s+effects(?:\s+method)?)$/, 'usens', { method: 'morris' }, 'Morris screening'], [/^tornado\s+(?:charts?|diagrams?|plots?)$/, 'usens', { method: 'tornado' }, 'Tornado chart'],
  [/^(?:uncertain\s+models?|models?\s+with\s+uncertain\s+(?:parameters|letters)|uncertainty\s+(?:bands?|of\s+a\s+model))$/, 'ucurve', {}, 'Bands around a model'], [/^(?:gillespie(?:\s+(?:algorithm|simulation))?|stochastic\s+simulation(?:\s+algorithm)?|birth[\s–-](?:and[\s–-])?death\s+process(?:es)?)$/, 'uchance', { method: 'events' }, 'Single events by chance'], [/^(?:stochastic\s+(?:differential\s+equations?|models?|processes)|sdes?|euler[\s–-]maruyama(?:\s+method)?|milstein(?:\s+method)?|geometric\s+brownian\s+motion|ornstein[\s–-]uhlenbeck(?:\s+process)?|langevin(?:\s+equation)?)$/, 'uchance', { method: 'noise' }, 'Equations with noise'],
]
/** A shape in words, such as a unit square, a 2 by 1 rectangle or a disk of radius 2. */
function shape(t: string): Fields | null {
  let m: RegExpExecArray | null; const s = t.trim().replace(/^(?:an?|the)\s+/, ''); if (/^(?:unit\s+)?square$/.test(s)) return { shape: 'rectangle', w: '1', h: '1', holes: '' }
  if ((m = new RegExp(`^square\\s+(?:of|with)\\s+(?:side\\s+)?${N}$`).exec(s))) return { shape: 'rectangle', w: m[1], h: m[1], holes: '' }
  if ((m = new RegExp(`^(?:${N}\\s*(?:x|×|by)\\s*${N}\\s+(?:rectangle|plate)|(?:rectangle|plate)\\s+(?:of\\s+)?${N}\\s*(?:x|×|by)\\s*${N})$`).exec(s))) return { shape: 'rectangle', w: m[1] ?? m[3], h: m[2] ?? m[4], holes: '' }
  if ((m = new RegExp(`^(?:unit\\s+)?(?:disk|disc|circle|drum)(?:\\s+(?:of|with)\\s+(?:a\\s+)?radius\\s+${N})?$`).exec(s))) return { shape: 'disk', rad: m[1] ?? '1', holes: '' }
  if (/^l(?:[\s-]shaped?)?(?:\s+(?:domain|region|plate|drum))?$/.test(s)) return { shape: 'corners', corners: '(0, 0), (2, 0), (2, 1), (1, 1), (1, 2), (0, 2)', holes: '' }
  if ((m = new RegExp(`^(?:ring|annulus)(?:\\s+(?:from|between)\\s+${N}\\s+(?:to|and)\\s+${N})?$`).exec(s))) return { shape: 'disk', rad: m[2] ?? '2', holes: `disk 0, 0, ${m[1] ?? '1'}` }
  return null
}
/** Requests about Bayesian analysis, equations on 2D shapes, and uncertain inputs. */
export function research(s0: string): Intent | null {
  const s = s0.trim().replace(/[?!.]+$/, '').replace(/[’‘]/g, "'").replace(/−/g, '-').replace(/^(?:(?:please|find|calculate|compute|determine|show|draw|plot|what\s+is|what's|what\s+are|get|do|run|give\s+me|open|solve)\s+)*(?:(?:the|an?)\s+)?/i, '').replace(/\s+/g, ' ').trim(), low = s.toLowerCase(); let m: RegExpExecArray | null
  if (/^(?:bayesian\s+(?:analysis|statistics)|bayesian)(?:\s+page)?$/.test(low)) return { op: 'open', workspace: 'bayes', say: 'Open Bayesian Analysis' }
  if (/^(?:uncertainty\s+and\s+sensitivity)(?:\s+page)?$/.test(low)) return { op: 'open', workspace: 'uncertain', say: 'Open Uncertainty and Sensitivity' }
  if (/^(?:equations\s+on\s+(?:2d\s+)?shapes)(?:\s+page)?$/.test(low)) return { op: 'open', workspace: 'pde2', say: 'Open Equations on 2D Shapes' }
  const other = studies(s, low) ?? learning(s, low, (id, i) => exampleOf(topicOf(id), i)); if (other) return other
  for (const [q, id, f, say] of NAMES) if (q.test(low)) return go(id, f, say, false)
  // Shares: credible interval for 18 of 25
  if ((m = /^(?:(\d+(?:\.\d+)?)\s*%\s+)?(?:bayesian\s+)?(?:credible\s+interval|posterior|bayesian\s+(?:proportion|share|estimate))\s+(?:for|of|from|with)\s+(\d+)\s+(?:successes\s+)?(?:out\s+of|of|in|from)\s+(\d+)(?:\s+(?:tries|trials))?$/.exec(low))) return go('bshare', { method: 'one', k: m[2], n: m[3], prior: 'flat', level: `${m[1] ?? 95}%`, limit: '0.5', next: '' }, 'What the data say about the share')
  if ((m = /^bayesian\s+(?:a\/?b\s+test|comparison)\s+(?:of|for|with)?\s*(\d+)\s*(?:out\s+of|of|\/)\s*(\d+)\s+(?:and|vs\.?|versus|against|with)\s+(\d+)\s*(?:out\s+of|of|\/)\s*(\d+)$/.exec(low))) return go('bshare', { method: 'two', k: m[1], n: m[2], k2: m[3], n2: m[4], prior: 'flat', level: '95%' }, 'Two shares side by side')
  // Values: bayesian mean of 5.1, 4.9, 5.6
  if ((m = /^(?:bayesian\s+(?:mean|average)|credible\s+interval\s+for\s+the\s+mean|posterior\s+mean)\s+(?:of|for)\s+((?:-?\d+(?:\.\d+)?[\s,;]*(?:and\s+)?){2,})$/.exec(low))) return go('bmean', { method: 'one', data: m[1].replace(/,|;|\band\b/g, ' ').replace(/\s+/g, ' ').trim(), prior: 'flat', level: '95%', limit: '' }, 'What the values say about the mean')
  // Shapes: poisson equation on a disk with source 1, heat equation on a square, tones of an L shaped drum
  if ((m = /^(?:(poisson|laplace)(?:'?s)?\s+(?:equation|problem)|(heat|diffusion)\s+equation|(wave)\s+equation|(modes|vibrations?|tones|frequencies|eigenvalues))\s+(?:on|in|of|over|inside)\s+(.+?)(?:\s+with\s+(?:a\s+)?source\s+(.+))?$/.exec(low))) { const g = shape(m[5]); if (g) { const src = m[6] ?? '1'; if (m[1] === 'poisson') return go('psteady', { method: 'fem', ...g, rules: 'all: u = 0', f: src, k: '1', vx: '0', vy: '0', at: '', cut: '' }, 'Steady state with a source'); if (m[1]) return go('psteady', { method: 'fem', ...g, f: '0', k: '1', vx: '0', vy: '0', at: '', cut: '' }, 'Steady state. Set the edges next.', false); if (m[2]) return go('pheat', { method: 'fem', ...g, rules: 'all: u = 0' }, 'Heat on the shape'); if (m[3]) return go('pwave', { method: 'fem', ...g, rules: 'all: u = 0' }, 'Waves on the shape'); return go('pmodes', { method: 'fem', ...g, rules: 'all: u = 0', c: '1' }, 'Lowest tones') } }
  if ((m = /^(u_t(?:t)?\s*=\s*.*\blap\(u\).*?)(?:\s+(?:on|in)\s+(.+))?$/i.exec(s))) { const g = m[2] ? shape(m[2].toLowerCase()) : {}; if (g) return go('pown', { method: 'fem', eq: m[1], ...g, ...(/^u_tt/i.test(m[1]) && { v0: '' }) }, 'Your own equation', false) }
  // Uncertain inputs: a b with a ~ normal(10, 1), b = 5 ± 0.2
  if ((m = /^(?:(sobol\s+indices|tornado\s+chart|morris\s+screening|sensitivity)\s+of\s+|(?:simulate|uncertainty\s+(?:of|in)|spread\s+of|monte\s+carlo\s+(?:for|of))\s+)(.+?)\s+(?:with|where|for|if|when)\s+(.+)$/i.exec(s)) && /~|±|\+\/?-/.test(m[3])) { const list = m[3].split(new RegExp(`\\s*(?:,|;|\\band\\b)\\s*(?=${L}\\s*(?:~|=))`)).map(t => t.trim()).filter(Boolean); if (list.every(t => new RegExp(`^${L}\\s*(?:~|=)\\s*\\S`).test(t))) { const w = m[1]?.toLowerCase(), f = { inputs: list.join('\n'), f: new RegExp(`^${L}\\s*=`).test(m[2]) ? m[2] : `y = ${m[2]}` }; return w ? go('usens', { method: w.startsWith('tor') ? 'tornado' : w.startsWith('mor') ? 'morris' : 'sobol', ...f }, 'What matters most') : go('uspread', { method: 'mc', ...f, limit: '', links: '', watch: '' }, 'Runs with random inputs') } }
  return null
}
