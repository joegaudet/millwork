import { Enum } from '@real-enums/core'
import { describe, expect, test } from 'vitest'

import { enumCodec } from '../src/index.js'

class OrderState extends Enum {
  static Pending = OrderState.of('pending')
  static Shipped = OrderState.of('shipped')
}

const codec = enumCodec(OrderState, 'order-state')

describe('enumCodec', () => {
  test('hydrate gives the member, and serialize gives the raw value', () => {
    expect(codec.name).toBe('order-state')
    expect(codec.hydrate('shipped')).toBe(OrderState.Shipped)
    expect(codec.serialize(OrderState.Pending)).toBe('pending')
  })

  test('an unknown value hydrates to undefined and does not throw', () => {
    expect(codec.hydrate('lost')).toBeUndefined()
    expect(codec.hydrate(null)).toBeUndefined()
  })

  test('serialize throws a TypeError on a value that is not a member', () => {
    expect(() => codec.serialize('pending' as never)).toThrow(TypeError)
  })

  test('equals compares the members', () => {
    expect(codec.equals(OrderState.Pending, OrderState.Pending)).toBe(true)
    expect(codec.equals(OrderState.Pending, OrderState.Shipped)).toBe(false)
  })
})
