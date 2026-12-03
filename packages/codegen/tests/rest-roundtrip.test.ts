// @vitest-environment jsdom
// The REST round trip: a generated mock answers, the generated handler normalizes the response,
// the store hydrates it, and the codecs give the same wire data back.
import 'temporal-polyfill/global'
import { Money, money, rawOf } from '@millwork-ts/core'
import { mock, registerMockTransport, resetMocks } from '@harnessed-ts/mock'
import { inPageTransport } from '@harnessed-ts/mock/in-page'
import { afterEach, describe, expect, test } from 'vitest'

import { polarisStore } from './-store.js'
import { OrderState } from './golden/rest/enums.js'
import {
  customerFactory,
  harnesses,
  openapi,
  orderFactory,
  type MockState,
} from './golden/rest/mocks.js'
import { contractRequests } from './golden/rest/normalizers.js'
import { registerContract } from './golden/rest/register.js'
import { requests } from './golden/rest/requests.js'
import type { Order } from './golden/rest/schemas.js'
import { Address, Card } from './golden/rest/structures.js'
import { validators } from './golden/rest/validators.js'

registerMockTransport('codegen-rest', inPageTransport())
const env = { driver: 'codegen-rest' }
afterEach(() => resetMocks())

const store = () => polarisStore({ ...registerContract(), handlers: [contractRequests] })

describe('the REST round trip', () => {
  test('a generated mock serves an order, and the store hydrates it with the generated schemas', async () => {
    const ada = customerFactory.build({ name: 'Ada' })
    const wire = orderFactory.with('shipped').build({
      customer: ada,
      total: { amount: '19.99', currency: 'USD' },
      payment: { $type: 'card', last4: '4242' },
    })
    const api = mock<MockState>(env, { state: { orders: [wire], customers: [ada] }, openapi })
    await api.use(...harnesses)

    const { content } = await store().request<{ data: Order }>(requests.getOrder(wire.id))
    const order = content.data
    expect(order.state).toBe(OrderState.Shipped)
    expect(order.total).toBeInstanceOf(Money)
    expect(order.shipTo).toBeInstanceOf(Address)
    expect(order.payment).toBeInstanceOf(Card)
    expect(order.customer.name).toBe('Ada')

    expect(money.serialize(order.total, { wire: 'decimal' })).toEqual(wire.total)
    expect(rawOf(order.shipTo)).toEqual(wire.shipTo)
    expect(rawOf(order.items)).toEqual(wire.items)

    // The generated entity validator reads a real store record, with its shapes and values.
    const result = validators.Order['~standard'].validate(order)
    expect(result instanceof Promise ? undefined : 'issues' in result ? result.issues : []).toEqual(
      [],
    )
  })

  test('a list request gives a record for each order, and the mock checks the exchange', async () => {
    const api = mock<MockState>(env, {
      state: { orders: orderFactory.buildList(2), customers: [] },
      openapi,
    })
    await api.use(...harnesses)
    const { content } = await store().request<{ data: Order[] }>(requests.listOrders())
    expect(content.data).toHaveLength(2)
  })

  test('the generated validators accept a factory build and reject a broken one', () => {
    const check = (input: unknown) => {
      const result = validators.Order['~standard'].validate(input)
      if (result instanceof Promise) throw new Error('sync')
      return 'issues' in result ? (result.issues ?? []).map(issue => issue.path) : []
    }
    const { id: _id, customer: _customer, ...attributes } = orderFactory.build()
    expect(check(attributes)).toEqual([])
    expect(check({ ...attributes, items: [], state: 'lost' })).toEqual([['state'], ['items']])
  })
})
