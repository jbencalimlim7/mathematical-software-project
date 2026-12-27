import { expect, it } from 'vitest'
import { solveNumerical } from '../src/engine/numerical'
import { emptyScope } from '../src/engine/evaluate'
import { type Fields, filled, topicOf } from '../src/engine/numerical/topics'
import type { TopicId } from '../src/engine/numerical/types'
import { hull3 } from '../src/engine/shapes/figures'
import { interpret } from '../src/nl/interpret'

const s = emptyScope(), ask = (topic: TopicId, f: Fields) => solveNumerical({ topic, fields: filled(topicOf(topic), f) }, s), fact = (a: ReturnType<typeof ask>, n: string) => a.facts.find(f => f.name === n)?.value
it('triangles and conics', () => {
  expect(ask('triangle2', { method: 'parts', a: '', b: '5', c: '8', A: '60', B: '', C: '' }).answer).toContain('7'); expect(ask('triangle2', { method: 'parts', a: '6', b: '8', c: '', A: '40', B: '', C: '' }).say).toMatch(/Two different/); expect(() => ask('triangle2', { method: 'parts', a: '1', b: '2', c: '5', A: '', B: '', C: '' })).toThrow()
  expect(ask('triangle2', { method: 'compare', s1: '3, 4, 5', s2: '10, 6, 8' }).answer).toContain('Similar'); expect(JSON.stringify(ask('conic', { method: 'equation', f: '5x^2 + 4x*y + 8y^2 = 36' }))).toMatch(/[Ee]llipse/); expect(JSON.stringify(ask('conic', { method: 'equation', f: 'x*y = 1' }))).toMatch(/[Hh]yperbola/); expect(JSON.stringify(ask('conic', { method: 'equation', f: 'y = x^2 - 4x + 1' }))).toMatch(/[Pp]arabola/)
})
it('lines, planes and transformations', () => {
  expect(ask('lines2', { method: 'point', p: '(3,4)', l: '3x + 4y = 0' }).answer).toContain('5'); expect(ask('lines3', { method: 'point', p: '(1,2,3)', e: 'x + 2y + 2z = 3' }).answer).toBe('d=\\frac{8}{3}'); expect(ask('lines3', { method: 'lineplane', p: '(0,0,0), (1,1,1)', e: 'x + 2y - z = 4' }).answer).toContain('2,\\;2,\\;2'); expect(ask('lines3', { method: 'lines', p: '(0,0,0), (1,0,0)', q2: '(0,1,2), (0,2,2)' }).answer).toContain('2')
  expect(ask('mapping', { method: 'four', p: '(0,0), (1,0), (1,1), (0,1)', q: '(0,0), (4,1), (3,3), (0,2)' }).answer.length).toBeGreaterThan(5)
})
it('exact solids agree with the hull of their corners', () => {
  for (const [m, V, F] of [['tetra', Math.SQRT2 / 12, 4], ['cube', 1, 6], ['octa', Math.SQRT2 / 3, 8], ['dodeca', (15 + 7 * Math.sqrt(5)) / 4, 12], ['icosa', (5 * (3 + Math.sqrt(5))) / 12, 20]] as const) { const a = ask('solid', { method: m, a: '1' }); expect(Number(/approx ([\d.]+)/.exec(a.answer)?.[1] ?? a.answer.slice(2))).toBeCloseTo(V, 7); expect(a.say).toContain(`${F} sides`) }
  const cube = hull3([[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [1, 0, 1], [0, 1, 1], [1, 1, 1], [0.5, 0.5, 0.5]])!; expect([cube.corners.length, cube.edges.length, cube.faces.length]).toEqual([8, 12, 6]); expect(cube.volume).toBeCloseTo(1, 12); expect(cube.surface).toBeCloseTo(6, 12); expect(hull3([[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]])).toBeNull()
  expect(ask('solid', { method: 'cone', r: '3', h: '4' }).store).toBe('12*pi'); expect(fact(ask('solid', { method: 'ellipsoid', a: '2', b: '2', c: '2' }), 'Surface')).toMatch(/^50\.265/); expect(() => ask('solid', { method: 'sphere', r: '-1' })).toThrow(/above 0/)
})
it('sets of points and polygons', () => {
  const p = '(0,0), (4,1), (6,5), (3,7), (1,4), (3,3)'; expect(ask('cloud', { method: 'hull', p }).drawings![0].move!.at).toHaveLength(6); expect(ask('cloud', { method: 'tree', p, q: '(5,4)' }).answer).toContain('Nearest: C'); expect(ask('polygon', { method: 'measure', p: '(0,0), (6,0), (6,4), (3,2), (0,4)' }).answer).toBe('A=18'); expect(ask('polygon', { method: 'measure', p: '(0,0), (sqrt(2),0), (0,1)' }).answer).toContain('\\sqrt{2}')
  expect(ask('polygon', { method: 'inside', p: '(0,0), (6,0), (6,4), (3,2), (0,4)', q1: '(3,3)' }).answer).toContain('Outside'); expect(() => ask('polygon', { method: 'measure', p: '(0,0), (1,1), (1,0), (0,1)' })).toThrow(/in order/); expect(ask('polygon', { method: 'overlap', p: '(0,0), (2,0), (2,2), (0,2)', q: '(1,1), (3,1), (3,3), (1,3)' }).answer).toContain('1')
})
it('curvature', () => {
  expect(ask('bend', { method: 'plane', f: 'x^2', t: '0' }).answer).toBe('\\kappa(0)=2'); expect(ask('bend', { method: 'space', f: '(cos(t), sin(t), t)', t: '0' }).answer).toContain('\\frac{1}{2}'); expect(ask('bend', { method: 'surface', f: 'x^2 - y^2', uv: '0, 0' }).answer).toContain('-\\frac{4}')
  const g = ask('bend', { method: 'geodesic', f: '(sin(v)cos(u), sin(v)sin(u), cos(v))', uv: '0, pi/2', d: '1, 0', len: 'pi' }); expect(g.answer).toMatch(/3\.14159/)
})
it('understands questions', () => {
  const q = (t: string) => { const a = interpret(t, { scope: s, matrices: [] }) as { topic?: string; fields?: Fields; workspace?: string }; return [a.topic ?? a.workspace, a.fields] }
  expect(q('open computational geometry')[0]).toBe('shapes'); for (const [t, m] of [['convex hull', 'hull'], ['closest pair', 'closest'], ['smallest enclosing circle', 'circle'], ['delaunay triangulation', 'delaunay'], ['voronoi diagram', 'voronoi'], ['minimum bounding box', 'box']]) expect(q(`${t} of (0,0), (4,1), (2,5) and (1,2)`), t).toMatchObject(['cloud', { method: m, p: '(0,0), (4,1), (2,5), (1,2)' }])
  expect(q('is (3,1) inside the polygon (0,0), (6,0), (6,4)')).toMatchObject(['polygon', { method: 'inside' }]); expect(q('solve the triangle with sides 3, 4, 5')).toMatchObject(['triangle2', { a: '3', c: '5' }]); expect(q('solve the triangle with b = 5, c = 8, A = 60')).toMatchObject(['triangle2', { A: '60', a: '' }]); expect(q('volume of a cone with radius 3 and height 4')).toMatchObject(['solid', { method: 'cone', r: '3', h: '4' }])
  expect(q('distance from (1,2,3) to the plane x + 2y + 2z = 3')[0]).toBe('lines3'); expect(q('distance from (3,4) to the line x + 2y = 1')[0]).toBe('lines2'); expect(q('classify the conic 5x^2 + 4x*y + 8y^2 = 36')[0]).toBe('conic'); expect(q('curvature of x^2 at x = 0')).toMatchObject(['bend', { method: 'plane', t: '0' }]); expect(q('gaussian curvature of x^2 - y^2 at (0, 0)')).toMatchObject(['bend', { method: 'surface' }])
})
