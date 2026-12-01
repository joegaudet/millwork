import is from '@sindresorhus/is'
import type { StandardSchemaV1 } from '@standard-schema/spec'

import { parseWith, type Codec } from './codec.js'
import { shapeSchema } from './shapes/schema.js'
import type { Shape, StructuredClass, Value } from './shapes/shape.js'

/**
 * Makes a Standard Schema (v1) from a codec, or from a shape or value class.
 *
 * - A class gives the same schema as `shapeSchema(cls)`.
 * - For a codec, `validate` reads the raw form with the strict path, so bad input gives issues
 *   and no `onInvalid` report. `null` and `undefined` give an issue: a shape schema decides if
 *   a field is optional.
 */
export function toStandardSchema<T extends Shape | Value>(
  cls: StructuredClass<T>,
): StandardSchemaV1<unknown, T>
export function toStandardSchema<R, V, O>(
  codec: Codec<R, V, O>,
  options?: O,
): StandardSchemaV1<R, V>
export function toStandardSchema<R, V, O>(
  source: Codec<R, V, O> | StructuredClass,
  options?: O,
): StandardSchemaV1<R, V> | StandardSchemaV1<unknown, Shape | Value> {
  if (is.function(source)) return shapeSchema(source)
  const codec = source
  return {
    '~standard': {
      version: 1,
      vendor: 'millwork',
      validate(raw) {
        try {
          return { value: parseWith(codec, raw as R, options) }
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error)
          return { issues: [{ message: `[millwork] ${codec.name}: ${reason}` }] }
        }
      },
    },
  }
}
