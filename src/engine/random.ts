import { randomSource } from './chance'

/** The one source of chance for calculations and programs. With a start number, the same numbers come again. */
let source = randomSource()
export const chance = () => source()
/** Runs `f` with chance that starts at `seed`. Without a seed, chance stays as it is. */
export function seeded<T>(seed: string | undefined, f: () => T): T {
  if (!seed) return f()
  const before = source
  source = randomSource(seed)
  try { return f() } finally { source = before }
}
