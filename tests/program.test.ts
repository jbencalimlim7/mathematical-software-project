import { describe, expect, it } from 'vitest'
import { scope } from './helpers'
import { asksOf, runProgram } from '../src/engine/program'
import { EARLIER as SAMPLES } from './earlier'
import { DEFAULT_SETTINGS } from '../src/engine/evaluate'

const go = (src: string, inputs: Record<string, string> = {}, limit?: number) => runProgram(src, inputs, scope(), limit)
/** What a program prints, one text for each line. */
const text = (src: string, inputs?: Record<string, string>) => { const r = go(src, inputs); if (r.error) throw new Error(`${r.error.line}: ${r.error.message}`); if (r.stopped) throw new Error(r.stopped); return r.out.map(o => o.parts.map(p => ('s' in p ? p.s : p.text)).join(' ')) }
const fails = (src: string, line: number, m: RegExp, inputs?: Record<string, string>) => { const r = go(src, inputs); expect(r.error?.message).toMatch(m); expect(r.error?.line).toBe(line) }

describe('programs: values', () => {
  it.each<[string, string[]]>([
    ['1/3 + 1/6', ['1/2']], ['x = 5\nx^2', ['25']], ['x := 5\nx := x + 1\nprint x', ['6']],
    ['x = 2\nx += 3\nx *= 4\nx -= 2\nx /= 9\nx', ['2']], ['a, b = 1, 2\na, b = b, a\nprint a, b', ['2 1']],
    ['print "hello"', ['hello']], ['print "a, b", 2', ['a, b 2']], ['print', ['']], ['print "# not a comment" # but this is', ['# not a comment']],
    ['i = 3\ni + 1', ['4']], ['e = 3\n2e', ['6']], ['x = 12\n2x + 1', ['25']],
    ['L = {3, 1, 2}\nL[1] + L[3]', ['5']], ['L = {3, 1, 2}\nL[2] = 10\nprint len(L), L[2]', ['3 10']],
    ['L = {}\nfor k from 1 to 4\nL = append(L, k^2)\nend\nprint L[4], len(L)', ['16 4']], ['L = {1}\nL[2] = 7\nprint len(L), L[2]', ['2 7']],
    ['L = {3, 1/2, 2}\nM = sort(L)\nprint M[1], M[2], M[3], L[1]', ['1/2 2 3 3']],
    ['A = {{1, 2}, {3, 4}}\nA[2][1]', ['3']], ['M = [1, 2; 3, 4]\nM[2, 1] = 9\nprint M[2, 1], det(M)', ['9 -14']],
    ['L = {1, 2}\nM = L\nM[1] = 9\nprint L[1], M[1]', ['1 9']],
    ['n = 5\nsum(k^2, k, 1, n)', ['55']], ['a = 3\ndiff(x^2 a, x)', ['6*x']], ['x = 3\ny = x > 2\ny', ['1']],
    ['print mod(-7, 3), floor(-3/2), ceil(3/2), abs(-4), gcd(12, 18), isprime(97)', ['2 -2 2 4 6 1']],
    ['2^200', [(2n ** 200n).toString()]],
  ])('%j', (src, out) => { expect(text(src)).toEqual(out) })
  it('exact roots stay exact', () => { expect(text('x = sqrt(8)\nx^2')).toEqual(['8']) })
  it('decimals', () => { expect(text('decimals\nx = 1/4\nx')).toEqual(['0.25']); expect(Number(text('decimals\nx = 1\nrepeat 40\nx = cos(x)\nend\nx')[0])).toBeCloseTo(0.7390851, 6) })
})

describe('programs: flow', () => {
  it.each<[string, string[]]>([
    ['for k from 1 to 3\nprint k\nend', ['1', '2', '3']], ['for k = 5 to 1 step -2\nprint k\nend', ['5', '3', '1']], ['for k from 1 to 0\nprint k\nend', []],
    ['for x in {2, 4}\nprint x\nend', ['2', '4']], ['x = 0\nfor k from 0 to 1 step 1/10\nx += 1\nend\nx', ['11']], ['decimals\nx = 0\nfor k from 0 to 1 step 0.1\nx += 1\nend\nx', ['11']],
    ['x = 1\nwhile x < 100\nx = 3x\nend\nx', ['243']], ['x = 0\nrepeat 4 times\nx += 2\nend\nx', ['8']],
    ['for k from 1 to 9\nif k = 3 then continue\nif k = 5 then break\nprint k\nend', ['1', '2', '4']],
    ['x = 5\nif x > 3 then\nprint "big"\nelse\nprint "small"\nend', ['big']], ['x = 2\nif x > 3\nprint "a"\nelse if x > 1\nprint "b"\nelse\nprint "c"\nend', ['b']], ['x = 0\nif x > 3 then print "a" else print "c"', ['c']],
    ['x = 5\nif x > 3 and not x = 4 then print "yes"', ['yes']], ['x = 5\nif x < 3 or x == 5 then print "yes"', ['yes']], ['x = 5\nif x != 5 then print "no"', []],
    ['if sqrt(2) < 3/2 then print "yes"', ['yes']], ['print 1\nstop\nprint 2', ['1']], ['if true then print 1', ['1']], ['x = 4\nif not x = 4 or x < 0 then print 1 else print 2', ['2']],
    ['function f(n)\nif n <= 1 then return 1\nreturn n f(n - 1)\nend\nf(20)', ['2432902008176640000']], ['function f(a, b)\nreturn a + b\nend\nprint f(1, 2) + f(3, 4)', ['10']],
    ['x = 1\nfunction f(a)\nx = a\nreturn x\nend\nprint f(5), x', ['5 1']], ['t = 3\nfunction f(a)\nreturn a t\nend\nf(5)', ['15']], ['function hi()\nprint "hi"\nend\nhi()', ['hi']],
    ['function fib(n)\nif n < 2 then return n\nreturn fib(n - 1) + fib(n - 2)\nend\nfib(15)', ['610']],
  ])('%j', (src, out) => { expect(text(src)).toEqual(out) })
  it('loops thousands of times quickly', () => { const t = Date.now(); expect(text('s = 0\nfor k from 1 to 100000\nif mod(k, 3) = 0 or mod(k, 5) = 0 then s += k\nend\ns')).toEqual([String([...Array(100001).keys()].filter(k => k % 3 === 0 || k % 5 === 0).reduce((a, b) => a + b))]); expect(Date.now() - t).toBeLessThan(5000) })
})

