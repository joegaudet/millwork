import { DateTime, Duration, Interval } from 'luxon'
import { describe, expect, test, vi } from 'vitest'

import * as luxon from '../src/index.js'
import { withinCpu } from '../../core/tests/cpu-time.js'
import { familyConformance } from './family-conformance.js'

familyConformance(luxon.luxonFamily, { precision: 'ms', keepsOffset: true, frozen: false })

describe('luxon codecs', () => {
  test('each codec is a named export and in `codecs`, with a plain and a prefixed key', () => {
    expect(luxon.codecs.date).toBe(luxon.date)
    expect(luxon.codecs['luxon:date']).toBe(luxon.date)
    expect(luxon.codecs['zoned-datetime']).toBe(luxon.zonedDateTime)
    expect(luxon.codecs['luxon:interval']).toBe(luxon.interval)
    expect(luxon.date.name).toBe('luxon:date')
    expect(Object.keys(luxon.codecs)).toHaveLength(18)
  })

  test('the family gives the same codecs', () => {
    expect(luxon.luxonFamily.date()).toBe(luxon.date)
    expect(luxon.luxonFamily.datetime()).toBe(luxon.datetime)
  })

  test('values are luxon types', () => {
    expect(luxon.date.hydrate('2026-12-01')).toBeInstanceOf(DateTime)
    expect(luxon.duration.hydrate('PT1H')).toBeInstanceOf(Duration)
    expect(luxon.interval.hydrate('2026-12-01T14:30:00Z/2026-12-01T15:30:00Z')).toBeInstanceOf(
      Interval,
    )
  })

  test('a date is local midnight of that day, not UTC midnight', () => {
    const value = luxon.date.hydrate('2026-12-01')
    expect(value?.toJSDate().getDate()).toBe(1)
    expect(value?.hour).toBe(0)
  })

  test('local-datetime and time keep the wall clock through the DST gap', () => {
    const value = luxon.localDateTime.hydrate('2026-03-08T02:30:00')
    expect(value?.hour).toBe(2)
    expect(value?.minute).toBe(30)
  })

  test('keepOffset keeps the offset zone; else the value is in the local zone', () => {
    const kept = luxon.datetime.hydrate('2026-12-01T14:30:00-05:00', { keepOffset: true })
    expect(kept?.offset).toBe(-300)
    const local = luxon.datetime.hydrate('2026-12-01T14:30:00-05:00')
    expect(local?.zoneName).toBe('America/Los_Angeles')
  })

  test('serialize of a local DateTime writes Z', () => {
    expect(luxon.datetime.serialize(DateTime.fromISO('2026-12-01T11:30:00'))).toBe(
      '2026-12-01T19:30:00Z',
    )
  })

  test('the zoned value is in its zone', () => {
    const value = luxon.zonedDateTime.hydrate('2026-11-01T01:30:00-05:00[America/Toronto]')
    expect(value?.zoneName).toBe('America/Toronto')
    expect(value?.offset).toBe(-300)
  })

  test('strict equals also compares the zone and the locale', () => {
    const strict = luxon.luxonFamily.datetime({ strict: true })
    const a = strict.hydrate('2026-12-01T14:30:00-05:00', { keepOffset: true })
    const b = strict.hydrate('2026-12-01T19:30:00Z', { keepOffset: true })
    expect(a && b && strict.equals(a, b)).toBe(false)
    expect(a && b && luxon.datetime.equals(a, b)).toBe(true)
    expect(a && strict.equals(a, a)).toBe(true)
  })

  test('an invalid DateTime is not a value, so serialize throws', () => {
    const invalid = DateTime.fromISO('nope')
    expect(luxon.datetime.isValue(invalid)).toBe(false)
    expect(() => luxon.datetime.serialize(invalid)).toThrow(TypeError)
    expect(() => luxon.date.serialize('2026-12-01' as never)).toThrow(TypeError)
  })

  test('a DateTime in a fixed-offset zone is not a zoned value', () => {
    const fixed = luxon.datetime.hydrate('2026-12-01T14:30:00-05:00', { keepOffset: true })
    expect(luxon.zonedDateTime.isValue(fixed)).toBe(false)
  })

  test('weeks stay weeks', () => {
    expect(luxon.duration.serialize(luxon.duration.hydrate('P2W'))).toBe('P2W')
    const day = luxon.duration.hydrate('P1D')!
    expect(luxon.duration.equals(day, luxon.duration.hydrate('PT24H')!)).toBe(false)
    expect(luxon.duration.equals(day, luxon.duration.hydrate('P1D')!)).toBe(true)
  })
})

test('zonedDateTime rejects many brackets fast (no ReDoS)', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  withinCpu(200, () =>
    expect(luxon.zonedDateTime.hydrate(`2020-01-01T00:00Z${'['.repeat(50_000)}`)).toBeUndefined(),
  )
  warn.mockRestore()
})
