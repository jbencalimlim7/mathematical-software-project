/** Turns spoken mathematics into calculator syntax: "x squared plus four x" -> "x^2 + 4 x". */

const ONES: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 }
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }
const SCALE: Record<string, number> = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 }
const PARTS: Record<string, number> = { half: 2, halves: 2, third: 3, quarter: 4, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, hundredth: 100, thousandth: 1000 }
export const ORDINAL: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 }

/** "two hundred and five" -> 205. Works on a whole string and leaves other words alone. */
export function numberWords(s: string): string {
  const toks = s.split(/(\s+|(?<=[a-z])-(?=[a-z]))/)
  const out: string[] = []
  let i = 0
  const word = (k: number) => toks[k]?.toLowerCase()
  const isNum = (w?: string) => !!w && (w in ONES || w in TENS)
  while (i < toks.length) {
    if (!isNum(word(i))) { out.push(toks[i++]); continue }
    let total = 0, cur = 0, last = i
    for (let j = i; j < toks.length; j += 2) {
      const w = word(j)!
      if (w in ONES && (j === i || cur % 10 === 0 && cur % 100 !== 10 || cur === 0)) cur += ONES[w]
      else if (w in TENS && cur % 100 === 0) cur += TENS[w]
      else if (w === 'hundred') cur = (cur || 1) * 100
      else if (w in SCALE) { total += (cur || 1) * SCALE[w]; cur = 0 }
      else if (w === 'and' && cur + total >= 100 && isNum(word(j + 2))) continue
      else break
      last = j
    }
    out.push(String(total + cur))
    i = last + 1
    if (word(i + 1) === 'point' && isNum(word(i + 3))) {
      let d = '', j = i + 3
      while (word(j)! in ONES && ONES[word(j)!] < 10) { d += ONES[word(j)!]; j += 2 }
      if (d) { out[out.length - 1] += `.${d}`; i = j - 1 }
    }
  }
  return out.join('')
}

const FN: [RegExp, string][] = [
  [/\b(?:inverse|arc)[\s-]*(?:sine|sin)\b/g, 'asin'], [/\b(?:inverse|arc)[\s-]*(?:cosine|cos)\b/g, 'acos'], [/\b(?:inverse|arc)[\s-]*(?:tangent|tan)\b/g, 'atan'],
  ...([['sine|sin', 'sinh'], ['cosine|cos', 'cosh'], ['tangent|tan', 'tanh'], ['cotangent|cot', 'coth'], ['cosecant|csc', 'csch'], ['secant|sec', 'sech']] as const).flatMap(([w, f]): [RegExp, string][] => [[new RegExp(`\\b(?:(?:inverse|arc|area)[\\s-]*hyperbolic|hyperbolic\\s+(?:inverse|arc))[\\s-]*(?:${w})\\b`, 'g'), `a${f}`], [new RegExp(`\\b(?:inverse|arc)[\\s-]*${f}\\b`, 'g'), `a${f}`]]),
  [/\bhyperbolic\s+(?:cotangent|cot)\b/g, 'coth'], [/\bhyperbolic\s+(?:cosecant|csc)\b/g, 'csch'], [/\bhyperbolic\s+(?:secant|sec)\b/g, 'sech'],
  [/\bhyperbolic\s+(?:sine|sin)\b/g, 'sinh'], [/\bhyperbolic\s+(?:cosine|cos)\b/g, 'cosh'], [/\bhyperbolic\s+(?:tangent|tan)\b/g, 'tanh'],
  [/\bsine\b/g, 'sin'], [/\bcosine\b/g, 'cos'], [/\btangent\b/g, 'tan'], [/\bsecant\b/g, 'sec'], [/\bcosecant\b/g, 'csc'], [/\bcotangent\b/g, 'cot'],
  [/\bnatural\s+log(?:arithm)?\b/g, 'ln'], [/\bcommon\s+log(?:arithm)?\b/g, 'log'], [/\blogarithm\b/g, 'log'], [/\b(?:square\s+root|root)\b/g, 'sqrt'], [/\bcube\s+root\b/g, 'cbrt'],
  [/\babsolute\s+value\b/g, 'abs'], [/\bmodulus\b/g, 'abs'], [/\bexponential\b/g, 'exp'], [/\bfloor\b/g, 'floor'], [/\bceiling\b/g, 'ceil'], [/\bconjugate\b/g, 'conj'], [/\bargument\b/g, 'arg'],
]
const FN_NAMES = 'asinh|acosh|atanh|acoth|asech|acsch|asin|acos|atan|sinh|cosh|tanh|coth|sech|csch|sin|cos|tan|sec|csc|cot|ln|log|sqrt|cbrt|abs|exp|floor|ceil|conj|arg|gamma|erf'