describe('programs: input, graphs and memory', () => {
  const p = 'input n = 10 "How many?"\ninput a\nprint n + a'
  it('finds the questions', () => { expect(asksOf(p)).toEqual([{ name: 'n', or: '10', label: 'How many?', line: 1 }, { name: 'a', or: '', label: 'a', line: 2 }]) })
  it('uses the answers', () => { expect(text(p, { a: '1/2' })).toEqual(['21/2']); expect(text(p, { n: '2', a: '3' })).toEqual(['5']); fails(p, 2, /Fill in/); fails(p, 2, /"a"/, { a: '2+' }) })
  it('plots with the values put in', () => { const r = go('for k from 1 to 3\nplot k x^2\nend'); expect(r.plots).toHaveLength(3); expect(r.plots[1]).toMatch(/2.*x\^2/) })
  it('draws points', () => { expect(go('for k from 1 to 3\npoint k, k^2\nend\npoint (1/2, sqrt(4))').points).toEqual([[1, 1], [2, 4], [3, 9], [0.5, 2]]) })
  it('saves to the calculator', () => { expect(go('t = 1/3\nsave t\nsave t as T').saved).toEqual([{ name: 't', text: '1/3' }, { name: 'T', text: '1/3' }]) })
  it('reads the calculator memory and its angle unit', () => { const s = { ...scope(), vars: { B: '7' }, settings: { ...DEFAULT_SETTINGS, angle: 'deg' as const } }; const r = runProgram('print B + 1, sin(30)\ndecimals', {}, s); expect(r.error).toBeUndefined(); expect(r.out[0].parts.map(q => ('text' in q ? q.text : ''))).toEqual(['8', '0.5']) })
})

describe('programs: errors name the line', () => {
  it.each<[string, number, RegExp]>([
    ['x = 1\nx = 1/0', 2, /zero/i], ['print 1\nfor k from 1 to 3\nprint k', 2, /no end/], ['end', 1, /no beginning/], ['x = 1\nelse', 2, /no beginning/], ['if x > 0\nx = 1\nend', 1, /no value yet/],
    ['L = {1, 2}\nL[3 + 1]', 2, /no item 4/], ['L = {1, 2}\nL[1/2]', 2, /whole number/], ['break', 1, /inside a loop/], ['return 3', 1, /inside a function/], ['pi = 3', 1, /fixed meaning/], ['sum = 3', 1, /function of the calculator/],
    ['function f(a)\nreturn a\nend\nf(1, 2)', 4, /takes 1 value/], ['function f(a)\nreturn f(a)\nend\nf(1)', 2, /too many times/], ['print "abc', 1, /quotation/], ['x = 3 +', 1, /./], ['for k from 1\nend', 1, /end value/],
    ['for k from 1 to 3 step 0\nend', 1, /cannot be 0/], ['a, b = 1', 1, /2 names/], ['if y > 0 then print 1', 1, /y has no value/], ['while true\ninput n\nend', 2, /outside of loops/], ['function f()\nx = 1\nend\nprint f()', 4, /without return/],
    ['x = 2\nsave x as sin', 2, /already has a meaning/], ['x = 1\nend if', 2, /no beginning/],
  ])('%j', (src, line, m) => { fails(src, line, m) })
  it('stops a loop that never ends and keeps the output', () => { const r = go('print 1\nwhile 1 > 0\nend', {}, 200); expect(r.stopped).toMatch(/stopped after/); expect(r.out).toHaveLength(1) })
  it('stops endless printing', () => { const r = go('while true\nprint 1\nend'); expect(r.stopped).toMatch(/limit/); expect(r.out).toHaveLength(2000) })
  it('stops fractions that grow without end', () => { expect(go('x = 1/3\nrepeat 40\nx = x^2 + 1/7\nend').error?.message).toMatch(/decimals/) })
})

describe('programs: examples', () => {
  it.each(SAMPLES.map(s => [s.name, s.src] as const))('%s runs', (_, src) => { const r = go(src); expect(r.error).toBeUndefined(); expect(r.stopped).toBeUndefined(); expect(r.out.length).toBeGreaterThan(0) })
  it('give the right answers', () => {
    const last = (n: string) => { const r = go(SAMPLES.find(s => s.name === n)!.src); return r.out[r.out.length - 1].parts.map(p => ('s' in p ? p.s : p.text)).join(' ') }
    expect(last('Euclid')).toMatch(/21$/); expect(last('Collatz')).toMatch(/111$/); expect(last('Prime numbers')).toMatch(/15$/); expect(Number(last('Newton’s method').split(' ')[1])).toBeCloseTo(2.0945514815, 9); expect(Number(last('Estimate π').split(' ')[1])).toBeCloseTo(3.14, 0); expect(Number(last('Savings').split(' ')[2])).toBeCloseTo(13206.79, 2)
  })
  it('a program can draw several graphs', () => { expect(go(SAMPLES.find(s => s.name === 'Taylor polynomials')!.src).plots).toHaveLength(5) })
})
