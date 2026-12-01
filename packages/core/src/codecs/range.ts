import is from '@sindresorhus/is'

import { defineCodec, parseWith, type Codec } from '../codec.js'
import { fail } from '../internal.js'

/** The bounds of a range: `[` and `]` include the end point; `(` and `)` do not. */
export type Bounds = '[)' | '[]' | '(]' | '()'

/** A range of values. `null` is an unbounded side. The value is a frozen plain object. */
export interface Range<V> {
  readonly start: V | null
  readonly end: V | null
  readonly bounds: Bounds
  readonly empty: boolean
}

/** Options of a `rangeOf` codec. */
export interface RangeOptions<O> {
  /**
   * The wire form on serialize. The default is `'object'` (`{ start, end }`). The others are
   * `'tuple'` (`[a, b]`), `'iso'` (`"a/b"`, `..` is unbounded) and `'postgres'` (`"[a,b)"`).
   * All forms are read, whatever this option is.
   */
  wire?: 'object' | 'tuple' | 'iso' | 'postgres'
  /** The bounds of the forms that have no bounds of their own. The default is `'[)'`. */
  bounds?: Bounds
  /** Options for the inner codec. */
  of?: O
}

/** The raw forms of a `rangeOf` codec. */
export type RangeRaw<R> = { start: R | null; end: R | null } | [R | null, R | null] | string

const BOUNDS = new Set<string>(['[)', '[]', '(]', '()'])

/**
 * Makes a codec for a range of an inner codec's values. In the `'iso'` and `'postgres'` forms,
 * each end point is a string, so the inner codec must read a string raw.
 */
export function rangeOf<R, V, O>(
  inner: Codec<R, V, O>,
): Codec<RangeRaw<R>, Range<V>, RangeOptions<O> | undefined> {
  const point = (raw: unknown, options: RangeOptions<O> | undefined): V | null =>
    is.nullOrUndefined(raw) || raw === '' || raw === '..'
      ? null
      : parseWith(inner, raw as R, options?.of)
  const write = (value: V | null, options: RangeOptions<O> | undefined): R | null =>
    is.null(value) ? null : inner.serialize(value, options?.of)
  const same = (a: V | null, b: V | null) =>
    is.null(a) || is.null(b) ? a === b : inner.equals(a, b)

  return defineCodec<RangeRaw<R>, Range<V>, RangeOptions<O> | undefined>({
    name: `range:${inner.name}`,
    isValue: (input): input is Range<V> =>
      is.plainObject(input) &&
      is.boolean(input['empty']) &&
      BOUNDS.has(String(input['bounds'])) &&
      [input['start'], input['end']].every(end => is.null(end) || inner.isValue(end)),
    equals: (a, b) =>
      a.empty || b.empty
        ? a.empty === b.empty
        : a.bounds === b.bounds && same(a.start, b.start) && same(a.end, b.end),
    parse(raw, options) {
      const bounds = options?.bounds ?? '[)'
      let start: unknown
      let end: unknown
      if (is.string(raw) && (raw === 'empty' || /^[[(]/.test(raw))) {
        if (raw === 'empty') return { start: null, end: null, bounds: '()', empty: true }
        const literal = parsePostgres(raw)
        return {
          start: point(literal.start, options),
          end: point(literal.end, options),
          bounds: literal.bounds,
          empty: false,
        }
      }
      if (is.string(raw)) {
        const parts = raw.split('/')
        if (parts.length !== 2) fail('range: not an ISO interval')
        ;[start, end] = parts
      } else if (is.array(raw)) {
        if (raw.length !== 2) fail('range: not a pair')
        ;[start, end] = raw
      } else if (is.plainObject(raw)) {
        ;({ start, end } = raw as Record<string, unknown>)
      } else fail('range: not a range')
      return { start: point(start, options), end: point(end, options), bounds, empty: false }
    },
    format(value, options) {
      const wire = options?.wire ?? 'object'
      const start = write(value.start, options)
      const end = write(value.end, options)
      if (wire === 'postgres') {
        if (value.empty) return 'empty'
        return `${value.bounds[0]}${quote(start)},${quote(end)}${value.bounds[1]}`
      }
      if (value.empty) throw new RangeError(`range: the ${wire} form cannot hold an empty range`)
      const bounds = options?.bounds ?? '[)'
      if (value.bounds !== bounds) {
        throw new RangeError(`range: the ${wire} form has bounds ${bounds}, not ${value.bounds}`)
      }
      if (wire === 'tuple') return [start, end]
      if (wire === 'iso') return `${start ?? '..'}/${end ?? '..'}`
      return { start, end }
    },
  })
}

// Reads a Postgres range literal such as `[a,b)` or `("x,y",]`.
function parsePostgres(text: string): { start?: string; end?: string; bounds: Bounds } {
  const lower = text[0]
  const upper = text.at(-1)
  if (upper !== ']' && upper !== ')') fail('range: no upper bound')
  const values: Array<string | undefined> = []
  let current: string | undefined
  let quoted = false
  const body = text.slice(1, -1)
  for (let i = 0; i < body.length; i++) {
    const char = body[i] as string
    if (quoted) {
      if (char === '\\') current += body[++i] ?? ''
      else if (char === '"' && body[i + 1] === '"') current += body[++i]
      else if (char === '"') quoted = false
      else current += char
    } else if (char === '"') {
      quoted = true
      current ??= ''
    } else if (char === ',') {
      values.push(current)
      current = undefined
    } else current = (current ?? '') + char
  }
  values.push(current)
  if (quoted || values.length !== 2) fail('range: not a Postgres range literal')
  return { start: values[0], end: values[1], bounds: `${lower}${upper}` as Bounds }
}

function quote(raw: unknown): string {
  if (is.null(raw)) return ''
  const text = String(raw)
  return /^[^"\\,()[\]\s]+$/.test(text) ? text : `"${text.replace(/["\\]/g, '\\$&')}"`
}
