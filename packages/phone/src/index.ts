import { defineCodec } from '@millwork-ts/core'
import {
  PhoneNumber,
  parsePhoneNumberWithError,
  type CountryCode,
  type MetadataJson,
} from 'libphonenumber-js/core'
import minMetadata from 'libphonenumber-js/min/metadata'

/** Options of the `phone` codec. */
export interface PhoneOptions {
  /** The country of a national number, such as `'CA'` for `"(416) 555-1234"`. */
  defaultCountry?: CountryCode
  /**
   * The libphonenumber-js metadata. The default is the `min` flavour. Give the `max` or
   * `mobile` flavour (`libphonenumber-js/max/metadata`) to get number types such as mobile.
   */
  metadata?: MetadataJson
}

/**
 * The `phone` codec: an E.164 string, such as `"+14165551234"`, to a libphonenumber-js
 * `PhoneNumber`. It reads a national number with the `defaultCountry` option. It writes E.164.
 * A number that has a length that is not possible for its country is bad input.
 */
export const phone = defineCodec<string, PhoneNumber, PhoneOptions | undefined>({
  name: 'phone',
  isValue: (input): input is PhoneNumber => input instanceof PhoneNumber,
  equals: (a, b) => a.number === b.number,
  parse(raw, options) {
    if (Object.prototype.toString.call(raw) !== '[object String]') {
      throw new TypeError('not a string')
    }
    const value = parsePhoneNumberWithError(
      raw,
      { defaultCountry: options?.defaultCountry },
      options?.metadata ?? minMetadata,
    )
    if (!value.isPossible()) throw new TypeError(`not a possible phone number: ${raw}`)
    return Object.freeze(value)
  },
  format: value => value.number,
})

/** Each codec in this package, keyed by its name. */
export const codecs = Object.freeze({ phone })
