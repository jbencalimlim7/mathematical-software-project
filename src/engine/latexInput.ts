import { MathError } from './errors'
import { tryUnit } from './units'

const SYMBOLS: Record<string, string> = {
  times: '*', cdot: '*', ast: '*', div: '/', le: '<=', leq: '<=', leqslant: '<=', ge: '>=', geq: '>=', geqslant: '>=', ne: '!=', neq: '!=', lt: '<', gt: '>',
  infty: ' inf ', exponentialE: ' e ', imaginaryI: ' i ', imaginaryJ: ' i ', degree: '°', prime: "'", doubleprime: '"', '%': '%', angle: '∠', colon: ':', land: ' and ',
  wedge: ' and ', lor: ' or ', vee: ' or ', bmod: ' mod ', mod: ' mod ', to: '->', rightarrow: '->', lbrace: '{', rbrace: '}', '{': '{', '}': '}', lbrack: '[', rbrack: ']',
  in: ' in ', relax: '', coloneq: ':=', odot: '.*', lvert: '|', rvert: '|', vert: '|', varphi: ' phi ', vartheta: ' theta ', varepsilon: ' epsilon ',
  quad: ' ', qquad: ' ', ',': ' ', ';': ' ', ':': ' ', '!': '', ' ': ' ', displaystyle: '', textstyle: '', limits: '', nolimits: '', placeholder: '',
}
const NAMES = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'arcsin', 'arccos', 'arctan', 'arcsec', 'arccsc', 'arccot', 'sinh', 'cosh', 'tanh', 'coth', 'arsinh', 'arcosh', 'artanh', 'arcoth', 'arsech', 'arcsch', 'arcsinh', 'arccosh', 'arctanh', 'arccoth', 'arcsech', 'arccsch', 'sech', 'csch', 'ln', 'log', 'exp', 'det', 'gcd', 'lcm', 'max', 'min', 'arg', 'pi', 'theta', 'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'lambda', 'mu', 'nu', 'rho', 'sigma', 'tau', 'phi', 'psi', 'omega', 'Gamma'])

/** The LaTeX of a unit as text: \frac{km}{h} is (km)/(h). */
function unitText(tex: string): string {
  let t = tex
  for (let k = 0; k < 3; k++) t = t.replace(/\\(?:mathrm|operatorname|text|mathit)\s*\*?\s*\{([^{}\\]*)\}/g, '$1')
  t = t.replace(/\^\s*\{\s*\\circ\s*\}|\^\s*\\circ|\\degree/g, '°').replace(/\\(?:mathrm|operatorname|text|mathit)\s*\*?/g, '').replace(/\\_/g, '_').replace(/\\%/g, '%').replace(/\\(?:cdot|times|ast)(?![a-zA-Z])/g, '*').replace(/\\,/g, '*').replace(/\\mu\s*/g, 'µ').replace(/\\Omega/g, 'Ω').replace(/\{\s*\}/g, '')
  for (let k = 0; k < 9 && /\\[dt]?frac/.test(t); k++) t = t.replace(/\\[dt]?frac\s*(?:\{((?:[^{}]|\{[^{}]*\})*)\}|(\w))\s*(?:\{((?:[^{}]|\{[^{}]*\})*)\}|(\w))/, (_, a, b, c, d) => `(${a ?? b})/(${c ?? d})`)
  return t.replace(/\^\s*\{([^{}]*)\}/g, '^($1)').replace(/\\(?:left|right)/g, '').replace(/\\lor(?![a-zA-Z])/g, 'or').replace(/\\land(?![a-zA-Z])/g, 'and').replace(/\\(?=[a-zA-Z])/g, '').replace(/[{}\s]/g, '').replace(/\((1)\)/g, '$1').replace(/\(([A-Za-zµΩ°]+)\)/g, '$1')
}
function tokenize(s: string): string[] {
  return s.match(/\\[a-zA-Z]+|\\.|\s+|[\s\S]/g) ?? []
}

