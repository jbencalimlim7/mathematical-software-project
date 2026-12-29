import type { CasAnswer } from '../engine/cas'
import type { Result } from '../engine/evaluate'
import type { OpResult } from '../engine/linalg/index'
import type { NumAnswer, Table } from '../engine/numerical/types'
import type { Run } from '../engine/program'
import { type Inline, markup } from './markup'
import type { Part } from './types'

/** Signs outside of plain text, with what LaTeX calls them. */
const SIGNS: Record<string, string> = {
  α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'varepsilon', ζ: 'zeta', η: 'eta', θ: 'theta', ι: 'iota', κ: 'kappa', λ: 'lambda', μ: 'mu', µ: 'mu', ν: 'nu', ξ: 'xi', π: 'pi', ρ: 'rho', σ: 'sigma', τ: 'tau', υ: 'upsilon', φ: 'varphi', ϕ: 'phi', χ: 'chi', ψ: 'psi', ω: 'omega',
  Γ: 'Gamma', Δ: 'Delta', Θ: 'Theta', Λ: 'Lambda', Ξ: 'Xi', Π: 'Pi', Σ: 'Sigma', Φ: 'Phi', Ψ: 'Psi', Ω: 'Omega', '≤': 'le', '≥': 'ge', '≠': 'ne', '≈': 'approx', '≡': 'equiv', '∞': 'infty', '√': 'surd', '∂': 'partial', '∇': 'nabla', '→': 'to', '←': 'leftarrow', '↔': 'leftrightarrow', '↑': 'uparrow', '↓': 'downarrow', '⇒': 'Rightarrow', '⇔': 'Leftrightarrow',
  '∈': 'in', '∉': 'notin', '∑': 'sum', '∏': 'prod', '∫': 'int', '∧': 'wedge', '∨': 'vee', '∅': 'emptyset', '∪': 'cup', '∩': 'cap', '⊂': 'subset', '⊆': 'subseteq', '⊕': 'oplus', '⊗': 'otimes', '∠': 'angle', '∀': 'forall', '∃': 'exists', '¬': 'neg', '×': 'times', '÷': 'div', '±': 'pm', '∓': 'mp', '·': 'cdot', '⋅': 'cdot', '′': 'prime', '∥': 'parallel', '⊥': 'perp', '△': 'triangle', '∝': 'propto', '⟨': 'langle', '⟩': 'rangle', '∘': 'circ', '⌊': 'lfloor', '⌋': 'rfloor', '⌈': 'lceil', '⌉': 'rceil', '…': 'ldots', '✓': 'checkmark', ℝ: 'mathbb{R}', ℤ: 'mathbb{Z}', ℚ: 'mathbb{Q}', ℂ: 'mathbb{C}', ℕ: 'mathbb{N}', ℏ: 'hbar', '■': 'blacksquare', '□': 'square', '●': 'bullet',
}
const RAISED = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁽⁾ⁿ', LOWERED = '₀₁₂₃₄₅₆₇₈₉₊₋₍₎', BOTH = '0123456789+-()n'
function sign(c: string): string | null {
  if (SIGNS[c]) return `\\ensuremath{\\${SIGNS[c]}}`
  const u = RAISED.indexOf(c), d = LOWERED.indexOf(c)
  return u >= 0 ? `\\ensuremath{^{${BOTH[u]}}}` : d >= 0 ? `\\ensuremath{_{${BOTH[d]}}}` : c === '−' ? '\\ensuremath{-}' : c === '°' ? '\\ensuremath{^\\circ}' : c === '\u00a0' || c === '\u202f' ? '~' : c === '\u2009' ? '\\,' : null
}
const joined = (t: string) => t.replace(/\\ensuremath\{\^\{([^}]*)\}\}(?:\\ensuremath\{\^\{([^}]*)\}\})+/g, m => `\\ensuremath{^{${[...m.matchAll(/\^\{([^}]*)\}/g)].map(q => q[1]).join('')}}}`).replace(/\\ensuremath\{_\{([^}]*)\}\}(?:\\ensuremath\{_\{([^}]*)\}\})+/g, m => `\\ensuremath{_{${[...m.matchAll(/_\{([^}]*)\}/g)].map(q => q[1]).join('')}}}`)
/** Plain text for LaTeX. */
export const escTex = (t: string) => joined([...t].map(c => sign(c) ?? ({ '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', $: '\\$', '&': '\\&', '#': '\\#', '^': '\\textasciicircum{}', _: '\\_', '~': '\\textasciitilde{}', '%': '\\%', '<': '\\textless{}', '>': '\\textgreater{}', '|': '\\textbar{}', '“': '``', '”': "''", '’': "'", '‘': '`', '–': '--', '—': '---' }[c] ?? c)).join(''))
/** A formula of the app for LaTeX: the same, without commands that only the screen knows. */
export const texTex = (t: string) => joined([...t.replace(/\\relax(?=\{)/g, '').replace(/\\(?:htmlClass|class|cssId)\{[^}]*\}/g, '').replace(/\\degree\b/g, '^\\circ').replace(/\\lt\b/g, '<').replace(/\\gt\b/g, '>').replace(/\\placeholder\{[^}]*\}/g, '\\square ').replace(/\\differentialD\b/g, 'd').replace(/\\exponentialE\b/g, 'e').replace(/\\imaginaryI\b/g, 'i')].map(c => sign(c) ?? ({ '’': "'", '‘': '`', '“': '``', '”': "''", '–': '\\text{--}', '—': '\\text{---}' }[c] ?? c)).join(''))
const cell = (t: string) => (t.startsWith('$') && t.length > 1 ? `$${texTex(t.slice(1))}$` : escTex(t))
const display = (t: string) => `\\[\n${texTex(t)}\n\\]`

