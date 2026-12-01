// The legacy door: ember-data `@attr` transforms, and the class form of a legacy-mode schema.
// This entry must not load WarpDrive at run time (only types): the transforms that an Ember
// app gets import it, and an app on ember-data 5.8 can have a second @warp-drive/core
// installed, which WarpDrive refuses to run beside the first.
import is from '@sindresorhus/is'
import {
  codecs,
  registerCodecs,
  type AnyCodec,
  type Codec,
  type OptionsOf,
  type RawOf,
  type ValueOf,
} from '@millwork-ts/core'
import type { ArrayValue, ObjectValue } from '@warp-drive/core/types/json/raw'
import type { GenericField } from '@warp-drive/core/types/schema/fields'
import type { TransformName } from '@warp-drive/core/types/symbols'

import {
  shapeArrayField,
  shapeField,
  valueField,
  type ShapeArrayFieldOptions,
  type ShapeFieldOptions,
  type ShapeFieldRef,
  type ValueRef,
} from './fields.js'

export { shapeArrayField, shapeField, valueArrayField, valueField } from './fields.js'

/**
 * The legacy ember-data transform of one codec. ember-data gives the `@attr` options to the
 * transform, so `@attr('money', { wire: 'decimal' })` reads the decimal wire form.
 *
 * Note: ember-data runs a transform only in a serializer. `store.push` does not run it, so a
 * pushed record shows the raw value. Use a SchemaRecord field (`valueField`) for pushed data.
 */
export class CodecTransform<V = unknown, O = unknown, Raw = unknown> {
  readonly #codec: AnyCodec

  constructor(codec: AnyCodec) {
    this.#codec = codec
  }

  /** The raw value from the payload as the rich value. Bad raw data gives `undefined`. */
  deserialize(serialized: Raw | null | undefined, options?: O | null): V | undefined {
    return this.#codec.hydrate(serialized, options ?? undefined) as V | undefined
  }

  /** The rich value back to its raw form. `null` for a missing value. */
  serialize(deserialized: V | null | undefined, options?: O | null): Raw | null {
    return this.#codec.serialize(deserialized, options ?? undefined) as Raw | null
  }
}

/**
 * The main JSON type of a raw form, for the ember-data attr types. They accept one JSON type
 * for each transform, so a codec with more than one raw form gets the object type.
 */
export type Wire<Raw> = [Raw] extends [string]
  ? string
  : [Raw] extends [number]
    ? number
    : [Raw] extends [boolean]
      ? boolean
      : [Raw] extends [readonly unknown[]]
        ? ArrayValue
        : ObjectValue

/** A transform instance of one codec, with the brand that `@attr<T>(name, options)` checks. */
export type CodecTransformFor<Name extends string, C> = CodecTransform<
  ValueOf<C>,
  OptionsOf<C>,
  Wire<RawOf<C>>
> & { [TransformName]: Name }

/** The transform class of one codec. */
export interface CodecTransformClass<Name extends string, C> {
  new (): CodecTransformFor<Name, C>
  /** Makes a transform. ember-data calls it. */
  create(): CodecTransformFor<Name, C>
}

/**
 * A legacy ember-data transform for one codec: `export default codecTransform(datetime)` from
 * `app/transforms/datetime.js`.
 */
export function codecTransform<
  C extends Codec<never, unknown, never> | AnyCodec,
  Name extends string = string,
>(codec: C): CodecTransformClass<Name, C> {
  return class extends CodecTransform<ValueOf<C>, OptionsOf<C>> {
    constructor() {
      super(codec as AnyCodec)
    }

    /** ember-data creates transforms through `create`. */
    static create() {
      return new this()
    }
  } as unknown as CodecTransformClass<Name, C>
}

type CoreCodecs = typeof codecs

/** The transform classes of the core codecs, by name. */
export type Transforms = { [K in keyof CoreCodecs & string]: CodecTransformClass<K, CoreCodecs[K]> }

/**
 * One transform for each core codec. The Ember build merges them into the app as
 * `transform:<name>` (`app-js`), so `@attr('money', { wire: 'decimal' })` needs no file.
 */
