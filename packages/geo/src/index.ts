import { geohash } from './geohash.js'
import { wkt } from './wkt.js'

export { geohash, type GeohashOptions, type GeohashValue } from './geohash.js'
export { wkt } from './wkt.js'

/**
 * The codecs of this package, keyed by name. This entry loads `betterknown` and `ngeohash`. To load
 * only one peer, import from `@millwork-ts/geo/wkt` or `@millwork-ts/geo/geohash`.
 */
export const codecs = Object.freeze({ wkt, geohash })
