import { describe, expect, test } from 'vitest'
import Big from 'big.js'
import BigNumber from 'bignumber.js'
import Decimal from 'decimal.js'

import { onInvalid } from '@millwork-ts/core'

import { decimalCodec, type DecimalLike, type DecimalLibrary } from '../src/index.js'
import { conformance } from '../../core/tests/conformance.js'
import { withinCpu } from '../../core/tests/cpu-time.js'

suite('decimal.js', Decimal)
suite('big.js', Big)
suite('bignumber.js', BigNumber)

function suite<T extends DecimalLike>(label: string, lib: DecimalLibrary<T>): void {
  const codec = decimalCodec(lib)

  conformance(codec, {
    samples: [
      { raw: '123.45' },
      { raw: '-0.001' },
      { raw: '123.4500', canonical: '123.45' },
      { raw: '123.4500', options: { scale: 4 } },
      { raw: '1.5', options: { scale: 2 }, canonical: '1.50' },
      { raw: '1e21', canonical: '1000000000000000000000' },
      { raw: '0.0000001' },
      { raw: '9007199254740993.123456789' },
      { raw: 19.99, canonical: '19.99' },
      { raw: 42, canonical: '42' },
    ],
    bad: ['abc', '', '1.2.3', 'NaN', 'Infinity', Number.NaN, Number.POSITIVE_INFINITY, {}, true],
  })

  describe(`decimalCodec(${label})`, () => {
    test('hydrate gives an instance of the library', () => {
      const value = codec.hydrate('1.25')
      expect(value).toBeInstanceOf(lib)
      expect(value?.toString()).toBe('1.25')
    })

    test('the scale option throws a RangeError and does not round', () => {
      const value = codec.hydrate('1.255')
      expect(() => codec.serialize(value, { scale: 2 })).toThrow(RangeError)
      expect(codec.serialize(value, { scale: 3 })).toBe('1.255')
    })

    test('equals ignores trailing zeros', () => {
      const a = codec.hydrate('1.50')
      const b = codec.hydrate('1.5')
      const c = codec.hydrate('1.51')
      expect(a && b && codec.equals(a, b)).toBe(true)
      expect(a && c && codec.equals(a, c)).toBe(false)
    })

    test('isValue accepts instances of the library only', () => {
      expect(codec.isValue(codec.hydrate('1'))).toBe(true)
      expect(codec.isValue('1')).toBe(false)
      expect(() => codec.serialize('1' as never)).toThrow(TypeError)
    })
  })
}

test('the default codec name does not clash with the core decimal codec', () => {
  expect(decimalCodec(Decimal).name).toBe('big-decimal')
})

test('the codec name can be given', () => {
  expect(decimalCodec(Decimal, 'decimal.js').name).toBe('decimal.js')
})

test('a long bad number is rejected fast (no ReDoS)', () => {
  const codec = decimalCodec(Decimal)
  onInvalid(() => {})
  try {
    withinCpu(200, () => expect(codec.hydrate(`${'1'.repeat(50_000)}x`)).toBeUndefined())
    expect(codec.hydrate('1.')?.toString()).toBe('1')
  } finally {
    onInvalid(undefined)
  }
})
