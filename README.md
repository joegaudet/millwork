# Millwork

Shapes, values and wire codecs for WarpDrive and ember-data.

Millwork takes rough wire data and makes finished parts: money, dates, decimals, phone
numbers, colors and nested data, as real objects that compare by value.

- A **value** is immutable. `Money`, a date and `LatLng` are values. To change one, set a new
  one.
- A **shape** is a nested object that you edit in place. It tracks its changes by path and can
  roll back.

The difference is the same as the difference between an entity and a value object. See
[Entity vs Value Object](https://enterprisecraftsmanship.com/posts/entity-vs-value-object-the-ultimate-list-of-differences/).

**Docs:** [ember-workbench.dev/millwork](https://ember-workbench.dev/millwork/) ·
[Guide](https://ember-workbench.dev/millwork/guide/) · [Codegen](https://ember-workbench.dev/millwork/codegen/) ·
[API](https://ember-workbench.dev/millwork/api/) ·
[llms.txt](https://ember-workbench.dev/millwork/llms.txt)

## Example

The server sends `{ "total": { "amount": "19.99", "currency": "USD" } }`. The record gives a
`Money`:

```ts
import { shapeField, valueField } from '@millwork-ts/warp-drive'
import { withDefaults } from '@warp-drive/core/reactive'

export const InvoiceSchema = withDefaults({
  type: 'invoice',
  fields: [valueField('total', 'money', { wire: 'decimal' }), shapeField('billTo', Address)],
})

invoice.total.toDecimalString() // "19.99"
invoice.total === invoice.total // true
```

## Generate from a contract

`millwork-codegen` reads one OpenAPI, JSON:API or GraphQL contract. It writes the WarpDrive
schemas, the Millwork shapes and values, the [real-enums](https://ember-workbench.dev/real-enums/)
classes, the [Formwright](https://ember-workbench.dev/ember-formwright/) validators and the
[harnessed](https://ember-workbench.dev/harnessed/) mocks. See the
[codegen guide](https://ember-workbench.dev/millwork/codegen/) and
[`@millwork-ts/codegen`](packages/codegen).

```bash
npx millwork-codegen          # write app/generated
npx millwork-codegen --check  # in CI: fail when a file differs from the contract
```

## Copy the source

Install a codec package from npm, or copy its source into your app and own it, as with
shadcn/ui. The copy uses `@millwork-ts/core` from npm. `add` again updates a copy that you did
not change. See [`@millwork-ts/cli`](packages/cli) and the
[guide](https://ember-workbench.dev/millwork/guide/#copy).

```bash
npx @millwork-ts/cli add luxon  # write app/millwork/luxon, install @millwork-ts/core and luxon
npx @millwork-ts/cli list       # the codec packages that you can copy
```

## Packages

| Package                                          | Peer library                             | Codecs                                                                        |
| ------------------------------------------------ | ---------------------------------------- | ----------------------------------------------------------------------------- |
| [`@millwork-ts/core`](packages/core)             | none                                     | `money`, `decimal`, `latlng`, `url`, `uuid` and more; shapes and values       |
| [`@millwork-ts/warp-drive`](packages/warp-drive) | `@warp-drive/core` 5.8 or later          | Transformations, schema fields, `checkout`, `@attr` transforms                |
| [`@millwork-ts/codegen`](packages/codegen)       | none (a dev tool)                        | the `millwork-codegen` CLI: contract to code                                  |
| [`@millwork-ts/contract`](packages/contract)     | none                                     | run-time helpers for generated code                                           |
| [`@millwork-ts/cli`](packages/cli)               | none (a dev tool)                        | the `millwork` CLI: copy the source of a codec package into your app          |
| [`@millwork-ts/temporal`](packages/temporal)     | `temporal-polyfill` (optional)           | `date`, `time`, `datetime`, `zoned-datetime`, `duration`, `interval` and more |
| [`@millwork-ts/luxon`](packages/luxon)           | `luxon`                                  | the same date codecs                                                          |
| [`@millwork-ts/date-fns`](packages/date-fns)     | `date-fns`, `@date-fns/tz`               | `date`, `datetime`, `epoch`, `duration`, `interval`, `zoned-datetime`         |
| [`@millwork-ts/dayjs`](packages/dayjs)           | `dayjs`                                  | the date codecs, except `interval`                                            |
| [`@millwork-ts/dinero`](packages/dinero)         | `dinero.js` v2                           | `dinero`                                                                      |
| [`@millwork-ts/decimal`](packages/decimal)       | `decimal.js`, `big.js` or `bignumber.js` | `decimalCodec(lib)`                                                           |
| [`@millwork-ts/phone`](packages/phone)           | `libphonenumber-js`                      | `phone`                                                                       |
| [`@millwork-ts/color`](packages/color)           | `culori`                                 | `color`                                                                       |
| [`@millwork-ts/quantity`](packages/quantity)     | `js-quantities`                          | `quantity`                                                                    |
| [`@millwork-ts/semver`](packages/semver)         | `semver`                                 | `semver`                                                                      |
| [`@millwork-ts/ip`](packages/ip)                 | `ipaddr.js`                              | `ip`, `cidr`                                                                  |
| [`@millwork-ts/rrule`](packages/rrule)           | `rrule`                                  | `rrule`                                                                       |
| [`@millwork-ts/cron`](packages/cron)             | `croner`                                 | `cron`                                                                        |
| [`@millwork-ts/geo`](packages/geo)               | `ngeohash`, and a WKT library            | `wkt`, `geohash`                                                              |

Millwork is part of the [Ember Workbench](https://ember-workbench.dev/). For closed
lists of strings, such as an order status, use [real-enums](https://ember-workbench.dev/real-enums/).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). The plan and the design decisions are in the
[knowledge base](https://ember-workbench.dev/millwork/docs/index.html).

## License

MIT
