import { emptyScope, evaluate, type Scope, type Settings } from '../src/engine/evaluate'

export const scope = (settings: Partial<Settings> = {}, extra: Partial<Scope> = {}): Scope => { const s = emptyScope(); return { ...s, ...extra, settings: { ...s.settings, ...settings } } }
export const ev = (src: string, s = scope()) => evaluate(src, s).main.text
export const value = (src: string, s = scope()) => { const r = evaluate(src, s); return Number((r.approx ?? r.main).text) }
export const digits = (src: string, n: number, s = scope({ digits: n })) => { const r = evaluate(src, s); return (r.approx ?? r.main).text }
