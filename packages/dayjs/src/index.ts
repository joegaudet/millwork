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
  sameDuration,
  writeDuration,
  type Codec,
  type DateCodecFamily,
  type DurationFields,
  type EpochUnit,
  type ZonedOptions,
} from '@millwork-ts/core'
import dayjs, { type Dayjs } from 'dayjs'
import durationPlugin, { type Duration } from 'dayjs/plugin/duration.js'
import timezone from 'dayjs/plugin/timezone.js'
import utc from 'dayjs/plugin/utc.js'

export type { ZonedOptions } from '@millwork-ts/core'

// The codecs need these plugins. `extend` is safe to call more than one time.
dayjs.extend(utc)
dayjs.extend(timezone)
dayjs.extend(durationPlugin)

/** The dayjs type of each date kind. dayjs has no interval type. */
export interface DayjsTypes {
  date: Dayjs
  time: Dayjs
  localDateTime: Dayjs
  instant: Dayjs
  zonedDateTime: Dayjs
  yearMonth: Dayjs
  duration: Duration
  interval: never
}

/** Options of the codec factories that compare instants. */
export interface StrictOptions {
  /** Also compare the offset and the zone. The default compares the instant only. */
  strict?: boolean
}

/** The raw wire form of a zoned datetime: RFC 9557 text, or `{ at, zone }`. */
export type ZonedRaw = string | { at: string; zone: string }

// The timezone plugin keeps the zone name here. It has no public getter.
const zoneOf = (value: Dayjs) => (value as unknown as { $x?: { $timezone?: string } }).$x?.$timezone

// The public getters of a dayjs Duration fold weeks into days, so read the units as given.
const fieldsOf = (value: Duration): DurationFields =>
  (value as unknown as { $d: DurationFields }).$d

function valid(value: Dayjs): Dayjs {
  if (!value.isValid()) throw new RangeError('invalid Dayjs')
  return value
}

const isDayjs = (input: unknown): input is Dayjs => dayjs.isDayjs(input) && input.isValid()

const wall = (value: Dayjs) =>
  value.format('YYYY-MM-DDTHH:mm:ss') + fraction(value.millisecond() * 1e6)

const instantText = (value: Dayjs, keepOffset = false) => {
  if (!keepOffset) return value.toISOString().replace(/\.?0+Z$/, 'Z')
  const offset = value.utcOffset()
  return wall(value) + (offset === 0 ? 'Z' : formatOffset(offset))
}

// dayjs reads an offset of 16 minutes or less as hours, so such an offset is bad input.
function withOffset(value: Dayjs, minutes: number): Dayjs {
  if (minutes !== 0 && Math.abs(minutes) <= 16) {
    throw new RangeError(`dayjs cannot hold an offset of ${minutes} minutes`)
  }
  return value.utcOffset(minutes)
}

// A local date at midnight. `setFullYear` keeps years below 100, where `new Date(y, …)` does not.
function localMidnight(year: number, month: number, day: number): Dayjs {
  const at = new Date(0)
  at.setFullYear(year, month - 1, day)
  at.setHours(0, 0, 0, 0)
  return dayjs(at)
}

function utcWall(
  year: number,
  month: number,
  day: number,
  record: { hour: number; minute: number; second: number; nanosecond: number },
): Dayjs {
  const at = new Date(0)
  at.setUTCFullYear(year, month - 1, day)
  at.setUTCHours(record.hour, record.minute, record.second, Math.floor(record.nanosecond / 1e6))
  return dayjs.utc(at)
}

// Plain kinds compare the text that they serialize to.
function plain(name: string, read: (raw: string) => Dayjs, write: (value: Dayjs) => string) {
  return defineCodec<string, Dayjs, undefined>({
    name: `dayjs:${name}`,
    isValue: isDayjs,
    parse: raw => valid(read(raw)),
    format: write,
    equals: (a, b) => write(a) === write(b),
  })
}

const sameInstant = (a: Dayjs, b: Dayjs) => a.valueOf() === b.valueOf()
const strictSame = (a: Dayjs, b: Dayjs) =>
  sameInstant(a, b) && a.utcOffset() === b.utcOffset() && zoneOf(a) === zoneOf(b)

const makeDatetime = (strict = false) =>
  defineCodec<string, Dayjs, { keepOffset?: boolean } | undefined>({
    name: 'dayjs:datetime',
    isValue: isDayjs,
    parse(raw, options) {
      const { epochMilliseconds, offsetMinutes } = parseRfc3339(raw)
      const value = dayjs(epochMilliseconds)
      return valid(options?.keepOffset ? withOffset(value, offsetMinutes) : value)
    },
    format: (value, options) => instantText(value, options?.keepOffset),
    equals: strict ? strictSame : sameInstant,
  })

const makeEpoch = (strict = false) =>
  defineCodec<number | string, Dayjs, { unit?: EpochUnit } | undefined>({
    name: 'dayjs:epoch',
    isValue: isDayjs,
    parse: (raw, options) => valid(dayjs(parseEpoch(raw, options?.unit ?? 'ms').epochMilliseconds)),
    format: (value, options) => formatEpoch(BigInt(value.valueOf()) * 1_000_000n, options?.unit),
    equals: strict ? strictSame : sameInstant,
  })

