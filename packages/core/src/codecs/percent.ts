import { defineCodec } from '../codec.js'
import { Decimal } from '../decimal.js'

/** The unit of a percent on the wire: `0.075`, `7.5` or `750`. */
export type PercentUnit = 'fraction' | 'percent' | 'bps'

/** Options of the `percent` codec. */
export interface PercentOptions {
  /** The wire unit. The default is `'fraction'`. */
  unit?: PercentUnit
  /** The raw type on serialize. The default is `'number'`. */
  as?: 'number' | 'string'
}

const PLACES: Readonly<Record<PercentUnit, number>> = { fraction: 0, percent: 2, bps: 4 }

/** A percentage. `fraction` is exact: 7.5 % is `0.075`. A `Percent` is immutable. */
export class Percent {
  readonly fraction: Decimal

  private constructor(fraction: Decimal) {
    this.fraction = fraction
    Object.freeze(this)
  }

  /** Makes a `Percent` from a fraction, where 1 is 100 %. */
  static fromFraction(fraction: Decimal): Percent {
    return new Percent(fraction)
  }

  /** Gives the value in a unit: `in('percent')` of 0.075 is `7.5`. */
  in(unit: PercentUnit): Decimal {
    return this.fraction.movePoint(PLACES[unit])
  }

  /** Gives the fraction as the nearest `number`. */
  toNumber(): number {
    return this.fraction.toNumber()
  }

  /** Returns `true` if both percents have the same fraction. */
  equals(other: Percent): boolean {
    return this.fraction.equals(other.fraction)
  }
}

/** The `percent` codec. The value is backed by an exact `Decimal` fraction. */
export const percent = defineCodec<number | string, Percent, PercentOptions | undefined>({
  name: 'percent',
  isValue: (input): input is Percent => input instanceof Percent,
  equals: (a, b) => a.equals(b),
  parse: (raw, options) =>
    Percent.fromFraction(Decimal.from(raw).movePoint(-PLACES[options?.unit ?? 'fraction'])),
  format(value, options) {
    const text = value.in(options?.unit ?? 'fraction').toString()
    return options?.as === 'string' ? text : Number(text)
  },
})
