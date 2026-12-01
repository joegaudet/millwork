import { describe, expect, test } from 'vitest'

import {
  durationMilliseconds,
  formatDuration,
  formatEpoch,
  formatOffset,
  fraction,
  readDuration,
  readInterval,
  sameDuration,
  writeDuration,
  type DateCodecFamily,
  type DateTypes,
} from '../src/index.js'

describe('epoch, fraction and offset writers', () => {
  test('formatEpoch writes a number when it is safe, else a string, and floors', () => {
    expect(formatEpoch(1_500_000_000n)).toBe(1500)
    expect(formatEpoch(1_500_000_000n, 's')).toBe(1)
    expect(formatEpoch(-1n, 'ms')).toBe(-1)
    expect(formatEpoch(5n, 'ns')).toBe('5')
    expect(formatEpoch(10n ** 30n, 'us')).toBe((10n ** 27n).toString())
    expect(() => formatEpoch(1n, 'x' as never)).toThrow(RangeError)
  })

  test('fraction drops the zeros at the end', () => {
    expect(fraction(0)).toBe('')
    expect(fraction(500_000_000)).toBe('.5')
    expect(fraction(123_456_789)).toBe('.123456789')
  })

  test('formatOffset writes ±hh:mm', () => {
    expect(formatOffset(0)).toBe('+00:00')
    expect(formatOffset(-300)).toBe('-05:00')
    expect(formatOffset(45)).toBe('+00:45')
  })
})

describe('duration writers', () => {
  test('formatDuration writes ISO 8601, with a sign and a zero form', () => {
    expect(formatDuration({})).toBe('PT0S')
    expect(formatDuration({ days: -1 })).toBe('-P1D')
    expect(formatDuration({ years: 1, weeks: 2, hours: 3, milliseconds: 1500 })).toBe(
      'P1Y2WT3H1.5S',
    )
    expect(() => formatDuration({ days: 1, hours: -1 })).toThrow(RangeError)
  })

  test('formatDuration writes fractional seconds with no exponent, to the nanosecond', () => {
    expect(formatDuration({ seconds: 1e-7 })).toBe('PT0.0000001S')
    expect(formatDuration({ seconds: 0.1 + 0.2 })).toBe('PT0.3S')
    expect(formatDuration({ seconds: 12_345.678 })).toBe('PT12345.678S')
    expect(formatDuration({ seconds: 0.9999999999 })).toBe('PT1S')
    expect(formatDuration({ seconds: -1.5 })).toBe('-PT1.5S')
  })

  test('durationMilliseconds needs fixed units', () => {
    expect(durationMilliseconds({ days: 1, seconds: 1 })).toBe(86_401_000)
    expect(() => durationMilliseconds({ months: 1 })).toThrow(RangeError)
  })

  test('sameDuration compares fixed units by length', () => {
    expect(sameDuration({ hours: 1 }, { minutes: 60 })).toBe(true)
    expect(sameDuration({ months: 1 }, { days: 30 })).toBe(false)
  })

  test('sameDuration compares days per unit: a day is not always 24 hours (DST)', () => {
    expect(sameDuration({ days: 1 }, { hours: 24 })).toBe(false)
    expect(sameDuration({ days: 1, hours: 1 }, { days: 1, minutes: 60 })).toBe(true)
  })

  test('writeDuration and readDuration use iso, s or ms', () => {
    expect(writeDuration({ seconds: 90 })).toBe('PT90S')
    expect(writeDuration({ seconds: 90 }, 's')).toBe(90)
    expect(writeDuration({ seconds: 90 }, 'ms')).toBe(90_000)
    expect(readDuration('PT1H')).toEqual({
      years: 0,
      months: 0,
      weeks: 0,
      days: 0,
      hours: 1,
      minutes: 0,
      seconds: 0,
      milliseconds: 0,
      microseconds: 0,
      nanoseconds: 0,
    })
    expect(readDuration(1.5)).toEqual({ seconds: 1, milliseconds: 500 })
    expect(readDuration(1500, 'ms')).toEqual({ seconds: 1, milliseconds: 500 })
    expect(() => readDuration(0.0001)).toThrow(RangeError)
  })
})

describe('readInterval', () => {
  const instant = (text: string) => Date.parse(text)
  const plus = (at: number, d: { hours?: number }, sign: 1 | -1) =>
    at + sign * (d.hours ?? 0) * 3_600_000

  test('reads both ends, a start and a duration, or a duration and an end', () => {
    const start = Date.parse('2026-12-01T00:00:00Z')
    const end = Date.parse('2026-12-01T01:00:00Z')
    expect(readInterval('2026-12-01T00:00:00Z/2026-12-01T01:00:00Z', instant, plus)).toEqual({
      start,
      end,
    })
    expect(readInterval('2026-12-01T00:00:00Z/PT1H', instant, plus)).toEqual({ start, end })
    expect(readInterval('PT1H/2026-12-01T01:00:00Z', instant, plus)).toEqual({ start, end })
    expect(
      readInterval({ start: '2026-12-01T00:00:00Z', end: '2026-12-01T01:00:00Z' }, instant, plus),
    ).toEqual({ start, end })
  })

  test('an open interval is bad input', () => {
    expect(() => readInterval('2026-12-01T00:00:00Z/..', instant, plus)).toThrow()
  })
})

test('the family contract types the wire option of zonedDateTime and interval', () => {
  const family = {} as DateCodecFamily<DateTypes>
  const serializeTypes = () => {
    family.zonedDateTime?.().serialize(null, { wire: 'object' })
    family.zonedDateTime?.().serialize(null, { wire: 'rfc9557' })
    family.interval?.().serialize(null, { wire: 'object' })
    family.interval?.().serialize(null, { wire: 'iso' })
  }
  expect(serializeTypes).toBeTypeOf('function')
})
