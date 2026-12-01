import is from '@sindresorhus/is'

import { defineCodec } from '../codec.js'
import { toBigInt } from '../internal.js'

/**
 * The `bigint` codec: a string of digits to a `bigint`, and back to a string. A number raw is
 * accepted when it is a safe integer. The raw is a string because JSON has no `bigint`.
 */
export const bigint = defineCodec<string | number, bigint>({
  name: 'bigint',
  isValue: (input): input is bigint => is.bigint(input),
  parse: raw => toBigInt(raw),
  format: value => value.toString(),
})
