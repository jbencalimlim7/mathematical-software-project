import type { Scope } from './evaluate'
import { type Ask, asksOf, type Run, runProgram } from './program'
import { pyAsks } from './pyread'
import { runPython } from './pyrun'

/**
 * Which language a program is in. New programs are marked as Python style. The text decides first, so
 * that an earlier program still runs when it is pasted into a new one, and the other way round.
 */
export function isPython(src: string, marked: boolean): boolean {
  const lines = src.split('\n').map(l => l.replace(/#.*$/, '').trim()).filter(Boolean)
  if (lines.some(l => /^(?:def|for|while|if|elif|else)\b.*:$/.test(l) || /^(?:import|from)\s+\w+/.test(l))) return true
  if (lines.some(l => /^end(?:\s+(?:if|for|while|repeat|function))?$/i.test(l))) return false
  return marked || !lines.length
}
export const runScript = (src: string, inputs: Record<string, string>, s: Scope, py: boolean, limit?: number): Run => (isPython(src, py) ? runPython : runProgram)(src, inputs, s, limit)
export const asksIn = (src: string, py: boolean): Ask[] => (isPython(src, py) ? pyAsks : asksOf)(src)
