import is from '@sindresorhus/is'
import { defineCodec, type Codec } from '@millwork-ts/core'

/**
 * The parts of a Real Enums class that the bridge reads. The structural type keeps
 * `@real-enums/core` out of the run-time imports.
 */
export interface EnumClassLike<T> {
  readonly name: string
  /** The member with this raw value, or `undefined`. */
  valueFor(raw: string): T | undefined
  new (...args: never[]): T
}

/**
 * A Millwork codec for a Real Enums class. Hydrate gives the member, or `undefined` and a
 * dev-mode warning for an unknown value. Serialize gives the raw value.
 */
export function enumCodec<T extends { readonly value: string }>(
  cls: EnumClassLike<T>,
  name: string,
): Codec<string, T> {
  return defineCodec<string, T>({
    name,
    parse(raw) {
      const member = is.string(raw) ? cls.valueFor(raw) : undefined
      if (is.undefined(member)) throw new TypeError(`${name}: not a member of ${cls.name}`)
      return member
    },
    format: member => member.value,
    isValue: (input): input is T => input instanceof cls,
  })
}
