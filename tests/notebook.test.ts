import { describe, expect, it } from 'vitest'
import { solveCas } from '../src/engine/cas'
import { emptyScope, evaluate } from '../src/engine/evaluate'
import { solveNumerical } from '../src/engine/numerical'
import { exampleOf, topicOf } from '../src/engine/numerical/topics'
import { chance, seeded } from '../src/engine/random'
import { toPdf } from '../src/graph/pdf'
import { box, ellipse, gray, type Picture, plainPath, toSvg, trimmed } from '../src/graph/picture'
import { codeFor } from '../src/notes/code'
import { readFile, writeFile } from '../src/notes/file'
import { givenParts, givenRows } from '../src/notes/given'
import { documentTex, escTex, markupTex, partsOfAnswer, partsOfCas, partsOfResult, partsTex } from '../src/notes/latex'
import { markup } from '../src/notes/markup'
import { fieldsOf, plan, tablesAbove } from '../src/notes/plan'
import { type Block, type Notebook, newId, type Out, runs } from '../src/notes/types'
import { crc32, zip } from '../src/notes/zip'
import { SOLVERS } from '../src/state/cas'

type Loose = Record<string, unknown> & { k: string }
const book = (...l: Loose[]): Notebook => ({ id: 'n', title: 'My notes', by: 'A. Person', made: '2026-12-29T00:00:00.000Z', settings: { ...emptyScope().settings, angle: 'rad' }, auto: true, blocks: l.map((b, i) => ({ id: `b${i}`, ...b }) as Block) })
const calc = (src: string, more = {}): Loose => ({ k: 'calc', src, seed: '1', ...more })
/** Works out a notebook from the top, as the page does. */
function workOut(nb: Notebook, outs: Record<string, Out> = {}): { outs: Record<string, Out>; done: string[] } {
  const done: string[] = []
  for (let n = 0; n < 50; n++) {
    const s = plan(nb, outs).find(q => runs(q.block) && q.state !== 'fresh' && !q.waits && !(q.state === 'old' && outs[q.block.id]?.key === q.key)); if (!s) break
    const b = s.block; let o: Partial<Out>
    try { o = b.k === 'calc' ? { result: seeded(b.seed, () => evaluate(b.src, s.scope!)) } : b.k === 'cas' ? { cas: solveCas({ id: b.solver, f: '', ...b.fields }, s.scope!) } : b.k === 'result' ? { answer: solveNumerical({ topic: b.topic, fields: fieldsOf(b, tablesAbove(nb, b.id)) }, s.scope!) } : {} } catch (e) { o = { error: (e as Error).message } }
    outs = { ...outs, [b.id]: { key: s.key, ms: 1, ...o } }; done.push(b.id)
  }
  return { outs, done }
}
const latin = (d: Uint8Array) => { let t = ''; for (const b of d) t += String.fromCharCode(b); return t }
const main = (o: Out) => o.result?.main.text ?? o.cas?.result.main.text ?? o.error

