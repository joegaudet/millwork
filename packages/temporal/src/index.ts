/// <reference lib="esnext.temporal" preserve="true" />
import {
  defineCodec,
  formatEpoch,
  parseEpoch,
  parseIsoDate,
  parseIsoTime,
  parseLocalDateTime,
  parseRfc3339,
  parseRfc9557,
  parseYearMonth,
  readDuration,
  readInterval,
  sameDuration,
  writeDuration,
  type Codec,
  type DateCodecFamily,
  type DurationFields,
  type EpochUnit,
  type IntervalOptions,
  type OffsetDateTimeRecord,
  type ZonedOptions,
} from '@millwork-ts/core'

export type { ZonedOptions, IntervalOptions } from '@millwork-ts/core'

// The codecs read `globalThis.Temporal` at each call, not at import. So the import stays
// sync, and an app can load `temporal-polyfill/global` before or after this module.
type TemporalNamespace = typeof Temporal

const maybeTemporal = () => (globalThis as { Temporal?: TemporalNamespace }).Temporal

function T(): TemporalNamespace {
  const namespace = maybeTemporal()
  if (!namespace) {
    throw new ReferenceError(
      '[millwork] there is no global Temporal. Import "temporal-polyfill/global" first.',
    )
  }
  return namespace
}

type Kind =
  | 'PlainDate'
  | 'PlainTime'
  | 'PlainDateTime'
  | 'Instant'
  | 'ZonedDateTime'
  | 'PlainYearMonth'
  | 'Duration'

const instanceOf =
  <V>(kind: Kind) =>
  (input: unknown): input is V => {
    const namespace = maybeTemporal()
    return namespace !== undefined && input instanceof namespace[kind]
  }

/** A closed interval of instants. It is a frozen plain object, and it is half-open: `[start, end)`. */
export interface TemporalInterval {
  readonly start: Temporal.Instant
  readonly end: Temporal.Instant
}

/** The Temporal type of each date kind. */
export interface TemporalTypes {
  date: Temporal.PlainDate
  time: Temporal.PlainTime
  localDateTime: Temporal.PlainDateTime
  instant: Temporal.Instant
  zonedDateTime: Temporal.ZonedDateTime
  yearMonth: Temporal.PlainYearMonth
  duration: Temporal.Duration
  interval: TemporalInterval
}

/** Options of the `zoned-datetime` factory. */
export interface StrictOptions {
  /** Also compare the calendar (Temporal `equals`). The default compares the instant and the zone. */
  strict?: boolean
}

/** The raw wire form of a zoned datetime: RFC 9557 text, or `{ at, zone }`. */
export type ZonedRaw = string | { at: string; zone: string }
/** The raw wire form of an interval: `start/end` text, or `{ start, end }`. */
export type IntervalRaw = string | { start: string; end: string }

const splitNanos = <R extends { nanosecond: number }>({ nanosecond, ...rest }: R) => ({
  ...rest,
  millisecond: Math.floor(nanosecond / 1e6),
  microsecond: Math.floor(nanosecond / 1e3) % 1000,
  nanosecond: nanosecond % 1000,
})

// The core record drops digits below the millisecond from `epochMilliseconds`; add them back.
const instantOf = (record: OffsetDateTimeRecord) =>
  T().Instant.fromEpochNanoseconds(
    BigInt(record.epochMilliseconds) * 1_000_000n + BigInt(record.nanosecond % 1e6),
  )

const durationFields = (value: Temporal.Duration): DurationFields => ({
  years: value.years,
  months: value.months,
  weeks: value.weeks,
  days: value.days,
  hours: value.hours,
  minutes: value.minutes,
  seconds: value.seconds,
  milliseconds: value.milliseconds,
  microseconds: value.microseconds,
  nanoseconds: value.nanoseconds,
})

/** `"2026-12-01"` ↔ `Temporal.PlainDate`. */
export const date: Codec<string, Temporal.PlainDate> = defineCodec({
  name: 'temporal:date',
  isValue: instanceOf<Temporal.PlainDate>('PlainDate'),
  parse: (raw: string) => T().PlainDate.from(parseIsoDate(raw)),
  format: value => value.toString(),
  equals: (a, b) => a.equals(b),
})

