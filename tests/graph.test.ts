import { describe, expect, it } from 'vitest'
import { scope } from './helpers'
import { classify } from '../src/graph/model'
import { analyze, areaBetween, crossings, intersections } from '../src/graph/analysis'
import { curveY, implicit, join, step, ux, uy, type View } from '../src/graph/sample'
import { contour, grid, isosurface } from '../src/graph/mesh'
import { itemLatex } from '../src/graph/text'
import { drawScene, nearest } from '../src/graph/scene'
import { PdfSurface, SvgSurface, type Surface } from '../src/graph/surface'
import { prepare } from '../src/engine/evaluate'

const view: View = { x0: -10, x1: 10, y0: -10, y1: 10, w: 800, h: 800 }
const an = (s: string, a = -10, b = 10) => analyze(prepare(s, ['x'], scope()), 'x', {}, a, b)
const labels = (p: { label: string }[]) => p.map(q => q.label)

describe('what a line draws', () => it.each([
  ['x^2', 'function'], ['y=2x+1', 'function'], ['x=y^2', 'functionY'], ['x^2+y^2=25', 'implicit'], ['y>x^2', 'inequality'], ['0<y<x', 'inequality'], ['r=1+cos(theta)', 'polar'], ['r<2', 'polarInequality'], ['(cos(t),sin(t))', 'parametric'], ['(1,2)', 'points'], ['{(1,2),(3,4)}', 'points'],
  ['z=x^2+y^2', 'surface'], ['x*y', 'surface'], ['x^2+y^2+z^2=9', 'implicit3'], ['(cos(t),sin(t),t)', 'curve3'], ['(u,v,u*v)', 'psurface'], ['rho=2', 'spherical'], ['r=2+cos(z)', 'cylindrical'], ['z=r^2', 'surface'], ['field(-y,x)', 'field2'], ['field(x,y,z)', 'field3'], ['f(x)=x^3', 'function'], ['{x<0: -x, x^2}', 'function'], ['y=x^2 {0<x<2}', 'function'], ['', 'empty'],
])('%s is %s', (s, k) => expect(classify(s, scope()).kind).toBe(k)))
it('asks for sliders', () => { expect(classify('a*sin(b*x)', scope()).missing.sort()).toEqual(['a', 'b']); expect(classify('a*x', scope(), { a: 3 }).f[0](2)).toBe(6) })
it('degree mode applies to graphs', () => expect(classify('sin(x)', scope({ angle: 'deg' })).f[0](90)).toBeCloseTo(1, 12))
it('real cube roots of negative numbers', () => expect(classify('x^(1/3)', scope()).f[0](-8)).toBeCloseTo(-2, 12))

