import type { Scope } from '../evaluate'
import { solveDerivative, solveIntegral, solveInterpolation, solveRoots } from './curves'
import { solveOptimum } from './peaks'
import { solveOdeSteps } from './paths'
import { solvePde } from './grids'
import { Reader } from './read'
import { filled, topicOf } from './topics'
import type { NumAnswer, NumQuery } from './types'

/** Answers one question of the Numerical page. */
export function solveNumerical(q: NumQuery, scope: Scope): NumAnswer {
  const r = new Reader(filled(topicOf(q.topic), q.fields), scope, q.topic === 'ode' || q.topic === 'pde')
  switch (q.topic) {
    case 'roots': return solveRoots(r)
    case 'interpolate': return solveInterpolation(r)
    case 'derivative': return solveDerivative(r)
    case 'integral': return solveIntegral(r)
    case 'optimum': return solveOptimum(r)
    case 'ode': return solveOdeSteps(r)
    case 'pde': return solvePde(r)
  }
}
