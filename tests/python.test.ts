import { describe, expect, it } from 'vitest'
import { scope } from './helpers'
import { PY_WORDS } from '../src/engine/pyread'
import { runPython } from '../src/engine/pyrun'
import { LESSONS } from '../src/ui/lessons'
import { SAMPLES } from '../src/ui/samples'
import { asksIn, isPython, runScript } from '../src/engine/script'

const go = (src: string, inputs: Record<string, string> = {}, limit?: number, s = scope()) => runPython(src, inputs, s, limit)
/** What a program prints, one text for each line. */
const text = (src: string, inputs?: Record<string, string>, s = scope()) => { const r = go(src, inputs, undefined, s); if (r.error) throw new Error(`${r.error.line}: ${r.error.message}`); if (r.stopped) throw new Error(r.stopped); return r.out.map(o => o.parts.map(p => ('s' in p ? p.s : p.text)).join(' ')) }
const fails = (src: string, line: number, m: RegExp, inputs?: Record<string, string>) => { const r = go(src, inputs); expect(r.error?.message).toMatch(m); expect(r.error?.line).toBe(line) }

describe('Python style: the same as Python', () => {
  it.each<[string, string[]]>([
    ['print(7 // 2, -7 // 2, 7 % 3, -7 % 3, 2 ** 10, 2 ** 3 ** 2, -2 ** 2)', ['3 -4 1 2 1024 512 -4']], ['print(10 - 2 - 3, 2 * 3 % 4, 0x1F, 0b101, 1_000)', ['5 2 31 5 1000']],
    ['a, b = 1, 2\na, b = b, a\nprint(a, b)', ['2 1']], ['a = b = 3\na += 1\nprint(a, b)', ['4 3']], ['x = 10\nx -= 1\nx *= 2\nx //= 4\nx **= 2\nx %= 5\nprint(x)', ['1']],
    ['L = [3, 1, 2]\nprint(L[0], L[-1], len(L), L)', ['3 2 3 [3, 1, 2]']], ['L = [0, 1, 2, 3, 4, 5]\nprint(L[1:3], L[:2], L[4:], L[::2], L[::-1], L[-2:], L[5:1:-2])', ['[1, 2] [0, 1] [4, 5] [0, 2, 4] [5, 4, 3, 2, 1, 0] [4, 5] [5, 3]']],
    ['L = [1, 2]\nM = L\nM.append(3)\nprint(L)', ['[1, 2, 3]']], ['L = [1, 2]\nM = L[:]\nM.append(3)\nprint(L, M)', ['[1, 2] [1, 2, 3]']], ['L = [5, 3, 4]\nL.sort()\nL.insert(1, 9)\nL.remove(4)\nprint(L.pop(), L, L.index(9), L.count(3))', ['5 [3, 9] 1 1']],
    ['L = [1, 2] + [3]\nL += [4]\nL.extend([5, 6])\nL.reverse()\nprint(L, [0] * 3)', ['[6, 5, 4, 3, 2, 1] [0, 0, 0]']], ['print([[1, 2], [3, 4]][1][0], 3 in [1, 2, 3], 4 not in [1, 2])', ['3 True True']],
    ['print([k**2 for k in range(5)], [k for k in range(10) if k % 3 == 0], [a*b for a in [1, 2] for b in [3, 4]])', ['[0, 1, 4, 9, 16] [0, 3, 6, 9] [3, 4, 6, 8]']], ['print(sum(k for k in range(101)), max([3, 9, 2]), min(4, 2, 8), max([1, -5], key=abs))', ['5050 9 2 -5']],
    ['print(sorted([3, 1, 2], reverse=True), sorted(["bb", "a"], key=len), sorted([(2, "b"), (1, "z")]))', ["[3, 2, 1] ['a', 'bb'] [(1, 'z'), (2, 'b')]"]], ['print(list(range(2, 10, 3)), list(range(5, 0, -2)), list(range(0)))', ['[2, 5, 8] [5, 3, 1] []']],
    ['for i, c in enumerate("ab"):\n    print(i, c)', ['0 a', '1 b']], ['for a, b in zip([1, 2], [3, 4]):\n    print(a * b)', ['3', '8']], ['print(list(map(lambda x: x + 1, [1, 2])), list(filter(lambda x: x > 1, [1, 2])))', ['[2, 3] [2]']],
    ['print("a" + "b", "ab" * 2, "Hello"[1], "Hello"[-2:], len("abc"), "ell" in "Hello")', ['ab abab e lo 3 True']], ['print("a,b".split(","), "-".join(["x", "y"]), " hi ".strip().upper(), "abc".replace("b", "-"), "one two".split())', ["['a', 'b'] x-y HI a-c ['one', 'two']"]],
    ['x = 3\nprint(f"{x} and {x**2:.2f}, {x:>4}|{x:<4}|{x:^5}|{x:03d} {{}}")', ['3 and 9.00,    3|3   |  3  |003 {}']], ['print(f"{1234567.891:,.2f} {0.256:.1%} {12346:.3e} {-5:+d} {5:+d} {3.14159:.3g}")', ['1,234,567.89 25.6% 1.235e+04 -5 +5 3.14']], ['n = 4\nprint(f"{n=} {\'a\' + \'b\'} {[1, 2][0]}")', ['n=4 ab 1']],
    ['print("a", "b", sep="-")\nprint("a", end=" ")\nprint("b")\nprint("x\\ny")\nprint()', ['a-b', 'a b', 'x', 'y', '']], ['print(*[1, 2, 3])\nprint(*"ab", sep=", ")', ['1 2 3', 'a, b']], ["print('it\\'s', \"it's\", '''a\nb''')", ["it's it's a", 'b']],
    ['d = {"a": 1, "b": 2}\nd["c"] = 3\nd["a"] += 5\nprint(d, len(d), "a" in d, d.get("z", 0))\nfor k, v in d.items():\n    print(k, v)', ["{'a': 6, 'b': 2, 'c': 3} 3 True 0", 'a 6', 'b 2', 'c 3']], ['print({k: k**2 for k in range(3)}, list({"x": 1}.keys()), dict([(1, 2)]))', ["{0: 0, 1: 1, 2: 4} ['x'] {1: 2}"]],
    ['print(True, False, None, True + 1, not 0, 1 and 2, 0 or "x", None is None)', ['True False None 2 True 2 x True']], ['x = 5\nprint(1 < x < 10, 1 < x > 7, "yes" if x > 3 else "no", x == 5.0, x != 5)', ['True False yes True False']],
    ['print((1, 2), (1,), (), tuple([1]), divmod(17, 5), int("42") + 1, int(-3.7), int("ff", 16), float("2.5"), bool([]), str(5) + "!")', ['(1, 2) (1,) () (1,) (3, 2) 43 -3 255 2.5 False 5!']], ['print(any([0, 1]), all([1, 0]), abs(-3), pow(2, 5), pow(3, 100, 7), list(reversed([1, 2])))', ['True False 3 32 4 [2, 1]']],
    ['print("a" < "b", [1, 2] < [1, 3], (1, 2) == (1, 2), [1] == [1.0], "1" == 1)', ['True True True True False']],
  ])('%j', (src, out) => { expect(text(src)).toEqual(out) })
  it.each<[string, string[]]>([
    ['x = 7\nif x > 10:\n    print("a")\nelif x > 5:\n    print("b")\nelse:\n    print("c")', ['b']], ['x = 1\nwhile x < 100:\n    x *= 3\nprint(x)', ['243']], ['for k in range(9):\n    if k == 3: continue\n    if k == 5:\n        break\n    print(k)', ['0', '1', '2', '4']],
    ['for k in range(3):\n    pass\nelse:\n    print("done", k)', ['done 2']], ['for k in range(3):\n    break\nelse:\n    print("no")\nprint("end")', ['end']], ['for a in range(2):\n  for b in range(2):\n    if b == 1: break\n    print(a, b)', ['0 0', '1 0']],
    ['def f(n):\n    if n <= 1:\n        return 1\n    return n * f(n - 1)\nprint(f(20))', ['2432902008176640000']], ['def f(a, b=2, c=3):\n    return a + b * c\nprint(f(1), f(1, 1), f(1, c=5))', ['7 4 11']], ['def f():\n    print("hi")\nprint(f())', ['hi', 'None']],
    ['x = 1\ndef f():\n    x = 5\n    return x\nprint(f(), x)', ['5 1']], ['x = 1\ndef f():\n    global x\n    x += 5\nf()\nprint(x)', ['6']], ['t = 3\ndef f(a): return a * t\nt = 4\nprint(f(5))', ['20']], ['def make(n):\n    def g(x):\n        return x * n\n    return g\nprint(make(3)(5))', ['15']],
    ['def counter():\n    n = 0\n    def up():\n        nonlocal n\n        n += 1\n        return n\n    return up\nc = counter()\nc()\nc()\nprint(c())', ['3']], ['def f(a: int, b: int = 2) -> int:\n    """Adds."""\n    return a + b\nx: int = f(1)\nprint(x)', ['3']],
    ['def fib(n):\n    return n if n < 2 else fib(n - 1) + fib(n - 2)\nprint(fib(16))', ['987']], ['L = [1,\n     2,  # two\n     3]\ntotal = 1 + \\\n  2\nprint(L, total); print("x")', ['[1, 2, 3] 3', 'x']], ['def f(L):\n    L.append(1)\nM = []\nf(M)\nprint(M)', ['[1]']],
    ['def f(x):\n    return x, x**2\na, b = f(3)\nprint(a, b)', ['3 9']], ['L = [[0] * 2 for _ in range(2)]\nL[0][1] = 5\nprint(L)', ['[[0, 5], [0, 0]]']], ['sum = 0\nfor k in range(4):\n    sum += k\nprint(sum)', ['6']], ['k = 5\nM = [k for k in range(3)]\nprint(k)', ['5']], ['print(1)\nexit()\nprint(2)', ['1']],
    ['import math\nprint(math.floor(2.7), math.gcd(12, 18), math.factorial(5), math.sqrt(16), math.comb(5, 2))', ['2 6 120 4 10']], ['from math import sqrt, pi as p\nprint(sqrt(9), p > 3)', ['3 True']], ['from math import *\nprint(ceil(1.2), isqrt(17), hypot(3, 4))', ['2 4 5']],
    ['best = float("inf")\nfor v in [4, 2, 8]:\n    if v < best: best = v\nprint(best, float("inf"))', ['2 inf']], ['import math as m\nprint(m.log(m.e), m.log10(100), m.log2(8), m.log(8, 2))', ['1 2 3 3']],
  ])('%j', (src, out) => { expect(text(src)).toEqual(out) })
  it('tabs and any number of spaces make a block', () => { expect(text('if True:\n\tprint(1)\n\tif True:\n\t  print(2)\nprint(3)\n\n# end')).toEqual(['1', '2', '3']); expect(text('if True:\r\n  print(1)\r\nprint(2)')).toEqual(['1', '2']) })
  it('decimals carry on as decimals', () => { expect(text('x = float(1)\nx = x / 4\nprint(x, x * 3, 7.5 // 2)')).toEqual(['0.25 0.75 3']); expect(text('decimals()\nx = 1\nfor k in range(50):\n    x = cos(x)\nprint(f"{x:.6f}", 1/4, len([1, 2])/8)')).toEqual(['0.739085 0.25 0.25']) })
  it('random', () => { const v = text('import random\nr = random.random()\nk = random.randint(1, 6)\nprint(0 <= r < 1, 1 <= k <= 6, random.choice([4, 4]))\nL = [1, 2, 3]\nrandom.shuffle(L)\nprint(sorted(L), len(random.sample(L, 2)))'); expect(v).toEqual(['True True 4', '[1, 2, 3] 2']); expect(text('print(0 <= random() < 1, randint(3, 3))')).toEqual(['True 3']) })
})