describe('sampling', () => {
  it('splits 1/x and tan x at poles', () => { expect(curveY(x => 1 / x, view)).toHaveLength(2); expect(curveY(Math.tan, view).length).toBeGreaterThanOrEqual(7) })
  it('splits a floor function, but not a steep line', () => { expect(curveY(Math.floor, view).length).toBeGreaterThanOrEqual(20); expect(curveY(x => 500 * x, view)).toHaveLength(1) })
  it('stays on the curve', () => { for (const line of curveY(Math.sin, view)) for (const [px, py] of line) expect(uy(view, py)).toBeCloseTo(Math.sin(ux(view, px)), 6) })
  it('reaches the edge of a domain', () => { const l = curveY(Math.sqrt, view); expect(ux(view, l[0][0][0])).toBeCloseTo(0, 9) })
  it('implicit circle: on the curve, closed, and one piece', () => { const { segs } = implicit((x, y) => x * x + y * y - 25, view); for (const s of segs) expect(Math.hypot(ux(view, s[0]), uy(view, s[1]))).toBeCloseTo(5, 2); expect(join(segs).length).toBeLessThanOrEqual(2) })
  it('implicit curves do not draw poles', () => expect(implicit((x, y) => 1 / (x - 0.013) - 0 * y, view).segs).toHaveLength(0))
  it('tick steps', () => expect([step(0, 10, 10), step(0, 1, 5), step(-300, 300, 8)]).toEqual([1, 0.2, 100]))
})
describe('analysis', () => {
  it('cubic', () => { const r = an('x^3-3x'); expect(labels(r.maxima)).toEqual(['(-1, 2)']); expect(labels(r.minima)).toEqual(['(1, -2)']); expect(labels(r.inflections)).toEqual(['(0, 0)']); expect(r.roots.map(p => p.exact)).toEqual(['-\\sqrt{3}', '0', '\\sqrt{3}']); expect(r.symmetry).toBe('odd'); expect(r.increasing).toHaveLength(2); expect(r.range).toBe('(-∞, ∞)'); expect(r.domain).toBe('all real numbers') })
  it('parabola', () => { const r = an('x^2-4'); expect(r.range).toBe('[-4, ∞)'); expect(r.decreasing[0]).toEqual([-10, 0]); expect(r.oblique).toEqual([]) })
  it('rational function', () => { const r = an('(x^2-1)/(x-2)'); expect(labels(r.vertical)).toEqual(['x = 2']); expect(r.oblique[0]).toMatchObject({ m: 1, b: 2 }); expect(r.domain).toBe('all real numbers except x = 2') })
  it('horizontal asymptote', () => { const r = an('(2x+1)/(x-1)'); expect(r.horizontal.map(h => h.y)).toEqual([2, 2]) })
  it('hole', () => { const r = analyze({ k: 'mul', a: [prepare('x^2-1', ['x'], scope()), { k: 'pow', b: prepare('x-1', ['x'], scope()), e: prepare('-1', [], scope()) }] }, 'x', {}, -5, 5); expect(labels(r.holes)).toEqual(['(1, 2)']); expect(r.vertical).toEqual([]) })
  it('square root and logarithm', () => { expect(an('sqrt(x-1)').domain).toBe('[1, ∞)'); expect(an('sqrt(x-1)').range).toBe('[0, ∞)'); const l = an('ln(x)'); expect(l.domain).toBe('(0, ∞)'); expect(labels(l.vertical)).toEqual(['x = 0']) })
  it('sine', () => { const r = an('sin(x)', -7, 7); expect(r.period).toBeCloseTo(2 * Math.PI); expect(r.range).toBe('[-1, 1]'); expect(labels(r.maxima)).toContain('(π/2, 1)') })
  it('tangent', () => { const r = an('tan(x)', -5, 5); expect(r.vertical.length).toBe(4); expect(r.maxima).toEqual([]) })
  it('corner of |x|', () => expect(labels(an('abs(x)').minima)).toEqual(['(0, 0)']))
  it('jump', () => expect(an('floor(x)', -2.5, 2.5).jumps.map(p => p.x)).toEqual([-2, -1, 0, 1, 2]))
  it('touching root', () => expect(labels(an('(x-1)^2').roots)).toEqual(['(1, 0)']))
  it('crossings and area', () => { expect(labels(intersections(x => x * x, x => x + 2, -5, 5))).toEqual(['(-1, 1)', '(2, 4)']); expect(areaBetween(x => x * x, x => x + 2, -1, 2)).toBeCloseTo(4.5, 10); expect(crossings((x, y) => x * x + y * y - 25, (x, y) => y - x - 1, -10, 10, -10, 10).map(p => p.label)).toEqual(['(-4, -3)', '(3, 4)']) })
})
describe('meshes', () => {
  it('sphere', () => { const m = isosurface((x, y, z) => x * x + y * y + z * z - 4, [-3, 3, -3, 3, -3, 3], 24); expect(m.indices.length).toBeGreaterThan(3000); for (let i = 0; i < m.positions.length; i += 3) expect(Math.hypot(m.positions[i], m.positions[i + 1], m.positions[i + 2])).toBeCloseTo(2, 1) })
  it('drops undefined cells', () => { const m = grid((x, y) => [x, y, Math.sqrt(1 - x * x - y * y)], -2, 2, -2, 2, 20, 20, [-2, 2, -2, 2, -2, 2]); expect(m.indices.length).toBeGreaterThan(0); expect(m.indices.length).toBeLessThan(20 * 20 * 6) })
  it('contours', () => { for (const s of contour((x, y) => x * x + y * y, 4, -3, 3, -3, 3, 60)) expect(Math.hypot(s[0], s[1])).toBeCloseTo(2, 2) })
})

