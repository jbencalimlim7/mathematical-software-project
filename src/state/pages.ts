/** Pages of the Statistics section and its tests, with the question that each one answers. */
export type Page = 'describe' | 'fit' | 'tests' | 'dist' | 'prob'
export const PAGES: { id: Page; name: string; hint: string }[] = [
  { id: 'describe', name: 'Describe', hint: 'Mean, median, spread, histogram and box plot' }, { id: 'fit', name: 'Fit', hint: 'Regression: a line or curve through the data' }, { id: 'tests', name: 'Tests', hint: 'Is the difference real? Tests and confidence intervals' },
  { id: 'dist', name: 'Distributions', hint: 'Normal, binomial, Poisson, t, F and more, with a shaded graph' }, { id: 'prob', name: 'Probability', hint: "Counting, events, Bayes' theorem and expected value" },
]
export type TestId = 'mean' | 'two' | 'paired' | 'prop' | 'prop2' | 'good' | 'table' | 'anova' | 'corr' | 'var'
export const TESTS: { id: TestId; q: string; name: string }[] = [
  { id: 'mean', q: 'Is the average equal to a given value?', name: 'One mean (t or z)' }, { id: 'two', q: 'Do two groups have different averages?', name: 'Two means (t)' }, { id: 'paired', q: 'Did the same people or things change?', name: 'Paired t-test' },
  { id: 'anova', q: 'Do three or more groups have different averages?', name: 'ANOVA' }, { id: 'prop', q: 'Is a share or percentage equal to a given value?', name: 'One proportion (z)' }, { id: 'prop2', q: 'Do two groups have different shares?', name: 'Two proportions (z)' },
  { id: 'good', q: 'Do counts match what I expected?', name: 'Chi-square, goodness of fit' }, { id: 'table', q: 'Are two categories related?', name: 'Chi-square, independence' }, { id: 'corr', q: 'Do two measurements rise and fall together?', name: 'Correlation' }, { id: 'var', q: 'Do two groups have different spreads?', name: 'Two variances (F)' },
]
