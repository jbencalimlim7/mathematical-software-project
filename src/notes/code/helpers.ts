/** Small functions that the code brings along, so that it runs as it is. */
export const HELP: Record<'python' | 'r', Record<string, string>> = {
  python: {
    show: `def show(name, value):
    """Prints an answer, with its decimal value when it is a number."""
    print(name)
    exact = value if isinstance(value, (list, tuple, dict, set, str, np.ndarray)) else sp.sympify(value)
    print("   ", exact)
    if isinstance(exact, sp.Expr) and exact.is_number and not exact.is_Integer:
        print("    =", sp.N(exact, 12))
    if isinstance(exact, list) and exact and all(isinstance(v, sp.Expr) and v.is_number for v in exact):
        print("    =", [sp.N(v, 12) for v in exact])`,
    each: `def each(f, items):
    """Uses a function on every value of a list."""
    return np.array([f(v) for v in items], dtype=object)`,
    values: `def values(*items):
    """All numbers of some lists and values, in one list."""
    out = []
    for v in items:
        out.extend(sp.sympify(q) for q in np.ravel(np.array(v, dtype=object)))
    return out`,
    mean: `def mean(*items):
    v = values(*items)
    return sum(v) / sp.Integer(len(v))`,
    total: `def total(*items):
    return sum(values(*items))`,
    median: `def median(*items):
    v = sorted(values(*items))
    n = len(v)
    return v[n // 2] if n % 2 else (v[n // 2 - 1] + v[n // 2]) / 2`,
    variance: `def variance(*items):
    v = values(*items)
    m = sum(v) / sp.Integer(len(v))
    return sum((q - m)**2 for q in v) / sp.Integer(len(v))`,
    svariance: `def svariance(*items):
    n = len(values(*items))
    return variance(*items) * n / sp.Integer(n - 1)`,
    stdev: `def stdev(*items):
    return sp.sqrt(variance(*items))`,
    sstdev: `def sstdev(*items):
    return sp.sqrt(svariance(*items))`,
    mode: `def mode(*items):
    v = values(*items)
    most = max(v.count(q) for q in v)
    return sorted({q for q in v if v.count(q) == most})`,
    rounded: `def rounded(x, n=0):
    """Rounds to n decimal places, with halves away from zero."""
    k = sp.Integer(10)**n
    return sp.sign(x) * sp.floor(sp.Abs(x) * k + sp.Rational(1, 2)) / k`,
    cut: `def cut(x, n=0):
    """Cuts off the digits after n decimal places."""
    k = sp.Integer(10)**n
    return sp.sign(x) * sp.floor(sp.Abs(x) * k) / k`,
    fraction: `def fraction(x):
    return x - sp.floor(x)`,
    remainder: `def remainder(a, b):
    """The remainder with the sign of the first number."""
    return sp.sign(a) * sp.Mod(sp.Abs(a), sp.Abs(b))`,
    square: `def square(x):
    return sp.Piecewise((1, sp.Mod(x, 2 * sp.pi) < sp.pi), (-1, True))`,
    sawtooth: `def sawtooth(x):
    return sp.Mod(x, 2 * sp.pi) / sp.pi - 1`,
  },
  r: {
    root: `root <- function(x, n) ifelse(x < 0 & n %% 2 == 1, -abs(x)^(1 / n), x^(1 / n))`,
    cut: `cut <- function(x, n = 0) trunc(x * 10^n) / 10^n`,
    rounded: `# Rounds halves away from zero
rounded <- function(x, n = 0) sign(x) * floor(abs(x) * 10^n + 0.5 + 1e-12) / 10^n`,
    remainder: `remainder <- function(a, b) sign(a) * (abs(a) %% abs(b))`,
    gcd: `gcd <- function(a, b) if (b == 0) abs(a) else gcd(b, a %% b)`,
    lcm: `lcm <- function(a, b) abs(a * b) / gcd(a, b)`,
    double_factorial: `double_factorial <- function(n) if (n < 2) 1 else prod(seq(n, 1, by = -2))`,
    prime_factors: `prime_factors <- function(n) {
  out <- c(); p <- 2
  while (p * p <= n) { while (n %% p == 0) { out <- c(out, p); n <- n / p }; p <- p + 1 }
  if (n > 1) c(out, n) else out
}`,
    total: `total <- function(...) sum(c(...))`,
    mode: `mode <- function(...) { v <- table(c(...)); as.numeric(names(v)[v == max(v)]) }`,
    variance: `# Divides by n. The function var() of R divides by n - 1.
variance <- function(...) { v <- c(...); sum((v - mean(v))^2) / length(v) }`,
    svariance: `svariance <- function(...) var(c(...))`,
    stdev: `stdev <- function(...) sqrt(variance(...))`,
    sstdev: `sstdev <- function(...) sd(c(...))`,
    slope: `# The slope of a function, by Richardson extrapolation
slope <- function(f, x) { d <- function(h) (f(x + h) - f(x - h)) / (2 * h); h <- 1e-3 * pmax(1, abs(x)); (64 * d(h / 4) - 20 * d(h / 2) + d(h)) / 45 }`,
    near: `# Newton's method from a starting value
near <- function(f, x) { for (i in 1:100) { s <- f(x) / slope(f, x); x <- x - s; if (abs(s) < 1e-14 * max(1, abs(x))) break }; x }`,
    zeros: `# Real zeros of a function between two limits
zeros <- function(f, a, b, parts = 20011) {
  g <- function(x) suppressWarnings(sapply(x, f)); x <- seq(a, b, length.out = parts); y <- g(x); out <- x[is.finite(y) & y == 0]
  for (i in which(is.finite(y[-1]) & is.finite(y[-parts]) & y[-1] * y[-parts] < 0)) { r <- uniroot(g, x[i + 0:1], tol = 1e-13); if (abs(r$f.root) < 1e-6 * max(1, abs(y[i]))) out <- c(out, r$root) }
  # Places where the curve only touches zero
  for (i in which(is.finite(y))) if (i > 1 && i < parts && is.finite(y[i - 1]) && is.finite(y[i + 1]) && y[i - 1] * y[i + 1] > 0 && abs(y[i]) <= min(abs(y[i - 1]), abs(y[i + 1])) && y[i] != 0) { r <- optimize(function(t) abs(g(t)), x[c(i - 1, i + 1)], tol = 1e-12); if (r$objective < 1e-12) out <- c(out, r$minimum) }
  sort(unique(round(out, 10)))
}`,
    mpower: `mpower <- function(A, n) { if (n < 0) { A <- solve(A); n <- -n }; R <- diag(nrow(A)); while (n > 0) { if (n %% 2 == 1) R <- R %*% A; A <- A %*% A; n <- n %/% 2 }; R }`,
    rref: `rref <- function(A) {
  r <- 1
  for (j in seq_len(ncol(A))) {
    if (r > nrow(A)) break
    p <- which.max(abs(A[r:nrow(A), j])) + r - 1
    if (abs(A[p, j]) < 1e-12) next
    A[c(r, p), ] <- A[c(p, r), ]; A[r, ] <- A[r, ] / A[r, j]
    for (i in seq_len(nrow(A))) if (i != r) A[i, ] <- A[i, ] - A[i, j] * A[r, ]
    r <- r + 1
  }
  A
}`,
    pinv: `pinv <- function(A) { s <- svd(A); k <- s$d > 1e-12 * max(s$d); s$v[, k, drop = FALSE] %*% (t(s$u[, k, drop = FALSE]) / s$d[k]) }`,
    expm: `expm <- function(A) { k <- max(0, ceiling(log2(max(rowSums(abs(A)), 1e-300))) + 4); B <- A / 2^k; S <- P <- diag(nrow(A)); for (i in 1:18) { P <- P %*% B / i; S <- S + P }; for (i in seq_len(k)) S <- S %*% S; S }`,
    cross: `cross <- function(a, b) c(a[2] * b[3] - a[3] * b[2], a[3] * b[1] - a[1] * b[3], a[1] * b[2] - a[2] * b[1])`,
    unit: `unit <- function(a) a / sqrt(sum(a^2))`,
    angle: `angle <- function(a, b) acos(sum(a * b) / sqrt(sum(a^2) * sum(b^2)))`,
    sinc: `sinc <- function(x) ifelse(x == 0, 1, sin(pi * x) / (pi * x))`,
    square: `square <- function(x) ifelse(x %% (2 * pi) < pi, 1, -1)`,
    sawtooth: `sawtooth <- function(x) (x %% (2 * pi)) / pi - 1`,
  },
}
/** What a helper needs: packages, and other helpers with a colon in front. */
export const NEEDS: Record<'python' | 'r', Record<string, string[]>> = {
  python: { show: ['sp', 'np'], each: ['np'], values: ['sp', 'np'], mean: [':values'], total: [':values'], median: [':values'], variance: [':values'], svariance: [':variance'], stdev: [':variance'], sstdev: [':svariance'], mode: [':values'], rounded: ['sp'], cut: ['sp'], fraction: ['sp'], remainder: ['sp'], square: ['sp'], sawtooth: ['sp'] },
  r: { near: [':slope'], lcm: [':gcd'], stdev: [':variance'] },
}