/**
 * RFC 3339 ↔ `Temporal.Instant`. An `Instant` has no offset, so `serialize` always writes `Z`,
 * and the `keepOffset` option has no effect. Use `zoned-datetime` to keep a zone.
 */
export const datetime: Codec<string, Temporal.Instant, { keepOffset?: boolean } | undefined> =
  defineCodec<string, Temporal.Instant, { keepOffset?: boolean } | undefined>({
    name: 'temporal:datetime',
    isValue: instanceOf<Temporal.Instant>('Instant'),
    parse: raw => instantOf(parseRfc3339(raw)),
    format: value => value.toString(),
    equals: (a, b) => a.equals(b),
  })

/**
 * An epoch number ↔ `Temporal.Instant`. The `unit` option is `'s'`, `'ms'` (default), `'us'` or
 * `'ns'`. `serialize` writes a number when it is a safe integer, and a string for `'ns'`.
 */
export const epoch: Codec<number | string, Temporal.Instant, { unit?: EpochUnit } | undefined> =
  defineCodec<number | string, Temporal.Instant, { unit?: EpochUnit } | undefined>({
    name: 'temporal:epoch',
    isValue: instanceOf<Temporal.Instant>('Instant'),
    parse: (raw, options) =>
      T().Instant.fromEpochNanoseconds(parseEpoch(raw, options?.unit ?? 'ms').epochNanoseconds),
    format: (value, options) => formatEpoch(value.epochNanoseconds, options?.unit),
    equals: (a, b) => a.equals(b),
  })

/** `"14:30:00"` ↔ `Temporal.PlainTime`. */
export const time: Codec<string, Temporal.PlainTime> = defineCodec({
  name: 'temporal:time',
  isValue: instanceOf<Temporal.PlainTime>('PlainTime'),
  parse: (raw: string) => T().PlainTime.from(splitNanos(parseIsoTime(raw))),
  format: value => value.toString(),
  equals: (a, b) => a.equals(b),
})

/** `"2026-12-01T14:30:00"` ↔ `Temporal.PlainDateTime`. */
export const localDateTime: Codec<string, Temporal.PlainDateTime> = defineCodec({
  name: 'temporal:local-datetime',
  isValue: instanceOf<Temporal.PlainDateTime>('PlainDateTime'),
  parse: (raw: string) => T().PlainDateTime.from(splitNanos(parseLocalDateTime(raw))),
  format: value => value.toString(),
  equals: (a, b) => a.equals(b),
})

const makeZoned = (strict = false) =>
  defineCodec<ZonedRaw, Temporal.ZonedDateTime, ZonedOptions | undefined>({
    name: 'temporal:zoned-datetime',
    isValue: instanceOf<Temporal.ZonedDateTime>('ZonedDateTime'),
    parse(raw) {
      if (raw instanceof Object) {
        return instantOf(parseRfc3339(raw.at)).toZonedDateTimeISO(String(raw.zone))
      }
      const record = parseRfc9557(raw)
      const value = instantOf(record).toZonedDateTimeISO(record.timeZone)
      if (value.offsetNanoseconds !== record.offsetMinutes * 60e9) {
        throw new RangeError(`the offset ${record.offset} is not the offset of ${record.timeZone}`)
      }
      const calendar = record.annotations['u-ca']
      return calendar === undefined ? value : value.withCalendar(calendar)
    },
    format(value, options) {
      if (options?.wire !== 'object') return value.toString()
      const at = value.toString({ timeZoneName: 'never', calendarName: 'never' })
      return { at, zone: value.timeZoneId }
    },
    equals: strict
      ? (a, b) => a.equals(b)
      : (a, b) => a.epochNanoseconds === b.epochNanoseconds && a.timeZoneId === b.timeZoneId,
  })

/**
 * RFC 9557 `"…-05:00[America/Toronto]"` or `{ at, zone }` ↔ `Temporal.ZonedDateTime`. The wire
 * offset must be the offset of the zone at that instant. `equals` compares the instant and the
 * zone. The `wire` option sets the form that `serialize` writes.
 */
export const zonedDateTime: Codec<ZonedRaw, Temporal.ZonedDateTime, ZonedOptions | undefined> =
  makeZoned()

