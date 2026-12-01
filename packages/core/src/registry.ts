import { arrayOf, nullable } from './codec.js'
import { bigint } from './codecs/bigint.js'
import { bitflags } from './codecs/bitflags.js'
import { booleanIsh } from './codecs/boolean-ish.js'
import { byteSize } from './codecs/byte-size.js'
import { bytes } from './codecs/bytes.js'
import { country, currencyCode, language, locale, timeZone } from './codecs/codes.js'
import { mapOf, setOf } from './codecs/collections.js'
import { decimal } from './codecs/decimal.js'
import { email } from './codecs/email.js'
import { geojson } from './codecs/geojson.js'
import { i18nText } from './codecs/i18n-text.js'
import { latlng } from './codecs/latlng.js'
import { mimeType } from './codecs/mime-type.js'
import { money } from './codecs/money.js'
import { numberString } from './codecs/number-string.js'
import { percent } from './codecs/percent.js'
import { rangeOf } from './codecs/range.js'
import { ratio } from './codecs/ratio.js'
import { snowflake } from './codecs/snowflake.js'
import { ulid } from './codecs/ulid.js'
import { url } from './codecs/url.js'
import { uuid } from './codecs/uuid.js'

/**
 * Each concrete codec in core, keyed by its name. The WarpDrive adapter uses it to register
 * the codecs as Transformations. Dates are not here: they come from an adapter package.
 */
export const codecs = Object.freeze({
  bigint,
  bitflags,
  'boolean-ish': booleanIsh,
  'byte-size': byteSize,
  bytes,
  country,
  'currency-code': currencyCode,
  decimal,
  email,
  geojson,
  'i18n-text': i18nText,
  language,
  latlng,
  locale,
  'mime-type': mimeType,
  money,
  'number-string': numberString,
  percent,
  ratio,
  snowflake,
  'time-zone': timeZone,
  ulid,
  url,
  uuid,
})

/** The codec factories in core, keyed by the prefix of the codec names that they make. */
export const codecFactories = Object.freeze({
  /** Makes a codec for an array of values. See `arrayOf`. */
  array: arrayOf,
  /** Makes a codec for a map of values. See `mapOf`. */
  map: mapOf,
  /** Makes a codec that keeps `null` as `null`. See `nullable`. */
  nullable,
  /** Makes a codec for a range of values. See `rangeOf`. */
  range: rangeOf,
  /** Makes a codec for a set of values. See `setOf`. */
  set: setOf,
})
