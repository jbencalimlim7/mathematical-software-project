/**
 * Physical constants, CODATA 2022 values. `u` is the standard uncertainty in the last digits;
 * an empty string marks a value that is exact by definition of the SI.
 */
export interface PhysicalConstant { id: string; tex: string; label: string; value: string; unit: string; u: string; group: string }
const k = (group: string, id: string, tex: string, label: string, value: string, unit: string, u = ''): PhysicalConstant => ({ id, tex, label, value, unit, u, group })
export const PHYSICAL: PhysicalConstant[] = [
  k('Universal', 'c_0', 'c_0', 'Speed of light in vacuum', '299792458', 'm/s'),
  k('Universal', 'h_P', 'h', 'Planck constant', '6.62607015e-34', 'J·s'),
  k('Universal', 'G_N', 'G', 'Newtonian constant of gravitation', '6.67430e-11', 'm³/(kg·s²)', '15'),
  k('Universal', 'eps_0', '\\varepsilon_0', 'Electric constant', '8.8541878188e-12', 'F/m', '14'),
  k('Universal', 'mu_0', '\\mu_0', 'Magnetic constant', '1.25663706127e-6', 'N/A²', '20'),
  k('Universal', 'Z_0', 'Z_0', 'Impedance of vacuum', '376.730313412', 'Ω', '59'),
  k('Electromagnetic', 'q_e', 'e', 'Elementary charge', '1.602176634e-19', 'C'),
  k('Electromagnetic', 'Phi_0', '\\Phi_0', 'Magnetic flux quantum', '2.067833848e-15', 'Wb'),
  k('Electromagnetic', 'mu_B', '\\mu_B', 'Bohr magneton', '9.2740100657e-24', 'J/T', '29'),
  k('Electromagnetic', 'mu_N', '\\mu_N', 'Nuclear magneton', '5.0507837393e-27', 'J/T', '16'),
  k('Electromagnetic', 'R_K', 'R_K', 'von Klitzing constant', '25812.80745', 'Ω'),
  k('Atomic and nuclear', 'm_e', 'm_e', 'Electron mass', '9.1093837139e-31', 'kg', '28'),
  k('Atomic and nuclear', 'm_p', 'm_p', 'Proton mass', '1.67262192595e-27', 'kg', '52'),
  k('Atomic and nuclear', 'm_n', 'm_n', 'Neutron mass', '1.67492750056e-27', 'kg', '85'),
  k('Atomic and nuclear', 'm_u', 'm_u', 'Atomic mass constant', '1.66053906892e-27', 'kg', '52'),
  k('Atomic and nuclear', 'm_mu', 'm_\\mu', 'Muon mass', '1.883531627e-28', 'kg', '42'),
  k('Atomic and nuclear', 'a_0', 'a_0', 'Bohr radius', '5.29177210544e-11', 'm', '82'),
  k('Atomic and nuclear', 'alpha_fs', '\\alpha', 'Fine-structure constant', '7.2973525643e-3', '', '11'),
  k('Atomic and nuclear', 'R_inf', 'R_\\infty', 'Rydberg constant', '10973731.568157', '1/m', '12'),
  k('Atomic and nuclear', 'r_e', 'r_e', 'Classical electron radius', '2.8179403205e-15', 'm', '13'),
  k('Atomic and nuclear', 'lambda_C', '\\lambda_C', 'Compton wavelength', '2.42631023538e-12', 'm', '76'),
  k('Physico-chemical', 'N_A', 'N_A', 'Avogadro constant', '6.02214076e23', '1/mol'),
  k('Physico-chemical', 'k_B', 'k_B', 'Boltzmann constant', '1.380649e-23', 'J/K'),
  k('Physico-chemical', 'R_gas', 'R', 'Molar gas constant', '8.31446261815324', 'J/(mol·K)'),
  k('Physico-chemical', 'F_c', 'F', 'Faraday constant', '96485.3321233100184', 'C/mol'),
  k('Physico-chemical', 'sigma_SB', '\\sigma', 'Stefan-Boltzmann constant', '5.670374419e-8', 'W/(m²·K⁴)'),
  k('Physico-chemical', 'b_W', 'b', 'Wien displacement constant', '2.897771955e-3', 'm·K'),
  k('Physico-chemical', 'V_m', 'V_m', 'Molar volume of ideal gas (273.15 K, 101.325 kPa)', '22.41396954e-3', 'm³/mol'),
  k('Adopted', 'g_n', 'g_n', 'Standard acceleration of gravity', '9.80665', 'm/s²'),
  k('Adopted', 'atm_0', '\\mathrm{atm}', 'Standard atmosphere', '101325', 'Pa'),
  k('Adopted', 'T_0', 'T_0', 'Zero of the Celsius scale', '273.15', 'K'),
]