/** `"2026-12"` ↔ `Temporal.PlainYearMonth`. */
export const yearMonth: Codec<string, Temporal.PlainYearMonth> = defineCodec({
  name: 'temporal:year-month',
  isValue: instanceOf<Temporal.PlainYearMonth>('PlainYearMonth'),
  parse: (raw: string) => T().PlainYearMonth.from(parseYearMonth(raw)),
  format: value => value.toString(),
  equals: (a, b) => a.equals(b),
})

/**
 * ISO 8601 or a number ↔ `Temporal.Duration`. The `unit` option is `'iso'` (default), `'s'` or
 * `'ms'`. Each unit is kept on the wire. `equals` compares years, months, weeks and days per
 * unit and the rest by length: `PT1H` equals `PT60M`, but `P1M` is not `P30D`.
 */
export const duration: Codec<
  string | number,
  Temporal.Duration,
  { unit?: 'iso' | 's' | 'ms' } | undefined
> = defineCodec<string | number, Temporal.Duration, { unit?: 'iso' | 's' | 'ms' } | undefined>({
  name: 'temporal:duration',
  isValue: instanceOf<Temporal.Duration>('Duration'),
  parse: (raw, options) => T().Duration.from(readDuration(raw, options?.unit)),
  format: (value, options) => writeDuration(durationFields(value), options?.unit),
  equals: (a, b) => sameDuration(durationFields(a), durationFields(b)),
})

/**
 * `"a/b"`, `"a/PT1H"`, `"P1D/b"` or `{ start, end }` ↔ a frozen `{ start, end }` of
 * `Temporal.Instant`. A duration is added in UTC. Both ends must be there.
 */
export const interval: Codec<IntervalRaw, TemporalInterval, IntervalOptions | undefined> =
  defineCodec<IntervalRaw, TemporalInterval, IntervalOptions | undefined>({
    name: 'temporal:interval',
    isValue: (input): input is TemporalInterval =>
      input instanceof Object &&
      datetime.isValue((input as Partial<TemporalInterval>).start) &&
      datetime.isValue((input as Partial<TemporalInterval>).end),
    parse(raw) {
      const { start, end } = readInterval(
        raw,
        text => instantOf(parseRfc3339(text)),
        (at, fields, sign) => {
          const step = T().Duration.from(fields)
          return at
            .toZonedDateTimeISO('UTC')
            .add(sign < 0 ? step.negated() : step)
            .toInstant()
        },
      )
      if (T().Instant.compare(start, end) > 0)
        throw new RangeError('the interval ends before it starts')
      return { start, end }
    },
    format(value, options) {
      const start = value.start.toString()
      const end = value.end.toString()
      return options?.wire === 'object' ? { start, end } : `${start}/${end}`
    },
    equals: (a, b) => a.start.equals(b.start) && a.end.equals(b.end),
  })

/** The Temporal date family. `zonedDateTime({ strict: true })` also compares the calendar. */
export const temporalFamily = Object.freeze({
  name: 'temporal',
  /** Gives the date codec. */
  date: () => date,
  /** Gives the datetime codec. */
  datetime: () => datetime,
  /** Gives the epoch codec. */
  epoch: () => epoch,
  /** Gives the time codec. */
  time: () => time,
  /** Gives the local datetime codec. */
  localDateTime: () => localDateTime,
  /** Gives the zoned datetime codec. Pass `{ strict: true }` for the strict codec. */
  zonedDateTime: (options?: StrictOptions) => (options?.strict ? makeZoned(true) : zonedDateTime),
  /** Gives the year-month codec. */
  yearMonth: () => yearMonth,
  /** Gives the duration codec. */
  duration: () => duration,
  /** Gives the interval codec. */
  interval: () => interval,
}) satisfies DateCodecFamily<TemporalTypes>

/**
 * Each Temporal codec, keyed by its kind (`date`) and by an alias with the adapter prefix
 * (`temporal:date`). Use the prefixed keys when an app registers two date families.
 */
export const codecs = Object.freeze({
  date,
  datetime,
  epoch,
  time,
  'local-datetime': localDateTime,
  'zoned-datetime': zonedDateTime,
  'year-month': yearMonth,
  duration,
  interval,
  'temporal:date': date,
  'temporal:datetime': datetime,
  'temporal:epoch': epoch,
  'temporal:time': time,
  'temporal:local-datetime': localDateTime,
  'temporal:zoned-datetime': zonedDateTime,
  'temporal:year-month': yearMonth,
  'temporal:duration': duration,
  'temporal:interval': interval,
})
