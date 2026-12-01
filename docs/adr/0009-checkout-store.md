# 0009: Millwork finds the store of a `checkout` copy

## Status

Accepted (M2).

## Context

A shape and a `valueField` need the remote raw value of the field: for dirty state, rollback,
and the `equals` check that clears a change. The adapter gets it from
`storeFor(record).cache.getRemoteAttr(...)`. A Polaris `checkout` copy is not in the
`storeFor` map (WarpDrive 5.9.1, `_CHECKOUT`), and WarpDrive has no public link from the copy
to its store.

## Decision

- The adapter learns the store of each resource key from each record that `storeFor` knows.
- `@millwork-ts/warp-drive` exports `checkout`. It learns the store of the immutable record,
  then calls the WarpDrive `checkout`.
- When the store is not known, a shape throws an error that names the Millwork `checkout`. A
  `valueField` write then does not clear an equal change. It does not throw.

## Consequences

- A Polaris app uses `checkout` from `@millwork-ts/warp-drive`. The WarpDrive `checkout` works
  when the app read the immutable record before.
- If WarpDrive adds a public link from a copy to its store, this ADR can change.

## Evidence

- `packages/warp-drive/tests/shapes.test.ts` (the test with the WarpDrive `checkout`).
