# 0013: betterknown for the WKT codec

## Status

Accepted. This replaces wkx in `@millwork-ts/geo/wkt`.

## Context

wkx reads `Buffer.prototype` when it loads. A browser has no `Buffer`, so `@millwork-ts/geo/wkt`
failed to load in an app with no `Buffer` polyfill. We looked at two WKT libraries that need no
`Buffer`:

- `betterknown` 1.2.0 has its own types. It reads WKT keywords in each case, and it gives plain
  GeoJSON.
- `@terraformer/wkt` 2.2.2 reads only upper-case keywords. It adds `properties: { z: true }` to a
  3D geometry, which is not part of a GeoJSON geometry.

## Decision

- The `wkt` codec uses `betterknown`. The peer range is `^1.0.5`. Version 1.0.4 and lower read
  only upper-case keywords, so 1.0.5 is the lowest version that passes the package tests.
- A test deletes `globalThis.Buffer`, loads the `wkt` entry again, and reads and writes WKT.

## Consequences

- `serialize` writes a space after the keyword: `POINT (1 2)`, not `POINT(1 2)`. The codec
  still reads both forms, and `equals` compares the written form, so a dirty check does not
  change.
- `EMPTY` geometries (`POINT EMPTY`) are bad input. betterknown gives `null` for them, and
  `null` is not a geometry.
- EWKT (`SRID=4326;…`) stays bad input. GeoJSON has no SRID, so a write would drop it.
