import is from '@sindresorhus/is'

import { defineCodec, parseWith, type Codec } from '../codec.js'
import { FrozenMap, FrozenSet, fail } from '../internal.js'

/**
 * Makes a codec for a set: a raw array to a `ReadonlySet` that throws on change. Duplicates
 * by the inner `equals` are removed. One bad element makes the whole value bad.
 */
export function setOf<R, V, O>(inner: Codec<R, V, O>): Codec<R[], ReadonlySet<V>, O> {
  const has = (set: Iterable<V>, value: V) => [...set].some(item => inner.equals(item, value))
  return defineCodec<R[], ReadonlySet<V>, O>({
    name: `set:${inner.name}`,
    isValue: (input): input is ReadonlySet<V> =>
      is.set(input) && [...input].every(item => inner.isValue(item)),
    equals: (a, b) => a.size === b.size && [...a].every(item => has(b, item)),
    parse(raw, options) {
      if (!is.array(raw)) fail(`set:${inner.name}: not an array`)
      const items: V[] = []
      for (const item of raw) {
        const value = parseWith(inner, item, options)
        if (!has(items, value)) items.push(value)
      }
      return new FrozenSet(items)
    },
    format: (value, options) => [...value].map(item => inner.serialize(item, options) as R),
  })
}

/** Options of a `mapOf` codec. */
export interface MapOptions<O> {
  /** The wire form on serialize. The default is `'object'`. Both forms are read. */
  wire?: 'object' | 'entries'
  /** Options for the inner codec. */
  of?: O
}

/** The raw forms of a `mapOf` codec. */
export type MapRaw<R> = Record<string, R> | Array<[string, R]>

/** Makes a codec for a map: an object or a list of entries to a `ReadonlyMap` that throws on change. */
export function mapOf<R, V, O>(
  inner: Codec<R, V, O>,
): Codec<MapRaw<R>, ReadonlyMap<string, V>, MapOptions<O> | undefined> {
  return defineCodec<MapRaw<R>, ReadonlyMap<string, V>, MapOptions<O> | undefined>({
    name: `map:${inner.name}`,
    isValue: (input): input is ReadonlyMap<string, V> =>
      is.map(input) && [...input].every(([key, item]) => is.string(key) && inner.isValue(item)),
    equals: (a, b) =>
      a.size === b.size &&
      [...a].every(([key, item]) => b.has(key) && inner.equals(item, b.get(key) as V)),
    parse(raw, options) {
      const entries: unknown[] = is.array(raw)
        ? raw
        : is.plainObject(raw)
          ? Object.entries(raw)
          : fail(`map:${inner.name}: not an object or entries`)
      return new FrozenMap(
        entries.map(entry => {
          if (!is.array(entry) || entry.length !== 2 || !is.string(entry[0])) {
            fail(`map:${inner.name}: not a [key, value] entry`)
          }
          return [entry[0], parseWith(inner, entry[1] as R, options?.of)] as const
        }),
      )
    },
    format(value, options) {
      const entries = [...value].map(
        ([key, item]) => [key, inner.serialize(item, options?.of) as R] as [string, R],
      )
      return options?.wire === 'entries' ? entries : Object.fromEntries(entries)
    },
  })
}
