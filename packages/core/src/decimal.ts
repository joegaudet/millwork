import is from '@sindresorhus/is'

import {
  compareParts,
  formatDecimalParts,
  numberToParts,
  parseDecimalParts,
  rescale,
} from './internal.js'

/**
 * An exact decimal number. It keeps the digits and the scale of the wire string, so
 * `"123.4500"` writes back as `"123.4500"`. A `Decimal` is immutable. `equals` ignores
 * trailing zeros. It does no arithmetic: use `@millwork-ts/decimal` for math.
 */
export class Decimal {
  /** The integer digits: the value is `coefficient / 10 ** scale`. */
  readonly coefficient: bigint
  /** The number of digits after the point. */
  readonly scale: number

  private constructor(coefficient: bigint, scale: number) {
    this.coefficient = coefficient
    this.scale = scale
    Object.freeze(this)
  }

  /** Makes a `Decimal` from a decimal string (exponent notation is allowed) or a finite number. */
  static from(input: string | number): Decimal {
    const parts = is.number(input)
      ? numberToParts(input)
      : is.string(input)
        ? parseDecimalParts(input, true)
        : undefined
    if (!parts) throw new TypeError(`not a decimal: ${String(input)}`)
    return new Decimal(parts.coefficient, parts.scale)
  }

  /** Writes the decimal with its own scale. */
  toString(): string {
    return formatDecimalParts(this)
  }

  /** Gives the same text as `toString`. `JSON.stringify` calls it. */
  toJSON(): string {
    return this.toString()
  }

  /** Writes the decimal with `scale` digits after the point. It throws a `RangeError` if digits are lost. */
  toFixed(scale: number): string {
    return formatDecimalParts({ coefficient: rescale(this, scale), scale })
  }

  /** Gives the nearest `number`. Precision can be lost. */
  toNumber(): number {
    return Number(this.toString())
  }

  /** Multiplies by `10 ** places`, exactly. A negative `places` divides. */
  movePoint(places: number): Decimal {
    const scale = this.scale - places
    return scale >= 0
      ? new Decimal(this.coefficient, scale)
      : new Decimal(this.coefficient * 10n ** BigInt(-scale), 0)
  }

  /** Gives -1, 0 or 1. Trailing zeros have no effect. */
  compare(other: Decimal): number {
    return compareParts(this, other)
  }

  /** True when the two values are equal. `1.50` equals `1.5`. */
  equals(other: Decimal): boolean {
    return this.compare(other) === 0
  }
}
