import { describe, expect, test } from 'vitest'
import { random } from '../src/engine/numerical/types'
import { area, around, closest, cross, delaunay, dist, ears, hull, inside, overlap, type P, smallestCircle, tangles, voronoi } from '../src/engine/shapes/points'

const cloud = (n: number, seed: number, grid = 0): P[] => { const r = random(seed), l: P[] = []; while (l.length < n) { const q: P = grid ? [Math.floor(r() * grid), Math.floor(r() * grid)] : [r() * 10, r() * 10]; if (!l.some(z => dist(z, q) < 1e-9)) l.push(q) } return l }
const star = (n: number, seed: number, cx = 0): P[] => { const r = random(seed); return Array.from({ length: n }, (_, i) => { const t = (i / n) * 2 * Math.PI, R = 1 + 3 * r(); return [cx + R * Math.cos(t), R * Math.sin(t)] as P }) }
describe('points in the plane, compared with direct definitions', () => {
  test('hull, closest pair and smallest circle', () => {
    for (let s = 1; s <= 60; s++) {
      const p = cloud(4 + (s % 15), s, s % 2 ? 6 : 0), h = hull(p)
      if (h.length > 2) h.forEach((v, i) => p.forEach(q => expect(cross(p[v], p[h[(i + 1) % h.length]], q)).toBeGreaterThan(-1e-9)))
      let d = Infinity; p.forEach((a, i) => p.slice(i + 1).forEach(b => { d = Math.min(d, dist(a, b)) })); expect(closest(p).d).toBeCloseTo(d, 12)
      const o = smallestCircle(p); p.forEach(q => expect(dist(o.c, q)).toBeLessThan(o.r + 1e-9))
      let best = Infinity; const holds = (c: P, r: number) => { if (r < best && p.every(q => dist(c, q) <= r + 1e-9)) best = r }
      p.forEach((a, i) => p.slice(i + 1).forEach((b, j) => { holds([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], dist(a, b) / 2); p.slice(i + j + 2).forEach(c => { const k = around(a, b, c); if (k) holds(k.c, k.r) }) })); expect(o.r).toBeCloseTo(best, 7)
    }
  })
  test('Delaunay triangles have empty circles and fill the hull', () => {
    for (let s = 1; s <= 80; s++) {
      const p = cloud(4 + (s % 25), s, s % 2 ? 7 : 0), t = delaunay(p), h = hull(p); if (h.length < 3) { expect(t).toEqual([]); continue }
      expect(t.reduce((a, k) => a + area(k.map(i => p[i])), 0)).toBeCloseTo(area(h.map(i => p[i])), 8)
      for (const k of t) { const o = around(p[k[0]], p[k[1]], p[k[2]])!; p.forEach(q => expect(dist(o.c, q)).toBeGreaterThan(o.r - 1e-7)) }
    }
  })
  test('Voronoi cells fill the box and hold the nearest places', () => {
    const r = random(5); for (let s = 1; s <= 20; s++) { const p = cloud(12, s), v = voronoi(p, [0, 0, 10, 10]); expect(v.reduce((a, c) => a + area(c), 0)).toBeCloseTo(100, 8); for (let k = 0; k < 30; k++) { const q: P = [r() * 10, r() * 10], n = p.reduce((b, z, i) => (dist(z, q) < dist(p[b], q) ? i : b), 0); expect(inside(q, v[n])).toBeGreaterThanOrEqual(0) } }
  })
  test('ears and overlaps', () => {
    const r = random(9); for (let s = 1; s <= 40; s++) {
      const a = star(3 + (s % 12) + 1, s), b = star(5 + (s % 7), s + 100, 1.5); expect(tangles(a)).toEqual([]); expect(ears(a).reduce((x, t) => x + area(t.map(i => a[i])), 0)).toBeCloseTo(Math.abs(area(a)), 9)
      const o = overlap(a, b); let hit = 0; for (let k = 0; k < 200; k++) { const q: P = [r() * 10 - 4, r() * 8 - 4], both = inside(q, a) > 0 && inside(q, b) > 0, n = o.filter(c => inside(q, c) > 0).length; expect(n).toBe(both ? 1 : 0); hit += n } expect(hit).toBeGreaterThan(0)
    }
    expect(tangles([[0, 0], [2, 2], [2, 0], [0, 2]]).length).toBe(1); expect(inside([1, 0], [[0, 0], [2, 0], [2, 2]])).toBe(0)
  })
})
