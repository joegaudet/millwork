import { Money, Shape, field, type ShapeArray } from '@millwork-ts/core'
import { describe, expect, test } from 'vitest'

import { modelSchema } from '../src/index.js'

class Item extends Shape {
  static override type = 'model-schema-item'
  @field(undefined, { rules: { minLength: 2 } }) accessor sku!: string
}

class Order extends Shape {
  static override type = 'model-schema-order'
  @field(undefined, { rules: { maxLength: 3 } }) accessor number!: string
  @field('money', { wire: 'decimal' }) accessor total!: Money
  @field(Item, { array: true, rules: { minItems: 1 } }) accessor items!: ShapeArray<Item>
}

const schema = modelSchema(Order)
const paths = (input: unknown) => {
  const result = schema['~standard'].validate(input)
  if (result instanceof Promise) throw new Error('sync')
  return 'issues' in result ? result.issues?.map(issue => issue.path) : []
}

const raw = { number: '12', total: { amount: '1.00', currency: 'USD' }, items: [{ sku: 'ab' }] }

describe('modelSchema', () => {
  test('it checks raw JSON, as shapeSchema does', () => {
    expect(paths(raw)).toEqual([])
    expect(paths({ ...raw, number: '1234' })).toEqual([['number']])
  })

  test('it checks a shape instance through its raw value', () => {
    const order = Order.fromRaw(raw)
    expect(paths(order)).toEqual([])
    order.number = '12345'
    order.items[0]!.sku = 'a'
    expect(paths(order)).toEqual([['number'], ['items', 0, 'sku']])
  })

  test('it checks a record-like object through the field values', () => {
    const record = { id: '1', number: '1', total: Money.fromDecimal('1.00', 'USD'), items: [] }
    expect(paths(record)).toEqual([['items']])
  })

  test('a field value of the wrong type is an issue at its path, not a throw', () => {
    expect(paths({ number: '1', total: 'nope', items: [{ sku: 'ab' }] })).toEqual([['total']])
  })
})
