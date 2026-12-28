import type { Scope } from '../evaluate'
import { solveDerivative, solveIntegral, solveInterpolation, solveRoots } from './curves'
import { solveOptimum } from './peaks'
import { solveOdeSteps } from './paths'
import { solvePde } from './grids'
import { solveGlobal, solveGoals, solveNonlinear } from '../optimize/curved'
import { solveInteger, solveLinear } from '../optimize/linear'
import { solveAssign, solveTransport } from '../optimize/network'
import { solveCongruence, solveDivisor, solveFactor, solveModular, solvePrime, solveSquares } from '../integers/basic'
import { solveArith, solveCf, solveCipher, solveDioph, solveExplore, solveFamous } from '../integers/more'
import { solveDiscrete } from '../discrete/topics'
import { ABSTRACT, solveAbstract } from '../abstract/topics'
import { SPECIAL, solveSpecial } from '../special/topics'
import { TENSORS, solveTensor } from '../tensors/topics'
import { COMPLEX, solveComplex } from '../complex/topics'
import { SHAPES, solveShape } from '../shapes/topics'
import { Reader } from './read'
import { filled, topicOf } from './topics'
import type { AbstractId, ComplexId, NumAnswer, NumQuery, ShapeId, SpecialId, TensorId } from './types'

/** Answers one question of any page that is made of topics. */
export function solveNumerical(q: NumQuery, scope: Scope): NumAnswer {
  const r = new Reader(filled(topicOf(q.topic), q.fields), scope, ['ode', 'pde', 'bend'].includes(q.topic) || [...COMPLEX, ...TENSORS, ...SPECIAL].some(t => t.id === q.topic))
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
    case 'divisor': return solveDivisor(r)
    case 'factor': return solveFactor(r)
    case 'prime': return solvePrime(r)
    case 'explore': return solveExplore(r)
    case 'modular': return solveModular(r)
    case 'congruence': return solveCongruence(r)
    case 'dioph': return solveDioph(r)
    case 'residue': return solveSquares(r)
    case 'cfrac': return solveCf(r)
    case 'arith': return solveArith(r)
    case 'famous': return solveFamous(r)
    case 'cipher': return solveCipher(r)
    default: return SHAPES.some(t => t.id === q.topic) ? solveShape(q.topic as ShapeId, r) : COMPLEX.some(t => t.id === q.topic) ? solveComplex(q.topic as ComplexId, r) : TENSORS.some(t => t.id === q.topic) ? solveTensor(q.topic as TensorId, r) : ABSTRACT.some(t => t.id === q.topic) ? solveAbstract(q.topic as AbstractId, r) : SPECIAL.some(t => t.id === q.topic) ? solveSpecial(q.topic as SpecialId, r) : solveDiscrete(q.topic, r)
  }
}
