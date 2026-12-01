import { describe, expect, test, vi } from 'vitest'

import { onInvalid } from '@millwork-ts/core'

import { familyConformance } from '../../luxon/tests/family-conformance.js'
import * as temporal from '../src/index.js'

familyConformance(temporal.temporalFamily, { precision: 'ns', keepsOffset: false, frozen: true })

describe('temporal codecs', () => {
  test('each codec is a named export and in `codecs`, with a plain and a prefixed key', () => {
    expect(temporal.codecs.date).toBe(temporal.date)
    expect(temporal.codecs['temporal:year-month']).toBe(temporal.yearMonth)
    expect(temporal.date.name).toBe('temporal:date')
    expect(Object.keys(temporal.codecs)).toHaveLength(18)
  })

  test('values are Temporal types', () => {
    expect(temporal.date.hydrate('2026-12-01')).toBeInstanceOf(Temporal.PlainDate)
    expect(temporal.datetime.hydrate('2026-12-01T19:30:00Z')).toBeInstanceOf(Temporal.Instant)
    expect(temporal.time.hydrate('14:30')).toBeInstanceOf(Temporal.PlainTime)
    expect(temporal.localDateTime.hydrate('2026-12-01T14:30')).toBeInstanceOf(
      Temporal.PlainDateTime,
    )
    expect(
      temporal.zonedDateTime.hydrate('2026-12-01T14:30:00-05:00[America/Toronto]'),
    ).toBeInstanceOf(Temporal.ZonedDateTime)
    expect(temporal.yearMonth.hydrate('2026-12')).toBeInstanceOf(Temporal.PlainYearMonth)
    expect(temporal.duration.hydrate('PT1H')).toBeInstanceOf(Temporal.Duration)
  })

  test('duration equals compares days per unit: P1D is not PT24H', () => {
    const day = temporal.duration.hydrate('P1D')!
    expect(temporal.duration.equals(day, temporal.duration.hydrate('PT24H')!)).toBe(false)
    expect(temporal.duration.equals(day, temporal.duration.hydrate('P1D')!)).toBe(true)
    expect(
      temporal.duration.equals(
        temporal.duration.hydrate('PT1H')!,
        temporal.duration.hydrate('PT60M')!,
      ),
    ).toBe(true)
  })

  test('the interval is a frozen { start, end } of Instants', () => {
    const value = temporal.interval.hydrate('2026-12-01T14:30:00Z/PT1H')
    expect(Object.isFrozen(value)).toBe(true)
    expect(value?.start).toBeInstanceOf(Temporal.Instant)
    expect(value?.end.toString()).toBe('2026-12-01T15:30:00Z')
  })

  test('epoch keeps nanoseconds', () => {
    const value = temporal.epoch.hydrate('1796153400123456789', { unit: 'ns' })
    expect(value?.epochNanoseconds).toBe(1796153400123456789n)
  })

  test('the calendar annotation is kept', () => {
    const raw = '2026-12-01T14:30:00-05:00[America/Toronto][u-ca=gregory]'
    const value = temporal.zonedDateTime.hydrate(raw)
    expect(value?.calendarId).toBe('gregory')
    expect(temporal.zonedDateTime.serialize(value)).toBe(raw)
  })

  test('strict zoned equals also compares the calendar', () => {
    const strict = temporal.temporalFamily.zonedDateTime({ strict: true })
    const a = strict.hydrate('2026-12-01T14:30:00-05:00[America/Toronto]')
    const b = strict.hydrate('2026-12-01T14:30:00-05:00[America/Toronto][u-ca=gregory]')
    expect(a && b && temporal.zonedDateTime.equals(a, b)).toBe(true)
    expect(a && b && strict.equals(a, b)).toBe(false)
  })

  test('with no global Temporal, hydrate reports and isValue is false', () => {
    const saved = globalThis.Temporal
    const report = vi.fn()
    onInvalid(report)
    try {
      Reflect.deleteProperty(globalThis, 'Temporal')
      expect(temporal.date.hydrate('2026-12-01')).toBeUndefined()
      expect(report).toHaveBeenCalledTimes(1)
      expect(temporal.date.isValue({})).toBe(false)
    } finally {
      globalThis.Temporal = saved
      onInvalid(undefined)
    }
  })
})
