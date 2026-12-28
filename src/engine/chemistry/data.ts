import { MathError } from '../errors'
import { formula, RG } from './elements'

/** Tables of substances. Critical values and heat capacities follow Smith, Van Ness and Abbott; Antoine constants are the usual ones for mmHg and °C. */
const rows = (t: string) => t.trim().split('\n').map(l => l.split('|').map(q => q.trim()))
/** id | name | Tc (K) | pc (bar) | acentric factor */
export const CRITICAL = rows(`ch4|methane|190.6|45.99|0.012
c2h6|ethane|305.3|48.72|0.1
c3h8|propane|369.8|42.48|0.152
c4h10|butane|425.1|37.96|0.2
c5h12|pentane|469.7|33.7|0.252
c6h14|hexane|507.6|30.25|0.301
c2h4|ethylene|282.3|50.4|0.087
c3h6|propylene|365.6|46.65|0.14
c6h6|benzene|562.2|48.98|0.21
c7h8|toluene|591.8|41.06|0.262
ch3oh|methanol|512.6|80.97|0.564
c2h5oh|ethanol|513.9|61.48|0.645
acetone|acetone|508.2|47.01|0.307
h2o|water|647.1|220.55|0.345
nh3|ammonia|405.7|112.8|0.253
co2|carbon dioxide|304.2|73.83|0.224
co|carbon monoxide|132.9|34.99|0.048
n2|nitrogen|126.2|34|0.038
o2|oxygen|154.6|50.43|0.022
h2|hydrogen|33.19|13.13|-0.216
ar|argon|150.9|48.98|0
h2s|hydrogen sulfide|373.5|89.63|0.094
so2|sulfur dioxide|430.8|78.84|0.245
cl2|chlorine|417.2|77.1|0.069
r134a|R-134a|374.2|40.59|0.327`).map(q => ({ id: q[0], name: q[1], Tc: Number(q[2]), pc: Number(q[3]) * 1e5, w: Number(q[4]) }))

/** id | name | formula | A | B | C | lowest °C | highest °C, for log10(p/mmHg) = A - B/(C + t) */
export const ANTOINE = rows(`water|water|H2O|8.07131|1730.63|233.426|1|100
methanol|methanol|CH3OH|8.08097|1582.271|239.726|15|84
ethanol|ethanol|C2H5OH|8.20417|1642.89|230.3|-20|93
propanol|2-propanol|C3H7OH|8.11778|1580.92|219.61|0|101
acetone|acetone|C3H6O|7.11714|1210.595|229.664|-13|55
aceticacid|acetic acid|CH3COOH|7.38782|1533.313|222.309|17|157
ethylacetate|ethyl acetate|C4H8O2|7.10179|1244.95|217.881|16|76
chloroform|chloroform|CHCl3|6.95465|1170.966|226.232|-10|60
propane|propane|C3H8|6.80398|803.81|246.99|-108|-25
butane|butane|C4H10|6.80896|935.86|238.73|-78|19
pentane|pentane|C5H12|6.87632|1075.78|233.205|-50|58
hexane|hexane|C6H14|6.87601|1171.17|224.41|-25|92
heptane|heptane|C7H16|6.89677|1264.9|216.54|-2|124
octane|octane|C8H18|6.91868|1351.99|209.15|19|152
cyclohexane|cyclohexane|C6H12|6.8413|1201.53|222.65|20|81
benzene|benzene|C6H6|6.90565|1211.033|220.79|8|103
toluene|toluene|C7H8|6.95464|1344.8|219.482|6|137
ethylbenzene|ethylbenzene|C8H10|6.95719|1424.255|213.21|26|164
styrene|styrene|C8H8|7.14016|1574.51|224.09|32|82
oxylene|o-xylene|C8H10|6.99891|1474.679|213.69|32|172
pxylene|p-xylene|C8H10|6.99052|1453.43|215.307|27|166`).map(q => ({ id: q[0], name: q[1], f: q[2], A: Number(q[3]), B: Number(q[4]), C: Number(q[5]), lo: Number(q[6]), hi: Number(q[7]) }))
export type Liquid = (typeof ANTOINE)[number]
const MM = 101325 / 760
/** Vapor pressure in Pa at T in kelvin, and the way back. */
export const vapor = (q: Liquid, T: number) => { const t = T - 273.15; return t <= -q.C + 1 ? 0 : 10 ** (q.A - q.B / (q.C + t)) * MM }
export const boiling = (q: Liquid, p: number) => { const d = q.A - Math.log10(p / MM); if (d <= 0) throw new MathError(`${q.name} has no boiling point at this pressure`); return q.B / d - q.C + 273.15 }
export const liquid = (t: string): Liquid => { const k = t.trim().toLowerCase().replace(/[\s-]/g, ''), q = ANTOINE.find(z => z.id === k || z.name.replace(/[\s-]/g, '') === k || z.f.toLowerCase() === k); if (!q) throw new MathError(`There are no vapor data for ${t.trim()}. The list has ${ANTOINE.map(z => z.name).join(', ')}.`); return q }

