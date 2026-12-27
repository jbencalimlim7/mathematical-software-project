import type { Intent } from './interpret'

const FORM: Record<string, string> = { nfa: 'nfa', 'finite automaton': 'min', automaton: 'min', 'state machine': 'min', dfa: 'dfa', 'minimal dfa': 'min', 'smallest dfa': 'min', 'minimum dfa': 'min', 'minimized dfa': 'min', 'minimised dfa': 'min' }
const open = (set: Record<string, string>, say: string): Intent => ({ op: 'open', workspace: 'automata', set, say })
/** Requests about automata, regular expressions and grammars. Capital letters count in an expression, so the text comes as it was typed. */
export function automata(s0: string): Intent | null {
  const s = s0.trim().replace(/^(?:please|can you|could you)\s+/i, '').replace(/\?$/, m => (/\baccepts?\b|\bmatch(?:es)?\b/i.test(s0) ? '' : m))
  let m = /^(?:open|go to|switch to|show)?\s*(?:the\s+)?(automat(?:a|on)|automata builder|state machines?|turing machines?|pushdown automata|regular expressions?|regex(?:es)?|grammars?)(?:\s+(?:page|section|workspace|builder))?$/i.exec(s)
  if (m) { const w = m[1].toLowerCase(), tab = w.startsWith('reg') ? 'regex' : w.startsWith('gram') ? 'grammar' : 'machine'; return open({ 'auto.tab': tab }, 'Open Automata') }
  m = /^(?:(?:draw|make|build|show|give me|find|create)\s+)?(?:an?\s+|the\s+)?(nfa|dfa|(?:minimal|minimum|minimi[sz]ed|smallest)\s+dfa|(?:finite\s+)?automaton|state machine)\s+(?:for|of|from)\s+(?:the\s+)?(?:(?:regular expression|regex)\s+)?(\S.*)$/i.exec(s) ?? null
  if (m) return open({ 'auto.tab': 'regex', 'auto.regex': m[2], 'auto.show': FORM[m[1].toLowerCase().replace(/\s+/g, ' ')] ?? 'min' }, `${m[1]} for ${m[2]}`)
  m = /^(?:does|is|do)\s+(?:the\s+)?(?:(?:regular expression|regex)\s+)?(\S+)\s+(?:accept|match)\s+(\S+)$/i.exec(s)
  if (m) return open({ 'auto.tab': 'regex', 'auto.regex': m[1], 'auto.rword': m[2] }, `Check ${m[2]} with ${m[1]}`)
  m = /^(?:open|show|make)?\s*(?:the\s+)?grammar\s+(?:for\s+)?(\S.*(?:->|→).*)$/i.exec(s)
  if (m) return open({ 'auto.tab': 'grammar', 'auto.grammar': m[1].replace(/\s*;\s*/g, '\n'), 'auto.gword': '' }, 'Open the grammar')
  return null
}
