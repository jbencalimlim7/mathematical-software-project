import { openFigure } from './pictures'
import { type RefObject, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { contour, type Box, type Mesh } from '../graph/mesh'
import type { F, Plot } from '../graph/model'
import { autoZ, crossing, type Frame, frame, implicitOf, meshOf, type P3, sheetOf, slice } from '../graph/space'
import { levels } from '../graph/scene'
import { step } from '../graph/sample'
import { type GraphOptions, scopeOf, useStore } from '../state/store'
import { save } from './download'
import { type Exporter, numberOf, type Shown, useThemeColors } from './graphItems'
import { IconBtn } from './bits'

export interface Pick { id: number; p: P3; /** The parameter of a curve. */ t?: number }
interface Stage { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls; group: THREE.Group; mark: THREE.Group; draw: () => void }
interface Path { id: number; t: number[]; p: P3[] }
interface Built { frame: Frame; paths: Path[]; dots: Path[]; slices: Map<number, number[]> }
const HOME: P3 = [11.5, -20, 11]

/** The three-dimensional stage. Drag turns it, scroll zooms, and a click reads the coordinates of a point. */
export function Graph3D({ shown, exporter, pick, setPick }: { shown: Shown[]; exporter: RefObject<Exporter | null>; pick: Pick | null; setPick: (p: Pick | null) => void }) {
  const host = useRef<HTMLDivElement>(null), stage = useRef<Stage>(null), built = useRef<Built>(null), { opts, sliders } = useStore(), { theme, colors } = useThemeColors(), playing = Object.values(sliders).some(s => s.play)
  const live = useRef({ shown, setPick })
  live.current = { shown, setPick }
  useEffect(() => {
    const el = host.current!, renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200), group = new THREE.Group(), mark = new THREE.Group()
    camera.up.set(0, 0, 1); camera.position.set(...HOME)
    scene.add(group, mark, new THREE.HemisphereLight(0xffffff, 0x8890a8, 1.7), camera)
    const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(-3, 5, 6); camera.add(sun)
    renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.domElement.style.touchAction = 'none'
    el.append(renderer.domElement)
    const controls = new OrbitControls(camera, renderer.domElement); let pending = 0
    controls.minDistance = 5; controls.maxDistance = 60
    const draw = () => { cancelAnimationFrame(pending); pending = requestAnimationFrame(() => renderer.render(scene, camera)) }
    controls.addEventListener('change', draw)
    const o = new ResizeObserver(([e]) => { const { width: w, height: h } = e.contentRect; if (!w || !h) return; renderer.setSize(w, h); camera.aspect = w / h; camera.fov = (360 / Math.PI) * Math.atan(Math.tan((19 * Math.PI) / 180) * Math.max(1, 1.35 / camera.aspect)); camera.updateProjectionMatrix(); draw() })
    o.observe(el)
    // A press without a drag picks a point
    let from: [number, number] | null = null
    const down = (e: PointerEvent) => { from = e.isPrimary ? [e.clientX, e.clientY] : null }
    const up = (e: PointerEvent) => { if (!from || Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 5 || e.button) return; from = null; const r = renderer.domElement.getBoundingClientRect(); live.current.setPick(built.current ? find(camera, group, built.current, live.current.shown, e.clientX - r.left, e.clientY - r.top, r.width, r.height) : null) }
    // Its picture is only there right after it was drawn
    renderer.domElement.addEventListener('still', () => renderer.render(scene, camera))
    renderer.domElement.addEventListener('pointerdown', down); renderer.domElement.addEventListener('pointerup', up)
    stage.current = { renderer, scene, camera, controls, group, mark, draw }
    return () => { o.disconnect(); cancelAnimationFrame(pending); controls.dispose(); clear(group); clear(mark); renderer.dispose(); renderer.domElement.remove(); stage.current = null }
  }, [])
  useEffect(() => { exporter.current = () => { const s = stage.current; if (!s) return; const c = s.renderer.domElement, w = c.clientWidth, h = c.clientHeight; openFigure({ title: '3D graph', w, h, flows: false, make: () => { s.renderer.render(s.scene, s.camera); return { w, h, items: [{ t: 'image', x: 0, y: 0, w, h, href: c.toDataURL('image/png') }] } } }) } }, [exporter])
  const plots = useMemo(() => shown.filter(x => x.plot?.three), [shown])
  useEffect(() => {
    const s = stage.current
    if (!s) return
    clear(s.group); s.scene.background = new THREE.Color(theme.bg)
    built.current = build(s.group, plots, { ...opts, colors, text: theme.text, text2: theme.text2, line: theme.axis, dark: parseInt(theme.bg.slice(1, 3), 16) < 128, coarse: playing })
    s.draw()
  }, [plots, opts, theme, colors, playing])
  // The marker of the picked point is drawn apart, so that a click does not rebuild the scene
  useEffect(() => {
    const s = stage.current, b = built.current
    if (!s || !b) return
    clear(s.mark)
    if (pick) {
      const [x, y, z] = b.frame.to(pick.p), [, , hz] = b.frame.half, ball = new THREE.Mesh(new THREE.SphereGeometry(0.14, 20, 14), new THREE.MeshBasicMaterial({ color: theme.text, depthTest: false }))
      ball.position.set(x, y, z); ball.renderOrder = 5
      s.mark.add(ball, thick([x, y, -hz, x, y, z], theme.text2, 1.4, 0.8))
    }
    s.draw()
  }, [pick, plots, opts, theme, playing])
  const turn = (a: number, b: number) => { const s = stage.current!, p = new THREE.Spherical().setFromVector3(new THREE.Vector3(s.camera.position.x, s.camera.position.z, -s.camera.position.y)); p.theta += a; p.phi = Math.max(0.02, Math.min(Math.PI - 0.02, p.phi + b)); const v = new THREE.Vector3().setFromSpherical(p); s.camera.position.set(v.x, -v.z, v.y); s.controls.update(); s.draw() }
  const zoom = (k: number) => { const s = stage.current!; s.camera.position.setLength(Math.max(5, Math.min(60, s.camera.position.length() * k))); s.controls.update(); s.draw() }
  const look = (x: number, y: number, z: number) => { const s = stage.current!; s.controls.target.set(0, 0, 0); s.camera.position.set(x, y, z); s.controls.update(); s.draw() }
  return <><div ref={host} style={{ height: '100%', cursor: 'grab' }} tabIndex={0} role="img" aria-label="Three-dimensional graph. Arrow keys turn it, plus and minus zoom, 0 resets. Click a surface to read a point." onKeyDown={e => { const d = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] }[e.key]; if (d) { e.preventDefault(); turn(d[0], d[1]) } if (e.key === '+' || e.key === '=') zoom(0.85); if (e.key === '-') zoom(1.18); if (e.key === '0') look(...HOME); if (e.key === 'Escape') setPick(null) }} />
    <div className="stage-tools"><IconBtn n="plus" label="Zoom in" onClick={() => zoom(0.8)} /><IconBtn n="minus" label="Zoom out" onClick={() => zoom(1.25)} /><IconBtn n="home" label="Reset the view" onClick={() => look(...HOME)} /><button className="btn icon quiet" title="View from above" onClick={() => look(0, -0.02, 26)}>z</button><button className="btn icon quiet" title="View along the y-axis" onClick={() => look(0, -26, 0)}>y</button><button className="btn icon quiet" title="View along the x-axis" onClick={() => look(26, 0, 0)}>x</button></div></>
}
function clear(g: THREE.Group) { g.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); for (const t of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) { (t as THREE.SpriteMaterial).map?.dispose(); t.dispose() } }); g.clear() }
const thick = (seg: number[], color: string, width: number, opacity = 1) => new LineSegments2(new LineSegmentsGeometry().setPositions(seg), new LineMaterial({ color, linewidth: width, transparent: opacity < 1, opacity }))

