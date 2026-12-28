import { useRef, useState } from 'react'
import { badCells, calcName, cellNumber, type Column, freeName, isText, MAX_COLS, MAX_ROWS, numbers, readTable, SAMPLES, uniqueNames } from '../state/data'
import { toCsv } from '../state/csv'
import { useStore } from '../state/store'
import { GuideLink, Icon } from './bits'
import { save } from './download'
import { Arrows } from './Spin'

/** The data table. Every page of the Statistics section reads its columns, and so does the calculator. */
export function DataTable({ guide = 'Statistics' }: { guide?: string }) {
  const { data, edit, say, vars, fns, mats } = useStore(), grid = useRef<HTMLTableElement>(null), file = useRef<HTMLInputElement>(null), [rows, setRows] = useState(100), [on, setOn] = useState(''), n = Math.max(0, ...data.map(c => c.cells.length)), shown = Math.min(n + 1, rows, MAX_ROWS)
  const put = (f: (d: Column[]) => Column[], tag?: string) => edit(d => ({ data: f(d.data) }), tag)
  const cell = (j: number, i: number, v: string) => put(d => d.map((c, k) => { if (k !== j) return c; const cells = [...c.cells]; while (cells.length < i) cells.push(''); cells[i] = v; while (cells.length && !cells[cells.length - 1].trim()) cells.pop(); return { ...c, cells } }), `cell${j},${i}`)
  const go = (i: number, j: number) => { const el = grid.current?.querySelector<HTMLInputElement>(`[data-at="${i},${j}"]`); el?.focus(); el?.select() }
  const guard = (f: () => void) => { try { f() } catch (e) { say((e as Error).message, true) } }
  const replace = (cols: Column[], what: string) => { put(() => cols); useStore.getState().fill({ col: '', freq: '', xs: '', y: '', a: '', b: '', groups: '', box: '', 'chart.kind': '', 'chart.x': '', 'chart.ys': '', 'chart.by': '', 'chart.size': '', 'chart.label': '', 'chart.title': '' }); say(`${what}. Undo brings your data back.`) }
  const paste = (text: string, i0: number, j0: number) => guard(() => {
    const whole = !n || (i0 === 0 && j0 === 0 && text.trim().split('\n').length > 1 && data.every((c, j) => j >= readTable(text).length || !c.cells.some(x => x.trim())))
    if (whole) { const t = readTable(text); put(d => [...t, ...d.slice(t.length)].map((c, j, l) => ({ ...c, name: uniqueNames(l.map(q => q.name))[j] }))); return }
    const t = readTable(text), head = t.some((c, j) => c.name !== `column${j + 1}`), body = t.map(c => (head && i0 > 0 ? [c.name, ...c.cells] : c.cells))
    if (i0 + Math.max(...body.map(b => b.length)) > MAX_ROWS || j0 + body.length > MAX_COLS) throw new Error(`The limit is ${MAX_ROWS} rows and ${MAX_COLS} columns`)
    put(d => { const l = d.map(c => ({ ...c, cells: [...c.cells] })); body.forEach((b, j) => { const k = j0 + j; if (!l[k]) l.push({ name: freeName(l), cells: [] }); b.forEach((v, i) => { while (l[k].cells.length < i0 + i) l[k].cells.push(''); l[k].cells[i0 + i] = v }) }); return l })
  })
  const text = data.map(isText)
  const names = data.map((c, j) => { const k = text[j] ? null : calcName(c.name); return k && !(k in vars) && !(k in fns) && !(k in mats) ? k : null }), use = names.find(Boolean), bad = data.reduce((s, c) => s + badCells(c), 0)
  return <aside className="card panel" aria-label="Data">
    <div className="panel-head"><h2>Data</h2><span className="small dim">{n} {n === 1 ? 'row' : 'rows'}</span><span className="spring" /><GuideLink to={guide} /></div>
    <div className="panel-body stack">
      <div className="row wrap" style={{ gap: 6 }}>
        <button className="btn s" onClick={() => file.current?.click()}><Icon n="plus" size={14} />Import CSV</button>
        <select className="field" style={{ width: 'auto', height: 28, fontSize: 13 }} aria-label="Load an example" value="" onChange={e => { const t = SAMPLES[+e.target.value]; replace(t.columns, `Example loaded: ${t.name}`) }}><option value="" disabled>Example data…</option>{SAMPLES.map((t, i) => <option key={t.name} value={i}>{t.name}</option>)}</select>
        <button className="btn quiet s" disabled={!n} onClick={() => save(toCsv([data.map(c => c.name), ...Array.from({ length: n }, (_, i) => data.map(c => c.cells[i] ?? ''))]), 'data.csv', 'text/csv')}>Export</button>
        <button className="btn quiet s" onClick={() => replace([{ name: 'column1', cells: [] }, { name: 'column2', cells: [] }], 'The table is empty')}>Clear</button>
        <input ref={file} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; if (f.size > 3e6) { say('This file is too large', true); return } const t = await f.text(); guard(() => replace(readTable(t), `${f.name} is loaded`)) }} />
      </div>
      <div className="sheet grid"><table ref={grid}><thead><tr><th aria-label="Row" />{data.map((c, j) => <th key={j} scope="col"><div className="row" style={{ gap: 0 }}><input aria-label={`Name of column ${j + 1}`} defaultValue={c.name} key={c.name} onBlur={e => { const v = e.target.value.trim(); if (v === c.name) return; if (!v || data.some(q => q.name === v)) { e.target.value = c.name; say(v ? 'Another column already has this name' : 'A column needs a name', true); return } put(d => d.map((q, k) => (k === j ? { ...q, name: v } : q))); const s = useStore.getState(); s.fill(Object.fromEntries(Object.entries(s.form).filter(([k, x]) => ['col', 'freq', 'xs', 'y', 'a', 'b', 'groups', 'box'].includes(k) && x.split('\n').includes(c.name)).map(([k, x]) => [k, x.split('\n').map(t => (t === c.name ? v : t)).join('\n')]))) }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />{data.length > 1 && <button aria-label={`Delete ${c.name}`} title={`Delete ${c.name}`} onClick={() => put(d => d.filter((_, k) => k !== j))}><Icon n="x" size={13} /></button>}</div></th>)}
        {data.length < MAX_COLS && <th><button className="add" title="Add a column" aria-label="Add a column" onClick={() => put(d => [...d, { name: freeName(d), cells: [] }])}><Icon n="plus" size={15} /></button></th>}</tr></thead>
        <tbody>{Array.from({ length: shown }, (_, i) => <tr key={i}><th scope="row">{i + 1}</th>{data.map((c, j) => { const v = c.cells[i] ?? '', words = text[j], wrong = !words && !!v.trim() && cellNumber(v) === null; return <td key={j} className="spin"><input data-at={`${i},${j}`} className={wrong ? 'bad' : words ? 'words' : ''} aria-label={`${c.name}, row ${i + 1}`} aria-invalid={wrong} value={v} inputMode="decimal" autoComplete="off" spellCheck={false} onChange={e => cell(j, i, e.target.value)} onFocus={e => { setOn(`${i},${j}`); e.target.select() }}
          onPaste={e => { const t = e.clipboardData.getData('text'); if (/[\t\n,;]|\S\s+\S/.test(t.trim())) { e.preventDefault(); paste(t, i, j) } }}
          onKeyDown={e => { const t = e.currentTarget, all = t.selectionStart === 0 && t.selectionEnd === t.value.length, m: Record<string, [number, number] | false> = { Enter: [i + 1, j], ArrowDown: [i + 1, j], ArrowUp: [i - 1, j], ArrowLeft: (all || t.selectionStart === 0) && [i, j - 1], ArrowRight: (all || t.selectionStart === t.value.length) && [i, j + 1] }, d = m[e.key]; if (d) { e.preventDefault(); if (d[0] >= rows - 1) setRows(rows + 100); go(...d) } }} />{on === `${i},${j}` && <Arrows value={v} onChange={t => cell(j, i, t)} />}</td> })}<td /></tr>)}</tbody></table></div>
      {n + 1 > rows && <button className="btn s" onClick={() => setRows(rows + 500)}>Show more rows ({n - rows + 1} left)</button>}
      {bad > 0 && <p className="small bad" role="alert">{bad} {bad === 1 ? 'cell is not a number and is' : 'cells are not numbers and are'} left out.</p>}
      <p className="small dim">Type or paste from a spreadsheet. Empty cells count as missing. A column can also hold names or dates, for the labels of a chart.{use && <> In the calculator, a column is a list: <b>mean({use})</b>.</>}</p>
      <span className="sr" aria-live="polite">{data.map(c => `${c.name}: ${numbers(c).length} numbers`).join(', ')}</span>
    </div>
  </aside>
}
