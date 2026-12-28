import type { Reader } from '../numerical/read'
import type { Box, Fields } from '../numerical/topics'
import type { NumAnswer } from '../numerical/types'

/** Short ways to write the boxes of the mechanical and civil topics. */
export type Page<I> = (id: I, r: Reader) => NumAnswer
type When = (f: Fields) => boolean
export const is = (...v: string[]): When => f => v.includes(f.method)
export const box = (k: string, label: string, or: string, when?: When, hint?: string): Box => ({ k, label, kind: 'text', or, ...(when && { when }), ...(hint && { hint }) })
export const line = (k: string, label: string, or: string, when?: When, hint?: string): Box => ({ ...box(k, label, or, when, hint), full: true })
export const list = (k: string, label: string, or: string, when?: When, hint?: string): Box => ({ ...box(k, label, or, when, hint), kind: 'area' })
export const pickBox = (k: string, label: string, or: string, options: [string, string][], when?: When): Box => ({ k, label, kind: 'choice', or, options, ...(when && { when }) })
