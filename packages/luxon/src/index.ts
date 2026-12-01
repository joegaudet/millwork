import {
  defineCodec,
  formatEpoch,
  formatOffset,
  fraction,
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
  type ZonedOptions,
} from '@millwork-ts/core'
import { DateTime, Duration, FixedOffsetZone, Interval } from 'luxon'

export type { ZonedOptions, IntervalOptions } from '@millwork-ts/core'

/** The luxon type of each date kind. */
export interface LuxonTypes {
  date: DateTime
  time: DateTime
  localDateTime: DateTime
  instant: DateTime
  zonedDateTime: DateTime
  yearMonth: DateTime
  duration: Duration
  interval: Interval
}

/** Options of the codec factories that compare instants. */
export interface StrictOptions {
  /** Also compare the zone and the locale (luxon `equals`). The default compares the instant only. */
  strict?: boolean
}

/** The raw wire form of a zoned datetime: RFC 9557 text, or `{ at, zone }`. */
export type ZonedRaw = string | { at: string; zone: string }
/** The raw wire form of an interval: `start/end` text, or `{ start, end }`. */
export type IntervalRaw = string | { start: string; end: string }

const UTC = { zone: 'utc' }

function valid<V extends DateTime | Duration | Interval>(value: V): V {
  if (!value.isValid) throw new RangeError(`invalid luxon value: ${value.invalidReason ?? ''}`)
  return value
}

const isDateTime = (input: unknown): input is DateTime =>
  DateTime.isDateTime(input) && input.isValid

// The wall-clock fields, with no offset: `2026-12-01T14:30:00.5`.
const wall = (dt: DateTime) => dt.toFormat("yyyy-MM-dd'T'HH:mm:ss") + fraction(dt.millisecond * 1e6)

const instantText = (dt: DateTime, keepOffset = false) => {
  const at = keepOffset ? dt : dt.toUTC()
  return wall(at) + (at.offset === 0 ? 'Z' : formatOffset(at.offset))
}

const sameInstant = (a: DateTime, b: DateTime) => +a === +b

// Plain kinds compare the text that they serialize to.
function plain(name: string, read: (raw: string) => DateTime, write: (dt: DateTime) => string) {
  return defineCodec<string, DateTime, undefined>({
    name: `luxon:${name}`,
    isValue: isDateTime,
    parse: raw => valid(read(raw)),
    format: write,
    equals: (a, b) => write(a) === write(b),
  })
}

const makeDatetime = (strict = false) =>
  defineCodec<string, DateTime, { keepOffset?: boolean } | undefined>({
    name: 'luxon:datetime',
    isValue: isDateTime,
    parse(raw, options) {
      const { epochMilliseconds, offsetMinutes } = parseRfc3339(raw)
      const zone = options?.keepOffset ? FixedOffsetZone.instance(offsetMinutes) : undefined
      return valid(DateTime.fromMillis(epochMilliseconds, zone ? { zone } : {}))
    },
    format: (value, options) => instantText(value, options?.keepOffset),
    equals: strict ? (a, b) => a.equals(b) : sameInstant,
  })

const makeEpoch = (strict = false) =>
  defineCodec<number | string, DateTime, { unit?: EpochUnit } | undefined>({
    name: 'luxon:epoch',
    isValue: isDateTime,
    parse: (raw, options) =>
      valid(DateTime.fromMillis(parseEpoch(raw, options?.unit ?? 'ms').epochMilliseconds)),
    format: (value, options) => formatEpoch(BigInt(value.toMillis()) * 1_000_000n, options?.unit),
    equals: strict ? (a, b) => a.equals(b) : sameInstant,
  })

const makeZoned = (strict = false) =>
  defineCodec<ZonedRaw, DateTime, ZonedOptions | undefined>({
    name: 'luxon:zoned-datetime',
    // A fixed-offset zone (`UTC-5`) is not an RFC 9557 zone name, so it is not a zoned value.
    isValue: (input): input is DateTime =>
      isDateTime(input) && (input.zone.type === 'iana' || input.zoneName === 'UTC'),
    parse(raw) {
      if (raw instanceof Object) {
        const { epochMilliseconds } = parseRfc3339(raw.at)
        return valid(DateTime.fromMillis(epochMilliseconds, { zone: String(raw.zone) }))
      }
      const record = parseRfc9557(raw)
      const value = valid(DateTime.fromMillis(record.epochMilliseconds, { zone: record.timeZone }))
      if (value.offset !== record.offsetMinutes) {
        throw new RangeError(`the offset ${record.offset} is not the offset of ${record.timeZone}`)
      }
      return value
    },
    format(value, options) {
      const at = wall(value) + formatOffset(value.offset)
      const zone = value.zoneName ?? ''
      return options?.wire === 'object' ? { at, zone } : `${at}[${zone}]`
    },
    equals: strict ? (a, b) => a.equals(b) : (a, b) => +a === +b && a.zoneName === b.zoneName,
  })

const toFields = (value: Duration): DurationFields => value.toObject()

// luxon has no unit below the millisecond, so microseconds and nanoseconds become a fraction.
const toDuration = ({ microseconds = 0, nanoseconds = 0, ...fields }: DurationFields) =>
  valid(
    Duration.fromObject({
      ...fields,
      milliseconds: (fields.milliseconds ?? 0) + microseconds / 1e3 + nanoseconds / 1e6,
    }),
  )