describe('research notebook', () => {
  it('works from the top, and a changed input reaches what depends on it, and nothing else', () => {
    const nb = book(calc('a = 3'), calc('b = 10'), calc('f(x) = a x^2'), calc('f(2)'), calc('b + 1'), { k: 'cas', solver: 'equation', fields: { f: 'f(x) = 27', v: 'x' } }), one = workOut(nb)
    expect(main(one.outs.b3)).toBe('12'); expect(main(one.outs.b4)).toBe('11'); expect(main(one.outs.b5)).toMatch(/3/)
    const next = { ...nb, blocks: nb.blocks.map(b => (b.id === 'b0' ? { ...b, src: 'a = 12' } as Block : b)) }, two = workOut(next, one.outs)
    expect(two.done).not.toContain('b1'); expect(two.done).not.toContain('b4'); expect(main(two.outs.b3)).toBe('48'); expect(main(two.outs.b5)).toMatch(/3\/2/)
    expect(workOut(next, two.outs).done).toEqual([])
  })
  it('a value that is given twice counts from its place on', () => { const { outs } = workOut(book(calc('a = 1'), calc('a + 1'), calc('a = 5'), calc('a + 1'))); expect([main(outs.b1), main(outs.b3)]).toEqual(['2', '6']) })
  it('columns of a table are lists for the blocks below', () => { const { outs } = workOut(book({ k: 'data', name: 'trial', columns: [{ name: 'height', cells: ['1', '2', '6'] }] }, calc('mean(height)'))); expect(main(outs.b1)).toBe('3') })
  it('a box can take a table from above by its name', () => { const nb = book({ k: 'data', name: 'cars', columns: [{ name: 'x', cells: ['1', '2'] }, { name: 'y', cells: ['3', '4'] }] }, { k: 'result', topic: 'lgroups', fields: { data: '@cars' } }); expect(fieldsOf(nb.blocks[1] as never, tablesAbove(nb, 'b1')).data.split('\n')).toHaveLength(3) })
  it('random numbers repeat with their start', () => {
    const q = () => evaluate('randlist(5, 1, 100)', emptyScope()).main.text; expect(seeded('7', q)).toBe(seeded('7', q)); expect(seeded('7', q)).not.toBe(seeded('8', q)); expect(seeded('3', chance)).not.toBe(chance())
  })
  it('a file opens again with the same answers', () => {
    const nb = book(calc('a = 1/3'), calc('a + randint(1, 1000)', { seed: '42' }), { k: 'text', src: '# T\nHello $x$' }, { k: 'data', name: 'd', columns: [{ name: 'q', cells: ['1', ''] }] }, { k: 'graph', title: 'G', lines: [{ src: 'y = a x', color: 1, width: 2, style: 'dashed', label: 'l', range: ['0', '1'] }], view: ['-1', '1', '-2', '2'], square: false, logX: false, logY: true, polar: false, pi: false, names: ['x', 'y'] }, { k: 'result', topic: 'roots', fields: exampleOf(topicOf('roots'), 0) }), { outs } = workOut(nb), r = readFile(writeFile(nb, outs, {}))
    expect(r.left).toBe(0); expect(r.notebook.title).toBe(nb.title); expect(r.notebook.settings).toEqual(nb.settings)
    const bare = (n: Notebook) => JSON.parse(JSON.stringify(n.blocks.map(b => ({ ...b, id: '' })))) as unknown; expect(bare(r.notebook)).toEqual(bare(nb))
    expect(main(workOut(r.notebook).outs[r.notebook.blocks[1].id])).toBe(main(outs.b1))
  })
  it.each(['', '{}', '[]', 'hello', '{"app":"UltraMath"}', '{"blocks":7}'])('says that %j is no notebook', t => expect(() => readFile(t)).toThrow(/notebook/i))
  it('leaves out blocks that it does not know, and unsafe texts stay texts', () => {
    const t = JSON.parse(writeFile(book({ k: 'text', src: 'a' }), {}, {})) as Record<string, unknown>, at = (t.blocks ? t : t.notebook) as { blocks: unknown[] }; at.blocks.push({ k: 'rocket' }, null, { k: 'text', src: 5 }, { k: 'text', src: '[x](javascript:alert(1))' })
    const r = readFile(JSON.stringify(t)); expect(r.left).toBeGreaterThanOrEqual(2); expect(JSON.stringify(r.notebook.blocks.flatMap(b => (b.k === 'text' ? markup(b.src) : [])))).not.toContain('"to":"javascript')
  })
  it('gives every block its own id', () => { const l = Array.from({ length: 2000 }, newId); expect(new Set(l).size).toBe(2000) })
  it('lists what was given', () => { expect(givenRows({ id: '1', k: 'cas', solver: 'derivative', fields: { f: 'x^2', v: 'x' } })[0][1]).toBe('x^2'); const p = givenParts({ id: '1', k: 'result', topic: 'lnumber', fields: exampleOf(topicOf('lnumber'), 0) }), t = p.find(q => q.t === 'table') as { head: string[]; rows: string[][] }; expect(t.head).toHaveLength(4); expect(t.rows).toHaveLength(32) })
})