/** The point under the pointer: a curve or a dot when one is close, otherwise the nearest surface. */
function find(camera: THREE.PerspectiveCamera, group: THREE.Group, b: Built, shown: Shown[], px: number, py: number, w: number, h: number): Pick | null {
  const v = new THREE.Vector3(), near = (paths: Path[], reach: number): Pick | null => {
    let best = reach, r: Pick | null = null
    for (const q of paths) q.p.forEach((p, i) => { v.set(...b.frame.to(p)).project(camera); const d = Math.hypot(((v.x + 1) / 2) * w - px, ((1 - v.y) / 2) * h - py); if (d < best) { best = d; r = { id: q.id, p, t: q.t[i] } } })
    return r
  }
  const dot = near(b.dots, 14) ?? near(b.paths, 10)
  if (dot) return dot
  const ray = new THREE.Raycaster()
  ray.setFromCamera(new THREE.Vector2((px / w) * 2 - 1, 1 - (py / h) * 2), camera)
  const hit = ray.intersectObjects(group.children.filter(o => o.userData.id !== undefined), false)[0]
  if (!hit) return null
  const id = hit.object.userData.id as number, plot = shown.find(x => x.item.id === id)?.plot
  return plot ? { id, p: refine(plot, b.frame.from(hit.point.toArray()), b.frame.box) } : null
}
/** Moves a point of the drawn triangles onto the true surface. */
function refine(plot: Plot, p: P3, box: Box): P3 {
  const tidy = (x: number, s: number) => { const st = 10 ** Math.floor(Math.log10(s / 100)); return Number((Math.round(x / st) * st).toPrecision(10)) }
  if (plot.kind === 'surface') { const x = tidy(p[0], box[1] - box[0]), y = tidy(p[1], box[3] - box[2]), z = plot.f[0](x, y); return Number.isFinite(z) ? [x, y, z] : p }
  const g = implicitOf(plot)
  if (!g) return p
  let q = p
  for (let k = 0; k < 8; k++) { const d = gradient(g, q, box), n = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, v = g(...q); if (!(n > 0) || !Number.isFinite(v) || v === 0) break; q = q.map((x, i) => x - (v * d[i]) / n) as P3 }
  return Math.hypot(...q.map((x, i) => x - p[i])) < 0.05 * Math.max(box[1] - box[0], box[3] - box[2], box[5] - box[4]) ? q : p
}
export function gradient(g: F, p: P3, box: Box): P3 { return [0, 1, 2].map(i => { const h = (box[2 * i + 1] - box[2 * i]) * 1e-6, a = [...p], b = [...p]; a[i] += h; b[i] -= h; return (g(...a) - g(...b)) / (2 * h) }) as P3 }

