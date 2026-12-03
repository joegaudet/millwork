import { describe, expect, test } from 'vitest'

import { contractHandler, toJsonApi, type EntityMap } from '../src/index.js'

const map: EntityMap = {
  Order: { type: 'order', relations: { customer: { target: 'Customer', many: false } } },
  Customer: { type: 'customer', relations: { orders: { target: 'Order', many: true } } },
}

const ada = { id: 'c1', name: 'Ada' }
const order = { id: 1, number: 'A-1', customer: ada, shipTo: { city: 'Oz' } }

describe('toJsonApi', () => {
  test('one object gives a resource, and an embedded entity is a relationship and included', () => {
    expect(toJsonApi(map, 'Order', order)).toEqual({
      data: {
        type: 'order',
        id: '1',
        attributes: { number: 'A-1', shipTo: { city: 'Oz' } },
        relationships: { customer: { data: { type: 'customer', id: 'c1' } } },
      },
      included: [{ type: 'customer', id: 'c1', attributes: { name: 'Ada' }, relationships: {} }],
    })
  })

  test('a list gives a collection, and an entity in two places is included once', () => {
    const doc = toJsonApi(map, 'Order', [order, { ...order, id: 2 }])
    expect(doc.data).toHaveLength(2)
    expect(doc.included).toHaveLength(1)
  })

  test('a relation that is an id gives an identifier only', () => {
    const doc = toJsonApi(map, 'Customer', { id: 'c1', name: 'Ada', orders: ['1', 2] })
    expect(doc.data).toMatchObject({
      relationships: {
        orders: {
          data: [
            { type: 'order', id: '1' },
            { type: 'order', id: '2' },
          ],
        },
      },
    })
    expect(doc.included).toEqual([])
  })

  test('null and a missing relation give data null and no key', () => {
    const doc = toJsonApi(map, 'Order', { id: '3', customer: null })
    expect(doc.data).toMatchObject({ relationships: { customer: { data: null } } })
    expect(toJsonApi(map, 'Order', { id: '4' }).data).toMatchObject({ relationships: {} })
  })

  test('an unknown entity name throws', () => {
    expect(() => toJsonApi(map, 'Nope', {})).toThrow(TypeError)
  })
})

describe('contractHandler', () => {
  test('a request with options.contract gets a JSON:API document', async () => {
    const handler = contractHandler(map)
    const next = async () => ({ content: order })
    const content = await handler.request({ request: { options: { contract: 'Order' } } }, next)
    expect(content).toMatchObject({ data: { type: 'order', id: '1' } })
  })

  test('a request with no options.contract is not changed', async () => {
    const handler = contractHandler(map)
    const response = { content: order }
    expect(await handler.request({ request: {} }, async () => response)).toBe(response)
  })
  test('a GraphQL request takes the root field from data', async () => {
    const handler = contractHandler(map)
    const next = async () => ({ content: { data: { order } } })
    const request = { options: { contract: 'Order', graphql: 'order' } }
    expect(await handler.request({ request }, next)).toMatchObject({ data: { id: '1' } })
  })

  test('a GraphQL response with errors and no data throws the first message', async () => {
    const handler = contractHandler(map)
    const next = async () => ({ content: { errors: [{ message: 'no access' }] } })
    const request = { options: { contract: 'Order', graphql: 'order' } }
    await expect(handler.request({ request }, next)).rejects.toThrow('no access')
  })
})
