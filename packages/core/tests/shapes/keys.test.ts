import { describe, expect, test } from 'vitest'

import { Shape, Slot, field, rawOf, type ShapeArray } from '../../src/index.js'

class Item extends Shape {
  static override type = 'keys-item'
  @field accessor sku!: string | undefined
  @field accessor name!: string
}

class Order extends Shape {
  static override type = 'keys-order'
  @field(Item, { array: true, key: 'sku' }) accessor items!: ShapeArray<Item>
}

describe('a keyed shape array with missing or duplicate keys', () => {
  test('members with no key are separate, and a write goes to its own member', () => {
    const o = Order.fromRaw({ items: [{ name: 'a' }, { name: 'b' }] })
    const [x, y] = o.items
    expect(x).not.toBe(y)
    expect(y!.name).toBe('b')
    y!.name = 'B'
    expect(rawOf(o)).toEqual({ items: [{ name: 'a' }, { name: 'B' }] })
    expect(o.items[1]).toBe(y)
  })

  test('members with a duplicate key are separate, and a write goes to its own member', () => {
    const o = Order.fromRaw({
      items: [
        { sku: 'S', name: 'a' },
        { sku: 'S', name: 'b' },
        { sku: 'T', name: 'c' },
      ],
    })
    const [x, y, z] = o.items
    expect(x).not.toBe(y)
    expect(y!.name).toBe('b')
    y!.name = 'B'
    expect(rawOf(o)).toEqual({
      items: [
        { sku: 'S', name: 'a' },
        { sku: 'S', name: 'B' },
        { sku: 'T', name: 'c' },
      ],
    })
    o.items.remove(z!)
    expect(o.items.map(item => item.name)).toEqual(['a', 'B'])
  })

  test('a server reload keeps the identity of the members with a unique key', () => {
    let local: unknown = [{ sku: 'A', name: 'a' }, { name: 'n' }, { sku: 'B', name: 'b' }]
    let remote: unknown = local
    const slot = new Slot(
      { shape: Item, array: true, key: 'sku' },
      { read: () => local, remote: () => remote, write: next => void (local = next) },
    )
    const [a, n, b] = slot.node() as Item[]
    expect(n!.name).toBe('n')
    local = remote = [{ sku: 'B', name: 'b2' }, { name: 'm' }, { sku: 'A', name: 'a2' }]
    const after = slot.node() as Item[]
    expect(after[0]).toBe(b)
    expect(after[2]).toBe(a)
    expect(after[0]!.name).toBe('b2')
    expect(after[1]!.name).toBe('m')
    expect(after[1]).not.toBe(a)
    expect(after[1]).not.toBe(b)
  })

  test('changes() names each member with no key by its own path', () => {
    const o = Order.fromRaw({ items: [{ name: 'a' }, { name: 'b' }] })
    o.items[1]!.name = 'B'
    expect(o.changes()).toHaveLength(1)
    expect(o.changes()[0]).toMatchObject({ kind: 'set', from: 'b', to: 'B' })
  })
})