describe('textbook form draws the same thing', () => it.each(['y=2x+1', 'x=y^2', 'x^2+y^2=25', 'y>x^2', '0<y<x', 'r=1+cos(theta)', '(5cos(3t),5sin(2t))', '(1,2)', '{(1,2),(3,4)}', 'z=x^2+y^2', 'x^2+y^2+z^2=9', '(cos(t),sin(t),t)', '((3+cos(v))cos(u),(3+cos(v))sin(u),sin(v))', 'rho=3+sin(4theta)sin(phi)', '{x<0: -x, x^2}', 'y=x^2 {0<x<2}', 'a*sin(b*x)', 'field(-y,x)'])('%s', s => {
  const p = classify(s, scope()), q = classify(itemLatex(s, scope()), scope())
  expect(q.kind).toBe(p.kind)
  p.f.forEach((f, i) => { const a = f(0.7, 1.3, 0.4), b = q.f[i](0.7, 1.3, 0.4); if (Number.isNaN(a)) expect(b).toBeNaN(); else expect(b).toBeCloseTo(a, 10) })
}))
describe('export', () => it('writes the same scene as SVG and as a valid PDF', () => {
  const plot = classify('x^2', scope()), theme = { bg: '#000000', text: '#ffffff', text2: '#aaaaaa', grid: '#222222', minor: '#111111', axis: '#888888' }
  const draw = (s: Surface) => drawScene(s, { view, layers: [{ id: 1, plot, color: '#5b9cf6', width: 2, dash: [], label: 'f', range: [0, 1], selected: false }], opts: { grid: true, minor: true, axes: true, numbers: true, polar: false, pi: true, xLabel: 'x', yLabel: 'y', heat: true }, theme, marks: [{ x: 0, y: 0, color: '#ffffff', label: '(0, 0)' }], guides: [] })
  const svg = new SvgSurface(800, 800, '#000000'), pdf = new PdfSurface(800, 800, '#000000')
  expect(nearest(draw(svg), 440, 360, 30)).toMatchObject({ id: 1 }); draw(pdf)
  expect(String(svg)).toContain('>2π<')
  const t = String(pdf), at = Number(/startxref\n(\d+)/.exec(t)![1])
  expect(t.slice(at, at + 4)).toBe('xref'); expect(t.slice(Number(t.slice(at).split('\n')[3].slice(0, 10))).startsWith('1 0 obj')).toBe(true); expect(t).not.toMatch(/NaN|undefined/)
}))

describe('calculus inside a graph', () => it.each([['diff(x^3, x)', 2, 12], ['integral(t^2, t, 0, x)', 3, 9], ['integral(e^(-t^2) sin(t^3), t, 0, x)', 1, 0.1250125], ['sum(k*x, k, 1, 4)', 2, 20], ['prod(k, k, 1, 4) x', 1, 24], ['integral(x^2, x, 0, x)', 3, 9], ['diff(x^2, x) + x', 1, 3]])('%s at %d', (s, x, want) => { const p = classify(s, scope()); expect(p.kind).toBe('function'); expect(p.f[0](x)).toBeCloseTo(want, 3) }))
it('r = 2 is a circle in 2D and a cylinder in 3D', () => { expect(classify('r = 2', scope()).kind).toBe('polar'); expect(classify('r = 2', scope(), {}, true).kind).toBe('cylindrical') })
