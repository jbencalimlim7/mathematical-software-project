import { describe, expect, it } from 'vitest'
import { ancestors, area, Builder, descendants, dist, equation, FIGURES, measure, meets, nearest, type Obj, perimeter, place, polygonName, type Pt, ready, type Shape, shapes, travel } from '../src/engine/geometry'

const build = (...lines: string[]) => { const b = new Builder([]); lines.forEach(l => b.type(l, Number)); return b }
const at = (f: Obj[], n: string): Pt => { const s = shapes(f).get(f.find(o => o.name === n)!.id); if (s?.t !== 'point') throw new Error(`${n} is not a point now`); return s.p }
const shape = (f: Obj[], n: string) => shapes(f).get(f.find(o => o.name === n)!.id)!
const move = (f: Obj[], n: string, ...v: number[]) => f.map(o => (o.name === n ? { ...o, v } : o))
const near = (a: Pt, b: Pt, d = 9) => { expect(a[0]).toBeCloseTo(b[0], d); expect(a[1]).toBeCloseTo(b[1], d) }
const TRI = ['A = (0, 0)', 'B = (4, 0)', 'C = (0, 3)']

describe('geometry: constructions', () => {
  it('midpoint, circumcircle and tangents', () => {
    const f = build(...TRI, 'M = midpoint(A, B)', 'c = circle(A, B, C)', 'p = polygon(A, B, C)').figure
    near(at(f, 'M'), [2, 0]); const c = shape(f, 'c'); expect(c.t === 'circle' && [c.c[0], c.c[1], c.r]).toEqual([2, 1.5, 2.5])
    const g = build('O = (0, 0)', 'P = (5, 0)', 'c = circle(O, 3)', 't = tangent(P, c)').figure
    for (const o of g.filter(q => q.kind === 'tangent')) { const n = nearest(shapes(g).get(o.id)!, [0, 0])!; expect(dist(n.p, [0, 0])).toBeCloseTo(3, 10) }
    expect(g.filter(q => q.kind === 'tangent')).toHaveLength(2)
    const h = build('O = (0, 0)', 'P = (3, 0)', 'c = circle(O, P)', 't = tangent(P, c)').figure; expect(equation(shape(h, 't'))).toBe('x = 3')
  })
  it('perpendicular, parallel and bisectors', () => {
    const f = build(...TRI, 'l = line(B, C)', 'h = perpendicular(A, l)', 'q = parallel(A, l)', 'm = bisector(A, B)', 'w = anglebisector(B, A, C)', 'H = meet(h, l)').figure
    near(at(f, 'H'), [1.44, 1.92]); expect(equation(shape(f, 'q'))).toBe('y = -0.75x'); expect(equation(shape(f, 'm'))).toBe('x = 2'); expect(equation(shape(f, 'w'))).toBe('y = x')
  })
  it('regular polygons', () => { for (const n of [3, 4, 5, 6, 12]) { const s = shape(build('A = (0, 0)', 'B = (2, 0)', `p = regular(A, B, ${n})`).figure, 'p'); if (s.t !== 'poly') throw Error(); expect(area(s.p)).toBeCloseTo(n / Math.tan(Math.PI / n), 9); expect(perimeter(s.p)).toBeCloseTo(2 * n, 9) } })
  it('moves and copies', () => {
    const f = build(...TRI, 'p = polygon(A, B, C)', 'v = vector(A, B)', 'D = translate(C, v)', 'E = rotate(B, A, 90)', 'F = reflect(C, A)', 'G = dilate(B, C, 2)', 'k = circle(B, 1)', 'j = dilate(k, A, -3)', 'l = line(A, B)', 'H = reflect(C, l)').figure
    near(at(f, 'D'), [4, 3]); near(at(f, 'E'), [0, 4]); near(at(f, 'F'), [0, -3]); near(at(f, 'G'), [8, -3]); near(at(f, 'H'), [0, -3])
    const j = shape(f, 'j'); expect(j.t === 'circle' && [j.c[0], j.r]).toEqual([-12, 3])
  })
  it('angles are the smaller one, in degrees', () => { const f = build(...TRI, 'a = angle(B, A, C)', 'b = angle(C, A, B)', 'd = angle(A, B, C)').figure; expect(measure(shape(f, 'a'))!.v).toBeCloseTo(90, 10); expect(measure(shape(f, 'b'))!.v).toBeCloseTo(90, 10); expect(measure(shape(f, 'd'))!.v).toBeCloseTo(36.8698976, 6) })
  it('distance to a point, line and circle', () => { const f = build(...TRI, 'l = line(B, C)', 'a = distance(A, l)', 'b = distance(B, C)', 'c = circle(B, 1)', 'd = distance(A, c)').figure; expect(measure(shape(f, 'a'))!.v).toBeCloseTo(2.4, 10); expect(measure(shape(f, 'b'))!.v).toBeCloseTo(5, 10); expect(measure(shape(f, 'd'))!.v).toBeCloseTo(3, 10) })
})
describe('geometry: crossings', () => {
  const c = (x: number, y: number, r: number): Shape => ({ t: 'circle', c: [x, y], r })
  it('circles', () => { expect(meets(c(0, 0, 5), c(6, 0, 5)).map(p => p!.map(v => Math.round(v * 1e9) / 1e9))).toEqual([[3, 4], [3, -4]]); expect(meets(c(0, 0, 1), c(5, 0, 1))).toEqual([null, null]); expect(meets(c(0, 0, 5), c(1, 0, 1))).toEqual([null, null]); near(meets(c(0, 0, 1), c(2, 0, 1))[0]!, [1, 0], 6) })
  it('a crossing disappears and comes back at the same place', () => {
    const f = build('A = (0, 0)', 'B = (10, 0)', 's = segment(A, B)', 'O = (5, 3)', 'c = circle(O, 5)', 'P = meet(s, c)').figure
    near(at(f, 'P'), [1, 0]); const gone = move(f, 'O', 5, 9); expect(shape(gone, 'P')).toBeNull(); near(at(move(gone, 'O', 5, 4), 'P'), [2, 0])
  })
  it('a segment ends', () => { const b = build('A = (0, 0)', 'B = (1, 0)', 's = segment(A, B)', 'C = (2, -1)', 'D = (2, 1)', 'l = line(C, D)'); expect(() => b.type('P = meet(s, l)', Number)).toThrow(/do not cross/); expect(b.figure).toHaveLength(6) })
  it('a corner of a polygon counts once', () => { const b = build(...TRI, 'p = polygon(A, B, C)', 'D = (1, 1)', 'l = line(A, D)', 'P = meet(p, l)'); expect(b.figure.filter(o => o.kind === 'meet')).toHaveLength(2) })
})
describe('geometry: points on curves', () => {
  it('nearest and place agree', () => {
    const f = build(...TRI, 'p = polygon(A, B, C)', 'c = circle(A, 2)', 's = segment(B, C)', 'r = ray(A, B)').figure
    for (const n of ['p', 'c', 's', 'r']) for (const q of [[1, 2], [-3, 1], [5, -2], [3, 3]] as Pt[]) { const s = shape(f, n), m = nearest(s, q)!; near(place(s, m.v)!, m.p); for (let i = 0; i <= 200; i++) expect(dist(q, place(s, travel(s, i / 200))!)).toBeGreaterThan(dist(q, m.p) - 1e-9) }
  })
  it('a point on a segment keeps its share', () => { const f = build('A = (0, 0)', 'B = (4, 0)', 's = segment(A, B)', 'P = on(s, 0.25)').figure; near(at(move(f, 'B', 0, 8), 'P'), [0, 2]) })
  it('the parabola and the ellipse are right', () => {
    const p = ready(FIGURES.findIndex(f => f.name.startsWith('Parabola'))), l = shape(p, 'l'); if (l.t !== 'path') throw Error()
    expect(l.p.filter(Boolean).length).toBeGreaterThan(300); for (const q of l.p) if (q) expect(q[1]).toBeCloseTo(q[0] ** 2 / 4, 8)
    const e = ready(FIGURES.findIndex(f => f.name.startsWith('Ellipse'))), m = shape(e, 'l'); if (m.t !== 'path') throw Error()
    for (const q of m.p) expect(dist(q!, [-1.5, 0]) + dist(q!, [1.5, 0])).toBeCloseTo(5, 8)
  })
})
describe('geometry: ready-made figures', () => {
  it.each(FIGURES.map((f, i) => [f.name, i] as const))('%s exists', (_, i) => { const f = ready(i), s = shapes(f); for (const o of f) expect(s.get(o.id), o.name).toBeTruthy() })
  it('theorems hold after moving', () => {
    const t = ready(4); for (const v of [0.3, 1.5, 4, 5.9]) expect(measure(shape(move(t, 'C', v), 'α'))!.v).toBeCloseTo(90, 8)
    const p = move(ready(5), 'B', 5, 2), a = ['q', 'r', 's'].map(n => measure(shape(p, n))!.v); expect(a[0] + a[1]).toBeCloseTo(a[2], 8)
    const m = move(ready(2), 'C', -3, 7), G = at(m, 'G'); near(G, [(-4 + 5 - 3) / 3, (-3 - 2 + 7) / 3])
    const inc = move(ready(1), 'C', 2, 6), c = shape(inc, 'c'); if (c.t !== 'circle') throw Error(); for (const [x, y] of [['A', 'B'], ['B', 'C'], ['A', 'C']]) { const b = new Builder(inc), l = b.type(`line(${x}, ${y})`, Number)[0]; expect(dist(nearest(b.shapes.get(l.id)!, c.c)!.p, c.c)).toBeCloseTo(c.r, 8) }
  })
  it('Pythagoras squares lie outside of the triangle', () => { const f = ready(5), s = shape(f, 'q'); if (s.t !== 'poly') throw Error(); expect(Math.min(...s.p.map(p => p[1]))).toBeCloseTo(-3, 9); const h = shape(f, 's'); if (h.t !== 'poly') throw Error(); expect(Math.max(...h.p.map(p => p[0]))).toBeGreaterThan(3); const r = shape(f, 'r'); if (r.t !== 'poly') throw Error(); expect(Math.min(...r.p.map(p => p[0]))).toBeCloseTo(-4, 9) })
})
describe('geometry: names, text and errors', () => {
  it.each<[string, string[]]>([['Right triangle', ['0,0', '4,0', '0,3']], ['Equilateral triangle', ['0,0', '2,0', `1,${Math.sqrt(3)}`]], ['Isosceles triangle', ['0,0', '2,0', '1,5']], ['Square', ['0,0', '1,1', '0,2', '-1,1']], ['Rectangle', ['0,0', '3,0', '3,1', '0,1']], ['Rhombus', ['0,0', '2,1', '4,0', '2,-1']], ['Parallelogram', ['0,0', '3,0', '4,1', '1,1']], ['Trapezium', ['0,0', '5,0', '3,1', '1,1']], ['Kite', ['0,0', '1,1', '0,4', '-1,1']], ['Crossed polygon', ['0,0', '2,2', '2,0', '0,2']], ['Flat figure', ['0,0', '1,1', '2,2']]])('%s', (n, p) => { expect(polygonName(p.map(q => q.split(',').map(Number) as unknown as Pt))).toBe(n) })
  it('equations', () => { const f = build('A = (1, 2)', 'B = (3, 6)', 'l = line(A, B)', 'c = circle(A, 3)', 'O = (0, 0)', 'k = circle(O, 2)', 'D = (5, 2)', 'h = line(A, D)').figure; expect(['l', 'c', 'k', 'h', 'A'].map(n => equation(shape(f, n)))).toEqual(['y = 2x', '(x - 1)^2 + (y - 2)^2 = 9', 'x^2 + y^2 = 4', 'y = 2', '(1, 2)']) })
  it('dependents', () => { const f = ready(0), id = (n: string) => f.find(o => o.name === n)!.id; expect(descendants(f, id('C'))).toEqual(new Set(['C', 'p', 'b', 'O', 'c'].map(id))); expect(ancestors(f, [id('a')])).toEqual(new Set(['a', 'A', 'B'].map(id))) })
  it('new names are free', () => { const b = build(...TRI, 'segment(A, B)', 'segment(B, C)', 'circle(A, 1)', 'polygon(A, B, C)', 'midpoint(A, B)', '(7, 7)'); expect(new Set(b.figure.map(o => o.name)).size).toBe(b.figure.length); expect(b.find('D')?.kind).toBe('midpoint') })
  it('points inside a command', () => { expect(build('segment((0, 0), (3, 4))').figure.map(o => o.kind)).toEqual(['point', 'point', 'segment']) })
  it.each<[string, RegExp]>([['A = (1, 2)', /already/], ['segment(A, Z)', /no object called Z/], ['segment(A)', /needs 2/], ['segment(A, A)', /different/], ['circle(A, -1)', /larger than 0/], ['foo(A)', /not a tool/], ['regular(A, B, 2)', /3 to 60/], ['hello', /for example/], ['perpendicular(A, B)', /needs a line/], ['(1, x)', /not a number/], ['locus(A, B)', /needs a point that lies/], ['segment((9, 9), Q)', /no object/]])('%s is refused and changes nothing', (l, m) => { const b = build(...TRI); expect(() => b.type(l, Number)).toThrow(m); expect(b.figure).toHaveLength(3) })
})
