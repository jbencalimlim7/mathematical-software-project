/** Ready-made graphs to pick from. Letters listed in `s` become sliders with those starting values. */
export interface Preset { name: string; src: string; s?: Record<string, number>; range?: [string, string]; range2?: [string, string] }
export const COMMON2: Record<string, Preset[]> = {
  Basic: [
    { name: 'Line', src: 'y = m x + b', s: { m: 1, b: 0 } }, { name: 'Parabola', src: 'y = a x^2 + b x + c', s: { a: 1, b: 0, c: -2 } }, { name: 'Vertex form', src: 'y = a (x - h)^2 + k', s: { a: 1, h: 1, k: -2 } },
    { name: 'Cubic', src: 'y = a x^3 + b x', s: { a: 1, b: -3 } }, { name: 'Reciprocal', src: 'y = 1/x' }, { name: 'Square root', src: 'y = sqrt(x)' }, { name: 'Absolute value', src: 'y = abs(x)' }, { name: 'Step', src: 'y = floor(x)' },
    { name: 'Piecewise', src: '{x < 0: -x, x^2}' }, { name: 'x from y', src: 'x = y^2' },
  ],
  Waves: [
    { name: 'Sine', src: 'y = sin(x)' }, { name: 'Cosine', src: 'y = cos(x)' }, { name: 'Tangent', src: 'y = tan(x)' }, { name: 'Sine wave', src: 'y = a sin(b x + c)', s: { a: 2, b: 1, c: 0 } },
    { name: 'Inverse tangent', src: 'y = atan(x)' }, { name: 'Damped wave', src: 'y = 3 e^(-x/4) sin(3x)' },
  ],
  Growth: [
    { name: 'Exponential', src: 'y = e^x' }, { name: 'Growth or decay', src: 'y = a e^(k x)', s: { a: 1, k: 0.5 } }, { name: 'Natural log', src: 'y = ln(x)' }, { name: 'Log base 10', src: 'y = log(x)' },
    { name: 'Logistic', src: 'y = a/(1 + e^(-k x))', s: { a: 4, k: 1 } }, { name: 'Bell curve', src: 'y = a e^(-(x - m)^2/2)', s: { a: 3, m: 0 } }, { name: 'Catenary', src: 'y = cosh(x)' },
  ],
  Shapes: [
    { name: 'Circle', src: 'x^2 + y^2 = 25' }, { name: 'Moving circle', src: '(x - h)^2 + (y - k)^2 = 9', s: { h: 1, k: 1 } }, { name: 'Ellipse', src: 'x^2/25 + y^2/9 = 1' }, { name: 'Hyperbola', src: 'x^2/4 - y^2/9 = 1' },
    { name: 'Region', src: 'y > x^2 - 4' }, { name: 'Point', src: '(2, 3)' }, { name: 'Heart', src: '(x^2 + y^2 - 9)^3 = 9 x^2 y^3/3' }, { name: 'Pointed heart', src: 'x^2 + (5y/4 - sqrt(abs(x)))^2 = 1' },
  ],
  Polar: [
    { name: 'Rose', src: 'r = 4 cos(3theta)' }, { name: 'Heart curve', src: 'r = 2 + 2 cos(theta)' }, { name: 'Spiral', src: 'r = theta/2', range: ['0', '6pi'] }, { name: 'Loop', src: 'r = 1 + 3 cos(theta)' },
  ],
  More: [
    { name: 'Parametric', src: '(5cos(3t), 5sin(2t))' }, { name: 'Cycloid', src: '(t - sin(t), 1 - cos(t))', range: ['-2pi', '2pi'] }, { name: 'Vector field', src: 'field(-y, x)' }, { name: 'Contour map', src: 'sin(x) cos(y)' },
  ],
}
export const COMMON3: Record<string, Preset[]> = {
  Surfaces: [
    { name: 'Waves', src: 'z = sin(x) cos(y)' }, { name: 'Bowl', src: 'z = x^2 + y^2' }, { name: 'Saddle', src: 'z = x^2 - y^2' }, { name: 'Plane', src: 'z = a x + b y', s: { a: 1, b: 1 } }, { name: 'Peak', src: 'z = 3 e^(-(x^2 + y^2)/4)' }, { name: 'Ripple', src: 'z = cos(sqrt(x^2 + y^2))' },
    { name: 'Monkey saddle', src: 'z = (x^3 - 3x y^2)/8' }, { name: 'Two hills', src: 'z = 3x e^(-(x^2 + y^2)/4)' }, { name: 'Sum of waves', src: 'z = sin(a x) + sin(b y)', s: { a: 1, b: 2 } }, { name: 'Half sphere', src: 'z = sqrt(16 - x^2 - y^2)' },
  ],
  Solids: [
    { name: 'Sphere', src: 'x^2 + y^2 + z^2 = 9' }, { name: 'Moving sphere', src: '(x - a)^2 + (y - b)^2 + (z - c)^2 = 4', s: { a: 1, b: 1, c: 0 } }, { name: 'Ellipsoid', src: 'x^2/16 + y^2/9 + z^2/4 = 1' }, { name: 'Cone', src: 'x^2 + y^2 = z^2' }, { name: 'One sheet', src: 'x^2 + y^2 - z^2 = 1' }, { name: 'Two sheets', src: 'z^2 - x^2 - y^2 = 1' },
    { name: 'Cylinder', src: 'x^2 + y^2 = 4' }, { name: 'Torus', src: '(sqrt(x^2 + y^2) - 3)^2 + z^2 = 1' }, { name: 'Wall over a curve', src: 'y = sin(x)' }, { name: 'Gyroid', src: 'sin(x) cos(y) + sin(y) cos(z) + sin(z) cos(x) = 0' }, { name: 'Heart', src: '(x^2 + 9y^2/4 + z^2 - 9)^3 = 3x^2 z^3 + 27y^2 z^3/80' },
  ],
  Parametric: [
    { name: 'Torus', src: '((3 + cos(v)) cos(u), (3 + cos(v)) sin(u), sin(v))' }, { name: 'Möbius strip', src: '((3 + v cos(u/2)) cos(u), (3 + v cos(u/2)) sin(u), v sin(u/2))', range2: ['-1', '1'] }, { name: 'Spiral ramp', src: '(v cos(u), v sin(u), u/2)', range: ['-2pi', '2pi'], range2: ['0', '4'] }, { name: 'Vase', src: '((2 + sin(v)) cos(u), (2 + sin(v)) sin(u), v)', range2: ['-4', '4'] },
    { name: 'Seashell', src: '(e^(u/10) (1 + cos(v)) cos(u)/2, e^(u/10) (1 + cos(v)) sin(u)/2, e^(u/10) sin(v)/2 - e^(u/10) + 2)', range: ['0', '6pi'] }, { name: 'Wavy cylinder', src: 'r = 2 + cos(2z)' }, { name: 'Bumpy ball', src: 'rho = 3 + sin(4theta) sin(phi)' },
  ],
  Curves: [
    { name: 'Helix', src: '(3cos(t), 3sin(t), t/2)', range: ['-2pi', '2pi'] }, { name: 'Knot', src: '((3 + cos(3t)) cos(2t), (3 + cos(3t)) sin(2t), sin(3t))' }, { name: 'Twisted cubic', src: '(t, t^2/2, t^3/6)', range: ['-3', '3'] }, { name: 'Line', src: '(1 + 2t, -1 + t, 3t)', range: ['-2', '2'] }, { name: 'Curve on a sphere', src: '(4cos(t)^2, 4cos(t) sin(t), 4sin(t))' }, { name: 'Points', src: '{(1, 2, 3), (-2, 1, -1), (3, -3, 0)}' },
  ],
  Fields: [{ name: 'Spin and rise', src: 'field(-y, x, z/2)' }, { name: 'Outward', src: 'field(x, y, z)' }, { name: 'Flat field', src: 'field(y, sin(x))' }],
}