/** `"2026-12-01"` ↔ a `Dayjs` at local midnight of that day (never UTC midnight). */
export const date: Codec<string, Dayjs> = plain(
  'date',
  raw => {
    const { year, month, day } = parseIsoDate(raw)
    return localMidnight(year, month, day)
  },
  value => value.format('YYYY-MM-DD'),
)

/**
 * RFC 3339 ↔ a `Dayjs`. The value is local, and `serialize` writes `Z`. With `keepOffset`, the
 * value keeps the wire offset (`utcOffset`), and `serialize` writes it.
 */
export const datetime: Codec<string, Dayjs, { keepOffset?: boolean } | undefined> = makeDatetime()

/** An epoch number ↔ a local `Dayjs`. The `unit` option is `'s'`, `'ms'` (default), `'us'` or `'ns'`. */
export const epoch: Codec<number | string, Dayjs, { unit?: EpochUnit } | undefined> = makeEpoch()

/** `"14:30:00"` ↔ a UTC `Dayjs` of today, so that the wall clock never moves. */
export const time: Codec<string, Dayjs> = plain(
  'time',
  raw => {
    const today = dayjs.utc()
    return utcWall(today.year(), today.month() + 1, today.date(), parseIsoTime(raw))
  },
  value => value.format('HH:mm:ss') + fraction(value.millisecond() * 1e6),
)

/** `"2026-12-01T14:30:00"` ↔ a UTC `Dayjs`, so that a DST gap cannot move the wall clock. */
export const localDateTime: Codec<string, Dayjs> = plain(
  'local-datetime',
  raw => {
    const record = parseLocalDateTime(raw)
    return utcWall(record.year, record.month, record.day, record)
  },
  wall,
)

const makeZoned = (strict = false) =>
  defineCodec<ZonedRaw, Dayjs, ZonedOptions | undefined>({
    name: 'dayjs:zoned-datetime',
    isValue: (input): input is Dayjs => isDayjs(input) && zoneOf(input) !== undefined,
    parse(raw) {
      if (raw instanceof Object) {
        return valid(dayjs(parseRfc3339(raw.at).epochMilliseconds).tz(String(raw.zone)))
      }
      const record = parseRfc9557(raw)
      const value = valid(dayjs(record.epochMilliseconds).tz(record.timeZone))
      if (value.utcOffset() !== record.offsetMinutes) {
        throw new RangeError(`the offset ${record.offset} is not the offset of ${record.timeZone}`)
      }
      return value
    },
    format(value, options) {
      const at = wall(value) + formatOffset(value.utcOffset())
      const zone = zoneOf(value) ?? ''
      return options?.wire === 'object' ? { at, zone } : `${at}[${zone}]`
    },
    equals: strict ? strictSame : (a, b) => sameInstant(a, b) && zoneOf(a) === zoneOf(b),
  })

/**
 * RFC 9557 `"…-05:00[America/Toronto]"` or `{ at, zone }` ↔ a `Dayjs` in that zone (`.tz()`).
 * The wire offset must be the offset of the zone at that instant. `equals` compares the instant
 * and the zone.
 */
export const zonedDateTime: Codec<ZonedRaw, Dayjs, ZonedOptions | undefined> = makeZoned()

/** `"2026-12"` ↔ a `Dayjs` at local midnight of the first day of the month. */
export const yearMonth: Codec<string, Dayjs> = plain(
  'year-month',
  raw => {
    const { year, month } = parseYearMonth(raw)
    return localMidnight(year, month, 1)
  },
  value => value.format('YYYY-MM'),
)

/**
 * ISO 8601 or a number ↔ a dayjs `Duration`. The `unit` option is `'iso'` (default), `'s'` or
 * `'ms'`. Each unit is kept on the wire. `equals` compares years, months, weeks and days per
 * unit and the rest by length.
 */
export const duration: Codec<string | number, Duration, { unit?: 'iso' | 's' | 'ms' } | undefined> =
  defineCodec<string | number, Duration, { unit?: 'iso' | 's' | 'ms' } | undefined>({
    name: 'dayjs:duration',
    isValue: (input): input is Duration => dayjs.isDuration(input),
    parse(raw, options) {
      // dayjs has no unit below the millisecond, so microseconds and nanoseconds become a fraction.
      const { microseconds = 0, nanoseconds = 0, ...fields } = readDuration(raw, options?.unit)
      const milliseconds = (fields.milliseconds ?? 0) + microseconds / 1e3 + nanoseconds / 1e6
      return dayjs.duration({ ...fields, milliseconds })
    },
    format: (value, options) => writeDuration(fieldsOf(value), options?.unit),
    equals: (a, b) => sameDuration(fieldsOf(a), fieldsOf(b)),
  })

/** The dayjs date family. The factories that compare instants take `{ strict: true }`. */
export const dayjsFamily = Object.freeze({
  name: 'dayjs',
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
}) satisfies DateCodecFamily<DayjsTypes>

/**
 * Each dayjs codec, keyed by its kind (`date`) and by an alias with the adapter prefix
 * (`dayjs:date`). Use the prefixed keys when an app registers two date families.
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
  'dayjs:date': date,
  'dayjs:datetime': datetime,
  'dayjs:epoch': epoch,
  'dayjs:time': time,
  'dayjs:local-datetime': localDateTime,
  'dayjs:zoned-datetime': zonedDateTime,
  'dayjs:year-month': yearMonth,
  'dayjs:duration': duration,
})
