import {
  defineCodec,
  parseRfc3339,
  parseRfc9557,
  type Codec,
  type DateCodecFamily,
} from '@millwork-ts/core'
import { TZDate } from '@date-fns/tz'
import { lightFormat } from 'date-fns'

import { codecs as mainCodecs, dateFnsFamily, type DateFnsTypes } from './index.js'
import { frozen, isValidDate, lockSetters } from './frozen.js'
import { formatOffset, fraction } from './wire.js'

/** The `TZDate` that the zoned codec gives. It is frozen, and each setter throws. */
export class FrozenTZDate extends TZDate {}
lockSetters(FrozenTZDate.prototype, TZDate.prototype)

/** Options of the `zoned-datetime` codec. */
export interface ZonedOptions {
  /** The form that `serialize` writes. The default is `'rfc9557'`. Both forms are read. */
  wire?: 'rfc9557' | 'object'
}

type ZonedRaw = string | { at: string; zone: string }

function zoned(epochMilliseconds: number, zone: string): TZDate {
  return frozen(new FrozenTZDate(epochMilliseconds, zone))
}

/**
 * RFC 9557 `"…-05:00[America/Toronto]"` or `{ at, zone }` ↔ a frozen `TZDate`. The wire offset
 * must be the offset of the zone at that instant. `equals` compares the instant and the zone.
 */
export const zonedDateTime: Codec<ZonedRaw, TZDate, ZonedOptions | undefined> = defineCodec<
  ZonedRaw,
  TZDate,
  ZonedOptions | undefined
>({
  name: 'date-fns:zoned-datetime',
  isValue: (input): input is TZDate => input instanceof TZDate && isValidDate(input),
  parse(raw) {
    if (raw instanceof Object)
      return zoned(parseRfc3339(raw.at).epochMilliseconds, String(raw.zone))
    const record = parseRfc9557(raw)
    const value = zoned(record.epochMilliseconds, record.timeZone)
    if (-value.getTimezoneOffset() !== record.offsetMinutes) {
      throw new RangeError(`the offset ${record.offset} is not the offset of ${record.timeZone}`)
    }
    return value
  },
  format(value, options) {
    const at =
      lightFormat(value, "yyyy-MM-dd'T'HH:mm:ss") +
      fraction(value.getMilliseconds() * 1e6) +
      formatOffset(-value.getTimezoneOffset())
    const zone = value.timeZone ?? ''
    return options?.wire === 'object' ? { at, zone } : `${at}[${zone}]`
  },
  equals: (a, b) => a.getTime() === b.getTime() && a.timeZone === b.timeZone,
})

/** The date-fns date family with the zoned codec. */
export const dateFnsTzFamily = Object.freeze({
  ...dateFnsFamily,
  zonedDateTime: () => zonedDateTime,
}) satisfies DateCodecFamily<DateFnsTypes>

/** The codecs of the main entry, plus `zoned-datetime` and `date-fns:zoned-datetime`. */
export const codecs = Object.freeze({
  ...mainCodecs,
  'zoned-datetime': zonedDateTime,
  'date-fns:zoned-datetime': zonedDateTime,
})
