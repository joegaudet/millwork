import { expect, test } from 'vitest'

import { geohash } from '../src/geohash.js'
import { conformance } from '../../core/tests/conformance.js'

test('geohash decodes to a frozen point with its error and precision', () => {
  const value = geohash.hydrate('dpz83d')!
  expect(value.lat).toBeCloseTo(43.6514, 4)
  expect(value.lng).toBeCloseTo(-79.3817, 4)
  expect(value.error.lat).toBeCloseTo(0.00275, 5)
  expect(value.precision).toBe(6)
  expect(Object.isFrozen(value)).toBe(true)
  expect(Object.isFrozen(value.error)).toBe(true)
})

test('geohash writes with the precision option, or with the precision it read', () => {
  const value = geohash.hydrate('dpz83d')!
  expect(geohash.serialize(value)).toBe('dpz83d')
  expect(geohash.serialize(value, { precision: 4 })).toBe('dpz8')
})

test('geohash equals compares the point and the precision', () => {
  expect(geohash.equals(geohash.hydrate('dpz83d')!, geohash.hydrate('DPZ83D')!)).toBe(true)
  expect(geohash.equals(geohash.hydrate('dpz83d')!, geohash.hydrate('dpz83')!)).toBe(false)
})

// A smaller `precision` on write makes a larger cell, so that round trip is not equal. The
// test above covers it.
conformance(geohash, {
  samples: [{ raw: 'dpz83d' }, { raw: 'u4pruydqqvj' }, { raw: 'DPZ8', canonical: 'dpz8' }],
  bad: ['', 'ilo', 'dpz-83', 'a'.repeat(13), 5, {}],
})
