# 0011: Change tracking compares local and remote raw values

## Status

Accepted (M3). This is the `Tracked` API of plan section 4.5.

## Decision

- A shape keeps no change log. `isDirty`, `changes()` and `rollback(path?)` compare the local
  raw value with the remote raw value at each path, with each codec `equals`.
- A path names fields, and a shape array member by its key (or by its index when there is no
  key).
- `changes()` gives `{ kind, path, from, to }`. `kind` is `set`, `add`, `remove` or `move`. A
  leaf gives its hydrated values. A whole shape or member gives raw JSON. A `move` gives the key
  lists.
- `rollback(path)` restores the remote value at that path. For a removed member, it puts the
  member back at its remote index. `rollback()` writes the remote raw reference.
- A shape array is a frozen array. `add`, `remove` and `move` change it through the owner.

## Consequences

- The record API (`rollbackAttributes()`, `commit()`) and a server push cannot get out of step
  with Millwork: there is no second state.
- The key of a shape array member must not change while the member is edited.
- `subscribe` (plan 4.5) is not built. Signals give reactivity in Ember.

## Evidence

- `packages/core/tests/shapes/tracked.test.ts`, `packages/warp-drive/tests/shapes.test.ts`
