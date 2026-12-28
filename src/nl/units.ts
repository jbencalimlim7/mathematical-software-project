import { CONSTANT_NAMES, freeSyms } from '../engine/ast'
import { PHYSICAL } from '../engine/constants'
import { MathError } from '../engine/errors'
import { MEASURES } from '../engine/measure/topics'
import type { Fields } from '../engine/numerical/topics'
import type { UnitId } from '../engine/numerical/types'
import { FUNCTIONS } from '../engine/functions'
import { parse } from '../engine/parser'
import { dimEq, kindNamed, pairOf, parseUnit, tidyUnit, tryUnit, UNITS, unitAt } from '../engine/units'
import type { Intent } from './interpret'

const go = (topic: UnitId, fields: Fields, say: string, run = true): Intent => ({ op: 'numerical', topic, fields, run, say })
const quiet = <T>(f: () => T): T | null => { try { return f() } catch (e) { if (e instanceof MathError) return null; throw e } }
const OPEN: [RegExp, UnitId, string?][] = [[/(?:unit\s+conver(?:sions?|ters?)|convert(?:ing)?\s+units)/, 'uconvert'], [/conversion\s+tables?/, 'uconvert', 'table'], [/dimensional\s+(?:analysis|consistency|homogeneity)|check\s+(?:whether\s+|if\s+)?(?:this|an|the)\s+equation\s+(?:is\s+dimensionally\s+consistent|has\s+the\s+right\s+units)|check\s+(?:the\s+)?(?:units|dimensions)(?:\s+of\s+(?:an|this|the)\s+equation)?|is\s+this\s+equation\s+dimensionally\s+consistent/, 'ucheck'],
  [/calculat(?:e|ions?)\s+with\s+units/, 'uwork'], [/solve\s+with\s+units/, 'usolve'], [/dimensionless\s+(?:groups?|numbers?)|buckingham(?:'s)?(?:\s+pi)?(?:\s+theorem)?/, 'ugroups'], [/(?:engineering|scientific)\s+notation|significant\s+(?:figures|digits)/, 'udigits'], [/(?:si|metric|unit)\s+prefixes/, 'ulist', 'prefixes'], [/physical\s+constants/, 'ulist', 'constants'], [/(?:si\s+)?(?:base\s+|derived\s+)?units(?:\s+list)?|list\s+of\s+units/, 'ulist', 'units']]
/** What a letter usually stands for in a formula of physics. Every guess is written in the box, where it can be changed. */
const USUAL: Record<string, string> = { F: 'force', m: 'mass', M: 'mass', a: 'acceleration', g: 'acceleration', v: 'speed', u: 'speed', c: 'speed', t: 'time', T: 'time', E: 'energy', W: 'energy', Q: 'energy', K: 'energy', U: 'energy', P: 'power', p: 'pressure', x: 'length', y: 'length', s: 'length', d: 'length', h: 'length', r: 'length', R: 'length', L: 'length', l: 'length', A: 'area', V: 'volume', rho: 'density', q: 'charge', I: 'current', B: 'magnetic flux density', f: 'frequency', omega: 'frequency', lambda: 'length', theta: 'angle', n: 'number', N: 'number', G: 'm^3/(kg s^2)' }
/** With these letters in the same formula, a letter means something else. */
function usual(names: string[]): Record<string, string> {
  const has = (...l: string[]) => l.every(n => names.includes(n)), o = { ...USUAL }
  if (has('I', 'R') || (has('V', 'R') && !has('T') && !has('r')) || has('V', 'I')) { o.V = 'voltage'; o.U = 'voltage'; o.R = 'resistance'; o.P = 'power' }
  if (has('P', 'V', 'T') || has('P', 'V', 'n')) { o.P = 'pressure'; o.T = 'temperature'; o.R = 'J/(mol K)'; o.n = 'mol' }
  if (has('P', 'F', 'A') || (has('P', 'rho'))) o.P = 'pressure'
  if (has('Q', 'm', 'c') && names.some(n => /T/.test(n))) { o.c = 'specific heat'; o.T = 'temperature' }
  if (has('C', 'V')) { o.V = 'voltage'; o.C = 'capacitance'; o.Q = 'charge' }
  if (has('k', 'x')) o.k = 'stiffness'
  if (has('p', 'm', 'v')) o.p = 'momentum'
  return o
}
/** Formulas that a request can name by their result. */
const LAWS: { want: RegExp; f: string; needs: [string, RegExp, string][] }[] = [
  { want: /force/, f: 'm a', needs: [['m', /mass/, 'kg'], ['a', /acceleration/, 'm/s^2']] }, { want: /weight/, f: 'm g_n', needs: [['m', /mass/, 'kg']] },
  { want: /kinetic energy/, f: '1/2 m v^2', needs: [['m', /mass/, 'kg'], ['v', /speed|velocity/, 'm/s']] }, { want: /potential energy/, f: 'm g_n h', needs: [['m', /mass/, 'kg'], ['h', /height/, 'm']] },
  { want: /momentum/, f: 'm v', needs: [['m', /mass/, 'kg'], ['v', /speed|velocity/, 'm/s']] }, { want: /density/, f: 'm/V', needs: [['m', /mass/, 'kg'], ['V', /volume/, 'm^3']] }, { want: /mass/, f: 'd V', needs: [['d', /density/, 'kg/m^3'], ['V', /volume/, 'm^3']] },
  { want: /pressure|stress/, f: 'F/A', needs: [['F', /force/, 'N'], ['A', /area/, 'm^2']] }, { want: /work/, f: 'F s', needs: [['F', /force/, 'N'], ['s', /distance|length|path/, 'm']] }, { want: /torque|moment/, f: 'F r', needs: [['F', /force/, 'N'], ['r', /arm|distance|radius|length/, 'm']] },
  { want: /(?:average )?(?:speed|velocity)/, f: 's/t', needs: [['s', /distance|length|path/, 'm'], ['t', /time/, 's']] }, { want: /distance/, f: 'v t', needs: [['v', /speed|velocity/, 'm/s'], ['t', /time/, 's']] }, { want: /acceleration/, f: 'F/m', needs: [['F', /force/, 'N'], ['m', /mass/, 'kg']] },
  { want: /(?:electric(?:al)? )?power/, f: 'U I', needs: [['U', /voltage/, 'V'], ['I', /current/, 'A']] }, { want: /power/, f: 'W/t', needs: [['W', /work|energy/, 'J'], ['t', /time/, 's']] }, { want: /voltage/, f: 'R I', needs: [['R', /resistance/, 'ohm'], ['I', /current/, 'A']] }, { want: /current/, f: 'U/R', needs: [['U', /voltage/, 'V'], ['R', /resistance/, 'ohm']] }, { want: /resistance/, f: 'U/I', needs: [['U', /voltage/, 'V'], ['I', /current/, 'A']] },
]
const N = String.raw`-?(?:\d[\d,]*\.?\d*|\.\d+)(?:e[-+]?\d+)?`
/** A number with its unit at the start of a text, and what follows it. */
function amount(t: string): { x: string; unit: string; rest: string } | null {
  const m = new RegExp(`^(${N})\\s*`, 'i').exec(t); if (!m) return null
  const rest = tidyUnit(t.slice(m[0].length)), u = quiet(() => unitAt(rest)); if (!u) return null
  return { x: m[1].replace(/,/g, ''), unit: rest.slice(0, u.end).trim(), rest: rest.slice(u.end) }
}
/** The letters of a formula, or null when it cannot be read. */
const letters = (t: string) => quiet(() => [...freeSyms(parse(t.replace(/(\d)\s*°/g, '$1'), { vars: PHYSICAL.map(c => c.id) }))].filter(n => !CONSTANT_NAMES.has(n) && !PHYSICAL.some(c => c.id === n)))
/** Values such as "m = 5 kg and a = 3 m/s^2" as lines. Null when a part is something else. */
function given(t: string): { lines: string; units: boolean } | null {
  const parts = t.split(/\s*(?:,|;|\band\b)\s*(?=[A-Za-zα-ω]\w*\s*(?:=|:|\bis\b))/).map(x => x.trim().replace(/[,;]$/, '')).filter(Boolean), out: string[] = []
  let units = false
  for (const p of parts) {
    const m = /^([A-Za-zα-ω]\w*)\s*(=|:|\bis\b)\s*(.+)$/.exec(p); if (!m) return null
    const a = amount(m[3]), w = m[3].replace(/^(?:an?|the)\s+/, '')
    if (a && !a.rest.trim()) { out.push(`${m[1]} = ${a.x} ${a.unit}`); units = true } else if (new RegExp(`^${N}$`, 'i').test(m[3])) out.push(`${m[1]} = ${m[3]}`); else if (m[2] !== '=' && (kindNamed(w) || tryUnit(w))) { out.push(`${m[1]}: ${w}`); units = true } else return null
  }
  return out.length ? { lines: out.join('\n'), units } : null
}
/** A calculation whose numbers all carry units, with nothing left over that could be a variable. */
function plainWork(t: string): boolean {
  let s = tidyUnit(t), seen = 0, sure = false, rest = ''
  for (;;) {
    const m = /(?<![A-Za-z0-9_.])(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/i.exec(s); if (!m) { rest += s; break }
    const from = m.index + m[0].length, tail = s.slice(from), u = quiet(() => unitAt(tail))
    rest += s.slice(0, m.index); if (u && /^ /.test(tail)) { seen++; const w = tail.slice(0, u.end).trim(); if (/[A-Za-zµ]{2}|\/|°/.test(w)) sure = true } else if (u) return false
    s = u ? tail.slice(u.end) : tail
  }
  const words = rest.match(/[A-Za-z_]\w*/g) ?? []
  return seen > 0 && sure && words.every(w => w === 'pi' || (!!FUNCTIONS[w] && w.length > 1) || PHYSICAL.some(c => c.id === w)) && /^[\w\s.+\-*/^(),°µΩ]*$/.test(rest) && (seen > 1 || /[+*/^(]/.test(rest))
}
/** 6 ft 2 in is a sum. */
const joined = (t: string) => { const a = amount(t), u = a && tryUnit(a.unit), b = a && /^\s+\d/.test(a.rest) ? amount(a.rest.trim()) : null, w = b && tryUnit(b.unit); return a && b && u && w && dimEq(u.dim, w.dim) ? `${a.x} ${a.unit} + ${a.rest.trim()}` : t }
const cut = (t: string): [string, string] => { const m = /^(.*?)\s*,?\s+(?:where|with|when|if|given(?:\s+that)?|for|using)\s+((?:[A-Za-zα-ω]\w*)\s*(?:=|:|is\b).*)$/i.exec(t); return m ? [m[1].trim(), m[2]] : [t, ''] }

/** Requests about units, or null. */
export function measures(s0: string, stored: string[] = []): Intent | null {
  const s = s0.trim().replace(/[?!]+$|\.$/g, '').replace(/^(?:please\s+|can you\s+|could you\s+)+/i, ''), low = s.toLowerCase()
  if (/^(?:(?:open|go to|show)\s+)?(?:the\s+)?engineering\s+units(?:\s+page)?$/.test(low)) return { op: 'open', workspace: 'units', say: 'Open Engineering Units' }
  const plain = low.replace(/^(?:(?:open|go to|show|explain|use|list|all|the|me)\s+)+/, '').replace(/\s+page$/, '')
  for (const [re, topic, method] of OPEN) if (new RegExp(`^(?:${re.source})$`).test(plain)) return go(topic, method ? { method } : {}, `Open ${MEASURES.find(t => t.id === topic)!.name.toLowerCase()}`, false)
  let m: RegExpExecArray | null
  // a table: conversion table from inches to cm from 1 to 12
  if ((m = /^(?:make\s+|draw\s+|create\s+)?(?:an?\s+)?(?:conversion\s+)?table\s+(?:of|from|for)?\s*(.+?)\s+(?:to|in|into)\s+(.+?)(?:\s*,?\s+from\s+(-?[\d.]+)\s+(?:to|until)\s+(-?[\d.]+)(?:\s+(?:in steps of|by|step)\s+([\d.]+))?)?$/i.exec(s))) {
    const p = quiet(() => pairOf(m![1], m![2])); if (p && dimEq(p[0].dim, p[1].dim)) { const a = +(m[3] ?? 1), b = +(m[4] ?? (m[3] ? a + 10 : 10)); return go('uconvert', { method: 'table', from: m[1].trim(), to: m[2].trim(), a: String(a), b: String(b), step: m[5] ?? String(b - a <= 40 ? 1 : (b - a) / 20) }, 'Conversion table') }
  }
  // is F = m a dimensionally consistent
  if ((m = /^(?:check|test|see|verify|tell me)?\s*(?:whether|if|that|is|are)?\s*(?:the\s+)?(?:equation\s+|formula\s+|units\s+(?:of|in)\s+)?(.+?=.+?)\s+(?:is\s+|are\s+)?(?:dimensionally\s+(?:consistent|correct|homogeneous|right|valid)|consistent\s+in\s+(?:its\s+)?(?:units|dimensions))(?:\s*,?\s+(?:where|with|when|if)\s+(.+))?$/i.exec(s)) || (m = /^(?:check\s+(?:the\s+)?(?:units|dimensions)\s+of|dimensional\s+analysis\s+of|do\s+(?:the\s+)?units\s+(?:fit|match)\s+in)\s+(.+?=.+?)(?:\s*,?\s+(?:where|with|when|if)\s+(.+))?$/i.exec(s))) {
    const f = m[1].trim(), names = letters(f)
    if (names) { const told = m[2] ? given(m[2]) : null, lines = told?.lines.split('\n') ?? [], o = usual(names); for (const n of names) if (!lines.some(l => new RegExp(`^${n}\\s*[=:]`).test(l)) && o[n]) lines.push(`${n}: ${o[n]}`); return go('ucheck', { f, letters: lines.join('\n') }, 'Check the dimensions') }
  }
  if ((m = /^(?:find\s+|what\s+are\s+)?(?:the\s+)?(?:dimensionless\s+(?:groups?|numbers?)|pi\s+groups?)\s+(?:of|for|from|with)\s+(.+)$/i.exec(s))) { const g = given(m[1]); if (g) return go('ugroups', { letters: g.lines }, 'Dimensionless groups') }
  if ((m = /^(?:what\s+(?:is|are)\s+)?(?:the\s+)?(?:(?:si|usual|base)\s+)?units?\s+(?:of|for)\s+(?:an?\s+|the\s+)?(.+)$/i.exec(s))) {
    const w = m[1].toLowerCase(), cat = Object.keys(UNITS).find(k => k.toLowerCase() === w) ?? Object.keys(UNITS).find(k => { const u = kindNamed(w); return u && dimEq(u.dim, Object.values(UNITS[k])[0].u.dim) })
    if (cat) return go('ulist', { method: 'units', cat }, `Units of ${cat.toLowerCase()}`)
    if (kindNamed(w)) return go('ulist', { method: 'quantities' }, 'Quantities and their units')
  }
  if ((m = /^(?:write|show|give|put|express|round)?\s*(.+?)\s+(?:in|as|using|with|to)\s+(?:(engineering|scientific)\s+notation|(\d+)\s+significant\s+(?:figures|digits))(?:\s+(?:with|and|to)\s+(\d+)\s+(?:significant\s+)?(?:figures|digits))?$/i.exec(s))) {
    const a = amount(m[1]), x = a && !a.rest.trim() ? `${a.x} ${a.unit}` : new RegExp(`^${N}$`, 'i').test(m[1]) ? m[1].replace(/,/g, '') : null, d = m[3] ?? m[4]
    if (x) return go('udigits', { x, digits: d ?? '' }, 'Digits and notation')
  }
  // solve P = U^2/R for R with P = 1.5 kW and U = 230 V
  if ((m = /^solve\s+(.+?=.+?)(?:\s+for\s+([A-Za-z]\w*))?\s*,?\s+(?:where|with|when|if|given(?:\s+that)?|using)\s+(.+?)(?:\s+in\s+(\S+))?$/i.exec(s))) { const g = given(m[3]); if (g?.units) return go('usolve', { f: m[1].replace(/\s+and\s+(?=[^=]*=)/g, '\n'), letters: g.lines, x: m[2] ?? '', want: m[4] ?? '' }, 'Solve with units') }
  // calculate the force using this mass and acceleration: the values are still to be filled in
  if ((m = /^(?:calculate|find|compute)\s+(?:the\s+)?([a-z ]+?)\s+(?:using|with|from)\s+(?:this|the|my|a|given)?\s*([a-z ]+)$/i.exec(s))) for (const l of LAWS) if (new RegExp(`^(?:${l.want.source})$`, 'i').test(m[1]) && l.needs.every(([, w]) => w.test(m![2].toLowerCase()))) return go('uwork', { f: l.f, letters: l.needs.map(([n, , u]) => `${n} = 1 ${u}`).join('\n') }, 'Fill in the values', false)
  // force with mass 5 kg and acceleration 3 m/s^2
  if ((m = /^(?:(?:calculate|find|compute|get|what\s+is)\s+)?(?:the\s+)?([a-z ]+?)\s+(?:of|with|using|from|for|if|when|given)\s+(.*\d.*)$/i.exec(s))) {
    const want = m[1].toLowerCase().replace(/^the\s+/, ''), t = m[2]
    for (const l of LAWS) if (new RegExp(`^(?:${l.want.source})$`).test(want)) {
      const lines = l.needs.map(([n, w, u]) => { const at = new RegExp(`(?:${w.source})\\s*(?:is|=|of|:)?\\s*(?=${N})`, 'i').exec(t), v = at ? amount(t.slice(at.index + at[0].length)) : null, back = v ? null : new RegExp(`(${N})\\s*([^\\d,]+?)\\s+(?:of\\s+)?(?:${w.source})\\b`, 'i').exec(t), b = back && tryUnit(back[2]) ? { x: back[1], unit: back[2] } : null, q = v ?? b; return q && dimEq(parseUnit(q.unit).dim, parseUnit(u).dim) ? `${n} = ${q.x} ${q.unit}` : null })
      if (lines.every(Boolean)) return go('uwork', { f: l.f, letters: lines.join('\n') }, `${want[0].toUpperCase()}${want.slice(1)} with units`)
    }
  }
  // 1/2 m v^2 with m = 3 kg and v = 4 m/s in kJ
  const work = joined(s.replace(/^(?:calculate|compute|evaluate|find|what\s+is|work\s+out|convert)\s+/i, '')), [f0, g0] = cut(work)
  if (g0) { const w = /^(.*)\s+in\s+(\S+)$/i.exec(g0), u = w && tryUnit(w[2]) ? w : null, g = given(u ? u[1] : g0); if (g?.units && letters(f0)) return /=/.test(f0) ? go('usolve', { f: f0, letters: g.lines, want: u?.[2] ?? '' }, 'Solve with units') : go('uwork', { f: f0, letters: g.lines, want: u?.[2] ?? '' }, 'Calculate with units') }
  // 5 ft + 3 in, 10 kg * 9.8 m/s^2 in kN
  const ends = [...work.matchAll(/\s+(?:in|to|as|into)(?=\s)/gi)].reverse()
  for (const e of ends) { const f = work.slice(0, e.index), to = work.slice(e.index + e[0].length).trim(); if (tryUnit(to) && plainWork(f)) return go('uwork', { f, letters: '', want: to }, 'Calculate with units') }
  if (!stored.some(n => new RegExp(`(?<![A-Za-z])${n}(?![A-Za-z])`).test(work)) && plainWork(work)) return go('uwork', { f: work, letters: '' }, 'Calculate with units')
  return null
}
/** convert 5 miles to km, how many feet are in 3 miles, 25 degrees Celsius in Fahrenheit. */
export function conversion(s0: string): Intent | null {
  let s = s0.trim().replace(/[?.]+$/, ''), m: RegExpExecArray | null
  if ((m = /^how\s+many\s+(.+?)\s+(?:are\s+(?:there\s+)?|is\s+)?(?:in|make)\s+(.+)$/i.exec(s))) s = `${m[2].replace(/^(?:an?|one)\s+/i, '1 ')} to ${m[1]}`
  s = s.replace(/^(?:convert|change|turn|express|what\s+is)\s+/i, '')
  const x = new RegExp(`^(${N}(?:\\s*/\\s*\\d+)?|${N}\\s*[×x*]\\s*10\\s*\\^\\s*-?\\d+)\\s*(.*)$`, 'i').exec(s); if (!x) return null
  for (const e of x[2].matchAll(/\s+(?:to|in|into|as)(?=\s)/gi)) {
    const from = x[2].slice(0, e.index).trim(), to = x[2].slice(e.index + e[0].length).trim(), ok = from && to ? quiet(() => pairOf(from, to)) : null
    if (!ok && [from, to].some(t => /^tons?$/i.test(t)) && [from, to].some(t => tryUnit(t))) throw new MathError('There are three tons: write tonne, short ton or long ton')
    if (ok) return { op: 'convert', value: x[1].replace(/,/g, '').trim(), from, to, say: `Convert ${x[1].trim()} ${from} to ${to}` }
  }
  return null
}
