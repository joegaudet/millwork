import type { StandardSchemaV1 } from '@standard-schema/spec'

import { parseWith, type Codec } from './codec.js'

/**
 * Makes a Standard Schema (v1) from a codec. `validate` reads the raw form with the strict
 * path, so bad input gives issues and no `onInvalid` report. `null` and `undefined` give an
 * issue: a shape schema decides if a field is optional.
 */
export function toStandardSchema<Raw, Value, Options>(
  codec: Codec<Raw, Value, Options>,
  options?: Options,
): StandardSchemaV1<Raw, Value> {
  return {
    '~standard': {
      version: 1,
      vendor: 'millwork',
      validate(raw) {
        try {
          return { value: parseWith(codec, raw as Raw, options) }
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error)
          return { issues: [{ message: `[millwork] ${codec.name}: ${reason}` }] }
        }
      },
    },
  }
}
