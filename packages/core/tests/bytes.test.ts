import { expect, test } from 'vitest'

import { bytes } from '../src/index.js'
import { conformance } from './conformance.js'

test('bytes reads base64, base64url and hex', () => {
  const data = new Uint8Array([0xfb, 0xff, 0x00, 0x10])
  expect(bytes.hydrate('+/8AEA==')).toEqual(data)
  expect(bytes.hydrate('-_8AEA', { encoding: 'base64url' })).toEqual(data)
  expect(bytes.hydrate('FBFF0010', { encoding: 'hex' })).toEqual(data)
  expect(bytes.serialize(data, { encoding: 'hex' })).toBe('fbff0010')
  expect(bytes.equals(data, new Uint8Array([0xfb, 0xff, 0x00, 0x10]))).toBe(true)
  expect(bytes.equals(data, new Uint8Array([0xfb]))).toBe(false)
})

conformance(bytes, {
  samples: [
    { raw: 'aGVsbG8=' },
    { raw: '' },
    { raw: 'aGVsbG8', options: { encoding: 'base64url' } },
    { raw: '68656c6c6f', options: { encoding: 'hex' } },
  ],
  bad: ['a', 'aGVsbG8', '@@@@', 42],
  frozen: false,
})

conformance(bytes, { samples: [], bad: ['abc', 'zz'], badOptions: { encoding: 'hex' } })