const makeInterval = (strict = false) =>
  defineCodec<IntervalRaw, Interval, IntervalOptions | undefined>({
    name: 'luxon:interval',
    isValue: (input): input is Interval => Interval.isInterval(input) && input.isValid,
    parse(raw) {
      const { start, end } = readInterval(
        raw,
        text => valid(DateTime.fromMillis(parseRfc3339(text).epochMilliseconds)),
        // Calendar units are added in UTC, so the local zone does not change the result.
        (at, fields, sign) =>
          at
            .toUTC()
            .plus(toDuration(fields).mapUnits(n => n * sign))
            .toLocal(),
      )
      return valid(Interval.fromDateTimes(start, end))
    },
    format(value, options) {
      const start = instantText(value.start as DateTime)
      const end = instantText(value.end as DateTime)
      return options?.wire === 'object' ? { start, end } : `${start}/${end}`
    },
    equals: strict
      ? (a, b) => a.equals(b)
      : (a, b) => +(a.start ?? 0) === +(b.start ?? 0) && +(a.end ?? 0) === +(b.end ?? 0),
  })

/** `"2026-12-01"` ↔ a `DateTime` at local midnight of that day. `equals` compares the day. */
export const date: Codec<string, DateTime> = plain(
  'date',
  raw => DateTime.fromObject(parseIsoDate(raw)),
  dt => dt.toFormat('yyyy-MM-dd'),
)

/**
 * RFC 3339 ↔ a `DateTime`. The value is in the local zone, and `serialize` writes `Z`. With
 * `keepOffset`, the value keeps the wire offset (`setZone: true`), and `serialize` writes it.
 */
export const datetime: Codec<string, DateTime, { keepOffset?: boolean } | undefined> =
  makeDatetime()

/** An epoch number ↔ a `DateTime`. The `unit` option is `'s'`, `'ms'` (default), `'us'` or `'ns'`. */
export const epoch: Codec<number | string, DateTime, { unit?: EpochUnit } | undefined> = makeEpoch()

/** `"14:30:00"` ↔ a `DateTime` of today in UTC, so that the wall clock never moves. */
export const time: Codec<string, DateTime> = plain(
  'time',
  raw => DateTime.fromObject(splitNanos(parseIsoTime(raw)), UTC),
  dt => dt.toFormat('HH:mm:ss') + fraction(dt.millisecond * 1e6),
)

/** `"2026-12-01T14:30:00"` ↔ a `DateTime` in UTC, so that a DST gap cannot move the wall clock. */
export const localDateTime: Codec<string, DateTime> = plain(
  'local-datetime',
  raw => DateTime.fromObject(splitNanos(parseLocalDateTime(raw)), UTC),
  wall,
)

/** RFC 9557 `"…-05:00[America/Toronto]"` or `{ at, zone }` ↔ a `DateTime` in that zone. */
export const zonedDateTime: Codec<ZonedRaw, DateTime, ZonedOptions | undefined> = makeZoned()

/** `"2026-12"` ↔ a `DateTime` at local midnight of the first day of the month. */
export const yearMonth: Codec<string, DateTime> = plain(
  'year-month',
  raw => DateTime.fromObject({ ...parseYearMonth(raw), day: 1 }),
  dt => dt.toFormat('yyyy-MM'),
)

/**
 * ISO 8601 or a number ↔ a luxon `Duration`. The `unit` option is `'iso'` (default), `'s'` or
 * `'ms'`. Each unit is kept on the wire. `equals` compares years, months, weeks and days per
 * unit and the rest by length: `PT1H` equals `PT60M`, but `P1M` is not `P30D`.
 */
export const duration: Codec<string | number, Duration, { unit?: 'iso' | 's' | 'ms' } | undefined> =
  defineCodec<string | number, Duration, { unit?: 'iso' | 's' | 'ms' } | undefined>({
    name: 'luxon:duration',
    isValue: (input): input is Duration => Duration.isDuration(input) && input.isValid,
    parse: (raw, options) => toDuration(readDuration(raw, options?.unit)),
    format: (value, options) => writeDuration(toFields(value), options?.unit),
    equals: (a, b) => sameDuration(toFields(a), toFields(b)),
  })

/** `"a/b"`, `"a/PT1H"`, `"P1D/b"` or `{ start, end }` ↔ a luxon `Interval` (half-open). */
export const interval: Codec<IntervalRaw, Interval, IntervalOptions | undefined> = makeInterval()

function splitNanos<R extends { nanosecond: number }>(record: R) {
  const { nanosecond, ...rest } = record
  return { ...rest, millisecond: Math.floor(nanosecond / 1e6) }
}

/** The luxon date family. The factories that compare instants take `{ strict: true }`. */
export const luxonFamily = Object.freeze({
  name: 'luxon',
  /** Gives the date codec. */
  date: () => date,
  /** Gives the datetime codec. Pass `{ strict: true }` for the strict codec. */
  datetime: (options?: StrictOptions) => (options?.strict ? makeDatetime(true) : datetime),
  /** Gives the epoch codec. Pass `{ strict: true }` for the strict codec. */
  epoch: (options?: StrictOptions) => (options?.strict ? makeEpoch(true) : epoch),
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
  /** Gives the interval codec. Pass `{ strict: true }` for the strict codec. */
  interval: (options?: StrictOptions) => (options?.strict ? makeInterval(true) : interval),
}) satisfies DateCodecFamily<LuxonTypes>

/**
 * Each luxon codec, keyed by its kind (`date`) and by an alias with the adapter prefix
 * (`luxon:date`). Use the prefixed keys when an app registers two date families.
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
  'luxon:date': date,
  'luxon:datetime': datetime,
  'luxon:epoch': epoch,
  'luxon:time': time,
  'luxon:local-datetime': localDateTime,
  'luxon:zoned-datetime': zonedDateTime,
  'luxon:year-month': yearMonth,
  'luxon:duration': duration,
  'luxon:interval': interval,
})
