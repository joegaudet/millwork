import { defineStringCodec, fail } from '../internal.js'

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const ULID = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/i

/** The `ulid` codec. The value is the upper-case string; `equals` ignores case. */
export const ulid = defineStringCodec('ulid', raw =>
  ULID.test(raw) ? raw.toUpperCase() : fail('ulid: not a ULID'),
)

/** Gives the time of a ULID in milliseconds since the Unix epoch. */
export function ulidTime(id: string): number {
  if (!ULID.test(id)) throw new TypeError(`not a ULID: ${id}`)
  let time = 0
  for (const char of id.slice(0, 10).toUpperCase()) time = time * 32 + CROCKFORD.indexOf(char)
  return time
}
