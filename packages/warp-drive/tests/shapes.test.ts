// Shapes on real records, in both modes. The S2 scenarios (ADR 0005) pass here through the
// Millwork API, because a shape writes the whole top-level raw value.
import { Money, Shape, field, rawOf, type ShapeArray } from '@millwork-ts/core'
import {
  checkout as checkoutRecord,
  commit,
  type ReactiveResource,
} from '@warp-drive/core/reactive'
import { withDefaults as polarisDefaults } from '@warp-drive/core/reactive'
import { withDefaults } from '@warp-drive/legacy/model/migration-support'
import { describe, expect, test } from 'vitest'

import { checkout, shapeArrayField, shapeField, valueField } from '../src/index.js'
import { cacheOf, legacy, polaris, push, resource } from './-helpers.js'

class Address extends Shape {
  static override type = 'address'
  @field accessor city!: string
  @field accessor zip!: string
}

class LineItem extends Shape {
  static override type = 'line-item'
  @field accessor sku!: string
  @field accessor qty!: number
  @field('money') accessor price!: Money
}

class Card extends Shape {
  static override type = 'card'
  @field accessor last4!: string
}

class Bank extends Shape {
  static override type = 'bank'
  @field accessor iban!: string
}

const fields = [
  valueField('note'),
  shapeField('shipTo', Address),
  shapeArrayField('items', LineItem, { key: 'sku' }),
  shapeField('payment', { card: Card, bank: Bank }),
]

type Order = {
  note: string
  shipTo: Address
  items: ShapeArray<LineItem>
  payment: Card | Bank | undefined
}

const attributes = {
  note: 'n',
  shipTo: { city: 'A', zip: '1' },
  items: [
    { sku: 'a', qty: 1, price: { amount: 100, currency: 'USD' } },
    { sku: 'b', qty: 2, price: { amount: 200, currency: 'USD' } },
  ],
  payment: { $type: 'card', last4: '4242' },
}

type LegacyOrder = Order & {
  hasDirtyAttributes: boolean
  rollbackAttributes(): void
  changedAttributes(): Record<string, unknown>
}

// Each mode gives a store, the record to read and the record to edit.
const modes = {
  'legacy mode': async (attrs: Record<string, unknown> = attributes) => {
    const store = legacy([withDefaults({ type: 'order', fields })])
    const record = push<LegacyOrder>(store, resource('order', '1', attrs as never))
    return { store, record, editable: record }
  },
  'Polaris mode (checkout)': async (attrs: Record<string, unknown> = attributes) => {
    const store = polaris([polarisDefaults({ type: 'order', fields })])
    const record = push<Order>(store, resource('order', '1', attrs as never))
    return { store, record, editable: await checkout<Order>(record) }
  },
}

