import type { Fields } from '../engine/numerical/topics'
import type { ShapeId } from '../engine/numerical/types'
import { SHAPES } from '../engine/shapes/topics'
import type { Intent } from './interpret'

const go = (topic: ShapeId, fields: Fields, say: string): Intent => ({ op: 'numerical', topic, fields, run: true, say })
const OPEN: [RegExp, ShapeId][] = [[/triangle\s+solver|law\s+of\s+(?:sines|cosines)/, 'triangle2'], [/conics?(?:\s+sections?)?/, 'conic'], [/solids|platonic\s+solids|polyhedr(?:on|a)|solid\s+geometry/, 'solid'], [/convex\s+hulls?|voronoi(?:\s+diagrams?)?|delaunay(?:\s+triangulations?)?|k-?d\s+trees?|closest\s+pair/, 'cloud'], [/polygon\s+clipping|(?:polygon\s+)?triangulation|point\s+in\s+polygon/, 'polygon'], [/(?:affine|projective|geometric)\s+(?:transformations?|maps?)/, 'mapping'], [/curvature|geodesics?|torsion|differential\s+geometry/, 'bend']]
const CLOUD: [RegExp, string, string][] = [[/convex\s+hull/, 'hull', 'Convex hull'], [/closest\s+pair(?:\s+of\s+(?:points|places))?|closest\s+(?:two\s+)?points/, 'closest', 'Closest pair'], [/(?:smallest|minimum|minimal)\s+(?:(?:enclosing|bounding)\s+)?circle/, 'circle', 'Smallest circle'], [/delaunay(?:\s+triangulation)?/, 'delaunay', 'Delaunay triangulation'], [/voronoi(?:\s+(?:diagram|cells))?/, 'voronoi', 'Voronoi diagram'], [/(?:smallest|minimum|minimal)?\s*bounding\s+(?:box|rectangle)/, 'box', 'Smallest boxes']]
const SOLID: Record<string, string> = { sphere: 'sphere', ball: 'sphere', cylinder: 'cylinder', cone: 'cone', torus: 'torus', cube: 'cube', tetrahedron: 'tetra', octahedron: 'octa', dodecahedron: 'dodeca', icosahedron: 'icosa', cuboid: 'box', box: 'box', ellipsoid: 'ellipsoid' }
const SPOT = '\\([^()]*(?:\\([^()]*\\)[^()]*)*\\)', SPOTS = `(${SPOT}(?:\\s*(?:,|;|and|,\\s*and)?\\s*${SPOT})+)`, list = (t: string) => t.replace(/\)\s*(?:,\s*)?(?:and\s+)?\(/g, '), (')

