# Upstream issue draft: nested `setAttr` loses edits and throws

Status: draft. Not filed. Package: `@warp-drive/json-api` 5.8.0 and 5.9.1. The failing tests are
in `packages/warp-drive/tests/spikes/s2-nested-setattr.test.ts` and
`packages/warp-drive/tests/spikes/polaris-checkout.test.ts`.

## Title

`JSONAPICache.setAttr` with a nested path loses sibling edits, and throws when the field has no
remote value

## Minimal repro

```ts
const store = new (useRecommendedStore({
  cache: JSONAPICache,
  schemas: [
    {
      type: 'order',
      identity: { kind: '@id', name: 'id' },
      fields: [{ kind: 'field', name: 'shipTo' }],
    },
  ],
}))()
const key = recordIdentifierFor(
  store.push({ data: { type: 'order', id: '1', attributes: { shipTo: { city: 'A', zip: '1' } } } }),
)

// Bug 1
store.cache.setAttr(key, ['shipTo', 'city'], 'B')
store.cache.setAttr(key, ['shipTo', 'zip'], '2')
store.cache.setAttr(key, ['shipTo', 'city'], 'A')
store.cache.getAttr(key, 'shipTo')

// Bug 2 (a second record with no `shipTo` in its payload)
store.cache.setAttr(otherKey, ['shipTo', 'city'], 'B')
```

The same bug 1 happens through a `schema-object` field on a checked-out record:
`editable.shipTo.city = 'B'; editable.shipTo.zip = '2'; editable.shipTo.city = 'A'`.

## Expected

1. `getAttr` gives `{ city: 'A', zip: '2' }`, and `changedAttrs` still shows `shipTo`.
2. The write makes the object: `getAttr` gives `{ city: 'B' }`.

## Actual

1. `getAttr` gives `{ city: 'A', zip: '1' }` and `changedAttrs` is `{}`. The `zip` edit is
   lost.
2. `TypeError: Cannot set properties of undefined (setting 'city')`.

## Cause

In the nested branch of `setAttr`:

1. When the new value equals the remote value at the path, the code does not write it to the
   local copy. It deletes all local changes of the top-level field when the local and remote
   JSON are different. The local copy still has the old edit, so they are always different.
   Suggested fix: write the value to the local copy, then delete the local copy only when the
   two JSON strings are equal.
2. `structuredClone(undefined)` gives `undefined`, and the code then writes a key on it.
   Suggested fix: start from `{}` (or `[]` when the next path segment is an index).

## Related

A whole-object write to a polymorphic `schema-object` throws
`TypeError: Cannot read properties of undefined (reading 'finalized')`.
`setSchemaObjectField` calls `store.schema.fields({ type: context.field.type })`. For a
polymorphic field, `field.type` is not an ObjectSchema. Suggested fix: read the type from the
discriminator of the new value (or from the hash function), as the getter does.
