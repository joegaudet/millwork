// Spike S1 (plan section 6): the field kinds that Millwork depends on work on the installed
// WarpDrive version. The default install is the latest 5.9.x; the CI `floors` job runs the same
// file on 5.8.0. The matrix is in docs/adr/0004-version-floor/index.html.
import { recordIdentifierFor } from '@warp-drive/core'
import { checkout } from '@warp-drive/core/reactive'
import type { HashFn } from '@warp-drive/core/types/schema/concepts'
import type { ObjectSchema, PolarisResourceSchema } from '@warp-drive/core/types/schema/fields'
import { Type } from '@warp-drive/core/types/symbols'
import { describe, expect, test } from 'vitest'

import { polarisStore, push, resource, transformation, warpDriveVersion } from './-store.js'

class Money {
  constructor(
    readonly minor: number,
    readonly currency: string,
  ) {
    Object.freeze(this)
  }
}
type RawMoney = { amount: number; currency: string }

const money = transformation<RawMoney, Money | undefined>(
  'money',
  raw => (raw ? new Money(raw.amount, raw.currency) : undefined),
  value => ({ amount: value!.minor, currency: value!.currency }),
)
// `array:<name>` is the name that `withArrayDefaults` gives to element transforms.
const moneyItems = { ...money, [Type]: 'array:money' }

const paymentKind = Object.assign(
  (data: { last4?: string }) => (data.last4 ? 'payment-card' : 'bank-account'),
  { [Type]: 'payment-kind' },
) satisfies HashFn<{ last4?: string }>

const objectSchema = (type: string, names: string[]): ObjectSchema => ({
  type,
  identity: null,
  fields: names.map(name => ({ kind: 'field', name })),
})

const order: PolarisResourceSchema = {
  type: 'order',
  identity: { kind: '@id', name: 'id' },
  fields: [
    { kind: 'schema-object', name: 'shipTo', type: 'address' },
    {
      kind: 'schema-object',
      name: 'payment',
      type: 'payment',
      options: { polymorphic: true, type: '$type' },
    },
    {
      kind: 'schema-object',
      name: 'hashedPayment',
      type: 'payment-kind',
      options: { polymorphic: true, type: '@hash' },
    },
    { kind: 'schema-array', name: 'items', type: 'line-item', options: { key: 'sku' } },
    { kind: 'field', name: 'total', type: 'money' },
    { kind: 'array', name: 'prices', type: 'array:money' },
  ],
}

type Order = {
  shipTo: { city: string; zip: string }
  payment: { $type: string; last4?: string; iban?: string }
  hashedPayment: { last4?: string; iban?: string }
  items: Array<{ sku: string; qty: number }>
  total: Money
  prices: Money[]
}

function setup() {
  const store = polarisStore({
    schemas: [
      order,
      objectSchema('address', ['city', 'zip']),
      objectSchema('payment-card', ['$type', 'last4']),
      objectSchema('bank-account', ['$type', 'iban']),
      objectSchema('line-item', ['sku', 'qty']),
    ],
    transformations: [money, moneyItems],
    hashFns: [paymentKind],
  })
  const record = push<Order>(
    store,
    resource('order', '1', {
      shipTo: { city: 'Toronto', zip: 'M5V' },
      payment: { $type: 'payment-card', last4: '4242' },
      hashedPayment: { iban: 'DE89' },
      items: [
        { sku: 'a', qty: 1 },
        { sku: 'b', qty: 2 },
      ],
      total: { amount: 1999, currency: 'USD' },
      prices: [
        { amount: 1, currency: 'USD' },
        { amount: 2, currency: 'CAD' },
      ],
    }),
  )
  return { store, record }
}

describe(`S1 on @warp-drive/core ${warpDriveVersion}`, () => {
  test('schema-object reads the nested fields', () => {
    expect(setup().record.shipTo.city).toBe('Toronto')
  })

  test('a polymorphic schema-object picks the ObjectSchema from the discriminator key', () => {
    const { payment } = setup().record
    expect(payment.last4).toBe('4242')
    // The discriminator stays in the raw data, so it goes back to the server.
    expect(payment.$type).toBe('payment-card')
    expect('iban' in payment).toBe(false)
  })

  test('a polymorphic schema-object picks the ObjectSchema with an @hash function', () => {
    const { hashedPayment } = setup().record
    expect(hashedPayment.iban).toBe('DE89')
    expect('last4' in hashedPayment).toBe(false)
  })

  test('schema-array with options.key keeps member identity when the server reorders', () => {
    const { store, record } = setup()
    const [first, second] = record.items
    store.push(
      resource('order', '1', {
        items: [
          { sku: 'b', qty: 5 },
          { sku: 'a', qty: 1 },
        ],
      }),
    )
    expect(record.items[0]).toBe(second)
    expect(record.items[1]).toBe(first)
    expect(second?.qty).toBe(5)
  })

  test('a kind: field Transformation hydrates on read and serializes on write', async () => {
    const { store, record } = setup()
    expect(record.total).toBeInstanceOf(Money)
    expect(record.total.minor).toBe(1999)

    const editable = await checkout<Order>(record)
    editable.total = new Money(500, 'EUR')
    const raw = store.cache.getAttr(recordIdentifierFor(record), 'total')
    expect(raw).toEqual({ amount: 500, currency: 'EUR' })
  })

  test('an array:<name> transform runs on each element', async () => {
    const { store, record } = setup()
    expect(record.prices.map(price => price instanceof Money)).toEqual([true, true])
    expect(record.prices[1]?.currency).toBe('CAD')

    const editable = await checkout<Order>(record)
    editable.prices = [new Money(7, 'JPY')]
    const raw = store.cache.getAttr(recordIdentifierFor(record), 'prices')
    expect(raw).toEqual([{ amount: 7, currency: 'JPY' }])
  })
})
