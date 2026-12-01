import is from '@sindresorhus/is'

import { defineCodec } from '../codec.js'
import { FrozenSet, fail } from '../internal.js'

/** Options of the `bitflags` codec. */
export interface BitflagsOptions {
  /** The flag names. The name at index `i` is bit `i`. At most 53 flags. */
  flags: readonly string[]
}

/** The `bitflags` codec: an integer to a `ReadonlySet` of flag names. An unknown bit is bad input. */
export const bitflags = defineCodec<number, ReadonlySet<string>, BitflagsOptions | undefined>({
  name: 'bitflags',
  isValue: (input): input is ReadonlySet<string> =>
    is.set(input) && [...input].every(item => is.string(item)),
  equals: (a, b) => a.size === b.size && [...a].every(name => b.has(name)),
  parse(raw, options) {
    const flags = options?.flags ?? fail('bitflags: the flags option is required')
    if (!is.safeInteger(raw) || raw < 0 || raw >= 2 ** flags.length) {
      fail('bitflags: not an integer of known bits')
    }
    return new FrozenSet(flags.filter((_, bit) => Math.floor(raw / 2 ** bit) % 2 === 1))
  },
  format(value, options) {
    const flags = options?.flags ?? []
    let raw = 0
    for (const name of value) {
      const bit = flags.indexOf(name)
      if (bit < 0) throw new RangeError(`bitflags: unknown flag ${name}`)
      raw += 2 ** bit
    }
    return raw
  },
})
