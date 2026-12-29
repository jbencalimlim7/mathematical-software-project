import { useEffect, useMemo, useRef, useState } from 'react'
import { gray, type Picture, toSvg } from '../graph/picture'
import { addPicture } from '../state/notes'
import { useStore } from '../state/store'
import { Icon, IconBtn, Seg } from './bits'
import { save } from './download'
import { fileName, LETTERS, paint, pdfOf, type Source, useFigure } from './pictures'
import { useForm } from './form'
import { Spin } from './Spin'

const WIDTHS: [string, string][] = [['85', 'One column, 85 mm'], ['170', 'Whole page, 170 mm'], ['254', 'Slide, 254 mm'], ['own', 'Own width']]
/** Saves a chart: as pixels or as lines, in the size and with the colors that a report or a slide needs. */
export function FigureDialog() {
  const now = useFigure(s => s.now)
  return now ? <Dialog key={now.title} s={now} /> : null
}
function Dialog({ s }: { s: Source }) {
  const [kind, setKind] = useForm<'png' | 'svg' | 'pdf'>('pic.kind', 'png'), [wide, setWide] = useForm('pic.wide', '170' as string), [own, setOwn] = useForm('pic.own', '120' as string), [font, setFont] = useForm('pic.font', '9' as string), [dpi, setDpi] = useForm('pic.dpi', '300' as string), [look, setLook] = useForm<'print' | 'screen' | 'gray'>('pic.look', 'print'), [named, setNamed] = useForm<'yes' | 'no'>('pic.title', 'yes'), [title, setTitle] = useState(s.title)
  const box = useRef<HTMLDialogElement>(null), say = useStore(q => q.say), [p, setP] = useState<Picture | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const mm = Math.max(20, Math.min(1000, Number(wide === 'own' ? own : wide) || 170)), size = Math.max(5, Math.min(40, Number(font) || 9)), points = (mm / 25.4) * 72, close = () => useFigure.setState({ now: null })
  // Drawn at the width where its letters get the chosen size once the picture is scaled to the paper
  const w = s.flows ? Math.max(200, Math.min(2400, (points * LETTERS) / size)) : s.w
  useEffect(() => { const d = box.current!; if (!d.open) d.showModal() }, [])
  useEffect(() => { let on = true; setError(''); const t = setTimeout(async () => { try { const q = await s.make({ w, light: look !== 'screen', title: named === 'yes' ? title : '' }); if (on) setP(look === 'gray' ? gray(q) : q) } catch (e) { if (on) setError(e instanceof Error ? e.message : String(e)) } }, 120); return () => { on = false; clearTimeout(t) } }, [s, w, look, named, title])
  const shown = useMemo(() => (p ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(toSvg(p))}` : ''), [p]), pixels = p ? [Math.round((mm / 25.4) * (Number(dpi) || 300)), Math.round((mm / 25.4) * (Number(dpi) || 300) * (p.h / p.w))] : [0, 0]
  const store = async () => {
    if (!p) return
    setBusy(true)
    try {
      const n = fileName(title || s.title)
      if (kind === 'svg') save(toSvg(p, `${mm}mm`), `${n}.svg`, 'image/svg+xml')
      else if (kind === 'pdf') save(new Blob([await pdfOf(p, points) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), `${n}.pdf`)
      else { const c = await paint(p, pixels[0] / p.w), b = await new Promise<Blob | null>(r => c.toBlob(r, 'image/png')); if (!b) throw new Error('This picture is too large for the browser. Choose a smaller width or resolution.'); save(b, `${n}.png`) }
      close()
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return <dialog ref={box} className="figure-box" aria-label="Save as a picture" onClose={close} onPointerDown={e => { if (e.target === e.currentTarget) close() }}>
    <header className="panel-head"><h2 className="grow">Save as a picture</h2><IconBtn n="x" label="Close" onClick={close} /></header>
    <div className="figure-body">
      <div className="figure-view">{shown ? <img src={shown} alt={`Preview of ${s.title}`} /> : <p className="dim">Drawing…</p>}</div>
      <form className="stack" onSubmit={e => { e.preventDefault(); void store() }}>
        <div className="lab">Format<Seg label="Format" value={kind} onChange={setKind} options={[['png', 'PNG'], ['svg', 'SVG'], ['pdf', 'PDF']]} /></div>
        <p className="small dim">{kind === 'png' ? 'Made of pixels. It opens everywhere.' : kind === 'svg' ? 'Made of lines, sharp at every size. For web pages and drawing programs.' : 'Made of lines, sharp at every size. For LaTeX and printing.'}</p>
        <div className="controls">
          <label className="lab">Width<select className="field" value={wide} onChange={e => setWide(e.target.value)}>{WIDTHS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
          {wide === 'own' && <label className="lab">Width in mm<Spin value={own} onChange={setOwn} min={20} max={1000}><input className="field num" inputMode="numeric" value={own} onChange={e => setOwn(e.target.value)} /></Spin></label>}
          {s.flows && <label className="lab">Letters in points<Spin value={font} onChange={setFont} min={5} max={40}><input className="field num" inputMode="numeric" value={font} onChange={e => setFont(e.target.value)} /></Spin></label>}
          {kind === 'png' && <label className="lab">Resolution<select className="field" value={dpi} onChange={e => setDpi(e.target.value)}>{[['150', '150 dpi, for the screen'], ['300', '300 dpi, for print'], ['600', '600 dpi, very fine']].map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>}
          <label className="lab">Colors<select className="field" value={look} onChange={e => setLook(e.target.value as 'print')}><option value="print">for white paper</option><option value="gray">shades of gray</option><option value="screen">as on the screen</option></select></label>
        </div>
        <label className="lab">Title<input className="field" value={title} onChange={e => setTitle(e.target.value)} /></label>
        <label className="check"><input type="checkbox" checked={named === 'yes'} onChange={e => setNamed(e.target.checked ? 'yes' : 'no')} />Write the title in the picture</label>
        {p && <p className="small dim num">{mm} × {Math.round((mm * p.h) / p.w)} mm{kind === 'png' && `, ${pixels[0]} × ${pixels[1]} pixels`}{!s.flows && '. The letters of this picture grow with its width.'}</p>}
        {error && <p className="bad" role="alert">{error}</p>}
        <div className="row wrap"><button className="btn main-btn" disabled={!p || busy}><Icon n="download" size={16} />Save</button>
          <button type="button" className="btn" disabled={!p} onClick={async () => { try { await addPicture(title || s.title, await s.make({ light: true, title: '' })); close(); say('Added to the notebook') } catch (e) { setError(e instanceof Error ? e.message : String(e)) } }}><Icon n="notebook" size={16} />Add to notebook</button></div>
      </form>
    </div>
  </dialog>
}