export const transforms = Object.freeze(
  Object.fromEntries(Object.entries(codecs).map(([name, codec]) => [name, codecTransform(codec)])),
) as Transforms

/** The `money` transform instance, for `@attr<MoneyTransform>('money', { wire: 'decimal' })`. */
export type MoneyTransform = InstanceType<Transforms['money']>

/** What `registerTransforms` needs: the app owner (`ApplicationInstance` or `Owner`). */
export interface TransformOwner {
  /** Registers a factory under the full name, for example `transform:datetime`. */
  register(fullName: string, factory: unknown): void
}

/**
 * Adds adapter codecs to both doors by name: to the codec registry (for SchemaRecord fields
 * and shapes) and to the owner as `transform:<name>` (for `@attr`). Call it in an instance
 * initializer: `registerTransforms(owner, { datetime, duration })`.
 */
export function registerTransforms(
  owner: TransformOwner,
  map: Readonly<Record<string, Codec<never, unknown, never> | AnyCodec>>,
): void {
  registerCodecs(map)
  for (const [name, codec] of Object.entries(map)) {
    owner.register(`transform:${name}`, codecTransform(codec))
  }
}

/* ------------------------------------------------------------------------------------------ */
/* The class form of a legacy-mode schema (ADR 0003)                                          */
/* ------------------------------------------------------------------------------------------ */

const MODEL_FIELDS = Symbol.for('millwork.model-fields')
const symbols = Symbol as unknown as { metadata?: symbol }
symbols.metadata ??= Symbol.for('Symbol.metadata')
const METADATA: symbol = symbols.metadata

type Holder = Record<symbol, unknown>

/** A decorator for a model class, for legacy (Ember, `declare`) and standard decorators. */
export interface ModelDecorator {
  (target: unknown, context: ClassFieldDecoratorContext | ClassAccessorDecoratorContext): void
  (prototype: object, key: string): void
}

function decorator(make: (name: string) => GenericField): ModelDecorator {
  return ((target: unknown, context: unknown) => {
    const standard = !is.string(context)
    const name = standard ? String((context as ClassFieldDecoratorContext).name) : context
    const holder = (standard ? (context as ClassFieldDecoratorContext).metadata : target) as Holder
    if (!Object.hasOwn(holder, MODEL_FIELDS)) {
      holder[MODEL_FIELDS] = [...((holder[MODEL_FIELDS] as GenericField[] | undefined) ?? [])]
    }
    const list = holder[MODEL_FIELDS] as GenericField[]
    const at = list.findIndex(item => item.name === name)
    if (at === -1) list.push(make(name))
    else list[at] = make(name)
  }) as ModelDecorator
}

/** A shape field on a model class: `@shape(Address) declare shipTo: Address`. */
export function shape(ref: ShapeFieldRef, options?: ShapeFieldOptions): ModelDecorator {
  return decorator(name => shapeField(name, ref, options))
}

/** A shape array field: `@shapeArray(LineItem, { key: 'sku' }) declare items: …`. */
export function shapeArray(ref: ShapeFieldRef, options?: ShapeArrayFieldOptions): ModelDecorator {
  return decorator(name => shapeArrayField(name, ref, options))
}

/** A value field: `@value('money', { wire: 'decimal' }) declare total: Money`. No codec: plain. */
export function value(ref?: ValueRef, options?: object): ModelDecorator {
  return decorator(name => valueField(name, ref, options))
}

/**
 * The fields of a decorated model class, as the input of `withDefaults` from
 * `@warp-drive/legacy/model/migration-support`:
 * `withDefaults(modelSchema('order', Order))`. A legacy `Model` attribute cannot hold a shape
 * (ADR 0003), so the class form makes a legacy-mode schema.
 */
export function modelSchema(type: string, cls: abstract new (...args: never[]) => unknown) {
  const metadata = (cls as unknown as Holder)[METADATA] as Holder | undefined
  const fields = (metadata?.[MODEL_FIELDS] ??
    (cls.prototype as Holder)[MODEL_FIELDS] ??
    []) as GenericField[]
  return { type, fields: [...fields] }
}
