import { defineStringCodec, fail } from '../internal.js'

const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i

/** The `uuid` codec. The value is the lower-case string; `equals` ignores case. */
export const uuid = defineStringCodec('uuid', raw =>
  UUID.test(raw) ? raw.toLowerCase() : fail('uuid: not a UUID'),
)
