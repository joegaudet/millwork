import { expect, test } from 'vitest'

import { numberString } from '../src/index.js'
import { conformance } from './conformance.js'

test('number-string reads the special tokens', () => {
  expect(numberString.hydrate('NaN')).toBeNaN()
  expect(numberString.hydrate('Infinity')).toBe(Number.POSITIVE_INFINITY)
  expect(numberString.hydrate('-Infinity')).toBe(Number.NEGATIVE_INFINITY)
  expect(numberString.serialize(Number.NaN)).toBe('NaN')
})

test('number-string keeps the sign of -0', () => {
  expect(numberString.serialize(-0)).toBe('-0')
  expect(Object.is(numberString.hydrate('-0'), -0)).toBe(true)
  expect(numberString.serialize(0)).toBe('0')
})

conformance(numberString, {
  samples: [
    { raw: '42' },
    { raw: '-1.5' },
    { raw: 'NaN' },
    { raw: 'Infinity' },
    { raw: '-Infinity' },
    { raw: '42.0', canonical: '42' },
    { raw: 7, canonical: '7' },
  ],
  bad: ['', ' ', '0x10', 'abc', 'nan', '1,000', true],
})
