import { useState } from 'react'

/** Changes one line of a box from its picture. New lines can be added, and lines can be removed. */
export function useLines(lines: string[], box: string, onEdit?: (k: string, text: string) => void) {
  const [on, setOn] = useState<number | null>(null), [text, setText] = useState('')
  const open = (i: number, t = lines[i] ?? '') => { setOn(i); setText(t) }, save = (l: string[]) => { setOn(null); onEdit?.(box, l.filter(q => q.trim()).join('\n')) }
  return { on, open, close: () => setOn(null), text, setText, save, lines, can: !!onEdit }
}
export function LineEdit({ e, what, hint }: { e: ReturnType<typeof useLines>; what: string; hint: string }) {
  if (!e.can) return null
  const fresh = e.on === e.lines.length, put = () => { if (e.text.trim()) e.save(fresh ? [...e.lines, e.text] : e.lines.map((l, i) => (i === e.on ? e.text : l))) }
  return e.on === null ? <div className="row wrap"><button className="btn small" onClick={() => e.open(e.lines.length, '')}>Add a line</button><span className="small dim">Choose a {what} to change it.</span></div>
    : <form className="row wrap edit" onSubmit={q => { q.preventDefault(); put() }}><input className="field num" autoFocus value={e.text} aria-label={fresh ? 'New line' : `Line of this ${what}`} placeholder={hint} spellCheck={false} autoComplete="off" onChange={q => e.setText(q.target.value)} onKeyDown={q => { if (q.key === 'Escape') e.close() }} /><button className="btn small" type="submit">{fresh ? 'Add' : 'Save'}</button>{!fresh && e.lines.length > 1 && <button className="btn small" type="button" onClick={() => e.save(e.lines.filter((_, i) => i !== e.on))}>Remove</button>}<button className="btn small" type="button" onClick={e.close}>Cancel</button></form>
}
/** Makes a drawn part work as a button. */
export const hit = (e: ReturnType<typeof useLines>, i: number) => (e.can && i >= 0 ? { className: 'hit', tabIndex: 0, role: 'button', 'aria-label': `Change ${e.lines[i]}`, onClick: () => e.open(i), onKeyDown: (q: React.KeyboardEvent) => { if (q.key === 'Enter' || q.key === ' ') { q.preventDefault(); e.open(i) } } } : {})
