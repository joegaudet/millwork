# Research: nested structures and wire codecs for WarpDrive

Date: 2026-12-01. Status labels:

- **[src]**: confirmed from the installed package source (`@warp-drive/core` 5.9.1, `@warp-drive/json-api` 5.9.1, `@warp-drive/legacy` 5.9.1, in `/Users/joegaudet/dev/real-enums/node_modules/.pnpm`), or from a downloaded npm tarball.
- **[doc]**: confirmed from official docs or the project repo.
- **[npm]**: confirmed with `npm view` on 2026-12-01.
- **[unconfirmed]**: from memory or one weak source. Check before you depend on it.

Current versions [npm]: `@warp-drive/core` latest is 5.9.1 (5.10.0-alpha.26 on 2026-11-21). `ember-data-model-fragments` latest is 9.0.2 (2026-11-29).

---

## 0. The most important findings

1. **WarpDrive already ships a model-fragments migration layer**: `@warp-drive/legacy/model-fragments` [src]. It came in with PR #10121 on 2025-09-16 [doc]. It gives `withFragmentDefaults`, `withFragmentArrayDefaults`, `withArrayDefaults`, `withLegacy`, `registerFragmentExtensions`, a `modelFor` shim, and `Fragment` / `FragmentArray` extensions with `hasDirtyAttributes`, `rollbackAttributes`, `createFragment`, `addFragment` and `removeFragment`. The docs PR (#10455) and a codemod issue (#10439) are still open [doc]. The new library must build on this layer and fill its gaps. It must not write fragments again.
2. **Codecs must use `kind: 'field'` or `kind: 'array'`, not `kind: 'object'`.** `setObjectField` calls `transformation.serialize({ ...value }, …)` [src, `@warp-drive/core/dist/src-*.js` near line 6739]. The spread removes the prototype, so a `Dinero` or `DateTime` instance arrives as a plain object. For `kind: 'field'`, the transform gets the value as it is, and the raw value can be a JSON object (for example a money snapshot). For `kind: 'array'`, the transform runs on each item.
3. **`hydrate` runs on every property read, and WarpDrive does not memoize the result** [src: `getGenericField` gets a signal for tracking, then calls `hydrate` each time]. Each read gives a new instance. So `record.price === record.price` is `false` for an object codec. This breaks identity checks in templates, `===` comparisons and in-place mutation. The library must memoize in the codec (key: record plus field plus raw value; use a `WeakMap` on the record) and must hand out immutable values.
4. **Dirty state is per top-level attribute** [src]. A nested write (`setAttr(key, ['address', 'city'], v)`) clones the whole top-level value with `structuredClone` and records `changes['address'] = [remote, localClone]`. So `changedAttributes()` never shows a nested path, and the raw cache values must be safe for `structuredClone` and JSON.
5. **A possible bug in the nested `setAttr`** [src, `@warp-drive/json-api/dist/index.js` near line 1715, not tested]. When you write a nested value that equals the remote value, the code deletes all local changes for that top-level field if the remote and local JSON are _different_. Read literally, this means: set one nested key back to its original value, and other unsaved edits in the same field are lost. Also, a nested write on a field with no remote value calls `structuredClone(undefined)` and then indexes into `undefined`, which will throw. I did not find an issue for this. Write a test for it before you depend on nested writes.

---

## 1. WarpDrive mechanics (confirmed on 5.9.1)

### 1.1 Field kinds

The task says `'hash'`. The real kind is `'@hash'`. The full list in `FieldSchema` [src, `dist/fields-*.d.ts`]:

| kind                                | Cache            | Transform                                                                           | Notes                                                                                                                                                                                                                                        |
| ----------------------------------- | ---------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `field`                             | yes              | `type` names a Transformation; `options` (JSON) go to it                            | The main door for codecs. The raw value can be any JSON `Value`, also an object. `sourceKey` renames the wire key.                                                                                                                           |
| `object`                            | yes              | `type` runs on the whole object                                                     | For objects with primitive values and no fixed shape. Setter spreads the value (`{ ...value }`), so class instances lose their prototype. `options.objectExtensions` is available.                                                           |
| `schema-object`                     | yes              | none on the field; the fields inside the ObjectSchema can have their own transforms | `type` is the ObjectSchema name, or the `@hash` function name if `polymorphic`. `options`: `defaultValue: boolean` (gives `{}` when missing), `polymorphic`, `type` (discriminator key, default `'type'`, or `'@hash'`), `objectExtensions`. |
| `array`                             | yes              | `type` runs on each item                                                            | `options.arrayExtensions`. A `ManagedArray` is returned.                                                                                                                                                                                     |
| `schema-array`                      | yes              | none on the field                                                                   | `type` is the ObjectSchema name, or the hash function if polymorphic. `options`: `defaultValue`, `key` (`'@identity'` default, `'@index'`, `'@hash'`, or a field name), `polymorphic`, `type`, `arrayExtensions`, `objectExtensions`.        |
| `derived`                           | no               | `type` names a registered Derivation `(record, options, prop) => value`             | Read-only. Memoized by tracked dependencies [doc].                                                                                                                                                                                           |
| `@hash`                             | n/a              | `type` names a `HashFn` (`registerHashFn`)                                          | Gives identity for ObjectSchemas, `schema-array` keys and polymorphic type lookup.                                                                                                                                                           |
| `@id`                               | id               | —                                                                                   | Identity field.                                                                                                                                                                                                                              |
| `@local`                            | no               | `type` "not currently utilized"                                                     | Local, not sent to server. Docs call it private for now [src].                                                                                                                                                                               |
| `alias`                             | yes (source key) | "not yet implemented" for `type` [src]                                              | Three variants: legacy, Polaris, object.                                                                                                                                                                                                     |
| `resource`, `collection`            | yes              | —                                                                                   | `resource`: "SUPPORT … NOT YET IMPLEMENTED BY ReactiveResource" [src].                                                                                                                                                                       |
| `attribute`, `belongsTo`, `hasMany` | yes              | `attribute.type` is a _legacy serializer transform_                                 | Legacy mode only. The record does not run the transform; a serializer might.                                                                                                                                                                 |

`LegacyModeFieldSchema` and `PolarisModeFieldSchema` both include `object`, `schema-object`, `array` and `schema-array` [src]. So nested structures work for both legacy-mode schemas and Polaris-mode schemas.

ObjectSchema shape [src]: `{ type, identity: HashField | null, fields: ObjectFieldSchema[], objectExtensions? }`. Fields inside an ObjectSchema can be `attribute`, `field`, `alias`, `@local`, `object`, `schema-object`, `array`, `schema-array` or `derived`. They cannot be relationships. Naming advice in the types: `$field:AddressObject`. Register it with `store.schema.registerResource` like any resource [doc].

