import { toPoly, expand } from '../algebra'
import { freeSyms, isInt } from '../ast'
import { MathError } from '../errors'
import { readInput, resolve } from '../evaluate'
import { listed } from '../optimize/linear'
import { blank, bothSides, type Reader } from '../numerical/read'
import type { NumAnswer, Pattern } from '../numerical/types'
import { toLatex, toText } from '../print'
import { babs, bgcd, isPrime, isqrt, modpow } from '../rational'
import { simplify } from '../simplify'
import { bezout, carmichaelOf, crt, divisorsOf, euclid, factorsOf, inverse, jacobi, lcm, mod, muOf, omegaOf, orderOf, phiOf, polyRootsMod, primality, primitiveRoot, sigmaOf, sqrtMod, SURE, tauOf } from './core'
import { big, bigTex, facTex, facText, table, valueMod, whole, wholeOf, wholes } from './read'

export const GCDS = [
  { id: 'extended', name: 'Extended Euclidean algorithm', about: 'Divides again and again, and also writes the result as a combination of the numbers. It needs about five divisions for each digit at most.' },
  { id: 'euclid', name: 'Euclidean algorithm', about: 'Replaces the larger number by its remainder until nothing is left. It needs about five divisions for each digit at most, so numbers with hundreds of digits are easy.' },
  { id: 'binary', name: 'Binary algorithm', about: 'Uses only halving and subtracting. The number of steps grows with the number of binary digits.' },
  { id: 'primes', name: 'By prime factors', about: 'Takes the primes that all numbers share. It is easy to follow, but factoring large numbers is slow.' },
]
export function solveDivisor(r: Reader): NumAnswer {
  const v = wholes(r, 'n', 'each number').map(babs), id = r.q.method
  if (v.length < 2) throw new MathError('Enter at least two whole numbers, with commas between them', 'syntax')
  if (v.length > 12) throw new MathError('Use at most 12 numbers', 'limit')
  if (v.every(x => !x)) throw new MathError('Every number divides 0, so there is no greatest common divisor')
  const g = v.reduce(bgcd), l = v.reduce(lcm), out = blank(`${v.map(x => bigTex(x)).join(',\\;')}`), steps = []
  out.answer = `\\gcd=${bigTex(g)},\\quad\\operatorname{lcm}=${bigTex(l)}`; out.store = `{${g}, ${l}}`
  out.say = g === 1n ? `The numbers have no common divisor except 1${v.length === 2 ? ', so they are coprime' : ''}.` : `${big(g)} is the largest number that divides all of them, and ${big(l)} is the smallest one that all of them divide.`
  out.proof = { level: 'proved', text: 'Exact arithmetic with whole numbers.' }
  if (id === 'extended') {
    let c = [1n], h = v[0]
    v.slice(1).forEach(b => {
      const z = bezout(h, b)
      steps.push(table(`Combination for ${big(h)} and ${big(b)}`, ['Quotient', 'Remainder', `Times ${big(h, 12)}`, `Times ${big(b, 12)}`], z.rows.map(([a, q, x, y]) => [q === null ? '' : big(q), big(a), big(x), big(y)]), 'In every row, the remainder is the first number times its factor plus the second number times its factor.'))
      c = [...c.map(x => x * z.x), z.y]; h = z.g
    })
    const s = v.map((x, i) => `${bigTex(x)}\\cdot${c[i] < 0n ? `(${bigTex(c[i])})` : bigTex(c[i])}`).join('+')
    out.facts.push({ name: 'As a combination', value: '', tex: `${bigTex(g)}=${s}` })
  }
  if (id === 'euclid') { let h = v[0]; for (const b of v.slice(1)) { const d = euclid(h, b); steps.push(table(`Divisions for ${big(h)} and ${big(b)}`, ['Divide', 'By', 'Quotient', 'Remainder'], d.map(q => [big(q.a), big(q.b), big(q.q), big(q.r)]), 'The last divisor before the remainder 0 is the greatest common divisor.')); h = bgcd(h, b) } }
  if (id === 'binary') {
    let h = v[0]
    for (const y of v.slice(1)) {
      let [a, b, k] = [h, y, 0]
      const rows: string[][] = [[big(a), big(b), 'Start']]
      while (a && b && rows.length < 3000) {
        const ea = !(a & 1n), eb = !(b & 1n)
        if (ea && eb) { a >>= 1n; b >>= 1n; k++; rows.push([big(a), big(b), 'Both are even: halve both and keep a factor 2']) } else if (ea) { a >>= 1n; rows.push([big(a), big(b), 'Halve the even one']) } else if (eb) { b >>= 1n; rows.push([big(a), big(b), 'Halve the even one']) } else { if (a >= b) a -= b; else b -= a; rows.push([big(a), big(b), 'Both are odd: subtract']) }
      }
      rows.push([big((a || b) << BigInt(k)), '', `The rest${k ? ` times 2${k > 1 ? `^${k}` : ''}` : ''}`])
      steps.push(table(`Steps for ${big(h)} and ${big(y)}`, ['First', 'Second', 'What happens'], rows)); h = bgcd(h, y)
    }
  }
  if (id === 'primes') { const nz = v.filter(x => x); steps.push(table('Prime factors', ['Number', 'Prime factors'], [...nz.map(x => [big(x), facText(factorsOf(x))]), ['Shared by all (gcd)', facText(factorsOf(g))], ['Needed for all (lcm)', l ? facText(factorsOf(l)) : '0']])) }
  out.steps = steps
  const pairs = v.flatMap((a, i) => v.slice(i + 1).map(b => [a, b])).slice(0, 40)
  out.tables.push(table('Which divides which', ['Numbers', 'gcd', 'lcm', 'Divides?'], pairs.map(([a, b]) => [`${big(a, 20)} and ${big(b, 20)}`, big(bgcd(a, b)), big(lcm(a, b)), a && b % a === 0n ? `${big(a, 20)} divides ${big(b, 20)}` : b && a % b === 0n ? `${big(b, 20)} divides ${big(a, 20)}` : 'neither divides the other'])))
  return out
}