/** A number as the page shows it. */
const show = (v: number, d = 9) => { if (!Number.isFinite(v)) return v === Infinity ? '∞' : v === -Infinity ? '−∞' : '–'; const r = Number(v.toPrecision(d)); return (r !== 0 && (Math.abs(r) < 1e-4 || Math.abs(r) >= 1e9) ? r.toExponential().replace('e+', 'e') : String(Object.is(r, -0) ? 0 : r)).replace(/-/g, '−') }
const tablePart = (t: Table): Part => ({ t: 'table', title: t.title, head: t.head, rows: t.rows.map(r => r.map((v, j) => (typeof v === 'number' ? show(v, t.digits[j] || 9) : v))), ...(t.note && { note: t.note }) })

// ------------------------------------------------------- answers as parts
export function partsOfAnswer(a: NumAnswer, full = true): Part[] {
  const out: Part[] = [{ t: 'tex', tex: a.asked }, { t: 'tex', tex: a.answer }, { t: 'text', text: a.say }]
  if (a.error) out.push({ t: 'text', text: `${a.error.kind === 'known' ? 'Error' : 'Estimated error'}: ${a.error.value < 2e-16 ? 'less than 2e−16' : show(a.error.value, 2)}` })
  if (a.proof) out.push({ t: 'text', text: a.proof.text })
  out.push(...a.warnings.map((text): Part => ({ t: 'text', text })))
  const plain = a.facts.filter(f => !f.tex)
  if (plain.length) out.push({ t: 'facts', rows: plain.map(f => [f.name, typeof f.value === 'number' ? show(f.value, f.digits ?? 5) : f.value]) })
  out.push(...a.facts.filter(f => f.tex).map((f): Part => ({ t: 'tex', tex: f.tex!, name: f.name })), ...a.notes.map((text): Part => ({ t: 'text', text })))
  for (const b of a.boards ?? []) out.push({ t: 'table', title: b.title, head: [], rows: b.cells.map(r => r.map(c => c.t)) })
  if (full) out.push(...[...a.tables].reverse().map(tablePart), ...(a.steps ?? []).map(tablePart))
  return out
}
export function partsOfResult(r: Result, steps?: { title: string; latex: string }[]): Part[] {
  const def = r.kind === 'definition' || r.kind === 'relation', flat = (t: string) => t.replace(/\s/g, ''), stored = r.assign && flat(r.input.latex).endsWith(`=${flat(r.main.latex)}`), out: Part[] = [{ t: 'tex', tex: def ? r.main.latex : stored ? r.input.latex : r.input.latex === r.main.latex ? r.main.latex : `${r.input.latex} ${r.status === 'exact' ? '=' : '\\approx'} ${r.main.latex}` }]
  if (r.approx && !def) out.push({ t: 'tex', tex: `\\approx ${r.approx.latex}` })
  return [...out, ...r.notes.map((text): Part => ({ t: 'text', text })), ...stepsOf(steps ?? [])]
}
const stepsOf = (s: { title: string; latex: string }[]): Part[] => (s.length ? [{ t: 'head', text: 'Working' }, ...s.flatMap((q, i): Part[] => [{ t: 'tex', tex: q.latex, name: `${i + 1}. ${q.title}` }])] : [])
export const partsOfCas = (a: CasAnswer): Part[] => [...partsOfResult({ ...a.result, kind: a.result.kind === 'definition' ? 'expression' : a.result.kind, notes: [] }).map((p, i): Part => (i === 0 ? { t: 'tex', tex: `${a.result.input.latex}\\quad\\Longrightarrow\\quad ${a.result.main.latex}` } : p)), ...a.parts.map((p): Part => ({ t: 'tex', tex: p.latex, name: p.label })), ...a.result.notes.map((text): Part => ({ t: 'text', text })), ...(a.check ? [{ t: 'text', text: a.check.text } as Part] : []), ...stepsOf(a.steps)]
export const partsOfMatrix = (r: OpResult): Part[] => [{ t: 'head', text: r.title }, ...r.items.map((i): Part => ({ t: 'tex', tex: i.latex, name: i.label })), ...r.checks.map((c): Part => ({ t: 'text', text: `${c.label}: ${c.detail}` })), ...r.notes.map((text): Part => ({ t: 'text', text })), ...stepsOf(r.steps)]
export const partsOfRun = (r: Run): Part[] => [...(r.out.length ? [{ t: 'code', text: r.out.map(o => o.parts.map(p => ('s' in p ? p.s : p.text)).join(' ')).join('\n') } as Part] : []), ...(r.error ? [{ t: 'text', text: `Line ${r.error.line}: ${r.error.message}` } as Part] : [])]

