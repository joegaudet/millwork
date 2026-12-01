# @millwork-ts/geo

Millwork codecs for WKT with [wkx](https://github.com/cschwarz/wkx) and for geohash with
[ngeohash](https://github.com/sunng87/node-geohash).

## Install

Install the peer of each codec that you use.

```bash
pnpm add @millwork-ts/geo @millwork-ts/core wkx ngeohash
```

## Entry points

| Entry                      | Codecs                     | Peers             |
| -------------------------- | -------------------------- | ----------------- |
| `@millwork-ts/geo`         | `wkt`, `geohash`, `codecs` | `wkx`, `ngeohash` |
| `@millwork-ts/geo/wkt`     | `wkt`                      | `wkx`             |
| `@millwork-ts/geo/geohash` | `geohash`                  | `ngeohash`        |

The root entry loads both peers. If you use only one codec, import its entry.

## Codecs

| Codec     | Value                                     | Raw                     |
| --------- | ----------------------------------------- | ----------------------- |
| `wkt`     | a frozen GeoJSON geometry                 | `"POINT(-79.38 43.65)"` |
| `geohash` | a frozen `{ lat, lng, error, precision }` | `"dpz83d"`              |

### wkt

- The codec writes WKT in the wkx form, such as `"POINT(1 2)"`.
- The codec reads lower-case keywords, such as `"point(1 2)"`, and writes upper case.
- The codec does not read EWKT, such as `"SRID=4326;POINT(1 2)"`. GeoJSON has no SRID, so a
  write would remove it.
- There is no WKB codec. PostGIS hex WKB is EWKB with an SRID, so a write would remove the SRID.
- wkx uses the Node `Buffer` when it loads. In a browser, give `globalThis.Buffer` with a
  polyfill, such as the `buffer` package.

### geohash

- `lat` and `lng` are the center of the cell. `error` is the half-size of the cell in
  degrees. `precision` is the length of the hash.
- The codec reads upper case and writes lower case.

## Options

| Codec     | Option      | Type     | Use                                                                                      |
| --------- | ----------- | -------- | ---------------------------------------------------------------------------------------- |
| `geohash` | `precision` | `number` | The length of the hash that the codec writes. The default is the precision of the value. |

## Equality

- `wkt`: `equals` compares the WKT form.
- `geohash`: `equals` compares the point and the precision. `"dpz83d"` equals `"DPZ83D"`.
  `"dpz83"` is a different cell.

## Example with WarpDrive

> This example uses the planned API of `@millwork-ts/warp-drive` (plan section 4.3). That
> package is not complete yet.

```ts
import { valueField } from '@millwork-ts/warp-drive'

const StoreSchema = {
  type: 'store',
  fields: [valueField('area', 'wkt'), valueField('cell', 'geohash', { precision: 7 })],
}
```