export const SPLITS = [
  { id: 'auto', name: 'Automatic', about: 'Tries small primes first, and then Pollard’s rho method. The time grows with the fourth root of the number, so 30 digits are usually quick.' },
  { id: 'trial', name: 'Trial division', about: 'Divides by 2, 3, 5 and so on up to the square root. Simple and certain, but the time grows with the square root of the number.' },
  { id: 'fermat', name: 'Fermat’s method', about: 'Looks for a² − n that is a square, because then n = (a − b)(a + b). Fast when two factors are close to each other.' },
  { id: 'rho', name: 'Pollard’s rho method', about: 'Follows a sequence modulo n until two terms agree modulo a hidden prime. The time grows with the square root of that prime.' },
]
export function solveFactor(r: Reader): NumAnswer {
  const n = wholeOf(r, 'n', 'the number', 1n), id = r.q.method, out = blank(bigTex(n))
  if (n.toString().length > 300) throw new MathError('Use at most 300 digits', 'limit')
  if (n === 1n) { out.answer = '1'; out.store = '1'; out.say = '1 has no prime factors. It is neither prime nor composite.'; out.proof = { level: 'proved', text: 'By definition.' }; return out }
  const steps: string[][] = []
  let head: string[] = [], note = ''
  if (id === 'trial') {
    head = ['Prime', 'Left over']; let m = n
    if (n > 10n ** 14n) throw new MathError('Trial division would take too long for this number. Choose Automatic.', 'limit')
    for (let p = 2n; p * p <= m; p += p === 2n ? 1n : 2n) while (m % p === 0n) { m /= p; steps.push([big(p), big(m)]) }
    if (m > 1n) steps.push([big(m), '1']); note = 'Each row divides by one prime factor. When the square of the next divisor is larger than what is left, the rest is prime.'
  }
  if (id === 'fermat') {
    head = ['a', 'a² − n', 'Square?']; const odd = n / (n & -n), top = isqrt(odd); let a = top * top === odd ? top : top + 1n
    if (n !== odd) note = `The factors 2 are taken out first, which leaves ${big(odd)}. `
    if (odd === 1n) note += 'Nothing is left to split.'
    else { let k = 0; for (; k < 200000; k++, a++) { const s = a * a - odd, b = isqrt(s), yes = b * b === s; if (k < 60 || yes) steps.push([big(a), big(s), yes ? `yes, ${big(b)}²` : 'no']); if (yes) { note += `${big(odd)} = (${big(a)} − ${big(b)}) · (${big(a)} + ${big(b)}) = ${big(a - b)} · ${big(a + b)}.`; if (k > 60) note += ` ${k - 60} rows between the last two are left out.`; break } } if (k === 200000) note += 'No square was found in 200,000 steps. The factors are far apart, so another method did the work.' }
  }
  if (id === 'rho') {
    head = ['Step', 'x', 'y', 'gcd(|x − y|, n)']
    if (isPrime(n)) note = 'The number is prime, so there is nothing to find.'
    else { search: for (let c = 1n; c < 8n; c++) { steps.length = 0; let x = 2n, y = 2n; for (let k = 1; k < 300000; k++) { x = (x * x + c) % n; y = (y * y + c) % n; y = (y * y + c) % n; const d = bgcd(babs(x - y), n); if (k <= 60 || d > 1n) steps.push([String(k), big(x), big(y), big(d)]); if (d === n) break; if (d > 1n) { note = `x follows x² + ${c} modulo n, and y goes twice as fast. The divisor ${big(d)} splits n. The parts are treated the same way.`; break search } } } if (!note) note = 'The method did not split this number, so another one did the work.' }
  }
  const f = factorsOf(n, 700000), checks = f.map(([p]) => primality(p)), sure = checks.every(c => c.proved), tau = tauOf(f), sigma = sigmaOf(f), rest = sigma - n
  out.answer = f.length === 1 && f[0][1] === 1 ? `${bigTex(n)}\\text{ is prime}` : `${bigTex(n)}=${facTex(f)}`; out.store = `factorint(${n})`
  out.say = f.length === 1 && f[0][1] === 1 ? 'The number is prime. Only 1 and the number itself divide it.' : `The number has ${f.length} different prime ${f.length === 1 ? 'factor' : 'factors'} and ${big(tau)} divisors.`
  out.proof = sure ? { level: 'proved', text: 'The product is exact, and every factor is proved to be prime.' } : { level: 'found', tag: 'Very likely', text: 'The product is exact, but the largest factor is only very likely a prime.' }
  out.facts.push({ name: 'Number of divisors, τ(n)', value: big(tau) }, { name: 'Sum of divisors, σ(n)', value: big(sigma) }, { name: 'Euler’s totient, φ(n)', value: big(phiOf(f)), tip: 'How many of the numbers from 1 to n have no common divisor with n' }, { name: 'Carmichael’s λ(n)', value: big(carmichaelOf(f)), tip: 'The smallest exponent that turns every coprime number into 1 modulo n' }, { name: 'Möbius function, μ(n)', value: String(muOf(f)).replace('-', '−'), tip: '0 when a square divides n; otherwise 1 or −1 for an even or odd number of primes' }, { name: 'Liouville function', value: omegaOf(f) % 2 ? '−1' : '1', tip: '1 or −1 for an even or odd number of prime factors, counted with repeats' }, { name: 'Product of its primes', value: big(f.reduce((s, [p]) => s * p, 1n)) }, { name: 'Kind', value: rest === n ? 'perfect: its smaller divisors add up to it' : rest > n ? 'abundant: its smaller divisors add up to more' : 'deficient: its smaller divisors add up to less' })
  if (steps.length || note) out.steps = [table(SPLITS.find(s => s.id === id)!.name, head, steps.slice(0, 400), note)]
  if (tau <= 400n) { const d = divisorsOf(f); out.tables.push(table('Pairs of divisors', ['Divisor', 'Its partner'], d.filter(x => x * x <= n).map(x => [big(x), big(n / x)]))) }
  out.tables.push(table('Prime factors', ['Prime', 'Power', 'Why it is prime'], f.map(([p, k], i) => [big(p), String(k), checks[i].how])))
  return out
}

