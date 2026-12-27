import { describe, expect, it } from 'vitest'
import { ev, scope } from './helpers'
import { OPS, generate, runOp } from '../src/engine/linalg/index'
import * as N from '../src/engine/linalg/numeric'
import { Z } from '../src/engine/linalg/numeric'
import { parse } from '../src/engine/parser'
import { simplify } from '../src/engine/simplify'

const m = (s: string) => simplify(parse(s))
const op = (id: string, A: string, B?: string, k?: string) => runOp(id, { A: m(A), B: B ? m(B) : undefined, k: k ? m(k) : undefined })
const get = (r: ReturnType<typeof op>, label: string) => r.items.find(i => i.label === label)?.text

describe('matrix expressions', () => it.each([
  ['[1,2;3,4]*[5,6;7,8]', '[19, 22; 43, 50]'], ['[1,2;3,4]+[1,1;1,1]', '[2, 3; 4, 5]'], ['2[1,2;3,4]', '[2, 4; 6, 8]'], ['[1,2;3,4]^-1', '[-2, 1; 3/2, -1/2]'], ['[1,1;0,1]^10', '[1, 10; 0, 1]'],
  ['det([1,2;3,4])', '-2'], ['det([a,b;c,d])', 'a*d - b*c'], ['[1,2;3,4]^T', '[1, 3; 2, 4]'], ["[1,2;3,4]'", '[1, 3; 2, 4]'], ['trace([1,2;3,4])', '5'], ['rank([1,2;2,4])', '1'], ['rref([1,2,3;4,5,6])', '[1, 0, -1; 0, 1, 2]'],
  ['eigenvalues([2,1;1,2])', '{1, 3}'], ['eigenvalues([0,-1;1,0])', '{-i, i}'], ['eigenvalues([1,1;1,0])', '{(1 - sqrt(5))/2, (1 + sqrt(5))/2}'], ['charpoly([1,2;3,4],x)', 'x^2 - 5*x - 2'], ['dot([1,2,3],[4,5,6])', '32'], ['cross([1,0,0],[0,1,0])', '[0, 0, 1]'],
  ['norm([3,4])', '5'], ['unit([3,4])', '[3/5, 4/5]'], ['angle([1,0],[1,1])', 'pi/4'], ['[1,2;3,4] .* [2,0;1,1]', '[2, 0; 3, 4]'], ['det([1+i,2;3,1-i])', '-4'], ['pinv([1,2;2,4])', '[1/25, 2/25; 2/25, 4/25]'], ['linsolve([2,1;1,3],[3;5])', '[4/5; 7/5]'],
])('%s = %s', (a, b) => expect(ev(a)).toBe(b)))
describe('matrix errors', () => it.each([['[1,2;3,4]+[1,2,3]', /sizes/], ['[1,2;3,4]*[1,2,3]', /columns/], ['[1,2;2,4]^-1', /singular/], ['[1,2;3,4]+1', /identity/], ['sin([1,2;3,4])', /number/], ['exp([1,2;3,4])', /expm/], ['det([1,2,3;4,5,6])', /square/], ['cross([1,2],[3,4])', /3 components/]])('%s', (a, re) => expect(() => ev(a)).toThrow(re)))

