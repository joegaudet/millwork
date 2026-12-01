import { expect, test, vi } from 'vitest'

import { Decimal, Percent, onInvalid, percent } from '../src/index.js'
import { conformance } from './conformance.js'

test('percent exposes the value as an exact fraction', () => {
  expect(percent.hydrate(7.5, { unit: 'percent' })?.fraction.toString()).toBe('0.075')
  expect(percent.hydrate(750, { unit: 'bps' })?.fraction.toString()).toBe('0.0750')
  expect(percent.hydrate('0.075')?.fraction.toString()).toBe('0.075')
  expect(percent.hydrate(0.075)?.toNumber()).toBe(0.075)
})

test('percent converts between units on serialize', () => {
  const p = Percent.fromFraction(Decimal.from('0.075'))
  expect(percent.serialize(p, { unit: 'bps' })).toBe(750)
  expect(percent.serialize(p, { unit: 'percent', as: 'string' })).toBe('7.5')
  expect(p.equals(Percent.fromFraction(Decimal.from('0.0750')))).toBe(true)
})

conformance(percent, {
  samples: [
    { raw: 0.075 },
    { raw: '0.0750', options: { as: 'string' } },
    { raw: 7.5, options: { unit: 'percent' } },
    { raw: 750, options: { unit: 'bps' } },
    { raw: '12.50', options: { unit: 'percent', as: 'string' } },
  ],
  bad: ['abc', '', '7.5%', Number.NaN, {}],
})

test('a huge exponent is bad input: hydrate gives undefined fast and reports it', () => {
  const report = vi.fn()
  onInvalid(report)
  try {
    const start = performance.now()
    expect(percent.hydrate('1e5000000')).toBeUndefined()
    expect(percent.hydrate('1e-200000000', { unit: 'percent' })).toBeUndefined()
    expect(performance.now() - start).toBeLessThan(100)
    expect(report).toHaveBeenCalledTimes(2)
  } finally {
    onInvalid(undefined)
  }
})
