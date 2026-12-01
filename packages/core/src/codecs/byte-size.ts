import is from '@sindresorhus/is'

import { defineCodec } from '../codec.js'
import { fail, parseDecimalParts } from '../internal.js'

// SI units are powers of 1000 and IEC units are powers of 1024. `KB` is read as SI.
const UNITS: Readonly<Record<string, number>> = {
  b: 1,
  kb: 1e3,
  mb: 1e6,
  gb: 1e9,
  tb: 1e12,
  pb: 1e15,
  kib: 2 ** 10,
  mib: 2 ** 20,
  gib: 2 ** 30,
  tib: 2 ** 40,
  pib: 2 ** 50,
}

/**
 * The `byte-size` codec: a number of bytes, or a string such as `"1 MiB"` or `"2 kB"`, to a
 * number of bytes. Serialize writes the number.
 */
export const byteSize = defineCodec<number | string, number>({
  name: 'byte-size',
  isValue: (input): input is number => is.safeInteger(input) && input >= 0,
  parse(raw) {
    let size: number = Number.NaN
    if (is.number(raw)) size = raw
    else if (is.string(raw)) {
      const [, amount, unit = 'b'] = /^(\d+(?:\.\d+)?)\s*([a-z]+)?$/i.exec(raw.trim()) ?? []
      const factor = UNITS[unit.toLowerCase()]
      if (!is.undefined(amount) && !is.undefined(factor)) {
        // Exact math: `1.005 kB` is 1005 bytes, where a float multiply gives 1004.999...
        const { coefficient, scale } = parseDecimalParts(amount)
        const scaled = coefficient * BigInt(factor)
        const divisor = 10n ** BigInt(scale)
        if (scaled % divisor === 0n) size = Number(scaled / divisor)
      }
    }
    return is.safeInteger(size) && size >= 0 ? size : fail('byte-size: not a whole number of bytes')
  },
  format: value => value,
})
