import type { StandardSchemaV1 } from '@standard-schema/spec'

import {
  instanceFromRaw,
  validateRaw,
  type Shape,
  type StructuredClass,
  type Value,
} from './shape.js'

/**
 * A Standard Schema (v1) for a shape or value class. It checks the raw JSON form: each
 * required field, and each codec field with the strict codec read. Each issue has the path of
 * the field. A valid input gives a new standalone instance.
 */
export function shapeSchema<T extends Shape | Value>(
  cls: StructuredClass<T>,
): StandardSchemaV1<unknown, T> {
  return {
    '~standard': {
      version: 1,
      vendor: 'millwork',
      validate(raw) {
        const issues = validateRaw(cls, raw)
        return issues.length > 0 ? { issues } : { value: instanceFromRaw(cls, raw) }
      },
    },
  }
}
