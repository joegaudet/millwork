import { describe, expect, test } from 'vitest'

import { Money, Shape, ShapeArray, field, rawOf } from '../../src/index.js'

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

class Order extends Shape {
  static override type = 'order'
  @field accessor note!: string
  @field(Address) accessor shipTo!: Address
  @field(LineItem, { array: true, key: 'sku' }) accessor items!: ShapeArray<LineItem>
  @field({ card: Card, bank: Bank }) accessor payment!: Card | Bank | undefined
}

const usd = (minor: number) => ({ amount: minor, currency: 'USD' })

function order() {
  return Order.fromRaw({
    note: 'n',
    shipTo: { city: 'A', zip: '1' },
    items: [
      { sku: 'a', qty: 1, price: usd(100) },
      { sku: 'b', qty: 2, price: usd(200) },
    ],
    payment: { $type: 'card', last4: '4242' },
  })
}

describe('Tracked: isDirty and changes()', () => {
  test('a fresh shape is clean', () => {
    const o = order()
    expect(o.isDirty).toBe(false)
    expect(o.changes()).toEqual([])
  })

  test('a nested edit shows its path, on the parent and on the child', () => {
    const o = order()
    o.shipTo.city = 'B'
    expect(o.isDirty).toBe(true)
    expect(o.shipTo.isDirty).toBe(true)
    expect(o.changes()).toEqual([{ kind: 'set', path: ['shipTo', 'city'], from: 'A', to: 'B' }])
    expect(o.shipTo.changes()).toEqual([{ kind: 'set', path: ['city'], from: 'A', to: 'B' }])
  })

  test('a codec field reports the hydrated values, and an equal value is no change', () => {
    const o = order()
    const item = o.items[0]!
    item.price = Money.fromDecimal('1.00', 'USD')
    expect(o.isDirty).toBe(false)
    item.price = Money.fromDecimal('2.00', 'USD')
    const [change] = o.changes()
    expect(change?.path).toEqual(['items', 'a', 'price'])
    expect((change?.to as Money).toDecimalString()).toBe('2.00')
  })

  test('a field set back to its remote value is no change, and siblings stay (S2 bug 1)', () => {
    const o = order()
    o.shipTo.city = 'B'
    o.shipTo.zip = '2'
    o.shipTo.city = 'A'
    expect(rawOf(o.shipTo)).toEqual({ city: 'A', zip: '2' })
    expect(o.changes()).toEqual([{ kind: 'set', path: ['shipTo', 'zip'], from: '1', to: '2' }])
  })

  test('a nested write with no remote value makes the object (S2 bug 2)', () => {
    const o = Order.fromRaw({ note: 'n' })
    o.shipTo.city = 'B'
    expect(rawOf(o)).toEqual({ note: 'n', shipTo: { city: 'B' } })
  })
})

describe('Tracked: rollback()', () => {
  test('rollback(path) reverts one leaf and keeps the sibling edit', () => {
    const o = order()
    o.shipTo.city = 'B'
    o.shipTo.zip = '2'
    o.rollback(['shipTo', 'city'])
    expect(rawOf(o.shipTo)).toEqual({ city: 'A', zip: '2' })
    o.shipTo.rollback(['zip'])
    expect(o.isDirty).toBe(false)
  })

  test('rollback() reverts everything and keeps the child instances', () => {
    const o = order()
    const shipTo = o.shipTo
    o.note = 'x'
    shipTo.city = 'B'
    o.rollback()
    expect(o.isDirty).toBe(false)
    expect(o.shipTo).toBe(shipTo)
    expect(shipTo.city).toBe('A')
  })
})

describe('shape arrays', () => {
  test('members are shapes with a stable identity by key', () => {
    const o = order()
    const [a, b] = o.items
    expect(o.items).toBeInstanceOf(ShapeArray)
    expect(a).toBeInstanceOf(LineItem)
    o.items.move(0, 1)
    expect(o.items[0]).toBe(b)
    expect(o.items[1]).toBe(a)
  })

  test('add, remove and move are tracked', () => {
    const o = order()
    o.items.add({ sku: 'c', qty: 3, price: Money.fromMinor(300, 'USD') })
    o.items.remove('a')
    expect(o.items.map(item => item.sku)).toEqual(['b', 'c'])
    expect(o.changes()).toEqual([
      {
        kind: 'remove',
        path: ['items', 'a'],
        from: { sku: 'a', qty: 1, price: usd(100) },
        to: undefined,
      },
      {
        kind: 'add',
        path: ['items', 'c'],
        from: undefined,
        to: { sku: 'c', qty: 3, price: usd(300) },
      },
    ])
  })

  test('a move alone is a change, and moving back clears it', () => {
    const o = order()
    o.items.move(1, 0)
    expect(o.changes()).toEqual([
      { kind: 'move', path: ['items'], from: ['a', 'b'], to: ['b', 'a'] },
    ])
    o.items.move(1, 0)
    expect(o.isDirty).toBe(false)
  })

  test('rollback of one member restores it at its remote place', () => {
    const o = order()
    o.items.remove('a')
    o.items[0]!.qty = 9
    o.rollback(['items', 'a'])
    expect(o.items.map(item => [item.sku, item.qty])).toEqual([
      ['a', 1],
      ['b', 9],
    ])
    o.items.rollback()
    expect(o.isDirty).toBe(false)
  })

  test('the array is read-only: use add, remove and move', () => {
    expect(() => order().items.push(new LineItem())).toThrow(TypeError)
  })
})

describe('polymorphic shapes', () => {
  test('the discriminator picks the class, and stays in the raw value', () => {
    const o = order()
    expect(o.payment).toBeInstanceOf(Card)
    expect((o.payment as Card).last4).toBe('4242')
  })

  test('a whole-object write switches the class and writes the discriminator', () => {
    const o = order()
    o.payment = new Bank({ iban: 'DE89' })
    expect(o.payment).toBeInstanceOf(Bank)
    expect((rawOf(o) as { payment: unknown }).payment).toEqual({ $type: 'bank', iban: 'DE89' })
    expect(o.changes()).toEqual([
      {
        kind: 'set',
        path: ['payment'],
        from: { $type: 'card', last4: '4242' },
        to: { $type: 'bank', iban: 'DE89' },
      },
    ])
  })

  test('the discriminator key is configurable', () => {
    class Holder extends Shape {
      static override type = 'holder'
      @field({ card: Card, bank: Bank }, { discriminator: 'kind' }) accessor pay!: Card | Bank
    }
    const holder = Holder.fromRaw({ pay: { kind: 'bank', iban: 'X' } })
    expect(holder.pay).toBeInstanceOf(Bank)
  })
})
