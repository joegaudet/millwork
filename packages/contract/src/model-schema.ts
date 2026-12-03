import is from '@sindresorhus/is'
import {
  Shape,
  Value,
  definitionOf,
  rawOf,
  shapeSchema,
  type StructuredClass,
} from '@millwork-ts/core'
import type { StandardSchemaV1 } from '@standard-schema/spec'

type Result<T> = StandardSchemaV1.Result<T>

/** `true` for JSON data only: primitives, arrays and plain objects, with no class instances. */
function isJson(input: unknown): boolean {
  if (is.primitive(input)) return true
  if (is.array(input)) return input.every(isJson)
  return is.plainObject(input) && Object.values(input).every(isJson)
}

/**
 * The raw JSON of a form model: raw JSON stays as it is, a shape or value gives `rawOf`, and
 * any other object (a WarpDrive record) gives the raw value of its declared fields.
 */
function rawFor(cls: StructuredClass, input: unknown): unknown {
  if (input instanceof Shape || input instanceof Value) return rawOf(input)
  if (!is.object(input) || isJson(input)) return input
  const source = input as Record<string, unknown>
  const values = Object.fromEntries(
    definitionOf(cls).fields.map(field => [field.name, source[field.name]]),
  )
  return rawOf(new cls(values))
}

/** The path of a field whose value cannot serialize: the first field that throws alone. */
function badField(cls: StructuredClass, input: Record<string, unknown>): string | undefined {
  return definitionOf(cls).fields.find(field => {
    try {
      new cls({ [field.name]: input[field.name] })
      return false
    } catch {
      return true
    }
  })?.name
}

/**
 * A Standard Schema for a Formwright form model. It checks the same rules as `shapeSchema`,
 * on raw JSON, on a shape or value instance, or on a record with the same fields. A field
 * value of the wrong type is an issue at its path. It does not throw.
 */
export function modelSchema<T extends Shape | Value>(
  cls: StructuredClass<T>,
): StandardSchemaV1<unknown, T> {
  const inner = shapeSchema(cls)['~standard']
  return {
    '~standard': {
      version: 1,
      vendor: 'millwork',
      validate(input): Result<T> {
        try {
          return inner.validate(rawFor(cls, input)) as Result<T>
        } catch (error) {
          const name = is.object(input)
            ? badField(cls, input as Record<string, unknown>)
            : undefined
          const reason = error instanceof Error ? error.message : String(error)
          return { issues: [{ message: reason, path: name ? [name] : [] }] }
        }
      },
    },
  }
}
