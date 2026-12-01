import is from '@sindresorhus/is'

import { defineCodec } from '../codec.js'
import { Decimal } from '../decimal.js'

/** Options of the `decimal` codec. */
export interface DecimalOptions {
  /** The number of digits after the point on serialize. It throws a `RangeError` if digits are lost. */
  scale?: number
}

/** The `decimal` codec: a decimal string (or a number on read) to an exact `Decimal`. */
export const decimal = defineCodec<string | number, Decimal, DecimalOptions | undefined>({
  name: 'decimal',
  isValue: (input): input is Decimal => input instanceof Decimal,
  equals: (a, b) => a.equals(b),
  parse: raw => Decimal.from(raw),
  format: (value, options) =>
    is.undefined(options?.scale) ? value.toString() : value.toFixed(options.scale),
})
