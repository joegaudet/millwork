import { defineCodec } from '@millwork-ts/core'
import ngeohash from 'ngeohash'

/** A decoded geohash: the center of its cell, the half-size of the cell, and the length. */
export interface GeohashValue {
  readonly lat: number
  readonly lng: number
  readonly error: { readonly lat: number; readonly lng: number }
  /** The number of characters in the hash that was read. */
  readonly precision: number
}

/** Options of the `geohash` codec. */
export interface GeohashOptions {
  /** The number of characters on serialize. The default is the precision of the value. */
  precision?: number
}

const GEOHASH = /^[0-9b-hjkmnp-z]{1,12}$/

/**
 * The `geohash` codec: a base32 geohash to a frozen `{ lat, lng, error, precision }`, with
 * ngeohash. Serialize writes lower case. `equals` compares the point and the precision.
 */
export const geohash = defineCodec<string, GeohashValue, GeohashOptions | undefined>({
  name: 'geohash',
  isValue: (input): input is GeohashValue => {
    const value = input as Partial<GeohashValue> | null
    return (
      input instanceof Object &&
      Number.isFinite(value?.lat) &&
      Number.isFinite(value?.lng) &&
      Number.isInteger(value?.precision)
    )
  },
  equals: (a, b) => a.lat === b.lat && a.lng === b.lng && a.precision === b.precision,
  parse(raw) {
    const hash = String(raw) === raw ? raw.toLowerCase() : ''
    if (!GEOHASH.test(hash)) throw new TypeError('geohash: not a geohash')
    const { latitude, longitude, error } = ngeohash.decode(hash)
    return {
      lat: latitude,
      lng: longitude,
      error: { lat: error.latitude, lng: error.longitude },
      precision: hash.length,
    }
  },
  format: (value, options) =>
    ngeohash.encode(value.lat, value.lng, options?.precision ?? value.precision),
})
