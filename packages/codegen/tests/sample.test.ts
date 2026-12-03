import { describe, expect, test } from 'vitest'

import { sampleString } from '../src/sample.js'

describe('sampleString', () => {
  test.each([
    ['^[0-9]{5}$', '00000'],
    ['^\\d{3}-\\d{4}$', '000-0000'],
    ['^[A-Z]{2}[0-9]+$', 'AA0'],
    ['^[a-z]+$', 'a'],
    ['^ab?c*$', 'a'],
    ['^[a-z0-9-]{2,4}$', 'aa'],
  ])('a simple pattern %s gives a match: %s', (pattern, sample) => {
    expect(sampleString('x', { pattern })).toBe(sample)
    expect(new RegExp(pattern).test(sample)).toBe(true)
  })

  test('a pattern that it cannot read gives undefined', () => {
    expect(sampleString('x', { pattern: '^(a|b)$' })).toBeUndefined()
  })

  test('with no pattern, the field name fits minLength and maxLength', () => {
    expect(sampleString('id', { minLength: 4 })).toBe('idxx')
    expect(sampleString('description', { maxLength: 4 })).toBe('desc')
    expect(sampleString('name', {})).toBe('name')
  })
})
