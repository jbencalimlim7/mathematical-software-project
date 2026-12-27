import { useEffect, useState } from 'react'
import { compute } from '../state/client'
import { getRates, SOURCE, type Table } from '../state/rates'
import { scopeOf, useStore } from '../state/store'
import { currencyName, pair } from '../engine/currency'
import { Q } from '../engine/rational'
import { UNITS } from '../engine/units'
import type { Intent } from '../nl/interpret'
import type { Result } from '../engine/evaluate'
import { Field } from './bits'
import { insert } from './Calculator'
import { useForm } from './form'
import { Out } from './tools'

type Live = { r?: Result; error?: string }
/** Runs a conversion while its fields change. `null` means that there is nothing to convert yet. */
function useConversion(intent: Intent | null): Live {
  const [v, setV] = useState<Live>({}), settings = useStore(s => s.settings), key = JSON.stringify(intent)
  useEffect(() => {
    if (!intent) { setV({}); return }
    let on = true
    const t = setTimeout(() => compute({ t: 'intent', intent, scope: scopeOf() }).then(a => on && setV({ r: a.result }), e => on && setV({ error: e.message })), 200)
    return () => { on = false; clearTimeout(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, settings])
  return v
}
/** The number that is shown when it is the whole answer, or else the exact value. */
const plain = (r: Result) => { const n = r.main.text.split(' ')[0]; return /^-?\d+(?:\.\d+)?$/.test(n) && Q.parse(n).eq(Q.parse(r.store.split('/')[0]).div(Q.parse(r.store.split('/')[1] ?? '1'))) ? n : r.store }
const Answer = ({ v }: { v: Live }) => <><Out v={v} />{v.r && <button className="btn s" style={{ justifySelf: 'start' }} onClick={() => insert(plain(v.r!))}>Use in the calculator</button>}</>
function Pair({ from, to, setFrom, setTo, options, what }: { from: string; to: string; setFrom: (s: string) => void; setTo: (s: string) => void; options: [string, string][]; what: string }) {
  const pick = (label: string, value: string, set: (s: string) => void) => <label className="lab grow">{label}<select className="field" value={value} onChange={e => set(e.target.value)}>{options.map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select></label>
  return <div className="row" style={{ alignItems: 'end' }}>{pick('From', from, setFrom)}<button className="btn icon" aria-label={`Swap ${what}`} title={`Swap ${what}`} onClick={() => { setFrom(to); setTo(from) }}>⇄</button>{pick('To', to, setTo)}</div>
}
export function Units() {
  const [cat, setCat] = useState('Length'), [x, setX] = useState('1'), [from, setFrom] = useState('in'), [to, setTo] = useState('cm')
  const v = useConversion(x.trim() ? { op: 'convert', value: x, from, to, say: '' } : null)
  return <><label className="lab">Quantity<select className="field" value={cat} onChange={e => { const c = e.target.value, k = Object.keys(UNITS[c]); setCat(c); setFrom(k[0]); setTo(k[1]) }}>{Object.keys(UNITS).map(c => <option key={c}>{c}</option>)}</select></label>
    <Field label="Value" value={x} onChange={setX} steps={[]} />
    <Pair from={from} to={to} setFrom={setFrom} setTo={setTo} what="units" options={Object.entries(UNITS[cat]).map(([k, o]) => [k, `${o.label} (${k})`])} /><Answer v={v} /></>
}
export function Currency() {
  const [x, setX] = useState('1'), [from, setFrom] = useForm('currency.from', 'USD' as string), [to, setTo] = useForm('currency.to', 'PHP' as string)
  const [table, setTable] = useState<Table | null>(null), [bad, setBad] = useState(''), [busy, setBusy] = useState(true)
  const load = (force: boolean) => { setBusy(true); setBad(''); getRates(force).then(setTable, e => setBad(e.message)).finally(() => setBusy(false)) }
  useEffect(() => load(false), [])
  const ok = table && from in table.rates && to in table.rates, v = useConversion(ok && x.trim() ? { op: 'currency', value: x, from, to, rate: pair(table.rates, from, to), say: '' } : null)
  if (!table) return bad ? <><p className="bad" role="alert">{bad}</p><button className="btn" style={{ justifySelf: 'start' }} onClick={() => load(true)}>Try again</button></> : <p className="dim" aria-busy>Loading the exchange rates…</p>
  return <><Field label="Amount" value={x} onChange={setX} steps={[0]} />
    <Pair from={from} to={to} setFrom={setFrom} setTo={setTo} what="currencies" options={Object.keys(table.rates).sort().map(c => [c, `${c} – ${currencyName(c)}`])} /><Answer v={v} />
    {table.old && <p className="bad small" role="status">New rates could not be loaded. These are the last saved ones.</p>}
    <p className="small dim">Reference rates, from <a href={SOURCE.url} target="_blank" rel="noreferrer">{SOURCE.name}</a>. Loaded {new Date(table.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}. A bank or a money changer gives a different rate. The amount stays on this device.</p>
    <button className="btn s" style={{ justifySelf: 'start' }} disabled={busy} onClick={() => load(true)}>{busy ? 'Updating…' : 'Update rates'}</button></>
}
