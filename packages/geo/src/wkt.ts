import { defineCodec, geojson, type Geometry } from '@millwork-ts/core'
import { Geometry as WkxGeometry } from 'wkx'

const isGeometry = (input: unknown): input is Geometry =>
  geojson.isValue(input) && input.type !== 'Feature' && input.type !== 'FeatureCollection'

const toWkt = (value: Geometry) => WkxGeometry.parseGeoJSON(value).toWkt()

/**
 * The `wkt` codec: a WKT string (`"POINT(-79.38 43.65)"`) to a frozen GeoJSON geometry, with
 * wkx. Serialize writes WKT in the wkx form. `equals` compares the WKT form. The codec does
 * not read EWKT (`SRID=4326;…`), because GeoJSON has no SRID and a write would drop it.
 */
export const wkt = defineCodec<string, Geometry>({
  name: 'wkt',
  isValue: isGeometry,
  equals: (a, b) => a === b || toWkt(a) === toWkt(b),
  parse(raw) {
    if (String(raw) !== raw) throw new TypeError('wkt: not a string')
    if (/^\s*SRID=/i.test(raw)) throw new TypeError('wkt: EWKT is not supported')
    // WKT keywords are not case-sensitive, but wkx reads only upper case.
    return WkxGeometry.parse(raw.toUpperCase()).toGeoJSON() as Geometry
  },
  format: toWkt,
})
