import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { compute } from '../state/client'
import type { Scope } from '../engine/evaluate'
import type { Shown } from '../engine/evaluate'
import { MathError } from '../engine/errors'
import { type Column, numbers } from '../state/data'
import { scopeOf, useStore } from '../state/store'
import { numberOf } from './graphItems'
import { Tex } from './bits'
import { Spin, stepKey } from './Spin'

/** Form values of the Statistics section. They are saved, and a sentence in the ask bar can fill them in. */
export function useForm(key: string, or: ''): [string, (v: string) => void]
export function useForm<T extends string>(key: string, or: NoInfer<T>): [T, (v: T) => void]
export function useForm<T extends string>(key: string, or: T): [T, (v: T) => void] { const v = useStore(s => s.form[key]) as T | undefined, fill = useStore(s => s.fill); return [v || or, x => fill({ [key]: x })] }
export function useScope(): Scope { const s = useStore(); return useMemo(() => scopeOf(s), [s.vars, s.fns, s.mats, s.data, s.settings, s.ans, s.preAns]) }
/** Reads a number or a formula such as 1/6. Gives an error that names the field. */
export function need(text: string, what: string, scope: Scope): number { const v = text.trim() ? numberOf(text, scope, NaN) : NaN; if (!Number.isFinite(v)) throw new MathError(`Enter a number for ${what}`); return v }
export function attempt<T>(f: () => T): { v?: T; error?: string } { try { return { v: f() } } catch (e) { if (e instanceof MathError) return { error: e.message }; throw e } }
/** A number field. It has up and down buttons when it starts with a whole number, or when `steps` gives the smallest and largest value. */
export const Num = ({ label, k, or, hint, steps = /^-?\d+$/.test(or) ? [] : undefined }: { label: string; k: string; or: string; hint?: string; steps?: [min?: number, max?: number] }) => { const raw = useStore(s => s.form[k]), fill = useStore(s => s.fill), put = (v: string) => fill({ [k]: v }), input = <input className="field num" inputMode="text" autoComplete="off" spellCheck={false} placeholder={hint} value={raw ?? or} onChange={e => put(e.target.value)} onKeyDown={e => { if (steps) stepKey(e, put, ...steps) }} />; return <label className="lab">{label}{steps ? <Spin value={raw ?? or} onChange={put} min={steps[0]} max={steps[1]}>{input}</Spin> : input}</label> }
/** The text of a number field, which may be empty. */
export const useText = (k: string, or: string) => useStore(s => s.form[k]) ?? or
export const usable = (d: Column[]) => d.filter(c => numbers(c).length)
export function Choose({ label, value, set, none, columns }: { label: string; value: string; set: (v: string) => void; none?: string; columns: Column[] }) {
  return <label className="lab">{label}<select className="field" value={value} onChange={e => set(e.target.value)}>{none !== undefined && <option value="">{none}</option>}{columns.map(c => <option key={c.name}>{c.name}</option>)}</select></label>
}
/** A choice of several columns, kept as one text with a name on each line. */
export function Many({ label, value, set, columns }: { label: string; value: string[]; set: (v: string) => void; columns: Column[] }) {
  return <fieldset className="many"><legend>{label}</legend>{columns.map(c => <label key={c.name} className="check"><input type="checkbox" checked={value.includes(c.name)} onChange={e => set(columns.map(q => q.name).filter(n => (n === c.name ? e.target.checked : value.includes(n))).join('\n') || '\n')} />{c.name}</label>)}</fieldset>
}
export const Facts = ({ rows, wide }: { rows: [string, ReactNode, string?][]; wide?: boolean }) => <dl className={`stats${wide ? ' wide' : ''}`}>{rows.map(([t, v, tip]) => <div key={t} title={tip}><dt>{t}</dt><dd className="num">{v}</dd></div>)}</dl>
export const Bad = ({ e }: { e?: string }) => (e ? <p className="bad" role="alert">{e}</p> : null)
export type Exact = { main: Shown; approx: Shown; error?: undefined } | { error: string; main?: undefined; approx?: undefined }
/** Evaluates several expressions with the exact engine. Old answers never replace newer ones. */
export function useExact(exprs: string[]): Exact[] | null {
  const scope = useScope(), key = exprs.join('\n'), [r, setR] = useState<{ key: string; v: Exact[] } | null>(null)
  useEffect(() => {
    if (!key) return
    let on = true
    const t = setTimeout(() => compute({ t: 'table', fns: exprs, variable: 'x', xs: ['0'], scope }, 'graph', 8000).then(v => on && setR({ key, v: v.map(q => q[0]) }), e => on && setR({ key, v: exprs.map(() => ({ error: e.message || 'Stopped' })) })), 200)
    return () => { on = false; clearTimeout(t) }
  }, [key, scope])
  return key && r?.key === key ? r.v : null
}
export const Value = ({ v }: { v?: Exact }) => (!v ? <span className="dim">…</span> : v.main ? <span className="exact"><Tex s={v.main.latex} />{v.approx && v.approx.text !== v.main.text && <span className="dim"><Tex s={`\\approx ${v.approx.latex}`} /></span>}</span> : <span className="dim">{v.error}</span>)
