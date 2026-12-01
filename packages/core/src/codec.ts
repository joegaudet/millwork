import is from '@sindresorhus/is'

/**
 * A codec turns a raw wire value into a rich value and back.
 *
 * - `hydrate` is forgiving. Bad wire data gives `undefined` and a report through `onInvalid`.
 *   It never throws, so one bad field does not fail a whole response.
 * - `serialize` is strict. A value of the wrong type throws a `TypeError`.
 * - `equals` compares two values. Dirty checks use it.
 * - Hydrated plain objects and arrays are frozen. To change a value, set a new one.
 */
export interface Codec<Raw, Value, Options = undefined> {
  readonly name: string
  /** Turns a raw wire value into a value. It returns `undefined` for `null`, `undefined` or bad input. */
  hydrate(raw: Raw | null | undefined, options?: Options): Value | undefined
  /** Turns a value into a raw wire value. It returns `null` for `null` or `undefined`. */
  serialize(value: Value | null | undefined, options?: Options): Raw | null
  /** Returns `true` if the two values are equal. */
  equals(a: Value, b: Value): boolean
  /** Returns `true` if the input is a value of this codec. */
  isValue(input: unknown): input is Value
  /**
   * Optional. Gives a primitive key for a value. Two values that `equals` says are equal have
   * the same key. `setOf` uses it to find duplicates fast.
   */
  key?(value: Value): unknown
  /**
   * The strict, quiet read. It throws on bad input, and on `null` or `undefined`, and sends no
   * report to `onInvalid`. Composite codecs and validation use it. `defineCodec` always sets it.
   */
  parse?(raw: Raw | null | undefined, options?: Options): Value
}

/** The raw type of a codec. */
export type RawOf<C> = C extends Codec<infer Raw, unknown, unknown> ? Raw : never
/** The value type of a codec. */
export type ValueOf<C> = C extends Codec<unknown, infer Value, unknown> ? Value : never
/** The options type of a codec. */
export type OptionsOf<C> = C extends Codec<unknown, unknown, infer Options> ? Options : never

/** What `defineCodec` needs. `parse` may throw on bad input; the codec catches it. */
export interface CodecSpec<Raw, Value, Options> {
  name: string
  /** Turns a raw value into a value. It can throw on bad input. */
  parse(raw: Raw, options: Options): Value
  /** Turns a value into a raw value. */
  format(value: Value, options: Options): Raw
  /** Returns `true` if the input is a value of this codec. */
  isValue(input: unknown): input is Value
  /** Defaults to `Object.is`. */
  equals?(a: Value, b: Value): boolean
  /** A primitive key that is the same for equal values. See `Codec.key`. */
  key?(value: Value): unknown
}

/** The report for one raw value that a codec could not hydrate. */
export interface InvalidReport {
  codec: string
  raw: unknown
  error: unknown
}

/** A function that gets the report for a raw value that a codec could not hydrate. */
export type InvalidHandler = (report: InvalidReport) => void

// The default report forgets old raw values at this size, so its memory stays small.
const WARNED_LIMIT = 1000
const warned = new Set<string>()

const warnOnce: InvalidHandler = ({ codec, raw, error }) => {
  const key = `${codec}\u0000${safeString(raw)}`
  if (warned.has(key)) return
  if (warned.size >= WARNED_LIMIT) warned.clear()
  warned.add(key)
  console.warn(
    `[millwork] ${codec}: cannot hydrate ${safeString(raw)}; the field is undefined.`,
    error,
  )
}

let handler: InvalidHandler = warnOnce

/**
 * Sets the function that gets a report for each raw value that a codec cannot hydrate.
 * Pass `undefined` to go back to the default: one `console.warn` for each codec and raw value.
 */
export function onInvalid(next: InvalidHandler | undefined): void {
  handler = next ?? warnOnce
  warned.clear()
}

/** Gives a report to the current `onInvalid` handler. Codec authors can call it. */
export function reportInvalid(report: InvalidReport): void {
  handler(report)
}

/** Makes a codec from a parse and format pair. */
export function defineCodec<Raw, Value, Options = undefined>(
  spec: CodecSpec<Raw, Value, Options>,
): Codec<Raw, Value, Options> {
  const equals = spec.equals ?? Object.is
  const parse = (raw: Raw | null | undefined, options?: Options): Value => {
    if (is.nullOrUndefined(raw)) throw new TypeError(`[millwork] ${spec.name}: no value`)
    return deepFreeze(spec.parse(raw, options as Options))
  }
  return Object.freeze({
    name: spec.name,
    isValue: spec.isValue,
    equals,
    ...(spec.key ? { key: spec.key } : {}),
    parse,
    hydrate(raw: Raw | null | undefined, options?: Options): Value | undefined {
      if (is.nullOrUndefined(raw)) return undefined
      try {
        return parse(raw, options)
      } catch (error) {
        reportInvalid({ codec: spec.name, raw, error })
        return undefined
      }
    },
    serialize(value: Value | null | undefined, options?: Options): Raw | null {
      if (is.nullOrUndefined(value)) return null
      if (!spec.isValue(value)) {
        throw new TypeError(`[millwork] ${spec.name}: cannot serialize ${safeString(value)}`)
      }
      return spec.format(value, options as Options)
    },
  })
}