describe('Python style: the calculator inside', () => {
  it.each<[string, string[]]>([
    ['print(1/3 + 1/6, 1/10 + 2/10 == 3/10, 10/5, 2.50, 1/4 + 0.5, 1e-3)', ['1/2 True 2 2.5 0.75 0.001']], ['x = sqrt(8)\nprint(x**2, x)', ['8 2*sqrt(2)']], ['2 + 3\nx = 5\nx', ['5', '5']], ['print(2^10, 3 ≤ 4, 6 × 7)', ['1024 True 42']],
    ['print(diff(x**3, x), integral(x**2, x, 0, 3), solve(x**2 == 4, x))', ['3*x^2 9 [-2, 2]']], ['x = 7\nprint(diff(x**2, x), x)', ['2*x 7']], ['def f(x):\n    return x**2 + 1\nprint(f(2), f(x), diff(f(x), x))', ['5 x^2 + 1 2*x']],
    ['print(sum(k**2, k, 1, 10), sum([1, 2, 3]), prod([2, 3, 4]))', ['385 6 24']], ['print(expand((x + 1)**2), factor(x**2 - 1))', ['x^2 + 2*x + 1 (x - 1)*(x + 1)']], ['print(isprime(97), factorial(5), nCr(5, 2), mean([1, 2, 6]), log(100), ln(e))', ['True 120 10 3 2 1']],
    ['M = Matrix([[1, 2], [3, 4]])\nM[1, 0] = 9\nM[0][1] = 5\nprint(M[1, 0], M[0], det(M), len(M))', ['9 [1, 5] -41 2']], ['print(det([[1, 2], [3, 4]]), dot([1, 2, 3], [4, 5, 6]), Matrix([[1, 1], [0, 1]]) @ Matrix([[1, 2], [3, 4]]))', ['-2 32 [4, 6; 3, 4]']], ['print(sqrt(2) < 3/2, max(sqrt(2), 1), sorted([pi, 3, e]))', ['True sqrt(2) [e, 3, pi]']],
    ['print(f"{pi:.4f} {sqrt(2):.3f} {1/3:.3f} {2/3}")', ['3.1416 1.414 0.333 2/3']], ['print(round(2.345, 2), round(7/2), round(1234, -2), round(1/3, 2), approx(1/3) > 0.3)', ['2.35 4 1200 33/100 True']], ['print((1 + 2j)*(1 - 2j), i**2)', ['5 -1']],
    ['s = solve([x + y == 3, x - y == 1], [x, y])\nprint(s, s[0][x])', ['[{x: 2, y: 1}] 2']], ['print(solve(x**2 == -1, x), solve(x == x + 1, x), sin(0.5) < 0.48)', ['[-i, i] [] True']],
  ])('%j', (src, out) => { expect(text(src)).toEqual(out) })
  it('reads the memory and the angle unit', () => { const s = scope({ angle: 'deg' }, { vars: { B: '7' }, fns: { g: { params: ['x'], body: 'x^2+1' } } }); expect(text('print(B + 1, sin(30), g(3), asin(1))', {}, s)).toEqual(['8 1/2 10 90']); expect(text('import math\nprint(math.sin(math.pi / 2))', {}, s)).toEqual(['1']); expect(text('print(sin(float(30)))', {}, s)[0]).toMatch(/^0\.5/) })
  it('plots, points and memory', () => {
    const r = go('for k in range(1, 4):\n    plot(k*x**2)\n    point(k, k**2)\nplot(x**2 + y**2 == 4, sin(x))\nt = 1/3\nsave(t)\nsave(t, "T")'); expect(r.error).toBeUndefined()
    expect(r.plots).toHaveLength(5); expect(r.plots[1]).toMatch(/2.*x\^2/); expect(r.plots[3]).toMatch(/x\^2.*y\^2.*=.*4/); expect(r.points).toEqual([[1, 1], [2, 4], [3, 9]]); expect(r.saved).toEqual([{ name: 't', text: '1/3' }, { name: 'T', text: '1/3' }])
  })
  it('a graph in degrees keeps its formula, and x is the letter even when x has a value', () => { const s = scope({ angle: 'deg' }); expect(go('x = 3\ndef f(t):\n    return 2*sin(t)\nplot(f(x), sin(30)*x)', {}, undefined, s).plots.map(p => p.replace(/\s/g, ''))).toEqual(['2*sin(x)', expect.stringMatching(/x/)]) })
  it('loops thousands of times quickly', () => { const t = Date.now(); expect(text('s = 0\nfor k in range(1, 100001):\n    if k % 3 == 0 or k % 5 == 0:\n        s += k\nprint(s)')).toEqual(['2333416668']); expect(Date.now() - t).toBeLessThan(4000) })
})

