import { MathError } from '../errors'

/** Water and steam at the boiling point, by the supplementary release of the IAPWS on saturation properties (1992): Wagner and Pruss. SI units, with the inner energy and entropy of the water at the triple point as 0. */
export const TC = 647.096, PC = 22.064e6
const RC = 322, T3 = 273.16
const A = [-7.85951783, 1.84408259, -11.7866497, 22.6807411, -15.9618719, 1.80122502], EA = [1, 1.5, 3, 3.5, 4, 7.5]
const B = [1.99274064, 1.09965342, -0.510839303, -1.75493479, -45.5170352, -6.7469445e5], EB = [1 / 3, 2 / 3, 5 / 3, 16 / 3, 43 / 3, 110 / 3]
const C = [-2.0315024, -2.6830294, -5.38626492, -17.2991605, -44.7586581, -63.9201063], EC = [2 / 6, 4 / 6, 8 / 6, 18 / 6, 37 / 6, 71 / 6]
const D = [-5.65134998e-8, 2690.66631, 127.287297, -135.003439, 0.981825814], DA = -1135.905627715, DP = 2319.5246
export interface Boil { T: number; p: number; rl: number; rg: number; hl: number; hg: number; sl: number; sg: number }
export function atTemperature(T: number): Boil {
  if (T < T3 - 0.011 || T > TC) throw new MathError('Water boils only from 0.01 °C to 373.946 °C. Above that there is no difference between water and steam.')
  const t = Math.max(0, 1 - T / TC), q = T / TC, sum = (c: number[], e: number[]) => c.reduce((u, v, i) => u + v * t ** e[i], 0), L = sum(A, EA) / q, p = PC * Math.exp(L), dL = A.reduce((u, v, i) => u + v * EA[i] * t ** (EA[i] - 1), 0), dp = (-p / T) * (L + dL)
  const rl = RC * (1 + sum(B, EB)), rg = RC * Math.exp(sum(C, EC)), al = DA + D[0] * q ** -19 + D[1] * q + D[2] * q ** 4.5 + D[3] * q ** 5 + D[4] * q ** 54.5, ph = DP + (19 / 20) * D[0] * q ** -20 + D[1] * Math.log(q) + (9 / 7) * D[2] * q ** 3.5 + (5 / 4) * D[3] * q ** 4 + (109 / 107) * D[4] * q ** 53.5
  return { T, p, rl, rg, hl: 1000 * al + (T / rl) * dp, hg: 1000 * al + (T / rg) * dp, sl: (1000 * ph) / TC + dp / rl, sg: (1000 * ph) / TC + dp / rg }
}
export function atPressure(p: number): Boil { if (p > PC || p < 611) throw new MathError('Water boils only between 0.00612 bar and 220.64 bar'); let a = T3 - 0.01, b = TC; for (let i = 0; i < 100; i++) { const m = (a + b) / 2; if (atTemperature(m).p > p) b = m; else a = m } return { ...atTemperature((a + b) / 2), p } }
