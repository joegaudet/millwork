// @vitest-environment jsdom
// The generated JSON:API output in a real WarpDrive store (Polaris mode).
import 'temporal-polyfill/global'
import { Money } from '@millwork-ts/core'
import { mock, registerMockTransport, resetMocks } from '@harnessed-ts/mock'
import { inPageTransport } from '@harnessed-ts/mock/in-page'
import { afterEach, describe, expect, test } from 'vitest'

import { polarisStore } from './-store.js'
import { OrderState } from './golden/jsonapi/enums.js'
import {
  customerFactory,
  harnesses,
  openapi,
  orderFactory,
  type MockState,
} from './golden/jsonapi/mocks.js'
import { registerContract } from './golden/jsonapi/register.js'
import { requests } from './golden/jsonapi/requests.js'
import type { Order } from './golden/jsonapi/schemas.js'
import { Address } from './golden/jsonapi/structures.js'

const document = {
  data: {
    type: 'orders',
    id: '1',
    attributes: {
      number: 'A-1',
      state: 'shipped',
      total: { amount: '19.99', currency: 'USD' },
      placedAt: '2026-12-01T10:00:00Z',
      shipTo: { line1: '1 Main', city: 'Oz', zip: '90210' },
    },
    relationships: {
      customer: { data: { type: 'customers', id: '7' }, links: { related: '/customers/7' } },
    },
  },
  included: [
    {
      type: 'customers',
      id: '7',
      attributes: { name: 'Ada', email: 'ada@example.com' },
      relationships: {
        orders: { data: [{ type: 'orders', id: '1' }], links: { related: '/customers/7/orders' } },
      },
    },
  ],
}

describe('the generated JSON:API schemas', () => {
  test('a pushed document gives records with enums, values, shapes and relations', () => {
    const store = polarisStore(registerContract())
    const order = store.push(document) as unknown as Order
    expect(order.state).toBe(OrderState.Shipped)
    expect(order.total).toBeInstanceOf(Money)
    expect(order.total.toString()).toContain('19.99')
    expect(order.placedAt.toString()).toBe('2026-12-01T10:00:00Z')
    expect(order.shipTo).toBeInstanceOf(Address)
    expect(order.shipTo.zip).toBe('90210')
    expect(order.customer?.name).toBe('Ada')
    expect(order.customer?.orders?.[0]).toBe(order)
  })
})

registerMockTransport('codegen-jsonapi', inPageTransport())
afterEach(() => resetMocks())

describe('the JSON:API round trip', () => {
  test('a generated mock serves a JSON:API document, and the store hydrates it', async () => {
    const ada = customerFactory.build({ name: 'Ada', orders: ['1'] })
    const order = orderFactory.with('cancelled').build({ id: '1', customer: ada.id })
    const api = mock<MockState>(
      { driver: 'codegen-jsonapi' },
      { state: { orders: [order], customers: [ada] }, openapi },
    )
    await api.use(...harnesses)
    const store = polarisStore(registerContract())
    await store.request(requests.getCustomer(ada.id))
    const { content } = await store.request<{ data: Order }>(requests.getOrder('1'))
    expect(content.data.state).toBe(OrderState.Cancelled)
    expect(content.data.customer?.name).toBe('Ada')
  })
})
