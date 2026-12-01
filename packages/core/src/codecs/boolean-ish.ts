import is from '@sindresorhus/is'

import { defineCodec } from '../codec.js'
import { fail } from '../internal.js'

/** Options of the `boolean-ish` codec: the raw values that serialize writes. */
export interface BooleanIshOptions {
  /** The raw for `true`. The default is `true`. */
  true?: string | number | boolean
  /** The raw for `false`. The default is `false`. */
  false?: string | number | boolean
}

const TRUE = new Set(['true', 't', 'yes', 'y', 'on', '1'])
const FALSE = new Set(['false', 'f', 'no', 'n', 'off', '0'])

/** The `boolean-ish` codec: `"true"`, `"1"`, `"Y"`, `"yes"`, `"on"`, `1` and their opposites. */
export const booleanIsh = defineCodec<
  string | number | boolean,
  boolean,
  BooleanIshOptions | undefined
>({
  name: 'boolean-ish',
  isValue: (input): input is boolean => is.boolean(input),
  parse(raw) {
    if (is.boolean(raw)) return raw
    const token = is.string(raw) || is.number(raw) ? String(raw).toLowerCase() : ''
    if (TRUE.has(token)) return true
    return FALSE.has(token) ? false : fail('not a boolean')
  },
  format: (value, options) => (value ? (options?.true ?? true) : (options?.false ?? false)),
})
