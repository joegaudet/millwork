// @vitest-environment jsdom
// The GraphQL round trip: the generated mock runs the generated query against the schema, the
// generated handler normalizes the result, and the store hydrates it.
import 'temporal-polyfill/global'
import { Money, rawOf } from '@millwork-ts/core'
import { mock, registerMockTransport, resetMocks } from '@harnessed-ts/mock'
import { graphqlSchema } from '@harnessed-ts/mock/graphql'
import { inPageTransport } from '@harnessed-ts/mock/in-page'
import { afterEach, describe, expect, test } from 'vitest'

import { polarisStore } from './-store.js'
import { OrderState } from './golden/graphql/enums.js'
import {
  bankFactory,
  customerFactory,
  harnesses,
  orderFactory,
  sdl,
  type MockState,
} from './golden/graphql/mocks.js'
import { contractRequests } from './golden/graphql/normalizers.js'
import { registerContract } from './golden/graphql/register.js'
import { requests } from './golden/graphql/requests.js'
import type { Customer, Order } from './golden/graphql/schemas.js'
import { Bank } from './golden/graphql/structures.js'

registerMockTransport('codegen-graphql', inPageTransport())
afterEach(() => resetMocks())

const store = () => polarisStore({ ...registerContract(), handlers: [contractRequests] })

async function serve(state: MockState) {
  const api = mock<MockState>(
    { driver: 'codegen-graphql' },
    { state, validators: [graphqlSchema(sdl)] },
  )
  await api.use(...harnesses)
}

describe('the GraphQL round trip', () => {
  test('a query gives a record with enums, values, a union shape and a relation', async () => {
    const ada = customerFactory.build({ name: 'Ada' })
    const wire = orderFactory.with('SHIPPED').build({ customer: ada, payment: bankFactory.build() })
    await serve({ orders: [wire], customers: [ada] })

    const { content } = await store().request<{ data: Order }>(requests.order({ id: wire.id }))
    const order = content.data
    expect(order.state).toBe(OrderState.Shipped)
    expect(order.total).toBeInstanceOf(Money)
    expect(order.payment).toBeInstanceOf(Bank)
    expect(order.customer.name).toBe('Ada')
    expect(rawOf(order.shipTo)).toEqual(wire.shipTo)
  })

  test('a list query and a nested hasMany load', async () => {
    const ada = customerFactory.build({ name: 'Ada' })
    const orders = orderFactory.buildList(2, { customer: ada })
    await serve({ orders, customers: [{ ...ada, orders }] })
    const s = store()
    const list = await s.request<{ data: Order[] }>(requests.orders())
    expect(list.content.data).toHaveLength(2)
    const one = await s.request<{ data: Customer }>(requests.customer({ id: ada.id }))
    expect(one.content.data.orders).toHaveLength(2)
  })
})
