/** Ready-made graphs to pick from. Letters listed in `s` become sliders with those starting values. */
export interface Preset { name: string; src: string; s?: Record<string, number>; range?: [string, string] }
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
    { name: 'Region', src: 'y > x^2 - 4' }, { name: 'Point', src: '(2, 3)' }, { name: 'Heart', src: '(x^2 + y^2 - 9)^3 = 9 x^2 y^3/3' },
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
  ],
  Solids: [
    { name: 'Sphere', src: 'x^2 + y^2 + z^2 = 9' }, { name: 'Ellipsoid', src: 'x^2/16 + y^2/9 + z^2/4 = 1' }, { name: 'Cone', src: 'x^2 + y^2 = z^2' }, { name: 'Cylinder', src: 'r = 2' }, { name: 'Wavy cylinder', src: 'r = 2 + cos(2z)' },
    { name: 'Torus', src: '((3 + cos(v)) cos(u), (3 + cos(v)) sin(u), sin(v))' }, { name: 'Spherical', src: 'rho = 3 + sin(4theta) sin(phi)' },
  ],
  Curves: [{ name: 'Helix', src: '(3cos(t), 3sin(t), t/2)', range: ['-2pi', '2pi'] }, { name: 'Vector field', src: 'field(-y, x, z/2)' }],
}
