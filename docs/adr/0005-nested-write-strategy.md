# 0005: Shapes write the whole top-level raw value

## Status

Accepted (M0, spike S2).

## Context

The `@warp-drive/json-api` cache has a nested write path: `setAttr(key, ['shipTo', 'city'], v)`.
A `schema-object` field uses it when the app sets a nested field on the record. The spike
confirms two bugs in it, on 5.8.0 and on 5.9.1:

1. Set two nested fields, then set one back to its remote value. The cache deletes all local
   changes of the top-level field. The other edit is lost.
2. A nested write on a field with no remote value throws a `TypeError`.

Also, a whole-object write to a polymorphic `schema-object` throws a `TypeError`. The setter
reads the ObjectSchema of `field.type`, and a polymorphic field has none.

## Decision

- Millwork never uses the nested `setAttr` path. A shape write makes the next top-level raw
  value and calls `setAttr(key, field, next)` once.
- So a Millwork shape does not hand out the WarpDrive `schema-object` setters. It reads through
  WarpDrive, and it writes through its own setter.
- To clear a change, Millwork compares the next raw value with the remote raw value with the
  codec `equals`. When they are equal, it writes the remote reference back. The simple path
  compares with `!==`, so only the same reference clears the change.
- Millwork keeps per-path change state itself (plan section 4.5). The cache gives only
  top-level `[old, new]` pairs.
- Millwork reports the bugs upstream (draft: `upstream-nested-setattr.md`). The `test.fails`
  tests flip when upstream ships a fix. Then this ADR can change.

## Consequences

- One write copies one top-level value. This costs more for a large shape, but it is correct.
- A polymorphic shape must also write through the Millwork setter, not through the
  `schema-object` setter.
- A Polaris record needs `checkout` before a write. A write on the immutable record throws.
  `commit` moves the local state into the remote state. A legacy-mode record is editable with no
  `checkout`.

## Evidence

- `packages/warp-drive/tests/spikes/s2-nested-setattr.test.ts`
- `packages/warp-drive/tests/spikes/polaris-checkout.test.ts`