/** A codec for an array of values. Bad elements hydrate to `undefined`. */
export function arrayOf<Raw, Value, Options>(
  codec: Codec<Raw, Value, Options>,
): Codec<Raw[], ReadonlyArray<Value | undefined>, Options> {
  return Object.freeze({
    name: `array:${codec.name}`,
    isValue: (input: unknown): input is ReadonlyArray<Value | undefined> =>
      is.array(input) && input.every(item => is.undefined(item) || codec.isValue(item)),
    equals: (a: ReadonlyArray<Value | undefined>, b: ReadonlyArray<Value | undefined>) =>
      a.length === b.length &&
      a.every((item, i) => {
        const other = b[i]
        if (is.undefined(item) || is.undefined(other)) return item === other
        return codec.equals(item, other)
      }),
    parse(raw: Raw[] | null | undefined, options?: Options) {
      if (!is.array(raw)) throw new TypeError(`[millwork] array:${codec.name}: not an array`)
      return Object.freeze(raw.map(item => parseWith(codec, item, options)))
    },
    hydrate(raw: Raw[] | null | undefined, options?: Options) {
      if (is.nullOrUndefined(raw)) return undefined
      if (!is.array(raw)) {
        reportInvalid({ codec: `array:${codec.name}`, raw, error: new TypeError('not an array') })
        return undefined
      }
      return Object.freeze(raw.map(item => codec.hydrate(item, options)))
    },
    serialize(value: ReadonlyArray<Value | undefined> | null | undefined, options?: Options) {
      if (is.nullOrUndefined(value)) return null
      if (!is.array(value)) {
        throw new TypeError(`[millwork] array:${codec.name}: cannot serialize ${safeString(value)}`)
      }
      return value.map(item => codec.serialize(item, options)) as Raw[]
    },
  })
}

/** A codec that keeps `null` as `null`, where the plain codec gives `undefined`. */
export function nullable<Raw, Value, Options>(
  codec: Codec<Raw, Value, Options>,
): Codec<Raw, Value | null, Options> {
  return Object.freeze({
    name: codec.name,
    isValue: (input: unknown): input is Value | null => is.null(input) || codec.isValue(input),
    equals: (a: Value | null, b: Value | null) =>
      is.null(a) || is.null(b) ? a === b : codec.equals(a, b),
    parse: (raw: Raw | null | undefined, options?: Options) =>
      is.null(raw) ? null : parseWith(codec, raw, options),
    hydrate: (raw: Raw | null | undefined, options?: Options) =>
      is.null(raw) ? null : codec.hydrate(raw, options),
    serialize: (value: Value | null | undefined, options?: Options) =>
      codec.serialize(value ?? null, options),
  })
}

/**
 * Reads a raw value strictly: it throws on bad input and sends no report. It uses
 * `codec.parse`, or `hydrate` with reports muted when a codec has no `parse`.
 */
export function parseWith<Raw, Value, Options>(
  codec: Codec<Raw, Value, Options>,
  raw: Raw | null | undefined,
  options?: Options,
): Value {
  if (codec.parse) return codec.parse(raw, options)
  let failure: unknown
  const previous = handler
  handler = report => {
    failure ??= report.error
  }
  try {
    const value = codec.hydrate(raw, options)
    if (is.undefined(value) || !is.undefined(failure)) {
      throw failure ?? new TypeError(`[millwork] ${codec.name}: no value`)
    }
    return value
  } finally {
    handler = previous
  }
}

// Freezes plain objects and arrays only. Class instances (Temporal, luxon, Money) are
// immutable by their own design, and some (luxon) fill caches on first use, so a freeze
// would break them.
function deepFreeze<T>(value: T): T {
  if ((is.plainObject(value) || is.array(value)) && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value)) deepFreeze(child)
  }
  return value
}

function safeString(value: unknown): string {
  try {
    return is.string(value) ? JSON.stringify(value) : String(JSON.stringify(value) ?? value)
  } catch {
    return Object.prototype.toString.call(value)
  }
}
