# 0002: The adapter memoizes `hydrate` per record and field

## Status

Accepted (M0, spike S3).

## Context

`getGenericField` in `@warp-drive/core` reads the raw value from the cache and calls `hydrate`
on each read. It does not use `createMemo` or a cache. So for a codec that gives an object,
`record.total === record.total` is `false`. This breaks identity checks in templates and in
code.

## Decision

- The WarpDrive adapter wraps each codec Transformation in a memo:
  `WeakMap<record, Map<field, { raw, value }>>`.
- The memo gives the stored value when the raw value is the same reference (`===`). Otherwise
  it calls `hydrate` again and stores the new pair.
- `hydrate` gets `(raw, options, record)` and not the field name. So the Millwork field helper
  (`valueField`) puts the field name in `options.field`.

## Consequences

- The raw value reference in the cache is stable between reads, for `getAttr` and for
  `getRemoteAttr`. So `===` on the raw value is enough. A deep compare is not necessary.
- A push with equal JSON gives a new raw reference, so the memo hydrates again and gives a new
  (equal) value. If this is a problem, the memo can also compare with the codec `equals` and
  keep the old value. M2 decides this.
- The immutable record and the editable copy (`checkout`) are two objects. Each has its own memo
  entries, so each shows its own state.
- The memo holds the record weakly, so it does not keep an unloaded record in memory.
- The `(record, field)` key does not work for `kind: 'array'`. WarpDrive calls
  `hydrate(rawItem, options, record)` with no index, so all elements share one slot. A read of
  `[0]`, `[1]`, `[0]` gives a new value each time. A memo keyed by the raw element object
  (`WeakMap<raw, value>`) keeps element identity. A primitive raw element has no such key. M2
  must choose the key for primitive elements (open item).

## Evidence

- `packages/warp-drive/tests/spikes/s3-memo.test.ts`
- The no-op signal hooks in `packages/warp-drive/tests/spikes/-store.ts` do not change this
  result: `getGenericField` does not call `createMemo`.
