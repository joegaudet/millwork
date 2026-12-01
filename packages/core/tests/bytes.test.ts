import { expect, test } from 'vitest'

import { bytes, onInvalid } from '../src/index.js'
import { withinCpu } from './cpu-time.js'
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

test('bytes rejects long bad input fast (no ReDoS)', () => {
  onInvalid(() => {})
  try {
    const bad = `${'='.repeat(50_000)}x`
    withinCpu(200, () => expect(bytes.hydrate(bad, { encoding: 'base64url' })).toBeUndefined())
    withinCpu(200, () => expect(bytes.hydrate(`${'A'.repeat(50_000)}!`)).toBeUndefined())
    expect(bytes.hydrate('AAA=', { encoding: 'base64url' })).toEqual(new Uint8Array([0, 0]))
    expect(bytes.hydrate('AA==', { encoding: 'base64url' })).toEqual(new Uint8Array([0]))
    expect(bytes.hydrate('AA=', { encoding: 'base64url' })).toBeUndefined()
    expect(bytes.hydrate('AAA')).toBeUndefined()
    expect(bytes.hydrate('A===')).toBeUndefined()
  } finally {
    onInvalid(undefined)
  }
})

test('bytes reads 10M chars of valid base64 with no stack overflow', () => {
  const errors: unknown[] = []
  onInvalid(report => errors.push(report.error))
  try {
    // A CI runner takes about 1.1 s of CPU to decode 10M chars. The limit catches a return to
    // the old behaviour (a stack overflow, or a regex that does not run in linear time).
    const value = withinCpu(5000, () => bytes.hydrate('A'.repeat(10_000_000)))
    expect(errors.map(String)).toEqual([])
    expect(value?.length).toBe(7_500_000)
  } finally {
    onInvalid(undefined)
  }
  // The CPU-time limit above is the real check. A machine under load can need more wall-clock
  // time than the default 5 s to build and decode a 10M-char string.
}, 30_000)
