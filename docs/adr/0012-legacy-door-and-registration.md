# 0012: The legacy door, and codec registration by name

## Status

Accepted (M2). This answers open question 3 of the plan.

## Decision

- Codecs are registered by name. Schema options must stay JSON, so a field names its codec.
  `registerCodecs({ datetime })` adds an adapter codec to the core name registry. Then
  `transformations()` (the SchemaRecord door), `@field('datetime')` (shapes) and
  `registerTransforms(owner, { datetime })` (the `@attr` door) find it.
- `@millwork-ts/warp-drive/legacy` gives one transform for each core codec (`transforms`) and a
  factory (`codecTransform(codec)`). Each core codec has an `app/transforms/<name>.js` file, so
  `@attr('money', { wire: 'decimal' })` needs no file in the app. A test checks that the
  `app-js` map names each codec in `codecs`.
- `@attr<MoneyTransform>('money', { wire: 'cents' })` is a type error. The ember-data attr
  types accept one JSON type for each transform, so a codec with more than one raw form gets
  the object type there.
- The class form of a legacy-mode schema is in the legacy entry: `@shape(Address)`,
  `@shapeArray(LineItem, { key })` and `@value('money', options)` on a class, then
  `withDefaults(modelSchema('order', Order))`. The app passes the result to the `withDefaults`
  of `@warp-drive/legacy`. The legacy entry does not import it, so it loads no WarpDrive code.
- ember-data runs an `@attr` transform only in a serializer. `store.push` does not run it, so a
  pushed `Model` record shows the raw value (spike S4). The `CodecTransform` docs say this.

## Consequences

- A `Model` with a shape moves to a `withDefaults` schema (ADR 0003). The Ember example app
  uses the class form on a legacy-mode store.
- An adapter codec on the `@attr` door needs `registerTransforms` in an instance initializer.

## Evidence

- `packages/warp-drive/tests/legacy.test.ts`, `packages/warp-drive/tests/legacy-types.test.ts`
