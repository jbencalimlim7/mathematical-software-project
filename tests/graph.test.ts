import { describe, expect, it } from 'vitest'
import { scope } from './helpers'
import { classify } from '../src/graph/model'
import { analyze, areaBetween, crossings, intersections } from '../src/graph/analysis'
import { curveY, implicit, join, sharpen, step, ux, uy, type View } from '../src/graph/sample'
import { contour, grid, isosurface } from '../src/graph/mesh'
import { itemLatex } from '../src/graph/text'
import { drawScene, nearest } from '../src/graph/scene'
import { toPdf } from '../src/graph/pdf'
import { PictureSurface, toSvg } from '../src/graph/picture'
import type { Surface } from '../src/graph/surface'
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
  describe('sharp points of implicit curves', () => {
    const heart = (x: number, y: number) => x * x + (1.25 * y - Math.sqrt(Math.abs(x))) ** 2 - 1
    const ends = (f: (x: number, y: number) => number, v: View, at: [number, number][], cell = 6) => {
      const pts = sharpen(f, v, join(implicit(f, v, cell).segs), cell).flat()
      for (const [x, y] of at) expect(Math.min(...pts.map(p => Math.hypot(p[0] - ((x - v.x0) / (v.x1 - v.x0)) * v.w, p[1] - ((v.y1 - y) / (v.y1 - v.y0)) * v.h))), `(${x}, ${y})`).toBeLessThan(0.3)
      return pts
    }
    const shot: View = { x0: -2.66, x1: 2.72, y0: -1.22, y1: 1.95, w: 866, h: 511 }, tips: [number, number][] = [[0, 0.8], [0, -0.8]]
    it.each([['as in the app', shot, 6], ['while moving', shot, 11], ['small', view, 6], ['on a grid line', { x0: -2, x1: 2, y0: -2, y1: 2, w: 600, h: 600 }, 6], ['off the grid', { x0: -1.913, x1: 2.071, y0: -1.507, y1: 1.61, w: 811, h: 633 }, 6]] as [string, View, number][])('heart, %s', (_, v, cell) => { ends(heart, v, tips, cell) })
    it('heart, close up', () => { ends(heart, { x0: -0.013, x1: 0.011, y0: 0.79, y1: 0.81, w: 800, h: 660 }, [tips[0]]) })
    it('diamond, astroid and slanted cusp', () => {
      ends((x, y) => Math.abs(x) + Math.abs(y) - 5, { ...view, x1: 10.3, y0: -9.7 }, [[5, 0], [-5, 0], [0, 5], [0, -5]])
      ends((x, y) => Math.cbrt(x * x) + Math.cbrt(y * y) - 4, { ...view, x1: 10.3, y0: -9.7 }, [[8, 0], [-8, 0], [0, 8], [0, -8]])
      ends((x, y) => (y - x) ** 2 - (x + y - 1) ** 3, { ...view, x1: 10.3, y0: -9.7 }, [[0.5, 0.5]])
    })
    it('every point stays on the curve', () => { const v = shot; for (const p of ends(heart, v, tips)) { const x = ux(v, p[0]), y = uy(v, p[1]); expect(Math.abs(heart(x, y))).toBeLessThan(0.02) } })
    it('busy pictures get no stray lines', () => {
      const v = { ...view, w: 900, h: 700 }
      // Parts of a line with no change of sign close by on either side.
      const stray = (f: (x: number, y: number) => number, l: [number, number][][]) => { let n = 0; for (const p of l) for (let i = 1; i < p.length; i++) { const [a, b] = p[i - 1], [c, d] = p[i], k = Math.hypot(c - a, d - b); if (k > 4.5) for (const t of [0.25, 0.5, 0.75]) { const x = a + (c - a) * t, y = b + (d - b) * t, h = (s: number) => f(ux(v, x + (s * (b - d)) / k), uy(v, y + (s * (c - a)) / k)); if (h(1.6) * h(-1.6) > 0 && h(0.8) * h(-0.8) > 0 && h(0) * h(1.6) > 0) n++ } } return n }
      for (const f of [(x: number, y: number) => Math.abs(Math.sin(2 * x)) + Math.abs(Math.sin(2 * y)) - 0.7, (x: number, y: number) => Math.tan(x * y) - 1, (x: number, y: number) => Math.sin(3 * x) * Math.cos(3 * y) - 0.3, (x: number, y: number) => Math.sin(x * x + y * y) - Math.cos(x * y)]) { const l = join(implicit(f, v).segs); expect(stray(f, sharpen(f, v, l))).toBe(0) }
    })
    it('leaves smooth curves and crossings alone', () => { for (const f of [(x: number, y: number) => x * x + y * y - 25, (x: number, y: number) => (x * x + y * y) ** 2 - 25 * (x * x - y * y), (x: number, y: number) => x * y, (x: number, y: number) => x * x + y * y - 0.02]) { const l = join(implicit(f, view).segs); expect(sharpen(f, view, l).flat().length).toBeGreaterThanOrEqual(l.flat().length - 8); for (const p of sharpen(f, view, l)) for (let i = 1; i < p.length; i++) expect(Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])).toBeLessThan(8) } })
  })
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
  const drawn = new PictureSurface(800, 800, '#000000')
  expect(nearest(draw(drawn), 440, 360, 30)).toMatchObject({ id: 1 })
  const svg = toSvg(drawn.done()), t = [...toPdf([{ picture: drawn.done(), width: 400 }])].map(b => String.fromCharCode(b)).join('')
  expect(svg).toContain('>2π<'); expect(svg).not.toMatch(/NaN|undefined/); expect(t.startsWith('%PDF-')).toBe(true); expect(t).not.toMatch(/NaN|undefined/)
}))

describe('calculus inside a graph', () => it.each([['diff(x^3, x)', 2, 12], ['integral(t^2, t, 0, x)', 3, 9], ['integral(e^(-t^2) sin(t^3), t, 0, x)', 1, 0.1250125], ['sum(k*x, k, 1, 4)', 2, 20], ['prod(k, k, 1, 4) x', 1, 24], ['integral(x^2, x, 0, x)', 3, 9], ['diff(x^2, x) + x', 1, 3]])('%s at %d', (s, x, want) => { const p = classify(s, scope()); expect(p.kind).toBe('function'); expect(p.f[0](x)).toBeCloseTo(want, 3) }))
it('r = 2 is a circle in 2D and a cylinder in 3D', () => { expect(classify('r = 2', scope()).kind).toBe('polar'); expect(classify('r = 2', scope(), {}, true).kind).toBe('cylindrical') })
