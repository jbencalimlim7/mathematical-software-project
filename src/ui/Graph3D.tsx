import { type RefObject, useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { contour, grid, isosurface, type Box, type Mesh } from '../graph/mesh'
import type { F } from '../graph/model'
import { levels } from '../graph/scene'
import { step } from '../graph/sample'
import { evaluate } from '../engine/evaluate'
import { scopeOf, useStore } from '../state/store'
import { save } from './download'
import { type Exporter, type Shown, useThemeColors } from './Graph'
import { IconBtn } from './bits'

type P3 = (u: number, v: number) => [number, number, number]
interface Stage { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls; group: THREE.Group; draw: () => void }
const num = (t: string, or: number) => { try { const s = scopeOf(), r = evaluate(t, { ...s, settings: { ...s.settings, digits: 16, notation: 'norm' } }), v = Number((r.approx ?? r.main).text); return Number.isFinite(v) ? v : or } catch { return or } }

export function Graph3D({ shown, exporter }: { shown: Shown[]; exporter: RefObject<Exporter | null> }) {
  const host = useRef<HTMLDivElement>(null), stage = useRef<Stage>(null), { opts, sliders } = useStore(), { theme, colors } = useThemeColors(), playing = Object.values(sliders).some(s => s.play)
  useEffect(() => {
    const el = host.current!, renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200), group = new THREE.Group()
    camera.up.set(0, 0, 1); camera.position.set(10.5, -18, 10.5)
    scene.add(group, new THREE.HemisphereLight(0xffffff, 0x8890a8, 1.7), camera)
    const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(-3, 5, 6); camera.add(sun)
    renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.domElement.style.touchAction = 'none'
    el.append(renderer.domElement)
    const controls = new OrbitControls(camera, renderer.domElement); let pending = 0
    controls.minDistance = 5; controls.maxDistance = 60
    const draw = () => { cancelAnimationFrame(pending); pending = requestAnimationFrame(() => renderer.render(scene, camera)) }
    controls.addEventListener('change', draw)
    const o = new ResizeObserver(([e]) => { const { width: w, height: h } = e.contentRect; if (!w || !h) return; renderer.setSize(w, h); camera.aspect = w / h; camera.fov = (360 / Math.PI) * Math.atan(Math.tan((19 * Math.PI) / 180) * Math.max(1, 1.35 / camera.aspect)); camera.updateProjectionMatrix(); draw() })
    o.observe(el)
    stage.current = { renderer, scene, camera, controls, group, draw }
    return () => { o.disconnect(); cancelAnimationFrame(pending); controls.dispose(); clear(group); renderer.dispose(); renderer.domElement.remove(); stage.current = null }
  }, [])
  useEffect(() => { exporter.current = () => { const s = stage.current; if (!s) return; s.renderer.render(s.scene, s.camera); save(s.renderer.domElement.toDataURL('image/png'), 'graph-3d.png') } }, [exporter])
  useEffect(() => {
    const s = stage.current
    if (!s) return
    clear(s.group); s.scene.background = new THREE.Color(theme.bg)
    build(s.group, shown.filter(x => x.plot?.three), { ...opts, colors, text: theme.text, text2: theme.text2, line: theme.axis, dark: parseInt(theme.bg.slice(1, 3), 16) < 128, coarse: playing })
    s.draw()
  }, [shown, opts, theme, colors, playing])
  const turn = (a: number, b: number) => { const s = stage.current!, p = new THREE.Spherical().setFromVector3(new THREE.Vector3(s.camera.position.x, s.camera.position.z, -s.camera.position.y)); p.theta += a; p.phi = Math.max(0.02, Math.min(Math.PI - 0.02, p.phi + b)); const v = new THREE.Vector3().setFromSpherical(p); s.camera.position.set(v.x, -v.z, v.y); s.controls.update(); s.draw() }
  const zoom = (k: number) => { const s = stage.current!; s.camera.position.setLength(Math.max(5, Math.min(60, s.camera.position.length() * k))); s.controls.update(); s.draw() }
  const look = (x: number, y: number, z: number) => { const s = stage.current!; s.controls.target.set(0, 0, 0); s.camera.position.set(x, y, z); s.controls.update(); s.draw() }
  return <><div ref={host} style={{ height: '100%' }} tabIndex={0} role="img" aria-label="Three-dimensional graph. Arrow keys turn it, plus and minus zoom." onKeyDown={e => { const d = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] }[e.key]; if (d) { e.preventDefault(); turn(d[0], d[1]) } if (e.key === '+' || e.key === '=') zoom(0.85); if (e.key === '-') zoom(1.18); if (e.key === '0') look(10.5, -18, 10.5) }} />
    <div className="stage-tools"><IconBtn n="plus" label="Zoom in" onClick={() => zoom(0.8)} /><IconBtn n="minus" label="Zoom out" onClick={() => zoom(1.25)} /><IconBtn n="home" label="Reset the view" onClick={() => look(10.5, -18, 10.5)} /><button className="btn icon quiet" title="View from above" onClick={() => look(0, -0.02, 23)}>z</button><button className="btn icon quiet" title="View along the y-axis" onClick={() => look(0, -23, 0)}>y</button><button className="btn icon quiet" title="View along the x-axis" onClick={() => look(23, 0, 0)}>x</button></div>
    {!shown.some(x => x.plot?.three) && <p className="readout dim">Add a surface such as z = sin(x) cos(y), or drag to turn the view.</p>}</>
}
function clear(g: THREE.Group) { g.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); for (const t of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) { (t as THREE.SpriteMaterial).map?.dispose(); t.dispose() } }); g.clear() }

