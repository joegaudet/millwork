import { expect, test, vi } from 'vitest'

import { onInvalid, type Codec } from '../src/index.js'

/** One raw sample. `canonical` is the raw that `serialize` gives back, when it is not `raw`. */
export interface Sample<Raw, Options> {
  raw: Raw
  options?: Options
  canonical?: Raw
}

export interface ConformanceCases<Raw, Options> {
  samples: Array<Sample<Raw, Options>>
  /** Raw values that must hydrate to `undefined`, with a report. */
  bad: unknown[]
  /** Options for the bad cases. */
  badOptions?: Options
  /** Set to `false` when the value cannot be frozen (a typed array). */
  frozen?: boolean
}

/**
 * The shared codec conformance suite. It adds one `test` for each rule: round trip, bad
 * input, `equals`, freeze, and JSON-safe raw. Call it at the top level of a test file.
 */
export function conformance<Raw, Value, Options>(
  codec: Codec<Raw, Value, Options>,
  cases: ConformanceCases<Raw, Options>,
): void {
  const label = (s: Sample<Raw, Options>) => JSON.stringify(s.raw, bigintSafe)

  if (cases.samples.length > 0)
    test.each(cases.samples.map(s => [label(s), s] as const))(
      `${codec.name}: %s round trips to its canonical raw`,
      (_, sample) => {
        const value = codec.hydrate(sample.raw, sample.options)
        expect(value).not.toBeUndefined()
        expect(codec.isValue(value)).toBe(true)
        const canonical = sample.canonical ?? sample.raw
        const out = codec.serialize(value as Value, sample.options)
        expect(out).toEqual(canonical)
        // The canonical form round trips to itself.
        const again = codec.hydrate(canonical, sample.options) as Value
        expect(codec.serialize(again, sample.options)).toEqual(canonical)
      },
    )

  if (cases.bad.length > 0)
    test.each(cases.bad.map(raw => [JSON.stringify(raw, bigintSafe), raw] as const))(
      `${codec.name}: bad raw %s hydrates to undefined with a report`,
      (_, raw) => {
        const report = vi.fn()
        onInvalid(report)
        try {
          expect(codec.hydrate(raw as Raw, cases.badOptions)).toBeUndefined()
          expect(report).toHaveBeenCalledTimes(1)
          expect(() => codec.parse?.(raw as Raw, cases.badOptions)).toThrow()
        } finally {
          onInvalid(undefined)
        }
      },
    )

  test(`${codec.name}: equals is reflexive and symmetric`, () => {
    for (const sample of cases.samples) {
      const a = codec.hydrate(sample.raw, sample.options) as Value
      const b = codec.hydrate(codec.serialize(a, sample.options), sample.options) as Value
      expect(codec.equals(a, a)).toBe(true)
      expect(codec.equals(a, b)).toBe(true)
      expect(codec.equals(b, a)).toBe(true)
    }
  })

  if (cases.frozen !== false) {
    test(`${codec.name}: object values are frozen`, () => {
      for (const sample of cases.samples) {
        const value = codec.hydrate(sample.raw, sample.options)
        if (value !== null && typeof value === 'object') expect(Object.isFrozen(value)).toBe(true)
      }
    })
  }

  test(`${codec.name}: serialized raw is JSON-safe and survives structuredClone`, () => {
    for (const sample of cases.samples) {
      const raw = codec.serialize(
        codec.hydrate(sample.raw, sample.options) as Value,
        sample.options,
      )
      expect(JSON.parse(JSON.stringify(raw))).toEqual(raw)
      expect(structuredClone(raw)).toEqual(raw)
    }
  })
}

function bigintSafe(_key: string, value: unknown): unknown {
  return typeof value === 'bigint' ? `${value}n` : value
}