export const PRIMES = [
  { id: 'auto', name: 'Best test for this number', about: 'Divides by small primes, then uses the test of Miller and Rabin, and looks for a proof when the number is large.' },
  { id: 'trial', name: 'Trial division', about: 'Divides by everything up to the square root. A proof by hand, but the time grows with the square root of the number.' },
  { id: 'miller', name: 'Miller and Rabin', about: 'Squares again and again modulo n. Each base catches at least three quarters of the composite numbers. The time grows with the cube of the number of digits.' },
  { id: 'fermat', name: 'Fermat’s little theorem', about: 'For a prime p, a^(p − 1) leaves the remainder 1. A few composite numbers pass too, so passing is not a proof.' },
  { id: 'wilson', name: 'Wilson’s theorem', about: 'n is prime exactly when (n − 1)! + 1 is divisible by n. A proof, but only practical for small numbers.' },
  { id: 'lucas', name: 'Lucas and Lehmer, for 2^p − 1', about: 'Decides Mersenne numbers 2^p − 1 with p − 2 squarings. The largest known primes were found this way.' },
  { id: 'pepin', name: 'Pépin, for 2^(2^k) + 1', about: 'Decides Fermat numbers 2^(2^k) + 1 with one power modulo the number.' },
]
export function solvePrime(r: Reader): NumAnswer {
  const n = wholeOf(r, 'n', 'the number', 0n), id = r.q.method, out = blank(`\\text{Is }${bigTex(n)}\\text{ prime?}`)
  if (n.toString().length > 700) throw new MathError('Use at most 700 digits', 'limit')
  let v = primality(n), title = '', head: string[] = [], rows: string[][] = [], note = ''
  if (id === 'trial' && n > 1n) { if (n > 10n ** 13n) throw new MathError('Trial division would take too long for this number. Choose another test.', 'limit'); title = 'Trial division'; head = ['Divisor', 'Remainder']; let tried = 0; for (let p = 2n; p * p <= n; p += p === 2n ? 1n : 2n) { tried++; if (rows.length < 60 || n % p === 0n) rows.push([big(p), big(n % p)]); if (n % p === 0n) break } note = `${tried} ${tried === 1 ? 'divisor was' : 'divisors were'} tried, up to the square root ${big(isqrt(n))}.${tried > 60 ? ' The table leaves out the middle.' : ''}`; const d = rows.find(q => q[1] === '0'); v = { prime: !d, proved: true, how: d ? `It is divisible by ${d[0]}.` : 'Nothing up to its square root divides it.' } }
  if (id === 'fermat' && n > 3n) {
    title = 'Powers modulo n'; head = ['a', 'a^(n − 1) mod n']; const bad: string[] = []
    for (const a of [2n, 3n, 5n, 7n, 11n, 13n].filter(q => q < n)) { const t = modpow(a, n - 1n, n); rows.push([big(a), big(t)]); if (t !== 1n) bad.push(big(a)) }
    const fools = !bad.length && !v.prime
    v = bad.length ? { prime: false, proved: true, how: `For a prime, every power would leave 1, and a = ${bad[0]} does not.` } : { ...v, how: fools ? `Every power leaves 1, but the number is composite all the same: ${v.how.toLowerCase()} Such numbers show that this test cannot prove a prime.` : `Every power leaves 1, as for a prime. That alone is not a proof. ${v.how}` }
  }
  if (id === 'miller' && n > 3n && n % 2n) {
    title = 'Miller and Rabin'; let d = n - 1n, s = 0; while (!(d & 1n)) { d >>= 1n; s++ }
    head = ['Base a', 'a^d', 'Squares after that', 'Result']; note = `n − 1 = 2^${s} · ${big(d)}, so d = ${big(d)}. A prime gives 1 at once, or passes through n − 1.`
    for (const a of [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n].filter(q => q < n - 1n)) { let x = modpow(a, d, n); const first = x, chain: bigint[] = []; let ok = x === 1n || x === n - 1n; for (let i = 1; i < s && !ok; i++) { x = (x * x) % n; chain.push(x); if (x === n - 1n) ok = true } rows.push([big(a), first === n - 1n ? 'n − 1' : big(first, 24), chain.slice(0, 4).map(t => (t === n - 1n ? 'n − 1' : big(t, 24))).join(', ') || '·', ok ? 'passes' : 'fails: composite']); if (!ok) break }
    if (rows[rows.length - 1]?.[3] !== 'passes') v = { prime: false, proved: true, how: `The base ${rows[rows.length - 1][0]} fails, and no base can fail for a prime.` }
    else if (n < SURE) v = { prime: true, proved: true, how: 'All bases pass. For numbers below about 3 · 10²³, that is a proof.' }
  }
  if (id === 'wilson' && n > 1n) { if (n > 200000n) throw new MathError('Wilson’s theorem needs a number up to 200,000', 'limit'); let t = 1n; for (let k = 2n; k < n; k++) t = (t * k) % n; title = 'Wilson'; head = ['Value', 'Modulo n']; rows = [['(n − 1)!', big(t)], ['(n − 1)! + 1', big((t + 1n) % n)]]; v = { prime: (t + 1n) % n === 0n, proved: true, how: (t + 1n) % n === 0n ? '(n − 1)! + 1 is divisible by n, and that happens only for primes.' : '(n − 1)! + 1 is not divisible by n, as it would be for a prime.' } }
  if (id === 'lucas') {
    const e = n + 1n, p = e.toString(2).length - 1
    if (n < 7n || (e & n) !== 0n) throw new MathError('This test works for numbers of the form 2^p − 1 with p > 2, such as 2^127 − 1')
    if (!isPrime(BigInt(p))) { const q = factorsOf(BigInt(p))[0][0]; v = { prime: false, proved: true, how: `The exponent ${p} is divisible by ${q}, so 2^${p} − 1 is divisible by 2^${q} − 1 = ${big(2n ** q - 1n)}.` } }
    else { title = 'Lucas and Lehmer'; head = ['Step', 's']; let s = 4n; rows.push(['0', '4']); for (let i = 1; i <= p - 2; i++) { s = mod(s * s - 2n, n); if (i < 12 || i > p - 5) rows.push([String(i), big(s)]) } note = `Each step takes s² − 2 modulo n. The number is prime exactly when s is 0 after ${p - 2} steps.`; v = { prime: !s, proved: true, how: `After ${p - 2} steps, s is ${s ? 'not 0' : '0'}.` } }
  }
  if (id === 'pepin') {
    const e = (n - 1n).toString(2), k = e.length - 1
    if (n < 5n || /1/.test(e.slice(1)) || (k & (k - 1))) throw new MathError('This test works for numbers of the form 2^(2^k) + 1 with k > 0, such as 2^16 + 1')
    const t = modpow(3n, (n - 1n) / 2n, n); title = 'Pépin'; head = ['Value', 'Modulo n']; rows = [['3^((n − 1)/2)', t === n - 1n ? 'n − 1, which is −1' : big(t)]]; v = { prime: t === n - 1n, proved: true, how: t === n - 1n ? 'The power is −1 modulo n, and that proves a prime.' : 'The power is not −1 modulo n, so the number is composite.' }
  }
  out.answer = `${bigTex(n)}\\text{ is ${n < 2n ? 'not prime' : v.prime ? (v.proved ? 'prime' : 'very likely prime') : 'not prime'}}`; out.store = v.prime ? '1' : '0'
  out.say = v.how; out.proof = v.proved ? { level: 'proved', text: v.prime ? 'This test is a proof for this number.' : 'A number that fails is certainly not prime.' } : { level: 'found', tag: 'Very likely', text: 'Passing the test makes a prime very likely, but it is not a proof.' }
  if (n > 1n && n < 10n ** 60n) { if (!v.prime) { try { out.facts.push({ name: 'Prime factors', value: facText(factorsOf(n, 60000)) }) } catch (e) { if (!(e instanceof MathError)) throw e } } let a = n - 1n, b = n + 1n; while (a > 1n && !isPrime(a)) a--; while (!isPrime(b)) b++; out.facts.push({ name: 'Prime before', value: a > 1n ? big(a) : 'none' }, { name: 'Prime after', value: big(b) }) }
  if (rows.length) out.tables.push(table(title, head, rows, note))
  return out
}

