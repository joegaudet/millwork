import { defineCodec, type Codec } from '@millwork-ts/core'

/** The methods that the codec uses. `decimal.js`, `big.js` and `bignumber.js` all have them. */
export interface DecimalLike {
  /** Writes the number with `scale` digits after the point. */
  toFixed(scale?: number): string
  /** Returns `true` if the other number is equal. */
  eq(other: never): boolean
}

/** A decimal library constructor: `Decimal`, `Big` or `BigNumber`. */
export type DecimalLibrary<T extends DecimalLike> = new (value: string) => T

/** Options of a codec from `decimalCodec`. */
export interface DecimalOptions {
  /** The number of digits after the point on serialize. It throws a `RangeError` if digits are lost. */
  scale?: number
}

/**
 * Makes a `decimal` codec for a decimal library. Give it the `Decimal`, `Big` or `BigNumber`
 * constructor. The raw value is a decimal string. A number is also read, but never written.
 * The codec writes plain notation, never exponent notation.
 *
 * The default name is `'big-decimal'`, so that it does not clash with the `decimal` codec of
 * `@millwork-ts/core` when an app registers both. Give `name` to use another name.
 */
export function decimalCodec<T extends DecimalLike>(
  lib: DecimalLibrary<T>,
  name = 'big-decimal',
): Codec<string | number, T, DecimalOptions | undefined> {
  return defineCodec<string | number, T, DecimalOptions | undefined>({
    name,
    isValue: (input): input is T => input instanceof lib,
    equals: (a, b) => a.eq(b as never),
    parse(raw) {
      const text = Number.isFinite(raw) ? String(raw) : raw
      if (!isString(text) || !NUMBER.test(text)) {
        throw new TypeError(`not a decimal: ${String(raw)}`)
      }
      // decimal.js and big.js do not freeze their values. A codec value must be frozen.
      return Object.freeze(new lib(text))
    },
    format(value, options) {
      const scale = options?.scale
      if (scale === undefined) return value.toFixed()
      const text = value.toFixed(scale)
      if (!new lib(text).eq(value as never)) {
        throw new RangeError(`digits would be lost at scale ${scale}`)
      }
      return text
    },
  })
}

// A finite decimal: no `NaN`, `Infinity`, hex or binary forms.
const NUMBER = /^[-+]?(\d+(?:\.\d*)?|\.\d+)(e[-+]?\d+)?$/i

function isString(input: unknown): input is string {
  return Object.prototype.toString.call(input) === '[object String]'
}