Guides: https://github.com/warp-drive-data/warp-drive/blob/main/guides/the-manual/schemas/complex-fields.md , .../object-schemas.md , .../transformations.md , .../derivations.md . The `extensions.md` guide is empty [doc].

### 1.2 Transformations

Type [src, `dist/concepts-*.d.ts`]:

```ts
type Transformation<T extends Value = Value, PT = unknown> = {
  serialize(value: PT, options: ObjectValue | null, record): T
  hydrate(value: T | undefined, options: ObjectValue | null, record): PT
  defaultValue?(options: ObjectValue | null, identifier: ResourceKey): T
  [Type]: string
}
```

- Register with `useRecommendedStore({ transformations: [...] })` or `store.schema.registerTransformation(t)` [doc].
- `options` must be JSON (`ObjectValue`). So a schema cannot hold a class or a function. Use a name in `options` and a registry in the codec (the real-enums pattern).
- Transformations are synchronous. Keep them pure and fast, because they run on each read and write [doc].
- Read path: `getGenericField` reads `getRemoteAttr` when the record is not editable, and `getAttr` when it is [src]. It calls `hydrate` on every read (see 0.3).
- Write path: `setGenericField` calls `serialize`, then `cache.setAttr` [src].
- For `array`, `setArrayField` maps `serialize` over the items [src].
- An unregistered transformation throws on read in development [doc].

### 1.3 Dirty state and rollback for nested data

JSON:API cache (`@warp-drive/json-api` 5.9.1) [src]:

- `getAttr`, `getRemoteAttr` and `setAttr` take `field: string | string[]` (a path).
- Simple path: stores `localAttrs[f]` and `changes[f] = [existing, value]`, or removes them when the value equals the remote value (`!==` compare, so objects compare by reference).
- Nested path: clones the top-level value with `structuredClone`, writes the leaf, and sets `changes[base] = [existing, clone]`. Revert detection uses `JSON.stringify` (see 0.5 for the suspected bug).
- `changedAttrs()` returns `{ field: [old, new] }` for top-level fields only.
- `rollbackAttrs()` drops all local attributes for the resource and returns the restored field names.

Record modes [src]:

- Legacy-mode records are editable and read `getAttr`.
- Polaris-mode records are immutable. You call `checkout(record)` to get an editable copy, and `commit(record)` to force local changes into the remote state. Edits auto-commit when a new payload matches.
- So dirty state and rollback are different in legacy and Polaris modes. The library must support both.

`@warp-drive/legacy/model-fragments` extensions [src]:

- `Fragment.hasDirtyAttributes` is `path.at(0) in record.changedAttributes()`. So every fragment under one top-level field is dirty when any one of them is dirty.
- `Fragment.rollbackAttributes()` is `setAttr(path, getRemoteAttr(path))`. It rolls back one fragment only.
- `FragmentArray.rollbackAttributes()` rolls back each member. It does not restore removed or reordered members (inferred from source, unconfirmed by test).
- `withArrayDefaults('tags', 'string')` gives `type: 'array:string'`, so element transforms are named `array:<type>`. The library must register its codecs under those names too, if it wants to plug in to this helper.

### 1.4 Polymorphic schema-objects [src]

- Set `options.polymorphic: true`. Then `options.type` is the discriminator: a key on the raw cache object (default `'type'`) or `'@hash'`.
- With a key, the raw (untransformed) value of that key names the ObjectSchema.
- With `'@hash'`, the field's `type` names a hash function that computes the schema name from the raw value.
- A polymorphic field ignores `defaultValue`.
- Same rules for `schema-array`.
- Unlike model-fragments, the type stays in the raw cache object, so it goes back to the server when you serialize. Model-fragments needs a custom serializer for this [doc: model-fragments README].

### 1.5 Gaps compared to model-fragments

| model-fragments feature                           | WarpDrive state                                                                                                                 |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `fragment`, `fragmentArray`, `array`              | `schema-object`, `schema-array`, `array` [src]                                                                                  |
| Polymorphic read                                  | yes, plus `@hash` [src]                                                                                                         |
| Polymorphic write                                 | yes, discriminator stays in the raw data [src]                                                                                  |
| `defaultValue` as an object or function           | only `defaultValue: boolean` on `schema-object`/`schema-array`; a Transformation `defaultValue()` for `field` [src]             |
| `store.createFragment(type, props)`               | no store API. `FragmentArray.createFragment` exists in legacy extensions. For Polaris, assign a plain object [src, inferred]    |
| Dirty state per fragment                          | per top-level field only [src]                                                                                                  |
| Rollback per fragment                             | legacy extension only; core `rollbackAttrs` is per resource [src]                                                               |
| `changedAttributes()` with nested detail          | top-level `[old, new]` only [src]                                                                                               |
| Fragment serializers (`attrs`, `keyForAttribute`) | `sourceKey` on each field; no per-type serializer [src]                                                                         |
| Fragment `copy()`                                 | none found (unconfirmed)                                                                                                        |
| Identity on reload                                | `schema-array` `options.key` (`@index`, `@hash`, field name). This fixes the model-fragments "data swaps on reload" limit [src] |
| Relationships in fragments                        | not in ObjectSchema fields [src]; same as model-fragments                                                                       |
| Ember `ArrayLike` / `EmberObject` API             | legacy extensions `ember-array-like`, `ember-object` [src]                                                                      |
| Docs for extensions                               | empty guide; docs PR #10455 open [doc]                                                                                          |

### 1.6 Legacy Model transforms

- `@attr('name', options)` looks up `transform:name`. The serializer calls `deserialize(serialized, options)` and `serialize(deserialized, options)`. Options reach the transform (real-enums depends on this) [src: sibling `legacy.ts` and README].
- Transforms run only in serializers. `store.push` skips them [sibling README].
- `TransformName` brand from `@warp-drive/core/types/symbols` lets `@attr<T>('name', opts)` type-check the options [sibling source].
- Rule kept from real-enums: the `/legacy` entry must import nothing from WarpDrive at runtime, because an app on ember-data 5.8 can have a second `@warp-drive/core` and WarpDrive refuses to boot with two copies.

### 1.7 ember-data-model-fragments state

