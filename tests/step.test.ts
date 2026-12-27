import { describe, expect, it } from 'vitest'
import { stepText } from '../src/ui/step'

describe('up and down buttons', () => {
  it.each([['3', '4', '2'], ['0', '1', '-1'], ['-1', '0', '-2'], ['', '1', '-1'], ['  7 ', '8', '6'], ['−5', '-4', '-6'], ['+2', '3', '1'],
    ['2.5', '3.5', '1.5'], ['0.5', '1.5', '-0.5'], ['-0.25', '0.75', '-1.25'], ['.5', '1.5', '-0.5'], ['2.50', '3.50', '1.50'], ['0.1', '1.1', '-0.9'],
    ['1/3', '4/3', '-2/3'], ['-1/2', '1/2', '-3/2'], ['-3/3', '0', '-6/3'], ['99999999999999999999', '100000000000000000000', '99999999999999999998']])('%s goes up to %s and down to %s', (t, up, down) => { expect(stepText(t, 1)).toBe(up); expect(stepText(t, -1)).toBe(down) })
  it.each(['a', '2+3i', 'sqrt(2)', '=A1^2', '1/0', '2x', '-', '.', '1e5', '3, 2, 1', '25%'])('has no step for %s', t => expect(stepText(t, 1)).toBeNull())
  it('stops at the limits', () => { expect(stepText('50', 1, 1, 50)).toBe('50'); expect(stepText('1', -1, 1, 50)).toBe('1'); expect(stepText('80', 1, 1, 50)).toBe('50'); expect(stepText('0.5', -1, 0)).toBe('0'); expect(stepText('', -1, 0)).toBe('0') })
})
