// Schema field builders. Plain JSON only: both entries use them, and the legacy entry must not
// load WarpDrive at run time.
import is from '@sindresorhus/is'
import {
  registerCodecs,
  registerShapes,
  type AnyCodec,
  type Codec,
  type StructuredClass,
  type Value,
} from '@millwork-ts/core'
import type { ObjectValue } from '@warp-drive/core/types/json/raw'
import type { ArrayField, GenericField } from '@warp-drive/core/types/schema/fields'

/** The Transformation name of every shape field. Its options name the shape. */
export const SHAPE_TYPE = 'millwork:shape'
/** The Transformation name of a field that holds a `Value` class. */
export const VALUE_TYPE = 'millwork:value'

/** A codec, its registered name, or a `Value` class. */
export type ValueRef = string | Codec<never, unknown, never> | AnyCodec | StructuredClass<Value>

/** A shape class, or a map of discriminator values to shape classes (polymorphic). */
export type ShapeFieldRef = StructuredClass | Readonly<Record<string, StructuredClass>>

/** The options of a polymorphic shape field. */
export interface ShapeFieldOptions {
  /** The discriminator key in the raw value. The default is `$type`. */
  discriminator?: string
}

/** The options of a shape array field. */
export interface ShapeArrayFieldOptions extends ShapeFieldOptions {
  /** The field that gives each member its identity. Without it, the index does. */
  key?: string
}

function valueType(ref: ValueRef): { type: string; options?: object } {
  if (is.string(ref)) return { type: ref }
  if (is.function(ref)) {
    registerShapes(ref)
    return { type: VALUE_TYPE, options: { value: ref.type } }
  }
  registerCodecs({ [ref.name]: ref as AnyCodec })
  return { type: ref.name }
}

/**
 * A `kind: 'field'` schema field for a value: a codec (or its name) or a `Value` class.
 * The field name goes in `options.field`, because WarpDrive does not give it to `hydrate`.
 * With no codec, it is a plain field.
 */
export function valueField(name: string, ref?: ValueRef, options?: object): GenericField {
  if (is.undefined(ref)) return { kind: 'field', name }
  const { type, options: own } = valueType(ref)
  return { kind: 'field', name, type, options: { ...options, ...own, field: name } }
}

/** A `kind: 'array'` schema field: the codec runs on each element (`array:<name>`). */
export function valueArrayField(name: string, ref: ValueRef, options?: object): ArrayField {
  const { type, options: own } = valueType(ref)
  return {
    kind: 'array',
    name,
    type: `array:${type}`,
    options: { ...options, ...own, field: name },
  }
}

function shapeOptions(ref: ShapeFieldRef, discriminator: string | undefined): ObjectValue {
  if (is.function(ref)) {
    registerShapes(ref)
    return { shape: ref.type }
  }
  const classes = Object.values(ref)
  registerShapes(...classes)
  return {
    shape: Object.fromEntries(Object.entries(ref).map(([key, cls]) => [key, cls.type])),
    discriminator: discriminator ?? '$type',
  }
}

/**
 * A shape field: `shapeField('shipTo', Address)`, or polymorphic:
 * `shapeField('payment', { card: Card, bank: Bank }, { discriminator: '$type' })`.
 * The record gives the shape instance. A shape writes the whole top-level raw value
 * (ADR 0005), so it never uses the nested `setAttr` path.
 */
export function shapeField(
  name: string,
  ref: ShapeFieldRef,
  options?: ShapeFieldOptions,
): GenericField {
  return {
    kind: 'field',
    name,
    type: SHAPE_TYPE,
    options: { field: name, ...shapeOptions(ref, options?.discriminator) },
  }
}

/** A shape array field: `shapeArrayField('items', LineItem, { key: 'sku' })`. */
export function shapeArrayField(
  name: string,
  ref: ShapeFieldRef,
  options?: ShapeArrayFieldOptions,
): GenericField {
  const key: ObjectValue = is.undefined(options?.key) ? {} : { key: options.key }
  return {
    kind: 'field',
    name,
    type: SHAPE_TYPE,
    options: { field: name, ...shapeOptions(ref, options?.discriminator), array: true, ...key },
  }
}
