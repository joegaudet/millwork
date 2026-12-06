import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'vitest'

import { generate, readContract } from '../src/generate.js'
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

describe('the invoice contract of the millwork-fastapi example', () => {
  const example = (name: string) =>
    readFileSync(
      new URL(`../../../python/millwork-fastapi/example/${name}`, import.meta.url),
      'utf8',
    )

  test('each value of millwork_fastapi.types gets its valueField', async () => {
    const files = await generate(
      {
        source: { path: 'invoices.jsonapi.yaml' },
        dates: '@millwork-ts/temporal',
        targets: ['warp-drive'],
      },
      { read: example, format: text => text },
    )
    const schemas = files.get('schemas.ts') ?? ''
    const fields = schemas.match(/valueField\(.*\)/g)
    expect(fields).toEqual([
      "valueField('number')",
      "valueField('total', 'money', { wire: 'decimal' })",
      "valueField('rate', 'decimal')",
      "valueField('due', 'date')",
      "valueField('issued', 'datetime')",
      "valueField('cutoff', 'time')",
      "valueField('reference', 'uuid')",
      "valueField('origin', 'latlng')",
      "valueField('link', 'url')",
    ])
  })
})