interface Opts { box: number; opacity: number; colorBy: 'height' | 'solid'; wire: boolean; contours: boolean; intersect: boolean; axes: boolean; numbers: boolean; colors: string[]; text: string; text2: string; line: string; dark: boolean; coarse: boolean }
function build(g: THREE.Group, shown: Shown[], o: Opts) {
  const b = o.box, S = 5, k = S / b, flat = shown.filter(x => x.plot!.kind === 'surface'), solid = shown.some(x => !['surface'].includes(x.plot!.kind))
  let z0 = -b, z1 = b
  if (flat.length && !solid) {
    const z: number[] = []
    for (const x of flat) for (let i = 0; i <= 30; i++) for (let j = 0; j <= 30; j++) { const v = x.plot!.f[0](-b + (i * b) / 15, -b + (j * b) / 15); if (Number.isFinite(v)) z.push(v) }
    z.sort((p, q) => p - q)
    if (z.length) { const lo = z[Math.floor(z.length * 0.02)], hi = z[Math.ceil(z.length * 0.98) - 1], pad = (hi - lo) * 0.08 || 1; z0 = Math.max(z[0], lo - pad * 3); z1 = Math.min(z[z.length - 1], hi + pad * 3); if (z1 - z0 < 1e-9) { z0 -= 1; z1 += 1 } else { const m = (z1 - z0) * 0.05; z0 -= m; z1 += m; if (z1 - z0 < 2 * b && z0 > -b && z1 < b) { const c = (z0 + z1) / 2, h = Math.max(z1 - z0, b * 0.8) / 2; z0 = c - h; z1 = c + h } } }
  }
  const box: Box = [-b, b, -b, b, z0, z1], wz = (z: number) => ((z - z0) / (z1 - z0)) * 2 * S - S, W = (p: [number, number, number]): [number, number, number] => [p[0] * k, p[1] * k, wz(p[2])]
  const lines = (seg: number[], color: string, width: number, opacity = 1) => { if (!seg.length) return; const q = new LineSegments2(new LineSegmentsGeometry().setPositions(seg), new LineMaterial({ color, linewidth: width, transparent: opacity < 1, opacity })); g.add(q) }
  const add = (m: Mesh, color: string, uniform = false) => {
    if (!m.indices.length) return
    const pos = new Float32Array(m.positions.length), col = new Float32Array(m.positions.length), c = new THREE.Color(), base = new THREE.Color(color)
    for (let i = 0; i < pos.length; i += 3) { const p = W([m.positions[i], m.positions[i + 1], m.positions[i + 2]]); pos.set(p, i); if (o.colorBy === 'height' && !uniform) ramp(c, (m.positions[i + 2] - z0) / (z1 - z0), base, o.dark); else c.copy(base); c.toArray(col, i) }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setIndex(new THREE.BufferAttribute(m.indices, 1)); geo.computeVertexNormals()
    g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.62, metalness: 0.02, transparent: o.opacity < 1, opacity: o.opacity, depthWrite: o.opacity > 0.7, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })))
  }
  const net = (p: P3, u0: number, u1: number, v0: number, v1: number, nu: number, nv: number) => {
    if (!o.wire) return
    const seg: number[] = [], inside = (q: number[]) => Number.isFinite(q[0] + q[1] + q[2]) && q[2] >= z0 && q[2] <= z1, run = (at: (t: number) => [number, number, number], n: number) => { let a = at(0); for (let i = 1; i <= n; i++) { const c = at(i / n); if (inside(a) && inside(c) && Math.abs(a[2] - c[2]) < (z1 - z0) / 2) seg.push(...W(a), ...W(c)); a = c } }
    for (let i = 0; i <= nu; i++) run(t => p(u0 + ((u1 - u0) * i) / nu, v0 + (v1 - v0) * t), 90)
    for (let j = 0; j <= nv; j++) run(t => p(u0 + (u1 - u0) * t, v0 + ((v1 - v0) * j) / nv), 90)
    lines(seg, o.dark ? '#0b0c10' : '#14161d', 1, 0.45)
  }
  const N = o.coarse ? 50 : 100
  for (const { item, plot } of shown) {
    const f = plot!.f, color = o.colors[item.color]
    if (plot!.kind === 'surface') {
      const p: P3 = (x, y) => [x, y, f[0](x, y)]
      add(grid(p, -b, b, -b, b, N, N, box), color); net(p, -b, b, -b, b, 20, 20)
      if (o.contours) for (const l of levels(f[0], -b, b, -b, b, 14)) { const c = contour(f[0], l, -b, b, -b, b, o.coarse ? 50 : 110), at = (z: number) => c.flatMap(q => [...W([q[0], q[1], z]), ...W([q[2], q[3], z])]); lines(at(l), o.text, 1.6); lines(at(z0), color, 1.4) }
    } else if (plot!.kind === 'psurface') { const p: P3 = (u, v) => [f[0](u, v), f[1](u, v), f[2](u, v)]; add(grid(p, 0, 2 * Math.PI, 0, 2 * Math.PI, N, N, box), color); net(p, 0, 2 * Math.PI, 0, 2 * Math.PI, 24, 16) }
    else if (plot!.kind === 'spherical') { const p: P3 = (t, q) => { const r = f[0](t, q); return [r * Math.sin(q) * Math.cos(t), r * Math.sin(q) * Math.sin(t), r * Math.cos(q)] }; add(grid(p, 0, 2 * Math.PI, 0, Math.PI, N, N, box), color); net(p, 0, 2 * Math.PI, 0, Math.PI, 24, 12) }
    else if (plot!.kind === 'cylindrical') { const p: P3 = (t, z) => { const r = f[0](t, z); return [r * Math.cos(t), r * Math.sin(t), z] }; add(grid(p, 0, 2 * Math.PI, z0, z1, N, N, box), color); net(p, 0, 2 * Math.PI, z0, z1, 24, 16) }
    else if (plot!.kind === 'implicit3') add(isosurface(f[0], box, o.coarse ? 26 : 48), color)
    else if (plot!.kind === 'curve3') { const a = num(item.range[0], 0), e = num(item.range[1], 2 * Math.PI), seg: number[] = [], n = 800; let q = [f[0](a), f[1](a), f[2](a)] as [number, number, number]; for (let i = 1; i <= n; i++) { const t = a + ((e - a) * i) / n, r = [f[0](t), f[1](t), f[2](t)] as [number, number, number]; if ([...q, ...r].every(Number.isFinite)) seg.push(...W(q), ...W(r)); q = r } lines(seg, color, item.width * 1.4) }
    else if (plot!.kind === 'field3') field(g, f, b, W, color)
  }
  if (o.intersect) for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) {
    const [p, q] = [shown[i].plot!, shown[j].plot!].sort(a => (a.kind === 'surface' ? -1 : 1))
    if (p.kind !== 'surface' || !['surface', 'implicit3'].includes(q.kind)) continue
    const f = p.f[0], h: F = q.kind === 'surface' ? (x, y) => f(x, y) - q.f[0](x, y) : (x, y) => q.f[0](x, y, f(x, y))
    lines(contour(h, 0, -b, b, -b, b, o.coarse ? 60 : 160).filter(s => [f(s[0], s[1]), f(s[2], s[3])].every(z => z >= z0 && z <= z1)).flatMap(s => [...W([s[0], s[1], f(s[0], s[1])]), ...W([s[2], s[3], f(s[2], s[3])])]), o.text, 4)
  }
  if (o.axes) {
    const e: number[] = [], c = [-S, S]
    for (const x of c) for (const y of c) e.push(x, y, -S, x, y, S, x, -S, y, x, S, y, -S, x, y, S, x, y)
    lines(e, o.line, 1, 0.45)
    if (z0 < 0 && z1 > 0) lines([-S, 0, wz(0), S, 0, wz(0), 0, -S, wz(0), 0, S, wz(0)], o.line, 1.6); lines([0, 0, -S, 0, 0, S], o.line, 1.6)
    g.add(sprite('x', S + 1, -S - 0.5, -S, o.text, 0.7), sprite('y', S + 0.5, S + 1, -S, o.text, 0.7), sprite('z', -S - 0.5, -S - 0.5, S + 0.8, o.text, 0.7))
  }
  if (o.numbers) {
    const st = step(-b, b, 5), sz = step(z0, z1, 5), tick: number[] = [], t = (v: number) => String(Number(v.toPrecision(6))).replace('-', '−')
    for (let i = Math.ceil(-b / st); i * st <= b + 1e-9; i++) { const v = i * st * k; tick.push(v, -S, -S, v, -S - 0.2, -S, S, v, -S, S + 0.2, v, -S); g.add(sprite(t(i * st), v, -S - 0.65, -S, o.text2), sprite(t(i * st), S + 0.65, v, -S, o.text2)) }
    for (let i = Math.ceil(z0 / sz); i * sz <= z1 + 1e-9; i++) { const v = wz(i * sz); tick.push(-S, -S, v, -S - 0.2, -S, v); g.add(sprite(t(i * sz), -S - 0.7, -S, v, o.text2)) }
    lines(tick, o.line, 1.2)
  }
}
function field(g: THREE.Group, f: F[], b: number, W: (p: [number, number, number]) => [number, number, number], color: string) {
  const n = 6, q: { p: THREE.Vector3; d: THREE.Vector3 }[] = []
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let l = 0; l < n; l++) { const p = [i, j, l].map(t => -b + (2 * b * (t + 0.5)) / n) as [number, number, number], d = new THREE.Vector3(f[0](...p), f[1](...p), f[2](...p)); if (Number.isFinite(d.x + d.y + d.z) && d.length()) q.push({ p: new THREE.Vector3(...W(p)), d }) }
  if (!q.length) return
  const top = Math.max(...q.map(a => a.d.length())), mat = new THREE.MeshStandardMaterial({ color, roughness: 0.6 }), shaft = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 6), mat, q.length), head = new THREE.InstancedMesh(new THREE.ConeGeometry(0.1, 0.28, 10), mat, q.length), m = new THREE.Matrix4(), r = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0)
  q.forEach(({ p, d }, i) => { const len = 1.4 * Math.max(0.2, Math.sqrt(d.length() / top)), u = d.clone().normalize(); r.setFromUnitVectors(up, u); shaft.setMatrixAt(i, m.compose(p, r, new THREE.Vector3(1, len, 1))); head.setMatrixAt(i, m.compose(p.clone().addScaledVector(u, len / 2), r, new THREE.Vector3(1, 1, 1))) })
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
