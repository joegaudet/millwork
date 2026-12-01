import { defineCodec } from '@millwork-ts/core'
import { Cron } from 'croner'

/** The cron dialect: `'unix'` has 5 fields, `'seconds'` has 6 (seconds first). */
export type CronDialect = 'unix' | 'seconds'

/** Options of the `cron` codec. */
export interface CronOptions {
  /** The number of fields. The default is `'unix'` (5 fields). */
  dialect?: CronDialect
}

/** A cron expression. The value is a frozen plain object. Times use the local time zone. */
export interface CronValue {
  /** The expression, with one space between fields. */
  readonly expression: string
  readonly dialect: CronDialect
  /** The first run after `from` (the default is now), or `null` when there is none. */
  next(from?: Date): Date | null
  /** The next `count` runs after `from` (the default is now). */
  nextRuns(count: number, from?: Date): Date[]
}

const values = new WeakSet<object>()

function make(raw: string, dialect: CronDialect): CronValue {
  const expression = raw.trim().split(/\s+/).join(' ')
  // No callback, so croner does not schedule a job. `paused` makes that clear.
  const job = new Cron(expression, {
    mode: dialect === 'seconds' ? '6-part' : '5-part',
    paused: true,
  })
  const value: CronValue = Object.freeze({
    expression,
    dialect,
    next: (from?: Date) => job.nextRun(from),
    nextRuns: (count: number, from?: Date) => job.nextRuns(count, from),
  })
  values.add(value)
  return value
}

/**
 * The `cron` codec: `"0 9 * * 1-5"` to a frozen `{ expression, dialect, next, nextRuns }`.
 * croner checks the expression. Serialize writes the expression with one space between
 * fields. `equals` compares the expression and the dialect.
 */
export const cron = defineCodec<string, CronValue, CronOptions | undefined>({
  name: 'cron',
  isValue: (input): input is CronValue => input instanceof Object && values.has(input),
  equals: (a, b) => a.expression === b.expression && a.dialect === b.dialect,
  parse: (raw, options) => {
    if (String(raw) !== raw) throw new TypeError('cron: not a string')
    return make(raw, options?.dialect ?? 'unix')
  },
  format: value => value.expression,
})

/** The codecs of this package, keyed by name. */
export const codecs = Object.freeze({ cron })
