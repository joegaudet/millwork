import { describe, expect, test } from 'vitest'

import { readContract } from '../src/generate.js'
import type { ObjectType } from '../src/ir.js'
import { fixture } from './helpers.js'

const read = () => readContract({ source: { path: 'orders.jsonapi.yaml' } }, { read: fixture })

describe('the JSON:API profile', () => {
  test('resource objects become entities with their JSON:API type', async () => {
    const contract = await read()
    expect(contract.kind).toBe('jsonapi')
    const order = contract.types.get('Order') as ObjectType
    expect(order).toMatchObject({
      classified: 'entity',
      rule: 'entity: JSON:API resource',
      hints: { resourceType: 'orders' },
    })
    expect(order.fields.map(f => f.name)).toEqual([
      'id',
      'number',
      'state',
      'total',
      'placedAt',
      'shipTo',
      'customer',
    ])
  })

  test('relationships become relations, with the inverse when both sides link', async () => {
    const contract = await read()
    const order = contract.types.get('Order') as ObjectType
    const customer = contract.types.get('Customer') as ObjectType
    expect(order.fields.find(f => f.name === 'customer')?.relation).toEqual({
      kind: 'belongsTo',
      target: 'Customer',
      inverse: 'orders',
    })
    expect(customer.fields.find(f => f.name === 'orders')?.relation).toEqual({
      kind: 'hasMany',
      target: 'Order',
      inverse: 'customer',
    })
  })

  test('the wire plumbing is not in the types', async () => {
    const names = [...(await read()).types.keys()].sort()
    expect(names).toEqual(['Address', 'Customer', 'Order', 'OrderState'])
  })

  test('a response document gives its data', async () => {
    const ops = (await read()).operations
    expect(ops[0]!.response).toEqual({ kind: 'array', of: { kind: 'ref', name: 'Order' } })
    expect(ops[1]!.response).toEqual({ kind: 'ref', name: 'Order' })
  })
})
