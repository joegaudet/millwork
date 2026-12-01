# 0003: The legacy door uses `withDefaults` and plain `schema-object`

## Status

Accepted (M0, spike S4).

## Context

Millwork supports legacy records (decision 1 in the plan). Two bases are possible for a `shape`
on a legacy record:

- A. `@warp-drive/legacy/model-fragments`: `withLegacy`, `withFragmentDefaults` and the
  `Fragment` extension.
- B. `@warp-drive/legacy/model/migration-support`: `withDefaults` with a plain `schema-object`
  field.

Both work in the spike, on 5.8.0 and on 5.9.1.

## Decision

Millwork uses option B. It does not depend on the model-fragments layer.

## Consequences

- Option A gives a per-object `hasDirtyAttributes` and `rollbackAttributes`. But the dirty flag
  is per top-level field, and no API names the changed path. Millwork must add per-path change
  tracking (plan section 4.5) in both cases. So option A gives little that Millwork can use.
- Option A needs the `fragment:` type prefix, the `modelFragments: true` store option and the
  `ember-object` extensions. These names and behaviors would show through the Millwork API. The
  plan does not permit the word "fragment" in the API.
- Option B needs only a legacy-mode schema. The record is editable with no `checkout`.
  `changedAttributes()` and `rollbackAttributes()` work for the whole record.
- A real legacy `Model` class cannot hold a shape. Its `@attr` transform runs only in a
  serializer, so `store.push` gives the raw value. An in-place edit of a plain object `@attr`
  is not tracked. So a `Model` with a shape must move to a `withDefaults` schema. Plan change:
  the class form `@shape(...)` on a `Model` (plan section 4.3) must make a `withDefaults` schema,
  not a `Model` attribute. M3 must confirm this with a test app.
- A `value` codec on a `Model` stays a `transform:<name>` for the serializer.

## Evidence

- `packages/warp-drive/tests/spikes/s4-legacy-door.test.ts`
