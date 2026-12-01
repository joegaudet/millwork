import is from '@sindresorhus/is'

import type { Codec } from '../codec.js'
import { codecs } from '../registry.js'

/** A codec of any raw, value and options type. The `Codec` methods are bivariant, so each codec fits. */
export type AnyCodec = Codec<unknown, unknown, unknown>

/** A class that a registry name can point to: a shape or a value class. */
export interface NamedClass {
  readonly type: string
  readonly kind: 'shape' | 'value'
}

const named = new Map<string, AnyCodec>()
const types = new Map<string, NamedClass>()

/**
 * Adds codecs to the name registry, so a field can name them (`@field('datetime')`,
 * `valueField('at', 'datetime')`). Adapter packages give their codecs to the app; the app
 * registers them once, before the first read. A name that is already there is replaced.
 */
export function registerCodecs(map: Readonly<Record<string, AnyCodec>>): void {
  for (const [name, codec] of Object.entries(map)) named.set(name, codec as AnyCodec)
}

/** The codec with this name: a registered codec, or a codec from core. */
export function codecNamed(name: string): AnyCodec | undefined {
  // `Object.hasOwn`: a name such as `constructor` must not find a property of Object.prototype.
  const core = codecs as Readonly<Record<string, AnyCodec>>
  return named.get(name) ?? (Object.hasOwn(core, name) ? core[name] : undefined)
}

/** Each codec that a name can find: the core codecs, then the registered codecs. */
export function registeredCodecs(): Readonly<Record<string, AnyCodec>> {
  return Object.freeze({
    ...(codecs as Readonly<Record<string, AnyCodec>>),
    ...Object.fromEntries(named),
  })
}

/** Options of `registerShapes`. */
export interface RegisterShapesOptions {
  /** Replace a different class that has the same `type`, such as after a hot reload. */
  replace?: boolean
}

/**
 * Adds shape and value classes to the name registry, by their static `type`. A class can
 * register again. A different class with a `type` that is already there throws a `TypeError`,
 * unless the last argument is `{ replace: true }`.
 */
export function registerShapes(
  ...args: NamedClass[] | [...NamedClass[], RegisterShapesOptions]
): void {
  const list: Array<NamedClass | RegisterShapesOptions> = args
  const replace = list.some(arg => 'replace' in arg && arg.replace === true)
  const classes = list.filter((arg): arg is NamedClass => is.function(arg))
  for (const cls of classes) {
    if (!cls.type) {
      throw new TypeError('[millwork] a shape or value class needs a static `type` name')
    }
    const current = types.get(cls.type)
    if (current && current !== cls && !replace) {
      throw new TypeError(
        `[millwork] a different class already has the type "${cls.type}": give each class its own type, or pass { replace: true }`,
      )
    }
    types.set(cls.type, cls)
  }
}

/** The shape or value class with this `type` name. */
export function shapeNamed(type: string): NamedClass | undefined {
  return types.get(type)
}