/** formula | state | ΔHf | ΔGf in kJ/mol at 25 °C | A | 10³B | 10⁶C | 10⁻⁵D, for cp/R = A + BT + CT² + D/T² */
const FORM = rows(`H2|g|0|0|3.249|0.422|0|0.083
O2|g|0|0|3.639|0.506|0|-0.227
N2|g|0|0|3.28|0.593|0|0.04
Cl2|g|0|0|4.442|0.089|0|-0.344
C|s|0|0|1.771|0.771|0|-0.867
S|s|0|0|4.114|-1.728|0|-0.783
Fe|s|0|0|3.02
Al|s|0|0|2.93
Cu|s|0|0|2.94
Mg|s|0|0|2.99
Zn|s|0|0|3.05
Ca|s|0|0|3.12
Na|s|0|0|3.39
Si|s|0|0|2.41
CH4|g|-74.52|-50.46|1.702|9.081|-2.164|0
C2H6|g|-83.82|-31.855|1.131|19.225|-5.561|0
C3H8|g|-104.68|-24.29|1.213|28.785|-8.824|0
C4H10|g|-125.79|-16.57|1.935|36.915|-11.402|0
C2H4|g|52.51|68.46|1.424|14.394|-4.392|0
C3H6|g|19.71|62.205|1.637|22.706|-6.915|0
C2H2|g|227.48|209.97|6.132|1.952|0|-1.299
C6H6|g|82.93|129.665|-0.206|39.064|-13.301|0
C7H8|g|50.17|122.05|0.29|47.052|-15.716|0
C8H10|g|29.92|130.89|1.124|55.38|-18.476|0
C8H8|g|147.36|213.9|2.05|50.192|-16.662|0
CH3OH|g|-200.66|-161.96|2.211|12.216|-3.45|0
CH3OH|l|-238.66|-166.27|9.75
C2H5OH|g|-235.1|-168.49|3.518|20.001|-6.002|0
C2H5OH|l|-277.69|-174.78|13.52
CH3COOH|l|-484.5|-389.9|14.82
H2O|l|-285.83|-237.129|8.712|1.25|-0.18|0
H2O|g|-241.818|-228.572|3.47|1.45|0|0.121
H2O2|l|-187.78|-120.35|10.74
CO|g|-110.525|-137.169|3.376|0.557|0|-0.031
CO2|g|-393.509|-394.359|5.457|1.045|0|-1.157
NH3|g|-46.11|-16.45|3.578|3.02|0|-0.186
NO|g|90.25|86.55|3.387|0.629|0|0.014
NO2|g|33.18|51.31|4.982|1.195|0|-0.792
N2O|g|82.05|104.2|5.328|1.214|0|-0.928
N2O4|g|9.16|97.54|11.66|2.257|0|-2.787
HCl|g|-92.307|-95.299|3.156|0.623|0|0.151
H2S|g|-20.63|-33.56|3.931|1.49|0|-0.232
SO2|g|-296.83|-300.194|5.699|0.801|0|-1.015
SO3|g|-395.72|-371.06|8.06|1.056|0|-2.028
HNO3|l|-174.1|-80.71|13.22
H2SO4|l|-813.989|-690.003|16.7
C6H12O6|s|-1273.3|-910.4|26.3
CaCO3|s|-1206.92|-1128.79|12.572|2.637|0|-3.12
CaO|s|-635.09|-604.03|6.104|0.443|0|-1.047
Ca(OH)2|s|-986.09|-898.49|10.52
NaCl|s|-411.153|-384.138|5.526|1.963|0|0
NaOH|s|-425.609|-379.494|0.121|16.316|0|1.948
Na2CO3|s|-1130.68|-1044.44|13.51
Fe2O3|s|-824.2|-742.2|11.812|9.697|0|-1.976
Fe3O4|s|-1118.4|-1015.4|17.25
Al2O3|s|-1675.7|-1582.3|9.5
SiO2|s|-910.94|-856.64|4.871|5.365|0|-1.001
MgO|s|-601.6|-569.3|4.47
CuO|s|-157.3|-129.7|5.09`)
export interface Thermo { f: string; state: string; H: number; G: number; cp: number[] }
export const THERMO: Thermo[] = FORM.map(q => ({ f: q[0], state: q[1], H: Number(q[2]) * 1000, G: Number(q[3]) * 1000, cp: [Number(q[4]), Number(q[5] ?? 0) / 1e3, Number(q[6] ?? 0) / 1e6, Number(q[7] ?? 0) * 1e5] }))
export const T0 = 298.15
export const cpOf = (q: Thermo, T: number) => RG * (q.cp[0] + q.cp[1] * T + q.cp[2] * T * T + q.cp[3] / T / T)
/** Enthalpy above 25 °C, and entropy above 25 °C, in J/mol and J/(mol·K). */
export const rise = ({ cp: [a, b, c, d] }: Thermo, T: number) => RG * (a * (T - T0) + (b / 2) * (T * T - T0 * T0) + (c / 3) * (T ** 3 - T0 ** 3) - d * (1 / T - 1 / T0))
export const turn = ({ cp: [a, b, c, d] }: Thermo, T: number) => RG * (a * Math.log(T / T0) + b * (T - T0) + (c / 2) * (T * T - T0 * T0) - (d / 2) * (1 / T / T - 1 / T0 / T0))
/** Looks up a substance. Without a state in the formula, water counts as steam above 100 °C and as liquid below, and everything else as its first entry. */
export function lookup(src: string, T: number): Thermo {
  const f = formula(src), all = THERMO.filter(q => q.f === f.src), fit = f.state ? all.find(q => q.state === f.state) : f.src === 'H2O' ? all.find(q => q.state === (T > 373.15 ? 'g' : 'l')) : all[0]
  if (!fit) throw new MathError(all.length ? `There are data for ${f.src} only as ${all.map(q => q.state).join(' and ')}` : `There are no heat data for ${f.src} in the table`); return fit
}
