import { defineCodec } from '@millwork-ts/core'

import { Qty } from './qty.js'

export { Qty } from './qty.js'
export type { QtyFactory } from './qty.js'

/** The object wire form of a quantity. */
export interface QuantityObject {
  value: number
  unit: string
}

/** The raw forms of the `quantity` codec: `{ value, unit }` or `"12.5 kg"`. */
export type QuantityRaw = QuantityObject | string

/** Options of the `quantity` codec. */
export interface QuantityOptions {
  /** The wire form on serialize. The default is `'object'`. Hydrate reads both forms. */
  wire?: 'object' | 'string'
}

// A string must start with a number: js-quantities reads "kg" as 1 kg and "" as 1.
const LEADING_NUMBER = /^\s*[-+]?(?:\d|\.\d)/

function parse(raw: QuantityRaw): Qty {
  if (String(raw) === raw) {
    if (!LEADING_NUMBER.test(raw)) throw new TypeError(`quantity: no number in ${raw}`)
    return Qty(raw)
  }
  const { value, unit } = raw as Partial<QuantityObject>
  if (!Number.isFinite(value) || String(unit) !== unit) {
    throw new TypeError('quantity: need { value: number, unit: string }')
  }
  return Qty(value as number, unit)
}

// `units()` and `isBase()` fill a cache on the first call. Fill them before the freeze.
function freeze(value: Qty): Qty {
  value.units()
  value.isBase()
  return Object.freeze(value)
}

/**
 * The `quantity` codec: `{ value, unit }` or `"12.5 kg"` to a frozen js-quantities `Qty`.
 * Serialize keeps the unit of the value. It does not convert.
 */
export const quantity = defineCodec<QuantityRaw, Qty, QuantityOptions | undefined>({
  name: 'quantity',
  isValue: (input): input is Qty => input instanceof Qty,
  // Incompatible units (kg and m) are not equal. `Qty.eq` throws on them.
  equals: (a, b) => a === b || (a.isCompatible(b) && a.eq(b)),
  parse: raw => freeze(parse(raw)),
  format: (value, options) =>
    options?.wire === 'string' ? value.toString() : { value: value.scalar, unit: value.units() },
})

/** The codecs of this package, keyed by name. */
export const codecs = Object.freeze({ quantity })
