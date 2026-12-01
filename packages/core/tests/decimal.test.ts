import { describe, expect, test, vi } from 'vitest'

import { Decimal, decimal, onInvalid } from '../src/index.js'
import { conformance } from './conformance.js'

describe('Decimal', () => {
  test('keeps the exact digits and the scale', () => {
    const d = Decimal.from('123.4500')
    expect(d.toString()).toBe('123.4500')
    expect(d.scale).toBe(4)
    expect(Decimal.from('0.1').toString()).toBe('0.1')
    expect(Decimal.from('1e3').toString()).toBe('1000')
    expect(Decimal.from('-.5').toString()).toBe('-0.5')
    expect(Decimal.from(0.1).toString()).toBe('0.1')
    expect(Decimal.from('9007199254740993.01').toString()).toBe('9007199254740993.01')
  })

  test('equals and compare ignore trailing zeros', () => {
    expect(Decimal.from('1.50').equals(Decimal.from('1.5'))).toBe(true)
    expect(Decimal.from('1.5').compare(Decimal.from('1.49'))).toBe(1)
    expect(Decimal.from('-2').compare(Decimal.from('1'))).toBe(-1)
  })

  test('toFixed pads, and throws when it would drop digits', () => {
    expect(Decimal.from('1.5').toFixed(3)).toBe('1.500')
    expect(Decimal.from('1.500').toFixed(1)).toBe('1.5')
    expect(() => Decimal.from('1.55').toFixed(1)).toThrow(RangeError)
  })

  test('movePoint multiplies by a power of ten, exactly', () => {
    expect(Decimal.from('7.5').movePoint(-2).toString()).toBe('0.075')
    expect(Decimal.from('0.0750').movePoint(4).toString()).toBe('750')
    expect(Decimal.from('12').movePoint(2).toString()).toBe('1200')
  })

  test('is immutable and rejects bad text', () => {
    expect(Object.isFrozen(Decimal.from('1'))).toBe(true)
    expect(() => Decimal.from('1.2.3')).toThrow(TypeError)
    expect(() => Decimal.from(Number.NaN)).toThrow(TypeError)
  })
})

test('decimal: option scale on serialize', () => {
  expect(decimal.serialize(Decimal.from('1.5'), { scale: 2 })).toBe('1.50')
  expect(() => decimal.serialize(Decimal.from('1.555'), { scale: 2 })).toThrow(RangeError)
})

conformance(decimal, {
  samples: [
    { raw: '123.4500' },
    { raw: '-0.001' },
    { raw: '42' },
    { raw: 1.25, canonical: '1.25' },
    { raw: '+1e2', canonical: '100' },
    { raw: '1.5', options: { scale: 3 }, canonical: '1.500' },
  ],
  bad: ['abc', '', '1.2.3', '1,5', Number.POSITIVE_INFINITY, true, {}],
})

describe('a huge exponent is bad input', () => {
  test('hydrate gives undefined fast and reports it; |exponent| up to 1000 is fine', () => {
    const report = vi.fn()
    onInvalid(report)
    try {
      const start = performance.now()
      expect(decimal.hydrate('1e5000000')).toBeUndefined()
      expect(decimal.hydrate('1e-200000000')).toBeUndefined()
      expect(decimal.hydrate('1E+1001')).toBeUndefined()
      expect(performance.now() - start).toBeLessThan(100)
      expect(report).toHaveBeenCalledTimes(3)
      expect(decimal.hydrate('1e1000')?.toString()).toBe(`1${'0'.repeat(1000)}`)
      expect(decimal.hydrate('1e-1000')?.toString()).toBe(`0.${'0'.repeat(999)}1`)
    } finally {
      onInvalid(undefined)
    }
  })
})
