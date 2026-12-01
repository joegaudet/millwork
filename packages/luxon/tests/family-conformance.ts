import { describe, expect, test } from 'vitest'

import type { Codec, DateCodecFamily, DateTypes } from '@millwork-ts/core'

import { conformance, type Sample } from '../../core/tests/conformance.js'

// The shared conformance suite for the date adapter packages (milestone M4). Each family runs
// the same wire samples, so the four packages read and write the same wire forms. The other
// packages import this file with a relative path.

/** What a family can do, where the libraries differ. */
export interface FamilyTraits {
  /** `'ns'` when the values keep nanoseconds (Temporal). Else `'ms'`. */
  precision: 'ms' | 'ns'
  /** `true` when `datetime` with `keepOffset` writes the offset back. Temporal `Instant` cannot. */
  keepsOffset: boolean
  /**
   * `true` when the values are immutable: an assignment throws or changes nothing. luxon and
   * dayjs instances have writable fields (`ts`, `$d`) that change the value, so they are not.
   */
  frozen: boolean
}

type AnyCodec = Codec<unknown, unknown, Record<string, unknown> | undefined>
type AnyFamily = DateCodecFamily<DateTypes>

const TORONTO = 'America/Toronto'

/** Runs the shared suite on each codec that the family has. Call it at the top level of a test file. */
export function familyConformance(family: AnyFamily, traits: FamilyTraits): void {
  const ns = traits.precision === 'ns'
  const run = (codec: AnyCodec, samples: Array<Sample<unknown, never>>, bad: unknown[]) =>
    conformance(codec, { samples, bad, frozen: traits.frozen })

  test('the test process runs in a western zone, to catch UTC-midnight bugs', () => {
    expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(480)
  })

  describe(`${family.name}: date`, () => {
    run(
      family.date() as AnyCodec,
      [{ raw: '2026-01-01' }, { raw: '2026-03-08' }, { raw: '2026-11-01' }, { raw: '2026-12-31' }],
      ['2026-02-30', '2026-12-01T00:00:00Z', '', '2026-1-1', 20261201],
    )
    test('a date-only value keeps its calendar day in a western zone', () => {
      const codec = family.date() as AnyCodec
      expect(codec.serialize(codec.hydrate('2026-12-01'))).toBe('2026-12-01')
    })
  })

  describe(`${family.name}: datetime`, () => {
    const codec = family.datetime() as AnyCodec
    const samples: Array<Sample<unknown, never>> = [
      { raw: '2026-12-01T19:30:00Z' },
      { raw: '2026-12-01T14:30:00-05:00', canonical: '2026-12-01T19:30:00Z' },
      { raw: '2026-12-01T19:30Z', canonical: '2026-12-01T19:30:00Z' },
      { raw: '2026-12-01T19:30:00.120Z', canonical: '2026-12-01T19:30:00.12Z' },
      { raw: '2026-12-01t19:30:00.5z', canonical: '2026-12-01T19:30:00.5Z' },
      {
        raw: '2026-12-01T19:30:00.123456789Z',
        canonical: ns ? '2026-12-01T19:30:00.123456789Z' : '2026-12-01T19:30:00.123Z',
      },
    ]
    if (traits.keepsOffset) {
      const keep = { keepOffset: true } as never
      samples.push(
        { raw: '2026-12-01T14:30:00-05:00', options: keep },
        { raw: '2026-12-01T19:30:00Z', options: keep },
        { raw: '2026-12-01T20:15:00+00:45', options: keep },
      )
    }
    run(codec, samples, ['2026-12-01T19:30:00', '2026-12-01', 'now', '', 1796153400000])

    test('equals compares the instant, not the offset', () => {
      const keep = { keepOffset: true }
      const a = codec.hydrate('2026-12-01T14:30:00-05:00', keep)
      const b = codec.hydrate('2026-12-01T19:30:00Z', keep)
      expect(codec.equals(a, b)).toBe(true)
    })
  })

  describe(`${family.name}: epoch`, () => {
    const codec = family.epoch() as AnyCodec
    const opt = (unit: string) => ({ unit }) as never
    run(
      codec,
      [
        { raw: 1796153400000 },
        { raw: -1 },
        { raw: '1796153400000', canonical: 1796153400000 },
        { raw: 1796153400, options: opt('s') },
        { raw: 1796153400000000, options: opt('us') },
        { raw: '1796153400000000000', options: opt('ns') },
        {
          raw: '1796153400123456789',
          options: opt('ns'),
          canonical: ns ? '1796153400123456789' : '1796153400123000000',
        },
      ],
      [1.5, 'abc', 2 ** 60, '', '1e3', true],
    )

    test('epoch and datetime give equal instants', () => {
      const dt = family.datetime() as AnyCodec
      expect(codec.equals(codec.hydrate(1796153400000), dt.hydrate('2026-12-01T19:30:00Z'))).toBe(
        true,
      )
    })
  })

  const time = family.time
  if (time) {
    describe(`${family.name}: time`, () => {
      const samples: Array<Sample<unknown, never>> = [
        { raw: '14:30', canonical: '14:30:00' },
        { raw: '00:00:00' },
        { raw: '23:59:59.999' },
        { raw: '02:30:00' },
      ]
      if (ns) samples.push({ raw: '14:30:05.123456789' })
      run(time.call(family) as AnyCodec, samples, ['24:00', '14:60', '2pm', '14:30Z', ''])
    })
  }

  const localDateTime = family.localDateTime
  if (localDateTime) {
    describe(`${family.name}: local-datetime`, () => {
      run(
        localDateTime.call(family) as AnyCodec,
        [
          // A time that does not exist in America/Los_Angeles (the spring DST gap).
          { raw: '2026-03-08T02:30:00' },
          // A time that occurs two times (the fall DST overlap).
          { raw: '2026-11-01T01:30:00' },
          { raw: '2026-12-01T14:30', canonical: '2026-12-01T14:30:00' },
          { raw: '2026-12-01T14:30:00.25' },
        ],
        ['2026-12-01T14:30:00Z', '2026-12-01', '2026-12-01T25:00:00', ''],
      )
    })
  }

  const zoned = family.zonedDateTime
  if (zoned) {
    describe(`${family.name}: zoned-datetime`, () => {
      const codec = zoned.call(family) as AnyCodec
      const object = { wire: 'object' } as never
      run(
        codec,
        [
          { raw: `2026-12-01T14:30:00-05:00[${TORONTO}]` },
          { raw: '2026-12-01T19:30:00Z[UTC]', canonical: '2026-12-01T19:30:00+00:00[UTC]' },
          // Spring forward: 02:00 becomes 03:00.
          { raw: `2026-03-08T01:59:59-05:00[${TORONTO}]` },
          { raw: `2026-03-08T03:00:00-04:00[${TORONTO}]` },
          // Fall back: 01:30 occurs two times, with two offsets.
          { raw: `2026-11-01T01:30:00-04:00[${TORONTO}]` },
          { raw: `2026-11-01T01:30:00-05:00[${TORONTO}]` },
          {
            raw: { at: '2026-12-01T19:30:00Z', zone: TORONTO },
            canonical: `2026-12-01T14:30:00-05:00[${TORONTO}]`,
          },
          { raw: { at: '2026-12-01T14:30:00-05:00', zone: TORONTO }, options: object },
          {
            raw: `2026-11-01T01:30:00-05:00[${TORONTO}]`,
            options: object,
            canonical: { at: '2026-11-01T01:30:00-05:00', zone: TORONTO },
          },
        ],
        [
          // The offset does not agree with the zone at that instant.
          `2026-12-01T14:30:00-04:00[${TORONTO}]`,
          // 02:30 does not exist on 2026-03-08 in Toronto.
          `2026-03-08T02:30:00-05:00[${TORONTO}]`,
          '2026-12-01T14:30:00-05:00',
          '2026-12-01T14:30:00-05:00[Nope/Zone]',
          { at: '2026-12-01T14:30:00', zone: TORONTO },
          { at: '2026-12-01T19:30:00Z', zone: 'Nope/Zone' },
          { at: '2026-12-01T19:30:00Z' },
          '',
        ],
      )

      test('the two fall-back times are different values', () => {
        const a = codec.hydrate(`2026-11-01T01:30:00-04:00[${TORONTO}]`)
        const b = codec.hydrate(`2026-11-01T01:30:00-05:00[${TORONTO}]`)
        expect(codec.equals(a, b)).toBe(false)
      })

      test('equals compares the instant and the zone', () => {
        const a = codec.hydrate(`2026-12-01T14:30:00-05:00[${TORONTO}]`)
        const b = codec.hydrate('2026-12-01T19:30:00+00:00[UTC]')
        const c = codec.hydrate({ at: '2026-12-01T19:30:00Z', zone: TORONTO })
        expect(codec.equals(a, b)).toBe(false)
        expect(codec.equals(a, c)).toBe(true)
      })
    })
  }

  const yearMonth = family.yearMonth
  if (yearMonth) {
    describe(`${family.name}: year-month`, () => {
      run(
        yearMonth.call(family) as AnyCodec,
        [{ raw: '2026-12' }, { raw: '2026-03' }, { raw: '2026-11' }],
        ['2026-13', '2026-12-01', '2026', ''],
      )
    })
  }

  const duration = family.duration
  if (duration) {
    describe(`${family.name}: duration`, () => {
      const codec = duration.call(family) as AnyCodec
      const unit = (u: string) => ({ unit: u }) as never
      run(
        codec,
        [
          { raw: 'PT1H30M' },
          { raw: 'P1Y2M3DT4H5M6.5S' },
          { raw: '-P1D' },
          { raw: 'PT0S' },
          { raw: 'P0D', canonical: 'PT0S' },
          { raw: 'PT0.001S' },
          { raw: 5400, options: unit('s') },
          { raw: 1.5, options: unit('s') },
          { raw: 1500, options: unit('ms') },
          { raw: -60, options: unit('s') },
          { raw: 'PT1H', options: unit('s'), canonical: 3600 },
          { raw: 'PT24H', options: unit('ms'), canonical: 86_400_000 },
        ],
        ['P', 'PT', '1H', 'P1.5D', '', true],
      )

      test('a duration with months or years does not become a number', () => {
        const value = codec.hydrate('P1M')
        expect(() => codec.serialize(value, { unit: 's' })).toThrow(RangeError)
        expect(() => codec.serialize(codec.hydrate('P1Y'), { unit: 'ms' })).toThrow(RangeError)
      })

      test('equals compares calendar units per unit and the rest by length', () => {
        const eq = (a: unknown, b: unknown) => codec.equals(codec.hydrate(a), codec.hydrate(b))
        expect(eq('PT1H', 'PT60M')).toBe(true)
        expect(eq('P1D', 'PT24H')).toBe(false)
        expect(eq('PT1H', 'PT61M')).toBe(false)
        expect(eq('P1M', 'P30D')).toBe(false)
        expect(eq('P1Y', 'P12M')).toBe(false)
        expect(codec.equals(codec.hydrate('PT1H'), codec.hydrate(3600, { unit: 's' }))).toBe(true)
      })
    })
  }

  const interval = family.interval
  if (interval) {
    describe(`${family.name}: interval`, () => {
      const codec = interval.call(family) as AnyCodec
      const object = { wire: 'object' } as never
      run(
        codec,
        [
          { raw: '2026-12-01T14:30:00Z/2026-12-01T15:30:00Z' },
          {
            raw: '2026-12-01T14:30:00Z/PT1H',
            canonical: '2026-12-01T14:30:00Z/2026-12-01T15:30:00Z',
          },
          {
            raw: '2026-12-01T14:30:00-05:00/P1D',
            canonical: '2026-12-01T19:30:00Z/2026-12-02T19:30:00Z',
          },
          {
            raw: 'P1D/2026-12-02T00:00:00Z',
            canonical: '2026-12-01T00:00:00Z/2026-12-02T00:00:00Z',
          },
          {
            raw: '2026-01-31T00:00:00Z/P1M',
            canonical: '2026-01-31T00:00:00Z/2026-02-28T00:00:00Z',
          },
          {
            raw: { start: '2026-12-01T14:30:00Z', end: '2026-12-01T15:30:00Z' },
            canonical: '2026-12-01T14:30:00Z/2026-12-01T15:30:00Z',
          },
          {
            raw: { start: '2026-12-01T14:30:00Z', end: '2026-12-01T15:30:00Z' },
            options: object,
          },
        ],
        [
          '2026-12-01T15:30:00Z/2026-12-01T14:30:00Z',
          '2026-12-01T14:30:00Z',
          'P1D/P2D',
          '../2026-12-01T14:30:00Z',
          '2026-12-01/2026-12-02',
          { start: '2026-12-01T14:30:00Z' },
          '',
        ],
      )
    })
  }
}