export const MODS = [
  { id: 'value', name: 'Work out a formula', about: 'Works out sums, products, powers and quotients modulo n. Powers use repeated squaring, so an exponent with d binary digits needs about 2d multiplications.' },
  { id: 'inverse', name: 'Inverse and order of a number', about: 'Finds b with a · b = 1, by the extended Euclidean algorithm, and the smallest power of a that gives 1.' },
  { id: 'roots', name: 'Primitive roots', about: 'Numbers whose powers give every number that has no common divisor with n. They exist only for 1, 2, 4, and for powers of an odd prime and twice such powers.' },
  { id: 'log', name: 'Discrete logarithm', about: 'Finds x with a^x = b, by baby steps and giant steps. The time and memory grow with the square root of n.' },
  { id: 'table', name: 'Table of residues', about: 'Shows sums, products or powers modulo n as a colored pattern.' },
]
const isIn = (n: bigint) => (n === 1n ? 'number' : 'numbers')
export function solveModular(r: Reader): NumAnswer {
  const id = r.q.method, n = wholeOf(r, 'm', 'the modulus', 1n), N = bigTex(n)
  if (n.toString().length > 400) throw new MathError('Use at most 400 digits', 'limit')
  if (id === 'value') {
    const e = r.expr('f', 'a formula, such as 7^222'), powers: { b: bigint; e: bigint }[] = [], v = valueMod(e.k === 'fn' && e.name === 'mod' ? e.a[0] : e, n, r, powers), out = blank(`${toLatex(e)}\\pmod{${N}}`)
    out.answer = `${toLatex(e)}\\equiv ${bigTex(v)}\\pmod{${N}}`; out.store = v.toString(); out.say = `The remainder after division by ${big(n)} is ${big(v)}.`; out.proof = { level: 'proved', text: 'Exact arithmetic with whole numbers.' }
    if (v) out.facts.push({ name: 'The same as', value: big(v - n), tip: 'The residue closest to it below 0' })
    for (const p of powers.slice(0, 1)) if (p.e > 1n) {
      const bits = p.e.toString(2), rows: string[][] = []; let t = 1n
      for (const [i, b] of [...bits].entries()) { const s = (t * t) % n; t = b === '1' ? (s * p.b) % n : s; if (i < 40 || i > bits.length - 5) rows.push([b, i ? big(s) : '1', b === '1' ? `times ${big(p.b, 20)}` : '·', big(t)]) }
      out.steps = [table(`${big(p.b)}^${big(p.e)} by repeated squaring`, ['Binary digit', 'Square', 'Multiply', 'Result'], rows, `The exponent is ${bits.length > 60 ? `a binary number with ${bits.length} digits` : `${bits} in binary`}. Each digit squares the result, and a 1 multiplies as well.`)]
      if (n.toString().length <= 24 && n > 1n && bgcd(p.b, n) === 1n) { const f = factorsOf(n), phi = phiOf(f), prime = f.length === 1 && f[0][1] === 1; out.facts.push({ name: prime ? 'Fermat’s little theorem' : 'Euler’s theorem', value: `the exponent can be reduced modulo ${big(phi)}: ${big(p.e)} becomes ${big(p.e % phi)}`, tip: 'a^φ(n) = 1 modulo n when a and n have no common divisor' }) }
    }
    if (n <= 40n) out.pattern = residues('×', Number(n), v)
    return out
  }
  if (id === 'table') {
    const op = r.q.op as '+' | '×' | '^', size = Number(n), out = blank(`${op === '^' ? 'a^b' : op === '+' ? 'a+b' : 'a\\cdot b'}\\pmod{${N}}`)
    if (size > 200) throw new MathError('A table needs a modulus up to 200', 'limit')
    const f = factorsOf(n), units = phiOf(f)
    out.answer = `\\varphi(${N})=${units}`; out.store = `${units}`; out.say = `${units} of the ${size} residues have an inverse${size > 1 && units === n - 1n ? ', which is all except 0. The modulus is prime, so the residues form a field.' : '.'}`; out.proof = { level: 'proved', text: 'Every entry is worked out exactly.' }
    out.pattern = residues(op, size)
    if (size <= 16) out.tables.push(table('The entries', [op, ...Array.from({ length: size }, (_, i) => String(i))], out.pattern.cells.map((q, i) => [String(i), ...q.map(String)])))
    return out
  }
  if (id === 'roots') {
    const f = factorsOf(n), g = primitiveRoot(n), phi = phiOf(f), out = blank(`\\text{Primitive roots modulo }${N}`)
    out.proof = { level: 'proved', text: g === null ? 'Primitive roots exist only for 1, 2, 4, pᵏ and 2pᵏ with an odd prime p.' : 'The power φ(n)/q differs from 1 for each prime q that divides φ(n).' }
    if (g === null) { out.answer = `\\text{No primitive root modulo }${N}`; out.ok = true; out.say = `${big(n)} = ${facText(f)} is not of the right form. The largest order is ${big(carmichaelOf(f))}, and a primitive root would need ${big(phi)}.`; return out }
    const count = phiOf(factorsOf(phi)), some: bigint[] = []
    for (let k = 1n; k <= phi && some.length < 400 && k < 100000n; k++) if (bgcd(k, phi) === 1n) some.push(mod(modpow(g, k, n), n))
    some.sort((a, b) => (a < b ? -1 : 1))
    out.answer = `g=${bigTex(g)}`; out.store = g.toString(); out.say = `${big(g)} is the smallest primitive root. There are ${big(count)} of them, because φ(φ(n)) = ${big(count)}.`
    out.tables.push(table(`Primitive roots${BigInt(some.length) < count ? ` (${some.length} of them)` : ''}`, ['Primitive roots'], [[some.slice(0, 400).map(t => big(t)).join(', ')]]))
    if (n <= 60n && n > 2n) { const k = Number(phi); out.plots.push({ title: `Powers of ${g} modulo ${n}`, xLabel: 'exponent', yLabel: 'power', whole: true, series: [{ name: `${g}^k`, look: 'main', dots: true, line: false, points: Array.from({ length: k }, (_, i) => [i + 1, Number(modpow(g, BigInt(i + 1), n))]) }], note: 'Every residue with an inverse appears exactly once.' }) }
    return out
  }
  const a = wholeOf(r, 'a', 'a'), A = mod(a, n), g = bgcd(a, n)
  if (id === 'inverse') {
    const z = inverse(a, n), out = blank(`${bigTex(a)}\\cdot b\\equiv 1\\pmod{${N}}`); out.proof = { level: 'proved', text: 'Exact arithmetic with whole numbers.' }
    if (z === null) { out.ok = false; out.answer = `${bigTex(a)}\\text{ has no inverse modulo }${N}`; out.say = `Both numbers are divisible by ${big(g)}, so every product a · b leaves a remainder that is divisible by ${big(g)}, and never 1.`; return out }
    out.answer = `${bigTex(a)}^{-1}\\equiv ${bigTex(z)}\\pmod{${N}}`; out.store = z.toString(); out.say = `${big(A)} · ${big(z)} = ${big(A * z)}, which leaves the remainder 1.`
    if (n.toString().length <= 26) { const f = factorsOf(n), o = orderOf(a, n)!, phi = phiOf(f); out.facts.push({ name: 'Order', value: big(o), tip: 'The smallest power of a that gives 1' }, { name: 'φ(n)', value: big(phi), tip: 'The order always divides φ(n)' }, { name: 'Primitive root?', value: o === phi ? 'yes, its powers give every residue with an inverse' : 'no' }) }
    const b = bezout(A, n); out.steps = [table('Extended Euclidean algorithm', ['Quotient', 'Remainder', 'Times a', 'Times n'], b.rows.map(([s, q, x, y]) => [q === null ? '' : big(q), big(s), big(x), big(y)]), `The row with the remainder 1 gives the inverse: ${big(b.x)}${b.x < 0n ? `, which is ${big(z)} modulo n` : ''}.`)]
    return out
  }
  const b = mod(wholeOf(r, 'b', 'b'), n), out = blank(`${bigTex(a)}^{x}\\equiv ${bigTex(b)}\\pmod{${N}}`)
  if (g !== 1n) throw new MathError(`a and the modulus are both divisible by ${big(g)}. This search needs numbers without a common divisor.`)
  if (n > 10n ** 12n) throw new MathError('Use a modulus up to 10¹². For larger ones nobody knows a fast method, and cryptography relies on that.', 'limit')
  const o = orderOf(a, n)!, m = isqrt(o) + 1n, baby = new Map<bigint, bigint>(); let t = mod(1n, n), x: bigint | null = null
  for (let j = 0n; j < m; j++) { if (!baby.has(t)) baby.set(t, j); t = (t * A) % n }
  const jump = inverse(modpow(A, m, n), n)!; let u = b
  for (let i = 0n; i <= m; i++) { const j = baby.get(u); if (j !== undefined) { x = mod(i * m + j, o); break } u = (u * jump) % n }
  out.proof = { level: 'proved', text: x === null ? `All ${big(o)} powers of a were covered.` : 'Checked by working out the power.' }; out.facts.push({ name: 'Order of a', value: big(o) }, { name: 'Baby steps', value: big(m) })
  if (x === null) { out.ok = false; out.answer = '\\text{No solution}'; out.say = `No power of ${big(A)} leaves ${big(b)}.` } else { out.answer = `x\\equiv ${bigTex(x)}\\pmod{${bigTex(o)}}`; out.store = x.toString(); out.say = `${big(a)}^${big(x)} leaves ${big(b)}. The powers repeat after ${big(o)} ${isIn(o)}, so x can grow by ${big(o)}.` }
  return out
}
function residues(op: '+' | '×' | '^', n: number, mark?: bigint): Pattern {
  const cells = Array.from({ length: n }, (_, i) => { const row: number[] = []; let p = 1 % n; for (let j = 0; j < n; j++) { row.push(op === '+' ? (i + j) % n : op === '×' ? (i * j) % n : p); p = (p * i) % n } return row })
  return { title: op === '+' ? `Sums modulo ${n}` : op === '×' ? `Products modulo ${n}` : `Powers modulo ${n}`, cells, colors: n, names: op === '^' ? ['exponent', 'number'] : ['second number', 'first number'], ...(mark !== undefined && mark <= BigInt(n) && { mark: Number(mark) }), note: mark === undefined ? 'Each color is one remainder.' : `Each color is one remainder, and the framed entries are ${mark}.` }
}

