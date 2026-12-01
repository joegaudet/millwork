import { expect, test } from 'vitest'

import { bitflags } from '../src/index.js'
import { conformance } from './conformance.js'

const flags = ['read', 'write', 'admin']

test('bitflags maps bits to names, and the set cannot change', () => {
  const set = bitflags.hydrate(5, { flags }) as Set<string>
  expect([...set]).toEqual(['read', 'admin'])
  expect(() => set.add('write')).toThrow(TypeError)
  expect(bitflags.serialize(new Set(['write']), { flags })).toBe(2)
  expect(() => bitflags.serialize(new Set(['root']), { flags })).toThrow(RangeError)
})

conformance(bitflags, {
  samples: [
    { raw: 0, options: { flags } },
    { raw: 7, options: { flags } },
    { raw: 4, options: { flags } },
  ],
  bad: [8, -1, 1.5, '1'],
  badOptions: { flags },
})
