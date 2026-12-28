import { FUNCTIONS, texOf } from './functions'
import { tryUnit, unitTex } from './units'
import { sMul, splitCoef } from './simplify'
import type { Dec } from './numeric'
import { type Expr, type Of, ONE, isConst, isFn, isInt, isNum, isOne, num } from './ast'
import { Q, Q1, bgcd } from './rational'

const SYM_TEX: Record<string, string> = { pi: '\\pi', phi: '\\varphi', inf: '\\infty', eulergamma: '\\gamma_{E}', catalan: 'G', apery: '\\zeta(3)', theta: '\\theta', phi_a: '\\varphi' }
export function symTex(n: string): string {
  if (SYM_TEX[n]) return SYM_TEX[n]
  const [h, s] = n.split('_')
  if (['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'lambda', 'mu', 'rho', 'sigma', 'tau', 'omega', 'psi', 'chi', 'eta', 'zeta', 'kappa', 'xi', 'nu'].includes(h)) return `\\${h}${s ? `_{${s}}` : ''}`
  if (s) return `${h.length > 1 ? `\\mathrm{${h}}` : h}_{${s}}`
  return h.length > 1 ? `\\mathrm{${h}}` : h
}
export function decText(d: Dec, digits = 15): string {
  const r = d.toSignificantDigits(digits)
  if (r.isZero()) return '0'
  return r.e > 14 || r.e < -6 ? r.toExponential().replace('e+', 'e') : r.toFixed()
}
const sciTex = (s: string) => { const m = /^(.*)e(-?\d+)$/.exec(s); return m ? `${m[1]}\\times 10^{${m[2]}}` : s }

/** A unit as it is typed after an underscore. The mark lets the input field turn it back into 5_km. */
const unitMark = (name: string) => { const u = tryUnit(name.slice(1)); return `\\relax{${u ? unitTex(u.parts) : name.slice(1)}}` }
/** Display LaTeX for the input field, where units are subscripts. */
export const fieldLatex = (tex: string) => tex.replace(/(?:\\,)?\\relax\{/g, '_{')

// precedence: 0 relation, 1 sum, 2 product, 3 power, 4 atom
interface Style { latex: boolean }
interface Out { s: string; p: number }

/** Splits a product into sign, numerator factors and denominator factors, for display. */
function fraction(e: Expr): { neg: boolean; n: Expr[]; d: Expr[] } {
  const n: Expr[] = [], d: Expr[] = []
  let neg = false
  const put = (x: Expr) => {
    if (x.k === 'neg') { neg = !neg; put(x.x) }
    else if (isNum(x) && (x.v.sign() < 0 || !x.v.isInt())) {
      if (x.v.sign() < 0) neg = !neg
      const a = x.v.abs()
      if (a.n !== 1n) n.push(num(new Q(a.n)))
      if (a.d !== 1n) d.push(num(new Q(a.d)))
    } else if (x.k === 'dec' && x.v.lt(0)) { neg = !neg; n.push({ k: 'dec', v: x.v.neg() }) }
    else if (x.k === 'pow' && isNum(x.e) && x.e.v.sign() < 0) d.push(x.e.v.eq(Q.of(-1)) ? x.b : { k: 'pow', b: x.b, e: num(x.e.v.neg()) })
    else n.push(x)
  }
  ;(e.k === 'mul' ? e.a : [e]).forEach(put)
  return { neg, n, d }
}
/** Common denominator of a constant sum such as (1+√5)/2, when every term shares it. */
function commonDenominator(e: Of<'add'>): bigint | null {
  if (!isConst(e)) return null
  let d: bigint | null = null
  for (const t of e.a) {
    const [c] = splitCoef(t)
    if (c.k !== 'num' || (d !== null && c.v.d !== d)) return null
    d = c.v.d
  }
  return d === 1n ? null : d
}

function show(e: Expr, st: Style): Out {
  const L = st.latex
  const at = (x: Expr, p: number): string => { const o = show(x, st); return o.p >= p ? o.s : wrap(o.s) }
  const wrap = (s: string) => (L ? `\\left(${s}\\right)` : `(${s})`)
  switch (e.k) {
    case 'num': {
      const v = e.v
      if (v.isInt()) return { s: `${v.n}`, p: v.n < 0n ? 1.5 : 4 }
      if (!L) return { s: v.toString(), p: v.n < 0n ? 1.5 : 2 }
      return { s: `${v.n < 0n ? '-' : ''}\\frac{${v.abs().n}}{${v.d}}`, p: v.n < 0n ? 1.5 : 2.5 }
    }
    case 'dec': { const s = decText(e.v); return { s: L ? sciTex(s) : s, p: e.v.lt(0) ? 1.5 : s.includes('e') ? 2 : 4 } }
    case 'sym': if (e.name[0] === '_') return { s: L ? unitMark(e.name) : `_(${e.name.slice(1)})`, p: 4 }; return { s: L ? symTex(e.name) : e.name, p: 4 }
    case 'neg': return { s: `-${at(e.x, 1.9)}`, p: 1.5 }
    case 'add': {
      const cd = commonDenominator(e)
      if (cd) {
        const terms = e.a.map(t => sMul([num(new Q(cd)), t]))
        const top = show({ k: 'add', a: terms }, st).s
        return L ? { s: `\\frac{${top}}{${cd}}`, p: 2.5 } : { s: `(${top})/${cd}`, p: 2 }
      }
      let s = ''
      for (const t of e.a) {
        const o = show(t, st), piece = o.p >= 1.5 ? o.s : wrap(o.s)
        s += s && !piece.startsWith('-') ? `+${piece}` : piece
      }
      return { s: L ? s : s.replace(/(?<=[^ (,;[{e*/^-])([+-])/g, ' $1 '), p: 1 }
    }
    case 'div': {
      if (L) return { s: `\\frac{${show(e.n, st).s}}{${show(e.d, st).s}}`, p: 2.5 }
      return { s: `${at(e.n, 2)}/${at(e.d, 2.6)}`, p: 2 }
    }
    case 'mul': {
      const { neg, n, d } = fraction(e)
      const sign = neg ? '-' : ''
      if (L) {
        const top = product(n, st)
        return { s: d.length ? `${sign}\\frac{${top}}{${product(d, st)}}` : `${sign}${top}`, p: neg ? 1.5 : d.length ? 2.5 : 2 }
      }
      const top = n.length ? n.map(x => at(x, 2.1)).join('*') : '1'
      const bottom = d.map(x => at(x, 2.6)).join('*')
      return { s: `${sign}${top}${d.length ? `/${d.length > 1 ? `(${bottom})` : bottom}` : ''}`, p: neg ? 1.5 : 2 }
    }
    case 'pow': {
      if (isNum(e.e) && e.e.v.n === 1n && e.e.v.d > 1n && e.e.v.d < 100n) {
        const d = e.e.v.d
        if (L) return { s: d === 2n ? `\\sqrt{${show(e.b, st).s}}` : `\\sqrt[${d}]{${show(e.b, st).s}}`, p: 4 }
        if (d === 2n) return { s: `sqrt(${show(e.b, st).s})`, p: 4 }
      }
      if (isNum(e.e) && e.e.v.sign() < 0) {
        const den: Expr = e.e.v.eq(Q.of(-1)) ? e.b : { k: 'pow', b: e.b, e: num(e.e.v.neg()) }
        return L ? { s: `\\frac{1}{${show(den, st).s}}`, p: 2.5 } : { s: `1/${at(den, 2.6)}`, p: 2 }
      }
      if (L) {
        const f = e.b
        if (f.k === 'fn' && ['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'sinh', 'cosh', 'tanh', 'ln'].includes(f.name) && isInt(e.e) && e.e.v.sign() > 0) return { s: `${FUNCTIONS[f.name].tex ?? `\\operatorname{${f.name}}`}^{${e.e.v.n}}\\left(${show(f.a[0], st).s}\\right)`, p: 3 }
        return { s: `${show(e.b, st).p >= 4 ? show(e.b, st).s : wrap(show(e.b, st).s)}^{${show(e.e, st).s}}`, p: 3 }
      }
      return { s: `${at(e.b, 4)}^${at(e.e, 4)}`, p: 3 }
    }
    case 'fn': return showFn(e, st, at, wrap)
    case 'mat': return { s: L ? `\\begin{bmatrix}${e.rows.map(r => r.map(x => show(x, st).s).join('&')).join('\\\\')}\\end{bmatrix}` : `[${e.rows.map(r => r.map(x => show(x, st).s).join(', ')).join('; ')}]`, p: 4 }
    case 'list': return { s: L ? `\\left\\{${e.a.map(x => show(x, st).s).join(',\\;')}\\right\\}` : `{${e.a.map(x => show(x, st).s).join(', ')}}`, p: 4 }
    case 'rel': {
      const op = L ? { '=': '=', '<': '<', '>': '>', '<=': '\\le ', '>=': '\\ge ', '!=': '\\ne ' }[e.op] : ` ${e.op} `
      return { s: `${at(e.l, 1)}${op}${at(e.r, 1)}`, p: 0.5 }
    }
    case 'assign': {
      const head = e.params ? `${L ? symTex(e.name) : e.name}(${e.params.map(p => (L ? symTex(p) : p)).join(', ')})` : L ? symTex(e.name) : e.name
      return { s: `${head}${L ? ':=' : ' := '}${show(e.value, st).s}`, p: 0 }
    }
  }
}
function showFn(e: Of<'fn'>, st: Style, at: (x: Expr, p: number) => string, wrap: (s: string) => string): Out {
  const L = st.latex, a = e.a, n = e.name
  if (n === 'piecewise') {
    const rows: [string, string][] = []
    for (let i = 0; i + 1 < a.length; i += 2) rows.push([show(a[i + 1], st).s, show(a[i], st).s])
    if (a.length % 2) rows.push([show(a[a.length - 1], st).s, ''])
    if (L) return { s: `\\begin{cases}${rows.map(([v, c]) => `${v}&${c ? `\\text{if }${c}` : '\\text{otherwise}'}`).join('\\\\')}\\end{cases}`, p: 1 }
    return { s: `{${rows.map(([v, c]) => (c ? `${c}: ${v}` : v)).join(', ')}}`, p: 4 }
  }
  if (n === 'qty') { const u = (a[1] as Of<'sym'>).name; return L ? { s: `${at(a[0], 2.5)}\\,${unitMark(u)}`, p: 2.6 } : { s: `${at(a[0], 4)}_(${u.slice(1)})`, p: 4 } }
  if (n === 'convert' && a.length === 2) return { s: `${show(a[0], st).s}${L ? '\\to ' : ' -> '}${show(a[1], st).s}`, p: 0 }
  if (n === 'restrict') return { s: L ? `${show(a[0], st).s}\\;\\left\\{${show(a[1], st).s}\\right\\}` : `${show(a[0], st).s} {${show(a[1], st).s}}`, p: 0 }
  if (L) {
    const postfix = ['factorial', 'dfactorial', 'percent', 'degrees', 'radians', 'gradians', 'transpose', 'ctranspose', 'inv', 'pinv'].includes(n)
    const infix = ['mod', 'and', 'or', 'xor', 'xnor', 'polar', 'hadamard', 'kron', 'dot', 'cross'].includes(n)
    if (n === 'dms') return { s: texOf(n, a.map(x => show(x, st).s)), p: 4 }
    if (n === 'degrees' && isFn(a[0], 'dms')) return show(a[0], st)
    if (postfix) return { s: texOf(n, a.map(x => at(x, 4))), p: 3.5 }
    if (infix) return { s: texOf(n, a.map(x => at(x, n === 'and' || n === 'or' ? 0.4 : 2.6))), p: n === 'polar' ? 2.5 : n === 'and' || n === 'or' ? 0.2 : 1.8 }
    return { s: texOf(n, a.map(x => show(x, st).s)), p: ['abs', 'floor', 'ceil', 'sqrt', 'cbrt', 'root', 'norm', 'conj', 'nCr'].includes(n) ? 4 : n === 'mixed' ? 3.5 : 3.2 }
  }
  if (n === 'factorial') return { s: `${at(a[0], 4)}!`, p: 4 }
  if (n === 'dfactorial') return { s: `${at(a[0], 4)}!!`, p: 4 }
  if (n === 'percent') return { s: `${at(a[0], 4)}%`, p: 4 }
  if (n === 'and' || n === 'or') return { s: a.map(x => (show(x, st).p < 0.4 ? wrap(show(x, st).s) : show(x, st).s)).join(` ${n} `), p: 0.2 }
  if (n === 'log' && a.length === 2) return { s: `log(${show(a[0], st).s}, ${show(a[1], st).s})`, p: 4 }
  return { s: `${n}(${a.map(x => show(x, st).s).join(', ')})`, p: 4 }
}
function product(fs: Expr[], st: Style): string {
  if (!fs.length) return '1'
  if (fs.length === 1) return show(fs[0], st).s
  let s = ''
  for (const f of fs) {
    const o = show(f, st)
    const piece = o.p >= 2 && !(f.k === 'fn' && o.p < 2.5) ? o.s : `\\left(${o.s}\\right)`
    const digits = /^(\d|\\frac|\\tfrac)/.test(piece)
    s += s && digits ? `\\times ${piece}` : s && /\\(pi|varphi|theta|infty|alpha|beta|gamma|lambda|mu|sigma|omega)$/.test(s) ? ` ${piece}` : s && f.k === 'fn' && !piece.startsWith('\\left') ? `\\,${piece}` : piece
  }
  return s
}
export const toLatex = (e: Expr) => show(e, { latex: true }).s
/** Calculator syntax that parses back to the same expression. */
export const toText = (e: Expr) => show(e, { latex: false }).s

/** 0.1(6) style digits of a rational, or null when the period is longer than `max`. */
export function recurring(q: Q, max = 120): { text: string; latex: string } | null {
  if (q.isInt()) return null
  const s = q.sign() < 0 ? '-' : '', a = q.abs()
  let d = a.d, pre = 0
  const twos = bgcd(d, 2n ** 400n), fives = bgcd(d, 5n ** 400n)
  let t2 = 0, t5 = 0
  for (let x = twos; x > 1n; x /= 2n) t2++
  for (let x = fives; x > 1n; x /= 5n) t5++
  pre = Math.max(t2, t5)
  d = d / twos / fives
  if (d === 1n || pre > max) return null
  let period = 1, r = 10n % d
  while (r !== 1n) { r = (r * 10n) % d; if (++period > max) return null }
  const whole = a.floor(), scaled = a.sub(new Q(whole)).mul(new Q(10n ** BigInt(pre)))
  const fixed = pre ? scaled.floor().toString().padStart(pre, '0') : ''
  const rep = scaled.sub(new Q(scaled.floor())).mul(new Q(10n ** BigInt(period) - 1n)).n.toString().padStart(period, '0')
  return { text: `${s}${whole}.${fixed}(${rep})`, latex: `${s}${whole}.${fixed}\\overline{${rep}}` }
}
export { ONE, isOne, Q1 }
