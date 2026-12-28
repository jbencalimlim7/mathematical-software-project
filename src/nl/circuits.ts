import type { Fields } from '../engine/numerical/topics'
import type { CircuitId } from '../engine/numerical/types'
import type { Intent } from './interpret'

const go = (topic: CircuitId, fields: Fields, say: string, run = true): Intent => ({ op: 'numerical', topic, fields, run, say })
const NUM = String.raw`[-−]?\d+(?:\.\d+)?(?:e[-+]?\d+)?`, P = String.raw`(?:[kKMGmunpµμ]|kilo|mega|milli|micro|nano|pico)?\s?`
const UNITS = { V: String.raw`${P}(?:V|volts?)`, I: String.raw`${P}(?:A|amps?|amperes?)`, R: String.raw`${P}(?:Ω|ohms?|Ohms?)`, C: String.raw`${P}(?:F|farads?)`, L: String.raw`${P}(?:H|henr(?:y|ies))`, f: String.raw`${P}(?:Hz|hertz)`, P: String.raw`${P}(?:W|watts?)`, VA: String.raw`${P}VA`, t: String.raw`${P}(?:s|sec|seconds?)|min(?:utes?)?|h|hours?` }
const PRE: Record<string, string> = { kilo: 'k', mega: 'M', milli: 'm', micro: 'µ', nano: 'n', pico: 'p' }
const short = (q: string) => q.trim().replace(/(kilo|mega|milli|micro|nano|pico)\s?/i, (_, w: string) => PRE[w.toLowerCase()]).replace(/volts?$/i, 'V').replace(/(?:amperes?|amps?)$/i, 'A').replace(/ohms?$/i, 'Ω').replace(/farads?$/i, 'F').replace(/henr(?:y|ies)$/i, 'H').replace(/hertz$/i, 'Hz').replace(/watts?$/i, 'W').replace(/\s+/g, ' ').replace(/(\d)\s?([kKMGmunpµμ]?)\s?(V|A|Ω|F|H|Hz|W|VA)$/, '$1 $2$3')
/** Takes the first value with the given unit out of a sentence. */
function values(s0: string) {
  let s = s0; const got: Partial<Record<keyof typeof UNITS, string>> = {}
  for (const k of ['VA', 'f', 'R', 'C', 'L', 'P', 'V', 'I'] as const) { const m = new RegExp(String.raw`(?<![\w.])(${NUM}\s?(?:${UNITS[k]}))(?![\w²])`).exec(s); if (m) { got[k] = short(m[1]); s = `${s.slice(0, m.index)} ${s.slice(m.index + m[1].length)}` } }
  return { got, rest: s.replace(/\s+/g, ' ').trim() }
}
/** Requests about electric circuits. */
export function circuits(s0: string): Intent | null {
  const s = s0.trim().replace(/[?!.]+$/, '').replace(/^(?:(?:please|find|calculate|compute|determine|show|draw|plot|what\s+is|what's|what\s+are|get|do|give\s+me|simulate|open|solve|analy[sz]e)\s+)*(?:(?:the|an?)\s+)?/i, '').trim(); let m: RegExpExecArray | null
  // Pages by name
  if (/^(?:electric(?:al)?|electronic)\s+(?:engineering|circuits?|networks?)$|^circuit(?:\s+(?:solver|simulator|analysis|simulation))?$|^(?:nodal|mesh|loop)\s+(?:analysis|currents?)$|^kirchhoff'?s?(?:\s+(?:laws?|current\s+law|voltage\s+law|rules?))?$|^node\s+voltages?$/i.test(s)) return go('circuit', { method: /nodal|node|current\s+law/i.test(s) ? 'nodal' : /mesh|loop|voltage\s+law/i.test(s) ? 'loops' : 'dc' }, 'Electric circuit', false)
  // A circuit typed as parts, with ; or new lines between them
  if ((m = /^(?:(nodal\s+analysis|mesh\s+analysis|loop\s+currents?|node\s+voltages?|superposition|thevenin(?:\s+equivalent)?|transient|frequency\s+response|circuit)\s*(?:of|for|with|in)?\s*(?:the\s+)?(?:circuit)?\s*:?\s*)?([RLCVIDQMSTEGFHO]\w*\s+\w+\s+\w+[^;\n]*(?:[;\n]\s*[RLCVIDQMSTEGFHO]\w*\s+\w+\s+\w+[^;\n]*)+)$/i.exec(s))) { const w = (m[1] ?? '').toLowerCase(), lines = m[2].split(/\s*[;\n]\s*/).join('\n'); return /thevenin/.test(w) ? go('thevenin', { method: 'thevenin', lines, ports: '', load: '' }, 'The Thevenin equivalent') : go('circuit', { method: /nod/.test(w) ? 'nodal' : /mesh|loop/.test(w) ? 'loops' : /super/.test(w) ? 'each' : /trans/.test(w) ? 'time' : /freq/.test(w) ? 'sweep' : 'dc', lines, out: '', T: '' }, 'The circuit') }
  if (/^(?:thevenin|norton)(?:'s)?(?:\s+(?:and\s+(?:thevenin|norton)|equivalent(?:\s+circuit)?|theorem|resistance|voltage|current))*(?:\s+(?:of|for)\s+(?:the|a|this)\s+circuit)?$|^maximum\s+power\s+transfer(?:\s+theorem)?$/i.test(s)) return go('thevenin', { method: 'thevenin' }, 'Thevenin and Norton', false)
  if (/^source\s+transformations?$/i.test(s)) return go('thevenin', { method: 'swap' }, 'Source transformation', false)
  if (/^superposition(?:\s+(?:theorem|principle))?$/i.test(s)) return go('circuit', { method: 'each' }, 'Superposition', false)
  if (/^ohm'?s?\s+law$/i.test(s)) return go('ohm', { method: 'two' }, 'Ohm’s law', false)
  if (/^(?:voltage|potential)\s+divider$/i.test(s)) return go('combine', { method: 'divider' }, 'Voltage divider', false)
  if (/^current\s+divider$/i.test(s)) return go('combine', { method: 'share' }, 'Current divider', false)
  if (/^(?:delta|star|wye|y)[\s–-]+(?:to[\s-]+)?(?:delta|star|wye|y)(?:\s+(?:transformation|conversion))?$/i.test(s)) return go('combine', { method: 'star', from: /^delta/i.test(s) ? 'delta' : 'star' }, 'Star and delta', false)
  if (/^(?:three|3)[\s-]+phase(?:\s+(?:power|circuits?|systems?|loads?))?$/i.test(s)) return go('phases', { method: 'even' }, 'Three phases', false)
  if (/^symmetrical\s+components$/i.test(s)) return go('phases', { method: 'parts' }, 'Symmetrical components', false)
  if (/^(?:two[\s-]+ports?(?:\s+(?:networks?|parameters?))?|(?:abcd|[zyhs])[\s-]+(?:parameters|matrix\s+of\s+a\s+two[\s-]+port))$/i.test(s)) return go('twoport', { method: 'convert' }, 'Two-ports', false)
  if (/^(?:ideal\s+)?transformers?$|^transformer\s+(?:regulation|efficiency|tests?|equivalent\s+circuit)$/i.test(s)) return go('transformer', { method: /reg|eff/i.test(s) ? 'real' : /test|equiv/i.test(s) ? 'tests' : 'ideal' }, 'Transformers', false)
  if (/^(?:power\s+factor(?:\s+correction)?|power\s+triangle|ac\s+power|(?:reactive|apparent)\s+power)$/i.test(s)) return go('acpower', { method: /corr/i.test(s) ? 'correct' : 'triangle' }, 'Alternating current power', false)
  if (/^(?:total\s+harmonic\s+distortion|thd|harmonic\s+(?:analysis|distortion)|harmonics)$/i.test(s)) return go('harmonics', { method: 'list' }, 'Harmonics', false)
  if (/^(?:(?:rc|rl|rlc|lc)\s+circuits?|transient\s+(?:analysis|response)|(?:charging|discharging)\s+(?:a|of\s+a|the)?\s*capacitor)$/i.test(s)) return go('transient', { method: /rlc|lc/i.test(s) ? 'series' : /^rl/i.test(s) ? 'rl' : 'rc', ...(/^disch/i.test(s) && { V: '0 V', x0: '10 V' }) }, 'Switching on and off', false)
  if (/^(?:resonant\s+circuits?|(?:series|parallel)\s+resonance)$/i.test(s)) return go('resonance', { method: /^par/i.test(s) ? 'parallel' : 'series' }, 'Resonance', false)
  if ((m = /^(diodes?|zener(?:\s+(?:diodes?|regulator))?|bjt(?:\s+(?:bias(?:ing)?|operating\s+point|q[\s-]point))?|mosfet(?:\s+(?:bias(?:ing)?|operating\s+point))?|transistors?(?:\s+(?:bias(?:ing)?|operating\s+point))?)(?:\s+circuits?)?$/i.exec(s))) return go('device', { method: /^dio/i.test(s) ? 'diode' : /^zen/i.test(s) ? 'zener' : /^mos/i.test(s) ? 'mosfet' : 'bjt' }, 'Diodes and transistors', false)
  if ((m = /^(?:(inverting|non[\s-]?inverting|summing|differen(?:ce|tial)|integrat(?:or|ing)|differentiat(?:or|ing))\s+)?(?:op[\s-]?amps?|operational\s+amplifiers?|amplifiers?)(?:\s+circuits?)?$/i.exec(s))) { const w = (m[1] ?? '').toLowerCase(); return go('amplifier', { method: 'opamp', kind: /^non/.test(w) ? 'non' : /^sum/.test(w) ? 'sum' : /^differen[ct]e?/.test(w) && !/^differentiat/.test(w) ? 'diff' : /^int/.test(w) ? 'int' : /^differentiat/.test(w) ? 'der' : 'inv' }, 'Operational amplifier', false) }
  if ((m = /^common[\s-]+(emitter|source|collector)(?:\s+(?:amplifier|stage))?$|^(emitter)\s+follower$/i.exec(s))) return go('amplifier', { method: m[2] || /coll/i.test(m[1]) ? 'cc' : /sou/i.test(m[1]) ? 'cs' : 'ce' }, 'Amplifier with a transistor', false)

  // Color code
  if ((m = /^(?:resistor\s+)?colou?r\s+(?:code|bands?)(?:\s+(?:of|for)\s+(?:an?\s+)?(.+?)(?:\s+resistors?)?)?$/i.exec(s))) return go('ohm', { method: 'bands', ...(m[1] && { code: m[1] }) }, 'The color code', !!m[1])
  if ((m = /^(?:value\s+of\s+(?:the\s+|an?\s+)?)?(?:resistor\s+(?:with\s+)?)?((?:(?:black|brown|red|orange|yellow|green|blue|violet|purple|gr[ae]y|white|gold|silver)[\s,-]*){3,6})(?:\s*(?:resistor|bands?))?$/i.exec(s))) return go('ohm', { method: 'bands', code: m[1].trim() }, 'The value of the resistor')

  // Groups: 100 ohm parallel to 200 ohm, 30 + 100 mH + 50 uF at 50 Hz
  const freq = new RegExp(String.raw`\s*,?\s*(?:at|for|with|and|,)\s+(?:a\s+frequency\s+of\s+|f\s*=\s*)?(${NUM}\s?(?:${UNITS.f}|rad\/s))$`).exec(s), core = freq ? s.slice(0, freq.index) : s, f = freq ? (/rad/.test(freq[1]) ? freq[1] : short(freq[1])) : ''
  if ((m = /^(?:(?:total|equivalent|complex)\s+)?(impedance|admittance|reactance)(?:\s+(?:of|for)\s+(?:the\s+|an?\s+)?(.+))?$/i.exec(core))) {
    if (!m[2]) return go('phasor', { method: 'impedance' }, 'Impedance', false)
    const side = /\bparallel\b|\|\||\/\//i.test(m[2]), q = m[2].replace(/\s+(?:capacitor|resistor|inductor|coil)s?\b/gi, '').replace(/\s+in\s+(?:series|parallel)$/i, '').replace(/^(.*?)\s+in\s+parallel\s+with\s+/i, '$1 || ').replace(/\s+(?:in\s+)?parallel\s+(?:to|with)\s+/gi, ' || ').replace(/\s+in\s+series\s+with\s+/gi, ' + ').replace(/\s*(?:,\s*and|,|\band\b)\s*/g, side ? ' || ' : ' + ')
    if (/\d/.test(q) && (/[FHΩ]|ohm|farad|henr/i.test(q) || f)) return go('phasor', { method: 'impedance', group: tidy(q), V: '', ...(f && { f }) }, `The impedance${f ? ` at ${f}` : ' at 50 Hz'}`)
  }
  const kinds = String.raw`(?:resistors?|resistances?|capacitors?|capacitances?|inductors?|inductances?|coils?)`, one = String.raw`${NUM}\s?(?:${UNITS.R}|${UNITS.C}|${UNITS.L}|[kKM](?![\w]))`
  if ((m = new RegExp(String.raw`^(?:(?:total|equivalent|combined)\s+)?(?:(?:resistance|capacitance|inductance)\s+(?:of|for)\s+)?(?:(?:the\s+)?${kinds}\s+(?:of\s+)?)?((?:${one})(?:\s*(?:,\s*and\s+|,\s*|\band\s+|\bin\s+parallel\s+with\s+|\bparallel\s+(?:to|with)\s+|\bin\s+series\s+with\s+|\|\||\/\/|\+)\s*(?:an?\s+)?(?:${one}))+)(?:\s+${kinds})?(?:\s+(?:connected\s+)?in\s+(series|parallel))?$`).exec(core)) && (m[2] || /parallel|series|\|\||\/\//i.test(m[1]))) {
    const side = m[2] === 'parallel', q = m[1].replace(/\s+(?:in\s+)?parallel\s+(?:to|with)\s+/g, ' || ').replace(/\s+in\s+series\s+with\s+/g, ' + ').replace(/\s*(?:,\s*and\s+|,|\band\s+)\s*(?:an?\s+)?/g, side ? ' || ' : ' + '), c = /F\b|farad/.test(q), l = /H\b|henr/.test(q), r = /Ω|ohm/i.test(q)
    if (Number(c) + Number(l) + Number(r) < 2) return go('combine', { method: c ? 'caps' : l ? 'coils' : 'net', group: tidy(q), V: '' }, 'The value of the group')
    return go('phasor', { method: 'impedance', group: tidy(q), V: '', ...(f && { f }) }, 'The impedance of the group')
  }

  // Two values and a wanted one
  const { got, rest } = values(s), n = Object.keys(got).length, low = rest.toLowerCase()
  if (/^(?:(?:series\s+|parallel\s+)?resonan(?:ce|t)(?:\s+frequency)?|bandwidth|quality\s+factor|q\s+factor)\b/.test(low) && got.L && got.C) return go('resonance', { method: /parallel/.test(low) ? 'parallel' : 'series', L: got.L, C: got.C, R: got.R ?? '10 Ω', V: '' }, 'The resonance frequency')
  if (/^(?:capacit(?:or|ance)|induct(?:or|ance)|coil)\b.*\bresona/.test(low) && got.f && (got.L || got.C)) return go('resonance', { method: 'find', L: got.L ?? '', C: got.C ?? '', f: got.f }, 'The part for this resonance')
  if (/^(?:cut[\s-]?off|corner|-?\s?3\s?db)(?:\s+frequency)?\b|^r[cl]\s+(?:low|high)[\s-]?pass(?:\s+filter)?\b|^(?:low|high)[\s-]?pass(?:\s+filter)?\b/.test(low) && (got.R && (got.C || got.L) || got.f && (got.R || got.C || got.L))) return go('resonance', { method: 'filter', kind: `r${got.L ? 'l' : 'c'}${/high/.test(low) ? 'h' : 'l'}`, R: got.R ?? '', L: got.L ?? '', C: got.C ?? '', f: got.R && (got.C || got.L) ? '' : got.f ?? '' }, 'The filter')
  if (/^(?:r[cl]\s+)?time\s+constant\b/.test(low) && got.R && (got.C || got.L)) return go('transient', { method: got.C ? 'rc' : 'rl', R: got.R, C: got.C ?? '', L: got.L ?? '', V: got.V ?? '10 V', x0: '' }, 'The time constant')
  if (/^(charg|discharg)(?:ing|e)?\b/.test(low) && got.R && got.C) { const off = /^dis/.test(low); return go('transient', { method: 'rc', R: got.R, C: got.C, V: off ? '0 V' : got.V ?? '10 V', x0: off ? got.V ?? '10 V' : '', goal: '' }, off ? 'Discharging the capacitor' : 'Charging the capacitor') }
  if (/^(?:step\s+response\s+of\s+(?:an?\s+)?)?(?:series\s+|parallel\s+)?rlc\b/.test(low) && got.R && got.L && got.C) return /parallel/.test(low) ? go('transient', { method: 'parallel', R: got.R, L: got.L, C: got.C, I: got.I ?? '1 A' }, 'The RLC circuit') : go('transient', { method: 'series', R: got.R, L: got.L, C: got.C, V: got.V ?? '10 V' }, 'The RLC circuit')
  if ((m = /\b(?:power\s+factor|pf)\s*(?:of|=|is)?\s*(0?\.\d+)(?:\s*(?:to|,)\s*(0?\.\d+))?/.exec(low))) {
    if (m[2] && (got.P || got.V)) return go('acpower', { method: 'correct', P: got.P ?? '10 kW', pf: m[1], pf2: m[2], V: got.V ?? '230 V', f: got.f ?? '50 Hz' }, 'The capacitor for this power factor')
    if (got.P || got.VA) return go('acpower', { method: 'triangle', P: got.P ?? '', S: got.VA ?? '', Q: '', pf: m[1], V: got.V ?? '', I: '', side: /lead/.test(low) ? 'lead' : 'lag' }, 'The power triangle')
  }
  if ((m = new RegExp(String.raw`^(?:rms|effective)(?:\s+(?:value|voltage))?\s+(?:of|for)\s+(?:an?\s+|the\s+)?(?:(sine|square|triangle|triangular|sawtooth)(?:\s+wave)?\s+)?(?:(?:of|with)\s+)?(?:(?:peak|amplitude)(?:\s+(?:value|voltage))?\s+(?:of\s+)?)?(${NUM}\s?${UNITS.V})(?:\s+(?:peak|amplitude))?(?:\s+(sine|square|triangle|triangular|sawtooth)(?:\s+wave)?)?$`, 'i').exec(s))) { const w = (m[1] ?? m[3] ?? 'sine').toLowerCase(); return go('phasor', { method: 'wave', shape: /^tri/.test(w) ? 'triangle' : /^saw/.test(w) ? 'saw' : w, A: short(m[2]) }, 'The effective value') }
  if ((m = /^(?:voltage\s+divider|potential\s+divider)\b/.exec(low))) { const all = [...s.matchAll(new RegExp(String.raw`(?<![\w.])${NUM}\s?(?:${UNITS.R}|k(?!\w))`, 'g'))].map(q => short(q[0])); return got.V && all.length > 1 ? go('combine', { method: 'divider', V: got.V, R1: all[0], R2: all[1], RL: all[2] ?? '' }, 'The voltage divider') : null }
  if (n === 2 && (m = /^(current|voltage|resistance|power)\s*(?:(?:through|across|in|of|for|used\s+by|drawn\s+by|at|with|from|when)\b.*)?$/.exec(low)) && /^(?:current|voltage|resistance|power)?[\s,;]*(?:(?:through|across|in|of|for|used|drawn|by|at|with|from|when|and|an?|the|resistors?|resistance|voltage|current|power|is|are|if|=|[vipr])[\s,;=]*)*$/.test(low)) { const two = (['V', 'I', 'R', 'P'] as const).filter(k => got[k]); if (two.length === 2) return go('ohm', { method: 'two', V: '', I: '', R: '', P: '', ...Object.fromEntries(two.map(k => [k, got[k]!])) }, `The ${m[1]}`) }
  return null
}
const tidy = (q: string) => q.split(/(\s*(?:\|\||\/\/|\+|\(|\))\s*)/).map(x => (/\d/.test(x) ? short(x) : x.trim() ? ` ${x.trim()} ` : '')).join('').replace(/\s+/g, ' ').trim()
