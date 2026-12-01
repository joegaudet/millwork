import { describe, expect, test } from 'vitest'
import { parsePhoneNumber } from 'libphonenumber-js'
import { PhoneNumber } from 'libphonenumber-js/core'
import max from 'libphonenumber-js/max/metadata'

import { codecs, phone } from '../src/index.js'
import { conformance } from '../../core/tests/conformance.js'

conformance(phone, {
  samples: [
    { raw: '+14165551234' },
    { raw: '+442071838750' },
    { raw: '+1 (416) 555-1234', canonical: '+14165551234' },
    { raw: '(416) 555-1234', options: { defaultCountry: 'CA' }, canonical: '+14165551234' },
    { raw: '020 7183 8750', options: { defaultCountry: 'GB' }, canonical: '+442071838750' },
    { raw: '+14165551234', options: { metadata: max } },
  ],
  bad: ['', 'abc', '+1 234', '(416) 555-1234', 4165551234, {}],
})

describe('phone', () => {
  test('hydrate gives a libphonenumber-js PhoneNumber', () => {
    const value = phone.hydrate('+14165551234')
    expect(value).toBeInstanceOf(PhoneNumber)
    expect(value?.country).toBe('CA')
    expect(value?.formatInternational()).toBe('+1 416 555 1234')
  })

  test('the metadata option takes another metadata flavour', () => {
    const value = phone.hydrate('+14165551234', { metadata: max })
    expect(value?.getType()).toBe('FIXED_LINE_OR_MOBILE')
  })

  test('the frozen value keeps its methods', () => {
    const value = phone.hydrate('+14165551234')
    expect(value?.isValid()).toBe(true)
    expect(value?.formatNational()).toBe('(416) 555-1234')
    expect(value?.getURI()).toBe('tel:+14165551234')
    expect(value?.getPossibleCountries()).toEqual(['CA'])
  })

  test('isValue accepts a PhoneNumber from the main libphonenumber-js entry', () => {
    expect(phone.isValue(parsePhoneNumber('+14165551234'))).toBe(true)
  })

  test('equals compares the E.164 number', () => {
    const a = phone.hydrate('+1 416 555 1234')
    const b = phone.hydrate('(416) 555-1234', { defaultCountry: 'CA' })
    const c = phone.hydrate('+14165551235')
    expect(a && b && phone.equals(a, b)).toBe(true)
    expect(a && c && phone.equals(a, c)).toBe(false)
  })

  test('isValue accepts PhoneNumber objects only', () => {
    expect(phone.isValue(phone.hydrate('+14165551234'))).toBe(true)
    expect(phone.isValue('+14165551234')).toBe(false)
    expect(() => phone.serialize('+14165551234' as never)).toThrow(TypeError)
  })

  test('codecs is keyed by codec name', () => {
    expect(codecs).toEqual({ phone })
  })
})
