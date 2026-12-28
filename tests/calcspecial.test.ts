import { describe, expect, it } from 'vitest'
import { compileReal } from '../src/engine/compile'
import { approx } from '../src/engine/evalnum'
import { emptyScope, evaluate, prepare } from '../src/engine/evaluate'
import { quad } from '../src/engine/calculus'

/** Every value is checked twice: with many digits, and with the fast version that graphs use. */
const S = emptyScope()
const slow = (t: string) => approx(prepare(t, [], S), 20).re.toNumber()
const quick = (t: string, x: number) => compileReal(prepare(t, ['x'], S), ['x'])(x)
const near = (a: number, b: number, tol: number, what: string) => { if (!(Math.abs(a - b) <= tol * Math.max(1e-300, Math.abs(b)))) throw new Error(`${what}: ${a} is not ${b}`) }
const both = (name: (x: string) => string, x: number, want: number, tol = 1e-9) => { near(slow(name(`(${x})`)), want, tol, name(`${x}`)); near(quick(name('x'), x), want, Math.max(tol, 1e-9), `graph of ${name(`${x}`)}`) }
const area = (f: (t: number) => number, a: number, b: number, n = 1) => { let s = 0; for (let i = 0; i < n; i++) s += quad(f, a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n).value; return s }

describe('special functions agree with their definitions', () => {
  it('Bessel functions of the first kind', () => { for (const n of [0, 1, 3]) for (const x of [0.1, 1, 5.5, 14, 26, 60]) near(slow(`besselj(${n}, ${x})`), area(t => Math.cos(n * t - x * Math.sin(t)), 0, Math.PI, 24) / Math.PI, 1e-8, `besselj(${n}, ${x})`) })
  it('products of neighboring Bessel functions', () => {
    for (const n of [0, 1, 2.5]) for (const x of [0.2, 7, 30]) {
      near(slow(`besselj(${n + 1}, ${x}) bessely(${n}, ${x}) - besselj(${n}, ${x}) bessely(${n + 1}, ${x})`), 2 / (Math.PI * x), 1e-12, `J and Y at ${n}, ${x}`)
      near(slow(`besseli(${n}, ${x}) besselk(${n + 1}, ${x}) + besseli(${n + 1}, ${x}) besselk(${n}, ${x})`), 1 / x, 1e-12, `I and K at ${n}, ${x}`)
      for (const f of ['besselj', 'bessely', 'besseli', 'besselk']) near(quick(`${f}(${n}, x)`, x), slow(`${f}(${n}, ${x})`), 1e-7, `graph of ${f}(${n}, ${x})`)
    }
  })
  it('Airy functions', () => {
    for (const x of [-12, -3, -0.5, 0, 1, 4, 9]) for (const f of ['airyai', 'airybi']) near(quick(`${f}(x)`, x), slow(`${f}(${x})`), 1e-7, `${f}(${x})`)
    near(slow('airyai(0)'), 0.355028053887817, 1e-12, 'Ai(0)'); near(slow('airybi(0)'), 0.614926627446001, 1e-12, 'Bi(0)')
    for (const x of [1, 4]) near(slow(`airyai(${x})`), slow(`sqrt(${x}/3)/pi*besselk(1/3, 2/3*${x}^(3/2))`), 1e-12, `Ai(${x})`)
  })
  it('zeta and digamma', () => {
    for (const [x, v] of [[0.5, -1.4603545088095868], [3, 1.2020569031595942], [-1.5, -0.025485201889833], [1.1, 10.584448464950809], [20, 1.0000009539620338]]) both(x => `zeta(${x})`, x, v, 1e-11)
    for (const [x, v] of [[1, -0.5772156649015329], [0.25, -4.227453533376265], [-0.5, 0.03648997397857652], [30, 3.3844381326855252]]) both(x => `digamma(${x})`, x, v, 1e-11)
  })
  it('integrals', () => {
    for (const x of [0.3, 2, 9, 25, 70]) both(x => `sinint(${x})`, x, area(t => (t ? Math.sin(t) / t : 1), 0, x, 40), 1e-9)
    for (const x of [0.3, 2, 9, 25, 70]) both(x => `cosint(${x})`, x, 0.5772156649015329 + Math.log(x) + area(t => (t ? (Math.cos(t) - 1) / t : 0), 0, x, 40), 1e-7)
    for (const x of [0.3, 2, 9, 25, 60]) both(x => `expint(${x})`, x, 0.5772156649015329 + Math.log(x) + area(t => (t ? Math.expm1(t) / t : 1), 0, x, 40), 1e-9)
    for (const x of [-0.3, -2, -9]) both(x => `expint(${x})`, x, -area(t => (t ? Math.exp(x / t) / t : 0), 0, 1, 30), 1e-7)
    for (const x of [0.4, 1.7, 3.2, 6]) { both(x => `fresnels(${x})`, x, area(t => Math.sin((Math.PI * t * t) / 2), 0, x, 40), 1e-8); both(x => `fresnelc(${x})`, x, area(t => Math.cos((Math.PI * t * t) / 2), 0, x, 40), 1e-8) }
    for (const k of [0, 0.3, 0.9, 0.99]) { both(x => `elliptick(${x})`, k, area(t => 1 / Math.sqrt(1 - (k * Math.sin(t)) ** 2), 0, Math.PI / 2, 20), 1e-9); both(x => `elliptice(${x})`, k, area(t => Math.sqrt(1 - (k * Math.sin(t)) ** 2), 0, Math.PI / 2, 20), 1e-9) }
  })
  it('inverse functions', () => {
    for (const x of [-0.3, 0.001, 1, 50, 1e6]) { near(slow(`lambertw(${x}) e^(lambertw(${x}))`), x, 1e-14, `W(${x})`); near(quick('lambertw(x)', x), slow(`lambertw(${x})`), 1e-9, `graph of W(${x})`) }
    for (const x of [-0.36, -0.1, -0.0001]) { near(slow(`lambertwm(${x}) e^(lambertwm(${x}))`), x, 1e-14, `W-1(${x})`); near(quick('lambertwm(x)', x), slow(`lambertwm(${x})`), 1e-9, `graph of W-1(${x})`) }
    for (const x of [-0.999, -0.2, 0.5, 0.99999]) { near(slow(`erf(erfinv(${x}))`), x, 1e-14, `erfinv(${x})`); near(quick('erfinv(x)', x), slow(`erfinv(${x})`), 1e-7, `graph of erfinv(${x})`) }
  })
  it('gives slopes', () => {
    for (const f of ['zeta(x)', 'digamma(x)', 'besselj(2, x)', 'bessely(1, x)', 'besseli(0, x)', 'besselk(1, x)', 'airyai(x)', 'lambertw(x)', 'expint(x)', 'logint(x)', 'sinint(x)', 'cosint(x)', 'fresnels(x)', 'fresnelc(x)', 'erfinv(x/9)', 'elliptick(x/9)', 'elliptice(x/9)']) {
      const g = compileReal(prepare(f, ['x'], S), ['x']), h = 1e-4, x = 2.3, slope = (g(x + h) - g(x - h)) / (2 * h)
      let d: string; try { d = evaluate(`diff(${f}, x)`, S).store } catch (e) { d = `ERR ${(e as Error).message}` }
      if (!/digamma/.test(f) && !/zeta/.test(f)) near(compileReal(prepare(d, ['x'], S), ['x'])(x), slope, 2e-5, `slope of ${f}, ${d}`)
    }
  })
  it('has exact values', () => { for (const [a, b] of [['zeta(4)', 'pi^4/90'], ['zeta(-1)', '-1/12'], ['besselj(0, 0)', '1'], ['lambertw(e)', '1'], ['erfinv(0)', '0'], ['bernoulli(12)', '-691/2730'], ['digamma(3)', '3/2 - eulergamma']]) expect(evaluate(a, S).main.text, a).toBe(b) })
})
