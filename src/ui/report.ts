import { givenParts, nameOf } from '../notes/given'
import type { Picture } from '../graph/picture'
import { toPdf } from '../graph/pdf'
import { documentTex, markupTex, partsOfAnswer, partsOfCas, partsOfMatrix, partsOfResult, partsOfRun, partsTex, texTex } from '../notes/latex'
import type { Step } from '../notes/plan'
import type { Block, Notebook, Out, Part } from '../notes/types'
import { zip } from '../notes/zip'
import { pictureOf, titleOf } from './capture'
import { save } from './download'
import { drawGraph } from './graphPicture'
import { fileName, pixels } from './pictures'

/** Writes answers and notebooks as LaTeX, with their charts as PDF files. */
const day = () => new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
/** The charts inside an element, with the colors for paper. */
export const picturesIn = (el: Element | null | undefined): Extract<Part, { t: 'picture' }>[] => [...(el?.querySelectorAll('svg') ?? [])].flatMap(s => { const r = s.getBoundingClientRect(); return r.width >= 90 && r.height >= 40 && !s.closest('button, .katex') ? [{ t: 'picture' as const, title: titleOf(s), picture: pictureOf(s, { light: true }) }] : [] })
/** What was worked out, as parts. */
export function partsOf(o: Out): Part[] {
  return o.error ? [{ t: 'text', text: o.error }] : o.result ? partsOfResult(o.result) : o.answer ? partsOfAnswer(o.answer) : o.cas ? partsOfCas(o.cas) : o.matrix ? partsOfMatrix(o.matrix) : o.run ? partsOfRun(o.run) : []
}
interface Figures { files: { name: string; picture: Picture }[]; add: (p: Extract<Part, { t: 'picture' }>) => string }
function figures(): Figures {
  const files: Figures['files'] = []
  return { files, add: p => { const name = `figures/${String(files.length + 1).padStart(2, '0')}-${fileName(p.title).slice(0, 40)}.pdf`; files.push({ name, picture: p.picture }); return name } }
}
/** A document alone, or in a zip file when it has charts. */
async function store(name: string, tex: string, f: Figures) {
  if (!f.files.length) { save(tex, `${name}.tex`, 'application/x-tex'); return }
  const images = await pixels(f.files.map(q => q.picture))
  save(new Blob([zip([{ name: `${name}.tex`, data: tex }, ...f.files.map(q => ({ name: q.name, data: toPdf([{ picture: q.picture, width: Math.min(600, q.picture.w * 0.75) }], images) }))]) as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), `${name}.zip`)
}
export async function savePartsTex(title: string, parts: Part[]) { const f = figures(), body = partsTex(parts, f.add); await store(fileName(title), documentTex(title, '', day(), body), f) }
export async function saveNotebookTex(nb: Notebook, steps: Step[], outs: Record<string, Out>, find: (id: string) => Element | null) {
  const f = figures(), body = steps.map(({ block: b, scope, state }) => {
    switch (b.k) {
      case 'text': return markupTex(b.src)
      case 'formula': return b.src.trim() ? `\\[\n${texTex(b.src)}\n\\]` : ''
      case 'data': { const n = Math.max(0, ...b.columns.map(c => c.cells.length)); return partsTex([{ t: 'table', title: b.name, head: b.columns.map(c => c.name), rows: Array.from({ length: n }, (_, i) => b.columns.map(c => c.cells[i] ?? '')) }]) }
      case 'graph': return partsTex([{ t: 'picture', title: b.title || 'Graph', picture: drawGraph(b, scope!, { w: 640, light: true }).picture }], f.add)
      case 'page': return partsTex([{ t: 'head', text: b.title }, ...(b.inputs.length ? [{ t: 'facts', rows: b.inputs } as Part] : []), ...b.parts], f.add)
      default: { const o = outs[b.id], given: Part[] = b.k === 'calc' ? [] : [{ t: 'head', text: nameOf(b) }, ...givenParts(b)]; return `${partsTex(given)}\n${!o ? '% This block was not worked out yet.' : `${state === 'fresh' ? '' : '% The inputs of this block have changed since its answer.\n'}${partsTex([...partsOf(o), ...picturesIn(find(b.id))], f.add)}`}` }
    }
  }).filter(Boolean).join('\n\n')
  await store(fileName(nb.title), documentTex(nb.title, nb.by, day(), body), f)
}
