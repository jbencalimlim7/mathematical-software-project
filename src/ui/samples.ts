/** Example programs. The tests run every one of them. */
export const SAMPLES: { name: string; about: string; src: string }[] = [
  { name: 'Fibonacci', about: 'Two variables that change at the same time', src: `# Each number is the sum of the two before it
n = int(input("How many numbers?", 15))
a, b = 0, 1
for k in range(n):
    print(a)
    a, b = b, a + b
print("The quotient gets close to the golden ratio:", float(b/a))` },
  { name: 'Prime numbers', about: 'A loop, a test and a list', src: `# Collect the primes up to n
n = int(input("Up to", 50))
primes = []
for k in range(2, n + 1):
    if isprime(k):
        primes.append(k)
print(primes)
print("There are", len(primes))` },
  { name: 'Euclid', about: 'A function that finds the greatest common divisor', src: `# The oldest algorithm that is still in use
a = int(input("First number", 1071))
b = int(input("Second number", 462))

def euclid(m, n):
    while n > 0:
        print(f"{m} = {m // n} · {n} + {m % n}")
        m, n = n, m % n
    return m

print("Greatest common divisor:", euclid(a, b))` },
  { name: 'Newton’s method', about: 'Decimals, a loop with break and a function', src: `# Find where x**3 - 2*x - 5 is 0
x = float(input("Start at", 2))
for k in range(1, 21):
    old = x
    x = x - (x**3 - 2*x - 5)/(3*x**2 - 2)
    print(k, x)
    if abs(x - old) < 1e-12:
        break` },
  { name: 'Collatz', about: 'A while loop and a drawing', src: `# Halve even numbers. Turn odd n into 3*n + 1.
n = int(input("Start with", 27))
steps = 0
point(0, n)
while n > 1:
    if n % 2 == 0:
        n = n // 2
    else:
        n = 3*n + 1
    steps += 1
    point(steps, n)
print("Steps to reach 1:", steps)` },
  { name: 'Estimate π', about: 'Random points in a square', src: `# The share of points inside a quarter circle is π/4
from random import random
n = int(input("Points", 5000))
hits = 0
for k in range(n):
    if random()**2 + random()**2 <= 1:
        hits += 1
print("Estimate:", float(4*hits/n))` },
  { name: 'Savings', about: 'Interest that is added every year', src: `# A yearly deposit with compound interest
deposit = float(input("Deposit each year", 1000))
rate = float(input("Interest in percent", 5))
years = int(input("Years", 10))
money = 0
for year in range(1, years + 1):
    money = (money + deposit)*(1 + rate/100)
    print(f"Year {year}: {money:,.2f}")
    point(year, money)
save(money)` },
  { name: 'Taylor polynomials', about: 'Exact algebra in a loop, drawn as graphs', src: `# Sums that get closer to sin(x). Use radians.
p = 0
for k in range(4):
    p += (-1)**k * x**(2*k + 1) / factorial(2*k + 1)
    print(p)
    plot(p)
plot(sin(x))` },
  { name: 'Marks', about: 'A dictionary, a sorted list and an average', src: `# Names and marks. Change them or add your own.
marks = {"Ana": 91, "Ben": 78, "Carla": 85}
for name in sorted(marks, key=lambda n: marks[n], reverse=True):
    print(f"{name:<8}{marks[name]:>4}")
values = list(marks.values())
print("Average:", round(float(mean(values)), 1))
print("Best:", max(marks, key=marks.get))` },
]
