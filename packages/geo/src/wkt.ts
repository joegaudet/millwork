import { defineCodec, geojson, type Geometry } from '@millwork-ts/core'
import { geoJSONToWkt, wktToGeoJSON } from 'betterknown'

const isGeometry = (input: unknown): input is Geometry =>
  geojson.isValue(input) && input.type !== 'Feature' && input.type !== 'FeatureCollection'

// betterknown takes the mutable `@types/geojson` type. It only reads the value.
const toWkt = (value: Geometry) => geoJSONToWkt(value as Parameters<typeof geoJSONToWkt>[0])

/**
 * The `wkt` codec: a WKT string (`"POINT(-79.38 43.65)"`) to a frozen GeoJSON geometry, with
 * betterknown. It needs no `Buffer`, so it loads in a browser. Serialize writes WKT in the
 * betterknown form (`"POINT (-79.38 43.65)"`). `equals` compares the WKT form. The codec does
 * not read EWKT (`SRID=4326;…`), because GeoJSON has no SRID and a write would drop it. It
 * does not read `EMPTY`, because betterknown gives no geometry for it.
 */
export const wkt = defineCodec<string, Geometry>({
  name: 'wkt',
  isValue: isGeometry,
  equals: (a, b) => a === b || toWkt(a) === toWkt(b),
  parse(raw) {
    if (String(raw) !== raw) throw new TypeError('wkt: not a string')
    if (/^\s*SRID=/i.test(raw)) throw new TypeError('wkt: EWKT is not supported')
    const geometry = wktToGeoJSON(raw)
    if (!geometry) throw new TypeError('wkt: EMPTY is not supported')
    return geometry
  },
  format: toWkt,
})
