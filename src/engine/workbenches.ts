import { ABSTRACT, solveAbstract } from './abstract/topics'
import { ALGOS, solveAlgo } from './algos/topics'
import { BAYES, solveBayes } from './bayes/bayes'
import { LEARN, solveLearn } from './learn/topics'
import { LOGICS, solveLogic } from './sat/topics'
import { PDE2, solvePde2 } from './pde2/pde2'
import { solveUnsure, UNSURE } from './unsure/unsure'
import { COMPLEX, solveComplex } from './complex/topics'
import { DYNAMICS, solveDynamic } from './dynamics/topics'
import { STATMODELS, solveStat } from './statmodels/topics'
import { solveStudy, STUDY } from './study/topics'
import { DISCRETE, solveDiscrete } from './discrete/topics'
import { NUMBERS, solveNumber } from './integers/topics'
import { MEASURES, solveMeasure } from './measure/topics'
import { MODELS, solveModel } from './model/topics'
import type { Reader } from './numerical/read'
import type { Topic } from './numerical/topics'
import type { AbstractId, AlgoId, BayesId, LearnId, SatId, BenchId, CircuitId, ChemId, CivilId, MechId, ComplexId, ControlId, DynId, LaplaceId, ModelId, NumAnswer, NumberId, Pde2Id, ShapeId, SignalId, SpecialId, StatId, StudyId, TensorId, TopicId, UnitId, UnsureId, WaveletId } from './numerical/types'
import { SIGNALS, solveSignal } from './signals/topics'
import { LAPLACE, solveLaplaceZ } from './transforms/topics'
import { CIRCUIT, solveElectric } from './circuits/topics'
import { CHEM, solveChem } from './chemistry/chem'
import { CIVIL, solveCivil } from './mechanics/civil'
import { MECH, solveMech } from './mechanics/mech'
import { CONTROL, solveControl } from './controls/topics'
import { solveWave, WAVES } from './wavelets/topics'
import { SHAPES, solveShape } from './shapes/topics'
import { solveSpecial, SPECIAL } from './special/topics'
import { solveTensor, TENSORS } from './tensors/topics'

/**
 * The pages that are made only of topics. This list is the one place where such a page is entered:
 * the engine, the menus, the search and the page itself all read it.
 */
export interface Bench {
  /** The workspace of the page. */
  id: BenchId
  /** The form entry that remembers which topic is open. */
  k: string
  /** How a search names it. */
  name: string
  list: Topic[]
  solve: (id: TopicId, r: Reader) => NumAnswer
  /** Angles are in radians here, whatever the setting is. */
  radians?: boolean
}
export const BENCHES: Bench[] = [
  { id: 'units', k: 'unit', name: 'Engineering units', list: MEASURES, solve: (id, r) => solveMeasure(id as UnitId, r), radians: true },
  { id: 'signals', k: 'sig', name: 'Fourier and signals', list: SIGNALS, solve: (id, r) => solveSignal(id as SignalId, r), radians: true },
  { id: 'transforms', k: 'lapl', name: 'Laplace and Z', list: LAPLACE, solve: (id, r) => solveLaplaceZ(id as LaplaceId, r), radians: true },
  { id: 'wavelets', k: 'wav', name: 'Wavelets', list: WAVES, solve: (id, r) => solveWave(id as WaveletId, r), radians: true },
  { id: 'control', k: 'con', name: 'Control', list: CONTROL, solve: (id, r) => solveControl(id as ControlId, r), radians: true },
  { id: 'circuits', k: 'ckt', name: 'Electrical', list: CIRCUIT, solve: (id, r) => solveElectric(id as CircuitId, r), radians: true },
  { id: 'mechanics', k: 'mec', name: 'Mechanical', list: MECH, solve: (id, r) => solveMech(id as MechId, r), radians: true },
  { id: 'civil', k: 'civ', name: 'Civil', list: CIVIL, solve: (id, r) => solveCivil(id as CivilId, r), radians: true },
  { id: 'chemical', k: 'che', name: 'Chemical', list: CHEM, solve: (id, r) => solveChem(id as ChemId, r), radians: true },
  { id: 'modeling', k: 'model', name: 'Mathematical modeling', list: MODELS, solve: (id, r) => solveModel(id as ModelId, r), radians: true },
  { id: 'bayes', k: 'bay', name: 'Bayesian analysis', list: BAYES, solve: (id, r) => solveBayes(id as BayesId, r), radians: true },
  { id: 'uncertain', k: 'unc', name: 'Uncertainty and sensitivity', list: UNSURE, solve: (id, r) => solveUnsure(id as UnsureId, r), radians: true },
  { id: 'statmodels', k: 'stm', name: 'Statistical models', list: STATMODELS, solve: (id, r) => solveStat(id as StatId, r), radians: true },
  { id: 'study', k: 'stu', name: 'Study planning', list: STUDY, solve: (id, r) => solveStudy(id as StudyId, r), radians: true },
  { id: 'dynamics', k: 'dyn', name: 'Dynamical systems', list: DYNAMICS, solve: (id, r) => solveDynamic(id as DynId, r), radians: true },
  { id: 'learn', k: 'lea', name: 'Machine learning', list: LEARN, solve: (id, r) => solveLearn(id as LearnId, r), radians: true },
  { id: 'algorithms', k: 'alg', name: 'Algorithm lab', list: ALGOS, solve: (id, r) => solveAlgo(id as AlgoId, r), radians: true },
  { id: 'logic', k: 'sat', name: 'Logic and SAT solver', list: LOGICS, solve: (id, r) => solveLogic(id as SatId, r), radians: true },
  { id: 'pde2', k: 'pds', name: 'Equations on 2D shapes', list: PDE2, solve: (id, r) => solvePde2(id as Pde2Id, r), radians: true },
  { id: 'numbers', k: 'nums', name: 'Number theory', list: NUMBERS, solve: (id, r) => solveNumber(id as NumberId, r) },
  { id: 'discrete', k: 'disc', name: 'Discrete mathematics', list: DISCRETE, solve: solveDiscrete },
  { id: 'shapes', k: 'shap', name: 'Computational geometry', list: SHAPES, solve: (id, r) => solveShape(id as ShapeId, r) },
  { id: 'complex', k: 'comp', name: 'Complex analysis', list: COMPLEX, solve: (id, r) => solveComplex(id as ComplexId, r), radians: true },
  { id: 'tensors', k: 'tens', name: 'Tensors', list: TENSORS, solve: (id, r) => solveTensor(id as TensorId, r), radians: true },
  { id: 'abstract', k: 'abst', name: 'Abstract algebra', list: ABSTRACT, solve: (id, r) => solveAbstract(id as AbstractId, r) },
  { id: 'special', k: 'spec', name: 'Specialized solvers', list: SPECIAL, solve: (id, r) => solveSpecial(id as SpecialId, r), radians: true },
]
export const benchOf = (topic: string): Bench | undefined => BENCHES.find(b => b.list.some(t => t.id === topic))