describe('Python style: input', () => {
  const p = 'n = int(input("How many?", 10))\nname = input("Name", "Ana")\na = input()\nprint(n + 1, name, a)'
  it('finds the questions, also in an unfinished program', () => { expect(asksIn(`${p}\nif (`, true)).toEqual([{ name: 'n', label: 'How many?', or: '10', line: 1 }, { name: 'name', label: 'Name', or: 'Ana', line: 2 }, { name: 'a', label: 'a', or: '', line: 3 }]) })
  it('uses the answers', () => { expect(text(p, { a: '1/2' })).toEqual(['11 Ana 1/2']); expect(text(p, { n: '2', name: 'Bo Li', a: '[1, 2]' })).toEqual(['3 Bo Li [1, 2]']); fails(p, 3, /Fill in/); fails(p, 1, /int cannot read "two"/, { n: 'two', a: '1' }) })
  it('two on one line, and not in a loop', () => { expect(text('a, b = input("a", 1), input("b", 2)\nprint(a, b)')).toEqual(['1 2']); fails('while True:\n    n = input("n", 1)', 2, /loop/) })
})

describe('Python style: errors name the line and say what to write', () => {
  it.each<[string, number, RegExp]>([
    ['x = 1\nif x > 0\n    print(x)', 2, /colon/], ['if True:\nprint(1)', 2, /4 spaces/], ['x = 1\n    y = 2', 2, /too far to the right/], ['if True:\n    x = 1\n  y = 2', 3, /line up/], ['x = 1\nif x = 1:\n    pass', 2, /==/], ['else:\n    pass', 1, /no if/],
    ['if True:\n    pass\nelse if False:\n    pass', 3, /elif/], ['print "a"', 1, /print\(x\)/], ['x = 2\nprint x', 2, /brackets/], ['for k from 1 to 3:\n    pass', 1, /range/], ['repeat 4 times\n  print(1)', 1, /range/], ['if True:\n    pass\nend', 3, /no end/], ['function f(x)\n', 1, /def/],
    ['x = 2x', 1, /2\*x/], ['x = 3(4)', 1, /multiplication/], ['n = 1\nn++', 2, /\+= 1/], ['x = 1 &&  2', 1, /and/], ['x = 3 +', 1, /missing at the end/], ['x = (1 + 2\ny = 3', 1, /not closed/], ['x = 1)', 1, /no beginning/], ['print("abc)', 1, /quotation/], ['x = {1, 2}', 1, /square brackets/],
    ['x = 1\nprint(totl)\ntotal = 2', 2, /Did you mean total/], ['pint(3)', 1, /Did you mean print/], ['print(true)', 1, /capital/], ['L = [1]\nL.push(2)', 2, /has no \.push/], ['L = [1, 2, 3]\nprint(L[3])', 2, /numbered 0 to 2/], ['L = []\nL[0]', 2, /empty/], ['print({"a": 1}["b"])', 1, /no key 'b'/],
    ['x = 1/0', 1, /zero/i], ['print(5 % 0)', 1, /zero/i], ['print("a" + 1)', 1, /str\(x\)/], ['print("3" < 4)', 1, /cannot compare/i], ['print([1, 2] / 2)', 1, /for x in L/], ['if x > 0:\n    pass', 1, /x has no value/], ['x = f(1)\ndef f(a):\n    return a', 1, /further down/], ['def f(a):\n    return a\nf(1, 2)', 3, /takes 1 value/], ['def f(a, b):\n    return a\nf(1)', 3, /b is missing/],
    ['def f():\n    n = n + 1\nn = 1\nf()', 2, /global n/], ['def f(a):\n    return f(a)\nf(1)', 2, /too many times/], ['break', 1, /inside a loop/], ['return 3', 1, /inside a function/], ['class A:\n    pass', 1, /not part/], ['import numpy as np', 1, /not available/], ['math.sqrt(2)', 1, /import math/], ['from math import sqroot', 1, /Did you mean sqrt/],
    ['t = (1, 2)\nt[0] = 3', 2, /tuple cannot be changed/], ['for = 3', 1, /./], ['a, b = 1, 2, 3', 1, /2 names but 3 values/], ['def f():\n    x = 1\nprint(f() + 1)', 3, /None/], ['x = [1, 2, 3]\nx.sort\n', 2, /brackets/], ['solve(x**2 = 4, x)', 1, /==/], ['save(3)', 1, /name of a variable/], ['x = 2\nsave(x, "sin")', 2, /already has a meaning/], ['print(f"{x")', 1, /not closed/], ['plot("a")', 1, /formula/], ['int("3.5")', 1, /whole number/], ['x = 5\nx(2)', 2, /multiply/], ['sin(1, 2)', 1, /takes 1 value/],
  ])('%j', (src, line, m) => { fails(src, line, m) })
  it('stops a loop that never ends and keeps the output', () => { const r = go('print(1)\nwhile True:\n    pass', {}, 200); expect(r.stopped).toMatch(/stopped after/); expect(r.out).toHaveLength(1) })
  it('stops endless printing and lists', () => { expect(go('while True:\n    print(1)').out).toHaveLength(2000); expect(go('L = [0] * 10**9').error?.message).toMatch(/too long/) })
  it('stops numbers that grow without end', () => { expect(go('x = 1/3\nfor k in range(40):\n    x = x**2 + 1/7').error?.message).toMatch(/decimals\(\)/); expect(go('x = 3\nwhile True:\n    x = x * x').error?.message).toMatch(/too large/); expect(go('print(2**10**9)').error?.message).toMatch(/too large/) })
})