export const CONGRUENCES = [{ id: 'auto', name: 'Prime powers, then put together', about: 'Solves each line modulo prime powers, lifts the solutions (Hensel) and joins them by the Chinese remainder theorem.' }]
interface Line { c: bigint[]; m: bigint; text: string; tex: string; v: string }
/** Reads "3x = 4 mod 7", "x ≡ 2 (mod 5)" and "x^2 = 2 mod 7". */
function readCongruence(t0: string, r: Reader): Line {
  const t = t0.replace(/≡|\\equiv/g, '=').replace(/\\pmod\s*\{([^}]*)\}/g, ' mod $1').replace(/\(\s*(?:\\?mod)\s+([^()]*)\)/g, ' mod $1').replace(/,\s*mod/g, ' mod'), m = /^(.+?=.+?)\s+mod(?:ulo)?\s+(.+)$/i.exec(t.trim())
  if (!m) throw new MathError(`Write each line like x = 2 mod 3. "${t0.trim()}" has another form.`, 'syntax')
  const e = readInput(m[1], r.scope), n = whole(readInput(m[2], r.scope), r, 'the modulus'), q = e.k === 'assign' ? { k: 'rel' as const, op: '=' as const, l: { k: 'sym' as const, name: e.name }, r: e.value } : e
  if (n < 1n) throw new MathError('The modulus must be 1 or more')
  const letters = r.letters(q), v = letters.includes('x') ? 'x' : letters[0]
  if (letters.length !== 1) throw new MathError(letters.length ? `Use one unknown in a congruence. This one has ${listed(letters)}.` : `There is no unknown in "${t0.trim()}"`)
  const p = toPoly(expand(simplify(resolve(bothSides(q), r.scope, [v]))), v, 60)
  if (!p || p.some(c => freeSyms(c).size)) throw new MathError('The congruence must be made of powers of the unknown, such as x^2 + 3x = 4 mod 11', 'unsupported')
  const c = p.map(a => { if (a.k !== 'num') throw new MathError('Use fractions or whole numbers in a congruence'); if (isInt(a)) return mod(a.v.n, n); const i = inverse(a.v.d, n); if (i === null) throw new MathError(`${a.v.d} has no inverse modulo ${n}`); return mod(a.v.n * i, n) })
  return { c, m: n, text: `${toText(q)} mod ${n}`.replace(/\*/g, ''), tex: `${toLatex(q).replace('=', '\\equiv ')}\\pmod{${n}}`, v }
}
export function solveCongruence(r: Reader): NumAnswer {
  const src = r.text('lines').split(/\n|;/).filter(t => t.trim())
  if (!src.length) throw new MathError('Enter a congruence, such as x = 2 mod 3', 'syntax')
  if (src.length > 20) throw new MathError('Use at most 20 lines', 'limit')
  const lines = src.map(t => readCongruence(t, r)), v = lines[0].v
  if (lines.some(l => l.v !== v)) throw new MathError('Use the same unknown on every line')
  const out = blank(lines.length > 1 ? `\\begin{cases}${lines.map(l => l.tex).join('\\\\')}\\end{cases}` : lines[0].tex), rows: string[][] = [], join: string[][] = []
  out.proof = { level: 'proved', text: 'Every residue is covered, and the solutions are checked by putting them back.' }
  let all: bigint[] = [0n], M = 1n
  for (const l of lines) {
    const s = polyRootsMod(l.c, l.m)
    rows.push([l.text, s.length ? `${s.slice(0, 40).map(x => big(x)).join(', ')}${s.length > 40 ? ', …' : ''}` : 'none'])
    if (!s.length) { all = []; out.ok = false; out.answer = '\\text{No solution}'; const g = l.c.length === 2 ? bgcd(l.c[1], l.m) : 1n; out.say = l.c.length === 2 && g > 1n ? `In ${l.text}, the factor ${big(l.c[1])} and the modulus are both divisible by ${big(g)}, but ${big(mod(-l.c[0], l.m))} is not.` : `No number satisfies ${l.text}.`; break }
    const next: bigint[] = [], L = lcm(M, l.m)
    if (all.length * s.length > 40000) throw new MathError('There are too many solutions to list', 'limit')
    for (const a of all) for (const b of s) { const z = crt(a, M, b, l.m); if (z) next.push(z[0]) }
    if (!next.length) { out.ok = false; out.answer = '\\text{No solution}'; out.say = `${l.text} contradicts the lines before it, because the moduli have a common divisor and the remainders do not fit.`; all = []; break }
    all = [...new Set(next)].sort((a, b) => (a < b ? -1 : 1)); M = L; join.push([l.text, `${all.slice(0, 20).map(x => big(x)).join(', ')}${all.length > 20 ? ', …' : ''}`, big(M)])
  }
  if (all.length) {
    // A pattern such as 1, 4, 7 modulo 9 is only 1 modulo 3
    const step = all.length > 1 ? all[1] - all[0] : M, short = all.length > 1 && step * BigInt(all.length) === M && all.every((x, i) => x === all[0] + BigInt(i) * step), show = short ? [all[0]] : all, S = short ? step : M
    if (!all.slice(0, 200).every(x => lines.every(l => !l.c.reduceRight((s, a) => mod(s * x + a, l.m), 0n)))) throw new Error('A solution of a congruence failed its check')
    out.answer = S === 1n ? `\\text{Every whole number }${v}` : `${v}\\equiv ${show.slice(0, 24).map(x => bigTex(x)).join(',\\,')}${show.length > 24 ? ',\\,\\ldots' : ''}\\pmod{${bigTex(S)}}`; out.store = show.length === 1 ? show[0].toString() : `{${show.slice(0, 200).join(', ')}}`
    out.say = S === 1n ? 'Every whole number is a solution.' : show.length === 1 ? `The smallest solution from 0 up is ${big(show[0])}, and adding ${big(S)} gives the next one.` : `There are ${show.length} solutions modulo ${big(S)}.`
    if (short && all.length > 1) out.notes.push(`Modulo ${big(M)} these are ${all.length} solutions.`)
    if (lines.length === 1 && lines[0].c.length === 2) out.facts.push({ name: 'Solutions modulo the modulus', value: String(all.length), tip: 'The common divisor of the factor and the modulus' })
  }
  if (lines.length > 1) out.steps = [table('Joining the lines', ['Up to this line', 'Solutions', 'Modulo'], join, 'The Chinese remainder theorem joins two lines at a time. The moduli may have common divisors.')]
  out.tables.push(table('Each line alone', ['Congruence', 'Solutions'], rows))
  return out
}

