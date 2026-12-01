import {
  defineCodec,
  formatEpoch,
  parseEpoch,
  parseIsoDate,
  parseRfc3339,
  readDuration,
  readInterval,
  sameDuration,
  writeDuration,
  type Codec,
  type DateCodecFamily,
  type DurationFields,
  type EpochUnit,
  type IntervalOptions,
} from '@millwork-ts/core'
import { lightFormat, type Duration, type Interval } from 'date-fns'

import { FrozenDate, frozen, instantText, isValidDate } from './frozen.js'

export type { IntervalOptions } from '@millwork-ts/core'

export { FrozenDate } from './frozen.js'

/** A frozen date-fns `Interval` of frozen dates. It is half-open: `[start, end)`. */
export type FrozenInterval = Readonly<Interval<Date, Date>>

/** The date-fns type of each date kind. date-fns has no time, local or year-month type. */
export interface DateFnsTypes {
  date: Date
  time: never
  localDateTime: never
  instant: Date
  zonedDateTime: Date
  yearMonth: never
  duration: Readonly<Duration>
  interval: FrozenInterval
}

/** The raw wire form of an interval: `start/end` text, or `{ start, end }`. */
export type IntervalRaw = string | { start: string; end: string }

const DURATION_KEYS = new Set(['years', 'months', 'weeks', 'days', 'hours', 'minutes', 'seconds'])

// date-fns `Duration` has no unit below the second, so the rest becomes a fraction of a second.
function toDuration(fields: DurationFields): Readonly<Duration> {
  const { milliseconds = 0, microseconds = 0, nanoseconds = 0, ...rest } = fields
  const seconds = (rest.seconds ?? 0) + milliseconds / 1e3 + microseconds / 1e6 + nanoseconds / 1e9
  const all: Record<string, number> = { ...rest, seconds }
  return Object.fromEntries(Object.entries(all).filter(([, n]) => n !== 0))
}

const fieldsOf = (value: Readonly<Duration>): DurationFields => value

function isDuration(input: unknown): input is Readonly<Duration> {
  return (
    input instanceof Object &&
    Object.getPrototypeOf(input) === Object.prototype &&
    Object.entries(input).every(([key, n]) => DURATION_KEYS.has(key) && Number.isFinite(n))
  )
}

// Adds a duration in UTC. A month step keeps the day, or takes the last day of a short month.
function addUtc(at: Date, fields: DurationFields, sign: 1 | -1): Date {
  const n = (value: number | undefined) => sign * (value ?? 0)
  const result = new Date(at.getTime())
  const day = result.getUTCDate()
  result.setUTCDate(1)
  result.setUTCFullYear(
    result.getUTCFullYear() + n(fields.years),
    result.getUTCMonth() + n(fields.months),
  )
  const last = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0))
  result.setUTCDate(Math.min(day, last.getUTCDate()) + n(fields.weeks) * 7 + n(fields.days))
  const { years: _y, months: _m, weeks: _w, days: _d, ...clock } = fields
  return new Date(result.getTime() + sign * writeNumber(clock))
}

const writeNumber = (fields: DurationFields) => writeDuration(fields, 'ms') as number

/** `"2026-12-01"` ↔ a frozen `Date` at local midnight of that day (never UTC midnight). */
export const date: Codec<string, Date> = defineCodec({
  name: 'date-fns:date',
  isValue: isValidDate,
  parse(raw: string) {
    const { year, month, day } = parseIsoDate(raw)
    const value = new FrozenDate(0)
    value.setFullYear(year, month - 1, day)
    value.setHours(0, 0, 0, 0)
    return frozen(value)
  },
  format: value => lightFormat(value, 'yyyy-MM-dd'),
  equals: (a, b) => lightFormat(a, 'yyyy-MM-dd') === lightFormat(b, 'yyyy-MM-dd'),
})

/**
 * RFC 3339 ↔ a frozen `Date`. A `Date` has no offset, so `serialize` always writes `Z`, and the
 * `keepOffset` option has no effect. Digits below the millisecond are dropped.
 */
export const datetime: Codec<string, Date, { keepOffset?: boolean } | undefined> = defineCodec<
  string,
  Date,
  { keepOffset?: boolean } | undefined
