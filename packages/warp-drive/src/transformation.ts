import is from '@sindresorhus/is'
import {
  RawWrite,
  Slot,
  registeredCodecs,
  shapeNamed,
  valueCodec,
  type AnyCodec,
  type Codec,
  type StructuredClass,
  type Value,
} from '@millwork-ts/core'
import * as warpDrive from '@warp-drive/core'
import { recordIdentifierFor, type Store } from '@warp-drive/core'
import { checkout as checkoutRecord, type Transformation } from '@warp-drive/core/reactive'
import type { Value as JsonValue } from '@warp-drive/core/types/json/raw'
import { Type } from '@warp-drive/core/types/symbols'

import { SHAPE_TYPE, VALUE_TYPE } from './fields.js'

type Options = Record<string, unknown> | null | undefined

function fieldName(options: Options): string {
  const name = options?.['field']
  return is.string(name) ? name : ''
}

// ADR 0008: the memo key is the Transformation name and the field. With no `options.field`,
// the options object stands for the field: one id for each options object. With no options,
// only the name is left; the same codec with no options and the same raw gives the same value.
const optionIds = new WeakMap<object, number>()
let nextOptionId = 0
function memoKey(name: string, options: Options): string {
  const field = fieldName(options)
  if (field || !options) return `${name}\u0000${field}`
  let id = optionIds.get(options)
  if (is.undefined(id)) optionIds.set(options, (id = ++nextOptionId))
  return `${name}\u0001${id}`
}

// The codec options are the field options without `field`. One copy for each options object.
const stripped = new WeakMap<object, object>()
function codecOptions(options: Options): unknown {
  if (!options || !('field' in options)) return options ?? undefined
  let found = stripped.get(options)
  if (!found) {
    const { field: _field, value: _value, ...rest } = options
    stripped.set(options, (found = rest))
  }
  return found
}

// ADR 0009: `storeFor` gives no store for a `checkout` copy, and WarpDrive has no public link
// from it to its store. So Millwork learns the store of each resource key from each record
// that `storeFor` knows, and its own `checkout` learns it before the copy exists.
const stores = new WeakMap<object, Store>()

// Each read learns the store once for each record, so a later WarpDrive `checkout` copy of
// the record can find it.
const seen = new WeakSet<object>()
function learn(record: object): void {
  if (seen.has(record)) return
  seen.add(record)
  storeOf(record)
}

// `storeFor` is not public WarpDrive API, so a new WarpDrive version can remove it. The
// namespace import gives `undefined` then (a named import fails to link), and the read
// gives a clear error.
const { storeFor } = warpDrive as Partial<typeof warpDrive>

function storeOf(record: object): Store | undefined {
  if (!is.function(storeFor)) {
    throw new Error(
      '[millwork] @warp-drive/core has no "storeFor" export. This WarpDrive version is not ' +
        'supported by @millwork-ts/warp-drive: use a WarpDrive version in its peer range.',
    )
  }
  const key = recordIdentifierFor(record)
  const store = storeFor(record, true)
  if (store) {
    stores.set(key, store)
    return store
  }
  return stores.get(key)
}

/**
 * WarpDrive `checkout`, for a Polaris record with Millwork fields. It records the store of the
 * record first, so the editable copy can read the remote raw values (dirty state, rollback,
 * and the `equals` check that clears a change).
 */
export function checkout<T>(record: T): Promise<T> {
  storeOf(record as object)
  return checkoutRecord<T>(record)
}

function remoteAttr(record: object, field: string, required = false): unknown {
  const store = storeOf(record)
  if (!store) {
    if (!required) return undefined
    throw new Error(
      `[millwork] no store for this editable record, so "${field}" has no remote value. ` +
        'Use checkout from @millwork-ts/warp-drive, not from @warp-drive/core/reactive.',
    )
  }
  return store.cache.getRemoteAttr(recordIdentifierFor(record), field)
}

// ADR 0002 and 0007: one hydrated value for each record and field, while the raw value is the
// same reference. A new raw value (a push, even with equal JSON) gives a new value.
const memo = new WeakMap<object, Map<string, { raw: unknown; value: unknown }>>()

function remember(record: object, key: string, raw: unknown, make: () => unknown): unknown {
  learn(record)
  let fields = memo.get(record)
  if (!fields) memo.set(record, (fields = new Map()))
  const hit = fields.get(key)
  if (hit && hit.raw === raw) return hit.value
  const value = make()
  fields.set(key, { raw, value })
  return value
}

// ADR 0007: `kind: 'array'` hydrates each element with no index. An object element is its
// own key. A primitive element is keyed by its value: equal raw values give equal immutable
// values, so they can share one.
const PRIMITIVE_LIMIT = 1000
const elements = new WeakMap<
  object,
  Map<string, { objects: WeakMap<object, unknown>; primitives: Map<unknown, unknown> }>
>()

function rememberElement(record: object, key: string, raw: unknown, make: () => unknown) {
  learn(record)
  let fields = elements.get(record)
  if (!fields) elements.set(record, (fields = new Map()))
  let slots = fields.get(key)
  if (!slots) fields.set(key, (slots = { objects: new WeakMap(), primitives: new Map() }))
  if (is.object(raw)) {
    if (!slots.objects.has(raw)) slots.objects.set(raw, make())
    return slots.objects.get(raw)
  }
  if (!slots.primitives.has(raw)) {
    // shortcut: a field that sees many distinct primitives starts again, to bound the memory.
    if (slots.primitives.size >= PRIMITIVE_LIMIT) slots.primitives.clear()
    slots.primitives.set(raw, make())
  }
  return slots.primitives.get(raw)
}

