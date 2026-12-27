import type { Box, Fields, Topic } from '../numerical/topics'
import type { Reader } from '../numerical/read'
import type { NumAnswer, ShapeId } from '../numerical/types'
import { BENDS, CONICS, LINES2, MAPS, solveBend, solveConic, solveMapping, solvePlaneLines, solveSpaceShape, solveTriangleShape, SPACES, TRIANGLES2 } from './exact'
import { CLOUDS, POLYGONS, SOLIDS, solveCloud, solvePolygon, solveSolid } from './figures'

/** The topics of the Computational Geometry page, in the same form as those of the Numerical page. */
const is = (...v: string[]) => (f: Fields) => v.includes(f.method), not = (...v: string[]) => (f: Fields) => !v.includes(f.method), when = (w?: Box['when']) => (w ? { when: w } : {})
const text = (k: string, label: string, or: string, w?: Box['when'], hint?: string): Box => ({ k, label, kind: 'text', or, ...(hint && { hint }), ...when(w) })
const line = (k: string, label: string, or: string, w?: Box['when'], hint?: string): Box => ({ ...text(k, label, or, w, hint), full: true })
const math = (k: string, label: string, or: string, w?: Box['when']): Box => ({ k, label, kind: 'math', or, ...when(w) })
const area = (k: string, label: string, or: string, hint: string, w?: Box['when']): Box => ({ k, label, kind: 'area', or, hint, ...when(w) })
const SPOTS = '(0,0), (4,1), (6,5), (3,7), (1,4), (3,3), (5,2), (2,2), (4,5)'
export const SHAPES: Topic[] = [
  { id: 'triangle2', name: 'Triangles', hint: 'Solve a triangle from three parts or three corners, and compare two triangles', button: 'Solve', methods: () => TRIANGLES2,
    boxes: [...['a', 'b', 'c'].map((k, i) => text(k, `Side ${k}`, ['3', '4', '5'][i], is('parts'))), ...['A', 'B', 'C'].map((k, i) => text(k, `Angle ${k}, across from ${'abc'[i]}`, '', is('parts'), 'leave empty')), line('p', 'Corners', '(0,0), (4,0), (1,3)', is('points')), line('s1', 'Sides of the first', '3, 4, 5', is('compare')), line('s2', 'Sides of the second', '6, 8, 10', is('compare'))],
    examples: [{ method: 'parts', a: '3', b: '4', c: '5' }, { method: 'parts', a: '', b: '5', c: '8', A: '60' }, { method: 'parts', a: '6', b: '8', c: '', A: '40' }, { method: 'points', p: '(0,0), (4,0), (1,3)' }, { method: 'compare', s1: '3, 4, 5', s2: '10, 6, 8' }] },
  { id: 'lines2', name: 'Lines in the plane', hint: 'Distance, midpoint, slope, equations, mirror images, crossings and angles', button: 'Work it out', methods: () => LINES2,
    boxes: [line('p', 'Places', '(1,2), (4,6)', not('lines')), math('l', 'Line', '2x + y = 5', not('two')), math('m', 'Second line', 'x - y = 1', is('lines'))],
    examples: [{ method: 'two', p: '(1,2), (4,6)' }, { method: 'point', p: '(3,4)', l: 'x + 2y = 1' }, { method: 'lines', l: '2x + y = 5', m: 'x - y = 1' }] },
  { id: 'conic', name: 'Conic sections', hint: 'Circles, ellipses, parabolas and hyperbolas, also turned ones', button: 'Study it', methods: () => CONICS,
    boxes: [math('f', 'Equation in x and y', 'x^2/9 + y^2/4 = 1', is('equation')), line('p', 'Five places', '(0,2), (3,0), (-3,0), (0,-1), (2,2)', is('five'))],
    examples: [{ method: 'equation', f: 'x^2/9 + y^2/4 = 1' }, { method: 'equation', f: '5x^2 + 4x*y + 8y^2 = 36' }, { method: 'equation', f: 'x*y = 1' }, { method: 'equation', f: 'y = x^2 - 4x + 1' }, { method: 'five', p: '(0,2), (3,0), (-3,0), (0,-1), (2,2)' }] },
  { id: 'lines3', name: 'Lines, planes and spheres', hint: 'Distances, angles and common places in space', button: 'Work it out', methods: () => SPACES,
    boxes: [math('e', 'Plane', 'x + 2y + 2z = 3', is('point', 'lineplane', 'planes', 'ballplane')), math('g', 'Second plane', 'x - y + 2z = 3', is('planes')), line('q', 'Place', '(1,1,1)', is('pointline')), line('p', 'Places', '(1,0,0), (0,2,0), (0,0,3)', not('planes'), 'two places for a line'), line('q2', 'Second line, two places', '(0,1,2), (0,2,2)', is('lines')), text('r', 'Radius', '5', is('ballplane'))],
    examples: [{ method: 'plane', p: '(1,0,0), (0,2,0), (0,0,3)' }, { method: 'point', p: '(1,2,3)', e: 'x + 2y + 2z = 3' }, { method: 'pointline', q: '(1,1,1)', p: '(0,0,0), (1,2,2)' }, { method: 'lineplane', p: '(0,0,0), (1,1,1)', e: 'x + 2y - z = 4' }, { method: 'lines', p: '(0,0,0), (1,0,0)', q2: '(0,1,2), (0,2,2)' }, { method: 'planes', e: 'x + y + z = 6', g: 'x - y + 2z = 3' }, { method: 'ball', p: '(1,0,0), (0,1,0), (0,0,1), (0,0,0)' }, { method: 'ballplane', p: '(0,0,0)', r: '5', e: 'z = 3' }] },
  { id: 'solid', name: 'Solids', hint: 'Volume and surface of round and flat-sided solids, or of a solid from its corners', button: 'Measure', methods: () => SOLIDS,
    boxes: [{ k: 'n', label: 'Sides of the base', kind: 'whole', or: '6', min: 3, max: 60, when: is('prism', 'pyramid') }, text('a', 'a', '3', is('box', 'ellipsoid', 'prism', 'pyramid', 'tetra', 'cube', 'octa', 'dodeca', 'icosa')), text('b', 'b', '4', is('box', 'ellipsoid')), text('c', 'c', '5', is('box', 'ellipsoid')), text('r', 'Radius r', '2', is('sphere', 'cylinder', 'cone', 'frustum', 'torus', 'cap')), text('q', 'Radius or distance q', '5', is('frustum', 'torus')), text('h', 'Height h', '3', is('cylinder', 'cone', 'frustum', 'prism', 'pyramid', 'cap')), area('p', 'Corners', '(0,0,0), (4,0,0), (4,3,0), (0,3,0), (2,1,4)', 'Up to 40 places.', is('points'))],
    examples: [{ method: 'sphere', r: '3' }, { method: 'cylinder', r: '2', h: '5' }, { method: 'cone', r: '3', h: '4' }, { method: 'torus', r: '1', q: '3' }, { method: 'ellipsoid', a: '3', b: '2', c: '1' }, { method: 'pyramid', n: '4', a: '6', h: '4' }, { method: 'icosa', a: '1' }, { method: 'points', p: '(0,0,0), (4,0,0), (4,3,0), (0,3,0), (2,1,4)' }] },
  { id: 'cloud', name: 'Sets of points', hint: 'Convex hull, closest pair, smallest circle, Delaunay and Voronoi, smallest boxes, k-d tree', button: 'Find it', methods: () => CLOUDS,
    boxes: [area('p', 'Places', SPOTS, 'Write (1, 2), (3, 4), or one pair on each line.'), line('q', 'Search from', '(5,4)', is('tree'))],
    examples: CLOUDS.map(c => ({ method: c.id, p: SPOTS, ...(c.id === 'tree' && { q: '(5,4)' }) })) },
  { id: 'polygon', name: 'Polygons', hint: 'Area, center, place inside, triangles, overlap of two polygons, crossings of segments', button: 'Work it out', methods: () => POLYGONS,
    boxes: [area('p', 'Corners in order', '(0,0), (6,0), (6,4), (3,2), (0,4)', 'Go around the polygon in one direction.'), area('q', 'Second polygon', '(2,1), (8,1), (8,5), (2,5)', 'Corners in order.', is('overlap')), line('q1', 'Places to test', '(3,1)', is('inside'))],
    examples: [{ method: 'measure', p: '(0,0), (6,0), (6,4), (3,2), (0,4)' }, { method: 'inside', p: '(0,0), (6,0), (6,4), (3,2), (0,4)', q1: '(3,1), (3,3)' }, { method: 'triangles', p: '(0,0), (6,0), (6,4), (3,2), (0,4)' }, { method: 'overlap', p: '(0,0), (6,0), (6,4), (3,2), (0,4)', q: '(2,1), (8,1), (8,5), (2,5)' }, { method: 'segments', p: '(0,0), (4,4), (0,4), (4,0), (1,0), (1,5)' }] },
  { id: 'mapping', name: 'Transformations', hint: 'Turns, mirrors, affine and projective maps, from a matrix or from pairs of places', button: 'Move them', methods: () => MAPS,
    boxes: [line('M', 'Matrix, row by row', '0, -1; 1, 0', is('matrix')), line('v', 'Shift', '2, 1', is('matrix')), line('p', 'Places', '(0,0), (2,0), (2,1)'), line('q', 'Where they go', '(1,1), (3,1), (2,4)', not('matrix'))],
    examples: [{ method: 'matrix', M: '0, -1; 1, 0', v: '2, 1', p: '(0,0), (2,0), (2,1)' }, { method: 'three', p: '(0,0), (1,0), (0,1)', q: '(1,1), (3,1), (2,4)' }, { method: 'four', p: '(0,0), (1,0), (1,1), (0,1)', q: '(0,0), (4,1), (3,3), (0,2)' }] },
  { id: 'bend', name: 'Curvature and geodesics', hint: 'Curvature, torsion, Gaussian curvature, and the straightest paths on a surface', button: 'Study it', methods: () => BENDS,
    boxes: [math('f', 'Curve or surface', 'x^2'), text('t', 'At x or t', '0', is('plane', 'space')), text('uv', 'At u, v (or x, y)', '0, 0', is('surface', 'geodesic')), text('d', 'Direction', '1, 1', is('geodesic')), text('len', 'Length', '3', is('geodesic'))],
    examples: [{ method: 'plane', f: 'x^2', t: '0' }, { method: 'plane', f: '(2cos(t), sin(t))', t: '0' }, { method: 'space', f: '(cos(t), sin(t), t)', t: '0' }, { method: 'surface', f: 'x^2 - y^2', uv: '0, 0' }, { method: 'surface', f: '((2+cos(v))cos(u), (2+cos(v))sin(u), sin(v))', uv: '0, 0' }, { method: 'geodesic', f: '((2+cos(v))cos(u), (2+cos(v))sin(u), sin(v))', uv: '0, 0', d: '1, 1', len: '12' }] },
]
export function solveShape(id: ShapeId, r: Reader): NumAnswer {
  switch (id) {
    case 'triangle2': return solveTriangleShape(r)
    case 'lines2': return solvePlaneLines(r)
    case 'conic': return solveConic(r)
    case 'lines3': return solveSpaceShape(r)
    case 'solid': return solveSolid(r)
    case 'cloud': return solveCloud(r)
    case 'polygon': return solvePolygon(r)
    case 'mapping': return solveMapping(r)
    case 'bend': return solveBend(r)
  }
}
