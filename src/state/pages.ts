import type { Workspace } from './store'

/** The workspaces in the order of the menu. `guide` is the guide section that explains each one, and `key` opens it with Alt. */
export const SPACES: { id: Workspace; name: string; title: string; key: number; guide: string }[] = [
  { id: 'home', name: 'Home', title: 'Home', key: 0, guide: 'Start here' }, { id: 'calculator', name: 'UltraCalc', title: 'UltraCalc', key: 1, guide: 'UltraCalc' }, { id: 'graph', name: 'Graph', title: '2D Graph', key: 2, guide: '2D Graph' },
  { id: 'graph3d', name: '3D Graph', title: '3D Graph', key: 3, guide: '3D Graph' }, { id: 'matrix', name: 'Matrix', title: 'Matrix', key: 4, guide: 'Matrix' }, { id: 'stats', name: 'Statistics', title: 'Statistics', key: 5, guide: 'Statistics' },
  { id: 'cas', name: 'CAS', title: 'Computer Algebra System', key: 6, guide: 'Computer Algebra System' },
  { id: 'geometry', name: 'Geometry', title: 'Geometry', key: 7, guide: 'Geometry' }, { id: 'programs', name: 'Programs', title: 'Programs', key: 8, guide: 'Programs' }, { id: 'mathbox', name: 'Math Box', title: 'Math Box', key: 9, guide: 'Math Box' },
]
/** Pages of the Statistics section and its tests, with the question that each one answers. */
export type Page = 'describe' | 'fit' | 'tests' | 'dist' | 'prob'
export const PAGES: { id: Page; name: string; hint: string }[] = [
  { id: 'describe', name: 'Describe', hint: 'Mean, median, spread, histogram and box plot' }, { id: 'fit', name: 'Fit', hint: 'Regression: a line or curve through the data' }, { id: 'tests', name: 'Tests', hint: 'Is the difference real? Tests and confidence intervals' },
  { id: 'dist', name: 'Distributions', hint: 'Normal, binomial, Poisson, t, F and more, with a shaded graph' }, { id: 'prob', name: 'Probability', hint: "Counting, events, Bayes' theorem and expected value" },
]
/** The parts of the Math Box. */
export type BoxId = 'dice' | 'coins' | 'line' | 'circle' | 'seq'
export const BOXES: { id: BoxId; name: string; hint: string }[] = [
  { id: 'dice', name: 'Dice roll', hint: 'Roll dice many times and compare with the exact chances' }, { id: 'coins', name: 'Coin toss', hint: 'Toss coins and watch the share of heads settle' },
  { id: 'line', name: 'Number line', hint: 'Show equations and inequalities on one line' }, { id: 'circle', name: 'Circle', hint: 'Unit circle, half circle and clock' },
  { id: 'seq', name: 'Sequences', hint: 'Terms from a rule or from the terms before, with a cobweb' },
]
export type TestId = 'mean' | 'two' | 'paired' | 'prop' | 'prop2' | 'good' | 'table' | 'anova' | 'corr' | 'var'
export const TESTS: { id: TestId; q: string; name: string }[] = [
  { id: 'mean', q: 'Is the average equal to a given value?', name: 'One mean (t or z)' }, { id: 'two', q: 'Do two groups have different averages?', name: 'Two means (t)' }, { id: 'paired', q: 'Did the same people or things change?', name: 'Paired t-test' },
  { id: 'anova', q: 'Do three or more groups have different averages?', name: 'ANOVA' }, { id: 'prop', q: 'Is a share or percentage equal to a given value?', name: 'One proportion (z)' }, { id: 'prop2', q: 'Do two groups have different shares?', name: 'Two proportions (z)' },
  { id: 'good', q: 'Do counts match what I expected?', name: 'Chi-square, goodness of fit' }, { id: 'table', q: 'Are two categories related?', name: 'Chi-square, independence' }, { id: 'corr', q: 'Do two measurements rise and fall together?', name: 'Correlation' }, { id: 'var', q: 'Do two groups have different spreads?', name: 'Two variances (F)' },
]