- Latest 9.0.2, 2026-11-29 [npm]. 9.0.0 (2026-08-15) made it a v2 addon. 8.0.x (2026-04) added "ember-data 5.x support" and requires `FragmentStore` and `FragmentSerializer` [doc: CHANGELOG].
- Maintained: yes. Repo pushed 2026-11-29, 38 open issues, not archived [doc]. https://github.com/adopted-ember-addons/ember-data-model-fragments
- Peer deps: `ember-data`, `@ember-data/{model,store,json-api,serializer,legacy-compat}` `>= 4.12.0`, `ember-source >= 5.0.0` [src]. Dev deps pin `~5.8.2`.
- The README table stops at v8 ("v4.12.x < v6.x"). Support for 5.9 and for the `@warp-drive/*` package names is **unconfirmed**.
- Design: its own `FragmentCache` wraps `JSONAPICache`; it needs `FragmentStore`; it uses private APIs and the README warns it is sensitive to minor ember-data changes [src]. It works with legacy `Model` only, not SchemaRecord.
- Known limits [doc: README]: polymorphic serialize needs a custom serializer; no relationships in fragments; array reload swaps data into existing fragment instances (a dirty fragment can save onto the wrong object); no `store.all` for fragment types.

### 1.8 Official migration guidance

- `@warp-drive/legacy/model-fragments` (see 0.1). Example schemas in the WarpDrive repo: `tests/legacy/tests/-test-store/schemas/*.ts` [doc].
- Codemod: `packages/codemods/src/schema-migration` handles fragments (issue #10439 open) [doc].
- `@warp-drive/legacy/model/migration-support` with `withDefaults` and the delegating schema service, to run Model and SchemaRecord side by side [doc].
- PR #10623 "document ModelFragments schema utility helpers and hooks" is closed (merge state unconfirmed).
- I did not find a narrative migration guide on the docs site.

URLs:

- https://github.com/warp-drive-data/warp-drive/blob/main/warp-drive-packages/legacy/src/model-fragments.ts
- https://github.com/warp-drive-data/warp-drive/pull/10121 (introduced, 2025-09-16)
- https://github.com/warp-drive-data/warp-drive/pull/10455 (docs, open)
- https://github.com/warp-drive-data/warp-drive/issues/10439 (codemod, open)
- https://emberjs.github.io/data/api/@warp-drive/core/reactive/classes/SchemaService
- https://rfcs.emberjs.com/id/1027-ember-data-schema-service

---

## 2. Prior art for typed wire codecs

| Library                        | Pattern                                                                                                                                                                                                                                                                       | What to copy                                                                                                                                                                                  |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| superjson 2.2.7                | Serializes to `{json, meta}`; `meta` records the type of each path. `registerCustom({isApplicable, serialize, deserialize}, name)`                                                                                                                                            | The registry API shape: name plus `isApplicable` plus two functions. Do not copy the side-channel `meta`; our schema already knows the type.                                                  |
| devalue 6.0.4                  | Serializes cycles, `Map`, `Set`, `Date`, `BigInt`; custom "reducers" and "revivers" keyed by name                                                                                                                                                                             | Names for reducer/reviver pairs; handling of `-0`, `NaN`, `Infinity`.                                                                                                                         |
| transit-js 0.8.874             | Tagged values (`~t` for time, `~u` for UUID, `~m` for ms); write and read handlers per type                                                                                                                                                                                   | Small set of built-in tags; the idea of a handler table per tag. Old and not active.                                                                                                          |
| Zod 4 codecs (4.1+, 4.6.7 now) | `z.codec(inSchema, outSchema, { decode, encode })`; `z.decode` / `z.encode`; docs give copy-paste codecs `isoDatetimeToDate`, `epochSecondsToDate`, `epochMillisToDate`, `stringToBigInt`, `json(schema)`, `utf8ToBytes` [doc: zod.dev/codecs; release v4.1.0]                | Codec as a pair of schemas plus two functions; validate both sides; our names can follow theirs. Optional adapter: accept a Zod codec as a Transformation.                                    |
| Effect Schema (effect 4.1.7)   | `Transformation<T, E>` with decode and encode getters; `decodeTo`, `encodeTo`, `link`; built-ins `dateFromString`, `dateTimeUtcFromString`, `dateTimeZonedFromString`, `durationFromMillis`, `bigintFromString`, `urlFromString`, BigDecimal, Base64 [doc: effect.website v4] | `flip()` and composition (chain codecs: string to number to Money). A good list of built-ins.                                                                                                 |
| io-ts 2.2.22                   | `new t.Type(name, is, validate, encode)`; `io-ts-types` has `DateFromISOString`, `BigIntFromString`, `NumberFromString`                                                                                                                                                       | `is` guard on the rich side. Library is in maintenance mode (unconfirmed).                                                                                                                    |
| class-transformer 0.5.1        | Decorators `@Type`, `@Transform` on classes; `plainToInstance`, `instanceToPlain`                                                                                                                                                                                             | Discriminator config `{ discriminator: { property, subTypes } }`, the same as polymorphic. Not active since 2022 (unconfirmed).                                                               |
| valibot 1.5.0                  | Pipes: `pipe(string(), isoTimestamp(), transform(...))`. One direction only                                                                                                                                                                                                   | Small tree-shaken modules. No two-way codec as a first-class idea (unconfirmed).                                                                                                              |
| typia 15.5.0                   | Compile-time code generation from TS types; `typia.json.assertParse`                                                                                                                                                                                                          | Not useful for runtime codecs; skip.                                                                                                                                                          |
| ts-json-schema-generator       | TS types to JSON Schema                                                                                                                                                                                                                                                       | JSON Schema `format` names (`date`, `date-time`, `time`, `duration`, `uuid`, `uri`, `email`, `ipv4`, `ipv6`) are a standard vocabulary for codec names.                                       |
| @tanstack (Query, Router)      | Query: `structuralSharing`, `select`; Router: `validateSearch`, custom search serializers                                                                                                                                                                                     | `select` is a read-only derivation; no codecs. Little to copy.                                                                                                                                |
| Apollo custom scalars          | `GraphQLScalarType({ serialize, parseValue, parseLiteral })` on the server; on the client, `apollo-link-scalars` or type policies `read`/`merge`                                                                                                                              | Two names for one direction; cache keeps raw values and `read` hydrates. That is the WarpDrive model.                                                                                         |
| graphql-scalars 2.0.1          | Ready scalars (list below)                                                                                                                                                                                                                                                    | Use the list as a catalog check.                                                                                                                                                              |
| Prisma                         | `Decimal` (decimal.js), `BigInt`, `DateTime`, `Json`, `Bytes`; client extensions with `result: { needs, compute }`                                                                                                                                                            | `needs` plus `compute` is the same as a WarpDrive derivation. Decimal by default for money columns.                                                                                           |
| Drizzle                        | `customType<{ data, driverData }>({ dataType, toDriver, fromDriver })`                                                                                                                                                                                                        | The two type parameters (`data`, `driverData`) and the `toDriver`/`fromDriver` names. Closest to our `Transformation<T, PT>`.                                                                 |
| Rails ActiveRecord             | `ActiveModel::Type::Value` with `cast`, `serialize`, `deserialize`, `changed_in_place?`; `attribute :price, MoneyType.new`; `composed_of`; `store_accessor` for JSON                                                                                                          | `changed_in_place?` solves dirty state for mutable values. Three-way split: user input (`cast`), DB (`deserialize`), and output (`serialize`). Gems: money-rails, `ice_nine` for deep freeze. |
| Django REST Framework          | `Field.to_representation` / `to_internal_value`; `DecimalField(max_digits, decimal_places, coerce_to_string)`, `DateTimeField(format)`, `DurationField`, `UUIDField(format)`, `JSONField`, `IPAddressField`, `ListField`, `DictField`, `HStoreField`                          | Options per field (`max_digits`, `format`, `coerce_to_string`) map to WarpDrive `options`. `coerce_to_string` is a good default for decimals.                                                 |

graphql-scalars 2.0.1 full list [src: tarball]: AccountNumber, BigInt, Byte, CountryCode, CountryName, Cuid, Cuid2, Currency, Date, DateTime, DateTimeISO, DeweyDecimal, DID, Duration, ISO8601Duration, EmailAddress, GeoJSON, GUID, Hexadecimal, HexColorCode, HSL, HSLA, IBAN, IP, IPv4, IPv6, IPCPatent, ISBN, JSON, JSONObject, JWT, Latitude, Longitude, LCCSubclass, LocalDate, LocalDateTime, LocalTime, LocalEndTime, Locale, Long, MAC, NegativeFloat, NegativeInt, NonEmptyString, NonNegativeFloat, NonNegativeInt, NonPositiveFloat, NonPositiveInt, ObjectID, PhoneNumber, Port, PositiveFloat, PositiveInt, PostalCode, RGB, RGBA, RoutingNumber, SafeInt, SemVer, SESSN, Time, Timestamp, TimeZone, ULID, UnsignedFloat, UnsignedInt, URL, USCurrency, UtcOffset, UUID, Void.

Main lessons:

1. Name each codec, and keep schema options JSON (all libraries above do this).
2. Make codecs composable (Effect, Zod).
3. Solve mutable values with immutability or a `changed_in_place?` check (Rails).
4. Make `serialize` total, and make `hydrate` forgiving (return `undefined` or keep raw on bad input). real-enums already does this.

---

## 3. Catalog of wire types

Columns: wire shape; JS libraries (npm name, version on 2026-12-01); notes on precision, timezone, immutability and equality.

### 3.1 Dates and times

| Type                  | Wire shape(s)                                                                         | Libraries                                                                                              | Notes                                                                                                                           |
| --------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| Date only             | `"2026-12-01"` (ISO 8601 / RFC 3339 full-date)                                        | `Temporal.PlainDate`; luxon `DateTime` (zone-less use); date-fns works on `Date`; dayjs; native `Date` | Never parse with `new Date("2026-12-01")`: it is UTC midnight and shows the day before in western zones. Use a plain-date type. |
| Time only             | `"14:30"`, `"14:30:00.000"`                                                           | `Temporal.PlainTime`; luxon `DateTime.fromISO` with only time (sets today)                             | No zone.                                                                                                                        |
| Local date-time       | `"2026-12-01T14:30:00"` (no offset)                                                   | `Temporal.PlainDateTime`; luxon `{ zone: 'local' }`                                                    | Ambiguous across DST.                                                                                                           |
| Date-time with offset | `"2026-12-01T14:30:00-05:00"`, `"...Z"` (RFC 3339)                                    | `Date`; luxon `DateTime` (`setZone: true` keeps offset); `Temporal.Instant` (drops offset)             | `Date` loses the offset. Keep the original offset if the UI shows it.                                                           |
| Zoned date-time       | `"2026-12-01T14:30:00-05:00[America/Toronto]"` (RFC 9557); or `{ at, zone }`          | `Temporal.ZonedDateTime`; luxon `DateTime.setZone`                                                     | RFC 9557 brackets are new; most backends send two fields.                                                                       |
| Instant               | ISO with `Z`                                                                          | `Temporal.Instant`; `Date`                                                                             | `Date` precision is ms; Temporal is ns.                                                                                         |
| Epoch seconds         | `1764547200`                                                                          | `Date(n*1000)`; luxon `fromSeconds`; `Temporal.Instant.fromEpochMilliseconds`                          | Unix APIs, JWT `exp`.                                                                                                           |
| Epoch ms              | `1764547200000`                                                                       | `Date`; luxon `fromMillis`                                                                             | JS default.                                                                                                                     |
| Epoch µs / ns         | number or string                                                                      | `Temporal.Instant.fromEpochNanoseconds(BigInt)`                                                        | Postgres µs, Go ns. Larger than 2^53 for ns: use string or BigInt.                                                              |
| Year-month, month-day | `"2026-12"`, `"--12-01"`                                                              | `Temporal.PlainYearMonth`, `Temporal.PlainMonthDay`                                                    | Credit card expiry, birthdays.                                                                                                  |
| Duration              | ISO 8601 `"PT1H30M"`, `"P1Y2M"`; seconds or ms number; Postgres interval `"01:30:00"` | `Temporal.Duration`; luxon `Duration`; dayjs duration plugin; date-fns `Duration` object               | Months and years have no fixed length; do not convert them to ms.                                                               |
| Interval              | ISO 8601 `"start/end"`, `"start/PT1H"`; `{ start, end }`                              | luxon `Interval`; date-fns `{ start, end }`                                                            | Half-open `[start, end)` is the normal rule; say it in docs.                                                                    |

Libraries:

- **Temporal**: TC39 Stage 4, approved at the March 2026 meeting; listed in finished proposals with publication year 2027 [doc: tc39/proposals finished-proposals.md]. Types: `Instant`, `ZonedDateTime`, `PlainDateTime`, `PlainDate`, `PlainTime`, `PlainYearMonth`, `PlainMonthDay`, `Duration`, `Now`. Browsers: Firefox 139+ (May 2025), Chrome 144+ (January 2026); Safari stable not shipped as of the caniuse snapshot (Safari state **unconfirmed**) [doc: web.dev, caniuse]. Polyfills: `temporal-polyfill` 1.0.9 (small), `@js-temporal/polyfill` 0.5.1 (reference). All Temporal objects are immutable and have `.equals()` and `compare()`. Temporal objects do not survive `structuredClone`; keep the raw string in the cache.
- **luxon** 3.7.2: immutable `DateTime`, `Duration`, `Interval`; uses `Intl` for zones. `.equals()` compares zone and locale too, so use `+a === +b` for instant equality.
- **date-fns** 4.4.0: functions on native `Date`; v4 adds `@date-fns/tz` `TZDate`. `Date` is mutable; freeze it or copy on read.
- **dayjs** 1.11.23: small, immutable wrapper, zones through a plugin.
- **moment** 2.31.0: mutable, in maintenance mode, large. Support only for migration (unconfirmed that anyone still asks for it).

### 3.2 Money

| Wire shape                                          | Example                                                                                    | Notes                                                                                                                         |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Minor units integer plus currency                   | `{ "amount": 1999, "currency": "USD" }` (Stripe)                                           | Most common. Scale comes from ISO 4217 (JPY 0, USD 2, KWD 3).                                                                 |
| Decimal string plus currency                        | `{ "amount": "19.99", "currency": "USD" }` (PayPal, many REST APIs)                        | Safe; needs a decimal parser.                                                                                                 |
| Number plus currency                                | `{ "amount": 19.99, "currency": "USD" }`                                                   | Float risk; accept on read, do not emit by default.                                                                           |
| dinero v2 snapshot                                  | `{ "amount": 1999, "currency": { "code": "USD", "base": 10, "exponent": 2 }, "scale": 2 }` | Exact round trip; large.                                                                                                      |
| Minor units with explicit scale                     | `{ "amount": 19990, "currency": "USD", "scale": 3 }`                                       | For sub-cent prices (fuel, unit prices).                                                                                      |
| Bare amount, currency from options or another field | `1999`                                                                                     | Use `options.currency` or `options.currencyField`. A currency from another field makes it a derivation, not a transformation. |
| Money string                                        | `"USD 19.99"`, `"19.99 USD"`                                                               | Rare; parse on read only.                                                                                                     |

Libraries:

- **dinero.js v2** 2.0.2, stable since 2026-03-02 [npm]. Functional, immutable. `dinero({ amount, currency, scale })`, `toSnapshot`, `toDecimal`, `toUnits`, `equal`, `compare`, `allocate`, `convert`, rounding modes; currencies from `dinero.js` (`USD`, …) and a `dinero.js/bigint` entry for BigInt amounts [src: tarball]. `DineroSnapshot = { amount, currency: { code, base, exponent }, scale }`. `@dinero.js/core` 2.0.0-alpha.1 is an old prerelease name; do not depend on it.
- **dinero.js v1** 1.9.1 (2021): object API `Dinero({ amount, currency, precision })`, `toObject()`, `toJSON()`. Uses Number. Support as an optional legacy adapter only.
- **currency.js** 2.0.4: small, immutable, Number-based with fixed precision; no currency code. Good for display math; not for multi-currency.
- **big.js-based money**: no standard package; apps hold `{ amount: Big, currency }`.
- **ts-money** 0.4.8: Martin Fowler Money pattern; old (unconfirmed activity).
- Equality: compare currency and amount at a normalized scale (dinero `equal` normalizes scale).

### 3.3 Decimals and big numbers

| Type               | Wire                                                                                | Libraries                                                                                                  | Notes                                                                                                                                                             |
| ------------------ | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Decimal            | `"123.4500"` string (Postgres `numeric`, Java `BigDecimal`, DRF `coerce_to_string`) | `decimal.js` 10.6.0 (full, used by Prisma), `big.js` 7.0.1 (small), `bignumber.js` 11.1.5 (bases, formats) | All three are immutable. Equality: `.eq()`. Trailing zeros: keep scale if the server needs it; option `scale`. TC39 Decimal proposal is at Stage 1 (unconfirmed). |
| Big integer        | `"9007199254740993"` string, or number (unsafe above 2^53)                          | native `BigInt`                                                                                            | `JSON.stringify` throws on BigInt; raw must be string. `structuredClone` supports BigInt but JSON does not.                                                       |
| Number with scale  | `{ "value": 12345, "scale": 2 }` or integer plus fixed scale in options             | any decimal lib                                                                                            | Same as money without currency.                                                                                                                                   |
| Number from string | `"42"`                                                                              | `Number`                                                                                                   | Many APIs (Rails JSON:API) send numbers as strings.                                                                                                               |
| Special floats     | `"NaN"`, `"Infinity"`, `null`                                                       | `Number`                                                                                                   | JSON has no `NaN`; agree on a token.                                                                                                                              |

### 3.4 Percentages, ratios, rates

- Wire: fraction `0.075`, percent `7.5`, basis points `750`, or decimal string `"0.0750"`.
- No common library. A codec with `options.unit: 'fraction' | 'percent' | 'bps'` and a decimal backing value is enough.
- Ratios: `"16:9"` or `{ num, den }`. No common library; `fraction.js` (unconfirmed version) gives exact fractions.
- Tax rates: decimal string plus jurisdiction code, often `{ rate: "0.13", code: "ON-HST", inclusive: false }`. Treat as a schema-object with a decimal field, not as one codec.

### 3.5 Units of measure

- Wire: `{ "value": 12.5, "unit": "kg" }`; string `"12.5 kg"`; bare number with unit in options; UCUM codes in health data (`"mg/dL"`).
- Libraries: `js-quantities` 1.8.0 (`Qty('12.5 kg')`, immutable, conversions), `convert-units` 2.3.4 (fluent conversion, no value object), `mathjs` 15.3.0 `unit()` (large, about 170 kB min+gz, unconfirmed size).
- Notes: float error on conversion; keep the server unit, convert only for display.

### 3.6 Identifiers

| Type            | Wire                                               | Libraries                                   | Notes                                                                                                      |
| --------------- | -------------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| UUID            | 36-char string; sometimes no hyphens or uppercase  | `uuid` 14.0.3 (`validate`, `version`, `v7`) | Normalize to lower case for equality. v7 has a time part. A string brand is enough; a class is not needed. |
| ULID            | 26-char Crockford base32                           | `ulid` 3.0.2 (`decodeTime`)                 | Sortable; timestamp extractable.                                                                           |
| KSUID           | 27-char base62                                     | `ksuid` (unconfirmed version)               | Timestamp plus random.                                                                                     |
| nanoid          | 21-char URL-safe                                   | `nanoid` 6.0.2                              | No structure; brand only.                                                                                  |
| Snowflake       | 64-bit integer as string (`"1234567890123456789"`) | BigInt; `@sapphire/snowflake` (unconfirmed) | Must be string on the wire (above 2^53). Timestamp extractable with an epoch option.                       |
| CUID2, ObjectID | strings                                            | `@paralleldrive/cuid2`, `bson`              | Brands only.                                                                                               |

### 3.7 Contact and web values

| Type            | Wire                                                                                 | Libraries                                                                                                   | Notes                                                                                                                |
| --------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| URL / URI       | string                                                                               | native `URL` (WHATWG)                                                                                       | `URL` is mutable; freeze or copy. Relative URLs need a base (option). `URL.canParse`. Equality on `.href`.           |
| Email           | string                                                                               | none needed; `email-addresses` for RFC 5322 parsing (unconfirmed)                                           | Lower-case the domain only; the local part is case-sensitive in theory.                                              |
| Phone           | E.164 string `"+14165551234"`                                                        | `libphonenumber-js` 1.13.17 (`parsePhoneNumber`, `.format('INTERNATIONAL')`, metadata sizes min/max/mobile) | Store E.164; format on read. Metadata is 80–145 kB (unconfirmed). Needs default country option for national numbers. |
| Postal address  | object `{ line1, line2, city, region, postalCode, country }`; Google `PostalAddress` | `i18n-postal-address`, `@fragaria/address-formatter` (unconfirmed)                                          | Use a schema-object, not a codec. Formatting differs by country.                                                     |
| IBAN, BIC, card | strings                                                                              | `ibantools` (unconfirmed)                                                                                   | Validation only; brands.                                                                                             |

### 3.8 Codes and locale

| Type        | Wire                                        | Libraries                                                                                                               | Notes                                                                                                 |
| ----------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Country     | ISO 3166-1 alpha-2 `"CA"`, alpha-3, numeric | `i18n-iso-countries` 7.14.0, `iso-3166-1` 2.1.1; `Intl.DisplayNames({ type: 'region' })`                                | Looks like an enum; can reuse real-enums.                                                             |
| Subdivision | ISO 3166-2 `"CA-ON"`                        | `iso-3166-2` (unconfirmed)                                                                                              |                                                                                                       |
| Currency    | ISO 4217 `"USD"`                            | `currency-codes` 2.2.0; dinero currencies; `Intl.NumberFormat`; `Intl.supportedValuesOf('currency')`                    | Needed for money scale.                                                                               |
| Language    | ISO 639-1 `"en"`, 639-3                     | `Intl.DisplayNames({ type: 'language' })`                                                                               |                                                                                                       |
| Locale      | BCP 47 `"en-CA"`, `"zh-Hant-TW"`            | native `Intl.Locale`; `bcp-47` 3.0.0; `@formatjs/intl-localematcher` 0.10.3                                             | `Intl.Locale` is immutable; canonicalize with `Intl.getCanonicalLocales`.                             |
| Timezone ID | IANA `"America/Toronto"`                    | `Intl.supportedValuesOf('timeZone')`; luxon `IANAZone`; `Temporal.TimeZone` was removed from the proposal (unconfirmed) | Validate with `Intl.DateTimeFormat(undefined, { timeZone })` in a try. Links like `US/Eastern` alias. |
| UTC offset  | `"-05:00"`, minutes `-300`                  | luxon `FixedOffsetZone`                                                                                                 | Not a zone.                                                                                           |

### 3.9 Geo

| Type       | Wire                                                                                       | Libraries                                                        | Notes                                            |
| ---------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- | ------------------------------------------------ |
| Lat/lng    | `{ lat, lng }`, `{ latitude, longitude }`, `[lng, lat]` (GeoJSON order!), `"43.65,-79.38"` | none needed; `@turf/helpers` 7.4.0                               | Order mistakes are the main bug. Option `order`. |
| GeoJSON    | RFC 7946 object                                                                            | `@types/geojson` 7946.0.16; `@turf/*`                            | Already JSON; use `object` kind or a schema.     |
| WKT / WKB  | `"POINT(-79.38 43.65)"`; hex WKB (PostGIS)                                                 | `wkx` 0.5.0, `wellknown`, `terraformer-wkt-parser` (unconfirmed) | Convert to GeoJSON on read.                      |
| Geohash    | base32 string                                                                              | `ngeohash` 0.6.4                                                 |                                                  |
| H3         | 15-char hex string or BigInt                                                               | `h3-js` 4.5.0 (WASM, large)                                      | Heavy peer dependency.                           |
| Plus codes | `"87M2C9HH+..."`                                                                           | `open-location-code` (unconfirmed)                               |                                                  |

### 3.10 Colors

- Wire: hex `"#1e90ff"` / `"#1e90ff80"`, `"rgb(30 144 255)"`, `{ r, g, b, a }`, `"oklch(0.65 0.18 250)"`, HSL.
- Libraries: `culori` 4.0.2 (all CSS Color 4 spaces incl. OKLCH, functional, plain objects), `colord` 2.14.1 (small, immutable, plugins), `chroma-js` 3.3.0 (scales).
- Notes: keep the server format on serialize (option `format`); equality after normalizing to one space with a tolerance.

### 3.11 Software and network

| Type            | Wire                                                | Libraries                                                                          | Notes                                                                     |
| --------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| SemVer          | `"1.2.3-beta.1"`                                    | `semver` 7.8.6 (`SemVer` class, mutable via `inc`)                                 | Compare with `semver.compare`, not `===`.                                 |
| IP address      | `"192.168.0.1"`, `"::1"`                            | `ipaddr.js` 2.5.0                                                                  | Normalize IPv6 (`toNormalizedString`) for equality.                       |
| CIDR            | `"10.0.0.0/8"`                                      | `ipaddr.js` `parseCIDR`; `ip-cidr` (unconfirmed)                                   | Tuple `[addr, prefix]`.                                                   |
| MAC             | `"00:1a:2b:..."`                                    | none                                                                               | Normalize case and separators.                                            |
| MIME type       | `"text/html; charset=utf-8"`                        | native `MIMEType` in Node only; `whatwg-mimetype`; `mime` 4.1.2 (extension lookup) | Parameters are case-insensitive keys.                                     |
| Hash / checksum | hex or base64 string, SRI `"sha384-..."`, multihash | Web Crypto                                                                         | Brand plus algorithm option; compare in constant time only on the server. |
| JWT             | `"xxx.yyy.zzz"`                                     | `jose`, `jwt-decode`                                                               | Read-only decode for display; never verify on client.                     |

### 3.12 Binary and files

- Base64 / base64url strings, hex strings → `Uint8Array`. Native: `Uint8Array.fromBase64` / `.toBase64()` and `fromHex` (TC39 Stage 4, shipped in Firefox 133, Safari 18.2, Chrome 140 — unconfirmed versions). Fallback: `base64-js`.
- `Uint8Array` survives `structuredClone` but not JSON. Keep raw as string in the cache.
- Blob refs: `{ id, filename, contentType, byteSize, checksum, url }` (Rails ActiveStorage), `{ key, bucket, etag }` (S3), signed URL plus expiry. Use a schema-object, plus a URL codec for `url`. Expiry makes it time-dependent; do not hydrate into a `Blob`.
- Data URL `"data:image/png;base64,..."`: parse with `fetch(dataUrl)` (async, so not a codec) or a small parser.

### 3.13 Schedules

| Type            | Wire                                                              | Libraries                                                                                | Notes                                                                                              |
| --------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Recurrence rule | RFC 5545 `"FREQ=WEEKLY;BYDAY=MO,WE"`, with `DTSTART` lines        | `rrule` 2.8.1 (`RRule.fromString`, `toString`, `toText`); `rrule-temporal` (unconfirmed) | rrule uses `Date` in UTC with "floating" tricks; timezone bugs are known (unconfirmed). Heavy-ish. |
| Cron            | `"0 9 * * 1-5"`, 6-field with seconds, Quartz                     | `cron-parser` 5.10.7, `croner` 11.0.1, `cronstrue` (human text)                          | Dialects differ; option `dialect`.                                                                 |
| Opening hours   | OSM `"Mo-Fr 09:00-17:00"`; schema.org `OpeningHoursSpecification` | `opening_hours` (unconfirmed)                                                            | Niche.                                                                                             |

### 3.14 Ranges

- Numeric: `{ min, max }`, `[min, max]`, `"1..10"`.
- Date ranges: ISO interval `"a/b"`, `{ start, end }`.
- Postgres range literal: `"[2026-01-01,2026-02-01)"`, `"empty"`, open bounds `"(,5]"` → `postgres-range` 1.1.4 (`parse`, `serialize`, `Range` with `isBounded`, `hasMask`).
- Money ranges / price tiers: `{ min: Money, max: Money }`, or tiers `[{ upTo: 100, unitAmount: 500 }, { upTo: null, ... }]` (Stripe). Use a schema-array of objects with a money codec on each amount field. A tier list is not a single codec.
- Notes: always carry bound inclusiveness. Provide a generic `range` codec parametrized by an inner codec name (`options.of: 'date'`).

### 3.15 Collections

- **Set**: wire array → `Set`. `Set` is mutable and not JSON; changes do not dirty the record unless the setter runs. Prefer `ReadonlySet` or a frozen wrapper. Option `of` for the item codec.
- **Map / record**: object `{ k: v }` or entries `[[k, v]]` → `Map`. Same caveats.
- **Tuple**: fixed array `[lat, lng]`, `[x, y, z]`. `array` kind with per-position codecs is not supported; use a `field` codec with `options.items: [...]`.
- **Ordered set / sorted list**: array with uniqueness rule.

### 3.16 Text and documents

| Type                     | Wire                                   | Libraries                                                 | Notes                                                                                    |
| ------------------------ | -------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Regex                    | `"^a.+$"` plus flags, or `"/a.+/i"`    | native `RegExp`                                           | ReDoS risk on user patterns; `RegExp` has `lastIndex` state. Low value.                  |
| JSON Pointer             | `"/a/b/0"` (RFC 6901)                  | `json-pointer` 0.6.2                                      | Escape `~0`, `~1`.                                                                       |
| JSON Patch               | array of ops (RFC 6902)                | `fast-json-patch` 3.1.2                                   | Already JSON; validation only.                                                           |
| JSON Merge Patch         | object (RFC 7396)                      | `json-merge-patch` (unconfirmed)                          |                                                                                          |
| ProseMirror / Tiptap doc | JSON `{ type: 'doc', content: [...] }` | `prosemirror-model` 1.25.13 `Node.fromJSON(schema, json)` | Needs the editor schema; hydrate only inside the editor. Keep as `object` in the record. |
| Lexical                  | `SerializedEditorState` JSON           | `lexical` 0.53.0                                          | Same as above.                                                                           |
| Slate                    | array of nodes                         | `slate` 0.147.7                                           | Already plain JSON.                                                                      |
| Portable Text            | array of blocks                        | `@portabletext/types` 4.0.3                               | Already plain JSON.                                                                      |
| Markdown / HTML          | string                                 | `marked`, `micromark`, DOMPurify                          | Rendering is a derivation, not a codec. Sanitize on render.                              |

### 3.17 Other common shapes

- **I18n translated strings**: `{ "en": "Hello", "fr": "Bonjour" }` (Mobility, Spatie translatable, Contentful). Hydrate into an object with `.for(locale)` and fallback chain. Locale comes from a service; pass it through a derivation, not the transformation, because transformations get only `record` and `options`.
- **Versioned values**: `{ value, version }` or ETag fields; optimistic locking. Use a schema-object.
- **Encrypted values**: ciphertext string (JWE compact, base64 envelope). Decryption is async (Web Crypto), so it cannot be a Transformation. Leave out.
- **Booleans as strings or numbers**: `"true"`, `"1"`, `"Y"`, `1`. Very common with legacy APIs. Cheap codec.
- **Nullable markers / sentinel values**: `""` for null, `0` for "not set", `"1970-01-01"` for null date. Option `emptyAs: null`.
- **Trimmed / normalized strings**: case-folding, Unicode NFC. Simple codec.
- **Enum-like codes**: covered by `@real-enums/warp-drive`. The new library must not duplicate it; it can re-export or document it.
- **Bit flags / permission sets**: integer bitmask → `Set` of names. Medium value.
- **Version vectors / Lamport clocks**: niche; skip.
- **Signed URLs with expiry**: schema-object plus URL and instant codecs.
- **Measurement with uncertainty, ranges of quantities**: niche.
- **Color palettes, gradients**: arrays of colors; array kind with the color codec.
- **Byte sizes**: `1048576` or `"1 MiB"` → number with formatting; `bytes` / `pretty-bytes`. Effect has `ByteSize` (unstable) [doc].
- **Ordinal / position strings**: fractional index `"a0V"` (`fractional-indexing`, unconfirmed). Already strings; brand only.

---

## 4. Recommendation

### 4.1 Architecture

1. **Two doors, like real-enums.**
   - The root entry exports SchemaRecord Transformations (`[Type]: name`), plus a `codecs({...})` registry helper.
   - The `/legacy` entry exports `@attr` transforms. It imports nothing from WarpDrive at runtime (types only). An `app-js` entry gives `transform:<name>` to Ember apps.
2. **One pure codec core** (`{ name, hydrate(raw, options), serialize(value, options), isValue?(v), equals?(a, b) }`) with no WarpDrive import. The two doors are thin adapters.
3. **Memoize in the adapter.** Use a `WeakMap<record, Map<fieldKey, { raw, value }>>` and reuse the value when the raw value is unchanged (`===`, or `JSON.stringify` for object raws). This fixes the new-instance-on-each-read problem from 0.3.
4. **Return immutable values only.** Freeze `Date`, `URL`, `Set` and `Map` wrappers, or use immutable libraries (Temporal, luxon, dinero, decimal.js). Document that in-place mutation does not dirty the record.
5. **`kind: 'field'` for every codec**, also for object-shaped raws like money. Document that `kind: 'object'` strips prototypes. Register each codec also as `array:<name>` so `withArrayDefaults('x', '<name>')` works.
6. **Nested structures: build on `@warp-drive/legacy/model-fragments`, and add:**
   - Per-fragment `hasDirtyAttributes` that compares the sub-path of local and remote values, not only the top-level key.
   - `changedAttributes()` with nested paths.
   - A safe nested write that works when no remote value exists, and that does not lose sibling edits (see 0.5). Report this upstream first; a fix in WarpDrive is better than a workaround.
   - `defaultValue` as an object or function for `schema-object`.
   - A Polaris-mode version of the same API (no Ember extensions), that uses `checkout`.
   - A `createFragment(store, type, props)` helper.
   - Schema helpers for polymorphic fields with a type map in `options`.
7. **Forgiving hydrate, strict serialize.** Bad wire data gives `undefined` (or keeps raw, by option). Do not fail the whole response, same as real-enums.

### 4.2 First release (ranked, about 14 codecs, no heavy peers)

1. `date` (date-only → `Temporal.PlainDate` when present, else a frozen UTC `Date`; option `as`).
2. `datetime` / `instant` (RFC 3339 → `Date` or `Temporal.Instant`; options `as`, `keepOffset`).
3. `epoch` (seconds or ms → `Date`; option `unit`).
4. `duration` (ISO 8601 or number → `Temporal.Duration` or ms number).
5. `decimal` (string → a small built-in immutable `Decimal` wrapper over a string, or a pluggable factory; option `scale`). BigInt-backed, no peer.
6. `bigint` (string → `BigInt`).
7. `money-minor` and `money-decimal` built on a tiny internal `Money` value (`{ amount: bigint, currency, scale }`), with the ISO 4217 exponent table. This gives money without dinero.
8. `percent` (`fraction` | `percent` | `bps`).
9. `boolean-ish` (`"true"`, `"1"`, `"Y"`, numbers).
10. `number-string` (string ↔ number, with `NaN` / `Infinity` tokens).
11. `url` (frozen `URL`, option `base`).
12. `set` and `map` (frozen; option `of` for the item codec).
13. `range` (option `of`; supports `{ start, end }`, ISO `a/b`, and the Postgres literal).
14. `latlng` (option `order`, shapes object, tuple and string).
15. `i18n-text` (locale map with fallback chain; locale passed in at call time).

Also ship the composition helpers: `pipe(codecA, codecB)`, `nullable`, `arrayOf`, and an adapter that turns a Zod 4 codec into a Transformation (optional peer, no runtime import).

### 4.3 Optional sub-path packages (heavy or opinionated peers)

| Sub-path              | Peer                                                       | Why separate                                                                                                                                                                                          |
| --------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/temporal`           | `temporal-polyfill` (only for Safari, optional)            | Native in Firefox and Chrome; polyfill only where needed. Full set: `PlainDate`, `PlainTime`, `PlainDateTime`, `ZonedDateTime` (RFC 9557 or `{ at, zone }`), `Instant`, `Duration`, `PlainYearMonth`. |
| `/luxon`              | `luxon`                                                    | Popular in Ember apps; `DateTime`, `Duration`, `Interval`.                                                                                                                                            |
| `/dinero`             | `dinero.js` ^2                                             | v2 snapshot, minor units, decimal string. v1 adapter at `/dinero-v1` only if asked.                                                                                                                   |
| `/decimal`            | `decimal.js`, `big.js` or `bignumber.js` (pick by factory) | Users already have one.                                                                                                                                                                               |
| `/date-fns`, `/dayjs` | those                                                      | Low cost; ship if asked.                                                                                                                                                                              |
| `/phone`              | `libphonenumber-js`                                        | Metadata is large.                                                                                                                                                                                    |
| `/quantity`           | `js-quantities`                                            | Units.                                                                                                                                                                                                |
| `/color`              | `culori` (or `colord`)                                     | Color spaces.                                                                                                                                                                                         |
| `/semver`             | `semver`                                                   | Small, but few apps need it.                                                                                                                                                                          |
| `/ip`                 | `ipaddr.js`                                                | IP and CIDR.                                                                                                                                                                                          |
| `/rrule`              | `rrule`                                                    | Recurrence.                                                                                                                                                                                           |
| `/cron`               | `croner` or `cron-parser`                                  | Next-run math.                                                                                                                                                                                        |
| `/geo`                | `wkx`, `ngeohash`, `h3-js` (one sub-path each; h3 is WASM) | Heavy.                                                                                                                                                                                                |

### 4.4 Leave out

- Encrypted values (async; not possible in a Transformation).
- Rich text documents (ProseMirror, Lexical, Slate, Portable Text): need the editor schema; keep as `object`.
- Markdown or HTML rendering (a derivation, with sanitizing).
- Regex from the wire (security risk, low value).
- JSON Patch / JSON Pointer (already JSON; no rich type).
- Postal address formatting (a schema-object; formatting is a UI concern).
- moment (maintenance mode), typia, class-transformer, transit (no fit).
- Enums: point to `@real-enums/warp-drive`.
- Pure ID brands (UUID, ULID, nanoid, Snowflake): a type brand only; maybe a `snowflake` codec to `BigInt` later.
- mathjs units (too large; `js-quantities` covers it).

---

## Sources

- Installed packages: `@warp-drive/core` 5.9.1 (`dist/fields-*.d.ts`, `dist/concepts-*.d.ts`, `dist/internal-*.d.ts`, `dist/src-*.js`), `@warp-drive/json-api` 5.9.1 (`dist/index.js`), `@warp-drive/legacy` 5.9.1 (`dist/model-fragments.d.ts`, `dist/model-fragments-*.js`).
- Sibling: `/Users/joegaudet/dev/real-enums/packages/warp-drive/src/{codec,index,legacy}.ts`, `README.md`.
- WarpDrive guides: https://github.com/warp-drive-data/warp-drive/tree/main/guides/the-manual/schemas
- WarpDrive PRs and issues: #10121, #10455, #10439, #10623 at https://github.com/warp-drive-data/warp-drive
- SchemaService API: https://emberjs.github.io/data/api/@warp-drive/core/reactive/classes/SchemaService
- Schema service RFC: https://rfcs.emberjs.com/id/1027-ember-data-schema-service
- model-fragments: npm tarball 9.0.2, https://github.com/adopted-ember-addons/ember-data-model-fragments (CHANGELOG, README)
- Mainmatter blog on WarpDrive migration: https://mainmatter.com/blog/2026/04/30/from-ember-data-to-warp-drive-2/
- Zod codecs: https://zod.dev/codecs ; release v4.1.0 at https://github.com/colinhacks/zod/releases
- Effect v4 SchemaTransformation: https://effect.website/docs/v4/api/effect/SchemaTransformation
- Temporal: https://github.com/tc39/proposals/blob/main/finished-proposals.md ; https://caniuse.com/temporal ; https://web.dev/blog/web-platform-01-2026
- graphql-scalars and dinero.js: npm tarballs (2.0.1 and 2.0.2).
- All other library versions: `npm view <name> version` on 2026-12-01.