describe('saved programs in the earlier style', () => {
  const old = 'input n = 3 "How many?"\na, b = 0, 1\nrepeat n times\n  print a\n  a, b = b, a + b\nend'
  const out = (src: string, py: boolean) => { const r = runScript(src, {}, scope(), py); expect(r.error).toBeUndefined(); return r.out.map(o => o.parts.map(p => ('s' in p ? p.s : p.text)).join(' ')) }
  it('run as before, also when pasted into a new program', () => { expect(out(old, false)).toEqual(['0', '1', '1']); expect(out(old, true)).toEqual(['0', '1', '1']); expect(asksIn(old, true)).toEqual([{ name: 'n', or: '3', label: 'How many?', line: 1 }]); expect(out('L = {3, 1}\nL[1]', false)).toEqual(['3']) })
  it('Python code pasted into an earlier program runs as Python', () => { expect(out('for k in range(2):\n    print(k)', false)).toEqual(['0', '1']) })
  it('new and empty programs are Python', () => { expect(isPython('print(1)', true)).toBe(true); expect(isPython('# note', false)).toBe(true); expect(isPython('print 1', false)).toBe(false) })
})

describe('Python style: the examples and the language guide', () => {
  const last = (n: string) => { const v = text(SAMPLES.find(s => s.name === n)!.src); return v[v.length - 1] }
  it.each(SAMPLES.map(s => [s.name, s.src] as const))('%s runs', (_, src) => { const r = go(src); expect(r.error).toBeUndefined(); expect(r.stopped).toBeUndefined(); expect(r.out.length).toBeGreaterThan(0) })
  it('the examples give the right answers', () => {
    expect(last('Fibonacci')).toMatch(/1\.618/); expect(last('Euclid')).toMatch(/21$/); expect(last('Collatz')).toMatch(/111$/); expect(last('Prime numbers')).toMatch(/15$/); expect(Number(last('Newton’s method').split(' ')[1])).toBeCloseTo(2.0945514815, 9); expect(Number(last('Estimate π').split(' ')[1])).toBeCloseTo(3.14, 0); expect(last('Savings')).toBe('Year 10: 13,206.79'); expect(last('Marks')).toBe('Best: Ana')
    expect(go(SAMPLES.find(s => s.name === 'Taylor polynomials')!.src).plots).toHaveLength(5)
  })
  it.each(LESSONS.filter(l => l.code).map(l => [l.title, l] as const))('lesson: %s', (_, l) => { expect(text(l.code!)).toEqual(l.out); if (l.draws) { const r = go(l.code!); expect(l.draws).toBe(`${r.points.length} points, and ${r.plots.length} graphs for 2D Graph`) } })
  it('the guide explains every word of the language', () => { const all = LESSONS.map(l => [l.title, ...l.text, l.code, ...(l.rows ?? []).flat()].join(' ')).join(' '); for (const k of PY_WORDS.filter(w => !['as', 'lambda', 'nonlocal', 'is', 'pass', 'None', 'False'].includes(w))) expect(all, k).toMatch(new RegExp(`\\b${k}\\b`)) })
})
