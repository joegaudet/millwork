# 0008: Memo keys, and new raw values

## Status

Accepted (M2). This closes the two open items of ADR 0002.

## Context

ADR 0002 keys the memo by record and field. Two items were open:

1. `kind: 'array'` calls `hydrate(rawItem, options, record)` with no index. So all elements
   share one slot. A primitive element (for example a decimal string) has no object key.
2. A push with equal JSON gives a new raw reference. Is the old value kept when `equals` is
   true?

## Decision

- A `kind: 'field'` value is memoized by record and field, while the raw value is the same
  reference.
- An `array:<name>` element is memoized by record and field, and then:
  - by the raw element itself when it is an object (`WeakMap<raw, value>`);
  - by its value when it is a primitive (`Map<primitive, value>`). Equal primitives give equal
    immutable values, so they can share one value. The map starts again at 1000 entries.
- A new raw reference always gives a new value, also when the JSON is equal. Millwork does not
  compare with `equals` on read.

## Consequences

- `record.total === record.total`, and `record.prices[0] === record.prices[0]`.
- Two equal primitive elements give the same value object. This is correct for immutable
  values.
- A push from the server gives a new value, so code that compares by reference sees new data.
  The cost of `equals` on each read is not paid.

## Evidence

- `packages/warp-drive/tests/transformation.test.ts`