/** Gives the remote raw value back when the new value `equals` the remote value (ADR 0005). */
function keepRemote(
  codec: AnyCodec,
  record: object,
  field: string,
  value: unknown,
  raw: unknown,
  options: unknown,
): unknown {
  if (!field || is.nullOrUndefined(value)) return raw
  const remote = remoteAttr(record, field)
  if (is.nullOrUndefined(remote)) return raw
  const current = codec.hydrate(remote, options)
  return !is.undefined(current) && codec.equals(current, value) ? remote : raw
}

/**
 * A WarpDrive Transformation for a codec, for `kind: 'field'`. Register it under the codec
 * name, or another name: `type` on the field names it. `hydrate` is memoized per record and
 * field (use `valueField`, which puts the field name in the options). Bad raw values give
 * `undefined`; the codec reports them through `onInvalid`.
 */
export function transformation<Raw, V, O>(
  codec: Codec<Raw, V, O>,
  name: string = codec.name,
): Transformation<JsonValue, V | undefined> {
  const loose = codec as unknown as AnyCodec
  return {
    [Type]: name,
    hydrate: (raw, options, record) =>
      remember(record, memoKey(name, options), raw, () =>
        loose.hydrate(raw, codecOptions(options)),
      ) as V | undefined,
    serialize(value, options, record) {
      const own = codecOptions(options)
      const raw = loose.serialize(value, own)
      return keepRemote(loose, record, fieldName(options), value, raw, own) as JsonValue
    },
  }
}

/** The `array:<name>` Transformation: WarpDrive runs it on each element of a `kind: 'array'`. */
export function elementTransformation<Raw, V, O>(
  codec: Codec<Raw, V, O>,
  name: string = codec.name,
): Transformation<JsonValue, V | undefined> {
  const loose = codec as unknown as AnyCodec
  return {
    [Type]: `array:${name}`,
    hydrate: (raw, options, record) =>
      rememberElement(record, memoKey(name, options), raw, () =>
        loose.hydrate(raw, codecOptions(options)),
      ) as V | undefined,
    serialize: (value, options) => loose.serialize(value, codecOptions(options)) as JsonValue,
  }
}

function valueClassCodec(options: Options): AnyCodec {
  const type = options?.['value']
  const cls = is.string(type) ? shapeNamed(type) : undefined
  if (cls?.kind !== 'value') throw new TypeError(`[millwork] no value class named "${type}"`)
  return valueCodec(cls as StructuredClass<Value>) as unknown as AnyCodec
}

const valueTransformations = new Map<string, Transformation<JsonValue, unknown>>()

/** `millwork:value` and `array:millwork:value`: the options name the value class. */
function valueTransformation(element: boolean): Transformation<JsonValue, unknown> {
  const make = element ? elementTransformation : transformation
  const pick = (options: Options) => {
    const codec = valueClassCodec(options)
    const id = `${element}\u0000${codec.name}`
    let found = valueTransformations.get(id)
    if (!found) valueTransformations.set(id, (found = make(codec)))
    return found
  }
  return {
    [Type]: element ? `array:${VALUE_TYPE}` : VALUE_TYPE,
    hydrate: (raw, options, record) => pick(options).hydrate(raw, options, record),
    serialize: (value, options, record) => pick(options).serialize(value, options, record),
  }
}

interface Host {
  raw: unknown
  readonly slot: Slot
}

const hosts = new WeakMap<object, Map<string, Host>>()

function hostFor(record: object, options: Options): Host {
  const field = fieldName(options)
  if (!field) throw new TypeError('[millwork] a shape field needs options.field: use shapeField')
  let fields = hosts.get(record)
  if (!fields) hosts.set(record, (fields = new Map()))
  let host = fields.get(field)
  if (!host) {
    const target = record as Record<string, unknown>
    const binding = {
      // The read of the record field consumes its signal, so a template that keeps the shape
      // renders again after a write. It also calls `hydrate`, which sets `host.raw`.
      read: () => {
        void target[field]
        return host!.raw
      },
      remote: () => remoteAttr(record, field, true),
      // The whole top-level value goes through the record setter (ADR 0005). WarpDrive then
      // throws on an immutable record and notifies the field signal.
      write: (next: unknown) => {
        target[field] = new RawWrite(next)
      },
    }
    host = { raw: undefined, slot: new Slot(options as object, binding) }
    fields.set(field, host)
  }
  return host
}

function shapeTransformation(): Transformation<JsonValue, unknown> {
  return {
    [Type]: SHAPE_TYPE,
    hydrate(raw, options, record) {
      learn(record)
      const host = hostFor(record, options)
      host.raw = raw
      return host.slot.node(raw)
    },
    serialize: (value, options, record) =>
      hostFor(record, options).slot.prepare(value) as JsonValue,
  }
}

/**
 * Every Transformation that Millwork fields need, for the store's `transformations`: each
 * codec (and its `array:` variant), shapes and value classes. With no map, it takes each
 * core codec and each codec from `registerCodecs`.
 */
export function transformations(
  map: Readonly<Record<string, Codec<never, unknown, never> | AnyCodec>> = registeredCodecs(),
): Array<Transformation<JsonValue, unknown>> {
  return [
    ...Object.entries(map).flatMap(([name, codec]) => [
      transformation(codec as AnyCodec, name),
      elementTransformation(codec as AnyCodec, name),
    ]),
    shapeTransformation(),
    valueTransformation(false),
    valueTransformation(true),
  ]
}
