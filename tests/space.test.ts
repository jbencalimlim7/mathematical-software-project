import { describe, expect, it } from 'vitest'
import { parse } from '../src/engine/parser'
import { analyzeCurve, analyzeSurface } from '../src/graph/analysis3'
import { COMMON3 } from '../src/graph/library'
import { classify3 } from '../src/graph/model'
import { autoZ, crossing, frame, meshOf, slice, sliceText, type P3 } from '../src/graph/space'
import type { Box, Mesh } from '../src/graph/mesh'
import { itemLatex } from '../src/graph/text'
import { DEFAULT_SETTINGS } from '../src/engine/evaluate'

const scope = { vars: {}, fns: {}, mats: {}, settings: DEFAULT_SETTINGS } as unknown as Parameters<typeof classify3>[1], B: Box = [-5, 5, -5, 5, -5, 5]
const pts = (a: ArrayLike<number>) => Array.from({ length: a.length / 3 }, (_, i) => [a[3 * i], a[3 * i + 1], a[3 * i + 2]] as P3)
const used = (m: Mesh) => { const p = pts(m.positions); return [...new Set(m.indices)].map(i => p[i]) }
const plot = (t: string, s = {}) => classify3(t, scope, s)

describe('3D input', () => {
  it.each([
    ['z = x^2 + y^2', 'surface'], ['x^2 + y^2', 'surface'], ['z = 2', 'surface'], ['y = x^2', 'implicit3'], ['x = y^2', 'implicit3'], ['x^2 + y^2 = 9', 'implicit3'], ['x^2 + y^2 + z^2 = 9', 'implicit3'], ['x + y + z = 1', 'implicit3'],
    ['r = 2', 'cylindrical'], ['r = 2 + cos(2z)', 'cylindrical'], ['rho = 3', 'spherical'], ['(cos(t), sin(t), t)', 'curve3'], ['(cos(t), sin(t))', 'curve3'], ['(u, v, u v)', 'psurface'], ['(1, 2, 3)', 'points3'], ['(1, 2)', 'points3'], ['{(1, 2, 3), (4, 5, 6)}', 'points3'],
    ['field(-y, x, z)', 'field3'], ['field(-y, x)', 'field3'], ['5', 'surface'], ['f(x, y) = x y', 'surface'], ['sin(x)', 'surface'],
  ])('%s is a %s', (t, k) => { const p = plot(t); expect(p.kind).toBe(k); expect(p.three).toBe(true) })
  it('explains regions', () => expect(() => plot('y > x')).toThrow(/2D graph/))
  it('reads r and theta in z', () => expect(plot('z = r^2 cos(2theta)').f[0](1, 2)).toBeCloseTo(-3, 12))
  it.each(Object.entries(COMMON3).flatMap(([g, l]) => l.map(p => [`${g}: ${p.name}`, p] as const)))('ready-made %s draws', (_, p) => {
    const q = plot(p.src, p.s), latex = plot(itemLatex(p.src, scope), p.s)
    expect(latex.kind).toBe(q.kind); expect(q.missing).toEqual([])
    if (!['curve3', 'points3', 'field3'].includes(q.kind)) expect(meshOf(q, B, 60)!.indices.length).toBeGreaterThan(300)
  })
})
describe('geometry', () => {
  it('maps to the scene and back', () => { for (const eq of [true, false]) { const f = frame([-1, 3, 0, 10, 2, 5], eq), p = f.from(f.to([2, 7, 3])); p.forEach((v, i) => expect(v).toBeCloseTo([2, 7, 3][i], 12)) } expect(frame([0, 10, 0, 5, 0, 10], true).half).toEqual([5, 2.5, 5]) })
  it('cuts surfaces exactly at the box', () => {
    const p = used(meshOf(plot('z = x^2 + y^2'), B, 60)!)
    expect(Math.max(...p.map(q => q[2]))).toBeCloseTo(5, 4); expect(Math.max(...p.map(q => q[2]))).toBeLessThanOrEqual(5.0001)
    for (const [x, y, z] of p) expect(Math.abs(z - x * x - y * y)).toBeLessThan(0.12)
  })
  it('keeps implicit surfaces on the surface', () => { for (const q of used(meshOf(plot('x^2 + y^2 + z^2 = 9'), B, 100)!)) expect(Math.hypot(...q)).toBeCloseTo(3, 1) })
  it('slices a sphere into a circle', () => { const c = pts(slice(meshOf(plot('x^2 + y^2 + z^2 = 9'), B, 100)!, 2, 1)); expect(c.length).toBeGreaterThan(40); for (const [x, y, z] of c) { expect(z).toBeCloseTo(1, 5); expect(Math.hypot(x, y)).toBeCloseTo(Math.sqrt(8), 1) } })
  it.each([['z = x^2 + y^2', 'z = 4', ([x, y, z]: P3) => [Math.hypot(x, y) - 2, z - 4]], ['x^2 + y^2 + z^2 = 9', 'z = 1', ([x, y, z]: P3) => [Math.hypot(x, y) - Math.sqrt(8), z - 1]], ['x^2 + y^2 + z^2 = 9', 'x^2 + y^2 = 4', ([x, y, z]: P3) => [Math.hypot(x, y) - 2, Math.abs(z) - Math.sqrt(5)]]] as const)('finds where %s meets %s', (a, b, f) => {
    const p = plot(a), q = plot(b), c = pts(crossing(p, q, meshOf(p, B, 100)!, meshOf(q, B, 100)!, B, 160)!)
    expect(c.length).toBeGreaterThan(30); for (const t of c) for (const e of f(t)) expect(Math.abs(e)).toBeLessThan(0.08)
  })
  it('fits the height', () => {
    const [a, b] = autoZ([(x, y) => x * x + y * y], [-5, 5, -5, 5], [-5, 5]); expect(a).toBeLessThanOrEqual(0); expect(b).toBeGreaterThan(40); expect(b).toBeLessThan(60)
    const [c, d] = autoZ([x => 1 / x], [-5, 5, -5, 5], [-5, 5]); expect(d - c).toBeLessThan(60)
    expect(autoZ([() => 2], [-5, 5, -5, 5], [-5, 5])).toEqual([1, 3])
  })
  it.each([['z = x^2 + y^2', 'x', 1], ['z = x^2 + y^2', 'z', 4], ['x^2 + y^2 + z^2 = 9', 'y', 2], ['y = x^2', 'z', 1]] as const)('writes the cut of %s at %s = %d', (t, axis, v) => { const s = sliceText(plot(t), axis, v)!; expect(s).toMatch(/=/); expect(() => parse(s, { vars: [], fns: [] })).not.toThrow(); if (axis === 'x') expect(s).toMatch(/^y = .*x\^2/) })
})
describe('3D study', () => {
  const box: [number, number, number, number] = [-2, 2, -2, 2], study = (t: string, p: [number, number] | null = null, d: [number, number] | null = null, b = box) => analyzeSurface(plot(t).expr!, {}, b, p, d)
  it('studies a saddle', () => {
    const r = study('z = x^2 - y^2', [1, 1], [3, 4])
    expect(r.critical).toHaveLength(1); expect(r.critical[0]).toMatchObject({ x: 0, y: 0, z: 0, type: 'saddle' })
    expect(r.volume).toBeCloseTo(0, 9); expect(r.point).toMatchObject({ z: 0, fx: 2, fy: -2 }); expect(r.point!.along).toBeCloseTo(-0.4, 12); expect(r.point!.steepest).toBeCloseTo(Math.sqrt(8), 12)
    expect(r.highest!.z).toBeCloseTo(4, 8); expect(r.lowest!.z).toBeCloseTo(-4, 8)
    expect(r.partials.map(p => p.text)).toEqual(['2*x', '-2*y', '2', '0', '-2'])
  })
  it('finds every critical point of x^3 - 3x + y^2', () => { const r = study('z = x^3 - 3x + y^2'); expect(r.critical.map(c => [c.x, c.y, c.z, c.type])).toEqual([[-1, 0, 2, 'saddle'], [1, 0, -2, 'minimum']]) })
  it('integrates', () => { expect(study('z = x^2 + y^2', null, null, [0, 1, 0, 1]).volume).toBeCloseTo(2 / 3, 9); expect(study('z = x + 2y', null, null, [0, 1, 0, 1]).area).toBeCloseTo(Math.sqrt(6), 9); expect(study('z = e^(-x^2-y^2)', null, null, [-5, 5, -5, 5]).volume).toBeCloseTo(Math.PI, 7) })
  it('says when a surface has gaps', () => { const r = study('z = sqrt(1 - x^2 - y^2)'); expect(r.volume).toBeNull(); expect(r.notes.join()).toMatch(/not defined/); expect(r.highest!.z).toBeCloseTo(1, 6) })
  it('studies a helix', () => {
    const e = plot('(3cos(t), 3sin(t), 4t)').exprs!, r = analyzeCurve(e, {}, 0, 2 * Math.PI, 0)
    expect(r.length).toBeCloseTo(10 * Math.PI, 8); expect(r.speed).toBeCloseTo(5, 12); expect(r.curvature).toBeCloseTo(3 / 25, 12); expect(r.v.map(v => v + 0)).toEqual([0, 3, 4])
    expect(plot(r.tangent).kind).toBe('curve3')
  })
})
