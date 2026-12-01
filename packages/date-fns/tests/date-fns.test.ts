import { TZDate } from '@date-fns/tz'
import { addDays, addHours } from 'date-fns'
import { describe, expect, test } from 'vitest'

import { familyConformance } from '../../luxon/tests/family-conformance.js'
import * as main from '../src/index.js'
import * as tz from '../src/tz.js'

familyConformance(tz.dateFnsTzFamily, { precision: 'ms', keepsOffset: false, frozen: true })

describe('date-fns codecs', () => {
  test('each codec is a named export and in `codecs`, with a plain and a prefixed key', () => {
    expect(main.codecs.date).toBe(main.date)
    expect(main.codecs['date-fns:datetime']).toBe(main.datetime)
    expect(main.date.name).toBe('date-fns:date')
    expect(Object.keys(main.codecs)).toHaveLength(10)
    expect(tz.codecs['zoned-datetime']).toBe(tz.zonedDateTime)
    expect(tz.codecs['date-fns:zoned-datetime']).toBe(tz.zonedDateTime)
    expect(Object.keys(tz.codecs)).toHaveLength(12)
  })

  test('the main entry has no zoned codec, so it does not need @date-fns/tz', () => {
    expect(main.dateFnsFamily).not.toHaveProperty('zonedDateTime')
  })

  test('a date is local midnight of that day', () => {
    const value = main.date.hydrate('2026-12-01')
    expect(value?.getDate()).toBe(1)
    expect(value?.getHours()).toBe(0)
    expect(main.date.hydrate('0099-03-01')?.getFullYear()).toBe(99)
  })

  test('a hydrated Date is frozen: each setter throws', () => {
    const value = main.datetime.hydrate('2026-12-01T19:30:00Z')
    expect(value).toBeInstanceOf(Date)
    expect(() => value?.setHours(1)).toThrow(TypeError)
    expect(() => value?.setTime(0)).toThrow(TypeError)
    expect(() => value?.setUTCFullYear(2000)).toThrow(TypeError)
    expect(value?.toISOString()).toBe('2026-12-01T19:30:00.000Z')
  })

  test('date-fns arithmetic on a hydrated Date gives a plain, mutable Date', () => {
    const value = main.date.hydrate('2026-12-01')
    const next = value && addDays(value, 1)
    expect(next?.getDate()).toBe(2)
    expect(next?.constructor).toBe(Date)
    expect(() => next?.setHours(1)).not.toThrow()
  })

  test('the zoned value is a frozen TZDate; date-fns arithmetic keeps the zone', () => {
    const value = tz.zonedDateTime.hydrate('2026-11-01T01:30:00-04:00[America/Toronto]')
    expect(value).toBeInstanceOf(TZDate)
    expect(value?.timeZone).toBe('America/Toronto')
    expect(() => value?.setHours(3)).toThrow(TypeError)
    const later = value && addHours(value, 1)
    expect(later).toBeInstanceOf(TZDate)
    expect((later as TZDate).timeZone).toBe('America/Toronto')
    expect(later?.getHours()).toBe(1)
    expect(later && tz.zonedDateTime.serialize(later)).toBe(
      '2026-11-01T01:30:00-05:00[America/Toronto]',
    )
  })

  test('a duration with a small or inexact fraction of a second round trips', () => {
    for (const text of ['PT0.0000001S', 'PT0.123456789S', 'PT1.1S']) {
      expect(main.duration.serialize(main.duration.hydrate(text)!)).toBe(text)
    }
    expect(main.duration.serialize({ seconds: 0.1 + 0.2 })).toBe('PT0.3S')
  })

  test('the duration is a frozen date-fns Duration object', () => {
    expect(main.duration.hydrate('P1Y2M3DT4H5M6.5S')).toEqual({
      years: 1,
      months: 2,
      days: 3,
      hours: 4,
      minutes: 5,
      seconds: 6.5,
    })
    expect(main.duration.serialize({ hours: 1, minutes: 30 })).toBe('PT1H30M')
  })

  test('the interval is a frozen date-fns Interval', () => {
    const value = main.interval.hydrate('2026-12-01T14:30:00Z/PT1H')
    expect(Object.isFrozen(value)).toBe(true)
    expect(value?.end.toISOString()).toBe('2026-12-01T15:30:00.000Z')
  })

  test('serialize accepts a plain Date and rejects an invalid one', () => {
    expect(main.datetime.serialize(new Date(Date.UTC(2026, 11, 1, 19, 30)))).toBe(
      '2026-12-01T19:30:00Z',
    )
    expect(main.date.serialize(new Date(2026, 11, 1, 23, 59))).toBe('2026-12-01')
    expect(() => main.datetime.serialize(new Date(Number.NaN))).toThrow(TypeError)
  })
})