describe('text', () => {
  it('prices stay prices, and formulas become formulas', () => { const [p] = markup('Pay $5 and $6, but $x^2$ is **bold**'); expect((p as { body: { t: string; s: string }[] }).body.map(q => q.t)).toEqual(['text', 'tex', 'text', 'bold']) })
  it('writes LaTeX that is safe', () => { expect(escTex('50% & a_b #1 {x} ~ \\')).not.toMatch(/(?<!\\)[%&_#](?!\w*\})/); expect(markupTex('## A\n- b\n- *c*')).toMatch(/\\subsection\*\{A\}[\s\S]*\\item b[\s\S]*\\emph\{c\}/); expect(documentTex('T & Co', 'me', 'today', 'x')).toContain('\\title{T \\& Co}') })
  it('every answer of a solver and of the step by step pages can be written', () => {
    const even = (t: string) => { expect((t.match(/(?<!\\)\{/g) ?? []).length).toBe((t.match(/(?<!\\)\}/g) ?? []).length); expect((t.match(/\\begin\{/g) ?? []).length).toBe((t.match(/\\end\{/g) ?? []).length) }
    for (const s of SOLVERS) even(partsTex(partsOfCas(solveCas({ id: s.id, f: '', ...s.examples[0] }, emptyScope()))))
    for (const id of ['roots', 'integral', 'ode', 'linear', 'zsat', 'astruct'] as const) even(partsTex(partsOfAnswer(solveNumerical({ topic: id, fields: exampleOf(topicOf(id), 0) }, emptyScope()))))
    expect(partsTex(partsOfResult(evaluate('1/3 + 1/6', emptyScope())))).toContain('\\frac{1}{2}')
  }, 120000)
})

describe('pictures and files', () => {
  const p: Picture = { w: 400, h: 300, bg: '#ffffff', items: [{ t: 'path', d: plainPath(box(20, 20, 100, 60, 12)), fill: '#2a78d6', stroke: '#1f5fd0', sw: 2 }, { t: 'path', d: plainPath(ellipse(200, 60, 40, 20)), stroke: '#c0267e', sw: 3 }, { t: 'text', x: 200, y: 130, s: 'sin(θ) ≤ x₁² <b>', size: 16, at: 'middle', color: '#14161d' }] }
  it('an arc ends where it should', () => { const d = plainPath('M0 0a10 10 0 0 1 20 0'); expect(d).toMatch(/20 0$/); expect(d).not.toMatch(/[aA]/) })
  it('writes SVG with safe texts and a size on paper', () => { const s = toSvg(p, '85mm'); expect(s).toContain('width="85mm"'); expect(s).toContain('&lt;b&gt;'); expect(s).not.toContain('<b>') })
  it('writes a PDF whose table of contents fits', () => {
    const t = latin(toPdf([{ picture: p, width: 200 }, { picture: gray(p), width: 300 }])), x = Number(/startxref\s+(\d+)/.exec(t)![1]); expect(t.startsWith('%PDF-1.')).toBe(true); expect(t.slice(x, x + 4)).toBe('xref')
    const n = Number(/xref\s+0 (\d+)/.exec(t.slice(x))![1]), rows = [...t.slice(x).matchAll(/(\d{10}) 00000 n/g)]; expect(rows).toHaveLength(n - 1); rows.forEach((r, i) => expect(t.slice(Number(r[1])).startsWith(`${i + 1} 0 obj`), String(i + 1)).toBe(true)); expect(t.match(/\/Type\s*\/Page\b/g)).toHaveLength(2)
  })
  it('gray has no color', () => { for (const c of toSvg(gray(p)).match(/#[0-9a-f]{6}/g)!) expect(c.slice(1, 3) + c.slice(3, 5)).toBe(c.slice(3, 5) + c.slice(5, 7)) })
  it('cuts off empty room around a drawing', () => { const t = trimmed({ w: 900, h: 1200, items: [{ t: 'path', d: 'M400 500L500 600', stroke: '#000000', sw: 1 }] }); expect([t.w, t.h]).toEqual([148, 148]); const g = trimmed({ w: 900, h: 1200, items: [{ t: 'path', d: 'M0 10L900 10', stroke: '#000000' }, { t: 'path', d: 'M400 500L500 600', stroke: '#000000' }] }); expect(g.w).toBe(900); expect(g.h).toBe(558) })
  it('a zip file holds its files', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
    const b = zip([{ name: 'a.txt', data: 'hello' }, { name: 'b/ü.txt', data: 'zwei' }]), v = new DataView(b.buffer), u4 = (i: number) => v.getUint32(i, true), u2 = (i: number) => v.getUint16(i, true), text = (i: number, n: number) => new TextDecoder().decode(b.subarray(i, i + n)), end = b.length - 22; expect(u4(end)).toBe(0x06054b50); expect(u2(end + 10)).toBe(2)
    let at = u4(end + 16); const got: string[] = []
    for (let i = 0; i < 2; i++) { expect(u4(at)).toBe(0x02014b50); expect(u2(at + 10)).toBe(0); const n = u2(at + 28), from = u4(at + 42); expect(u4(from)).toBe(0x04034b50); got.push(text(at + 46, n), text(from + 30 + u2(from + 26) + u2(from + 28), u4(at + 20))); at += 46 + n + u2(at + 30) + u2(at + 32) }
    expect(got).toEqual(['a.txt', 'hello', 'b/ü.txt', 'zwei'])
  })
})

describe('Python and R code', () => {
  const scope = emptyScope(); scope.settings.angle = 'rad'
  const code = (l: 'python' | 'r', ...b: Loose[]) => codeFor(b.map((q, i) => ({ block: { id: String(i), ...q } as Block, scope: { ...scope } })), l, 'T')
  it('writes a calculation in both languages', () => { expect(code('r', calc('sqrt(2) + 3^2')).code).toContain('sqrt(2) + 3^2'); expect(code('python', calc('sqrt(2) + 3^2')).code).toContain('sp.sqrt(2) + 3**2'.replace('3**2', '')) })
  it('degrees are turned into radians', () => { const s = emptyScope(); s.settings.angle = 'deg'; const q = codeFor([{ block: { id: '1', ...calc('sin(30)') } as Block, scope: s }], 'r', 'T').code; expect(q).toMatch(/pi/); expect(q).toMatch(/180/) })
  it('says it clearly where there is no counterpart', () => { const q = code('r', { k: 'cas', solver: 'factor', fields: { f: 'x^4 - 1' } }); expect(q.left).toHaveLength(1); expect(q.left[0]).toMatch(/Python/); expect(q.code).toContain('# No R code for') })
  it('a block does not change the names of the notebook', () => { const vars = { vars: { a: '5' }, fns: {} }, q = codeFor([{ block: { id: '1', ...calc('a = 5') } as Block, scope }, { block: { id: '2', k: 'result', topic: 'roots', fields: { method: 'newton', f: 'u^3 - 2u - a', a: '2', b: '3' } } as Block, scope: { ...scope, ...vars } }, { block: { id: '3', ...calc('a + 1') } as Block, scope: { ...scope, ...vars } }], 'python', 'T').code; expect(q).toContain('a_given = a'); expect(q.indexOf('a_given = a')).toBeLessThan(q.indexOf('def part_2')); expect(q).toContain('    a, b = float(2), float(3)') })
  it('every example of the solvers has Python code or a reason', () => { for (const s of SOLVERS) for (const f of s.examples) for (const l of ['python', 'r'] as const) { const q = code(l, { k: 'cas', solver: s.id, fields: f }); expect(q.code.length).toBeGreaterThan(60); for (const t of q.left) expect(t.length, t).toBeGreaterThan(10) } })
})