class Tex {
  i = 0
  constructor(readonly t: string[]) {}
  ws() { while (/^\s+$/.test(this.t[this.i] ?? '')) this.i++ }
  peek() { this.ws(); return this.t[this.i] }
  /** Converts tokens until `stop` says so. */
  run(stop: (tok: string) => boolean): string {
    let out = ''
    while (this.i < this.t.length && !stop(this.t[this.i])) out = this.step(out)
    return out
  }
  group(): string {
    const tok = this.peek()
    if (tok === undefined) throw new MathError('Part of the expression is missing', 'syntax')
    if (tok === '{') {
      this.i++
      const s = this.run(x => x === '}')
      this.i++
      return s
    }
    return this.step('')
  }
  filled(what: string): string {
    const s = this.group()
    if (!s.trim()) throw new MathError(`Fill in the empty box in ${what}`, 'syntax')
    return s
  }
  optional(): string | null {
    if (this.peek() !== '[') return null
    this.i++
    const s = this.run(x => x === ']')
    this.i++
    return s
  }
  scripts(): { lo?: string; hi?: string } {
    const r: { lo?: string; hi?: string } = {}
    for (;;) {
      if (this.peek() === '_') { this.i++; r.lo = this.filled('the lower limit') }
      else if (this.peek() === '^') { this.i++; r.hi = this.filled('the upper limit') }
      else if (this.peek() === '\\limits') this.i++
      else return r
    }
  }
  /** One term: up to a + or - (or a relation or comma) at this level. */
  term(): string {
    this.ws()
    let first = true
    const s = this.run(x => { const end = !first && /^([+\-=<>,;)}\]&|]|\\\\|\\end|\\right|\\mright|\\le|\\ge|\\leq|\\geq|\\ne|\\bigm)$/.test(x); if (!/^\s+$/.test(x)) first = false; return end })
    if (!s.trim()) throw new MathError('Fill in the empty box', 'syntax')
    return s
  }
  step(out: string): string {
    const tok = this.t[this.i++]
    if (tok === '{') { const s = this.run(x => x === '}'); this.i++; return out + (s ? `(${s})` : '') }
    if (tok === '^') {
      const s = this.group().trim()
      if (s === '°' || s === "'" || s === '"') return out + s
      if (s === 'T' || s === '\\top') return `${out}^T `
      if (!s) throw new MathError('Fill in the empty exponent', 'syntax')
      return `${out}^(${s})`
    }
    if (tok === '_' && /(?:^|[\d.)\]}+\-*/(,=>:])\s*$|(?:^|[^a-zA-Z])(?:to|in)\s*$/.test(out) || tok === '\\relax' && this.peek() === '{') {
      const raw = this.peek() === '{' ? (this.i++, this.collectRaw()) : this.t[this.i++] ?? ''
      if (/^\s*\d+\s*$/.test(raw)) return `${out.trimEnd()}_${raw.trim()} `
      // What was typed after the unit without leaving the subscript goes on as usual: 5_{km+300_{m}}
      const cut = raw.search(/(?<!\^\{?)[-+=<>,]|\\(?:times|cdot|to|rightarrow|div)(?![a-zA-Z])|\/(?=\d)/)
      if (cut > 0 && !tryUnit(unitText(raw))) { const head = unitText(raw.slice(0, cut)); if (tryUnit(head)) { this.t.splice(this.i, 0, ...tokenize(raw.slice(cut))); return `${out.trimEnd()}_(${head})` } }
      const u = unitText(raw); if (!u) throw new MathError('Write a unit after the underscore, such as 5_km', 'syntax')
      return `${out.trimEnd()}_(${u})`
    }
    if (tok === '_') return `${out}_${this.group().replace(/\W/g, '')} `
    if (tok[0] !== '\\' || tok.length < 2) return out + tok
    const cmd = tok.slice(1)
    switch (cmd) {
      case 'frac': case 'dfrac': case 'tfrac': case 'cfrac': {
        const a = this.filled('the fraction').trim(), b = this.filled('the fraction').trim()
        const d = /^d(?:\^\((\d+)\))?$/.exec(a), dx = /^d\s*([a-zA-Z]|theta)(?:\s*\^\((\d+)\))?$/.exec(b)
        if (d && dx) {
          const f = this.term()
          const at = this.evaluatedAt(dx[1])
          if (at) return `${out} diffat(${f},${dx[1]},${at})`
          return `${out} diff(${f},${dx[1]}${d[1] ? `,${d[1]}` : ''})`
        }
        const w = /(^|[^\d.)\w])(\d+)\s*$/.exec(out)
        if (w && /^\d+$/.test(a) && /^\d+$/.test(b)) return `${out.slice(0, w.index + w[1].length)}mixed(${w[2]},${a},${b})`
        return `${out}((${a})/(${b}))`
      }
      case 'sqrt': {
        const n = this.optional(), x = this.filled('the root')
        return n?.trim() ? `${out} root(${x},${n})` : `${out} sqrt(${x})`
      }
      case 'binom': case 'dbinom': case 'tbinom': return `${out} nCr(${this.filled('the binomial')},${this.filled('the binomial')})`
      case 'overline': case 'bar': {
        const x = this.filled('the overline')
        return /\d*\.\d*$/.test(out) && /^\d+$/.test(x) ? `${out}(${x})` : `${out} conj(${x})`
      }
      case 'left': case 'mleft': case 'bigl': case 'Bigl': {
        const open = this.t[this.i++]
        const s = this.run(x => /^\\(right|mright|bigr|Bigr)$/.test(x))
        this.i++
        const close = this.t[this.i++]
        if (open === '|' || open === '\\vert' || open === '\\lvert') return `${out} abs(${s})`
        if (open === '\\lfloor') return `${out} floor(${s})`
        if (open === '\\lceil') return `${out} ceil(${s})`
        if (open === '\\Vert' || open === '\\lVert') return `${out} norm(${s})`
        if (open === '.' && close === '|') {
          const v = /diff\((.*),([a-zA-Z]|theta)\)\s*$/.exec(s), at = v && this.evaluatedAt(v[2], true)
          if (v && at) return `${out} diffat(${v[1]},${v[2]},${at})`
          return out + s
        }
        const o = open.startsWith('\\') ? open.slice(1) : open, c = (close ?? ')').replace('\\', '')
        return `${out}${o === '.' ? '(' : o}${s}${c === '.' ? ')' : c}`
      }
      case 'lfloor': { const s = this.run(x => x === '\\rfloor'); this.i++; return `${out} floor(${s})` }
      case 'lceil': { const s = this.run(x => x === '\\rceil'); this.i++; return `${out} ceil(${s})` }
      case 'log': {
        const { lo, hi } = this.scripts()
        return `${out} log${lo ? `_(${lo})` : ''}${hi ? `^(${hi})` : ''} `
      }
      case 'sum': case 'prod': {
        const { lo, hi } = this.scripts()
        const m = /^\s*([a-zA-Z])\s*=([\s\S]+)$/.exec(lo ?? '')
        if (!m || !hi) throw new MathError(`Give limits for the ${cmd === 'sum' ? 'sum' : 'product'}, such as k = 1 and n`, 'syntax')
        return `${out} ${cmd}(${this.term()},${m[1]},${m[2]},${hi})`
      }
      case 'int': {
        const { lo, hi } = this.scripts()
        const isD = (x: string) => x === '\\differentialD' || x === 'd' || (x === '\\mathrm' && this.t.slice(this.i + 1, this.i + 4).join('') === '{d}')
        const body = this.run(isD)
        if (this.i >= this.t.length) throw new MathError('End the integral with the variable, such as dx', 'syntax')
        if (this.t[this.i] === '\\mathrm') this.i += 4
        else this.i++
        const v = this.group().trim()
        return `${out} integral(${body.trim() || '1'},${v}${lo !== undefined && hi !== undefined ? `,${lo},${hi}` : ''})`
      }
      case 'lim': {
        const { lo } = this.scripts()
        const m = /^\s*([a-zA-Z])\s*(?:->|to\s)([\s\S]+)$/.exec(lo ?? '')
        if (!m) throw new MathError('Write the limit as x → a', 'syntax')
        const side = /^([\s\S]*?)\^\s*\(?\s*([+-])\s*\)?\s*$/.exec(m[2])
        return `${out} limit(${this.term()},${m[1]},${side ? `${side[1]},${side[2]}1` : m[2]})`
      }
      case 'operatorname': case 'mathrm': case 'text': case 'textrm': case 'mathbf': case 'mathit': case 'boldsymbol': case 'operatorname*': {
        const raw = this.peek() === '{' ? (this.i++, this.collectRaw()) : (this.t[this.i++] ?? '')
        // The editor wraps names again, as in \operatorname{\mathrm{abs}}.
        const name = raw.replace(/\\(?:operatorname|math[a-z]+|text[a-z]*|boldsymbol)(?![a-zA-Z])\*?|[{}]/g, '').trim()
        if (!name) return out
        const map: Record<string, string> = { Re: 're', Im: 'im', tr: 'trace', sgn: 'sign', u: 'heaviside' }
        return `${out} ${map[name] ?? name} `
      }
      case 'placeholder': { if (this.peek() === '[') this.optional(); const s = this.peek() === '{' ? this.group() : ''; if (!s.trim()) throw new MathError('Fill in the empty box', 'syntax'); return out + s }
      case 'begin': {
        const env = this.peek() === '{' ? (this.i++, this.collectRaw()) : ''
        if (env === 'array') this.group()
        const rows: string[][] = [[]]
        for (;;) {
          rows[rows.length - 1].push(this.run(x => x === '&' || x === '\\\\' || x === '\\cr' || x === '\\end'))
          const e = this.t[this.i++]
          if (e === '&') continue
          if (e === '\\\\' || e === '\\cr') { rows.push([]); continue }
          break
        }
        if (this.peek() === '{') { this.i++; this.collectRaw() }
        const full = rows.filter(r => r.some(x => x.trim()))
        if (env === 'cases' || env === 'dcases') return `${out}{${full.map(r => /otherwise|else/.test(r[1] ?? '') || !r[1]?.trim() ? r[0] : `${r[1].replace(/\bif\b/, '')}:${r[0]}`).join(',')}}`
        if (full.some(r => r.some(x => !x.trim()))) throw new MathError('Fill in every entry of the matrix', 'syntax')
        const m = `[${full.map(r => r.join(',')).join(';')}]`
        return env.startsWith('v') ? `${out} det(${m})` : env.startsWith('V') ? `${out} norm(${m})` : out + m
      }
      case 'differentialD': return `${out}d`
      case 'left.': return out
    }
    if (NAMES.has(cmd)) return `${out} ${cmd} `
    if (Object.hasOwn(SYMBOLS, cmd)) return out + SYMBOLS[cmd]
    if (cmd === 'circ') return `${out}°`
    if (cmd === 'mathopen' || cmd === 'mathclose' || cmd === 'big' || cmd === 'bigm') return out
    throw new MathError(`I can't read the LaTeX command \\${cmd}`, 'syntax')
  }
  evaluatedAt(v: string, sure = false): string | null {
    const save = this.i
    if (!sure) {
      if (this.peek() === '\\bigm') this.i++
      if (this.peek() !== '|') { this.i = save; return null }
      this.i++
    }
    if (this.peek() !== '_') { this.i = save; return null }
    this.i++
    const m = /^\s*(\w+)\s*=([\s\S]+)$/.exec(this.group())
    if (m && m[1] === v) return m[2]
    this.i = save
    return null
  }
  collectRaw(): string {
    let s = '', depth = 1
    while (this.i < this.t.length) {
      const x = this.t[this.i++]
      if (x === '{') depth++
      if (x === '}' && --depth === 0) break
      s += x
    }
    return s
  }
}

/** Translates LaTeX to calculator syntax, so that there is only one grammar to maintain. */
export function latexToText(tex: string): string {
  const p = new Tex(tokenize(tex.replace(/\$/g, '')))
  return p.run(() => false).replace(/\s+/g, ' ').trim()
}
/** LaTeX always has a backslash command, or a braced script. */
export const looksLikeLatex = (s: string) => /\\[a-zA-Z%{}|,;:!]|[\^_]\{/.test(s)