export function wordsToMath(src: string): string {
  let s = ` ${src.trim().replace(/[?!.]+$/, m => (m.startsWith('!') ? m : ''))} `
  // Work in lower case, but keep single capital letters: they name variables and matrices.
  s = s.replace(/[A-Za-z]{2,}/g, w => (/^(?:Ans|PreAns)$/.test(w) ? w : /[a-z].*[A-Z]|_/.test(w) ? w : w.toLowerCase()))
  s = numberWords(s)
  s = s.replace(/\b(\d+)(?:st|nd|rd|th)\s+root\s+of\s+/g, ' nroot$1 of ').replace(/\b(\w+)\s+root\s+of\s+/g, (m, w) => (w in ORDINAL && ORDINAL[w] > 3 ? ` nroot${ORDINAL[w]} of ` : m))
  s = s.replace(/\bcube\s+root\b/g, 'cbrt')
  for (const [re, to] of FN) s = s.replace(re, to)
  s = s.replace(/\b(\d+)\s+(?:and\s+)?a\s+half\b/g, '$1 1/2').replace(/\b(?:a|one|1)\s+half\b/g, '(1/2)').replace(/\bhalf\s+of\b/g, '(1/2)*').replace(/\bhalf\b/g, '(1/2)')
  s = s.replace(/\b(\d+)\s+(halves|thirds?|quarters?|fourths?|fifths?|sixths?|sevenths?|eighths?|ninths?|tenths?|hundredths?|thousandths?)\b/g, (_, n, p) => `(${n}/${PARTS[p] ?? PARTS[p.replace(/s$/, '')]})`)
  s = s.replace(/\bto\s+the\s+(?:power\s+(?:of\s+)?)?(\d+)(?:st|nd|rd|th)?(?:\s+power)?\b/g, '^$1').replace(/\bto\s+the\s+(\w+)(?:\s+power)?\b/g, (m, w) => (w in ORDINAL ? `^${ORDINAL[w]}` : w === 'power' ? m : /^[a-z]$/.test(w) ? `^${w}` : m))
  s = s.replace(/\bto\s+the\s+power\s+(?:of\s+)?/g, '^').replace(/\braised\s+to\s+(?:the\s+)?/g, '^').replace(/\^\s*\^/g, '^')
  s = s.replace(/\s+squared\b/g, '^2').replace(/\s+cubed\b/g, '^3')
  s = s.replace(/\bthe\s+(?=(?:sum|difference|product|quotient)\b)/g, '')
  s = s.replace(/\b(sum|difference|product|quotient)\s+of\s+(\S+)\s+and\s+(\S+)/g, (_, k, a, b) => `(${a} ${{ sum: '+', difference: '-', product: '*', quotient: '/' }[k as 'sum']} ${b})`)
  s = s.replace(/\bplus\b/g, '+').replace(/\bminus\b/g, '-').replace(/\bnegative\s+/g, '-').replace(/\b(?:times|multiplied\s+by)\b/g, '*').replace(/\b(?:divided\s+by|over)\b/g, '/').replace(/\bmodulo\b/g, 'mod')
  s = s.replace(/\bper\s?cent\s+of\b/g, '% *').replace(/%\s+of\b/g, '% *').replace(/\bper\s?cent\b/g, '%')
  s = s.replace(/\bdouble\s+factorial\b/g, '!!').replace(/\s*\bfactorial\s+of\s+(\w+)/g, ' $1!').replace(/\s+factorial\b/g, '!').replace(/\s+!!/g, '!!')
  s = s.replace(/\b(?:is\s+)?(?:greater|more)\s+than\s+or\s+equal\s+to\b/g, '>=').replace(/\b(?:is\s+)?less\s+than\s+or\s+equal\s+to\b/g, '<=').replace(/\bis\s+at\s+least\b/g, '>=').replace(/\bis\s+at\s+most\b/g, '<=')
  s = s.replace(/\b(?:is\s+)?(?:greater|more)\s+than\b/g, '>').replace(/\b(?:is\s+)?less\s+than\b/g, '<').replace(/\b(?:is\s+equal\s+to|equals?(?:\s+to)?)\b/g, '=')
  s = s.replace(/\s+degrees?\b/g, '°').replace(/\bgolden\s+ratio\b/g, 'phi').replace(/\beuler'?s?\s+number\b/g, 'e').replace(/\binfinity\b/g, 'inf')
  s = s.replace(/\blog\s+base\s+(\w+)\s+(?:of\s+)?/g, 'log_$1 ').replace(/\blog\s+(?:of\s+)?(\S+)\s+(?:to\s+)?(?:the\s+)?base\s+(\w+)/g, 'log($1, $2)')
  s = s.replace(/\bnroot(\d+)\s+of\s+(\([^()]*\)|\S+)/g, 'root($2, $1)')
  // Sine of 1/2 is sin(1/2), and not sin(1)/2
  s = s.replace(new RegExp(`\\b(${FN_NAMES})(\\^?\\d*)\\s+of\\s+(-?\\d+\\s*/\\s*\\d+)(?![\\d.]|\\s*[a-zA-Z(^])`, 'g'), '$1$2($3)')
  s = s.replace(new RegExp(`\\b(${FN_NAMES})(\\^?\\d*)\\s+of\\s+`, 'g'), '$1$2 ')
  s = s.replace(/\b(\w+)\s+choose\s+(\w+)\b/g, 'nCr($1, $2)').replace(/\bthe\s+/g, ' ')
  return s.replace(/\s+/g, ' ').trim()
}
