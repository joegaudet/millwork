import { expect, test } from 'vitest'

import { bigint } from '../src/index.js'
import { conformance } from './conformance.js'

test('bigint keeps digits past 2^53', () => {
  expect(bigint.hydrate('9007199254740993')).toBe(9007199254740993n)
  expect(bigint.serialize(9007199254740993n)).toBe('9007199254740993')
  expect(() => bigint.serialize(1 as unknown as bigint)).toThrow(TypeError)
})

conformance(bigint, {
  samples: [
    { raw: '9007199254740993' },
    { raw: '-12' },
    { raw: 42, canonical: '42' },
    { raw: '+7', canonical: '7' },
  ],
  bad: ['1.5', 'abc', '', 1.5, 2 ** 60, {}],
})
