/** An error the user can act on. `pos` is a character offset into the input. */
export class MathError extends Error {
  constructor(message: string, public code: 'syntax' | 'domain' | 'dimension' | 'type' | 'limit' | 'unsupported' = 'domain', public pos?: number) {
    super(message)
    this.name = 'MathError'
  }
}

/** Remarks collected while one input is evaluated. Reset by evaluate(). */
export const trace = {
  notes: new Set<string>(),
  numerical: false,
  reset() { this.notes = new Set(); this.numerical = false },
}
