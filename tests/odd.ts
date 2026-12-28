import { MathError } from '../src/engine/errors'
import { emptyScope } from '../src/engine/evaluate'
import { Reader } from '../src/engine/numerical/read'
import type { Topic } from '../src/engine/numerical/topics'
import type { NumAnswer } from '../src/engine/numerical/types'

const words = ['', '0', '-1', 'abc', '1e9', '1, 2', '(0, 0), (1, 1)']
/** Small settings, because only the reading of the boxes is tested here. */
const SMALL: Record<string, string> = { draws: '100', chains: '2', tri: '150', steps: '10', runs: '100', fine: '100', holes: '' }
/** Puts odd words in every box of a topic, and lists the answers that are not numbers and the errors without an explanation. */
export function odd(id: string, t: Topic, f: (id: never, r: Reader) => NumAnswer): string[] {
  const bad: string[] = [], seen = new Set<string>(); for (const ex of t.examples) { if (seen.has(ex.method ?? '')) continue; seen.add(ex.method ?? ''); for (const k of Object.keys(ex)) { if (k === 'method') continue; const b = t.boxes.find(q => q.k === k)!; for (const w of b.kind === 'choice' ? b.options!.map(o => o[0]) : words) { const small = Object.fromEntries(Object.entries(SMALL).filter(([s]) => s in ex)), q = { ...Object.fromEntries(t.boxes.map(x => [x.k, x.or ?? ''])), ...ex, ...small, [k]: w }; try { const a = f(id as never, new Reader(q, emptyScope(), true)); if (/NaN|undefined/.test(JSON.stringify([a.answer, a.say, a.facts, a.notes, a.warnings]))) bad.push(`${k} = ${w}: ${a.say}`) } catch (e) { if (!(e instanceof MathError) || !e.message || /undefined|NaN/.test(e.message)) bad.push(`${k} = ${w}: ${String((e as Error).stack).slice(0, 200)}`) } } } }
  return bad
}
