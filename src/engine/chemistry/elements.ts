import { MathError } from '../errors'

/** Atomic weights of IUPAC, in g/mol, in the order of the periodic table. Elements without a stable isotope have the mass number of a long-lived one. */
const LIST = 'H 1.008 He 4.0026 Li 6.94 Be 9.0122 B 10.81 C 12.011 N 14.007 O 15.999 F 18.998 Ne 20.180 Na 22.990 Mg 24.305 Al 26.982 Si 28.085 P 30.974 S 32.06 Cl 35.45 Ar 39.95 K 39.098 Ca 40.078 Sc 44.956 Ti 47.867 V 50.942 Cr 51.996 Mn 54.938 Fe 55.845 Co 58.933 Ni 58.693 Cu 63.546 Zn 65.38 Ga 69.723 Ge 72.630 As 74.922 Se 78.971 Br 79.904 Kr 83.798 Rb 85.468 Sr 87.62 Y 88.906 Zr 91.222 Nb 92.906 Mo 95.95 Tc 98 Ru 101.07 Rh 102.91 Pd 106.42 Ag 107.87 Cd 112.41 In 114.82 Sn 118.71 Sb 121.76 Te 127.60 I 126.90 Xe 131.29 Cs 132.91 Ba 137.33 La 138.91 Ce 140.12 Pr 140.91 Nd 144.24 Pm 145 Sm 150.36 Eu 151.96 Gd 157.25 Tb 158.93 Dy 162.50 Ho 164.93 Er 167.26 Tm 168.93 Yb 173.05 Lu 174.97 Hf 178.49 Ta 180.95 W 183.84 Re 186.21 Os 190.23 Ir 192.22 Pt 195.08 Au 196.97 Hg 200.59 Tl 204.38 Pb 207.2 Bi 208.98 Po 209 At 210 Rn 222 Fr 223 Ra 226 Ac 227 Th 232.04 Pa 231.04 U 238.03 Np 237 Pu 244 Am 243 Cm 247 Bk 247 Cf 251 Es 252 Fm 257 Md 258 No 259 Lr 262 Rf 267 Db 268 Sg 269 Bh 270 Hs 269 Mt 278 Ds 281 Rg 282 Cn 285 Nh 286 Fl 289 Mc 290 Lv 293 Ts 294 Og 294'.split(' ')
export const WEIGHT = new Map<string, number>(); for (let i = 0; i < LIST.length; i += 2) WEIGHT.set(LIST[i], Number(LIST[i + 1]))
export const NA = 6.02214076e23, RG = 8.314462618, FARADAY = 96485.33212

export interface Formula { src: string; atoms: Map<string, number>; charge: number; state: string; mass: number }
const DOWN = '₀₁₂₃₄₅₆₇₈₉', UP: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '-' }
/** Reads a formula such as Ca(OH)2, CuSO4·5H2O, SO4^2- or NaCl(aq). */
export function formula(src: string): Formula {
  let s = src.trim().replace(/[₀-₉]/g, c => String(DOWN.indexOf(c))).replace(/[⁰¹²³⁴-⁹⁺⁻]+/g, m => `^${[...m].map(c => UP[c]).join('')}`).replace(/−/g, '-').replace(/\s+/g, ''), state = '', charge = 0
  const bad = (why: string) => new MathError(`"${src.trim()}" is not a formula: ${why}`, 'syntax'); if (!s) throw new MathError('Enter a formula, such as H2SO4', 'syntax'); if (s.length > 200) throw bad('it is too long')
  s = s.replace(/\((s|l|g|aq)\)$/, (_, q: string) => { state = q; return '' }); if (/^e(?:\^?-)?$/.test(s)) return { src: 'e^-', atoms: new Map(), charge: -1, state, mass: 0.000548579909 }
  s = s.replace(/\^\{?(\d*)([+-])\}?$|\^\{?([+-])(\d+)\}?$|([+-])$/, (_, n?: string, a?: string, b?: string, k?: string, c?: string) => { charge = (Number(n || k || 1)) * ((a ?? b ?? c) === '-' ? -1 : 1); return '' })
  const atoms = new Map<string, number>(), add = (into: Map<string, number>, from: Map<string, number>, k: number) => from.forEach((v, q) => into.set(q, (into.get(q) ?? 0) + v * k))
  s = s.replace(/[•*]|\.(?=\d*[A-Z(])/g, '·'); for (const part of s.split(/[·•*]|\.(?=\d*[A-Z(])/)) {
    const lead = /^\d+/.exec(part)?.[0] ?? '', p = part.slice(lead.length); let i = 0; if (!p) throw bad('a part is empty')
    const group = (close: string): Map<string, number> => {
      const out = new Map<string, number>()
      while (i < p.length && p[i] !== close) {
        let one: Map<string, number>; const c = p[i]
        if (c === '(' || c === '[') { i++; one = group(c === '(' ? ')' : ']'); if (p[i] !== (c === '(' ? ')' : ']')) throw bad('a bracket is not closed'); i++; if (!one.size) throw bad('a bracket is empty') }
        else { const two = p.slice(i, i + 2), el = /^[A-Z][a-z]$/.test(two) ? two : c; if (!WEIGHT.has(el)) throw bad(/[a-z]/.test(c) ? 'elements begin with a capital letter, such as NaCl' : /[A-Z]/.test(c) ? `there is no element ${el}` : `"${c}" does not belong here`); one = new Map([[el, 1]]); i += el.length }
        const n = /^\d+/.exec(p.slice(i))?.[0]; if (n) { i += n.length; if (!Number(n) || Number(n) > 1e6) throw bad('a count must be from 1 to 1000000') } add(out, one, n ? Number(n) : 1)
      } return out
    }
    const g = group(''); if (i < p.length) throw bad(`"${p[i]}" does not belong here`); add(atoms, g, lead ? Number(lead) : 1)
  }
  let mass = 0; atoms.forEach((n, q) => { mass += n * WEIGHT.get(q)! }); return { src: s + (charge ? `^${Math.abs(charge) > 1 ? Math.abs(charge) : ''}${charge < 0 ? '-' : '+'}` : ''), atoms, charge, state, mass }
}
export const isFormula = (s: string) => { try { formula(s); return true } catch { return false } }
/** A formula as LaTeX, with small numbers below. */
export const chemTex = (f: Formula | string): string => {
  const s = typeof f === 'string' ? f : f.src, [b, q] = s.split('^'), t = b.replace(/([·•*.])(\d*)/g, (_, _c, n: string) => `}\\cdot ${n}\\mathrm{`).replace(/([A-Za-z)\]])(\d+)/g, '$1_{$2}'); return `\\mathrm{${t}}${q ? `^{${q}}` : ''}${typeof f !== 'string' && f.state ? `\\text{(${f.state})}` : ''}`
}
/** A formula with small numbers, for tables and sentences. */
export const chemText = (s: string) => { const [b, q] = s.split('^'); return b.replace(/([A-Za-z)\]])(\d+)/g, (_, c: string, n: string) => c + [...n].map(d => DOWN[Number(d)]).join('')).replace(/[*•]/g, '·') + (q ? [...q].map(c => Object.keys(UP).find(k => UP[k] === c) ?? c).join('') : '') }
/** The order of Hill: carbon, hydrogen, then the alphabet. */
export const hill = (m: Map<string, number>) => { const k = [...m.keys()].sort(), c = m.has('C'); return (c ? ['C', ...k.filter(q => q === 'H'), ...k.filter(q => q !== 'C' && q !== 'H')] : k).map(q => `${q}${m.get(q) === 1 ? '' : m.get(q)}`).join('') }