/** Requests about triangles, conics, solids, sets of points, polygons and curvature, or null. */
export function shapes(s0: string, read: (t: string) => string): Intent | null {
  const s = s0.trim().replace(/[?.]+$/, '').replace(/^(?:please\s+|can you\s+)+/i, ''), low = s.toLowerCase()
  if (/^(?:(?:open|go to|show)\s+)?(?:the\s+)?computational\s+geometry(?:\s+page)?$/.test(low)) return { op: 'open', workspace: 'shapes', say: 'Open Computational Geometry' }
  const plain = low.replace(/^(?:(?:open|go to|show|explain|use|an?|the|me)\s+)+/, '').replace(/\s+page$/, '')
  for (const [re, topic] of OPEN) if (new RegExp(`^(?:${re.source})$`).test(plain)) return { op: 'numerical', topic, fields: {}, run: false, say: `Open ${SHAPES.find(t => t.id === topic)!.name.toLowerCase()}` }
  const t = s.replace(/^(?:(?:what\s+(?:is|are)|find|calculate|compute|show|give|make|draw|get)\s+)+(?:me\s+)?(?:(?:the|an?)\s+)*/i, ''); let m: RegExpExecArray | null
  for (const [re, method, say] of CLOUD) if ((m = new RegExp(`^(?:the\\s+)?(?:${re.source})\\s+(?:of|for|around|among|in|from)\\s+(?:the\\s+)?(?:points\\s+|places\\s+)?${SPOTS}$`, 'i').exec(t))) return go('cloud', { method, p: list(m[1]) }, say)
  if ((m = new RegExp(`^is\\s+(?:the\\s+)?(?:point\\s+)?(${SPOT})\\s+(?:inside|in|within)\\s+(?:the\\s+)?polygon\\s+(?:with\\s+(?:the\\s+)?corners\\s+)?${SPOTS}$`, 'i').exec(s))) return go('polygon', { method: 'inside', q1: m[1], p: list(m[2]) }, 'Is the place inside the polygon?')
  if ((m = new RegExp(`^(?:triangulate|triangulation\\s+of)\\s+(?:the\\s+)?(?:polygon\\s+)?(?:with\\s+corners\\s+)?${SPOTS}$`, 'i').exec(t))) return go('polygon', { method: 'triangles', p: list(m[1]) }, 'Cut the polygon into triangles')
  if ((m = /^(?:solve|solution\s+of)\s+(?:the\s+|a\s+)?triangle\s+(?:with\s+|where\s+|given\s+)?(?:the\s+)?(.+)$/i.exec(s))) {
    const w = m[1]; if (/^sides\s/i.test(w)) { const l = w.replace(/^sides\s+/i, '').split(/\s*,\s*(?:and\s+)?|\s+and\s+/); if (l.length === 3) return go('triangle2', { method: 'parts', a: l[0], b: l[1], c: l[2] }, 'Solve the triangle') }
    const l = w.split(/\s*,\s*(?:and\s+)?|\s+and\s+/).map(q => /^(?:(?:side|angle)\s+)?([abcABC])\s*=\s*(.+?)(?:\s*(?:°|degrees?))?$/.exec(q)); if (l.length === 3 && l.every(q => q)) return go('triangle2', { method: 'parts', a: '', b: '', c: '', ...Object.fromEntries(l.map(q => [q![1], q![2]])) }, 'Solve the triangle')
  }
  if ((m = /^(?:(?:classify|identify|study|analy[sz]e)\s+(?:the\s+)?(?:conic|curve)(?:\s+section)?|(?:foci|focus|center|centre|axes|eccentricity|directrix|asymptotes)\s+of\s+(?:the\s+)?(?:conic|ellipse|hyperbola|parabola))\s+(.+=.+)$/i.exec(t))) return go('conic', { method: 'equation', f: read(m[1]) }, 'Study the conic')
  if ((m = new RegExp(`^(?:the\\s+)?conic\\s+through\\s+${SPOTS}$`, 'i').exec(t))) return go('conic', { method: 'five', p: list(m[1]) }, 'Conic through five places')
  if ((m = new RegExp(`^distance\\s+(?:from|between)\\s+(?:the\\s+)?(?:point\\s+)?(${SPOT})\\s+(?:to|and)\\s+(?:the\\s+)?(line|plane)\\s+(.+=.+)$`, 'i').exec(t))) return /plane/i.test(m[2]) ? go('lines3', { method: 'point', p: m[1], e: read(m[3]) }, 'Distance to the plane') : go('lines2', { method: 'point', p: m[1], l: read(m[3]) }, 'Distance to the line')
  if ((m = new RegExp(`^plane\\s+through\\s+${SPOTS}$`, 'i').exec(t))) return go('lines3', { method: 'plane', p: list(m[1]) }, 'Plane through three places')
  if ((m = new RegExp(`^(?:volume|surface(?:\\s+area)?|volume\\s+and\\s+surface(?:\\s+area)?)\\s+of\\s+(?:the\\s+|an?\\s+)?(?:regular\\s+)?(${Object.keys(SOLID).join('|')})\\s+(?:with|of)\\s+(.+)$`, 'i').exec(t))) {
    const kind = SOLID[m[1].toLowerCase()], f: Fields = { method: kind }, l = m[2].split(/\s*,\s*(?:and\s+)?|\s+and\s+/), edges = l.map(q => q.replace(/^(?:the\s+)?(?:sides?|edges?|half\s+axes|axes)\s*(?:length\s*)?(?:=|of)?\s*/i, ''))
    if (['box', 'ellipsoid'].includes(kind)) { if (edges.length !== 3) return null; [f.a, f.b, f.c] = edges } else if (['cube', 'tetra', 'octa', 'dodeca', 'icosa'].includes(kind)) { if (edges.length !== 1) return null; f.a = edges[0] }
    else for (const q of l) { const v = /^(?:the\s+)?(radius|r|height|h|distance|q)\s*(?:=|of|is)?\s*(.+)$/i.exec(q); if (!v) return null; f[/^r/i.test(v[1]) ? 'r' : /^h/i.test(v[1]) ? 'h' : 'q'] = v[2] }
    const need = { sphere: 'r', cylinder: 'rh', cone: 'rh', torus: 'rq' }[kind] ?? ''; return [...need].every(k => f[k]) ? go('solid', f, `Volume and surface of the ${m[1].toLowerCase()}`) : null
  }
  if ((m = /^(gaussian\s+|mean\s+)curvature\s+of\s+(?:the\s+surface\s+)?(?:z\s*=\s*)?(.+?)(?:\s+at\s+\(?([^()]+,[^()]+)\)?)?$/i.exec(t))) return go('bend', { method: 'surface', f: read(m[2]), ...(m[3] && { uv: m[3] }) }, 'Curvature of the surface')
  if ((m = /^(curvature|torsion)(?:\s+and\s+torsion)?\s+of\s+(?:the\s+curve\s+)?(?:y\s*=\s*)?(.+?)\s+at\s+(?:[a-z]\s*=\s*)?([^\s=]+)$/i.exec(t))) return go('bend', { method: m[2].split(',').length === 3 ? 'space' : 'plane', f: read(m[2]), t: m[3] }, 'Curvature of the curve')
  return null
}
