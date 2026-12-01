import is from '@sindresorhus/is'

import { defineCodec } from '../codec.js'
import { fail } from '../internal.js'

/** The Twitter (X) snowflake epoch, in milliseconds. */
export const TWITTER_EPOCH = 1288834974657n
/** The Discord snowflake epoch, in milliseconds. */
export const DISCORD_EPOCH = 1420070400000n

const MAX = 2n ** 64n - 1n

/**
 * The `snowflake` codec: a 64-bit id string to a `bigint`, and back to a string. A number raw
 * is not accepted, because a snowflake is larger than a safe integer.
 */
export const snowflake = defineCodec<string, bigint>({
  name: 'snowflake',
  isValue: (input): input is bigint => is.bigint(input) && input >= 0n && input <= MAX,
  parse(raw) {
    if (!is.string(raw) || !/^\d+$/.test(raw)) fail('snowflake: not a string of digits')
    const id = BigInt(raw)
    return id <= MAX ? id : fail('snowflake: larger than 64 bits')
  },
  format: value => value.toString(),
})

/** Gives the time of a snowflake in milliseconds since the Unix epoch. */
export function snowflakeTime(id: bigint, epoch: bigint = TWITTER_EPOCH): number {
  return Number((id >> 22n) + epoch)
}
