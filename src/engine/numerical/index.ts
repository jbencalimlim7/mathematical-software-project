import type { Scope } from '../evaluate'
import { solveDerivative, solveIntegral, solveInterpolation, solveRoots } from './curves'
import { solveOptimum } from './peaks'
import { solveOdeSteps } from './paths'
import { solvePde } from './grids'
import { solveGlobal, solveGoals, solveNonlinear } from '../optimize/curved'
import { solveInteger, solveLinear } from '../optimize/linear'
import { solveAssign, solveTransport } from '../optimize/network'
import { Reader } from './read'
import { filled, topicOf } from './topics'
import type { NumAnswer, NumQuery } from './types'

/** Answers one question of the Numerical page or the Optimization page. */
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
    case 'linear': return solveLinear(r)
    case 'integer': return solveInteger(r)
    case 'nonlinear': return solveNonlinear(r)
    case 'global': return solveGlobal(r)
    case 'goals': return solveGoals(r)
    case 'transport': return solveTransport(r)
    case 'assign': return solveAssign(r)
  }
}