const cases: Record<string, string> = {
  spd: '[4,2,1;2,5,3;1,3,6]', general: '[2,-1,0;1,3,5;4,1,-2]', singular: '[1,2,3;4,5,6;7,8,9]', complex: '[1+i,2;0,3-i]', hermitian: '[2,1-i;1+i,3]', defective: '[2,1,0;0,2,1;0,0,2]', cubic: '[1,2,0;3,1,1;0,1,4]', one: '[7]',
}
describe('every operation verifies its own identity', () => {
  const skip: Record<string, RegExp> = { cholesky: /positive definite|symmetric/, ldl: /symmetric|pivot/, inverse: /singular/, eigdecomp: /not diagonalizable/, jordan: /closed form/, logm: /invertible/, sqrtm: /no square root/, }
  for (const o of OPS.filter(o => o.needs === 'A')) it.each(Object.entries(cases))(`${o.id} on %s`, (_, a) => {
    try { for (const c of op(o.id, a).checks) expect(c, c.label).toMatchObject({ ok: true }) } catch (e) { if (!skip[o.id]?.test((e as Error).message)) throw e }
  })
})
describe('known results', () => {
  it('cholesky', () => expect(get(op('cholesky', '[4,12,-16;12,37,-43;-16,-43,98]'), 'L')).toBe('[2, 0, 0; 6, 1, 0; -8, 5, 3]'))
  it('svd', () => expect(get(op('svd', '[3,0;4,5]'), 'Σ')).toBe('[6.7082039324994, 0; 0, 2.2360679774998]'))
  it('jordan', () => expect(get(op('jordan', '[5,4,2,1;0,1,-1,-1;-1,-1,3,0;1,1,-1,2]'), 'J')).toMatch(/4, 1/))
  it('minimal polynomial', () => expect(get(op('minpoly', '[2,0,0;0,2,0;0,0,3]'), 'm(λ)')).toBe('lambda^2 - 5*lambda + 6'))
  it('expm of a rotation generator', () => expect(ev('expm([0,-pi/2;pi/2,0])')).toBe('[0, -1; 1, 0]'))
  it('expm of a nilpotent matrix', () => expect(ev('expm([0,1;0,0])')).toBe('[1, 1; 0, 1]'))
  it('sqrtm', () => expect(ev('sqrtm([33,24;48,57])')).toBe('[5, 2; 4, 7]'))
  it('properties', () => { const p = op('properties', '[0,1;0,0]'); expect(get(p, 'Nilpotent')).toBe('yes, A^2 = 0'); expect(get(p, 'Diagonalizable')).toBe('no'); expect(get(op('properties', '[2,1;1,2]'), 'Definiteness')).toBe('positive definite'); expect(get(op('properties', '[1,0;0,0]'), 'Idempotent (A² = A)')).toBe('yes') })
  it('row steps end in the reduced form', () => { const r = op('rref', '[1,2;3,4]'); expect(r.frames!.at(-1)!.rows).toEqual([['1', '0'], ['0', '1']]) })
  it('Hilbert matrix: exact inverse, and a warning', () => { const H = `[${generate('hilbert', 8, 8).map(r => r.join(',')).join(';')}]`; expect(op('inverse', H).checks[0].ok).toBe(true); expect(op('properties', H).notes.join()).toMatch(/ill-conditioned/) })
})
describe('linear systems', () => {
  const A = '[4,1,0;1,5,2;0,2,6]', B = '[1;2;3]'
  it.each(['gauss', 'gauss-jordan', 'solve-lu', 'cramer', 'solve-qr', 'solve-svd', 'jacobi', 'gauss-seidel', 'cg', 'lsq'])('%s agrees', id => {
    const r = op(id, A, B), x = r.items.find(i => ['X', 'x', 'x̂'].includes(i.label))!.text!
    r.checks.forEach(c => expect(c.ok, c.label).toBe(true))
    const v = ev(`approx(norm(${A}*${x.replace(/;/g, ';')}-${B}))`)
    expect(Number(v)).toBeLessThan(1e-10)
  })
  it('classifies', () => { expect(get(op('gauss-jordan', '[1,2;2,4]', '[1;3]'), 'Solution')).toMatch(/none/); expect(get(op('gauss-jordan', '[1,2;2,4]', '[1;2]'), 'Solutions')).toMatch(/infinitely/) })
  it('least squares line', () => expect(get(op('lsq', '[1,0;1,1;1,2]', '[6;0;0]'), 'x̂')).toBe('[5; -3]'))
  it('projection', () => expect(op('projection', '[1,0;1,1;1,2]', '[6;0;0]').items[0].text).toBe('[5; 2; -1]'))
})
describe('numerical stability', () => {
  let s = 7
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647 - 0.5
  const M = (n: number, k = n) => Z.from(Array.from({ length: n }, () => Array.from({ length: k }, rnd)), Array.from({ length: n }, () => Array.from({ length: k }, rnd)))
  const near = (a: Z, b: Z) => expect(a.add(b, -1).fro() / (b.fro() || 1)).toBeLessThan(1e-12)
  it.each([5, 20, 40])('random complex %i×%i', n => {
    const a = M(n), { Q, T } = N.schur(a), q = N.qr(a), h = N.hessenberg(a), v = N.svd(a)
    near(Q.mul(T).mul(Q.H()), a); near(Q.H().mul(Q), Z.eye(n)); near(q.Q.mul(q.R), a); near(h.Q.mul(h.H).mul(h.Q.H()), a); near(v.U.mul(Z.diag(v.S)).mul(v.V.H()), a)
  })
  it('expm(A) expm(-A) = I', () => { const a = M(8); near(N.expm(a).mul(N.expm(a.scale(-1))), Z.eye(8)) })
  it('exp(log A) = A', () => { const a = M(6); expect(N.expm(N.logm(a)).add(a, -1).fro() / a.fro()).toBeLessThan(1e-10) })
})
it('settings do not leak', () => expect(ev('angle([1,0],[0,1])', scope({ angle: 'deg' }))).toBe('90'))
