import { bgcd } from './rational'
import { blcm } from './numeric'
export { Q } from './rational'
export const bgcdAll = (a: bigint[]) => a.reduce(bgcd, 0n)
export const blcmAll = (a: bigint[]) => a.reduce(blcm, 1n)
