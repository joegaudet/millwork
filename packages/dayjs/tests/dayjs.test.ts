import dayjs from 'dayjs'
import { describe, expect, test } from 'vitest'

import { familyConformance } from '../../luxon/tests/family-conformance.js'
import * as day from '../src/index.js'

familyConformance(day.dayjsFamily, { precision: 'ms', keepsOffset: true, frozen: false })

describe('dayjs codecs', () => {
  test('each codec is a named export and in `codecs`, with a plain and a prefixed key', () => {
    expect(day.codecs.date).toBe(day.date)
    expect(day.codecs['dayjs:zoned-datetime']).toBe(day.zonedDateTime)
    expect(day.date.name).toBe('dayjs:date')
    expect(Object.keys(day.codecs)).toHaveLength(16)
  })

  test('the package extends dayjs with the utc, timezone and duration plugins', () => {
    expect(dayjs.isDuration(day.duration.hydrate('PT1H'))).toBe(true)
    expect(
      dayjs.isDayjs(day.zonedDateTime.hydrate('2026-12-01T14:30:00-05:00[America/Toronto]')),
    ).toBe(true)
    expect(dayjs().tz).toBeTypeOf('function')
  })

  test('a date is local midnight of that day', () => {
    const value = day.date.hydrate('2026-12-01')
    expect(value?.toDate().getDate()).toBe(1)
    expect(value?.hour()).toBe(0)
  })

  test('local-datetime keeps the wall clock through the DST gap', () => {
    const value = day.localDateTime.hydrate('2026-03-08T02:30:00')
    expect(value?.hour()).toBe(2)
    expect(value?.isUTC()).toBe(true)
  })

  test('keepOffset keeps the wire offset; else the value is local', () => {
    expect(
      day.datetime.hydrate('2026-12-01T14:30:00-05:00', { keepOffset: true })?.utcOffset(),
    ).toBe(-300)
    expect(day.datetime.hydrate('2026-12-01T14:30:00-05:00')?.utcOffset()).toBe(-480)
  })

  test('an offset of 1 to 16 minutes is bad input, because dayjs reads it as hours', () => {
    expect(day.datetime.hydrate('2026-12-01T19:45:00+00:15', { keepOffset: true })).toBeUndefined()
  })

  test('strict equals also compares the offset', () => {
    const strict = day.dayjsFamily.datetime({ strict: true })
    const a = strict.hydrate('2026-12-01T14:30:00-05:00', { keepOffset: true })
    const b = strict.hydrate('2026-12-01T19:30:00Z', { keepOffset: true })
    expect(a && b && strict.equals(a, b)).toBe(false)
    expect(a && b && day.datetime.equals(a, b)).toBe(true)
  })

  test('weeks stay weeks', () => {
    expect(day.duration.serialize(day.duration.hydrate('P2W'))).toBe('P2W')
  })

  test('an invalid Dayjs is not a value', () => {
    expect(day.datetime.isValue(dayjs('nope'))).toBe(false)
    expect(() => day.datetime.serialize(dayjs('nope'))).toThrow(TypeError)
  })
})
