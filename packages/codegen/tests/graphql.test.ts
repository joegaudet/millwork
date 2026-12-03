import { describe, expect, test } from 'vitest'

import type { Config } from '../src/config.js'
import { readContract } from '../src/generate.js'
import type { EnumType, ObjectType, UnionType } from '../src/ir.js'
import { fixture } from './helpers.js'

const SCALARS = { DateTime: 'datetime', Money: { name: 'money', options: { wire: 'decimal' } } }
const read = (scalars: Config['scalars'] = SCALARS) =>
  readContract({ source: { path: 'orders.graphql' }, scalars }, { read: fixture })
const field = async (type: string, name: string) =>
  ((await read()).types.get(type) as ObjectType).fields.find(f => f.name === name)!

describe('the GraphQL reader', () => {
  test('reads each type, and not the root types', async () => {
    expect([...(await read()).types.keys()].sort()).toEqual([
      'Address',
      'AddressInput',
      'Bank',
      'Card',
      'Customer',
      'LineItem',
      'NewOrderInput',
      'Order',
      'OrderState',
      'Payment',
    ])
  })

  test('an object type with id: ID! is an entity; other types are shapes', async () => {
    const contract = await read()
    expect(contract.types.get('Order')).toMatchObject({
      classified: 'entity',
      rule: 'entity: GraphQL ID',
    })
    expect((contract.types.get('Address') as ObjectType).classified).toBe('shape')
    expect((contract.types.get('NewOrderInput') as ObjectType).hints.input).toBe(true)
  })

  test('an enum keeps the wire values', async () => {
    expect(((await read()).types.get('OrderState') as EnumType).members).toEqual([
      { name: 'Pending', value: 'PENDING' },
      { name: 'Shipped', value: 'SHIPPED' },
      { name: 'Cancelled', value: 'CANCELLED' },
    ])
  })

  test('a union uses __typename, and each member has the __typename constant', async () => {
    expect((await read()).types.get('Payment') as UnionType).toMatchObject({
      discriminator: '__typename',
      members: { Card: 'Card', Bank: 'Bank' },
    })
    expect(await field('Card', '__typename')).toMatchObject({ constant: 'Card' })
  })

  test('non-null, lists and custom scalars map to the IR', async () => {
    expect(await field('Order', 'note')).toMatchObject({ optional: true, nullable: true })
    expect(await field('Order', 'placedAt')).toMatchObject({
      optional: false,
      type: { kind: 'scalar', codec: { name: 'datetime' } },
    })
    expect((await field('Order', 'items')).type).toEqual({
      kind: 'array',
      of: { kind: 'ref', name: 'LineItem' },
    })
  })

  test('entity links are relations, with inverses', async () => {
    expect((await field('Order', 'customer')).relation).toEqual({
      kind: 'belongsTo',
      target: 'Customer',
      inverse: 'orders',
    })
  })

  test('root fields are operations', async () => {
    const ops = (await read()).operations
    expect(
      ops.map(op => `${op.graphql?.root}.${op.graphql?.field} ${op.params.join(',')}`),
    ).toEqual([
      'Query.orders ',
      'Query.order id',
      'Query.customer id',
      'Mutation.createOrder input',
    ])
  })

  test('a custom scalar with no codec in the config is an error', async () => {
    await expect(read({})).rejects.toThrow(/custom scalar (Money|DateTime) has no codec.*"scalars"/)
  })
})
