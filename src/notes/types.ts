import type { SolverId, CasAnswer } from '../engine/cas'
import type { CasFields } from '../state/cas'
import type { Result, Scope, Settings } from '../engine/evaluate'
import type { OpResult } from '../engine/linalg/index'
import type { NumAnswer, TopicId } from '../engine/numerical/types'
import type { Run } from '../engine/program'
import type { Picture } from '../graph/picture'
import type { Workspace } from '../state/store'

/** Variables and functions with their values, as in the calculator. */
export type Given = Pick<Scope, 'vars' | 'fns'>
/** One piece of a saved answer: enough to show it and to write it as LaTeX. */
export type Part =
  | { t: 'head'; text: string } | { t: 'text'; text: string } | /** Text with formulas between dollar signs. */ { t: 'mark'; src: string } | { t: 'code'; text: string }
  | { t: 'tex'; tex: string; name?: string }
  /** Names with values. A value that starts with $ is LaTeX. */
  | { t: 'facts'; rows: [string, string][] }
  | { t: 'table'; title?: string; head: string[]; rows: string[][]; note?: string }
  | { t: 'picture'; title: string; picture: Picture; note?: string }
interface Base { id: string }
/** What is worked out can come from another page, with the values and settings of that moment. */
interface Worked extends Base { given?: Given; settings?: Settings }
export interface GraphLine { src: string; color: number; width: number; style: 'solid' | 'dashed' | 'dotted'; label: string; range: [string, string] }
export type Block =
  | (Base & { k: 'text'; src: string })
  | (Base & { k: 'formula'; src: string })
  | (Worked & { k: 'calc'; src: string; /** The start of random numbers. */ seed: string })
  | (Base & { k: 'data'; name: string; columns: { name: string; cells: string[] }[] })
  | (Worked & { k: 'graph'; title: string; lines: GraphLine[]; view: [string, string, string, string]; square: boolean; logX?: boolean; logY?: boolean; polar?: boolean; pi?: boolean; names: [string, string] })
  | (Worked & { k: 'result'; topic: TopicId; fields: Record<string, string> })
  | (Worked & { k: 'cas'; solver: SolverId; fields: CasFields })
  | (Worked & { k: 'matrix'; op: string; A: string; B?: string; n?: string })
  | (Worked & { k: 'program'; name: string; src: string; py: boolean; inputs: Record<string, string>; seed: string })
  /** A saved copy of what a page showed. Its inputs open that page again as it was. */
  | (Base & { k: 'page'; from: Workspace; title: string; when: string; inputs: [string, string][]; parts: Part[]; state: PageState })
export type Kind = Block['k']
export type Of<K extends Kind> = Extract<Block, { k: K }>
/** The parts of a session that a page needs to show the same answer again. */
export interface PageState { form?: Record<string, string>; data?: { name: string; cells: string[] }[]; [other: string]: unknown }
export interface Notebook { id: string; title: string; by: string; made: string; settings: Settings; /** Work out quick answers again as soon as an input changes. */ auto: boolean; blocks: Block[] }

/** What a block gave. `key` names the inputs, values and settings that it was worked out from. */
export interface Out { key: string; ms: number; error?: string; result?: Result; answer?: NumAnswer; cas?: CasAnswer; matrix?: OpResult; run?: Run }
/** What a saved file remembers of an answer, to compare it with a new run. */
export interface Was { answer: string; ms: number }
export const RUNS = ['calc', 'result', 'cas', 'matrix', 'program'] as const
export type Runs = Of<(typeof RUNS)[number]>
export const runs = (b: Block): b is Runs => (RUNS as readonly string[]).includes(b.k)
let last = 0
export const newId = () => `b${(last = Math.max(last + 1, Date.now())).toString(36)}${Math.floor(Math.random() * 1296).toString(36).padStart(2, '0')}`
