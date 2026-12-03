// @vitest-environment jsdom
// The `decorators: 'legacy'` mocks: plain http handlers, with no decorators, run in Harnessed.
import { mock, registerMockTransport, resetMocks } from '@harnessed-ts/mock'
import { inPageTransport } from '@harnessed-ts/mock/in-page'
import { afterEach, describe, expect, test } from 'vitest'

import {
  customerFactory,
  harnesses,
  openapi,
  orderFactory,
  type MockState,
} from './golden/rest-mocks-legacy/mocks.js'

registerMockTransport('codegen-legacy', inPageTransport())
afterEach(() => resetMocks())

describe('the legacy http mocks', () => {
  test('they serve, create and delete over the mock state, and the exchanges match the contract', async () => {
    const order = orderFactory.build({ customer: customerFactory.build() })
    const api = mock<MockState>(
      { driver: 'codegen-legacy' },
      { state: { orders: [order], customers: [] }, openapi },
    )
    await api.use(...harnesses)

    const one = await fetch(`http://localhost/orders/${order.id}`)
    expect(await one.json()).toEqual(order)

    const body = {
      customerId: '00000000-0000-4000-8000-000000000001',
      shipTo: { line1: '1 Main', city: 'Oz', zip: '90210' },
      items: [{ sku: 'a', qty: 1, price: { amount: '1.00', currency: 'USD' } }],
    }
    const created = await fetch('http://localhost/orders', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    expect(created.status).toBe(201)
    expect((await fetch(`http://localhost/orders/${order.id}`, { method: 'DELETE' })).status).toBe(
      204,
    )
    expect((await (await fetch('http://localhost/orders')).json()).length).toBe(1)
  })
})
