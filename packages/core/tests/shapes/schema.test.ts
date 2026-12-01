import { describe, expect, test } from 'vitest'

import { Shape, Value, field, shapeSchema, type Money, type ShapeArray } from '../../src/index.js'

class Price extends Value {
  static override type = 'price'
  @field('money') accessor amount!: Money
}

class LineItem extends Shape {
  static override type = 'line-item'
  @field accessor sku!: string
  @field(Price) accessor price!: Price
}

class Order extends Shape {
  static override type = 'order'
  @field accessor note: string | undefined
  @field('email', { optional: true }) accessor contact: string | undefined
  @field(LineItem, { array: true, key: 'sku' }) accessor items!: ShapeArray<LineItem>
}

const validate = (input: unknown) => shapeSchema(Order)['~standard'].validate(input)

describe('shapeSchema', () => {
  test('valid raw input gives a shape instance', () => {
    const result = validate({
      note: 'n',
      items: [{ sku: 'a', price: { amount: { amount: 1, currency: 'USD' } } }],
    })
    expect('value' in result && result.value).toBeInstanceOf(Order)
  })

  test('a missing required field and a bad nested codec value give issues with paths', () => {
    const result = validate({ items: [{ sku: 'a', price: { amount: 'x' } }], contact: 'nope' })
    expect('issues' in result && result.issues?.map(issue => issue.path)).toEqual([
      ['note'],
      ['contact'],
      ['items', 0, 'price', 'amount'],
    ])
  })

  test('a value class has a schema too', () => {
    const result = shapeSchema(Price)['~standard'].validate({
      amount: { amount: 1, currency: 'USD' },
    })
    expect('value' in result && result.value).toBeInstanceOf(Price)
    expect(shapeSchema(Price)['~standard'].validate('x')).toMatchObject({ issues: [{ path: [] }] })
  })
})