export const SQUARES = [
  { id: 'symbol', name: 'Legendre and Jacobi symbol', about: 'Decides if a is a square modulo a prime, by the law of quadratic reciprocity. It is as fast as the Euclidean algorithm.' },
  { id: 'root', name: 'Square root modulo a prime', about: 'Finds x with x² = a, by the method of Tonelli and Shanks.' },
  { id: 'all', name: 'All squares', about: 'Lists every square modulo n, with a picture.' },
]
export function solveSquares(r: Reader): NumAnswer {
  const id = r.q.method, n = wholeOf(r, 'm', 'the modulus', 2n), prime = isPrime(n), N = bigTex(n)
  if (id === 'all') {
    if (n > 2000n) throw new MathError('Use a modulus up to 2,000 for a list', 'limit')
    const m = Number(n), s = new Set<number>(); for (let x = 0; x < m; x++) s.add((x * x) % m)
    const q = [...s].sort((a, b) => a - b), out = blank(`x^2\\pmod{${N}}`), w = Math.ceil(Math.sqrt(m))
    out.answer = `${q.length}\\text{ of }${m}\\text{ residues are squares}`; out.store = `{${q.join(', ')}}`; out.say = prime && m > 2 ? 'For an odd prime, half of the numbers from 1 to p − 1 are squares.' : 'Zero counts as a square here.'; out.proof = { level: 'proved', text: 'Every residue was squared.' }
    out.tables.push(table('The squares', ['Squares'], [[q.join(', ')]]))
    out.pattern = { title: `Squares modulo ${m}`, cells: Array.from({ length: Math.ceil(m / w) }, (_, i) => Array.from({ length: w }, (_, j) => (i * w + j < m ? (s.has(i * w + j) ? 1 : 0) : -1))), labels: [Array.from({ length: w }, (_, j) => `+${j}`), Array.from({ length: Math.ceil(m / w) }, (_, i) => String(i * w))], colors: 2, legend: ['Not a square', 'Square'], note: 'The residues run from left to right and from top to bottom.' }
    return out
  }
  const a = wholeOf(r, 'a', 'a'), out = blank(id === 'symbol' ? `\\left(\\frac{${bigTex(a)}}{${N}}\\right)` : `x^2\\equiv ${bigTex(a)}\\pmod{${N}}`)
  if (n % 2n === 0n) throw new MathError(id === 'symbol' ? 'The symbol needs an odd number below the line' : 'Use an odd prime. For other moduli, open Congruences.')
  if (n.toString().length > 400) throw new MathError('Use at most 400 digits', 'limit')
  out.proof = { level: 'proved', text: 'Quadratic reciprocity is a theorem, and the arithmetic is exact.' }
  const j = jacobi(a, n)
  if (id === 'symbol') {
    out.answer = `\\left(\\frac{${bigTex(a)}}{${N}}\\right)=${j.v}`; out.store = String(j.v)
    out.say = prime ? (j.v === 0 ? `${big(n)} divides ${big(a)}.` : `${big(a)} is ${j.v > 0 ? 'a square' : 'not a square'} modulo ${big(n)}.`) : `${big(n)} is not prime, so this is a Jacobi symbol. ${j.v < 0 ? 'The value −1 proves that the number is not a square.' : j.v ? 'The value 1 does not tell whether the number is a square.' : 'The value 0 means that both numbers have a common divisor.'}`
    out.steps = [table('Working', ['Symbol', 'Rule'], j.steps.map(s => s.split('|')))]
    if (prime) out.facts.push({ name: 'Euler’s criterion', value: `a^((p − 1)/2) leaves ${big(mod(modpow(mod(a, n), (n - 1n) / 2n, n), n)) === big(n - 1n) ? 'p − 1, which is −1' : big(modpow(mod(a, n), (n - 1n) / 2n, n))}` })
    return out
  }
  if (!prime) throw new MathError(`${big(n)} is not a prime. For other moduli, open Congruences and type x^2 = ${a} mod ${big(n)}.`)
  const s = sqrtMod(a, n)
  if (s === null) { out.ok = false; out.answer = '\\text{No solution}'; out.say = `The Legendre symbol is −1, so ${big(a)} is not a square modulo ${big(n)}.`; return out }
  const [x, y] = s <= n - s ? [s, n - s] : [n - s, s]
  out.answer = s ? `x\\equiv ${bigTex(x)},\\,${bigTex(y)}\\pmod{${N}}` : 'x\\equiv 0'; out.store = s ? `{${x}, ${y}}` : '0'; out.say = `${big(x)}² = ${big(x * x)} leaves the remainder ${big(mod(a, n))}.`
  return out
}
