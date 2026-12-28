import { type Expr, freeSyms } from '../ast'
import { compileReal } from '../compile'
import { MathError } from '../errors'
import { readInput, resolve, type Scope } from '../evaluate'
import { blank, quiet, type Reader, split, tex, text } from '../numerical/read'
import type { Rhs } from '../numerical/steppers'
import { linear, type NumAnswer, type Series } from '../numerical/types'
import { toLatex } from '../print'
import { simplify } from '../simplify'
import { table } from '../integers/read'
import { above, column, fact, line, pick, say, track } from './change'

/** A model of the user's own: equations for how each quantity changes, letters with values, and data to compare with. */
export const OWNS = [
  pick('rates', 'Change all the time', "Each line says how fast a quantity changes, such as x' = a x - b x y. The letter t is the time."),
  pick('steps', 'Change in steps', 'Each line gives the next value, such as x(n+1) = r x (1 - x). The letter n counts the steps.'),
]
const NAME = "[A-Za-z][A-Za-z0-9]*(?:_\\w+)?"
/** Reads a = 1, b = 2 as names with values. */
export function readValues(src: string, r: Reader, what: string): [string, number][] {
  return src.split(/[,;\n]/).map(t => t.trim()).filter(Boolean).map(t => {
    const m = new RegExp(`^(${NAME})\\s*(?:\\(0\\))?\\s*=\\s*(.+)$`).exec(t)
    if (!m) throw new MathError(`"${t}" could not be read. Write ${what} as a = 1, b = 2.`, 'syntax')
    return [m[1], r.constant(readInput(m[2], r.scope), m[1])]
  })
}
export interface Own { vars: string[]; e: Expr[]; f: Rhs; latex: string }
/** Reads the equations. The parameters keep their place, so that the same functions work for every value of them. */
export function readOwn(src: string, params: string[], r: Reader, steps: boolean): { vars: string[]; latex: string; with: (p: number[]) => Rhs } {
  const lines = src.split(/\n|;/).map(l => l.trim()).filter(Boolean), clock = steps ? 'n' : 't'
  if (!lines.length) throw new MathError(steps ? 'Enter at least one rule, such as x(n+1) = r x (1 - x)' : "Enter at least one equation, such as x' = r x (1 - x/K)", 'syntax')
  if (lines.length > 12) throw new MathError('Use at most 12 equations', 'limit')
  const parts = lines.map(l => {
    const m = (steps ? new RegExp(`^(?:next\\s+)?(${NAME})\\s*(?:'|\\(\\s*n\\s*\\+\\s*1\\s*\\)|_\\{?n\\s*\\+\\s*1\\}?)?\\s*=\\s*(.+)$`) : new RegExp(`^(?:(${NAME})\\s*'|d(${NAME})\\s*/\\s*dt)\\s*=\\s*(.+)$`)).exec(l.replace(/[′’]/g, "'"))
    if (!m) throw new MathError(`"${l}" could not be read. Write ${steps ? 'x(n+1) = …' : "x' = …"}, with one quantity on each line.`, 'syntax')
    return { x: m[1] ?? m[2], rule: m[m.length - 1] }
  }), vars = parts.map(p => p.x)
  const twice = vars.find((v, i) => vars.indexOf(v) !== i), both = vars.find(v => params.includes(v))
  if (twice) throw new MathError(`${twice} has two equations`)
  if (both) throw new MathError(`${both} changes with time, so it needs a start value and not a fixed value`)
  if (vars.includes(clock)) throw new MathError(`The letter ${clock} stands for ${steps ? 'the step' : 'the time'}, so it cannot be a quantity`)
  // Known names keep their meaning here, even when one is stored under another value
  const bound = [clock, ...vars, ...params], own: Scope = { ...r.scope, vars: { ...r.scope.vars, ...Object.fromEntries(bound.map(v => [v, '1'])) }, settings: { ...r.scope.settings, angle: 'rad' } }
  const e = parts.map(p => {
    const rule = steps ? vars.reduce((s, v) => s.replace(new RegExp(`(?<![A-Za-z0-9_])${v}\\s*(?:\\(\\s*n\\s*\\)|_\\{?n\\}?)`, 'g'), v), p.rule) : p.rule, raw = readInput(rule, own), q = simplify(resolve(raw, own, bound)), left = [...freeSyms(q)].filter(v => !bound.includes(v))
    if (left.length) throw new MathError(`${left.join(', ')} ${left.length > 1 ? 'have' : 'has'} no value. Add it to the letters with a value, such as ${left[0]} = 1.`)
    if (q.k === 'rel' || q.k === 'list' || q.k === 'mat') throw new MathError(`The right side of ${p.x} must be one formula`, 'type')
    return { raw, f: compileReal(q, bound) }
  })
  return { vars, latex: `\\begin{cases}${parts.map((p, i) => `${steps ? `${p.x}_{n+1}` : `${p.x}'`}=${toLatex(e[i].raw)}`).join('\\\\')}\\end{cases}`, with: p => (t, u) => e.map(q => q.f(t, ...u, ...p)) }
}
/** Data with a heading: the time first, then the measured quantities. Empty places are allowed. */
export function readData(src: string, vars: string[], r: Reader): { t: number[]; at: { v: number; y: number[] }[] } | null {
  const rows = src.split('\n').map(l => l.trim()).filter(Boolean)
  if (!rows.length) return null
  const cut = (l: string) => (/[,;\t]/.test(l) ? l.split(/[,;\t]/) : l.split(/\s+/)).map(c => c.trim()), head = cut(rows[0]), named = head.slice(1).every(h => vars.includes(h))
  if (!named && !(head.length === 2 && vars.length === 1) && !/^[-\d.]/.test(head[1] ?? '')) throw new MathError(`The first line of the data names the columns, such as t, ${vars.join(', ')}`, 'syntax')
  if (!named && vars.length > 1) throw new MathError(`The first line of the data must name the columns, such as t, ${vars[0]}`, 'syntax')
  const at = named ? head.slice(1).map(h => vars.indexOf(h)) : [0], body = (named ? rows.slice(1) : rows).map(cut)
  if (body.length < 2) throw new MathError('The data needs at least two rows')
  if (body.length > 500) throw new MathError('Use at most 500 rows of data', 'limit')
  const num = (c: string, i: number) => { if (!c) return NaN; const v = Number(c.replace('−', '-')); if (Number.isFinite(v)) return v; const e = quiet(() => r.constant(readInput(c, r.scope), 'the data')); if (e === null) throw new MathError(`"${c}" in row ${i + 1} of the data is not a number`, 'syntax'); return e }
  const all = body.map((q, i) => { if (q.length !== at.length + 1) throw new MathError(`Row ${i + 1} of the data has ${q.length} entries and not ${at.length + 1}`, 'dimension'); return q.map(c => num(c, i)) }).sort((a, b) => a[0] - b[0])
  if (all.some(q => !(q[0] >= 0))) throw new MathError('The times in the data must be 0 or more')
  return { t: all.map(q => q[0]), at: at.map((v, j) => ({ v, y: all.map(q => q[j + 1]) })) }
}
/** Changes the values p until the model lies as near to the data as it can (Levenberg-Marquardt). */
export function tune(miss: (p: number[]) => number[] | null, p0: number[], turns = 60): { p: number[]; cost: number; J: number[][] } | null {
  let p = p0, e = miss(p), damp = 1e-2
  if (!e) return null
  const sq = (v: number[]) => v.reduce((s, x) => s + x * x, 0)
  let cost = sq(e), J: number[][] = []
  for (let turn = 0; turn < turns; turn++) {
    const cols = p.map((v, i) => { const h = 1e-5 * Math.max(1e-3, Math.abs(v)), a = miss(p.map((q, j) => (j === i ? q + h : q))), b = miss(p.map((q, j) => (j === i ? q - h : q))); return a && b ? a.map((x, k) => (x - b[k]) / (2 * h)) : null })
    if (cols.some(c => !c)) return null
    J = e.map((_, k) => cols.map(c => c![k]))
    const H = p.map((_, a) => p.map((_, b) => J.reduce((s, q) => s + q[a] * q[b], 0))), g = p.map((_, a) => -J.reduce((s, q, k) => s + q[a] * e![k], 0))
    let moved = false
    while (damp < 1e12) {
      const s = linear(H.map((q, i) => q.map((v, j) => (i === j ? v * (1 + damp) + 1e-300 : v))), g), q = s && p.map((v, i) => v + s[i]), n = q && miss(q), c = n ? sq(n) : Infinity
      if (q && n && c < cost) { moved = (cost - c) > 1e-12 * cost; p = q; e = n; cost = c; damp = Math.max(damp / 6, 1e-12); break }
      damp *= 5
    }
    if (!moved) break
  }
  return { p, cost, J }
}
export function solveOwn(r: Reader): NumAnswer {
  const steps = r.q.method === 'steps', given = readValues(r.text('par'), r, 'the letters'), names = given.map(q => q[0]), m = readOwn(r.text('eq'), names, r, steps), begin = new Map(readValues(r.text('u0'), r, 'the start values')), extra = [...begin.keys()].find(k => !m.vars.includes(k)), none = m.vars.filter(v => !begin.has(v))
  if (extra) throw new MathError(`${extra} has a start value, but no equation`)
  if (none.length) throw new MathError(`${none.join(', ')} ${none.length > 1 ? 'need' : 'needs'} a start value, such as ${none[0]} = 1`)
  if (new Set(names).size !== names.length) throw new MathError('One of the letters has two values')
  const u0 = m.vars.map(v => begin.get(v)!), T = steps ? r.whole('T', 'the number of steps', 1, 20000) : above(r, 'T', 'the time to show'), out = blank(m.latex), clock = steps ? 'n' : 't', data = readData(r.text('data'), m.vars, r)
  const run = (p: number[], to = T, n = 300, tol = 1e-9) => {
    const f = m.with(p)
    if (!steps) return track(f, u0, to, n, 0, tol)
    const t = [0], u = [u0]
    for (let k = 0; k < to; k++) { const v = f(k, u[k]); if (!v.every(x => Number.isFinite(x) && Math.abs(x) < 1e15)) return { t, u, why: 'runs away' }; t.push(k + 1); u.push(v) }
    return { t, u, why: '' }
  }
  let p = given.map(q => q[1])
  const asked = split(r.text('fit'))
  if (asked.length) {
    if (!data) throw new MathError('Enter data first, so that the letters can be found from it')
    const at = asked.map(a => { const i = names.indexOf(a); if (i < 0) throw new MathError(`${a} is not one of the letters with a value`); return i })
    if (new Set(at).size !== at.length) throw new MathError('One letter is named twice')
    const scale = data.at.map(c => { const v = c.y.filter(Number.isFinite), s = Math.max(...v) - Math.min(...v); return s || Math.abs(v[0]) || 1 }), many = data.at.reduce((s, c) => s + c.y.filter(Number.isFinite).length, 0)
    if (many < at.length) throw new MathError(`There are ${at.length} letters to find, but only ${many} measured values`)
    const model = (q: number[]): number[][] | null => {
      const full = p.map((v, i) => { const j = at.indexOf(i); return j < 0 ? v : q[j] }), f = m.with(full)
      if (steps) { const h = run(full, Math.ceil(data.t[data.t.length - 1])); return h.why ? null : data.t.map(t => h.u[Math.round(t)]) }
      const list: number[][] = []
      let t = 0, u = u0
      for (const s of data.t) { if (s > t) { const h = track(f, u, s, 1, t, 1e-8); if (h.why) return null; u = h.u[1]; t = s } list.push(u) }
      return list
    }
    const miss = (q: number[]) => { const h = model(q); return h && data.at.flatMap((c, j) => c.y.flatMap((y, i) => (Number.isFinite(y) ? [(h[i][c.v] - y) / scale[j]] : []))) }
    if (steps && data.t.some(t => !Number.isInteger(t))) throw new MathError('The steps in the data must be whole numbers')
    const best = tune(miss, at.map(i => p[i]))
    if (!best) throw new MathError('The model runs away with these values. Change the values of the letters, so that the search has a better start.')
    const H = best.p.map((_, a) => best.p.map((_, b) => best.J.reduce((s, q) => s + q[a] * q[b], 0))), free = many - at.length, s2 = free > 0 ? best.cost / free : NaN, err = best.p.map((_, i) => { const x = linear(H, best.p.map((_, j) => +(i === j))); return x && x[i] > 0 ? Math.sqrt(x[i] * s2) : NaN })
    p = p.map((v, i) => { const j = at.indexOf(i); return j < 0 ? v : best.p[j] })
    out.tables.push({ ...table('Letters found from the data', ['Letter', 'Before', 'Now', 'Give or take'], at.map((i, j) => [names[i], given[i][1], best.p[j], Number.isFinite(err[j]) ? err[j] : 'not known'])), note: 'The last column is one standard error, from how far the data lies from the curve. A wide range means that the data says little about this letter.' })
    out.facts.push(fact('Average distance from the data', `${say(100 * Math.sqrt(best.cost / many), 3)}% of its range`))
    out.notes.push('The search starts from the values that you typed and finds the best ones nearby.')
  }
  const h = run(p), n = h.t.length - 1, end = h.u[n], vary = r.text('vary')
  if (h.why && n < 1) throw new MathError('The model runs away at once. Check the equations and the start values.')
  if (h.why) out.warnings.push(`It stops at ${clock} = ${say(h.t[n])}, because the numbers grow without bound or are not defined there.`)
  out.answer = m.vars.slice(0, 4).map((v, i) => `${v}(${tex(h.t[n], 5)})\\approx ${tex(end[i], 6)}`).join(',\\quad '); out.store = m.vars.length > 1 ? `[${end.map(v => text(v, 12).replace(/e(.*)/, '*10^($1)')).join('; ')}]` : `approx(${text(end[0], 15).replace(/e(.*)/, '*10^($1)')})`
  if (asked.length) out.answer = asked.map(a => `${a}\\approx ${tex(p[names.indexOf(a)], 6)}`).join(',\\quad ')
  // Does it come to rest, or repeat?
  const calm = (() => {
    if (h.why) return ''
    if (steps) { const last = h.u.slice(-65); for (const k of [1, 2, 3, 4, 5, 6, 7, 8, 12, 16, 32]) if (last.length > 2 * k && last.slice(k).every((u, i) => u.every((x, j) => Math.abs(x - last[i][j]) <= 1e-6 * (1 + Math.abs(x))))) return k === 1 ? 'It has settled, and the last steps are equal.' : `It repeats every ${k} steps at the end.`; return 'It has not settled within these steps.' }
    const d = m.with(p)(T, end)
    return d.every((v, i) => Math.abs(v) * T < 1e-3 * Math.max(...h.u.map(u => Math.abs(u[i])), 1e-9)) ? 'It has settled, and almost nothing changes any more at the end.' : 'It is still changing at the end.'
  })()
  out.say = `${asked.length ? `With the values found from the data, ` : ''}${m.vars.map((v, i) => `${v} is ${say(end[i])}`).slice(0, 4).join(', ')} at ${clock} = ${say(h.t[n])}. ${calm}`.replace(/^with/, 'With').trim()
  m.vars.forEach((v, i) => { if (i > 5) return; const c = h.u.map(u => u[i]), hi = Math.max(...c), k = c.indexOf(hi); if (k && k < n) out.facts.push(fact(`Highest ${v}`, `${say(hi)} at ${clock} = ${say(h.t[k])}`)) })
  const dots = data?.at.map((c): Series => ({ name: `${m.vars[c.v]} measured`, points: data.t.map((t, i) => [t, c.y[i]] as [number, number]).filter(q => Number.isFinite(q[1])), look: 'main', hue: c.v % 8, dots: true, line: false })) ?? []
  const shown = m.vars.slice(0, 8), axis = steps ? 'Step n' : 'Time t'
  out.plots.push({ title: 'The model over time', xLabel: axis, series: [...shown.map((v, i) => ({ ...line(v, column(h, i), i), dots: steps && T <= 60 })), ...dots] })
  if (vary) {
    const q = new RegExp(`^(${NAME})\\s*=\\s*(.+)$`).exec(vary), j = q ? names.indexOf(q[1]) : -1, w = r.text('watch') ? m.vars.indexOf(r.text('watch')) : 0
    if (!q || j < 0) throw new MathError(`Write the comparison as ${names[0] ?? 'a'} = 0.1, 0.2, 0.3, with one of the letters that have a value`, 'syntax')
    if (w < 0) throw new MathError(`${r.text('watch')} is not one of the quantities ${m.vars.join(', ')}`)
    const list = split(q[2]).map(t => r.constant(readInput(t, r.scope), q[1]))
    if (list.length > 8) throw new MathError('Compare at most 8 values', 'limit')
    const all = list.map(v => ({ v, h: run(p.map((x, i) => (i === j ? v : x))) }))
    out.plots.push({ title: `${m.vars[w]} for different values of ${q[1]}`, xLabel: axis, yLabel: m.vars[w], series: all.map((a, i) => line(`${q[1]} = ${say(a.v)}`, column(a.h, w), i)) })
    out.tables.push(table(`Different values of ${q[1]}`, [q[1], ...m.vars.map(v => `${v} at the end`), `Highest ${m.vars[w]}`], all.map(a => [a.v, ...(a.h.why ? m.vars.map(() => 'runs away') : a.h.u[a.h.u.length - 1]), Math.max(...a.h.u.map(u => u[w]))])))
  }
  if (m.vars.length === 2) out.plots.push({ title: 'One against the other', xLabel: m.vars[0], yLabel: m.vars[1], series: [{ ...line('Path', h.u.map(u => [u[0], u[1]]), 0), ...(steps && { line: false, dots: true }) }, { name: 'Start', points: [[u0[0], u0[1]]], look: 'main', hue: 1, dots: true, line: false }] })
  if (names.length && !h.why && names.length <= 12) {
    const effect = p.map((v, j) => { if (!v) return null; const a = run(p.map((x, i) => (i === j ? v * 1.005 : x)), T, 4), b = run(p.map((x, i) => (i === j ? v * 0.995 : x)), T, 4); return a.why || b.why ? null : m.vars.map((_, i) => (end[i] ? (100 * (a.u[a.u.length - 1][i] - b.u[b.u.length - 1][i])) / end[i] : NaN)) })
    out.tables.push({ ...table('What matters most', ['1% more of', ...m.vars.map(v => `changes ${v} by`)], names.map((k, j) => [k, ...m.vars.map((_, i) => { const v = effect[j]?.[i]; return v === undefined || !Number.isFinite(v) ? '–' : `${say(Math.abs(v) < 1e-6 ? 0 : v, 3)}%` })])), note: 'The change of each quantity at the end when one letter gets 1% larger and the others stay the same.' })
  }
  const k = Math.min(11, n + 1), pickRow = (i: number) => (steps && n <= 60 ? i : Math.round((i * n) / Math.max(1, k - 1)))
  out.tables.push(table('Values', [steps ? 'Step' : 'Time', ...m.vars], Array.from({ length: steps && n <= 60 ? n + 1 : k }, (_, i) => [h.t[pickRow(i)], ...h.u[pickRow(i)]])))
  return out
}
