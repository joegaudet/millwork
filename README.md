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

**Docs:** [joegaudet.com/millwork](https://joegaudet.com/millwork/) ·
[Guide](https://joegaudet.com/millwork/guide/) · [Codegen](https://joegaudet.com/millwork/codegen/) ·
[API](https://joegaudet.com/millwork/api/) ·
[llms.txt](https://joegaudet.com/millwork/llms.txt)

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
schemas, the Millwork shapes and values, the [real-enums](https://joegaudet.com/real-enums/)
classes, the [Formwright](https://joegaudet.com/ember-formwright/) validators and the
[harnessed](https://joegaudet.com/harnessed/) mocks. See the
[codegen guide](https://joegaudet.com/millwork/codegen/) and
[`@millwork-ts/codegen`](packages/codegen).

```bash
npx millwork-codegen          # write app/generated
npx millwork-codegen --check  # in CI: fail when a file differs from the contract
```

## With or without Veneer

Veneer is a downstream distribution of Ember. It is optional. Millwork does not depend on
Veneer, and it works the same in a stock Ember app. [Veneer](https://joegaudet.com/veneer/) is
not released yet, so no Veneer package is on npm, RubyGems or PyPI.

### Wire data in the props of the host

Without Veneer (stock Ember), the route fetches the wire data. A codec hydrates it:

```ts
// app/routes/invoice.ts
import { money } from '@millwork-ts/core'

export default class InvoiceRoute extends Route {
  async model({ id }: { id: string }) {
    const raw = await fetch(`/api/invoices/${id}`).then(response => response.json())
    return { total: money.hydrate(raw.total, { wire: 'decimal' }) }
  }
}
```

With Veneer, the host sends the same wire data as a prop. `as_json` in Rails writes a
`BigDecimal` as a string, such as `"19.99"`. `veneer_django.render(request, props)` does the same
for a `Decimal`.

```ruby
render_veneer(props: { invoice: { total: { amount: invoice.total, currency: "USD" } } })
```

The route takes the prop, and the same codec hydrates it:

```ts
// app/routes/invoice.ts
import { money, type MoneyRaw } from '@millwork-ts/core'
import type { VeneerService } from '@veneer-ts/ember'

export default class InvoiceRoute extends Route {
  @service declare veneer: VeneerService

  async model({ id }: { id: string }) {
    const raw =
      this.veneer.take<{ total: MoneyRaw }>('invoice') ??
      (await fetch(`/api/invoices/${id}`).then(response => response.json()))
    return { total: money.hydrate(raw.total, { wire: 'decimal' }) }
  }
}
```

The first visit uses the props and does not fetch. A later visit fetches. The server render of
Millwork is not tested yet. In Node, `@millwork-ts/temporal` needs `temporal-polyfill`, because
Node 24 has no global `Temporal`.

### A value as a query param

Without Veneer (stock Ember), the controller gets a string. A getter hydrates it:

```ts
// app/controllers/report.ts
import { date } from '@millwork-ts/temporal'

export default class ReportController extends Controller {
  queryParams = ['from']
  from: string | null = null

  get fromDate(): Temporal.PlainDate | undefined {
    return date.hydrate(this.from)
  }
}
```

With Veneer, `createCodec` of `@veneer-ts/query-params` uses the codec of `@millwork-ts/temporal`:

```ts
// app/query-params/report.ts
import { createCodec, defineQueryParams } from '@veneer-ts/query-params'
import { date } from '@millwork-ts/temporal'

export const reportParams = defineQueryParams({
  from: createCodec(
    raw => date.hydrate(raw),
    (value: Temporal.PlainDate) => date.serialize(value) ?? '',
  ),
})
```

`?from=2026-12-05` gives a `Temporal.PlainDate`, and a bad date gives `undefined`. The route
declares the param with `routeQueryParams(reportParams)`, so the app needs no controller.

## Packages

| Package                                          | Peer library                             | Codecs                                                                        |
| ------------------------------------------------ | ---------------------------------------- | ----------------------------------------------------------------------------- |
| [`@millwork-ts/core`](packages/core)             | none                                     | `money`, `decimal`, `latlng`, `url`, `uuid` and more; shapes and values       |
| [`@millwork-ts/warp-drive`](packages/warp-drive) | `@warp-drive/core` 5.8 or later          | Transformations, schema fields, `checkout`, `@attr` transforms                |
| [`@millwork-ts/codegen`](packages/codegen)       | none (a dev tool)                        | the `millwork-codegen` CLI: contract to code                                  |
| [`@millwork-ts/contract`](packages/contract)     | none                                     | run-time helpers for generated code                                           |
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

Millwork is part of the [Ember Workbench](https://joegaudet.com/ember-workbench/). For closed
lists of strings, such as an order status, use [real-enums](https://joegaudet.com/real-enums/).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). The plan and the design decisions are in the
[knowledge base](https://joegaudet.com/millwork/docs/index.html).

## License

MIT
