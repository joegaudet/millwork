import { defineCodec } from '@millwork-ts/core'
import * as rruleModule from 'rrule'

type RRuleModule = typeof rruleModule

// rrule ships CommonJS for Node and ESM for bundlers. In Node, an ESM import gets the named
// exports only on `default`. Bundlers give them on the namespace.
// The local const stops a bundler check of `default` on the namespace itself.
const namespace: RRuleModule & { default?: RRuleModule } = rruleModule
const lib: RRuleModule = namespace.default ?? namespace

/** The `RRule` class of the `rrule` package. */
export const RRule = lib.RRule
/** An `RRule` instance. */
export type RRule = rruleModule.RRule
/** The `RRuleSet` class of the `rrule` package. It extends `RRule`. */
export const RRuleSet = lib.RRuleSet
/** An `RRuleSet` instance. */
export type RRuleSet = rruleModule.RRuleSet

// rrule keeps a bad number such as `COUNT=abc` as a string. These parts must be numbers.
const NUMERIC = [
  'count',
  'interval',
  'bysetpos',
  'bymonth',
  'bymonthday',
  'byyearday',
  'byweekno',
  'byhour',
  'byminute',
  'bysecond',
] as const

function check(value: RRule): RRule {
  const rules = value instanceof RRuleSet ? value.rrules() : [value]
  for (const rule of rules) {
    for (const key of NUMERIC) {
      const parts = [rule.origOptions[key]].flat()
      if (!parts.every(part => part === undefined || part === null || Number.isFinite(part))) {
        throw new TypeError(`rrule: ${key.toUpperCase()} is not a number`)
      }
    }
  }
  return value
}

/**
 * The `rrule` codec: an RFC 5545 string, with or without a `DTSTART` line, to an `RRule`, or
 * to an `RRuleSet` when the string has `EXDATE`, `RDATE` or more than one rule. Serialize uses
 * `toString()`, so a bare `FREQ=…` is written as `RRULE:FREQ=…`. `equals` compares the string
 * form. The value is not frozen, because rrule writes caches into the instance. Do not change it.
 */
export const rrule = defineCodec<string, RRule>({
  name: 'rrule',
  isValue: (input): input is RRule => input instanceof RRule,
  equals: (a, b) => a === b || a.toString() === b.toString(),
  parse: raw => check(lib.rrulestr(raw)),
  format: value => value.toString(),
})

/** The codecs of this package, keyed by name. */
export const codecs = Object.freeze({ rrule })