type Opts = Pick2<GraphOptions, 'range3' | 'autoZ' | 'equal3' | 'slice' | 'sliceAt' | 'opacity' | 'colorBy' | 'wire' | 'contours' | 'intersect' | 'axes' | 'numbers'> & { colors: string[]; text: string; text2: string; line: string; dark: boolean; coarse: boolean }
type Pick2<T, K extends keyof T> = { [P in K]: T[P] }
/** Meshes are kept while only the look changes. */
const meshes = new WeakMap<Plot, { key: string; mesh: Mesh | null }>()
export function boxOf(shown: Shown[], o: Pick2<GraphOptions, 'range3' | 'autoZ'>): Box {
  const [x0, x1, y0, y1, z0, z1] = o.range3, flat = shown.filter(x => x.plot?.kind === 'surface')
  return o.autoZ && flat.length && flat.length === shown.filter(x => x.plot?.three).length ? [x0, x1, y0, y1, ...autoZ(flat.map(x => x.plot!.f[0]), [x0, x1, y0, y1], [z0, z1])] : [...o.range3]
}
function build(g: THREE.Group, shown: Shown[], o: Opts): Built {
  const box = boxOf(shown, o), [x0, x1, y0, y1, z0, z1] = box, fr = frame(box, o.equal3), W = fr.to, [hx, hy, hz] = fr.half, scope = scopeOf(), out: Built = { frame: fr, paths: [], dots: [], slices: new Map() }
  // A piece without length has no direction, and would be drawn as a stray dash
  const lines = (all: number[], color: string, width: number, opacity = 1) => { const seg: number[] = []; for (let i = 0; i < all.length; i += 6) if (Math.abs(all[i] - all[i + 3]) + Math.abs(all[i + 1] - all[i + 4]) + Math.abs(all[i + 2] - all[i + 5]) > 2e-4) for (let j = 0; j < 6; j++) seg.push(all[i + j]); if (seg.length) g.add(thick(seg, color, width, opacity)) }
  const world = (real: number[]) => { const r: number[] = new Array(real.length); for (let i = 0; i < real.length; i += 3) { const p = W([real[i], real[i + 1], real[i + 2]]); r[i] = p[0]; r[i + 1] = p[1]; r[i + 2] = p[2] } return r }
  const add = (id: number, m: Mesh, color: string, eq: F | null) => {
    if (!m.indices.length) return
    const pos = new Float32Array(m.positions.length), col = new Float32Array(m.positions.length), c = new THREE.Color(), base = new THREE.Color(color)
    for (let i = 0; i < pos.length; i += 3) { pos.set(W([m.positions[i], m.positions[i + 1], m.positions[i + 2]]), i); if (o.colorBy === 'height') ramp(c, (m.positions[i + 2] - z0) / (z1 - z0), base, o.dark); else c.copy(base); c.toArray(col, i) }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setIndex(new THREE.BufferAttribute(m.indices, 1)); geo.computeVertexNormals()
    // The equation gives smoother light than the triangles do. Every triangle must face the same way as its normals.
    if (eq) {
      const n = geo.getAttribute('normal'), k = [0, 1, 2].map(i => (box[2 * i + 1] - box[2 * i]) / fr.half[i]), idx = m.indices.slice(), old = (n.array as Float32Array).slice()
      for (let i = 0; i < n.count; i++) { const d = gradient(eq, [m.positions[3 * i], m.positions[3 * i + 1], m.positions[3 * i + 2]], box).map((v, j) => v * k[j]), l = Math.hypot(...d); if (l > 1e-9 && Number.isFinite(l)) n.setXYZ(i, d[0] / l, d[1] / l, d[2] / l); else n.setXYZ(i, old[3 * i], old[3 * i + 1], old[3 * i + 2]) }
      const u = new THREE.Vector3(), v = new THREE.Vector3(), w = new THREE.Vector3()
      for (let i = 0; i < idx.length; i += 3) { const [p, q, r] = [idx[i], idx[i + 1], idx[i + 2]].map(t => 3 * t); u.set(pos[q] - pos[p], pos[q + 1] - pos[p + 1], pos[q + 2] - pos[p + 2]); v.set(pos[r] - pos[p], pos[r + 1] - pos[p + 1], pos[r + 2] - pos[p + 2]); w.set(0, 0, 0); for (const t of [p, q, r]) w.add(new THREE.Vector3(n.getX(t / 3), n.getY(t / 3), n.getZ(t / 3))); if (u.cross(v).dot(w) < 0) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]] }
      geo.setIndex(new THREE.BufferAttribute(idx, 1))
    }
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.62, metalness: 0.02, transparent: o.opacity < 1, opacity: o.opacity, depthWrite: o.opacity > 0.7, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }))
    mesh.userData.id = id
    g.add(mesh)
  }
  const inside = (q: P3) => q.every((v, i) => { const pad = (box[2 * i + 1] - box[2 * i]) * 1e-6; return v >= box[2 * i] - pad && v <= box[2 * i + 1] + pad })
  const run = (at: (t: number) => P3, n: number, seg: number[]) => { let a = at(0), A = inside(a); for (let i = 1; i <= n; i++) { const c = at(i / n), C = inside(c); if (A && C && Math.abs(a[2] - c[2]) < (z1 - z0) / 2) seg.push(...W(a), ...W(c)); a = c; A = C } }
  const N = o.coarse ? 50 : 100, solid: { x: Shown; mesh: Mesh }[] = []
  for (const x of shown) {
    const { item } = x, plot = x.plot!, f = plot.f, color = o.colors[item.color], span = (r: [string, string] | undefined): [number, number] => [numberOf(r?.[0] ?? '0', scope, 0), numberOf(r?.[1] ?? '2pi', scope, 2 * Math.PI)], u = span(item.range), v = span(item.range2)
    if (plot.kind === 'curve3') {
      const n = 1200, path: Path = { id: item.id, t: [], p: [] }, seg: number[] = []
      let last: P3 | null = null
      for (let i = 0; i <= n; i++) { const t = u[0] + ((u[1] - u[0]) * i) / n, r: P3 = [f[0](t), f[1](t), f[2](t)], ok = inside(r); if (ok) { path.t.push(t); path.p.push(r); if (last) seg.push(...W(last), ...W(r)) } last = ok ? r : null }
      lines(seg, color, item.width * 1.4); out.paths.push(path)
    } else if (plot.kind === 'points3') {
      const path: Path = { id: item.id, t: [], p: plot.points3!.filter(inside) }, ball = new THREE.SphereGeometry(0.13, 20, 14), mat = new THREE.MeshStandardMaterial({ color, roughness: 0.5 })
      for (const p of path.p) { const m = new THREE.Mesh(ball, mat); m.position.set(...W(p)); g.add(m) }
      out.dots.push(path)
    } else if (plot.kind === 'field3') field(g, f, box, W, color)
    else {
      const key = [...box, N, ...u, ...v].join(), old = meshes.get(plot), mesh = old?.key === key ? old.mesh : meshOf(plot, box, N, u, v)
      meshes.set(plot, { key, mesh })
      if (!mesh) continue
      solid.push({ x, mesh }); add(item.id, mesh, color, plot.kind === 'implicit3' ? plot.f[0] : null)
      const s = sheetOf(plot, box, u, v)
      if (o.wire && s) { const seg: number[] = [], [nu, nv] = plot.kind === 'surface' ? [20, 20] : plot.kind === 'spherical' ? [24, 12] : [24, 16]; for (let i = 0; i <= nu; i++) run(t => s.p(s.u[0] + ((s.u[1] - s.u[0]) * i) / nu, s.v[0] + (s.v[1] - s.v[0]) * t), 200, seg); for (let j = 0; j <= nv; j++) run(t => s.p(s.u[0] + (s.u[1] - s.u[0]) * t, s.v[0] + ((s.v[1] - s.v[0]) * j) / nv), 200, seg); lines(seg, o.dark ? '#0b0c10' : '#14161d', 1, 0.45) }
      if (o.contours) {
        if (plot.kind === 'surface') for (const l of levels(f[0], x0, x1, y0, y1, 14)) { if (l < z0 || l > z1) continue; const c = contour(f[0], l, x0, x1, y0, y1, o.coarse ? 50 : 110), at = (z: number) => c.flatMap(q => [...W([q[0], q[1], z]), ...W([q[2], q[3], z])]); lines(at(l), o.text, 1.6); lines(at(z0), color, 1.4) }
        else for (const st = step(z0, z1, 12), k = { i: Math.ceil(z0 / st) }; k.i * st < z1; k.i++) lines(world(slice(mesh, 2, k.i * st)), o.text, 1.6)
      }
      if (o.slice !== 'off') { const seg = slice(mesh, 'xyz'.indexOf(o.slice) as 0, o.sliceAt); out.slices.set(item.id, seg); lines(world(seg), o.text, 5); lines(world(seg), color, 3) }
    }
  }
  if (o.intersect) for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) { const c = crossing(solid[i].x.plot!, solid[j].x.plot!, solid[i].mesh, solid[j].mesh, box, o.coarse ? 60 : 160); if (c) lines(world(c), o.text, 4) }
  const axis = 'xyz'.indexOf(o.slice)
  if (axis >= 0 && o.sliceAt >= box[2 * axis] && o.sliceAt <= box[2 * axis + 1]) {
    const [a, b] = [0, 1, 2].filter(i => i !== axis), c = W([0, 1, 2].map(i => (i === axis ? o.sliceAt : (box[2 * i] + box[2 * i + 1]) / 2)))[axis], corner = (p: number, q: number) => { const r: P3 = [0, 0, 0]; r[axis] = c; r[a] = p * fr.half[a]; r[b] = q * fr.half[b]; return r }, k = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(k.flat()), 3)); geo.setIndex([0, 1, 2, 0, 2, 3])
    g.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: o.text, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false })))
    lines(k.flatMap((p, i) => [...p, ...k[(i + 1) % 4]]), o.text2, 1.4, 0.9)
  }
  if (o.axes) {
    const e: number[] = []
    for (const p of [-1, 1]) for (const q of [-1, 1]) e.push(p * hx, q * hy, -hz, p * hx, q * hy, hz, p * hx, -hy, q * hz, p * hx, hy, q * hz, -hx, p * hy, q * hz, hx, p * hy, q * hz)
    lines(e, o.line, 1, 0.45)
    const [cx, cy, cz] = W([0, 0, 0]), X = Math.abs(cx) <= hx, Y = Math.abs(cy) <= hy, Z = Math.abs(cz) <= hz
    if (Y && Z) lines([-hx, cy, cz, hx, cy, cz], o.line, 1.6); if (X && Z) lines([cx, -hy, cz, cx, hy, cz], o.line, 1.6); if (X && Y) lines([cx, cy, -hz, cx, cy, hz], o.line, 1.6)
    g.add(sprite('x', hx + 1, -hy - 0.5, -hz, o.text, 0.7), sprite('y', hx + 0.5, hy + 1, -hz, o.text, 0.7), sprite('z', -hx - 0.5, -hy - 0.5, hz + 0.8, o.text, 0.7))
  }
  if (o.numbers) {
    const tick: number[] = [], t = (v: number, st: number) => String(Math.abs(v) < st * 1e-6 ? 0 : Number(v.toPrecision(6))).replace('-', '−'), each = (i: number, f: (v: number, w: number, st: number) => void) => { const a = box[2 * i], b = box[2 * i + 1], st = step(a, b, Math.max(2, Math.round(fr.half[i]))); for (let k = Math.ceil(a / st - 1e-9); k * st <= b + st * 1e-9; k++) { const p: P3 = [box[0], box[2], box[4]]; p[i] = k * st; f(k * st, W(p)[i], st) } }
    each(0, (v, w, st) => { tick.push(w, -hy, -hz, w, -hy - 0.2, -hz); g.add(sprite(t(v, st), w, -hy - 0.65, -hz, o.text2)) })
    each(1, (v, w, st) => { tick.push(hx, w, -hz, hx + 0.2, w, -hz); g.add(sprite(t(v, st), hx + 0.65, w, -hz, o.text2)) })
    each(2, (v, w, st) => { tick.push(-hx, -hy, w, -hx - 0.2, -hy, w); g.add(sprite(t(v, st), -hx - 0.7, -hy, w, o.text2)) })
    lines(tick, o.line, 1.2)
  }
  return out
}
function field(g: THREE.Group, f: F[], box: Box, W: Frame['to'], color: string) {
  const n = 6, q: { p: THREE.Vector3; d: THREE.Vector3 }[] = [], flat = (box[4] < 0 && box[5] > 0) && [0.1, 0.4, 0.7].every(t => f[2](t, t, t) === 0 && f[0](t, t, 1) === f[0](t, t, 2) && f[1](t, t, 1) === f[1](t, t, 2)) // a field of the plane lies on z = 0
  const o = W([0, 0, 0])
  for (let i = 0; i < n + (flat ? 4 : 0); i++) for (let j = 0; j < n + (flat ? 4 : 0); j++) for (let l = 0; l < (flat ? 1 : n); l++) { const m = flat ? n + 4 : n, p = [i, j, l].map((t, a) => box[2 * a] + ((box[2 * a + 1] - box[2 * a]) * (t + 0.5)) / m) as P3; if (flat) p[2] = 0; const v: P3 = [f[0](...p), f[1](...p), f[2](...p)], e = W(v), d = new THREE.Vector3(e[0] - o[0], e[1] - o[1], e[2] - o[2]); if (Number.isFinite(d.x + d.y + d.z) && d.length() > 1e-12) q.push({ p: new THREE.Vector3(...W(p)), d }) }
  if (!q.length) return
  const top = Math.max(...q.map(a => a.d.length())), mat = new THREE.MeshStandardMaterial({ color, roughness: 0.6 }), shaft = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 6), mat, q.length), head = new THREE.InstancedMesh(new THREE.ConeGeometry(0.1, 0.28, 10), mat, q.length), m = new THREE.Matrix4(), r = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0)
  q.forEach(({ p, d }, i) => { const len = (flat ? 0.9 : 1.4) * Math.max(0.2, Math.sqrt(d.length() / top)), u = d.clone().normalize(); r.setFromUnitVectors(up, u); shaft.setMatrixAt(i, m.compose(p, r, new THREE.Vector3(1, len, 1))); head.setMatrixAt(i, m.compose(p.clone().addScaledVector(u, len / 2), r, new THREE.Vector3(1, 1, 1))) })
  g.add(shaft, head)
}
/** Low values sink toward the background and high values lighten, around the item's own colour. */
function ramp(c: THREE.Color, t: number, base: THREE.Color, dark: boolean) { const h = { h: 0, s: 0, l: 0 }; base.getHSL(h); const u = Math.max(0, Math.min(1, t)); c.setHSL((h.h + (0.5 - u) * 0.28 + 1) % 1, Math.min(1, h.s * 0.95), dark ? 0.32 + 0.38 * u : 0.28 + 0.34 * u) }
function sprite(t: string, x: number, y: number, z: number, color: string, size = 0.42) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, font = '500 56px "DM Sans Variable", system-ui, sans-serif'
  g.font = font; c.width = Math.ceil(g.measureText(t).width) + 12; c.height = 72; g.font = font; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, c.width / 2, 38)
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }))
  s.position.set(x, y, z); s.scale.set((size * c.width) / c.height * 1.2, size * 1.2, 1)
  return s
}