// ------------------------------------------------------------- writing it
const inlineTex = (l: Inline[]) => l.map(q => (q.t === 'link' ? `\\href{${q.to.replace(/[%#\\{}]/g, c => (c === '\\' ? '' : `\\${c}`))}}{${escTex(q.s)}}` : q.t === 'text' ? escTex(q.s) : q.t === 'bold' ? `\\textbf{${escTex(q.s)}}` : q.t === 'italic' ? `\\emph{${escTex(q.s)}}` : q.t === 'code' ? `\\texttt{${escTex(q.s)}}` : `$${texTex(q.s)}$`)).join('')
export const markupTex = (src: string) => markup(src).map(p => {
  switch (p.k) {
    case 'head': return `\\${['section', 'subsection', 'subsubsection'][p.level - 1]}*{${inlineTex(p.body)}}`
    case 'p': return inlineTex(p.body)
    case 'quote': return `\\begin{quote}\n${inlineTex(p.body)}\n\\end{quote}`
    case 'tex': return display(p.s)
    case 'code': return codeTex(p.s)
    case 'list': { const n = p.ordered ? 'enumerate' : 'itemize'; return `\\begin{${n}}\n${p.items.map(i => `  \\item ${inlineTex(i)}`).join('\n')}\n\\end{${n}}` }
  }
}).join('\n\n')
export const codeTex = (t: string) => `\\begin{verbatim}\n${t.replace(/\\end\{verbatim\}/g, '\\end {verbatim}').replace(/[^\x00-\x7f]/g, c => ({ '−': '-', '≤': '<=', '≥': '>=', '≠': '!=', '≈': '~', 'π': 'pi', '→': '->', '·': '*', '×': 'x', '…': '...', '’': "'", '“': '"', '”': '"' }[c] ?? '?'))}\n\\end{verbatim}`
/** The commands that every written part needs. */
export const PACKAGES = `\\usepackage{iftex}
\\ifpdftex
  \\usepackage[T1]{fontenc}
  \\usepackage[utf8]{inputenc}
\\fi
\\usepackage[margin=25mm]{geometry}
\\usepackage{amsmath,amssymb}
\\usepackage{booktabs,longtable}
\\usepackage{graphicx}
\\usepackage{hyperref}
\\setcounter{MaxMatrixCols}{60}
\\allowdisplaybreaks`
function table(p: Extract<Part, { t: 'table' }>): string {
  const n = Math.max(p.head.length, ...p.rows.map(r => r.length), 1), right = Array.from({ length: n }, (_, j) => p.rows.length > 0 && p.rows.every(r => !r[j] || /^[−-]?[\d.∞]/.test(r[j]))), row = (r: string[]) => `${Array.from({ length: n }, (_, j) => cell(r[j] ?? '')).join(' & ')} \\\\`
  const title = p.title ? `\\paragraph{${escTex(p.title)}}\\mbox{}\n\n` : '', head = p.head.length ? `${row(p.head)}\n\\midrule\n` : ''
  return `${title}\\begin{longtable}{${right.map(r => (r ? 'r' : 'l')).join('')}}\n\\toprule\n${head}${head ? '\\endhead\n' : ''}${p.rows.map(row).join('\n')}\n\\bottomrule\n\\end{longtable}${p.note ? `\n\n${escTex(p.note)}` : ''}`
}
/** Parts as LaTeX. `figure` gives the name of the file of a picture. */
export function partsTex(parts: Part[], figure?: (p: Extract<Part, { t: 'picture' }>) => string | null): string {
  return parts.map(p => {
    switch (p.t) {
      case 'head': return `\\subsubsection*{${escTex(p.text)}}`
      case 'text': return escTex(p.text)
      case 'mark': return markupTex(p.src)
      case 'code': return codeTex(p.text)
      case 'tex': return (p.name ? `${escTex(p.name)}\n` : '') + display(p.tex)
      case 'facts': return table({ t: 'table', head: [], rows: p.rows.map(q => q.map(c => (c.startsWith('$') ? c : c.replace(/\s*\n\s*/g, '; ')))) })
      case 'table': return table(p)
      case 'picture': { const f = figure?.(p); return f ? `\\begin{figure}[htbp]\n  \\centering\n  \\includegraphics[width=0.8\\linewidth]{${f}}\n  \\caption{${escTex(p.title)}${p.note ? `. ${escTex(p.note)}` : ''}}\n\\end{figure}` : `% Picture: ${p.title.replace(/\n/g, ' ')}. Save it as PDF from the app and put it here with \\includegraphics.` }
    }
  }).filter(Boolean).join('\n\n')
}
/** A whole document. */
export const documentTex = (title: string, by: string, date: string, body: string) => `% Written by UltraMath. It works with pdfLaTeX, XeLaTeX and LuaLaTeX.
\\documentclass[11pt]{article}
${PACKAGES}
\\title{${escTex(title)}}
\\author{${escTex(by)}}
\\date{${escTex(date)}}
\\begin{document}
\\maketitle

${body}

\\end{document}
`
