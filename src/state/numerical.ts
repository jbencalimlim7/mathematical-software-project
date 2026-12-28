import { emptyScope, names, type Scope } from '../engine/evaluate'
import { type Box, exampleOf, type Fields, filled, topicOf } from '../engine/numerical/topics'
import { PLANS } from '../engine/optimize/topics'
import { NUMBERS } from '../engine/integers/topics'
import { DISCRETE } from '../engine/discrete/topics'
import { ABSTRACT } from '../engine/abstract/topics'
import { SPECIAL } from '../engine/special/topics'
import { TENSORS } from '../engine/tensors/topics'
import { COMPLEX } from '../engine/complex/topics'
import { SHAPES } from '../engine/shapes/topics'
import type { TopicId } from '../engine/numerical/types'
import { odeTypeset } from '../engine/ode'
import { parse } from '../engine/parser'
import { toLatex } from '../engine/print'

/** Calculator text as LaTeX, for the boxes that take textbook input. */
function typeset(b: Box, t: string, topic: TopicId, s: Scope): string {
  if (!t || (b.kind !== 'math' && b.kind !== 'lines')) return t
  return t.split('\n').map(l => { try { return topic === 'ode' && b.k === 'f' || /'/.test(l) ? odeTypeset(l, names(s)) : toLatex(parse(l, names(s))) } catch { return l } }).join('\n')
}
/** The topics of the Optimization page. The one without limits is part of the numerical methods, and stands on both lists. */
export const OPTIMA = [...PLANS, topicOf('optimum')]
type Home = { workspace: 'numerical' | 'optimize' | 'numbers' | 'discrete' | 'shapes' | 'complex' | 'tensors' | 'abstract' | 'special'; k: 'num' | 'opt' | 'nums' | 'disc' | 'shap' | 'comp' | 'tens' | 'abst' | 'spec' }
const HOMES = new Map<string, Home>([...PLANS.map(t => [t.id, { workspace: 'optimize', k: 'opt' }] as [string, Home]), ...NUMBERS.map(t => [t.id, { workspace: 'numbers', k: 'nums' }] as [string, Home]), ...DISCRETE.map(t => [t.id, { workspace: 'discrete', k: 'disc' }] as [string, Home]), ...SHAPES.map(t => [t.id, { workspace: 'shapes', k: 'shap' }] as [string, Home]), ...COMPLEX.map(t => [t.id, { workspace: 'complex', k: 'comp' }] as [string, Home]), ...TENSORS.map(t => [t.id, { workspace: 'tensors', k: 'tens' }] as [string, Home]), ...ABSTRACT.map(t => [t.id, { workspace: 'abstract', k: 'abst' }] as [string, Home]), ...SPECIAL.map(t => [t.id, { workspace: 'special', k: 'spec' }] as [string, Home])])
/** The page of a topic, and the form entry that remembers which topic is open there. */
export const homeOf = (id: TopicId): Home => HOMES.get(id) ?? { workspace: 'numerical', k: 'num' }
/** The saved form entries for a topic. Every box is written, so that nothing of an earlier question stays behind. */
export function numericalForm(id: TopicId, f: Fields, s: Scope = emptyScope()): Record<string, string> {
  const t = topicOf(id), all = filled(t, f)
  return { [homeOf(id).k]: id, ...Object.fromEntries([['method', all.method], ['versus', all.versus], ...t.boxes.map(b => [b.k, typeset(b, all[b.k], id, s)])].map(([k, v]) => [`num.${id}.${k}`, v])) }
}
/** What is filled in for a topic now. A page that was never used shows its first example. */
export function numericalFields(form: Record<string, string>, id: TopicId): Fields {
  const t = topicOf(id), first = numericalForm(id, exampleOf(t, 0)), at = (k: string) => form[`num.${id}.${k}`] ?? first[`num.${id}.${k}`]
  return filled(t, Object.fromEntries(['method', 'versus', ...t.boxes.map(b => b.k)].map(k => [k, at(k)])))
}
