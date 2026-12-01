import { expect, test } from 'vitest'

import { wkt } from '../src/wkt.js'
import { conformance } from '../../core/tests/conformance.js'

test('wkt hydrates a frozen GeoJSON geometry', () => {
  const point = wkt.hydrate('POINT(-79.38 43.65)')
  expect(point).toEqual({ type: 'Point', coordinates: [-79.38, 43.65] })
  expect(Object.isFrozen(point)).toBe(true)
  expect(wkt.hydrate('point (1 2)')).toEqual({ type: 'Point', coordinates: [1, 2] })
})

test('wkt writes WKT from a GeoJSON geometry', () => {
  expect(
    wkt.serialize({
      type: 'LineString',
      coordinates: [
        [0, 0],
        [1, 1],
      ],
    }),
  ).toBe('LINESTRING (0 0,1 1)')
})

test('wkt equals compares the WKT form', () => {
  expect(wkt.equals(wkt.hydrate('POINT(1 2)')!, wkt.hydrate('POINT (1 2)')!)).toBe(true)
  expect(wkt.equals(wkt.hydrate('POINT(1 2)')!, wkt.hydrate('POINT(2 1)')!)).toBe(false)
})

test('wkt serialize throws a TypeError on a Feature', () => {
  const feature = { type: 'Feature', geometry: null, properties: null }
  expect(() => wkt.serialize(feature as never)).toThrow(TypeError)
})

conformance(wkt, {
  // betterknown writes a space after the keyword, as in the OGC examples. The compact form
  // (no space) is still read.
  samples: [
    { raw: 'POINT (-79.38 43.65)' },
    { raw: 'POINT(-79.38 43.65)', canonical: 'POINT (-79.38 43.65)' },
    { raw: 'POINT Z (1 2 3)' },
    { raw: 'POLYGON((0 0,1 0,1 1,0 0))', canonical: 'POLYGON ((0 0,1 0,1 1,0 0))' },
    { raw: 'MULTIPOINT(1 2,3 4)', canonical: 'MULTIPOINT (1 2,3 4)' },
    {
      raw: 'GEOMETRYCOLLECTION(POINT(1 2),LINESTRING(0 0,1 1))',
      canonical: 'GEOMETRYCOLLECTION(POINT (1 2),LINESTRING (0 0,1 1))',
    },
    { raw: 'point(1 2)', canonical: 'POINT (1 2)' },
  ],
  // EWKT is not read: GeoJSON has no SRID, so a write would drop it. betterknown gives no
  // geometry for EMPTY, so EMPTY is bad input.
  bad: ['', 'garbage', 'POINT(', 'SRID=4326;POINT(1 2)', 'POINT EMPTY', 5, {}],
})
