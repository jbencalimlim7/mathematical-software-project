import { expect, it } from 'vitest'
import { type Place, placeVertical } from '../src/ui/cursor'

/** Boxes as the editor draws them, at 25 pixels: depth, item, left, right, top, bottom. An item without a box is an exponent as a whole. */
const line = (s: string): Place[] => s.split(';').map(t => { const [d, item, left, right, top, bottom] = t.trim().split(/\s+/); return { depth: +d, first: item === '_', box: left ? { left: +left, right: +right, top: +top, bottom: +bottom } : null } })
const POWER = line('0 _ 109 110 256 289; 0 x 110 123 263 286; 1 _ 123 124 254 276; 1 2 124 132 255 276; 0 ^2; 0 + 140 159 258 288; 0 1 165 177 258 288')
const FRACTION = line('0 _ 109 110 262 295; 1 _ 112 113 250 283; 1 1 113 125 252 282; 1 _ 112 113 279 312; 1 2 113 125 281 311; 0 f 110 128 258 304; 0 + 134 153 264 294')
const INTEGRAL = line('0 _ 109 110 272 305; 1 _ 123 124 302 324; 1 1 124 132 303 324; 1 _ 134 135 253 275; 1 2 135 143 254 275; 0 int 110 143 272 305; 0 x 148 161 279 302')
const ROOT = line('0 _ 109 110 258 291; 1 _ 116 117 260 276; 1 3 117 122 261 275; 1 _ 133 134 258 291; 1 8 134 146 260 290; 0 r 109 146 257 291')
it.each([
  ['top of a fraction, down', FRACTION, 2, false, 4], ['bottom of a fraction, up', FRACTION, 4, true, 2], ['top of a fraction, up', FRACTION, 2, true, null], ['behind a fraction, up', FRACTION, 5, true, 2], ['behind a fraction, down', FRACTION, 5, false, 4],
  ['base, up to the exponent', POWER, 1, true, 2], ['exponent, down behind the power', POWER, 3, false, 4], ['behind the power, up', POWER, 4, true, 3], ['exponent, up', POWER, 3, true, null], ['far from any part', POWER, 6, true, null],
  ['lower limit, up', INTEGRAL, 2, true, 3], ['upper limit, down', INTEGRAL, 4, false, 2], ['behind the integral sign, up', INTEGRAL, 5, true, 4], ['index of a root, down', ROOT, 2, false, 3],
] as const)('cursor from the %s', (_, p, at, up, to) => expect(placeVertical(p, at, up, 25)).toBe(to))
it('stays where it is in an empty line', () => { for (const up of [true, false]) expect(placeVertical(line('0 _ 109 110 256 289'), 0, up, 25)).toBeNull() })
