import is from '@sindresorhus/is'

import { defineCodec } from '../codec.js'
import { fail } from '../internal.js'

const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/
const TOKENS: Readonly<Record<string, number>> = {
  NaN: Number.NaN,
  Infinity: Number.POSITIVE_INFINITY,
  '-Infinity': Number.NEGATIVE_INFINITY,
}

/**
 * The `number-string` codec: a number sent as a string, such as `"42"`, to a `number`. The
 * tokens `"NaN"`, `"Infinity"` and `"-Infinity"` are read and written for the special values.
 */
export const numberString = defineCodec<string | number, number>({
  name: 'number-string',
  // `is.number` rejects NaN, but NaN is a value here.
  isValue: (input): input is number => is.number(input) || Number.isNaN(input),
  parse(raw) {
    if (is.number(raw)) return raw
    if (is.string(raw) && Object.hasOwn(TOKENS, raw)) return TOKENS[raw] as number
    return is.string(raw) && NUMBER.test(raw) ? Number(raw) : fail('not a number string')
  },
  // `String(-0)` is `"0"`, so -0 is written by hand.
  format: value => (Object.is(value, -0) ? '-0' : String(value)),
})
