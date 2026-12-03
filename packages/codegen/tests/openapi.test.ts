import { describe, expect, test } from 'vitest'

import { classify } from '../src/classify.js'
import type { EnumType, ObjectType, UnionType } from '../src/ir.js'
import { readOpenApi } from '../src/read/openapi.js'
import { fixture } from './helpers.js'

const read = (config = {}) =>
  classify(readOpenApi(fixture('orders.openapi.yaml'), 'orders.openapi.yaml'), config)

const object = (name: string, config = {}) => read(config).types.get(name) as ObjectType
const field = (type: string, name: string) => object(type).fields.find(f => f.name === name)!

describe('the OpenAPI reader', () => {
  test('reads each named schema, and names inline objects from their parent', () => {
    const names = [...read().types.keys()].sort()
    expect(names).toEqual([
      'Address',
      'Bank',
      'Card',
      'Customer',
      'LineItem',
      'NewOrder',
      'Order',
      'OrderGift',
      'OrderPayment',
      'OrderState',
      'Price',
    ])
  })

  test('an enum keeps its values and gets PascalCase member names', () => {
    expect((read().types.get('OrderState') as EnumType).members).toEqual([
      { name: 'Pending', value: 'pending' },
      { name: 'Shipped', value: 'shipped' },
      { name: 'Cancelled', value: 'cancelled' },
    ])
  })

  test('a oneOf with a discriminator is a union', () => {
    const union = read().types.get('OrderPayment') as UnionType
    expect(union).toMatchObject({
      kind: 'union',
      discriminator: '$type',
      members: { card: 'Card', bank: 'Bank' },
    })
  })

  test('formats and known patterns map to codecs', () => {
    expect(field('Order', 'placedAt').type).toEqual({
      kind: 'scalar',
      json: 'string',
      codec: { name: 'datetime' },
    })
    expect(field('Order', 'total').type).toEqual({
      kind: 'scalar',
      json: 'unknown',
      codec: { name: 'money', options: { wire: 'decimal' } },
    })
    expect(field('Customer', 'email').type).toMatchObject({ codec: { name: 'email' } })
    expect(field('Customer', 'id').type).toMatchObject({ codec: { name: 'uuid' } })
    expect(field('Order', 'note').type).toEqual({ kind: 'scalar', json: 'string' })
  })

  test('required, nullable and rules come through', () => {
    expect(field('Order', 'note')).toMatchObject({ optional: true, nullable: true })
    expect(field('Address', 'zip')).toMatchObject({
      optional: false,
      rules: { pattern: '^[0-9]{5}$' },
      example: '90210',
    })
    expect(field('Order', 'items').rules).toEqual({ minItems: 1 })
    expect(field('LineItem', 'qty').rules).toEqual({ minimum: 1 })
  })

  test('a discriminator property is a constant', () => {
    expect(field('Card', '$type')).toMatchObject({ constant: 'card' })
  })

  test('operations get their method, path, group, body and response', () => {
    const ops = read().operations
    expect(ops.map(op => `${op.method} ${op.path} ${op.group} ${op.status}`)).toEqual([
      'GET /orders orders 200',
      'POST /orders orders 201',
      'GET /orders/:id orders 200',
      'DELETE /orders/:id orders 204',
      'GET /customers/:id customers 200',
    ])
    expect(ops[1]!.requestBody).toEqual({ kind: 'ref', name: 'NewOrder' })
    expect(ops[0]!.response).toEqual({ kind: 'array', of: { kind: 'ref', name: 'Order' } })
    expect(ops[2]!.params).toEqual(['id'])
  })
})

describe('the classifier', () => {
  test('an object with an id that a response gives is an entity', () => {
    expect(object('Order')).toMatchObject({ classified: 'entity', rule: 'entity: response id' })
    expect(object('Customer')).toMatchObject({ classified: 'entity' })
  })

  test('an object with only readOnly fields is a value', () => {
    expect(object('Price')).toMatchObject({ classified: 'value', rule: 'value: all readOnly' })
  })

  test('every other object is a shape', () => {
    expect(object('Address')).toMatchObject({ classified: 'shape', rule: 'shape: default' })
    expect(object('NewOrder').classified).toBe('shape')
  })

  test('the config classify map wins', () => {
    expect(object('Address', { classify: { Address: 'value' } })).toMatchObject({
      classified: 'value',
      rule: 'mark: config',
    })
  })

  test('an entity field that holds an entity is a relation', () => {
    expect(field('Order', 'customer').relation).toEqual({
      kind: 'belongsTo',
      target: 'Customer',
      inverse: null,
    })
  })
})
