// The generated REST output at run time: enums, shapes, values and validators.
import 'temporal-polyfill/global'
import { describe, expect, test } from 'vitest'

import { OrderState } from './golden/rest/enums.js'
import { registerContract } from './golden/rest/register.js'
import { Address, NewOrder, Price } from './golden/rest/structures.js'
import { validators } from './golden/rest/validators.js'

registerContract()

const check = (schema: (typeof validators)[keyof typeof validators], input: unknown) => {
  const result = schema['~standard'].validate(input)
  if (result instanceof Promise) throw new Error('sync')
  return 'issues' in result ? (result.issues ?? []).map(issue => issue.path) : []
}

describe('the generated REST output', () => {
  test('an enum class has a member for each value', () => {
    expect(OrderState.values.map((member: OrderState) => member.value)).toEqual([
      'pending',
      'shipped',
      'cancelled',
    ])
    expect(OrderState.Shipped.isShipped).toBe(true)
  })

  test('a shape reads and writes its raw value', () => {
    const address = Address.fromRaw({ line1: '1 Main', city: 'Oz', zip: '90210' })
    address.city = 'Emerald'
    expect(address.isDirty).toBe(true)
    expect(address.changes()).toMatchObject([{ path: ['city'], from: 'Oz', to: 'Emerald' }])
  })

  test('a value is immutable and holds codec values', () => {
    const price = Price.fromRaw({ amount: { amount: '2.50', currency: 'USD' }, label: 'x' })
    expect(price.amount.toString()).toContain('2.5')
    expect(() => {
      ;(price as { label: string }).label = 'y'
    }).toThrow(TypeError)
  })

  test('the validators check the contract rules', () => {
    expect(check(validators.Address, { line1: '1', city: 'Oz', zip: '9021' })).toEqual([['zip']])
    const order = NewOrder.fromRaw({
      customerId: '6a2f41a3-c54c-fce8-32d2-0324e1c32e22',
      shipTo: { line1: '1', city: 'Oz', zip: '90210' },
      items: [],
    })
    expect(check(validators.NewOrder, order)).toEqual([['items']])
  })
})