describe.each(Object.entries(modes))('shapes in %s', (_mode, setup) => {
  test('a shape field reads as the shape class, with a stable identity', async () => {
    const { editable } = await setup()
    expect(editable.shipTo).toBeInstanceOf(Address)
    expect(editable.shipTo).toBe(editable.shipTo)
    expect(editable.shipTo.city).toBe('A')
  })

  test('a nested edit writes the whole top-level value', async () => {
    const { store, record, editable } = await setup()
    editable.shipTo.city = 'B'
    expect(cacheOf(store, record, 'shipTo')).toEqual({
      local: { city: 'B', zip: '1' },
      remote: { city: 'A', zip: '1' },
      changed: ['shipTo'],
    })
    expect(editable.shipTo.changes()).toEqual([{ kind: 'set', path: ['city'], from: 'A', to: 'B' }])
  })

  test('a kept shape reference reads and writes the latest raw value', async () => {
    const { store, record, editable } = await setup()
    const shipTo = editable.shipTo
    shipTo.city = 'B'
    shipTo.zip = '2'
    expect(shipTo.city).toBe('B')
    expect(cacheOf(store, record, 'shipTo').local).toEqual({ city: 'B', zip: '2' })
  })

  test('S2: reverting one nested edit keeps the sibling edit', async () => {
    const { store, record, editable } = await setup()
    editable.shipTo.city = 'B'
    editable.shipTo.zip = '2'
    editable.shipTo.city = 'A'
    expect(cacheOf(store, record, 'shipTo').local).toEqual({ city: 'A', zip: '2' })
    expect(editable.shipTo.zip).toBe('2')
    editable.shipTo.zip = '1'
    expect(cacheOf(store, record, 'shipTo').changed).toEqual([])
  })

  test('S2: a nested write on a field with no remote value makes the object', async () => {
    const { store, record, editable } = await setup({ note: 'n' })
    editable.shipTo.city = 'B'
    expect(cacheOf(store, record, 'shipTo').local).toEqual({ city: 'B' })
    expect(editable.shipTo.city).toBe('B')
  })

  test('S2: a whole-object write to a polymorphic shape works', async () => {
    const { store, record, editable } = await setup()
    editable.payment = new Bank({ iban: 'DE89' })
    expect(cacheOf(store, record, 'payment').local).toEqual({ $type: 'bank', iban: 'DE89' })
    expect(editable.payment).toBeInstanceOf(Bank)
    editable.payment = { $type: 'card', last4: '4242' } as never
    expect(cacheOf(store, record, 'payment').changed).toEqual([])
    expect(editable.payment).toBeInstanceOf(Card)
  })

  test('rollback(path) on a shape reverts one leaf', async () => {
    const { editable } = await setup()
    editable.shipTo.city = 'B'
    editable.shipTo.zip = '2'
    editable.shipTo.rollback(['city'])
    expect(rawOf(editable.shipTo)).toEqual({ city: 'A', zip: '2' })
    editable.shipTo.rollback()
    expect(editable.shipTo.isDirty).toBe(false)
  })

  test('a shape array tracks add, remove and move, and rolls back', async () => {
    const { store, record, editable } = await setup()
    const [a, b] = editable.items
    expect(a).toBeInstanceOf(LineItem)
    editable.items.move(0, 1)
    expect(editable.items[0]).toBe(b)
    editable.items.add({ sku: 'c', qty: 1, price: Money.fromMinor(5, 'USD') })
    editable.items.remove('a')
    expect(editable.items.changes().map(change => [change.kind, change.path])).toEqual([
      ['remove', ['a']],
      ['add', ['c']],
    ])
    editable.items.rollback(['a'])
    editable.items.rollback(['c'])
    expect(editable.items[0]).toBe(a)
    expect(cacheOf(store, record, 'items').changed).toEqual([])
  })

  test('a member edit is a nested path of the array', async () => {
    const { editable } = await setup()
    editable.items[1]!.qty = 5
    expect(editable.items.changes()).toEqual([{ kind: 'set', path: ['b', 'qty'], from: 2, to: 5 }])
  })

  test('a push from the server shows in the same shape instance', async () => {
    const { store, record } = await setup()
    const shipTo = record.shipTo
    store.push(resource('order', '1', { shipTo: { city: 'Z', zip: '9' } }))
    expect(record.shipTo).toBe(shipTo)
    expect(shipTo.city).toBe('Z')
  })
})

describe('mode rules', () => {
  test('Polaris: a copy from the WarpDrive checkout gives a clear error, not a wrong state', async () => {
    const store = polaris([polarisDefaults({ type: 'order', fields })])
    const record = push<Order>(store, resource('order', '1', attributes as never))
    const editable = await checkoutRecord<Order>(record)
    expect(() => editable.shipTo.isDirty).toThrow(/Use checkout from @millwork-ts\/warp-drive/)
  })

  test('Polaris: the WarpDrive checkout works when the app read the record before', async () => {
    const store = polaris([polarisDefaults({ type: 'order', fields })])
    const record = push<Order>(store, resource('order', '1', attributes as never))
    expect(record.shipTo.city).toBe('A')
    const editable = await checkoutRecord<Order>(record)
    editable.shipTo.city = 'B'
    expect(editable.shipTo.changes()).toEqual([{ kind: 'set', path: ['city'], from: 'A', to: 'B' }])
    editable.shipTo.city = 'A'
    expect(editable.shipTo.isDirty).toBe(false)
  })

  test('Polaris: a shape write on the immutable record throws', async () => {
    const { record } = await modes['Polaris mode (checkout)']()
    expect(() => {
      record.shipTo.city = 'B'
    }).toThrow()
    expect(record.shipTo.city).toBe('A')
  })

  test('Polaris: commit moves a shape edit into the remote state', async () => {
    const { store, record, editable } = await modes['Polaris mode (checkout)']()
    editable.shipTo.city = 'B'
    expect(record.shipTo.city).toBe('A')
    await commit(editable as unknown as ReactiveResource)
    expect(record.shipTo.city).toBe('B')
    expect(cacheOf(store, record, 'shipTo').changed).toEqual([])
    expect(editable.shipTo.isDirty).toBe(false)
  })

  test('legacy: rollbackAttributes() restores every shape', async () => {
    const { record } = await modes['legacy mode']()
    record.shipTo.city = 'B'
    record.items.remove('a')
    expect(record.hasDirtyAttributes).toBe(true)
    record.rollbackAttributes()
    expect(record.shipTo.city).toBe('A')
    expect(record.items.map(item => item.sku)).toEqual(['a', 'b'])
    expect(record.hasDirtyAttributes).toBe(false)
  })
})
