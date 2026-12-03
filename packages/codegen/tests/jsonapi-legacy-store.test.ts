// The generated JSON:API output with `door: 'legacy'`, in a legacy-mode store.
import 'temporal-polyfill/global'
import { describe, expect, test } from 'vitest'

import { legacy } from '../../warp-drive/tests/-helpers.js'
import { OrderState } from './golden/jsonapi-legacy/enums.js'
import { registerContract } from './golden/jsonapi-legacy/register.js'
import type { Order } from './golden/jsonapi-legacy/schemas.js'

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

describe('the legacy door', () => {
  test('a legacy-mode store reads the document, and a record is editable', () => {
    const store = legacy(registerContract().schemas)
    const order = store.push(document) as unknown as Order & { hasDirtyAttributes: boolean }
    expect(order.state).toBe(OrderState.Shipped)
    order.shipTo.city = 'Emerald'
    expect(order.hasDirtyAttributes).toBe(true)
    expect(order.customer?.name).toBe('Ada')
  })
})