>({
  name: 'date-fns:datetime',
  isValue: isValidDate,
  parse: raw => frozen(new FrozenDate(parseRfc3339(raw).epochMilliseconds)),
  format: instantText,
  equals: (a, b) => a.getTime() === b.getTime(),
})

/** An epoch number ↔ a frozen `Date`. The `unit` option is `'s'`, `'ms'` (default), `'us'` or `'ns'`. */
export const epoch: Codec<number | string, Date, { unit?: EpochUnit } | undefined> = defineCodec<
  number | string,
  Date,
  { unit?: EpochUnit } | undefined
>({
  name: 'date-fns:epoch',
  isValue: isValidDate,
  parse: (raw, options) =>
    frozen(new FrozenDate(parseEpoch(raw, options?.unit ?? 'ms').epochMilliseconds)),
  format: (value, options) => formatEpoch(BigInt(value.getTime()) * 1_000_000n, options?.unit),
  equals: (a, b) => a.getTime() === b.getTime(),
})

/**
 * ISO 8601 or a number ↔ a frozen date-fns `Duration` object. The `unit` option is `'iso'`
 * (default), `'s'` or `'ms'`. Parts of a second go in `seconds`. `equals` compares years, months,
 * weeks and days per unit and the rest by length.
 */
export const duration: Codec<
  string | number,
  Readonly<Duration>,
  { unit?: 'iso' | 's' | 'ms' } | undefined
> = defineCodec<string | number, Readonly<Duration>, { unit?: 'iso' | 's' | 'ms' } | undefined>({
  name: 'date-fns:duration',
  isValue: isDuration,
  parse: (raw, options) => toDuration(readDuration(raw, options?.unit)),
  format: (value, options) => writeDuration(fieldsOf(value), options?.unit),
  equals: (a, b) => sameDuration(fieldsOf(a), fieldsOf(b)),
})

/**
 * `"a/b"`, `"a/PT1H"`, `"P1D/b"` or `{ start, end }` ↔ a frozen date-fns `Interval` of frozen
 * dates. A duration is added in UTC. Both ends must be there.
 */
export const interval: Codec<IntervalRaw, FrozenInterval, IntervalOptions | undefined> =
  defineCodec<IntervalRaw, FrozenInterval, IntervalOptions | undefined>({
    name: 'date-fns:interval',
    isValue: (input): input is FrozenInterval =>
      input instanceof Object &&
      isValidDate((input as Partial<FrozenInterval>).start) &&
      isValidDate((input as Partial<FrozenInterval>).end),
    parse(raw) {
      const { start, end } = readInterval(
        raw,
        text => new Date(parseRfc3339(text).epochMilliseconds),
        addUtc,
      )
      if (start > end) throw new RangeError('the interval ends before it starts')
      return { start: frozen(new FrozenDate(start)), end: frozen(new FrozenDate(end)) }
    },
    format(value, options) {
      const start = instantText(value.start)
      const end = instantText(value.end)
      return options?.wire === 'object' ? { start, end } : `${start}/${end}`
    },
    equals: (a, b) =>
      a.start.getTime() === b.start.getTime() && a.end.getTime() === b.end.getTime(),
  })

/**
 * The date-fns date family. The zoned codec needs `@date-fns/tz`, so it is in the
 * `@millwork-ts/date-fns/tz` entry, with `dateFnsTzFamily`.
 */
export const dateFnsFamily = Object.freeze({
  name: 'date-fns',
  /** Gives the date codec. */
  date: () => date,
  /** Gives the datetime codec. */
  datetime: () => datetime,
  /** Gives the epoch codec. */
  epoch: () => epoch,
  /** Gives the duration codec. */
  duration: () => duration,
  /** Gives the interval codec. */
  interval: () => interval,
}) satisfies DateCodecFamily<DateFnsTypes>

/**
 * Each date-fns codec, keyed by its kind (`date`) and by an alias with the adapter prefix
 * (`date-fns:date`). Use the prefixed keys when an app registers two date families.
 */
export const codecs = Object.freeze({
  date,
  datetime,
  epoch,
  duration,
  interval,
  'date-fns:date': date,
  'date-fns:datetime': datetime,
  'date-fns:epoch': epoch,
  'date-fns:duration': duration,
  'date-fns:interval': interval,
})
