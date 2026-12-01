import { expect, test } from 'vitest'

import { ulid, ulidTime } from '../src/index.js'
import { conformance } from './conformance.js'

test('ulidTime reads the timestamp of a ULID', () => {
  expect(ulidTime('01ARYZ6S41TSV4RRFFQ69G5FAV')).toBe(1469918176385)
  expect(ulid.equals('01arz3ndektsv4rrffq69g5fav', '01ARZ3NDEKTSV4RRFFQ69G5FAV')).toBe(true)
})

conformance(ulid, {
  samples: [
    { raw: '01ARZ3NDEKTSV4RRFFQ69G5FAV' },
    { raw: '01arz3ndektsv4rrffq69g5fav', canonical: '01ARZ3NDEKTSV4RRFFQ69G5FAV' },
  ],
  bad: ['01ARZ3NDEKTSV4RRFFQ69G5FA', '81ARZ3NDEKTSV4RRFFQ69G5FAV', '01ARZ3NDEKTSV4RRFFQ69G5FAU', 1],
})
