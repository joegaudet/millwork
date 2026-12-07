---
name: millwork
description: Turn wire data into real values and shapes with Millwork (@millwork-ts/*) codecs, Shape and Value classes and WarpDrive fields. Use when a model or a request reads money, dates, decimals, URLs, phone numbers, colors or nested objects, or when you write a codec.
---

# Millwork

Millwork turns rough wire data into real objects. A **value** (`Money`, a date, `LatLng`) is
immutable and compares by value. A **shape** is a nested object that you edit in place. It tracks
its changes by path and can roll back.

Guide: https://ember-workbench.dev/millwork/guide/

## Rules

- Do not keep money, dates or decimals as raw strings or numbers in app code. Use a Millwork
  codec.
- For a closed list of strings, such as an order status, use Real Enums, not a string union.
- When the app has an API contract (OpenAPI, JSON:API or GraphQL), generate the code with the
  `millwork-codegen` skill. Do not write the schemas by hand.

## Codecs

```ts
import { money, onInvalid } from '@millwork-ts/core'

const total = money.hydrate({ amount: '19.99', currency: 'USD' }, { wire: 'decimal' })
total?.toDecimalString() // "19.99"
money.serialize(total, { wire: 'minor' }) // { amount: 1999, currency: 'USD' }

onInvalid(({ codec, raw, error }) => console.error(codec, raw, error))
```

- `hydrate` does not throw. Bad wire data gives `undefined` and a report to `onInvalid`.
- `serialize` is strict. A value of the wrong type throws a `TypeError`.
- Core codecs: `money`, `decimal`, `percent`, `url`, `email`, `uuid`, `latlng`, `country`,
  `currency-code`, `locale`, `time-zone` and more. `arrayOf`, `nullable`, `setOf`, `mapOf` and
  `rangeOf` make a codec from a codec.
- Core has no date type. Add one date package: `@millwork-ts/temporal`, `luxon`, `date-fns` or
  `dayjs`. Other packages: `dinero`, `decimal`, `phone`, `color`, `quantity`, `semver`, `ip`,
  `rrule`, `cron`, `geo`.
- Write a new codec with `defineCodec`, then `registerCodecs({ name })`. Do not write the
  `Codec` object by hand.

## Shapes and values

```ts
import { Shape, Value, field, type Money } from '@millwork-ts/core'

export class Address extends Shape {
  static override type = 'address'
  @field accessor city!: string
}

export class Price extends Value {
  static override type = 'price'
  @field('money', { wire: 'decimal' }) accessor amount!: Money
}
```

- Each class has a unique static `type`.
- In Ember (legacy decorators), write `@field declare city: string`.
- A shape has `isDirty`, `changes()` and `rollback(paths)`. A value is immutable:
  `price.with({ label: 'Sale' })` gives a copy.

## WarpDrive and ember-data

```ts
import { registerCodecs, shapeField, transformations, valueField } from '@millwork-ts/warp-drive'
import { withDefaults } from '@warp-drive/core/reactive'

export const InvoiceSchema = withDefaults({
  type: 'invoice',
  fields: [valueField('total', 'money', { wire: 'decimal' }), shapeField('billTo', Address)],
})
```

- Register the codecs of other packages before you call `transformations()`, and give
  `transformations()` to the store.
- Use `valueField`, `valueArrayField`, `shapeField` and `shapeArrayField`. Do not use
  `kind: 'object'` or `schema-object` for a Millwork field.
- For a Polaris record, use `checkout` from `@millwork-ts/warp-drive`, not from WarpDrive.

## Tests

Pure codec tests can use Vitest `expect`. Component and acceptance tests use a Harnessed
harness and `@harnessed-ts/should` matchers (`await h.total.should.equal('$19.99')`), not raw
`find` or `assert.dom`.
